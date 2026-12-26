import React, { useState, useEffect, useCallback } from 'react';
import { API_BASE } from '../../config';

const STORAGE_DEST_KEY = 'mwf_backup_dest';
const STORAGE_KEEP_KEY = 'mwf_backup_keep';

export default function BackupTabPanel() {
  const [destInput, setDestInput] = useState(() => localStorage.getItem(STORAGE_DEST_KEY) || '');
  const [keepCount, setKeepCount] = useState(() => {
    const saved = parseInt(localStorage.getItem(STORAGE_KEEP_KEY) || '10', 10);
    return Number.isFinite(saved) && saved >= 1 ? Math.min(100, saved) : 10;
  });
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoKeep, setAutoKeep] = useState(10);
  const [filterKind, setFilterKind] = useState('all'); // 'all' | 'manual' | 'auto'
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }

  const fetchStatus = useCallback(async (overrideDest) => {
    setLoading(true);
    try {
      const targetDest = overrideDest !== undefined ? overrideDest : destInput;
      const q = targetDest && targetDest.trim() ? `?dest=${encodeURIComponent(targetDest.trim())}` : '';
      const res = await fetch(`${API_BASE}/api/backup/status${q}`);
      if (res.ok) {
        const data = await res.json();
        setStatusData(data);
        if (!targetDest && data.default_dest) {
          setDestInput(data.default_dest);
        }
        if (typeof data.auto_enabled === 'boolean') {
          setAutoEnabled(data.auto_enabled);
        }
        if (typeof data.auto_keep === 'number') {
          setAutoKeep(data.auto_keep);
        }
      }
    } catch (e) {
      setFeedback({ type: 'error', text: `读取备份状态失败：${e.message}` });
    } finally {
      setLoading(false);
    }
  }, [destInput]);

  useEffect(() => {
    fetchStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncPrefsToBackend = useCallback(async (patch) => {
    try {
      const res = await fetch(`${API_BASE}/api/backup/prefs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        setStatusData((prev) => ({
          ...(prev || {}),
          resolved_dest: data.resolved_dest || prev?.resolved_dest,
          snapshots: data.snapshots || prev?.snapshots || [],
          manual_snapshots: data.manual_snapshots || prev?.manual_snapshots || [],
          auto_snapshots: data.auto_snapshots || prev?.auto_snapshots || [],
          auto_enabled: data.auto_enabled,
          auto_keep: data.auto_keep,
        }));
      }
    } catch {
      // ignore network hiccup on pref sync
    }
  }, []);

  const handleDestChange = (e) => {
    const val = e.target.value;
    setDestInput(val);
    localStorage.setItem(STORAGE_DEST_KEY, val);
  };

  const handleDestBlur = () => {
    syncPrefsToBackend({ dest: destInput.trim() });
    fetchStatus();
  };

  const handleResetDefaultDest = () => {
    const def = statusData?.default_dest || '';
    setDestInput(def);
    localStorage.removeItem(STORAGE_DEST_KEY);
    syncPrefsToBackend({ dest: '' });
    fetchStatus(def);
  };

  const handleKeepChange = (e) => {
    const num = Math.max(1, Math.min(100, parseInt(e.target.value || '10', 10) || 10));
    setKeepCount(num);
    localStorage.setItem(STORAGE_KEEP_KEY, String(num));
    syncPrefsToBackend({ manual_keep: num });
  };

  const handleToggleAuto = (nextVal) => {
    setAutoEnabled(nextVal);
    syncPrefsToBackend({ auto_enabled: nextVal, dest: destInput.trim(), auto_keep: autoKeep });
  };

  const handleRunBackup = async () => {
    if (running) return;
    setRunning(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/api/backup/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dest: destInput.trim() || undefined,
          keep: keepCount,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatusData((prev) => ({
          ...(prev || {}),
          resolved_dest: data.resolved_dest || prev?.resolved_dest,
          snapshots: data.snapshots || [],
          manual_snapshots: data.manual_snapshots || [],
          auto_snapshots: data.auto_snapshots || [],
        }));
        setFeedback({
          type: 'success',
          text: `热备完成：${data.file}（${data.size_mb} MB）`,
        });
      } else {
        setFeedback({ type: 'error', text: data.detail || '热备失败' });
      }
    } catch (e) {
      setFeedback({ type: 'error', text: `网络错误：${e.message}` });
    } finally {
      setRunning(false);
    }
  };

  const handleOpenDir = async () => {
    try {
      await fetch(`${API_BASE}/api/backup/open_dir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dest: destInput.trim() || undefined }),
      });
    } catch {
      // ignore
    }
  };

  const handleCopyDest = () => {
    const p = statusData?.resolved_dest || destInput.trim();
    if (!p) return;
    navigator.clipboard?.writeText?.(p);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 1500);
  };

  const allSnapshots = statusData?.snapshots || [];
  const filteredSnapshots = filterKind === 'all'
    ? allSnapshots
    : allSnapshots.filter((s) => (s.kind || (s.name?.startsWith('mwf_auto_') ? 'auto' : 'manual')) === filterKind);
  const latestSnap = allSnapshots[0] || null;
  const effectiveDest = statusData?.resolved_dest || destInput.trim() || '读取中...';
  const isCustomDest = Boolean(statusData?.default_dest && destInput.trim() && destInput.trim() !== statusData.default_dest);

  return (
    <section className="ide-panel right-panel settings-workbench-panel" aria-label="数据备份">
      <div className="right-content settings-workbench-body">
        {/* 区块 1: 当前热备概览 */}
        <div className="settings-card">
          <div className="settings-card-title">当前备份概览</div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
            {/* 当前存放位置 */}
            <div style={{ paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>当前存放位置</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={handleCopyDest}
                    title={copiedPath ? '已复制路径' : '复制目录路径'}
                    aria-label="复制目录路径"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '24px',
                      height: '24px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'transparent',
                      color: copiedPath ? 'var(--accent-pink)' : 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedPath ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenDir}
                    title="在文件管理器中打开"
                    aria-label="打开目录"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '24px',
                      height: '24px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                    </svg>
                  </button>
                </div>
              </div>
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                  wordBreak: 'break-all',
                  lineHeight: 1.5,
                }}
              >
                {effectiveDest}
              </div>
            </div>

            {/* 备份范围与源数据体积 */}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', paddingBottom: '10px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', flexShrink: 0 }}>包含源数据</span>
              <span style={{ fontSize: '12.5px', color: 'var(--text-primary)', textAlign: 'right' }}>
                classroom.db（{statusData ? `${statusData.db_size_mb} MB` : '--'}）+ data/（{statusData ? `${statusData.data_size_mb} MB` : '--'}）
              </span>
            </div>

            {/* 最近一次备份 */}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', flexShrink: 0 }}>最近快照</span>
              <span style={{ fontSize: '12.5px', color: 'var(--text-primary)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                {latestSnap ? `${latestSnap.mtime} · ${latestSnap.size_mb} MB` : '暂无备份快照'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleRunBackup}
              disabled={running}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                height: '32px',
                padding: '0 14px',
                borderRadius: '8px',
                border: 'none',
                background: 'var(--accent-pink)',
                color: '#ffffff',
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: running ? 'not-allowed' : 'pointer',
                opacity: running ? 0.6 : 1,
              }}
            >
              <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{running ? '正在热备...' : '立即手动热备'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenDir}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                height: '32px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
              <span>打开文件夹</span>
            </button>
          </div>

          {feedback && (
            <div
              role="status"
              style={{
                marginTop: '10px',
                fontSize: '12px',
                color: feedback.type === 'error' ? '#dc2626' : 'var(--accent-pink)',
              }}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* 区块 2: 每日自动热备与目录策略 */}
        <div className="settings-card">
          <div className="settings-card-title">自动热备与目录策略</div>

          {/* 每日自动备份紧凑分段开关（左文右双态分段胶囊，遵循 AGENTS.md） */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              paddingBottom: '12px',
              marginBottom: '12px',
              borderBottom: '1px solid var(--border-color)',
            }}
          >
            <div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-primary)', fontWeight: 500 }}>每日自动热备</div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                每日至多 1 份，数据无变化自动跳过，独立循环保留 {autoKeep} 份
              </div>
            </div>
            <div className="lesson-summary-draft-seg" role="group" aria-label="每日自动热备开关" style={{ flexShrink: 0 }}>
              <button
                type="button"
                className={`lesson-summary-draft-seg-btn${autoEnabled ? ' active' : ''}`}
                onClick={() => handleToggleAuto(true)}
              >
                开启
              </button>
              <button
                type="button"
                className={`lesson-summary-draft-seg-btn${!autoEnabled ? ' active' : ''}`}
                onClick={() => handleToggleAuto(false)}
              >
                关闭
              </button>
            </div>
          </div>

          <div className="settings-field" style={{ marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <label htmlFor="backup-dest-input">自定义备份目录</label>
              {isCustomDest && (
                <button
                  type="button"
                  onClick={handleResetDefaultDest}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--accent-pink)',
                    fontSize: '11.5px',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  恢复默认
                </button>
              )}
            </div>
            <input
              id="backup-dest-input"
              type="text"
              className="settings-input"
              value={destInput}
              onChange={handleDestChange}
              onBlur={handleDestBlur}
              placeholder="默认自动识别 OneDrive/Backups/MeiWenfeng-Classroom"
            />
          </div>

          <div className="settings-field" style={{ marginBottom: '10px' }}>
            <label htmlFor="backup-keep-input">手动快照保留上限（与每日自动热备独立计数）</label>
            <input
              id="backup-keep-input"
              type="number"
              min="1"
              max="100"
              className="settings-input"
              style={{ maxWidth: '120px' }}
              value={keepCount}
              onChange={handleKeepChange}
            />
          </div>

          <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: 1.6, paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
            采用 SQLite 在线安全热备，对话进行中亦可随时执行；自动跳过可重建的向量索引以节省空间。目录配置仅存本机，绝不写入代码仓库。
          </div>
        </div>

        {/* 区块 3: 历史快照清单（支持手动 / 自动区分筛选） */}
        <div className="settings-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <div className="settings-card-title" style={{ marginBottom: 0 }}>历史快照</div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <div className="lesson-summary-draft-seg" role="group" aria-label="筛选快照类型">
                {[
                  { id: 'all', label: '全部' },
                  { id: 'auto', label: '自动' },
                  { id: 'manual', label: '手动' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`lesson-summary-draft-seg-btn${filterKind === opt.id ? ' active' : ''}`}
                    onClick={() => setFilterKind(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => fetchStatus()}
                disabled={loading}
                aria-label="刷新快照列表"
                title="刷新快照列表"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '26px',
                  height: '26px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  opacity: loading ? 0.45 : 1,
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
              </button>
            </div>
          </div>

          {filteredSnapshots.length === 0 ? (
            <div style={{ padding: '14px 4px', fontSize: '12.5px', color: 'var(--text-secondary)', textAlign: 'center' }}>
              当前分类下暂无备份快照。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {filteredSnapshots.map((snap) => {
                const isAuto = (snap.kind || (snap.name?.startsWith('mwf_auto_') ? 'auto' : 'manual')) === 'auto';
                return (
                  <div
                    key={snap.name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '9px 2px',
                      borderTop: '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: '10px',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            fontWeight: 500,
                            flexShrink: 0,
                            color: isAuto ? 'var(--accent-pink)' : 'var(--text-secondary)',
                            background: isAuto
                              ? 'color-mix(in srgb, var(--accent-pink) 10%, transparent)'
                              : 'var(--bg-primary)',
                            border: isAuto ? 'none' : '1px solid var(--border-color)',
                          }}
                        >
                          {isAuto ? '自动' : '手动'}
                        </span>
                        <span
                          style={{
                            color: 'var(--text-primary)',
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                            fontSize: '12px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {snap.name}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                        {snap.mtime}
                      </div>
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                      {snap.size_mb} MB
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
