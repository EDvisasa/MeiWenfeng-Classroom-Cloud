import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DatabaseViewer from './DatabaseViewer';

describe('DatabaseViewer Adaptive Filter Bar (ISSUE-75)', () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('TDD 1 [ISSUE-75]: renders adaptive zero-emoji filter bar for memory_logs, passes query params, resets, and hides unsupported controls on other tables', async () => {
    const requestedUrls = [];
    global.fetch = vi.fn((url) => {
      const u = String(url);
      requestedUrls.push(u);

      if (u.endsWith('/api/chat/db/tables')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tables: ['memory_logs', 'courses'] }),
        });
      }

      if (u.includes('/api/chat/db/tables/memory_logs')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              table: 'memory_logs',
              columns: ['id', 'timestamp', 'content', 'status', 'is_liked'],
              data: [
                {
                  id: 1,
                  timestamp: '2026-12-09 10:00:00',
                  content: '重点推导公式',
                  status: 'rolled_back',
                  is_liked: 1,
                },
              ],
              total: 1,
              limit: 100,
              offset: 0,
              filter_capabilities: {
                date_col: 'timestamp',
                has_status: true,
                has_liked: true,
                has_keyword: true,
              },
            }),
        });
      }

      if (u.includes('/api/chat/db/tables/courses')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              table: 'courses',
              columns: ['course_id', 'title'],
              data: [{ course_id: 'c1', title: '线性代数' }],
              total: 1,
              limit: 100,
              offset: 0,
              filter_capabilities: {
                date_col: null,
                has_status: false,
                has_liked: false,
                has_keyword: true,
              },
            }),
        });
      }

      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    const { container } = render(<DatabaseViewer onClose={vi.fn()} initialTable="memory_logs" />);

    await waitFor(() => {
      expect(screen.getByLabelText('关键词筛选')).toBeInTheDocument();
      expect(screen.getByLabelText('开始日期')).toBeInTheDocument();
      expect(screen.getByLabelText('结束日期')).toBeInTheDocument();
      expect(screen.getByLabelText('状态筛选')).toBeInTheDocument();
      expect(screen.getByLabelText('点赞收藏筛选')).toBeInTheDocument();
    });

    const filterBar = container.querySelector('.db-filter-bar');
    expect(filterBar).toBeInTheDocument();
    expect(/\p{Extended_Pictographic}/u.test(filterBar.textContent)).toBe(false);

    // Fill multi-dimensional filters and apply
    fireEvent.change(screen.getByLabelText('关键词筛选'), { target: { value: '重点' } });
    fireEvent.change(screen.getByLabelText('开始日期'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('结束日期'), { target: { value: '2026-12-10' } });
    fireEvent.click(screen.getByLabelText('状态筛选'));
    fireEvent.click(screen.getByRole('option', { name: '已撤回 (rolled_back)' }));
    fireEvent.click(screen.getByLabelText('点赞收藏筛选'));
    fireEvent.click(screen.getByRole('option', { name: '仅已点赞收藏' }));

    fireEvent.click(screen.getByRole('button', { name: '查询' }));

    await waitFor(() => {
      const matched = requestedUrls.some(
        (u) =>
          u.includes('/api/chat/db/tables/memory_logs') &&
          u.includes('keyword=%E9%87%8D%E7%82%B9') &&
          u.includes('date_from=2026-12-01') &&
          u.includes('date_to=2026-12-10') &&
          u.includes('status=rolled_back') &&
          u.includes('liked=1') &&
          u.includes('offset=0')
      );
      expect(matched).toBe(true);
    });

    // Reset clears filters and refetches clean
    const countBeforeReset = requestedUrls.length;
    fireEvent.click(screen.getByRole('button', { name: '重置' }));

    await waitFor(() => {
      expect(screen.getByLabelText('关键词筛选').value).toBe('');
      expect(screen.getByLabelText('状态筛选')).toHaveTextContent('全部状态');
      expect(screen.getByLabelText('点赞收藏筛选')).toHaveTextContent('全部收藏');
      const afterReset = requestedUrls.slice(countBeforeReset);
      expect(
        afterReset.some(
          (u) =>
            u.includes('/api/chat/db/tables/memory_logs') &&
            !u.includes('keyword=') &&
            !u.includes('status=') &&
            !u.includes('liked=')
        )
      ).toBe(true);
    });

    // Switch to `courses` table -> date/status/liked controls disappear adaptively
    const sidebarItems = container.querySelectorAll('.db-viewer-sidebar > div:last-child > div');
    const coursesItem = Array.from(sidebarItems).find((el) => el.textContent.includes('courses'));
    expect(coursesItem).toBeTruthy();
    fireEvent.click(coursesItem);

    await waitFor(() => {
      expect(screen.getByLabelText('关键词筛选')).toBeInTheDocument();
      expect(screen.queryByLabelText('开始日期')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('状态筛选')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('点赞收藏筛选')).not.toBeInTheDocument();
    });
  });
});
