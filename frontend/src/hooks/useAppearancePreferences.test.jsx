import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAppearancePreferences } from './useAppearancePreferences';
import {
  WORKBENCH_TABS,
  WORKBENCH_TAB_META,
  LAUNCHER_GROUPS,
  LAUNCHABLE_WORKBENCH_TABS,
} from '../components/workbench/workbenchRegistry';

describe('useAppearancePreferences (ISSUE-109)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('reads defaults and preserves 100% legacy localStorage keys on update', () => {
    const { result } = renderHook(() => useAppearancePreferences());

    expect(result.current.theme).toBe('light');
    expect(result.current.fontPreset).toBe('modern');
    expect(result.current.fontSize).toBe(16);
    expect(result.current.uiFontSize).toBe(13);
    expect(result.current.userDisplayName).toBe('你');
    expect(result.current.tutorDisplayName).toBe('媚吻锋');
    expect(result.current.nameFontSize).toBe(12);
    expect(result.current.avatarSize).toBe(36);
    expect(result.current.avatarShape).toBe('rounded');
    expect(result.current.bgImage).toBe('');
    expect(result.current.enableBlur).toBe(true);

    act(() => {
      result.current.selectTheme('paper');
      result.current.handleFontPresetChange('editorial');
      result.current.handleFontSizeChange({ target: { value: '18' } });
      result.current.handleUiFontSizeChange({ target: { value: '22' } }); // clamped to 16
      result.current.handleUserDisplayNameChange('学生A');
      result.current.handleTutorDisplayNameChange('狐师');
      result.current.handleNameFontSizeChange({ target: { value: '14' } });
      result.current.handleAvatarSizeChange({ target: { value: '48' } });
      result.current.handleAvatarShapeChange('circle');
      result.current.toggleBlur();
    });

    expect(localStorage.getItem('mei_theme')).toBe('paper');
    expect(localStorage.getItem('chat_font_preset')).toBe('editorial');
    expect(localStorage.getItem('chat_font_size')).toBe('18');
    expect(localStorage.getItem('ui_font_size')).toBe('16');
    expect(localStorage.getItem('user_display_name')).toBe('学生A');
    expect(localStorage.getItem('tutor_display_name')).toBe('狐师');
    expect(localStorage.getItem('name_font_size')).toBe('14');
    expect(localStorage.getItem('avatar_size')).toBe('48');
    expect(localStorage.getItem('avatar_shape')).toBe('circle');
    expect(localStorage.getItem('enable_blur')).toBe('false');

    expect(result.current.containerStyle).toEqual({
      '--chat-font-size': '18px',
      '--ui-font-size': '16px',
      '--avatar-size': '48px',
      '--avatar-radius': '50%',
      '--name-font-size': '14px',
      backgroundImage: undefined,
    });
  });

  it('hydrates existing legacy localStorage preferences without migration loss', () => {
    localStorage.setItem('mei_theme', 'dark');
    localStorage.setItem('chat_font_preset', 'kaiti');
    localStorage.setItem('chat_font_size', '20');
    localStorage.setItem('ui_font_size', '9'); // below min -> clamps to 11
    localStorage.setItem('avatar_shape', 'square');
    localStorage.setItem('enable_blur', 'false');

    const { result } = renderHook(() => useAppearancePreferences());
    expect(result.current.theme).toBe('dark');
    expect(result.current.fontPreset).toBe('kaiti');
    expect(result.current.fontSize).toBe(20);
    expect(result.current.uiFontSize).toBe(11);
    expect(result.current.avatarShape).toBe('square');
    expect(result.current.enableBlur).toBe(false);
    expect(result.current.containerStyle['--avatar-radius']).toBe('4px');
  });
});

describe('WorkbenchRegistry SSOT (ISSUE-109)', () => {
  it('keeps tab meta, launcher groups, and launchable allow-list in sync', () => {
    const launcherIds = LAUNCHER_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(launcherIds.length).toBe(WORKBENCH_TABS.length - 1); // all except 'start'
    for (const tab of WORKBENCH_TABS) {
      expect(WORKBENCH_TAB_META[tab.id]).toBeDefined();
      expect(WORKBENCH_TAB_META[tab.id].label).toBe(tab.tabLabel);
      expect(LAUNCHABLE_WORKBENCH_TABS.has(tab.id)).toBe(true);
    }
  });
});
