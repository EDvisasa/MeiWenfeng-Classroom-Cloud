import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { API_BASE } from '../../config';

const KNOWN_TAG_META = {
  agent_execution_protocol: { title: '智能体执行协议', badge: 'Protocol' },
  retrieved_course_knowledge: { title: '课程讲义召回', badge: 'Course RAG' },
  retrieved_past_memory_archives: { title: '往日记忆归档', badge: 'Memory RAG' },
  recent_journal_summaries: { title: '近期日记摘要', badge: 'Journal' },
  course_context: { title: '课程上下文与大纲', badge: 'Course' },
  learning_decision_records: { title: '易错点追踪 (LDR)', badge: 'LDR' },
  glossary_context: { title: '分级术语表', badge: 'Glossary' },
  mission_context: { title: '学习目标契约', badge: 'Mission' },
  character_state: { title: '导师心绪与状态', badge: 'State' },
  current_session_history: { title: '会话历史边界导语', badge: 'Boundary' },
};

function estimateTokens(text) {
  if (!text) return 0;
  // 粗略估算：中文约 1.5 字/tok，英文/符号约 4 字/tok
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const other = Math.max(0, text.length - cjk);
  return Math.max(1, Math.round(cjk / 1.4 + other / 4));
}

function parseSystemModules(systemBody) {
  const modules = [];
  if (!systemBody || !systemBody.trim()) return modules;

  const tagRegex = /<([a-z][a-z0-9_]*)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi;
  let cursor = 0;
  let match;
  let preambleChunks = [];

  while ((match = tagRegex.exec(systemBody)) !== null) {
    const before = systemBody.slice(cursor, match.index).trim();
    if (before) preambleChunks.push(before);

    const tagName = match[1].toLowerCase();
    const meta = KNOWN_TAG_META[tagName] || {
      title: tagName.replace(/_/g, ' '),
      badge: 'XML',
    };
    modules.push({
      id: `sys-${tagName}-${modules.length}`,
      title: meta.title,
      badge: meta.badge,
      content: match[0].trim(),
      tokens: estimateTokens(match[0]),
    });
    cursor = match.index + match[0].length;
  }

  const tail = systemBody.slice(cursor).trim();
  if (preambleChunks.length > 0) {
    const mergedPreamble = preambleChunks.join('\n\n');
    modules.unshift({
      id: 'sys-persona-core',
      title: '核心系统人设与基础指令',
      badge: 'System',
      content: mergedPreamble,
      tokens: estimateTokens(mergedPreamble),
    });
  }
  if (tail) {
    const isBoundary = /current_session_history|SESSION CONVERSATION/i.test(tail);
    modules.push({
      id: 'sys-tail',
      title: isBoundary ? '会话历史边界导语' : '系统尾部附加指令',
      badge: isBoundary ? 'Boundary' : 'Directive',
      content: tail,
      tokens: estimateTokens(tail),
    });
  }

  return modules;
}

export function parsePayloadModules(rawText) {
  if (!rawText || !rawText.trim()) return [];
  const boundaryMarker = '\n\n--- [Message Boundary] ---\n\n';
  const rawParts = rawText.split(boundaryMarker);

  const modules = [];
  const conversationTurns = [];

  rawParts.forEach((part, idx) => {
    const trimmed = part.trim();
    if (!trimmed) return;
    const roleMatch = trimmed.match(/^\[(SYSTEM|USER|ASSISTANT|TOOL)\]\s*\n?([\s\S]*)$/i);
    if (!roleMatch) {
      modules.push({
        id: `raw-${idx}`,
        title: `报文片段 #${idx + 1}`,
        badge: 'Raw',
        content: trimmed,
        tokens: estimateTokens(trimmed),
      });
      return;
    }

    const role = roleMatch[1].toUpperCase();
    const body = roleMatch[2] || '';

    if (role === 'SYSTEM') {
      const parsedSys = parseSystemModules(body);
      if (parsedSys.length > 0) {
        modules.push(...parsedSys);
      } else {
        modules.push({
          id: `sys-${idx}`,
          title: '系统预设 (SYSTEM)',
          badge: 'System',
          content: body.trim(),
          tokens: estimateTokens(body),
        });
      }
    } else {
      conversationTurns.push({ role, body: body.trim(), idx });
    }
  });

  if (conversationTurns.length > 0) {
    const lastTurn = conversationTurns[conversationTurns.length - 1];
    const historyTurns = conversationTurns.slice(0, -1);

    if (historyTurns.length > 0) {
      const historyText = historyTurns
        .map((t, i) => `### #${i + 1} [${t.role}]\n${t.body}`)
        .join('\n\n---\n\n');
      modules.push({
        id: 'conv-history',
        title: `当前会话历史 (${historyTurns.length} 条)`,
        badge: 'History',
        content: historyText,
        tokens: estimateTokens(historyText),
      });
    }

    modules.push({
      id: 'conv-latest',
      title: `最新一轮输入 [${lastTurn.role}]`,
      badge: 'Latest',
      content: lastTurn.body,
      tokens: estimateTokens(lastTurn.body),
    });
  }

  return modules;
}

/**
 * UI 2.1 (ISSUE-85): 实时组装报文视窗 — 支持模块化分舱折叠与原始报文双视图切换
 */
export default function PayloadTabPanel({
  activeModel = '',
  activeSessionId = '',
  messages = [],
  personaType = 'simplified',
  atmosphereMode = 'daily',
}) {
  const [content, setContent] = useState('');
  const [tokenCount, setTokenCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState('modular'); // 'modular' | 'raw'
  const [expandedIds, setExpandedIds] = useState({});
  const [copiedId, setCopiedId] = useState(null);

  const fetchPayload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/chat/system_context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: activeSessionId || null,
          messages: messages || [],
          persona_type: personaType || 'simplified',
          atmosphere_mode: atmosphereMode || 'daily',
          current_file_path: '',
          cursor_line: 0,
          selection_start_line: 0,
          selection_end_line: 0,
          selected_text: '',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setContent(data.system_prompt || data.content || '暂无组装报文内容');
        setTokenCount(data.baseSystemTokens || data.tokens || 0);
      } else {
        setContent(`加载组装报文失败 (HTTP ${res.status})，请检查后端连接。`);
      }
    } catch (e) {
      setContent(`加载组装报文出错: ${e?.message || e}`);
    } finally {
      setLoading(false);
    }
  }, [activeSessionId, messages, personaType, atmosphereMode]);

  useEffect(() => {
    fetchPayload();
  }, [fetchPayload, activeModel]);

  const modules = useMemo(() => parsePayloadModules(content), [content]);
  const estimatedSum = useMemo(
    () => modules.reduce((acc, m) => acc + (m.tokens || 0), 0) || 1,
    [modules]
  );

  const toggleModule = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allExpanded = modules.length > 0 && modules.every((m) => expandedIds[m.id]);
  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next = {};
      modules.forEach((m) => { next[m.id] = true; });
      setExpandedIds(next);
    }
  };

  const handleCopy = async (id, text, e) => {
    if (e) e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // ignore clipboard errors in restricted environments
    }
  };

  return (
    <section className="ide-panel right-panel settings-workbench-panel payload-tab-panel" aria-label="实时组装报文视窗">
      <div className="right-content settings-workbench-body payload-tab-body">
        <div className="settings-card payload-main-card">
          <div className="settings-card-header-row payload-card-header">
            <div className="payload-tab-meta">
              <span className="settings-card-title" style={{ margin: 0 }}>组装报文</span>
              {tokenCount > 0 && <span className="payload-tab-tokens">~{tokenCount} tok</span>}
            </div>
            <div className="payload-tab-actions">
              <div className="tutor-segmented-pill payload-segmented-pill" role="tablist" aria-label="报文视图模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'modular'}
                  className={`tutor-segmented-opt${viewMode === 'modular' ? ' active' : ''}`}
                  onClick={() => setViewMode('modular')}
                >
                  分舱
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'raw'}
                  className={`tutor-segmented-opt${viewMode === 'raw' ? ' active' : ''}`}
                  onClick={() => setViewMode('raw')}
                >
                  原文
                </button>
              </div>
              <div className="settings-icon-actions">
                {viewMode === 'modular' && modules.length > 0 && (
                  <button
                    type="button"
                    className="settings-icon-btn"
                    onClick={handleToggleAll}
                    title={allExpanded ? '全部收起' : '全部展开'}
                    aria-label={allExpanded ? '全部收起' : '全部展开'}
                  >
                    <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {allExpanded ? (
                        <>
                          <polyline points="17 11 12 6 7 11" />
                          <polyline points="17 18 12 13 7 18" />
                        </>
                      ) : (
                        <>
                          <polyline points="7 13 12 18 17 13" />
                          <polyline points="7 6 12 11 17 6" />
                        </>
                      )}
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  className="settings-icon-btn"
                  onClick={(e) => handleCopy('all', content, e)}
                  title="复制完整报文"
                  aria-label="复制完整报文"
                  disabled={!content}
                >
                  {copiedId === 'all' ? (
                    <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  className={`settings-icon-btn${loading ? ' spinning' : ''}`}
                  onClick={fetchPayload}
                  disabled={loading}
                  title="刷新快照"
                  aria-label="刷新快照"
                >
                  <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="23 4 23 10 17 10" />
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'raw' ? (
            <pre className="payload-tab-pre payload-raw-box">{content || '加载中...'}</pre>
          ) : modules.length === 0 ? (
            <div className="payload-empty-hint">{loading ? '正在组装报文快照...' : '暂无组装报文内容'}</div>
          ) : (
            <div className="payload-module-list">
              {modules.map((mod) => {
                const isOpen = Boolean(expandedIds[mod.id]);
                const pct = Math.max(1, Math.round((mod.tokens / estimatedSum) * 100));
                return (
                  <section key={mod.id} className={`payload-module-card ${isOpen ? 'open' : ''}`}>
                    <div
                      className="payload-module-header"
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      onClick={() => toggleModule(mod.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleModule(mod.id);
                        }
                      }}
                    >
                      <svg
                        className={`payload-module-chevron ${isOpen ? 'open' : ''}`}
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                      <span className="payload-module-title">{mod.title}</span>
                      <span className="payload-module-badge">{mod.badge}</span>
                      <span className="payload-module-stats">~{mod.tokens} tok · {pct}%</span>
                      <button
                        type="button"
                        className="payload-module-copy"
                        onClick={(e) => handleCopy(mod.id, mod.content, e)}
                        title="复制此模块"
                        aria-label={`复制 ${mod.title}`}
                      >
                        {copiedId === mod.id ? (
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        ) : (
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                          </svg>
                        )}
                      </button>
                    </div>
                    {isOpen && (
                      <pre className="payload-module-pre">{mod.content}</pre>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
