import React from 'react';

/**
 * 东方书卷默认小篆头像组件
 * - tutor: 小篆「師」（左「𠂤」右「帀」，主题朱砂色）
 * - student: 小篆「生」（草木破土象形，主墨色）
 */
export default function DefaultSealAvatar({ role = 'tutor', className = '', style = {} }) {
  const isTutor = role === 'tutor';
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
        color: isTutor ? 'var(--accent-pink)' : 'var(--text-primary)',
        opacity: 0.9,
        ...style,
      }}
      aria-label={isTutor ? '导师默认小篆头像：師' : '学生默认小篆头像：生'}
    >
      {isTutor ? (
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
