import React from 'react';
import { encode } from 'gpt-tokenizer';
import { API_BASE } from '../config';
import DefaultSealAvatar from './DefaultSealAvatar';
import {
  ATTACHMENT_ACCEPT,
  isImageFile,
  isVideoFile,
  isVideoCapableModel,
  formatTokenCount,
  formatFileSize,
  getAttachmentBadge,
  uploadAttachmentFile,
} from '../utils/attachments';
import { parseAndMergeBlocks } from '../utils/blockParser';
import { remarkPlugins, userRemarkPlugins, rehypePlugins } from '../utils/markdownPlugins';
import { X, Image as ImageIcon } from 'lucide-react';
import MissionProposalCard from './MissionProposalCard';
import QuizBlock from './QuizBlock';
import BashApprovalCard from './chat/BashApprovalCard';
import MermaidBlock from './chat/MermaidBlock';
import {
  groupConsecutiveMemoryTools,
  ToolBlock,
  LessonSummaryDraftBlock,
  ThinkingBlock,
  ExplainerBlock,
  GlossaryBlock,
  MissionFinalizedCard,
  RetryBlock,
} from './chat/MessageBlocks';
import SessionListPopover, { useStickyChatScroll } from './chat/SessionListPopover';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus, prism } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { COMMANDS } from '../constants/commands';

export default function ChatPanel(rawProps) {
  const {
    composer = {},
    sessionCtrl = {},
    ideContext = {},
    atmosphereCtrl = {},
    layoutCtrl = {},
    theme,
    userAvatar,
    assistantAvatar,
    userDisplayName = '你',
    tutorDisplayName = '媚吻锋',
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
  const permissionMode = (composer.permissionMode ?? flat.permissionMode ?? 'review').toLowerCase();
  const onPermissionModeChange = composer.onPermissionModeChange ?? flat.onPermissionModeChange;

  const atmosphereMode = atmosphereCtrl.atmosphereMode ?? flat.atmosphereMode;
  const personaType = atmosphereCtrl.personaType ?? flat.personaType;
  const onSwitchAtmosphere = atmosphereCtrl.onSwitchAtmosphere ?? flat.onSwitchAtmosphere;
  const onTriggerPlan = atmosphereCtrl.onTriggerPlan ?? flat.onTriggerPlan;
  const pendingAtmospherePrompt = atmosphereCtrl.pendingAtmospherePrompt ?? flat.pendingAtmospherePrompt ?? null;
  const onConfirmAtmospherePrompt = atmosphereCtrl.onConfirmAtmospherePrompt ?? flat.onConfirmAtmospherePrompt;
  const onCancelAtmospherePrompt = atmosphereCtrl.onCancelAtmospherePrompt ?? flat.onCancelAtmospherePrompt;
  const [isEditing, setIsEditing] = React.useState(false);
  const [copiedMsgIdx, setCopiedMsgIdx] = React.useState(null);
  const copyTimerRef = React.useRef(null);
  const [dismissedCompressSessionId, setDismissedCompressSessionId] = React.useState(null);
  const [openToolbarMenu, setOpenToolbarMenu] = React.useState(null); // null | 'unified' | 'permission'
  const [hoveredModelId, setHoveredModelId] = React.useState(null);
  const [hoveredModelTop, setHoveredModelTop] = React.useState(0);
  const [subDrawerOverlap, setSubDrawerOverlap] = React.useState(0);
  const toolbarSelectorRef = React.useRef(null);
  const [liveTokPerSec, setLiveTokPerSec] = React.useState(0);
  const streamMetricsRef = React.useRef({
    active: false,
    firstTokenMs: 0,
    baseTokens: 0,
  });

  // ISSUE-98 (#6): 精确统计流式生成阶段 tok/s（计入 blocks 中思考+正文，从首字到达起计时，排除首字等待/工具停顿）
  React.useEffect(() => {
    const extractGeneratedText = (msg) => {
      if (!msg) return '';
      if (Array.isArray(msg.blocks) && msg.blocks.length > 0) {
        return msg.blocks
          .filter((b) => b && (b.type === 'text' || b.type === 'thought' || b.type === 'think'))
          .map((b) => b.text || b.content || '')
          .join('');
      }
      return typeof msg.content === 'string' ? msg.content : '';
    };
    const estimateGenTokens = (text) => {
      if (!text) return 0;
      const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
      const other = Math.max(0, text.length - cjk);
      return cjk / 1.4 + other / 4.0;
    };

    const lastAssistant = [...(messages || [])].reverse().find((m) => m && m.role === 'assistant');
    const currentTokens = estimateGenTokens(extractGeneratedText(lastAssistant));

    if (isStreaming) {
      if (!streamMetricsRef.current.active) {
        setLiveTokPerSec(0);
        streamMetricsRef.current = {
          active: true,
          firstTokenMs: 0,
          baseTokens: currentTokens,
        };
      } else {
        const deltaTokens = Math.max(0, currentTokens - streamMetricsRef.current.baseTokens);
        if (deltaTokens > 0) {
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (!streamMetricsRef.current.firstTokenMs) {
            streamMetricsRef.current.firstTokenMs = now;
          } else {
            const elapsedSec = Math.max(0.2, (now - streamMetricsRef.current.firstTokenMs) / 1000);
            setLiveTokPerSec(Math.max(1, Math.round(deltaTokens / elapsedSec)));
          }
        }
      }
    } else if (streamMetricsRef.current.active) {
      streamMetricsRef.current.active = false;
    }
  }, [isStreaming, messages]);

  React.useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const extractCopyableText = (msg, isUserMsg) => {
    const raw = typeof msg?.content === 'string'
      ? msg.content
      : (Array.isArray(msg?.blocks)
          ? msg.blocks.filter((b) => b.type === 'text').map((b) => b.text || '').join('\n')
          : '');
    if (isUserMsg) return raw.trim();
    return raw
      .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
      .replace(/<monologue>[\s\S]*?(?:<\/monologue>|$)/gi, '')
      .replace(/<tool_batch>[\s\S]*?(?:<\/tool_batch>|$)/gi, '')
      .replace(/<property_update\b[^>]*\/?>/gi, '')
      .replace(/<system_pass\s*\/?>/gi, '')
      .replace(/<finalize_mission\b[^>]*\/?>/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const handleCopyMessage = async (msg, idx, isUserMsg) => {
    const text = extractCopyableText(msg, isUserMsg);
    if (!text) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedMsgIdx(idx);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedMsgIdx(null), 1500);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const REASONING_EFFORT_OPTIONS = [
    { value: 'auto', label: 'Auto' },
    { value: 'off', label: 'Off' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
    { value: 'xhigh', label: 'Extra High' },
  ];

  const PERMISSION_MODE_OPTIONS = [
    { value: 'review', label: 'Review', desc: '所有终端命令均先询问确认' },
    { value: 'auto', label: 'Auto', desc: '安全测试与只读命令自动放行，敏感操作询问' },
    { value: 'turbo', label: 'Turbo', desc: '免弹窗直接执行（仍保留防删库/防污染底线）' },
  ];
  const activePermissionOption =
    PERMISSION_MODE_OPTIONS.find((opt) => opt.value === permissionMode) || PERMISSION_MODE_OPTIONS[0];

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
  const [dismissedFilePath, setDismissedFilePath] = React.useState(null);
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
  const [selectedAttachments, setSelectedAttachments] = React.useState([]);
  const [isUploadingAttachment, setIsUploadingAttachment] = React.useState(false);
  const [attachmentNotice, setAttachmentNotice] = React.useState('');
  const attachmentNoticeTimerRef = React.useRef(null);

  const showAttachmentNotice = (msg) => {
    setAttachmentNotice(msg);
    if (attachmentNoticeTimerRef.current) clearTimeout(attachmentNoticeTimerRef.current);
    attachmentNoticeTimerRef.current = setTimeout(() => setAttachmentNotice(''), 3800);
  };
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

  const handleAddFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const imgFiles = files.filter((f) => isImageFile(f));
    const otherFiles = files.filter((f) => !isImageFile(f));

    if (imgFiles.length > 0) {
      if (!supportsVision) {
        showVisionWarningToast();
      } else {
        await addFilesAsImages(imgFiles);
      }
    }

    if (otherFiles.length > 0) {
      const remaining = Math.max(0, 6 - selectedAttachments.length);
      if (remaining <= 0) {
        showAttachmentNotice('最多同时附加 6 个文档或视频附件');
        return;
      }
      setIsUploadingAttachment(true);
      try {
        for (const file of otherFiles.slice(0, remaining)) {
          if (isVideoFile(file) && !supportsVideo) {
            showAttachmentNotice(`当前模型未开启视频输入，请切换 Qwen4 / Gemini 或在模型设置中开启「支持视频输入」`);
            continue;
          }
          try {
            const uploaded = await uploadAttachmentFile(file, API_BASE);
            if (uploaded) {
              setSelectedAttachments((prev) =>
                prev.length >= 6 ? prev : [...prev, uploaded]
              );
            }
          } catch (err) {
            showAttachmentNotice(err.message || `上传 ${file.name} 失败`);
          }
        }
      } finally {
        setIsUploadingAttachment(false);
      }
    }
  };

  const handleImageSelect = (e) => {
    if (e.target.files) {
      handleAddFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (id) => {
    setSelectedImages(prev => prev.filter(img => img.id !== id));
  };

  const handleRemoveAttachment = (id) => {
    setSelectedAttachments(prev => prev.filter(att => att.id !== id));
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
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleAddFiles(e.dataTransfer.files);
    }
  };

  const handleSend = () => {
    if ((!inputText.trim() && selectedImages.length === 0 && selectedAttachments.length === 0) || isStreaming || isUploadingAttachment) return;
    if (sendMessage) {
      sendMessage({
        text: inputText.trim(),
        images: selectedImages.map(img => img.dataUrl),
        ...(selectedAttachments.length > 0 ? { attachments: selectedAttachments } : {}),
      });
      setSelectedImages([]);
      setSelectedAttachments([]);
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

  // 获取当前激活模型的 max_context_tokens 与 supports_vision / supports_video
  const activeModelConfig = models?.find(m => m.name === activeModel) || models?.find(m => m.is_active === 1);
  const maxTokens = activeModelConfig?.max_context_tokens || 8192;
  const supportsVision = activeModelConfig ? (activeModelConfig.supports_vision !== 0) : true;
  const supportsVideo = isVideoCapableModel(activeModelConfig);
  const activeReasoningEffort = (activeModelConfig?.reasoning_effort || 'auto').toLowerCase();
  const activeEffortOption = REASONING_EFFORT_OPTIONS.find(o => o.value === activeReasoningEffort) || REASONING_EFFORT_OPTIONS[0];

  const activePersonaType = personaType || localStorage.getItem('persona_type') || 'simplified';
  const activeAtmosphereMode = atmosphereMode || localStorage.getItem('atmosphere_mode') || 'daily';

  const isMountedRef = React.useRef(true);
  const systemTokensReqSeqRef = React.useRef(0);
  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // 请求后端获取 hidden system context tokens（带卸载守卫与请求序号防竞态）
  const fetchSystemTokens = async () => {
    const reqSeq = ++systemTokensReqSeqRef.current;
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
      if (!isMountedRef.current || reqSeq !== systemTokensReqSeqRef.current) return;
      if (res.ok) {
        const data = await res.json();
        if (!isMountedRef.current || reqSeq !== systemTokensReqSeqRef.current) return;
        setBaseSystemTokens(data.baseSystemTokens || 0);
        setBaseSystemPromptContent(data.system_prompt || '');
      }
    } catch (e) {
      if (isMountedRef.current) {
        console.error('Failed to fetch system tokens:', e);
      }
    }
  };

  React.useEffect(() => {
    // 我们在会话改变、新消息发出后、流式生成完成时，以及切换模型、思考强度、人设或氛围模式时，静默刷新底层 Token 占用和预设预览
    fetchSystemTokens();
    return () => {
      systemTokensReqSeqRef.current += 1;
    };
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

  // 监听输入文本内容，随行数自动上下伸缩；达到舒适上限（max 220px / 32vh）后转为内部平滑滚动
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const maxH = typeof window !== 'undefined'
      ? Math.max(140, Math.min(220, Math.round(window.innerHeight * 0.32)))
      : 220;
    el.style.height = 'auto';
    const scrollHeight = el.scrollHeight;
    el.style.height = `${Math.min(maxH, scrollHeight)}px`;
    el.style.overflowY = scrollHeight > maxH ? 'auto' : 'hidden';
  }, [inputText, inputRef]);

  // 自定义 Markdown 渲染组件（必须 useMemo 稳定引用，避免打字/流式吐字时卸载重挂载 MermaidBlock 导致闪动）
  const MarkdownComponents = React.useMemo(() => ({
    // 覆盖斜体渲染，保持粉色动作文本效果
    em: ({ node, ...props }) => <span className="action-text" {...props} />,
    // 覆盖代码块渲染，支持语法高亮与 Mermaid 知识框图
    code({ node, inline, className, children, ...props }) {
      const match = /language-(\w+)/.exec(className || '');
      const rawCode = String(children).replace(/\n$/, '');
      if (!inline && match && match[1].toLowerCase() === 'mermaid') {
        return <MermaidBlock code={rawCode} />;
      }
      const syntaxStyle = theme === 'light' ? prism : vscDarkPlus;
      return !inline && match ? (
        <SyntaxHighlighter
          style={syntaxStyle}
          language={match[1]}
          PreTag="div"
          customStyle={{ borderRadius: '6px', margin: '1em 0', maxWidth: '100%', overflowX: 'auto' }}
          {...props}
        >
          {rawCode}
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
  }), [theme]);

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
        {layoutCtrl.leftSidebarCollapsed && layoutCtrl.onToggleLeftSidebar && (
          <button
            type="button"
            className="panel-icon-btn"
            onClick={layoutCtrl.onToggleLeftSidebar}
            aria-label="展开左侧边栏"
            title="展开左侧边栏"
            style={{ marginRight: '6px', flexShrink: 0 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
          </button>
        )}
        {/* 当前会话标题 */}
        <span style={{ fontWeight: 600, fontSize: '13.5px', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '0.1px' }}>
          {(sessions?.find(s => s.id === activeSessionId)?.title || 'Mei Wenfeng').slice(0, 24)}
        </span>

        {/* 仅在无 LeftSidebar 的独立挂载场景（如单测）下保留旧版历史与新建兜底；主应用统一走左上角抽屉，顶栏极致留白 */}
        {!layoutCtrl.onToggleLeftSidebar && (
          <div
            className="chat-header-session-fallback"
            style={{ display: 'flex', alignItems: 'center', gap: '2px', marginLeft: '6px' }}
          >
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
        )}

        <span style={{ flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {!layoutCtrl.onOpenPayloadTab && (
            <button
              className="cc-icon-btn"
              onClick={() => {
                fetchSystemTokens();
                setShowSystemPromptModal(true);
              }}
              title="查看实时组装报文视窗 (Assembled Context Payload)"
              style={{ width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
            </button>
          )}
          {layoutCtrl.rightPanelCollapsed && layoutCtrl.onToggleRightPanel && (
            <button
              type="button"
              className="panel-icon-btn"
              onClick={layoutCtrl.onToggleRightPanel}
              aria-label="展开右侧工作台"
              title="展开右侧工作台"
              style={{ flexShrink: 0 }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="15" y1="3" x2="15" y2="21" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="chat-history" ref={chatHistoryRef} onScroll={handleChatScroll}>
        {messages.map((msg, index) => {
          if (msg.role === 'system_info') {
            if (msg.type === 'decay_prompt') {
              const state = decayStates[index] || 'prompt'; // 'prompt', 'loading', 'done', 'hidden'
              if (state === 'hidden') return null;

              return (
                <div key={index} className="system-info-msg" style={{ alignSelf: 'center', backgroundColor: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '10px 14px', fontSize: '12px', color: 'var(--text-primary)', margin: '12px 0', maxWidth: '90%', textAlign: 'center', boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)' }}>
                  {state === 'prompt' && (
                    <>
                      <div style={{ marginBottom: '10px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M9 18h6" />
                          <path d="M10 22h4" />
                          <path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.4 1 2.3h6c0-.9.3-1.7 1-2.3A7 7 0 0 0 12 2z" />
                        </svg>
                        <span>{msg.content}</span>
                      </div>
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
                <div key={index} className="system-info-msg" style={{ alignSelf: 'center', backgroundColor: 'var(--bg-tertiary)', border: '1px solid var(--accent-pink)', borderRadius: '6px', padding: '10px 14px', fontSize: '12px', color: 'var(--text-primary)', margin: '12px 0', maxWidth: '90%', textAlign: 'center', boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)' }}>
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
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)'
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
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)',
                  position: 'relative'
                }}>
                  <div style={{ position: 'absolute', top: '-10px', left: '16px', background: 'var(--accent-pink)', color: 'white', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    </svg>
                    <span>本地知识档案</span>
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
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden="true">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="8" y1="13" x2="16" y2="13" />
                    <line x1="8" y1="17" x2="13" y2="17" />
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
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)'
                }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 18h6" />
                      <path d="M10 22h4" />
                      <path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.4 1 2.3h6c0-.9.3-1.7 1-2.3A7 7 0 0 0 12 2z" />
                    </svg>
                    <span>{msg.content}</span>
                  </span>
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
                className="system-info-msg system-info-inline-log"
              >
                {msg.icon === 'books' && (
                  <svg style={{ animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite', color: 'var(--accent-pink)', flexShrink: 0 }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                )}
                {msg.icon === 'check' && (
                  <svg style={{ color: '#10b981', flexShrink: 0 }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                )}
                {msg.icon === 'draft' && (
                  <svg style={{ color: '#f59e0b', flexShrink: 0 }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                )}
                <span>{typeof msg.content === 'string' ? msg.content : (typeof msg.text === 'string' ? msg.text : (msg.content?.text || msg.text?.text || ''))}</span>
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
                      <span className="sender-name">{userDisplayName}</span>
                    </div>
                    <div
                      className="avatar"
                      onClick={() => { setCropTarget('user'); fileInputRef.current?.click(); }}
                      title="点击更换头像"
                      style={{ cursor: 'pointer' }}
                    >
                      {userAvatar && userAvatar !== 'default_student' ? (
                        <img src={userAvatar} alt="用户头像" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'var(--avatar-radius, 24%)' }} />
                      ) : (
                        <DefaultSealAvatar role="student" />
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
                        <img src={assistantAvatar} alt="导师头像" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'var(--avatar-radius, 24%)' }} />
                      ) : (
                        <DefaultSealAvatar role="tutor" />
                      )}
                    </div>
                    <div className="sender-group">
                      <span className="sender-name">{tutorDisplayName}</span>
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
                    ref={(el) => {
                      if (el) {
                        el.style.height = 'auto';
                        el.style.height = `${Math.min(Math.max(el.scrollHeight, 36), 360)}px`;
                      }
                    }}
                    onChange={(e) => {
                      setEditContent(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.min(Math.max(e.target.scrollHeight, 36), 360)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        handleCancelEdit();
                      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmEdit();
                      }
                    }}
                    rows={1}
                    autoFocus
                  />
                  <div className="edit-actions">
                    <button
                      type="button"
                      className="msg-action-btn edit-cancel-btn"
                      onClick={handleCancelEdit}
                      aria-label="取消"
                      title="取消 (Esc)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                      <span className="sr-only">取消</span>
                    </button>
                    <button
                      type="button"
                      className="msg-action-btn edit-confirm-btn"
                      onClick={handleConfirmEdit}
                      aria-label={isUser ? '重新发送' : '保存修改'}
                      title={isUser ? '重新发送 (Ctrl+Enter)' : '保存修改 (Ctrl+Enter)'}
                    >
                      {isUser ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                          <polyline points="21 3 21 9 15 9" />
                        </svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                      <span className="sr-only">{isUser ? '重新发送' : '保存修改'}</span>
                    </button>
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
                    {!msg.streaming && (
                      <div className="msg-action-bar">
                        {!isUser && msg.turn_id && Boolean(msg.is_rolled_back) && (
                          <span className="msg-rolled-back-badge">已撤回</span>
                        )}
                        <button
                          type="button"
                          className={`msg-action-btn${copiedMsgIdx === index ? ' copied' : ''}`}
                          aria-label={copiedMsgIdx === index ? '已复制' : '复制内容'}
                          onClick={() => handleCopyMessage(msg, index, isUser)}
                        >
                          {copiedMsgIdx === index ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                          )}
                        </button>
                        {!isUser && msg.turn_id && (
                          <>
                            <button
                              type="button"
                              className={`msg-action-btn msg-feedback-btn${msg.is_liked ? ' liked' : ''}`}
                              aria-label="点赞认可"
                              aria-pressed={Boolean(msg.is_liked)}
                              onClick={() => onTurnFeedback && onTurnFeedback(msg.turn_id, 'like')}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill={msg.is_liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M7 10v12" />
                                <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              className={`msg-action-btn msg-feedback-btn${msg.is_rolled_back ? ' rolled-back' : ''}`}
                              aria-label={msg.is_rolled_back ? '取消撤回并恢复' : '撤回本轮影响'}
                              aria-pressed={Boolean(msg.is_rolled_back)}
                              onClick={() => onTurnFeedback && onTurnFeedback(msg.turn_id, 'toggle_rollback')}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill={msg.is_rolled_back ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M17 14V2" />
                                <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
                              </svg>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="msg-action-btn edit-msg-btn-inline"
                          onClick={handleStartEdit}
                          title={isUser ? '编辑并重发' : '查看并编辑原始流'}
                          aria-label={isUser ? '编辑并重发' : '查看并编辑原始流'}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>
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
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
                <span>Quick Commands</span>
              </span>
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
                    backgroundColor: idx === activeCommandIndex ? 'color-mix(in srgb, var(--accent-pink) 10%, transparent)' : 'transparent',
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
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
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
            style={{ position: 'relative' }}
          >
            {isDragging && (
              <div className="drag-drop-overlay">
                <ImageIcon size={28} />
                <span>松开以添加图片</span>
              </div>
            )}

            {attachmentNotice && (
              <div className="vision-warning-toast" role="status">
                {attachmentNotice}
              </div>
            )}

            {/* 待发送图片与文档/视频附件预览条 */}
            {(selectedImages.length > 0 || selectedAttachments.length > 0) && (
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
                {selectedAttachments.map((att) => (
                  <div key={att.id} className="input-attachment-chip" title={`${att.name} (${formatFileSize(att.size_bytes)})`}>
                    <span className={`input-attachment-badge kind-${att.kind}`}>{getAttachmentBadge(att)}</span>
                    <span className="input-attachment-name">{att.name}</span>
                    <button
                      type="button"
                      className="input-attachment-remove"
                      onClick={() => handleRemoveAttachment(att.id)}
                      title="移除附件"
                      aria-label={`移除附件 ${att.name}`}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 行1：文字输入区 */}
            <textarea
              ref={inputRef}
              className="chat-input"
              placeholder={
                selectedAttachments.length > 0
                  ? '输入对附件的疑问或直接发送...'
                  : selectedImages.length > 0
                  ? '输入对图片的疑问或直接发送...'
                  : 'Chat with tutor...'
              }
              value={inputText}
              onChange={handleInputChange}
              onKeyDown={onInputKeyDown}
              onPaste={handlePaste}
              rows={1}
            />

            {/* 行2：工具栏 */}
            <div className="input-toolbar">
              {/* 左侧：通用附件上传、快捷指令按钮、Token 环与内联文件胶囊 */}
              <div className="input-toolbar-left" style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, flexShrink: 1 }}>
                {/* 通用附件上传按钮（图片 / 视频 / PDF / Word / Excel / 文本） */}
                <label
                  className="image-upload-btn"
                  title={
                    isUploadingAttachment
                      ? '正在解析上传附件...'
                      : '添加附件（图片、视频、PDF、Word、Excel、文本，支持拖拽或粘贴）'
                  }
                  style={{
                    cursor: isUploadingAttachment ? 'wait' : 'pointer',
                    opacity: isUploadingAttachment ? 0.55 : 1
                  }}
                >
                  <input
                    type="file"
                    ref={chatFileInputRef}
                    accept={ATTACHMENT_ACCEPT}
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleImageSelect}
                    disabled={isUploadingAttachment}
                  />
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                  </svg>
                </label>

                <button
                  className="shortcuts-trigger-btn"
                  onClick={() => setShowShortcuts(!showShortcuts)}
                  title="快捷工具"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <line x1="15" y1="8" x2="9" y2="16" />
                  </svg>
                </button>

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

                {/* 内联当前跟踪文件胶囊（VS Code 端，点击 × 可取消当前文件展示） */}
                {isVsCode && selectedFilePath && selectedFilePath !== dismissedFilePath && (
                  <span
                    className="composer-file-chip"
                    title={selectedFilePath}
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    <span className="composer-file-chip-name">
                      {selectedFilePath.split('\\').pop().split('/').pop()}
                    </span>
                    <button
                      type="button"
                      className="composer-file-chip-remove"
                      aria-label="取消跟踪当前文件"
                      title="取消跟踪当前文件"
                      onClick={() => setDismissedFilePath(selectedFilePath)}
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {showShortcuts && (
                  <div className="shortcuts-popover" role="menu" aria-label="快捷指令菜单">
                    <div className="shortcuts-popover-header">
                      <span>快捷指令</span>
                      <span className="shortcuts-popover-hint">点击执行</span>
                    </div>
                    <div className="shortcuts-popover-list">
                      {COMMANDS.map(item => (
                        <button
                          key={item.cmd}
                          type="button"
                          role="menuitem"
                          className="shortcuts-popover-item"
                          onClick={() => {
                            executeSlashCommand(item.cmd);
                            setShowShortcuts(false);
                          }}
                        >
                          <span className="shortcuts-popover-cmd">{item.cmd}</span>
                          <span className="shortcuts-popover-desc">{item.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 右侧：透明无图标权限 + 模型/思考强度双抽屉选择器 + 发送/停止按钮 */}
              <div className="input-toolbar-right">
                <div className="toolbar-selector-anchor" ref={toolbarSelectorRef}>
                  <button
                    type="button"
                    className={`toolbar-model-trigger toolbar-permission-trigger${openToolbarMenu === 'permission' ? ' open' : ''}`}
                    aria-label="切换终端执行权限"
                    aria-expanded={openToolbarMenu === 'permission'}
                    title={`Local Permissions · ${activePermissionOption.label}`}
                    onClick={() => {
                      setShowShortcuts(false);
                      setOpenToolbarMenu(prev => (prev === 'permission' ? null : 'permission'));
                    }}
                  >
                    <span className="toolbar-effort-tag">{activePermissionOption.label}</span>
                    <span className="css-caret-down" aria-hidden="true" />
                  </button>

                  {openToolbarMenu === 'permission' && (
                    <div className="toolbar-permission-popover" role="menu" aria-label="Local Permissions">
                      <div className="toolbar-drawer-header">Local Permissions</div>
                      <div className="toolbar-permission-list">
                        {PERMISSION_MODE_OPTIONS.map((opt) => {
                          const isSelected = opt.value === activePermissionOption.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              className={`toolbar-permission-item${isSelected ? ' active' : ''}`}
                              onClick={() => {
                                if (onPermissionModeChange) onPermissionModeChange(opt.value);
                                setOpenToolbarMenu(null);
                              }}
                            >
                              <div className="toolbar-permission-text">
                                <span className="toolbar-permission-title">{opt.label}</span>
                                <span className="toolbar-permission-desc">{opt.desc}</span>
                              </div>
                              {isSelected && <span className="css-check" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className={`toolbar-model-trigger${openToolbarMenu === 'unified' ? ' open' : ''}`}
                    aria-label="切换模型与思考强度"
                    aria-expanded={openToolbarMenu === 'unified'}
                    title={`${activeModel || activeModelConfig?.name || 'Model'} · ${activeEffortOption.label}`}
                    onClick={() => {
                      setShowShortcuts(false);
                      setOpenToolbarMenu(prev => {
                        const next = prev === 'unified' ? null : 'unified';
                        // 仅打开一级 Model 列表，悬停或点击具体模型后再展开 Thinking effort 二级抽屉（对齐 Antigravity 交互）
                        setHoveredModelId(null);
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

                  {openToolbarMenu === 'unified' && (() => {
                    const subModel = hoveredModelId !== null
                      ? (models?.find(m => m.id === hoveredModelId) || null)
                      : null;
                    const subEffortVal = (subModel?.reasoning_effort || 'auto').toLowerCase();

                    return (
                      <div
                        className={`toolbar-dual-drawer-wrap${subModel ? ' has-subdrawer' : ''}`}
                        role="menu"
                        onMouseLeave={() => setHoveredModelId(null)}
                      >
                        {/* 左翼二级抽屉：空间充足时紧贴 2px 展开，空间不足时优雅叠放于一级菜单之上 */}
                        {subModel && (
                          <div
                            className="toolbar-effort-subdrawer"
                            role="menu"
                            aria-label="Thinking effort"
                            style={{
                              '--subdrawer-top': `${hoveredModelTop}px`,
                              '--subdrawer-overlap': `${subDrawerOverlap}px`,
                            }}
                          >
                            <div className="toolbar-drawer-header toolbar-subdrawer-header">
                              <button
                                type="button"
                                className="toolbar-mobile-back-btn"
                                onClick={() => setHoveredModelId(null)}
                                aria-label="返回模型列表"
                              >
                                ‹ Model
                              </button>
                              <span style={{ whiteSpace: 'nowrap' }}>Thinking effort</span>
                            </div>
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
                                      setHoveredModelId(null);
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
                                    onMouseEnter={(e) => {
                                      if (typeof window !== 'undefined' && window.innerWidth <= 640) return;
                                      setHoveredModelId(m.id);
                                      const rowEl = e.currentTarget;
                                      const wrapEl = rowEl.closest('.toolbar-dual-drawer-wrap');
                                      if (wrapEl) {
                                        const rowRect = rowEl.getBoundingClientRect();
                                        const wrapRect = wrapEl.getBoundingClientRect();
                                        const rawTop = Math.round(rowRect.top - wrapRect.top);
                                        const maxTop = Math.max(0, Math.round(wrapRect.height - 196));
                                        setHoveredModelTop(Math.max(0, Math.min(rawTop, maxTop)));
                                        const subWidth = 152;
                                        const neededLeft = wrapRect.left - 2 - subWidth;
                                        const overlap = neededLeft < 10 ? Math.min(Math.round(10 - neededLeft), Math.max(0, Math.round(wrapRect.width - 24))) : 0;
                                        setSubDrawerOverlap(overlap);
                                      }
                                    }}
                                    onClick={(e) => {
                                      // 移动端/窄屏下点击展开叠放式思考强度子菜单，桌面端点击直接切换模型
                                      if (typeof window !== 'undefined' && window.innerWidth <= 640) {
                                        setHoveredModelId(m.id);
                                        const rowEl = e.currentTarget;
                                        const wrapEl = rowEl.closest('.toolbar-dual-drawer-wrap');
                                        if (wrapEl) {
                                          const rowRect = rowEl.getBoundingClientRect();
                                          const wrapRect = wrapEl.getBoundingClientRect();
                                          const rawTop = Math.round(rowRect.top - wrapRect.top);
                                          const maxTop = Math.max(0, Math.round(wrapRect.height - 196));
                                          setHoveredModelTop(Math.max(0, Math.min(rawTop, maxTop)));
                                          const subWidth = 152;
                                          const neededLeft = wrapRect.left - 2 - subWidth;
                                          const overlap = neededLeft < 10 ? Math.min(Math.round(10 - neededLeft), Math.max(0, Math.round(wrapRect.width - 24))) : 0;
                                          setSubDrawerOverlap(overlap);
                                        }
                                        if (onModelChange && !isCurrent) {
                                          onModelChange(m.id);
                                        }
                                        return;
                                      }
                                      setHoveredModelId(null);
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
                    disabled={(!inputText.trim() && selectedImages.length === 0 && selectedAttachments.length === 0) || isUploadingAttachment}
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

          {/* UI 2.0 Phase 3 (ISSUE-80): 底部极简实时遥测条 */}
          {(() => {
            const turnCount = (messages || []).filter((m) => m && m.role === 'user').length;
            const pctVal = maxTokens > 0 ? Math.min(100, (totalTokens / maxTokens) * 100) : 0;
            const pctText = pctVal < 1 && pctVal > 0 ? pctVal.toFixed(1) : Math.round(pctVal).toString();
            const fmtTok = formatTokenCount;
            return (
              <div className="composer-telemetry-bar" aria-label="实时会话遥测">
                <span className="telemetry-item">{turnCount} 轮</span>
                <span className="telemetry-sep" aria-hidden="true">·</span>
                <span
                  className="telemetry-item"
                  title={`上下文占用: ${totalTokens} / ${maxTokens} tokens`}
                >
                  上下文 {pctText}% ({fmtTok(totalTokens)}/{fmtTok(maxTokens)})
                </span>
                {(isStreaming || liveTokPerSec > 0) && (
                  <>
                    <span className="telemetry-sep" aria-hidden="true">·</span>
                    <span className={`telemetry-item${isStreaming ? ' streaming' : ''}`}>
                      {isStreaming && <span className="telemetry-live-dot" aria-hidden="true" />}
                      {liveTokPerSec > 0 ? `${liveTokPerSec} tok/s` : '生成中...'}
                    </span>
                  </>
                )}
              </div>
            );
          })()}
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
