import React, { useState } from 'react';
import { API_BASE } from '../../config';

/**
 * MemoryHubBody (ISSUE-111)
 * 记忆中枢核心内容（未归档进度、自动/手动归档模式、浓缩日记时间轴、原地重压缩对照预览与手工编辑）。
 */
export function MemoryHubBody({
  memoryStatus = { uncompacted_count: 0, threshold: 10, total_diaries: 0, recent_diaries: [] },
  autoSummarize = true,
  isSummarizingMemory = false,
  onToggleAutoSummarize,
  onSummarizeMemory,
  onMemoryUpdated,
  onOpenDatabaseViewer,
  showModeSegmentedPill = true,
}) {
  const [expandedDiaries, setExpandedDiaries] = useState({});
  const [recompactTargetId, setRecompactTargetId] = useState(null);
  const [recompactInstruction, setRecompactInstruction] = useState('');
  const [recompactLoading, setRecompactLoading] = useState(false);
  const [recompactError, setRecompactError] = useState('');
  const [recompactPreview, setRecompactPreview] = useState(null);
  const [recompactPreviewTab, setRecompactPreviewTab] = useState('new');
  const [editingDiaryId, setEditingDiaryId] = useState(null);
  const [editingDiaryText, setEditingDiaryText] = useState('');
  const [savingDiary, setSavingDiary] = useState(false);
  const [diaryNotice, setDiaryNotice] = useState('');

  const uncompactedCount = memoryStatus?.uncompacted_count ?? 0;
  const threshold = memoryStatus?.threshold ?? 10;
  const totalDiaries = memoryStatus?.total_diaries ?? 0;
  const recentDiaries = memoryStatus?.recent_diaries ?? [];
  const progressPercent = Math.min(100, Math.round((uncompactedCount / (threshold || 10)) * 100));

  const toggleDiaryExpand = (id) => {
    setExpandedDiaries((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openRecompactBar = (diary) => {
    setEditingDiaryId(null);
    setRecompactError('');
    setDiaryNotice('');
    if (recompactTargetId === diary.id && !recompactPreview) {
      setRecompactTargetId(null);
      return;
    }
    setExpandedDiaries((prev) => ({ ...prev, [diary.id]: true }));
    setRecompactTargetId(diary.id);
    setRecompactInstruction('');
    setRecompactPreview(null);
    setRecompactPreviewTab('new');
  };

  const handleRunRecompactPreview = async (diaryId) => {
    if (recompactLoading) return;
    setRecompactLoading(true);
    setRecompactError('');
    try {
      const res = await fetch(`${API_BASE}/api/chat/memory/${diaryId}/recompact/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: recompactInstruction.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `重新压缩失败 (HTTP ${res.status})`);
      }
      setRecompactPreview(data);
      setRecompactPreviewTab('new');
    } catch (err) {
      setRecompactError(err.message || '重新压缩失败');
    } finally {
      setRecompactLoading(false);
    }
  };

  const handleSaveDiarySummary = async (diaryId, nextSummary) => {
    const clean = (nextSummary || '').trim();
    if (!clean || savingDiary) return;
    setSavingDiary(true);
    setRecompactError('');
    try {
      const res = await fetch(`${API_BASE}/api/chat/memory/${diaryId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `保存失败 (HTTP ${res.status})`);
      }
      setRecompactTargetId(null);
      setRecompactPreview(null);
      setRecompactInstruction('');
      setEditingDiaryId(null);
      setEditingDiaryText('');
      setDiaryNotice('已更新并同步向量索引');
      setTimeout(() => setDiaryNotice(''), 2200);
      if (onMemoryUpdated) {
        onMemoryUpdated(data);
      }
    } catch (err) {
      setRecompactError(err.message || '保存失败');
    } finally {
      setSavingDiary(false);
    }
  };

  const openInlineEdit = (diary) => {
    setRecompactTargetId(null);
    setRecompactPreview(null);
    setRecompactError('');
    setExpandedDiaries((prev) => ({ ...prev, [diary.id]: true }));
    setEditingDiaryId(diary.id);
    setEditingDiaryText(diary.summary || '');
  };

  return (
    <div className="right-content settings-workbench-body" style={{ flex: '1 0 auto' }}>
      <div className="memory-panel">
        {/* 卡片 1：未归档对话 */}
        <div className="memory-progress-card">
          <div className="memory-progress-header">
            <div className="memory-progress-title-group">
              <span className="memory-progress-title">未归档对话</span>
              <span className="memory-progress-count">{uncompactedCount} / {threshold} 轮</span>
            </div>
            {showModeSegmentedPill && (
              <div className="tutor-segmented-pill memory-mode-pill" role="radiogroup" aria-label="记忆归档模式">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!autoSummarize}
                  className={`tutor-segmented-opt${!autoSummarize ? ' active' : ''}`}
                  onClick={() => autoSummarize && onToggleAutoSummarize && onToggleAutoSummarize()}
                >
                  手动
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={autoSummarize}
                  className={`tutor-segmented-opt${autoSummarize ? ' active' : ''}`}
                  onClick={() => !autoSummarize && onToggleAutoSummarize && onToggleAutoSummarize()}
                >
                  自动
                </button>
              </div>
            )}
          </div>
          <div className="memory-progress-track">
            <div className="memory-progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>
          <div className="memory-progress-footer-row">
            <div className="memory-progress-hint">
              {autoSummarize
                ? `自动模式：满 ${threshold} 轮对话自动触发后台浓缩`
                : '手动模式：已暂停自动触发，对话静默累加中'}
            </div>
            <button
              type="button"
              className="memory-archive-btn"
              onClick={() => onSummarizeMemory && onSummarizeMemory()}
              disabled={isSummarizingMemory || uncompactedCount === 0}
              title={uncompactedCount === 0 ? '暂无未归档对话' : '一键将当前未归档对话压缩为日记'}
            >
              {isSummarizingMemory ? '正在整理中...' : '立即归档'}
            </button>
          </div>
        </div>

        {/* 最近浓缩日记时间轴 */}
        <div className="memory-diaries-section">
          <div className="memory-diaries-header">
            <span>近期浓缩日记</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {diaryNotice && <span className="memory-diary-saved-toast">{diaryNotice}</span>}
              <span className="memory-diaries-badge">共 {totalDiaries} 篇</span>
            </div>
          </div>

          {recentDiaries && recentDiaries.length > 0 ? (
            <div className="memory-diary-list">
              {recentDiaries.map((diary) => {
                const isExpanded = expandedDiaries[diary.id];
                const timeDisplay = diary.timestamp ? diary.timestamp.replace('T', ' ').slice(0, 16) : '';
                const summaryText = (diary.summary || '').trim();
                const cleanedPreview = summaryText
                  .replace(/【(?:时间跨度|面向对象|对话对象|涉及对象)】\s*[:：]?\s*[^【\n]*/g, '')
                  .replace(/^\s*【(?:详细纪要|核心纪要|纪要正文|摘要)】\s*[:：]?\s*/g, '')
                  .replace(/\s*\n+\s*/g, ' ')
                  .trim();
                const displayBase = cleanedPreview || summaryText;
                const shortSummary = isExpanded
                  ? summaryText
                  : (displayBase.length > 84 ? displayBase.slice(0, 84) + '...' : displayBase);

                const isRecompacting = recompactTargetId === diary.id;
                const hasPreview = Boolean(recompactPreview && recompactPreview.id === diary.id);
                const isEditing = editingDiaryId === diary.id;

                return (
                  <div key={diary.id} className="memory-diary-item">
                    <div className="memory-diary-header" onClick={() => toggleDiaryExpand(diary.id)}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                        <span className="memory-diary-level-badge">L{diary.level || 1} 纪要</span>
                        <span className="memory-diary-time">{timeDisplay}</span>
                      </div>
                      <div className="memory-diary-header-right">
                        <div
                          className={`memory-diary-hover-actions${isRecompacting || hasPreview || isEditing ? ' always-visible' : ''}${isExpanded ? ' is-expanded' : ''}`}
                        >
                          <button
                            type="button"
                            className={`memory-diary-icon-btn${isRecompacting ? ' active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openRecompactBar(diary);
                            }}
                            title="重新压缩此条日记"
                            aria-label="重新压缩此条日记"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <polyline points="23 4 23 10 17 10" />
                              <polyline points="1 20 1 14 7 14" />
                              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className={`memory-diary-icon-btn${isEditing ? ' active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditing) {
                                setEditingDiaryId(null);
                              } else {
                                openInlineEdit(diary);
                              }
                            }}
                            title="编辑此条日记"
                            aria-label="编辑此条日记"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                            </svg>
                          </button>
                        </div>
                        <span className="memory-diary-chevron-slot" aria-hidden="true">
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            style={{
                              flexShrink: 0,
                              transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                              transition: 'transform 0.2s',
                              color: 'var(--text-secondary)',
                              opacity: 0.72,
                            }}
                          >
                            <polyline points="6 9 12 15 18 9"></polyline>
                          </svg>
                        </span>
                      </div>
                    </div>

                    {/* 展开态：原地滑出极简单行补充要求输入栏 */}
                    {isExpanded && isRecompacting && !hasPreview && (
                      <div className="memory-recompact-bar" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          className="memory-recompact-input"
                          placeholder="可选：补充整理侧重点（回车直接生成）..."
                          value={recompactInstruction}
                          disabled={recompactLoading}
                          onChange={(e) => setRecompactInstruction(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              handleRunRecompactPreview(diary.id);
                            } else if (e.key === 'Escape') {
                              setRecompactTargetId(null);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="memory-recompact-go-btn"
                          disabled={recompactLoading}
                          onClick={() => handleRunRecompactPreview(diary.id)}
                        >
                          {recompactLoading ? '生成中...' : '生成'}
                        </button>
                        <button
                          type="button"
                          className="memory-diary-icon-btn"
                          disabled={recompactLoading}
                          onClick={() => {
                            setRecompactTargetId(null);
                            setRecompactError('');
                          }}
                          title="取消"
                          aria-label="取消重新压缩"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      </div>
                    )}

                    {isExpanded && (isRecompacting || isEditing) && recompactError && (
                      <div className="memory-recompact-error" role="alert">{recompactError}</div>
                    )}

                    {/* 展开态：新旧对照预览 */}
                    {isExpanded && hasPreview ? (
                      <div className="memory-recompact-preview" onClick={(e) => e.stopPropagation()}>
                        <div className="memory-recompact-preview-bar">
                          <div className="tutor-segmented-pill memory-mode-pill" role="tablist" aria-label="新旧版本对比">
                            <button
                              type="button"
                              role="tab"
                              aria-selected={recompactPreviewTab === 'new'}
                              className={`tutor-segmented-opt${recompactPreviewTab === 'new' ? ' active' : ''}`}
                              onClick={() => setRecompactPreviewTab('new')}
                            >
                              新生成
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={recompactPreviewTab === 'original'}
                              className={`tutor-segmented-opt${recompactPreviewTab === 'original' ? ' active' : ''}`}
                              onClick={() => setRecompactPreviewTab('original')}
                            >
                              原版
                            </button>
                          </div>
                          <span className="memory-recompact-meta">溯源 {recompactPreview.source_count} 条</span>
                        </div>
                        <div className="memory-diary-preview expanded">
                          {recompactPreviewTab === 'new'
                            ? recompactPreview.candidate_summary
                            : recompactPreview.original_summary}
                        </div>
                        <div className="memory-recompact-actions">
                          <button
                            type="button"
                            className="memory-recompact-apply-btn"
                            disabled={savingDiary}
                            onClick={() => handleSaveDiarySummary(diary.id, recompactPreview.candidate_summary)}
                          >
                            {savingDiary ? '采纳中...' : '采纳替换'}
                          </button>
                          <button
                            type="button"
                            className="memory-recompact-keep-btn"
                            disabled={savingDiary}
                            onClick={() => {
                              setRecompactPreview(null);
                              setRecompactTargetId(null);
                              setRecompactError('');
                            }}
                          >
                            保留原版
                          </button>
                        </div>
                      </div>
                    ) : isExpanded && isEditing ? (
                      <div className="memory-diary-edit-wrap" onClick={(e) => e.stopPropagation()}>
                        <textarea
                          className="memory-diary-editor"
                          ref={(el) => {
                            if (el) {
                              el.style.height = 'auto';
                              el.style.height = `${Math.min(420, Math.max(180, el.scrollHeight + 4))}px`;
                            }
                          }}
                          value={editingDiaryText}
                          rows={8}
                          disabled={savingDiary}
                          onChange={(e) => {
                            setEditingDiaryText(e.target.value);
                            const el = e.target;
                            el.style.height = 'auto';
                            el.style.height = `${Math.min(420, Math.max(180, el.scrollHeight + 4))}px`;
                          }}
                          aria-label="编辑日记正文"
                        />
                        <div className="memory-recompact-actions">
                          <button
                            type="button"
                            className="memory-recompact-apply-btn"
                            disabled={savingDiary || !editingDiaryText.trim()}
                            onClick={() => handleSaveDiarySummary(diary.id, editingDiaryText)}
                          >
                            {savingDiary ? '保存中...' : '保存'}
                          </button>
                          <button
                            type="button"
                            className="memory-recompact-keep-btn"
                            disabled={savingDiary}
                            onClick={() => {
                              setEditingDiaryId(null);
                              setRecompactError('');
                            }}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`memory-diary-preview${isExpanded ? ' expanded' : ''}`}
                        onClick={() => toggleDiaryExpand(diary.id)}
                      >
                        {shortSummary}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="memory-empty-tip">
              暂无已归档日记
              <br />
              (累计 {threshold} 轮对话后自动生成)
            </div>
          )}

          {/* 底部查看数据库快捷入口 */}
          <div className="memory-panel-footer">
            <button
              type="button"
              className="memory-db-link"
              onClick={() => onOpenDatabaseViewer && onOpenDatabaseViewer('memory_logs')}
              title="查看底层 memory_logs 数据表"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
                <ellipse cx="12" cy="5" rx="9" ry="3" />
                <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
              </svg>
              <span>查看完整 memory_logs 数据表</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MemoryHubTabPanel(props) {
  return (
    <section
      className="ide-panel right-panel custom-scrollbar"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}
    >
      <MemoryHubBody {...props} showModeSegmentedPill={true} />
    </section>
  );
}
