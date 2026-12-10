import subprocess
import os
import shlex

import re
import xml.etree.ElementTree as ET
from typing import Generator, List, Dict, Any, Protocol, Optional
from openai import OpenAI

class AgentTool:
    name: str = ""
    description: str = ""
    parameters_schema: dict = {}
    is_safe: bool = True

    def execute(self, params: dict) -> str:
        raise NotImplementedError()

import time
import uuid

# Global dictionary for BashTool HITL approvals
PENDING_APPROVALS = {}

class BashTool(AgentTool):
    name = "execute_bash"
    description = "[Workspace] Execute a local terminal command for tests, builds, or workspace files. Workspace/sandbox only; NEVER for past chats/diaries (use [Memory] tools)."
    is_safe = False
    parameters_schema = {
        "type": "object",
        "properties": {
            "command": {
                "type": "string",
                "description": "The bash/cmd command to execute."
            },
            "approval_id": {
                "type": "string",
                "description": "Optional unique ID for HITL approval."
            }
        },
        "required": ["command"]
    }

    def execute(self, params: dict) -> str:
        command = params.get("command", "")
        approval_id = params.get("approval_id", "")
        
        if not command:
            return "[Error] No command provided."

        if approval_id:
            PENDING_APPROVALS[approval_id] = "pending"
            start_time = time.time()
            timeout = getattr(self, 'approval_timeout', 60)
            
            while True:
                status = PENDING_APPROVALS.get(approval_id)
                if status == "approve":
                    del PENDING_APPROVALS[approval_id]
                    break
                elif status == "reject":
                    del PENDING_APPROVALS[approval_id]
                    return "[Error] User rejected the execution of this command."
                    
                if time.time() - start_time > timeout:
                    if approval_id in PENDING_APPROVALS:
                        del PENDING_APPROVALS[approval_id]
                    return "[Error] Command approval timed out after 60 seconds."
                    
                time.sleep(0.05)

        # Physical Guardrails to enforce tool usage using shlex for safer parsing
        try:
            # We split the command to safely inspect the base binary being called,
            # handling shell escapes and quotes properly.
            parsed_cmd = shlex.split(command, posix=True)
            if parsed_cmd:
                base_binary = os.path.basename(parsed_cmd[0]).lower()

                # Check for direct calls to forbidden binaries
                if base_binary in ["cat", "type"]:
                    return "[Error] GUARDRAIL BLOCKED: You are strictly forbidden from using 'type' or 'cat' to read files in bash. You MUST use the <call_tool name=\"read_file\"> tool instead."
                if base_binary in ["grep", "findstr"]:
                    return "[Error] GUARDRAIL BLOCKED: You are strictly forbidden from using 'findstr' or 'grep' in bash. You MUST use the <call_tool name=\"grep_search\"> tool instead."

                # Also block common bypasses like tail or head used for full file reading
                if base_binary in ["tail", "head", "more", "less"]:
                    return "[Error] GUARDRAIL BLOCKED: You are strictly forbidden from using shell utilities to read files. You MUST use the <call_tool name=\"read_file\"> tool instead."

                # Block package manager commands (pip, conda, mamba, npm global, etc.)
                if base_binary in ["pip", "pip3", "conda", "mamba"] and any(arg in ["install", "uninstall", "update", "upgrade"] for arg in parsed_cmd[1:]):
                    return "[Error] GUARDRAIL BLOCKED: Package management commands ('pip install', etc.) are strictly forbidden in execute_bash to prevent host environment pollution. If you need to read PDF or docx files, please use the native <call_tool name=\"read_file\"> tool which now fully supports them!"
        except ValueError:
            # If shlex fails to parse (e.g. unclosed quotes), we fall back to a strict string check
            pass

        # Fallback string matching for piped commands or complex shell strings
        cmd_lower = command.strip().lower()
        if "cat " in cmd_lower or "type " in cmd_lower or "| cat" in cmd_lower or "| type" in cmd_lower:
            return "[Error] GUARDRAIL BLOCKED: You are strictly forbidden from using 'type' or 'cat' to read files in bash. You MUST use the <call_tool name=\"read_file\"> tool instead."
        if "grep" in cmd_lower or "findstr" in cmd_lower:
            return "[Error] GUARDRAIL BLOCKED: You are strictly forbidden from using 'findstr' or 'grep' in bash. You MUST use the <call_tool name=\"grep_search\"> tool instead."

        blocked_pkg_keywords = ["pip install", "pip3 install", "pip uninstall", "pip3 uninstall",
                                "conda install", "mamba install", "npm install -g", "npm i -g",
                                "pnpm add -g", "yarn global add"]
        if any(kw in cmd_lower for kw in blocked_pkg_keywords) or ("-m pip" in cmd_lower and any(kw in cmd_lower for kw in ["install", "uninstall"])):
            return "[Error] GUARDRAIL BLOCKED: Package management commands ('pip install', etc.) are strictly forbidden in execute_bash to prevent host environment pollution. If you need to read PDF or docx files, please use the native <call_tool name=\"read_file\"> tool which now fully supports them!"

        try:
            result = subprocess.run(command, shell=True, capture_output=True, timeout=10)
            try:
                stdout_str = result.stdout.decode('utf-8')
            except UnicodeDecodeError:
                stdout_str = result.stdout.decode('gbk', errors='replace')
                
            try:
                stderr_str = result.stderr.decode('utf-8')
            except UnicodeDecodeError:
                stderr_str = result.stderr.decode('gbk', errors='replace')
                
            output = stdout_str + stderr_str
            if not output.strip():
                return "[Command executed successfully with no output]"

            # 防爆与上下文溢出保护 (Bug #16 防御 HTTP 413)
            MAX_OUTPUT_LINES = 200
            MAX_OUTPUT_CHARS = 30000

            lines = output.splitlines()
            original_line_count = len(lines)
            original_char_count = len(output)
            truncated = False

            if original_line_count > MAX_OUTPUT_LINES:
                output = "\n".join(lines[:MAX_OUTPUT_LINES])
                truncated = True

            if len(output) > MAX_OUTPUT_CHARS:
                output = output[:MAX_OUTPUT_CHARS]
                truncated = True

            if truncated:
                output += (
                    f"\n\n[Warning: Output truncated at {MAX_OUTPUT_LINES} lines / {MAX_OUTPUT_CHARS} characters "
                    f"to prevent context overflow (Total was {original_line_count} lines, {original_char_count} chars). "
                    f"👉 Tip: Refine your command with specific paths, grep/findstr, or pagination.]"
                )

            return output
        except subprocess.TimeoutExpired:
            return "[Error] Command timed out after 10 seconds."
        except Exception as e:
            return f"[Error] {str(e)}"

class ReadFileTool(AgentTool):
    name = "read_file"
    description = "[Workspace] Read lines or pages from a local file (text, code, Markdown, PDF, DOCX; pass 'page' or 'start_page'/'end_page' for PDFs). Workspace/sandbox only; NEVER for past chats/diaries (use [Memory] tools)."
    parameters_schema = {
        "type": "object",
        "properties": {
            "path": {
                "type": "string",
                "description": "The absolute or relative path to the file."
            },
            "start_line": {
                "type": "string",
                "description": "Optional start line number for text files."
            },
            "end_line": {
                "type": "string",
                "description": "Optional end line number for text files."
            },
            "page": {
                "type": "string",
                "description": "Optional 1-based page number for PDF documents."
            },
            "start_page": {
                "type": "string",
                "description": "Optional 1-based start page number for PDF documents."
            },
            "end_page": {
                "type": "string",
                "description": "Optional 1-based end page number for PDF documents."
            }
        },
        "required": ["path"]
    }

    def execute(self, params: dict) -> str:
        path = params.get("path", "")
        if not path:
            return "[Error] No path provided."

        resolved_path, err = _resolve_workspace_relative_path(path, course_id=params.get("course_id"))
        if err:
            return err
        path = resolved_path

        if not os.path.exists(path):
            return f"[Error] File not found: {path}"
        
        if not os.path.isfile(path):
            return f"[Error] Path is not a file: {path}"

        ext = path.lower().split('.')[-1] if '.' in path else ''

        # 原生支持 PDF 文档阅读
        if ext == 'pdf':
            return self._read_pdf(path, params)

        # 原生支持 DOCX 文档阅读
        if ext == 'docx':
            return self._read_docx(path, params)

        if ext == 'doc':
            return f"[Error] Legacy binary .doc format is not directly supported. Please convert '{path}' to .docx or .pdf."

        # 二进制文件安全检查（除 PDF 和 DOCX 外）
        binary_exts = {'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'zip', 'rar', 'tar', 'gz', '7z', 'mp3', 'mp4', 'wav', 'avi', 'mkv', 'exe', 'dll', 'so', 'dylib'}
        if ext in binary_exts:
            return f"[Error] Cannot read binary file '{path}' as text. If this is an image, please use vision tools."

        start_line = params.get("start_line")
        end_line = params.get("end_line")
        
        try:
            if start_line is not None:
                start_line = int(start_line)
            if end_line is not None:
                end_line = int(end_line)
        except ValueError:
            return "[Error] start_line and end_line must be integers."

        try:
            with open(path, 'r', encoding='utf-8') as f:
                lines = f.readlines()
                return self._process_lines(lines, start_line, end_line, path)
        except UnicodeDecodeError:
            try:
                with open(path, 'r', encoding='gbk') as f:
                    lines = f.readlines()
                    return self._process_lines(lines, start_line, end_line, path)
            except Exception:
                return f"[Error] Cannot read file as text: {path}"
        except Exception as e:
            return f"[Error] {str(e)}"
            
    def _read_pdf(self, path: str, params: dict) -> str:
        """原生提取 PDF 文本并提供分页与防爆长文保护"""
        try:
            import pypdf
            reader = pypdf.PdfReader(path)
            total_pages = len(reader.pages)
            if total_pages == 0:
                return f"[PDF: {os.path.basename(path)}] Document is empty (0 pages)."

            page = params.get("page")
            start_page = params.get("start_page")
            end_page = params.get("end_page")

            sp = None
            ep = None

            if page is not None:
                try:
                    p_num = int(page)
                    sp = p_num
                    ep = p_num
                except ValueError:
                    return "[Error] 'page' must be an integer."
            else:
                if start_page is not None:
                    try:
                        sp = int(start_page)
                    except ValueError:
                        return "[Error] 'start_page' must be an integer."
                if end_page is not None:
                    try:
                        ep = int(end_page)
                    except ValueError:
                        return "[Error] 'end_page' must be an integer."

            # 若未指定页码，默认针对大文档进行防爆分页提示
            if sp is None and ep is None:
                if total_pages > 5:
                    sp = 1
                    ep = 5
                    truncated_notice = f"\n\n[Note: PDF '{os.path.basename(path)}' has {total_pages} pages total. Showing pages 1 to 5. 👉 To read more pages, specify page range using <start_page>6</start_page><end_page>10</end_page> or <page>X</page>.]"
                else:
                    sp = 1
                    ep = total_pages
                    truncated_notice = ""
            else:
                sp = 1 if sp is None else sp
                ep = total_pages if ep is None else ep
                truncated_notice = ""

            if sp < 1:
                return f"[Error] start_page ({sp}) must be >= 1."
            if sp > total_pages:
                return f"[Error] start_page ({sp}) is beyond total page count ({total_pages})."
            if ep < sp:
                return f"[Error] end_page ({ep}) cannot be less than start_page ({sp})."

            actual_ep = min(ep, total_pages)

            # 单次提取页数上限（最大 10 页，防上下文溢出）
            max_pages_per_call = 10
            if actual_ep - sp + 1 > max_pages_per_call:
                actual_ep = sp + max_pages_per_call - 1
                truncated_notice = f"\n\n[Warning: Output capped at {max_pages_per_call} pages to prevent context overflow. Showing pages {sp} to {actual_ep} of {total_pages}. 👉 Call again with <start_page>{actual_ep + 1}</start_page><end_page>{min(actual_ep + max_pages_per_call, total_pages)}</end_page>]"

            extracted_chunks = []
            for p_idx in range(sp - 1, actual_ep):
                page_num = p_idx + 1
                page_obj = reader.pages[p_idx]
                text = page_obj.extract_text() or "[No extractable text on this page]"
                extracted_chunks.append(f"--- [Page {page_num} of {total_pages}] ---\n{text.strip()}")

            result = "\n\n".join(extracted_chunks) + truncated_notice
            return result
        except ImportError:
            return "[Error] pypdf library is not installed in the environment. Please run '.venv\\Scripts\\pip install pypdf'."
        except Exception as e:
            return f"[Error reading PDF {os.path.basename(path)}]: {str(e)}"

    def _read_docx(self, path: str, params: dict) -> str:
        """基于标准库 zipfile + xml 零依赖提取 docx 正文文本"""
        try:
            import zipfile
            import xml.etree.ElementTree as ET
            with zipfile.ZipFile(path, 'r') as zf:
                xml_content = zf.read('word/document.xml')
            tree = ET.fromstring(xml_content)
            namespaces = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
            paragraphs = []
            for p in tree.findall('.//w:p', namespaces):
                texts = [node.text for node in p.findall('.//w:t', namespaces) if node.text]
                if texts:
                    paragraphs.append("".join(texts))
            lines = [p + "\n" for p in paragraphs]
            if not lines:
                return f"[DOCX: {os.path.basename(path)}] Document has no text content."
            start_line = params.get("start_line")
            end_line = params.get("end_line")
            return self._process_lines(lines, start_line, end_line, path)
        except Exception as e:
            return f"[Error reading docx {os.path.basename(path)}]: {str(e)}"

    def _process_lines(self, lines: list, start_line: int, end_line: int, path: str) -> str:
        total_lines = len(lines)
        
        s = 1 if start_line is None else max(1, start_line)
        e = total_lines if end_line is None else min(total_lines, end_line)
        
        if s > total_lines:
            return f"[Error] start_line ({s}) is beyond the end of file ({total_lines} lines)."
            
        if e < s:
            return f"[Error] end_line ({e}) cannot be before start_line ({s})."
            
        # 截取行，注意 0-indexed vs 1-indexed
        sliced_lines = lines[s-1:e]
        
        if len(sliced_lines) > 800:
            content = "".join(sliced_lines[:800])
            return content + f"\n\n[Warning: Output truncated at 800 lines to prevent context overflow. File has {total_lines} lines total. 👉 To read more, call this tool again with <start_line>{s + 800}</start_line>]"
            
        content = "".join(sliced_lines)
        return content

class GrepSearchTool(AgentTool):
    name = "grep_search"
    description = "[Workspace] Search text inside workspace files in a directory. Workspace/sandbox only; NEVER for past chats/diaries (use [Memory] tools)."
    parameters_schema = {
        "type": "object",
        "properties": {
            "dir_path": {
                "type": "string",
                "description": "The directory path to search in."
            },
            "query": {
                "type": "string",
                "description": "The string to search for."
            }
        },
        "required": ["dir_path", "query"]
    }

    def execute(self, params: dict) -> str:
        dir_path = params.get("dir_path", "")
        query = params.get("query", "")
        if not dir_path or not query:
            return "[Error] dir_path and query are required."

        resolved_dir, err = _resolve_workspace_relative_path(dir_path, course_id=params.get("course_id"))
        if err:
            return err
        dir_path = resolved_dir

        if not os.path.isdir(dir_path):
            return f"[Error] Directory not found: {dir_path}"
            
        results = []
        max_results = 50
        valid_exts = {'.txt', '.md', '.json', '.py', '.js', '.jsx', '.ts', '.tsx', '.html', '.css', '.csv', '.env'}
        
        for root, _, files in os.walk(dir_path):
            for file in files:
                ext = os.path.splitext(file)[1].lower()
                if ext not in valid_exts:
                    continue
                    
                file_path = os.path.join(root, file)
                try:
                    with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                        for i, line in enumerate(f, 1):
                            if query.lower() in line.lower():
                                results.append(f"{file_path}:{i}:{line.strip()}")
                                if len(results) >= max_results:
                                    results.append(f"\n[Warning: Output truncated at {max_results} results]")
                                    return "\n".join(results)
                except Exception:
                    pass
                    
        if not results:
            return f"No results found for '{query}' in {dir_path}."
            
        return "\n".join(results)

def _get_active_course_workspace_dir(course_id: Optional[str] = None) -> str:
    """Resolves the active course root directory (containing Lessons/, Sandbox/, etc.)."""
    try:
        from backend.services.course_manager import get_active_course_id
        from backend.services.materials_manager import MaterialsManager
        cid = course_id or get_active_course_id()
        workspace_dir = os.path.realpath(MaterialsManager._get_materials_dir(cid))
    except Exception:
        project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        workspace_dir = os.path.realpath(os.path.join(project_root, "data", "materials"))
    os.makedirs(workspace_dir, exist_ok=True)
    return workspace_dir


def _resolve_workspace_relative_path(raw_path: str, course_id: Optional[str] = None) -> tuple:
    """
    Resolves relative tool paths cleanly inside the active course's Sandbox/ (or course workspace
    for prefixed paths like Sandbox/..., Lessons/..., References/..., LDRs/..., Settings/...),
    strictly blocking any `..` directory traversal outside the course workspace.
    Explicit absolute paths (e.g. user-attached PDFs/IDE files) are preserved unchanged.
    """
    cleaned = (raw_path or "").strip()
    if not cleaned:
        return "", "[Error] Empty path provided."
    if os.path.isabs(cleaned) or cleaned.startswith("/") or cleaned.startswith("\\"):
        return cleaned, None

    norm_rel = cleaned.replace("\\", "/")
    workspace_dir = _get_active_course_workspace_dir(course_id)
    sandbox_dir = _get_active_sandbox_dir(course_id)

    top_segment = norm_rel.split("/", 1)[0]
    if top_segment in ("Sandbox", "Lessons", "References", "LDRs", "Settings"):
        base_dir = workspace_dir
    else:
        base_dir = sandbox_dir

    candidate = os.path.realpath(os.path.join(base_dir, norm_rel))
    try:
        common = os.path.commonpath([workspace_dir, candidate])
    except ValueError:
        return "", f"[Error] GUARDRAIL BLOCKED: Access violation outside active course workspace ({raw_path})"
    if common != workspace_dir:
        return "", f"[Error] GUARDRAIL BLOCKED: Access violation outside active course workspace ({raw_path})"

    return candidate, None


def _get_active_sandbox_dir(course_id: Optional[str] = None) -> str:
    """Resolves the current active sandbox directory based on active course or course_id parameter."""
    try:
        from backend.services.course_manager import get_active_course_id
        from backend.services.materials_manager import MaterialsManager
        cid = course_id or get_active_course_id()
        materials_base = MaterialsManager._get_materials_dir()
        if cid and cid != "default":
            sandbox_dir = os.path.realpath(os.path.join(materials_base, "courses", cid, "Sandbox"))
        else:
            sandbox_dir = os.path.realpath(os.path.join(materials_base, "Sandbox"))
    except Exception:
        project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        sandbox_dir = os.path.realpath(os.path.join(project_root, "data", "materials", "Sandbox"))
    os.makedirs(sandbox_dir, exist_ok=True)
    return sandbox_dir

class ReplaceFileContentTool(AgentTool):
    name = "replace_file_content"
    description = "[Workspace] Surgically replace a block of text in a Sandbox file. Workspace/sandbox only; NEVER for past chats/diaries."
    parameters_schema = {
        "type": "object",
        "properties": {
            "path": {
                "type": "string",
                "description": "The path to the file in the Sandbox (relative or absolute)."
            },
            "old_content": {
                "type": "string",
                "description": "The exact existing content to replace."
            },
            "new_content": {
                "type": "string",
                "description": "The new content to insert."
            }
        },
        "required": ["path", "old_content", "new_content"]
    }

    def execute(self, params: dict) -> str:
        path = params.get("path", "")
        old_content = params.get("old_content", "")
        new_content = params.get("new_content", "")
        
        if not path or not old_content or new_content is None:
            return "[Error] path, old_content, and new_content are required."
            
        # Security Guardrail: Sandbox Restriction
        sandbox_dir = _get_active_sandbox_dir(params.get("course_id"))
        if not os.path.isabs(path):
            target_path = os.path.realpath(os.path.join(sandbox_dir, path))
        else:
            target_path = os.path.realpath(path)
        
        # Use commonpath for mathematically safe boundary checking (handles all OS path quirks)
        try:
            if os.path.commonpath([sandbox_dir, target_path]) != sandbox_dir:
                return f"[Error] GUARDRAIL BLOCKED: Sandbox boundary violation. You are only allowed to modify files within {sandbox_dir}."
            # Additionally, prevent modifying the sandbox directory itself
            if target_path == sandbox_dir:
                return f"[Error] GUARDRAIL BLOCKED: Cannot modify the sandbox directory itself."
        except ValueError:
            # commonpath raises ValueError if paths are on different drives in Windows
            return f"[Error] GUARDRAIL BLOCKED: Sandbox boundary violation (different drive)."
            
        if not os.path.exists(target_path):
            return f"[Error] File not found: {target_path}"
            
        if not os.path.isfile(target_path):
            return f"[Error] Path is not a file: {target_path}"
            
        try:
            with open(target_path, 'r', encoding='utf-8') as f:
                content = f.read()
                
            occurrences = content.count(old_content)
            if occurrences == 0:
                return "[Error] old_content not found in the file. Please make sure the old_content exactly matches the existing text, including whitespace and line endings."
            elif occurrences > 1:
                return f"[Error] old_content found {occurrences} times in the file. The replacement must be unique to avoid unintended changes."
                
            new_file_content = content.replace(old_content, new_content)
            
            with open(target_path, 'w', encoding='utf-8') as f:
                f.write(new_file_content)
                
            return f"[Success] Replaced content in {target_path}"
        except Exception as e:
            return f"[Error] Failed to replace content: {str(e)}"

class CreateFileTool(AgentTool):
    name = "create_file"
    description = "[Workspace] Create a new file in the active course Sandbox directory. Workspace/sandbox only; NEVER for past chats/diaries."
    parameters_schema = {
        "type": "object",
        "properties": {
            "path": {
                "type": "string",
                "description": "The path of the new file to create in the Sandbox (relative or absolute)."
            },
            "content": {
                "type": "string",
                "description": "The complete content of the new file."
            }
        },
        "required": ["path", "content"]
    }

    def execute(self, params: dict) -> str:
        path = params.get("path", "")
        content = params.get("content", "")
        
        if not path or content is None:
            return "[Error] path and content are required."
            
        # Security Guardrail: Sandbox Restriction
        sandbox_dir = _get_active_sandbox_dir(params.get("course_id"))
        if not os.path.isabs(path):
            target_path = os.path.realpath(os.path.join(sandbox_dir, path))
        else:
            target_path = os.path.realpath(path)
        
        try:
            if os.path.commonpath([sandbox_dir, target_path]) != sandbox_dir:
                return f"[Error] GUARDRAIL BLOCKED: Sandbox boundary violation. You are only allowed to modify files within {sandbox_dir}."
            if target_path == sandbox_dir:
                return f"[Error] GUARDRAIL BLOCKED: Cannot modify the sandbox directory itself."
        except ValueError:
            return f"[Error] GUARDRAIL BLOCKED: Sandbox boundary violation (different drive)."
            
        if os.path.exists(target_path):
            return f"[Error] File already exists at {target_path}. Please use replace_file_content to edit it."
            
        try:
            os.makedirs(os.path.dirname(target_path), exist_ok=True)
            with open(target_path, 'w', encoding='utf-8') as f:
                f.write(content)
            return f"[Success] Created new file at {target_path}"
        except Exception as e:
            return f"[Error] Failed to create file: {str(e)}"

class WebSearchTool(AgentTool):
    name = "web_search"
    description = "[Web] Search the public internet using DuckDuckGo to find recent facts or information."
    parameters_schema = {
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "The search query."
            }
        },
        "required": ["query"]
    }

    def execute(self, params: dict) -> str:
        query = params.get("query", "")
        if not query:
            return "[Error] query is required."
            
        try:
            try:
                from duckduckgo_search import DDGS
            except ImportError:
                from ddgs import DDGS
                
            with DDGS() as ddgs:
                results = list(ddgs.text(query, max_results=3))
                
            if not results:
                return f"[Result] No web results found for query: {query}"
                
            formatted_results = []
            for idx, res in enumerate(results, 1):
                title = res.get("title", "No Title")
                href = res.get("href", "No URL")
                body = res.get("body", "No Body")
                formatted_results.append(f"Result {idx}:\nTitle: {title}\nURL: {href}\nSnippet: {body}\n")
                
            final_output = "\n".join(formatted_results)
            # Ensure it doesn't get too long and crash context
            if len(final_output) > 2000:
                final_output = final_output[:2000] + "\n...[Truncated]"
                
            return final_output
            
        except ImportError:
            return "[Error] ddgs package is not installed. Please run pip install ddgs."
        except Exception as e:
            # Duckduckgo-search is prone to rate-limits and network timeouts
            return f"[Error] Web search failed: {str(e)}. (Consider trying a different query or waiting a bit)."

class ReadUrlContentTool(AgentTool):
    name = "read_url_content"
    description = "[Web] Read and extract clean Markdown from a public URL (useful for documentation or articles)."
    parameters_schema = {
        "type": "object",
        "properties": {
            "url": {
                "type": "string",
                "description": "The URL of the webpage to read."
            },
            "start_line": {
                "type": "string",
                "description": "Optional start line number for pagination."
            },
            "end_line": {
                "type": "string",
                "description": "Optional end line number for pagination."
            }
        },
        "required": ["url"]
    }

    def execute(self, params: dict) -> str:
        url = params.get("url", "")
        if not url:
            return "[Error] url is required."
            
        start_line = params.get("start_line")
        end_line = params.get("end_line")
        
        try:
            if start_line is not None:
                start_line = int(start_line)
            if end_line is not None:
                end_line = int(end_line)
        except ValueError:
            return "[Error] start_line and end_line must be integers."
            
        try:
            import httpx
            try:
                from bs4 import BeautifulSoup
            except ImportError:
                return "[Error] beautifulsoup4 package is not installed. Please run pip install beautifulsoup4."
            try:
                import markdownify
            except ImportError:
                return "[Error] markdownify package is not installed. Please run pip install markdownify."
                
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
            }
            
            # Use a slightly longer timeout for heavy pages; bypass system proxy for local/LAN URLs (Bug #66)
            from backend.services.http_client import should_trust_env
            with httpx.Client(timeout=15.0, follow_redirects=True, trust_env=should_trust_env(url)) as client:
                response = client.get(url, headers=headers)
                response.raise_for_status()
                html_content = response.text
                
            # Clean noise using BeautifulSoup
            soup = BeautifulSoup(html_content, 'html.parser')
            for element in soup(["script", "style", "nav", "footer", "header", "aside"]):
                element.decompose()
                
            clean_html = str(soup)
            
            # Convert to Markdown
            md_content = markdownify.markdownify(clean_html, heading_style="ATX").strip()
            
            # Split into lines
            lines = md_content.split('\n')
            total_lines = len(lines)
            
            if total_lines == 0:
                return f"[Result] URL fetched but no readable content was extracted: {url}"
                
            s = 1 if start_line is None else max(1, start_line)
            e = total_lines if end_line is None else min(total_lines, end_line)
            
            if s > total_lines:
                return f"[Error] start_line ({s}) is beyond the end of content ({total_lines} lines)."
                
            if e < s:
                return f"[Error] end_line ({e}) cannot be before start_line ({s})."
                
            sliced_lines = lines[s-1:e]
            
            if len(sliced_lines) > 800:
                content = "\n".join(sliced_lines[:800])
                return content + f"\n\n[Warning: Webpage content truncated at 800 lines. Total length is {total_lines} lines. 👉 To read more, call this tool again with <start_line>{s + 800}</start_line>]"
                
            return "\n".join(sliced_lines)
            
        except httpx.HTTPStatusError as e:
            return f"[Error] HTTP error occurred: {e.response.status_code} - {e.response.reason_phrase}"
        except httpx.RequestError as e:
            return f"[Error] Request error occurred: {str(e)}"
        except Exception as e:
            return f"[Error] Failed to read URL: {str(e)}"

class OpenClawAgentTool(AgentTool):
    name = "call_openclaw_agent"
    description = "[Collab] Delegate a task to the external WSL OpenClaw Gateway agent (BaiTizi). Verifies online status before sending."
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            "task_message": {
                "type": "string",
                "description": "The task instruction or prompt to delegate to the OpenClaw agent."
            },
            "agent_id": {
                "type": "string",
                "description": "Optional target agent ID inside OpenClaw (default: 'main')."
            }
        },
        "required": ["task_message"]
    }

    def execute(self, params: dict) -> str:
        task_message = params.get("task_message", "").strip()
        agent_id = params.get("agent_id", "main")
        if not task_message:
            return "[Error] No task_message provided for OpenClaw agent."

        from backend.services.openclaw_client import check_openclaw_status, send_to_openclaw
        status = check_openclaw_status(timeout=3, ttl=5)
        if not status.get("online", False):
            reason = status.get("reason", "WSL Gateway Offline")
            return f"[Status: Offline] 白提子（OpenClaw 网关节点）当前离线或未运行（原因: {reason}）。请向用户说明节点未启动，建议先在终端启动网关后再尝试调用。"

        res = send_to_openclaw(task_message, agent=agent_id, json_output=True)
        return self._format_openclaw_compact_response(agent_id, res)

    def _format_openclaw_compact_response(self, agent_id: str, res: dict) -> str:
        if res.get("status") != "success" or not isinstance(res.get("data"), dict):
            return str(res)

        data = res["data"]
        run_id = data.get("runId", "N/A")
        meta = data.get("meta", {})
        duration_ms = meta.get("durationMs")
        duration_str = f"{duration_ms}ms" if duration_ms is not None else "N/A"

        # Build Outcome-Tagged Execution Trace summary
        result = data.get("result", {})
        actions = result.get("actions") or result.get("toolCalls") or data.get("executionTrace", {}).get("steps", [])
        if actions and isinstance(actions, list):
            tagged_steps = []
            for item in actions[:4]:
                if isinstance(item, dict):
                    tool_name = item.get("tool") or item.get("name") or "tool"
                    arg = str(item.get("arg") or item.get("query") or item.get("command") or "")
                    arg_short = arg[:25] + "..." if len(arg) > 25 else arg
                    status = str(item.get("status") or item.get("outcome") or "OK").upper()
                    if status in ("SUCCESS", "OK", "PASS"):
                        tag = "[PASS]"
                    elif status in ("ERROR", "FAIL", "FAILED"):
                        tag = "[FAIL]"
                    else:
                        tag = f"[{status}]"
                    step_str = f'{tool_name}("{arg_short}") {tag}' if arg_short else f"{tool_name}() {tag}"
                    tagged_steps.append(step_str)
                else:
                    tagged_steps.append(str(item))
            trace_summary = " -> ".join(tagged_steps)
            if len(actions) > 4:
                trace_summary += f" -> ... (+{len(actions)-4} steps)"
        else:
            trace_summary = "None (Pure reasoning)"

        # Extract clean reply content
        payloads = result.get("payloads", [])
        reply_texts = []
        for p in payloads:
            if isinstance(p, dict) and p.get("text"):
                reply_texts.append(p["text"])

        if reply_texts:
            combined = "\n\n".join(reply_texts)
        elif data.get("text"):
            combined = data["text"]
        else:
            return str(res)

        header = f"[OpenClaw Agent '{agent_id}' Response | runId: {run_id} | duration: {duration_str}]"
        trace_line = f"[Execution Trace: {trace_summary}]"
        return f"{header}\n{trace_line}\n\n{combined}"


_MEMORY_SHARED_DATE_PROPS = {
    "date_range": {
        "type": "string",
        "description": "Optional date filter: 'YYYY-MM-DD', 'YYYY-MM', 'YYYY' (year, e.g. '2026'), 'recent_7d', 'recent_30d', or 'all' (full history). Omit all date params when querying the whole archive.",
    },
    "start_date": {
        "type": "string",
        "description": "Optional inclusive start date ('YYYY-MM-DD').",
    },
    "end_date": {
        "type": "string",
        "description": "Optional inclusive end date ('YYYY-MM-DD').",
    },
}

_MEMORY_TARGET_PROP = {
    "type": "string",
    "enum": ["all", "journals", "conversations"],
    "description": "Source filter: 'journals' (daily summaries), 'conversations' (past chat turns), or 'all'. Default is 'all'.",
}

_MEMORY_ORDER_PROP = {
    "type": "string",
    "enum": ["newest", "oldest"],
    "description": "Sort/selection direction when truncated: 'newest' (default, latest first) or 'oldest' (chronologically earliest first).",
}

_MEMORY_LIMIT_PROP = {
    "type": "integer",
    "description": "Maximum preview hits to return. Default 5, hard ceiling 15.",
}


class GetMemoryCalendarTool(AgentTool):
    name = "get_memory_calendar"
    description = (
        "[Memory] List active dates with daily conversation segment counts, "
        "session titles, and diary counts (not stored on disk; [Memory] is the ONLY tool category for chat/journal history). "
        "Start here to map date spans or find earliest/latest history: omit all date params or pass date_range='YYYY' (e.g. '2026') or 'all'; "
        "set order='oldest' to inspect earliest active days first, or target='conversations'/'journals' so diaries do not mask conversation dates."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            **_MEMORY_SHARED_DATE_PROPS,
            "target": _MEMORY_TARGET_PROP,
            "order": _MEMORY_ORDER_PROP,
            "limit": {
                "type": "integer",
                "description": "Maximum active dates to list. Default 15, hard ceiling 31.",
            },
        },
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().calendar(
            start_date=p.get("start_date"),
            end_date=p.get("end_date"),
            date_range=p.get("date_range"),
            target=(p.get("target") or "all").strip().lower(),
            order=(p.get("order") or "newest").strip().lower(),
            limit=p.get("limit"),
        )


class GetMemoryTimelineTool(AgentTool):
    name = "get_memory_timeline"
    description = (
        "[Memory] Browse past dialogues and diaries chronologically by date or date range "
        "(not stored on disk). Omit dates or pass date_range='YYYY'/'all' for macro spans, "
        "and set order='oldest' to start from the earliest records. Returns concise previews with record IDs, or active dates if empty."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            **_MEMORY_SHARED_DATE_PROPS,
            "target": _MEMORY_TARGET_PROP,
            "order": _MEMORY_ORDER_PROP,
            "limit": _MEMORY_LIMIT_PROP,
        },
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().timeline(
            date_range=p.get("date_range"),
            start_date=p.get("start_date"),
            end_date=p.get("end_date"),
            target=(p.get("target") or "all").strip().lower(),
            order=(p.get("order") or "newest").strip().lower(),
            limit=p.get("limit"),
        )


class SearchMemoryTool(AgentTool):
    name = "search_memory"
    description = (
        "[Memory] Search past dialogues, shared promises, and diaries by specific keyword or phrase "
        "(not stored on disk). Best when looking up exact terms; for date spans or earliest history, "
        "use get_memory_calendar or get_memory_timeline first. Returns concise previews and record IDs."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "Keywords or exact phrase to search.",
            },
            "target": _MEMORY_TARGET_PROP,
            **_MEMORY_SHARED_DATE_PROPS,
            "limit": _MEMORY_LIMIT_PROP,
        },
        "required": ["query"],
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().search(
            query=(p.get("query") or ""),
            target=(p.get("target") or "all").strip().lower(),
            date_range=p.get("date_range"),
            start_date=p.get("start_date"),
            end_date=p.get("end_date"),
            limit=p.get("limit"),
        )


class ExpandMemoryTool(AgentTool):
    name = "expand_memory"
    description = (
        "[Memory] Read full diary entry or surrounding conversation turns for a specific record_id "
        "found by search_memory or get_memory_timeline (not stored on disk)."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            "source_type": {
                "type": "string",
                "enum": ["journal", "conversation"],
                "description": "Record source type: 'journal' or 'conversation'.",
            },
            "record_id": {
                "type": "integer",
                "description": "Target record ID from search_memory or get_memory_timeline preview.",
            },
            "context_turns": {
                "type": "integer",
                "description": "For conversations: messages before and after record_id in the same session. Default 4, max 8.",
            },
        },
        "required": ["source_type", "record_id"],
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().expand(
            source_type=(p.get("source_type") or "").strip().lower(),
            record_id=p.get("record_id"),
            context_turns=p.get("context_turns"),
        )


# Register tools
TOOL_REGISTRY = {
    "read_file": ReadFileTool(),
    "grep_search": GrepSearchTool(),
    "execute_bash": BashTool(),
    "replace_file_content": ReplaceFileContentTool(),
    "create_file": CreateFileTool(),
    "web_search": WebSearchTool(),
    "read_url_content": ReadUrlContentTool(),
    "call_openclaw_agent": OpenClawAgentTool(),
    "get_memory_calendar": GetMemoryCalendarTool(),
    "get_memory_timeline": GetMemoryTimelineTool(),
    "search_memory": SearchMemoryTool(),
    "expand_memory": ExpandMemoryTool(),
}


