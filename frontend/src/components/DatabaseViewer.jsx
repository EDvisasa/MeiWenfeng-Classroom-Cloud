import React, { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../config';
import ComboSelect from './common/ComboSelect';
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
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: 'middle' }} aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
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
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', flexShrink: 0 }} aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>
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
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {isSidebarCollapsed ? (
                <polyline points="9 18 15 12 9 6" />
              ) : (
                <polyline points="15 18 9 12 15 6" />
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
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="db-title-icon" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>
                  </svg>
                  <span className="db-desktop-table-title">{selectedTable || '请选择数据表'}</span>
                </div>

                {/* 移动端/内嵌数据表下拉切换器 */}
                <ComboSelect
                  searchable={false}
                  monospace={false}
                  className="combo-inline db-table-select"
                  value={selectedTable}
                  onChange={(val) => setSelectedTable(val)}
                  options={tables.map((t) => ({ value: t, label: t }))}
                  ariaLabel="选择数据表"
                />

                {/* 主次视觉分割线与操作提示（嵌入窄栏模式下隐藏防截断） */}
                {!embedded && (
                  <>
                    <span className="db-toolbar-divider" />
                    <div className="db-toolbar-tip">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.65 }} aria-hidden="true">
                        <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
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
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, animation: loading ? 'spin 1s linear infinite' : undefined }} aria-hidden="true">
                    <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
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
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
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
                      <ComboSelect
                        searchable={false}
                        monospace={false}
                        className="combo-inline db-filter-combo"
                        ariaLabel="状态筛选"
                        value={filters.status}
                        onChange={(val) => setFilters((prev) => ({ ...prev, status: val }))}
                        options={[
                          { value: 'all', label: '全部状态' },
                          { value: 'active', label: '激活 (active)' },
                          { value: 'rolled_back', label: '已撤回 (rolled_back)' },
                          { value: 'compressed', label: '已压缩 (compressed)' },
                          { value: 'archived', label: '已归档 (archived)' },
                          { value: 'dismissed', label: '已取消 (dismissed)' },
                          { value: 'assigned', label: '待完成 (assigned)' },
                          { value: 'submitted', label: '已提交 (submitted)' },
                          { value: 'completed', label: '已完成 (completed)' },
                        ]}
                      />
                    )}

                    {filterCaps.has_liked && (
                      <ComboSelect
                        searchable={false}
                        monospace={false}
                        className="combo-inline db-filter-combo"
                        ariaLabel="点赞收藏筛选"
                        value={filters.liked}
                        onChange={(val) => setFilters((prev) => ({ ...prev, liked: val }))}
                        options={[
                          { value: '', label: '全部收藏' },
                          { value: '1', label: '仅已点赞收藏' },
                          { value: '0', label: '未收藏' },
                        ]}
                      />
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
                <ComboSelect
                  searchable={false}
                  monospace={false}
                  placement="top"
                  className="combo-inline db-pagination-combo"
                  value={String(pageSize)}
                  onChange={(val) => handlePageSizeChange({ target: { value: val } })}
                  disabled={loading}
                  ariaLabel="每页显示条数"
                  options={[
                    { value: '50', label: '50 条/页' },
                    { value: '100', label: '100 条/页' },
                    { value: '200', label: '200 条/页' },
                  ]}
                />

                <button 
                  type="button"
                  className="db-pagination-btn"
                  onClick={handlePrevPage}
                  disabled={currentPage <= 1 || loading}
                  title="上一页"
                  aria-label="上一页"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="15 18 9 12 15 6"/>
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
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="9 18 15 12 9 6"/>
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
