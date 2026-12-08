import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateVideoId } from '../../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../../src/config/constants.js';

const mockS3Send = vi.fn();
const mockGetSignedUrl = vi.fn();

vi.mock('../../../src/lib/s3Client.js', () => ({
    getS3Client: () => ({ send: mockS3Send })
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
    getSignedUrl: (...args) => mockGetSignedUrl(...args)
}));

vi.mock('../../../src/models/video.model.js', () => ({
    default: {
        exists: vi.fn(),
        create: vi.fn(),
        findOne: vi.fn(),
        findOneAndUpdate: vi.fn(),
        find: vi.fn()
    }
}));

import VideoModel from '../../../src/models/video.model.js';
import videoService from '../../../src/services/v1/video.service.js';

const validSha = crypto.createHash('sha256').update('bytes').digest('base64');

describe('video.service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('creates a signed PUT command binding ContentType, ContentLength, ChecksumSHA256, Metadata, and backend S3 key', async () => {
        const videoId = generateVideoId();
        VideoModel.exists.mockResolvedValue(null);
        mockGetSignedUrl.mockResolvedValue('https://s3.example.com/signed-url');
        VideoModel.create.mockImplementation(async (doc) => ({
            ...doc,
            createdAt: new Date(),
            updatedAt: new Date()
        }));

        const res = await videoService.createPresignedUpload({
            videoId,
            title: 'Alpine Clip',
            description: '',
            originalFileName: '../../evil/payload.html',
            mimeType: 'video/mp4',
            fileSize: 2048,
            checksumSha256: validSha
        });

        expect(res.uploadUrl).toBe('https://s3.example.com/signed-url');
        expect(res.video.s3Key).toBe(`raw-videos/${videoId}.mp4`);
        expect(res.video.originalFileName).toBe('payload.html');
        expect(res.video.status).toBe(CONSTANTS.VIDEO.STATUS.UPLOADING);

        const [, putCommand, signOptions] = mockGetSignedUrl.mock.calls[0];
        expect(putCommand.input).toMatchObject({
            Bucket: 'test-bucket',
            Key: `raw-videos/${videoId}.mp4`,
            ContentType: 'video/mp4',
            ContentLength: 2048,
            ChecksumSHA256: validSha,
            Metadata: { videoid: videoId }
        });
        expect(signOptions.signableHeaders.has('content-type')).toBe(true);
        expect(signOptions.signableHeaders.has('content-length')).toBe(true);
        expect(signOptions.signableHeaders.has('x-amz-checksum-sha256')).toBe(true);
    });

    it('rejects duplicate videoId with 409', async () => {
        VideoModel.exists.mockResolvedValue({ _id: '1' });

        await expect(
            videoService.createPresignedUpload({
                videoId: generateVideoId(),
                title: 'Dup',
                description: '',
                originalFileName: 'a.mp4',
                mimeType: 'video/mp4',
                fileSize: 2048,
                checksumSha256: validSha
            })
        ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('verifies HeadObject in S3 and transitions uploading -> uploaded', async () => {
        const videoId = generateVideoId();
        const existingDoc = {
            videoId,
            title: 'Test',
            description: '',
            originalFileName: 'test.mp4',
            mimeType: 'video/mp4',
            fileSize: 4096,
            s3Key: `raw-videos/${videoId}.mp4`,
            status: CONSTANTS.VIDEO.STATUS.UPLOADING
        };
        VideoModel.findOne.mockResolvedValue(existingDoc);
        mockS3Send.mockResolvedValue({
            ContentLength: 4096,
            ContentType: 'video/mp4',
            Metadata: { videoid: videoId }
        });
        VideoModel.findOneAndUpdate.mockResolvedValue({
            ...existingDoc,
            status: CONSTANTS.VIDEO.STATUS.UPLOADED,
            uploadedAt: new Date()
        });

        const updated = await videoService.completeUpload(videoId);
        expect(updated.status).toBe(CONSTANTS.VIDEO.STATUS.UPLOADED);
        expect(mockS3Send).toHaveBeenCalledTimes(1);
    });

    it('marks uploading -> failed if HeadObject size/type mismatches', async () => {
        const videoId = generateVideoId();
        VideoModel.findOne.mockResolvedValue({
            videoId,
            mimeType: 'video/mp4',
            fileSize: 4096,
            s3Key: `raw-videos/${videoId}.mp4`,
            status: CONSTANTS.VIDEO.STATUS.UPLOADING
        });
        mockS3Send.mockResolvedValue({
            ContentLength: 9999,
            ContentType: 'text/html',
            Metadata: { videoid: videoId }
        });

        await expect(videoService.completeUpload(videoId)).rejects.toMatchObject({
            statusCode: 400
        });
        expect(VideoModel.findOneAndUpdate).toHaveBeenCalledWith(
            { videoId, status: CONSTANTS.VIDEO.STATUS.UPLOADING },
            expect.objectContaining({
                $set: expect.objectContaining({ status: CONSTANTS.VIDEO.STATUS.FAILED })
            })
        );
    });

    it('allows failUpload from uploading or processing, and rejects from uploaded', async () => {
        const videoId = generateVideoId();

        VideoModel.findOne.mockResolvedValueOnce({
            videoId,
            status: CONSTANTS.VIDEO.STATUS.UPLOADED
        });
        await expect(videoService.failUpload(videoId, 'err')).rejects.toMatchObject({
            statusCode: 409
        });

        VideoModel.findOne.mockResolvedValueOnce({
            videoId,
            status: CONSTANTS.VIDEO.STATUS.PROCESSING
        });
        VideoModel.findOneAndUpdate.mockResolvedValueOnce({
            videoId,
            status: CONSTANTS.VIDEO.STATUS.FAILED,
            failureReason: 'ffmpeg crash'
        });
        const failed = await videoService.failUpload(videoId, 'ffmpeg crash');
        expect(failed.status).toBe(CONSTANTS.VIDEO.STATUS.FAILED);
    });
});
