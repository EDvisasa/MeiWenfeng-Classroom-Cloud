import React, { useState, useRef, useEffect } from 'react';

// 解析 Markdown 格式的 Mission 文本为易于界面优雅排版的结构化数据
export function parseMissionObjective(mission) {
  if (!mission) {
    return {
      isUnknown: true,
      goal: '自由探索中 (未指定长期课题)',
      timeBudget: '',
      constraints: '',
      skillLevel: '',
    };
  }

  // 优先采用后端直接解析并返回的结构化字段
  if (mission.parsed_goal && mission.parsed_goal !== '未知目标') {
    return {
      isUnknown: false,
      goal: mission.parsed_goal,
      timeBudget: mission.time_budget || '',
      constraints: mission.constraints || '',
      skillLevel: mission.skill_level || '',
    };
  }

  const raw = mission.current_mission || '';
  if (!raw || raw === '未知目标') {
    return {
      isUnknown: true,
      goal: '自由探索中 (未指定长期课题)',
      timeBudget: '',
      constraints: '',
      skillLevel: '',
    };
  }

  // 正则提取标准 4 要素（Matt Pocock 模板）
  const goalMatch = raw.match(/\*\*Goal\*\*:\s*([^\n\r]+)/i);
  const timeMatch = raw.match(/\*\*Time Budget\*\*:\s*([^\n\r]+)/i);
  const constraintsMatch = raw.match(/\*\*Constraints\*\*:\s*([^\n\r]+)/i);
  const skillMatch = raw.match(/\*\*Verified Skill Level\*\*:\s*([^\n\r]+)/i);

  if (goalMatch) {
    return {
      isUnknown: false,
      goal: goalMatch[1].trim(),
      timeBudget: timeMatch ? timeMatch[1].trim() : '',
      constraints: constraintsMatch ? constraintsMatch[1].trim() : '',
      skillLevel: skillMatch ? skillMatch[1].trim() : '',
    };
  }

  // 兜底清洗：剥离 Markdown 标题符 (#) 与加粗符 (**)
  const cleaned = raw
    .replace(/^#+\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .trim();

  return {
    isUnknown: false,
    goal: cleaned || '自由探索中',
    timeBudget: '',
    constraints: '',
    skillLevel: '',
  };
}

/**
 * CourseOutlineTabPanel (ISSUE-111)
 * 右侧工作台「课程大纲」独立深模块：课题选择器、课时进度时间线与课后待办作业卡。
 */
export function CourseOutlineSections({
  mission,
  courses = [],
  selectedCourseId = 'default',
  activeCourseId = 'default',
  isInLesson = false,
  courseProgress = [],
  assignments = [],
  assignmentBacklogBlocked = false,
  isStreaming = false,
  onSelectCourse,
  onSelectLesson,
  onRunSlashCommand,
  onOpenAssignment,
  onCancelAssignment,
}) {
  const [showCoursePicker, setShowCoursePicker] = useState(false);
  const [showAllProgress, setShowAllProgress] = useState(false);
  const coursePickerRef = useRef(null);

  const isDrafting = Boolean(mission?.is_drafting);
  const canSwitchCourse = !isDrafting && !isInLesson;
  const parsedMission = parseMissionObjective(mission);

  useEffect(() => {
    if (!canSwitchCourse && showCoursePicker) {
      setShowCoursePicker(false);
    }
  }, [canSwitchCourse, showCoursePicker]);

  useEffect(() => {
    if (!showCoursePicker) return undefined;
    const handleOutside = (ev) => {
      if (coursePickerRef.current && !coursePickerRef.current.contains(ev.target)) {
        setShowCoursePicker(false);
      }
    };
    const handleEsc = (ev) => {
      if (ev.key === 'Escape') setShowCoursePicker(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showCoursePicker]);

  const currentCourseSelection = (isInLesson ? activeCourseId : selectedCourseId) || 'default';
  const customCourses = (Array.isArray(courses) ? courses : []).filter(
    (c) => c && c.id !== 'default' && !c.is_default
  );
  const courseList = [...customCourses];
  if (
    currentCourseSelection &&
    currentCourseSelection !== 'default' &&
    !courseList.some((c) => c && c.id === currentCourseSelection)
  ) {
    courseList.push({ id: currentCourseSelection, name: currentCourseSelection, is_default: false });
  }
  const canExpandCoursePicker = canSwitchCourse && courseList.length > 0;
  const selectedCourseObj =
    currentCourseSelection && currentCourseSelection !== 'default'
      ? courseList.find((c) => c.id === currentCourseSelection)
      : null;

  const items = Array.isArray(courseProgress) ? courseProgress : [];
  const activeCourseKey = (isInLesson ? activeCourseId : selectedCourseId) || 'default';
  const shouldRenderProgress = items.length > 0 || isInLesson || activeCourseKey !== 'default';
  const totalCount = items.length;
  const completedCount = items.filter((item) => item?.status === 'completed').length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  let visibleItems = items;
  const isCollapsible = totalCount > 4;
  if (isCollapsible && !showAllProgress) {
    let focusIdx = items.findIndex((item) => item?.status === 'active');
    if (focusIdx < 0) focusIdx = items.findIndex((item) => item?.status === 'pending');
    if (focusIdx < 0) focusIdx = totalCount - 1;
    const start = Math.max(0, Math.min(focusIdx - 1, totalCount - 4));
    visibleItems = items.slice(start, start + 4);
  }

  const statusMeta = {
    completed: { label: '已完成', dotClass: 'completed' },
    active: { label: '进行中', dotClass: 'active' },
    pending: { label: '未开始', dotClass: 'pending' },
  };

  const hwStatusLabels = {
    assigned: '待完成',
    revision_needed: '待修改',
    submitted: '已提交',
  };

  return (
    <>
      {/* 卡片 1：当前学习课题与下拉选择器 */}
      <div
        ref={coursePickerRef}
        className={`mission-card ${isDrafting ? 'mission-card-drafting' : ''} ${canExpandCoursePicker ? 'mission-card-interactive' : ''} ${showCoursePicker && canExpandCoursePicker ? 'mission-card-expanded' : ''}`}
      >
        <div className="mission-card-top-row">
          <span className="mission-card-section-title">课程选择</span>
          <div className="mission-card-header-right">
            {isDrafting ? (
              <>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#b45309" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span className="mission-status-badge drafting">目标拟定中 · 锁定</span>
              </>
            ) : (
              <>
                {isInLesson && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                )}
                <span className={`mission-status-badge ${isInLesson ? 'locked' : 'active'}`}>
                  {isInLesson ? '上课锁定中' : (!parsedMission.isUnknown ? '课题执行中' : '自由探索中')}
                </span>
                {parsedMission.timeBudget && (
                  <span className="mission-time-chip" title="每日学习时间预算">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
                      <circle cx="12" cy="12" r="10"></circle>
                      <polyline points="12 6 12 12 16 14"></polyline>
                    </svg>
                    {parsedMission.timeBudget}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mission-picker-anchor">
          <div
            className={`mission-card-trigger mission-select-field ${canExpandCoursePicker ? 'clickable' : ''} ${showCoursePicker ? 'open' : ''}`}
            role={canExpandCoursePicker ? 'button' : undefined}
            tabIndex={canExpandCoursePicker ? 0 : undefined}
            aria-expanded={canExpandCoursePicker ? showCoursePicker : undefined}
            aria-label={canExpandCoursePicker ? '点击展开或收起学习课题列表' : undefined}
            onClick={() => {
              if (canExpandCoursePicker) setShowCoursePicker((prev) => !prev);
            }}
            onKeyDown={(e) => {
              if (canExpandCoursePicker && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                setShowCoursePicker((prev) => !prev);
              }
            }}
            title={
              isInLesson
                ? '上课锁定中，输入 /end_lesson 下课后可切换课题'
                : canExpandCoursePicker
                  ? '点击展开并切换当前待上课课题（下课后日常内容仍归档于全局日常记录文件（通用））'
                  : undefined
            }
          >
            {!isDrafting &&
              selectedCourseObj &&
              (selectedCourseObj.name || selectedCourseObj.id).trim() !== String(parsedMission.goal || '').trim() && (
                <div className="mission-selected-course-name" title={selectedCourseObj.name || selectedCourseObj.id}>
                  {selectedCourseObj.name || selectedCourseObj.id}
                </div>
              )}

            <div className="mission-goal-title-row">
              <div className="mission-goal-title">{parsedMission.goal}</div>
              {canExpandCoursePicker && (
                <span className="mission-goal-chevron-btn" aria-hidden="true">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="mission-goal-chevron"
                    style={{ transform: showCoursePicker ? 'rotate(180deg)' : 'rotate(0deg)' }}
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </span>
              )}
            </div>
          </div>

          {showCoursePicker && canExpandCoursePicker && (
            <div className="mission-course-drawer" role="listbox" aria-label="选择学习课题">
              {courseList.map((course) => {
                const isSelected = course.id === currentCourseSelection;
                return (
                  <button
                    key={course.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`mission-course-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      setShowCoursePicker(false);
                      if (onSelectCourse && course.id !== currentCourseSelection) {
                        onSelectCourse(course.id);
                      }
                    }}
                  >
                    <span className="mission-course-option-name">{course.name || course.id}</span>
                    {isSelected && <span className="mission-course-option-check css-check" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {isDrafting ? (
          <div className="mission-draft-tip">
            当前正在拟定学习计划，输入框将定向进行需求拷问，完成后自动固化。
          </div>
        ) : (
          (parsedMission.constraints || parsedMission.skillLevel) && (
            <div className="mission-details-wrapper">
              <div className="mission-meta-list">
                {parsedMission.constraints && (
                  <div className="mission-meta-item">
                    <span className="mission-meta-label">约束条件:</span>
                    <span className="mission-meta-val">{parsedMission.constraints}</span>
                  </div>
                )}
                {parsedMission.skillLevel && (
                  <div className="mission-meta-item">
                    <span className="mission-meta-label">当前基础:</span>
                    <span className="mission-meta-val">{parsedMission.skillLevel}</span>
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* 卡片 2：当前课题大纲与进度时间线 */}
      {shouldRenderProgress && (
        <div className="course-progress-card" aria-label="课程大纲进度">
          <div className="course-progress-header">
            <div className="course-progress-title-group">
              <span className="course-progress-title">课程大纲进度</span>
              {totalCount > 0 && (
                <span className="course-progress-count">{completedCount}/{totalCount} 已完成</span>
              )}
            </div>
            {onRunSlashCommand && (
              <button
                type="button"
                className="course-progress-plan-btn icon-only"
                disabled={isDrafting || isStreaming}
                onClick={() => onRunSlashCommand('/plan')}
                aria-label="/plan 调整"
                title="使用 /plan 调整课程大纲"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="4" y1="21" x2="4" y2="14" />
                  <line x1="4" y1="10" x2="4" y2="3" />
                  <line x1="12" y1="21" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12" y2="3" />
                  <line x1="20" y1="21" x2="20" y2="16" />
                  <line x1="20" y1="12" x2="20" y2="3" />
                  <line x1="1" y1="14" x2="7" y2="14" />
                  <line x1="9" y1="8" x2="15" y2="8" />
                  <line x1="17" y1="16" x2="23" y2="16" />
                </svg>
              </button>
            )}
          </div>

          {totalCount > 0 ? (
            <>
              <div className="course-progress-bar-track" aria-hidden="true">
                <div className="course-progress-bar-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <div
                className={`progress-timeline-list custom-scrollbar${isCollapsible && showAllProgress ? ' expanded' : ''}`}
                role="list"
              >
                {visibleItems.map((item, idx) => {
                  const rawStatus =
                    item?.status === 'completed' || item?.status === 'active' ? item.status : 'pending';
                  const meta = statusMeta[rawStatus];
                  const lessonNo = item?.lesson_no ?? idx + 1;
                  const zpdVal = item?.zpd_coefficient ?? 1.0;
                  const isCurrentLessonInClass = isInLesson && rawStatus === 'active';
                  const canClickLesson =
                    Boolean(onSelectLesson) && !isDrafting && !isStreaming && !isCurrentLessonInClass;
                  const itemTitle = onSelectLesson
                    ? isCurrentLessonInClass
                      ? `${item?.phase ? `${item.phase} · ` : ''}${item?.topic || ''} (当前正在学习本讲 · ZPD ${zpdVal})`
                      : `${item?.phase ? `${item.phase} · ` : ''}${item?.topic || ''} (点击切换至课时 ${lessonNo} 并开讲 · ZPD ${zpdVal})`
                    : `${item?.phase ? `${item.phase} · ` : ''}${item?.topic || ''} (ZPD ${zpdVal})`;

                  return (
                    <button
                      key={item?.id ?? `${lessonNo}-${item?.topic}`}
                      type="button"
                      role="listitem"
                      aria-current={rawStatus === 'active' ? 'step' : undefined}
                      disabled={Boolean(onSelectLesson) && (isDrafting || isStreaming)}
                      onClick={() => {
                        if (canClickLesson) {
                          onSelectLesson(item);
                        }
                      }}
                      className={`progress-timeline-item ${meta.dotClass}${canClickLesson ? ' clickable' : ''}`}
                      title={itemTitle}
                    >
                      <span className={`progress-dot ${meta.dotClass}`} aria-hidden="true" />
                      <span className="progress-item-topic">
                        课时 {lessonNo} · {item?.topic}
                      </span>
                      <span className={`progress-item-status ${meta.dotClass}`}>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
              {isCollapsible && (
                <button
                  type="button"
                  className="course-progress-toggle-btn"
                  onClick={() => setShowAllProgress((prev) => !prev)}
                >
                  {showAllProgress ? '收起大纲列表' : `展开全部 ${totalCount} 节课时`}
                </button>
              )}
            </>
          ) : (
            <div className="course-progress-empty">
              <span className="course-progress-empty-text">暂无课程大纲，可直接试学或拆解阶段课时</span>
              {onRunSlashCommand && (
                <button
                  type="button"
                  className="course-progress-empty-btn"
                  disabled={isDrafting}
                  onClick={() => onRunSlashCommand('/plan')}
                >
                  一键用 /plan 拆解大纲
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 卡片 3：课后待办作业提醒卡 (ISSUE-73) */}
      {Array.isArray(assignments) && assignments.length > 0 && (
        <div
          className={`course-assignments-card${assignmentBacklogBlocked ? ' blocked' : ''}`}
          aria-label="课后待办作业"
        >
          <div className="course-assignments-header">
            <span className="course-assignments-title">课后待办作业</span>
            <span className={`course-assignments-count${assignmentBacklogBlocked ? ' blocked' : ''}`}>
              {assignments.length}/3{assignmentBacklogBlocked ? ' · 滞留过多' : ''}
            </span>
          </div>
          {assignmentBacklogBlocked && (
            <div className="course-assignments-warning">
              贪多嚼不烂：滞留作业已达上限，请先提交、商量改轻或取消后再开新讲。
            </div>
          )}
          <div className="course-assignments-list" role="list">
            {assignments.map((hw) => (
              <div key={hw.id} className={`course-assignment-item status-${hw.status}`} role="listitem">
                <button
                  type="button"
                  className="course-assignment-main-btn"
                  onClick={() => onOpenAssignment && onOpenAssignment(hw)}
                  title={`打开并编辑 ${hw.entry_file}`}
                >
                  <span className="course-assignment-lesson">课时 {hw.lesson_no}</span>
                  <span className="course-assignment-title">{hw.title}</span>
                  <span className={`course-assignment-status status-${hw.status}`}>
                    {hwStatusLabels[hw.status] || hw.status}
                  </span>
                </button>
                {onCancelAssignment && (
                  <button
                    type="button"
                    className="course-assignment-cancel-btn"
                    onClick={() => onCancelAssignment(hw)}
                    title="取消该项作业"
                  >
                    取消
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default function CourseOutlineTabPanel(props) {
  return (
    <section
      className="ide-panel right-panel custom-scrollbar"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}
    >
      <div className="right-content settings-workbench-body" style={{ flex: 'none', flexShrink: 0 }}>
        <CourseOutlineSections {...props} />
      </div>
    </section>
  );
}
