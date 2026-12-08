import crypto from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { requestPresignedUrlSchema } from '../../../src/lib/schemas.js';
import { generateVideoId } from '../../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../../src/config/constants.js';

const validChecksum = crypto.createHash('sha256').update('sample-video-bytes').digest('base64');

function buildPayload(overrides = {}) {
    return {
        videoId: generateVideoId(),
        title: 'Test Video',
        description: 'Demo clip',
        originalFileName: 'sample.mp4',
        mimeType: 'video/mp4',
        fileSize: 1024 * 1024,
        checksumSha256: validChecksum,
        ...overrides
    };
}

describe('requestPresignedUrlSchema', () => {
    it('accepts a valid video metadata payload', () => {
        const result = requestPresignedUrlSchema.safeParse(buildPayload());
        expect(result.success).toBe(true);
    });

    it('rejects non-video / XSS MIME types', () => {
        for (const badMime of ['text/html', 'application/javascript', 'image/png', 'application/octet-stream']) {
            const result = requestPresignedUrlSchema.safeParse(buildPayload({ mimeType: badMime }));
            expect(result.success).toBe(false);
        }
    });

    it('rejects files smaller than MIN_SIZE_BYTES or larger than MAX_SIZE_BYTES', () => {
        const tooSmall = requestPresignedUrlSchema.safeParse(
            buildPayload({ fileSize: CONSTANTS.VIDEO.MIN_SIZE_BYTES - 1 })
        );
        const tooBig = requestPresignedUrlSchema.safeParse(
            buildPayload({ fileSize: CONSTANTS.VIDEO.MAX_SIZE_BYTES + 1 })
        );

        expect(tooSmall.success).toBe(false);
        expect(tooBig.success).toBe(false);
    });

    it('rejects invalid Base64 SHA-256 digests and tampered video IDs', () => {
        expect(
            requestPresignedUrlSchema.safeParse(buildPayload({ checksumSha256: 'not-a-sha256' })).success
        ).toBe(false);
        expect(
            requestPresignedUrlSchema.safeParse(buildPayload({ videoId: 'forged-id' })).success
        ).toBe(false);
    });
});
