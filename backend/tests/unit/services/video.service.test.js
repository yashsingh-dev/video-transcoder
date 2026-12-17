import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateVideoId, isSafeVideoId } from '../../../src/utils/videoId.utils.js';
import { CONSTANTS } from '../../../src/config/constants.js';

const mockGetSignedUrl = vi.fn();

vi.mock('@aws-sdk/s3-request-presigner', () => ({
    getSignedUrl: (...args) => mockGetSignedUrl(...args)
}));

vi.mock('../../../src/models/video.model.js', () => ({
    default: {
        exists: vi.fn(),
        create: vi.fn(),
        findOne: vi.fn(),
        findOneAndUpdate: vi.fn(),
        find: vi.fn(),
        countDocuments: vi.fn()
    }
}));

import VideoModel from '../../../src/models/video.model.js';
import videoService from '../../../src/services/v1/video.service.js';

describe('video.service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('creates a signed PUT command binding ContentType, ContentLength, Metadata, and backend S3 key', async () => {
        const videoId = generateVideoId();
        VideoModel.exists.mockResolvedValue(null);
        mockGetSignedUrl.mockResolvedValue('https://s3.example.com/signed-url');
        VideoModel.create.mockImplementation(async (doc) => ({
            ...doc,
            createdAt: new Date(),
            updatedAt: new Date()
        }));

        const batchRes = await videoService.createBatchPresignedUploads([
            {
                videoId,
                title: 'Alpine Clip',
                description: '',
                originalFileName: '../../evil/payload.html',
                mimeType: 'video/mp4',
                fileSize: 2048
            }
        ]);

        const res = batchRes.uploads[0];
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
            Metadata: { videoid: videoId }
        });
        expect(putCommand.input.ChecksumSHA256).toBeUndefined();
        expect(signOptions.signableHeaders.has('content-type')).toBe(true);
        expect(signOptions.signableHeaders.has('content-length')).toBe(true);
    });

    it('automatically generates a safe videoId when client does not send one', async () => {
        VideoModel.exists.mockResolvedValue(null);
        mockGetSignedUrl.mockResolvedValue('https://s3.example.com/signed-url');
        VideoModel.create.mockImplementation(async (doc) => ({
            ...doc,
            createdAt: new Date(),
            updatedAt: new Date()
        }));

        const batchRes = await videoService.createBatchPresignedUploads([
            {
                title: 'Auto ID Clip',
                description: '',
                originalFileName: 'clip.mp4',
                mimeType: 'video/mp4',
                fileSize: 2048
            }
        ]);

        const res = batchRes.uploads[0];
        expect(isSafeVideoId(res.video.videoId)).toBe(true);
        expect(res.video.s3Key).toBe(`raw-videos/${res.video.videoId}.mp4`);
    });

    it('rejects duplicate videoId in batch with 409', async () => {
        const duplicateId = generateVideoId();

        await expect(
            videoService.createBatchPresignedUploads([
                {
                    videoId: duplicateId,
                    title: 'Dup 1',
                    description: '',
                    originalFileName: 'a.mp4',
                    mimeType: 'video/mp4',
                    fileSize: 2048
                },
                {
                    videoId: duplicateId,
                    title: 'Dup 2',
                    description: '',
                    originalFileName: 'b.mp4',
                    mimeType: 'video/mp4',
                    fileSize: 2048
                }
            ])
        ).rejects.toMatchObject({ statusCode: 409 });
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

    it('creates batch presigned URLs for up to 10 videos', async () => {
        VideoModel.exists.mockResolvedValue(null);
        mockGetSignedUrl.mockResolvedValue('https://s3.example.com/signed-batch');
        VideoModel.create.mockImplementation(async (doc) => ({
            ...doc,
            createdAt: new Date(),
            updatedAt: new Date()
        }));

        const res = await videoService.createBatchPresignedUploads([
            {
                title: 'Clip 1',
                description: '',
                originalFileName: 'clip1.mp4',
                mimeType: 'video/mp4',
                fileSize: 2048
            },
            {
                title: 'Clip 2',
                description: 'Second clip',
                originalFileName: 'clip2.webm',
                mimeType: 'video/webm',
                fileSize: 4096
            }
        ]);

        expect(res.count).toBe(2);
        expect(res.uploads).toHaveLength(2);
        expect(res.uploads[0].video.s3Key).toMatch(/^raw-videos\/.+\.mp4$/);
        expect(res.uploads[1].video.s3Key).toMatch(/^raw-videos\/.+\.webm$/);
    });

    it('rejects batch upload exceeding 10 videos or 500 MB per video', async () => {
        const eleven = Array.from({ length: 11 }, (_, i) => ({
            title: `Clip ${i}`,
            originalFileName: `clip${i}.mp4`,
            mimeType: 'video/mp4',
            fileSize: 2048
        }));

        await expect(videoService.createBatchPresignedUploads(eleven)).rejects.toMatchObject({
            statusCode: 400
        });

        await expect(
            videoService.createBatchPresignedUploads([
                {
                    title: 'Oversized',
                    originalFileName: 'huge.mp4',
                    mimeType: 'video/mp4',
                    fileSize: CONSTANTS.VIDEO.MAX_SIZE_BYTES + 1
                }
            ])
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('lists videos with pagination metadata (default limit 20)', async () => {
        const mockLean = vi.fn().mockResolvedValue([
            {
                _id: '6b23bf2ee7feb638a34301d0',
                videoId: generateVideoId(),
                title: 'LoadTest Video',
                description: 'Desc',
                originalFileName: 'sample.mp4',
                mimeType: 'video/mp4',
                fileSize: 9840497,
                s3Bucket: 'video-transcoder-raw-uploads',
                s3Key: 'raw-videos/abc.mp4',
                queuedInRedis: true,
                workerTaskId: 'worker-1',
                status: CONSTANTS.VIDEO.STATUS.PROCESSED,
                resolutions: ['720p', '480p'],
                durationSeconds: 31
            }
        ]);
        const mockLimit = vi.fn().mockReturnValue({ lean: mockLean });
        const mockSkip = vi.fn().mockReturnValue({ limit: mockLimit });
        const mockSort = vi.fn().mockReturnValue({ skip: mockSkip });
        VideoModel.find.mockReturnValue({ sort: mockSort });
        VideoModel.countDocuments.mockResolvedValue(25);

        const result = await videoService.listVideos({ page: 1, limit: 20 });

        expect(mockSort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(mockSkip).toHaveBeenCalledWith(0);
        expect(mockLimit).toHaveBeenCalledWith(20);
        expect(result.videos).toHaveLength(1);
        expect(result.videos[0]._id).toBe('6b23bf2ee7feb638a34301d0');
        expect(result.videos[0].s3Bucket).toBe('video-transcoder-raw-uploads');
        expect(result.videos[0].queuedInRedis).toBe(true);
        expect(result.videos[0].workerTaskId).toBe('worker-1');
        expect(result.pagination).toEqual({
            page: 1,
            limit: 20,
            total: 25,
            totalPages: 2,
            hasNextPage: true,
            hasPrevPage: false
        });
    });
});
