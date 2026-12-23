import React, { useEffect, useMemo, useRef, useState } from 'react';

const TRIO_SESSION_ID = 'openclaw_trio_chat';

function extractPreviewText(session) {
  const msgs = Array.isArray(session?.messages) ? session.messages : [];
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i];
    if (!m || m.role === 'system_info') continue;
    const raw = String(m.content || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[#*`>_~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw) return raw;
  }
  return '';
}

function formatShortTime(ts) {
  if (!ts) return '';
  const str = String(ts).replace('T', ' ');
  const m = str.match(/(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
  if (m) return `${m[1]}/${m[2]} ${m[3]}`;
  return str.slice(0, 16);
}

/**
 * UI 2.0 Phase 1 (ISSUE-78): 左侧常驻可折叠历史与导航边栏
 * - 「小白有话说」独立可折叠分栏（下挂常驻三人对话，不可删改）
 * - 「日常伴读」收纳全部历史对话 + 关键词实时搜索
 * - DSH Tavern 同款微交互：悬停「···」菜单（重命名/彻底删除）、行内预览展开「⌄」、一键展开/收起全部与管理模式
 */
export default function LeftSidebar({
  collapsed = false,
  width = 248,
  onToggleCollapse,
  sessions = [],
  activeSessionId = '',
  onNewSession,
  onSwitchSession,
  onRenameSession,
  onDeleteSession,
  isStreaming = false,
  theme = 'light',
  onToggleTheme,
  mission = null,
  activeRightTab = 'status',
  onOpenKnowledgeLibrary,
  onOpenDatabaseViewer,
  onSelectRightTab,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [manageMode, setManageMode] = useState(false);
  const [openMenuSessionId, setOpenMenuSessionId] = useState(null);
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [expandedSessions, setExpandedSessions] = useState({});
  const menuContainerRef = useRef(null);

  useEffect(() => {
    if (!openMenuSessionId) return undefined;
    const handleOutside = (ev) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(ev.target)) {
        setOpenMenuSessionId(null);
      }
    };
    const handleKey = (ev) => {
      if (ev.key === 'Escape') setOpenMenuSessionId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenuSessionId]);

  const { groups } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = (sessions || []).filter((s) => {
      if (!q) return true;
      return String(s.title || '').toLowerCase().includes(q);
    });

    let trio = null;
    const dailyItems = [];

    for (const s of filtered) {
      if (s.id === TRIO_SESSION_ID) {
        trio = s;
        continue;
      }
      dailyItems.push(s);
    }

    const orderedGroups = [];
    if (trio) {
      orderedGroups.push({
        key: 'trio',
        label: '小白有话说',
        isTrioGroup: true,
        items: [trio],
      });
    }
    if (dailyItems.length > 0) {
      orderedGroups.push({
        key: 'default',
        label: '日常伴读',
        isTrioGroup: false,
        items: dailyItems,
      });
    }

    return { groups: orderedGroups };
  }, [sessions, searchQuery]);

  if (collapsed) return null;

  const allCollapsed = groups.length > 0 && groups.every((g) => Boolean(collapsedGroups[g.key]));

  const toggleGroup = (key) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleAllGroups = () => {
    const nextState = {};
    for (const g of groups) {
      nextState[g.key] = !allCollapsed;
    }
    setCollapsedGroups(nextState);
  };

  const beginRename = (sess) => {
    setOpenMenuSessionId(null);
    setEditingSessionId(sess.id);
    setEditingTitle(sess.title || '新对话');
  };

  const commitRename = (sess) => {
    const trimmed = editingTitle.trim();
    setEditingSessionId(null);
    if (trimmed && trimmed !== sess.title && onRenameSession) {
      onRenameSession(sess.id, trimmed);
    }
  };

  const toggleExpandSession = (sessionId, e) => {
    e.stopPropagation();
    setExpandedSessions((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
  };

  return (
    <aside
      className="left-sidebar"
      aria-label="历史会话与导航"
      style={{ width: `${width}px`, minWidth: `${width}px` }}
    >
      {/* 超薄顶栏：收起按钮锁定在最左侧（与收起态 ChatPanel 展开按钮严格同位，原地开关免移鼠） */}
      <div className="left-sidebar-header">
        <button
          type="button"
          className="panel-icon-btn left-sidebar-collapse-btn"
          onClick={onToggleCollapse}
          aria-label="收起左侧边栏"
          title="收起左侧边栏"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <rect x="3" y="3" width="6" height="18" rx="1.5" fill="currentColor" stroke="none" opacity="0.88" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>
        <div className="left-sidebar-brand">
          <div className="left-sidebar-logo-wrap">
            <img
              src="/brand_logo.png"
              alt="随身课堂"
              className="left-sidebar-logo"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          </div>
          <span className="left-sidebar-brand-title">随身课堂</span>
          <span
            className={`left-sidebar-status-dot${isStreaming ? ' streaming' : ''}`}
            title={isStreaming ? '导师思考中...' : '课堂连通正常'}
          />
        </div>
      </div>

      {/* 新建对话 + 搜索 */}
      <div className="left-sidebar-actions">
        <button
          type="button"
          className="left-new-chat-btn"
          onClick={onNewSession}
          aria-label="开启新对话"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>新建对话</span>
        </button>

        <div className="left-sidebar-search">
          <svg className="left-search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            className="left-search-input"
            aria-label="搜索历史会话"
            placeholder="搜索历史会话..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="left-search-clear"
              aria-label="清空会话搜索"
              onClick={() => setSearchQuery('')}
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* 历史记录微工具栏（DSH Tavern 同款：历史对话 | 展开/收起 · 管理） */}
      <div className="left-history-toolbar">
        <span className="left-history-toolbar-label">历史对话</span>
        <div className="left-history-toolbar-actions">
          {groups.length > 0 && (
            <button
              type="button"
              className="left-history-mini-btn"
              onClick={toggleAllGroups}
              title={allCollapsed ? '展开全部分组' : '收起全部分组'}
            >
              {allCollapsed ? '展开全部' : '收起全部'}
            </button>
          )}
          <button
            type="button"
            className={`left-history-mini-btn${manageMode ? ' active' : ''}`}
            onClick={() => {
              setManageMode((v) => !v);
              setOpenMenuSessionId(null);
            }}
          >
            {manageMode ? '完成' : '管理'}
          </button>
        </div>
      </div>

      {/* 分组会话列表 */}
      <div className="left-sidebar-sessions">
        {groups.length === 0 ? (
          <div className="left-sidebar-empty">未找到匹配的历史会话</div>
        ) : (
          groups.map((group) => {
            const isGroupCollapsed = Boolean(collapsedGroups[group.key]);
            return (
              <div key={group.key} className="left-session-group">
                <button
                  type="button"
                  className="left-group-header"
                  aria-expanded={!isGroupCollapsed}
                  onClick={() => toggleGroup(group.key)}
                >
                  <span className={`left-group-caret${isGroupCollapsed ? ' collapsed' : ''}`} aria-hidden="true" />
                  <span className="left-group-label">{group.label}</span>
                  <span className="left-group-count">{group.items.length}</span>
                </button>
                {!isGroupCollapsed && (
                  <div className="left-group-items">
                    {group.items.map((sess) => {
                      const isActive = sess.id === activeSessionId;
                      const isTrioItem = group.isTrioGroup || sess.id === TRIO_SESSION_ID;
                      const isEditing = editingSessionId === sess.id;
                      const isMenuOpen = openMenuSessionId === sess.id;
                      const isExpanded = Boolean(expandedSessions[sess.id]);
                      const previewText = extractPreviewText(sess);
                      const shortTime = formatShortTime(sess.updated_at);
                      const msgCount = Array.isArray(sess.messages)
                        ? sess.messages.filter((m) => m && m.role !== 'system_info').length
                        : 0;

                      return (
                        <div
                          key={sess.id}
                          role="button"
                          tabIndex={0}
                          className={`left-session-item${isTrioItem ? ' trio' : ''}${isActive ? ' active' : ''}${isMenuOpen ? ' menu-open' : ''}`}
                          onClick={() => {
                            if (!isEditing) onSwitchSession && onSwitchSession(sess.id);
                          }}
                          onKeyDown={(e) => {
                            if (isEditing) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSwitchSession && onSwitchSession(sess.id);
                            }
                          }}
                        >
                          <div className="left-session-row-top">
                            {isEditing ? (
                              <input
                                type="text"
                                className="left-session-rename-input"
                                aria-label="重命名会话"
                                value={editingTitle}
                                autoFocus
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onBlur={() => commitRename(sess)}
                                onKeyDown={(e) => {
                                  e.stopPropagation();
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitRename(sess);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingSessionId(null);
                                  }
                                }}
                              />
                            ) : (
                              <span className="left-session-title">
                                {sess.title || (isTrioItem ? '小白有话说...' : '新对话')}
                              </span>
                            )}

                            {!isEditing && isTrioItem && (
                              <span className="left-trio-tag">常驻</span>
                            )}

                            {!isEditing && !isTrioItem && (
                              manageMode ? (
                                <button
                                  type="button"
                                  className="left-session-delete always-visible"
                                  aria-label={`删除会话 ${sess.title || '新对话'}`}
                                  title="彻底删除"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteSession && onDeleteSession(sess.id, e);
                                  }}
                                >
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                    <path d="M10 11v6" />
                                    <path d="M14 11v6" />
                                  </svg>
                                </button>
                              ) : (
                                <div
                                  className="left-session-menu-anchor"
                                  ref={isMenuOpen ? menuContainerRef : null}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {isMenuOpen ? (
                                    <div className="left-session-inline-actions" role="menu" aria-label="会话操作">
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="left-session-action-icon"
                                        aria-label="重命名"
                                        title="重命名"
                                        onClick={() => beginRename(sess)}
                                      >
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                          <path d="M12 20h9" />
                                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                        </svg>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="left-session-action-icon danger"
                                        aria-label="彻底删除"
                                        title="彻底删除"
                                        onClick={(e) => {
                                          setOpenMenuSessionId(null);
                                          onDeleteSession && onDeleteSession(sess.id, e);
                                        }}
                                      >
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                          <polyline points="3 6 5 6 21 6" />
                                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                          <path d="M10 11v6" />
                                          <path d="M14 11v6" />
                                        </svg>
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="left-session-more-btn"
                                      aria-label={`更多操作 ${sess.title || '新对话'}`}
                                      aria-haspopup="menu"
                                      aria-expanded={false}
                                      title="更多操作"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenMenuSessionId(sess.id);
                                      }}
                                    >
                                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                        <circle cx="5" cy="12" r="1.8" />
                                        <circle cx="12" cy="12" r="1.8" />
                                        <circle cx="19" cy="12" r="1.8" />
                                      </svg>
                                    </button>
                                  )}
                                </div>
                              )
                            )}
                          </div>

                          {/* 第二行：最近消息摘要 + 可展开微箭头 */}
                          {(previewText || shortTime) && (
                            <div className="left-session-row-sub">
                              <span className={`left-session-preview${isExpanded ? ' expanded' : ''}`}>
                                {previewText || shortTime}
                              </span>
                              {previewText && (
                                <button
                                  type="button"
                                  className={`left-session-expand-btn${isExpanded ? ' expanded' : ''}`}
                                  aria-label={isExpanded ? '收起摘要' : '展开摘要'}
                                  aria-expanded={isExpanded}
                                  title={isExpanded ? '收起摘要' : '展开摘要'}
                                  onClick={(e) => toggleExpandSession(sess.id, e)}
                                >
                                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="6 9 12 15 18 9" />
                                  </svg>
                                </button>
                              )}
                            </div>
                          )}

                          {isExpanded && (shortTime || msgCount > 0) && (
                            <div className="left-session-expanded-meta">
                              {shortTime && <span>{shortTime}</span>}
                              {msgCount > 0 && <span>{msgCount} 条记录</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 左下角极简入口：单一「更多」线框图标直达「开始」启动台 */}
      <div className="left-sidebar-footer">
        <button
          type="button"
          className={`left-footer-btn left-footer-more-btn${activeRightTab === 'start' ? ' active' : ''}`}
          onClick={() => onSelectRightTab && onSelectRightTab('start')}
          aria-label="更多功能"
          title="更多功能（打开「开始」启动台）"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
          </svg>
          {mission?.is_drafting && <span className="left-footer-dot" title="目标拟定期锁定" />}
        </button>
      </div>
    </aside>
  );
}
