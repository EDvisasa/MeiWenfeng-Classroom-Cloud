import React, { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

export function detectThemeMode() {
  if (typeof document === 'undefined') return 'paper';
  const appEl = document.querySelector('.app-container');
  if (appEl?.classList.contains('theme-dark')) return 'dark';
  if (appEl?.classList.contains('theme-light')) return 'light';
  return 'paper';
}

export function getThemeVariables(mode) {
  if (mode === 'dark') {
    return {
      background: 'transparent',
      primaryColor: '#1f2937',
      primaryTextColor: '#e5e7eb',
      primaryBorderColor: '#64748b',
      secondaryColor: '#111827',
      secondaryTextColor: '#cbd5e1',
      secondaryBorderColor: '#475569',
      tertiaryColor: '#0f172a',
      lineColor: '#94a3b8',
      textColor: '#e5e7eb',
      mainBkg: '#1e293b',
      nodeBorder: '#64748b',
      clusterBkg: 'rgba(255,255,255,0.03)',
      clusterBorder: '#475569',
      edgeLabelBackground: '#111827',
      fontFamily: 'inherit',
      fontSize: '13px',
    };
  }
  if (mode === 'light') {
    return {
      background: 'transparent',
      primaryColor: '#f8fafc',
      primaryTextColor: '#1e293b',
      primaryBorderColor: '#94a3b8',
      secondaryColor: '#f1f5f9',
      secondaryTextColor: '#334155',
      secondaryBorderColor: '#cbd5e1',
      tertiaryColor: '#ffffff',
      lineColor: '#64748b',
      textColor: '#1e293b',
      mainBkg: '#f8fafc',
      nodeBorder: '#94a3b8',
      clusterBkg: 'rgba(15,23,42,0.025)',
      clusterBorder: '#cbd5e1',
      edgeLabelBackground: '#ffffff',
      fontFamily: 'inherit',
      fontSize: '13px',
    };
  }
  // paper (暖米纸书卷)
  return {
    background: 'transparent',
    primaryColor: '#faf6ee',
    primaryTextColor: '#2c241b',
    primaryBorderColor: '#b08968',
    secondaryColor: '#f3ece0',
    secondaryTextColor: '#4a3d2f',
    secondaryBorderColor: '#cbb79c',
    tertiaryColor: '#fffdf9',
    lineColor: '#8c6d51',
    textColor: '#2c241b',
    mainBkg: '#faf6ee',
    nodeBorder: '#b08968',
    clusterBkg: 'rgba(139, 94, 60, 0.04)',
    clusterBorder: '#cbb79c',
    edgeLabelBackground: '#faf6ee',
    fontFamily: 'inherit',
    fontSize: '13px',
  };
}

let mermaidModulePromise = null;
function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid').then((mod) => mod.default || mod);
  }
  return mermaidModulePromise;
}

const SVG_CACHE = new Map();
const MAX_SVG_CACHE_ENTRIES = 80;

function setCachedSvg(key, svg) {
  if (!key || !svg) return;
  if (SVG_CACHE.has(key)) {
    SVG_CACHE.delete(key);
  } else if (SVG_CACHE.size >= MAX_SVG_CACHE_ENTRIES) {
    const oldestKey = SVG_CACHE.keys().next().value;
    if (oldestKey !== undefined) SVG_CACHE.delete(oldestKey);
  }
  SVG_CACHE.set(key, svg);
}

let inlineRenderCounter = 0;
export async function renderMermaidToSvg(code, themeMode = detectThemeMode(), { htmlLabels = true } = {}) {
  const trimmed = String(code || '').trim();
  if (!trimmed) return '';
  const mermaid = await loadMermaid();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: getThemeVariables(themeMode),
    flowchart: { useMaxWidth: true, htmlLabels, curve: 'basis' },
  });
  const renderId = `mermaid_inline_${Date.now()}_${++inlineRenderCounter}`;
  const result = await mermaid.render(renderId, trimmed);
  return result?.svg || '';
}

const MermaidBlock = React.memo(({ code = '' }) => {
  const rawId = useId();
  const safeId = `mermaid_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [themeMode, setThemeMode] = useState(() => detectThemeMode());
  const trimmedCode = String(code || '').trim();
  const cacheKey = trimmedCode ? `${themeMode}::${trimmedCode}` : '';
  const [svgHtml, setSvgHtml] = useState(() => (cacheKey ? SVG_CACHE.get(cacheKey) || '' : ''));
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const renderSeqRef = useRef(0);
  const hasRenderedOnceRef = useRef(Boolean(cacheKey && SVG_CACHE.has(cacheKey)));

  // Observe theme changes on .app-container
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const appEl = document.querySelector('.app-container');
    if (!appEl) return undefined;
    const observer = new MutationObserver(() => {
      const next = detectThemeMode();
      setThemeMode((prev) => (prev === next ? prev : next));
    });
    observer.observe(appEl, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!trimmedCode) {
      setSvgHtml('');
      setErrorMsg('');
      return undefined;
    }

    const cached = SVG_CACHE.get(cacheKey);
    if (cached) {
      setSvgHtml(cached);
      setErrorMsg('');
      hasRenderedOnceRef.current = true;
      return undefined;
    }

    let cancelled = false;
    const seq = ++renderSeqRef.current;

    const runRender = async () => {
      try {
        const mermaid = await loadMermaid();
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables: getThemeVariables(themeMode),
          flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' },
        });
        const renderId = `${safeId}_${seq}`;
        const result = await mermaid.render(renderId, trimmedCode);
        const renderedSvg = result?.svg || '';
        if (!cancelled && seq === renderSeqRef.current) {
          if (renderedSvg) {
            setCachedSvg(cacheKey, renderedSvg);
            setSvgHtml(renderedSvg);
            hasRenderedOnceRef.current = true;
          }
          setErrorMsg('');
        }
      } catch (err) {
        if (!cancelled && seq === renderSeqRef.current) {
          setSvgHtml('');
          setErrorMsg(err?.message ? String(err.message) : '语法解析失败');
        }
      }
    };

    // First mount renders immediately; subsequent live edits/streaming debounce gently to prevent flicker
    if (!hasRenderedOnceRef.current) {
      runRender();
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(runRender, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedCode, cacheKey, themeMode, safeId]);

  useEffect(() => {
    if (!lightboxOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const handleCopy = () => {
    const text = String(code || '').trim();
    if (!text) return;
    navigator.clipboard?.writeText?.(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleExportSvg = () => {
    if (!svgHtml) return;
    const blob = new Blob([svgHtml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diagram_${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (errorMsg) {
    return (
      <div className="mermaid-block mermaid-block-error" role="status">
        <div className="mermaid-error-header">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span>框图语法待修正（已保留源码）</span>
          <button type="button" className="mermaid-tool-btn" onClick={handleCopy} title="复制源码" aria-label="复制源码">
            {copied ? '已复制' : '复制'}
          </button>
        </div>
        <div className="mermaid-error-detail">{errorMsg}</div>
        <pre className="mermaid-error-source"><code>{String(code || '').trim()}</code></pre>
      </div>
    );
  }

  return (
    <>
      <div className="mermaid-block">
        <div className="mermaid-toolbar">
          <button
            type="button"
            className="mermaid-tool-btn"
            onClick={handleCopy}
            title={copied ? '已复制源码' : '复制源码'}
            aria-label="复制源码"
          >
            {copied ? (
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
            className="mermaid-tool-btn"
            onClick={handleExportSvg}
            title="导出 SVG"
            aria-label="导出 SVG"
            disabled={!svgHtml}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
          <button
            type="button"
            className="mermaid-tool-btn"
            onClick={() => setLightboxOpen(true)}
            title="全屏查看"
            aria-label="全屏查看"
            disabled={!svgHtml}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
        </div>
        <div
          className="mermaid-canvas"
          dangerouslySetInnerHTML={{ __html: svgHtml }}
        />
      </div>

      {lightboxOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="mermaid-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="框图全屏预览"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="mermaid-lightbox-panel" onClick={(e) => e.stopPropagation()}>
            <div className="mermaid-lightbox-header">
              <span className="mermaid-lightbox-title">知识框图全屏预览</span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  className="mermaid-tool-btn"
                  onClick={handleExportSvg}
                  title="导出 SVG"
                  aria-label="导出 SVG"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="mermaid-tool-btn"
                  onClick={() => setLightboxOpen(false)}
                  title="关闭全屏预览"
                  aria-label="关闭全屏预览"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
            <div
              className="mermaid-lightbox-body"
              dangerouslySetInnerHTML={{ __html: svgHtml }}
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
});

export default MermaidBlock;
