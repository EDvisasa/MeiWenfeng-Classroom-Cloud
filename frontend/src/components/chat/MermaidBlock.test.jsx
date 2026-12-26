import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockRender = vi.fn();
const mockInitialize = vi.fn();

vi.mock('mermaid', () => ({
  default: {
    initialize: (...args) => mockInitialize(...args),
    render: (...args) => mockRender(...args),
  },
}));

import MermaidBlock from './MermaidBlock';

describe('MermaidBlock (ISSUE-103)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRender.mockResolvedValue({
      svg: '<svg data-testid="rendered-mermaid-svg" xmlns="http://www.w3.org/2000/svg"><g><text>概念A</text></g></svg>',
    });
  });

  it('renders Mermaid diagram SVG and supports copy source and fullscreen preview', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<MermaidBlock code={'flowchart LR\n  A[概念A] --> B[概念B]'} />);

    await waitFor(() => {
      expect(screen.getByTestId('rendered-mermaid-svg')).toBeInTheDocument();
    });

    // Copy source
    const copyBtn = screen.getByRole('button', { name: '复制源码' });
    fireEvent.click(copyBtn);
    expect(writeText).toHaveBeenCalledWith('flowchart LR\n  A[概念A] --> B[概念B]');

    // Fullscreen lightbox open & close
    const expandBtn = screen.getByRole('button', { name: '全屏查看' });
    fireEvent.click(expandBtn);
    expect(screen.getByRole('dialog', { name: '框图全屏预览' })).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: '关闭全屏预览' });
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog', { name: '框图全屏预览' })).not.toBeInTheDocument();
  });

  it('shows a gentle syntax fallback with source code when Mermaid fails to parse', async () => {
    mockRender.mockRejectedValueOnce(new Error('Parse error on line 2'));

    render(<MermaidBlock code={'flowchart LR\n  A -->'} />);

    await waitFor(() => {
      expect(screen.getByText(/框图语法待修正/)).toBeInTheDocument();
    });
    expect(screen.getByText(/A -->/)).toBeInTheDocument();
  });
});
