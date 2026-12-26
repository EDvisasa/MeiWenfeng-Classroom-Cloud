import React from 'react';

const SESSION_PAGE_SIZE = 8;
const NEAR_BOTTOM_THRESHOLD_PX = 48;
const SCROLL_BTN_THRESHOLD_PX = 120;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

/**
 * Sticky auto-scroll controller for .chat-history:
 * snaps cleanly during streaming when near the bottom, pauses as soon as the user
 * scrolls up, and restores tracking on bottom return, user turn, or session switch.
 */
export function useStickyChatScroll({
  activeSessionId,
  scrollToBottomSignal = 0,
  messages,
  isStreaming,
  chatEndRef,
}) {
  const chatHistoryRef = React.useRef(null);
  const shouldAutoScrollRef = React.useRef(true);
  const lastScrollTopRef = React.useRef(0);
  const isSmoothScrollingRef = React.useRef(false);
  const prevSessionIdRef = React.useRef(activeSessionId);
  const prevSignalRef = React.useRef(scrollToBottomSignal);
  const prevMessagesLenRef = React.useRef(Array.isArray(messages) ? messages.length : 0);
  const [showScrollBottom, setShowScrollBottom] = React.useState(false);

  const scrollToBottom = React.useCallback(
    (behavior = 'auto') => {
      const el = chatHistoryRef.current;
      if (!el) {
        chatEndRef?.current?.scrollIntoView?.({ behavior });
        return;
      }
      if (behavior === 'smooth' && typeof el.scrollTo === 'function') {
        isSmoothScrollingRef.current = true;
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        isSmoothScrollingRef.current = false;
        el.scrollTop = el.scrollHeight;
        lastScrollTopRef.current = el.scrollTop;
        chatEndRef?.current?.scrollIntoView?.({ behavior: 'auto' });
      }
    },
    [chatEndRef]
  );

  const syncBottomVisibility = React.useCallback((nextVisible) => {
    setShowScrollBottom((prev) => (prev === nextVisible ? prev : nextVisible));
  }, []);

  const handleChatScroll = React.useCallback(() => {
    const el = chatHistoryRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const gap = Math.max(0, el.scrollHeight - currentTop - el.clientHeight);
    const movedUp = currentTop < lastScrollTopRef.current - 1;
    lastScrollTopRef.current = currentTop;

    if (isSmoothScrollingRef.current && gap > NEAR_BOTTOM_THRESHOLD_PX && !movedUp) {
      return;
    }

    isSmoothScrollingRef.current = false;
    const isNearBottom = gap <= NEAR_BOTTOM_THRESHOLD_PX;
    shouldAutoScrollRef.current = isNearBottom;
    syncBottomVisibility(!isNearBottom && gap > SCROLL_BTN_THRESHOLD_PX);
  }, [syncBottomVisibility]);

  const scrollNowToBottom = React.useCallback(() => {
    shouldAutoScrollRef.current = true;
    syncBottomVisibility(false);
    scrollToBottom('smooth');
  }, [scrollToBottom, syncBottomVisibility]);

  useIsomorphicLayoutEffect(() => {
    const len = Array.isArray(messages) ? messages.length : 0;
    const lastRole = len > 0 ? messages[len - 1]?.role : null;
    const sessionChanged = prevSessionIdRef.current !== activeSessionId;
    const signalChanged = prevSignalRef.current !== scrollToBottomSignal;
    const newUserTurnAppended = len > prevMessagesLenRef.current && lastRole === 'user';

    prevSessionIdRef.current = activeSessionId;
    prevSignalRef.current = scrollToBottomSignal;
    prevMessagesLenRef.current = len;

    if (sessionChanged || signalChanged || newUserTurnAppended) {
      shouldAutoScrollRef.current = true;
      syncBottomVisibility(false);
      scrollToBottom('auto');
      return;
    }

    if (shouldAutoScrollRef.current) {
      scrollToBottom('auto');
    } else {
      const el = chatHistoryRef.current;
      if (el) {
        const gap = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
        syncBottomVisibility(gap > SCROLL_BTN_THRESHOLD_PX);
      }
    }
  }, [messages, isStreaming, activeSessionId, scrollToBottomSignal, scrollToBottom, syncBottomVisibility]);

  return {
    chatHistoryRef,
    showScrollBottom,
    handleChatScroll,
    scrollNowToBottom,
  };
}

export default function SessionListPopover({
  sessions,
  activeSessionId,
  onSwitchSession,
  onDeleteSession,
  onClose,
  anchorRef
}) {
  const sortedSessions = React.useMemo(() => {
    if (!Array.isArray(sessions)) return [];
    return [...sessions].sort((a, b) =>
      a.id === 'openclaw_trio_chat' ? -1 : b.id === 'openclaw_trio_chat' ? 1 : 0
    );
  }, [sessions]);

  const [searchQuery, setSearchQuery] = React.useState('');
  const [currentPage, setCurrentPage] = React.useState(() => {
    const activeIdx = sortedSessions.findIndex((s) => s.id === activeSessionId);
    return activeIdx >= 0 ? Math.floor(activeIdx / SESSION_PAGE_SIZE) + 1 : 1;
  });

  React.useEffect(() => {
    const handleOutsideMouseDown = (event) => {
      if (anchorRef?.current && !anchorRef.current.contains(event.target)) {
        onClose?.();
      }
    };
    const handleEscapeKey = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [anchorRef, onClose]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredSessions = React.useMemo(() => {
    if (!normalizedQuery) return sortedSessions;
    return sortedSessions.filter((s) =>
      String(s.title || '').toLowerCase().includes(normalizedQuery)
    );
  }, [sortedSessions, normalizedQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / SESSION_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * SESSION_PAGE_SIZE;
  const pagedSessions = filteredSessions.slice(startIdx, startIdx + SESSION_PAGE_SIZE);

  return (
    <div className="session-list-popover">
      <div className="session-list-header">
        <span>历史对话</span>
        <span className="session-list-count">{filteredSessions.length}</span>
      </div>
      <div className="session-list-search">
        <input
          type="text"
          className="session-list-search-input"
          aria-label="搜索历史对话"
          placeholder="搜索历史对话..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setCurrentPage(1);
          }}
        />
        {searchQuery && (
          <button
            type="button"
            className="session-list-search-clear"
            aria-label="清空搜索"
            onClick={() => {
              setSearchQuery('');
              setCurrentPage(1);
            }}
          >
            ×
          </button>
        )}
      </div>
      <div className="session-list-body">
        {pagedSessions.length === 0 ? (
          <div className="session-list-empty">未找到匹配的历史对话</div>
        ) : (
          pagedSessions.map((s) => {
            const isTrio = s.id === 'openclaw_trio_chat';
            return (
              <div
                key={s.id}
                className={`session-item ${s.id === activeSessionId ? 'active' : ''}`}
                onClick={() => {
                  onSwitchSession?.(s.id);
                  onClose?.();
                }}
                style={isTrio ? {
                  background: s.id === activeSessionId ? 'rgba(234, 179, 8, 0.2)' : 'rgba(234, 179, 8, 0.08)',
                  border: '1px solid rgba(234, 179, 8, 0.35)',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                } : {}}
              >
                <span
                  className="session-title"
                  style={isTrio ? { color: 'var(--accent-pink)', display: 'inline-flex', alignItems: 'center', gap: '5px' } : {}}
                >
                  {isTrio && (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
                      <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
                    </svg>
                  )}
                  <span>{s.title}</span>
                </span>
                {!isTrio && (
                  <button
                    className="session-delete-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession?.(s.id, e);
                    }}
                    title="删除"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6" />
                    </svg>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
      {totalPages > 1 && (
        <div className="session-list-footer">
          <button
            type="button"
            className="session-page-btn"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
          >
            上一页
          </button>
          <span className="session-page-indicator">{safePage} / {totalPages}</span>
          <button
            type="button"
            className="session-page-btn"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
}
