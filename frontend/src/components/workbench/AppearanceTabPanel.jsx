import React from 'react';

const THEME_OPTIONS = [
  { id: 'light', label: '冷白极简', swatchBg: '#f8fafc', swatchAccent: '#4b6cb7' },
  { id: 'paper', label: '暖米纸书卷', swatchBg: '#faf7f2', swatchAccent: '#a84a3a' },
  { id: 'dark', label: '深石板暗色', swatchBg: '#181b21', swatchAccent: '#7ca7e8' },
];

const FONT_PRESET_OPTIONS = [
  { id: 'modern', label: '现代无衬线', sample: 'Aa 清晰利落' },
  { id: 'editorial', label: '书卷雅宋', sample: 'Aa 报刊书韵' },
  { id: 'kaiti', label: '清雅楷体', sample: 'Aa 温润笔意' },
];

const AVATAR_SHAPE_OPTIONS = [
  { id: 'circle', label: '圆形', radius: '50%' },
  { id: 'rounded', label: '圆角方', radius: '4px' },
  { id: 'square', label: '方正', radius: '1px' },
];

/**
 * AppearanceTabPanel (ISSUE-109)
 * 右侧工作台「外观与主题」独立面板，消费 useAppearancePreferences 状态控制器。
 */
export default function AppearanceTabPanel({
  appearance,
  avatars = {},
  onPickUserAvatar,
  onPickTutorAvatar,
  onPickCuratorAvatar,
  onResetAvatar,
  onPickBgImage,
}) {
  const {
    theme,
    selectTheme,
    fontPreset,
    handleFontPresetChange,
    fontSize,
    handleFontSizeChange,
    uiFontSize,
    handleUiFontSizeChange,
    userDisplayName,
    handleUserDisplayNameChange,
    tutorDisplayName,
    handleTutorDisplayNameChange,
    nameFontSize,
    handleNameFontSizeChange,
    avatarSize,
    handleAvatarSizeChange,
    avatarShape,
    handleAvatarShapeChange,
    handleResetBg,
    enableBlur,
    toggleBlur,
  } = appearance;

  return (
    <section className="ide-panel right-panel settings-workbench-panel" aria-label="外观与主题设置">
      <div className="right-content settings-workbench-body">
        {/* 区块 1: 界面主题风格 */}
        <div className="settings-card">
          <div className="settings-card-title">界面主题</div>
          <div className="theme-picker-grid" role="radiogroup" aria-label="界面主题风格">
            {THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={theme === t.id}
                className={`theme-picker-card${theme === t.id ? ' active' : ''}`}
                onClick={() => selectTheme(t.id)}
              >
                <span className="theme-swatch" style={{ background: t.swatchBg }}>
                  <span className="theme-swatch-dot" style={{ background: t.swatchAccent }} />
                </span>
                <span className="theme-picker-label">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 区块 2: 字体风格与字号排版 (ISSUE-84 & ISSUE-102) */}
        <div className="settings-card">
          <div className="settings-card-title">字体与排版</div>
          <div className="font-preset-grid" role="radiogroup" aria-label="阅读字体风格">
            {FONT_PRESET_OPTIONS.map((fp) => (
              <button
                key={fp.id}
                type="button"
                role="radio"
                aria-checked={fontPreset === fp.id}
                className={`font-preset-card font-sample-${fp.id}${fontPreset === fp.id ? ' active' : ''}`}
                onClick={() => handleFontPresetChange(fp.id)}
              >
                <span className="font-preset-sample">{fp.sample}</span>
                <span className="font-preset-label">{fp.label}</span>
              </button>
            ))}
          </div>

          <div className="settings-slider-group">
            <div className="settings-slider-row">
              <label htmlFor="ui-font-size">正文字号</label>
              <span className="settings-slider-val">{fontSize}px</span>
            </div>
            <input
              id="ui-font-size"
              type="range"
              min="12"
              max="24"
              value={fontSize}
              onChange={handleFontSizeChange}
              className="settings-range"
            />
          </div>

          <div className="settings-slider-group">
            <div className="settings-slider-row">
              <label htmlFor="ui-sidebar-font-size">界面字号（左侧栏）</label>
              <span className="settings-slider-val">{uiFontSize}px</span>
            </div>
            <input
              id="ui-sidebar-font-size"
              type="range"
              min="11"
              max="16"
              value={uiFontSize}
              onChange={handleUiFontSizeChange}
              className="settings-range"
            />
          </div>
        </div>

        {/* 区块 3: 个性化称呼与头像 (ISSUE-84 & ISSUE-87) */}
        <div className="settings-card">
          <div className="settings-card-title">称呼与头像</div>
          <div className="settings-two-col">
            <div className="settings-field">
              <label htmlFor="ui-user-name">我的显示名称</label>
              <input
                id="ui-user-name"
                type="text"
                className="settings-input"
                placeholder="默认：你"
                value={userDisplayName}
                onChange={(e) => handleUserDisplayNameChange(e.target.value)}
                maxLength={20}
              />
            </div>
            <div className="settings-field">
              <label htmlFor="ui-tutor-name">导师显示名称</label>
              <input
                id="ui-tutor-name"
                type="text"
                className="settings-input"
                placeholder="默认：媚吻锋"
                value={tutorDisplayName}
                onChange={(e) => handleTutorDisplayNameChange(e.target.value)}
                maxLength={20}
              />
            </div>
          </div>

          <div className="settings-slider-group">
            <div className="settings-slider-row">
              <label htmlFor="ui-name-size">人物名称字号</label>
              <span className="settings-slider-val">{nameFontSize}px</span>
            </div>
            <input
              id="ui-name-size"
              type="range"
              min="10"
              max="20"
              value={nameFontSize}
              onChange={handleNameFontSizeChange}
              className="settings-range"
            />
          </div>

          <div className="settings-slider-group">
            <div className="settings-slider-row">
              <label htmlFor="ui-avatar-size">头像尺寸</label>
              <span className="settings-slider-val">{avatarSize}px</span>
            </div>
            <input
              id="ui-avatar-size"
              type="range"
              min="24"
              max="64"
              value={avatarSize}
              onChange={handleAvatarSizeChange}
              className="settings-range"
            />
          </div>

          <div className="settings-field">
            <label>头像框形状</label>
            <div className="avatar-shape-grid" role="radiogroup" aria-label="头像框形状">
              {AVATAR_SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={avatarShape === opt.id}
                  className={`avatar-shape-card${avatarShape === opt.id ? ' active' : ''}`}
                  onClick={() => handleAvatarShapeChange(opt.id)}
                >
                  <span
                    className="avatar-shape-preview"
                    style={{ borderRadius: opt.radius }}
                    aria-hidden="true"
                  />
                  <span className="avatar-shape-label">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <label>角色头像</label>
            <div className="avatar-manage-list" aria-label="角色头像管理">
              {[
                {
                  key: 'user',
                  label: '我的头像',
                  defaultKey: 'default_student',
                  value: avatars.user,
                  onPick: onPickUserAvatar,
                  icon: (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 20c1.6-3.8 5-6 8-6s6.4 2.2 8 6" />
                    </svg>
                  ),
                },
                {
                  key: 'assistant',
                  label: '导师头像',
                  defaultKey: 'default_tutor',
                  value: avatars.tutor,
                  onPick: onPickTutorAvatar,
                  icon: (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                      <path d="M6 12v5c3 3 9 3 12 0v-5" />
                    </svg>
                  ),
                },
                {
                  key: 'curator',
                  label: '白提子头像',
                  defaultKey: 'default_curator',
                  value: avatars.curator,
                  onPick: onPickCuratorAvatar,
                  icon: (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="4" rx="1" />
                      <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
                      <line x1="10" y1="13" x2="14" y2="13" />
                    </svg>
                  ),
                },
              ].map((item) => {
                const isCustom = Boolean(item.value && item.value !== item.defaultKey);
                return (
                  <div key={item.key} className="avatar-manage-row">
                    <span className="avatar-manage-row-info">
                      <span className="avatar-manage-row-icon">{item.icon}</span>
                      <span className="avatar-manage-label">{item.label}</span>
                    </span>
                    <div className="avatar-manage-actions">
                      <button
                        type="button"
                        className="avatar-manage-icon-btn"
                        onClick={item.onPick}
                        title={`上传更换${item.label}`}
                        aria-label={`上传更换${item.label}`}
                      >
                        <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="17 8 12 3 7 8" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="avatar-manage-icon-btn"
                        onClick={() => onResetAvatar && onResetAvatar(item.key)}
                        disabled={!isCustom}
                        title={isCustom ? `恢复${item.label}为默认小篆` : '当前已是默认小篆'}
                        aria-label={`恢复${item.label}默认`}
                      >
                        <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="1 4 1 10 7 10" />
                          <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 区块 4: 背景与毛玻璃 */}
        <div className="settings-card">
          <div className="settings-card-title">背景与质感</div>
          <div className="settings-btn-row">
            <button type="button" className="settings-btn" onClick={onPickBgImage}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <span>更换背景图</span>
            </button>
            <button type="button" className="settings-btn" onClick={handleResetBg}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="1 4 1 10 7 10" />
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
              </svg>
              <span>恢复默认</span>
            </button>
          </div>
          <button
            type="button"
            className={`settings-toggle-row ${enableBlur ? 'active' : ''}`}
            onClick={toggleBlur}
            aria-pressed={enableBlur}
          >
            <span>毛玻璃背景特效</span>
            <span className={`settings-switch-pill ${enableBlur ? 'on' : ''}`}>
              <span className="settings-switch-thumb" />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
