import { VIDEO_ID_CONFIG } from '../config/constants';

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function assertWebCrypto() {
  if (!window?.crypto?.getRandomValues || !window?.crypto?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable. Please run the app on localhost or HTTPS.'
    );
  }
}

/**
 * Generates a unique, tamper-checked video identifier:
 *   vid_<timestampHex>_<24hexRandom>_<8hexChecksum>
 * Matches backend verification in backend/src/utils/videoId.utils.js.
 */
export async function generateVideoId() {
  assertWebCrypto();

  const { PREFIX, RANDOM_BYTES, CHECKSUM_LENGTH } = VIDEO_ID_CONFIG;
  const timestampHex = Date.now().toString(16);

  const randomBytes = new Uint8Array(RANDOM_BYTES);
  window.crypto.getRandomValues(randomBytes);
  const randomHex = bytesToHex(randomBytes);

  const payload = new TextEncoder().encode(`${PREFIX}_${timestampHex}_${randomHex}`);
  const digestBuffer = await window.crypto.subtle.digest('SHA-256', payload);
  const checksumHex = bytesToHex(new Uint8Array(digestBuffer)).slice(0, CHECKSUM_LENGTH);

  return `${PREFIX}_${timestampHex}_${randomHex}_${checksumHex}`;
}

/**
 * Computes Base64-encoded SHA-256 digest of a File for S3 ChecksumSHA256 verification.
 */
export async function computeFileSha256Base64(file) {
  assertWebCrypto();
  const buffer = await file.arrayBuffer();
  const digestBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  return bytesToBase64(new Uint8Array(digestBuffer));
}
