import React from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';

export default function BashApprovalCard({ pendingApproval, onApprove, onReject }) {
  const [timeLeft, setTimeLeft] = React.useState(60);

  React.useEffect(() => {
    if (!pendingApproval) return;

    setTimeLeft(60);
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [pendingApproval]);

  React.useEffect(() => {
    if (timeLeft === 0 && pendingApproval) {
      if (onReject) onReject();
    }
  }, [timeLeft, pendingApproval, onReject]);

  if (!pendingApproval) return null;

  return (
    <div style={{
      position: 'absolute',
      bottom: '100%',
      marginBottom: '12px',
      left: 0,
      width: '100%',
      boxSizing: 'border-box',
      background: 'var(--bg-panel, #ffffff)',
      border: '1px solid var(--border-color, #e2e8f0)',
      borderRadius: '12px',
      padding: '16px',
      boxShadow: 'var(--shadow-lg, 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1))',
      zIndex: 10000,
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      color: 'var(--text-primary, #1e293b)'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#ef4444' }}>
          <AlertTriangle size={18} />
          <span style={{ fontSize: '13px', fontWeight: '600', letterSpacing: '0.2px' }}>需要授权执行 Bash 命令</span>
        </div>
        <div style={{ fontSize: '12px', color: timeLeft <= 10 ? '#ef4444' : 'var(--text-secondary, #64748b)', fontFamily: 'monospace' }}>
          {timeLeft}s
        </div>
      </div>

      <div style={{
        background: 'var(--bg-secondary, #f8fafc)',
        padding: '10px 12px',
        borderRadius: '6px',
        border: '1px solid var(--border-color, #e2e8f0)',
        overflowX: 'auto',
      }}>
        <pre style={{ margin: 0, fontSize: '12px', fontFamily: 'monospace', color: 'var(--text-primary, #334155)' }}>
          {pendingApproval.command}
        </pre>
      </div>

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
        <button
          onClick={onReject}
          disabled={timeLeft === 0}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 16px',
            borderRadius: '6px',
            border: '1px solid var(--border-color, #e2e8f0)',
            background: 'transparent',
            color: 'var(--text-primary, #334155)',
            fontSize: '13px',
            fontWeight: '500',
            cursor: timeLeft === 0 ? 'not-allowed' : 'pointer',
            opacity: timeLeft === 0 ? 0.5 : 1,
            transition: 'background 0.2s'
          }}
          onMouseOver={(e) => !(timeLeft === 0) && (e.currentTarget.style.background = 'var(--bg-secondary, #f1f5f9)')}
          onMouseOut={(e) => !(timeLeft === 0) && (e.currentTarget.style.background = 'transparent')}
        >
          <X size={14} /> 拒绝
        </button>
        <button
          onClick={onApprove}
          disabled={timeLeft === 0}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 16px',
            borderRadius: '6px',
            border: 'none',
            background: '#0066ff',
            color: '#ffffff',
            fontSize: '13px',
            fontWeight: '600',
            cursor: timeLeft === 0 ? 'not-allowed' : 'pointer',
            opacity: timeLeft === 0 ? 0.5 : 1,
            boxShadow: '0 2px 4px rgba(0, 102, 255, 0.2)',
            transition: 'background 0.2s, opacity 0.2s'
          }}
          onMouseOver={(e) => !(timeLeft === 0) && (e.currentTarget.style.background = '#0052cc')}
          onMouseOut={(e) => !(timeLeft === 0) && (e.currentTarget.style.background = '#0066ff')}
        >
          <Check size={14} /> 允许执行
        </button>
      </div>
    </div>
  );
}
