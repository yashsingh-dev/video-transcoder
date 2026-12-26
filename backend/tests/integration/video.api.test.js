import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { generateVideoId } from '../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../src/config/constants.js';

vi.mock('../../src/services/v1/video.service.js', () => ({
    default: {
        createBatchPresignedUploads: vi.fn(),
        failUpload: vi.fn(),
        listVideos: vi.fn(),
        getVideoById: vi.fn(),
        issueClearKeyLicense: vi.fn()
    }
}));

import videoService from '../../src/services/v1/video.service.js';
import app from '../../src/app.js';

describe('Video API integration', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('GET /api/health returns 200 OK', async () => {
        const res = await request(app).get('/api/health');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: 'OK' });
    });

    it('POST /api/v1/videos/presigned-urls/batch rejects unsafe videoId with 400', async () => {
        const res = await request(app)
            .post('/api/v1/videos/presigned-urls/batch')
            .send({
                videos: [
                    {
                        videoId: '../../etc/passwd',
                        title: 'My Video',
                        originalFileName: 'clip.mp4',
                        mimeType: 'video/mp4',
                        fileSize: 2048
                    }
                ]
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(videoService.createBatchPresignedUploads).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/presigned-urls/batch rejects disallowed MIME type with 400', async () => {
        const res = await request(app)
            .post('/api/v1/videos/presigned-urls/batch')
            .send({
                videos: [
                    {
                        videoId: generateVideoId(),
                        title: 'XSS Attempt',
                        originalFileName: 'exploit.mp4',
                        mimeType: 'text/html',
                        fileSize: 2048
                    }
                ]
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    it('POST /api/v1/videos/presigned-urls/batch returns 201 for single video when videoId is omitted', async () => {
        const videoId = generateVideoId();
        videoService.createBatchPresignedUploads.mockResolvedValue({
            count: 1,
            uploads: [
                {
                    video: {
                        videoId,
                        title: 'Demo',
                        status: CONSTANTS.VIDEO.STATUS.UPLOADING,
                        s3Key: `raw-videos/${videoId}.mp4`
                    },
                    uploadUrl: 'https://s3.example.com/signed',
                    expiresIn: 300,
                    requiredHeaders: {
                        'Content-Type': 'video/mp4'
                    }
                }
            ]
        });

        const res = await request(app)
            .post('/api/v1/videos/presigned-urls/batch')
            .send({
                videos: [
                    {
                        title: 'Demo',
                        originalFileName: 'demo.mp4',
                        mimeType: 'video/mp4',
                        fileSize: 2048
                    }
                ]
            });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.payload.uploads[0].video.videoId).toBe(videoId);
        expect(res.body.payload.uploads[0].uploadUrl).toBe('https://s3.example.com/signed');
    });

    it('POST /api/v1/videos/:videoId/fail rejects unsafe videoId param with 400', async () => {
        const res = await request(app).post('/api/v1/videos/bad!id/fail').send({});
        expect(res.status).toBe(400);
        expect(videoService.failUpload).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/:videoId/fail returns 200 when valid', async () => {
        const videoId = generateVideoId();
        videoService.failUpload.mockResolvedValue({
            videoId,
            status: CONSTANTS.VIDEO.STATUS.FAILED
        });

        const res = await request(app)
            .post(`/api/v1/videos/${videoId}/fail`)
            .send({ reason: 'Network error' });
        expect(res.status).toBe(200);
        expect(res.body.payload.video.status).toBe(CONSTANTS.VIDEO.STATUS.FAILED);
    });

    it('POST /api/v1/videos/presigned-urls/batch rejects more than 10 videos with 400', async () => {
        const videos = Array.from({ length: 11 }, (_, i) => ({
            title: `Clip ${i + 1}`,
            originalFileName: `clip-${i + 1}.mp4`,
            mimeType: 'video/mp4',
            fileSize: 2048
        }));

        const res = await request(app)
            .post('/api/v1/videos/presigned-urls/batch')
            .send({ videos });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(videoService.createBatchPresignedUploads).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/presigned-urls/batch rejects any video > 500 MB with 400', async () => {
        const res = await request(app)
            .post('/api/v1/videos/presigned-urls/batch')
            .send({
                videos: [
                    {
                        title: 'Normal',
                        originalFileName: 'ok.mp4',
                        mimeType: 'video/mp4',
                        fileSize: 2048
                    },
                    {
                        title: 'Too Big',
                        originalFileName: 'huge.mp4',
                        mimeType: 'video/mp4',
                        fileSize: CONSTANTS.VIDEO.MAX_SIZE_BYTES + 1
                    }
                ]
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(videoService.createBatchPresignedUploads).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/presigned-urls/batch returns 201 for valid batch', async () => {
        const id1 = generateVideoId();
        const id2 = generateVideoId();
        videoService.createBatchPresignedUploads.mockResolvedValue({
            count: 2,
            uploads: [
                {
                    video: { videoId: id1, title: 'One', status: CONSTANTS.VIDEO.STATUS.UPLOADING },
                    uploadUrl: 'https://s3.example.com/1',
                    expiresIn: 300,
                    requiredHeaders: { 'Content-Type': 'video/mp4' }
                },
                {
                    video: { videoId: id2, title: 'Two', status: CONSTANTS.VIDEO.STATUS.UPLOADING },
                    uploadUrl: 'https://s3.example.com/2',
                    expiresIn: 300,
                    requiredHeaders: { 'Content-Type': 'video/mp4' }
                }
            ]
        });

        const res = await request(app)
            .post('/api/v1/videos/presigned-urls/batch')
            .send({
                videos: [
                    { title: 'One', originalFileName: 'one.mp4', mimeType: 'video/mp4', fileSize: 2048 },
                    { title: 'Two', originalFileName: 'two.mp4', mimeType: 'video/mp4', fileSize: 4096 }
                ]
            });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.payload.count).toBe(2);
        expect(res.body.payload.uploads).toHaveLength(2);
    });

    it('GET /api/v1/videos returns paginated videos defaulting to page=1 and limit=20', async () => {
        videoService.listVideos.mockResolvedValue({
            videos: [{ videoId: generateVideoId(), title: 'DB Video', status: 'processed' }],
            pagination: {
                page: 1,
                limit: 20,
                total: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPrevPage: false
            }
        });

        const res = await request(app).get('/api/v1/videos');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(videoService.listVideos).toHaveBeenCalledWith({ page: 1, limit: 20 });
        expect(res.body.payload.videos).toHaveLength(1);
        expect(res.body.payload.pagination.limit).toBe(20);
    });

    it('GET /api/v1/videos rejects invalid page query param with 400', async () => {
        const res = await request(app).get('/api/v1/videos?page=0&limit=20');

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(videoService.listVideos).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/:videoId/license returns raw W3C ClearKey JWK Set JSON', async () => {
        const videoId = generateVideoId();
        videoService.issueClearKeyLicense.mockResolvedValue({
            keys: [{ kty: 'oct', kid: 'abc', k: 'xyz' }],
            type: 'temporary'
        });

        const res = await request(app)
            .post(`/api/v1/videos/${videoId}/license`)
            .set('Content-Type', 'application/octet-stream')
            .send(JSON.stringify({ kids: ['abc'], type: 'temporary' }));

        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body).toEqual({
            keys: [{ kty: 'oct', kid: 'abc', k: 'xyz' }],
            type: 'temporary'
        });
        expect(videoService.issueClearKeyLicense).toHaveBeenCalledWith(videoId, ['abc']);
    });

    it('POST /api/v1/videos/:videoId/license rejects empty kids array with 400', async () => {
        const videoId = generateVideoId();
        const res = await request(app)
            .post(`/api/v1/videos/${videoId}/license`)
            .send({ kids: [] });

        expect(res.status).toBe(400);
        expect(videoService.issueClearKeyLicense).not.toHaveBeenCalled();
    });
});
