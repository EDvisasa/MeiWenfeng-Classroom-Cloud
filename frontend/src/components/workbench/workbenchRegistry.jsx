import React from 'react';

/**
 * WorkbenchRegistry (ISSUE-109)
 * Single declarative source of truth for all right-hand workbench tabs:
 * drives RightWorkbench tab metadata, LauncherGrid groups, and App launch allow-list.
 */
const makeIcon = (paths, size = 13, strokeWidth = 1.8) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {paths}
  </svg>
);

const TAB_ICON_PATHS = {
  status: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.6-3.8 5-6 8-6s6.4 2.2 8 6" />
    </>
  ),
  outline: (
    <>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <circle cx="4" cy="6" r="1" fill="currentColor" />
      <circle cx="4" cy="12" r="1" fill="currentColor" />
      <circle cx="4" cy="18" r="1" fill="currentColor" />
    </>
  ),
  memory: (
    <>
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
      <line x1="12" y1="22.08" x2="12" y2="12" />
    </>
  ),
  knowledge: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>
  ),
  curator: (
    <>
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
      <line x1="10" y1="13" x2="14" y2="13" />
    </>
  ),
  changes: (
    <>
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M13 6h3a2 2 0 0 1 2 2v7" />
      <line x1="6" y1="9" x2="6" y2="21" />
    </>
  ),
  ldr: (
    <>
      <path d="M12 2L2 7l10 5 10-5-10-5z" />
      <path d="M2 17l10 5 10-5" />
      <path d="M2 12l10 5 10-5" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
    </>
  ),
  api: (
    <path d="M9 2v6M15 2v6M5 8h14M6 8a6 6 0 0 0 12 0M12 14v8" />
  ),
  ui: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  payload: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </>
  ),
  backup: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </>
  ),
  start: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none" />
    </>
  ),
};

export const WORKBENCH_TABS = [
  { id: 'status', tabLabel: '导师状态', launcherLabel: '导师状态', desc: '心绪、态度与模式切换', group: 'classroom' },
  { id: 'outline', tabLabel: '课程大纲', launcherLabel: '课程大纲', desc: '当前课题、课时进度与课后作业', group: 'classroom' },
  { id: 'memory', tabLabel: '记忆中枢', launcherLabel: '记忆中枢', desc: '未归档进度与浓缩日记', group: 'classroom' },
  { id: 'knowledge', tabLabel: '知识档案库', launcherLabel: '知识档案库', desc: '讲义、资料、易错点与源码浏览', group: 'knowledge' },
  { id: 'curator', tabLabel: '教务助手', launcherLabel: '教务助手', desc: '白提子独立多轮 Agent 对话窗', group: 'knowledge' },
  { id: 'changes', tabLabel: '变更记录', launcherLabel: '变更记录', desc: '课题 Git 提交时间线、可视化 Diff 与回滚', group: 'knowledge' },
  { id: 'ldr', tabLabel: '易错点', launcherLabel: '易错点 (LDR)', desc: '5 阶间隔复习与误区纠偏', group: 'knowledge' },
  { id: 'database', tabLabel: '数据库', launcherLabel: '数据库查看器', desc: 'SQLite 全表检索与筛选', group: 'knowledge' },
  { id: 'api', tabLabel: '模型与 API', launcherLabel: '模型与 API', desc: '配置源、子模型与参数', group: 'system' },
  { id: 'ui', tabLabel: '外观与主题', launcherLabel: '外观与主题', desc: '字号、头像、背景与毛玻璃', group: 'system' },
  { id: 'payload', tabLabel: '报文视窗', launcherLabel: '报文视窗', desc: '实时组装上下文快照', group: 'system' },
  { id: 'backup', tabLabel: '数据备份', launcherLabel: '数据备份', desc: '核心记忆与讲义一键安全热备', group: 'system' },
  { id: 'start', tabLabel: '开始', launcherLabel: '开始', desc: '工作台启动台', group: null },
];

const GROUP_DEFS = [
  { key: 'classroom', title: '课堂与导师' },
  { key: 'knowledge', title: '知识与教务' },
  { key: 'system', title: '系统与配置' },
];

export const DEFAULT_WORKBENCH_TABS = ['status', 'outline', 'start'];

export const WORKBENCH_TAB_META = Object.fromEntries(
  WORKBENCH_TABS.map((t) => [
    t.id,
    {
      label: t.tabLabel,
      icon: makeIcon(TAB_ICON_PATHS[t.id], 13, 1.8),
    },
  ])
);

export const LAUNCHER_GROUPS = GROUP_DEFS.map((g) => ({
  key: g.key,
  title: g.title,
  items: WORKBENCH_TABS
    .filter((t) => t.group === g.key)
    .map((t) => ({
      id: t.id,
      label: t.launcherLabel,
      desc: t.desc,
      icon: makeIcon(TAB_ICON_PATHS[t.id], 20, 1.7),
    })),
}));

export const LAUNCHABLE_WORKBENCH_TABS = new Set(WORKBENCH_TABS.map((t) => t.id));
