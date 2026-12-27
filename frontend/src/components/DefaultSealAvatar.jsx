import React from 'react';

/**
 * 东方书卷默认小篆头像组件
 * - tutor: 小篆「師」（左「𠂤」右「帀」，主题朱砂色）
 * - curator: 小篆「助」（左「且」右「力」，主题朱砂色）
 * - student: 小篆「生」（草木破土象形，主墨色）
 */
export default function DefaultSealAvatar({ role = 'tutor', className = '', style = {} }) {
  const isAccent = role === 'tutor' || role === 'curator';
  const ariaLabel =
    role === 'tutor'
      ? '导师默认小篆头像：師'
      : role === 'curator'
        ? '教务助手默认小篆头像：助'
        : '学生默认小篆头像：生';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{
        width: '66%',
        height: '66%',
        color: isAccent ? 'var(--accent-pink)' : 'var(--text-primary)',
        opacity: 0.9,
        ...style,
      }}
      aria-label={ariaLabel}
    >
      {role === 'tutor' ? (
        <>
          {/* 左：小篆「𠂤」 */}
          <path d="M7.9 3.6L5.5 5.6" />
          <path d="M5.4 5.7v14.2" />
          <path d="M5.4 6.6h3.4c1.4 0 1.4 3.6 0 3.6H5.4" />
          <path d="M5.4 12.6h3.4c1.4 0 1.4 3.8 0 3.8H5.4" />
          {/* 右：小篆「帀」 */}
          <path d="M12.0 5.4h7.6" />
          <path d="M12.8 9.4c0-1.4 6.0-1.4 6.0 0v6.8c0 1.0-.9 1.3-1.7.8" />
          <path d="M12.8 9.4v7.2" />
          <path d="M15.8 5.4v15.0" />
        </>
      ) : role === 'curator' ? (
        <>
          {/* 左：小篆「且」（圆顶双柱、双横、底座） */}
          <path d="M5.6 19.6V6.2c0-1.6 1.0-2.2 2.4-2.2s2.4.6 2.4 2.2v13.4" />
          <path d="M5.6 9.8h4.8" />
          <path d="M5.6 14.4h4.8" />
          <path d="M4.2 19.6h7.6" />
          {/* 右：小篆「力」（曲耒舒展） */}
          <path d="M16.0 4.2c-.1 5.4-.8 10.6-3.2 15.6" />
          <path d="M13.0 8.6c2.6-.3 4.8-.1 5.6.8.7.8.7 3.6.3 6.8-.3 2.3-1.0 3.5-2.0 3.5-.7 0-1.3-.4-1.7-1.1" />
        </>
      ) : (
        <>
          {/* 小篆「生」：中茎、双芽舒展、土层、大地 */}
          <path d="M12.0 3.6v16.1" />
          <path d="M6.2 7.2c0 4.2 2.8 5.0 5.8 5.0s5.8-.8 5.8-5.0" />
          <path d="M7.2 15.6h9.6" />
          <path d="M4.8 19.8h14.4" />
        </>
      )}
    </svg>
  );
}
