"""
ChromaDB 本地向量知识库客户端
- 实现统一 RAGClient 接口：retrieve / sync_knowledge / get_sync_status
- 使用两个 Collection 分离：
    * "classroom_knowledge" — 讲义、人设卡等结构化知识（手动同步）
    * "conversation_memory"  — 对话记忆（每次对话后自动写入）
- 嵌入模型：优先使用本地 sentence-transformers paraphrase-multilingual-MiniLM-L12-v2（中英文双语，小而快）
  fallback: chromadb 内置默认嵌入（all-MiniLM-L6-v2）
"""
import os
import sys
import threading
import hashlib
import re
from typing import Dict, List, Any, Optional

DEFAULT_CHROMA_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rag_index", "chroma"))

def get_chroma_persist_dir() -> str:
    """动态获取当前激活的 Chroma 持久化目录路径，支持通过环境变量 CHROMA_PERSIST_DIR 重定向"""
    path = os.environ.get("CHROMA_PERSIST_DIR", DEFAULT_CHROMA_DIR)
    return os.path.abspath(path)

CHROMA_PERSIST_DIR = get_chroma_persist_dir()
LOCAL_MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rag_index", "models"))

# 优先锁定工程本地模型目录，防止模型缓存落入系统 C 盘 (C:\Users\<user>\.cache\huggingface)
if not os.environ.get("HF_HOME"):
    os.environ["HF_HOME"] = LOCAL_MODELS_DIR

# 禁用 Transformers 异步多线程权重加载，规避 Windows Python 3.13 下 torch.storage 多线程并发 access violation
os.environ["HF_DEACTIVATE_ASYNC_LOAD"] = "1" 

def _get_chroma_client(persist_dir: Optional[str] = None):
    try:
        import chromadb
        from chromadb.config import Settings
        target_dir = persist_dir or get_chroma_persist_dir()
        client = chromadb.PersistentClient(
            path=target_dir,
            settings=Settings(anonymized_telemetry=False)
        )
        return client
    except ImportError:
        raise RuntimeError("chromadb 未安装，请运行: pip install chromadb sentence-transformers")

def _check_hf_reachable(timeout: float = 2.0) -> bool:
    """快速探测 Hugging Face 是否可达（超时默认 2 秒，避免阻塞启动）"""
    import socket
    try:
        s = socket.create_connection(("huggingface.co", 443), timeout=timeout)
        s.close()
        return True
    except Exception:
        return False


def _get_embedding_fn():
    """优先用本地已缓存的 sentence-transformers 模型（纯离线秒级启动），未缓存时探测网络与自动降级"""
    try:
        if not os.environ.get("HF_HOME"):
            os.environ["HF_HOME"] = LOCAL_MODELS_DIR

        # 0. 快速探测本地模型权重目录是否存在（毫秒级判断）
        cached_model_path = os.path.join(
            LOCAL_MODELS_DIR, 
            "hub", 
            "models--sentence-transformers--paraphrase-multilingual-MiniLM-L12-v2"
        )
        has_local_weights = os.path.exists(cached_model_path) and any(
            fname.endswith((".safetensors", ".bin")) for _, _, files in os.walk(cached_model_path) for fname in files
        )

        if has_local_weights:
            # 本地模型完备：直接锁死离线模式，禁止任何外部联网行为
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TRANSFORMERS_OFFLINE"] = "1"
            try:
                from chromadb.utils import embedding_functions
                ef = embedding_functions.SentenceTransformerEmbeddingFunction(
                    model_name="paraphrase-multilingual-MiniLM-L12-v2",
                    local_files_only=True
                )
                return ef
            except Exception as e:
                print(f"[Embedding Warning] 本地模型加载失败 ({e})，直接回退至内置轻量嵌入...")
                return None

        from chromadb.utils import embedding_functions

        # 1. 尝试直接读取本地磁盘模型缓存（免除向 HuggingFace Hub 联网校验导致的卡顿与未授权警告）
        try:
            ef = embedding_functions.SentenceTransformerEmbeddingFunction(
                model_name="paraphrase-multilingual-MiniLM-L12-v2",
                local_files_only=True
            )
            return ef
        except Exception:
            pass  # 本地尚无完整缓存

        # 2. 本地无模型缓存时，先快速探测 Hugging Face 连通性（2 秒超时）
        print("[Embedding] 本地未检测到模型缓存，正在探测 Hugging Face 网络连通性...")
        if _check_hf_reachable(timeout=2.0):
            print("[Embedding] Hugging Face 连通正常，开始拉取模型权重...")
            ef = embedding_functions.SentenceTransformerEmbeddingFunction(
                model_name="paraphrase-multilingual-MiniLM-L12-v2"
            )
            return ef
        else:
            print("[Embedding Warning] Hugging Face 连接超时或无法访问，跳过联网，回退至内置默认嵌入。")
            return None
    except Exception as e:
        print(f"[Embedding Warning] 初始化嵌入模型异常 ({e})，回退至内置默认嵌入。")
        return None  # 让 chromadb 用内置默认嵌入（all-MiniLM-L6-v2）

def _get_overlap_text(text: str, max_overlap: int) -> str:
    """获取不超过 max_overlap 且保持完整句子或段落边界的末尾文本"""
    if not text or len(text) <= max_overlap:
        return text
    tail = text[-max_overlap:]
    match = re.search(r'[。！？\.\!\?\n]\s*', tail)
    if match and match.end() < len(tail):
        return tail[match.end():]
    match_all = list(re.finditer(r'[。！？\.\!\?\n]\s*', text))
    if match_all:
        for m in reversed(match_all):
            if m.end() < len(text) and len(text) - m.end() <= max_overlap * 2:
                return text[m.end():]
    return ""


def _extract_document_header(text: str) -> str:
    """提取文档的顶层标题或时间戳元数据头，供后续切片继承 (ADR-012)"""
    if not text:
        return ""
    # 1. 匹配 【记录时间：...】 格式
    time_match = re.match(r'^(【记录时间：[^】]+】)', text.strip())
    if time_match:
        return time_match.group(1).strip()
    # 2. 匹配 Markdown 一级标题 # Title
    h1_match = re.search(r'^#\s+([^\n]+)', text, re.MULTILINE)
    if h1_match:
        title = h1_match.group(1).strip()
        return f"【文档：{title}】"
    return ""


def _chunk_text(text: str, chunk_size: int = 400, overlap: int = 60, inherit_header: bool = True) -> List[str]:
    """按句子边界切块，保持一定重叠，并支持多切片元数据头继承 (ADR-012)"""
    text_clean = text.strip()
    if not text_clean:
        return []

    header_prefix = _extract_document_header(text_clean) if inherit_header else ""

    # 先按段落切（两个换行为段落分隔）
    paragraphs = re.split(r'\n{2,}', text_clean)
    chunks = []
    current = ""
    
    for para in paragraphs:
        para = para.strip()
        if not para:
            continue
        # 如果单个段落超过 chunk_size，继续按句子切
        if len(para) > chunk_size:
            sentences = re.split(r'(?<=[。！？\.\!\?])\s*', para)
            for sent in sentences:
                if len(current) + len(sent) <= chunk_size:
                    current += sent
                else:
                    if current:
                        chunks.append(current.strip())
                    current = _get_overlap_text(current, overlap) + sent
        else:
            if len(current) + len(para) <= chunk_size:
                current += "\n" + para
            else:
                if current:
                    chunks.append(current.strip())
                current = _get_overlap_text(current, overlap) + "\n" + para

    if current.strip():
        chunks.append(current.strip())
    
    cleaned_chunks = [c for c in chunks if c.strip()]

    # 若存在多个切片且提取到了头部标识，为后续切片继承头部信息 (ADR-012)
    if len(cleaned_chunks) > 1 and header_prefix:
        for i in range(1, len(cleaned_chunks)):
            if not cleaned_chunks[i].startswith(header_prefix):
                cleaned_chunks[i] = f"{header_prefix}（接上文）\n{cleaned_chunks[i]}"

    return cleaned_chunks


import threading
from backend.services.rag_factory import RAGClient

class ChromaRAGClient(RAGClient):
    def __init__(self):
        self._client = None
        self._ef = None
        self._active_dir = None
        self._lock = threading.Lock()

    def _check_mutation_safety(self, action: str):
        """运行时安全防护：严禁在测试环境下对生产向量记忆库执行任何写操作（save/delete/sync）"""
        target_dir = os.path.abspath(get_chroma_persist_dir())
        is_prod = target_dir == DEFAULT_CHROMA_DIR
        is_test_env = "pytest" in sys.modules or os.environ.get("TESTING") == "1"
        if is_prod and is_test_env:
            raise RuntimeError(
                f"【全域红线拦截】禁止在测试环境下改写生产向量记忆库: {target_dir} (Action: {action})！"
                f"测试流程必须重定向 CHROMA_PERSIST_DIR 至独立测试目录 (如 tmp_path 或 test_chroma) 或使用 Mock。"
            )

    def _ensure_client(self):
        target_dir = get_chroma_persist_dir()
        if self._client is None or self._active_dir != target_dir:
            with self._lock:
                if self._client is None or self._active_dir != target_dir:
                    os.makedirs(target_dir, exist_ok=True)
                    # 先初始化变量，最后再赋值给 self._client，避免其他线程过早看到 _client 不为空
                    client = _get_chroma_client(target_dir)
                    ef = _get_embedding_fn()
                    self._ef = ef
                    self._client = client
                    self._active_dir = target_dir

    def _get_collection(self, name: str):
        self._ensure_client()
        kwargs = {"name": name}
        if self._ef:
            kwargs["embedding_function"] = self._ef
        return self._client.get_or_create_collection(**kwargs)

    @staticmethod
    def _normalize_source_key(filename: str, course_id: str) -> str:
        """规范化知识库相对路径键，避免不同子目录同名文件互相覆盖，同时去重冗余 course_id 前缀。"""
        key = (filename or "").replace("\\", "/").strip()
        while key.startswith("./"):
            key = key[2:]
        key = key.lstrip("/")
        if course_id and course_id != "default":
            prefix = f"{course_id}/"
            if key.startswith(prefix):
                key = key[len(prefix):]
        return key or "unknown.md"

    # ── 知识库文件同步 ────────────────────────────────────────────
    def sync_knowledge(self, files_content: Dict[str, str], dataset_name: str = "Classroom_Knowledge", course_id: Optional[str] = None) -> Dict[str, Any]:
        """把 Markdown 文件分块后存入 ChromaDB，支持幂等更新（按课程 + 相对路径删旧存新）"""
        self._check_mutation_safety("sync_knowledge")
        try:
            self._ensure_client()
            collection_name = dataset_name.lower().replace(" ", "_").replace("-", "_")
            collection = self._get_collection(collection_name)
            cid = course_id or "default"
            
            total_chunks = 0
            for filename, content in files_content.items():
                source_key = self._normalize_source_key(filename, cid)
                
                # 1. 删除该课程下同相对路径的所有旧块（严禁跨目录或跨课程误删）
                try:
                    existing = collection.get(where={"$and": [{"source_file": source_key}, {"course_id": cid}]})
                    if existing and existing.get("ids"):
                        collection.delete(ids=existing["ids"])
                except Exception:
                    pass
                
                # 2. 切块并写入
                if collection_name == "memory_knowledge":
                    # ADR-012: 压缩日记属于高密度原子事件胶囊，整篇完整入库，绝不切碎
                    # 避免 400 字符机械切割导致时间戳脱落与文字断句。若偶遇极端超长文档（> 2000字）才进行保护性切分。
                    if len(content.strip()) <= 2000:
                        chunks = [content.strip()]
                    else:
                        chunks = _chunk_text(content, chunk_size=800, overlap=80, inherit_header=True)
                else:
                    # 教材技术文档（Classroom_Knowledge 等）：按句号自然分块并继承文档标题 (ADR-012)
                    chunks = _chunk_text(content, chunk_size=400, overlap=60, inherit_header=True)
                if not chunks:
                    continue

                ids = [hashlib.md5(f"{cid}::{source_key}::chunk::{i}".encode()).hexdigest() for i in range(len(chunks))]
                metadatas = [{"source_file": source_key, "chunk_index": i, "course_id": cid} for i in range(len(chunks))]
                
                collection.upsert(documents=chunks, ids=ids, metadatas=metadatas)
                total_chunks += len(chunks)
            
            return {"status": "success", "message": f"成功同步 {len(files_content)} 份文件（共 {total_chunks} 块）到本地 ChromaDB 知识库 [{collection_name}]。"}
        except Exception as e:
            import traceback; traceback.print_exc()
            return {"status": "error", "message": f"ChromaDB 同步失败: {str(e)}"}

    def delete_knowledge_source(
        self,
        source_key: str,
        dataset_name: str = "Classroom_Knowledge",
        course_id: Optional[str] = None,
    ) -> int:
        """删除指定课程与相对路径下的所有知识切片，返回删除条数。"""
        self._check_mutation_safety("delete_knowledge_source")
        self._ensure_client()
        collection_name = dataset_name.lower().replace(" ", "_").replace("-", "_")
        collection = self._get_collection(collection_name)
        cid = course_id or "default"
        norm_key = self._normalize_source_key(source_key, cid)
        existing = collection.get(where={"$and": [{"source_file": norm_key}, {"course_id": cid}]})
        ids = existing.get("ids") if existing else None
        if ids:
            collection.delete(ids=ids)
            return len(ids)
        return 0

    def get_sync_status(self, dataset_name: str = "Classroom_Knowledge") -> Dict[str, Any]:
        """返回已索引文件列表及块数"""
        try:
            self._ensure_client()
            collection_name = dataset_name.lower().replace(" ", "_").replace("-", "_")
            collection = self._get_collection(collection_name)
            
            all_meta = collection.get(include=["metadatas"])
            file_chunks: Dict[str, int] = {}
            for meta in (all_meta.get("metadatas") or []):
                fname = meta.get("source_file", "unknown")
                file_chunks[fname] = file_chunks.get(fname, 0) + 1
            
            documents = {fname: {"status": "done", "chunk_count": cnt} for fname, cnt in file_chunks.items()}
            return {"status": "success", "documents": documents}
        except Exception as e:
            return {"status": "error", "message": str(e)}

    def retrieve_with_metadata(
        self,
        query: str,
        dataset_names: Optional[List[str]] = None,
        n_results: int = 4,
        course_id: Optional[str] = None,
        where: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        """语义检索（含元数据）：返回含 content / source_file / course_id 的切片列表。
        Bug #70 隔离策略：Classroom_Knowledge 严格按 course_id 隔离（不向具体课程混入 default 日常笔记），
        Memory_Knowledge（归档日记）在具体课程下仍允许召回 default 全局日记。
        """
        if dataset_names is None:
            dataset_names = ["Classroom_Knowledge"]
        try:
            self._ensure_client()
            all_items: List[Dict[str, Any]] = []

            for name in dataset_names:
                collection_name = name.lower().replace(" ", "_").replace("-", "_")
                try:
                    collection = self._get_collection(collection_name)
                    count = collection.count()
                    if count == 0:
                        continue

                    query_where = where
                    if query_where is None and course_id:
                        if collection_name == "memory_knowledge" and course_id != "default":
                            query_where = {
                                "$or": [
                                    {"course_id": course_id},
                                    {"course_id": "default"},
                                ]
                            }
                        else:
                            query_where = {"course_id": course_id}

                    query_kwargs = {
                        "query_texts": [query],
                        "n_results": min(n_results, count),
                        "include": ["documents", "distances", "metadatas"],
                    }
                    if query_where is not None:
                        query_kwargs["where"] = query_where

                    results = collection.query(**query_kwargs)
                    docs = results.get("documents", [[]])[0]
                    distances = results.get("distances", [[]])[0]
                    metadatas = results.get("metadatas", [[]])[0] if results.get("metadatas") else []

                    for idx, doc in enumerate(docs):
                        if distances and idx < len(distances) and distances[idx] > 0.75:
                            continue
                        meta = metadatas[idx] if idx < len(metadatas) and isinstance(metadatas[idx], dict) else {}
                        all_items.append(
                            {
                                "content": doc,
                                "source_file": str(meta.get("source_file") or ""),
                                "course_id": str(meta.get("course_id") or course_id or "default"),
                                "dataset": name,
                            }
                        )
                except Exception:
                    continue

            return all_items
        except Exception as e:
            print(f"ChromaDB retrieval error: {e}")
            return []

    def retrieve(
        self,
        query: str,
        dataset_names: Optional[List[str]] = None,
        n_results: int = 4,
        course_id: Optional[str] = None,
        where: Optional[Dict[str, Any]] = None
    ) -> List[str]:
        """语义检索：从知识库 + 对话记忆中分别召回，返回 chunk 文本列表"""
        items = self.retrieve_with_metadata(
            query=query,
            dataset_names=dataset_names,
            n_results=n_results,
            course_id=course_id,
            where=where,
        )
        return [it["content"] for it in items if it.get("content")]

    # ── 对话记忆专用接口 ──────────────────────────────────────────
    def save_memory(self, user_msg: str, assistant_msg: str, level: int = 0, session_id: Optional[str] = None) -> Optional[str]:
        """把一轮对话存入 conversation_memory collection，用于后续语义召回，返回 doc_id"""
        self._check_mutation_safety("save_memory")
        try:
            self._ensure_client()
            collection = self._get_collection("conversation_memory")
            
            from datetime import datetime
            time_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            combined = f"【对话记录 ({time_str})】\n用户：{user_msg}\n媚吻锋：{assistant_msg}"
            doc_id = hashlib.md5(combined[:200].encode("utf-8")).hexdigest()
            
            collection.upsert(
                documents=[combined],
                ids=[doc_id],
                metadatas=[{
                    "level": level,
                    "timestamp": datetime.now().isoformat(),
                    "user_snippet": user_msg[:100],
                    "session_id": session_id or ""
                }]
            )
            return doc_id
        except Exception as e:
            print(f"ChromaDB save_memory error: {e}")
            return None

    def delete_memory(self, doc_id: str) -> bool:
        """从 conversation_memory collection 中精准物理移除指定的记忆切片"""
        if not doc_id:
            return False
        self._check_mutation_safety("delete_memory")
        try:
            self._ensure_client()
            collection = self._get_collection("conversation_memory")
            collection.delete(ids=[doc_id])
            return True
        except Exception as e:
            print(f"ChromaDB delete_memory error: {e}")
            return False

    def restore_memory(
        self,
        doc_id: str,
        content: str,
        level: int = 0,
        session_id: str = "",
        timestamp: Optional[str] = None,
    ) -> bool:
        """将先前撤回的历史记忆重新写回 conversation_memory（用于手误点 👎 后取消撤回）"""
        if not doc_id or not (content or "").strip():
            return False
        self._check_mutation_safety("restore_memory")
        try:
            self._ensure_client()
            collection = self._get_collection("conversation_memory")
            collection.upsert(
                documents=[content],
                ids=[doc_id],
                metadatas=[{
                    "level": int(level or 0),
                    "timestamp": timestamp or datetime.now().isoformat(),
                    "session_id": session_id or "",
                }],
            )
            return True
        except Exception as e:
            print(f"ChromaDB restore_memory error: {e}")
            return False

    @staticmethod
    def _get_memory_log_metadata_map(candidate_ids: List[str]) -> Dict[str, Dict[str, Any]]:
        """批量查询候选 chroma_doc_id 在 SQLite memory_logs 中的元信息（id/status/is_liked/timestamp）。"""
        valid_ids = [did for did in candidate_ids if did]
        if not valid_ids:
            return {}
        try:
            from backend.database import get_db_connection
            conn = get_db_connection()
            try:
                placeholders = ",".join("?" for _ in valid_ids)
                # Ensure is_liked column gracefully handled even on unmigrated snapshots
                cols = {r[1] for r in conn.execute("PRAGMA table_info(memory_logs)").fetchall()}
                liked_expr = "COALESCE(is_liked, 0) AS is_liked" if "is_liked" in cols else "0 AS is_liked"
                sess_expr = "COALESCE(session_id, '') AS session_id" if "session_id" in cols else "'' AS session_id"
                rows = conn.execute(
                    f"SELECT id, chroma_doc_id, status, timestamp, {liked_expr}, {sess_expr} "
                    f"FROM memory_logs WHERE chroma_doc_id IN ({placeholders})",
                    valid_ids,
                ).fetchall()
                return {
                    r["chroma_doc_id"]: {
                        "memory_log_id": r["id"],
                        "status": (r["status"] or "active").lower(),
                        "timestamp": r["timestamp"] or "",
                        "is_liked": int(r["is_liked"] or 0),
                        "session_id": r["session_id"] or "",
                    }
                    for r in rows
                    if r["chroma_doc_id"]
                }
            finally:
                conn.close()
        except Exception:
            return {}

    @staticmethod
    def _get_rolled_back_doc_ids(candidate_ids: List[str]) -> set:
        """查询候选向量 ID 中已在 SQLite 标记为 rolled_back 的集合，防止漏删向量继续被召回"""
        meta_map = ChromaRAGClient._get_memory_log_metadata_map(candidate_ids)
        return {did for did, info in meta_map.items() if info.get("status") == "rolled_back"}

    @staticmethod
    def _parse_memory_datetime(ts_str: str):
        """Parses common ISO/SQLite timestamp formats to datetime for mild recency weighting."""
        if not ts_str or not isinstance(ts_str, str):
            return None
        from datetime import datetime
        cleaned = ts_str.strip().replace("T", " ")
        m = re.search(r"(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2})(?::(\d{2}))?)?", cleaned)
        if not m:
            return None
        norm = f"{m.group(1)} {m.group(2) or '00:00'}:{m.group(3) or '00'}"
        try:
            return datetime.strptime(norm, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            return None

    def retrieve_memory_with_metadata(
        self,
        query: str,
        n_results: int = 3,
        exclude_session_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """检索长期对话记忆并附带溯源元数据（自动过滤 rolled_back 与当前会话，叠加轻度新近度加权，最终按时间正序返回）。"""
        try:
            import math
            from datetime import datetime

            self._ensure_client()
            collection = self._get_collection("conversation_memory")
            count = collection.count()
            if count == 0:
                return []
            fetch_k = min(max(n_results * 4, n_results + 8), count)
            results = collection.query(
                query_texts=[query],
                n_results=fetch_k,
                include=["documents", "distances", "metadatas"],
            )
            docs = results.get("documents", [[]])[0]
            distances = results.get("distances", [[]])[0]
            metadatas = results.get("metadatas", [[]])[0] if results.get("metadatas") else [{}] * len(docs)
            doc_ids = results.get("ids", [[]])[0] if results.get("ids") else [None] * len(docs)
            if len(doc_ids) < len(docs):
                doc_ids = list(doc_ids) + [None] * (len(docs) - len(doc_ids))
            if len(metadatas) < len(docs):
                metadatas = list(metadatas) + [{}] * (len(docs) - len(metadatas))

            if distances and len(distances) == len(docs):
                # 物理区间校准阈值 (Bug #10): 收敛阈值设定为 0.75
                candidates = [
                    (did, doc, float(dist), meta or {})
                    for did, doc, dist, meta in zip(doc_ids, docs, distances, metadatas)
                    if dist <= 0.75
                ]
            else:
                candidates = [(did, doc, 0.5, meta or {}) for did, doc, meta in zip(doc_ids, docs, metadatas)]

            meta_map = self._get_memory_log_metadata_map([did for did, _, _, _ in candidates if did])
            now_dt = datetime.now()
            scored_items: List[tuple] = []
            for order_idx, (did, doc, raw_dist, cmeta) in enumerate(candidates):
                db_info = meta_map.get(did, {}) if did else {}
                if db_info.get("status") == "rolled_back":
                    continue
                item_sess = str(db_info.get("session_id") or cmeta.get("session_id") or "")
                if exclude_session_id and item_sess and item_sess == str(exclude_session_id):
                    continue

                ts_val = db_info.get("timestamp") or cmeta.get("timestamp") or ""
                parsed_dt = self._parse_memory_datetime(ts_val)
                recency_bonus = 0.0
                if parsed_dt is not None:
                    age_days = max(0.0, (now_dt - parsed_dt).total_seconds() / 86400.0)
                    # Mild recency bonus (max 0.06, ~30d decay): resolves close semantic ties toward newer turns
                    # while keeping strongly relevant distant memories ahead.
                    recency_bonus = 0.06 * math.exp(-age_days / 30.0)

                effective_dist = raw_dist - recency_bonus
                sort_ts = parsed_dt.strftime("%Y-%m-%d %H:%M:%S") if parsed_dt else "9999-99-99 99:99:99"
                scored_items.append(
                    (
                        effective_dist,
                        order_idx,
                        sort_ts,
                        {
                            "source_type": "memory",
                            "chroma_doc_id": did or "",
                            "memory_log_id": db_info.get("memory_log_id"),
                            "session_id": item_sess,
                            "content": doc,
                            "timestamp": ts_val,
                            "is_liked": int(db_info.get("is_liked") or 0),
                            "status": db_info.get("status") or "active",
                        },
                    )
                )

            scored_items.sort(key=lambda tup: (tup[0], tup[1]))
            selected = scored_items[:n_results]
            # Sort selected items chronologically ascending (oldest -> newest) for coherent narrative recall (Bug #73)
            selected.sort(key=lambda tup: (tup[2], tup[1]))
            return [tup[3] for tup in selected]
        except Exception as e:
            print(f"ChromaDB retrieve_memory error: {e}")
            return []

    def retrieve_memory(self, query: str, n_results: int = 3, exclude_session_id: Optional[str] = None) -> List[str]:
        """单独从对话记忆 collection 检索（自动过滤已回滚记录，供上下文召回调用）"""
        return [
            item["content"]
            for item in self.retrieve_memory_with_metadata(
                query,
                n_results=n_results,
                exclude_session_id=exclude_session_id,
            )
        ]


    def heal_memory_knowledge_from_db(self, db_path: Optional[str] = None, prune_orphans: bool = True) -> Dict[str, Any]:
        """
        根据 ADR-012 将 SQLite 中的 Level 1~4 日记重新同步为整篇原子切片，
        消除 ChromaDB 中历史遗留的碎片化 Chunk。
        若 prune_orphans 为 True，同时清理已在 SQLite 中被删除的幽灵孤儿日记 (Orphans)。
        纯只读连接 SQLite classroom.db，对原数据库无任何写操作。
        """
        import sqlite3
        if not db_path:
            db_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "classroom.db"))
        
        if not os.path.exists(db_path):
            return {"status": "error", "message": f"Database file not found: {db_path}"}
            
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT id, level, timestamp, summary FROM memory_logs WHERE level > 0 ORDER BY id ASC")
            rows = cursor.fetchall()
            conn.close()

            files_content = {}
            for r in rows:
                summary = r["summary"] or ""
                if not summary.strip():
                    continue
                filename = f"Memory_Level_{r['level']}_{r['id']}.md"
                time_str = r["timestamp"] or ""
                if summary.strip().startswith("【记录时间") or summary.strip().startswith("【时间跨度"):
                    sync_text = summary.strip()
                else:
                    sync_text = f"【记录时间：{time_str}】\n{summary.strip()}"
                files_content[filename] = sync_text

            if not files_content:
                return {"status": "success", "message": "没有找到需要同步的日记条目。"}

            res = self.sync_knowledge(files_content, dataset_name="Memory_Knowledge")

            if prune_orphans:
                try:
                    coll = self._get_collection("memory_knowledge")
                    all_meta = coll.get(include=["metadatas"])
                    orphan_ids = []
                    for meta, doc_id in zip(all_meta.get("metadatas", []), all_meta.get("ids", [])):
                        src = meta.get("source_file")
                        if src and src not in files_content:
                            orphan_ids.append(doc_id)
                    if orphan_ids:
                        coll.delete(ids=orphan_ids)
                except Exception:
                    pass

            return res
        except Exception as e:
            return {"status": "error", "message": str(e)}


chroma_rag_client = ChromaRAGClient()
