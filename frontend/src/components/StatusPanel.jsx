import React from 'react';
import TutorStatusTabPanel, { getAffectionMeta } from './workbench/TutorStatusTabPanel';
import CourseOutlineTabPanel, {
  CourseOutlineSections,
  parseMissionObjective,
} from './workbench/CourseOutlineTabPanel';
import MemoryHubTabPanel, { MemoryHubBody } from './workbench/MemoryHubTabPanel';

export { parseMissionObjective };

/**
 * StatusPanel (ISSUE-111)
 * 薄门面兼容层：已按真实工作台标签接缝拆分为 TutorStatusTabPanel / CourseOutlineTabPanel / MemoryHubTabPanel。
 * 保留 viewMode='all' 聚合视图以平滑兼容既有 StatusPanel 行为测试。
 */
export default function StatusPanel({
  currentThought,
  affection,
  socialStatus = 50,
  socialSkills = 50,
  refractoryPeriod = 0,
  personaType,
  handlePersonaTypeChange,
  atmosphereMode = 'daily',
  handleAtmosphereModeChange,
  mission,
  courses = [],
  selectedCourseId = 'default',
  activeCourseId = 'default',
  isInLesson = false,
  courseProgress = [],
  onSelectCourse,
  onSelectLesson,
  onRunSlashCommand,
  assignments = [],
  assignmentBacklogBlocked = false,
  onOpenAssignment,
  onCancelAssignment,
  isStreaming = false,
  autoSummarize = true,
  onToggleAutoSummarize,
  memoryStatus = { uncompacted_count: 0, threshold: 10, total_diaries: 0, recent_diaries: [] },
  onSummarizeMemory,
  onMemoryUpdated,
  isSummarizingMemory = false,
  onOpenDatabaseViewer,
  assistantAvatar = null,
  onChangeTutorAvatar,
  tutorDisplayName = '媚吻锋',
  viewMode = 'all', // 'all' | 'status' | 'outline' | 'memory'
}) {
  if (viewMode === 'status') {
    return (
      <TutorStatusTabPanel
        currentThought={currentThought}
        affection={affection}
        socialStatus={socialStatus}
        socialSkills={socialSkills}
        refractoryPeriod={refractoryPeriod}
        personaType={personaType}
        onPersonaTypeChange={handlePersonaTypeChange}
        atmosphereMode={atmosphereMode}
        onAtmosphereModeChange={handleAtmosphereModeChange}
        isStreaming={isStreaming}
        isDrafting={Boolean(mission?.is_drafting)}
        isInLesson={isInLesson}
        assistantAvatar={assistantAvatar}
        onChangeTutorAvatar={onChangeTutorAvatar}
        tutorDisplayName={tutorDisplayName}
      />
    );
  }

  if (viewMode === 'outline') {
    return (
      <CourseOutlineTabPanel
        mission={mission}
        courses={courses}
        selectedCourseId={selectedCourseId}
        activeCourseId={activeCourseId}
        isInLesson={isInLesson}
        courseProgress={courseProgress}
        assignments={assignments}
        assignmentBacklogBlocked={assignmentBacklogBlocked}
        isStreaming={isStreaming}
        onSelectCourse={onSelectCourse}
        onSelectLesson={onSelectLesson}
        onRunSlashCommand={onRunSlashCommand}
        onOpenAssignment={onOpenAssignment}
        onCancelAssignment={onCancelAssignment}
      />
    );
  }

  if (viewMode === 'memory') {
    return (
      <MemoryHubTabPanel
        memoryStatus={memoryStatus}
        autoSummarize={autoSummarize}
        isSummarizingMemory={isSummarizingMemory}
        onToggleAutoSummarize={onToggleAutoSummarize}
        onSummarizeMemory={onSummarizeMemory}
        onMemoryUpdated={onMemoryUpdated}
        onOpenDatabaseViewer={onOpenDatabaseViewer}
      />
    );
  }

  // viewMode === 'all' 聚合模式（兼容既有行为测试）
  const threshold = memoryStatus?.threshold ?? 10;
  const pillStyle = ({ active, muted = false } = {}) => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 10px',
    height: '24px',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    flexShrink: 0,
    borderRadius: '12px',
    border: '1px solid var(--border-color)',
    background: muted ? 'var(--bg-primary)' : active ? 'var(--accent-pink)' : 'transparent',
    color: muted || !active ? 'var(--text-primary)' : 'white',
    cursor: 'pointer',
    transition: 'all 0.2s',
    outline: 'none',
    boxSizing: 'border-box',
  });

  return (
    <section
      className="ide-panel right-panel custom-scrollbar"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}
    >
      <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, flexShrink: 1, whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" style={{ marginRight: '6px' }}>
            <path fillRule="evenodd" clipRule="evenodd" d="M8 1.54L1 4.88v1.37l.86.41v4.83l.25.32 5.56 2.65h.66l5.56-2.65.25-.32V6.66l.86-.41V4.88L8 1.54zm5.14 5.58L8 9.56 2.86 7.12v4.29l5.14 2.45 5.14-2.45V7.12zM8 2.66l5.22 2.5L8 7.66 2.78 5.16 8 2.66z" />
          </svg>
          <span>导师与授课状态</span>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button style={pillStyle({ muted: true })} title="选择导师 (暂未开放)">
            媚吻锋
          </button>
          <button
            onClick={() => handlePersonaTypeChange && handlePersonaTypeChange(personaType === 'original' ? 'simplified' : 'original')}
            style={pillStyle({ active: personaType === 'simplified' })}
            title="点击切换导师人设类型（粉色为精简版，透明为原版）"
          >
            {personaType === 'simplified' ? '精简' : '原版'}
          </button>
          <button
            onClick={() => handleAtmosphereModeChange && handleAtmosphereModeChange(atmosphereMode === 'daily' ? 'study' : 'daily')}
            style={pillStyle({ active: atmosphereMode === 'study' })}
            title="点击切换氛围模式（粉色为研学，透明为生活）"
          >
            {atmosphereMode === 'study' ? '研学' : '生活'}
          </button>
        </div>
      </div>

      <div className="right-content settings-workbench-body" style={{ flex: 'none', flexShrink: 0 }}>
        <div className="character-widget" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div className="thought-box">
            <div className="thought-header">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 17h6a6 6 0 1 0-3-11.2A6.5 6.5 0 0 0 4 12.5 5 5 0 0 0 9 17Z" />
                <circle cx="6" cy="20" r="1.5" stroke="none" fill="currentColor" />
                <circle cx="3" cy="22" r="1" stroke="none" fill="currentColor" />
              </svg>
              此刻内心
            </div>
            <div className="thought-content">{currentThought}</div>
          </div>
          <div className="character-details" style={{ paddingLeft: '8px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              当前态度：<span style={{ color: 'var(--accent-pink)', fontWeight: '600' }}>{getAffectionMeta(affection).full}</span>
            </div>
          </div>
        </div>

        <CourseOutlineSections
          mission={mission}
          courses={courses}
          selectedCourseId={selectedCourseId}
          activeCourseId={activeCourseId}
          isInLesson={isInLesson}
          courseProgress={courseProgress}
          assignments={assignments}
          assignmentBacklogBlocked={assignmentBacklogBlocked}
          isStreaming={isStreaming}
          onSelectCourse={onSelectCourse}
          onSelectLesson={onSelectLesson}
          onRunSlashCommand={onRunSlashCommand}
          onOpenAssignment={onOpenAssignment}
          onCancelAssignment={onCancelAssignment}
        />
      </div>

      <div
        className="panel-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px', flexShrink: 0 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
            <line x1="12" y1="22.08" x2="12" y2="12"></line>
          </svg>
          <span>记忆与学情沉淀</span>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
          <button
            onClick={() => onToggleAutoSummarize && onToggleAutoSummarize()}
            style={pillStyle({ active: autoSummarize })}
            title={autoSummarize ? `当前为自动整理模式（每满 ${threshold} 轮自动浓缩），点击切换为手动` : '当前为手动整理模式（静默累加），点击切回自动并立即追平'}
          >
            {autoSummarize ? '自动整理' : '手动整理'}
          </button>
        </div>
      </div>

      <MemoryHubBody
        memoryStatus={memoryStatus}
        autoSummarize={autoSummarize}
        isSummarizingMemory={isSummarizingMemory}
        onToggleAutoSummarize={onToggleAutoSummarize}
        onSummarizeMemory={onSummarizeMemory}
        onMemoryUpdated={onMemoryUpdated}
        onOpenDatabaseViewer={onOpenDatabaseViewer}
        showModeSegmentedPill={false}
      />
    </section>
  );
}
