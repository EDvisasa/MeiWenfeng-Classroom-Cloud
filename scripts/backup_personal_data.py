"""
MeiWenfeng-Classroom 私人数据一键安全热备脚本
------------------------------------------------
特点：
1. 使用 SQLite 原生 online `.backup()` API，即使后端服务正在运行也能安全热备，绝不拷坏数据库；
2. 仅备份真正不可再生的核心源数据：`backend/classroom.db` + `data/`（自动跳过可重建的 `rag_index/`）；
3. 手动快照（`mwf_backup_YYYYMMDD_HHMMSS.zip`）与每日自动快照（`mwf_auto_YYYYMMDD.zip`）完全独立循环，互不覆盖；
4. 每日自动备份内置内容指纹校验（SHA-256）：若当日已备或数据无变化则静默跳过，避免冗余快照；
5. 目标目录默认自动识别 `%USERPROFILE%/OneDrive/Backups/MeiWenfeng-Classroom`，无 OneDrive 时降级至 `~/Backups/MeiWenfeng-Classroom`。

用法示例：
  .venv\\Scripts\\python.exe scripts\\backup_personal_data.py
  .venv\\Scripts\\python.exe scripts\\backup_personal_data.py --auto
  .venv\\Scripts\\python.exe scripts\\backup_personal_data.py --dest "D:\\MyBackups\\MeiWenfeng-Classroom" --keep 10
"""

import argparse
import hashlib
import json
import os
import sqlite3
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional


REPO_ROOT = Path(__file__).resolve().parent.parent
DB_SOURCE = REPO_ROOT / "backend" / "classroom.db"
DATA_DIR = REPO_ROOT / "data"
AUTO_STATE_FILENAME = ".mwf_auto_backup_state.json"


def _resolve_default_dest() -> Path:
    onedrive_root = Path(os.path.expandvars(r"%USERPROFILE%\OneDrive"))
    if onedrive_root.exists():
        return onedrive_root / "Backups" / "MeiWenfeng-Classroom"
    return Path.home() / "Backups" / "MeiWenfeng-Classroom"


DEFAULT_DEST = _resolve_default_dest()


def hot_backup_sqlite(src_db: Path, dst_db: Path) -> None:
    """Safely hot-backup a live SQLite database using the native backup API."""
    src_conn = sqlite3.connect(f"file:{src_db}?mode=ro", uri=True, timeout=30.0)
    dst_conn = sqlite3.connect(str(dst_db))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()


def _hash_file_chunks(path: Path, hasher: "hashlib._Hash") -> None:
    with open(path, "rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            hasher.update(chunk)


def compute_source_fingerprint(db_path: Optional[Path] = None, data_dir: Optional[Path] = None) -> str:
    """Computes a deterministic SHA-256 fingerprint of classroom.db + data/ (excluding .git)."""
    src_db = db_path or DB_SOURCE
    src_data = data_dir or DATA_DIR
    h = hashlib.sha256()

    if src_db.exists():
        h.update(b"DB:")
        _hash_file_chunks(src_db, h)
    else:
        h.update(b"DB:MISSING")

    if src_data.exists():
        files = sorted(
            (p for p in src_data.rglob("*") if p.is_file() and ".git" not in p.relative_to(src_data).parts),
            key=lambda p: str(p.relative_to(src_data)).replace("\\", "/"),
        )
        for fp in files:
            rel = str(fp.relative_to(src_data)).replace("\\", "/")
            h.update(f"FILE:{rel}:".encode("utf-8"))
            _hash_file_chunks(fp, h)

    return h.hexdigest()


def _prune_old_backups(dest_dir: Path, pattern: str, keep: int) -> None:
    if keep <= 0:
        return
    existing = sorted(
        dest_dir.glob(pattern),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for stale in existing[keep:]:
        try:
            stale.unlink()
        except OSError:
            pass


def create_backup(
    dest_dir: Path,
    keep: int = 10,
    *,
    kind: str = "manual",
    now: Optional[datetime] = None,
) -> Path:
    """Creates a hot-backup zip snapshot. kind='manual' -> mwf_backup_YYYYMMDD_HHMMSS.zip; kind='auto' -> mwf_auto_YYYYMMDD.zip."""
    if not DB_SOURCE.exists():
        raise FileNotFoundError(f"未找到数据库文件: {DB_SOURCE}")

    dest_dir.mkdir(parents=True, exist_ok=True)
    current = now or datetime.now()
    if kind == "auto":
        filename = f"mwf_auto_{current.strftime('%Y%m%d')}.zip"
        prune_pattern = "mwf_auto_*.zip"
    else:
        filename = f"mwf_backup_{current.strftime('%Y%m%d_%H%M%S')}.zip"
        prune_pattern = "mwf_backup_*.zip"

    zip_path = dest_dir / filename

    with tempfile.TemporaryDirectory(prefix="mwf_hot_bak_") as tmp_dir:
        tmp_db = Path(tmp_dir) / "classroom.db"
        hot_backup_sqlite(DB_SOURCE, tmp_db)

        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            zf.write(tmp_db, arcname="backend/classroom.db")

            if DATA_DIR.exists():
                for file_path in DATA_DIR.rglob("*"):
                    if not file_path.is_file():
                        continue
                    rel = file_path.relative_to(REPO_ROOT)
                    if ".git" in rel.parts:
                        continue
                    zf.write(file_path, arcname=str(rel).replace("\\", "/"))

    _prune_old_backups(dest_dir, prune_pattern, keep)
    return zip_path


def run_auto_backup_if_needed(
    dest_dir: Path,
    keep: int = 10,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Daily automatic backup with change detection:
    - At most once per calendar day (`mwf_auto_YYYYMMDD.zip`);
    - Skips if source fingerprint (classroom.db + data/) has not changed since the last auto backup;
    - Keeps up to `keep` (default 10) rolling daily auto snapshots independently from manual backups.
    """
    if not DB_SOURCE.exists():
        return {"status": "skipped_missing_db", "reason": "数据库文件不存在"}

    dest_dir.mkdir(parents=True, exist_ok=True)
    current = now or datetime.now()
    today_str = current.strftime("%Y-%m-%d")
    today_zip = dest_dir / f"mwf_auto_{current.strftime('%Y%m%d')}.zip"
    state_file = dest_dir / AUTO_STATE_FILENAME

    prev_state: Dict[str, Any] = {}
    if state_file.exists():
        try:
            prev_state = json.loads(state_file.read_text(encoding="utf-8"))
        except Exception:
            prev_state = {}

    if prev_state.get("last_date") == today_str and today_zip.exists():
        return {
            "status": "skipped_today",
            "reason": "今日已完成自动备份",
            "file": today_zip.name,
        }

    current_fp = compute_source_fingerprint()
    if prev_state.get("last_fingerprint") == current_fp and prev_state.get("last_file"):
        last_file_path = dest_dir / prev_state["last_file"]
        if last_file_path.exists():
            return {
                "status": "skipped_unchanged",
                "reason": "核心数据无变化，跳过本次自动备份",
                "file": prev_state["last_file"],
            }

    zip_path = create_backup(dest_dir=dest_dir, keep=keep, kind="auto", now=current)
    size_mb = round(zip_path.stat().st_size / (1024 * 1024), 2)

    new_state = {
        "last_date": today_str,
        "last_fingerprint": current_fp,
        "last_file": zip_path.name,
        "last_run_at": current.strftime("%Y-%m-%d %H:%M:%S"),
    }
    try:
        state_file.write_text(json.dumps(new_state, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass

    return {
        "status": "created",
        "file": zip_path.name,
        "path": str(zip_path),
        "size_mb": size_mb,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="随身课堂核心记忆与讲义一键安全热备")
    parser.add_argument(
        "--dest",
        type=str,
        default=os.environ.get("MWF_BACKUP_DIR", str(DEFAULT_DEST)),
        help="备份输出目录（默认 OneDrive/Backups/MeiWenfeng-Classroom）",
    )
    parser.add_argument(
        "--keep",
        type=int,
        default=10,
        help="滚动保留的最近备份份数（默认 10 份）",
    )
    parser.add_argument(
        "--auto",
        action="store_true",
        help="按每日自动备份模式运行（无变化跳过，独立循环）",
    )
    args = parser.parse_args()

    dest_dir = Path(args.dest).expanduser()
    if args.auto:
        res = run_auto_backup_if_needed(dest_dir=dest_dir, keep=args.keep)
        print(f"[AUTO] {res}")
    else:
        zip_path = create_backup(dest_dir=dest_dir, keep=args.keep, kind="manual")
        size_mb = zip_path.stat().st_size / (1024 * 1024)
        print(f"[OK] 备份完成: {zip_path} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
