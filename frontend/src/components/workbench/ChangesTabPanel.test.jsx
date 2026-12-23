import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ChangesTabPanel, { parseUnifiedDiff } from './ChangesTabPanel';

describe('ChangesTabPanel & parseUnifiedDiff (UI 2.2 / ISSUE-91)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn((url) => {
      const u = String(url);
      if (u.includes('/api/curator/git/commits')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              course_id: 'default',
              commits: [
                {
                  hash: 'abcdef1234567890',
                  short_hash: 'abcdef1',
                  timestamp: '2026-12-23T19:00:00+08:00',
                  message: 'Curator organize refs',
                  source: 'curator',
                  total_additions: 2,
                  total_deletions: 1,
                  files: [{ status: 'M', path: 'References/demo.md', additions: 2, deletions: 1 }],
                },
              ],
            }),
        });
      }
      if (u.includes('/api/curator/git/file_diff')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              path: 'References/demo.md',
              diff: '@@ -1,2 +1,3 @@\n line1\n-old line\n+new line\n+added line\n',
              old_content: 'line1\nold line\n',
              new_content: 'line1\nnew line\nadded line\n',
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('parses unified diff into unified and aligned side-by-side rows', () => {
    const parsed = parseUnifiedDiff('@@ -1,2 +1,3 @@\n ctx\n-old\n+new\n+extra\n');
    expect(parsed.unified.some((r) => r.type === 'del' && r.text === 'old')).toBe(true);
    expect(parsed.unified.some((r) => r.type === 'add' && r.text === 'extra')).toBe(true);
    expect(parsed.split.some((r) => r.left?.text === 'old' && r.right?.text === 'new')).toBe(true);
  });

  it('renders commit selector, file pill, unified diff, and switches to side-by-side split view', async () => {
    render(<ChangesTabPanel courses={[{ id: 'default', name: '全局日常记录文件（通用）' }]} />);

    await waitFor(() => {
      expect(screen.getByText('demo.md')).toBeInTheDocument();
      expect(screen.getByText('new line')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: '分栏' }));
    expect(screen.getByRole('region', { name: '左右分栏对比' })).toBeInTheDocument();
  });
});
