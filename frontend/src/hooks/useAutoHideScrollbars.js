import { useEffect } from 'react';

const SCROLL_HIDE_DELAY_MS = 850;
const OVERLAY_TRACK_SELECTORS =
  '.left-sidebar-sessions, .chat-history, .right-panel, .workbench-body, .toolbar-unified-model-list, .shortcuts-popover-list';

/**
 * 仿 macOS / Antigravity IDE 的零占位悬浮滚动条 Hook：
 * - 原生滚动条完全隐藏（0px 占位，彻底消除不居中与展开/收起边距抖动）
 * - 任意栏目滚动时，在容器右缘平滑浮现一条 5px 悬浮指示条，停滚后柔和淡出
 */
export function useAutoHideScrollbars(delayMs = SCROLL_HIDE_DELAY_MS) {
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    const thumb = document.createElement('div');
    thumb.className = 'floating-scroll-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    document.body.appendChild(thumb);

    let hideTimer = null;

    const handleScroll = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.matches(OVERLAY_TRACK_SELECTORS)) return;

      const { scrollTop, scrollHeight, clientHeight } = target;
      const maxScroll = scrollHeight - clientHeight;
      if (maxScroll <= 2 || clientHeight <= 20) {
        thumb.classList.remove('visible');
        return;
      }

      const rect = target.getBoundingClientRect();
      const pad = 4;
      const trackHeight = Math.max(0, clientHeight - pad * 2);
      const thumbHeight = Math.max(28, Math.round((clientHeight / scrollHeight) * trackHeight));
      const travel = Math.max(0, trackHeight - thumbHeight);
      const top = rect.top + pad + (scrollTop / maxScroll) * travel;
      const left = rect.right - 7;

      thumb.style.top = `${Math.round(top)}px`;
      thumb.style.left = `${Math.round(left)}px`;
      thumb.style.height = `${thumbHeight}px`;
      thumb.classList.add('visible');

      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        thumb.classList.remove('visible');
        hideTimer = null;
      }, delayMs);
    };

    document.addEventListener('scroll', handleScroll, { passive: true, capture: true });

    return () => {
      document.removeEventListener('scroll', handleScroll, { capture: true });
      if (hideTimer) window.clearTimeout(hideTimer);
      if (thumb.parentNode) thumb.parentNode.removeChild(thumb);
    };
  }, [delayMs]);
}
