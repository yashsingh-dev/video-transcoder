import { VIDEO_ID_CONFIG } from '../config/constants';

/**
 * Generates a long cryptographically random, URL/S3-safe video ID (48 hex characters).
 */
export function generateVideoId() {
  const bytes = new Uint8Array(VIDEO_ID_CONFIG.RANDOM_BYTES);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
