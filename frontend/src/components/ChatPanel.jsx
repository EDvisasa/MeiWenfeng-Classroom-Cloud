import React from 'react';
import { encode } from 'gpt-tokenizer';
import { API_BASE } from '../config';
import { parseAndMergeBlocks } from '../utils/blockParser';
import { remarkPlugins, userRemarkPlugins, rehypePlugins } from '../utils/markdownPlugins';
import { AlertTriangle, Check, X, Image as ImageIcon } from 'lucide-react';
import MissionProposalCard from './MissionProposalCard';
import QuizBlock from './QuizBlock';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus, prism } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { COMMANDS } from '../constants/commands';

const BashApprovalCard = ({ pendingApproval, onApprove, onReject }) => {
  const [timeLeft, setTimeLeft] = React.useState(60);

  React.useEffect(() => {
    if (!pendingApproval) return;

    setTimeLeft(60);
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [pendingApproval]);

  React.useEffect(() => {
    if (timeLeft === 0 && pendingApproval) {
      if (onReject) onReject();
    }
  }, [timeLeft, pendingApproval, onReject]);

  if (!pendingApproval) return null;

  return (
    <div style={{
      position: 'absolute',
      bottom: '100%',
      marginBottom: '12px',
      left: 0,
      width: '100%',
      boxSizing: 'border-box',
      background: 'var(--bg-panel, #ffffff)',
      border: '1px solid var(--border-color, #e2e8f0)',
      borderRadius: '12px',
      padding: '16px',
      boxShadow: 'var(--shadow-lg, 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1))',
      zIndex: 10000,
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      color: 'var(--text-primary, #1e293b)'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#ef4444' }}>
          <AlertTriangle size={18} />
          <span style={{ fontSize: '13px', fontWeight: '600', letterSpacing: '0.2px' }}>需要授权执行 Bash 命令</span>
        </div>
        <div style={{ fontSize: '12px', color: timeLeft <= 10 ? '#ef4444' : 'var(--text-secondary, #64748b)', fontFamily: 'monospace' }}>
          {timeLeft}s
        </div>
      </div>

      <div style={{
        background: 'var(--bg-secondary, #f8fafc)',
        padding: '10px 12px',
        borderRadius: '6px',
        border: '1px solid var(--border-color, #e2e8f0)',
        overflowX: 'auto',
      }}>
        <pre style={{ margin: 0, fontSize: '12px', fontFamily: 'monospace', color: 'var(--text-primary, #334155)' }}>
          {pendingApproval.command}
        </pre>
      </div>

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
        <button
          onClick={onReject}
          disabled={timeLeft === 0}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 16px',
            borderRadius: '6px',
            border: '1px solid var(--border-color, #e2e8f0)',
            background: 'transparent',
            color: 'var(--text-primary, #334155)',
            fontSize: '13px',
            fontWeight: '500',
            cursor: timeLeft === 0 ? 'not-allowed' : 'pointer',
            opacity: timeLeft === 0 ? 0.5 : 1,
            transition: 'background 0.2s'
          }}
          onMouseOver={(e) => !timeLeft === 0 && (e.currentTarget.style.background = 'var(--bg-secondary, #f1f5f9)')}
          onMouseOut={(e) => !timeLeft === 0 && (e.currentTarget.style.background = 'transparent')}
        >
          <X size={14} /> 拒绝
        </button>
        <button
          onClick={onApprove}
          disabled={timeLeft === 0}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 16px',
            borderRadius: '6px',
            border: 'none',
            background: '#0066ff',
            color: '#ffffff',
            fontSize: '13px',
            fontWeight: '600',
            cursor: timeLeft === 0 ? 'not-allowed' : 'pointer',
            opacity: timeLeft === 0 ? 0.5 : 1,
            boxShadow: '0 2px 4px rgba(0, 102, 255, 0.2)',
            transition: 'background 0.2s, opacity 0.2s'
          }}
          onMouseOver={(e) => !timeLeft === 0 && (e.currentTarget.style.background = '#0052cc')}
          onMouseOut={(e) => !timeLeft === 0 && (e.currentTarget.style.background = '#0066ff')}
        >
          <Check size={14} /> 允许执行
        </button>
      </div>
    </div>
  );
};

const MEMORY_TOOL_NAMES = new Set([
  'get_memory_calendar',
  'get_memory_timeline',
  'search_memory',
  'expand_memory',
]);

const TOOL_FRIENDLY_NAMES = {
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

const groupConsecutiveMemoryTools = (blocks) => {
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

const ToolBlock = ({ block, idx }) => {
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
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.7 10.3a1 1 0 01-1.4 1.4L8 6.42 2.7 11.7a1 1 0 01-1.4-1.4l6-6a1 1 0 011.4 0l6 6z" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.3 5.7a1 1 0 011.4-1.4L8 9.58l5.3-5.3a1 1 0 011.4 1.4l-6 6a1 1 0 01-1.4 0l-6-6z" /></svg>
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

const LessonSummaryDraftBlock = ({ block, markdownComponents }) => {
  const [saving, setSaving] = React.useState(false);
  const [savedPath, setSavedPath] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState('');

  const handleSaveToUserOwned = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE}/api/chat/course/lesson/user_summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: block.text, mode: 'append' }),
      });
      if (res.ok) {
        const data = await res.json();
        setSavedPath(data.path || 'Lessons/');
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
        <span className="lesson-summary-draft-title">{block.title || '本讲知识梳理'}</span>
        <button
          type="button"
          className="lesson-summary-draft-save-btn"
          disabled={saving}
          onClick={handleSaveToUserOwned}
        >
          {saving ? '正在写入...' : '写入本讲笔记 (USER_OWNED)'}
        </button>
      </div>
      <div className="lesson-summary-draft-body">
        <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={markdownComponents}>
          {block.text}
        </ReactMarkdown>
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

const ThinkingBlock = ({ block, idx }) => {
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
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.7 10.3a1 1 0 01-1.4 1.4L8 6.42 2.7 11.7a1 1 0 01-1.4-1.4l6-6a1 1 0 011.4 0l6 6z" /></svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.3 5.7a1 1 0 011.4-1.4L8 9.58l5.3-5.3a1 1 0 011.4 1.4l-6 6a1 1 0 01-1.4 0l-6-6z" /></svg>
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

const ExplainerBlock = ({ block, idx, markdownComponents }) => {
  const [isExpanded, setIsExpanded] = React.useState(true);
  // Strip emojis from title for a cleaner elegant look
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
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M14.7 10.3a1 1 0 01-1.4 1.4L8 6.42 2.7 11.7a1 1 0 01-1.4-1.4l6-6a1 1 0 011.4 0l6 6z" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M1.3 5.7a1 1 0 011.4-1.4L8 9.58l5.3-5.3a1 1 0 011.4 1.4l-6 6a1 1 0 01-1.4 0l-6-6z" /></svg>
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

const GlossaryBlock = ({ block, idx }) => {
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

const MissionFinalizedCard = ({ data = {} }) => {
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

const RetryBlock = ({ block, idx }) => {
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
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.7 10.3a1 1 0 01-1.4 1.4L8 6.42 2.7 11.7a1 1 0 01-1.4-1.4l6-6a1 1 0 011.4 0l6 6z" /></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.3 5.7a1 1 0 011.4-1.4L8 9.58l5.3-5.3a1 1 0 011.4 1.4l-6 6a1 1 0 01-1.4 0l-6-6z" /></svg>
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

const SESSION_PAGE_SIZE = 8;
const NEAR_BOTTOM_THRESHOLD_PX = 48;
const SCROLL_BTN_THRESHOLD_PX = 120;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

/**
 * Sticky auto-scroll controller for .chat-history:
 * snaps cleanly during streaming when near the bottom, pauses as soon as the user
 * scrolls up, and restores tracking on bottom return, user turn, or session switch.
 */
function useStickyChatScroll({
  activeSessionId,
  scrollToBottomSignal = 0,
  messages,
  isStreaming,
  chatEndRef,
}) {
  const chatHistoryRef = React.useRef(null);
  const shouldAutoScrollRef = React.useRef(true);
  const lastScrollTopRef = React.useRef(0);
  const isSmoothScrollingRef = React.useRef(false);
  const prevSessionIdRef = React.useRef(activeSessionId);
  const prevSignalRef = React.useRef(scrollToBottomSignal);
  const prevMessagesLenRef = React.useRef(Array.isArray(messages) ? messages.length : 0);
  const [showScrollBottom, setShowScrollBottom] = React.useState(false);

  const scrollToBottom = React.useCallback(
    (behavior = 'auto') => {
      const el = chatHistoryRef.current;
      if (!el) {
        chatEndRef?.current?.scrollIntoView?.({ behavior });
        return;
      }
      if (behavior === 'smooth' && typeof el.scrollTo === 'function') {
        isSmoothScrollingRef.current = true;
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        isSmoothScrollingRef.current = false;
        el.scrollTop = el.scrollHeight;
        lastScrollTopRef.current = el.scrollTop;
        chatEndRef?.current?.scrollIntoView?.({ behavior: 'auto' });
      }
    },
    [chatEndRef]
  );

  const syncBottomVisibility = React.useCallback((nextVisible) => {
    setShowScrollBottom((prev) => (prev === nextVisible ? prev : nextVisible));
  }, []);

  const handleChatScroll = React.useCallback(() => {
    const el = chatHistoryRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const gap = Math.max(0, el.scrollHeight - currentTop - el.clientHeight);
    const movedUp = currentTop < lastScrollTopRef.current - 1;
    lastScrollTopRef.current = currentTop;

    if (isSmoothScrollingRef.current && gap > NEAR_BOTTOM_THRESHOLD_PX && !movedUp) {
      return;
    }

    isSmoothScrollingRef.current = false;
    const isNearBottom = gap <= NEAR_BOTTOM_THRESHOLD_PX;
    shouldAutoScrollRef.current = isNearBottom;
    syncBottomVisibility(!isNearBottom && gap > SCROLL_BTN_THRESHOLD_PX);
  }, [syncBottomVisibility]);

  const scrollNowToBottom = React.useCallback(() => {
    shouldAutoScrollRef.current = true;
    syncBottomVisibility(false);
    scrollToBottom('smooth');
  }, [scrollToBottom, syncBottomVisibility]);

  useIsomorphicLayoutEffect(() => {
    const len = Array.isArray(messages) ? messages.length : 0;
    const lastRole = len > 0 ? messages[len - 1]?.role : null;
    const sessionChanged = prevSessionIdRef.current !== activeSessionId;
    const signalChanged = prevSignalRef.current !== scrollToBottomSignal;
    const newUserTurnAppended = len > prevMessagesLenRef.current && lastRole === 'user';

    prevSessionIdRef.current = activeSessionId;
    prevSignalRef.current = scrollToBottomSignal;
    prevMessagesLenRef.current = len;

    if (sessionChanged || signalChanged || newUserTurnAppended) {
      shouldAutoScrollRef.current = true;
      syncBottomVisibility(false);
      scrollToBottom('auto');
      return;
    }

    if (shouldAutoScrollRef.current) {
      scrollToBottom('auto');
    } else {
      const el = chatHistoryRef.current;
      if (el) {
        const gap = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
        syncBottomVisibility(gap > SCROLL_BTN_THRESHOLD_PX);
      }
    }
  }, [messages, isStreaming, activeSessionId, scrollToBottomSignal, scrollToBottom, syncBottomVisibility]);

  return {
    chatHistoryRef,
    showScrollBottom,
    handleChatScroll,
    scrollNowToBottom,
  };
}

const SessionListPopover = ({
  sessions,
  activeSessionId,
  onSwitchSession,
  onDeleteSession,
  onClose,
  anchorRef
}) => {
  const sortedSessions = React.useMemo(() => {
    if (!Array.isArray(sessions)) return [];
    return [...sessions].sort((a, b) =>
      a.id === 'openclaw_trio_chat' ? -1 : b.id === 'openclaw_trio_chat' ? 1 : 0
    );
  }, [sessions]);

  const [searchQuery, setSearchQuery] = React.useState('');
  const [currentPage, setCurrentPage] = React.useState(() => {
    const activeIdx = sortedSessions.findIndex((s) => s.id === activeSessionId);
    return activeIdx >= 0 ? Math.floor(activeIdx / SESSION_PAGE_SIZE) + 1 : 1;
  });

  React.useEffect(() => {
    const handleOutsideMouseDown = (event) => {
      if (anchorRef?.current && !anchorRef.current.contains(event.target)) {
        onClose?.();
      }
    };
    const handleEscapeKey = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [anchorRef, onClose]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredSessions = React.useMemo(() => {
    if (!normalizedQuery) return sortedSessions;
    return sortedSessions.filter((s) =>
      String(s.title || '').toLowerCase().includes(normalizedQuery)
    );
  }, [sortedSessions, normalizedQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / SESSION_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * SESSION_PAGE_SIZE;
  const pagedSessions = filteredSessions.slice(startIdx, startIdx + SESSION_PAGE_SIZE);

  return (
    <div className="session-list-popover">
      <div className="session-list-header">
        <span>历史对话</span>
        <span className="session-list-count">{filteredSessions.length}</span>
      </div>
      <div className="session-list-search">
        <input
          type="text"
          className="session-list-search-input"
          aria-label="搜索历史对话"
          placeholder="搜索历史对话..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setCurrentPage(1);
          }}
        />
        {searchQuery && (
          <button
            type="button"
            className="session-list-search-clear"
            aria-label="清空搜索"
            onClick={() => {
              setSearchQuery('');
              setCurrentPage(1);
            }}
          >
            ×
          </button>
        )}
      </div>
      <div className="session-list-body">
        {pagedSessions.length === 0 ? (
          <div className="session-list-empty">未找到匹配的历史对话</div>
        ) : (
          pagedSessions.map((s) => {
            const isTrio = s.id === 'openclaw_trio_chat';
            return (
              <div
                key={s.id}
                className={`session-item ${s.id === activeSessionId ? 'active' : ''}`}
                onClick={() => {
                  onSwitchSession?.(s.id);
                  onClose?.();
                }}
                style={isTrio ? {
                  background: s.id === activeSessionId ? 'rgba(234, 179, 8, 0.2)' : 'rgba(234, 179, 8, 0.08)',
                  border: '1px solid rgba(234, 179, 8, 0.35)',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                } : {}}
              >
                <span className="session-title" style={isTrio ? { color: '#eab308' } : {}}>
                  {isTrio ? '🍵 ' + s.title : s.title}
                </span>
                {!isTrio && (
                  <button
                    className="session-delete-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession?.(s.id, e);
                    }}
                    title="删除"
                  >
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
                      <path d="M2 4h12v1H2V4zm2-2h8v1H4V2zm1 4h1v7H5V6zm4 0h1v7H9V6zM3 5h10l-1 10H4L3 5z" />
                    </svg>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
      {totalPages > 1 && (
        <div className="session-list-footer">
          <button
            type="button"
            className="session-page-btn"
            disabled={safePage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
          >
            上一页
          </button>
          <span className="session-page-indicator">{safePage} / {totalPages}</span>
          <button
            type="button"
            className="session-page-btn"
            disabled={safePage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
};

export default function ChatPanel(rawProps) {
  const {
    composer = {},
    sessionCtrl = {},
    ideContext = {},
    atmosphereCtrl = {},
    theme,
    userAvatar,
    assistantAvatar,
    setCropTarget,
    fileInputRef,
    ...flat
  } = rawProps;

  // 优先从结构化控制器解构，同时向后兼容平铺 props（保护所有既有测试与外部调用）
  const cursorLine = ideContext.cursorLine ?? flat.cursorLine;
  const selectionStartLine = ideContext.selectionStartLine ?? flat.selectionStartLine;
  const selectionEndLine = ideContext.selectionEndLine ?? flat.selectionEndLine;
  const selectedText = ideContext.selectedText ?? flat.selectedText;
  const isVsCode = ideContext.isVsCode ?? flat.isVsCode;
  const selectedFilePath = ideContext.selectedFilePath ?? flat.selectedFilePath;
  const pendingApproval = ideContext.pendingApproval ?? flat.pendingApproval;
  const setPendingApproval = ideContext.setPendingApproval ?? flat.setPendingApproval;

  const messages = sessionCtrl.messages ?? flat.messages;
  const chatEndRef = sessionCtrl.chatEndRef ?? flat.chatEndRef;
  const scrollToBottomSignal = sessionCtrl.scrollToBottomSignal ?? flat.scrollToBottomSignal ?? 0;
  const onEditAndResend = sessionCtrl.onEditAndResend ?? flat.onEditAndResend;
  const onEditAiMessage = sessionCtrl.onEditAiMessage ?? flat.onEditAiMessage;
  const sessions = sessionCtrl.sessions ?? flat.sessions;
  const activeSessionId = sessionCtrl.activeSessionId ?? flat.activeSessionId;
  const onNewSession = sessionCtrl.onNewSession ?? flat.onNewSession;
  const onSwitchSession = sessionCtrl.onSwitchSession ?? flat.onSwitchSession;
  const onDeleteSession = sessionCtrl.onDeleteSession ?? flat.onDeleteSession;
  const showSessionList = sessionCtrl.showSessionList ?? flat.showSessionList;
  const setShowSessionList = sessionCtrl.setShowSessionList ?? flat.setShowSessionList;
  const onTurnFeedback = sessionCtrl.onTurnFeedback ?? flat.onTurnFeedback;
  const crossSessionUncompactedCount = sessionCtrl.crossSessionUncompactedCount ?? flat.crossSessionUncompactedCount ?? 0;
  const isSummarizingMemory = sessionCtrl.isSummarizingMemory ?? flat.isSummarizingMemory ?? false;
  const onSummarizeMemory = sessionCtrl.onSummarizeMemory ?? flat.onSummarizeMemory;

  const models = composer.models ?? flat.models;
  const activeModel = composer.activeModel ?? flat.activeModel;
  const showCommandList = composer.showCommandList ?? flat.showCommandList;
  const filteredCommands = composer.filteredCommands ?? flat.filteredCommands;
  const activeCommandIndex = composer.activeCommandIndex ?? flat.activeCommandIndex;
  const selectCommand = composer.selectCommand ?? flat.selectCommand;
  const inputRef = composer.inputRef ?? flat.inputRef;
  const inputText = composer.inputText ?? flat.inputText;
  const setInputText = composer.setInputText ?? flat.setInputText;
  const handleInputChange = composer.handleInputChange ?? flat.handleInputChange;
  const handleKeyDown = composer.handleKeyDown ?? flat.handleKeyDown;
  const sendMessage = composer.sendMessage ?? flat.sendMessage;
  const isStreaming = composer.isStreaming ?? flat.isStreaming;
  const executeSlashCommand = composer.executeSlashCommand ?? flat.executeSlashCommand;
  const stopGeneration = composer.stopGeneration ?? flat.stopGeneration;
  const propSelectedImages = composer.selectedImages ?? flat.selectedImages;
  const propSetSelectedImages = composer.setSelectedImages ?? flat.setSelectedImages;
  const onModelChange = composer.onModelChange ?? flat.onModelChange;
  const onReasoningEffortChange = composer.onReasoningEffortChange ?? flat.onReasoningEffortChange;

  const atmosphereMode = atmosphereCtrl.atmosphereMode ?? flat.atmosphereMode;
  const personaType = atmosphereCtrl.personaType ?? flat.personaType;
  const onSwitchAtmosphere = atmosphereCtrl.onSwitchAtmosphere ?? flat.onSwitchAtmosphere;
  const onTriggerPlan = atmosphereCtrl.onTriggerPlan ?? flat.onTriggerPlan;
  const pendingAtmospherePrompt = atmosphereCtrl.pendingAtmospherePrompt ?? flat.pendingAtmospherePrompt ?? null;
  const onConfirmAtmospherePrompt = atmosphereCtrl.onConfirmAtmospherePrompt ?? flat.onConfirmAtmospherePrompt;
  const onCancelAtmospherePrompt = atmosphereCtrl.onCancelAtmospherePrompt ?? flat.onCancelAtmospherePrompt;
  const [isEditing, setIsEditing] = React.useState(false);
  const [dismissedCompressSessionId, setDismissedCompressSessionId] = React.useState(null);
  const [openToolbarMenu, setOpenToolbarMenu] = React.useState(null); // null | 'unified'
  const [hoveredModelId, setHoveredModelId] = React.useState(null);
  const toolbarSelectorRef = React.useRef(null);

  const REASONING_EFFORT_OPTIONS = [
    { value: 'auto', label: 'Auto' },
    { value: 'off', label: 'Off' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
  ];

  React.useEffect(() => {
    if (!openToolbarMenu) return;
    const handleOutside = (ev) => {
      if (toolbarSelectorRef.current && !toolbarSelectorRef.current.contains(ev.target)) {
        setOpenToolbarMenu(null);
      }
    };
    const handleEsc = (ev) => {
      if (ev.key === 'Escape') setOpenToolbarMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openToolbarMenu]);
  const [showShortcuts, setShowShortcuts] = React.useState(false);
  const [editingIndex, setEditingIndex] = React.useState(null);
  const [editContent, setEditContent] = React.useState('');
  const [showSystemPromptModal, setShowSystemPromptModal] = React.useState(false);
  const [baseSystemPromptContent, setBaseSystemPromptContent] = React.useState('');
  const [recallModalItems, setRecallModalItems] = React.useState(null);
  const [recallBusyKey, setRecallBusyKey] = React.useState(null);

  const handleRecalledMemoryAction = React.useCallback(async (item, itemIdx, action) => {
    const busyKey = `${itemIdx}:${action}`;
    setRecallBusyKey(busyKey);
    try {
      const hasId = item && item.memory_log_id !== null && item.memory_log_id !== undefined;
      const endpoint = hasId
        ? `${API_BASE}/api/chat/memory/${encodeURIComponent(item.memory_log_id)}/feedback`
        : `${API_BASE}/api/chat/memory/feedback_by_doc`;
      const payload = hasId
        ? { action }
        : { chroma_doc_id: item?.chroma_doc_id || '', action };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return;
      const data = await res.json();
      const updatedMem = data?.memory;
      if (updatedMem) {
        setRecallModalItems((prev) => {
          if (!Array.isArray(prev)) return prev;
          return prev.map((entry, idx) =>
            idx === itemIdx
              ? {
                  ...entry,
                  memory_log_id: updatedMem.id ?? entry.memory_log_id,
                  status: updatedMem.status ?? entry.status,
                  is_liked: updatedMem.is_liked ?? entry.is_liked,
                }
              : entry
          );
        });
      }
    } catch (e) {
      console.error('Failed to update recalled memory feedback:', e);
    } finally {
      setRecallBusyKey(null);
    }
  }, []);

  // 图像输入与画廊模态状态
  const [internalSelectedImages, setInternalSelectedImages] = React.useState([]);
  const selectedImages = propSelectedImages !== undefined ? propSelectedImages : internalSelectedImages;
  const setSelectedImages = propSetSelectedImages !== undefined ? propSetSelectedImages : setInternalSelectedImages;
  const [previewImageModal, setPreviewImageModal] = React.useState(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [visionToast, setVisionToast] = React.useState(null);
  const visionToastTimeoutRef = React.useRef(null);
  const chatFileInputRef = React.useRef(null);
  const sessionDropdownRef = React.useRef(null);
  const {
    chatHistoryRef,
    showScrollBottom,
    handleChatScroll,
    scrollNowToBottom,
  } = useStickyChatScroll({
    activeSessionId,
    scrollToBottomSignal,
    messages,
    isStreaming,
    chatEndRef,
  });

  const showVisionWarningToast = (msg = "当前模型不支持识图，请先在右上角切换至支持视觉的模型") => {
    if (visionToastTimeoutRef.current) clearTimeout(visionToastTimeoutRef.current);
    setVisionToast(msg);
    visionToastTimeoutRef.current = setTimeout(() => {
      setVisionToast(null);
    }, 3000);
  };

  const compressImage = (file, maxDimension = 1536, quality = 0.85) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target.result;
        if (typeof window === 'undefined' || typeof Image === 'undefined') {
          return resolve(dataUrl);
        }
        const testCanvas = document.createElement('canvas');
        if (!testCanvas.getContext || !testCanvas.getContext('2d')) {
          return resolve(dataUrl);
        }
        const img = new Image();
        img.onload = () => {
          try {
            let width = img.width;
            let height = img.height;
            if (!width || !height) return resolve(dataUrl);
            if (width > maxDimension || height > maxDimension) {
              if (width > height) {
                height = Math.round((height * maxDimension) / width);
                width = maxDimension;
              } else {
                width = Math.round((width * maxDimension) / height);
                height = maxDimension;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(dataUrl);
            ctx.drawImage(img, 0, 0, width, height);
            const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            resolve(canvas.toDataURL(mime, quality));
          } catch (err) {
            resolve(dataUrl);
          }
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const addFilesAsImages = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const allValid = Array.from(fileList).filter(f => f.type && f.type.startsWith('image/'));
    if (allValid.length === 0) return;

    const remainingSlots = 4 - selectedImages.length;
    if (remainingSlots <= 0) return;
    const filesToProcess = allValid.slice(0, remainingSlots);

    const processedItems = await Promise.all(
      filesToProcess.map(async (file) => {
        try {
          const compressedDataUrl = await compressImage(file, 1536, 0.85);
          if (compressedDataUrl) {
            return {
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              name: file.name || 'image.png',
              dataUrl: compressedDataUrl,
              size: file.size
            };
          }
        } catch (err) {
          console.error('Failed to compress image:', err);
        }
        return null;
      })
    );

    const validNewItems = processedItems.filter(Boolean);
    if (validNewItems.length > 0) {
      setSelectedImages(curr => {
        const available = 4 - curr.length;
        if (available <= 0) return curr;
        return [...curr, ...validNewItems.slice(0, available)];
      });
    }
  };

  const handleImageSelect = (e) => {
    if (e.target.files) {
      addFilesAsImages(e.target.files);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (id) => {
    setSelectedImages(prev => prev.filter(img => img.id !== id));
  };

  const handlePaste = (e) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    let files = [];
    if (clipboardData.files && clipboardData.files.length > 0) {
      files = Array.from(clipboardData.files).filter(f => f.type && f.type.startsWith('image/'));
    }

    if (files.length === 0 && clipboardData.items && clipboardData.items.length > 0) {
      for (const item of clipboardData.items) {
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
    }

    if (files.length > 0) {
      e.preventDefault();
      if (!supportsVision) {
        showVisionWarningToast();
        return;
      }
      addFilesAsImages(files);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    if (e.currentTarget && e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer && e.dataTransfer.files) {
      const files = Array.from(e.dataTransfer.files).filter(f => f.type && f.type.startsWith('image/'));
      if (files.length > 0) {
        if (!supportsVision) {
          showVisionWarningToast();
          return;
        }
        addFilesAsImages(files);
      }
    }
  };

  const handleSend = () => {
    if ((!inputText.trim() && selectedImages.length === 0) || isStreaming) return;
    if (sendMessage) {
      sendMessage({
        text: inputText.trim(),
        images: selectedImages.map(img => img.dataUrl)
      });
      setSelectedImages([]);
      if (setInputText) {
        setInputText('');
      }
    }
  };

  const onInputKeyDown = (e) => {
    if (showCommandList) {
      if (handleKeyDown) handleKeyDown(e);
    } else {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      } else if (handleKeyDown) {
        handleKeyDown(e);
      }
    }
  };


  const pendingMission = React.useMemo(() => {
    if (!messages || messages.length === 0) return null;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg.role !== 'assistant') return null;

    let blocks = [];
    if (Array.isArray(lastMsg.blocks)) {
      blocks = parseAndMergeBlocks(lastMsg.blocks);
    } else if (lastMsg.content) {
      blocks = parseAndMergeBlocks(lastMsg.content);
    }

    const missionBlock = blocks.find(b => b.type === 'mission_proposal');
    return missionBlock ? missionBlock.data : null;
  }, [messages]);

  const handleApprovalSubmit = async (action) => {
    if (!pendingApproval) return;

    try {
      const res = await fetch(`${API_BASE}/api/chat/approve_tool`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approval_id: pendingApproval.approval_id,
          action: action
        })
      });
      if (!res.ok) console.error("Failed to submit approval");
    } catch (e) {
      console.error(e);
    }
    setPendingApproval(null);
  };

  const [baseSystemTokens, setBaseSystemTokens] = React.useState(0);
  const [dynamicTokens, setDynamicTokens] = React.useState(0);
  const [decayStates, setDecayStates] = React.useState({});

  // 获取当前激活模型的 max_context_tokens 与 supports_vision
  const activeModelConfig = models?.find(m => m.name === activeModel) || models?.find(m => m.is_active === 1);
  const maxTokens = activeModelConfig?.max_context_tokens || 8192;
  const supportsVision = activeModelConfig ? (activeModelConfig.supports_vision !== 0) : true;
  const activeReasoningEffort = (activeModelConfig?.reasoning_effort || 'auto').toLowerCase();
  const activeEffortOption = REASONING_EFFORT_OPTIONS.find(o => o.value === activeReasoningEffort) || REASONING_EFFORT_OPTIONS[0];

  const activePersonaType = personaType || localStorage.getItem('persona_type') || 'simplified';
  const activeAtmosphereMode = atmosphereMode || localStorage.getItem('atmosphere_mode') || 'daily';

  // 请求后端获取 hidden system context tokens
  const fetchSystemTokens = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/system_context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: activeSessionId || null,
          messages: messages,
          persona_type: activePersonaType,
          atmosphere_mode: activeAtmosphereMode,
          current_file_path: selectedFilePath || '',
          cursor_line: cursorLine || 0,
          selection_start_line: selectionStartLine || 0,
          selection_end_line: selectionEndLine || 0,
          selected_text: selectedText || '',
          custom_max_tokens: maxTokens
        })
      });
      if (res.ok) {
        const data = await res.json();
        setBaseSystemTokens(data.baseSystemTokens || 0);
        setBaseSystemPromptContent(data.system_prompt || '');
      }
    } catch (e) {
      console.error('Failed to fetch system tokens:', e);
    }
  };

  React.useEffect(() => {
    // 我们在会话改变、新消息发出后、流式生成完成时，以及切换模型、思考强度、人设或氛围模式时，静默刷新底层 Token 占用和预设预览
    fetchSystemTokens();
  }, [messages.length, isStreaming, activeSessionId, selectedFilePath, cursorLine, selectionStartLine, selectionEndLine, selectedText, activeModel, activeReasoningEffort, maxTokens, activePersonaType, activeAtmosphereMode]);

  // 计算前端动态 tokens
  React.useEffect(() => {
    try {
      let count = encode(inputText).length;

      // 简单近似计算：累加当前会话内的文本长度
      const recentMsgs = messages.slice(-20);
      for (const msg of recentMsgs) {
        if (typeof msg.content === 'string') {
          count += encode(msg.content).length;
        } else if (Array.isArray(msg.blocks)) {
          const txt = msg.blocks.filter(b => b.type === 'text').map(b => b.text).join('\n');
          count += encode(txt).length;
        }
      }
      setDynamicTokens(count);
    } catch (e) {
      console.error('Token count error:', e);
    }
  }, [inputText, messages]);

  const totalTokens = baseSystemTokens + dynamicTokens;
  const tokenRatio = Math.min(totalTokens / maxTokens, 1);
  // 颜色：安全为次要文本色，>70% 为粉色，>90% 为红色
  const tokenColor = tokenRatio > 0.9 ? 'var(--text-error, #f87171)' : tokenRatio > 0.7 ? 'var(--accent-pink)' : 'var(--text-secondary)';
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - tokenRatio * circumference;

  // 监听输入文本内容，根据行数自适应高度，未满高度时不显示滚动条
  React.useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      const scrollHeight = inputRef.current.scrollHeight;
      inputRef.current.style.height = `${Math.min(150, scrollHeight)}px`;
      if (scrollHeight > 150) {
        inputRef.current.style.overflowY = 'auto';
      } else {
        inputRef.current.style.overflowY = 'hidden';
      }
    }
  }, [inputText, inputRef]);

  // 自定义 Markdown 渲染组件
  const MarkdownComponents = {
    // 覆盖斜体渲染，保持粉色动作文本效果
    em: ({ node, ...props }) => <span className="action-text" {...props} />,
    // 覆盖代码块渲染，支持语法高亮
    code({ node, inline, className, children, ...props }) {
      const match = /language-(\w+)/.exec(className || '');
      const syntaxStyle = theme === 'light' ? prism : vscDarkPlus;
      return !inline && match ? (
        <SyntaxHighlighter
          style={syntaxStyle}
          language={match[1]}
          PreTag="div"
          customStyle={{ borderRadius: '6px', margin: '1em 0', maxWidth: '100%', overflowX: 'auto' }}
          {...props}
        >
          {String(children).replace(/\n$/, '')}
        </SyntaxHighlighter>
      ) : (
        <code className={className} style={{ background: 'var(--bg-tertiary)', padding: '2px 6px', borderRadius: '4px', color: 'var(--text-primary)', fontFamily: 'Consolas, Monaco, monospace', fontSize: '0.9em', wordBreak: 'break-word', overflowWrap: 'break-word' }} {...props}>
          {children}
        </code>
      );
    },
    // 覆盖表格渲染，增加自适应横向平滑滚动容器与雅致表格样式
    table: ({ node, ...props }) => (
      <div className="table-responsive-wrapper">
        <table className="markdown-table" {...props} />
      </div>
    )
  };

  const renderNormalizedBlocks = (blocks, { isUser = false } = {}) => {
    const activeRemarkPlugins = isUser ? userRemarkPlugins : remarkPlugins;
    return groupConsecutiveMemoryTools(blocks).map((block, idx) => {
      if (block.type === 'thinking') {
        return <ThinkingBlock key={`thought_${idx}`} block={block} idx={idx} />;
      } else if (block.type === 'tool') {
        return <ToolBlock key={`tool_${idx}`} block={block} idx={idx} />;
      } else if (block.type === 'retry') {
        return <RetryBlock key={`retry_${idx}`} block={block} idx={idx} />;
      } else if (block.type === 'text') {
        return <div key={`text_${idx}`} className="text-block"><ReactMarkdown remarkPlugins={activeRemarkPlugins} rehypePlugins={rehypePlugins} components={MarkdownComponents}>{block.text}</ReactMarkdown></div>;
      } else if (block.type === 'quiz') {
        return <QuizBlock
          key={`quiz_${idx}`}
          data={block.data}
          onQuizSubmit={(result) => {
            if (sendMessage) {
              const escapeQuotes = (str) => (str || '').replace(/"/g, '&quot;');
              const ldrAttr = block.data?.ldr_id ? ` ldr_id="${block.data.ldr_id}"` : '';
              const msg = `我选了：${result.selectedOption}\n<submit_quiz_result is_correct="${result.isCorrect}" selected="${escapeQuotes(result.selectedOption)}"${ldrAttr} />`;
              sendMessage(msg);
            }
          }}
        />;
      } else if (block.type === 'explainer') {
        return <ExplainerBlock key={`exp_${idx}`} block={block} idx={idx} markdownComponents={MarkdownComponents} />;
      } else if (block.type === 'glossary') {
        return <GlossaryBlock key={`glos_${idx}`} block={block} idx={idx} />;
      } else if (block.type === 'lesson_summary_draft') {
        return <LessonSummaryDraftBlock key={`sumdraft_${idx}`} block={block} markdownComponents={MarkdownComponents} />;
      } else if (block.type === 'finalize_mission') {
        return <MissionFinalizedCard key={`fin_${idx}`} data={block.data} />;
      }
      return null;
    });
  };

  return (
    <section className="ide-panel center-panel">
      <div className="panel-header">
        {/* 当前会话标题 */}
        <span style={{ fontWeight: 600, fontSize: '13px', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {(sessions?.find(s => s.id === activeSessionId)?.title || 'Mei Wenfeng').slice(0, 20)}
        </span>

        {/* 历史对话(时钟) + 新建对话(圆圈加号) 图标按钮 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px', marginLeft: '6px' }}>

          {/* 历史对话 - 时钟图标 */}
          <div ref={sessionDropdownRef} style={{ position: 'relative' }}>
            <button
              className={`cc-icon-btn ${showSessionList ? 'active' : ''}`}
              onClick={() => setShowSessionList?.(v => !v)}
              title="历史对话"
              style={{ width: '24px', height: '24px' }}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
                <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8zm8-3.5a.75.75 0 0 1 .75.75v3h1.5a.75.75 0 0 1 0 1.5H8a.75.75 0 0 1-.75-.75v-3.75A.75.75 0 0 1 8 4.5z" />
              </svg>
            </button>
            {showSessionList && (
              <SessionListPopover
                sessions={sessions}
                activeSessionId={activeSessionId}
                onSwitchSession={onSwitchSession}
                onDeleteSession={onDeleteSession}
                onClose={() => setShowSessionList?.(false)}
                anchorRef={sessionDropdownRef}
              />
            )}
          </div>

          {/* 新建对话 - 圆圈加号图标 */}
          <button
            className="cc-icon-btn"
            onClick={onNewSession}
            title="新建对话"
            style={{ width: '24px', height: '24px' }}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
              <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm0 1.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zm.75 2.25h-1.5v2.5h-2.5v1.5h2.5v2.5h1.5v-2.5h2.5v-1.5h-2.5v-2.5z" />
            </svg>
          </button>

        </div>

        <span style={{ flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            className="cc-icon-btn"
            onClick={() => {
              fetchSystemTokens();
              setShowSystemPromptModal(true);
            }}
            title="查看实时组装报文视窗 (Assembled Context Payload)"
            style={{ width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-color)', borderRadius: '50%', background: 'var(--bg-secondary)' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
              <polyline points="10 9 9 9 8 9"></polyline>
            </svg>
          </button>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 'normal' }}>
            {activeModel}
          </span>
        </div>
      </div>

      <div className="chat-history" ref={chatHistoryRef} onScroll={handleChatScroll}>
        {messages.map((msg, index) => {
          if (msg.role === 'system_info') {
            if (msg.type === 'decay_prompt') {
              const state = decayStates[index] || 'prompt'; // 'prompt', 'loading', 'done', 'hidden'
              if (state === 'hidden') return null;

              return (
                <div key={index} className="system-info-msg" style={{ alignSelf: 'center', backgroundColor: 'var(--bg-tertiary)', border: '1px solid var(--accent-pink)', borderRadius: '6px', padding: '10px 14px', fontSize: '12px', color: 'var(--text-primary)', margin: '12px 0', maxWidth: '90%', textAlign: 'center', boxShadow: '0 2px 8px rgba(244, 114, 182, 0.15)' }}>
                  {state === 'prompt' && (
                    <>
                      <div style={{ marginBottom: '10px', fontWeight: 'bold' }}>💡 {msg.content}</div>
                      <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                        <button onClick={async () => {
                          setDecayStates(prev => ({ ...prev, [index]: 'loading' }));
                          try {
                            const res = await fetch(`${API_BASE}/api/chat/force_decay`, { method: 'POST' });
                            if (res.ok) setDecayStates(prev => ({ ...prev, [index]: 'done' }));
                            else setDecayStates(prev => ({ ...prev, [index]: 'prompt' }));
                          } catch (e) {
                            setDecayStates(prev => ({ ...prev, [index]: 'prompt' }));
                          }
                        }} style={{ padding: '6px 14px', background: 'var(--accent-pink)', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>立即整理</button>
                        <button onClick={() => {
                          setDecayStates(prev => ({ ...prev, [index]: 'hidden' }));
                        }} style={{ padding: '6px 14px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-color)', borderRadius: '4px', cursor: 'pointer' }}>暂不整理</button>
                      </div>
                    </>
                  )}
                  {state === 'loading' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: 'var(--accent-pink)', fontWeight: 'bold' }}>
                      <svg style={{ animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite' }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                      导师正在整理学习档案当中，请稍后...
                    </div>
                  )}
                  {state === 'done' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: '#10b981', fontWeight: 'bold' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                      档案整理完毕，记忆已同步。
                    </div>
                  )}
                </div>
              );
            }

            if (msg.type === 'summarize_progress') {
              return (
                <div key={index} className="system-info-msg" style={{ alignSelf: 'center', backgroundColor: 'var(--bg-tertiary)', border: '1px solid var(--accent-pink)', borderRadius: '6px', padding: '10px 14px', fontSize: '12px', color: 'var(--text-primary)', margin: '12px 0', maxWidth: '90%', textAlign: 'center', boxShadow: '0 2px 8px rgba(244, 114, 182, 0.15)' }}>
                  {msg.state === 'loading' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: 'var(--accent-pink)', fontWeight: 'bold' }}>
                      <svg style={{ animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite' }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                      正在调用艾宾浩斯遗忘曲线算法进行后台压缩，请稍候...
                    </div>
                  )}
                  {msg.state === 'done' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: '#10b981', fontWeight: 'bold' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                      记忆压缩已完成！新记忆已归档入库。
                      {msg.stats && <span style={{ fontSize: '11px', marginLeft: '6px', opacity: 0.8 }}>(新增: {msg.stats.inserted}, 更新: {msg.stats.updated})</span>}
                    </div>
                  )}
                  {msg.state === 'error' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: 'var(--danger)', fontWeight: 'bold' }}>
                      压缩失败: {msg.error}
                    </div>
                  )}
                </div>
              );
            }

            if (msg.type === 'persona_update_progress' || msg.type === 'system_action') {
              const safeText = (val) => {
                if (typeof val === 'string') return val;
                if (val && typeof val === 'object') return val.text || val.content || val.message || '';
                return '';
              };
              const displayLoading = safeText(msg.content) || safeText(msg.text) || '导师正在提炼并更新角色设定卡，请稍候...';
              const displayDone = safeText(msg.content) || safeText(msg.text) || '角色设定卡提炼完毕，人设已同步。';
              const displayError = safeText(msg.error) || safeText(msg.content) || safeText(msg.text) || '角色设定卡更新失败';

              return (
                <div key={index} className="system-info-msg" style={{
                  alignSelf: 'center',
                  backgroundColor: 'var(--bg-tertiary)',
                  border: '1px solid var(--accent-pink)',
                  borderRadius: '6px',
                  padding: '10px 14px',
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                  margin: '12px 0',
                  maxWidth: '90%',
                  textAlign: 'center',
                  boxShadow: '0 2px 8px rgba(244, 114, 182, 0.15)'
                }}>
                  {msg.state === 'loading' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: 'var(--accent-pink)', fontWeight: 'bold' }}>
                      <svg style={{ animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite' }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                      {displayLoading}
                    </div>
                  )}
                  {msg.state === 'done' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: '#10b981', fontWeight: 'bold' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                      {displayDone}
                    </div>
                  )}
                  {msg.state === 'error' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center', color: 'var(--danger)', fontWeight: 'bold' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                      {displayError}
                    </div>
                  )}
                </div>
              );
            }

            if (msg.type === 'markdown_doc') {
              return (
                <div key={index} className="system-info-msg markdown-doc-msg" style={{
                  alignSelf: 'stretch',
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--accent-pink)',
                  borderRadius: '6px',
                  padding: '16px',
                  margin: '12px 0',
                  boxShadow: '0 2px 8px rgba(244, 114, 182, 0.15)',
                  position: 'relative'
                }}>
                  <div style={{ position: 'absolute', top: '-10px', left: '16px', background: 'var(--accent-pink)', color: 'white', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold' }}>
                    📖 本地知识档案
                  </div>
                  <div style={{ marginBottom: '8px', fontSize: '12px', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px' }}>
                    文件路径：{msg.path}
                  </div>
                  {renderNormalizedBlocks(parseAndMergeBlocks(msg.content))}
                </div>
              );
            }

            if (msg.type === 'plan_suggestion') {
              return (
                <div key={index} className="system-info-msg plan-suggestion-card">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0, color: '#0284c7' }}>
                    <path d="M2 2.5A1.5 1.5 0 0 1 3.5 1h9A1.5 1.5 0 0 1 14 2.5v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 13.5v-11zM4.5 4a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1h-7zm0 3a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1h-7zm0 3a.5.5 0 0 0 0 1h4.5a.5.5 0 0 0 0-1H4.5z" />
                  </svg>
                  <span style={{ flex: 1, textAlign: 'left' }}>{msg.content}</span>
                  <button
                    type="button"
                    className="plan-suggestion-btn"
                    onClick={() => {
                      if (onTriggerPlan) onTriggerPlan();
                      else if (executeSlashCommand) executeSlashCommand('/plan');
                    }}
                  >
                    一键用 /plan 拆解大纲
                  </button>
                </div>
              );
            }

            if (msg.type === 'atmosphere_suggestion') {
              return (
                <div key={index} className="system-info-msg" style={{
                  alignSelf: 'center',
                  backgroundColor: 'var(--bg-tertiary)',
                  border: '1px solid var(--accent-pink)',
                  borderRadius: '6px',
                  padding: '8px 14px',
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                  margin: '8px 0',
                  maxWidth: '90%',
                  textAlign: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  boxShadow: '0 2px 8px rgba(244, 114, 182, 0.15)'
                }}>
                  <span>💡 {msg.content}</span>
                  <button
                    onClick={() => {
                      if (onSwitchAtmosphere) onSwitchAtmosphere('study');
                    }}
                    style={{
                      padding: '3px 10px',
                      background: 'var(--accent-pink)',
                      color: 'white',
                      border: 'none',
                      borderRadius: '12px',
                      cursor: 'pointer',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      flexShrink: 0
                    }}
                  >
                    一键切换为研学
                  </button>
                </div>
              );
            }

            if (msg.type === 'memory_recall' || (Array.isArray(msg.recalledItems) && msg.recalledItems.length > 0)) {
              const items = Array.isArray(msg.recalledItems) ? msg.recalledItems : [];
              return (
                <button
                  key={index}
                  type="button"
                  className="system-info-msg memory-recall-bubble"
                  onClick={() => setRecallModalItems(items.map((it) => ({ ...it })))}
                  title="点击查看本次召回的记忆与讲义明细，可对单条记忆点赞或撤回"
                >
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="7" cy="7" r="4.8" />
                    <path d="M10.7 10.7L14 14" />
                  </svg>
                  <span className="memory-recall-text">
                    {typeof msg.content === 'string' ? msg.content : '成功检索并加载相关上下文'}
                  </span>
                  <span className="memory-recall-cta">查看召回明细</span>
                </button>
              );
            }

            return (
              <div
                key={index}
                className="system-info-msg"
                style={{
                  alignSelf: 'center',
                  backgroundColor: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  padding: '6px 14px',
                  fontSize: '11px',
                  color: 'var(--text-secondary)',
                  margin: '8px 0',
                  maxWidth: '90%',
                  textAlign: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {msg.icon === 'books' && (
                  <svg style={{ animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite', color: 'var(--accent-pink)' }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                )}
                {msg.icon === 'check' && (
                  <svg style={{ color: '#10b981' }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                )}
                {msg.icon === 'draft' && (
                  <svg style={{ color: '#f59e0b' }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                )}
                {typeof msg.content === 'string' ? msg.content : (typeof msg.text === 'string' ? msg.text : (msg.content?.text || msg.text?.text || ''))}
              </div>
            );
          }

          const isUser = msg.role === 'user';
          let extractedSystemHint = null;
          let blocks = msg.blocks || [{ type: 'text', text: msg.content || '' }];

          if (!isUser) {
            const firstBlock = blocks[0];
            if (firstBlock && firstBlock.type === 'text' && typeof firstBlock.text === 'string' && firstBlock.text.startsWith('[系统提示]')) {
              const parts = firstBlock.text.split('\n\n');
              if (parts.length > 1) {
                extractedSystemHint = parts[0].replace(/^\[系统提示\]\s*/, '').trim();
                const remaining = parts.slice(1).join('\n\n').trim();
                blocks = [{ ...firstBlock, text: remaining }, ...blocks.slice(1)];
              }
            } else if (typeof msg.content === 'string' && msg.content.startsWith('[系统提示]')) {
              const parts = msg.content.split('\n\n');
              if (parts.length > 1) {
                extractedSystemHint = parts[0].replace(/^\[系统提示\]\s*/, '').trim();
                const remaining = parts.slice(1).join('\n\n').trim();
                blocks = [{ type: 'text', text: remaining }];
              }
            }
          }

          const mergedBlocks = parseAndMergeBlocks(blocks, msg.streaming, { rawUserMessage: isUser });

          const handleStartEdit = () => {
            setEditingIndex(index);
            setEditContent(msg.content);
            setIsEditing(true);
          };

          const handleCancelEdit = () => {
            setIsEditing(false);
            setEditingIndex(null);
            setEditContent('');
          };

          const handleConfirmEdit = () => {
            if (isUser && onEditAndResend && editContent.trim()) {
              onEditAndResend(index, editContent.trim());
            } else if (!isUser && onEditAiMessage && editContent.trim()) {
              onEditAiMessage(index, editContent.trim());
            }
            handleCancelEdit();
          };

          return (
            <React.Fragment key={index}>
              {extractedSystemHint && (
                <div
                  className="system-info-msg"
                  style={{
                    alignSelf: 'center',
                    backgroundColor: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    margin: '8px 0',
                    maxWidth: '90%',
                    textAlign: 'center',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <svg style={{ color: '#10b981' }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                  {extractedSystemHint}
                </div>
              )}
              <div className={`message-item ${isUser ? 'user-msg' : 'assistant-msg'}`}>

              {/* Header Row: Avatar + Name + Edit Button */}
              <div className="message-header">
                {isUser ? (
                  <>
                    <div className="sender-group">
                      {msg.timestamp && <span className="message-timestamp">{typeof msg.timestamp === 'string' && msg.timestamp.length > 16 ? msg.timestamp.substring(0, 16).replace('T', ' ') : msg.timestamp}</span>}
                      <span className="sender-name">你</span>
                    </div>
                    <div
                      className="avatar"
                      onClick={() => { setCropTarget('user'); fileInputRef.current?.click(); }}
                      title="点击更换头像"
                      style={{ cursor: 'pointer' }}
                    >
                      {userAvatar && userAvatar !== 'default_student' ? (
                        <img src={userAvatar} alt="用户头像" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                      ) : (
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: '65%', height: '65%', color: 'var(--text-primary)' }}>
                          <circle cx="12" cy="6" r="3" />
                          <path d="M12 13c-2.5-1.5-6.5-1.5-9 0v6.5c2.5-1.5 6.5-1.5 9 0" />
                          <path d="M12 13c2.5-1.5 6.5-1.5 9 0v6.5c-2.5-1.5-6.5-1.5-9 0" />
                          <line x1="12" y1="13" x2="12" y2="19.5" />
                        </svg>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className="avatar"
                      onClick={() => { setCropTarget('assistant'); fileInputRef.current?.click(); }}
                      title="点击更换导师头像"
                      style={{ cursor: 'pointer' }}
                    >
                      {assistantAvatar && assistantAvatar !== 'default_tutor' ? (
                        <img src={assistantAvatar} alt="导师头像" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                      ) : (
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: '65%', height: '65%', color: 'var(--accent-pink)' }}>
                          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                          <path d="M6 12v5c3 3 9 3 12 0v-5" />
                        </svg>
                      )}
                    </div>
                    <div className="sender-group">
                      <span className="sender-name">媚吻锋</span>
                      {msg.timestamp && <span className="message-timestamp">{typeof msg.timestamp === 'string' && msg.timestamp.length > 16 ? msg.timestamp.substring(0, 16).replace('T', ' ') : msg.timestamp}</span>}
                    </div>
                  </>
                )}
              </div>

              {/* Message Bubble */}
              {isEditing && editingIndex === index ? (
                <div className="message-bubble editing">
                  <textarea
                    className="edit-textarea"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    rows={10}
                    autoFocus
                  />
                  <div className="edit-actions">
                    <button className="edit-confirm-btn" onClick={handleConfirmEdit}>
                      {isUser ? '重新发送' : '保存修改'}
                    </button>
                    <button className="edit-cancel-btn" onClick={handleCancelEdit}>取消</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className={`message-bubble${!isUser && msg.is_rolled_back ? ' rolled-back' : ''}`}>
                    {msg.images && Array.isArray(msg.images) && msg.images.length > 0 && (
                      <div className="chat-bubble-images">
                        {msg.images.map((imgUrl, imgIdx) => (
                          <div
                            key={imgIdx}
                            className="chat-bubble-img-wrapper"
                            onClick={() => setPreviewImageModal(imgUrl)}
                            title="点击放大查看图片"
                          >
                            <img src={imgUrl} alt={`Attached ${imgIdx}`} className="chat-bubble-img" />
                          </div>
                        ))}
                      </div>
                    )}
                    {blocks && blocks.length > 0 ? (
                      renderNormalizedBlocks(mergedBlocks.filter(b => b.type !== 'retry'), { isUser })
                    ) : (
                      <div className="message-content">
                        {renderNormalizedBlocks(mergedBlocks, { isUser })}
                      </div>
                    )}
                    {(isStreaming && msg.streaming && !pendingApproval) && <span className="typing-cursor" />}
                    {isUser ? (
                      <button className="edit-msg-btn" onClick={handleStartEdit} title="编辑并重发">
                        <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
                          <path d="M11.5 1a.5.5 0 0 1 .354.146l2 2A.5.5 0 0 1 14 3.5v.793L4.5 13.793 1 15l1.207-3.5L11.5 1zm-1.207 2.5L8.5 1.707 2 8.207V9.5h1.293L11.5 1.5zm1.914 0l.793-.793-1.207-1.207-.793.793 1.207 1.207z" />
                        </svg>
                      </button>
                    ) : (
                      <button className="edit-msg-btn" onClick={handleStartEdit} title="查看并编辑原始流">
                        <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
                          <path d="M11.5 1a.5.5 0 0 1 .354.146l2 2A.5.5 0 0 1 14 3.5v.793L4.5 13.793 1 15l1.207-3.5L11.5 1zm-1.207 2.5L8.5 1.707 2 8.207V9.5h1.293L11.5 1.5zm1.914 0l.793-.793-1.207-1.207-.793.793 1.207 1.207z" />
                        </svg>
                      </button>
                    )}
                  </div>
                  {!isUser && !msg.streaming && msg.turn_id && (
                    <div className="message-feedback-bar">
                      <button
                        type="button"
                        className={`msg-feedback-btn${msg.is_liked ? ' liked' : ''}`}
                        aria-label="点赞认可"
                        aria-pressed={Boolean(msg.is_liked)}
                        title={msg.is_liked ? '已认可该回复（点击取消收藏）' : '点赞认可（标记为有价值回复）'}
                        onClick={() => onTurnFeedback && onTurnFeedback(msg.turn_id, 'like')}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill={msg.is_liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M7 10v12" />
                          <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className={`msg-feedback-btn${msg.is_rolled_back ? ' rolled-back' : ''}`}
                        aria-label={msg.is_rolled_back ? '取消撤回并恢复' : '撤回本轮影响'}
                        aria-pressed={Boolean(msg.is_rolled_back)}
                        title={msg.is_rolled_back ? '已撤回本轮副作用（再次点击恢复）' : '撤回本轮影响（记忆、术语、教案与状态，可再次点击恢复）'}
                        onClick={() => onTurnFeedback && onTurnFeedback(msg.turn_id, 'toggle_rollback')}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill={msg.is_rolled_back ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M17 14V2" />
                          <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
                        </svg>
                      </button>
                      {Boolean(msg.is_rolled_back) && (
                        <span className="msg-rolled-back-badge">已撤回本轮副作用（再次点击可恢复）</span>
                      )}
                    </div>
                  )}
                  {msg.blocks && msg.blocks.some(b => b.type === 'retry') && (
                    <div style={{ marginTop: '8px' }}>
                      {renderNormalizedBlocks(parseAndMergeBlocks(msg.blocks).filter(b => b.type === 'retry'))}
                    </div>
                  )}
                </>
              )}

            </div>
          </React.Fragment>
        );
        })}
        <div ref={chatEndRef} />
      </div>

      {/* 对话输入框 - Claude Code 风格双行卡片 */}
      <div className="input-area" style={{ position: 'relative' }}>
        {showScrollBottom && !showCommandList && !pendingApproval && !pendingMission && !pendingAtmospherePrompt && (
          <button
            type="button"
            className={`scroll-to-bottom-btn ${isStreaming ? 'streaming' : ''}`}
            aria-label="回到底部"
            title={isStreaming ? '正在生成 · 回到底部' : '回到底部'}
            onClick={scrollNowToBottom}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8 12.293l4.146-4.147a.5.5 0 0 1 .708.708l-5 5a.5.5 0 0 1-.708 0l-5-5a.5.5 0 1 1 .708-.708L8 12.293zm0-9a.5.5 0 0 1 .5.5v8.293a.5.5 0 0 1-1 0V3.793a.5.5 0 0 1 .5-.5z" />
            </svg>
          </button>
        )}
        {/* 自动补全浮窗 - 现代两列栅格左对齐 */}
        {showCommandList && (
          <div
            className="command-list-popover"
            style={{
              position: 'absolute',
              bottom: '100%',
              marginBottom: '8px',
              left: '24px',
              maxWidth: '640px',
              width: 'calc(100% - 48px)',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              zIndex: 9999,
              boxShadow: 'var(--shadow-lg)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                padding: '8px 14px',
                fontSize: '11px',
                color: 'var(--text-secondary)',
                borderBottom: '1px solid var(--border-color)',
                fontWeight: 'bold',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <span>⚡ Quick Commands</span>
              <span style={{ fontSize: '10px', opacity: 0.7 }}>↑↓ 切换，Enter 选中</span>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: '4px 0', maxHeight: '320px', overflowY: 'auto' }}>
              {filteredCommands.map((item, idx) => (
                <li
                  key={item.cmd}
                  ref={idx === activeCommandIndex ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
                  onClick={() => selectCommand(item)}
                  className={`command-item ${idx === activeCommandIndex ? 'active' : ''}`}
                  style={{
                    padding: '9px 14px',
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'grid',
                    gridTemplateColumns: '160px 1fr',
                    gap: '12px',
                    alignItems: 'center',
                    backgroundColor: idx === activeCommandIndex ? 'rgba(244, 114, 182, 0.15)' : 'transparent',
                    color: idx === activeCommandIndex ? 'var(--accent-pink)' : 'var(--text-primary)',
                    borderLeft: idx === activeCommandIndex ? '3px solid var(--accent-pink)' : '3px solid transparent',
                    transition: 'background-color 0.15s ease'
                  }}
                >
                  <span style={{ fontWeight: '600', fontFamily: 'monospace' }}>{item.cmd}</span>
                  <span style={{
                    fontSize: '12px',
                    color: idx === activeCommandIndex ? 'var(--text-primary)' : 'var(--text-secondary)',
                    textAlign: 'left',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {item.desc}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 整体输入区容器：确保卡片浮在 Tracking 栏和输入框的上方 */}
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
          {/* 瞬态拦截审批卡片 */}
          <BashApprovalCard
            pendingApproval={pendingApproval}
            onApprove={() => handleApprovalSubmit('approve')}
            onReject={() => handleApprovalSubmit('reject')}
          />

          <MissionProposalCard
            proposalData={pendingMission}
            onConfirm={(data) => {
              const escapeQuotes = (str) => (str || '').replace(/"/g, '&quot;');
              const courseAttr = data.course_id ? ` course_id="${escapeQuotes(data.course_id)}"` : '';
              const msg = `我已确定学习目标<finalize_mission goal="${escapeQuotes(data.goal)}" time="${escapeQuotes(data.time)}" constraints="${escapeQuotes(data.constraints)}" skill="${escapeQuotes(data.skill)}"${courseAttr} />`;
              if (sendMessage) sendMessage(msg);
            }}
            onReject={(feedback, data) => {
              const msg = `对这个目标草案不太满意：${feedback}`;
              if (sendMessage) sendMessage(msg);
            }}
          />

          {pendingAtmospherePrompt && (
            <div className="atmosphere-confirm-card" role="dialog" aria-label="教学指令氛围切换确认">
              <div className="atmosphere-confirm-header">
                <div className="atmosphere-confirm-title-wrap">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                  </svg>
                  <span className="atmosphere-confirm-title">进入教学模式前确认</span>
                </div>
                <span className="atmosphere-confirm-cmd">{pendingAtmospherePrompt.cmdToken}</span>
              </div>
              <p className="atmosphere-confirm-desc">
                当前处于【生活模式】，建议先切换为【研学模式】以启用高校水准精确推导，再执行本次回复。
              </p>
              <div className="atmosphere-confirm-actions">
                <button
                  type="button"
                  className="atmosphere-confirm-btn primary"
                  onClick={() => onConfirmAtmospherePrompt && onConfirmAtmospherePrompt('study')}
                >
                  切换为研学并执行
                </button>
                <button
                  type="button"
                  className="atmosphere-confirm-btn secondary"
                  onClick={() => onConfirmAtmospherePrompt && onConfirmAtmospherePrompt('daily')}
                >
                  保持生活继续
                </button>
                <button
                  type="button"
                  className="atmosphere-confirm-btn cancel"
                  onClick={() => onCancelAtmospherePrompt && onCancelAtmospherePrompt()}
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {/* 显示当前跟踪的激活文件 (给用户的视觉反馈) */}
          {isVsCode && selectedFilePath && (
            <div style={{
              padding: '4px 10px',
              fontSize: '10px',
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-secondary)',
              borderTopLeftRadius: '8px',
              borderTopRightRadius: '8px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}>
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M13.85 4.44l-3.28-3.3a.5.5 0 0 0-.35-.14H2.5a.5.5 0 0 0-.5.5v13a.5.5 0 0 0 .5.5h11a.5.5 0 0 0 .5-.5V4.8a.5.5 0 0 0-.15-.36zM10.5 2.21L12.79 4.5H10.5V2.21zM13 14H3V2h6.5v3a.5.5 0 0 0 .5.5h3v8.5z" /></svg>
              Tracking (@current_file): {selectedFilePath.split('\\').pop().split('/').pop()}
            </div>
          )}

          {/* 视觉不支持轻量警告 Toast */}
          {visionToast && (
            <div
              className="vision-warning-toast"
              style={{
                position: 'absolute',
                bottom: '100%',
                left: '12px',
                right: '12px',
                marginBottom: '8px',
                padding: '8px 12px',
                backgroundColor: 'var(--bg-panel, #252526)',
                border: '1px solid #f59e0b',
                borderRadius: '6px',
                color: '#f59e0b',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                zIndex: 10000
              }}
            >
              <span>⚠️</span>
              <span>{visionToast}</span>
            </div>
          )}

          {/* 跨会话未压缩记忆轻提醒条 (Bug #73，零 Emoji 纯 SVG) */}
          {crossSessionUncompactedCount > 0 && dismissedCompressSessionId !== (activeSessionId || '__new__') && (
            <div className="cross-session-memory-banner" role="status">
              <div className="cross-session-memory-banner-text">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 8v13H3V8" />
                  <path d="M1 3h22v5H1z" />
                  <path d="M10 12h4" />
                </svg>
                <span>
                  上一会话尚有 <strong>{crossSessionUncompactedCount}</strong> 轮对话未压缩归档，建议先沉淀为日记以保持记忆连贯
                </span>
              </div>
              <div className="cross-session-memory-banner-actions">
                <button
                  type="button"
                  className="cross-session-memory-btn primary"
                  disabled={isSummarizingMemory}
                  onClick={() => onSummarizeMemory && onSummarizeMemory()}
                >
                  {isSummarizingMemory ? '正在压缩...' : '立即压缩归档'}
                </button>
                <button
                  type="button"
                  className="cross-session-memory-btn secondary"
                  disabled={isSummarizingMemory}
                  onClick={() => setDismissedCompressSessionId(activeSessionId || '__new__')}
                >
                  暂不压缩
                </button>
              </div>
            </div>
          )}

          {/* 卡片式输入框 */}
          <div
            className={`input-wrapper ${isDragging ? 'drag-active' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            style={{ borderTopLeftRadius: isVsCode && selectedFilePath ? '0' : '8px', borderTopRightRadius: isVsCode && selectedFilePath ? '0' : '8px', position: 'relative' }}
          >
            {isDragging && (
              <div className="drag-drop-overlay">
                <ImageIcon size={28} />
                <span>松开以添加图片</span>
              </div>
            )}

            {/* 待发送图片缩略图横排 */}
            {selectedImages.length > 0 && (
              <div className="input-image-previews">
                {selectedImages.map((img) => (
                  <div key={img.id} className="input-image-chip" title={img.name}>
                    <img src={img.dataUrl} alt={img.name} />
                    <button
                      type="button"
                      className="input-image-chip-remove"
                      onClick={() => handleRemoveImage(img.id)}
                      title="移除图片"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 行1：文字输入区 */}
            <textarea
              ref={inputRef}
              className="chat-input"
              placeholder={selectedImages.length > 0 ? "输入对图片的疑问或直接发送..." : "Chat with tutor..."}
              value={inputText}
              onChange={handleInputChange}
              onKeyDown={onInputKeyDown}
              onPaste={handlePaste}
              rows={1}
            />

            {/* 行2：工具栏 */}
            <div className="input-toolbar">
              {/* 左侧：快捷指令按钮 与 图片上传 */}
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  className="shortcuts-trigger-btn"
                  onClick={() => setShowShortcuts(!showShortcuts)}
                  title="快捷工具"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <line x1="15" y1="8" x2="9" y2="16" />
                  </svg>
                </button>

                {/* 图片上传按钮 */}
                <label
                  className="image-upload-btn"
                  title={
                    !supportsVision
                      ? '当前模型未开启识图能力'
                      : selectedImages.length >= 4
                      ? '最多同时上传 4 张图片'
                      : '上传图片 (支持点击选择、拖拽或截图 Ctrl+V)'
                  }
                  style={{
                    cursor: (!supportsVision || selectedImages.length >= 4) ? 'not-allowed' : 'pointer',
                    opacity: !supportsVision ? 0.35 : selectedImages.length >= 4 ? 0.5 : 1
                  }}
                >
                  <input
                    type="file"
                    ref={chatFileInputRef}
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleImageSelect}
                    disabled={!supportsVision || selectedImages.length >= 4}
                  />
                  <ImageIcon size={18} strokeWidth={1.8} />
                </label>

                {/* 环形 Token 指示器 */}
                <div
                  className="token-ring-indicator"
                  title={`Token 用量: ${totalTokens} / ${maxTokens}\n包含隐藏上下文 (系统设定/RAG/记忆): ${baseSystemTokens}\n当前对话: ${dynamicTokens}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '26px',
                    height: '26px',
                    cursor: 'help'
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 18 18">
                    <circle
                      cx="9" cy="9" r={radius}
                      fill="none"
                      stroke="var(--border-color)"
                      strokeWidth="2.5"
                    />
                    <circle
                      cx="9" cy="9" r={radius}
                      fill="none"
                      stroke={tokenColor}
                      strokeWidth="2.5"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      style={{ transition: 'stroke-dashoffset 0.3s ease, stroke 0.3s ease', transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
                    />
                  </svg>
                </div>

                {showShortcuts && (
                  <div
                    className="shortcuts-popover"
                    style={{
                      position: 'absolute',
                      bottom: '100%',
                      marginBottom: '8px',
                      left: 0,
                      background: 'var(--bg-panel)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      padding: '6px',
                      boxShadow: 'var(--shadow-lg)',
                      zIndex: 9999,
                      width: '380px',
                      maxHeight: '340px',
                      overflowY: 'auto'
                    }}
                  >
                    <div
                      style={{
                        padding: '6px 8px',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        color: 'var(--text-secondary)',
                        borderBottom: '1px solid var(--border-color)',
                        marginBottom: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <span>⚡ 快捷指令菜单</span>
                      <span style={{ fontSize: '10px', opacity: 0.7 }}>点击立即执行</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {COMMANDS.map(item => (
                        <div
                          key={item.cmd}
                          onClick={() => {
                            executeSlashCommand(item.cmd);
                            setShowShortcuts(false);
                          }}
                          style={{
                            padding: '7px 10px',
                            fontSize: '12px',
                            cursor: 'pointer',
                            borderRadius: '6px',
                            transition: 'background 0.15s ease',
                            display: 'grid',
                            gridTemplateColumns: '130px 1fr',
                            gap: '8px',
                            alignItems: 'center'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.background = 'var(--bg-tertiary)'}
                          onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                        >
                          <span style={{ fontWeight: '600', color: 'var(--accent-pink)', fontFamily: 'monospace' }}>{item.cmd}</span>
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' }}>
                            {item.desc}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 右侧：透明无图标模型+思考强度双抽屉级联选择器 + 发送/停止按钮 */}
              <div className="input-toolbar-right">
                <div className="toolbar-selector-anchor" ref={toolbarSelectorRef}>
                  <button
                    type="button"
                    className={`toolbar-model-trigger${openToolbarMenu ? ' open' : ''}`}
                    aria-label="切换模型与思考强度"
                    aria-expanded={Boolean(openToolbarMenu)}
                    title={`${activeModel || activeModelConfig?.name || 'Model'} · ${activeEffortOption.label}`}
                    onClick={() => {
                      setShowShortcuts(false);
                      setOpenToolbarMenu(prev => {
                        const next = prev ? null : 'unified';
                        if (next) {
                          setHoveredModelId(activeModelConfig?.id ?? models?.[0]?.id ?? null);
                        }
                        return next;
                      });
                    }}
                  >
                    <span className="toolbar-model-name">
                      {activeModel || activeModelConfig?.name || 'Select Model'}
                    </span>
                    <span className="toolbar-effort-tag">{activeEffortOption.label}</span>
                    <span className="css-caret-down" aria-hidden="true" />
                  </button>

                  {openToolbarMenu && (() => {
                    const subModel =
                      models?.find(m => m.id === hoveredModelId) ||
                      activeModelConfig ||
                      models?.[0] ||
                      null;
                    const subEffortVal = (subModel?.reasoning_effort || 'auto').toLowerCase();

                    return (
                      <div className="toolbar-dual-drawer-wrap" role="menu">
                        {/* 左翼二级抽屉：Thinking effort */}
                        {subModel && (
                          <div className="toolbar-effort-subdrawer" role="menu" aria-label="Thinking effort">
                            <div className="toolbar-drawer-header">Thinking effort</div>
                            <div className="toolbar-effort-list">
                              {REASONING_EFFORT_OPTIONS.map((opt) => {
                                const isSelected = opt.value === subEffortVal;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    className={`toolbar-effort-item${isSelected ? ' active' : ''}`}
                                    onClick={() => {
                                      const isCurrentModel =
                                        subModel.name === activeModel ||
                                        (activeModelConfig && subModel.id === activeModelConfig.id);
                                      if (!isCurrentModel && onModelChange) {
                                        onModelChange(subModel.id);
                                      }
                                      if (onReasoningEffortChange) {
                                        onReasoningEffortChange(opt.value, subModel.id);
                                      }
                                      setOpenToolbarMenu(null);
                                    }}
                                  >
                                    <span>{opt.label}</span>
                                    {isSelected && <span className="css-check" aria-hidden="true" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* 主抽屉：Model 列表 */}
                        <div className="toolbar-unified-popover">
                          <div className="toolbar-drawer-header">Model</div>
                          <div className="toolbar-unified-model-list">
                            {(models && models.length > 0) ? (
                              models.map((m) => {
                                const isCurrent = m.name === activeModel || (activeModelConfig && m.id === activeModelConfig.id);
                                const isHovered = subModel && m.id === subModel.id;
                                const mEffort = REASONING_EFFORT_OPTIONS.find(
                                  o => o.value === (m.reasoning_effort || 'auto').toLowerCase()
                                ) || REASONING_EFFORT_OPTIONS[0];
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    className={`toolbar-unified-model-item${isCurrent ? ' active' : ''}${isHovered ? ' hovered' : ''}`}
                                    onMouseEnter={() => setHoveredModelId(m.id)}
                                    onFocus={() => setHoveredModelId(m.id)}
                                    onClick={() => {
                                      setOpenToolbarMenu(null);
                                      if (onModelChange && !isCurrent) {
                                        onModelChange(m.id);
                                      }
                                    }}
                                  >
                                    <span className="toolbar-unified-model-text">
                                      <span className="toolbar-unified-model-name">{m.name}</span>
                                      <span className="toolbar-unified-model-effort">{mEffort.label}</span>
                                    </span>
                                    <span className="toolbar-unified-model-right" aria-hidden="true">
                                      {isCurrent ? <span className="css-check" /> : <span className="css-caret-right" />}
                                    </span>
                                  </button>
                                );
                              })
                            ) : (
                              <div className="toolbar-selector-empty">No models configured</div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {isStreaming ? (
                  <button
                    className="stop-button pulse-stop"
                    onClick={stopGeneration}
                    title="停止生成"
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                      <rect x="3" y="3" width="10" height="10" rx="2" />
                    </svg>
                  </button>
                ) : (
                  <button
                    className="send-button"
                    onClick={handleSend}
                    disabled={!inputText.trim() && selectedImages.length === 0}
                    title="发送消息"
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                      <path d="M8 1l6 6h-5v8H7V7H2l6-6z" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 系统提示词预览弹窗 */}
      {showSystemPromptModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 100000,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            background: 'var(--bg-panel)', width: '80%', maxWidth: '800px',
            maxHeight: '80vh', borderRadius: '12px', display: 'flex',
            flexDirection: 'column', boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{ padding: '16px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 'bold', fontSize: '14px', color: 'var(--text-primary)' }}>实时组装报文视窗 (Assembled Context Payload)</span>
              <button onClick={() => setShowSystemPromptModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z"/></svg>
              </button>
            </div>
            <div style={{ padding: '16px', overflowY: 'auto', flex: 1 }}>
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '12px', color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                {baseSystemPromptContent || "加载中..."}
              </pre>
            </div>
          </div>
        </div>
      )}
      {/* 召回记忆与讲义溯源治理弹窗 */}
      {recallModalItems !== null && (
        <div
          className="memory-recall-modal-overlay"
          onClick={() => setRecallModalItems(null)}
        >
          <div
            className="memory-recall-modal"
            role="dialog"
            aria-modal="true"
            aria-label="本次召回溯源与记忆治理"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="memory-recall-modal-header">
              <div className="memory-recall-modal-title">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="7" cy="7" r="4.8" />
                  <path d="M10.7 10.7L14 14" />
                </svg>
                <span>本次召回溯源与记忆治理</span>
              </div>
              <button
                type="button"
                className="memory-recall-modal-close"
                aria-label="关闭召回溯源"
                onClick={() => setRecallModalItems(null)}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z" />
                </svg>
              </button>
            </div>
            <div className="memory-recall-modal-body">
              {(() => {
                const memoryEntries = recallModalItems
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ item }) => item && item.source_type === 'memory');
                const knowledgeEntries = recallModalItems
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ item }) => item && item.source_type !== 'memory');
                return (
                  <>
                    <div className="memory-recall-section">
                      <div className="memory-recall-section-title">长期记忆（可治理）</div>
                      {memoryEntries.length === 0 ? (
                        <div className="memory-recall-empty">本轮未召回长期记忆条目</div>
                      ) : (
                        <div className="memory-recall-list">
                          {memoryEntries.map(({ item, idx }) => {
                            const isRolledBack = item.status === 'rolled_back';
                            const isLiked = Boolean(item.is_liked);
                            const isBusy = recallBusyKey === `${idx}:like` || recallBusyKey === `${idx}:toggle_rollback`;
                            return (
                              <div key={`mem-${item.memory_log_id ?? item.chroma_doc_id ?? idx}`} className={`memory-recall-card${isRolledBack ? ' is-rolled-back' : ''}`}>
                                <div className="memory-recall-card-meta">
                                  <span className="memory-recall-time">{item.timestamp || '历史记忆'}</span>
                                  <span className={`memory-recall-status-pill ${isRolledBack ? 'rolled-back' : 'active'}`}>
                                    {isRolledBack ? '已撤回' : '生效中'}
                                  </span>
                                </div>
                                <div className="memory-recall-card-content">{item.content}</div>
                                <div className="memory-recall-card-actions">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    className={`msg-feedback-btn${isLiked ? ' liked' : ''}`}
                                    aria-label={isLiked ? '取消收藏记忆' : '收藏该记忆'}
                                    title={isLiked ? '取消收藏该记忆' : '点赞收藏该记忆'}
                                    onClick={() => handleRecalledMemoryAction(item, idx, 'like')}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill={isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="M7 10v12" />
                                      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    className={`msg-feedback-btn${isRolledBack ? ' rolled-back' : ''}`}
                                    aria-label={isRolledBack ? '恢复该记忆' : '撤回该记忆'}
                                    title={isRolledBack ? '取消撤回并恢复召回' : '撤回该记忆（移出后续向量召回，可再次恢复）'}
                                    onClick={() => handleRecalledMemoryAction(item, idx, 'toggle_rollback')}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill={isRolledBack ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="M17 14V2" />
                                      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
                                    </svg>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="memory-recall-section">
                      <div className="memory-recall-section-title">课程讲义片段（只读溯源）</div>
                      {knowledgeEntries.length === 0 ? (
                        <div className="memory-recall-empty">本轮未召回课程讲义片段</div>
                      ) : (
                        <div className="memory-recall-list">
                          {knowledgeEntries.map(({ item, idx }) => (
                            <div key={`kb-${idx}`} className="memory-recall-card readonly">
                              <div className="memory-recall-card-meta">
                                <span className="memory-recall-time">
                                  {item.source_file
                                    ? `来源：${item.source_file}`
                                    : (item.source_type === 'memory_knowledge' ? '归档笔记知识' : '课程讲义切片')}
                                </span>
                                <span className="memory-recall-status-pill readonly">只读溯源</span>
                              </div>
                              <div className="memory-recall-card-content">{item.content}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      {/* 全屏大图 Lightbox 预览弹窗 */}
      {previewImageModal && (
        <div className="image-lightbox-overlay" onClick={() => setPreviewImageModal(null)}>
          <div className="image-lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button className="image-lightbox-close-btn" onClick={() => setPreviewImageModal(null)} title="关闭预览">
              <X size={20} />
            </button>
            <img src={previewImageModal} alt="Preview" className="image-lightbox-img" />
          </div>
        </div>
      )}
    </section>
  );
}
