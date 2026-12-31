import { API_BASE } from '../config';

// Note: <input type="file"> intentionally omits `accept` because mobile browsers
// (Android Chrome/ROMs & iOS Safari) treat mixed MIME + dot-extension lists as
// media-only and lock the picker to Photo Gallery. Format validation is enforced
// by isImageFile/isVideoFile and backend /api/chat/attachments/upload.
export const ATTACHMENT_ACCEPT = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  '.mkv',
  '.pdf',
  '.docx',
  '.xlsx',
  '.csv',
  '.tsv',
  '.txt',
  '.md',
  '.json',
  '.yaml',
  '.yml',
  '.py',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.c',
  '.cpp',
  '.h',
  '.html',
  '.css',
  '.sql',
].join(',');

export function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  return ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);
}

export function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  return ['mp4', 'webm', 'mov', 'mkv'].includes(ext);
}

export function isVideoCapableModel(modelObj) {
  if (!modelObj) return false;
  if (modelObj.supports_video === 1 || modelObj.supports_video === true) return true;
  const combined = `${modelObj.name || ''} ${modelObj.selected_model_id || ''}`.toLowerCase();
  return ['qwen4', 'qwen-4', 'qwen3.5', 'qwen3-vl', 'qwen2.5-vl', 'qwen-omni', 'gemini-1.5', 'gemini-2', 'gemini-3'].some(
    (h) => combined.includes(h)
  );
}

export function formatTokenCount(n) {
  const num = Number(n) || 0;
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return String(num);
}

export function formatFileSize(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)}MB`;
  if (b >= 1024) return `${Math.round(b / 1024)}KB`;
  return `${b}B`;
}

export function getAttachmentBadge(att) {
  if (!att) return 'FILE';
  if (att.kind === 'video') return 'VIDEO';
  const ext = (att.ext || (att.name || '').split('.').pop() || '').toUpperCase();
  return ext ? ext.slice(0, 5) : 'DOC';
}

export async function uploadAttachmentFile(file, apiBase = API_BASE) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${apiBase}/api/chat/attachments/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `附件上传失败 (HTTP ${res.status})`);
  }
  return data.attachment;
}
