import React, { useState, useEffect, useMemo, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { API_BASE } from '../config';
import { remarkPlugins, rehypePlugins } from '../utils/markdownPlugins';

// Pure SVG Icons (Strictly Zero Emoji)
const Icons = {
  Library: () => (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
      <path d="M1 2.5A1.5 1.5 0 0 1 2.5 1h3A1.5 1.5 0 0 1 7 2.5v11A1.5 1.5 0 0 1 5.5 15h-3A1.5 1.5 0 0 1 1 13.5v-11zm1.5-.5a.5.5 0 0 0-.5.5v11a.5.5 0 0 0 .5.5h3a.5.5 0 0 0 .5-.5v-11a.5.5 0 0 0-.5-.5h-3zM9 2.5A1.5 1.5 0 0 1 10.5 1h3A1.5 1.5 0 0 1 15 2.5v11a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 13.5v-11zm1.5-.5a.5.5 0 0 0-.5.5v11a.5.5 0 0 0 .5.5h3a.5.5 0 0 0 .5-.5v-11a.5.5 0 0 0-.5-.5h-3z" />
    </svg>
  ),
  Folder: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M.54 3.87.5 3a2 2 0 0 1 2-2h3.672a2 2 0 0 1 1.414.586l.828.828A2 2 0 0 0 9.828 3h3.672a2 2 0 0 1 2 2v1H.54zm14.92 2.13H.5v7a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7z" />
    </svg>
  ),
  FileText: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M4 0h5.293A1 1 0 0 1 10 .293L13.707 4a1 1 0 0 1 .293.707V14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2zm5.5 1.5v2a1 1 0 0 0 1 1h2l-3-3zM4.5 7a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1h-7zm0 2.5a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1h-7zm0 2.5a.5.5 0 0 0 0 1h4a.5.5 0 0 0 0-1h-4z" />
    </svg>
  ),
  Search: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" />
    </svg>
  ),
  Lock: () => (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 1a2 2 0 0 0-2 2v4H5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-1V3a2 2 0 0 0-2-2zm1 6V3a1 1 0 0 0-2 0v4h2z" />
    </svg>
  ),
  ChevronDown: () => (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
      <path fillRule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z" />
    </svg>
  ),
  ChevronLeft: () => (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
      <path fillRule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z" />
    </svg>
  ),
  ChevronRight: () => (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
      <path fillRule="evenodd" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z" />
    </svg>
  ),
  Plus: () => (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 2a.75.75 0 0 1 .75.75v4.5h4.5a.75.75 0 0 1 0 1.5h-4.5v4.5a.75.75 0 0 1-1.5 0v-4.5h-4.5a.75.75 0 0 1 0-1.5h4.5v-4.5A.75.75 0 0 1 8 2z" />
    </svg>
  ),
  Save: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M2 1a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4.414a1 1 0 0 0-.293-.707l-2.414-2.414A1 1 0 0 0 11.586 1H2zm10 1v3H4V2h8zM4 14V8h8v6H4z" />
    </svg>
  ),
  Eye: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8zM1.173 8a13.133 13.133 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.133 13.133 0 0 1 14.828 8c-.058.087-.122.183-.195.288-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5c-2.12 0-3.879-1.168-5.168-2.457A13.134 13.134 0 0 1 1.172 8z" />
      <path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7 8a1 1 0 1 1 2 0 1 1 0 0 1-2 0z" />
    </svg>
  ),
  Edit: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M12.146.146a.5.5 0 0 1 .708 0l3 3a.5.5 0 0 1 0 .708l-10 10a.5.5 0 0 1-.168.11l-5 2a.5.5 0 0 1-.65-.65l2-5a.5.5 0 0 1 .11-.168l10-10zM11.207 2.5 13.5 4.793 14.793 3.5 12.5 1.207 11.207 2.5zm1.586 3L10.5 3.207 4 9.707V10h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.293l6.5-6.5zm-9.761 5.175-.806 2.016 2.016-.806-1.21-1.21z" />
    </svg>
  ),
  Check: () => (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
      <path d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0z" />
    </svg>
  ),
  Close: () => (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
      <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z" />
    </svg>
  ),
  Repeat: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M11 5.466V4H5a4 4 0 0 0-3.584 5.777.5.5 0 1 1-.896.446A5 5 0 0 1 5 3h6V1.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384l-2.36 1.966a.25.25 0 0 1-.41-.192zm3.81.086a.5.5 0 0 1 .67.225A5 5 0 0 1 11 13H5v1.466a.25.25 0 0 1-.41.192l-2.36-1.966a.25.25 0 0 1 0-.384l2.36-1.966a.25.25 0 0 1 .41.192V12h6a4 4 0 0 0 3.585-5.777.5.5 0 0 1 .225-.67z" />
    </svg>
  ),
  Curator: () => (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
      <path d="M2 2.5A1.5 1.5 0 0 1 3.5 1h9A1.5 1.5 0 0 1 14 2.5v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 13.5v-11zM3.5 2a.5.5 0 0 0-.5.5v11a.5.5 0 0 0 .5.5h9a.5.5 0 0 0 .5-.5v-11a.5.5 0 0 0-.5-.5h-9zM5 5h6v1H5V5zm0 2.5h6v1H5v-1zM5 10h4v1H5v-1z" />
    </svg>
  ),
  Trash: () => (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4h11" />
      <path d="M6 4V2.5a.8.8 0 0 1 .8-.8h2.4a.8.8 0 0 1 .8.8V4" />
      <path d="M4 4l.7 9a1.2 1.2 0 0 0 1.2 1.1h4.2a1.2 1.2 0 0 0 1.2-1.1L12 4" />
      <path d="M6.6 7v4.2M9.4 7v4.2" />
    </svg>
  )
};

const DELETABLE_CATEGORIES = new Set(['References', 'Sandbox', 'Lessons']);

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

  // Course creation state
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [newCourseId, setNewCourseId] = useState('');
  const [newCourseName, setNewCourseName] = useState('');
  const [createCourseError, setCreateCourseError] = useState('');

  // Saving & deleting state
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmittingHw, setIsSubmittingHw] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState(null);
  const [deletingPath, setDeletingPath] = useState(null);
  const prevIsOpenRef = React.useRef(false);

  // LDR Spaced-Repetition Panel state (ISSUE-72)
  const [activeWorkbenchView, setActiveWorkbenchView] = useState('file'); // 'file' | 'ldr' | 'curator'
  const [ldrList, setLdrList] = useState([]);
  const [ldrLoading, setLdrLoading] = useState(false);
  const [ldrFilter, setLdrFilter] = useState('all'); // 'all' | 'active' | 'graduated' | 'dismissed'
  const [ldrBusyId, setLdrBusyId] = useState(null);

  // Independent Academic Curator (白提子) Panel state (ISSUE-74)
  const [curatorRuns, setCuratorRuns] = useState([]);
  const [curatorLoading, setCuratorLoading] = useState(false);
  const [curatorBusy, setCuratorBusy] = useState(false);
  const [curatorInstruction, setCuratorInstruction] = useState('');
  const [curatorStatusMsg, setCuratorStatusMsg] = useState(null);
  const [expandedDiffById, setExpandedDiffById] = useState({});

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

  // Independent Curator (白提子) handlers (ISSUE-74)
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
  }, []);

  const handleOpenCuratorPanel = () => {
    setActiveWorkbenchView('curator');
    setSelectedFilePath(null);
    setSaveStatus(null);
    setCuratorStatusMsg(null);
    setExpandedDiffById({});
    setMobileView('workbench');
    fetchCuratorRuns(currentCourseId);
  };

  const handleCuratorOrganize = async () => {
    setCuratorBusy(true);
    setCuratorStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/curator/organize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course_id: currentCourseId })
      });
      if (res.ok) {
        const data = await res.json();
        setCuratorStatusMsg({ type: 'success', text: data.run?.summary || '教案与术语整理完成' });
        await fetchCuratorRuns(currentCourseId);
        fetchTree(currentCourseId);
        if (onFileSaved) onFileSaved('References/', '', currentCourseId);
      } else {
        const err = await res.json().catch(() => ({}));
        setCuratorStatusMsg({ type: 'error', text: err.detail || '整理失败' });
      }
    } catch (e) {
      setCuratorStatusMsg({ type: 'error', text: `网络错误: ${e.message}` });
    } finally {
      setCuratorBusy(false);
    }
  };

  const handleCuratorSettingsSubmit = async (e) => {
    e.preventDefault();
    if (!curatorInstruction.trim()) return;
    setCuratorBusy(true);
    setCuratorStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/curator/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ course_id: currentCourseId, instruction: curatorInstruction.trim() })
      });
      if (res.ok) {
        const data = await res.json();
        setCuratorInstruction('');
        setCuratorStatusMsg({ type: 'success', text: data.run?.summary || '课题配置已更新' });
        await fetchCuratorRuns(currentCourseId);
        fetchTree(currentCourseId);
        if (onFileSaved) onFileSaved('Settings/user_mission.md', '', currentCourseId);
      } else {
        const err = await res.json().catch(() => ({}));
        setCuratorStatusMsg({ type: 'error', text: err.detail || '更新配置失败' });
      }
    } catch (err) {
      setCuratorStatusMsg({ type: 'error', text: `网络错误: ${err.message}` });
    } finally {
      setCuratorBusy(false);
    }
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

  return (
    <div className="kl-modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="kl-modal-dialog" onClick={(e) => e.stopPropagation()} onKeyDown={handleKeyDown}>
        {/* Top Header */}
        <header className="kl-modal-header">
          <div className="kl-header-title">
            <span className="kl-header-icon"><Icons.Library /></span>
            <span className="kl-title-text">知识与微课档案库</span>
          </div>

          {/* Course Project Selector */}
          <div className="kl-course-selector-wrapper">
            <span className="kl-selector-label">课程课题:</span>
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
            <button
              type="button"
              className="kl-btn-subtle"
              onClick={() => setShowCreateCourseModal(true)}
              title="新建独立课程课题"
            >
              <Icons.Plus /> 新建课题
            </button>
          </div>

          <div className="kl-header-right">
            {isDrafting && (
              <div className="kl-draft-lock-badge" title="当前课程处于目标拟定期，档案库处于只读锁定保护">
                <Icons.Lock />
                <span>目标拟定期 · 只读锁定</span>
              </div>
            )}
            <button
              type="button"
              className="kl-close-btn"
              onClick={onClose}
              title="关闭档案库"
              aria-label="关闭"
            >
              <Icons.Close />
            </button>
          </div>
        </header>

        {/* Modal Body: Split Pane Studio */}
        <div className={`kl-modal-body mobile-view-${mobileView}`}>
          {/* Left Pane: Hierarchy Tree Sidebar */}
          <aside className={`kl-sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`}>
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

          {/* 桌面端边框居中半圆折叠手柄 */}
          <button
            type="button"
            className={`kl-sidebar-border-handle ${isSidebarCollapsed ? 'collapsed' : ''}`}
            onClick={() => setIsSidebarCollapsed(prev => !prev)}
            title={isSidebarCollapsed ? "展开课程目录" : "收起课程目录"}
            aria-label={isSidebarCollapsed ? "展开课程目录" : "收起课程目录"}
          >
            <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
              {isSidebarCollapsed ? (
                <path fillRule="evenodd" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/>
              ) : (
                <path fillRule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/>
              )}
            </svg>
          </button>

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
                      <Icons.ChevronLeft />
                      <span>返回大纲</span>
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
                          独立执行 References 去冗余合并、术语分级、Lessons 索引对齐（绝对保留 USER_OWNED）、Git 快照与 ChromaDB 重刷；物理隔离主导师记忆。
                        </div>
                      </div>
                      <button
                        type="button"
                        className="kl-btn-primary"
                        disabled={curatorBusy || isDrafting}
                        onClick={handleCuratorOrganize}
                      >
                        {curatorBusy ? '整理执行中...' : '一键整理教案与术语'}
                      </button>
                    </div>
                  </section>

                  <section className="kl-curator-card">
                    <div className="kl-curator-card-title">自然语言调整课题配置 (Settings)</div>
                    <form className="kl-curator-settings-form" onSubmit={handleCuratorSettingsSubmit}>
                      <input
                        type="text"
                        className="kl-curator-input"
                        value={curatorInstruction}
                        onChange={(e) => setCuratorInstruction(e.target.value)}
                        placeholder="告诉白提子你想怎么调整本课题配置（例如：每天改学 30 分钟，多举实战案例）..."
                        disabled={curatorBusy || isDrafting}
                      />
                      <button
                        type="submit"
                        className="kl-btn-primary"
                        disabled={curatorBusy || isDrafting || !curatorInstruction.trim()}
                      >
                        提交配置需求
                      </button>
                    </form>
                  </section>

                  {curatorStatusMsg && (
                    <div className={`kl-alert-banner ${curatorStatusMsg.type}`}>
                      {curatorStatusMsg.type === 'success' ? <Icons.Check /> : <Icons.Lock />}
                      <span>{curatorStatusMsg.text}</span>
                    </div>
                  )}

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
                              {expandedDiffById[run.id] !== undefined && (
                                <pre className="kl-curator-diff">{expandedDiffById[run.id]}</pre>
                              )}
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
                      <Icons.ChevronLeft />
                      <span>返回大纲</span>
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
                      <Icons.ChevronLeft />
                      <span>返回大纲</span>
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
                    {/* Mode Toggle Segment */}
                    <div className="kl-mode-segment">
                      <button
                        type="button"
                        className={`kl-seg-btn ${mode === 'preview' ? 'active' : ''}`}
                        onClick={() => setMode('preview')}
                      >
                        <Icons.Eye /> 预览
                      </button>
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
                  <div className={`kl-alert-banner ${saveStatus.type}`}>
                    {saveStatus.type === 'success' ? <Icons.Check /> : <Icons.Lock />}
                    <span>{saveStatus.message}</span>
                  </div>
                )}

                {/* Content View Area */}
                <div className="kl-content-container">
                  {mode === 'preview' ? (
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
                                  {String(children).replace(/\n$/, '')}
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
                >
                  <Icons.ChevronLeft />
                  <span>返回目录大纲</span>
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
    </div>
  );
};

export default KnowledgeLibraryModal;

