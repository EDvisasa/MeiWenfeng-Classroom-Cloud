import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import RightWorkbench, { DEFAULT_WORKBENCH_TABS } from './RightWorkbench';

function WorkbenchHarness({ onExternalLaunch }) {
  const [openTabs, setOpenTabs] = useState(DEFAULT_WORKBENCH_TABS);
  const [activeTab, setActiveTab] = useState('status');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const openOrFocusTab = (tabId) => {
    setOpenTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
    setActiveTab(tabId);
  };

  const closeTab = (tabId) => {
    setOpenTabs((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.indexOf(tabId);
      const next = prev.filter((id) => id !== tabId);
      if (activeTab === tabId) {
        setActiveTab(next[Math.max(0, idx - 1)] || next[0]);
      }
      return next;
    });
  };

  return (
    <RightWorkbench
      openTabs={openTabs}
      activeTab={activeTab}
      isFullscreen={isFullscreen}
      onSelectTab={setActiveTab}
      onCloseTab={closeTab}
      onOpenStartTab={() => openOrFocusTab('start')}
      onLaunchModule={(modId) => {
        if (['status', 'outline', 'memory', 'ui', 'api'].includes(modId)) {
          openOrFocusTab(modId);
        } else if (onExternalLaunch) {
          onExternalLaunch(modId);
        }
      }}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      renderTabContent={(tabId) => <div data-testid={`content-${tabId}`}>Content: {tabId}</div>}
    />
  );
}

describe('RightWorkbench & LauncherGrid (UI 2.0 Phase 2 / ISSUE-79)', () => {
  it('renders default 3 tabs, launches modules from Start grid, closes tabs, and toggles fullscreen', () => {
    const onExternalLaunch = vi.fn();
    render(<WorkbenchHarness onExternalLaunch={onExternalLaunch} />);

    // Default 3 tabs present and status active
    expect(screen.getByRole('tab', { name: /导师状态/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /课程大纲/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /开始/ })).toBeInTheDocument();
    expect(screen.getByTestId('content-status')).toBeInTheDocument();

    // Switch to Start tab and verify 3 launcher groups
    fireEvent.click(screen.getByRole('tab', { name: /开始/ }));
    expect(screen.getByText('课堂与导师')).toBeInTheDocument();
    expect(screen.getByText('知识与教务')).toBeInTheDocument();
    expect(screen.getByText('系统与配置')).toBeInTheDocument();

    // Launch a new tab (模型与 API) from LauncherGrid
    fireEvent.click(screen.getByRole('button', { name: '模型与 API' }));
    expect(screen.getByRole('tab', { name: /模型与 API/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('content-api')).toBeInTheDocument();

    // Launch external modal-backed module from Start tab
    fireEvent.click(screen.getByRole('button', { name: '打开开始启动台' }));
    fireEvent.click(screen.getByRole('button', { name: '知识档案库' }));
    expect(onExternalLaunch).toHaveBeenCalledWith('knowledge');

    // Close 开始 tab and re-open via '+' button
    fireEvent.click(screen.getByRole('button', { name: '关闭 开始' }));
    expect(screen.queryByRole('tab', { name: /开始/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '打开开始启动台' }));
    expect(screen.getByRole('tab', { name: /开始/ })).toHaveAttribute('aria-selected', 'true');

    // Toggle fullscreen
    const fsBtn = screen.getByRole('button', { name: '全屏展开工作台' });
    fireEvent.click(fsBtn);
    expect(screen.getByRole('button', { name: '退出工作台全屏' })).toBeInTheDocument();
  });
});
