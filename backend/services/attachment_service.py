"""
Unified multimodal attachment service (ISSUE-93, ISSUE-94, ISSUE-96).

Supports:
- Images (.png, .jpg, .jpeg, .webp, .gif) -> OpenAI `image_url`
- Videos (.mp4, .webm, .mov, .mkv) -> OpenAI `video_url` (Qwen4-35B / Gemini / Omni)
- Documents:
  - PDF (.pdf) via pypdf
  - Word (.docx) via stdlib zipfile + XML
  - Excel (.xlsx) via openpyxl if installed, or pure-stdlib zipfile + XML fallback
  - CSV/TSV (.csv, .tsv) -> Markdown table
  - Text / Markdown / Code files -> UTF-8 text with truncation + `read_file` path hint
"""

from __future__ import annotations

import base64
import csv
import io
import os
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List, Optional, Tuple

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_ATTACHMENTS_DIR = os.path.join(PROJECT_ROOT, "data", "uploads", "attachments")

IMAGE_EXTS = {"png", "jpg", "jpeg", "webp", "gif"}
VIDEO_EXTS = {"mp4", "webm", "mov", "mkv"}
DOCUMENT_EXTS = {
    "pdf", "docx", "xlsx", "csv", "tsv",
    "txt", "md", "markdown", "json", "yaml", "yml", "xml", "log",
    "py", "js", "jsx", "ts", "tsx", "c", "cpp", "cc", "h", "hpp",
    "java", "go", "rs", "sql", "html", "css", "sh", "bat", "ps1",
}

MAX_IMAGE_BYTES = 15 * 1024 * 1024       # 15 MB
MAX_DOCUMENT_BYTES = 25 * 1024 * 1024    # 25 MB
MAX_VIDEO_BYTES = 60 * 1024 * 1024       # 60 MB
DEFAULT_MAX_EXTRACT_CHARS = 16000


def get_attachments_dir() -> str:
    target = os.environ.get("CLASSROOM_ATTACHMENTS_DIR") or DEFAULT_ATTACHMENTS_DIR
    os.makedirs(target, exist_ok=True)
    return target


def infer_extension(filename: str) -> str:
    base = os.path.basename(filename or "").strip()
    if "." not in base:
        return ""
    return base.rsplit(".", 1)[-1].lower()


def infer_mime_type(ext: str, fallback: str = "application/octet-stream") -> str:
    ext = (ext or "").lower().lstrip(".")
    mime_map = {
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "webp": "image/webp",
        "gif": "image/gif",
        "mp4": "video/mp4",
        "webm": "video/webm",
        "mov": "video/quicktime",
        "mkv": "video/x-matroska",
        "pdf": "application/pdf",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "csv": "text/csv",
        "tsv": "text/tab-separated-values",
        "md": "text/markdown",
        "txt": "text/plain",
        "json": "application/json",
    }
    return mime_map.get(ext, fallback or "application/octet-stream")


def classify_attachment(filename: str, content_type: str = "") -> str:
    ext = infer_extension(filename)
    ct = (content_type or "").lower()
    if ext in IMAGE_EXTS or ct.startswith("image/"):
        return "image"
    if ext in VIDEO_EXTS or ct.startswith("video/"):
        return "video"
    if ext in DOCUMENT_EXTS or ct.startswith("text/") or "pdf" in ct or "word" in ct or "sheet" in ct or "excel" in ct:
        return "document"
    return "unsupported"


def is_video_capable_model_name(model_name: str = "", model_id: str = "") -> bool:
    combined = f"{model_name} {model_id}".lower()
    video_hints = (
        "qwen4", "qwen-4", "qwen3.5", "qwen3-vl", "qwen2.5-vl", "qwen-omni", "qwen2.5-omni",
        "gemini-1.5", "gemini-2", "gemini-3", "gemini-pro", "gemini-flash",
        "internvl", "minicpm-o", "kimi-vl",
    )
    return any(h in combined for h in video_hints)


def _sanitize_filename(filename: str) -> str:
    base = os.path.basename(filename or "attachment")
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", base).strip(" .")
    return cleaned or "attachment"


def parse_pdf_file(path: str, max_pages: int = 8, max_chars: int = DEFAULT_MAX_EXTRACT_CHARS) -> Tuple[str, bool, int]:
    """Extract PDF text with page limit & char truncation."""
    import pypdf

    reader = pypdf.PdfReader(path)
    total_pages = len(reader.pages)
    if total_pages == 0:
        return f"[PDF: {os.path.basename(path)}] 文档为空（0 页）。", False, 0

    limit_pages = min(total_pages, max_pages)
    parts: List[str] = []
    truncated = total_pages > limit_pages
    char_count = 0

    for idx in range(limit_pages):
        page_text = (reader.pages[idx].extract_text() or "").strip()
        block = f"--- 第 {idx + 1} 页 ---\n{page_text}" if page_text else f"--- 第 {idx + 1} 页 (无提取文本) ---"
        if char_count + len(block) > max_chars:
            remain = max(0, max_chars - char_count)
            if remain > 120:
                parts.append(block[:remain])
            truncated = True
            break
        parts.append(block)
        char_count += len(block)

    text = "\n\n".join(parts)
    if truncated:
        text += (
            f"\n\n[注：PDF 共 {total_pages} 页，当前已展示前段内容。如需查阅后续页面，"
            f"请调用 read_file 读取路径 `{path}` 并指定 start_page / end_page。]"
        )
    return text, truncated, total_pages


def parse_docx_file(path: str, max_chars: int = DEFAULT_MAX_EXTRACT_CHARS) -> Tuple[str, bool]:
    """Zero-dependency DOCX text extraction using stdlib zipfile + XML."""
    with zipfile.ZipFile(path, "r") as zf:
        if "word/document.xml" not in zf.namelist():
            return f"[DOCX: {os.path.basename(path)}] 未找到正文 XML。", False
        xml_content = zf.read("word/document.xml")

    tree = ET.fromstring(xml_content)
    paragraphs: List[str] = []
    for elem in tree.iter():
        if elem.tag.endswith("}p"):
            texts = [t.text for t in elem.iter() if t.tag.endswith("}t") and t.text]
            if texts:
                paragraphs.append("".join(texts))

    full_text = "\n".join(paragraphs).strip()
    if not full_text:
        return f"[DOCX: {os.path.basename(path)}] 文档无文本内容。", False

    truncated = len(full_text) > max_chars
    if truncated:
        full_text = (
            full_text[:max_chars]
            + f"\n\n[注：Word 文档内容较长已截断，完整文件路径 `{path}`，可调用 read_file 继续查看。]"
        )
    return full_text, truncated


def _rows_to_markdown_table(rows: List[List[str]]) -> str:
    if not rows:
        return "*(空工作表)*"
    max_cols = max((len(r) for r in rows), default=0)
    if max_cols == 0:
        return "*(空工作表)*"

    def _fmt_cell(val: Any) -> str:
        s = "" if val is None else str(val)
        return s.replace("\r\n", " ").replace("\n", " ").replace("|", "\\|").strip()

    normalized = [[_fmt_cell(r[c] if c < len(r) else "") for c in range(max_cols)] for r in rows]
    header = normalized[0]
    sep = ["---"] * max_cols
    lines = [
        "| " + " | ".join(header) + " |",
        "| " + " | ".join(sep) + " |",
    ]
    for row in normalized[1:]:
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def _col_letters_to_index(col_ref: str) -> int:
    idx = 0
    for ch in col_ref:
        if "A" <= ch <= "Z":
            idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _parse_xlsx_stdlib(path: str, max_sheets: int = 5, max_rows: int = 80) -> Tuple[List[Tuple[str, List[List[str]]]], bool]:
    """Pure-stdlib .xlsx parser (sharedStrings + workbook + worksheet XML)."""
    sheets_out: List[Tuple[str, List[List[str]]]] = []
    truncated = False

    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in names:
            sst = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst.iter():
                if si.tag.endswith("}si"):
                    txt = "".join(t.text or "" for t in si.iter() if t.tag.endswith("}t"))
                    shared_strings.append(txt)

        sheet_entries: List[Tuple[str, str]] = []
        if "xl/workbook.xml" in names:
            wb = ET.fromstring(zf.read("xl/workbook.xml"))
            rels_map: Dict[str, str] = {}
            if "xl/_rels/workbook.xml.rels" in names:
                rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
                for rel in rels.iter():
                    if rel.tag.endswith("}Relationship"):
                        rid = rel.attrib.get("Id", "")
                        target = rel.attrib.get("Target", "")
                        if rid and target:
                            target = target.lstrip("/")
                            if not target.startswith("xl/"):
                                target = f"xl/{target}"
                            rels_map[rid] = target

            for sh in wb.iter():
                if sh.tag.endswith("}sheet"):
                    sh_name = sh.attrib.get("name", f"Sheet{len(sheet_entries) + 1}")
                    rid = ""
                    for k, v in sh.attrib.items():
                        if k.endswith("}id") or k == "r:id":
                            rid = v
                            break
                    target = rels_map.get(rid) or f"xl/worksheets/sheet{len(sheet_entries) + 1}.xml"
                    if target in names:
                        sheet_entries.append((sh_name, target))

        if not sheet_entries:
            ws_files = sorted(n for n in names if re.match(r"^xl/worksheets/sheet\d+\.xml$", n))
            sheet_entries = [(f"Sheet{i + 1}", f) for i, f in enumerate(ws_files)]

        if len(sheet_entries) > max_sheets:
            truncated = True
            sheet_entries = sheet_entries[:max_sheets]

        for sh_name, ws_path in sheet_entries:
            ws_root = ET.fromstring(zf.read(ws_path))
            rows: List[List[str]] = []
            for row_el in ws_root.iter():
                if not row_el.tag.endswith("}row"):
                    continue
                if len(rows) >= max_rows:
                    truncated = True
                    break
                row_cells: Dict[int, str] = {}
                for c_el in row_el:
                    if not c_el.tag.endswith("}c"):
                        continue
                    ref = c_el.attrib.get("r", "")
                    col_match = re.match(r"^([A-Z]+)", ref)
                    col_idx = _col_letters_to_index(col_match.group(1)) if col_match else len(row_cells)
                    c_type = c_el.attrib.get("t", "")
                    val_str = ""
                    if c_type == "inlineStr":
                        val_str = "".join(t.text or "" for t in c_el.iter() if t.tag.endswith("}t"))
                    else:
                        v_el = next((ch for ch in c_el if ch.tag.endswith("}v")), None)
                        raw_v = v_el.text if v_el is not None and v_el.text is not None else ""
                        if c_type == "s" and raw_v.isdigit():
                            s_idx = int(raw_v)
                            val_str = shared_strings[s_idx] if 0 <= s_idx < len(shared_strings) else raw_v
                        else:
                            val_str = raw_v
                    row_cells[col_idx] = val_str
                if row_cells:
                    max_c = max(row_cells.keys()) + 1
                    row_list = [row_cells.get(i, "") for i in range(max_c)]
                    if any(cell.strip() for cell in row_list):
                        rows.append(row_list)
            sheets_out.append((sh_name, rows))

    return sheets_out, truncated


def parse_xlsx_file(
    path: str,
    max_sheets: int = 5,
    max_rows: int = 80,
    max_chars: int = DEFAULT_MAX_EXTRACT_CHARS,
) -> Tuple[str, bool]:
    """Extract Excel (.xlsx) workbook sheets into Markdown tables."""
    sheets_data: List[Tuple[str, List[List[str]]]] = []
    truncated = False

    try:
        import openpyxl  # type: ignore

        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        try:
            sheet_names = wb.sheetnames
            if len(sheet_names) > max_sheets:
                truncated = True
                sheet_names = sheet_names[:max_sheets]
            for name in sheet_names:
                ws = wb[name]
                rows: List[List[str]] = []
                for r_idx, row in enumerate(ws.iter_rows(values_only=True)):
                    if r_idx >= max_rows:
                        truncated = True
                        break
                    str_row = ["" if v is None else str(v) for v in row]
                    if any(c.strip() for c in str_row):
                        rows.append(str_row)
                sheets_data.append((name, rows))
        finally:
            wb.close()
    except ImportError:
        sheets_data, truncated = _parse_xlsx_stdlib(path, max_sheets=max_sheets, max_rows=max_rows)

    sections: List[str] = []
    for name, rows in sheets_data:
        sections.append(f"### 工作表: {name}\n{_rows_to_markdown_table(rows)}")

    full_text = "\n\n".join(sections).strip() or f"[Excel: {os.path.basename(path)}] 工作簿为空。"
    if len(full_text) > max_chars:
        full_text = full_text[:max_chars]
        truncated = True

    if truncated:
        full_text += f"\n\n[注：Excel 数据较大已做行/表截断，完整文件路径 `{path}`。]"
    return full_text, truncated


def parse_csv_file(
    path: str,
    delimiter: str = ",",
    max_rows: int = 100,
    max_chars: int = DEFAULT_MAX_EXTRACT_CHARS,
) -> Tuple[str, bool]:
    rows: List[List[str]] = []
    truncated = False
    with open(path, "r", encoding="utf-8-sig", errors="replace", newline="") as f:
        reader = csv.reader(f, delimiter=delimiter)
        for idx, row in enumerate(reader):
            if idx >= max_rows:
                truncated = True
                break
            if any(c.strip() for c in row):
                rows.append(row)
    md = _rows_to_markdown_table(rows)
    if len(md) > max_chars:
        md = md[:max_chars]
        truncated = True
    if truncated:
        md += f"\n\n[注：表格行数较多已截断，完整文件路径 `{path}`，可调用 read_file 查看更多。]"
    return md, truncated


def parse_document_file(path: str, max_chars: int = DEFAULT_MAX_EXTRACT_CHARS) -> Dict[str, Any]:
    """Parse any supported document file into structured text + metadata."""
    ext = infer_extension(path)
    if ext == "pdf":
        text, truncated, page_count = parse_pdf_file(path, max_chars=max_chars)
        return {"extracted_text": text, "truncated": truncated, "page_count": page_count}
    if ext == "docx":
        text, truncated = parse_docx_file(path, max_chars=max_chars)
        return {"extracted_text": text, "truncated": truncated, "page_count": None}
    if ext == "xlsx":
        text, truncated = parse_xlsx_file(path, max_chars=max_chars)
        return {"extracted_text": text, "truncated": truncated, "page_count": None}
    if ext in ("csv", "tsv"):
        text, truncated = parse_csv_file(path, delimiter="\t" if ext == "tsv" else ",", max_chars=max_chars)
        return {"extracted_text": text, "truncated": truncated, "page_count": None}

    with open(path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read(max_chars + 1)
    truncated = len(text) > max_chars
    if truncated:
        text = (
            text[:max_chars]
            + f"\n\n[注：文件内容较长已截断，完整文件路径 `{path}`，可调用 read_file 继续阅读。]"
        )
    return {"extracted_text": text, "truncated": truncated, "page_count": None}


def save_uploaded_attachment(
    filename: str,
    raw_bytes: bytes,
    content_type: str = "",
) -> Dict[str, Any]:
    """Validate, persist, and (for documents) extract text for an uploaded attachment."""
    safe_name = _sanitize_filename(filename)
    ext = infer_extension(safe_name)
    kind = classify_attachment(safe_name, content_type)
    if kind == "unsupported":
        raise ValueError(
            f"暂不支持该文件格式（.{ext or 'unknown'}）。支持图片、视频（mp4/webm/mov）、PDF、Word（.docx）、Excel（.xlsx/.csv）及文本代码文件。"
        )

    size_bytes = len(raw_bytes)
    if size_bytes == 0:
        raise ValueError("上传的文件为空。")
    if kind == "image" and size_bytes > MAX_IMAGE_BYTES:
        raise ValueError(f"图片文件过大（{size_bytes // (1024 * 1024)}MB），上限为 {MAX_IMAGE_BYTES // (1024 * 1024)}MB。")
    if kind == "document" and size_bytes > MAX_DOCUMENT_BYTES:
        raise ValueError(f"文档文件过大（{size_bytes // (1024 * 1024)}MB），上限为 {MAX_DOCUMENT_BYTES // (1024 * 1024)}MB。")
    if kind == "video" and size_bytes > MAX_VIDEO_BYTES:
        raise ValueError(f"视频文件过大（{size_bytes // (1024 * 1024)}MB），上限为 {MAX_VIDEO_BYTES // (1024 * 1024)}MB。")

    att_id = f"att_{uuid.uuid4().hex[:12]}"
    mime_type = infer_mime_type(ext, content_type)
    target_dir = get_attachments_dir()
    stored_path = os.path.join(target_dir, f"{att_id}_{safe_name}")
    with open(stored_path, "wb") as f:
        f.write(raw_bytes)

    result: Dict[str, Any] = {
        "id": att_id,
        "name": safe_name,
        "kind": kind,
        "ext": ext,
        "mime_type": mime_type,
        "size_bytes": size_bytes,
        "stored_path": stored_path,
    }

    if kind == "image":
        b64 = base64.b64encode(raw_bytes).decode("utf-8")
        result["data_url"] = f"data:{mime_type};base64,{b64}"
    elif kind == "document":
        parsed = parse_document_file(stored_path)
        result["extracted_text"] = parsed["extracted_text"]
        result["truncated"] = parsed["truncated"]
        if parsed.get("page_count") is not None:
            result["page_count"] = parsed["page_count"]

    return result


def encode_file_as_data_url(stored_path: str, mime_type: str) -> str:
    with open(stored_path, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("utf-8")
    return f"data:{mime_type};base64,{b64}"


def order_multimodal_media_first(items: List[Any]) -> List[Any]:
    """确保多模态 content 数组中所有 image_url / video_url 块排在最前面，text 等文本块排在后面。"""
    media = [
        it for it in items
        if isinstance(it, dict) and it.get("type") in ("image_url", "video_url")
    ]
    others = [
        it for it in items
        if not (isinstance(it, dict) and it.get("type") in ("image_url", "video_url"))
    ]
    return media + others


def build_multimodal_message_content(
    base_content: Any,
    images: Optional[List[str]] = None,
    attachments: Optional[List[Dict[str, Any]]] = None,
    *,
    is_latest_user_turn: bool = True,
    supports_video: bool = False,
) -> Any:
    """
    将单条消息的文本、旧版 images 与新版 attachments 统一组装为 OpenAI 兼容 content。
    - 最新一轮用户消息：注入 image_url / video_url（当 supports_video=True）与文档正文块。
    - 历史轮次消息：裁剪大体积 video_url 载荷为轻量占位提示，避免多轮对话上下文与内存爆炸。
    """
    att_list = [a for a in (attachments or []) if isinstance(a, dict)]
    img_list = [i for i in (images or []) if isinstance(i, str) and i.strip()]

    if not att_list and not img_list:
        if isinstance(base_content, list):
            if not is_latest_user_turn:
                # 历史轮次安全裁剪可能残留的 video_url
                pruned = []
                for sub in base_content:
                    if isinstance(sub, dict) and sub.get("type") == "video_url":
                        pruned.append({"type": "text", "text": "[已发送视频附件（历史轮次已省略原始视频流）]"})
                    else:
                        pruned.append(sub)
                return order_multimodal_media_first(pruned)
            return order_multimodal_media_first(base_content)
        return base_content

    text_parts: List[str] = []
    media_blocks: List[Dict[str, Any]] = []

    if isinstance(base_content, str):
        if base_content:
            text_parts.append(base_content)
    elif isinstance(base_content, list):
        for sub in base_content:
            if isinstance(sub, dict):
                stype = sub.get("type")
                if stype == "text" and sub.get("text"):
                    text_parts.append(str(sub.get("text")))
                elif stype == "image_url":
                    media_blocks.append(sub)
                elif stype == "video_url":
                    if is_latest_user_turn:
                        media_blocks.append(sub)
                    else:
                        text_parts.append("[已发送视频附件（历史轮次已省略原始视频流）]")

    # 兼容旧版 images 字段
    seen_image_urls = {
        b.get("image_url", {}).get("url")
        for b in media_blocks
        if b.get("type") == "image_url"
    }
    for img_url in img_list:
        if img_url not in seen_image_urls:
            media_blocks.append({"type": "image_url", "image_url": {"url": img_url}})
            seen_image_urls.add(img_url)

    # 处理新版统一 attachments
    for att in att_list:
        kind = (att.get("kind") or "").lower()
        name = att.get("name") or "attachment"
        stored_path = att.get("stored_path") or ""
        mime_type = att.get("mime_type") or infer_mime_type(infer_extension(name))

        if kind == "image":
            data_url = att.get("data_url") or ""
            if not data_url and stored_path and os.path.isfile(stored_path):
                data_url = encode_file_as_data_url(stored_path, mime_type)
            if data_url and data_url not in seen_image_urls:
                media_blocks.append({"type": "image_url", "image_url": {"url": data_url}})
                seen_image_urls.add(data_url)

        elif kind == "video":
            if not is_latest_user_turn:
                text_parts.append(f"[已发送视频附件: {name}]")
                continue
            if not supports_video:
                raise ValueError(
                    f"当前激活的模型暂未启用视频理解能力，无法直接发送视频「{name}」。"
                    "请切换至支持原生视频的模型（如 Qwen4-35B / Gemini），或在「模型与 API」中开启「支持视频输入」。"
                )
            video_url = att.get("video_url") or att.get("data_url") or ""
            if not video_url and stored_path and os.path.isfile(stored_path):
                video_url = encode_file_as_data_url(stored_path, mime_type)
            if not video_url:
                raise ValueError(f"视频附件「{name}」文件不存在或已失效，请重新上传。")
            media_blocks.append({"type": "video_url", "video_url": {"url": video_url}})

        elif kind == "document":
            if not is_latest_user_turn:
                path_hint = f" (路径: {stored_path})" if stored_path else ""
                text_parts.append(f"[已附文档: {name}{path_hint}]")
                continue
            extracted = att.get("extracted_text")
            if extracted is None and stored_path and os.path.isfile(stored_path):
                extracted = parse_document_file(stored_path)["extracted_text"]
            extracted = extracted or "(文档无可读文本内容)"
            path_attr = f' path="{stored_path}"' if stored_path else ""
            text_parts.append(f'<attached_document name="{name}"{path_attr}>\n{extracted}\n</attached_document>')

    merged_text = "\n\n".join(p for p in text_parts if p).strip()
    if media_blocks:
        has_video = any(b.get("type") == "video_url" for b in media_blocks)
        fallback_prompt = "请分析这段视频内容" if has_video else "请看这张图片"
        return order_multimodal_media_first(
            media_blocks + [{"type": "text", "text": merged_text or fallback_prompt}]
        )
    return merged_text
