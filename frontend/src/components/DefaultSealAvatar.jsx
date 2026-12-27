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
          {/* 左：小篆「且」（圆顶双柱、双横、宽底座，依说文严可均/吴大澄篆形） */}
          <path d="M5.2 17.6V6.4c0-1.2.9-1.8 2.2-1.8s2.2.6 2.2 1.8v11.2" />
          <path d="M5.2 10.2h4.4" />
          <path d="M5.2 13.8h4.4" />
          <path d="M3.8 17.6h7.2" />
          {/* 右：说文小篆「力」（上曲柄下垂三股曲耒/筋形） */}
          <path d="M18.6 3.8c-2.8.2-4.8 1.4-4.8 3.2 0 1.4 1.5 2.0 3.2 2.4 1.4.3 2.2 1.0 2.1 2.4-.2 3.0-.8 6.0-2.0 8.6" />
          <path d="M16.6 9.5c-.4 3.6-1.1 7.2-2.4 10.5" />
          <path d="M14.2 8.6c-.4 3.2-1.0 6.4-2.1 9.2" />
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
