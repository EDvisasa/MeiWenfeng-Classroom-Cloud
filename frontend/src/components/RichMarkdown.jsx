import React, { useMemo, useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus, prism } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { remarkPlugins, userRemarkPlugins, rehypePlugins } from '../utils/markdownPlugins';
import MermaidBlock, { detectThemeMode } from './chat/MermaidBlock';

/**
 * RichMarkdown (ISSUE-108):
 * Unified deep module for Markdown, KaTeX, Mermaid diagrams, and theme-adaptive syntax highlighting.
 *
 * Interface:
 * - content: string (Markdown source)
 * - variant: 'chat' | 'user' | 'document'
 *   - 'chat': assistant dialogue (italics -> .action-text, glossary remark plugin enabled)
 *   - 'user': user dialogue (raw userRemarkPlugins without glossary rewrites)
 *   - 'document': knowledge archive / preview / curator (standard italics, document table & headings)
 * - theme?: 'light' | 'paper' | 'dark' (optional; auto-observes .app-container theme class when omitted)
 * - extraComponents?: optional tag overrides merged cleanly
 */
const RichMarkdown = React.memo(({
  content = '',
  variant = 'document',
  theme,
  extraComponents,
}) => {
  const [observedTheme, setObservedTheme] = useState(() => theme || detectThemeMode());

  useEffect(() => {
    if (theme) {
      setObservedTheme(theme);
      return undefined;
    }
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const appEl = document.querySelector('.app-container');
    if (!appEl) return undefined;
    setObservedTheme(detectThemeMode());
    const observer = new MutationObserver(() => {
      const next = detectThemeMode();
      setObservedTheme((prev) => (prev === next ? prev : next));
    });
    observer.observe(appEl, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [theme]);

  const activeTheme = theme || observedTheme || 'paper';
  const isDark = activeTheme === 'dark';
  const activeRemarkPlugins = variant === 'user' ? userRemarkPlugins : remarkPlugins;

  const components = useMemo(() => {
    const syntaxStyle = isDark ? vscDarkPlus : prism;
    const codeBg = isDark ? '#15171e' : 'var(--bg-secondary)';
    const base = {
      code({ node, inline, className, children, ...props }) {
        const match = /language-(\w+)/.exec(className || '');
        const rawCode = String(children).replace(/\n$/, '');
        if (!inline && match && match[1].toLowerCase() === 'mermaid') {
          return <MermaidBlock code={rawCode} />;
        }
        if (!inline && match) {
          return (
            <div className="rich-md-code-wrap" style={{ margin: '1em 0', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
              <SyntaxHighlighter
                style={syntaxStyle}
                language={match[1]}
                PreTag="div"
                customStyle={{
                  margin: 0,
                  padding: '14px 16px',
                  background: codeBg,
                  fontSize: '13px',
                  lineHeight: '1.6',
                  maxWidth: '100%',
                  overflowX: 'auto',
                  fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, Monaco, monospace",
                }}
                {...props}
              >
                {rawCode}
              </SyntaxHighlighter>
            </div>
          );
        }
        return (
          <code
            className={className}
            style={{
              background: 'var(--bg-tertiary)',
              padding: '2px 6px',
              borderRadius: '4px',
              color: 'var(--text-primary)',
              fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, Monaco, monospace",
              fontSize: '0.89em',
              wordBreak: 'break-word',
              overflowWrap: 'break-word',
            }}
            {...props}
          >
            {children}
          </code>
        );
      },
      table: ({ node, ...props }) => (
        <div className="table-responsive-wrapper">
          <table className="markdown-table" {...props} />
        </div>
      ),
    };

    if (variant === 'chat' || variant === 'user') {
      base.em = ({ node, ...props }) => <span className="action-text" {...props} />;
    }

    return extraComponents ? { ...base, ...extraComponents } : base;
  }, [isDark, variant, extraComponents]);

  return (
    <ReactMarkdown
      remarkPlugins={activeRemarkPlugins}
      rehypePlugins={rehypePlugins}
      components={components}
    >
      {content}
    </ReactMarkdown>
  );
});

export default RichMarkdown;
