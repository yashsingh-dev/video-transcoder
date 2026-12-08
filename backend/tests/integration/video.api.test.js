import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { generateVideoId } from '../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../src/config/constants.js';

vi.mock('../../src/services/v1/video.service.js', () => ({
    default: {
        createPresignedUpload: vi.fn(),
        completeUpload: vi.fn(),
        failUpload: vi.fn(),
        listVideos: vi.fn(),
        getVideoById: vi.fn()
    }
}));

import videoService from '../../src/services/v1/video.service.js';
import app from '../../src/app.js';

const validSha = crypto.createHash('sha256').update('video-data').digest('base64');

describe('Video API integration', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('GET /api/health returns 200 OK', async () => {
        const res = await request(app).get('/api/health');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: 'OK' });
    });

    it('POST /api/v1/videos/presigned-url rejects tampered videoId with 400', async () => {
        const res = await request(app)
            .post('/api/v1/videos/presigned-url')
            .send({
                videoId: 'hacker-custom-id',
                title: 'My Video',
                originalFileName: 'clip.mp4',
                mimeType: 'video/mp4',
                fileSize: 2048,
                checksumSha256: validSha
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(videoService.createPresignedUpload).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/presigned-url rejects disallowed MIME type with 400', async () => {
        const res = await request(app)
            .post('/api/v1/videos/presigned-url')
            .send({
                videoId: generateVideoId(),
                title: 'XSS Attempt',
                originalFileName: 'exploit.mp4',
                mimeType: 'text/html',
                fileSize: 2048,
                checksumSha256: validSha
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    it('POST /api/v1/videos/presigned-url returns 201 for valid request', async () => {
        const videoId = generateVideoId();
        videoService.createPresignedUpload.mockResolvedValue({
            video: {
                videoId,
                title: 'Demo',
                status: CONSTANTS.VIDEO.STATUS.UPLOADING,
                s3Key: `raw-videos/${videoId}.mp4`
            },
            uploadUrl: 'https://s3.example.com/signed',
            expiresIn: 300,
            requiredHeaders: {
                'Content-Type': 'video/mp4',
                'x-amz-checksum-sha256': validSha
            }
        });

        const res = await request(app)
            .post('/api/v1/videos/presigned-url')
            .send({
                videoId,
                title: 'Demo',
                originalFileName: 'demo.mp4',
                mimeType: 'video/mp4',
                fileSize: 2048,
                checksumSha256: validSha
            });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.payload.video.videoId).toBe(videoId);
        expect(res.body.payload.uploadUrl).toBe('https://s3.example.com/signed');
    });

    it('POST /api/v1/videos/:videoId/complete rejects invalid videoId param with 400', async () => {
        const res = await request(app).post('/api/v1/videos/invalid-id/complete');
        expect(res.status).toBe(400);
        expect(videoService.completeUpload).not.toHaveBeenCalled();
    });

    it('POST /api/v1/videos/:videoId/complete returns 200 when valid', async () => {
        const videoId = generateVideoId();
        videoService.completeUpload.mockResolvedValue({
            videoId,
            status: CONSTANTS.VIDEO.STATUS.UPLOADED
        });

        const res = await request(app).post(`/api/v1/videos/${videoId}/complete`);
        expect(res.status).toBe(200);
        expect(res.body.payload.video.status).toBe(CONSTANTS.VIDEO.STATUS.UPLOADED);
    });
});
