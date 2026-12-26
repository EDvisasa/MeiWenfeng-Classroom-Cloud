import React, { useEffect, useRef, useState } from 'react';
import { detectThemeMode, renderMermaidToSvg } from './chat/MermaidBlock';

const EDITORIAL_BRANCH_PALETTE = [
  '#9e473a', // 印泥朱
  '#6b705c', // 青黛绿
  '#7c6a56', // 檀木棕
  '#52677d', // 远山青
  '#8c5e58', // 绛褐
];

let markmapDepsPromise = null;
function loadMarkmapDeps() {
  if (!markmapDepsPromise) {
    markmapDepsPromise = Promise.all([
      import('markmap-lib'),
      import('markmap-view'),
    ]).then(([libMod, viewMod]) => ({
      Transformer: libMod.Transformer,
      Markmap: viewMod.Markmap,
    }));
  }
  return markmapDepsPromise;
}

const MERMAID_CODE_NODE_RE = /<pre[^>]*>\s*<code[^>]*class=["'][^"']*language-mermaid[^"']*["'][^>]*>([\s\S]*?)<\/code>\s*<\/pre>/i;

function decodeHtmlEntities(html) {
  return String(html || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&');
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function buildStandaloneSvgImgTag(rawSvg, maxWidth = 340) {
  let svg = String(rawSvg || '').trim();
  if (!svg) return '';
  if (!svg.includes('xmlns="http://www.w3.org/2000/svg"')) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  let dispW = maxWidth;
  let dispH = 180;
  const vbMatch = /viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(svg);
  if (vbMatch) {
    const vbW = parseFloat(vbMatch[3]);
    const vbH = parseFloat(vbMatch[4]);
    if (vbW > 0 && vbH > 0) {
      const scale = Math.min(1, maxWidth / vbW);
      dispW = Math.max(80, Math.round(vbW * scale));
      dispH = Math.max(40, Math.round(vbH * scale));
    }
  }
  const dataUri = `data:image/svg+xml;base64,${utf8ToBase64(svg)}`;
  return `<img class="markmap-mermaid-img" src="${dataUri}" width="${dispW}" height="${dispH}" alt="Mermaid 知识框图" />`;
}

async function hydrateMermaidNodesInTree(node, themeMode) {
  if (!node) return;
  if (typeof node.content === 'string') {
    const match = MERMAID_CODE_NODE_RE.exec(node.content);
    if (match) {
      // Strip any nested syntax-highlight spans if markmap-lib wrapped tokens
      const plainCode = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, '')).trim();
      if (plainCode) {
        try {
          const svg = await renderMermaidToSvg(plainCode, themeMode, { htmlLabels: false });
          const imgTag = buildStandaloneSvgImgTag(svg, 340);
          if (imgTag) {
            node.content = node.content.replace(match[0], imgTag);
          }
        } catch {
          // Fallback: keep original code block visible if Mermaid syntax fails
        }
      }
    }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      await hydrateMermaidNodesInTree(child, themeMode);
    }
  }
}

const MarkmapViewer = ({ markdown = '', title = '思维导图' }) => {
  const svgRef = useRef(null);
  const mmRef = useRef(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [themeMode, setThemeMode] = useState(() => detectThemeMode());
  const trimmed = String(markdown || '').trim();

  // Observe theme changes on .app-container so embedded Mermaid blocks re-theme cleanly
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
    if (!trimmed || !svgRef.current) return undefined;

    let cancelled = false;
    (async () => {
      try {
        const { Transformer, Markmap } = await loadMarkmapDeps();
        if (cancelled || !svgRef.current) return;

        const transformer = new Transformer();
        const { root } = transformer.transform(trimmed);
        await hydrateMermaidNodesInTree(root, themeMode);
        if (cancelled || !svgRef.current) return;

        if (!mmRef.current) {
          mmRef.current = Markmap.create(
            svgRef.current,
            {
              color: (node) => {
                const depth = typeof node?.state?.depth === 'number' ? node.state.depth : 0;
                return EDITORIAL_BRANCH_PALETTE[depth % EDITORIAL_BRANCH_PALETTE.length];
              },
              duration: 280,
              maxWidth: 360,
              paddingX: 14,
              spacingHorizontal: 68,
              spacingVertical: 10,
              autoFit: true,
            },
            root
          );
        } else {
          mmRef.current.setData(root);
        }

        requestAnimationFrame(() => {
          if (!cancelled && mmRef.current) {
            try {
              mmRef.current.fit();
            } catch {
              // ignore fit error in headless jsdom
            }
          }
        });
        setErrorMsg('');
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err?.message ? String(err.message) : '思维导图渲染失败');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [trimmed, themeMode]);

  useEffect(() => {
    return () => {
      if (mmRef.current) {
        try {
          mmRef.current.destroy();
        } catch {
          // ignore
        }
        mmRef.current = null;
      }
    };
  }, []);

  const handleFit = () => {
    if (mmRef.current) {
      try {
        mmRef.current.fit();
      } catch {
        // ignore
      }
    }
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgRef.current);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title || 'mindmap'}_${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!trimmed) {
    return (
      <div className="markmap-empty">
        当前文档暂无可生成的思维导图内容（可使用 `#`、`##` 标题或 `-` 列表构建知识层级）。
      </div>
    );
  }

  return (
    <div className="markmap-viewer-shell" role="region" aria-label={title || '思维导图'}>
      <div className="markmap-toolbar">
        <span className="markmap-hint">点击节点圆点可折叠/展开，滚轮缩放、拖拽平移</span>
        <div className="markmap-toolbar-actions">
          <button
            type="button"
            className="mermaid-tool-btn"
            onClick={handleFit}
            title="适应窗口"
            aria-label="适应窗口"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 3H5a2 2 0 0 0-2 2v3" />
              <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
              <path d="M3 16v3a2 2 0 0 0 2 2h3" />
              <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
            </svg>
          </button>
          <button
            type="button"
            className="mermaid-tool-btn"
            onClick={handleExportSvg}
            title="导出 SVG"
            aria-label="导出 SVG"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
        </div>
      </div>
      {errorMsg ? (
        <div className="markmap-empty">{errorMsg}</div>
      ) : (
        <svg ref={svgRef} className="markmap-svg-canvas" />
      )}
    </div>
  );
};

export default MarkmapViewer;
