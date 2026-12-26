import React, { useState, useEffect, useMemo, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { API_BASE } from '../config';
import { remarkPlugins, rehypePlugins } from '../utils/markdownPlugins';
import MermaidBlock from './chat/MermaidBlock';
import MarkmapViewer from './MarkmapViewer';

// Pure SVG Icons (Strictly Zero Emoji)
const Icons = {
  Library: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    </svg>
  ),
  Folder: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  ),
  FileText: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  ),
  Search: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  ),
  Lock: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  ChevronDown: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  ),
  ChevronLeft: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  ChevronRight: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
  ArrowLeft: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  Plus: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  ),
  Save: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  ),
  Eye: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  Edit: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  ),
  Check: () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  Close: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Repeat: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="17 1 21 5 17 9" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <polyline points="7 23 3 19 7 15" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  ),
  Curator: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <line x1="9" y1="7" x2="16" y2="7" />
      <line x1="9" y1="11" x2="16" y2="11" />
    </svg>
  ),
  Trash: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  ),
  Mindmap: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="5" cy="12" r="2.5" />
      <circle cx="19" cy="6" r="2.2" />
      <circle cx="19" cy="12" r="2.2" />
      <circle cx="19" cy="18" r="2.2" />
      <path d="M7.5 12h4.2c1.4 0 1.8-6 5.1-6" />
      <path d="M7.5 12h9.3" />
      <path d="M7.5 12h4.2c1.4 0 1.8 6 5.1 6" />
    </svg>
  ),
  Refresh: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  )
};

const DELETABLE_CATEGORIES = new Set(['References', 'Sandbox', 'Lessons']);

const CURATOR_TOOL_LABELS = {
  list_course_files: '扫描课题目录与大纲',
  read_course_file: '读取课题文档',
  write_reference_file: '写入/合并教案',
  delete_reference_file: '清理冗余旧教案',
  update_glossary_terms: '分级与清洗术语表',
  sync_lesson_index: '对齐课时教案索引',
  update_course_settings: '更新课题学习配置',
  move_sandbox_file: '按讲归位沙盒草稿',
};

const categoryLabels = {
  Lessons: '理论课时',
  Sandbox: '互动沙盒',
  References: '知识引录',
  LDRs: '易错点追踪',
  Settings: '课题配置'
};

const KnowledgeLibraryModal = ({
  isOpen,
  onClose,
  embedded = false,
  standaloneSection = null, // null | 'file' | 'curator' | 'ldr'
  initialWorkbenchView = 'file',
  isDrafting = false,
  initialCourseId = 'default',
  initialFilePath = null,
  initialMode = 'preview',
  activeAssignment = null,
  onFileSaved,
  onCourseCreated,
  onSubmitAssignment
}) => {
  const [courses, setCourses] = useState([]);
  const [currentCourseId, setCurrentCourseId] = useState(initialCourseId);
  const [treeData, setTreeData] = useState([]);
  const [selectedFilePath, setSelectedFilePath] = useState(null);
  const [fileContent, setFileContent] = useState('');
  const [editedContent, setEditedContent] = useState('');
  const [mode, setMode] = useState('preview'); // 'preview' | 'edit'
  const [collapsedCategories, setCollapsedCategories] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileView, setMobileView] = useState('tree'); // 'tree' | 'workbench' (responsive drill-down)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false); // Desktop floating toggle handle
  const [sidebarWidth, setSidebarWidth] = useState(236);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const handleStartSidebarResize = (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const initW = sidebarWidth;
    const bodyEl = event.currentTarget.closest('.kl-modal-body');
    const maxAllowed = bodyEl ? Math.max(160, Math.min(360, bodyEl.clientWidth - 180)) : 360;
    setIsResizingSidebar(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (moveEv) => {
      const next = Math.round(Math.min(maxAllowed, Math.max(160, initW + (moveEv.clientX - startX))));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setIsResizingSidebar(false);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Course creation state
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [newCourseId, setNewCourseId] = useState('');
  const [newCourseName, setNewCourseName] = useState('');
  const [createCourseError, setCreateCourseError] = useState('');

  // Saving & deleting state
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmittingHw, setIsSubmittingHw] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);
  const [saveStatusFading, setSaveStatusFading] = useState(false);

  useEffect(() => {
    if (!saveStatus || saveStatus.type !== 'success') {
      setSaveStatusFading(false);
      return undefined;
    }
    setSaveStatusFading(false);
    const fadeTimer = setTimeout(() => setSaveStatusFading(true), 2100);
    const clearTimer = setTimeout(() => {
      setSaveStatus(null);
      setSaveStatusFading(false);
    }, 2500);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(clearTimer);
    };
  }, [saveStatus]);
  const [confirmDeletePath, setConfirmDeletePath] = useState(null);
  const [deletingPath, setDeletingPath] = useState(null);
  const prevIsOpenRef = React.useRef(false);

  // LDR Spaced-Repetition Panel state (ISSUE-72)
  const [activeWorkbenchView, setActiveWorkbenchView] = useState(initialWorkbenchView || 'file'); // 'file' | 'ldr' | 'curator'
  const [ldrList, setLdrList] = useState([]);
  const [ldrLoading, setLdrLoading] = useState(false);
  const [ldrFilter, setLdrFilter] = useState('all'); // 'all' | 'active' | 'graduated' | 'dismissed'
  const [ldrBusyId, setLdrBusyId] = useState(null);

  // Independent Academic Curator (白提子) Panel state (ISSUE-74, Bug #69 & ISSUE-86)
  const [curatorRuns, setCuratorRuns] = useState([]);
  const [curatorLoading, setCuratorLoading] = useState(false);
  const [curatorBusy, setCuratorBusy] = useState(false);
  const [curatorGitCommits, setCuratorGitCommits] = useState([]);
  const [curatorGitLoading, setCuratorGitLoading] = useState(false);
  const [expandedGitDiffByHash, setExpandedGitDiffByHash] = useState({});
  const [showCuratorFilesPanel, setShowCuratorFilesPanel] = useState(true);
  const [curatorPreviewPath, setCuratorPreviewPath] = useState(null);
  const [curatorPreviewText, setCuratorPreviewText] = useState('');
  const [curatorPreviewLoading, setCuratorPreviewLoading] = useState(false);
  const [curatorInstruction, setCuratorInstruction] = useState('');
  const [curatorStatusMsg, setCuratorStatusMsg] = useState(null);
  const [expandedDiffById, setExpandedDiffById] = useState({});
  const [curatorTraceBlocks, setCuratorTraceBlocks] = useState([]);
  const [curatorRunToken, setCuratorRunToken] = useState(null);
  const [expandedTraceKeys, setExpandedTraceKeys] = useState({});
  const curatorAbortRef = React.useRef(null);

  // Fetch available courses
  const fetchCourses = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/materials/courses`);
      if (res.ok) {
        const data = await res.json();
        setCourses(data.courses || []);
      }
    } catch (e) {
      console.error('Failed to load courses', e);
    }
  }, []);

  // Fetch knowledge tree for current course
  const fetchTree = useCallback(async (courseId) => {
    try {
      const q = courseId && courseId !== 'default' ? `?course_id=${encodeURIComponent(courseId)}` : '';
      const res = await fetch(`${API_BASE}/api/chat/materials/tree${q}`);
      if (res.ok) {
        const data = await res.json();
        setTreeData(data.knowledge_tree || []);
      }
    } catch (e) {
      console.error('Failed to load knowledge tree', e);
    }
  }, []);

  // Fetch LDR spaced-repetition records for current course
  const fetchCourseLdrs = useCallback(async (courseId) => {
    setLdrLoading(true);
    try {
      const q = courseId ? `?course_id=${encodeURIComponent(courseId)}` : '';
      const res = await fetch(`${API_BASE}/api/chat/course/ldrs${q}`);
      if (res.ok) {
        const data = await res.json();
        setLdrList(data.ldrs || []);
      }
    } catch (e) {
      console.error('Failed to load course LDRs', e);
    } finally {
      setLdrLoading(false);
    }
  }, []);

  const handleOpenLdrPanel = () => {
    setActiveWorkbenchView('ldr');
    setSelectedFilePath(null);
    setSaveStatus(null);
    setMobileView('workbench');
    fetchCourseLdrs(currentCourseId);
  };

  // Independent Curator (白提子) handlers (ISSUE-74 & ISSUE-86)
  const fetchCuratorGitCommits = useCallback(async (courseId) => {
    setCuratorGitLoading(true);
    try {
      const q = courseId ? `?course_id=${encodeURIComponent(courseId)}&limit=15` : '?limit=15';
      const res = await fetch(`${API_BASE}/api/curator/git/commits${q}`);
      if (res.ok) {
        const data = await res.json();
        setCuratorGitCommits(Array.isArray(data.commits) ? data.commits : []);
      }
    } catch (e) {
      console.error('Failed to load curator git commits', e);
    } finally {
      setCuratorGitLoading(false);
    }
  }, []);

  const handleToggleGitCommitDiff = async (commitHash) => {
    if (expandedGitDiffByHash[commitHash] !== undefined) {
      setExpandedGitDiffByHash((prev) => {
        const next = { ...prev };
        delete next[commitHash];
        return next;
      });
      return;
    }
    try {
      const q = `?course_id=${encodeURIComponent(currentCourseId || 'default')}&commit_hash=${encodeURIComponent(commitHash)}`;
      const res = await fetch(`${API_BASE}/api/curator/git/diff${q}`);
      if (res.ok) {
        const data = await res.json();
        setExpandedGitDiffByHash((prev) => ({ ...prev, [commitHash]: data.diff || '(无文本差异)' }));
      }
    } catch (e) {
      setExpandedGitDiffByHash((prev) => ({ ...prev, [commitHash]: `加载 Diff 失败: ${e.message}` }));
    }
  };

  const handlePreviewCuratorFile = async (relPath) => {
    if (curatorPreviewPath === relPath) {
      setCuratorPreviewPath(null);
      setCuratorPreviewText('');
      return;
    }
    setCuratorPreviewPath(relPath);
    setCuratorPreviewLoading(true);
    try {
      const q = currentCourseId && currentCourseId !== 'default'
        ? `?path=${encodeURIComponent(relPath)}&course_id=${encodeURIComponent(currentCourseId)}`
        : `?path=${encodeURIComponent(relPath)}`;
      const res = await fetch(`${API_BASE}/api/chat/materials/read${q}`);
      if (res.ok) {
        const data = await res.json();
        setCuratorPreviewText(data.content || '(空文件)');
      } else {
        setCuratorPreviewText('读取文件失败');
      }
    } catch (e) {
      setCuratorPreviewText(`读取出错: ${e.message}`);
    } finally {
      setCuratorPreviewLoading(false);
    }
  };

  const renderColoredDiff = (diffText) => {
    if (!diffText) return null;
    const lines = String(diffText).split('\n');
    return (
      <div className="kl-colored-diff" role="region" aria-label="代码变更差异">
        {lines.map((line, idx) => {
          let cls = 'diff-ctx';
          if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff --git')) {
            cls = 'diff-meta';
          } else if (line.startsWith('@@')) {
            cls = 'diff-hunk';
          } else if (line.startsWith('+')) {
            cls = 'diff-add';
          } else if (line.startsWith('-')) {
            cls = 'diff-del';
          }
          return (
            <div key={idx} className={`kl-diff-line ${cls}`}>
              {line || ' '}
            </div>
          );
        })}
      </div>
    );
  };

  const fetchCuratorRuns = useCallback(async (courseId) => {
    setCuratorLoading(true);
    try {
      const q = courseId ? `?course_id=${encodeURIComponent(courseId)}` : '';
      const res = await fetch(`${API_BASE}/api/curator/runs${q}`);
      if (res.ok) {
        const data = await res.json();
        setCuratorRuns(data.runs || []);
      }
    } catch (e) {
      console.error('Failed to load curator runs', e);
    } finally {
      setCuratorLoading(false);
    }
    fetchCuratorGitCommits(courseId);
  }, [fetchCuratorGitCommits]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialWorkbenchView === 'curator') {
      setActiveWorkbenchView('curator');
      setSelectedFilePath(null);
      setMobileView('workbench');
      fetchCuratorRuns(currentCourseId);
    } else if (initialWorkbenchView === 'ldr') {
      setActiveWorkbenchView('ldr');
      setSelectedFilePath(null);
      setMobileView('workbench');
      fetchCourseLdrs(currentCourseId);
    }
  }, [isOpen, initialWorkbenchView, currentCourseId, fetchCuratorRuns, fetchCourseLdrs]);

  const handleOpenCuratorPanel = () => {
    setActiveWorkbenchView('curator');
    setSelectedFilePath(null);
    setSaveStatus(null);
    setCuratorStatusMsg(null);
    setExpandedDiffById({});
    setMobileView('workbench');
    fetchCuratorRuns(currentCourseId);
  };

  const toggleTraceExpand = (key) => {
    setExpandedTraceKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const groupedCuratorTrace = useMemo(() => {
    const grouped = [];
    for (const block of curatorTraceBlocks) {
      if (block.type === 'tool') {
        const last = grouped[grouped.length - 1];
        if (last && last.type === 'tool_group') {
          last.items.push(block);
        } else if (last && last.type === 'tool') {
          grouped[grouped.length - 1] = { type: 'tool_group', items: [last, block] };
        } else {
          grouped.push(block);
        }
      } else {
        grouped.push(block);
      }
    }
    return grouped;
  }, [curatorTraceBlocks]);

  const renderSingleCuratorToolCard = (block, key, nested = false) => {
    const isExpanded = Boolean(expandedTraceKeys[key]);
    const label = CURATOR_TOOL_LABELS[block.tool_name] || block.tool_name;
    const targetPath = block.arguments?.path || block.arguments?.source_path || '';
    return (
      <div key={key} className={`kl-curator-trace-tool${nested ? ' nested' : ''}${block.ok === false ? ' failed' : ''}`}>
        <div className="kl-curator-trace-tool-top">
          <span className="kl-curator-tool-step">#{block.step}</span>
          <span className="kl-curator-tool-name">{label}</span>
          {targetPath && <code className="kl-curator-tool-path">{targetPath}</code>}
          <span className={`kl-curator-step-pill ${block.status === 'running' ? 'running' : (block.ok === false ? 'failed' : 'done')}`}>
            {block.status === 'running' ? '执行中' : (block.ok === false ? '已拦截' : '已完成')}
          </span>
          {block.output && (
            <button
              type="button"
              className="kl-curator-output-toggle"
              onClick={() => toggleTraceExpand(key)}
            >
              {isExpanded ? '收起输出' : '查看输出'}
            </button>
          )}
        </div>
        <div className="kl-curator-tool-summary">{block.summary}</div>
        {isExpanded && block.output && (
          <pre className="kl-curator-diff">{block.output}</pre>
        )}
      </div>
    );
  };

  const runCuratorStream = async ({ mode: runMode, instruction: taskInstruction = '' }) => {
    if (curatorBusy || isDrafting) return;
    setCuratorBusy(true);
    setCuratorStatusMsg(null);
    setCuratorTraceBlocks([]);
    setExpandedTraceKeys({});
    setCuratorRunToken(null);

    const abortController = new AbortController();
    curatorAbortRef.current = abortController;

    let finalRunRecord = null;
    let streamErrorText = null;

    const pushTraceEvent = (evt) => {
      if (!evt || !evt.type) return;
      if (evt.type === 'run_start') {
        if (evt.run_token) setCuratorRunToken(evt.run_token);
        return;
      }
      if (evt.type === 'status') {
        setCuratorTraceBlocks((prev) => [...prev, { type: 'status', text: evt.text || '' }]);
        return;
      }
      if (evt.type === 'thinking') {
        const piece = evt.text || '';
        setCuratorTraceBlocks((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (last && last.type === 'thinking' && last.status === 'running') {
            next[next.length - 1] = { ...last, text: last.text + piece };
          } else {
            next.push({ type: 'thinking', text: piece, status: 'running' });
          }
          return next;
        });
        return;
      }
      if (evt.type === 'tool_start') {
        setCuratorTraceBlocks((prev) => {
          const next = prev.map((b) => (b.type === 'thinking' ? { ...b, status: 'done' } : b));
          next.push({
            type: 'tool',
            step: evt.step,
            tool_name: evt.tool_name,
            arguments: evt.arguments || {},
            summary: '执行中...',
            output: '',
            ok: true,
            status: 'running',
          });
          return next;
        });
        return;
      }
      if (evt.type === 'tool_output') {
        setCuratorTraceBlocks((prev) =>
          prev.map((b) =>
            b.type === 'tool' && b.step === evt.step
              ? {
                  ...b,
                  ok: evt.ok !== false,
                  summary: evt.summary || b.summary,
                  output: evt.output || '',
                }
              : b
          )
        );
        return;
      }
      if (evt.type === 'tool_end') {
        setCuratorTraceBlocks((prev) =>
          prev.map((b) =>
            b.type === 'tool' && b.step === evt.step
              ? { ...b, ok: evt.ok !== false, status: 'done' }
              : b
          )
        );
        return;
      }
      if (evt.type === 'text') {
        const piece = evt.text || '';
        setCuratorTraceBlocks((prev) => {
          const next = prev.map((b) => (b.type === 'thinking' ? { ...b, status: 'done' } : b));
          const last = next[next.length - 1];
          if (last && last.type === 'text') {
            next[next.length - 1] = { ...last, text: last.text + piece };
          } else {
            next.push({ type: 'text', text: piece });
          }
          return next;
        });
        return;
      }
      if (evt.type === 'error') {
        streamErrorText = evt.text || '执行过程中出现未知错误';
        setCuratorTraceBlocks((prev) => [
          ...prev.map((b) => ({ ...b, status: 'done' })),
          { type: 'error', text: streamErrorText },
        ]);
        return;
      }
      if (evt.type === 'run_done') {
        finalRunRecord = evt.run || null;
        if (evt.error) streamErrorText = evt.error;
        setCuratorTraceBlocks((prev) => prev.map((b) => ({ ...b, status: 'done' })));
      }
    };

    try {
      const res = await fetch(`${API_BASE}/api/curator/run/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController.signal,
        body: JSON.stringify({
          course_id: currentCourseId,
          mode: runMode,
          ...(taskInstruction ? { instruction: taskInstruction } : {}),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = err.detail || `教务整理启动失败 (HTTP ${res.status})`;
        setCuratorStatusMsg({ type: 'error', text: msg });
        setCuratorTraceBlocks([{ type: 'error', text: msg }]);
        return;
      }

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let done = false;

        while (!done) {
          const { value, done: readerDone } = await reader.read();
          done = readerDone;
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
                pushTraceEvent(JSON.parse(payloadStr));
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
        }
        if (buffer.trim().startsWith('data:')) {
          const tail = buffer.trim().slice(5).trim();
          if (tail && tail !== '[DONE]') {
            try {
              pushTraceEvent(JSON.parse(tail));
            } catch {
              // ignore
            }
          }
        }
      }

      if (finalRunRecord) {
        const isOk = finalRunRecord.status === 'completed';
        setCuratorStatusMsg({
          type: isOk ? 'success' : 'error',
          text: finalRunRecord.summary || (isOk ? '教务整理完成' : streamErrorText || '整理未完全完成'),
        });
      } else if (streamErrorText) {
        setCuratorStatusMsg({ type: 'error', text: streamErrorText });
      }

      if (runMode === 'custom') {
        setCuratorInstruction('');
      }
      await fetchCuratorRuns(currentCourseId);
      fetchTree(currentCourseId);
      if (onFileSaved && finalRunRecord && Array.isArray(finalRunRecord.affected_files) && finalRunRecord.affected_files.length > 0) {
        onFileSaved(finalRunRecord.affected_files[0], '', currentCourseId);
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        const msg = `网络或流读取异常: ${e.message}`;
        setCuratorStatusMsg({ type: 'error', text: msg });
        setCuratorTraceBlocks((prev) => [...prev, { type: 'error', text: msg }]);
      }
    } finally {
      setCuratorBusy(false);
      setCuratorRunToken(null);
      curatorAbortRef.current = null;
    }
  };

  const handleCuratorStop = async () => {
    try {
      await fetch(`${API_BASE}/api/curator/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_token: curatorRunToken }),
      });
    } catch (e) {
      console.error('Failed to stop curator stream', e);
    }
  };

  const handleCuratorOrganize = () => {
    runCuratorStream({ mode: 'organize' });
  };

  const handleCuratorSettingsSubmit = (e) => {
    e.preventDefault();
    if (!curatorInstruction.trim()) return;
    runCuratorStream({ mode: 'custom', instruction: curatorInstruction.trim() });
  };

  const handleToggleCuratorDiff = async (runId) => {
    if (expandedDiffById[runId] !== undefined) {
      setExpandedDiffById(prev => {
        const next = { ...prev };
        delete next[runId];
        return next;
      });
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/curator/runs/${runId}/diff`);
      if (res.ok) {
        const data = await res.json();
        setExpandedDiffById(prev => ({ ...prev, [runId]: data.diff || '(无文本差异)' }));
      }
    } catch (e) {
      setExpandedDiffById(prev => ({ ...prev, [runId]: `加载 Diff 失败: ${e.message}` }));
    }
  };

  const handleCuratorRollback = async (runId) => {
    setCuratorBusy(true);
    setCuratorStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/curator/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_id: runId })
      });
      if (res.ok) {
        const data = await res.json();
        setCuratorStatusMsg({ type: 'success', text: data.run?.summary || '已线性回滚并重刷向量' });
        await fetchCuratorRuns(currentCourseId);
        fetchTree(currentCourseId);
        if (onFileSaved) onFileSaved('Settings/user_mission.md', '', currentCourseId);
      } else {
        const err = await res.json().catch(() => ({}));
        setCuratorStatusMsg({ type: 'error', text: err.detail || '回滚失败' });
      }
    } catch (e) {
      setCuratorStatusMsg({ type: 'error', text: `网络错误: ${e.message}` });
    } finally {
      setCuratorBusy(false);
    }
  };

  const handleDismissLdr = async (ldrId) => {
    setLdrBusyId(ldrId);
    try {
      const res = await fetch(`${API_BASE}/api/chat/course/ldrs/${ldrId}/dismiss`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setLdrList(prev => prev.map(item => (item.id === ldrId ? data.ldr : item)));
        fetchTree(currentCourseId);
      }
    } catch (e) {
      console.error('Failed to dismiss LDR', e);
    } finally {
      setLdrBusyId(null);
    }
  };

  const handleRestoreLdr = async (ldrId) => {
    setLdrBusyId(ldrId);
    try {
      const res = await fetch(`${API_BASE}/api/chat/course/ldrs/${ldrId}/restore`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setLdrList(prev => prev.map(item => (item.id === ldrId ? data.ldr : item)));
        fetchTree(currentCourseId);
      }
    } catch (e) {
      console.error('Failed to restore LDR', e);
    } finally {
      setLdrBusyId(null);
    }
  };

  // Delete a document under References/, Sandbox/, or Lessons/
  const handleDeleteFile = useCallback(async (relPath) => {
    if (!relPath || isDrafting) return;
    setDeletingPath(relPath);
    try {
      const res = await fetch(`${API_BASE}/api/chat/materials/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: relPath,
          course_id: currentCourseId,
        }),
      });
      if (res.ok) {
        setConfirmDeletePath(null);
        if (selectedFilePath === relPath) {
          setSelectedFilePath(null);
          setFileContent('');
          setEditedContent('');
          setMode('preview');
          setSaveStatus(null);
          setMobileView('tree');
        }
        await fetchTree(currentCourseId);
        if (onFileSaved) onFileSaved(relPath, '', currentCourseId);
      } else {
        const err = await res.json().catch(() => ({}));
        setSaveStatus({ type: 'error', text: err.detail || '删除失败' });
      }
    } catch (e) {
      console.error('Failed to delete material', e);
      setSaveStatus({ type: 'error', text: `删除失败: ${e.message}` });
    } finally {
      setDeletingPath(null);
    }
  }, [currentCourseId, fetchTree, isDrafting, onFileSaved, selectedFilePath]);

  // Fetch file content
  const loadFileContent = useCallback(async (relPath, courseId, desiredMode = 'preview') => {
    try {
      const q = new URLSearchParams({ path: relPath });
      if (courseId && courseId !== 'default') {
        q.append('course_id', courseId);
      }
      const res = await fetch(`${API_BASE}/api/chat/materials/content?${q.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setFileContent(data.content || '');
        setEditedContent(data.content || '');
        setSelectedFilePath(relPath);
        setMode(desiredMode);
        setSaveStatus(null);
      }
    } catch (e) {
      console.error('Failed to load material content', e);
    }
  }, []);

  // Load courses & sync initial course on open; fetch tree for active modal course
  useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (!isOpen) return;

    if (justOpened) {
      fetchCourses();
      const targetId = initialCourseId || 'default';
      setActiveWorkbenchView('file');
      setSaveStatus(null);
      setConfirmDeletePath(null);
      if (initialFilePath) {
        setMobileView('workbench');
        if (targetId !== currentCourseId) {
          setCurrentCourseId(targetId);
        }
        loadFileContent(initialFilePath, targetId, isDrafting ? 'preview' : (initialMode || 'preview'));
        fetchTree(targetId);
        return;
      }
      setSelectedFilePath(null);
      setFileContent('');
      setEditedContent('');
      setMobileView('tree');
      if (targetId !== currentCourseId) {
        setCurrentCourseId(targetId);
        return;
      }
    }
    fetchTree(currentCourseId);
    if (activeWorkbenchView === 'ldr') {
      fetchCourseLdrs(currentCourseId);
    } else if (activeWorkbenchView === 'curator') {
      fetchCuratorRuns(currentCourseId);
    }
  }, [isOpen, currentCourseId, initialCourseId, initialFilePath, initialMode, isDrafting, fetchCourses, fetchTree, activeWorkbenchView, fetchCourseLdrs, fetchCuratorRuns, loadFileContent]);

  const [isRefreshingTree, setIsRefreshingTree] = useState(false);

  const handleManualRefreshTree = useCallback(async () => {
    if (isRefreshingTree) return;
    setIsRefreshingTree(true);
    try {
      await fetchTree(currentCourseId);
    } finally {
      setIsRefreshingTree(false);
    }
  }, [currentCourseId, fetchTree, isRefreshingTree]);

  // Event-driven silent auto-refresh when AI writes files or user saves lesson summary
  useEffect(() => {
    if (!isOpen) return undefined;
    const onMaterialsUpdated = () => {
      fetchTree(currentCourseId);
    };
    window.addEventListener('classroom:materials-updated', onMaterialsUpdated);
    return () => window.removeEventListener('classroom:materials-updated', onMaterialsUpdated);
  }, [isOpen, currentCourseId, fetchTree]);

  // Handle course switch inside modal (display-only, does not alter external course state)
  const handleCourseChange = (e) => {
    const nextCourseId = e.target.value;
    setCurrentCourseId(nextCourseId);
    setSelectedFilePath(null);
    setFileContent('');
    setEditedContent('');
    setSaveStatus(null);
    setConfirmDeletePath(null);
    if (activeWorkbenchView === 'ldr') {
      fetchCourseLdrs(nextCourseId);
    } else if (activeWorkbenchView === 'curator') {
      fetchCuratorRuns(nextCourseId);
    } else {
      setMobileView('tree');
    }
  };

  // Handle new course creation
  const handleCreateCourseSubmit = async (e) => {
    e.preventDefault();
    setCreateCourseError('');
    if (!newCourseId.trim()) {
      setCreateCourseError('课题代号不能为空 (只允许字母、数字、下划线及中划线)');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/chat/materials/courses/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_id: newCourseId.trim(),
          name: newCourseName.trim() || newCourseId.trim()
        })
      });
      if (res.ok) {
        const data = await res.json();
        await fetchCourses();
        setCurrentCourseId(data.course.id);
        setShowCreateCourseModal(false);
        setNewCourseId('');
        setNewCourseName('');
        setSelectedFilePath(null);
        setFileContent('');
        setEditedContent('');
        setMobileView('tree');
        fetchTree(data.course.id);
        if (onCourseCreated) {
          onCourseCreated(data.course);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        setCreateCourseError(err.detail || '创建课程课题失败');
      }
    } catch (err) {
      setCreateCourseError(`请求失败: ${err.message}`);
    }
  };

  // Handle file saving
  const handleSave = async () => {
    if (isDrafting) return;
    if (!selectedFilePath) return;

    setIsSaving(true);
    setSaveStatus(null);
    try {
      const payload = {
        path: selectedFilePath,
        content: editedContent
      };
      if (currentCourseId && currentCourseId !== 'default') {
        payload.course_id = currentCourseId;
      }
      const res = await fetch(`${API_BASE}/api/chat/materials/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        setFileContent(editedContent);
        if (embedded) {
          setMode('preview');
        }
        setSaveStatus({
          type: 'success',
          message: '保存成功，RAG 向量索引后台同步已触发'
        });
        if (onFileSaved) {
          onFileSaved(selectedFilePath, editedContent, currentCourseId);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        setSaveStatus({
          type: 'error',
          message: `保存失败: ${err.detail || res.statusText}`
        });
      }
    } catch (e) {
      setSaveStatus({
        type: 'error',
        message: `网络错误: ${e.message}`
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Save file and immediately submit linked homework assignment for AI read_file grading (ISSUE-73)
  const handleSaveAndSubmitHomework = async () => {
    if (!activeAssignment || isDrafting || !selectedFilePath) return;
    setIsSubmittingHw(true);
    setSaveStatus(null);
    try {
      const payload = { path: selectedFilePath, content: editedContent };
      if (currentCourseId && currentCourseId !== 'default') {
        payload.course_id = currentCourseId;
      }
      const saveRes = await fetch(`${API_BASE}/api/chat/materials/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({}));
        setSaveStatus({ type: 'error', message: `保存失败: ${err.detail || saveRes.statusText}` });
        return;
      }
      setFileContent(editedContent);
      if (onFileSaved) {
        onFileSaved(selectedFilePath, editedContent, currentCourseId);
      }
      const subRes = await fetch(`${API_BASE}/api/chat/course/assignments/${activeAssignment.id}/submit`, {
        method: 'POST'
      });
      if (!subRes.ok) {
        const err = await subRes.json().catch(() => ({}));
        setSaveStatus({ type: 'error', message: `提交批改失败: ${err.detail || subRes.statusText}` });
        return;
      }
      const subData = await subRes.json();
      if (onSubmitAssignment && subData.submit_command) {
        onSubmitAssignment(subData.submit_command);
      }
      if (onClose) onClose();
    } catch (e) {
      setSaveStatus({ type: 'error', message: `网络错误: ${e.message}` });
    } finally {
      setIsSubmittingHw(false);
    }
  };

  // Keyboard shortcut Ctrl+S / Cmd+S in editor
  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      if (!isDrafting && mode === 'edit') {
        handleSave();
      }
    }
  };

  // Toggle category collapse
  const toggleCategory = (cat) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [cat]: !prev[cat]
    }));
  };

  // Filtered tree based on search
  const filteredTree = useMemo(() => {
    if (!searchQuery.trim()) return treeData;
    const lower = searchQuery.toLowerCase();
    return treeData.map(group => {
      const filteredFiles = (group.files || []).filter(f =>
        f.name.toLowerCase().includes(lower) || f.path.toLowerCase().includes(lower)
      );
      return {
        ...group,
        files: filteredFiles
      };
    }).filter(group => group.files && group.files.length > 0);
  }, [treeData, searchQuery]);

  if (!isOpen) return null;

  // Selected file details
  const activeRawFileName = selectedFilePath
    ? selectedFilePath.split('/').pop()
    : '';
  const activeCategory = selectedFilePath
    ? selectedFilePath.split('/')[0]
    : '';
  const activeExt = activeRawFileName.includes('.')
    ? activeRawFileName.split('.').pop().toLowerCase()
    : '';
  const isSettingsFile = activeCategory === 'Settings';
  const isReadOnlyFile = activeCategory === 'Lessons' && activeExt === 'html';
  const codeLangMap = {
    json: 'json',
    py: 'python',
    js: 'javascript',
    jsx: 'jsx',
    ts: 'typescript',
    tsx: 'tsx',
    c: 'c',
    cpp: 'cpp',
    cc: 'cpp',
    h: 'c',
    hpp: 'cpp',
    css: 'css',
    html: 'html',
    sql: 'sql',
    yaml: 'yaml',
    yml: 'yaml',
    txt: 'text',
    csv: 'text',
    java: 'java',
    go: 'go',
    rs: 'rust',
  };
  const previewCodeLang = activeExt && activeExt !== 'md' ? (codeLangMap[activeExt] || null) : null;
  const isMatchingAssignment = Boolean(
    activeAssignment && selectedFilePath && activeAssignment.entry_file === selectedFilePath
  );

  const effectiveSection = standaloneSection || (embedded ? initialWorkbenchView : null);
  const showEmbeddedHeaderOnly = Boolean(embedded && effectiveSection);
  const hideFileTreeSidebar = Boolean(embedded && (effectiveSection === 'curator' || effectiveSection === 'ldr'));

  const dialogContent = (
    <>
      <div className={embedded ? `kl-embedded-dialog kl-section-${effectiveSection || 'file'}` : 'kl-modal-dialog'} onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        {/* Top Header */}
        <header className={`kl-modal-header${showEmbeddedHeaderOnly ? ' kl-embedded-header' : ''}`}>
          {!showEmbeddedHeaderOnly && (
            <div className="kl-header-title">
              <span className="kl-header-icon"><Icons.Library /></span>
              <span className="kl-title-text">知识与微课档案库</span>
            </div>
          )}

          {/* Course Project Selector */}
          <div className="kl-course-selector-wrapper">
            <span className="kl-selector-label">课题</span>
            <select
              className="kl-course-select"
              value={currentCourseId}
              onChange={handleCourseChange}
              aria-label="切换课程课题"
            >
              {courses.map(course => (
                <option key={course.id} value={course.id}>
                  {course.name || course.id}
                </option>
              ))}
            </select>
            {(!hideFileTreeSidebar) && (
              <button
                type="button"
                className="kl-icon-action-btn kl-create-course-btn"
                onClick={() => setShowCreateCourseModal(true)}
                title="新建课题"
                aria-label="新建课题"
              >
                <Icons.Plus />
              </button>
            )}
          </div>

          <div className="kl-header-right" style={{ marginLeft: 'auto' }}>
            {isDrafting && (
              <div className="kl-draft-lock-badge" title="当前课程处于目标拟定期，档案库处于只读锁定保护">
                <Icons.Lock />
                <span>{showEmbeddedHeaderOnly ? '只读锁定' : '目标拟定期 · 只读锁定'}</span>
              </div>
            )}
            {!hideFileTreeSidebar && (
              <button
                type="button"
                className="kl-icon-action-btn"
                onClick={handleManualRefreshTree}
                disabled={isRefreshingTree}
                title="刷新文件目录"
                aria-label="刷新文件目录"
                style={{ opacity: isRefreshingTree ? 0.5 : 1 }}
              >
                <Icons.Refresh />
              </button>
            )}
            {!showEmbeddedHeaderOnly && (
              <button
                type="button"
                className="kl-close-btn"
                onClick={onClose}
                title="关闭档案库"
                aria-label="关闭"
              >
                <Icons.Close />
              </button>
            )}
          </div>
        </header>

        {/* Modal Body: Split Pane Studio */}
        <div className={`kl-modal-body mobile-view-${mobileView}${hideFileTreeSidebar ? ' kl-single-pane' : ''}`}>
          {/* Left Pane: Hierarchy Tree Sidebar (hidden in dedicated Curator / LDR tabs) */}
          {!hideFileTreeSidebar && (
          <>
          <aside
            className={`kl-sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`}
            style={!isSidebarCollapsed ? { width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px` } : undefined}
          >
            <div className="kl-search-bar">
              <span className="kl-search-icon"><Icons.Search /></span>
              <input
                type="text"
                placeholder="搜索课程微课与文档..."
                className="kl-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="kl-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="清空"
                >
                  <Icons.Close />
                </button>
              )}
            </div>

            {!showEmbeddedHeaderOnly && (
            <div className="kl-ldr-nav-wrap">
              <button
                type="button"
                className={`kl-ldr-nav-btn ${activeWorkbenchView === 'ldr' ? 'active' : ''}`}
                onClick={handleOpenLdrPanel}
              >
                <span className="kl-ldr-nav-icon"><Icons.Repeat /></span>
                <span>易错点复习追踪</span>
              </button>
              <button
                type="button"
                className={`kl-ldr-nav-btn ${activeWorkbenchView === 'curator' ? 'active' : ''}`}
                onClick={handleOpenCuratorPanel}
              >
                <span className="kl-ldr-nav-icon"><Icons.Curator /></span>
                <span>教务整理（白提子）</span>
              </button>
            </div>
            )}

            <div className="kl-tree-content">
              {filteredTree.length === 0 ? (
                <div className="kl-empty-tree">
                  <span>{searchQuery ? '未找到匹配文档' : '该课题目录下暂无文件'}</span>
                </div>
              ) : (
                filteredTree.map(group => {
                  const isCollapsed = Boolean(collapsedCategories[group.category]);
                  const catLabel = categoryLabels[group.category] || group.category;
                  const fileCount = group.files ? group.files.length : 0;

                  return (
                    <div key={group.category} className="kl-category-group">
                      <div
                        className="kl-category-header"
                        onClick={() => toggleCategory(group.category)}
                      >
                        <span className="kl-collapse-arrow">
                          {isCollapsed ? <Icons.ChevronRight /> : <Icons.ChevronDown />}
                        </span>
                        <span className="kl-cat-icon"><Icons.Folder /></span>
                        <span className="kl-cat-name">{group.category}</span>
                        <span className="kl-cat-label">({catLabel})</span>
                        <span className="kl-count-pill">{fileCount}</span>
                      </div>

                      {!isCollapsed && (
                        <div className="kl-files-list">
                          {fileCount === 0 ? (
                            <div className="kl-file-item empty">暂无文档</div>
                          ) : (
                            group.files.map(file => {
                              const isSelected = selectedFilePath === file.path;
                              const canDelete = !isDrafting && DELETABLE_CATEGORIES.has(group.category);
                              const isConfirmingDelete = confirmDeletePath === file.path;
                              const isDeleting = deletingPath === file.path;
                              return (
                                <div
                                  key={file.path}
                                  className={`kl-file-item ${isSelected ? 'active' : ''}${canDelete ? ' deletable' : ''}${isConfirmingDelete ? ' confirming-delete' : ''}`}
                                  onClick={() => {
                                    setConfirmDeletePath(null);
                                    setActiveWorkbenchView('file');
                                    loadFileContent(file.path, currentCourseId);
                                    setMobileView('workbench');
                                  }}
                                  onMouseLeave={() => {
                                    if (isConfirmingDelete && !isDeleting) {
                                      setConfirmDeletePath(null);
                                    }
                                  }}
                                  title={file.path}
                                >
                                  <span className="kl-file-icon"><Icons.FileText /></span>
                                  <span className="kl-file-name">{file.name}</span>
                                  {canDelete && (
                                    <div
                                      className={`kl-file-actions${isConfirmingDelete ? ' confirming' : ''}`}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {isConfirmingDelete ? (
                                        <>
                                          <button
                                            type="button"
                                            className="kl-file-confirm-btn danger"
                                            disabled={isDeleting}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDeleteFile(file.path);
                                            }}
                                          >
                                            {isDeleting ? '...' : '确认'}
                                          </button>
                                          <button
                                            type="button"
                                            className="kl-file-confirm-btn cancel"
                                            disabled={isDeleting}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setConfirmDeletePath(null);
                                            }}
                                          >
                                            取消
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          className="kl-file-delete-btn"
                                          aria-label={`删除文档 ${file.name}`}
                                          title="删除文档"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setConfirmDeletePath(file.path);
                                          }}
                                        >
                                          <Icons.Trash />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* 内部目录树与预览区之间的可拖拽分隔线（双击恢复默认宽度） */}
          {!isSidebarCollapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整目录树宽度（双击恢复默认）"
              title="拖动调整目录树宽度（双击复位）"
              className={`col-resizer inner-sidebar-resizer${isResizingSidebar ? ' active' : ''}`}
              onMouseDown={handleStartSidebarResize}
              onDoubleClick={() => setSidebarWidth(236)}
            />
          )}

          {/* 桌面端边框居中半圆折叠手柄 */}
          <button
            type="button"
            className={`kl-sidebar-border-handle ${isSidebarCollapsed ? 'collapsed' : ''}`}
            style={!isSidebarCollapsed ? { left: `${sidebarWidth}px` } : undefined}
            onClick={() => setIsSidebarCollapsed(prev => !prev)}
            title={isSidebarCollapsed ? "展开课程目录" : "收起课程目录"}
            aria-label={isSidebarCollapsed ? "展开课程目录" : "收起课程目录"}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {isSidebarCollapsed ? (
                <polyline points="9 18 15 12 9 6" />
              ) : (
                <polyline points="15 18 9 12 15 6" />
              )}
            </svg>
          </button>
          </>
          )}

          {/* Right Pane: Workbench */}
          <main className="kl-workbench">
            {activeWorkbenchView === 'curator' ? (
              <>
                <div className="kl-workbench-toolbar">
                  <div className="kl-toolbar-left-group">
                    <button
                      type="button"
                      className="kl-back-tree-btn"
                      onClick={() => setMobileView('tree')}
                      title="返回目录大纲"
                      aria-label="返回目录大纲"
                    >
                      <Icons.ArrowLeft />
                    </button>
                    <div className="kl-breadcrumb">
                      <span className="kl-bc-course">
                        {courses.find(c => c.id === currentCourseId)?.name || currentCourseId}
                      </span>
                      <span className="kl-bc-sep">/</span>
                      <span className="kl-bc-file">教务整理（白提子）</span>
                    </div>
                  </div>
                </div>

                <div className="kl-content-container kl-curator-panel">
                  <section className="kl-curator-card">
                    <div className="kl-curator-card-row">
                      <div>
                        <div className="kl-curator-card-title">一键整理当前课题档案</div>
                        <div className="kl-curator-card-desc">
                          白提子多轮自主扫描目录、分段阅读教案、去冗余合并、术语分级、对齐 Lessons 索引（绝对保留 USER_OWNED）、归位沙盒草稿并自动 Git 快照与重刷向量；物理隔离主导师记忆。
                        </div>
                      </div>
                      <div className="kl-curator-btn-group">
                        {curatorBusy && (
                          <button
                            type="button"
                            className="kl-curator-stop-btn"
                            onClick={handleCuratorStop}
                          >
                            停止整理
                          </button>
                        )}
                        <button
                          type="button"
                          className="kl-btn-primary"
                          disabled={curatorBusy || isDrafting}
                          onClick={handleCuratorOrganize}
                        >
                          {curatorBusy ? '多轮整理中...' : '一键整理教案与术语'}
                        </button>
                      </div>
                    </div>
                  </section>

                  <section className="kl-curator-card">
                    <div className="kl-curator-card-title">下达自定义教务指令（教案整理 / 术语清洗 / 沙盒归位 / 修改配置）</div>
                    <form className="kl-curator-settings-form" onSubmit={handleCuratorSettingsSubmit}>
                      <input
                        type="text"
                        className="kl-curator-input"
                        value={curatorInstruction}
                        onChange={(e) => setCuratorInstruction(e.target.value)}
                        placeholder="告诉白提子你想整理的事项（例如：把第 1 讲重复教案合并、清理水词、或每天改学 30 分钟）..."
                        disabled={curatorBusy || isDrafting}
                      />
                      <button
                        type="submit"
                        className="kl-btn-primary"
                        disabled={curatorBusy || isDrafting || !curatorInstruction.trim()}
                      >
                        执行教务指令
                      </button>
                    </form>
                  </section>

                  {curatorTraceBlocks.length > 0 && (
                    <section className="kl-curator-trace-panel">
                      <div className="kl-curator-trace-header">
                        <div className="kl-curator-trace-title">
                          <span className={`kl-curator-trace-dot ${curatorBusy ? 'running' : 'done'}`} />
                          <span>实时执行轨迹</span>
                          <span className="kl-curator-trace-state">{curatorBusy ? '执行中...' : '已结束'}</span>
                        </div>
                        {!curatorBusy && (
                          <button
                            type="button"
                            className="kl-ldr-action-btn"
                            onClick={() => setCuratorTraceBlocks([])}
                          >
                            清空轨迹
                          </button>
                        )}
                      </div>

                      <div className="kl-curator-trace-list">
                        {groupedCuratorTrace.map((block, bIdx) => {
                          if (block.type === 'status') {
                            return (
                              <div key={`st-${bIdx}`} className="kl-curator-trace-status">
                                <span className="kl-curator-trace-status-dot" />
                                <span>{block.text}</span>
                              </div>
                            );
                          }
                          if (block.type === 'thinking') {
                            const key = `think-${bIdx}`;
                            const isExpanded = Boolean(expandedTraceKeys[key]);
                            return (
                              <div key={key} className="kl-curator-trace-think">
                                <button
                                  type="button"
                                  className="kl-curator-trace-toggle"
                                  onClick={() => toggleTraceExpand(key)}
                                >
                                  <span className="kl-collapse-arrow">
                                    {isExpanded ? <Icons.ChevronDown /> : <Icons.ChevronRight />}
                                  </span>
                                  <span>思考过程</span>
                                  <span className={`kl-curator-step-pill ${block.status === 'running' ? 'running' : 'done'}`}>
                                    {block.status === 'running' ? '思考中' : '已完成'}
                                  </span>
                                </button>
                                {isExpanded && (
                                  <div className="kl-curator-trace-think-body">{block.text}</div>
                                )}
                              </div>
                            );
                          }
                          if (block.type === 'tool') {
                            return renderSingleCuratorToolCard(block, `tool-${block.step}-${bIdx}`, false);
                          }
                          if (block.type === 'tool_group') {
                            const groupKey = `tool-group-${block.items[0]?.step ?? bIdx}-${bIdx}`;
                            const isExpanded = Boolean(expandedTraceKeys[groupKey]);
                            const total = block.items.length;
                            const doneCount = block.items.filter((it) => it.status === 'done').length;
                            const failedCount = block.items.filter((it) => it.ok === false).length;
                            const isRunning = block.items.some((it) => it.status === 'running');
                            const countsMap = new Map();
                            block.items.forEach((it) => {
                              const lbl = CURATOR_TOOL_LABELS[it.tool_name] || it.tool_name;
                              countsMap.set(lbl, (countsMap.get(lbl) || 0) + 1);
                            });
                            const breakdown = Array.from(countsMap.entries())
                              .map(([lbl, cnt]) => `${lbl} × ${cnt}`)
                              .join('、');
                            const latestItem = block.items[block.items.length - 1];
                            return (
                              <div key={groupKey} className={`kl-curator-tool-group${failedCount > 0 ? ' has-failed' : ''}`}>
                                <button
                                  type="button"
                                  className="kl-curator-tool-group-header"
                                  onClick={() => toggleTraceExpand(groupKey)}
                                >
                                  <span className="kl-collapse-arrow">
                                    {isExpanded ? <Icons.ChevronDown /> : <Icons.ChevronRight />}
                                  </span>
                                  <span className="kl-curator-tool-group-title">
                                    批量执行 {total} 项工具
                                  </span>
                                  <span className="kl-curator-tool-group-breakdown">
                                    （{breakdown}）
                                  </span>
                                  <span className={`kl-curator-step-pill ${isRunning ? 'running' : (failedCount > 0 ? 'failed' : 'done')}`}>
                                    {isRunning
                                      ? `执行中 ${doneCount}/${total}`
                                      : failedCount > 0
                                        ? `含 ${failedCount} 项拦截`
                                        : '全部完成'}
                                  </span>
                                  <span className="kl-curator-group-expand-hint">
                                    {isExpanded ? '收起明细' : '展开明细'}
                                  </span>
                                </button>
                                {!isExpanded && isRunning && latestItem && (
                                  <div className="kl-curator-tool-group-ticker">
                                    当前：#{latestItem.step} {latestItem.summary}
                                  </div>
                                )}
                                {isExpanded && (
                                  <div className="kl-curator-tool-group-body">
                                    {block.items.map((item, subIdx) =>
                                      renderSingleCuratorToolCard(item, `${groupKey}-item-${item.step}-${subIdx}`, true)
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          }
                          if (block.type === 'error') {
                            return (
                              <div key={`err-${bIdx}`} className="kl-alert-banner error">
                                <Icons.Lock />
                                <span>{block.text}</span>
                              </div>
                            );
                          }
                          if (block.type === 'text') {
                            return (
                              <div key={`txt-${bIdx}`} className="kl-curator-trace-summary">
                                <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins}>
                                  {block.text}
                                </ReactMarkdown>
                              </div>
                            );
                          }
                          return null;
                        })}
                      </div>
                    </section>
                  )}

                  {curatorStatusMsg && (
                    <div className={`kl-alert-banner ${curatorStatusMsg.type}`}>
                      {curatorStatusMsg.type === 'success' ? <Icons.Check /> : <Icons.Lock />}
                      <span>{curatorStatusMsg.text}</span>
                    </div>
                  )}

                  {/* ISSUE-86: 实时联动当前课题文件树与变更高亮 + 点击预览 */}
                  {(() => {
                    const touchedSet = new Set();
                    curatorTraceBlocks.forEach((b) => {
                      const p = b.arguments?.path || b.arguments?.source_path || b.arguments?.target_path;
                      if (p) touchedSet.add(String(p).replace(/\\/g, '/'));
                    });
                    if (curatorRuns[0] && Array.isArray(curatorRuns[0].affected_files)) {
                      curatorRuns[0].affected_files.forEach((p) => touchedSet.add(String(p).replace(/\\/g, '/')));
                    }
                    const categories = ['Lessons', 'References', 'Sandbox', 'Settings', 'LDRs'];
                    const totalFiles = categories.reduce(
                      (sum, cat) => sum + (Array.isArray(treeData?.[cat]) ? treeData[cat].length : 0),
                      0
                    );
                    return (
                      <section className="kl-curator-files-section">
                        <div className="kl-curator-files-header">
                          <button
                            type="button"
                            className="kl-curator-files-toggle"
                            onClick={() => setShowCuratorFilesPanel((v) => !v)}
                            aria-expanded={showCuratorFilesPanel}
                          >
                            <span className="kl-collapse-arrow">
                              {showCuratorFilesPanel ? <Icons.ChevronDown /> : <Icons.ChevronRight />}
                            </span>
                            <span>课题实时文件目录 ({totalFiles})</span>
                            {touchedSet.size > 0 && (
                              <span className="kl-curator-changed-pill">近期变更 {touchedSet.size}</span>
                            )}
                          </button>
                        </div>
                        {showCuratorFilesPanel && (
                          <div className="kl-curator-files-body">
                            <div className="kl-curator-files-grid">
                              {categories.map((cat) => {
                                const files = Array.isArray(treeData?.[cat]) ? treeData[cat] : [];
                                if (files.length === 0) return null;
                                return (
                                  <div key={cat} className="kl-curator-file-group">
                                    <div className="kl-curator-file-group-name">{cat}</div>
                                    <div className="kl-curator-file-chips">
                                      {files.map((item) => {
                                        const relPath = typeof item === 'string' ? item : (item?.path || '');
                                        const name = (typeof item === 'string' ? item : (item?.name || relPath)).split('/').pop();
                                        const normPath = relPath.replace(/\\/g, '/');
                                        const isTouched = Array.from(touchedSet).some(
                                          (t) => t === normPath || t.endsWith(`/${name}`) || normPath.endsWith(t)
                                        );
                                        const isSelected = curatorPreviewPath === relPath;
                                        return (
                                          <button
                                            key={relPath}
                                            type="button"
                                            className={`kl-curator-file-chip${isTouched ? ' touched' : ''}${isSelected ? ' active' : ''}`}
                                            onClick={() => handlePreviewCuratorFile(relPath)}
                                            title={isTouched ? `${relPath}（近期涉及变更，点击预览）` : `${relPath}（点击预览）`}
                                          >
                                            <span className="kl-curator-file-chip-name">{name}</span>
                                            {isTouched && <span className="kl-curator-file-dot" aria-label="已变更" />}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            {curatorPreviewPath && (
                              <div className="kl-curator-inline-preview">
                                <div className="kl-curator-inline-preview-bar">
                                  <span className="kl-curator-inline-preview-path">{curatorPreviewPath}</span>
                                  <button
                                    type="button"
                                    className="kl-curator-inline-preview-close"
                                    onClick={() => { setCuratorPreviewPath(null); setCuratorPreviewText(''); }}
                                    aria-label="关闭文件预览"
                                  >
                                    <Icons.Close />
                                  </button>
                                </div>
                                <pre className="kl-curator-inline-preview-pre">
                                  {curatorPreviewLoading ? '加载中...' : curatorPreviewText}
                                </pre>
                              </div>
                            )}
                          </div>
                        )}
                      </section>
                    );
                  })()}

                  <section className="kl-curator-runs-section">
                    <div className="kl-curator-section-heading">工作日志与安全回滚 ({curatorRuns.length})</div>
                    {curatorLoading ? (
                      <div className="kl-ldr-empty">正在加载教务工作日志...</div>
                    ) : curatorRuns.length === 0 ? (
                      <div className="kl-ldr-empty">暂无整理记录，点击上方按钮即可开始首次整理。</div>
                    ) : (
                      <div className="kl-ldr-list">
                        {curatorRuns.map((run) => {
                          const actionLabels = {
                            organize: '整理教案',
                            custom: '自定义整理',
                            settings: '更新配置',
                            settings_update: '更新配置',
                            rollback: '撤销回滚',
                          };
                          return (
                            <div key={run.id} className="kl-ldr-card">
                              <div className="kl-ldr-card-header">
                                <div className="kl-ldr-card-title-group">
                                  <span className="kl-ldr-topic">#{run.id} · {actionLabels[run.action] || run.action}</span>
                                  <span className={`kl-ldr-status-pill status-${run.status === 'completed' ? 'graduated' : 'active'}`}>
                                    {run.status}
                                  </span>
                                  {run.rag_reindexed ? (
                                    <span className="kl-ldr-lesson-tag">RAG 已重刷</span>
                                  ) : null}
                                </div>
                                <div className="kl-ldr-card-actions">
                                  {run.git_commit_after && (
                                    <button
                                      type="button"
                                      className="kl-ldr-action-btn"
                                      onClick={() => handleToggleCuratorDiff(run.id)}
                                    >
                                      查看 Diff
                                    </button>
                                  )}
                                  {run.action !== 'rollback' && run.git_commit_before && (
                                    <button
                                      type="button"
                                      className="kl-ldr-action-btn dismiss"
                                      disabled={curatorBusy}
                                      onClick={() => handleCuratorRollback(run.id)}
                                    >
                                      撤销回滚
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="kl-ldr-field">{run.summary}</div>
                              <div className="kl-ldr-meta">
                                时间：{run.created_at}
                                {Array.isArray(run.affected_files) && run.affected_files.length > 0
                                  ? ` · 涉及文件：${run.affected_files.join(', ')}`
                                  : ''}
                              </div>
                              {expandedDiffById[run.id] !== undefined && renderColoredDiff(expandedDiffById[run.id])}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* ISSUE-86: 课题独立 Git 提交历史可视化时间线 */}
                  <section className="kl-curator-git-section">
                    <div className="kl-curator-section-heading">课题 Git 版本时间线 ({curatorGitCommits.length})</div>
                    {curatorGitLoading ? (
                      <div className="kl-ldr-empty">正在读取课题 Git 历史...</div>
                    ) : curatorGitCommits.length === 0 ? (
                      <div className="kl-ldr-empty">当前课题暂无 Git 提交记录。</div>
                    ) : (
                      <div className="kl-git-timeline">
                        {curatorGitCommits.map((commit) => {
                          const isDiffOpen = expandedGitDiffByHash[commit.hash] !== undefined;
                          const shortTime = commit.timestamp ? commit.timestamp.replace('T', ' ').slice(0, 16) : '';
                          return (
                            <div key={commit.hash} className="kl-git-node">
                              <div className="kl-git-node-dot" aria-hidden="true" />
                              <div className="kl-git-node-card">
                                <div className="kl-git-node-top">
                                  <code className="kl-git-sha">{commit.short_hash}</code>
                                  <span className="kl-git-msg">{commit.message}</span>
                                  <span className="kl-git-time">{shortTime}</span>
                                  <button
                                    type="button"
                                    className="kl-ldr-action-btn"
                                    onClick={() => handleToggleGitCommitDiff(commit.hash)}
                                  >
                                    {isDiffOpen ? '收起 Diff' : 'Diff'}
                                  </button>
                                </div>
                                {Array.isArray(commit.files) && commit.files.length > 0 && (
                                  <div className="kl-git-file-badges">
                                    {commit.files.map((f, fIdx) => (
                                      <span key={`${commit.hash}-${fIdx}`} className={`kl-git-file-badge st-${(f.status || 'M').toLowerCase()}`}>
                                        <span className="kl-git-st-tag">{f.status}</span>
                                        <span>{f.path}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {isDiffOpen && renderColoredDiff(expandedGitDiffByHash[commit.hash])}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              </>
            ) : activeWorkbenchView === 'ldr' ? (
              <>
                <div className="kl-workbench-toolbar">
                  <div className="kl-toolbar-left-group">
                    <button
                      type="button"
                      className="kl-back-tree-btn"
                      onClick={() => setMobileView('tree')}
                      title="返回目录大纲"
                      aria-label="返回目录大纲"
                    >
                      <Icons.ArrowLeft />
                    </button>
                    <div className="kl-breadcrumb">
                      <span className="kl-bc-course">
                        {courses.find(c => c.id === currentCourseId)?.name || currentCourseId}
                      </span>
                      <span className="kl-bc-sep">/</span>
                      <span className="kl-bc-cat">LDRs</span>
                      <span className="kl-bc-sep">/</span>
                      <span className="kl-bc-file">易错点复习追踪</span>
                    </div>
                  </div>
                  <div className="kl-toolbar-actions">
                    <div className="kl-mode-segment">
                      {[
                        { key: 'all', label: '全部' },
                        { key: 'active', label: '复习中' },
                        { key: 'graduated', label: '已毕业' },
                        { key: 'dismissed', label: '已取消' }
                      ].map(tab => (
                        <button
                          key={tab.key}
                          type="button"
                          className={`kl-seg-btn ${ldrFilter === tab.key ? 'active' : ''}`}
                          onClick={() => setLdrFilter(tab.key)}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="kl-content-container kl-ldr-panel">
                  {ldrLoading ? (
                    <div className="kl-ldr-empty">正在加载易错点记录...</div>
                  ) : (() => {
                    const filteredLdrs = ldrFilter === 'all'
                      ? ldrList
                      : ldrList.filter(item => item.status === ldrFilter);
                    if (filteredLdrs.length === 0) {
                      return (
                        <div className="kl-ldr-empty">
                          暂无符合条件的易错点记录（仅在测验或实战做错时由系统自动提炼写入，不做流水账记录）。
                        </div>
                      );
                    }
                    const statusLabels = {
                      active: '复习中',
                      graduated: '已毕业',
                      dismissed: '已取消'
                    };
                    return (
                      <div className="kl-ldr-list">
                        {filteredLdrs.map(item => (
                          <div key={item.id} className={`kl-ldr-card status-${item.status}`}>
                            <div className="kl-ldr-card-header">
                              <div className="kl-ldr-card-title-group">
                                <span className="kl-ldr-topic">{item.topic}</span>
                                {item.lesson_no ? (
                                  <span className="kl-ldr-lesson-tag">课时 {item.lesson_no}</span>
                                ) : null}
                                <span className="kl-ldr-stage-pill">
                                  {item.review_stage}/{item.max_stage || 5}
                                </span>
                                <span className={`kl-ldr-status-pill status-${item.status}`}>
                                  {statusLabels[item.status] || item.status}
                                </span>
                              </div>
                              <div className="kl-ldr-card-actions">
                                {item.status === 'active' && (
                                  <button
                                    type="button"
                                    className="kl-ldr-action-btn dismiss"
                                    disabled={ldrBusyId === item.id}
                                    onClick={() => handleDismissLdr(item.id)}
                                  >
                                    取消误判
                                  </button>
                                )}
                                {item.status === 'dismissed' && (
                                  <button
                                    type="button"
                                    className="kl-ldr-action-btn restore"
                                    disabled={ldrBusyId === item.id}
                                    onClick={() => handleRestoreLdr(item.id)}
                                  >
                                    恢复复习
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="kl-ldr-field">
                              <span className="kl-ldr-field-label">易错点：</span>
                              <span>{item.misconception}</span>
                            </div>
                            {item.correction && (
                              <div className="kl-ldr-field">
                                <span className="kl-ldr-field-label">纠偏要点：</span>
                                <span>{item.correction}</span>
                              </div>
                            )}
                            {item.status === 'active' && item.next_review_at && (
                              <div className="kl-ldr-meta">
                                下次间隔回测：{item.next_review_at}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </>
            ) : selectedFilePath ? (
              <>
                {/* Workbench Toolbar */}
                <div className="kl-workbench-toolbar">
                  <div className="kl-toolbar-left-group">
                    <button
                      type="button"
                      className="kl-back-tree-btn"
                      onClick={() => setMobileView('tree')}
                      title="返回目录大纲"
                      aria-label="返回目录大纲"
                    >
                      <Icons.ArrowLeft />
                    </button>
                    <div className="kl-breadcrumb">
                      <span className="kl-bc-course">
                        {courses.find(c => c.id === currentCourseId)?.name || currentCourseId}
                      </span>
                      <span className="kl-bc-sep">/</span>
                      <span className="kl-bc-cat">{activeCategory}</span>
                      <span className="kl-bc-sep">/</span>
                      <span className="kl-bc-file">{activeRawFileName}</span>
                    </div>
                  </div>

                  <div className="kl-toolbar-actions">
                    {embedded ? (
                      <>
                        {!isReadOnlyFile && !previewCodeLang && mode !== 'edit' && (
                          <button
                            type="button"
                            className={`kl-icon-action-btn${mode === 'mindmap' ? ' active' : ''}`}
                            onClick={() => setMode(mode === 'mindmap' ? 'preview' : 'mindmap')}
                            title={mode === 'mindmap' ? '返回文档预览' : '思维导图视图'}
                            aria-label="思维导图视图"
                          >
                            <Icons.Mindmap />
                          </button>
                        )}
                        {(mode === 'preview' || mode === 'mindmap') && !isDrafting && !isReadOnlyFile && (
                          <button
                            type="button"
                            className="kl-icon-action-btn"
                            onClick={() => setMode('edit')}
                            title="编辑当前文档"
                            aria-label="编辑当前文档"
                          >
                            <Icons.Edit />
                          </button>
                        )}
                        {mode === 'edit' && !isReadOnlyFile && (
                          <>
                            <button
                              type="button"
                              className="kl-icon-action-btn"
                              onClick={() => setMode('preview')}
                              title="退出编辑返回预览"
                              aria-label="退出编辑"
                            >
                              <Icons.Close />
                            </button>
                            <button
                              type="button"
                              className="kl-icon-action-btn primary"
                              onClick={handleSave}
                              disabled={isSaving || isSubmittingHw || isDrafting}
                              title={isSaving ? '正在保存与同步...' : (isSettingsFile ? '保存并同步配置 (Ctrl+S)' : '保存并同步 RAG (Ctrl+S)')}
                              aria-label="保存"
                            >
                              <Icons.Save />
                            </button>
                          </>
                        )}
                        {isMatchingAssignment && !isDrafting && (
                          <button
                            type="button"
                            className="kl-btn-submit-hw"
                            onClick={handleSaveAndSubmitHomework}
                            disabled={isSaving || isSubmittingHw}
                          >
                            <Icons.Check /> {isSubmittingHw ? '提交中...' : '提交批改'}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {/* Mode Toggle Segment (standalone modal mode) */}
                        <div className="kl-mode-segment">
                          <button
                            type="button"
                            className={`kl-seg-btn ${mode === 'preview' ? 'active' : ''}`}
                            onClick={() => setMode('preview')}
                          >
                            <Icons.Eye /> 预览
                          </button>
                          {!isReadOnlyFile && !previewCodeLang && (
                            <button
                              type="button"
                              className={`kl-seg-btn ${mode === 'mindmap' ? 'active' : ''}`}
                              onClick={() => setMode('mindmap')}
                              title="将当前 Markdown 展开为交互式思维导图"
                            >
                              <Icons.Mindmap /> 导图
                            </button>
                          )}
                          <button
                            type="button"
                            className={`kl-seg-btn ${mode === 'edit' ? 'active' : ''}`}
                            onClick={() => {
                              if (!isDrafting && !isReadOnlyFile) setMode('edit');
                            }}
                            disabled={isDrafting || isReadOnlyFile}
                            title={isDrafting ? '目标拟定期禁止编辑' : (isReadOnlyFile ? '交互 HTML 微课仅支持只读预览' : '切换到编辑模式')}
                          >
                            <Icons.Edit /> 编辑
                          </button>
                        </div>

                        {/* Action Buttons */}
                        {mode === 'edit' && !isReadOnlyFile && (
                          <button
                            type="button"
                            className="kl-btn-primary"
                            onClick={handleSave}
                            disabled={isSaving || isSubmittingHw || isDrafting}
                          >
                            <Icons.Save /> {isSaving ? '正在保存与同步...' : (isSettingsFile ? '保存并同步配置' : '保存并同步 RAG')}
                          </button>
                        )}
                        {isMatchingAssignment && !isDrafting && (
                          <button
                            type="button"
                            className="kl-btn-submit-hw"
                            onClick={handleSaveAndSubmitHomework}
                            disabled={isSaving || isSubmittingHw}
                          >
                            <Icons.Check /> {isSubmittingHw ? '正在提交批改...' : '保存并提交批改'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {isMatchingAssignment && (
                  <div className="kl-assignment-banner">
                    <div className="kl-assignment-banner-title">
                      课时 {activeAssignment.lesson_no} 作业：{activeAssignment.title}
                    </div>
                    {activeAssignment.requirements && (
                      <div className="kl-assignment-banner-req">{activeAssignment.requirements}</div>
                    )}
                  </div>
                )}

                {/* Status Notice Banner */}
                {isDrafting && (
                  <div className="kl-alert-banner warning">
                    <Icons.Lock />
                    <span>当前课程正处于目标拟定期，档案库处于只读防漂移锁定状态，禁止保存修改。</span>
                  </div>
                )}

                {saveStatus && (
                  <div className={`kl-alert-banner ${saveStatus.type}${saveStatusFading ? ' fading-out' : ''}`}>
                    {saveStatus.type === 'success' ? <Icons.Check /> : <Icons.Lock />}
                    <span>{saveStatus.message}</span>
                  </div>
                )}

                {/* Content View Area */}
                <div className="kl-content-container">
                  {mode === 'mindmap' && !isReadOnlyFile && !previewCodeLang ? (
                    <MarkmapViewer
                      markdown={editedContent}
                      title={activeRawFileName || '知识导图'}
                    />
                  ) : mode === 'preview' ? (
                    <article className="kl-markdown-preview">
                      <ReactMarkdown
                        remarkPlugins={remarkPlugins}
                        rehypePlugins={rehypePlugins}
                        components={{
                          h1: ({ children, ...props }) => <h1 className="kl-md-h1" {...props}>{children}</h1>,
                          h2: ({ children, ...props }) => <h2 className="kl-md-h2" {...props}>{children}</h2>,
                          h3: ({ children, ...props }) => <h3 className="kl-md-h3" {...props}>{children}</h3>,
                          p: ({ children, ...props }) => <p className="kl-md-p" {...props}>{children}</p>,
                          ul: ({ children, ...props }) => <ul className="kl-md-ul" {...props}>{children}</ul>,
                          ol: ({ children, ...props }) => <ol className="kl-md-ol" {...props}>{children}</ol>,
                          blockquote: ({ children, ...props }) => (
                            <blockquote className="kl-md-blockquote" {...props}>{children}</blockquote>
                          ),
                          code({ node, inline, className, children, ...props }) {
                            const match = /language-(\w+)/.exec(className || '');
                            const rawCode = String(children).replace(/\n$/, '');
                            if (!inline && match && match[1].toLowerCase() === 'mermaid') {
                              return <MermaidBlock code={rawCode} />;
                            }
                            return !inline && match ? (
                              <div className="kl-code-block-wrapper">
                                <SyntaxHighlighter
                                  style={vscDarkPlus}
                                  language={match[1]}
                                  PreTag="div"
                                  customStyle={{
                                    margin: 0,
                                    padding: '16px',
                                    background: '#15171e',
                                    fontSize: '13px',
                                    lineHeight: '1.6',
                                    fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace"
                                  }}
                                  {...props}
                                >
                                  {rawCode}
                                </SyntaxHighlighter>
                              </div>
                            ) : (
                              <code className="kl-inline-code" {...props}>
                                {children}
                              </code>
                            );
                          },
                          table: ({ node, ...props }) => (
                            <div className="kl-table-wrapper">
                              <table className="kl-markdown-table" {...props} />
                            </div>
                          )
                        }}
                      >
                        {editedContent
                          ? (previewCodeLang ? `\`\`\`${previewCodeLang}\n${editedContent}\n\`\`\`` : editedContent)
                          : '*(该文档暂无内容)*'}
                      </ReactMarkdown>
                    </article>
                  ) : (
                    <div className="kl-editor-wrapper">
                      <textarea
                        className="kl-markdown-editor"
                        value={editedContent}
                        onChange={(e) => setEditedContent(e.target.value)}
                        placeholder="在此键入 Markdown 文档内容... (支持 Ctrl+S 快速保存)"
                        spellCheck={false}
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="kl-empty-workbench">
                <button
                  type="button"
                  className="kl-back-tree-btn kl-empty-back-btn"
                  onClick={() => setMobileView('tree')}
                  title="返回目录大纲"
                  aria-label="返回目录大纲"
                >
                  <Icons.ArrowLeft />
                </button>
                <div className="kl-empty-icon"><Icons.Library /></div>
                <h3>知识与微课档案工作台</h3>
                <p>请在左侧目录树中挑选微课课时、沙盒演练或引录文档。</p>
                <div className="kl-empty-tips">
                  <span>支持实时 LaTeX 数学公式渲染</span>
                  <span className="kl-dot">·</span>
                  <span>分课程目录严格物理隔离</span>
                  <span className="kl-dot">·</span>
                  <span>一键保存实时向量化索引</span>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Inline Modal: Create Course Project */}
      {showCreateCourseModal && (
        <div className="kl-submodal-overlay" onClick={() => setShowCreateCourseModal(false)}>
          <div className="kl-submodal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="kl-submodal-header">
              <h4>新建独立课程课题</h4>
              <button
                type="button"
                className="kl-close-btn"
                onClick={() => setShowCreateCourseModal(false)}
              >
                <Icons.Close />
              </button>
            </div>
            <form onSubmit={handleCreateCourseSubmit} className="kl-submodal-form">
              <div className="kl-form-group">
                <label>课题代号 (ID / Slug):</label>
                <input
                  type="text"
                  placeholder="例如: navier-stokes 或 quantum-computing"
                  value={newCourseId}
                  onChange={(e) => setNewCourseId(e.target.value)}
                  autoFocus
                />
                <span className="kl-form-tip">只允许字母、数字、下划线与中划线，用于物理隔离目录</span>
              </div>
              <div className="kl-form-group">
                <label>课题显示名称 (Name):</label>
                <input
                  type="text"
                  placeholder="例如: Navier-Stokes 有限时间爆破课题"
                  value={newCourseName}
                  onChange={(e) => setNewCourseName(e.target.value)}
                />
              </div>

              {createCourseError && (
                <div className="kl-form-error">{createCourseError}</div>
              )}

              <div className="kl-form-actions">
                <button
                  type="button"
                  className="kl-btn-subtle"
                  onClick={() => setShowCreateCourseModal(false)}
                >
                  取消
                </button>
                <button type="submit" className="kl-btn-primary">
                  创建课程空间
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="kl-embedded-shell" role="region" aria-label="知识与微课档案库">
        {dialogContent}
      </div>
    );
  }

  return (
    <div className="kl-modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      {dialogContent}
    </div>
  );
};

export default KnowledgeLibraryModal;

