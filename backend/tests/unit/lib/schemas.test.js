import { describe, it, expect } from 'vitest';
import { requestPresignedUrlSchema } from '../../../src/lib/schemas.js';
import { generateVideoId } from '../../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../../src/config/constants.js';

function buildPayload(overrides = {}) {
    return {
        videoId: generateVideoId(),
        title: 'Test Video',
        description: 'Demo clip',
        originalFileName: 'sample.mp4',
        mimeType: 'video/mp4',
        fileSize: 1024 * 1024,
        ...overrides
    };
}

describe('requestPresignedUrlSchema', () => {
    it('accepts a valid video metadata payload with client videoId', () => {
        const result = requestPresignedUrlSchema.safeParse(buildPayload());
        expect(result.success).toBe(true);
    });

    it('accepts payload when videoId is omitted so backend can auto-generate it', () => {
        const payload = buildPayload();
        delete payload.videoId;
        const result = requestPresignedUrlSchema.safeParse(payload);
        expect(result.success).toBe(true);
        expect(result.data.videoId).toBeUndefined();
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

    it('rejects unsafe videoId values', () => {
        expect(
            requestPresignedUrlSchema.safeParse(buildPayload({ videoId: '../etc/passwd' })).success
        ).toBe(false);
        expect(
            requestPresignedUrlSchema.safeParse(buildPayload({ videoId: 'tiny' })).success
        ).toBe(false);
    });
});
