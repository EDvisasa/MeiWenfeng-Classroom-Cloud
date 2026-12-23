import io
import os
import zipfile
import pytest
from pypdf import PdfWriter

from backend.services.attachment_service import (
    save_uploaded_attachment,
    build_multimodal_message_content,
    parse_xlsx_file,
    parse_docx_file,
    is_video_capable_model_name,
)
from backend.services.agent_executor import build_reasoning_request_params
from backend.services.context_manager import _extract_file_contents, _order_images_first
from backend.routers.models import resolve_max_tokens, VALID_REASONING_EFFORTS


def _make_minimal_docx_bytes(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "word/document.xml",
            (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                f"<w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>"
            ),
        )
    return buf.getvalue()


def _make_minimal_xlsx_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "xl/workbook.xml",
            (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets><sheet name="成绩单" sheetId="1" r:id="rId1"/></sheets></workbook>'
            ),
        )
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                "</Relationships>"
            ),
        )
        zf.writestr(
            "xl/sharedStrings.xml",
            (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">'
                "<si><t>姓名</t></si><si><t>分数</t></si><si><t>张三</t></si></sst>"
            ),
        )
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                "<sheetData>"
                '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
                '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>96</v></c></row>'
                "</sheetData></worksheet>"
            ),
        )
    return buf.getvalue()


def _make_minimal_pdf_bytes() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_save_and_parse_docx_xlsx_csv_pdf(tmp_path, monkeypatch):
    monkeypatch.setenv("CLASSROOM_ATTACHMENTS_DIR", str(tmp_path))

    docx_info = save_uploaded_attachment("notes.docx", _make_minimal_docx_bytes("信号与系统核心笔记"))
    assert docx_info["kind"] == "document"
    assert "信号与系统核心笔记" in docx_info["extracted_text"]

    xlsx_info = save_uploaded_attachment("scores.xlsx", _make_minimal_xlsx_bytes())
    assert xlsx_info["kind"] == "document"
    assert "工作表: 成绩单" in xlsx_info["extracted_text"]
    assert "| 姓名 | 分数 |" in xlsx_info["extracted_text"]
    assert "| 张三 | 96 |" in xlsx_info["extracted_text"]

    csv_info = save_uploaded_attachment("table.csv", "col1,col2\nalpha,42\n".encode("utf-8"))
    assert "| col1 | col2 |" in csv_info["extracted_text"]
    assert "| alpha | 42 |" in csv_info["extracted_text"]

    pdf_info = save_uploaded_attachment("blank.pdf", _make_minimal_pdf_bytes())
    assert pdf_info["kind"] == "document"
    assert pdf_info["page_count"] == 1


def test_video_attachment_latest_vs_history_and_guard(tmp_path, monkeypatch):
    monkeypatch.setenv("CLASSROOM_ATTACHMENTS_DIR", str(tmp_path))
    vid_info = save_uploaded_attachment("demo.mp4", b"\x00\x00\x00\x18ftypmp42demo", "video/mp4")
    assert vid_info["kind"] == "video"
    assert os.path.isfile(vid_info["stored_path"])

    # Non-video model raises clean ValueError
    with pytest.raises(ValueError, match="未启用视频理解能力"):
        build_multimodal_message_content(
            "帮我总结这段视频",
            attachments=[vid_info],
            is_latest_user_turn=True,
            supports_video=False,
        )

    # Video-capable model emits video_url BEFORE text
    latest_content = build_multimodal_message_content(
        "帮我总结这段视频",
        attachments=[vid_info],
        is_latest_user_turn=True,
        supports_video=True,
    )
    assert isinstance(latest_content, list)
    assert latest_content[0]["type"] == "video_url"
    assert latest_content[0]["video_url"]["url"].startswith("data:video/mp4;base64,")
    assert latest_content[1]["type"] == "text"

    # Historical turns prune video_url to lightweight placeholder
    hist_content = build_multimodal_message_content(
        "之前发的视频",
        attachments=[vid_info],
        is_latest_user_turn=False,
        supports_video=True,
    )
    assert isinstance(hist_content, str)
    assert "[已发送视频附件: demo.mp4]" in hist_content


def test_qwen4_xhigh_1m_context_and_prefix_extract():
    assert "xhigh" in VALID_REASONING_EFFORTS
    assert build_reasoning_request_params("xhigh") == {"reasoning_effort": "xhigh"}
    assert resolve_max_tokens("Qwen4-35B-A3B", "qwen4-35b-a3b", "http://127.0.0.1:8000/v1", None) == 1048576
    assert is_video_capable_model_name("Qwen4-35B-A3B", "") is True
    assert is_video_capable_model_name("deepseek-chat", "") is False

    extracted, cleaned = _extract_file_contents(
        '请帮我总结 <attached_document name="a.pdf">\nPDF内容\n</attached_document>'
    )
    assert "<attached_document" in extracted
    assert "请帮我总结" in cleaned

    ordered = _order_images_first([
        {"type": "text", "text": "hi"},
        {"type": "video_url", "video_url": {"url": "data:video/mp4;base64,abc"}},
        {"type": "image_url", "image_url": {"url": "data:image/png;base64,xyz"}},
    ])
    assert [x["type"] for x in ordered] == ["video_url", "image_url", "text"]
