import json
import logging
import re
import uuid
from typing import AsyncGenerator, Callable, Dict, Any, List, Optional, Awaitable, Union, Generator

from backend.database import get_db_connection
from backend.services.rag_factory import get_rag_client
from backend.services.action_registry import ActionRegistry

logger = logging.getLogger(__name__)

def json_escape(text: str) -> str:
    """包装为 JSON 字符串，便于前端原样解析"""
    return json.dumps({"text": text}, ensure_ascii=False)

def clean_memory_text(text: str) -> str:
    """清理长程记忆：剔除所有心理活动、思考标签与工具封装空壳，节约上下文Token"""
    if not text:
        return text
    from backend.services.memory_search_engine import strip_internal_tags

    return strip_internal_tags(text)

class TagStreamInterceptor:
    """
    流式拦截器：处理大模型输出流，缓冲并拦截特定的 XML 标签和 [SYSTEM_PASS]。
    向外只 yield 纯净的（去除了标签的）文本或字典对象。
    """
    SELF_CLOSING_ONLY_TAGS = {
        "property_update",
        "memory_decay",
        "system_pass",
        "finalize_mission",
        "new_course",
        "reset_pending_syllabus",
        "ldr_record",
        "ldr_review",
        "assign_homework",
        "update_homework",
        "grade_homework",
    }

    def __init__(self, target_tags: List[str] = None):
        self.buffer = ""
        self.in_tag = False
        self.in_think = False  # 追踪大模型是否处于 <think>...</think> 思维链沙盒中
        self.current_tag_name = ""
        self.intercepted_data = {}   # 保存所有被拦截的数据，包括多次出现的标签
        self.clean_text_accumulated = "" # 积累最终的纯净文本
        self.memory_text_accumulated = "" # ISSUE-106: 仅积累最终面向用户轮次的纯净文本，调工具前的过渡自语在 tool_start/tool_end 时重置

        # 动态接收需要拦截的标签列表
        self.target_tags = set(target_tags) if target_tags else set()
        self.target_tags.discard("explainer")
        self.target_tags.discard("glossary")

    def _flush_buffer_safe(self) -> str:
        """安全地清空缓冲区并返回纯净文本"""
        res = self.buffer
        self.buffer = ""
        self.clean_text_accumulated += res
        self.memory_text_accumulated += res
        return res

    def process_chunk(self, chunk: Union[str, Dict[str, Any]]) -> Generator[Union[str, Dict[str, Any]], None, None]:
        """处理每一个流入的 chunk"""
        is_dict = isinstance(chunk, dict)
        if is_dict:
            if chunk.get("type") != "text":
                # 如果是非文本字典（如 thinking, tool_start），直接放行
                if not self.in_tag and self.buffer:
                    if not self.buffer.startswith("<") and not self.buffer.startswith("["):
                         safe_text = self._flush_buffer_safe()
                         if safe_text: yield safe_text
                # ISSUE-106: 工具调用发生时重置记忆落库缓冲，避免调工具前的中间过渡推理混入 L0 长期记忆
                if chunk.get("type") in ("tool_start", "tool_end", "tool_output"):
                    self.memory_text_accumulated = ""
                yield chunk
                return
            else:
                text = chunk.get("text", "")
        else:
            text = chunk

        # 2. 进行状态机缓冲处理
        for char in text:
            if not self.in_tag and not self.buffer and (char == '<' or char == '['):
                self.buffer += char
                continue

            if self.buffer or self.in_tag:
                self.buffer += char

                # 检查是否匹配到了 [SYSTEM_PASS]
                if self.buffer.startswith("["):
                    if self.buffer == "[SYSTEM_PASS]":
                        self.intercepted_data["system_pass"] = True
                        safe_text = self._flush_buffer_safe()
                        if safe_text:
                            yield {"type": "text", "text": safe_text} if is_dict else safe_text
                    elif not "[SYSTEM_PASS]".startswith(self.buffer):
                        # 不是目标标签，释放缓冲
                        safe_text = self._flush_buffer_safe()
                        if safe_text:
                            yield {"type": "text", "text": safe_text} if is_dict else safe_text

                # 检查是否匹配到了 XML 标签
                elif self.buffer.startswith("<"):
                    if char == ">":
                        # 只有在遇到 `>` 时才进行正则匹配，避免 O(N²) 性能问题
                        if self.in_think:
                            # 处于 <think> 沙盒中：检查是否遇到 </think> 闭合
                            if re.match(r'^</think\s*>$', self.buffer.strip(), re.IGNORECASE):
                                self.in_think = False
                            # 在 <think> 内部的任何标签或 </think> 本身，全部直接放行，绝不触发副作用拦截
                            safe_text = self._flush_buffer_safe()
                            if safe_text:
                                yield {"type": "text", "text": safe_text} if is_dict else safe_text
                        elif not self.in_tag:
                            # 检查是否开启 <think> 沙盒
                            if re.match(r'^<think\b[^>]*>$', self.buffer.strip(), re.IGNORECASE):
                                self.in_think = True
                                safe_text = self._flush_buffer_safe()
                                if safe_text:
                                    yield {"type": "text", "text": safe_text} if is_dict else safe_text
                            else:
                                # 尝试匹配起始标签 <tag ...> 或单闭合标签 <tag .../>
                                start_match = re.match(r'^<([a-zA-Z_]+)([^>]*)>$', self.buffer)
                                single_match = re.match(r'^<([a-zA-Z_]+)([^>]*)/>$', self.buffer)

                                if single_match and single_match.group(1) in self.target_tags:
                                    self._store_tag(single_match.group(1), single_match.group(2), "")
                                    safe_text = self._flush_buffer_safe()
                                    if safe_text:
                                        yield {"type": "text", "text": safe_text} if is_dict else safe_text
                                elif start_match and start_match.group(1) in self.target_tags:
                                    tag_name = start_match.group(1)
                                    attrs_str = start_match.group(2)
                                    if tag_name in self.SELF_CLOSING_ONLY_TAGS:
                                        # 自闭合专属标签：严禁进入 in_tag 等待闭合标签，杜绝流式死锁
                                        # 若带有属性（例如模型漏写了 /）或属于无属性指令，安全提取；纯草拟伪代码则放行
                                        if tag_name in ("reset_pending_syllabus", "system_pass") or (attrs_str and '=' in attrs_str):
                                            self._store_tag(tag_name, attrs_str, "")
                                        safe_text = self._flush_buffer_safe()
                                        if safe_text:
                                            yield {"type": "text", "text": safe_text} if is_dict else safe_text
                                    else:
                                        self.in_tag = True
                                        self.current_tag_name = tag_name
                                elif len(self.buffer) > 1:
                                    # 不是我们要拦截的标签（包括未在 in_tag 状态下的 </...），放行
                                    safe_text = self._flush_buffer_safe()
                                    if safe_text:
                                        yield {"type": "text", "text": safe_text} if is_dict else safe_text
                        else:
                            # 在 in_tag 状态下遇到了 `>`，检查是否是结束标签
                            end_tag = f"</{self.current_tag_name}>"
                            if self.buffer.endswith(end_tag):
                                tag_match = re.search(rf'<({self.current_tag_name})([^>]*)>([\s\S]*?)</\1>$', self.buffer)
                                if tag_match:
                                    self._store_tag(tag_match.group(1), tag_match.group(2), tag_match.group(3))
                                    safe_text = self._flush_buffer_safe()
                                    if safe_text:
                                        yield {"type": "text", "text": safe_text} if is_dict else safe_text
                                    self.in_tag = False
                                    self.current_tag_name = ""
                                else:
                                    # 解析失败，作为安全回退放行
                                    safe_text = self._flush_buffer_safe()
                                    if safe_text:
                                        yield {"type": "text", "text": safe_text} if is_dict else safe_text
                                    self.in_tag = False
                                    self.current_tag_name = ""
            else:
                self.clean_text_accumulated += char
                self.memory_text_accumulated += char
                if is_dict:
                    # 复制原有的字典结构并替换文本，防止丢失原本的附加信息（如 id 等）
                    out_dict = dict(chunk)
                    out_dict["text"] = char
                    yield out_dict
                else:
                    yield char

    def _store_tag(self, tag_name: str, attrs_str: str, content: str):
        """解析并存储拦截到的标签数据"""
        attrs = {}
        for match in re.finditer(r'([a-zA-Z_]+)="([^"]*)"', attrs_str):
            attrs[match.group(1)] = match.group(2)

        if tag_name not in self.intercepted_data:
            self.intercepted_data[tag_name] = []

        self.intercepted_data[tag_name].append({
            "attrs": attrs,
            "content": content
        })

    def finish(self) -> Generator[Union[str, Dict[str, Any]], None, None]:
        """流结束时调用，清空剩余缓冲"""
        self.in_think = False
        self.in_tag = False
        if self.buffer:
            # 如果流结束了还有缓冲，说明是未闭合的标签或普通文本，直接放行
            safe_text = self._flush_buffer_safe()
            if safe_text: yield {"type": "text", "text": safe_text}



class ResponsePipeline:
    """
    聊天响应管道：负责流缓冲、SSE 格式化和副作用派发。
    这是一个纯粹的流处理组件，不包含具体的数据库写入逻辑。
    """
    def __init__(self, on_stream_end: Callable[[str], None] = None, registry: ActionRegistry = None, session_id: Optional[str] = None, auto_summarize: Optional[bool] = True, dry_run: bool = False, turn_id: Optional[str] = None):
        self.on_stream_end = on_stream_end
        self.original_user_msg = ""
        self.session_id = session_id
        self.registry = registry
        self.auto_summarize = True if auto_summarize is None else auto_summarize
        self.dry_run = dry_run
        self.turn_id = turn_id or uuid.uuid4().hex[:16]
        # 兼容旧代码，直到完全迁移
        self.handlers: Dict[str, Callable] = {}

        target_tags = []
        if self.registry:
            target_tags.extend(self.registry.get_all_tags())
        target_tags.extend(list(self.handlers.keys()))

        self.interceptor = TagStreamInterceptor(target_tags=target_tags)

    def register_handler(self, tag_name: str, handler: Callable):
        """注册副作用处理器，并自动同步给拦截器"""
        self.handlers[tag_name] = handler

        target_tags = []
        if self.registry:
            target_tags.extend(self.registry.get_all_tags())
        target_tags.extend(list(self.handlers.keys()))

        self.interceptor.target_tags = target_tags

    def process_stream(self, raw_stream: Generator) -> Generator[str, None, None]:
        """处理原始大模型流，并转换为 SSE 格式发送"""
        was_aborted = False
        side_effects_ran = False
        try:
            for chunk in raw_stream:
                # 如果底层传来的是已经包好的 dict，比如工具输出或者之前 chat.py 里的 dict，
                # stream_chat 中其实 yield 的是原始 chunk 还是 dict？
                # 由于底层的 stream_chat 可能会 yield dict 或 str，拦截器能处理。
                for processed_chunk in self.interceptor.process_chunk(chunk):
                    if isinstance(processed_chunk, dict):
                        yield f"data: {json.dumps(processed_chunk, ensure_ascii=False)}\n\n"
                    else:
                        yield f"data: {json_escape(processed_chunk)}\n\n"

            # 流结束
            for processed_chunk in self.interceptor.finish():
                if isinstance(processed_chunk, dict):
                    yield f"data: {json.dumps(processed_chunk, ensure_ascii=False)}\n\n"
                else:
                    yield f"data: {json_escape(processed_chunk)}\n\n"

            clean_text = self.interceptor.clean_text_accumulated.strip()
            side_effects_ran = True
            post_hints = self._execute_side_effects(clean_text) or []
            for hint in post_hints:
                yield f"data: {json.dumps(hint, ensure_ascii=False)}\n\n"

        except GeneratorExit:
            was_aborted = True
            logger.info("Client disconnected/aborted. Skipping side-effects and database save.")
            raise
        except Exception as e:
            import traceback
            logger.error(f"ResponsePipeline stream error: {e}")
            traceback.print_exc()
            yield f"data: {json_escape('[后端报错] 聊天流异常: ' + str(e))}\n\n"
        finally:
            if not was_aborted:
                clean_text = self.interceptor.clean_text_accumulated.strip()
                if not side_effects_ran:
                    self._execute_side_effects(clean_text)
                if self.on_stream_end:
                    if clean_text:
                        try:
                            self.on_stream_end(clean_text)
                        except Exception as e:
                            logger.error(f"Error in on_stream_end callback: {e}")

    def _execute_side_effects(self, clean_text: str) -> List[Dict[str, Any]]:
        """同步执行所有拦截到的标签副作用，并返回需要额外下发的 SSE 提示帧"""
        data = self.interceptor.intercepted_data
        emitted_hints: List[Dict[str, Any]] = []

        # ISSUE-75: Capture pre-turn snapshots & receipt collectors
        active_cid = "default"
        affection_snapshot: Dict[str, Any] = {}
        progress_snapshot: List[Dict[str, Any]] = []
        git_commit_before = ""
        git_commit_after = ""
        affected_files: List[str] = []
        glossary_ids: List[int] = []
        ldr_ids: List[int] = []
        assignment_ids: List[int] = []

        try:
            from backend.services.course_manager import get_active_course_id, list_course_progress
            active_cid = get_active_course_id()
            progress_snapshot = [
                {"id": r.get("id"), "status": r.get("status")}
                for r in list_course_progress(active_cid)
                if r.get("id") is not None
            ]
            snap_conn = get_db_connection()
            try:
                aff_r = snap_conn.execute(
                    "SELECT value, social_status, social_skills, refractory_period FROM affection WHERE id = 1"
                ).fetchone()
                if aff_r:
                    affection_snapshot = dict(aff_r)
            finally:
                snap_conn.close()
        except Exception:
            pass

        # If this turn contains <explainer>, capture Git baseline before disk writes
        if self.original_user_msg and re.search(r"<explainer\b", clean_text or "", re.IGNORECASE):
            try:
                from backend.curator.git_tracker import WorkspaceGitTracker
                from backend.services.materials_manager import MaterialsManager
                course_dir = MaterialsManager._get_materials_dir(active_cid)
                tracker = WorkspaceGitTracker(course_dir)
                tracker.ensure_repo()
                tracker.commit_changes(f"turn({self.turn_id}): snapshot before explainer")
                commits = tracker.list_commits(limit=1)
                if commits:
                    git_commit_before = commits[0]["hash"]
            except Exception:
                pass
        
        # 对于没有被拦截器吞噬、而是流入了前台的标签，我们用正则直接从 clean_text 中提取并执行其副作用
        import re as _re_local
        def _clean_card_content(raw: str) -> str:
            if not raw:
                return ""
            c = _re_local.sub(r'\s*<monologue>[\s\S]*?(?:</monologue>|$)\s*', '', raw, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<property_update\b[^>]*\/?>(\s*</property_update>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<system_pass\b[^>]*\/?>(\s*</system_pass>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<ldr_record\b[^>]*\/?>(\s*</ldr_record>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<ldr_review\b[^>]*\/?>(\s*</ldr_review>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<assign_homework\b[^>]*\/?>(\s*</assign_homework>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<update_homework\b[^>]*\/?>(\s*</update_homework>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*<grade_homework\b[^>]*\/?>(\s*</grade_homework>)?\s*', '', c, flags=_re_local.IGNORECASE)
            c = _re_local.sub(r'\s*\[SYSTEM_PASS\]\s*', '', c, flags=_re_local.IGNORECASE)
            return c.strip()

        if self.registry:
            if "explainer" in self.handlers or "explainer" in self.registry.get_all_tags():
                for match in re.finditer(r'<explainer\s+title=[\'"]?([^\'"<>]+)[\'"]?>([\s\S]*?)(?:</explainer>|(?!(?:(?!<explainer)[\s\S])*?</explainer>)(?=<monologue\b|<property_update\b|<quiz\b|<mission_proposal\b|<call_tool\b|<execute_bash\b)|$)', clean_text, re.IGNORECASE):
                    try:
                        clean_content = _clean_card_content(match.group(2))
                        rel_saved = self.registry.execute("explainer", {"title": match.group(1)}, clean_content)
                        if isinstance(rel_saved, str) and rel_saved:
                            affected_files.append(rel_saved)
                    except Exception as e:
                        logger.error(f"Error executing action explainer: {e}")
            if "glossary" in self.handlers or "glossary" in self.registry.get_all_tags():
                for match in re.finditer(r'<glossary\s+term=[\'"]?([^\'"<>]+)[\'"]?>([\s\S]*?)(?:</glossary>|(?!(?:(?!<glossary)[\s\S])*?</glossary>)(?=<monologue\b|<property_update\b|<quiz\b|<mission_proposal\b|<call_tool\b|<execute_bash\b)|$)', clean_text, re.IGNORECASE):
                    try:
                        clean_content = _clean_card_content(match.group(2))
                        glos_res = self.registry.execute("glossary", {"term": match.group(1)}, clean_content)
                        if isinstance(glos_res, dict) and glos_res.get("id"):
                            glossary_ids.append(int(glos_res["id"]))
                    except Exception as e:
                        logger.error(f"Error executing action glossary: {e}")

        # 处理 [SYSTEM_PASS] / <system_pass .../>
        if data.get("system_pass"):
            pass_attrs: Dict[str, Any] = {}
            if isinstance(data.get("system_pass"), list) and data["system_pass"]:
                pass_attrs = dict(data["system_pass"][0].get("attrs") or {})
            hint_res = None
            if self.registry and self.registry.get_handler("system_pass"):
                try:
                    hint_res = self.registry.get_handler("system_pass").handle(pass_attrs, "")
                except Exception as e:
                    logger.error(f"Error handling system_pass via registry: {e}")
            elif "system_pass" in self.handlers:
                try:
                    hint_res = self.handlers["system_pass"]()
                except Exception as e:
                    logger.error(f"Error handling system_pass: {e}")
            if isinstance(hint_res, dict) and hint_res.get("type"):
                emitted_hints.append(hint_res)

        # 若同时出现 <reset_pending_syllabus /> 与 <new_course />，确保先重置未修课时再写入新课时
        ordered_tags = []
        if "reset_pending_syllabus" in data:
            ordered_tags.append(("reset_pending_syllabus", data["reset_pending_syllabus"]))
        for tag_name, items in data.items():
            if tag_name in ("system_pass", "reset_pending_syllabus"):
                continue
            ordered_tags.append((tag_name, items))

        # Extract quiz turn metadata from original_user_msg for LDR guardrails & per-turn dedup
        quiz_is_correct: Optional[bool] = None
        reviewed_ldr_ids: set = set()
        if self.original_user_msg and "<submit_quiz_result" in self.original_user_msg:
            qm = re.search(r'<submit_quiz_result\b[^>]*?is_correct\s*=\s*"(true|false)"', self.original_user_msg, re.IGNORECASE)
            if qm:
                quiz_is_correct = qm.group(1).lower() == "true"
            lm = re.search(r'<submit_quiz_result\b[^>]*?ldr_id\s*=\s*"(\d+)"', self.original_user_msg, re.IGNORECASE)
            if lm:
                reviewed_ldr_ids.add(int(lm.group(1)))

        replaced_pending_courses = set()
        for tag_name, items in ordered_tags:
            handler_obj = self.registry.get_handler(tag_name) if self.registry else None

            if handler_obj:
                for item in items:
                    try:
                        attrs = dict(item["attrs"])
                        if tag_name == "new_course":
                            wants_replace = (
                                str(attrs.get("mode", "")).strip().lower() == "replace_pending"
                                or str(attrs.get("replace_pending", "")).strip().lower() in ("true", "1")
                            )
                            course_key = attrs.get("course_id") or "__current__"
                            if wants_replace and course_key not in replaced_pending_courses:
                                attrs["_replace_pending_once"] = True
                                replaced_pending_courses.add(course_key)
                        elif tag_name == "ldr_record":
                            attrs["_quiz_is_correct"] = quiz_is_correct
                        elif tag_name == "ldr_review":
                            attrs["_already_reviewed_ldr_ids"] = reviewed_ldr_ids
                        res = handler_obj.handle(attrs, item["content"])
                        if tag_name == "ldr_record" and isinstance(res, dict) and res.get("id"):
                            ldr_ids.append(int(res["id"]))
                        if tag_name == "assign_homework" and isinstance(res, dict) and res.get("assignment_id"):
                            assignment_ids.append(int(res["assignment_id"]))
                        if isinstance(res, dict) and res.get("type") == "system_hint":
                            emitted_hints.append(res)
                    except Exception as e:
                        logger.error(f"Error handling tag <{tag_name}> via registry: {e}")
            elif tag_name in self.handlers:
                for item in items:
                    try:
                        self.handlers[tag_name](item["attrs"], item["content"])
                    except Exception as e:
                        logger.error(f"Error handling tag <{tag_name}>: {e}")

        if not self.original_user_msg:
            return emitted_hints

        # 自然恢复动力学：生理不应期随正常对话轮次自然流转衰减（每轮衰减 2 点，底线为 0）
        # 仅在存在实际用户提问的对话轮次 (original_user_msg) 且本轮未被重设 set_refractory 时执行自然衰减
        try:
            from backend.services.character_state import CharacterStateManager
            has_fresh_set_refractory = False
            if "property_update" in data:
                for item in data["property_update"]:
                    if "set_refractory" in item.get("attrs", {}):
                        has_fresh_set_refractory = True
                        break
            current_state = CharacterStateManager.get_state()
            if current_state.refractory_period > 0 and not has_fresh_set_refractory:
                CharacterStateManager.advance_round(rounds=2)
        except Exception as e:
            logger.error(f"Error advancing refractory period round: {e}")

        try:
            from datetime import datetime
            import os

            # 安全防护防线：防止测试脚本未做隔离直接冲击生产数据库与真实 ChromaDB 造成长程记忆污染
            from backend.database import DB_PATH
            is_prod_db = os.path.basename(DB_PATH) == "classroom.db" and "temp" not in DB_PATH.lower() and "pytest" not in DB_PATH.lower()
            is_test_session = self.session_id and (
                self.session_id.startswith("test-") or 
                self.session_id.startswith("test_") or
                self.session_id == "test"
            )
            if self.dry_run or (is_prod_db and is_test_session):
                logger.warning(f"Production DB protection active: skipping memory persistence for test session '{self.session_id}' (dry_run={self.dry_run})")
                return emitted_hints
            
            # 清理长程记忆：剔除所有心理活动和思考标签，且优先使用调工具后的最终面向用户文本 (ISSUE-106)
            memory_source_text = (self.interceptor.memory_text_accumulated or "").strip() or clean_text
            memory_clean_text = clean_memory_text(memory_source_text)
            
            time_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            memory_content = f"【对话记录 ({time_str})】\n用户：{self.original_user_msg}\n媚吻锋：{memory_clean_text}"

            # 先存入 RAG 向量库拿到 doc_id
            doc_id = None
            try:
                rag_client = get_rag_client()
                res = rag_client.save_memory(self.original_user_msg, memory_clean_text, level=0, session_id=self.session_id)
                if isinstance(res, str):
                    doc_id = res
            except Exception as e:
                logger.error(f"Failed to save RAG memory: {e}")

            local_ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            conn = get_db_connection()
            cursor = conn.cursor()
            cursor.execute(
                "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id, timestamp) VALUES (?, 0, 'active', ?, ?, ?)",
                (memory_content, self.session_id, doc_id, local_ts)
            )
            memory_log_id = cursor.lastrowid
            conn.commit()

            # 自动压缩检查
            cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE level = 0 AND status = 'active'")
            active_level0_count = cursor.fetchone()[0]
            from backend.services.memory_decay import LEVEL0_COMPACTION_THRESHOLD
            if self.auto_summarize and active_level0_count >= LEVEL0_COMPACTION_THRESHOLD:
                if self.registry and self.registry.get_handler("memory_decay"):
                    try:
                        self.registry.get_handler("memory_decay").handle({"phase_a_only": True}, "")
                    except Exception as e:
                        logger.error(f"Error handling memory_decay via registry: {e}")

            conn.close()

            # ISSUE-75: Commit affected References/ files & persist turn_side_effects receipt + emit SSE turn_receipt
            if affected_files:
                try:
                    from backend.curator.git_tracker import WorkspaceGitTracker
                    from backend.services.materials_manager import MaterialsManager
                    course_dir = MaterialsManager._get_materials_dir(active_cid)
                    tracker = WorkspaceGitTracker(course_dir)
                    git_commit_after = tracker.commit_changes(f"turn({self.turn_id}): save {', '.join(affected_files)}") or ""
                except Exception:
                    pass

            try:
                from backend.services.turn_feedback import TurnFeedbackService
                TurnFeedbackService.record_turn_receipt(
                    turn_id=self.turn_id,
                    session_id=self.session_id or "",
                    course_id=active_cid,
                    memory_log_id=memory_log_id,
                    chroma_doc_id=doc_id or "",
                    git_commit_before=git_commit_before,
                    git_commit_after=git_commit_after,
                    affected_files=affected_files,
                    glossary_ids=glossary_ids,
                    ldr_ids=ldr_ids,
                    assignment_ids=assignment_ids,
                    affection_snapshot=affection_snapshot,
                    progress_snapshot=progress_snapshot,
                )
                emitted_hints.append({
                    "type": "turn_receipt",
                    "turn_id": self.turn_id,
                    "memory_log_id": memory_log_id,
                })
            except Exception as re_err:
                logger.error(f"Failed recording turn_side_effects receipt: {re_err}")
        except Exception as e:
            logger.error(f"Failed to save memory in pipeline: {e}")
        return emitted_hints
