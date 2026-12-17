import { describe, it, expect } from 'vitest';
import {
    listVideosQuerySchema,
    requestBatchPresignedUrlsSchema,
    requestPresignedUrlSchema
} from '../../../src/lib/schemas.js';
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

describe('requestBatchPresignedUrlsSchema', () => {
    it('accepts a batch of 1 to MAX_BATCH_FILES (10) valid videos', () => {
        const videos = Array.from({ length: CONSTANTS.VIDEO.MAX_BATCH_FILES }, (_, i) =>
            buildPayload({ title: `Batch Video ${i + 1}`, originalFileName: `clip-${i + 1}.mp4` })
        );
        const result = requestBatchPresignedUrlsSchema.safeParse({ videos });
        expect(result.success).toBe(true);
    });

    it('rejects an empty batch or more than MAX_BATCH_FILES (10) videos', () => {
        expect(requestBatchPresignedUrlsSchema.safeParse({ videos: [] }).success).toBe(false);

        const elevenVideos = Array.from({ length: CONSTANTS.VIDEO.MAX_BATCH_FILES + 1 }, (_, i) =>
            buildPayload({ title: `Overflow ${i + 1}`, originalFileName: `clip-${i + 1}.mp4` })
        );
        const result = requestBatchPresignedUrlsSchema.safeParse({ videos: elevenVideos });
        expect(result.success).toBe(false);
    });

    it('rejects batch if any single video exceeds 500 MB (MAX_SIZE_BYTES)', () => {
        const videos = [
            buildPayload({ title: 'Valid Video', fileSize: 1024 * 1024 }),
            buildPayload({ title: 'Too Large Video', fileSize: CONSTANTS.VIDEO.MAX_SIZE_BYTES + 1 })
        ];
        const result = requestBatchPresignedUrlsSchema.safeParse({ videos });
        expect(result.success).toBe(false);
    });
});

describe('listVideosQuerySchema', () => {
    it('defaults page to 1 and limit to 20', () => {
        const result = listVideosQuerySchema.safeParse({});
        expect(result.success).toBe(true);
        expect(result.data).toEqual({ page: 1, limit: 20 });
    });

    it('coerces string query params and rejects out-of-range values', () => {
        const valid = listVideosQuerySchema.safeParse({ page: '2', limit: '20' });
        expect(valid.success).toBe(true);
        expect(valid.data).toEqual({ page: 2, limit: 20 });

        expect(listVideosQuerySchema.safeParse({ page: '0' }).success).toBe(false);
        expect(listVideosQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
    });
});
