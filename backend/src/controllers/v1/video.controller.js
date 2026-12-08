import videoService from '../../services/v1/video.service.js';
import asyncHandler from '../../utils/asyncHandler.utils.js';
import response from '../../utils/response.utils.js';
import { logger } from '../../lib/logger.js';

const requestPresignedUrl = asyncHandler(async (req, res) => {
    const result = await videoService.createPresignedUpload(req.body);
    logger.info({ videoId: result.video.videoId, s3Key: result.video.s3Key }, 'Issued S3 pre-signed upload URL');
    return response(res, 201, 'Pre-signed upload URL generated successfully.', result);
});

const completeUpload = asyncHandler(async (req, res) => {
    const video = await videoService.completeUpload(req.params.videoId);
    logger.info({ videoId: video.videoId, status: video.status }, 'Video upload verified and marked uploaded');
    return response(res, 200, 'Video upload verified and recorded.', { video });
});

const failUpload = asyncHandler(async (req, res) => {
    const video = await videoService.failUpload(req.params.videoId, req.body.reason);
    logger.warn({ videoId: video.videoId, reason: video.failureReason }, 'Video marked as failed');
    return response(res, 200, 'Video status updated to failed.', { video });
});

const listVideos = asyncHandler(async (req, res) => {
    const videos = await videoService.listVideos();
    return response(res, 200, 'Videos fetched successfully.', { videos });
});

const getVideoById = asyncHandler(async (req, res) => {
    const video = await videoService.getVideoById(req.params.videoId);
    return response(res, 200, 'Video fetched successfully.', { video });
});

export default {
    requestPresignedUrl,
    completeUpload,
    failUpload,
    listVideos,
    getVideoById
};
