import pytest

from backend.curator.git_tracker import WorkspaceGitError, WorkspaceGitTracker


def test_workspace_git_tracker_init_commit_diff_and_rollback(tmp_path):
    """Behavior: WorkspaceGitTracker manages an isolated local git repo with commit, history, diff, and safe rollback."""
    workspace = tmp_path / "materials"
    workspace.mkdir()
    tracker = WorkspaceGitTracker(str(workspace))

    # 1. Initializes an independent .git strictly inside workspace
    assert tracker.ensure_repo() is True
    assert (workspace / ".git").is_dir()

    # Clean workspace returns None on commit_changes
    assert tracker.commit_changes("no-op commit") is None

    # 2. First commit: create a reference document
    ref_file = workspace / "References" / "01_intro.md"
    ref_file.parent.mkdir(parents=True, exist_ok=True)
    ref_file.write_text("# Intro\nOriginal content.\n", encoding="utf-8")

    sha1 = tracker.commit_changes("Add initial reference doc")
    assert sha1 is not None and len(sha1) >= 7

    # 3. Second commit: edit reference doc and add a temporary noisy file
    ref_file.write_text("# Intro\nNoisy AI rewrite.\n", encoding="utf-8")
    extra_file = workspace / "References" / "02_extra.md"
    extra_file.write_text("# Extra\nUnwanted draft.\n", encoding="utf-8")

    sha2 = tracker.commit_changes("Curator cleanup pass")
    assert sha2 is not None and sha2 != sha1

    # Verify history & diff inspectability
    commits = tracker.list_commits(limit=10)
    assert len(commits) == 2
    assert commits[0]["hash"] == sha2
    assert "Curator cleanup pass" in commits[0]["message"]
    assert commits[1]["hash"] == sha1

    diff_text = tracker.get_diff(sha2)
    assert "Noisy AI rewrite." in diff_text
    assert "02_extra.md" in diff_text

    # 4. Rollback to sha1 restores original content, removes post-sha1 extra file, and records a new traceable commit
    rollback_sha = tracker.rollback_to(sha1)
    assert rollback_sha is not None and rollback_sha not in (sha1, sha2)
    assert ref_file.read_text(encoding="utf-8") == "# Intro\nOriginal content.\n"
    assert not extra_file.exists()

    commits_after = tracker.list_commits(limit=10)
    assert len(commits_after) == 3
    assert commits_after[0]["hash"] == rollback_sha


def test_workspace_git_tracker_handles_chinese_filenames_and_rejects_bad_commit(tmp_path):
    """Behavior: WorkspaceGitTracker handles UTF-8 Chinese paths cleanly without octal escaping and raises WorkspaceGitError on invalid SHA."""
    workspace = tmp_path / "materials_cn"
    workspace.mkdir()
    tracker = WorkspaceGitTracker(str(workspace))

    doc = workspace / "courses" / "ditiansui_bazi" / "References" / "01_第一阶_天道篇.md"
    doc.parent.mkdir(parents=True)
    doc.write_text("# 天道篇\n欲识三元万法宗。\n", encoding="utf-8")

    sha = tracker.commit_changes("记录天道篇讲义")
    assert sha is not None
    diff_text = tracker.get_diff(sha)
    assert "01_第一阶_天道篇.md" in diff_text

    with pytest.raises(WorkspaceGitError):
        tracker.rollback_to("deadbeef00000000")

