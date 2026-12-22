import { useEffect } from 'react';

const SCROLL_HIDE_DELAY_MS = 900;
const HOVER_HIDE_DELAY_MS = 450;
const TRACK_PAD = 4;
const MIN_THUMB_SIZE = 28;

function isVerticallyScrollable(el) {
  if (!(el instanceof Element)) return false;
  if (el.classList.contains('workbench-tabs-scroll')) return false;
  const maxScroll = el.scrollHeight - el.clientHeight;
  if (maxScroll <= 2 || el.clientHeight <= 24) return false;
  const style = window.getComputedStyle(el);
  const oy = style.overflowY;
  return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
}

function isHorizontallyScrollable(el) {
  if (!(el instanceof Element)) return false;
  if (el.classList.contains('workbench-tabs-scroll')) return false;
  const maxScroll = el.scrollWidth - el.clientWidth;
  if (maxScroll <= 2 || el.clientWidth <= 40) return false;
  const style = window.getComputedStyle(el);
  const ox = style.overflowX;
  return ox === 'auto' || ox === 'scroll' || ox === 'overlay';
}

function findScrollableAncestor(startEl, predicate) {
  let node = startEl instanceof Element ? startEl : startEl?.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    if (!node.closest('.main-layout.three-col-shell')) return null;
    if (predicate(node)) return node;
    if (node.classList.contains('three-col-shell')) return null;
    node = node.parentElement;
  }
  return null;
}

/**
 * 仿 Antigravity IDE / macOS 的全局零占位交互式悬浮滚动条 Hook：
 * - 三栏壳内所有原生滚动条完全 0px 隐藏（零占位、零边距抖动）
 * - 鼠标悬停到任意可滚动栏目、或滚动滚轮时，对应栏目的右缘（纵向）与底缘（横向）平滑浮现悬浮滚动条
 * - 支持直接鼠标悬停加粗、拖拽滑块翻页、点击轨道快速跳转，离开或停滚后柔和淡出
 */
export function useAutoHideScrollbars(delayMs = SCROLL_HIDE_DELAY_MS) {
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    // 纵向悬浮轨道 + 滑块
    const vTrack = document.createElement('div');
    vTrack.className = 'floating-scroll-track vertical';
    vTrack.setAttribute('aria-hidden', 'true');
    const vThumb = document.createElement('div');
    vThumb.className = 'floating-scroll-thumb';
    vTrack.appendChild(vThumb);

    // 横向悬浮轨道 + 滑块（适配数据库宽表、代码块等横向滚动）
    const hTrack = document.createElement('div');
    hTrack.className = 'floating-scroll-track horizontal';
    hTrack.setAttribute('aria-hidden', 'true');
    const hThumb = document.createElement('div');
    hThumb.className = 'floating-scroll-thumb';
    hTrack.appendChild(hThumb);

    document.body.appendChild(vTrack);
    document.body.appendChild(hTrack);

    let activeVTarget = null;
    let activeHTarget = null;
    let vHideTimer = null;
    let hHideTimer = null;
    let hoveringVTrack = false;
    let hoveringHTrack = false;
    let dragState = null; // { axis: 'v' | 'h', target, startPointer, startScroll, maxScroll, travel }
    let moveRaf = null;
    let lastMoveTarget = null;

    const clearVTimer = () => {
      if (vHideTimer) {
        window.clearTimeout(vHideTimer);
        vHideTimer = null;
      }
    };

    const clearHTimer = () => {
      if (hHideTimer) {
        window.clearTimeout(hHideTimer);
        hHideTimer = null;
      }
    };

    const hideVertical = () => {
      clearVTimer();
      vTrack.classList.remove('visible', 'dragging');
    };

    const hideHorizontal = () => {
      clearHTimer();
      hTrack.classList.remove('visible', 'dragging');
    };

    const scheduleHideVertical = (ms = delayMs) => {
      clearVTimer();
      if (hoveringVTrack || dragState?.axis === 'v') return;
      vHideTimer = window.setTimeout(() => {
        if (!hoveringVTrack && dragState?.axis !== 'v') {
          vTrack.classList.remove('visible');
        }
        vHideTimer = null;
      }, ms);
    };

    const scheduleHideHorizontal = (ms = delayMs) => {
      clearHTimer();
      if (hoveringHTrack || dragState?.axis === 'h') return;
      hHideTimer = window.setTimeout(() => {
        if (!hoveringHTrack && dragState?.axis !== 'h') {
          hTrack.classList.remove('visible');
        }
        hHideTimer = null;
      }, ms);
    };

    const positionVertical = (el) => {
      if (!el || !el.isConnected) {
        hideVertical();
        return null;
      }
      const { scrollTop, scrollHeight, clientHeight } = el;
      const maxScroll = scrollHeight - clientHeight;
      if (maxScroll <= 2 || clientHeight <= 24) {
        hideVertical();
        return null;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        hideVertical();
        return null;
      }
      const trackTop = rect.top + TRACK_PAD;
      const trackHeight = Math.max(0, clientHeight - TRACK_PAD * 2);
      const thumbHeight = Math.max(
        MIN_THUMB_SIZE,
        Math.min(trackHeight, Math.round((clientHeight / scrollHeight) * trackHeight))
      );
      const travel = Math.max(0, trackHeight - thumbHeight);
      const thumbTop = travel > 0 ? Math.round((scrollTop / maxScroll) * travel) : 0;

      vTrack.style.top = `${Math.round(trackTop)}px`;
      vTrack.style.left = `${Math.round(rect.right - 11)}px`;
      vTrack.style.height = `${Math.round(trackHeight)}px`;

      vThumb.style.top = `${thumbTop}px`;
      vThumb.style.height = `${thumbHeight}px`;
      vTrack.classList.add('visible');

      return { maxScroll, travel, trackTop, thumbHeight };
    };

    const positionHorizontal = (el) => {
      if (!el || !el.isConnected) {
        hideHorizontal();
        return null;
      }
      const { scrollLeft, scrollWidth, clientWidth } = el;
      const maxScroll = scrollWidth - clientWidth;
      if (maxScroll <= 2 || clientWidth <= 40) {
        hideHorizontal();
        return null;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        hideHorizontal();
        return null;
      }
      const trackLeft = rect.left + TRACK_PAD;
      const trackWidth = Math.max(0, clientWidth - TRACK_PAD * 2 - 8);
      const thumbWidth = Math.max(
        MIN_THUMB_SIZE,
        Math.min(trackWidth, Math.round((clientWidth / scrollWidth) * trackWidth))
      );
      const travel = Math.max(0, trackWidth - thumbWidth);
      const thumbLeft = travel > 0 ? Math.round((scrollLeft / maxScroll) * travel) : 0;

      hTrack.style.left = `${Math.round(trackLeft)}px`;
      hTrack.style.top = `${Math.round(rect.bottom - 11)}px`;
      hTrack.style.width = `${Math.round(trackWidth)}px`;

      hThumb.style.left = `${thumbLeft}px`;
      hThumb.style.width = `${thumbWidth}px`;
      hTrack.classList.add('visible');

      return { maxScroll, travel, trackLeft, thumbWidth };
    };

    const handleScroll = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('.main-layout.three-col-shell')) return;
      if (target.classList.contains('workbench-tabs-scroll')) return;

      if (target.scrollHeight - target.clientHeight > 2 && target.clientHeight > 24) {
        activeVTarget = target;
        if (positionVertical(target)) {
          scheduleHideVertical(delayMs);
        }
      }

      if (target.scrollWidth - target.clientWidth > 2 && target.clientWidth > 40) {
        activeHTarget = target;
        if (positionHorizontal(target)) {
          scheduleHideHorizontal(delayMs);
        }
      }
    };

    const processPointerTarget = (rawTarget) => {
      if (dragState) return;
      if (!(rawTarget instanceof Element)) return;

      // 鼠标位于悬浮滚动条本身时保持常亮
      if (vTrack.contains(rawTarget)) {
        if (activeVTarget) positionVertical(activeVTarget);
        clearVTimer();
        return;
      }
      if (hTrack.contains(rawTarget)) {
        if (activeHTarget) positionHorizontal(activeHTarget);
        clearHTimer();
        return;
      }

      const vEl = findScrollableAncestor(rawTarget, isVerticallyScrollable);
      if (vEl) {
        activeVTarget = vEl;
        positionVertical(vEl);
        scheduleHideVertical(delayMs);
      } else if (!hoveringVTrack) {
        scheduleHideVertical(HOVER_HIDE_DELAY_MS);
      }

      const hEl = findScrollableAncestor(rawTarget, isHorizontallyScrollable);
      if (hEl) {
        activeHTarget = hEl;
        positionHorizontal(hEl);
        scheduleHideHorizontal(delayMs);
      } else if (!hoveringHTrack) {
        scheduleHideHorizontal(HOVER_HIDE_DELAY_MS);
      }
    };

    const handlePointerMove = (event) => {
      if (dragState) {
        const { axis, target, startPointer, startScroll, maxScroll, travel } = dragState;
        if (!target || !target.isConnected) return;
        if (axis === 'v') {
          const delta = event.clientY - startPointer;
          const nextScroll = travel > 0 ? startScroll + (delta / travel) * maxScroll : startScroll;
          target.scrollTop = Math.max(0, Math.min(maxScroll, nextScroll));
          positionVertical(target);
        } else {
          const delta = event.clientX - startPointer;
          const nextScroll = travel > 0 ? startScroll + (delta / travel) * maxScroll : startScroll;
          target.scrollLeft = Math.max(0, Math.min(maxScroll, nextScroll));
          positionHorizontal(target);
        }
        return;
      }

      lastMoveTarget = event.target;
      if (moveRaf) return;
      moveRaf = window.requestAnimationFrame(() => {
        moveRaf = null;
        processPointerTarget(lastMoveTarget);
      });
    };

    const handlePointerUp = () => {
      if (!dragState) return;
      const finishedAxis = dragState.axis;
      dragState = null;
      document.body.classList.remove('floating-scroll-dragging');
      if (finishedAxis === 'v') {
        vTrack.classList.remove('dragging');
        scheduleHideVertical(delayMs);
      } else {
        hTrack.classList.remove('dragging');
        scheduleHideHorizontal(delayMs);
      }
    };

    const handleVTrackMouseDown = (event) => {
      if (event.button !== 0 || !activeVTarget || !activeVTarget.isConnected) return;
      event.preventDefault();
      event.stopPropagation();

      const metrics = positionVertical(activeVTarget);
      if (!metrics) return;

      // 点击轨道空白处：立即跳到对应位置
      if (event.target !== vThumb) {
        const clickOffset = event.clientY - metrics.trackTop - metrics.thumbHeight / 2;
        const ratio = metrics.travel > 0 ? Math.max(0, Math.min(1, clickOffset / metrics.travel)) : 0;
        activeVTarget.scrollTop = ratio * metrics.maxScroll;
        positionVertical(activeVTarget);
      }

      dragState = {
        axis: 'v',
        target: activeVTarget,
        startPointer: event.clientY,
        startScroll: activeVTarget.scrollTop,
        maxScroll: metrics.maxScroll,
        travel: metrics.travel,
      };
      clearVTimer();
      vTrack.classList.add('visible', 'dragging');
      document.body.classList.add('floating-scroll-dragging');
    };

    const handleHTrackMouseDown = (event) => {
      if (event.button !== 0 || !activeHTarget || !activeHTarget.isConnected) return;
      event.preventDefault();
      event.stopPropagation();

      const metrics = positionHorizontal(activeHTarget);
      if (!metrics) return;

      if (event.target !== hThumb) {
        const clickOffset = event.clientX - metrics.trackLeft - metrics.thumbWidth / 2;
        const ratio = metrics.travel > 0 ? Math.max(0, Math.min(1, clickOffset / metrics.travel)) : 0;
        activeHTarget.scrollLeft = ratio * metrics.maxScroll;
        positionHorizontal(activeHTarget);
      }

      dragState = {
        axis: 'h',
        target: activeHTarget,
        startPointer: event.clientX,
        startScroll: activeHTarget.scrollLeft,
        maxScroll: metrics.maxScroll,
        travel: metrics.travel,
      };
      clearHTimer();
      hTrack.classList.add('visible', 'dragging');
      document.body.classList.add('floating-scroll-dragging');
    };

    const handleVEnter = () => {
      hoveringVTrack = true;
      clearVTimer();
      if (activeVTarget) positionVertical(activeVTarget);
    };
    const handleVLeave = () => {
      hoveringVTrack = false;
      scheduleHideVertical(HOVER_HIDE_DELAY_MS);
    };
    const handleHEnter = () => {
      hoveringHTrack = true;
      clearHTimer();
      if (activeHTarget) positionHorizontal(activeHTarget);
    };
    const handleHLeave = () => {
      hoveringHTrack = false;
      scheduleHideHorizontal(HOVER_HIDE_DELAY_MS);
    };

    const handleDocLeave = () => {
      if (!dragState) {
        scheduleHideVertical(HOVER_HIDE_DELAY_MS);
        scheduleHideHorizontal(HOVER_HIDE_DELAY_MS);
      }
    };

    const handleWindowResize = () => {
      if (activeVTarget && vTrack.classList.contains('visible')) {
        positionVertical(activeVTarget);
      }
      if (activeHTarget && hTrack.classList.contains('visible')) {
        positionHorizontal(activeHTarget);
      }
    };

    document.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    document.addEventListener('mousemove', handlePointerMove, { passive: true });
    window.addEventListener('mouseup', handlePointerUp);
    document.addEventListener('mouseleave', handleDocLeave);
    window.addEventListener('resize', handleWindowResize);

    vTrack.addEventListener('mousedown', handleVTrackMouseDown);
    vTrack.addEventListener('mouseenter', handleVEnter);
    vTrack.addEventListener('mouseleave', handleVLeave);

    hTrack.addEventListener('mousedown', handleHTrackMouseDown);
    hTrack.addEventListener('mouseenter', handleHEnter);
    hTrack.addEventListener('mouseleave', handleHLeave);

    return () => {
      document.removeEventListener('scroll', handleScroll, { capture: true });
      document.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      document.removeEventListener('mouseleave', handleDocLeave);
      window.removeEventListener('resize', handleWindowResize);

      vTrack.removeEventListener('mousedown', handleVTrackMouseDown);
      vTrack.removeEventListener('mouseenter', handleVEnter);
      vTrack.removeEventListener('mouseleave', handleVLeave);

      hTrack.removeEventListener('mousedown', handleHTrackMouseDown);
      hTrack.removeEventListener('mouseenter', handleHEnter);
      hTrack.removeEventListener('mouseleave', handleHLeave);

      if (moveRaf) window.cancelAnimationFrame(moveRaf);
      clearVTimer();
      clearHTimer();
      document.body.classList.remove('floating-scroll-dragging');
      if (vTrack.parentNode) vTrack.parentNode.removeChild(vTrack);
      if (hTrack.parentNode) hTrack.parentNode.removeChild(hTrack);
    };
  }, [delayMs]);
}
