import { describe, it, expect } from 'vitest';
import { generateVideoId, isSafeVideoId } from '../../../src/utils/videoId.utils.js';

describe('videoId.utils', () => {
    it('generates a long safe video ID', () => {
        const id = generateVideoId();
        expect(id).toMatch(/^[0-9a-f]{48}$/);
        expect(isSafeVideoId(id)).toBe(true);
    });

    it('accepts safe client-generated alphanumeric/underscore/hyphen IDs of length 16..128', () => {
        expect(isSafeVideoId('vid_9f8a7b6c5d4e3f2a1b0c9d8e')).toBe(true);
        expect(isSafeVideoId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    });

    it('rejects unsafe, short, or path-traversal IDs', () => {
        const unsafe = [
            '',
            null,
            12345,
            'short-id',
            '../../etc/passwd',
            'video/with/slashes',
            'video with spaces',
            'vid$injection',
            'a'.repeat(129)
        ];

        for (const badId of unsafe) {
            expect(isSafeVideoId(badId)).toBe(false);
        }
    });
});
