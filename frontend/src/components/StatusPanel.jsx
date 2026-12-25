import React, { useState } from 'react';
import { API_BASE } from '../config';
import DefaultSealAvatar from './DefaultSealAvatar';

// 解析 Markdown 格式的 Mission 文本为易于界面优雅排版的结构化数据
export function parseMissionObjective(mission) {
  if (!mission) {
    return {
      isUnknown: true,
      goal: '自由探索中 (未指定长期课题)',
      timeBudget: '',
      constraints: '',
      skillLevel: ''
    };
  }

  // 优先采用后端直接解析并返回的结构化字段
  if (mission.parsed_goal && mission.parsed_goal !== '未知目标') {
    return {
      isUnknown: false,
      goal: mission.parsed_goal,
      timeBudget: mission.time_budget || '',
      constraints: mission.constraints || '',
      skillLevel: mission.skill_level || ''
    };
  }

  const raw = mission.current_mission || '';
  if (!raw || raw === '未知目标') {
    return {
      isUnknown: true,
      goal: '自由探索中 (未指定长期课题)',
      timeBudget: '',
      constraints: '',
      skillLevel: ''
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
      skillLevel: skillMatch ? skillMatch[1].trim() : ''
    };
  }

  // 兜底清洗：剥离 Markdown 标题符 (#) 与加粗符 (**)
  let cleaned = raw
    .replace(/^#+\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .trim();

  return {
    isUnknown: false,
    goal: cleaned || '自由探索中',
    timeBudget: '',
    constraints: '',
    skillLevel: ''
  };
}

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
  models,
  activeModel,
  handleModelChange,
  activeSubModel,
  mission,
  knowledgeTree,
  courses = [],
  selectedCourseId = 'default',
  activeCourseId = 'default',
  isInLesson = false,
  courseProgress = [],
  onSelectCourse,
  onSelectLesson,
  onRunSlashCommand,
  onFileClick,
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
  const [expandedDiaries, setExpandedDiaries] = useState({});
  const [recompactTargetId, setRecompactTargetId] = useState(null);
  const [recompactInstruction, setRecompactInstruction] = useState('');
  const [recompactLoading, setRecompactLoading] = useState(false);
  const [recompactError, setRecompactError] = useState('');
  const [recompactPreview, setRecompactPreview] = useState(null);
  const [recompactPreviewTab, setRecompactPreviewTab] = useState('new');
  const [editingDiaryId, setEditingDiaryId] = useState(null);
  const [editingDiaryText, setEditingDiaryText] = useState('');
  const [savingDiary, setSavingDiary] = useState(false);
  const [diaryNotice, setDiaryNotice] = useState('');

  const openRecompactBar = (diary) => {
    setEditingDiaryId(null);
    setRecompactError('');
    setDiaryNotice('');
    if (recompactTargetId === diary.id && !recompactPreview) {
      setRecompactTargetId(null);
      return;
    }
    setExpandedDiaries((prev) => ({ ...prev, [diary.id]: true }));
    setRecompactTargetId(diary.id);
    setRecompactInstruction('');
    setRecompactPreview(null);
    setRecompactPreviewTab('new');
  };

  const handleRunRecompactPreview = async (diaryId) => {
    if (recompactLoading) return;
    setRecompactLoading(true);
    setRecompactError('');
    try {
      const res = await fetch(`${API_BASE}/api/chat/memory/${diaryId}/recompact/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: recompactInstruction.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `重新压缩失败 (HTTP ${res.status})`);
      }
      setRecompactPreview(data);
      setRecompactPreviewTab('new');
    } catch (err) {
      setRecompactError(err.message || '重新压缩失败');
    } finally {
      setRecompactLoading(false);
    }
  };

  const handleSaveDiarySummary = async (diaryId, nextSummary) => {
    const clean = (nextSummary || '').trim();
    if (!clean || savingDiary) return;
    setSavingDiary(true);
    setRecompactError('');
    try {
      const res = await fetch(`${API_BASE}/api/chat/memory/${diaryId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `保存失败 (HTTP ${res.status})`);
      }
      setRecompactTargetId(null);
      setRecompactPreview(null);
      setRecompactInstruction('');
      setEditingDiaryId(null);
      setEditingDiaryText('');
      setDiaryNotice('已更新并同步向量索引');
      setTimeout(() => setDiaryNotice(''), 2200);
      if (onMemoryUpdated) {
        onMemoryUpdated(data);
      }
    } catch (err) {
      setRecompactError(err.message || '保存失败');
    } finally {
      setSavingDiary(false);
    }
  };

  const openInlineEdit = (diary) => {
    setRecompactTargetId(null);
    setRecompactPreview(null);
    setRecompactError('');
    setExpandedDiaries((prev) => ({ ...prev, [diary.id]: true }));
    setEditingDiaryId(diary.id);
    setEditingDiaryText(diary.summary || '');
  };
  const [showCoursePicker, setShowCoursePicker] = useState(false);
  const [showAllProgress, setShowAllProgress] = useState(false);
  const coursePickerRef = React.useRef(null);
  const canSwitchCourse = !mission?.is_drafting && !isInLesson;

  React.useEffect(() => {
    if (!canSwitchCourse && showCoursePicker) {
      setShowCoursePicker(false);
    }
  }, [canSwitchCourse, showCoursePicker]);

  React.useEffect(() => {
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

  // 四维人物动态状态映射（统一古典四字雅词，零裸数字，悬停可查维度说明）
  const getAffectionMeta = (val) => {
    if (val >= 90) return { label: '生死相许', detail: '不分彼此', full: '生死相许 (不分彼此)' };
    if (val >= 75) return { label: '情深意切', detail: '全然交付', full: '情深意切 (全然交付)' };
    if (val >= 50) return { label: '心有灵犀', detail: '心动偏爱', full: '心有灵犀 (心动偏爱)' };
    if (val >= 25) return { label: '眉目传情', detail: '初有好感', full: '眉目传情 (初有好感)' };
    return { label: '若即若离', detail: '冷静防备', full: '若即若离 (冷静防备)' };
  };
  const getSocialStatusLabel = (val) => {
    if (val >= 75) return '从容大度';
    if (val >= 50) return '清贵自持';
    if (val >= 25) return '藏锋敛锷';
    return '珠光耀目';
  };
  const getSocialSkillsLabel = (val) => {
    if (val >= 75) return '温言抚慰';
    if (val >= 50) return '推己及人';
    if (val >= 25) return '审慎观人';
    return '巧言轻诺';
  };
  const getRefractoryLabel = (val) => {
    if (val > 20) return '骨软筋酥';
    if (val > 12) return '娇慵倦怠';
    if (val > 0) return '余韵温存';
    return '神采奕奕';
  };
  const getAffectionText = (val) => getAffectionMeta(val).full;
  const affectionMeta = getAffectionMeta(affection);
  const socialStatusLabel = getSocialStatusLabel(socialStatus);
  const socialSkillsLabel = getSocialSkillsLabel(socialSkills);
  const refractoryLabel = getRefractoryLabel(refractoryPeriod);

  const toggleDiaryExpand = (id) => {
    setExpandedDiaries((prev) => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const isDrafting = Boolean(mission?.is_drafting);
  const parsedMission = parseMissionObjective(mission);
  const uncompactedCount = memoryStatus?.uncompacted_count ?? 0;
  const threshold = memoryStatus?.threshold ?? 10;
  const totalDiaries = memoryStatus?.total_diaries ?? 0;
  const recentDiaries = memoryStatus?.recent_diaries ?? [];

  const progressPercent = Math.min(100, Math.round((uncompactedCount / (threshold || 10)) * 100));

  // 人设 / 氛围 / 整理切换胶囊按钮：统一视觉并强制单行不换行，避免面板变窄时被挤成两行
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
    background: muted ? 'var(--bg-primary)' : (active ? 'var(--accent-pink)' : 'transparent'),
    color: muted || !active ? 'var(--text-primary)' : 'white',
    cursor: 'pointer',
    transition: 'all 0.2s',
    outline: 'none',
    boxSizing: 'border-box'
  });

  const showTopSection = viewMode === 'all' || viewMode === 'status' || viewMode === 'outline';
  const showPersonaHeaderAndThought = viewMode === 'all' || viewMode === 'status';
  const showOutlineSection = viewMode === 'all' || viewMode === 'outline';
  const showMemorySection = viewMode === 'all' || viewMode === 'memory';

  return (
    <section className="ide-panel right-panel custom-scrollbar" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}>

      {/* 区块 1: 导师与授课状态（status 独立视角：人物手札卡 + 紧凑分段设置行） */}
      {viewMode === 'status' ? (() => {
        const livePresence = isStreaming
          ? { label: '思索回复中', tone: 'busy' }
          : isDrafting
            ? { label: '拟定规划中', tone: 'busy' }
            : isInLesson
              ? { label: '正在授课', tone: 'active' }
              : { label: atmosphereMode === 'study' ? '静候开讲' : '在线伴读', tone: 'idle' };

        const statusChips = [
          {
            key: 'affection',
            label: affectionMeta.label,
            title: `心境阶段 · ${affectionMeta.label}`,
            accent: true,
          },
          {
            key: 'social_status',
            label: socialStatusLabel,
            title: `格局修养 · ${socialStatusLabel}`,
          },
          {
            key: 'social_skills',
            label: socialSkillsLabel,
            title: `为人处世 · ${socialSkillsLabel}`,
          },
          {
            key: 'refractory',
            label: refractoryLabel,
            title: `体态心境 · ${refractoryLabel}`,
          },
        ];

        return (
        <div className="right-content settings-workbench-body" aria-label="导师状态角色卡">
          {/* 卡片 1：人物手札卡（头像 + 实时在席态 + 雅致状态气泡 + 阅读字体心绪） */}
          <div className="settings-card tutor-journal-card">
            <div className="tutor-profile-banner">
              <div
                className={`tutor-profile-avatar-wrap${onChangeTutorAvatar ? ' clickable' : ''}`}
                role={onChangeTutorAvatar ? 'button' : undefined}
                tabIndex={onChangeTutorAvatar ? 0 : undefined}
                aria-label={onChangeTutorAvatar ? '点击更换导师头像' : undefined}
                title={onChangeTutorAvatar ? '点击更换导师头像' : undefined}
                onClick={() => onChangeTutorAvatar && onChangeTutorAvatar()}
                onKeyDown={(e) => {
                  if (onChangeTutorAvatar && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onChangeTutorAvatar();
                  }
                }}
              >
                {assistantAvatar && assistantAvatar !== 'default_tutor' ? (
                  <img src={assistantAvatar} alt="导师头像" className="tutor-profile-avatar" />
                ) : (
                  <div className="tutor-profile-avatar-fallback" aria-hidden="true">
                    <DefaultSealAvatar role="tutor" style={{ width: '62%', height: '62%' }} />
                  </div>
                )}
              </div>
              <div className="tutor-profile-identity">
                <div className="tutor-profile-name-row">
                  <span className="tutor-profile-name">{tutorDisplayName}</span>
                  <span className={`tutor-presence-tag tone-${livePresence.tone}`}>
                    <span className="tutor-presence-dot" aria-hidden="true" />
                    <span>{livePresence.label}</span>
                  </span>
                </div>
                <div className="tutor-status-chips" aria-label="导师实时状态标签">
                  {statusChips.map((chip) => (
                    <span
                      key={chip.key}
                      className={`tutor-status-chip${chip.accent ? ' accent' : ''}`}
                      title={chip.title}
                    >
                      {chip.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="tutor-journal-divider" />

            <div className="tutor-journal-monologue">
              <div className="tutor-journal-label">此刻心绪</div>
              <blockquote className="tutor-journal-quote">
                {currentThought || '静候君临，今日想从何处读起？'}
              </blockquote>
            </div>
          </div>

          {/* 卡片 2：紧凑双态分段设置行 */}
          <div className="settings-card">
            <div className="settings-card-title">模式切换</div>
            <div className="tutor-setting-row">
              <div className="tutor-setting-meta">
                <span className="tutor-setting-title">人设版本</span>
                <span className="tutor-setting-desc">
                  {personaType === 'simplified' ? '响应轻快，直切要点' : '完整文风，细腻陪伴'}
                </span>
              </div>
              <div className="tutor-segmented-pill" role="radiogroup" aria-label="导师人设版本">
                <button
                  type="button"
                  role="radio"
                  aria-label="精简人设"
                  aria-checked={personaType === 'simplified'}
                  className={`tutor-segmented-opt${personaType === 'simplified' ? ' active' : ''}`}
                  onClick={() => personaType !== 'simplified' && handlePersonaTypeChange && handlePersonaTypeChange('simplified')}
                >
                  精简
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-label="原版人设"
                  aria-checked={personaType === 'original'}
                  className={`tutor-segmented-opt${personaType === 'original' ? ' active' : ''}`}
                  onClick={() => personaType !== 'original' && handlePersonaTypeChange && handlePersonaTypeChange('original')}
                >
                  原版
                </button>
              </div>
            </div>

            <div className="tutor-setting-divider" />

            <div className="tutor-setting-row">
              <div className="tutor-setting-meta">
                <span className="tutor-setting-title">氛围模式</span>
                <span className="tutor-setting-desc">
                  {atmosphereMode === 'study' ? '严谨授课，专注破题' : '日常闲谈，温情伴读'}
                </span>
              </div>
              <div className="tutor-segmented-pill" role="radiogroup" aria-label="课堂氛围模式">
                <button
                  type="button"
                  role="radio"
                  aria-label="生活模式"
                  aria-checked={atmosphereMode === 'daily'}
                  className={`tutor-segmented-opt${atmosphereMode === 'daily' ? ' active' : ''}`}
                  onClick={() => atmosphereMode !== 'daily' && handleAtmosphereModeChange && handleAtmosphereModeChange('daily')}
                >
                  生活
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-label="研学模式"
                  aria-checked={atmosphereMode === 'study'}
                  className={`tutor-segmented-opt${atmosphereMode === 'study' ? ' active' : ''}`}
                  onClick={() => atmosphereMode !== 'study' && handleAtmosphereModeChange && handleAtmosphereModeChange('study')}
                >
                  研学
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })() : (
        <>
          {showPersonaHeaderAndThought && (
            <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, flexShrink: 1, whiteSpace: 'nowrap', overflow: 'hidden' }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" style={{ marginRight: '6px' }}>
                  <path fillRule="evenodd" clipRule="evenodd" d="M8 1.54L1 4.88v1.37l.86.41v4.83l.25.32 5.56 2.65h.66l5.56-2.65.25-.32V6.66l.86-.41V4.88L8 1.54zm5.14 5.58L8 9.56 2.86 7.12v4.29l5.14 2.45 5.14-2.45V7.12zM8 2.66l5.22 2.5L8 7.66 2.78 5.16 8 2.66z" />
                </svg>
                <span>导师与授课状态</span>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                <button
                  style={pillStyle({ muted: true })}
                  title="选择导师 (暂未开放)"
                >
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
          )}

          {showTopSection && (
            <div className="right-content settings-workbench-body" style={{ flex: 'none', flexShrink: 0 }}>
              {showPersonaHeaderAndThought && (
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
                    <div className="thought-content">
                      {currentThought}
                    </div>
                  </div>
                  <div className="character-details" style={{ paddingLeft: '8px' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      当前态度：<span style={{ color: 'var(--accent-pink)', fontWeight: '600' }}>{getAffectionText(affection)}</span>
                    </div>
                  </div>
                </div>
              )}
              {/* 当前学习课题卡片 */}
              {showOutlineSection && (
                <>
                  {(() => {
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

                    return (
                      <div
                        ref={coursePickerRef}
                        className={`mission-card ${isDrafting ? 'mission-card-drafting' : ''} ${canExpandCoursePicker ? 'mission-card-interactive' : ''} ${showCoursePicker && canExpandCoursePicker ? 'mission-card-expanded' : ''}`}
                      >
                        {/* 顶行：课程选择（左） + 状态与每日时长胶囊（右） */}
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

                        {/* 中行：仿「外观与主题 → 我的显示名称」的干净圆角选择框 */}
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
                            {!isDrafting && selectedCourseObj && (selectedCourseObj.name || selectedCourseObj.id).trim() !== String(parsedMission.goal || '').trim() && (
                              <div className="mission-selected-course-name" title={selectedCourseObj.name || selectedCourseObj.id}>
                                {selectedCourseObj.name || selectedCourseObj.id}
                              </div>
                            )}

                            <div className="mission-goal-title-row">
                              <div className="mission-goal-title">
                                {parsedMission.goal}
                              </div>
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
                                    style={{
                                      transform: showCoursePicker ? 'rotate(180deg)' : 'rotate(0deg)',
                                    }}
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
                                    {isSelected && (
                                      <span className="mission-course-option-check css-check" aria-hidden="true" />
                                    )}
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
                    );
                  })()}

                  {/* 当前课题大纲与进度时间线 */}
                  {(() => {
                    const items = Array.isArray(courseProgress) ? courseProgress : [];
                    const activeCourseKey = (isInLesson ? activeCourseId : selectedCourseId) || 'default';
                    const shouldRenderProgress = items.length > 0 || isInLesson || activeCourseKey !== 'default';
                    if (!shouldRenderProgress) return null;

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

                    return (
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
                            <div className={`progress-timeline-list custom-scrollbar${isCollapsible && showAllProgress ? ' expanded' : ''}`} role="list">
                              {visibleItems.map((item, idx) => {
                                const rawStatus = item?.status === 'completed' || item?.status === 'active' ? item.status : 'pending';
                                const meta = statusMeta[rawStatus];
                                const lessonNo = item?.lesson_no ?? idx + 1;
                                const zpdVal = item?.zpd_coefficient ?? 1.0;
                                const isCurrentLessonInClass = isInLesson && rawStatus === 'active';
                                const canClickLesson = Boolean(onSelectLesson) && !isDrafting && !isStreaming && !isCurrentLessonInClass;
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
                                    <span className={`progress-item-status ${meta.dotClass}`}>
                                      {meta.label}
                                    </span>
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
                    );
                  })()}

                  {/* 课后待办作业提醒卡 (ISSUE-73): 无作业不占位，有作业时轻量化展示 */}
                  {Array.isArray(assignments) && assignments.length > 0 && (() => {
                    const hwStatusLabels = {
                      assigned: '待完成',
                      revision_needed: '待修改',
                      submitted: '已提交'
                    };
                    return (
                      <div className={`course-assignments-card${assignmentBacklogBlocked ? ' blocked' : ''}`} aria-label="课后待办作业">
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
                    );
                  })()}
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* 区块 2: 记忆与学情沉淀 */}
      {showMemorySection && (
        <>
          {viewMode !== 'memory' && (
            <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px', marginTop: '4px', flexShrink: 0 }}>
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
          )}

          <div className="right-content settings-workbench-body" style={{ flex: '1 0 auto' }}>
            <div className="memory-panel">

              {/* 卡片 1：未归档对话（单层 .settings-card + 紧凑分段胶囊） */}
              <div className="memory-progress-card">
                <div className="memory-progress-header">
                  <div className="memory-progress-title-group">
                    <span className="memory-progress-title">未归档对话</span>
                    <span className="memory-progress-count">{uncompactedCount} / {threshold} 轮</span>
                  </div>
                  {viewMode === 'memory' && (
                    <div className="tutor-segmented-pill memory-mode-pill" role="radiogroup" aria-label="记忆归档模式">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!autoSummarize}
                        className={`tutor-segmented-opt${!autoSummarize ? ' active' : ''}`}
                        onClick={() => autoSummarize && onToggleAutoSummarize && onToggleAutoSummarize()}
                      >
                        手动
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={autoSummarize}
                        className={`tutor-segmented-opt${autoSummarize ? ' active' : ''}`}
                        onClick={() => !autoSummarize && onToggleAutoSummarize && onToggleAutoSummarize()}
                      >
                        自动
                      </button>
                    </div>
                  )}
                </div>
                <div className="memory-progress-track">
                  <div
                    className="memory-progress-fill"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="memory-progress-footer-row">
                  <div className="memory-progress-hint">
                    {autoSummarize
                      ? `自动模式：满 ${threshold} 轮对话自动触发后台浓缩`
                      : '手动模式：已暂停自动触发，对话静默累加中'}
                  </div>
                  <button
                    type="button"
                    className="memory-archive-btn"
                    onClick={() => onSummarizeMemory && onSummarizeMemory()}
                    disabled={isSummarizingMemory || uncompactedCount === 0}
                    title={uncompactedCount === 0 ? '暂无未归档对话' : '一键将当前未归档对话压缩为日记'}
                  >
                    {isSummarizingMemory ? '正在整理中...' : '立即归档'}
                  </button>
                </div>
              </div>

              {/* 最近浓缩日记时间轴 */}
              <div className="memory-diaries-section">
                <div className="memory-diaries-header">
                  <span>近期浓缩日记</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {diaryNotice && <span className="memory-diary-saved-toast">{diaryNotice}</span>}
                    <span className="memory-diaries-badge">共 {totalDiaries} 篇</span>
                  </div>
                </div>

                {recentDiaries && recentDiaries.length > 0 ? (
                  <div className="memory-diary-list">
                    {recentDiaries.map((diary) => {
                      const isExpanded = expandedDiaries[diary.id];
                      const timeDisplay = diary.timestamp ? diary.timestamp.replace('T', ' ').slice(0, 16) : '';
                      const summaryText = (diary.summary || '').trim();
                      // 折叠态跳过【时间跨度】/【面向对象】/【详细纪要】前缀（兼容换行与单行拼接），直接呈现真正正文
                      const cleanedPreview = summaryText
                        .replace(/【(?:时间跨度|面向对象|对话对象|涉及对象)】\s*[:：]?\s*[^【\n]*/g, '')
                        .replace(/^\s*【(?:详细纪要|核心纪要|纪要正文|摘要)】\s*[:：]?\s*/g, '')
                        .replace(/\s*\n+\s*/g, ' ')
                        .trim();
                      const displayBase = cleanedPreview || summaryText;
                      const shortSummary = isExpanded
                        ? summaryText
                        : (displayBase.length > 84 ? displayBase.slice(0, 84) + '...' : displayBase);

                      const isRecompacting = recompactTargetId === diary.id;
                      const hasPreview = Boolean(recompactPreview && recompactPreview.id === diary.id);
                      const isEditing = editingDiaryId === diary.id;

                      return (
                        <div key={diary.id} className="memory-diary-item">
                          <div
                            className="memory-diary-header"
                            onClick={() => toggleDiaryExpand(diary.id)}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                              <span className="memory-diary-level-badge">L{diary.level || 1} 纪要</span>
                              <span className="memory-diary-time">{timeDisplay}</span>
                            </div>
                            <div className="memory-diary-header-right">
                              <div
                                className={`memory-diary-hover-actions${isRecompacting || hasPreview || isEditing ? ' always-visible' : ''}${isExpanded ? ' is-expanded' : ''}`}
                              >
                                <button
                                  type="button"
                                  className={`memory-diary-icon-btn${isRecompacting ? ' active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openRecompactBar(diary);
                                  }}
                                  title="重新压缩此条日记"
                                  aria-label="重新压缩此条日记"
                                >
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="23 4 23 10 17 10" />
                                    <polyline points="1 20 1 14 7 14" />
                                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  className={`memory-diary-icon-btn${isEditing ? ' active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isEditing) {
                                      setEditingDiaryId(null);
                                    } else {
                                      openInlineEdit(diary);
                                    }
                                  }}
                                  title="编辑此条日记"
                                  aria-label="编辑此条日记"
                                >
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                </button>
                              </div>
                              <span className="memory-diary-chevron-slot" aria-hidden="true">
                                <svg
                                  width="13"
                                  height="13"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.75"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  style={{
                                    flexShrink: 0,
                                    transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                                    transition: 'transform 0.2s',
                                    color: 'var(--text-secondary)',
                                    opacity: 0.72
                                  }}
                                >
                                  <polyline points="6 9 12 15 18 9"></polyline>
                                </svg>
                              </span>
                            </div>
                          </div>

                          {/* 展开态：原地滑出极简单行补充要求输入栏 */}
                          {isExpanded && isRecompacting && !hasPreview && (
                            <div className="memory-recompact-bar" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                className="memory-recompact-input"
                                placeholder="可选：补充整理侧重点（回车直接生成）..."
                                value={recompactInstruction}
                                disabled={recompactLoading}
                                onChange={(e) => setRecompactInstruction(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    handleRunRecompactPreview(diary.id);
                                  } else if (e.key === 'Escape') {
                                    setRecompactTargetId(null);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                className="memory-recompact-go-btn"
                                disabled={recompactLoading}
                                onClick={() => handleRunRecompactPreview(diary.id)}
                              >
                                {recompactLoading ? '生成中...' : '生成'}
                              </button>
                              <button
                                type="button"
                                className="memory-diary-icon-btn"
                                disabled={recompactLoading}
                                onClick={() => {
                                  setRecompactTargetId(null);
                                  setRecompactError('');
                                }}
                                title="取消"
                                aria-label="取消重新压缩"
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <line x1="18" y1="6" x2="6" y2="18" />
                                  <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                              </button>
                            </div>
                          )}

                          {isExpanded && (isRecompacting || isEditing) && recompactError && (
                            <div className="memory-recompact-error" role="alert">{recompactError}</div>
                          )}

                          {/* 展开态：新旧对照预览（紧凑分段胶囊原位切换，正文始终高可读主色） */}
                          {isExpanded && hasPreview ? (
                            <div className="memory-recompact-preview" onClick={(e) => e.stopPropagation()}>
                              <div className="memory-recompact-preview-bar">
                                <div className="tutor-segmented-pill memory-mode-pill" role="tablist" aria-label="新旧版本对比">
                                  <button
                                    type="button"
                                    role="tab"
                                    aria-selected={recompactPreviewTab === 'new'}
                                    className={`tutor-segmented-opt${recompactPreviewTab === 'new' ? ' active' : ''}`}
                                    onClick={() => setRecompactPreviewTab('new')}
                                  >
                                    新生成
                                  </button>
                                  <button
                                    type="button"
                                    role="tab"
                                    aria-selected={recompactPreviewTab === 'original'}
                                    className={`tutor-segmented-opt${recompactPreviewTab === 'original' ? ' active' : ''}`}
                                    onClick={() => setRecompactPreviewTab('original')}
                                  >
                                    原版
                                  </button>
                                </div>
                                <span className="memory-recompact-meta">
                                  溯源 {recompactPreview.source_count} 条
                                </span>
                              </div>
                              <div className="memory-diary-preview expanded">
                                {recompactPreviewTab === 'new'
                                  ? recompactPreview.candidate_summary
                                  : recompactPreview.original_summary}
                              </div>
                              <div className="memory-recompact-actions">
                                <button
                                  type="button"
                                  className="memory-recompact-apply-btn"
                                  disabled={savingDiary}
                                  onClick={() => handleSaveDiarySummary(diary.id, recompactPreview.candidate_summary)}
                                >
                                  {savingDiary ? '采纳中...' : '采纳替换'}
                                </button>
                                <button
                                  type="button"
                                  className="memory-recompact-keep-btn"
                                  disabled={savingDiary}
                                  onClick={() => {
                                    setRecompactPreview(null);
                                    setRecompactTargetId(null);
                                    setRecompactError('');
                                  }}
                                >
                                  保留原版
                                </button>
                              </div>
                            </div>
                          ) : isExpanded && isEditing ? (
                            /* 展开态：原地手动微调编辑 */
                            <div className="memory-diary-edit-wrap" onClick={(e) => e.stopPropagation()}>
                              <textarea
                                className="memory-diary-editor"
                                ref={(el) => {
                                  if (el) {
                                    el.style.height = 'auto';
                                    el.style.height = `${Math.min(420, Math.max(180, el.scrollHeight + 4))}px`;
                                  }
                                }}
                                value={editingDiaryText}
                                rows={8}
                                disabled={savingDiary}
                                onChange={(e) => {
                                  setEditingDiaryText(e.target.value);
                                  const el = e.target;
                                  el.style.height = 'auto';
                                  el.style.height = `${Math.min(420, Math.max(180, el.scrollHeight + 4))}px`;
                                }}
                                aria-label="编辑日记正文"
                              />
                              <div className="memory-recompact-actions">
                                <button
                                  type="button"
                                  className="memory-recompact-apply-btn"
                                  disabled={savingDiary || !editingDiaryText.trim()}
                                  onClick={() => handleSaveDiarySummary(diary.id, editingDiaryText)}
                                >
                                  {savingDiary ? '保存中...' : '保存'}
                                </button>
                                <button
                                  type="button"
                                  className="memory-recompact-keep-btn"
                                  disabled={savingDiary}
                                  onClick={() => {
                                    setEditingDiaryId(null);
                                    setRecompactError('');
                                  }}
                                >
                                  取消
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`memory-diary-preview${isExpanded ? ' expanded' : ''}`}
                              onClick={() => toggleDiaryExpand(diary.id)}
                            >
                              {shortSummary}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="memory-empty-tip">
                    暂无已归档日记<br />(累计 {threshold} 轮对话后自动生成)
                  </div>
                )}

                {/* 底部查看数据库快捷入口（收归卡片内，不再孤立外飘） */}
                <div className="memory-panel-footer">
                  <button
                    type="button"
                    className="memory-db-link"
                    onClick={() => onOpenDatabaseViewer && onOpenDatabaseViewer('memory_logs')}
                    title="查看底层 memory_logs 数据表"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
                      <ellipse cx="12" cy="5" rx="9" ry="3" />
                      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                    </svg>
                    <span>查看完整 memory_logs 数据表</span>
                  </button>
                </div>
              </div>

            </div>
          </div>
        </>
      )}
    </section>
  );
}
