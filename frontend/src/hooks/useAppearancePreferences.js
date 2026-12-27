import { useState, useMemo } from 'react';

const VALID_THEMES = ['light', 'paper', 'dark'];
const VALID_FONT_PRESETS = ['modern', 'editorial', 'kaiti'];
const VALID_AVATAR_SHAPES = ['circle', 'rounded', 'square'];

/**
 * AppearancePreferences deep module hook (ISSUE-109)
 * 集中管理主题、字体风格、正文/界面/姓名/头像尺寸、头像框形状、背景图与毛玻璃状态。
 * 100% 沿用既有 localStorage key，确保老用户本地偏好无感平滑继承。
 */
export function useAppearancePreferences() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('mei_theme');
    return VALID_THEMES.includes(saved) ? saved : 'light';
  });

  const selectTheme = (nextTheme) => {
    const safeTheme = VALID_THEMES.includes(nextTheme) ? nextTheme : 'light';
    setTheme(safeTheme);
    localStorage.setItem('mei_theme', safeTheme);
  };

  const toggleTheme = () => {
    const idx = VALID_THEMES.indexOf(theme);
    const nextTheme = VALID_THEMES[(idx + 1) % VALID_THEMES.length];
    selectTheme(nextTheme);
  };

  const [fontPreset, setFontPreset] = useState(() => {
    const saved = localStorage.getItem('chat_font_preset');
    return VALID_FONT_PRESETS.includes(saved) ? saved : 'modern';
  });
  const handleFontPresetChange = (preset) => {
    const safe = VALID_FONT_PRESETS.includes(preset) ? preset : 'modern';
    setFontPreset(safe);
    localStorage.setItem('chat_font_preset', safe);
  };

  const [userDisplayName, setUserDisplayName] = useState(
    () => localStorage.getItem('user_display_name') || '你'
  );
  const handleUserDisplayNameChange = (val) => {
    setUserDisplayName(val);
    localStorage.setItem('user_display_name', val);
  };

  const [tutorDisplayName, setTutorDisplayName] = useState(
    () => localStorage.getItem('tutor_display_name') || '媚吻锋'
  );
  const handleTutorDisplayNameChange = (val) => {
    setTutorDisplayName(val);
    localStorage.setItem('tutor_display_name', val);
  };

  const [fontSize, setFontSize] = useState(
    () => parseInt(localStorage.getItem('chat_font_size'), 10) || 16
  );
  const handleFontSizeChange = (e) => {
    const newSize = parseInt(typeof e === 'object' ? e.target.value : e, 10);
    if (!Number.isFinite(newSize)) return;
    setFontSize(newSize);
    localStorage.setItem('chat_font_size', newSize.toString());
  };

  const [uiFontSize, setUiFontSize] = useState(() => {
    const saved = parseInt(localStorage.getItem('ui_font_size'), 10);
    return Number.isFinite(saved) ? Math.min(16, Math.max(11, saved)) : 13;
  });
  const handleUiFontSizeChange = (e) => {
    const newSize = parseInt(typeof e === 'object' ? e.target.value : e, 10);
    if (!Number.isFinite(newSize)) return;
    const clamped = Math.min(16, Math.max(11, newSize));
    setUiFontSize(clamped);
    localStorage.setItem('ui_font_size', clamped.toString());
  };

  const [avatarSize, setAvatarSize] = useState(
    () => parseInt(localStorage.getItem('avatar_size'), 10) || 36
  );
  const handleAvatarSizeChange = (e) => {
    const size = parseInt(typeof e === 'object' ? e.target.value : e, 10);
    if (!Number.isFinite(size)) return;
    setAvatarSize(size);
    localStorage.setItem('avatar_size', size.toString());
  };

  const [avatarShape, setAvatarShape] = useState(() => {
    const saved = localStorage.getItem('avatar_shape');
    return VALID_AVATAR_SHAPES.includes(saved) ? saved : 'rounded';
  });
  const handleAvatarShapeChange = (shape) => {
    const next = VALID_AVATAR_SHAPES.includes(shape) ? shape : 'rounded';
    setAvatarShape(next);
    localStorage.setItem('avatar_shape', next);
  };

  const [nameFontSize, setNameFontSize] = useState(
    () => parseInt(localStorage.getItem('name_font_size'), 10) || 12
  );
  const handleNameFontSizeChange = (e) => {
    const newSize = parseInt(typeof e === 'object' ? e.target.value : e, 10);
    if (!Number.isFinite(newSize)) return;
    setNameFontSize(newSize);
    localStorage.setItem('name_font_size', newSize.toString());
  };

  const [bgImage, setBgImage] = useState(() => localStorage.getItem('bg_image') || '');
  const [enableBlur, setEnableBlur] = useState(() => localStorage.getItem('enable_blur') !== 'false');

  const handleBgUpload = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target.result;
        try {
          localStorage.setItem('bg_image', dataUrl);
          setBgImage(dataUrl);
        } catch {
          alert('图片过大，无法保存到本地存储，请选择较小的图片。');
        }
      };
      reader.readAsDataURL(file);
      e.target.value = null;
    }
  };

  const handleResetBg = () => {
    localStorage.removeItem('bg_image');
    setBgImage('');
  };

  const toggleBlur = () => {
    setEnableBlur((prev) => {
      const newVal = !prev;
      localStorage.setItem('enable_blur', newVal.toString());
      return newVal;
    });
  };

  const containerStyle = useMemo(
    () => ({
      '--chat-font-size': `${fontSize}px`,
      '--ui-font-size': `${uiFontSize}px`,
      '--avatar-size': `${avatarSize}px`,
      '--avatar-radius':
        avatarShape === 'circle' ? '50%' : avatarShape === 'square' ? '4px' : '24%',
      '--name-font-size': `${nameFontSize}px`,
      backgroundImage: bgImage ? `url(${bgImage})` : undefined,
    }),
    [fontSize, uiFontSize, avatarSize, avatarShape, nameFontSize, bgImage]
  );

  return {
    theme,
    selectTheme,
    toggleTheme,
    fontPreset,
    handleFontPresetChange,
    userDisplayName,
    handleUserDisplayNameChange,
    tutorDisplayName,
    handleTutorDisplayNameChange,
    fontSize,
    handleFontSizeChange,
    uiFontSize,
    handleUiFontSizeChange,
    avatarSize,
    handleAvatarSizeChange,
    avatarShape,
    handleAvatarShapeChange,
    nameFontSize,
    handleNameFontSizeChange,
    bgImage,
    handleBgUpload,
    handleResetBg,
    enableBlur,
    toggleBlur,
    containerStyle,
  };
}
