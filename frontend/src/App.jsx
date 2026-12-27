import { API_BASE } from './config';
import React, { useState, useEffect, useRef } from 'react';
import { dispatchSystemCommand } from './services/commandDispatcher';
import { executeRecursiveRollback } from './services/rollbackService';
import ChatPanel from './components/ChatPanel';
import LeftSidebar from './components/layout/LeftSidebar';
import RightWorkbench, { DEFAULT_WORKBENCH_TABS } from './components/workbench/RightWorkbench';
import { LAUNCHABLE_WORKBENCH_TABS } from './components/workbench/workbenchRegistry';
import TutorStatusTabPanel from './components/workbench/TutorStatusTabPanel';
import CourseOutlineTabPanel from './components/workbench/CourseOutlineTabPanel';
import MemoryHubTabPanel from './components/workbench/MemoryHubTabPanel';
import PayloadTabPanel from './components/workbench/PayloadTabPanel';
import CuratorChatPanel from './components/workbench/CuratorChatPanel';
import ChangesTabPanel from './components/workbench/ChangesTabPanel';
import BackupTabPanel from './components/workbench/BackupTabPanel';
import AppearanceTabPanel from './components/workbench/AppearanceTabPanel';
import ModelConfigTabPanel from './components/workbench/ModelConfigTabPanel';
import CropModal from './components/CropModal';
import PreviewEditModal from './components/PreviewEditModal';

const DatabaseViewer = React.lazy(() => import('./components/DatabaseViewer'));
const KnowledgeLibraryModal = React.lazy(() => import('./components/KnowledgeLibraryModal'));

import { COMMANDS, isTeachingStudyCommand } from './constants/commands';
import { useComposerController } from './hooks/useComposerController';
import { useColumnResize } from './hooks/useColumnResize';
import { useAutoHideScrollbars } from './hooks/useAutoHideScrollbars';
import { useAppearancePreferences } from './hooks/useAppearancePreferences';

const _getNowStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};



const TIPS_LIST = [
  "可以在对话框输入 / 开头的指令来触发特殊事件哦~",
  "媚吻锋不仅是你的修行导师，还是个爱吃醋的小狐狸。",
  "右侧边栏可以随时切换大纲状态、UI设置和API配置。",
  "如果不喜欢当前的回答风格，可以随时切换导师的人设（精简/原版）。",
  "知识库已内置轻量本地向量库 ChromaDB，并支持对接外部标准 RAG 接口。",
  "您可以上传自定义的背景图片，或者调整毛玻璃特效的开关。",
  "点击左上角的数据库图标，可以实时查看当前的记忆体状态。",
  "不同的代理站点可能不支持获取可用模型列表，可以尝试手动输入模型名称。",
  "开发这个插件是为了让你在学习编程的路上不再孤单~",
  "API 配置源可以随时切换，并记得填写你自己的 API Key！"
];

export default function App() {
  useAutoHideScrollbars();
  const [sessions, setSessions] = useState([]);

  // 后端加载与超时状态
  const [isBackendReady, setIsBackendReady] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // 'connecting', 'restarting', 'timeout', 'failed'
  const [pollingCount, setPollingCount] = useState(0);
  const [currentTip, setCurrentTip] = useState(TIPS_LIST[0]);

  const [activeSessionId, setActiveSessionId] = useState('');
  const [messages, setMessages] = useState([]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const abortControllerRef = useRef(null);
  const pendingAutoTitleSessionIdRef = useRef(null);
  const autoTitledSessionsRef = useRef(new Set());
  // 检测是否在 VS Code 插件环境或窄屏/移动端环境中运行 (ISSUE-82 & ISSUE-83)
  const isVsCode = new URLSearchParams(window.location.search).get('env') === 'vscode';
  const [isCompactViewport, setIsCompactViewport] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isVsCode || window.innerWidth <= 900;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleResize = () => {
      setIsCompactViewport(isVsCode || window.innerWidth <= 900);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isVsCode]);

  const [showDbViewer, setShowDbViewer] = useState(false);
  const [showKnowledgeLibrary, setShowKnowledgeLibrary] = useState(false);
  const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isVsCode || window.innerWidth <= 900;
  });
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isVsCode || window.innerWidth <= 900;
  });
  const [openRightTabs, setOpenRightTabs] = useState(DEFAULT_WORKBENCH_TABS);
  const [workbenchFullscreen, setWorkbenchFullscreen] = useState(false);
  const [changesTarget, setChangesTarget] = useState(null);

  const openOrFocusRightTab = (tabId) => {
    setOpenRightTabs((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
    setActiveRightTab(tabId);
    setRightPanelCollapsed(false);
    setShowMobileStatus(true);
    if (isCompactViewport) {
      setLeftSidebarCollapsed(true);
    }
  };

  const handleToggleLeftSidebar = () => {
    setLeftSidebarCollapsed((prev) => {
      const nextCollapsed = !prev;
      if (!nextCollapsed && isCompactViewport) {
        setRightPanelCollapsed(true);
        setShowMobileStatus(false);
      }
      return nextCollapsed;
    });
  };

  const handleToggleRightPanel = () => {
    setRightPanelCollapsed((prev) => {
      const nextCollapsed = !prev;
      if (isCompactViewport) {
        setShowMobileStatus(!nextCollapsed);
        if (!nextCollapsed) {
          setLeftSidebarCollapsed(true);
        }
      }
      return nextCollapsed;
    });
  };

  const closeRightTab = (tabId) => {
    setOpenRightTabs((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.indexOf(tabId);
      const next = prev.filter((id) => id !== tabId);
      if (activeRightTab === tabId) {
        setActiveRightTab(next[Math.max(0, idx - 1)] || next[0]);
      }
      return next;
    });
  };

  const reorderRightTabs = (fromTabId, toTabId) => {
    setOpenRightTabs((prev) => {
      const fromIdx = prev.indexOf(fromTabId);
      const toIdx = prev.indexOf(toTabId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleLaunchWorkbenchModule = (moduleId) => {
    if (LAUNCHABLE_WORKBENCH_TABS.has(moduleId)) {
      openOrFocusRightTab(moduleId);
      return;
    }
    if (moduleId === 'assignments') {
      openOrFocusRightTab('outline');
    }
  };
  const {
    leftWidth,
    rightWidth,
    draggingSide,
    startLeftResize,
    startRightResize,
    resetLeftWidth,
    resetRightWidth,
  } = useColumnResize({ leftCollapsed: leftSidebarCollapsed, rightCollapsed: rightPanelCollapsed });
  const [initialDbTable, setInitialDbTable] = useState(null);
  const [autoSummarize, setAutoSummarize] = useState(() => localStorage.getItem('classroom_auto_summarize') !== 'false');
  const [permissionMode, setPermissionMode] = useState(() => {
    const saved = localStorage.getItem('classroom_permission_mode');
    return ['review', 'auto', 'turbo'].includes(saved) ? saved : 'review';
  });
  const handlePermissionModeChange = (mode) => {
    const safeMode = ['review', 'auto', 'turbo'].includes(mode) ? mode : 'review';
    setPermissionMode(safeMode);
    localStorage.setItem('classroom_permission_mode', safeMode);
  };
  const [memoryStatus, setMemoryStatus] = useState({
    uncompacted_count: 0,
    cross_session_uncompacted_count: 0,
    threshold: 10,
    total_diaries: 0,
    recent_diaries: []
  });
  const [isSummarizingMemory, setIsSummarizingMemory] = useState(false);
  const [showMobileStatus, setShowMobileStatus] = useState(false);
  const [showSessionList, setShowSessionList] = useState(false);
  const appearance = useAppearancePreferences();
  const {
    theme,
    toggleTheme,
    fontPreset,
    userDisplayName,
    tutorDisplayName,
    handleBgUpload,
    enableBlur,
    containerStyle,
  } = appearance;

  const syncSessionToBackend = async (session) => {
    try {
      await fetch(`${API_BASE}/api/chat/sessions/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: session.id,
          title: session.title,
          messages: session.messages
        })
      });
    } catch (e) {
      console.error('Failed to sync session to backend:', e);
    }
  };

  // 同步当前会话的消息列表到 sessions 以及后端数据库
  useEffect(() => {
    if (!activeSessionId || sessions.length === 0) return;

    const currentSession = sessions.find(s => s.id === activeSessionId);
    if (!currentSession) return;

    if (JSON.stringify(currentSession.messages) === JSON.stringify(messages)) {
      return;
    }

    let updatedTitle = currentSession.title;
    if (updatedTitle === '默认会话' || updatedTitle === '新对话') {
      const firstUserMsg = messages.find(m => m.role === 'user');
      if (firstUserMsg) {
        updatedTitle = firstUserMsg.content.slice(0, 15) + (firstUserMsg.content.length > 15 ? '...' : '');
      }
    }

    const updatedSession = { ...currentSession, messages, title: updatedTitle };

    setSessions(prevSessions => prevSessions.map(s => s.id === activeSessionId ? updatedSession : s));
    syncSessionToBackend(updatedSession);
  }, [messages, activeSessionId]);

  // 新建会话首轮回复完成后，后台静默调用 LLM 自动提炼简洁标题
  useEffect(() => {
    if (isStreaming || !activeSessionId || activeSessionId === 'openclaw_trio_chat') return;
    if (pendingAutoTitleSessionIdRef.current !== activeSessionId) return;
    if (autoTitledSessionsRef.current.has(activeSessionId)) return;

    const userMsgs = messages.filter(m => m && m.role === 'user' && String(m.content || '').trim());
    if (userMsgs.length === 0) return;

    const firstUserText = String(userMsgs[0].content || '').trim();
    const firstAssistant = messages.find((m, idx) => idx > messages.indexOf(userMsgs[0]) && m && m.role === 'assistant');
    const firstAssistantText = typeof firstAssistant?.content === 'string' ? firstAssistant.content : '';

    pendingAutoTitleSessionIdRef.current = null;
    autoTitledSessionsRef.current.add(activeSessionId);
    const targetSessionId = activeSessionId;

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/chat/sessions/${encodeURIComponent(targetSessionId)}/auto_title`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_message: firstUserText,
            assistant_reply: firstAssistantText,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.title) {
          setSessions(prev => prev.map(s => (s.id === targetSessionId ? { ...s, title: data.title } : s)));
        }
      } catch (err) {
        console.error('Auto-title request failed:', err);
      }
    })();
  }, [isStreaming, activeSessionId, messages]);

  const handleSwitchSession = (sessionId) => {
    if (isStreaming) return;
    const session = sessions.find(s => s.id === sessionId);
    if (session) {
      setActiveSessionId(sessionId);
      localStorage.setItem('mei_wenfeng_classroom_active_session_id', sessionId);
      setMessages(session.messages);
      triggerScrollToBottom();
    }
  };

  const fetchDynamicGreeting = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/greeting`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.content) {
          return {
            role: 'assistant',
            content: data.content,
            timestamp: data.timestamp || _getNowStr()
          };
        }
      }
    } catch (err) {
      console.warn('Failed to fetch dynamic greeting, fallback to ambient preset:', err);
    }
    return {
      role: 'assistant',
      content: '*（案前热气袅袅煨着白桃乌龙，她手捧戏折子，回眸嫣然一笑，自然挽住你的手腕）*“夫君，你可算来了。今天咱们从哪段开始学？”',
      timestamp: _getNowStr()
    };
  };

  const handleNewSession = async () => {
    if (isStreaming) return;
    const newId = Date.now().toString();
    const greetingMsg = await fetchDynamicGreeting();
    const newSession = {
      id: newId,
      title: '新对话',
      messages: [greetingMsg]
    };

    setSessions(prev => [newSession, ...prev]);
    setActiveSessionId(newId);
    pendingAutoTitleSessionIdRef.current = newId;
    localStorage.setItem('mei_wenfeng_classroom_active_session_id', newId);
    setMessages(newSession.messages);
    triggerScrollToBottom();
    await syncSessionToBackend(newSession);
  };

  const handleRenameSession = async (sessionId, nextTitle) => {
    const cleanTitle = String(nextTitle || '').trim().slice(0, 80);
    if (!cleanTitle || sessionId === 'openclaw_trio_chat') return;
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: cleanTitle } : s)));
    try {
      await fetch(`${API_BASE}/api/chat/sessions/${encodeURIComponent(sessionId)}/title`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: cleanTitle }),
      });
    } catch (err) {
      console.error('Failed to rename session on backend:', err);
    }
  };

  const handleDeleteSession = async (sessionId, e) => {
    if (e) e.stopPropagation();
    if (isStreaming) return;

    const filtered = sessions.filter(s => s.id !== sessionId);
    let nextSessions = filtered;

    try {
      await fetch(`${API_BASE}/api/chat/sessions/${sessionId}`, {
        method: 'DELETE'
      });
    } catch (err) {
      console.error('Failed to delete session on backend:', err);
    }

    if (filtered.length === 0) {
      const defaultId = Date.now().toString();
      const greetingMsg = await fetchDynamicGreeting();
      const defaultSess = {
        id: defaultId,
        title: '默认会话',
        messages: [greetingMsg]
      };
      nextSessions = [defaultSess];
      await syncSessionToBackend(defaultSess);
    }

    setSessions(nextSessions);

    if (activeSessionId === sessionId) {
      const nextActiveId = nextSessions[0].id;
      setActiveSessionId(nextActiveId);
      localStorage.setItem('mei_wenfeng_classroom_active_session_id', nextActiveId);
      setMessages(nextSessions[0].messages);
      triggerScrollToBottom();
    }
  };

  const handleEditAndResend = async (index, newContent) => {
    if (isStreaming || isRollingBack) return;
    setIsRollingBack(true);

    try {
      // 1. 递归倒序逐轮回滚后端数据库及向量库记忆（LIFO）
      const rollbackResult = await executeRecursiveRollback({
        messages,
        index,
        activeSessionId,
        apiBase: API_BASE
      });

      if (!rollbackResult.success) {
        alert(rollbackResult.error);
        return;
      }

      // 同步刷新状态栏（好感度、课时进度、待办作业与资料树）及记忆状态 (Bug #67)
      fetchStatus();
      fetchMemoryStatus();

      // 2. 截断到 index
      const truncated = rollbackResult.remainingMessages.slice(0, index);
      const originalImages = messages[index]?.images;

      if (!originalImages || originalImages.length === 0) {
        setMessages(truncated);
        const handled = await dispatchSystemCommand(newContent, {
          setMessages,
          API_BASE,
          getNowStr: _getNowStr
        });
        if (handled) return;
      }

      const editedMessage = {
        role: 'user',
        content: newContent,
        ...(originalImages && originalImages.length > 0 ? { images: originalImages } : {})
      };
      const nextMessages = [...truncated, editedMessage];

      setMessages(nextMessages);
      triggerScrollToBottom();
      await triggerAIResponse(nextMessages);
    } finally {
      setIsRollingBack(false);
    }
  };

  const handleEditAiMessage = (index, newContent) => {
    if (isStreaming) return;

    // 仅更新该条 AI 消息的内容，并删除旧的 blocks，强制让渲染器从新的 content 重新解析
    const nextMessages = [...messages];
    nextMessages[index] = { ...nextMessages[index], content: newContent };
    delete nextMessages[index].blocks;

    setMessages(nextMessages);
  };

  // 内心独白
  const [currentThought, setCurrentThought] = useState('暂时没有想法...');

  // 当消息列表更新或切换会话时，自动解析最近一次的内心独白
  useEffect(() => {
    if (messages && messages.length > 0) {
      const lastAsst = [...messages].reverse().find(m => m.role === 'assistant');
      if (lastAsst) {
        let textToParse = lastAsst.content || (lastAsst.blocks ? lastAsst.blocks.map(b => b.text || '').join('') : '');
        let cleanText = textToParse.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '');
        const thoughtMatch = cleanText.match(/<monologue>((?:(?!<monologue>)[\s\S])*?)(?:<\/monologue>|$)/g) || cleanText.match(/【此刻内心】[：:]\s*[（(]([\s\S]*?)[)）]/g);
        if (thoughtMatch && thoughtMatch.length > 0) {
          const lastThought = thoughtMatch[thoughtMatch.length - 1];
          const innerMatch = lastThought.match(/<monologue>((?:(?!<monologue>)[\s\S])*?)(?:<\/monologue>|$)/) || lastThought.match(/[（(]([\s\S]*?)[)）]/);
          if (innerMatch) {
            setCurrentThought(innerMatch[1].trim());
          }
        }
      }
    }
  }, [messages, activeSessionId]);

  // 头像裁剪相关
  const storedUser = localStorage.getItem('user_avatar');
  const initialUser = (storedUser === '🎓' || !storedUser) ? 'default_student' : storedUser;
  const storedAssistant = localStorage.getItem('assistant_avatar');
  const initialAssistant = (storedAssistant === '🦊' || !storedAssistant) ? 'default_tutor' : storedAssistant;
  const storedCurator = localStorage.getItem('curator_avatar');
  const initialCurator = storedCurator || 'default_curator';

  const [userAvatar, setUserAvatar] = useState(initialUser);
  const [assistantAvatar, setAssistantAvatar] = useState(initialAssistant);
  const [curatorAvatar, setCuratorAvatar] = useState(initialCurator);
  const [cropTarget, setCropTarget] = useState('user');
  const [showCropModal, setShowCropModal] = useState(false);
  const [imageSrc, setImageSrc] = useState(null);
  const fileInputRef = useRef(null);

  const bgFileInputRef = useRef(null);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setImageSrc(reader.result);
        setShowCropModal(true);
      });
      reader.readAsDataURL(e.target.files[0]);
      e.target.value = null; // reset
    }
  };

  const handleSaveCrop = (croppedImage) => {
    if (cropTarget === 'user') {
      setUserAvatar(croppedImage);
      localStorage.setItem('user_avatar', croppedImage);
    } else if (cropTarget === 'curator') {
      setCuratorAvatar(croppedImage);
      localStorage.setItem('curator_avatar', croppedImage);
    } else {
      setAssistantAvatar(croppedImage);
      localStorage.setItem('assistant_avatar', croppedImage);
    }
    setShowCropModal(false);
    setImageSrc(null);
  };

  const handleResetAvatar = (target) => {
    if (target === 'user') {
      localStorage.removeItem('user_avatar');
      setUserAvatar('default_student');
    } else if (target === 'curator') {
      localStorage.removeItem('curator_avatar');
      setCuratorAvatar('default_curator');
    } else {
      localStorage.removeItem('assistant_avatar');
      setAssistantAvatar('default_tutor');
    }
  };

  const [maxTokens, setMaxTokens] = useState(parseInt(localStorage.getItem('max_tokens')) || 8192);
  const handleMaxTokensChange = (e) => {
    const val = parseInt(e.target.value) || 0;
    setMaxTokens(val);
    localStorage.setItem('max_tokens', val.toString());
  };

  // 状态与配置
  const [activeModel, setActiveModel] = useState('DeepSeek (在线)');
  const [activeSubModel, setActiveSubModel] = useState('');
  const [models, setModels] = useState([]);
  const [courseProgress, setCourseProgress] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [assignmentBacklogBlocked, setAssignmentBacklogBlocked] = useState(false);
  const [libraryInitialTarget, setLibraryInitialTarget] = useState({ filePath: null, mode: 'preview', assignment: null });
  const [affection, setAffection] = useState(100);
  const [socialStatus, setSocialStatus] = useState(50);
  const [socialSkills, setSocialSkills] = useState(50);
  const [refractoryPeriod, setRefractoryPeriod] = useState(0);
  const [personaType, setPersonaType] = useState(localStorage.getItem('persona_type') || 'simplified');
  const [atmosphereMode, setAtmosphereMode] = useState(localStorage.getItem('atmosphere_mode') || 'daily');

  // Mission, Course Lock & Knowledge Tree states
  const [mission, setMission] = useState({ current_mission: "未知目标", is_drafting: false, draft_details: null });
  const [knowledgeTree, setKnowledgeTree] = useState([]);
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('default');
  const [activeCourseId, setActiveCourseId] = useState('default');
  const [isInLesson, setIsInLesson] = useState(false);
  const [previewModal, setPreviewModal] = useState(null); // { path: '', content: '' }

  const [activeRightTab, setActiveRightTab] = useState('status');
  const [chatSelectedImages, setChatSelectedImages] = useState([]);

  const handlePersonaTypeChange = (type) => {
    if (type === personaType) return;
    setPersonaType(type);
    localStorage.setItem('persona_type', type);
    setMessages(prev => [
      ...prev,
      { role: 'system_info', content: `[人设切换] 已切换导师人设为：${type === 'simplified' ? '精简人设' : '原版人设'}` }
    ]);
  };

  const handleAtmosphereModeChange = (mode) => {
    if (mode === atmosphereMode) return;
    setAtmosphereMode(mode);
    localStorage.setItem('atmosphere_mode', mode);
    setMessages(prev => [
      ...prev,
      { role: 'system_info', content: `[模式切换] 已切换氛围模式为：${mode === 'study' ? '研学模式' : '生活模式'}` }
    ]);
  };

  // 角色本地图片包列表 (兼容状态)
  const [avatarList, setAvatarList] = useState([]);

  // 真实本地文件系统挂载路径和选定状态
  const [rootPath, setRootPath] = useState('D:/MeiWenfeng-Classroom');
  const [selectedFilePath, setSelectedFilePath] = React.useState(null);
  
  // BashTool HITL state
  const [pendingApproval, setPendingApproval] = React.useState(null);
  const [pendingAtmospherePrompt, setPendingAtmospherePrompt] = useState(null);
  const [selectedFileContent, setSelectedFileContent] = useState('');

  // 输入与斜杠指令深模块控制器 (useComposerController)
  const composerCtrl = useComposerController({
    onSend: () => sendMessage(),
    pendingAtmospherePrompt,
    onCancelAtmospherePrompt: () => handleCancelAtmospherePrompt(),
  });
  const {
    inputText,
    setInputText,
    inputRef,
    showCommandList,
    setShowCommandList,
    filteredCommands,
    activeCommandIndex,
    selectCommand,
    handleInputChange,
    handleKeyDown,
  } = composerCtrl;

  const chatEndRef = useRef(null);
  const [scrollToBottomSignal, setScrollToBottomSignal] = useState(0);
  const triggerScrollToBottom = () => setScrollToBottomSignal((n) => n + 1);

  // 初始化拉取状态与历史会话
  useEffect(() => {
    if (!isBackendReady) return;

    const loadSessions = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/chat/sessions`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            setSessions(data);
            const savedActive = localStorage.getItem('mei_wenfeng_classroom_active_session_id');
            const activeId = (savedActive && data.some(s => s.id === savedActive)) ? savedActive : data[0].id;
            setActiveSessionId(activeId);
            const activeSess = data.find(s => s.id === activeId) || data[0];
            setMessages(activeSess.messages || []);

            // Check for long-term decay
            try {
              const decayRes = await fetch(`${API_BASE}/api/chat/check_decay`);
              if (decayRes.ok) {
                const decayData = await decayRes.json();
                if (decayData.needed) {
                  setMessages(prev => [...prev, {
                    role: 'system_info',
                    type: 'decay_prompt',
                    content: '好久不见，导师需要重新整理先前的学习档案，是否立即执行？(建议切换至高性价比模型)'
                  }]);
                }
              }
            } catch(e) {
              console.error('Failed to check decay:', e);
            }
          } else {
            const defaultId = Date.now().toString();
            const greetingMsg = await fetchDynamicGreeting();
            const defaultSess = {
              id: defaultId,
              title: '默认会话',
              messages: [greetingMsg]
            };
            setSessions([defaultSess]);
            setActiveSessionId(defaultId);
            setMessages(defaultSess.messages);
            await syncSessionToBackend(defaultSess);
          }
        }
      } catch (e) {
        console.error('Failed to load sessions from backend:', e);
      }
    };
    loadSessions();

    fetchStatus();
    fetchModels();
    fetchAvatars();
  }, [isBackendReady]);

  const [cursorLine, setCursorLine] = useState(1);
  const [selectionStartLine, setSelectionStartLine] = useState(0);
  const [selectionEndLine, setSelectionEndLine] = useState(0);
  const [selectedText, setSelectedText] = useState('');


  // Tips 轮播
  useEffect(() => {
    if (isBackendReady) return;
    const interval = setInterval(() => {
      setCurrentTip(TIPS_LIST[Math.floor(Math.random() * TIPS_LIST.length)]);
    }, 8000);
    return () => clearInterval(interval);
  }, [isBackendReady]);

  // 后端状态探测轮询
  useEffect(() => {
    if (isBackendReady) return;

    const checkBackend = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/chat/status`, {
          method: 'GET',
        });
        if (res.ok) {
          setIsBackendReady(true);
        } else {
          throw new Error("Not OK");
        }
      } catch (err) {
        setPollingCount(prev => prev + 1);
      }
    };

    const timer = setTimeout(checkBackend, 2000);
    return () => clearTimeout(timer);
  }, [isBackendReady, pollingCount, connectionStatus]);

  // 处理超时与重试状态流转
  useEffect(() => {
    if (isBackendReady) return;
    // 30秒大约是 15 次轮询
    if (pollingCount > 15) {
      if (connectionStatus === 'connecting') {
        setConnectionStatus('timeout');
      } else if (connectionStatus === 'restarting') {
        setConnectionStatus('failed');
      }
    }
  }, [pollingCount, isBackendReady, connectionStatus]);

  // 监听来自 VS Code 插件的消息
  useEffect(() => {
    const handleMessage = (event) => {
      const message = event.data;
      if (message.type === 'activeFileChanged' || message.type === 'cursorMoved') {
        if (message.filePath !== undefined) setSelectedFilePath(message.filePath);
        if (message.cursorLine !== undefined) setCursorLine(message.cursorLine);
        if (message.selectionStartLine !== undefined) setSelectionStartLine(message.selectionStartLine);
        if (message.selectionEndLine !== undefined) setSelectionEndLine(message.selectionEndLine);
        if (message.selectedText !== undefined) setSelectedText(message.selectedText);
      }
    };
    window.addEventListener('message', handleMessage);

    // 通知 VS Code 插件 Webview 已经准备好，可以发送当前活动的编辑器信息
    if (isVsCode) {
      window.parent.postMessage({ type: 'webviewReady' }, '*');
    }

    return () => window.removeEventListener('message', handleMessage);
  }, [isVsCode]);

  const fetchStatus = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/status`);
      if (res.ok) {
        const data = await res.json();
        setAffection(data.affection);
        if (typeof data.social_status === 'number') setSocialStatus(data.social_status);
        if (typeof data.social_skills === 'number') setSocialSkills(data.social_skills);
        if (typeof data.refractory_period === 'number') setRefractoryPeriod(data.refractory_period);
        setActiveModel(data.active_model);
        setActiveSubModel(data.active_sub_model || '');
        setCourseProgress(data.course_progress || []);
        setAssignments(data.assignments || []);
        setAssignmentBacklogBlocked(Boolean(data.assignment_backlog_blocked));
        setCourses(data.courses || []);
        if (data.selected_course_id) setSelectedCourseId(data.selected_course_id);
        if (data.active_course_id) setActiveCourseId(data.active_course_id);
        if (typeof data.is_in_lesson === 'boolean') setIsInLesson(data.is_in_lesson);
        if (data.mission) setMission(data.mission);
        if (data.knowledge_tree) setKnowledgeTree(data.knowledge_tree);
      }
    } catch (e) {
      console.error('Failed to fetch status:', e);
    }
  };

  const handleSelectCourse = async (courseId) => {
    if (isInLesson || mission?.is_drafting) return;
    try {
      const res = await fetch(`${API_BASE}/api/chat/course/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course_id: courseId }),
      });
      if (res.ok || res.status === 409) {
        await fetchStatus();
      }
    } catch (e) {
      console.error('Failed to select course:', e);
    }
  };

  const handleSelectLesson = async (lessonItem) => {
    if (!lessonItem || isStreaming || mission?.is_drafting) return;
    if (isInLesson && lessonItem.status === 'active') return;
    const targetCourseId = (isInLesson ? activeCourseId : selectedCourseId) || 'default';
    try {
      const res = await fetch(`${API_BASE}/api/chat/course/lesson/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_id: targetCourseId,
          lesson_id: lessonItem.id,
          lesson_no: lessonItem.lesson_no,
        }),
      });
      if (!res.ok) return;
      await fetchStatus();
      await executeSlashCommand('/lesson');
    } catch (e) {
      console.error('Failed to select lesson:', e);
    }
  };

  const fetchMemoryStatus = async (sessionIdOverride = undefined) => {
    try {
      const targetSessionId = sessionIdOverride !== undefined ? sessionIdOverride : activeSessionId;
      const query = targetSessionId ? `?session_id=${encodeURIComponent(targetSessionId)}` : '';
      const res = await fetch(`${API_BASE}/api/chat/memory/status${query}`);
      if (res.ok) {
        const data = await res.json();
        setMemoryStatus({
          uncompacted_count: data.uncompacted_count ?? 0,
          cross_session_uncompacted_count: data.cross_session_uncompacted_count ?? 0,
          threshold: data.threshold ?? 10,
          total_diaries: data.total_diaries ?? 0,
          recent_diaries: data.recent_diaries ?? []
        });
      }
    } catch (err) {
      console.error('Failed to fetch memory status:', err);
    }
  };

  // 会话切换或新建（且 activeSessionId 已就绪）时刷新跨会话未归档计数，避免启动空 session_id 误弹提醒 (Bug #73 & #76)
  useEffect(() => {
    if (!isBackendReady || !activeSessionId) return;
    fetchMemoryStatus(activeSessionId);
  }, [isBackendReady, activeSessionId]);

  const handleSummarizeMemory = async () => {
    if (isSummarizingMemory) return;
    setIsSummarizingMemory(true);
    try {
      const res = await fetch(`${API_BASE}/api/chat/memory/summarize`, {
        method: 'POST'
      });
      if (res.ok) {
        await fetchMemoryStatus();
      }
    } catch (err) {
      console.error('Failed to summarize memory:', err);
    } finally {
      setIsSummarizingMemory(false);
    }
  };

  const handleToggleAutoSummarize = async () => {
    const nextVal = !autoSummarize;
    setAutoSummarize(nextVal);
    localStorage.setItem('classroom_auto_summarize', String(nextVal));

    if (nextVal) {
      // 切回自动模式时，若未整理篇数达到阈值，立即追平整理
      try {
        const res = await fetch(`${API_BASE}/api/chat/memory/status`);
        if (res.ok) {
          const data = await res.json();
          setMemoryStatus({
            uncompacted_count: data.uncompacted_count ?? 0,
            cross_session_uncompacted_count: data.cross_session_uncompacted_count ?? 0,
            threshold: data.threshold ?? 10,
            total_diaries: data.total_diaries ?? 0,
            recent_diaries: data.recent_diaries ?? []
          });
          if ((data.uncompacted_count ?? 0) >= (data.threshold ?? 10)) {
            setIsSummarizingMemory(true);
            const sumRes = await fetch(`${API_BASE}/api/chat/memory/summarize`, { method: 'POST' });
            if (sumRes.ok) {
              await fetchMemoryStatus();
            }
            setIsSummarizingMemory(false);
          }
        }
      } catch (err) {
        console.error('Catch-up summarization error:', err);
        setIsSummarizingMemory(false);
      }
    }
  };

  const fetchModels = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/models`);
      if (res.ok) {
        const data = await res.json();
        setModels(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error('Failed to fetch models:', e);
    }
  };

  const fetchAvatars = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/images`);
      if (res.ok) {
        const data = await res.json();
        setAvatarList(data);
      }
    } catch (e) {
      console.error('Failed to fetch avatars:', e);
    }
  };

  // 处理模型配置源变更后的统一同步回调（供 ModelConfigTabPanel 调用）
  const handleModelsMutated = async ({ activeModel: nextActiveModel, refreshStatus = false, systemMessage } = {}) => {
    if (nextActiveModel) setActiveModel(nextActiveModel);
    await fetchModels();
    if (refreshStatus) {
      fetchStatus();
      fetchMemoryStatus();
    }
    if (systemMessage) {
      setMessages(prev => [...prev, { role: 'system_info', content: systemMessage }]);
    }
  };

  // 处理右侧面板与输入框的基础模型切换
  const handleModelChange = async (modelId) => {
    const switchedObj = models.find(m => m.id === parseInt(modelId, 10));
    if (switchedObj && switchedObj.supports_vision === 0 && chatSelectedImages.length > 0) {
      const confirmed = window.confirm("当前待发列表中包含图片，目标模型不支持识图，切换将移除已选图片，是否继续？");
      if (!confirmed) {
        return;
      }
      setChatSelectedImages([]);
    }

    try {
      const res = await fetch(`${API_BASE}/api/chat/switch_model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: modelId })
      });
      if (res.ok) {
        const data = await res.json();
        await handleModelsMutated({
          activeModel: data.active_model,
          refreshStatus: true,
          systemMessage: `已成功切换配置源至: ${data.active_model}`
        });
      }
    } catch (e) {
      console.error('Failed to switch model:', e);
    }
  };

  // 按指定模型（默认当前激活模型）持久化主对话思考强度 (auto / off / low / medium / high)
  const handleReasoningEffortChange = async (effort, explicitModelId = null) => {
    const activeObj = models.find(m => m.name === activeModel || m.is_active === 1);
    const targetId = explicitModelId !== null && explicitModelId !== undefined
      ? explicitModelId
      : (activeObj ? activeObj.id : null);
    if (targetId !== null) {
      setModels(prev => prev.map(m => (m.id === targetId ? { ...m, reasoning_effort: effort } : m)));
    }
    try {
      const res = await fetch(`${API_BASE}/api/chat/models/reasoning_effort`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: targetId, reasoning_effort: effort })
      });
      if (res.ok) {
        fetchModels();
      }
    } catch (e) {
      console.error('Failed to update reasoning effort:', e);
    }
  };

  // 快速执行斜杠指令（供快捷按钮调用）
  const executeSlashCommand = async (cmdText) => {
    if (isStreaming) return;
    await sendMessage(cmdText);
  };

  // 发送对话消息
  const sendMessage = async (customMessage, sendOptions = {}) => {
    const isCustomString = typeof customMessage === 'string';
    const isCustomObject = customMessage && typeof customMessage === 'object' && !customMessage.nativeEvent;
    
    const textToSend = isCustomString 
      ? customMessage 
      : isCustomObject 
        ? (customMessage.text || '') 
        : inputText.trim();
        
    const imagesToSend = isCustomObject && Array.isArray(customMessage.images)
      ? customMessage.images
      : [];
    const attachmentsToSend = isCustomObject && Array.isArray(customMessage.attachments)
      ? customMessage.attachments
      : [];

    if ((!textToSend && imagesToSend.length === 0 && attachmentsToSend.length === 0) || isStreaming) return;

    if (!isCustomString && !sendOptions.keepInput) {
      setInputText('');
      setShowCommandList(false);
    }

    const effectiveAtmosphereMode = sendOptions.atmosphereMode ?? atmosphereMode;
    if (!sendOptions.skipAtmosphereCheck && effectiveAtmosphereMode === 'daily' && isTeachingStudyCommand(textToSend)) {
      const cmdToken = textToSend.trim().split(/\s+/)[0];
      setPendingAtmospherePrompt({
        text: textToSend,
        images: imagesToSend,
        attachments: attachmentsToSend,
        cmdToken,
      });
      return;
    }

    if (textToSend && imagesToSend.length === 0 && attachmentsToSend.length === 0) {
      const handled = await dispatchSystemCommand(textToSend, {
          setMessages,
          API_BASE,
          getNowStr: _getNowStr
      });
      if (handled) {
        triggerScrollToBottom();
        return;
      }
    }

    const userMsg = {
      role: 'user',
      content: textToSend,
      timestamp: _getNowStr()
    };
    if (imagesToSend.length > 0) {
      userMsg.images = imagesToSend;
    }
    if (attachmentsToSend.length > 0) {
      userMsg.attachments = attachmentsToSend;
    }

    const nextMessages = Array.isArray(sendOptions.preludeMessages)
      ? [...messages, ...sendOptions.preludeMessages, userMsg]
      : [...messages, userMsg];
    setMessages(nextMessages);
    triggerScrollToBottom();
    await triggerAIResponse(nextMessages, { atmosphereMode: effectiveAtmosphereMode });
  };

  const handleConfirmAtmospherePrompt = async (targetMode) => {
    const queued = pendingAtmospherePrompt;
    setPendingAtmospherePrompt(null);
    if (!queued) return;

    let preludeMessages = [];
    if (targetMode === 'study' && atmosphereMode !== 'study') {
      setAtmosphereMode('study');
      localStorage.setItem('atmosphere_mode', 'study');
      preludeMessages = [
        { role: 'system_info', content: '[模式切换] 已切换氛围模式为：研学模式' }
      ];
    }

    await sendMessage(
      { text: queued.text, images: queued.images, attachments: queued.attachments },
      {
        skipAtmosphereCheck: true,
        atmosphereMode: targetMode,
        preludeMessages,
      }
    );
  };

  const handleCancelAtmospherePrompt = () => {
    if (pendingAtmospherePrompt?.text && !inputText.trim()) {
      setInputText(pendingAtmospherePrompt.text);
    }
    setPendingAtmospherePrompt(null);
    inputRef.current?.focus();
  };

  // 停止对话生成
  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    // 显式向后端发送中断信令，物理切断底层与本地/远程大模型服务器的推理长连接
    const sid = activeSessionId || 'default';
    fetch(`${API_BASE}/api/chat/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sid })
    }).catch(err => {
      console.warn('Failed to send stop signal to backend', err);
    });
  };

  // 请求 API 获取流式回复
  const triggerAIResponse = async (history, options = {}) => {
    const effectiveAtmosphereMode = options.atmosphereMode ?? atmosphereMode;
    setIsStreaming(true);
    abortControllerRef.current = new AbortController();
    const apiPayload = history.filter(m => m.role === 'user' || m.role === 'assistant');

    try {
      const response = await fetch(`${API_BASE}/api/chat/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortControllerRef.current.signal,
        body: JSON.stringify({
          session_id: activeSessionId,
          messages: apiPayload,
          persona_type: personaType,
          atmosphere_mode: effectiveAtmosphereMode,
          current_file_path: selectedFilePath,
          cursor_line: cursorLine,
          selection_start_line: selectionStartLine,
          selection_end_line: selectionEndLine,
          selected_text: selectedText,
          custom_max_tokens: maxTokens,
          auto_summarize: autoSummarize,
          permission_mode: permissionMode
        })
      });

      if (!response.ok) {
        throw new Error('Server returned an error');
      }

      if (!response.body) {
        throw new Error('No response stream body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let done = false;

      setMessages(prev => [...prev, { role: 'assistant', blocks: [], streaming: true, timestamp: _getNowStr() }]);

      let currentBlocks = [];
      let turnReceiptId = null;

      while (!done) {
        const { value, done: readerDone } = await reader.read();
        done = readerDone;
        if (value) {
          const chunk = decoder.decode(value, { stream: !done });
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const jsonStr = line.slice(6).trim();
                if (jsonStr === '[DONE]' || !jsonStr) continue;
                const parsed = JSON.parse(jsonStr);

                if (parsed.type === 'system_hint' || parsed.type === 'draft_warning') {
                  if (parsed.type === 'system_hint' && parsed.atmosphere === 'daily') {
                    setAtmosphereMode('daily');
                    localStorage.setItem('atmosphere_mode', 'daily');
                  }
                  setMessages(prev => {
                    const updated = [...prev];
                    const last = updated.pop();
                    let icon = parsed.icon;
                    if (parsed.type === 'draft_warning') icon = 'draft';
                    const hintMsg = parsed.hint_kind === 'plan_suggestion'
                      ? { role: 'system_info', type: 'plan_suggestion', content: parsed.text, icon: icon, courseId: parsed.course_id }
                      : parsed.hint_kind === 'memory_recall'
                        ? {
                            role: 'system_info',
                            type: 'memory_recall',
                            content: parsed.text,
                            icon: icon,
                            recalledItems: Array.isArray(parsed.recalled_items) ? parsed.recalled_items : []
                          }
                        : { role: 'system_info', content: parsed.text, icon: icon };
                    updated.push(hintMsg);
                    if (last !== undefined) updated.push(last);
                    return updated;
                  });
                  // Trigger status refresh immediately to update UI locks/unlocks
                  if (
                    parsed.type === 'draft_warning' ||
                    (parsed.type === 'system_hint' &&
                      (parsed.icon === 'check' ||
                        parsed.icon === 'zpd' ||
                        (parsed.hint_kind && parsed.hint_kind.startsWith('homework_')) ||
                        typeof parsed.in_lesson === 'boolean'))
                  ) {
                    fetchStatus();
                    fetchMemoryStatus();
                  }
                  continue;
                }

                if (parsed.type === 'turn_receipt') {
                  turnReceiptId = parsed.turn_id || null;
                  if (turnReceiptId) {
                    setMessages(prev => {
                      const updated = [...prev];
                      for (let idx = updated.length - 1; idx >= 0; idx -= 1) {
                        if (updated[idx].role === 'assistant') {
                          updated[idx] = {
                            ...updated[idx],
                            turn_id: turnReceiptId,
                            is_liked: updated[idx].is_liked || 0,
                            is_rolled_back: updated[idx].is_rolled_back || 0,
                          };
                          break;
                        }
                      }
                      return updated;
                    });
                  }
                  continue;
                }

                if (parsed.type === 'open_explainer') {
                  window.parent.postMessage({ type: 'openExplainer', filePath: parsed.filePath }, '*');
                  continue;
                }

                if (parsed.type === 'thinking') {
                  let lastBlock = currentBlocks[currentBlocks.length - 1];
                  if (!lastBlock || lastBlock.type !== 'thinking') {
                    currentBlocks.forEach(b => { if (b.type === 'thinking') b.status = 'done'; });
                    currentBlocks.push({ type: 'thinking', text: parsed.text || '', status: 'running' });
                  } else {
                    lastBlock.text += (parsed.text || '');
                  }
                } else if (parsed.type === 'retry_status') {
                  currentBlocks.forEach(b => { if (b.type === 'thinking') b.status = 'done'; });
                  
                  let lastBlock = currentBlocks[currentBlocks.length - 1];
                  
                  // If we are starting a retry (either no retry block exists, or the last block is not a running retry)
                  if (!lastBlock || lastBlock.type !== 'retry' || lastBlock.status === 'done') {
                    // Do not clear the partial blocks yet so they remain visible during reconnection!
                    currentBlocks.push({ type: 'retry', status: 'running', error_msg: '', retry_info: '' });
                    lastBlock = currentBlocks[currentBlocks.length - 1];
                  }
                  
                  if (parsed.text) {
                    try {
                      const data = JSON.parse(parsed.text);
                      if (data.success) {
                        lastBlock.status = 'done';
                        
                        // Now that we have successfully reconnected and are about to start a fresh stream,
                        // clear the partial blocks that came BEFORE this retry block in the current attempt.
                        const retryIndex = currentBlocks.lastIndexOf(lastBlock);
                        if (retryIndex > 0) {
                            let keepUntilIndex = retryIndex - 1;
                            while (keepUntilIndex >= 0 && currentBlocks[keepUntilIndex].type !== 'tool' && currentBlocks[keepUntilIndex].type !== 'retry') {
                                keepUntilIndex--;
                            }
                            if (keepUntilIndex + 1 < retryIndex) {
                                currentBlocks.splice(keepUntilIndex + 1, retryIndex - 1 - keepUntilIndex);
                            }
                        }
                      } else if (data.failed) {
                        lastBlock.status = 'failed';
                        lastBlock.error_msg = data.error;
                      } else {
                        lastBlock.status = 'running';
                        lastBlock.error_msg = data.error;
                        lastBlock.retry_info = `Retrying in ${data.wait_time}s · attempt ${data.attempt}/${data.max_retries}`;
                      }
                    } catch(e) {
                      lastBlock.status = 'running';
                      lastBlock.error_msg = parsed.text;
                    }
                  } else {
                    lastBlock.status = 'done';
                  }
                } else if (parsed.type === 'tool_start') {
                  currentBlocks.forEach(b => { if (b.type === 'thinking') b.status = 'done'; });
                  currentBlocks.push({ type: 'tool', tool_name: parsed.tool_name, command: parsed.command, output: '', status: 'running' });
                  
                  if (parsed.approval_id) {
                    setPendingApproval({
                      approval_id: parsed.approval_id,
                      tool_name: parsed.tool_name,
                      command: parsed.command
                    });
                  }
                } else if (parsed.type === 'tool_output') {
                  let lastBlock = currentBlocks[currentBlocks.length - 1];
                  if (lastBlock && lastBlock.type === 'tool') {
                    lastBlock.output += (parsed.text || '');
                  }
                } else if (parsed.type === 'tool_end') {
                  setPendingApproval(null);
                  let lastBlock = currentBlocks[currentBlocks.length - 1];
                  if (lastBlock && lastBlock.type === 'tool') {
                    lastBlock.status = 'done';
                  }
                } else if (parsed.type === 'text' || parsed.text) {
                  currentBlocks.forEach(b => { if (b.type === 'thinking') b.status = 'done'; });
                  let lastBlock = currentBlocks[currentBlocks.length - 1];
                  if (!lastBlock || lastBlock.type !== 'text') {
                    currentBlocks.push({ type: 'text', text: parsed.text || '' });
                  } else {
                    lastBlock.text += (parsed.text || '');
                  }
                }

                setMessages(prev => {
                  const updated = [...prev];
                  const lastMsg = updated[updated.length - 1];
                  if (lastMsg.role === 'assistant') {
                    lastMsg.blocks = [...currentBlocks];
                    // Keep plain text content completely raw for editing and full visibility.
                    // Also convert native 'thinking' blocks (reasoning_content) back into <think> tags so they are not lost in the edit box.
                    let displayContent = currentBlocks.filter(b => b.type === 'text' || b.type === 'thinking').map(b => {
                      if (b.type === 'thinking') {
                        return `<think>\n${b.text.trim()}\n</think>\n`;
                      }
                      return b.text;
                    }).join('');
                    
                    // Extract monologue ONLY from standard text blocks, ignoring anything inside <think> (thinking blocks).
                    // This prevents regex greedy bugs when the AI drafts <monologue> inside a <think> block.
                    let textContentOnly = currentBlocks.filter(b => b.type === 'text').map(b => b.text).join('');
                    let cleanText = textContentOnly.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '');
                    const thoughtMatchArray = cleanText.match(/<monologue>((?:(?!<monologue>)[\s\S])*?)(?:<\/monologue>|$)/g);
                    if (thoughtMatchArray && thoughtMatchArray.length > 0) {
                      const lastThought = thoughtMatchArray[thoughtMatchArray.length - 1];
                      const innerMatch = lastThought.match(/<monologue>((?:(?!<monologue>)[\s\S])*?)(?:<\/monologue>|$)/);
                      if (innerMatch) {
                        setCurrentThought(innerMatch[1].trim());
                      }
                    }
                    lastMsg.content = displayContent;
                  }
                  return updated;
                });
              } catch (e) {
                // Ignore parse error
              }
            }
          }
        }
      }

      setMessages(prev => {
        return prev.map(msg => {
          if (msg.streaming) {
            const newMsg = { ...msg, streaming: false };
            if (turnReceiptId && !newMsg.turn_id) {
              newMsg.turn_id = turnReceiptId;
              newMsg.is_liked = newMsg.is_liked || 0;
              newMsg.is_rolled_back = newMsg.is_rolled_back || 0;
            }
            if (newMsg.blocks) {
              newMsg.blocks.forEach(b => b.status = 'done');

              // Bug2 修复：GG公益站/DeepSeek 等代理模型会把最终故事全部放进
              // reasoning_content（type=thinking），导致 delta.content 为空，没有 text block。
              // 检测：流结束后如果没有 text block 但有 thinking block，
              // 把最后一个 thinking block 的内容升级为 text block（正文区域显示）。
              const hasText = newMsg.blocks.some(b => b.type === 'text' && b.text && b.text.trim());
              if (!hasText) {
                // 找最后一个有内容的 thinking block
                const thinkingBlocks = newMsg.blocks.filter(b => b.type === 'thinking' && b.text && b.text.trim());
                if (thinkingBlocks.length > 0) {
                  const lastThinking = thinkingBlocks[thinkingBlocks.length - 1];
                  lastThinking.type = 'text';
                }
              }
            }
            return newMsg;
          }
          return msg;
        }).filter(msg => {
          if (msg.role === 'assistant' && !msg.streaming) {
             const hasContent = msg.content && msg.content.trim().length > 0;
             const hasBlocks = msg.blocks && msg.blocks.length > 0;
             if (!hasContent && !hasBlocks) return false;
          }
          return true;
        });
      });

      fetchStatus();
      fetchMemoryStatus();

    } catch (e) {
      if (e.name === 'AbortError') {
        console.log('Generation aborted by user.');
      } else {
        console.error(e);
        const errorMsg = `*脸色微变，捂着额头，有些懊恼地蹙眉道：*“哎呀夫君...奴家好像开小差了（后端连接中断，可能是代理超时或 FastAPI 崩溃）。要不咱们重试一下？”\n\n**前端报错详情:** \`${e.message}\``;
        setMessages(prev => {
          const updated = prev.map(msg => {
            if (msg.streaming) {
              return { 
                ...msg, 
                streaming: false,
                content: (msg.content || '') + `\n\n[系统错误] ` + errorMsg 
              };
            }
            return msg;
          });
          
          // 如果没有任何消息在 streaming 状态，就在末尾追加报错
          if (!prev.some(msg => msg.streaming)) {
            updated.push({ role: 'assistant', content: `[系统错误] ` + errorMsg });
          }
          return updated;
        });
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
      window.dispatchEvent(new CustomEvent('classroom:materials-updated'));
      // Bug1 修复：无论正常/异常/中断，都确保 running 状态的 block 被标记为 done
      // 防止 Thinking 黄灯在任何情况下永久不灭
      setMessages(prev => prev.map(msg => {
        if (msg.streaming || (msg.blocks && msg.blocks.some(b => b.status === 'running'))) {
          const newMsg = { ...msg, streaming: false };
          if (newMsg.blocks) newMsg.blocks.forEach(b => { if (b.status === 'running') b.status = 'done'; });
          return newMsg;
        }
        return msg;
      }));
    }

  };

  const handleTurnFeedback = async (turnId, action) => {
    if (!turnId) return;
    try {
      const res = await fetch(`${API_BASE}/api/chat/turns/${encodeURIComponent(turnId)}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const receipt = data?.receipt || data || {};
      setMessages((prev) =>
        prev.map((m) =>
          m.turn_id === turnId
            ? {
                ...m,
                is_liked: receipt.is_liked ?? m.is_liked,
                is_rolled_back: receipt.is_rolled_back ?? m.is_rolled_back,
              }
            : m
        )
      );
      if (action === 'toggle_rollback') {
        fetchStatus();
        fetchMemoryStatus();
      }
    } catch (e) {
      console.error('Failed to toggle turn feedback:', e);
    }
  };

  return (
    <>
      {/* 全屏加载遮罩层 */}
      {!isBackendReady && (
        <div className={`startup-loading-overlay theme-${theme}`}>
          <div className="loading-content-box">
            {connectionStatus === 'connecting' || connectionStatus === 'restarting' ? (
              <>
                <div className="startup-seal-emblem" aria-hidden="true">
                  {/* 小篆「學」 */}
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.2 3.6l3.6 3.1M13.8 3.6l-3.6 3.1" />
                    <path d="M10.2 7.2l3.6 3.1M13.8 7.2l-3.6 3.1" />
                    <path d="M7.8 3.4C5.2 3.9 4.5 6.3 4.7 10.1" />
                    <path d="M4.9 6.3h2.7M5.0 8.9h2.6" />
                    <path d="M16.2 3.4c2.6.5 3.3 2.9 3.1 6.7" />
                    <path d="M19.1 6.3h-2.7M19.0 8.9h-2.6" />
                    <path d="M3.6 13.7c.3-1.8 2.4-2.2 8.4-2.2s8.1.4 8.4 2.2" />
                    <path d="M10.5 14.8c0-1.2 3.0-1.2 3.0 0 0 .9-1.5 1.4-1.5 1.4" />
                    <path d="M7.8 16.9c1.6 1.2 6.8 1.2 8.4 0" />
                    <path d="M12.0 16.2v4.1c0 .7-.8 1.0-1.6.7" />
                  </svg>
                </div>
                <div className="startup-brand-row">
                  <span className="startup-brand-title">随身课堂</span>
                  <span className="startup-brand-seal" aria-hidden="true">
                    <svg width="13" height="21" viewBox="0 0 16 26" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="1.0" y="1.0" width="14.0" height="24.0" rx="2.4" strokeWidth="1.1" />
                      <path d="M6.5 4.8c0-1.2 3.0-1.2 3.0 0 0 .8-1.5 1.3-1.5 1.3" strokeWidth="1.1" />
                      <path d="M4.1 7.2c1.5 1.2 6.3 1.2 7.8 0" strokeWidth="1.1" />
                      <path d="M8.0 6.1v5.4c0 .7-.8 1.0-1.6.6" strokeWidth="1.1" />
                      <rect x="3.9" y="14.8" width="8.2" height="7.4" rx="2.0" strokeWidth="1.1" />
                      <path d="M5.9 18.2c1.3.8 2.9.8 4.2 0" strokeWidth="1.1" />
                    </svg>
                  </span>
                </div>
                <p className="startup-status-subtitle">
                  {connectionStatus === 'restarting' ? '正在重启并重新连接…' : '导师正在赶来的路上…'}
                </p>
                <div className="startup-progress-track" aria-hidden="true">
                  <span className="startup-progress-bar" />
                </div>
              </>
            ) : (
              <>
                <div className="startup-error-icon" aria-hidden="true">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9.5" />
                    <line x1="12" y1="8" x2="12" y2="12.5" />
                    <circle cx="12" cy="16" r="0.9" fill="currentColor" stroke="none" />
                  </svg>
                </div>
                <h3 className="startup-error-title">后端服务连接超时</h3>
                <div className="startup-error-steps">
                  <p className="startup-error-lead">请按以下步骤恢复连接：</p>
                  <p>1. 检查后台终端窗口是否有报错或已关闭。</p>
                  <p>2. 关闭旧终端后，重新双击运行 <strong>start.bat</strong>。</p>
                  <p>3. 等待服务启动完毕后，按 <strong>F5</strong> 刷新页面。</p>
                </div>
              </>
            )}
            <div className="loading-tip">
              <span className="tips-badge" title="一灯点拨" aria-hidden="true">
                {/* 古典案头灯盏线框 SVG */}
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3.2c1.6 2.2 2.2 3.8 2.2 5.0a2.2 2.2 0 1 1-4.4 0c0-1.2.6-2.8 2.2-5.0z" />
                  <path d="M12 10.6v3.6" />
                  <path d="M6.2 14.2h11.6c-.3 2.2-2.2 3.5-5.8 3.5s-5.5-1.3-5.8-3.5z" />
                  <path d="M12 17.7v2.9M8.2 20.8h7.6" />
                </svg>
              </span>
              <span className="tips-text">{currentTip}</span>
            </div>
          </div>
        </div>
      )}
      <div
        className={`app-container ${isVsCode ? 'vscode-env' : 'web-env'} theme-${theme} font-preset-${fontPreset} ${!enableBlur ? 'disable-blur' : ''}`}
        style={containerStyle}
      >
        {/* UI 2.0 Phase 1 & 2 (ISSUE-78 / ISSUE-79) + UI 2.1 移动端/VS Code 抽屉适配 (ISSUE-82 / ISSUE-83) */}
        <main className={`main-layout three-col-shell ${draggingSide ? 'is-resizing' : ''} ${workbenchFullscreen ? 'workbench-fullscreen' : ''} ${isCompactViewport ? 'compact-viewport' : ''}`}>
          {/* 移动端 / VS Code 窄屏左抽屉遮罩层 */}
          {isCompactViewport && !leftSidebarCollapsed && (
            <div
              className="mobile-drawer-backdrop"
              aria-hidden="true"
              onClick={() => setLeftSidebarCollapsed(true)}
            />
          )}

          {/* 左侧面板：常驻可折叠历史与导航边栏 */}
          <LeftSidebar
            collapsed={leftSidebarCollapsed}
            width={leftWidth}
            onToggleCollapse={handleToggleLeftSidebar}
            sessions={sessions}
            courses={courses}
            activeSessionId={activeSessionId}
            onNewSession={() => {
              handleNewSession();
              if (isCompactViewport) setLeftSidebarCollapsed(true);
            }}
            onSwitchSession={(id) => {
              handleSwitchSession(id);
              if (isCompactViewport) setLeftSidebarCollapsed(true);
            }}
            onRenameSession={handleRenameSession}
            onDeleteSession={handleDeleteSession}
            isStreaming={isStreaming}
            theme={theme}
            onToggleTheme={toggleTheme}
            mission={mission}
            activeRightTab={activeRightTab}
            onOpenKnowledgeLibrary={() => openOrFocusRightTab('knowledge')}
            onOpenDatabaseViewer={() => openOrFocusRightTab('database')}
            onSelectRightTab={(tab) => {
              openOrFocusRightTab(tab);
              if (isCompactViewport || isVsCode) setLeftSidebarCollapsed(true);
            }}
          />

          {/* 左侧栏与中间栏之间的拖拽分隔条 */}
          {!leftSidebarCollapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整左侧边栏宽度（双击恢复默认）"
              title="拖动调整左侧宽度（双击复位）"
              className={`col-resizer ${draggingSide === 'left' ? 'active' : ''}`}
              onMouseDown={startLeftResize}
              onDoubleClick={resetLeftWidth}
            />
          )}

          {/* 中间面板：核心对话区（通过语义控制器收束 App ↔ ChatPanel 接口） */}
          <ChatPanel
            theme={theme}
            userAvatar={userAvatar}
            assistantAvatar={assistantAvatar}
            userDisplayName={userDisplayName.trim() || '你'}
            tutorDisplayName={tutorDisplayName.trim() || '媚吻锋'}
            setCropTarget={setCropTarget}
            fileInputRef={fileInputRef}
            layoutCtrl={{
              leftSidebarCollapsed,
              onToggleLeftSidebar: handleToggleLeftSidebar,
              rightPanelCollapsed,
              onToggleRightPanel: handleToggleRightPanel,
              onOpenPayloadTab: () => openOrFocusRightTab('payload'),
            }}
            composer={{
              ...composerCtrl,
              sendMessage,
              stopGeneration,
              isStreaming,
              executeSlashCommand,
              selectedImages: chatSelectedImages,
              setSelectedImages: setChatSelectedImages,
              models,
              activeModel,
              onModelChange: handleModelChange,
              onReasoningEffortChange: handleReasoningEffortChange,
              permissionMode,
              onPermissionModeChange: handlePermissionModeChange,
            }}
            sessionCtrl={{
              messages,
              sessions,
              activeSessionId,
              onNewSession: handleNewSession,
              onSwitchSession: handleSwitchSession,
              onDeleteSession: handleDeleteSession,
              showSessionList,
              setShowSessionList,
              chatEndRef,
              scrollToBottomSignal,
              onEditAndResend: handleEditAndResend,
              onEditAiMessage: handleEditAiMessage,
              onTurnFeedback: handleTurnFeedback,
              crossSessionUncompactedCount: activeSessionId ? (memoryStatus.cross_session_uncompacted_count || 0) : 0,
              isSummarizingMemory,
              onSummarizeMemory: handleSummarizeMemory,
            }}
            ideContext={{
              isVsCode,
              selectedFilePath,
              cursorLine,
              selectionStartLine,
              selectionEndLine,
              selectedText,
              pendingApproval,
              setPendingApproval,
            }}
            atmosphereCtrl={{
              atmosphereMode,
              personaType,
              onSwitchAtmosphere: handleAtmosphereModeChange,
              onTriggerPlan: () => executeSlashCommand('/plan'),
              pendingAtmospherePrompt,
              onConfirmAtmospherePrompt: handleConfirmAtmospherePrompt,
              onCancelAtmospherePrompt: handleCancelAtmospherePrompt,
            }}
          />

          {/* 中间栏与右侧栏之间的拖拽分隔条 */}
          {!rightPanelCollapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整右侧工作台宽度（双击恢复默认）"
              title="拖动调整右侧宽度（双击复位）"
              className={`col-resizer ${draggingSide === 'right' ? 'active' : ''}`}
              onMouseDown={startRightResize}
              onDoubleClick={resetRightWidth}
            />
          )}

          {/* 右侧面板：UI 2.0 Phase 2 动态多标签工作台 */}
          {!rightPanelCollapsed && (
          <div
            className={`right-panel-container ${showMobileStatus ? 'show-mobile' : ''} ${workbenchFullscreen ? 'fullscreen' : ''}`}
            style={{ width: workbenchFullscreen ? '100%' : `${rightWidth}px` }}
          >
            <RightWorkbench
              openTabs={openRightTabs}
              activeTab={activeRightTab}
              isFullscreen={workbenchFullscreen}
              isCompactOverlay={isCompactViewport || isVsCode}
              onSelectTab={(tab) => setActiveRightTab(tab)}
              onCloseTab={closeRightTab}
              onReorderTabs={reorderRightTabs}
              onOpenStartTab={() => openOrFocusRightTab('start')}
              onLaunchModule={handleLaunchWorkbenchModule}
              onToggleFullscreen={() => setWorkbenchFullscreen((v) => !v)}
              onCollapse={() => {
                setWorkbenchFullscreen(false);
                setShowMobileStatus(false);
                setRightPanelCollapsed(true);
              }}
              renderTabContent={(currentTab) => (
                <>
            {currentTab === 'status' && (
              <TutorStatusTabPanel
                assistantAvatar={assistantAvatar}
                onChangeTutorAvatar={() => { setCropTarget('assistant'); fileInputRef.current?.click(); }}
                tutorDisplayName={tutorDisplayName.trim() || '媚吻锋'}
                currentThought={currentThought}
                affection={affection}
                socialStatus={socialStatus}
                socialSkills={socialSkills}
                refractoryPeriod={refractoryPeriod}
                personaType={personaType}
                onPersonaTypeChange={handlePersonaTypeChange}
                atmosphereMode={atmosphereMode}
                onAtmosphereModeChange={handleAtmosphereModeChange}
                isStreaming={isStreaming}
                isDrafting={Boolean(mission?.is_drafting)}
                isInLesson={isInLesson}
              />
            )}

            {currentTab === 'outline' && (
              <CourseOutlineTabPanel
                mission={mission}
                courses={courses}
                selectedCourseId={selectedCourseId}
                activeCourseId={activeCourseId}
                isInLesson={isInLesson}
                courseProgress={courseProgress}
                assignments={assignments}
                assignmentBacklogBlocked={assignmentBacklogBlocked}
                isStreaming={isStreaming}
                onSelectCourse={handleSelectCourse}
                onSelectLesson={handleSelectLesson}
                onRunSlashCommand={executeSlashCommand}
                onOpenAssignment={(hw) => {
                  setLibraryInitialTarget({
                    filePath: hw.entry_file,
                    mode: 'edit',
                    assignment: hw,
                  });
                  openOrFocusRightTab('knowledge');
                }}
                onCancelAssignment={async (hw) => {
                  try {
                    const res = await fetch(`${API_BASE}/api/chat/course/assignments/${hw.id}/cancel`, { method: 'POST' });
                    if (res.ok) {
                      fetchStatus();
                    }
                  } catch (e) {
                    console.error('Failed to cancel assignment:', e);
                  }
                }}
              />
            )}

            {currentTab === 'memory' && (
              <MemoryHubTabPanel
                autoSummarize={autoSummarize}
                onToggleAutoSummarize={handleToggleAutoSummarize}
                memoryStatus={memoryStatus}
                onSummarizeMemory={handleSummarizeMemory}
                onMemoryUpdated={() => fetchMemoryStatus()}
                isSummarizingMemory={isSummarizingMemory}
                onOpenDatabaseViewer={(table) => {
                  setInitialDbTable(table || 'memory_logs');
                  openOrFocusRightTab('database');
                }}
              />
            )}

            {(currentTab === 'knowledge' || currentTab === 'ldr') && (
              <React.Suspense fallback={<div style={{ padding: '20px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>加载工作台中...</div>}>
                <KnowledgeLibraryModal
                  key={currentTab}
                  isOpen={true}
                  embedded={true}
                  standaloneSection={currentTab === 'ldr' ? 'ldr' : 'file'}
                  initialWorkbenchView={currentTab === 'ldr' ? 'ldr' : 'file'}
                  onClose={() => closeRightTab(currentTab)}
                  isDrafting={Boolean(mission?.is_drafting)}
                  initialCourseId={libraryInitialTarget?.courseId || (isInLesson ? (activeCourseId || 'default') : 'default')}
                  initialFilePath={libraryInitialTarget?.filePath || null}
                  initialMode={libraryInitialTarget?.mode || 'preview'}
                  activeAssignment={libraryInitialTarget?.assignment || null}
                  onFileSaved={() => fetchStatus()}
                  onCourseCreated={() => fetchStatus()}
                  onSubmitAssignment={async (hw, answerText) => {
                    closeRightTab(currentTab);
                    setLibraryInitialTarget(null);
                    await sendMessage(`/submit ${hw.title}\n\n${answerText || ''}`);
                  }}
                />
              </React.Suspense>
            )}

            {currentTab === 'curator' && (
              <CuratorChatPanel
                courses={courses}
                models={models}
                activeModel={activeModel}
                initialCourseId={isInLesson ? (activeCourseId || 'default') : 'default'}
                isDrafting={Boolean(mission?.is_drafting)}
                curatorAvatar={curatorAvatar}
                onChangeCuratorAvatar={() => { setCropTarget('curator'); fileInputRef.current?.click(); }}
                onWorkspaceMutated={() => fetchStatus()}
                onOpenChanges={({ courseId: cid, commitHash, filePath }) => {
                  setChangesTarget({
                    courseId: cid || 'default',
                    commitHash: commitHash || '',
                    filePath: filePath || '',
                    ts: Date.now(),
                  });
                  openOrFocusRightTab('changes');
                }}
                onOpenKnowledge={({ courseId: cid }) => {
                  setLibraryInitialTarget({
                    courseId: cid || 'default',
                    filePath: null,
                    mode: 'preview',
                    assignment: null,
                  });
                  openOrFocusRightTab('knowledge');
                }}
              />
            )}

            {currentTab === 'changes' && (
              <ChangesTabPanel
                courses={courses}
                initialCourseId={isInLesson ? (activeCourseId || 'default') : (selectedCourseId || 'default')}
                initialTarget={changesTarget}
                onWorkspaceMutated={() => fetchStatus()}
              />
            )}

            {currentTab === 'database' && (
              <React.Suspense fallback={<div style={{ padding: '20px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>加载数据库查看器中...</div>}>
                <DatabaseViewer
                  embedded={true}
                  onClose={() => {
                    closeRightTab('database');
                    setInitialDbTable(null);
                  }}
                  initialTable={initialDbTable}
                />
              </React.Suspense>
            )}

            {currentTab === 'payload' && (
              <PayloadTabPanel
                activeModel={activeModel}
                activeSessionId={activeSessionId}
                messages={messages}
                personaType={personaType}
                atmosphereMode={atmosphereMode}
              />
            )}

            {currentTab === 'backup' && (
              <BackupTabPanel />
            )}

            {currentTab === 'ui' && (
              <AppearanceTabPanel
                appearance={appearance}
                avatars={{ user: userAvatar, tutor: assistantAvatar, curator: curatorAvatar }}
                onPickUserAvatar={() => { setCropTarget('user'); fileInputRef.current?.click(); }}
                onPickTutorAvatar={() => { setCropTarget('assistant'); fileInputRef.current?.click(); }}
                onPickCuratorAvatar={() => { setCropTarget('curator'); fileInputRef.current?.click(); }}
                onResetAvatar={handleResetAvatar}
                onPickBgImage={() => bgFileInputRef.current?.click()}
              />
            )}

            {currentTab === 'api' && (
              <ModelConfigTabPanel
                models={models}
                activeModel={activeModel}
                activeSubModel={activeSubModel}
                maxTokens={maxTokens}
                onMaxTokensChange={handleMaxTokensChange}
                onSelectModel={handleModelChange}
                onModelsMutated={handleModelsMutated}
              />
            )}
                </>
              )}
            />
          </div>
          )}
        </main>

        {/* 隐藏的文件输入框 */}
        <input
          type="file"
          accept="image/*"
          ref={fileInputRef}
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <input
          type="file"
          accept="image/*"
          ref={bgFileInputRef}
          style={{ display: 'none' }}
          onChange={handleBgUpload}
        />

        {/* 头像裁剪弹窗 */}
        {showCropModal && (
          <CropModal
            imageSrc={imageSrc}
            onClose={() => { setShowCropModal(false); setImageSrc(null); }}
            onSave={handleSaveCrop}
          />
        )}

        {/* 内置数据库查看器（React.lazy 按需懒加载） */}
        {showDbViewer && (
          <React.Suspense fallback={null}>
            <DatabaseViewer
              onClose={() => {
                setShowDbViewer(false);
                setInitialDbTable(null);
              }}
              initialTable={initialDbTable}
            />
          </React.Suspense>
        )}

      </div>

      <PreviewEditModal
        isOpen={Boolean(previewModal)}
        onClose={() => setPreviewModal(null)}
        fileData={previewModal}
        onSaveSuccess={(newContent) => {
          setPreviewModal(prev => prev ? { ...prev, content: newContent } : null);
        }}
      />

      {showKnowledgeLibrary && (
        <React.Suspense fallback={null}>
          <KnowledgeLibraryModal
            isOpen={showKnowledgeLibrary}
            onClose={() => {
              setShowKnowledgeLibrary(false);
              setLibraryInitialTarget({ filePath: null, mode: 'preview', assignment: null });
            }}
            isDrafting={Boolean(mission?.is_drafting)}
            initialCourseId={
              libraryInitialTarget.assignment
                ? (libraryInitialTarget.assignment.course_id || (isInLesson ? activeCourseId : selectedCourseId) || 'default')
                : (isInLesson ? (activeCourseId || 'default') : 'default')
            }
            initialFilePath={libraryInitialTarget.filePath}
            initialMode={libraryInitialTarget.mode}
            activeAssignment={libraryInitialTarget.assignment}
            onSubmitAssignment={(submitCmd) => {
              setShowKnowledgeLibrary(false);
              setLibraryInitialTarget({ filePath: null, mode: 'preview', assignment: null });
              fetchStatus();
              if (submitCmd) {
                handleSendMessage(submitCmd);
              }
            }}
            onCourseCreated={() => {
              fetchStatus();
            }}
            onFileSaved={() => {
              fetchStatus();
            }}
          />
        </React.Suspense>
      )}
    </>
  );
}
