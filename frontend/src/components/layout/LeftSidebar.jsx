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
      {/* 超薄顶栏 */}
      <div className="left-sidebar-header">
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
        <button
          type="button"
          className="panel-icon-btn"
          onClick={onToggleCollapse}
          aria-label="收起左侧边栏"
          title="收起左侧边栏"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>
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

      {/* 左下角统一快捷工具区 */}
      <div className="left-sidebar-footer">
        <button
          type="button"
          className="left-footer-btn"
          onClick={onOpenKnowledgeLibrary}
          aria-label="知识与微课档案库"
          title={mission?.is_drafting ? '知识与微课档案库 (当前处于目标拟定期·只读锁定)' : '知识与微课档案库'}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M1 2.828c.885-.37 2.154-.769 3.388-.893 1.33-.134 2.458.063 3.112.752v9.746c-.935-.53-2.12-.603-3.213-.493-1.18.12-2.37.492-3.287.813V2.828zm7.5 9.605c.654-.689 1.782-.886 3.112-.752 1.234.124 2.503.523 3.388.893V3.682c-.917-.321-2.107-.693-3.287-.813-1.094-.11-2.278-.037-3.213.493v9.071zM8 1.783C7.015.936 5.587.81 4.287.94c-1.514.153-3.042.672-3.994 1.105A.5.5 0 0 0 0 2.5v11a.5.5 0 0 0 .707.455c.882-.4 2.303-.881 3.68-1.02 1.409-.142 2.59.087 3.223.877a.5.5 0 0 0 .78 0c.633-.79 1.814-1.019 3.222-.877 1.378.139 2.8.62 3.681 1.02A.5.5 0 0 0 16 13.5v-11a.5.5 0 0 0-.293-.455c-.952-.433-2.48-.952-3.994-1.105C10.413.809 8.985.936 8 1.783z" />
          </svg>
          {mission?.is_drafting && <span className="left-footer-dot" title="目标拟定期锁定" />}
        </button>

        <button
          type="button"
          className="left-footer-btn"
          onClick={onOpenDatabaseViewer}
          aria-label="查看数据库"
          title="查看数据库"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M14 3c0 1.1-2.7 2-6 2S2 4.1 2 3s2.7-2 6-2 6 .9 6 2zm0 4c0 1.1-2.7 2-6 2S2 8.1 2 7V5c.8.6 2.3 1 4 1s3.2-.4 4-1v2zm0 4c0 1.1-2.7 2-6 2S2 12.1 2 11V9c.8.6 2.3 1 4 1s3.2-.4 4-1v2zm-6 4c-3.3 0-6-.9-6-2v-2c.8.6 2.3 1 4 1s3.2-.4 4-1v2c0 1.1-2.7 2-6 2z" />
          </svg>
        </button>

        <button
          type="button"
          className={`left-footer-btn${activeRightTab === 'ui' ? ' active' : ''}`}
          onClick={() => onSelectRightTab && onSelectRightTab('ui')}
          aria-label="UI 设置"
          title="UI 设置"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M9.405 1.05c-.413-1.4-2.397-1.4-2.81 0l-.1.34a1.464 1.464 0 0 1-2.105.872l-.31-.17c-1.283-.698-2.686.705-1.987 1.987l.169.311c.446.82.023 1.841-.872 2.105l-.34.1c-1.4.413-1.4 2.397 0 2.81l.34.1a1.464 1.464 0 0 1 .872 2.105l-.17.31c-.698 1.283.705 2.686 1.987 1.987l.311-.169a1.464 1.464 0 0 1 2.105.872l.1.34c.413 1.4 2.397 1.4 2.81 0l.1-.34a1.464 1.464 0 0 1 2.105-.872l.31.17c1.283.698 2.686-.705 1.987-1.987l-.169-.311a1.464 1.464 0 0 1 .872-2.105l.34-.1c1.4-.413 1.4-2.397 0-2.81l-.34-.1a1.464 1.464 0 0 1-.872-2.105l.17-.31c.698-1.283-.705-2.686-1.987-1.987l-.311.169a1.464 1.464 0 0 1-2.105-.872l-.1-.34zM8 10.93a2.93 2.93 0 1 1 0-5.86 2.93 2.93 0 0 1 0 5.86z" />
          </svg>
        </button>

        <button
          type="button"
          className={`left-footer-btn${activeRightTab === 'api' ? ' active' : ''}`}
          onClick={() => onSelectRightTab && onSelectRightTab('api')}
          aria-label="API 配置"
          title="API 配置"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 2v4M10 2v4M3 6h10M4 6a4 4 0 0 0 8 0M8 10v4" />
          </svg>
        </button>

        <button
          type="button"
          className="left-footer-btn"
          onClick={onToggleTheme}
          aria-label="切换明暗主题"
          title={`切换主题（当前：${theme === 'paper' ? '暖米纸书卷' : (theme === 'dark' ? '深石板暗色' : '冷白极简')}）`}
        >
          {theme === 'light' ? (
            <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8.5 2.5a6 6 0 1 0 5 9.8c-.5-.4-1.2-.2-1.4.4a4.5 4.5 0 1 1-5.1-6c.6-.2.8-.9.4-1.4a5.9 5.9 0 0 0 1.1-2.8z" />
            </svg>
          ) : theme === 'paper' ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0-2a.75.75 0 0 1 .75.75v1a.75.75 0 0 1-1.5 0v-1c0-.4.3-.75.75-.75zm0 11a.75.75 0 0 1 .75.75v1a.75.75 0 0 1-1.5 0v-1c0-.4.3-.75.75-.75zm5.66-8.24a.75.75 0 0 1 0 1.06l-.7.7a.75.75 0 1 1-1.06-1.06l.7-.7a.75.75 0 0 1 1.06 0zm-8.48 8.48a.75.75 0 0 1 0 1.06l-.7.7a.75.75 0 1 1-1.06-1.06l.7-.7a.75.75 0 0 1 1.06 0zM14.5 8a.75.75 0 0 1-.75.75h-1a.75.75 0 0 1 0-1.5h1c.4 0 .75.3.75.75zM3.5 8a.75.75 0 0 1-.75.75h-1a.75.75 0 0 1 0-1.5h1c.4 0 .75.3.75.75zm10.16 4.34a.75.75 0 0 1-1.06 0l-.7-.7a.75.75 0 1 1 1.06-1.06l.7.7a.75.75 0 0 1 0 1.06zm-8.48-8.48a.75.75 0 0 1-1.06 0l-.7-.7a.75.75 0 1 1 1.06-1.06l.7.7a.75.75 0 0 1 0 1.06z" />
            </svg>
          )}
        </button>
      </div>
    </aside>
  );
}
