import React from 'react';
import DefaultSealAvatar from '../DefaultSealAvatar';

// 四维人物动态状态映射（统一古典四字雅词，零裸数字，悬停可查维度说明）
export function getAffectionMeta(val) {
  if (val >= 90) return { label: '生死相许', detail: '不分彼此', full: '生死相许 (不分彼此)' };
  if (val >= 75) return { label: '情深意切', detail: '全然交付', full: '情深意切 (全然交付)' };
  if (val >= 50) return { label: '心有灵犀', detail: '心动偏爱', full: '心有灵犀 (心动偏爱)' };
  if (val >= 25) return { label: '眉目传情', detail: '初有好感', full: '眉目传情 (初有好感)' };
  return { label: '若即若离', detail: '冷静防备', full: '若即若离 (冷静防备)' };
}

function getSocialStatusLabel(val) {
  if (val >= 75) return '从容大度';
  if (val >= 50) return '清贵自持';
  if (val >= 25) return '藏锋敛锷';
  return '珠光耀目';
}

function getSocialSkillsLabel(val) {
  if (val >= 75) return '温言抚慰';
  if (val >= 50) return '推己及人';
  if (val >= 25) return '审慎观人';
  return '巧言轻诺';
}

function getRefractoryLabel(val) {
  if (val > 20) return '骨软筋酥';
  if (val > 12) return '娇慵倦怠';
  if (val > 0) return '余韵温存';
  return '神采奕奕';
}

/**
 * TutorStatusTabPanel (ISSUE-111)
 * 右侧工作台「导师状态」独立深模块：人物手札卡（头像 + 实时在席态 + 四维雅词 + 此刻心绪）+ 紧凑双态模式切换。
 */
export default function TutorStatusTabPanel({
  currentThought = '',
  affection = 100,
  socialStatus = 50,
  socialSkills = 50,
  refractoryPeriod = 0,
  personaType = 'simplified',
  onPersonaTypeChange,
  atmosphereMode = 'daily',
  onAtmosphereModeChange,
  isStreaming = false,
  isDrafting = false,
  isInLesson = false,
  assistantAvatar = null,
  onChangeTutorAvatar,
  tutorDisplayName = '媚吻锋',
}) {
  const affectionMeta = getAffectionMeta(affection);
  const socialStatusLabel = getSocialStatusLabel(socialStatus);
  const socialSkillsLabel = getSocialSkillsLabel(socialSkills);
  const refractoryLabel = getRefractoryLabel(refractoryPeriod);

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
    <section
      className="ide-panel right-panel custom-scrollbar"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}
    >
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
                onClick={() => personaType !== 'simplified' && onPersonaTypeChange && onPersonaTypeChange('simplified')}
              >
                精简
              </button>
              <button
                type="button"
                role="radio"
                aria-label="原版人设"
                aria-checked={personaType === 'original'}
                className={`tutor-segmented-opt${personaType === 'original' ? ' active' : ''}`}
                onClick={() => personaType !== 'original' && onPersonaTypeChange && onPersonaTypeChange('original')}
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
                onClick={() => atmosphereMode !== 'daily' && onAtmosphereModeChange && onAtmosphereModeChange('daily')}
              >
                生活
              </button>
              <button
                type="button"
                role="radio"
                aria-label="研学模式"
                aria-checked={atmosphereMode === 'study'}
                className={`tutor-segmented-opt${atmosphereMode === 'study' ? ' active' : ''}`}
                onClick={() => atmosphereMode !== 'study' && onAtmosphereModeChange && onAtmosphereModeChange('study')}
              >
                研学
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
