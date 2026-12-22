import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import LeftSidebar from './LeftSidebar';

describe('LeftSidebar (UI 2.0 Phase 1 / ISSUE-78)', () => {
  const sampleSessions = [
    {
      id: 'openclaw_trio_chat',
      title: '小白有话说...',
      course_id: 'default',
      updated_at: '2026-12-22 21:00:00',
      messages: [{ role: 'assistant', content: '三人群聊常驻内容' }],
    },
    {
      id: 's_daily_1',
      title: '晚安闲聊',
      course_id: 'default',
      updated_at: '2026-12-22 22:33:00',
      messages: [
        { role: 'user', content: '早点休息' },
        { role: 'assistant', content: '好梦，明天继续看书。' },
      ],
    },
    {
      id: 's_course_1',
      title: '滴天髓第一讲',
      course_id: 'ditiansui_bazi',
      updated_at: '2026-12-21 20:10:00',
      messages: [{ role: 'assistant', content: '天道与地道总纲' }],
    },
    {
      id: 's_course_2',
      title: '四柱排盘练习',
      course_id: 'ditiansui_bazi',
      updated_at: '2026-12-21 19:00:00',
      messages: [],
    },
  ];

  it('renders 小白有话说 as a collapsible section and merges all other sessions into 日常伴读', () => {
    const onSwitchSession = vi.fn();
    render(
      <LeftSidebar
        sessions={sampleSessions}
        activeSessionId="s_daily_1"
        onSwitchSession={onSwitchSession}
      />
    );

    expect(screen.getByRole('button', { name: /^小白有话说\s*1$/ })).toBeInTheDocument();
    expect(screen.getByText('小白有话说...')).toBeInTheDocument();
    expect(screen.getByText('日常伴读')).toBeInTheDocument();
    expect(screen.getByText('晚安闲聊')).toBeInTheDocument();
    expect(screen.getByText('滴天髓第一讲')).toBeInTheDocument();

    // Collapse all & expand all
    fireEvent.click(screen.getByRole('button', { name: '收起全部' }));
    expect(screen.queryByText('小白有话说...')).not.toBeInTheDocument();
    expect(screen.queryByText('滴天髓第一讲')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '展开全部' }));
    fireEvent.click(screen.getByText('滴天髓第一讲'));
    expect(onSwitchSession).toHaveBeenCalledWith('s_course_1');
  });

  it('supports more-menu inline rename, delete, and expandable message preview', () => {
    const onRenameSession = vi.fn();
    const onDeleteSession = vi.fn();

    render(
      <LeftSidebar
        sessions={sampleSessions}
        activeSessionId="s_daily_1"
        onRenameSession={onRenameSession}
        onDeleteSession={onDeleteSession}
      />
    );

    // Open "···" menu and trigger inline rename
    fireEvent.click(screen.getByRole('button', { name: '更多操作 晚安闲聊' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '重命名' }));
    const renameInput = screen.getByLabelText('重命名会话');
    fireEvent.change(renameInput, { target: { value: '冬夜闲聊' } });
    fireEvent.keyDown(renameInput, { key: 'Enter' });
    expect(onRenameSession).toHaveBeenCalledWith('s_daily_1', '冬夜闲聊');

    // Open "···" menu and trigger delete
    fireEvent.click(screen.getByRole('button', { name: '更多操作 滴天髓第一讲' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '彻底删除' }));
    expect(onDeleteSession).toHaveBeenCalledTimes(1);
    expect(onDeleteSession.mock.calls[0][0]).toBe('s_course_1');

    // Expand preview chevron shows record count metadata
    const expandBtns = screen.getAllByRole('button', { name: '展开摘要' });
    fireEvent.click(expandBtns[1]); // s_daily_1
    expect(screen.getByText('2 条记录')).toBeInTheDocument();
  });

  it('filters sessions by search query and wires footer quick actions', () => {
    const onOpenKnowledgeLibrary = vi.fn();
    const onOpenDatabaseViewer = vi.fn();
    const onSelectRightTab = vi.fn();
    const onToggleTheme = vi.fn();

    render(
      <LeftSidebar
        sessions={sampleSessions}
        activeSessionId="s_daily_1"
        onOpenKnowledgeLibrary={onOpenKnowledgeLibrary}
        onOpenDatabaseViewer={onOpenDatabaseViewer}
        onSelectRightTab={onSelectRightTab}
        onToggleTheme={onToggleTheme}
      />
    );

    const searchInput = screen.getByLabelText('搜索历史会话');
    fireEvent.change(searchInput, { target: { value: '排盘' } });
    expect(screen.getByText('四柱排盘练习')).toBeInTheDocument();
    expect(screen.queryByText('晚安闲聊')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '知识与微课档案库' }));
    expect(onOpenKnowledgeLibrary).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '查看数据库' }));
    expect(onOpenDatabaseViewer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'API 配置' }));
    expect(onSelectRightTab).toHaveBeenCalledWith('api');

    fireEvent.click(screen.getByRole('button', { name: '切换明暗主题' }));
    expect(onToggleTheme).toHaveBeenCalledTimes(1);
  });

  it('returns null when collapsed', () => {
    const { container } = render(<LeftSidebar collapsed={true} sessions={sampleSessions} />);
    expect(container.firstChild).toBeNull();
  });
});
