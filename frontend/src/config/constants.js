// Keep MIN_VIDEO_SIZE_BYTES, MAX_VIDEO_SIZE_BYTES, MAX_BATCH_UPLOAD_FILES,
// ALLOWED_VIDEO_FORMATS, VIDEO_STATUS, and VIDEO_ID synced with backend/src/config/constants.js.

export const MIN_VIDEO_SIZE_BYTES = 1024; // 1 KB
export const MAX_VIDEO_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
export const MAX_VIDEO_SIZE_MB = Math.round(MAX_VIDEO_SIZE_BYTES / (1024 * 1024));
export const MAX_BATCH_UPLOAD_FILES = 10;

export const ALLOWED_VIDEO_FORMATS = {
  'video/mp4': { extension: 'mp4', label: 'MP4' },
  'video/quicktime': { extension: 'mov', label: 'MOV' },
  'video/webm': { extension: 'webm', label: 'WebM' },
  'video/x-matroska': { extension: 'mkv', label: 'MKV' },
};

export const SUPPORTED_FORMAT_LABELS = Object.values(ALLOWED_VIDEO_FORMATS)
  .map((f) => f.label)
  .join(', ');

export const ACCEPT_VIDEO_ATTR = [
  ...Object.keys(ALLOWED_VIDEO_FORMATS),
  '.mkv',
].join(',');

export const VIDEO_STATUS = {
  UPLOADING: 'uploading',
  UPLOADED: 'uploaded',
  PROCESSING: 'processing',
  PROCESSED: 'processed',
  FAILED: 'failed',
};

export const VIDEO_ID_CONFIG = {
  RANDOM_BYTES: 24, // 48-char random hex string
};

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? '/api/v1' : 'http://localhost:3000/api/v1');

export function toProxiedCdnUrl(url) {
  if (!url || !import.meta.env.DEV) return url;
  try {
    const parsed = new URL(url);
    return `/cdn${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

/**
 * Resolves and validates a File object's MIME type against ALLOWED_VIDEO_FORMATS.
 * Rejects disguised non-video MIME types (e.g. text/html, application/javascript).
 * Handles the edge case where some browsers leave file.type empty for .mkv files.
 */
export function resolveAllowedMimeType(file) {
  if (!file) return null;

  const rawType = (file.type || '').trim().toLowerCase();
  if (rawType && ALLOWED_VIDEO_FORMATS[rawType]) {
    return rawType;
  }

  if (rawType === 'video/matroska' || rawType === 'application/x-matroska') {
    return 'video/x-matroska';
  }

  if (
    file.name?.toLowerCase().endsWith('.mkv') &&
    (!rawType || rawType === 'application/octet-stream')
  ) {
    return 'video/x-matroska';
  }

  return null;
}
