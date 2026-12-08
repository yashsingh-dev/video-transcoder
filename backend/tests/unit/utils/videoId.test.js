import { describe, it, expect } from 'vitest';
import {
    generateVideoId,
    verifyVideoIdFormat,
    verifyFreshVideoId
} from '../../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../../src/config/constants.js';

describe('videoId.utils', () => {
    it('generates and verifies a valid video ID', () => {
        const id = generateVideoId();
        expect(id).toMatch(/^vid_[0-9a-f]{8,14}_[0-9a-f]{24}_[0-9a-f]{8}$/);
        expect(verifyVideoIdFormat(id).valid).toBe(true);
        expect(verifyFreshVideoId(id).valid).toBe(true);
    });

    it('rejects arbitrary, path-traversal, or malformed IDs', () => {
        const invalidIds = [
            '',
            null,
            12345,
            '123',
            '../../etc/passwd',
            'vid_12345678_000000000000000000000000_abcdef12', // degenerate random
            'vid_ABCDEF12_1234567890abcdef12345678_12345678' // uppercase hex
        ];

        for (const badId of invalidIds) {
            expect(verifyVideoIdFormat(badId).valid).toBe(false);
        }
    });

    it('rejects an ID whose checksum was tampered with', () => {
        const id = generateVideoId();
        const lastChar = id.slice(-1) === 'a' ? 'b' : 'a';
        const tampered = id.slice(0, -1) + lastChar;
        expect(verifyVideoIdFormat(tampered)).toEqual({
            valid: false,
            reason: 'Video ID checksum verification failed.'
        });
    });

    it('rejects expired and far-future video IDs in verifyFreshVideoId', () => {
        const now = Date.now();
        const staleId = generateVideoId(now - CONSTANTS.VIDEO.ID.MAX_AGE_MS - 10_000);
        const futureId = generateVideoId(now + CONSTANTS.VIDEO.ID.MAX_FUTURE_SKEW_MS + 10_000);

        expect(verifyVideoIdFormat(staleId).valid).toBe(true);
        expect(verifyFreshVideoId(staleId, now).valid).toBe(false);
        expect(verifyFreshVideoId(futureId, now).valid).toBe(false);
    });
});
