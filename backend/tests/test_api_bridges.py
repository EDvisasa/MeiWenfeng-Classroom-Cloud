import os
import pytest
from fastapi.testclient import TestClient
from fastapi import FastAPI
from backend.routers.course import router as course_router

# 构造极简的隔离 FastAPI 实例，避免拉起主项目时加载 ChromaDB
app = FastAPI()
app.include_router(course_router)
client = TestClient(app)

@pytest.fixture(autouse=True)
def setup_test_environment(mock_db_path, isolate_materials_dir):
    # 1. 隔离数据库：复用 conftest.py 的快照测试库 mock_db_path
    # 2. 隔离文件系统：复用 conftest.py 的 isolate_materials_dir（默认落于 daily/default/）
    from pathlib import Path
    from backend.services.materials_manager import MaterialsManager

    materials_dir = Path(MaterialsManager._get_materials_dir("default"))
    (materials_dir / "Lessons").mkdir(parents=True, exist_ok=True)
    (materials_dir / "LDRs").mkdir(parents=True, exist_ok=True)
    (materials_dir / "References").mkdir(parents=True, exist_ok=True)
    (materials_dir / "Settings").mkdir(parents=True, exist_ok=True)
    
    yield

def test_status_endpoint_returns_mission_and_tree():
    """测试行为 1：状态大动脉（聚合查询）验证"""
    response = client.get("/api/chat/status")
    assert response.status_code == 200
    data = response.json()
    
    # 验证模块存在
    assert "mission" in data
    assert "knowledge_tree" in data
    
    # 验证树结构分类（不一定有文件，但四大金刚目录必须存在）
    tree = data["knowledge_tree"]
    categories = [node["category"] for node in tree]
    assert "Lessons" in categories
    assert "LDRs" in categories
    assert "References" in categories
    assert "Settings" in categories

def test_materials_content_success():
    """测试行为 2：按需文本拉取验证"""
    from pathlib import Path
    from backend.services.materials_manager import MaterialsManager

    # Arrange：在物理文件系统中植入一篇《TDD 测试讲义.md》
    test_file = Path(MaterialsManager._get_materials_dir("default")) / "Lessons" / "TDD_Tutorial.md"
    test_content = "# TDD is awesome\nWrite tests first!"
    test_file.write_text(test_content, encoding="utf-8")
    
    # Act
    response = client.get("/api/chat/materials/content?path=Lessons/TDD_Tutorial.md")
    
    # Assert
    assert response.status_code == 200
    assert response.json()["content"] == test_content

def test_materials_content_directory_traversal():
    """测试行为 3：恶意目录穿透防范"""
    # Act
    response = client.get("/api/chat/materials/content?path=../../../main.py")
    
    # Assert
    assert response.status_code == 403
    assert "Forbidden" in response.json()["detail"]
