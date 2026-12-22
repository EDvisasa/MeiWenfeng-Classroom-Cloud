"""
RAG 客户端接缝模块 —— 统一暴露本地内嵌 ChromaDB 向量知识库深模块 (`ChromaRAGClient`)。

经 Deletion Test 收敛（2026-12-22）：历史 `ragflow` 与未启用的 `ExternalRAGClient` 假想适配器已移除，
保留 `RAGClient` 契约与 `get_rag_client()` 单点入口以供全库调用方与单元测试统一注入。
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional


class RAGClient(ABC):
    """统一的 RAG 客户端抽象契约（由 ChromaRAGClient 与测试 Fake 实现）。"""

    @abstractmethod
    def sync_knowledge(
        self,
        files_content: Dict[str, str],
        dataset_name: str = "Classroom_Knowledge",
        course_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pass

    @abstractmethod
    def get_sync_status(self, dataset_name: str = "Classroom_Knowledge") -> Dict[str, Any]:
        pass

    @abstractmethod
    def retrieve(
        self,
        query: str,
        dataset_names: Optional[List[str]] = None,
        n_results: int = 4,
        course_id: Optional[str] = None,
        where: Optional[Dict[str, Any]] = None,
    ) -> List[str]:
        pass

    @abstractmethod
    def save_memory(
        self,
        user_msg: str,
        assistant_msg: str,
        level: int = 0,
        session_id: Optional[str] = None,
    ) -> Any:
        pass

    @abstractmethod
    def delete_memory(self, doc_id: str) -> bool:
        pass

    @abstractmethod
    def retrieve_memory(self, query: str, n_results: int = 3) -> List[str]:
        pass


def get_rag_config() -> Dict[str, Any]:
    """返回归一化后的本地 ChromaDB 配置（兼容历史数据库中的 ragflow/external 残余值）。"""
    return {
        "id": 1,
        "backend_type": "chromadb",
    }


def get_rag_client() -> RAGClient:
    """直接返回唯一的本地内嵌 ChromaDB 深模块实例（零多余 SQLite 查询）。"""
    from backend.services.chroma_client import chroma_rag_client
    return chroma_rag_client
