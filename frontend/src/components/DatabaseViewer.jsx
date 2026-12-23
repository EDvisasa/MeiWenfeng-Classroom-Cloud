import React, { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../config';
const EMPTY_FILTERS = {
  keyword: '',
  dateFrom: '',
  dateTo: '',
  status: 'all',
  liked: '',
};

const EMPTY_CAPS = {
  date_col: null,
  has_status: false,
  has_liked: false,
  has_keyword: false,
};

export default function DatabaseViewer({ onClose, initialTable, embedded = false }) {
  const [tables, setTables] = useState([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [tableData, setTableData] = useState({ columns: [], data: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedCell, setExpandedCell] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [totalCount, setTotalCount] = useState(0);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(Boolean(embedded));
  const [sidebarWidth, setSidebarWidth] = useState(192);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const handleStartSidebarResize = (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const initW = sidebarWidth;
    const bodyEl = event.currentTarget.closest('.db-viewer-body');
    const maxAllowed = bodyEl ? Math.max(140, Math.min(300, bodyEl.clientWidth - 180)) : 300;
    setIsResizingSidebar(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (moveEv) => {
      const next = Math.round(Math.min(maxAllowed, Math.max(140, initW + (moveEv.clientX - startX))));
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
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [filterCaps, setFilterCaps] = useState(EMPTY_CAPS);
  const dragPosRef = useRef({ x: 0, y: 0 });

  // Fetch list of tables on mount
  useEffect(() => {
    fetchTables();
  }, []);

  // Fetch table data when a table is selected
  useEffect(() => {
    setExpandedCell(null);
    setCurrentPage(1);
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setFilterCaps(EMPTY_CAPS);
    if (selectedTable) {
      fetchTableData(selectedTable, 1, pageSize, EMPTY_FILTERS);
    } else {
      setTableData({ columns: [], data: [] });
      setTotalCount(0);
    }
  }, [selectedTable]);

  // Handle Escape key to collapse expanded cell first, or close modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (expandedCell) {
          setExpandedCell(null);
        } else if (!embedded && onClose) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [expandedCell, onClose, embedded]);

  const fetchTables = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/db/tables`);
      if (res.ok) {
        const data = await res.json();
        setTables(data.tables || []);
        if (data.tables && data.tables.length > 0) {
          if (initialTable && data.tables.includes(initialTable)) {
            setSelectedTable(initialTable);
          } else {
            setSelectedTable(data.tables[0]);
          }
        }
      } else {
        setError('Failed to fetch tables');
      }
    } catch (err) {
      setError(err.toString());
    }
  };

  const fetchTableData = async (tableName, page = currentPage, size = pageSize, activeFilters = appliedFilters) => {
    if (!tableName) return;
    setLoading(true);
    setError('');
    setExpandedCell(null);
    try {
      const offset = (page - 1) * size;
      const params = new URLSearchParams({
        limit: String(size),
        offset: String(offset),
      });
      if (activeFilters?.keyword && activeFilters.keyword.trim()) {
        params.set('keyword', activeFilters.keyword.trim());
      }
      if (activeFilters?.dateFrom) {
        params.set('date_from', activeFilters.dateFrom);
      }
      if (activeFilters?.dateTo) {
        params.set('date_to', activeFilters.dateTo);
      }
      if (activeFilters?.status && activeFilters.status !== 'all') {
        params.set('status', activeFilters.status);
      }
      if (activeFilters?.liked === '0' || activeFilters?.liked === '1') {
        params.set('liked', activeFilters.liked);
      }

      const res = await fetch(`${API_BASE}/api/chat/db/tables/${tableName}?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setTableData({ columns: data.columns || [], data: data.data || [] });
        const total = typeof data.total === 'number' ? data.total : (data.data ? data.data.length : 0);
        setTotalCount(total);
        if (data.filter_capabilities) {
          setFilterCaps({
            date_col: data.filter_capabilities.date_col || null,
            has_status: Boolean(data.filter_capabilities.has_status),
            has_liked: Boolean(data.filter_capabilities.has_liked),
            has_keyword: Boolean(data.filter_capabilities.has_keyword),
          });
        } else {
          setFilterCaps(EMPTY_CAPS);
        }
      } else {
        setError(`Failed to fetch data for ${tableName}`);
      }
    } catch (err) {
      setError(err.toString());
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFilters = (e) => {
    if (e) e.preventDefault();
    const next = { ...filters };
    setAppliedFilters(next);
    setCurrentPage(1);
    fetchTableData(selectedTable, 1, pageSize, next);
  };

  const handleResetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setCurrentPage(1);
    fetchTableData(selectedTable, 1, pageSize, EMPTY_FILTERS);
  };

  const hasAnyFilterCap = Boolean(
    filterCaps.has_keyword || filterCaps.date_col || filterCaps.has_status || filterCaps.has_liked
  );

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startRow = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endRow = Math.min(currentPage * pageSize, totalCount);

  const handlePrevPage = () => {
    if (currentPage > 1 && !loading) {
      const newPage = currentPage - 1;
      setCurrentPage(newPage);
      fetchTableData(selectedTable, newPage, pageSize);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages && !loading) {
      const newPage = currentPage + 1;
      setCurrentPage(newPage);
      fetchTableData(selectedTable, newPage, pageSize);
    }
  };

  const handlePageSizeChange = (e) => {
    const newSize = Number(e.target.value);
    setPageSize(newSize);
    setCurrentPage(1);
    fetchTableData(selectedTable, 1, newSize);
  };

  const innerViewer = (
      <div className={embedded ? 'db-viewer-embedded' : 'crop-modal-content db-viewer-modal'}>
        {/* Header (embedded tab omits duplicate modal title/close bar) */}
        {!embedded && (
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-secondary)', flexShrink: 0 }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px' }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" style={{ verticalAlign: 'middle' }}><path d="M14 3c0 1.1-2.7 2-6 2S2 4.1 2 3s2.7-2 6-2 6 .9 6 2zm0 4c0 1.1-2.7 2-6 2S2 8.1 2 7V5c.8.6 2.3 1 4 1s3.2-.4 4-1v2zm0 4c0 1.1-2.7 2-6 2S2 12.1 2 11V9c.8.6 2.3 1 4 1s3.2-.4 4-1v2zm-6 4c-3.3 0-6-.9-6-2v-2c.8.6 2.3 1 4 1s3.2-.4 4-1v2c0 1.1-2.7 2-6 2z"/></svg>
            内置数据库查看器 (只读)
          </h3>
          <button 
            type="button"
            onClick={onClose}
            aria-label="关闭查看器"
            style={{ background: 'transparent', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-secondary)' }}
          >
            ×
          </button>
        </div>
        )}

        {/* Body */}
        <div className="db-viewer-body">
          
          {/* Sidebar */}
          <div
            className={`db-viewer-sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`}
            style={!isSidebarCollapsed ? { width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px` } : undefined}
          >
            <div className="db-sidebar-header">
              <span>数据表列表</span>
              <span className="db-table-count-tag">{tables.length}</span>
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {tables.map(t => (
                <div 
                  key={t}
                  onClick={() => setSelectedTable(t)}
                  style={{
                    padding: '10px 16px',
                    cursor: 'pointer',
                    fontSize: '13px',
                    background: selectedTable === t ? 'rgba(75, 108, 183, 0.1)' : 'transparent',
                    borderLeft: selectedTable === t ? '3px solid var(--accent-pink)' : '3px solid transparent',
                    color: selectedTable === t ? 'var(--accent-pink)' : 'var(--text-primary)',
                    fontWeight: selectedTable === t ? 'bold' : 'normal',
                    transition: 'all 0.2s',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" style={{ marginRight: '6px', flexShrink: 0 }}><path d="M1 3h14v10H1V3zm2 2v2h3V5H3zm5 0v2h5V5H8zM3 8v3h3V8H3zm5 0v3h5V8H8z"/></svg>
                  {t}
                </div>
              ))}
            </div>
          </div>

          {/* 数据表列表与表格区之间的可拖拽分隔线（双击恢复默认宽度） */}
          {!isSidebarCollapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整数据表列表宽度（双击恢复默认）"
              title="拖动调整列表宽度（双击复位）"
              className={`col-resizer inner-sidebar-resizer${isResizingSidebar ? ' active' : ''}`}
              onMouseDown={handleStartSidebarResize}
              onDoubleClick={() => setSidebarWidth(192)}
            />
          )}

          {/* 桌面端居中半圆折叠手柄 */}
          <button
            type="button"
            className={`db-sidebar-border-handle ${isSidebarCollapsed ? 'collapsed' : ''}`}
            style={!isSidebarCollapsed ? { left: `${sidebarWidth}px` } : undefined}
            onClick={() => setIsSidebarCollapsed(prev => !prev)}
            title={isSidebarCollapsed ? "展开数据表列表" : "收起数据表列表"}
            aria-label={isSidebarCollapsed ? "展开数据表列表" : "收起数据表列表"}
          >
            <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
              {isSidebarCollapsed ? (
                <path fillRule="evenodd" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/>
              ) : (
                <path fillRule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/>
              )}
            </svg>
          </button>

          {/* Main Content */}
          <div className="db-viewer-main">
            
            {/* Toolbar */}
            <div className="db-viewer-toolbar">
              <div className="db-toolbar-left">
                {/* 桌面端：数据表名称徽章（主） */}
                <div className="db-table-title-badge">
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" className="db-title-icon">
                    <path d="M1 3h14v10H1V3zm2 2v2h3V5H3zm5 0v2h5V5H8zM3 8v3h3V8H3zm5 0v3h5V8H8z"/>
                  </svg>
                  <span className="db-desktop-table-title">{selectedTable || '请选择数据表'}</span>
                </div>

                {/* 移动端数据表原生下拉切换器（在窄屏下自动显现） */}
                <select
                  className="db-table-select"
                  value={selectedTable}
                  onChange={(e) => setSelectedTable(e.target.value)}
                  aria-label="选择数据表"
                >
                  {tables.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>

                {/* 主次视觉分割线与操作提示（嵌入窄栏模式下隐藏防截断） */}
                {!embedded && (
                  <>
                    <span className="db-toolbar-divider" />
                    <div className="db-toolbar-tip">
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0, opacity: 0.65 }}>
                        <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14zm0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16z"/>
                        <path d="m8.93 6.588-2.29.287-.082.38.45.083c.294.07.352.176.288.469l-.738 3.468c-.194.897.105 1.319.808 1.319.545 0 1.178-.252 1.465-.598l.088-.416c-.2.176-.492.246-.686.246-.275 0-.375-.193-.304-.533L8.93 6.588zM9 4.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0z"/>
                      </svg>
                      <span>点击单元格原地展开 / 拖拽右下角拉伸</span>
                    </div>
                  </>
                )}
              </div>

              <div className="db-toolbar-right">
                <button 
                  type="button"
                  className={embedded ? 'kl-icon-action-btn' : 'db-refresh-btn'}
                  onClick={() => selectedTable && fetchTableData(selectedTable, currentPage, pageSize)}
                  disabled={!selectedTable || loading}
                  title={loading ? '刷新中...' : '刷新当前表（点击单元格可原地展开）'}
                  aria-label="刷新当前表"
                >
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" style={{ flexShrink: 0, animation: loading ? 'spin 1s linear infinite' : undefined }}>
                    <path fillRule="evenodd" d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 0 1 .908-.417A6 6 0 1 1 8 2v1z"/>
                    <path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466z"/>
                  </svg>
                  {!embedded && <span>{loading ? '刷新中...' : '刷新'}</span>}
                </button>
              </div>
            </div>

            {/* Adaptive Multi-Dimensional Filter Bar (ISSUE-75) */}
            {selectedTable && hasAnyFilterCap && (
              <form className="db-filter-bar" onSubmit={handleApplyFilters}>
                {filterCaps.has_keyword && (
                  <div className={`db-filter-field db-filter-keyword${embedded ? ' embedded' : ''}`}>
                    {!embedded && (
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="7" cy="7" r="4.8" />
                        <path d="M10.7 10.7L14 14" />
                      </svg>
                    )}
                    <input
                      type="text"
                      className="db-filter-input"
                      aria-label="关键词筛选"
                      placeholder="按关键词模糊搜索..."
                      value={filters.keyword}
                      onChange={(e) => setFilters((prev) => ({ ...prev, keyword: e.target.value }))}
                    />
                    {embedded && (
                      <div className="db-inline-search-actions">
                        {Boolean(filters.keyword) && (
                          <button
                            type="button"
                            className="db-inline-svg-btn"
                            onClick={handleResetFilters}
                            disabled={loading}
                            title="清空并重置筛选"
                            aria-label="重置"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                          </button>
                        )}
                        <button
                          type="submit"
                          className="db-inline-svg-btn"
                          disabled={loading}
                          title="查询"
                          aria-label="查询"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="11" cy="11" r="7" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {filterCaps.date_col && (
                  <div className="db-filter-date-group">
                    <div className={`db-date-input-wrap${filters.dateFrom ? ' has-value' : ''}`}>
                      <input
                        type="date"
                        className="db-filter-input db-filter-date"
                        aria-label="开始日期"
                        title={`起始日期 (${filterCaps.date_col})`}
                        value={filters.dateFrom}
                        onChange={(e) => setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))}
                      />
                      {Boolean(filters.dateFrom) && (
                        <button
                          type="button"
                          className="db-date-clear-btn"
                          onClick={() => setFilters((prev) => ({ ...prev, dateFrom: '' }))}
                          title="清除开始日期"
                          aria-label="清除开始日期"
                        >
                          <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      )}
                    </div>
                    <span className="db-filter-date-sep">至</span>
                    <div className={`db-date-input-wrap${filters.dateTo ? ' has-value' : ''}`}>
                      <input
                        type="date"
                        className="db-filter-input db-filter-date"
                        aria-label="结束日期"
                        title={`结束日期 (${filterCaps.date_col})`}
                        value={filters.dateTo}
                        onChange={(e) => setFilters((prev) => ({ ...prev, dateTo: e.target.value }))}
                      />
                      {Boolean(filters.dateTo) && (
                        <button
                          type="button"
                          className="db-date-clear-btn"
                          onClick={() => setFilters((prev) => ({ ...prev, dateTo: '' }))}
                          title="清除结束日期"
                          aria-label="清除结束日期"
                        >
                          <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(filterCaps.has_status || filterCaps.has_liked) && (
                  <div className="db-filter-select-group">
                    {filterCaps.has_status && (
                      <select
                        className="db-filter-select"
                        aria-label="状态筛选"
                        value={filters.status}
                        onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
                      >
                        <option value="all">全部状态</option>
                        <option value="active">激活 (active)</option>
                        <option value="rolled_back">已撤回 (rolled_back)</option>
                        <option value="compressed">已压缩 (compressed)</option>
                        <option value="archived">已归档 (archived)</option>
                        <option value="dismissed">已取消 (dismissed)</option>
                        <option value="assigned">待完成 (assigned)</option>
                        <option value="submitted">已提交 (submitted)</option>
                        <option value="completed">已完成 (completed)</option>
                      </select>
                    )}

                    {filterCaps.has_liked && (
                      <select
                        className="db-filter-select"
                        aria-label="点赞收藏筛选"
                        value={filters.liked}
                        onChange={(e) => setFilters((prev) => ({ ...prev, liked: e.target.value }))}
                      >
                        <option value="">全部收藏</option>
                        <option value="1">仅已点赞收藏</option>
                        <option value="0">未收藏</option>
                      </select>
                    )}
                  </div>
                )}

                {(!embedded || !filterCaps.has_keyword) && (
                <div className="db-filter-actions">
                  <button
                    type="submit"
                    className={embedded ? 'db-inline-svg-btn' : 'db-filter-btn primary'}
                    disabled={loading}
                    title="查询"
                    aria-label="查询"
                  >
                    {embedded ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="11" cy="11" r="7" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                    ) : '查询'}
                  </button>
                  <button
                    type="button"
                    className={embedded ? 'db-inline-svg-btn' : 'db-filter-btn'}
                    onClick={handleResetFilters}
                    disabled={loading}
                    title="重置筛选"
                    aria-label="重置"
                  >
                    {embedded ? (
                      <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="1 4 1 10 7 10" />
                        <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                      </svg>
                    ) : '重置'}
                  </button>
                </div>
                )}
              </form>
            )}

            {/* Error Message */}
            {error && (
              <div style={{ padding: '12px 16px', color: 'var(--danger)', fontSize: '13px', background: 'rgba(220, 20, 60, 0.1)' }}>
                {error}
              </div>
            )}

            {/* Table Area */}
            <div style={{ flex: 1, overflow: 'auto', padding: '0 16px 16px 16px', position: 'relative' }}>
              {tableData.columns.length > 0 ? (
                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: '13px', textAlign: 'left' }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                    <tr>
                      {tableData.columns.map(col => (
                        <th key={col} style={{ 
                          padding: '10px 12px', 
                          borderBottom: '2px solid var(--border-color)', 
                          background: 'var(--bg-secondary)', 
                          position: 'sticky', 
                          top: 0, 
                          zIndex: 10,
                          color: 'var(--text-primary)',
                          fontWeight: '600'
                        }}>
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tableData.data.map((row, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        {tableData.columns.map(col => {
                          const cellKey = `${idx}_${col}`;
                          const isExpanded = expandedCell === cellKey;
                          let cellValue = row[col];
                          const isNull = cellValue === null || cellValue === undefined;

                          // 保持完整原始字符串用于缩放展开
                          let fullText = isNull 
                            ? 'NULL' 
                            : (typeof cellValue === 'object' ? JSON.stringify(cellValue, null, 2) : String(cellValue));

                          // 未展开时的紧凑文本：超长文本保留前 160 字符并提示点击缩放
                          const isLong = fullText.length > 160;
                          let displayText = fullText;
                          if (!isExpanded && isLong) {
                            displayText = fullText.substring(0, 160) + '... (点击缩放展开)';
                          }

                          const handleMouseDown = (e) => {
                            dragPosRef.current = { x: e.clientX, y: e.clientY };
                          };

                          const handleCellClick = (e) => {
                            if (isNull) return;
                            // 如果发生明显拖拽（调整大小或划选文本），则不触发收回切换
                            const dx = Math.abs(e.clientX - dragPosRef.current.x);
                            const dy = Math.abs(e.clientY - dragPosRef.current.y);
                            if (dx > 5 || dy > 5) return;
                            setExpandedCell(prev => prev === cellKey ? null : cellKey);
                          };

                          return (
                            <td 
                              key={col} 
                              style={{ 
                                padding: '8px 12px', 
                                minWidth: isExpanded ? '380px' : (col === 'id' ? '50px' : '100px'),
                                maxWidth: isExpanded ? '850px' : '280px',
                                verticalAlign: 'top',
                                transition: 'all 0.2s ease'
                              }}
                            >
                              <div 
                                className={`db-table-cell ${isExpanded ? 'db-cell-expanded' : 'db-cell-compact'}`}
                                onMouseDown={handleMouseDown}
                                onClick={handleCellClick}
                                title={isExpanded ? '点击缩回紧凑视图（右下角可自由拖拽拉伸）' : (isNull ? '空值 (NULL)' : (isLong ? '点击原地缩放展开查看全文' : '点击缩放查看'))}
                                style={{
                                  minWidth: isExpanded ? '360px' : 'auto',
                                  maxWidth: isExpanded ? '850px' : '280px',
                                  maxHeight: isExpanded ? '400px' : '52px',
                                  resize: isExpanded ? 'both' : 'none',
                                  overflow: isExpanded ? 'auto' : 'hidden',
                                  wordBreak: 'break-all',
                                  whiteSpace: isExpanded ? 'pre-wrap' : 'normal',
                                  color: isNull ? 'var(--text-secondary)' : 'var(--text-primary)',
                                  fontStyle: isNull ? 'italic' : 'normal',
                                  cursor: isNull ? 'default' : 'pointer',
                                  padding: isExpanded ? '10px 14px' : '4px 6px',
                                  borderRadius: '4px',
                                  fontSize: isExpanded ? '12px' : '13px',
                                  lineHeight: isExpanded ? '1.6' : '1.4',
                                  fontFamily: isExpanded ? 'var(--font-mono, Consolas, Monaco, monospace)' : 'inherit',
                                  userSelect: isExpanded ? 'text' : 'none'
                                }}
                              >
                                {displayText}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    {tableData.data.length === 0 && !loading && (
                      <tr>
                        <td colSpan={tableData.columns.length} style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                          数据表为空
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--text-secondary)' }}>
                  {loading ? '加载中...' : '请在左侧选择数据表'}
                </div>
              )}
            </div>
            
            {/* Footer Pagination */}
            <div className="db-pagination-bar">
              <div className="db-pagination-info">
                <span>共 {totalCount} 条记录</span>
                {totalCount > 0 && (
                  <span className="db-pagination-range" style={{ opacity: 0.8 }}>
                    (第 {startRow} - {endRow} 条)
                  </span>
                )}
              </div>

              <div className="db-pagination-controls">
                <select 
                  className="db-pagination-select"
                  value={pageSize}
                  onChange={handlePageSizeChange}
                  disabled={loading}
                  aria-label="每页显示条数"
                >
                  <option value={50}>50 条/页</option>
                  <option value={100}>100 条/页</option>
                  <option value={200}>200 条/页</option>
                </select>

                <button 
                  type="button"
                  className="db-pagination-btn"
                  onClick={handlePrevPage}
                  disabled={currentPage <= 1 || loading}
                  title="上一页"
                  aria-label="上一页"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                    <path fillRule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/>
                  </svg>
                  <span className="db-pagination-btn-text">上一页</span>
                </button>

                <div className="db-pagination-page-indicator">
                  第 <strong>{currentPage}</strong> / {totalPages} 页
                </div>

                <button 
                  type="button"
                  className="db-pagination-btn"
                  onClick={handleNextPage}
                  disabled={currentPage >= totalPages || loading}
                  title="下一页"
                  aria-label="下一页"
                >
                  <span className="db-pagination-btn-text">下一页</span>
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                    <path fillRule="evenodd" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/>
                  </svg>
                </button>
              </div>
            </div>

          </div>
        </div>
      </div>
  );

  if (embedded) {
    return innerViewer;
  }

  return (
    <div className="crop-modal-overlay" style={{ zIndex: 9999 }}>
      {innerViewer}
    </div>
  );
}
