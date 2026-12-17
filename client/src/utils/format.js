/** "5 min ago" style relative time. */
export function timeAgo(date) {
  if (!date) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** The server's error message, or a fallback. */
export const apiError = (err, fallback) => err?.response?.data?.error || fallback;

/**
 * URL for an uploaded photo: absolute URLs (Supabase Storage) as-is, /uploads/... paths on the
 * API host (relative in dev, where Vite proxies /uploads).
 */
export function mediaUrl(img) {
  if (!img) return '';
  if (/^(https?:|blob:|data:)/.test(img)) return img;
  const base = import.meta.env.VITE_API_BASE_URL || '';
  const origin = /^https?:\/\//.test(base) ? new URL(base).origin : '';
  return `${origin}${img}`;
}
