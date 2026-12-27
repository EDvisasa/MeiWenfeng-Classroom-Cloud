import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../../config';
import RichMarkdown from '../RichMarkdown';
import DefaultSealAvatar from '../DefaultSealAvatar';
import {
  ATTACHMENT_ACCEPT,
  isImageFile,
  isVideoFile,
  isVideoCapableModel,
  formatTokenCount,
  formatFileSize,
  getAttachmentBadge,
  uploadAttachmentFile,
} from '../../utils/attachments';

const TOOL_LABELS = {
  list_course_files: '列出课题文件',
  read_course_file: '阅读教案',
  write_reference_file: '写入讲义',
  delete_reference_file: '删除讲义',
  update_glossary_terms: '更新术语表',
  sync_lesson_index: '同步课时索引',
  update_course_settings: '更新课题配置',
  move_sandbox_file: '整理沙盒文件',
};

function estimateTokens(text) {
  if (!text) return 0;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const other = Math.max(0, text.length - cjk);
  return Math.max(1, Math.round(cjk / 1.4 + other / 4));
}

function formatK(n) {
  return formatTokenCount(n);
}

/**
 * UI 2.2 (ISSUE-90): 独立「教务助手」白提子多轮 Agent 对话窗
 * - 复用主聊天区同源紧凑输入框、图片载入、独立模型绑定与底部实时遥测条
 * - 自动整理 SVG 位于发送键左侧，发送键稳居最右端
 * - 每轮执行完毕在回复底部附极简「本次变更摘要卡」，点击任意文件一键跳转「变更记录」查看 Diff
 */
export default function CuratorChatPanel({
  courses = [],
  models = [],
  activeModel = '',
  initialCourseId = 'default',
  isDrafting = false,
  curatorAvatar = 'default_curator',
  onChangeCuratorAvatar,
  onOpenChanges,
  onOpenKnowledge,
  onWorkspaceMutated,
}) {
  const [courseId, setCourseId] = useState(initialCourseId || 'default');
  const [messages, setMessages] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [input, setInput] = useState('');
  const [selectedImages, setSelectedImages] = useState([]);
  const [selectedAttachments, setSelectedAttachments] = useState([]);
  const [isUploadingAtt, setIsUploadingAtt] = useState(false);
  const [boundModelId, setBoundModelId] = useState(() => localStorage.getItem('curator_model_config_id') || '');
  const [showModelPopover, setShowModelPopover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [runToken, setRunToken] = useState(null);
  const [traceBlocks, setTraceBlocks] = useState([]);
  const [expandedKeys, setExpandedKeys] = useState({});
  const [confirmClear, setConfirmClear] = useState(false);
  const abortRef = useRef(null);
  const endRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const modelPopoverRef = useRef(null);

  useEffect(() => {
    if (!showModelPopover) return undefined;
    const onOutside = (ev) => {
      if (modelPopoverRef.current && !modelPopoverRef.current.contains(ev.target)) {
        setShowModelPopover(false);
      }
    };
    const onEsc = (ev) => {
      if (ev.key === 'Escape') setShowModelPopover(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [showModelPopover]);

  useEffect(() => {
    if (initialCourseId && !busy) {
      setCourseId(initialCourseId);
    }
  }, [initialCourseId]);

  const effectiveModelObj = useMemo(() => {
    if (boundModelId) {
      const found = models.find((m) => String(m.id) === String(boundModelId));
      if (found) return found;
    }
    return models.find((m) => m.name === activeModel) || models[0] || null;
  }, [models, boundModelId, activeModel]);

  const supportsVision = effectiveModelObj ? effectiveModelObj.supports_vision !== 0 : true;
  const supportsVideo = isVideoCapableModel(effectiveModelObj);
  const maxContextTokens = effectiveModelObj?.max_context_tokens || 131072;

  // 估算白提子当前课题对话上下文（含基础系统指令 ~1200 tok + 历史消息 + 草稿 + 图片）
  const telemetry = useMemo(() => {
    const turns = messages.filter((m) => m.role === 'user').length;
    const baseTokens = 1200;
    const msgTokens = messages.reduce((sum, m) => sum + estimateTokens(m.content || ''), 0);
    const draftTokens = estimateTokens(input);
    const imgTokens = selectedImages.length * 600;
    const total = baseTokens + msgTokens + draftTokens + imgTokens;
    const pct = Math.min(100, Math.round((total / (maxContextTokens || 131072)) * 100));
    return { turns, total, max: maxContextTokens, pct };
  }, [messages, input, selectedImages.length, maxContextTokens]);

  const handleBoundModelChange = (val) => {
    setBoundModelId(val);
    if (val) {
      localStorage.setItem('curator_model_config_id', String(val));
    } else {
      localStorage.removeItem('curator_model_config_id');
    }
  };

  const fetchChatHistory = useCallback(async (cid) => {
    setLoadingHistory(true);
    try {
      const res = await fetch(`${API_BASE}/api/curator/chat?course_id=${encodeURIComponent(cid || 'default')}&limit=40`);
      if (res.ok) {
        const data = await res.json();
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } catch (e) {
      console.error('Failed to fetch curator chat history', e);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchChatHistory(courseId);
    setConfirmClear(false);
  }, [courseId, fetchChatHistory]);

  useEffect(() => {
    if (endRef.current && typeof endRef.current.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, traceBlocks.length, busy]);

  // 单行输入框随内容自动上下伸缩；超过舒适上限（220px / 32vh）转为内部滚动
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const maxH = typeof window !== 'undefined'
      ? Math.max(140, Math.min(220, Math.round(window.innerHeight * 0.32)))
      : 220;
    ta.style.height = 'auto';
    const nextH = Math.min(Math.max(ta.scrollHeight, 24), maxH);
    ta.style.height = `${nextH}px`;
    ta.style.overflowY = ta.scrollHeight > maxH ? 'auto' : 'hidden';
  }, [input]);

  const groupedTrace = useMemo(() => {
    const out = [];
    for (const block of traceBlocks) {
      if (block.type === 'tool') {
        const last = out[out.length - 1];
        if (last && last.type === 'tool_group') {
          last.items.push(block);
        } else if (last && last.type === 'tool') {
          out[out.length - 1] = { type: 'tool_group', items: [last, block] };
        } else {
          out.push(block);
        }
      } else {
        out.push(block);
      }
    }
    return out;
  }, [traceBlocks]);

  const toggleExpand = (key) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const addAttachmentFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const imgFiles = files.filter((f) => isImageFile(f));
    const otherFiles = files.filter((f) => !isImageFile(f));

    if (imgFiles.length > 0 && supportsVision) {
      const remaining = Math.max(0, 4 - selectedImages.length);
      imgFiles.slice(0, remaining).forEach((file) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result;
          if (typeof dataUrl === 'string') {
            setSelectedImages((prev) =>
              prev.length >= 4
                ? prev
                : [...prev, { id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, name: file.name || 'image.png', dataUrl }]
            );
          }
        };
        reader.readAsDataURL(file);
      });
    }

    if (otherFiles.length > 0) {
      const remaining = Math.max(0, 6 - selectedAttachments.length);
      if (remaining <= 0) return;
      setIsUploadingAtt(true);
      try {
        for (const file of otherFiles.slice(0, remaining)) {
          if (isVideoFile(file) && !supportsVideo) {
            setTraceBlocks((prev) => [
              ...prev,
              { type: 'error', text: `当前绑定模型未开启视频输入，无法附加视频「${file.name}」。` },
            ]);
            continue;
          }
          try {
            const uploaded = await uploadAttachmentFile(file, API_BASE);
            if (uploaded) {
              setSelectedAttachments((prev) => (prev.length >= 6 ? prev : [...prev, uploaded]));
            }
          } catch (err) {
            setTraceBlocks((prev) => [...prev, { type: 'error', text: err.message || `上传 ${file.name} 失败` }]);
          }
        }
      } finally {
        setIsUploadingAtt(false);
      }
    }
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      e.preventDefault();
      addAttachmentFiles(items);
    }
  };

  const runAgentStream = async ({ mode, instruction }) => {
    if (busy || isDrafting || isUploadingAtt) return;
    const cleanInstruction = (instruction || '').trim();
    const attachedUrls = selectedImages.map((img) => img.dataUrl);
    const attachedDocs = [...selectedAttachments];
    const attNames = attachedDocs.map((a) => a.name).filter(Boolean);
    const userDisplay =
      cleanInstruction ||
      (attNames.length > 0
        ? `请分析并整理以下附件：${attNames.join(', ')}`
        : attachedUrls.length > 0
        ? '请分析并整理这些图片内容'
        : '一键整理当前课题教案、术语表与目录索引');

    setMessages((prev) => [
      ...prev,
      {
        id: `temp-u-${Date.now()}`,
        role: 'user',
        content: userDisplay,
        metadata: { mode, image_count: attachedUrls.length, attachment_names: attNames },
        created_at: new Date().toISOString(),
      },
    ]);
    if (cleanInstruction) setInput('');
    if (attachedUrls.length > 0) setSelectedImages([]);
    if (attachedDocs.length > 0) setSelectedAttachments([]);

    setBusy(true);
    setRunToken(null);
    setTraceBlocks([]);
    setExpandedKeys({});

    const controller = new AbortController();
    abortRef.current = controller;

    const pushEvent = (evt) => {
      if (!evt || !evt.type) return;
      if (evt.type === 'run_start') {
        if (evt.run_token) setRunToken(evt.run_token);
        return;
      }
      if (evt.type === 'status') {
        setTraceBlocks((prev) => [...prev, { type: 'status', text: evt.text || '' }]);
        return;
      }
      if (evt.type === 'thinking') {
        const chunk = evt.text || '';
        if (!chunk) return;
        setTraceBlocks((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (last && last.type === 'thinking' && last.status === 'running') {
            next[next.length - 1] = { ...last, text: last.text + chunk };
            return next;
          }
          return [...next, { type: 'thinking', text: chunk, status: 'running' }];
        });
        return;
      }
      if (evt.type === 'tool_start') {
        setTraceBlocks((prev) => [
          ...prev.map((b) => (b.type === 'thinking' ? { ...b, status: 'done' } : b)),
          {
            type: 'tool',
            step: evt.step,
            tool_name: evt.tool_name,
            arguments: evt.arguments || {},
            summary: evt.summary || TOOL_LABELS[evt.tool_name] || evt.tool_name,
            status: 'running',
            ok: true,
          },
        ]);
        return;
      }
      if (evt.type === 'tool_end') {
        setTraceBlocks((prev) =>
          prev.map((b) =>
            b.type === 'tool' && b.step === evt.step
              ? { ...b, status: 'done', ok: evt.ok !== false, summary: evt.summary || b.summary }
              : b
          )
        );
        return;
      }
      if (evt.type === 'text') {
        const chunk = evt.text || '';
        if (!chunk) return;
        setTraceBlocks((prev) => {
          const next = [...prev.map((b) => (b.type === 'thinking' ? { ...b, status: 'done' } : b))];
          const last = next[next.length - 1];
          if (last && last.type === 'text') {
            next[next.length - 1] = { ...last, text: last.text + chunk };
            return next;
          }
          return [...next, { type: 'text', text: chunk }];
        });
        return;
      }
      if (evt.type === 'error') {
        setTraceBlocks((prev) => [...prev, { type: 'error', text: evt.text || '执行异常' }]);
        return;
      }
      if (evt.type === 'run_done') {
        setTraceBlocks((prev) => prev.map((b) => ({ ...b, status: 'done' })));
      }
    };

    try {
      const res = await fetch(`${API_BASE}/api/curator/run/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          course_id: courseId,
          mode,
          persist_chat: true,
          ...(boundModelId ? { model_config_id: parseInt(boundModelId, 10) } : {}),
          ...(attachedUrls.length > 0 ? { images: attachedUrls } : {}),
          ...(attachedDocs.length > 0 ? { attachments: attachedDocs } : {}),
          ...(cleanInstruction ? { instruction: cleanInstruction } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        pushEvent({ type: 'error', text: err.detail || `启动失败 (HTTP ${res.status})` });
      } else if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let done = false;
        while (!done) {
          const { value, done: rDone } = await reader.read();
          done = rDone;
          if (value) {
            buffer += decoder.decode(value, { stream: !done });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith('data:')) continue;
              const payloadStr = line.slice(5).trim();
              if (!payloadStr || payloadStr === '[DONE]') continue;
              try {
                pushEvent(JSON.parse(payloadStr));
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        pushEvent({ type: 'error', text: `网络或流读取异常: ${e.message}` });
      }
    } finally {
      setBusy(false);
      setRunToken(null);
      abortRef.current = null;
      setTraceBlocks([]);
      await fetchChatHistory(courseId);
      if (onWorkspaceMutated) onWorkspaceMutated(courseId);
    }
  };

  const handleStop = async () => {
    try {
      await fetch(`${API_BASE}/api/curator/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_token: runToken }),
      });
    } catch {
      // ignore
    }
  };

  const handleClearChat = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/curator/chat?course_id=${encodeURIComponent(courseId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMessages([]);
        setConfirmClear(false);
      }
    } catch (e) {
      console.error('Failed to clear curator chat', e);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if ((input.trim() || selectedImages.length > 0 || selectedAttachments.length > 0) && !busy && !isDrafting && !isUploadingAtt) {
        runAgentStream({ mode: 'custom', instruction: input });
      }
    }
  };

  const courseOptions = useMemo(() => {
    const list = Array.isArray(courses) && courses.length > 0
      ? courses
      : [{ id: 'default', name: '全局日常记录文件（通用）' }];
    if (!list.some((c) => c.id === courseId)) {
      return [{ id: courseId, name: courseId }, ...list];
    }
    return list;
  }, [courses, courseId]);

  const canSend = !isDrafting && !isUploadingAtt && (Boolean(input.trim()) || selectedImages.length > 0 || selectedAttachments.length > 0);

  return (
    <div className="curator-chat-shell" aria-label="教务助手独立 Agent 对话窗">
      {/* 极简单行顶栏：课题切换 + 跳转变更记录 + 清空对话 */}
      <div className="curator-chat-topbar">
        <div className="curator-chat-course-wrap">
          <span className="curator-chat-course-label">课题</span>
          <div className="curator-select-box">
            <select
              className="curator-chat-course-select"
              aria-label="选择教务整理课题"
              value={courseId}
              disabled={busy}
              onChange={(e) => setCourseId(e.target.value)}
            >
              {courseOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.name || c.id}</option>
              ))}
            </select>
            <svg className="curator-select-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </div>

        <div className="curator-chat-topbar-actions">
          <button
            type="button"
            className="curator-icon-btn"
            onClick={async () => {
              if (busy) return;
              if (messages.length > 0) {
                await handleClearChat();
              }
              setInput('');
              setTraceBlocks([]);
              setSelectedImages([]);
              setSelectedAttachments([]);
              textareaRef.current?.focus();
            }}
            disabled={busy}
            title="新建对话（重置当前课题教务记录）"
            aria-label="新建对话"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          {onOpenChanges && (
            <button
              type="button"
              className="curator-icon-btn"
              onClick={() => onOpenChanges({ courseId })}
              title="打开变更记录（Git 可视化）"
              aria-label="打开变更记录"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="18" cy="18" r="3" />
                <circle cx="6" cy="6" r="3" />
                <path d="M13 6h3a2 2 0 0 1 2 2v7" />
                <line x1="6" y1="9" x2="6" y2="21" />
              </svg>
            </button>
          )}
          {onOpenKnowledge && (
            <button
              type="button"
              className="curator-icon-btn"
              onClick={() => onOpenKnowledge({ courseId })}
              title="打开对应知识档案库"
              aria-label="打开知识档案库"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* 多轮对话流 */}
      <div className="curator-chat-stream">
        {loadingHistory ? (
          <div className="curator-chat-empty">正在加载教务对话记录...</div>
        ) : messages.length === 0 && !busy ? (
          <div className="curator-chat-empty">
            <div className="curator-chat-empty-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="4" rx="1" />
                <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
                <line x1="10" y1="13" x2="14" y2="13" />
              </svg>
            </div>
            <div className="curator-chat-empty-title">白提子 · 独立教务助手</div>
            <p className="curator-chat-empty-desc">
              物理隔离主导师记忆，专注整理当前课题的讲义合并、术语分级、课时索引与学习配置。
            </p>
            <div className="curator-empty-guides">
              <div className="curator-empty-guide-item">
                <span className="curator-guide-icon" aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
                    <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
                  </svg>
                </span>
                <span>发送键左侧的星芒图标，一键自动整理讲义、术语与索引</span>
              </div>
              <div className="curator-empty-guide-item">
                <span className="curator-guide-icon" aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="18" cy="18" r="3" />
                    <circle cx="6" cy="6" r="3" />
                    <path d="M13 6h3a2 2 0 0 1 2 2v7" />
                    <line x1="6" y1="9" x2="6" y2="21" />
                  </svg>
                </span>
                <span>每次改动自动记入课题 Git，点右上角图标可随时对比 Diff 或回滚</span>
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const meta = msg.metadata || {};
            const files = Array.isArray(meta.affected_files) ? meta.affected_files : [];
            const commitSha = meta.git_commit_after || '';

            if (isUser) {
              return (
                <div key={msg.id} className="curator-msg-row user">
                  <div className="curator-user-bubble">
                    {msg.content}
                    {meta.image_count > 0 && (
                      <span className="curator-msg-img-tag"> · 附 {meta.image_count} 张图</span>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="curator-msg-row assistant">
                <div className="curator-assistant-label">
                  <div
                    className="avatar curator-assistant-avatar"
                    onClick={onChangeCuratorAvatar}
                    title="点击更换白提子头像"
                    style={{ cursor: onChangeCuratorAvatar ? 'pointer' : 'default' }}
                  >
                    {curatorAvatar && curatorAvatar !== 'default_curator' ? (
                      <img
                        src={curatorAvatar}
                        alt="白提子头像"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'var(--avatar-radius, 24%)' }}
                      />
                    ) : (
                      <DefaultSealAvatar role="curator" />
                    )}
                  </div>
                  <span className="curator-assistant-name">白提子</span>
                </div>
                <div className="curator-assistant-body">
                  <RichMarkdown content={msg.content || '整理完成。'} variant="document" />
                </div>
                {(files.length > 0 || commitSha) && (
                  <div className="curator-change-summary-card">
                    <div className="curator-change-card-top">
                      <span className="curator-change-card-title">
                        本次变更 · {files.length} 个文件
                      </span>
                      {commitSha && <code className="curator-change-sha">{commitSha.slice(0, 7)}</code>}
                      {onOpenChanges && (
                        <button
                          type="button"
                          className="curator-change-jump-btn"
                          onClick={() => onOpenChanges({ courseId, commitHash: commitSha, filePath: files[0] || '' })}
                        >
                          <span>查看 Diff</span>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </button>
                      )}
                    </div>
                    {files.length > 0 && (
                      <div className="curator-change-file-pills">
                        {files.map((fp) => (
                          <button
                            key={fp}
                            type="button"
                            className="curator-change-file-pill"
                            onClick={() => onOpenChanges && onOpenChanges({ courseId, commitHash: commitSha, filePath: fp })}
                            title={`在变更记录中查看 ${fp}`}
                          >
                            {fp.split('/').pop()}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* 实时流式思考与工具轨迹 */}
        {busy && (
          <div className="curator-msg-row assistant streaming">
            <div className="curator-assistant-label">
              <div
                className="avatar curator-assistant-avatar"
                onClick={onChangeCuratorAvatar}
                title="点击更换白提子头像"
                style={{ cursor: onChangeCuratorAvatar ? 'pointer' : 'default' }}
              >
                {curatorAvatar && curatorAvatar !== 'default_curator' ? (
                  <img
                    src={curatorAvatar}
                    alt="白提子头像"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'var(--avatar-radius, 24%)' }}
                  />
                ) : (
                  <DefaultSealAvatar role="curator" />
                )}
              </div>
              <span className="curator-assistant-name">白提子</span>
              <span className="curator-live-dot" />
              <span className="curator-live-status">正在整理...</span>
            </div>
            <div className="curator-live-trace">
              {groupedTrace.map((block, idx) => {
                if (block.type === 'status') {
                  return <div key={`st-${idx}`} className="curator-trace-status">{block.text}</div>;
                }
                if (block.type === 'thinking') {
                  const k = `th-${idx}`;
                  const open = Boolean(expandedKeys[k]);
                  return (
                    <div key={k} className="curator-trace-card">
                      <button type="button" className="curator-trace-toggle" onClick={() => toggleExpand(k)}>
                        <span>{open ? '收起思考' : '思考过程'}</span>
                        <span className="curator-trace-pill">{block.status === 'running' ? '思考中' : '已完成'}</span>
                      </button>
                      {open && <div className="curator-trace-pre">{block.text}</div>}
                    </div>
                  );
                }
                if (block.type === 'tool') {
                  return (
                    <div key={`t-${idx}`} className="curator-trace-tool-line">
                      <span className="curator-trace-tool-name">{TOOL_LABELS[block.tool_name] || block.tool_name}</span>
                      <span className="curator-trace-tool-desc">{block.summary}</span>
                    </div>
                  );
                }
                if (block.type === 'tool_group') {
                  const k = `tg-${idx}`;
                  const open = Boolean(expandedKeys[k]);
                  return (
                    <div key={k} className="curator-trace-card">
                      <button type="button" className="curator-trace-toggle" onClick={() => toggleExpand(k)}>
                        <span>已调用 {block.items.length} 项教务工具</span>
                        <span className="curator-trace-pill">{open ? '收起' : '展开'}</span>
                      </button>
                      {open && (
                        <div className="curator-trace-group-list">
                          {block.items.map((it, sIdx) => (
                            <div key={sIdx} className="curator-trace-tool-line">
                              <span className="curator-trace-tool-name">{TOOL_LABELS[it.tool_name] || it.tool_name}</span>
                              <span className="curator-trace-tool-desc">{it.summary}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
                if (block.type === 'text') {
                  return (
                    <div key={`txt-${idx}`} className="curator-assistant-body">
                      <RichMarkdown content={block.text} variant="document" />
                    </div>
                  );
                }
                if (block.type === 'error') {
                  return <div key={`err-${idx}`} className="curator-trace-error">{block.text}</div>;
                }
                return null;
              })}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* 底部输入区（100% 复刻主聊天框 input-area / input-wrapper / toolbar-model-trigger / send-button / composer-telemetry-bar） */}
      <div className="input-area curator-input-area">
        <div>
          <div className="input-wrapper">
            {(selectedImages.length > 0 || selectedAttachments.length > 0) && (
              <div className="curator-img-preview-strip">
                {selectedImages.map((img) => (
                  <div key={img.id} className="curator-img-thumb">
                    <img src={img.dataUrl} alt={img.name} />
                    <button
                      type="button"
                      className="curator-img-remove"
                      onClick={() => setSelectedImages((prev) => prev.filter((x) => x.id !== img.id))}
                      aria-label="移除图片"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                ))}
                {selectedAttachments.map((att) => (
                  <div key={att.id} className="input-attachment-chip" title={`${att.name} (${formatFileSize(att.size_bytes)})`}>
                    <span className={`input-attachment-badge kind-${att.kind}`}>{getAttachmentBadge(att)}</span>
                    <span className="input-attachment-name">{att.name}</span>
                    <button
                      type="button"
                      className="input-attachment-remove"
                      onClick={() => setSelectedAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                      aria-label={`移除附件 ${att.name}`}
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <textarea
              ref={textareaRef}
              className="chat-input"
              rows={1}
              placeholder="对白提子下达教务指令（例如：合并重复讲义、整理上传的 PDF/Excel、精简术语表）..."
              value={input}
              disabled={busy || isDrafting}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
            />

            <div className="input-toolbar">
              <div className="input-toolbar-left" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <label
                  className="image-upload-btn"
                  title={
                    isUploadingAtt
                      ? '正在解析上传附件...'
                      : '添加附件（图片、视频、PDF、Word、Excel、文本）'
                  }
                  style={{
                    cursor: (busy || isDrafting || isUploadingAtt) ? 'not-allowed' : 'pointer',
                    opacity: (busy || isDrafting || isUploadingAtt) ? 0.5 : 1,
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ATTACHMENT_ACCEPT}
                    multiple
                    style={{ display: 'none' }}
                    disabled={busy || isDrafting || isUploadingAtt}
                    onChange={(e) => {
                      addAttachmentFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                  </svg>
                </label>

                {(() => {
                  const radius = 6.5;
                  const circumference = 2 * Math.PI * radius;
                  const ratio = Math.min(1, telemetry.total / (telemetry.max || 131072));
                  const dashOffset = circumference * (1 - ratio);
                  const ringColor = ratio > 0.85 ? '#dc2626' : ratio > 0.65 ? '#d97706' : 'var(--accent-pink)';
                  return (
                    <div
                      className="token-ring-indicator"
                      title={`教务上下文估算: ${telemetry.total} / ${telemetry.max} tokens (${telemetry.pct}%)`}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', cursor: 'help' }}
                    >
                      <svg width="18" height="18" viewBox="0 0 18 18">
                        <circle cx="9" cy="9" r={radius} fill="none" stroke="var(--border-color)" strokeWidth="2.5" />
                        <circle
                          cx="9"
                          cy="9"
                          r={radius}
                          fill="none"
                          stroke={ringColor}
                          strokeWidth="2.5"
                          strokeDasharray={circumference}
                          strokeDashoffset={dashOffset}
                          strokeLinecap="round"
                          style={{ transition: 'stroke-dashoffset 0.3s ease', transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
                        />
                      </svg>
                    </div>
                  );
                })()}
              </div>

              <div className="input-toolbar-right">
                {models.length > 0 && (
                  <div className="toolbar-selector-anchor" ref={modelPopoverRef}>
                    <button
                      type="button"
                      className={`toolbar-model-trigger${showModelPopover ? ' open' : ''}`}
                      aria-label="选择白提子模型"
                      aria-expanded={showModelPopover}
                      disabled={busy}
                      onClick={() => setShowModelPopover((v) => !v)}
                      title={boundModelId ? '已为白提子单独绑定模型（点击切换）' : '当前跟随主模型（点击可单独绑定）'}
                    >
                      <span className="toolbar-model-name">
                        {effectiveModelObj?.name || activeModel || 'Select Model'}
                      </span>
                      <span className="css-caret-down" aria-hidden="true" />
                    </button>

                    {showModelPopover && (
                      <div className="toolbar-dual-drawer-wrap" role="menu" aria-label="白提子模型列表">
                        <div className="toolbar-unified-popover">
                          <div className="toolbar-drawer-header">Model</div>
                          <div className="toolbar-unified-model-list">
                            <button
                              type="button"
                              className={`toolbar-unified-model-item${!boundModelId ? ' active' : ''}`}
                              onClick={() => {
                                handleBoundModelChange('');
                                setShowModelPopover(false);
                              }}
                            >
                              <span className="toolbar-unified-model-text">
                                <span className="toolbar-unified-model-name">跟随主模型</span>
                                <span className="toolbar-unified-model-effort">{activeModel || 'Auto'}</span>
                              </span>
                              <span className="toolbar-unified-model-right" aria-hidden="true">
                                {!boundModelId && <span className="css-check" />}
                              </span>
                            </button>
                            {models.map((m) => {
                              const isSel = String(boundModelId) === String(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  className={`toolbar-unified-model-item${isSel ? ' active' : ''}`}
                                  onClick={() => {
                                    handleBoundModelChange(String(m.id));
                                    setShowModelPopover(false);
                                  }}
                                >
                                  <span className="toolbar-unified-model-text">
                                    <span className="toolbar-unified-model-name">{m.name}</span>
                                    <span className="toolbar-unified-model-effort">{m.selected_model_id || ''}</span>
                                  </span>
                                  <span className="toolbar-unified-model-right" aria-hidden="true">
                                    {isSel && <span className="css-check" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="curator-auto-btn"
                  disabled={busy || isDrafting}
                  onClick={() => runAgentStream({ mode: 'organize' })}
                  title="自动整理教案（去重合并讲义、更新术语与索引）"
                  aria-label="一键自动整理教案"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
                    <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
                  </svg>
                </button>

                {busy ? (
                  <button
                    type="button"
                    className="stop-button pulse-stop"
                    onClick={handleStop}
                    title="停止当前整理"
                    aria-label="停止整理"
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <rect x="3" y="3" width="10" height="10" rx="2" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="send-button"
                    disabled={!canSend}
                    onClick={() => runAgentStream({ mode: 'custom', instruction: input })}
                    title="发送教务指令 (Enter)"
                    aria-label="发送教务指令"
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <path d="M8 1l6 6h-5v8H7V7H2l6-6z" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="composer-telemetry-bar" aria-label="教务助手上下文状态">
            <span className="telemetry-item">{telemetry.turns} 轮</span>
            <span className="telemetry-sep" aria-hidden="true">·</span>
            <span className="telemetry-item">
              上下文 {telemetry.pct}% ({formatK(telemetry.total)}/{formatK(telemetry.max)})
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
