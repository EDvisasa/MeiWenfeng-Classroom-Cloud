import json
import logging
import os
import subprocess
import sys
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException, Query

from scripts.backup_personal_data import (
    DATA_DIR,
    DB_SOURCE,
    DEFAULT_DEST,
    REPO_ROOT,
    create_backup,
    run_auto_backup_if_needed,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/backup", tags=["backup"])

PREFS_FILE = REPO_ROOT / "backend" / ".backup_prefs.json"
_scheduler_started = False
_scheduler_lock = threading.Lock()
_last_auto_result: Optional[Dict[str, Any]] = None


def _load_prefs() -> Dict[str, Any]:
    defaults = {
        "dest": "",
        "manual_keep": 10,
        "auto_enabled": True,
        "auto_keep": 10,
    }
    if not PREFS_FILE.exists():
        return defaults
    try:
        raw = json.loads(PREFS_FILE.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            defaults.update({k: v for k, v in raw.items() if k in defaults})
    except Exception:
        pass
    return defaults


def _save_prefs(updates: Dict[str, Any]) -> Dict[str, Any]:
    cur = _load_prefs()
    if "dest" in updates and isinstance(updates["dest"], str):
        cur["dest"] = updates["dest"].strip()
    if "auto_enabled" in updates:
        cur["auto_enabled"] = bool(updates["auto_enabled"])
    for key in ("manual_keep", "auto_keep"):
        if key in updates:
            try:
                cur[key] = max(1, min(100, int(updates[key])))
            except (TypeError, ValueError):
                pass
    try:
        PREFS_FILE.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError as e:
        logger.warning(f"Failed to persist backup prefs: {e}")
    return cur


def _resolve_dest_path(raw_dest: Optional[str]) -> Path:
    if raw_dest and raw_dest.strip():
        expanded = os.path.expandvars(raw_dest.strip())
        return Path(expanded).expanduser()
    prefs = _load_prefs()
    if prefs.get("dest"):
        expanded = os.path.expandvars(str(prefs["dest"]).strip())
        return Path(expanded).expanduser()
    return DEFAULT_DEST


def _list_snapshots_by_pattern(dest_dir: Path, pattern: str, kind: str) -> List[Dict[str, Any]]:
    if not dest_dir.exists() or not dest_dir.is_dir():
        return []
    snaps = sorted(
        dest_dir.glob(pattern),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    items: List[Dict[str, Any]] = []
    for p in snaps:
        try:
            st = p.stat()
            items.append({
                "name": p.name,
                "kind": kind,
                "size_mb": round(st.st_size / (1024 * 1024), 2),
                "mtime": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
            })
        except OSError:
            continue
    return items


def _list_all_snapshots(dest_dir: Path) -> Dict[str, List[Dict[str, Any]]]:
    manual = _list_snapshots_by_pattern(dest_dir, "mwf_backup_*.zip", "manual")
    auto = _list_snapshots_by_pattern(dest_dir, "mwf_auto_*.zip", "auto")
    combined = sorted(manual + auto, key=lambda x: x["mtime"], reverse=True)
    return {"snapshots": combined, "manual_snapshots": manual, "auto_snapshots": auto}


def _calc_source_sizes() -> Dict[str, float]:
    db_mb = round(DB_SOURCE.stat().st_size / (1024 * 1024), 2) if DB_SOURCE.exists() else 0.0
    data_bytes = 0
    if DATA_DIR.exists():
        for fp in DATA_DIR.rglob("*"):
            if fp.is_file() and ".git" not in fp.parts:
                try:
                    data_bytes += fp.stat().st_size
                except OSError:
                    pass
    data_mb = round(data_bytes / (1024 * 1024), 2)
    return {"db_size_mb": db_mb, "data_size_mb": data_mb}


def start_daily_auto_backup_scheduler() -> None:
    """Starts a lightweight background daemon thread checking daily auto-backup once at startup and every 6 hours."""
    global _scheduler_started
    with _scheduler_lock:
        if _scheduler_started:
            return
        _scheduler_started = True

    def _loop() -> None:
        global _last_auto_result
        stop_evt = threading.Event()
        # Wait 15s after server boot so startup stays instant
        stop_evt.wait(15.0)
        while True:
            try:
                prefs = _load_prefs()
                if prefs.get("auto_enabled", True):
                    target_dir = _resolve_dest_path(prefs.get("dest"))
                    keep = int(prefs.get("auto_keep", 10))
                    res = run_auto_backup_if_needed(dest_dir=target_dir, keep=keep)
                    _last_auto_result = res
                    if res.get("status") == "created":
                        logger.info(f"[AutoBackup] Daily snapshot created: {res.get('file')} ({res.get('size_mb')} MB)")
            except Exception as e:
                logger.warning(f"[AutoBackup] Background check error: {e}")
            stop_evt.wait(6 * 3600)

    t = threading.Thread(target=_loop, name="mwf-daily-auto-backup", daemon=True)
    t.start()


@router.get("/status")
def get_backup_status(dest: Optional[str] = Query(default=None)):
    """返回源数据体积、默认/当前备份目录、自动备份配置及手动/自动快照列表。"""
    prefs = _load_prefs()
    target_dir = _resolve_dest_path(dest)
    sizes = _calc_source_sizes()
    snaps = _list_all_snapshots(target_dir)
    return {
        "default_dest": str(DEFAULT_DEST),
        "resolved_dest": str(target_dir),
        "db_size_mb": sizes["db_size_mb"],
        "data_size_mb": sizes["data_size_mb"],
        "auto_enabled": prefs["auto_enabled"],
        "manual_keep": prefs["manual_keep"],
        "auto_keep": prefs["auto_keep"],
        "last_auto_result": _last_auto_result,
        **snaps,
    }


@router.post("/prefs")
def update_backup_prefs(payload: Dict[str, Any] = Body(default_factory=dict)):
    """保存本机备份偏好设置（目标目录、手动/自动保留份数、每日自动热备开关）。"""
    saved = _save_prefs(payload if isinstance(payload, dict) else {})
    target_dir = _resolve_dest_path(saved.get("dest"))
    return {
        "status": "ok",
        "resolved_dest": str(target_dir),
        **saved,
        **_list_all_snapshots(target_dir),
    }


@router.post("/run")
def run_backup(payload: Dict[str, Any] = Body(default_factory=dict)):
    """执行一次手动 SQLite 在线安全热备（mwf_backup_*.zip）并滚动清理旧手动快照。"""
    raw_dest = payload.get("dest") if isinstance(payload, dict) else None
    raw_keep = payload.get("keep", _load_prefs().get("manual_keep", 10)) if isinstance(payload, dict) else 10
    try:
        keep = max(1, min(100, int(raw_keep)))
    except (TypeError, ValueError):
        keep = 10

    target_dir = _resolve_dest_path(raw_dest)
    try:
        zip_path = create_backup(dest_dir=target_dir, keep=keep, kind="manual")
        size_mb = round(zip_path.stat().st_size / (1024 * 1024), 2)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"热备失败: {e}")

    return {
        "status": "success",
        "file": zip_path.name,
        "path": str(zip_path),
        "size_mb": size_mb,
        "resolved_dest": str(target_dir),
        **_list_all_snapshots(target_dir),
    }


@router.post("/run_auto")
def trigger_auto_backup(payload: Dict[str, Any] = Body(default_factory=dict)):
    """按每日自动备份策略执行一次检查（当日已备或无变化自动跳过，独立 10 份循环）。"""
    global _last_auto_result
    raw_dest = payload.get("dest") if isinstance(payload, dict) else None
    raw_keep = payload.get("keep", _load_prefs().get("auto_keep", 10)) if isinstance(payload, dict) else 10
    try:
        keep = max(1, min(100, int(raw_keep)))
    except (TypeError, ValueError):
        keep = 10

    target_dir = _resolve_dest_path(raw_dest)
    res = run_auto_backup_if_needed(dest_dir=target_dir, keep=keep)
    _last_auto_result = res
    return {
        **res,
        "resolved_dest": str(target_dir),
        **_list_all_snapshots(target_dir),
    }


@router.post("/open_dir")
def open_backup_dir(payload: Dict[str, Any] = Body(default_factory=dict)):
    """在本机文件管理器中打开备份目录。"""
    raw_dest = payload.get("dest") if isinstance(payload, dict) else None
    target_dir = _resolve_dest_path(raw_dest)
    target_dir.mkdir(parents=True, exist_ok=True)
    try:
        if sys.platform.startswith("win"):
            os.startfile(str(target_dir))  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(target_dir)])
        else:
            subprocess.Popen(["xdg-open", str(target_dir)])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"无法打开目录: {e}")
    return {"status": "ok", "resolved_dest": str(target_dir)}
