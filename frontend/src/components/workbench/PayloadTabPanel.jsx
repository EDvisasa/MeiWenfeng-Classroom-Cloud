import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE } from '../../config';

/**
 * UI 2.0 Phase 4 (ISSUE-81): 实时组装报文视窗（收编至右侧工作台 Tab）
 */
export default function PayloadTabPanel({
  activeModel = '',
  activeSessionId = '',
  messages = [],
  personaType = 'simplified',
  atmosphereMode = 'daily',
}) {
  const [content, setContent] = useState('');
  const [tokenCount, setTokenCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchPayload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/chat/system_context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: activeSessionId || null,
          messages: messages || [],
          persona_type: personaType || 'simplified',
          atmosphere_mode: atmosphereMode || 'daily',
          current_file_path: '',
          cursor_line: 0,
          selection_start_line: 0,
          selection_end_line: 0,
          selected_text: '',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setContent(data.system_prompt || data.content || '暂无组装报文内容');
        setTokenCount(data.baseSystemTokens || data.tokens || 0);
      } else {
        setContent(`加载组装报文失败 (HTTP ${res.status})，请检查后端连接。`);
      }
    } catch (e) {
      setContent(`加载组装报文出错: ${e?.message || e}`);
    } finally {
      setLoading(false);
    }
  }, [activeSessionId, messages, personaType, atmosphereMode]);

  useEffect(() => {
    fetchPayload();
  }, [fetchPayload, activeModel]);

  return (
    <div className="payload-tab-panel" aria-label="实时组装报文视窗">
      <div className="payload-tab-toolbar">
        <div className="payload-tab-meta">
          <span className="payload-tab-title">Assembled Context Payload</span>
          {tokenCount > 0 && <span className="payload-tab-tokens">~{tokenCount} tokens</span>}
        </div>
        <button
          type="button"
          className="payload-refresh-btn"
          onClick={fetchPayload}
          disabled={loading}
        >
          {loading ? '刷新中...' : '刷新快照'}
        </button>
      </div>
      <div className="payload-tab-body">
        <pre className="payload-tab-pre">{content || '加载中...'}</pre>
      </div>
    </div>
  );
}
