import crypto from 'node:crypto';
import { CONSTANTS } from '../config/constants.js';

const { PREFIX, RANDOM_HEX_LENGTH, CHECKSUM_LENGTH, MAX_AGE_MS, MAX_FUTURE_SKEW_MS } = CONSTANTS.VIDEO.ID;

const VIDEO_ID_REGEX = new RegExp(
    `^${PREFIX}_([0-9a-f]{8,14})_([0-9a-f]{${RANDOM_HEX_LENGTH}})_([0-9a-f]{${CHECKSUM_LENGTH}})$`
);

const DEGENERATE_HEX_REGEX = /^(.)\1+$/;

/**
 * Computes the integrity checksum tag for a videoId payload.
 */
export function computeVideoIdChecksum(timestampHex, randomHex) {
    return crypto
        .createHash('sha256')
        .update(`${PREFIX}_${timestampHex}_${randomHex}`)
        .digest('hex')
        .slice(0, CHECKSUM_LENGTH);
}

/**
 * Generates a valid client-compatible videoId (useful for tests & scripts).
 */
export function generateVideoId(timestampMs = Date.now()) {
    const timestampHex = timestampMs.toString(16);
    const randomHex = crypto.randomBytes(RANDOM_HEX_LENGTH / 2).toString('hex');
    const checksum = computeVideoIdChecksum(timestampHex, randomHex);
    return `${PREFIX}_${timestampHex}_${randomHex}_${checksum}`;
}

/**
 * Verifies strict format, non-degenerate randomness, and SHA-256 checksum.
 * Returns parsed metadata or { valid: false, reason }.
 */
export function verifyVideoIdFormat(videoId) {
    if (typeof videoId !== 'string') {
        return { valid: false, reason: 'Video ID must be a string.' };
    }

    const match = VIDEO_ID_REGEX.exec(videoId);
    if (!match) {
        return { valid: false, reason: 'Invalid Video ID format.' };
    }

    const [, timestampHex, randomHex, providedChecksum] = match;

    if (DEGENERATE_HEX_REGEX.test(randomHex)) {
        return { valid: false, reason: 'Video ID failed entropy check.' };
    }

    const expectedChecksum = computeVideoIdChecksum(timestampHex, randomHex);
    const providedBuf = Buffer.from(providedChecksum, 'utf8');
    const expectedBuf = Buffer.from(expectedChecksum, 'utf8');

    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        return { valid: false, reason: 'Video ID checksum verification failed.' };
    }

    const timestampMs = Number.parseInt(timestampHex, 16);
    if (!Number.isSafeInteger(timestampMs) || timestampMs <= 0) {
        return { valid: false, reason: 'Video ID timestamp is invalid.' };
    }

    return { valid: true, timestampMs };
}

/**
 * Enforces freshness window on new upload initiation to reject stale or forged timestamps.
 */
export function verifyFreshVideoId(videoId, nowMs = Date.now()) {
    const baseCheck = verifyVideoIdFormat(videoId);
    if (!baseCheck.valid) {
        return baseCheck;
    }

    const ageMs = nowMs - baseCheck.timestampMs;
    if (ageMs > MAX_AGE_MS) {
        return { valid: false, reason: 'Video ID has expired. Please reselect your file and try again.' };
    }

    if (baseCheck.timestampMs - nowMs > MAX_FUTURE_SKEW_MS) {
        return { valid: false, reason: 'Video ID timestamp is invalid.' };
    }

    return baseCheck;
}
