"""
RAG 工厂模块 —— 根据数据库中的 rag_config 动态返回当前激活的 RAG 客户端实例。

支持的后端类型：
  - "chromadb"  → ChromaRAGClient  (本地内嵌向量库，默认)
  - "external"  → ExternalRAGClient (可选外部 RAG API 接口)
"""
from __future__ import annotations
from typing import Dict, Any, Optional, List
from abc import ABC, abstractmethod


class RAGClient(ABC):
    """
    统一的 RAG 客户端接口。
    所有特定的 RAG 后端适配器（如 ChromaDB, ExternalRAG）都必须实现此接口。
    """
    @abstractmethod
    def sync_knowledge(self, files_content: Dict[str, str], dataset_name: str = "Classroom_Knowledge", course_id: Optional[str] = None) -> Dict[str, Any]:
        pass

    @abstractmethod
    def get_sync_status(self, dataset_name: str = "Classroom_Knowledge") -> Dict[str, Any]:
        pass

    @abstractmethod
    def retrieve(self, query: str, dataset_names: Optional[List[str]] = None, n_results: int = 4, course_id: Optional[str] = None, where: Optional[Dict[str, Any]] = None) -> List[str]:
        pass

    @abstractmethod
    def save_memory(self, user_msg: str, assistant_msg: str, level: int = 0, session_id: Optional[str] = None) -> Any:
        pass

    @abstractmethod
    def delete_memory(self, doc_id: str) -> bool:
        pass

    @abstractmethod
    def retrieve_memory(self, query: str, n_results: int = 3) -> List[str]:
        pass


def get_rag_config() -> Dict[str, Any]:
    """从 SQLite 读取当前 RAG 配置（已下线历史 RAGFlow 配置并自动回退至 chromadb）。"""
    from backend.database import get_db_connection
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM rag_config WHERE id = 1")
        row = cursor.fetchone()
        conn.close()
        if row:
            cfg = dict(row)
            backend_type = cfg.get("backend_type") or "chromadb"
            if backend_type == "ragflow":
                backend_type = "chromadb"
            return {
                "id": cfg.get("id", 1),
                "backend_type": backend_type,
                "external_url": cfg.get("external_url") or "",
                "external_key": cfg.get("external_key") or "",
            }
    except Exception:
        pass
    # 默认回退
    return {
        "backend_type": "chromadb",
        "external_url": "",
        "external_key": "",
    }


def get_rag_client() -> RAGClient:
    """动态返回当前配置对应的 RAG 客户端实例"""
    config = get_rag_config()
    backend_type = config.get("backend_type", "chromadb")

    if backend_type == "external":
        from backend.services.external_rag_client import ExternalRAGClient
        return ExternalRAGClient(
            base_url=config.get("external_url", ""),
            api_key=config.get("external_key", "")
        )

    from backend.services.chroma_client import chroma_rag_client
    return chroma_rag_client


