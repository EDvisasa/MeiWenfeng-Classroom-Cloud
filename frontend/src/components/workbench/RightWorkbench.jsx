import React from 'react';
import LauncherGrid from './LauncherGrid';

export const WORKBENCH_TAB_META = {
  status: {
    label: '导师状态',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c1.6-3.8 5-6 8-6s6.4 2.2 8 6" />
      </svg>
    ),
  },
  outline: {
    label: '课程大纲',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="8" y1="6" x2="21" y2="6" />
        <line x1="8" y1="12" x2="21" y2="12" />
        <line x1="8" y1="18" x2="21" y2="18" />
        <circle cx="4" cy="6" r="1" fill="currentColor" />
        <circle cx="4" cy="12" r="1" fill="currentColor" />
        <circle cx="4" cy="18" r="1" fill="currentColor" />
      </svg>
    ),
  },
  memory: {
    label: '记忆中枢',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      </svg>
    ),
  },
  ui: {
    label: '外观与主题',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
  api: {
    label: '模型与 API',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 2v6M15 2v6M5 8h14M6 8a6 6 0 0 0 12 0M12 14v8" />
      </svg>
    ),
  },
  knowledge: {
    label: '知识档案库',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    ),
  },
  curator: {
    label: '教务助手',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="4" rx="1" />
        <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
        <line x1="10" y1="13" x2="14" y2="13" />
      </svg>
    ),
  },
  changes: {
    label: '变更记录',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="18" cy="18" r="3" />
        <circle cx="6" cy="6" r="3" />
        <path d="M13 6h3a2 2 0 0 1 2 2v7" />
        <line x1="6" y1="9" x2="6" y2="21" />
      </svg>
    ),
  },
  ldr: {
    label: '易错点',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2L2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </svg>
    ),
  },
  database: {
    label: '数据库',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <ellipse cx="12" cy="5" rx="9" ry="3" />
        <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
      </svg>
    ),
  },
  payload: {
    label: '报文视窗',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    ),
  },
  backup: {
    label: '数据备份',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    ),
  },
  start: {
    label: '开始',
    icon: (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
};

export const DEFAULT_WORKBENCH_TABS = ['status', 'outline', 'start'];

/**
 * UI 2.0 Phase 2 (ISSUE-79): 右侧动态多标签工作台容器
 * - 统一 44px 超薄动态标签栏（默认打开「导师状态」「课程大纲」「开始」）
 * - 支持按需开关标签页、点击「+」进入「开始」磁贴启动台、一键全屏展开与折叠
 */
export default function RightWorkbench({
  openTabs = DEFAULT_WORKBENCH_TABS,
  activeTab = 'status',
  isFullscreen = false,
  isCompactOverlay = false,
  onSelectTab,
  onCloseTab,
  onReorderTabs,
  onOpenStartTab,
  onLaunchModule,
  onToggleFullscreen,
  onCollapse,
  renderTabContent,
}) {
  const canClose = openTabs.length > 1;
  const tabsScrollRef = React.useRef(null);
  const tabRefs = React.useRef({});
  const [dragVisual, setDragVisual] = React.useState(null); // { tabId, offsetX }
  const suppressNextClickRef = React.useRef(false);
  const openTabsRef = React.useRef(openTabs);
  openTabsRef.current = openTabs;
  const onReorderRef = React.useRef(onReorderTabs);
  onReorderRef.current = onReorderTabs;

  // 切换标签时自动将当前标签平滑滚动至可视区域
  React.useEffect(() => {
    const container = tabsScrollRef.current;
    if (!container || dragVisual) return;
    const activeEl = container.querySelector('.workbench-tab.active');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeTab, openTabs.length, dragVisual]);

  // 鼠标滚轮在标签栏上直接左右滑动
  const handleTabsWheel = (e) => {
    const el = tabsScrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  // VS Code / Chrome 式：锁定在顶栏内的纯水平拖拽排序（绝不脱离顶栏漂浮）
  const handleTabMouseDown = (e, tabId) => {
    if (e.button !== 0 || !onReorderRef.current || openTabsRef.current.length <= 1) return;
    if (e.target.closest('.workbench-tab-close')) return;

    const startClientX = e.clientX;
    let anchorX = startClientX;
    let started = false;

    const onMove = (mv) => {
      const totalDelta = mv.clientX - startClientX;
      if (!started) {
        if (Math.abs(totalDelta) < 5) return;
        started = true;
        suppressNextClickRef.current = true;
        document.body.style.userSelect = 'none';
      }

      const dx = mv.clientX - anchorX;
      const tabs = openTabsRef.current;
      const curIdx = tabs.indexOf(tabId);
      const curEl = tabRefs.current[tabId];

      if (curEl && curIdx !== -1) {
        const curRect = curEl.getBoundingClientRect();
        const curCenter = curRect.left + curRect.width / 2;

        // 向右跨过相邻标签中线 -> 实时原位换位
        if (dx > 0 && curIdx < tabs.length - 1) {
          const nextId = tabs[curIdx + 1];
          const nextEl = tabRefs.current[nextId];
          if (nextEl) {
            const nextRect = nextEl.getBoundingClientRect();
            if (curCenter > nextRect.left + nextRect.width / 2) {
              onReorderRef.current(tabId, nextId);
              anchorX += nextRect.width + 4;
              setDragVisual({ tabId, offsetX: mv.clientX - anchorX });
              return;
            }
          }
        }

        // 向左跨过相邻标签中线 -> 实时原位换位
        if (dx < 0 && curIdx > 0) {
          const prevId = tabs[curIdx - 1];
          const prevEl = tabRefs.current[prevId];
          if (prevEl) {
            const prevRect = prevEl.getBoundingClientRect();
            if (curCenter < prevRect.left + prevRect.width / 2) {
              onReorderRef.current(tabId, prevId);
              anchorX -= prevRect.width + 4;
              setDragVisual({ tabId, offsetX: mv.clientX - anchorX });
              return;
            }
          }
        }
      }

      // 限制在顶栏可视边界附近，确保始终贴合顶栏轨道
      const clampedDx = Math.max(-240, Math.min(240, mv.clientX - anchorX));
      setDragVisual({ tabId, offsetX: clampedDx });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (started) {
        document.body.style.userSelect = '';
        setDragVisual(null);
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // 在标签栏空白区按住鼠标左右拖移滚动
  const handleBarMouseDown = (e) => {
    if (e.button !== 0 || e.target !== tabsScrollRef.current) return;
    const el = tabsScrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    const onMove = (mv) => {
      if (!tabsScrollRef.current) return;
      tabsScrollRef.current.scrollLeft = startScrollLeft - (mv.clientX - startX);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className={`right-workbench${isFullscreen ? ' fullscreen' : ''}`} aria-label="右侧动态多标签工作台">
      {/* 44px 动态多标签顶栏（VS Code 式轨道锁定水平拖拽排序 + 滚轮/空白拖移） */}
      <div className="workbench-tabbar">
        <div
          ref={tabsScrollRef}
          className="workbench-tabs-scroll"
          role="tablist"
          aria-label="工作台标签页"
          onWheel={handleTabsWheel}
          onMouseDown={handleBarMouseDown}
        >
          {openTabs.map((tabId) => {
            const meta = WORKBENCH_TAB_META[tabId] || { label: tabId, icon: null };
            const isActive = tabId === activeTab;
            const isDragging = dragVisual?.tabId === tabId;
            return (
              <div
                key={tabId}
                ref={(el) => {
                  if (el) tabRefs.current[tabId] = el;
                  else delete tabRefs.current[tabId];
                }}
                role="tab"
                tabIndex={0}
                aria-selected={isActive}
                className={`workbench-tab${isActive ? ' active' : ''}${isDragging ? ' dragging-rail' : ''}`}
                style={
                  isDragging
                    ? { transform: `translate3d(${Math.round(dragVisual.offsetX)}px, 0, 0)` }
                    : undefined
                }
                onMouseDown={(e) => handleTabMouseDown(e, tabId)}
                onClick={() => {
                  if (suppressNextClickRef.current) return;
                  onSelectTab && onSelectTab(tabId);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTab && onSelectTab(tabId);
                  }
                }}
              >
                {meta.icon && <span className="workbench-tab-icon">{meta.icon}</span>}
                <span className="workbench-tab-label">{meta.label}</span>
                {canClose && (
                  <button
                    type="button"
                    className="workbench-tab-close"
                    aria-label={`关闭 ${meta.label}`}
                    title={`关闭 ${meta.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab && onCloseTab(tabId);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 右侧极简操作图标：+（开始）、全屏、收起 */}
        <div className="workbench-tabbar-actions">
          <button
            type="button"
            className="panel-icon-btn"
            onClick={onOpenStartTab}
            aria-label="打开开始启动台"
            title="打开「开始」启动台"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>

          {!isCompactOverlay && (
            <button
              type="button"
              className={`panel-icon-btn${isFullscreen ? ' active' : ''}`}
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? '退出工作台全屏' : '全屏展开工作台'}
              title={isFullscreen ? '退出全屏' : '全屏展开'}
            >
              {isFullscreen ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="4 14 10 14 10 20" />
                  <polyline points="20 10 14 10 14 4" />
                  <line x1="14" y1="10" x2="21" y2="3" />
                  <line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="15 3 21 3 21 9" />
                  <polyline points="9 21 3 21 3 15" />
                  <line x1="21" y1="3" x2="14" y2="10" />
                  <line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              )}
            </button>
          )}

          {onCollapse && (
            <button
              type="button"
              className="panel-icon-btn"
              onClick={onCollapse}
              aria-label="收起右侧工作台"
              title="收起右侧工作台"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <rect x="15" y="3" width="6" height="18" rx="1.5" fill="currentColor" stroke="none" opacity="0.88" />
                <line x1="15" y1="3" x2="15" y2="21" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* 标签正文内容区 */}
      <div className="workbench-body">
        {activeTab === 'start' ? (
          <LauncherGrid onLaunchModule={onLaunchModule} />
        ) : (
          renderTabContent && renderTabContent(activeTab)
        )}
      </div>
    </div>
  );
}
