import sqlite3
import zipfile
from unittest.mock import patch
from fastapi.testclient import TestClient


def test_backup_router_status_and_run_isolated(tmp_path):
    """ISSUE-107: /api/backup/status and /api/backup/run hot-backup isolated DB + data dir and enforce retention."""
    fake_db = tmp_path / "classroom.db"
    conn = sqlite3.connect(str(fake_db))
    conn.execute("CREATE TABLE demo (id INTEGER PRIMARY KEY, note TEXT)")
    conn.execute("INSERT INTO demo (note) VALUES ('hello backup')")
    conn.commit()
    conn.close()

    fake_data = tmp_path / "data"
    (fake_data / "materials").mkdir(parents=True)
    (fake_data / "materials" / "note.md").write_text("# 备份测试\n内容", encoding="utf-8")

    dest_dir = tmp_path / "onedrive_backups"

    from backend.main import app
    client = TestClient(app)

    with patch("scripts.backup_personal_data.DB_SOURCE", fake_db), \
         patch("scripts.backup_personal_data.DATA_DIR", fake_data), \
         patch("scripts.backup_personal_data.REPO_ROOT", tmp_path), \
         patch("backend.routers.backup.DB_SOURCE", fake_db), \
         patch("backend.routers.backup.DATA_DIR", fake_data):

        r_status = client.get("/api/backup/status", params={"dest": str(dest_dir)})
        assert r_status.status_code == 200
        s_data = r_status.json()
        assert s_data["resolved_dest"] == str(dest_dir)
        assert s_data["snapshots"] == []

        r_run = client.post("/api/backup/run", json={"dest": str(dest_dir), "keep": 5})
        assert r_run.status_code == 200
        run_data = r_run.json()
        assert run_data["status"] == "success"
        assert run_data["file"].startswith("mwf_backup_")
        assert len(run_data["snapshots"]) == 1

        zip_file = dest_dir / run_data["file"]
        assert zip_file.exists()
        with zipfile.ZipFile(zip_file, "r") as zf:
            names = set(zf.namelist())
            assert "backend/classroom.db" in names
            assert "data/materials/note.md" in names


def test_daily_auto_backup_skips_when_unchanged_and_separates_from_manual(tmp_path):
    """ISSUE-107: daily auto backup (mwf_auto_YYYYMMDD.zip) skips unchanged data, rotates independently of manual backups."""
    from datetime import datetime
    from scripts import backup_personal_data as bp

    fake_db = tmp_path / "classroom.db"
    conn = sqlite3.connect(str(fake_db))
    conn.execute("CREATE TABLE demo (id INTEGER PRIMARY KEY, note TEXT)")
    conn.execute("INSERT INTO demo (note) VALUES ('day1')")
    conn.commit()
    conn.close()

    fake_data = tmp_path / "data"
    (fake_data / "materials").mkdir(parents=True)
    (fake_data / "materials" / "a.md").write_text("v1", encoding="utf-8")

    dest_dir = tmp_path / "backups"

    with patch.object(bp, "DB_SOURCE", fake_db), \
         patch.object(bp, "DATA_DIR", fake_data), \
         patch.object(bp, "REPO_ROOT", tmp_path):

        # 1. Manual backup
        manual_zip = bp.create_backup(dest_dir, keep=10, kind="manual", now=datetime(2026, 12, 27, 10, 0, 0))
        assert manual_zip.name == "mwf_backup_20261227_100000.zip"

        # 2. First auto backup on day 1 -> created
        r1 = bp.run_auto_backup_if_needed(dest_dir, keep=2, now=datetime(2026, 12, 27, 11, 0, 0))
        assert r1["status"] == "created"
        assert r1["file"] == "mwf_auto_20261227.zip"

        # 3. Same day again -> skipped_today
        r2 = bp.run_auto_backup_if_needed(dest_dir, keep=2, now=datetime(2026, 12, 27, 18, 0, 0))
        assert r2["status"] == "skipped_today"

        # 4. Next day with NO data changes -> skipped_unchanged
        r3 = bp.run_auto_backup_if_needed(dest_dir, keep=2, now=datetime(2026, 12, 28, 9, 0, 0))
        assert r3["status"] == "skipped_unchanged"
        assert not (dest_dir / "mwf_auto_20261228.zip").exists()

        # 5. Day 2 with data change -> created; Day 3 with data change -> created and prunes oldest auto while preserving manual!
        (fake_data / "materials" / "a.md").write_text("v2", encoding="utf-8")
        r4 = bp.run_auto_backup_if_needed(dest_dir, keep=2, now=datetime(2026, 12, 28, 12, 0, 0))
        assert r4["status"] == "created"
        assert r4["file"] == "mwf_auto_20261228.zip"

        (fake_data / "materials" / "a.md").write_text("v3", encoding="utf-8")
        r5 = bp.run_auto_backup_if_needed(dest_dir, keep=2, now=datetime(2026, 12, 29, 12, 0, 0))
        assert r5["status"] == "created"
        assert r5["file"] == "mwf_auto_20261229.zip"

        auto_files = sorted(p.name for p in dest_dir.glob("mwf_auto_*.zip"))
        manual_files = sorted(p.name for p in dest_dir.glob("mwf_backup_*.zip"))
        assert len(auto_files) == 2
        assert manual_files == ["mwf_backup_20261227_100000.zip"]
