import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../../config';
import ComboSelect from '../common/ComboSelect';

const SOURCE_META = {
  curator: { label: '白提子', cls: 'src-curator' },
  manual: { label: '手动编辑', cls: 'src-manual' },
  rollback: { label: '回滚', cls: 'src-rollback' },
};

/**
 * 将统一 Diff 文本解析为带行号的 Unified 行数组 + 对齐的 Side-by-Side 左右行数组
 */
export function parseUnifiedDiff(diffText) {
  if (!diffText) return { unified: [], split: [] };
  const rawLines = String(diffText).split('\n');
  const unified = [];
  const split = [];

  let oldLine = 0;
  let newLine = 0;
  let pendingDels = [];
  let pendingAdds = [];

  const flushPending = () => {
    const len = Math.max(pendingDels.length, pendingAdds.length);
    for (let i = 0; i < len; i++) {
      split.push({
        left: pendingDels[i] || null,
        right: pendingAdds[i] || null,
      });
    }
    pendingDels = [];
    pendingAdds = [];
  };

  for (const line of rawLines) {
    if (
      line.startsWith('diff --git') ||
      line.startsWith('index ') ||
      line.startsWith('--- ') ||
      line.startsWith('+++ ') ||
      line.startsWith('new file mode') ||
      line.startsWith('deleted file mode')
    ) {
      continue;
    }

    const hunkMatch = line.match(/^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@(.*)$/);
    if (hunkMatch) {
      flushPending();
      oldLine = parseInt(hunkMatch[1], 10);
      newLine = parseInt(hunkMatch[2], 10);
      unified.push({ type: 'hunk', oldNo: '', newNo: '', text: line });
      split.push({ hunk: line });
      continue;
    }

    if (line.startsWith('-')) {
      const item = { type: 'del', oldNo: oldLine++, newNo: '', text: line.slice(1) };
      unified.push(item);
      pendingDels.push(item);
    } else if (line.startsWith('+')) {
      const item = { type: 'add', oldNo: '', newNo: newLine++, text: line.slice(1) };
      unified.push(item);
      pendingAdds.push(item);
    } else if (line.startsWith(' ') || line === '') {
      flushPending();
      if (oldLine === 0 && newLine === 0 && line === '') continue;
      const content = line.startsWith(' ') ? line.slice(1) : line;
      const leftItem = { type: 'ctx', oldNo: oldLine++, text: content };
      const rightItem = { type: 'ctx', newNo: newLine++, text: content };
      unified.push({ type: 'ctx', oldNo: leftItem.oldNo, newNo: rightItem.newNo, text: content });
      split.push({ left: leftItem, right: rightItem });
    }
  }
  flushPending();
  return { unified, split };
}

/**
 * UI 2.2 (ISSUE-91): 独立「变更记录」自适应双态 Git 可视化工作台
 * - 窄栏 (< 760px): Cursor / GitHub PR 风格（顶部提交下拉 + 横向文件胶囊 + 全宽 Unified Diff）
 * - 宽栏/全屏 (>= 760px): VS Code 风格左栏（提交时间线 + 变更文件列表）+ 右栏 Side-by-Side 左右分栏 Diff
 * - 支持整次提交与单文件双粒度线性回滚
 */
export default function ChangesTabPanel({
  courses = [],
  initialCourseId = 'default',
  initialTarget = null, // { courseId?, commitHash?, filePath?, ts? }
  onWorkspaceMutated,
}) {
  const containerRef = useRef(null);
  const [isWide, setIsWide] = useState(false);
  const [diffModeOverride, setDiffModeOverride] = useState(null); // null | 'unified' | 'split'
  const effectiveDiffMode = diffModeOverride || (isWide ? 'split' : 'unified');

  const [courseId, setCourseId] = useState(initialTarget?.courseId || initialCourseId || 'default');
  const [commits, setCommits] = useState([]);
  const [loadingCommits, setLoadingCommits] = useState(false);
  const [selectedCommitHash, setSelectedCommitHash] = useState(initialTarget?.commitHash || '');
  const [selectedFilePath, setSelectedFilePath] = useState(initialTarget?.filePath || '');

  const [fileDiffData, setFileDiffData] = useState(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null); // null | 'commit' | 'file'
  const [rollbackBusy, setRollbackBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState(null);

  // 响应容器宽度变化（自动在窄栏与全屏双态间切换）
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width || 0;
      setIsWide(w >= 760);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 响应来自「教务整理」变更摘要卡的一键跳转定位
  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.courseId) setCourseId(initialTarget.courseId);
    if (initialTarget.commitHash) setSelectedCommitHash(initialTarget.commitHash);
    if (initialTarget.filePath) setSelectedFilePath(initialTarget.filePath);
  }, [initialTarget?.ts, initialTarget?.courseId, initialTarget?.commitHash, initialTarget?.filePath]);

  const fetchCommits = useCallback(async (cid, preferHash = '', preferFile = '') => {
    setLoadingCommits(true);
    setConfirmAction(null);
    try {
      const res = await fetch(`${API_BASE}/api/curator/git/commits?course_id=${encodeURIComponent(cid || 'default')}&limit=30`);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.commits) ? data.commits : [];
        setCommits(list);

        if (list.length === 0) {
          setSelectedCommitHash('');
          setSelectedFilePath('');
          setFileDiffData(null);
          return;
        }
        const matchedCommit =
          (preferHash && list.find((c) => c.hash === preferHash || c.hash.startsWith(preferHash))) ||
          list[0];
        setSelectedCommitHash(matchedCommit.hash);

        const cFiles = Array.isArray(matchedCommit.files) ? matchedCommit.files : [];
        const matchedFile =
          (preferFile && cFiles.find((f) => f.path === preferFile || f.path.endsWith(preferFile))) ||
          cFiles[0];
        setSelectedFilePath(matchedFile ? matchedFile.path : '');
      }
    } catch (e) {
      console.error('Failed to load git commits', e);
    } finally {
      setLoadingCommits(false);
    }
  }, []);

  useEffect(() => {
    fetchCommits(courseId, selectedCommitHash, selectedFilePath);
  }, [courseId]);

  const activeCommit = useMemo(
    () => commits.find((c) => c.hash === selectedCommitHash) || commits[0] || null,
    [commits, selectedCommitHash]
  );

  const activeFiles = useMemo(
    () => (Array.isArray(activeCommit?.files) ? activeCommit.files : []),
    [activeCommit]
  );

  // 拉取选中提交中选中文件的 Diff
  useEffect(() => {
    if (!activeCommit?.hash || !selectedFilePath) {
      setFileDiffData(null);
      return;
    }
    let cancelled = false;
    setLoadingDiff(true);
    setConfirmAction(null);
    const q = `?course_id=${encodeURIComponent(courseId)}&commit_hash=${encodeURIComponent(activeCommit.hash)}&path=${encodeURIComponent(selectedFilePath)}`;
    fetch(`${API_BASE}/api/curator/git/file_diff${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setFileDiffData(data);
      })
      .catch(() => {
        if (!cancelled) setFileDiffData(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, activeCommit?.hash, selectedFilePath]);

  useEffect(() => {
    if (!statusNotice) return undefined;
    const t = window.setTimeout(() => setStatusNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  const handleSelectCommit = (hash) => {
    setSelectedCommitHash(hash);
    setConfirmAction(null);
    const found = commits.find((c) => c.hash === hash);
    const firstFile = found?.files?.[0]?.path || '';
    setSelectedFilePath(firstFile);
  };

  const handleRollbackCommit = async () => {
    if (!activeCommit?.hash || rollbackBusy) return;
    setRollbackBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/curator/git/rollback_commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course_id: courseId, commit_hash: activeCommit.hash }),
      });
      if (res.ok) {
        setStatusNotice({ type: 'success', text: `已线性回滚工作区至 ${activeCommit.short_hash}` });
        setConfirmAction(null);
        await fetchCommits(courseId);
        if (onWorkspaceMutated) onWorkspaceMutated(courseId);
      } else {
        const err = await res.json().catch(() => ({}));
        setStatusNotice({ type: 'error', text: err.detail || '整次回滚失败' });
      }
    } catch (e) {
      setStatusNotice({ type: 'error', text: `网络异常: ${e.message}` });
    } finally {
      setRollbackBusy(false);
    }
  };

  const handleRollbackFile = async () => {
    if (!activeCommit?.hash || !selectedFilePath || rollbackBusy) return;
    setRollbackBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/curator/git/rollback_file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_id: courseId,
          commit_hash: activeCommit.hash,
          path: selectedFilePath,
        }),
      });
      if (res.ok) {
        setStatusNotice({ type: 'success', text: `已将 ${selectedFilePath.split('/').pop()} 还原至 ${activeCommit.short_hash}` });
        setConfirmAction(null);
        await fetchCommits(courseId);
        if (onWorkspaceMutated) onWorkspaceMutated(courseId);
      } else {
        const err = await res.json().catch(() => ({}));
        setStatusNotice({ type: 'error', text: err.detail || '单文件还原失败' });
      }
    } catch (e) {
      setStatusNotice({ type: 'error', text: `网络异常: ${e.message}` });
    } finally {
      setRollbackBusy(false);
    }
  };

  const parsedDiff = useMemo(
    () => parseUnifiedDiff(fileDiffData?.diff || ''),
    [fileDiffData?.diff]
  );

  const courseOptions = useMemo(() => {
    const list = Array.isArray(courses) && courses.length > 0
      ? courses
      : [{ id: 'default', name: '全局日常记录文件（通用）' }];
    if (!list.some((c) => c.id === courseId)) {
      return [{ id: courseId, name: courseId }, ...list];
    }
    return list;
  }, [courses, courseId]);

  const renderDiffViewer = () => {
    if (!activeCommit) {
      return <div className="changes-empty">当前课题暂无 Git 提交记录。</div>;
    }
    if (!selectedFilePath) {
      return <div className="changes-empty">本次提交暂无文件差异。</div>;
    }
    if (loadingDiff) {
      return <div className="changes-empty">正在加载文件变更对比...</div>;
    }
    if (parsedDiff.unified.length === 0) {
      return <div className="changes-empty">该文件本次无文本内容差异（可能为空文件或重命名）。</div>;
    }

    if (effectiveDiffMode === 'split') {
      return (
        <div className="changes-diff-split" role="region" aria-label="左右分栏对比">
          {parsedDiff.split.map((row, idx) => {
            if (row.hunk) {
              return (
                <div key={`h-${idx}`} className="changes-split-hunk">{row.hunk}</div>
              );
            }
            const l = row.left;
            const r = row.right;
            return (
              <div key={`r-${idx}`} className="changes-split-row">
                <div className={`changes-split-cell left ${l ? `t-${l.type}` : 't-empty'}`}>
                  <span className="changes-ln">{l?.oldNo ?? ''}</span>
                  <span className="changes-code">{l ? l.text : ''}</span>
                </div>
                <div className={`changes-split-cell right ${r ? `t-${r.type}` : 't-empty'}`}>
                  <span className="changes-ln">{r?.newNo ?? ''}</span>
                  <span className="changes-code">{r ? r.text : ''}</span>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <div className="changes-diff-unified" role="region" aria-label="行内对比">
        {parsedDiff.unified.map((row, idx) => (
          <div key={`u-${idx}`} className={`changes-uni-row t-${row.type}`}>
            <span className="changes-ln">{row.oldNo}</span>
            <span className="changes-ln">{row.newNo}</span>
            <span className="changes-sign">
              {row.type === 'add' ? '+' : row.type === 'del' ? '-' : row.type === 'hunk' ? '' : ' '}
            </span>
            <span className="changes-code">{row.text}</span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div ref={containerRef} className={`changes-workbench ${isWide ? 'mode-wide' : 'mode-compact'}`} aria-label="Git 变更记录可视化工作台">
      {/* 顶部精简工具栏 */}
      <div className="changes-topbar">
        <ComboSelect
          searchable={false}
          monospace={false}
          className="combo-inline changes-course-combo"
          ariaLabel="选择变更记录课题"
          value={courseId}
          onChange={(val) => setCourseId(val)}
          options={courseOptions.map((c) => ({ value: c.id, label: c.name || c.id }))}
        />

        <div className="changes-topbar-right">
          <div className="tutor-segmented-pill payload-segmented-pill" role="tablist" aria-label="Diff 展示模式">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveDiffMode === 'unified'}
              className={`tutor-segmented-opt${effectiveDiffMode === 'unified' ? ' active' : ''}`}
              onClick={() => setDiffModeOverride('unified')}
            >
              行内
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveDiffMode === 'split'}
              className={`tutor-segmented-opt${effectiveDiffMode === 'split' ? ' active' : ''}`}
              onClick={() => setDiffModeOverride('split')}
            >
              分栏
            </button>
          </div>
          <button
            type="button"
            className="curator-icon-btn"
            onClick={() => fetchCommits(courseId, selectedCommitHash, selectedFilePath)}
            disabled={loadingCommits}
            title="刷新提交历史"
            aria-label="刷新提交历史"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className={`changes-notice ${statusNotice.type}`}>{statusNotice.text}</div>
      )}

      {/* 窄栏模式：顶部提交下拉 + 横向文件胶囊 + 全宽 Diff */}
      {!isWide ? (
        <div className="changes-compact-body">
          <div className="changes-compact-selector-row">
            <ComboSelect
              searchable={false}
              monospace={false}
              className="combo-inline changes-commit-combo"
              ariaLabel="选择提交版本"
              value={activeCommit?.hash || ''}
              onChange={(val) => handleSelectCommit(val)}
              disabled={commits.length === 0}
              placeholder="暂无提交记录"
              options={commits.map((c) => {
                const src = SOURCE_META[c.source]?.label || '提交';
                const shortTime = c.timestamp ? c.timestamp.replace('T', ' ').slice(5, 16) : '';
                return {
                  value: c.hash,
                  label: `[${src}] ${c.short_hash} · ${c.message} (${shortTime})`,
                };
              })}
            />
            {activeCommit && (
              confirmAction === 'commit' ? (
                <div className="curator-clear-confirm">
                  <button type="button" className="curator-confirm-yes" disabled={rollbackBusy} onClick={handleRollbackCommit}>
                    确认回滚
                  </button>
                  <button type="button" className="curator-confirm-no" onClick={() => setConfirmAction(null)}>取消</button>
                </div>
              ) : (
                <button
                  type="button"
                  className="curator-icon-btn"
                  onClick={() => setConfirmAction('commit')}
                  title="将整个课题回滚到此提交版本"
                  aria-label="回滚整次提交"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="1 4 1 10 7 10" />
                    <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                  </svg>
                </button>
              )
            )}
          </div>

          {activeFiles.length > 0 && (
            <div className="changes-file-pills-bar" role="tablist" aria-label="本次变更文件">
              {activeFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  role="tab"
                  aria-selected={selectedFilePath === f.path}
                  className={`changes-file-pill${selectedFilePath === f.path ? ' active' : ''}`}
                  onClick={() => setSelectedFilePath(f.path)}
                  title={f.path}
                >
                  <span className={`changes-st-badge st-${(f.status || 'M').toLowerCase()}`}>{f.status}</span>
                  <span className="changes-file-pill-name">{f.path.split('/').pop()}</span>
                  {(f.additions > 0 || f.deletions > 0) && (
                    <span className="changes-stat-mini">
                      {f.additions > 0 && <em className="add">+{f.additions}</em>}
                      {f.deletions > 0 && <em className="del">-{f.deletions}</em>}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {selectedFilePath && activeCommit && (
            <div className="changes-file-action-bar">
              <span className="changes-file-fullpath" title={selectedFilePath}>{selectedFilePath}</span>
              {confirmAction === 'file' ? (
                <div className="curator-clear-confirm">
                  <button type="button" className="curator-confirm-yes" disabled={rollbackBusy} onClick={handleRollbackFile}>
                    还原此文件
                  </button>
                  <button type="button" className="curator-confirm-no" onClick={() => setConfirmAction(null)}>取消</button>
                </div>
              ) : (
                <button
                  type="button"
                  className="changes-restore-file-btn"
                  onClick={() => setConfirmAction('file')}
                  title="仅还原此文件到当前选中版本"
                >
                  还原此文件
                </button>
              )}
            </div>
          )}

          <div className="changes-diff-scroll">{renderDiffViewer()}</div>
        </div>
      ) : (
        /* 宽栏/全屏模式：VS Code 风格左栏（上：提交列表 / 下：变更文件）+ 右栏 Diff */
        <div className="changes-wide-body">
          <aside className="changes-wide-sidebar">
            <div className="changes-sidebar-section commits">
              <div className="changes-sidebar-heading">提交历史 ({commits.length})</div>
              <div className="changes-commit-list">
                {commits.map((c) => {
                  const src = SOURCE_META[c.source] || { label: '提交', cls: 'src-curator' };
                  const shortTime = c.timestamp ? c.timestamp.replace('T', ' ').slice(5, 16) : '';
                  const isSel = activeCommit?.hash === c.hash;
                  return (
                    <button
                      key={c.hash}
                      type="button"
                      className={`changes-commit-item${isSel ? ' active' : ''}`}
                      onClick={() => handleSelectCommit(c.hash)}
                    >
                      <div className="changes-commit-item-top">
                        <span className={`changes-src-pill ${src.cls}`}>{src.label}</span>
                        <code className="changes-commit-sha">{c.short_hash}</code>
                        <span className="changes-commit-time">{shortTime}</span>
                      </div>
                      <div className="changes-commit-msg">{c.message}</div>
                      <div className="changes-commit-stats">
                        <span>{c.files?.length || 0} 个文件</span>
                        {c.total_additions > 0 && <em className="add">+{c.total_additions}</em>}
                        {c.total_deletions > 0 && <em className="del">-{c.total_deletions}</em>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="changes-sidebar-section files">
              <div className="changes-sidebar-heading">变更文件 ({activeFiles.length})</div>
              <div className="changes-file-tree">
                {activeFiles.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    className={`changes-file-row${selectedFilePath === f.path ? ' active' : ''}`}
                    onClick={() => setSelectedFilePath(f.path)}
                    title={f.path}
                  >
                    <span className={`changes-st-badge st-${(f.status || 'M').toLowerCase()}`}>{f.status}</span>
                    <span className="changes-file-row-path">{f.path}</span>
                    <span className="changes-stat-mini">
                      {f.additions > 0 && <em className="add">+{f.additions}</em>}
                      {f.deletions > 0 && <em className="del">-{f.deletions}</em>}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <main className="changes-wide-main">
            {activeCommit && (
              <div className="changes-wide-header">
                <div className="changes-wide-meta">
                  <code className="changes-commit-sha">{activeCommit.short_hash}</code>
                  <span className="changes-wide-title">{activeCommit.message}</span>
                </div>
                <div className="changes-wide-actions">
                  {selectedFilePath && (
                    confirmAction === 'file' ? (
                      <div className="curator-clear-confirm">
                        <button type="button" className="curator-confirm-yes" disabled={rollbackBusy} onClick={handleRollbackFile}>
                          确认还原文件
                        </button>
                        <button type="button" className="curator-confirm-no" onClick={() => setConfirmAction(null)}>取消</button>
                      </div>
                    ) : (
                      <button type="button" className="changes-restore-file-btn" onClick={() => setConfirmAction('file')}>
                        还原此文件
                      </button>
                    )
                  )}
                  {confirmAction === 'commit' ? (
                    <div className="curator-clear-confirm">
                      <button type="button" className="curator-confirm-yes" disabled={rollbackBusy} onClick={handleRollbackCommit}>
                        确认整次回滚
                      </button>
                      <button type="button" className="curator-confirm-no" onClick={() => setConfirmAction(null)}>取消</button>
                    </div>
                  ) : (
                    <button type="button" className="changes-restore-file-btn danger" onClick={() => setConfirmAction('commit')}>
                      回滚整次提交
                    </button>
                  )}
                </div>
              </div>
            )}
            {selectedFilePath && (
              <div className="changes-file-action-bar">
                <span className="changes-file-fullpath">{selectedFilePath}</span>
              </div>
            )}
            <div className="changes-diff-scroll">{renderDiffViewer()}</div>
          </main>
        </div>
      )}
    </div>
  );
}
