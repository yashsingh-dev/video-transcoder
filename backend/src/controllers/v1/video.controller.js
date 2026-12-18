import videoService from '../../services/v1/video.service.js';
import asyncHandler from '../../utils/asyncHandler.utils.js';
import response from '../../utils/response.utils.js';
import { logger } from '../../lib/logger.js';

const requestBatchPresignedUrls = asyncHandler(async (req, res) => {
    const result = await videoService.createBatchPresignedUploads(req.body.videos);
    logger.info(
        { count: result.count, videoIds: result.uploads.map((u) => u.video.videoId) },
        'Issued batch S3 pre-signed upload URLs'
    );
    return response(res, 201, 'Batch pre-signed upload URLs generated successfully.', result);
});

const failUpload = asyncHandler(async (req, res) => {
    const video = await videoService.failUpload(req.params.videoId, req.body.reason);
    logger.warn({ videoId: video.videoId, reason: video.failureReason }, 'Video marked as failed');
    return response(res, 200, 'Video status updated to failed.', { video });
});

const listVideos = asyncHandler(async (req, res) => {
    const { page, limit, status, search } = req.validatedQuery || req.query;
    const result = await videoService.listVideos({ page, limit, status, search });
    return response(res, 200, 'Videos fetched successfully.', result);
});

const getVideoById = asyncHandler(async (req, res) => {
    const video = await videoService.getVideoById(req.params.videoId);
    return response(res, 200, 'Video fetched successfully.', { video });
});

const getBatchVideoStatuses = asyncHandler(async (req, res) => {
    const result = await videoService.getBatchVideoStatuses(req.body.videoIds);
    return response(res, 200, 'Batch video statuses fetched successfully.', result);
});

export default {
    requestBatchPresignedUrls,
    failUpload,
    listVideos,
    getVideoById,
    getBatchVideoStatuses
};
