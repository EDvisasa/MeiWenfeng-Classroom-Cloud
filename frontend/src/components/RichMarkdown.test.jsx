import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('./chat/MermaidBlock', () => ({
  default: ({ code }) => <div data-testid="mock-mermaid">{code}</div>,
  detectThemeMode: () => 'paper',
}));

vi.mock('react-syntax-highlighter', () => ({
  Prism: ({ language, style, children }) => (
    <pre data-testid="mock-prism" data-lang={language} data-dark={style?.__isDark ? 'true' : 'false'}>
      {children}
    </pre>
  ),
}));

vi.mock('react-syntax-highlighter/dist/esm/styles/prism', () => ({
  vscDarkPlus: { __isDark: true },
  prism: { __isDark: false },
}));

import RichMarkdown from './RichMarkdown';

describe('RichMarkdown deep module (ISSUE-108)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders chat variant italics as .action-text and mounts MermaidBlock for mermaid fences', () => {
    const { container } = render(
      <RichMarkdown
        variant="chat"
        theme="paper"
        content={'*狐耳轻动* 正文\n\n```mermaid\nflowchart LR\n  A --> B\n```'}
      />
    );

    const actionEl = container.querySelector('.action-text');
    expect(actionEl).toBeInTheDocument();
    expect(actionEl).toHaveTextContent('狐耳轻动');
    expect(screen.getByTestId('mock-mermaid')).toHaveTextContent('flowchart LR');
  });

  it('renders document variant with standard <em> and theme-adaptive Prism code blocks', () => {
    const { container, rerender } = render(
      <RichMarkdown
        variant="document"
        theme="paper"
        content={'*学术斜体*\n\n```python\nx = 1\n```'}
      />
    );

    expect(container.querySelector('.action-text')).toBeNull();
    expect(container.querySelector('em')).toHaveTextContent('学术斜体');
    expect(screen.getByTestId('mock-prism')).toHaveAttribute('data-lang', 'python');
    expect(screen.getByTestId('mock-prism')).toHaveAttribute('data-dark', 'false');

    rerender(
      <RichMarkdown
        variant="document"
        theme="dark"
        content={'*学术斜体*\n\n```python\nx = 1\n```'}
      />
    );
    expect(screen.getByTestId('mock-prism')).toHaveAttribute('data-dark', 'true');
  });

  it('wraps GFM tables in responsive table wrapper', () => {
    const { container } = render(
      <RichMarkdown
        variant="document"
        theme="light"
        content={'| 列A | 列B |\n| --- | --- |\n| 1 | 2 |'}
      />
    );

    expect(container.querySelector('.table-responsive-wrapper')).toBeInTheDocument();
    expect(container.querySelector('table.markdown-table')).toBeInTheDocument();
  });
});
