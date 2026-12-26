import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockFit = vi.fn();
const mockSetData = vi.fn();
const mockDestroy = vi.fn();
const mockCreate = vi.fn(() => ({
  setData: mockSetData,
  fit: mockFit,
  destroy: mockDestroy,
}));
const mockTransform = vi.fn((md) => ({
  root: { content: 'Root', children: [{ content: md.slice(0, 12), children: [] }] },
  features: {},
}));

vi.mock('markmap-lib', () => ({
  Transformer: class {
    transform(md) {
      return mockTransform(md);
    }
  },
}));

vi.mock('markmap-view', () => ({
  Markmap: {
    create: (...args) => mockCreate(...args),
  },
}));

const mockRenderMermaidToSvg = vi.fn();
vi.mock('./chat/MermaidBlock', () => ({
  detectThemeMode: () => 'paper',
  renderMermaidToSvg: (...args) => mockRenderMermaidToSvg(...args),
}));

import MarkmapViewer from './MarkmapViewer';

describe('MarkmapViewer (ISSUE-105)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders interactive Markmap from Markdown and supports fit-to-window control', async () => {
    render(<MarkmapViewer markdown={'# 滴天髓\n## 通神颂\n- 天道\n- 地道'} title="滴天髓导图" />);

    await waitFor(() => {
      expect(mockTransform).toHaveBeenCalledWith('# 滴天髓\n## 通神颂\n- 天道\n- 地道');
      expect(mockCreate).toHaveBeenCalled();
    });

    const fitBtn = screen.getByRole('button', { name: '适应窗口' });
    fireEvent.click(fitBtn);
    expect(mockFit).toHaveBeenCalled();

    expect(screen.getByRole('button', { name: '导出 SVG' })).toBeInTheDocument();
  });

  it('shows empty state when markdown has no content', () => {
    render(<MarkmapViewer markdown="   " />);
    expect(screen.getByText(/当前文档暂无可生成的思维导图内容/)).toBeInTheDocument();
  });

  it('hydrates language-mermaid AST nodes into isolated base64 SVG images inside Markmap', async () => {
    mockTransform.mockReturnValueOnce({
      root: {
        content: '验证链',
        children: [
          {
            content: '<pre><code class="language-mermaid">graph TD\n  A[四柱] --&gt; B[年柱]</code></pre>',
            children: [],
          },
        ],
      },
      features: {},
    });
    mockRenderMermaidToSvg.mockResolvedValueOnce(
      '<svg viewBox="0 0 200 100"><text>四柱八字</text></svg>'
    );

    const mdWithMermaid = '# 验证链\n\n```mermaid\ngraph TD\n  A[四柱] --> B[年柱]\n```';
    render(<MarkmapViewer markdown={mdWithMermaid} title="八字导图" />);

    await waitFor(() => {
      expect(mockRenderMermaidToSvg).toHaveBeenCalledWith(
        'graph TD\n  A[四柱] --> B[年柱]',
        'paper',
        { htmlLabels: false }
      );
    });

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalled();
      const passedRoot = mockCreate.mock.calls[0][2];
      expect(passedRoot.children[0].content).toContain('<img class="markmap-mermaid-img"');
      expect(passedRoot.children[0].content).toContain('data:image/svg+xml;base64,');
      expect(passedRoot.children[0].content).toContain('width="200" height="100"');
    });
  });
});
