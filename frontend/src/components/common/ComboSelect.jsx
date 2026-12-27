import React, { useState, useRef, useEffect, useMemo } from 'react';

/**
 * ComboSelect: 统一审美风格的可输入下拉抽屉组件
 * - 彻底替代原生 <datalist>，避免浏览器“保存的数据 / 管理个人信息”弹窗干扰
 * - 支持手动自由输入、模糊筛选、键盘上下选择，以及大触控区纯线框 SVG 展开箭头
 * - 三套主题（冷白 / 暖米纸 / 深石板）全不透明背景适配
 */
export default function ComboSelect({
  id,
  value = '',
  onChange,
  options = [],
  placeholder = '',
  emptyText = '暂无可选项，可直接手动输入',
  disabled = false,
  ariaLabel = '下拉选择框',
}) {
  const [open, setOpen] = useState(false);
  const [showAllOnOpen, setShowAllOnOpen] = useState(true);
  const [activeIdx, setActiveIdx] = useState(-1);
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  const normalizedOptions = useMemo(
    () =>
      (Array.isArray(options) ? options : []).map((opt) =>
        typeof opt === 'string' ? { value: opt, label: opt } : opt
      ),
    [options]
  );

  const filteredOptions = useMemo(() => {
    const q = String(value || '').trim().toLowerCase();
    if (showAllOnOpen || !q) return normalizedOptions;
    const matched = normalizedOptions.filter(
      (opt) =>
        String(opt.label || '').toLowerCase().includes(q) ||
        String(opt.value || '').toLowerCase().includes(q)
    );
    return matched.length > 0 ? matched : normalizedOptions;
  }, [normalizedOptions, value, showAllOnOpen]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleSelect = (val) => {
    if (onChange) onChange(val);
    setOpen(false);
    setActiveIdx(-1);
  };

  const handleKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setShowAllOnOpen(true);
      setOpen(true);
      setActiveIdx(0);
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) =>
        filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        filteredOptions.length === 0
          ? -1
          : (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
    } else if (e.key === 'Enter' && activeIdx >= 0 && filteredOptions[activeIdx]) {
      e.preventDefault();
      handleSelect(filteredOptions[activeIdx].value);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`combo-select${open ? ' open' : ''}`}>
      <div className="combo-select-control">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          className="settings-input combo-select-input"
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            setShowAllOnOpen(true);
            if (normalizedOptions.length > 0) setOpen(true);
          }}
          onChange={(e) => {
            if (onChange) onChange(e.target.value);
            setShowAllOnOpen(false);
            setActiveIdx(-1);
            if (!open && normalizedOptions.length > 0) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="combo-select-toggle"
          disabled={disabled}
          tabIndex={-1}
          aria-label={open ? '收起可选列表' : '展开可选列表'}
          title={open ? '收起列表' : '展开列表'}
          onClick={() => {
            setShowAllOnOpen(true);
            setOpen((prev) => !prev);
            if (!open) inputRef.current?.focus();
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="combo-select-chevron"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>

      {open && (
        <div className="combo-select-drawer" role="listbox" aria-label={ariaLabel}>
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt, idx) => {
              const isSelected = String(opt.value) === String(value);
              const isActive = idx === activeIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`combo-select-option${isSelected ? ' selected' : ''}${isActive ? ' active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(opt.value)}
                >
                  <span className="combo-select-option-label">{opt.label}</span>
                  {isSelected && (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="combo-select-check"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            })
          ) : (
            <div className="combo-select-empty">{emptyText}</div>
          )}
        </div>
      )}
    </div>
  );
}
