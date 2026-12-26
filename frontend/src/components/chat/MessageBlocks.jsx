import React from 'react';
import ReactMarkdown from 'react-markdown';
import { API_BASE } from '../../config';
import { remarkPlugins, rehypePlugins } from '../../utils/markdownPlugins';

export const MEMORY_TOOL_NAMES = new Set([
  'get_memory_calendar',
  'get_memory_timeline',
  'search_memory',
  'expand_memory',
]);

export const TOOL_FRIENDLY_NAMES = {
  execute_bash: 'Bash',
  'default_api:run_command': 'Bash',
  read_file: 'Read',
  grep_search: 'Grep',
  replace_file_content: '演进实操沙盒',
  create_file: '创建沙盒练习',
  web_search: 'Web',
  read_url_content: 'Browser',
  call_openclaw_agent: 'OpenClaw',
  Call_openclaw_agent: 'OpenClaw',
  get_memory_calendar: 'Remembering...',
  get_memory_timeline: 'Remembering...',
  search_memory: 'Remembering...',
  expand_memory: 'Remembering...',
};

export const groupConsecutiveMemoryTools = (blocks) => {
  const grouped = [];
  for (const block of blocks || []) {
    const prev = grouped[grouped.length - 1];
    if (
      block.type === 'tool' &&
      MEMORY_TOOL_NAMES.has(block.tool_name) &&
      prev &&
      prev.type === 'tool' &&
      MEMORY_TOOL_NAMES.has(prev.tool_name)
    ) {
      const steps = Array.isArray(prev.steps) ? [...prev.steps, block] : [prev, block];
      grouped[grouped.length - 1] = {
        type: 'tool',
        tool_name: 'search_memory',
        steps,
        status: steps.some((s) => s.status === 'running') ? 'running' : 'done',
      };
    } else {
      grouped.push(block);
    }
  }
  return grouped;
};

const parseReplaceDiffPayload = (toolName, rawCommand) => {
  if (toolName !== 'replace_file_content' || !rawCommand || typeof rawCommand !== 'string') {
    return null;
  }
  try {
    const parsed = JSON.parse(rawCommand);
    if (parsed && typeof parsed === 'object' && ('target_content' in parsed || 'replacement_content' in parsed)) {
      return {
        path: parsed.path || '',
        before: String(parsed.target_content ?? ''),
        after: String(parsed.replacement_content ?? ''),
      };
    }
  } catch {
    return null;
  }
  return null;
};

export const ToolBlock = ({ block, idx }) => {
  const steps = Array.isArray(block.steps) && block.steps.length > 0 ? block.steps : [block];
  const isMultiStep = steps.length > 1;
  const isRunning = steps.some((s) => s.status === 'running');
  const isMemoryTool = MEMORY_TOOL_NAMES.has(block.tool_name);
  const friendlyName = TOOL_FRIENDLY_NAMES[block.tool_name] || block.tool_name;
  const firstDiff = parseReplaceDiffPayload(steps[0]?.tool_name || block.tool_name, steps[0]?.command);

  const [isExpanded, setIsExpanded] = React.useState(false);
  const THRESHOLD = 30;
  const hasExpandableDetails = isMultiStep || Boolean(firstDiff) || Boolean(steps[0].output && (steps[0].output.length > THRESHOLD || isMemoryTool));
  const latestStep = steps[steps.length - 1];

  return (
    <div key={idx} className="claude-tool-block">
      <div className="claude-tool-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: hasExpandableDetails ? 'pointer' : 'default' }} onClick={() => hasExpandableDetails && setIsExpanded(!isExpanded)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className={`claude-tool-status-dot ${isRunning ? 'running' : 'done'}${isMemoryTool ? ' remembering' : ''}`}></div>
          <span className="claude-tool-name">{friendlyName}</span>
          {isMultiStep && (
            <span className="claude-tool-step-count">({steps.length} steps)</span>
          )}
        </div>
        {hasExpandableDetails && (
          <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
            {isExpanded ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
            )}
          </div>
        )}
      </div>
      <div
        className={`claude-tool-io ${hasExpandableDetails && !isExpanded ? 'collapsed' : ''} ${hasExpandableDetails ? 'clickable' : ''}`}
        onClick={() => hasExpandableDetails && setIsExpanded(!isExpanded)}
      >
        {isMultiStep && !isExpanded ? (
          <div className="claude-tool-io-row">
            <span className="claude-tool-io-label">IN</span>
            <span className="claude-tool-io-content">{latestStep.command}</span>
          </div>
        ) : (
          steps.map((step, stepIdx) => {
            const diffData = parseReplaceDiffPayload(step.tool_name || block.tool_name, step.command);
            return (
              <div key={stepIdx} className={isMultiStep ? 'claude-tool-step-group' : undefined}>
                {isMultiStep && (
                  <div className="claude-tool-step-label">Step {stepIdx + 1}</div>
                )}
                {diffData ? (
                  <div className="tool-diff-view">
                    {diffData.path && (
                      <div className="tool-diff-path">{diffData.path}</div>
                    )}
                    {isExpanded ? (
                      <div className="tool-diff-panels">
                        <div className="tool-diff-block tool-diff-before">
                          <div className="tool-diff-label">Before (修改前)</div>
                          <pre>{diffData.before}</pre>
                        </div>
                        <div className="tool-diff-block tool-diff-after">
                          <div className="tool-diff-label">After (修改后)</div>
                          <pre>{diffData.after}</pre>
                        </div>
                      </div>
                    ) : (
                      <div className="claude-tool-io-row">
                        <span className="claude-tool-io-label">DIFF</span>
                        <span className="claude-tool-io-content">点击展开查看 Before / After 差异对比</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="claude-tool-io-row">
                    <span className="claude-tool-io-label">IN</span>
                    <span className="claude-tool-io-content">{step.command}</span>
                  </div>
                )}
                {step.output && (
                  <div className="claude-tool-io-row">
                    <span className="claude-tool-io-label">OUT</span>
                    <span className="claude-tool-io-content" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {step.output}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const LessonSummaryDraftBlock = ({ block, markdownComponents }) => {
  const [viewMode, setViewMode] = React.useState('preview'); // 'preview' | 'split' | 'edit'
  const [draftText, setDraftText] = React.useState(block.text || '');
  const [isDirty, setIsDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [savedPath, setSavedPath] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState('');

  React.useEffect(() => {
    if (!isDirty) {
      setDraftText(block.text || '');
    }
  }, [block.text, isDirty]);

  const handleDraftChange = (e) => {
    setDraftText(e.target.value);
    setIsDirty(true);
    if (savedPath) setSavedPath('');
  };

  const handleSaveToUserOwned = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE}/api/chat/course/lesson/user_summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: draftText, mode: 'append' }),
      });
      if (res.ok) {
        const data = await res.json();
        setSavedPath(data.path || 'Lessons/');
        window.dispatchEvent(new CustomEvent('classroom:materials-updated'));
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.detail || '写入失败');
      }
    } catch (e) {
      setErrorMsg(`网络错误: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lesson-summary-draft-card">
      <div className="lesson-summary-draft-header">
        <span className="lesson-summary-draft-title">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            <line x1="9" y1="7" x2="16" y2="7" />
            <line x1="9" y1="11" x2="14" y2="11" />
          </svg>
          <span>{block.title || '本讲知识梳理'}</span>
          {isDirty && <span className="lesson-summary-draft-dirty">已修改</span>}
        </span>
        <div className="lesson-summary-draft-controls">
          <div className="lesson-summary-draft-seg" role="group" aria-label="梳理卡视图模式">
            <button
              type="button"
              className={`lesson-summary-draft-seg-btn${viewMode === 'preview' ? ' active' : ''}`}
              onClick={() => setViewMode('preview')}
            >
              预览
            </button>
            <button
              type="button"
              className={`lesson-summary-draft-seg-btn lesson-summary-draft-split-btn${viewMode === 'split' ? ' active' : ''}`}
              onClick={() => setViewMode('split')}
            >
              分屏
            </button>
            <button
              type="button"
              className={`lesson-summary-draft-seg-btn${viewMode === 'edit' ? ' active' : ''}`}
              onClick={() => setViewMode('edit')}
            >
              编辑
            </button>
          </div>
          <button
            type="button"
            className="lesson-summary-draft-save-btn"
            disabled={saving}
            onClick={handleSaveToUserOwned}
            title="写入本讲笔记（仅更新人类主权区并保留 Git 快照）"
          >
            <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>{saving ? '正在写入...' : '写入本讲笔记'}</span>
          </button>
        </div>
      </div>
      <div className={`lesson-summary-draft-body mode-${viewMode}`}>
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div className="lesson-summary-draft-editor-pane">
            <textarea
              className="lesson-summary-draft-textarea"
              aria-label="编辑本讲知识梳理"
              value={draftText}
              onChange={handleDraftChange}
              spellCheck={false}
              placeholder="在此修订要点或补全 Mermaid 知识框图中的留白节点..."
            />
          </div>
        )}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className="lesson-summary-draft-preview-pane">
            <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={markdownComponents}>
              {draftText}
            </ReactMarkdown>
          </div>
        )}
      </div>
      {savedPath && (
        <div className="lesson-summary-draft-status success">
          已写入本讲笔记：{savedPath}（仅更新 USER_OWNED 人类主权区并保留 Git 快照）
        </div>
      )}
      {errorMsg && (
        <div className="lesson-summary-draft-status error">{errorMsg}</div>
      )}
    </div>
  );
};

export const ThinkingBlock = ({ block, idx }) => {
  const isRunning = block.status === 'running';
  const [isExpanded, setIsExpanded] = React.useState(isRunning);

  React.useEffect(() => {
    setIsExpanded(isRunning);
  }, [isRunning]);

  const hasLongOutput = block.text && (block.text.length > 50 || block.text.includes('\n'));

  return (
    <div key={`thought_${idx}`} className="claude-tool-block">
      <div className="claude-tool-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: hasLongOutput ? 'pointer' : 'default' }} onClick={() => hasLongOutput && setIsExpanded(!isExpanded)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div className={`claude-tool-status-dot ${isRunning ? 'running' : 'done'}`}></div>
          <span className="claude-tool-name">Thinking</span>
        </div>
        {hasLongOutput && (
          <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
            {isExpanded ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
            )}
          </div>
        )}
      </div>
      <div
        className={`thinking-content ${hasLongOutput && !isExpanded ? 'collapsed' : ''} ${hasLongOutput ? 'clickable' : ''}`}
        onClick={() => hasLongOutput && setIsExpanded(!isExpanded)}
      >
        {block.text}
      </div>
    </div>
  );
};

export const ExplainerBlock = ({ block, idx, markdownComponents }) => {
  const [isExpanded, setIsExpanded] = React.useState(true);
  const cleanTitle = (block.title || '').replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2300}-\u{23FF}]/gu, '').trim();

  return (
    <div key={`exp_${idx}`} style={{ margin: '28px 0', border: '1px solid var(--border-color)', borderRadius: '8px', overflow: 'hidden', maxWidth: '100%', minWidth: 0, boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        style={{ background: 'var(--bg-secondary)', padding: '10px 14px', fontSize: '14px', fontWeight: 'bold', borderBottom: isExpanded ? '1px solid var(--border-color)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-primary)', cursor: 'pointer', transition: 'background 0.2s ease' }}
        onMouseOver={(e) => e.currentTarget.style.background = 'var(--bg-tertiary)'}
        onMouseOut={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
          <span style={{ letterSpacing: '0.5px' }}>{cleanTitle}</span>
        </div>
        <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
          {isExpanded ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15" /></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
          )}
        </div>
      </div>
      {isExpanded && (
        <div style={{ padding: '16px', background: 'var(--bg-panel)', fontSize: '14px', lineHeight: '1.7', color: 'var(--text-primary)', maxWidth: '100%', overflowX: 'auto', minWidth: 0 }}>
          <div className="text-block explainer-content-wrapper"><ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={markdownComponents}>{block.text}</ReactMarkdown></div>
        </div>
      )}
    </div>
  );
};

export const GlossaryBlock = ({ block, idx }) => {
  return (
    <div key={`glos_${idx}`} style={{ margin: '12px 0', padding: '12px 16px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '8px', fontSize: '13.5px', display: 'flex', alignItems: 'flex-start', gap: '10px', boxShadow: '0 1px 4px rgba(16, 185, 129, 0.05)' }}>
      <span style={{ marginTop: '2px' }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg></span>
      <div>
        <span style={{ fontWeight: 'bold', color: '#0d9488', marginRight: '8px', letterSpacing: '0.3px' }}>{block.term}</span>
        <span style={{ color: 'var(--text-primary)', lineHeight: '1.6' }}>{block.text}</span>
      </div>
    </div>
  );
};

export const MissionFinalizedCard = ({ data = {} }) => {
  const fields = [
    { label: '每日投入', value: data.time },
    { label: '当前基础', value: data.skill },
    { label: '学习约束', value: data.constraints },
  ].filter((item) => Boolean(item.value));

  return (
    <div className="mission-finalized-card">
      <div className="mission-finalized-header">
        <div className="mission-finalized-heading">
          <span className="mission-finalized-icon" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          <span className="mission-finalized-title">学习契约已立项</span>
        </div>
        <div className="mission-finalized-badges">
          {data.course_id && (
            <span className="mission-finalized-course-id">{data.course_id}</span>
          )}
          <span className="mission-finalized-badge">已归档</span>
        </div>
      </div>

      {data.goal && (
        <div className="mission-finalized-goal">{data.goal}</div>
      )}

      {fields.length > 0 && (
        <div className="mission-finalized-meta">
          {fields.map((item) => (
            <div key={item.label} className="mission-finalized-meta-item">
              <span className="mission-finalized-meta-label">{item.label}</span>
              <span className="mission-finalized-meta-value">{item.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const RetryBlock = ({ block, idx }) => {
  const isRunning = block.status === 'running';
  const [isExpanded, setIsExpanded] = React.useState(isRunning);

  React.useEffect(() => {
    setIsExpanded(isRunning);
  }, [isRunning]);

  return (
    <div key={`retry_${idx}`} className="claude-tool-block" style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '8px 12px', backgroundColor: 'var(--bg-panel)' }}>
      <div className="claude-tool-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => setIsExpanded(!isExpanded)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
          <div className={`claude-tool-status-dot ${isRunning ? 'running' : block.status}`} style={{ backgroundColor: block.status === 'failed' ? 'var(--text-error, #f87171)' : undefined }}></div>
          <span className="claude-tool-name">
            {isRunning ? 'Reconnecting...' : (block.status === 'failed' ? 'Connection failed' : 'Connected')}
          </span>
        </div>
        <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
          {isExpanded ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15" /></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
          )}
        </div>
      </div>
      {isExpanded && block.error_msg && (
        <div className="claude-tool-io">
          <div className="claude-tool-io-row" style={{ borderBottom: 'none', flexDirection: 'row', alignItems: 'flex-start' }}>
            <span className="claude-tool-io-label" style={{ color: 'var(--text-secondary)', borderColor: 'var(--border-color)' }}>LOG</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, wordBreak: 'break-word' }}>
              <span className="claude-tool-io-content" style={{ fontWeight: '500', color: 'var(--text-primary)' }}>{block.error_msg}</span>
              {isRunning && block.retry_info && (
                <span className="claude-tool-io-content" style={{ color: 'var(--text-secondary)' }}>{block.retry_info}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
