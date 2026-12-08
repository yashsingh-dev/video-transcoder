import crypto from 'node:crypto';
import { CONSTANTS } from '../config/constants.js';

const { MIN_LENGTH, MAX_LENGTH, DEFAULT_BYTES } = CONSTANTS.VIDEO.ID;

// Only URL-, S3-key-, Redis-, SQS-, and Mongo-safe characters; blocks path traversal and special chars.
const SAFE_VIDEO_ID_REGEX = new RegExp(`^[A-Za-z0-9_-]{${MIN_LENGTH},${MAX_LENGTH}}$`);

export function generateVideoId() {
    return crypto.randomBytes(DEFAULT_BYTES).toString('hex');
}

export function isSafeVideoId(videoId) {
    return typeof videoId === 'string' && SAFE_VIDEO_ID_REGEX.test(videoId);
}
