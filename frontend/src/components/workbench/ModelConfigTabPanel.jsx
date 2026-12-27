import React, { useState, useEffect } from 'react';
import { API_BASE } from '../../config';
import ComboSelect from '../common/ComboSelect';

/**
 * ModelConfigTabPanel (ISSUE-109)
 * 右侧工作台「模型与 API」独立配置模块（内聚表单草稿、模型探测、新增/重命名/删除模态框）。
 */
export default function ModelConfigTabPanel({
  models = [],
  activeModel = '',
  activeSubModel = '',
  maxTokens = 8192,
  onMaxTokensChange,
  onSelectModel,
  onModelsMutated,
}) {
  const [selectedConfigId, setSelectedConfigId] = useState(1);
  const [tempBaseUrl, setTempBaseUrl] = useState('');
  const [tempApiKey, setTempApiKey] = useState('');
  const [tempMaxContextTokens, setTempMaxContextTokens] = useState('');
  const [tempSupportsVision, setTempSupportsVision] = useState(true);
  const [tempSupportsVideo, setTempSupportsVideo] = useState(false);
  const [tempSelectedSubModel, setTempSelectedSubModel] = useState('');
  const [availableModels, setAvailableModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [newConfigName, setNewConfigName] = useState('');
  const [newConfigProtocol, setNewConfigProtocol] = useState('openai');
  const [newConfigBaseUrl, setNewConfigBaseUrl] = useState('');
  const [newConfigApiKey, setNewConfigApiKey] = useState('');
  const [newConfigMaxContextTokens, setNewConfigMaxContextTokens] = useState('');
  const [newConfigSupportsVision, setNewConfigSupportsVision] = useState(true);
  const [renameConfigName, setRenameConfigName] = useState('');

  // 当 models 加载完成或活动模型切换时，同步回显当前激活配置
  useEffect(() => {
    const active = models.find((m) => m.is_active === 1);
    if (active) {
      setSelectedConfigId(active.id);
      setTempBaseUrl(active.base_url || '');
      setTempApiKey(active.api_key || '');
      setTempSelectedSubModel(active.selected_model_id || '');
      setTempMaxContextTokens(active.max_context_tokens || '');
      setTempSupportsVision(active.supports_vision !== 0);
      setTempSupportsVideo(active.supports_video === 1);
    }
  }, [models]);

  // 面板挂载或切换配置源/代理地址时，自动探测可用子模型列表
  useEffect(() => {
    if (!tempBaseUrl) return;
    let cancelled = false;
    const fetchModelsAuto = async () => {
      setLoadingModels(true);
      try {
        const selected = models.find((m) => m.id === selectedConfigId);
        const protocol = selected ? selected.protocol : 'openai';
        const url = `${API_BASE}/api/chat/models/available?base_url=${encodeURIComponent(tempBaseUrl)}&api_key=${encodeURIComponent(tempApiKey)}&protocol=${protocol}`;
        const res = await fetch(url);
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (data.status === 'success') {
            setAvailableModels(data.models || []);
          }
        }
      } catch (e) {
        console.error('Auto fetch available models failed:', e);
      } finally {
        if (!cancelled) setLoadingModels(false);
      }
    };
    fetchModelsAuto();
    return () => {
      cancelled = true;
    };
  }, [selectedConfigId, tempBaseUrl]);

  const selectedConfig = models.find((m) => m.id === selectedConfigId);
  const selectedConfigIsActive = selectedConfig ? selectedConfig.is_active === 1 : false;

  const handleConfigSelection = (e) => {
    const configId = parseInt(e.target.value, 10);
    setSelectedConfigId(configId);
    const selected = models.find((m) => m.id === configId);
    if (selected) {
      setTempBaseUrl(selected.base_url || '');
      setTempApiKey(selected.api_key || '');
      setTempMaxContextTokens(selected.max_context_tokens || '');
      setTempSelectedSubModel(selected.selected_model_id || '');
      setTempSupportsVision(selected.supports_vision !== 0);
      setTempSupportsVideo(selected.supports_video === 1);
      setAvailableModels([]);
    }
  };

  const refreshAvailableModels = async () => {
    setLoadingModels(true);
    try {
      const selected = models.find((m) => m.id === selectedConfigId);
      const protocol = selected ? selected.protocol : 'openai';
      const url = `${API_BASE}/api/chat/models/available?base_url=${encodeURIComponent(tempBaseUrl)}&api_key=${encodeURIComponent(tempApiKey)}&protocol=${protocol}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.status === 'success') {
          setAvailableModels(data.models || []);
          if (data.models && data.models.length > 0 && !tempSelectedSubModel) {
            setTempSelectedSubModel(data.models[0]);
          }
        } else {
          setAvailableModels([]);
          console.error('API error:', data.message);
          alert(
            '获取可用模型列表失败: ' +
              data.message +
              '\n\n提示：某些第三方代理站点(如公益站)可能不支持直接获取模型列表接口，此时请在下方输入框手动输入模型名称(如 gpt-4o 等)。'
          );
        }
      }
    } catch (e) {
      console.error(e);
      alert('无法连接到该 API 获取可用模型列表，请确认地址无误且服务正常启动。');
    } finally {
      setLoadingModels(false);
    }
  };

  const saveSelectedModel = async () => {
    const selected = models.find((m) => m.id === selectedConfigId);
    if (!selected) return;

    try {
      await fetch(`${API_BASE}/api/chat/models/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedConfigId,
          name: selected.name,
          base_url: tempBaseUrl,
          api_key: tempApiKey,
          max_context_tokens: tempMaxContextTokens ? parseInt(tempMaxContextTokens, 10) : null,
          protocol: selected.protocol,
          selected_model_id: tempSelectedSubModel,
          supports_vision: tempSupportsVision ? 1 : 0,
          supports_video: tempSupportsVideo ? 1 : 0,
        }),
      });

      const res = await fetch(`${API_BASE}/api/chat/switch_model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedConfigId }),
      });

      if (res.ok) {
        const data = await res.json();
        if (onModelsMutated) {
          await onModelsMutated({
            activeModel: data.active_model,
            refreshStatus: true,
            systemMessage: `[系统设置] 已成功应用模型并激活：${data.active_model} (${tempSelectedSubModel || '默认'})`,
          });
        }
      }
    } catch (e) {
      console.error(e);
      alert('应用失败，请检查后端状态。');
    }
  };

  const handleCreateModel = async () => {
    if (!newConfigName.trim()) {
      alert('请输入配置名称！');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/chat/models/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newConfigName.trim(),
          protocol: newConfigProtocol,
          base_url: newConfigBaseUrl.trim(),
          api_key: newConfigApiKey.trim(),
          max_context_tokens: newConfigMaxContextTokens ? parseInt(newConfigMaxContextTokens, 10) : null,
          supports_vision: newConfigSupportsVision ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        const createdName = newConfigName.trim();
        const createdBaseUrl = newConfigBaseUrl.trim();
        const createdApiKey = newConfigApiKey.trim();
        const createdMaxCtx = newConfigMaxContextTokens ? parseInt(newConfigMaxContextTokens, 10) : '';
        const createdVision = newConfigSupportsVision;

        setShowCreateModal(false);
        setNewConfigName('');
        setNewConfigBaseUrl('');
        setNewConfigApiKey('');
        setNewConfigProtocol('openai');
        setNewConfigMaxContextTokens('');
        setNewConfigSupportsVision(true);

        if (onModelsMutated) {
          await onModelsMutated({
            systemMessage: `[系统设置] 成功创建 API 配置源：《${createdName}》。`,
          });
        }
        setSelectedConfigId(data.id);
        setTempBaseUrl(createdBaseUrl);
        setTempApiKey(createdApiKey);
        setTempMaxContextTokens(createdMaxCtx);
        setTempSelectedSubModel('');
        setTempSupportsVision(createdVision);
        setAvailableModels([]);
      } else {
        alert(data.detail || '创建失败，请检查名称是否重复或后端状态。');
      }
    } catch (e) {
      console.error(e);
      alert('创建失败，请确认后端连接正常。');
    }
  };

  const handleRenameModel = async () => {
    if (!renameConfigName.trim()) {
      alert('请输入新名称！');
      return;
    }
    const selected = models.find((m) => m.id === selectedConfigId);
    if (!selected) return;
    if (selected.is_active === 1) {
      alert('当前激活的配置不能重命名！');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/chat/models/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedConfigId,
          name: renameConfigName.trim(),
          base_url: tempBaseUrl,
          api_key: tempApiKey,
          max_context_tokens: tempMaxContextTokens ? parseInt(tempMaxContextTokens, 10) : null,
          protocol: selected.protocol,
          selected_model_id: tempSelectedSubModel,
        }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        const nextName = renameConfigName.trim();
        setShowRenameModal(false);
        setRenameConfigName('');
        if (onModelsMutated) {
          await onModelsMutated({
            systemMessage: `[系统设置] 成功将配置源重命名为：《${nextName}》。`,
          });
        }
      } else {
        alert(data.detail || '保存失败，可能名称已存在。');
      }
    } catch (e) {
      console.error(e);
      alert('保存失败，请检查网络或后端状态。');
    }
  };

  const handleDeleteModel = async () => {
    const selected = models.find((m) => m.id === selectedConfigId);
    if (!selected) return;
    if (selected.is_active === 1) {
      alert('当前激活的配置不能删除！');
      return;
    }
    if (models.length <= 1) {
      alert('不能删除最后一个配置！');
      return;
    }
    if (!window.confirm(`确认删除 API 配置源 《${selected.name}》 吗？`)) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/chat/models/${selectedConfigId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        const remaining = models.filter((m) => m.id !== selectedConfigId);
        const nextSelected = remaining[0];
        if (onModelsMutated) {
          await onModelsMutated({
            systemMessage: `[系统设置] 已成功删除配置源：《${selected.name}》。`,
          });
        }
        if (nextSelected) {
          setSelectedConfigId(nextSelected.id);
          setTempBaseUrl(nextSelected.base_url || '');
          setTempApiKey(nextSelected.api_key || '');
          setTempMaxContextTokens(nextSelected.max_context_tokens || '');
          setTempSelectedSubModel(nextSelected.selected_model_id || '');
          setAvailableModels([]);
        }
      } else {
        alert(data.detail || '删除失败');
      }
    } catch (e) {
      console.error(e);
      alert('删除失败，请检查网络或后端状态。');
    }
  };

  return (
    <>
      <section className="ide-panel right-panel settings-workbench-panel" aria-label="模型与 API 配置">
        <div className="right-content settings-workbench-body">
          {/* 区块 1: 当前活动模型 */}
          <div className="settings-card">
            <div className="settings-card-title">当前活动模型</div>
            <div className="settings-field">
              <ComboSelect
                searchable={false}
                monospace={false}
                value={String(models.find((m) => m.name === activeModel)?.id || '')}
                onChange={(val) => onSelectModel && onSelectModel(val)}
                options={models.map((m) => ({
                  value: String(m.id),
                  label: `${m.name} (${(m.protocol || 'openai').toUpperCase()})`,
                }))}
                placeholder="选择活动模型"
                ariaLabel="当前活动模型"
              />
              {activeSubModel && (
                <div className="settings-hint-row">
                  <span>活动子模型</span>
                  <code className="settings-code-badge">{activeSubModel}</code>
                </div>
              )}
            </div>
          </div>

          {/* 区块 2: 配置源编辑 */}
          <div className="settings-card">
            <div className="settings-card-header-row">
              <span className="settings-card-title" style={{ margin: 0 }}>API 配置源</span>
              <div className="settings-icon-actions">
                <button
                  type="button"
                  className="settings-icon-btn"
                  onClick={() => setShowCreateModal(true)}
                  title="新增配置"
                  aria-label="新增配置"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="settings-icon-btn"
                  onClick={() => {
                    if (selectedConfigIsActive) return;
                    setRenameConfigName(selectedConfig ? selectedConfig.name : '');
                    setShowRenameModal(true);
                  }}
                  title={selectedConfigIsActive ? '当前激活的配置不能重命名' : '重命名配置'}
                  aria-label="重命名配置"
                  disabled={selectedConfigIsActive}
                >
                  <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="settings-icon-btn danger"
                  onClick={handleDeleteModel}
                  title={
                    selectedConfigIsActive
                      ? '当前激活的配置不能删除'
                      : models.length <= 1
                        ? '不能删除最后一个配置'
                        : '删除配置'
                  }
                  aria-label="删除配置"
                  disabled={selectedConfigIsActive || models.length <= 1}
                >
                  <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    <path d="M10 11v6M14 11v6" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="settings-field">
              <ComboSelect
                searchable={false}
                monospace={false}
                value={String(selectedConfigId)}
                onChange={(val) => handleConfigSelection({ target: { value: val } })}
                options={models.map((m) => ({ value: String(m.id), label: m.name }))}
                placeholder="选择 API 配置源"
                ariaLabel="API 配置源"
              />
            </div>

            <div className="settings-field">
              <label htmlFor="api-base-url">API 代理地址 (Base URL)</label>
              <input
                id="api-base-url"
                type="text"
                className="settings-input"
                value={tempBaseUrl}
                onChange={(e) => setTempBaseUrl(e.target.value)}
              />
            </div>

            <div className="settings-field">
              <label htmlFor="api-key-input">API 密钥 (API Key)</label>
              <input
                id="api-key-input"
                type="password"
                className="settings-input"
                value={tempApiKey}
                onChange={(e) => setTempApiKey(e.target.value)}
              />
            </div>

            <div className="settings-field">
              <div className="settings-field-label-row">
                <label htmlFor="api-sub-model">可用子模型</label>
                <button
                  type="button"
                  className="settings-inline-link"
                  onClick={refreshAvailableModels}
                  disabled={loadingModels}
                >
                  <svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="23 4 23 10 17 10" />
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                  </svg>
                  <span>{loadingModels ? '探测中...' : '刷新列表'}</span>
                </button>
              </div>
              <ComboSelect
                id="api-sub-model"
                value={tempSelectedSubModel}
                onChange={(val) => setTempSelectedSubModel(val)}
                options={availableModels}
                placeholder="请选择或手动输入模型名 (如 gpt-4o)"
                emptyText={loadingModels ? '正在探测可用子模型...' : '暂无探测列表，可直接手动输入模型名'}
                ariaLabel="可用子模型"
              />
            </div>

            <div className="settings-two-col">
              <div className="settings-field">
                <label htmlFor="api-max-ctx">最大上下文 Tokens</label>
                <input
                  id="api-max-ctx"
                  type="number"
                  className="settings-input"
                  placeholder="留空自动探测"
                  value={tempMaxContextTokens}
                  onChange={(e) => setTempMaxContextTokens(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label htmlFor="api-max-out">最大返回 Tokens</label>
                <input
                  id="api-max-out"
                  type="number"
                  className="settings-input"
                  placeholder="推荐 8192"
                  value={maxTokens}
                  onChange={onMaxTokensChange}
                />
              </div>
            </div>

            <button
              type="button"
              className={`settings-toggle-row ${tempSupportsVision ? 'active' : ''}`}
              onClick={() => setTempSupportsVision((v) => !v)}
              aria-pressed={tempSupportsVision}
            >
              <span className="settings-toggle-label">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                <span>支持多模态图片输入</span>
              </span>
              <span className={`settings-switch-pill ${tempSupportsVision ? 'on' : ''}`}>
                <span className="settings-switch-thumb" />
              </span>
            </button>

            <button
              type="button"
              className={`settings-toggle-row ${tempSupportsVideo ? 'active' : ''}`}
              onClick={() => setTempSupportsVideo((v) => !v)}
              aria-pressed={tempSupportsVideo}
            >
              <span className="settings-toggle-label">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="5" width="14" height="14" rx="2" ry="2" />
                  <polygon points="22 7 16 12 22 17 22 7" />
                </svg>
                <span>支持原生视频输入</span>
              </span>
              <span className={`settings-switch-pill ${tempSupportsVideo ? 'on' : ''}`}>
                <span className="settings-switch-thumb" />
              </span>
            </button>

            <button
              type="button"
              className="settings-btn-primary"
              onClick={saveSelectedModel}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
              </svg>
              <span>保存并应用配置</span>
            </button>
          </div>

          {/* 区块 3: 本地向量引擎说明 */}
          <div className="settings-card settings-card-muted">
            <div className="settings-card-title">知识库向量引擎</div>
            <p className="settings-card-desc">
              已内置本地 <strong>ChromaDB</strong> 向量库（免外部服务），长期记忆与各课程讲义物理隔离存储于 <code>backend/rag_index/</code>。
            </p>
          </div>
        </div>
      </section>

      {/* 新增 API 配置模态弹窗 */}
      {showCreateModal && (
        <div className="crop-modal-overlay" style={{ zIndex: 1010 }}>
          <div className="crop-modal-content" style={{ width: '450px', background: 'var(--bg-panel)', color: 'var(--text-primary)' }}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>新增 API 配置源</span>
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>配置名称</label>
                <input
                  type="text"
                  value={newConfigName}
                  onChange={(e) => setNewConfigName(e.target.value)}
                  placeholder="例如：My Custom API"
                  style={{ padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>协议类型</label>
                <select
                  value={newConfigProtocol}
                  onChange={(e) => setNewConfigProtocol(e.target.value)}
                  style={{ padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                >
                  <option value="openai">OpenAI (推荐)</option>
                  <option value="gemini">Gemini</option>
                  <option value="claude">Claude</option>
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>代理地址 (Base URL)</label>
                <input
                  type="text"
                  value={newConfigBaseUrl}
                  onChange={(e) => setNewConfigBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  style={{ padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>API 密钥 (API Key)</label>
                <input
                  type="password"
                  value={newConfigApiKey}
                  onChange={(e) => setNewConfigApiKey(e.target.value)}
                  placeholder="sk-..."
                  style={{ padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>最大上下文 Tokens (可选)</label>
                <input
                  type="number"
                  value={newConfigMaxContextTokens}
                  onChange={(e) => setNewConfigMaxContextTokens(e.target.value)}
                  placeholder="留空自动探测。填入将永久锁定该限界 (如 131072)"
                  style={{ padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', userSelect: 'none', color: 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={newConfigSupportsVision}
                    onChange={(e) => setNewConfigSupportsVision(e.target.checked)}
                    style={{ cursor: 'pointer' }}
                  />
                  <span>支持图片输入 (Vision)</span>
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setNewConfigName('');
                  setNewConfigBaseUrl('');
                  setNewConfigApiKey('');
                  setNewConfigProtocol('openai');
                  setNewConfigMaxContextTokens('');
                }}
                style={{ padding: '8px 16px', background: 'var(--bg-tertiary)', color: 'var(--text-primary)', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                取消
              </button>
              <button
                onClick={handleCreateModel}
                style={{ padding: '8px 16px', background: 'var(--accent-pink)', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                确认创建
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 重命名 API 配置模态弹窗 */}
      {showRenameModal && (
        <div className="crop-modal-overlay" style={{ zIndex: 1010 }}>
          <div className="crop-modal-content" style={{ width: '400px', background: 'var(--bg-panel)', color: 'var(--text-primary)' }}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--accent-pink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              <span>重命名 API 配置源</span>
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>新名称</label>
                <input
                  type="text"
                  value={renameConfigName}
                  onChange={(e) => setRenameConfigName(e.target.value)}
                  placeholder="输入新配置名称"
                  style={{ padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
              <button
                onClick={() => {
                  setShowRenameModal(false);
                  setRenameConfigName('');
                }}
                style={{ padding: '8px 16px', background: 'var(--bg-tertiary)', color: 'var(--text-primary)', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                取消
              </button>
              <button
                onClick={handleRenameModel}
                style={{ padding: '8px 16px', background: 'var(--accent-pink)', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                保存修改
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
