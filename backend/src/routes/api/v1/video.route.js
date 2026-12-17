import express from 'express';
import videoController from '../../../controllers/v1/video.controller.js';
import validate from '../../../middlewares/validate.middleware.js';
import {
    existingVideoIdParamSchema,
    failUploadSchema,
    listVideosQuerySchema,
    requestBatchPresignedUrlsSchema
} from '../../../lib/schemas.js';

const router = express.Router();

router.get('/', validate(listVideosQuerySchema, 'query'), videoController.listVideos);
router.get('/:videoId/status', validate(existingVideoIdParamSchema, 'params'), videoController.getVideoStatus);
router.get('/:videoId', validate(existingVideoIdParamSchema, 'params'), videoController.getVideoById);

router.post(
    '/presigned-urls/batch',
    validate(requestBatchPresignedUrlsSchema, 'body'),
    videoController.requestBatchPresignedUrls
);

router.post(
    '/:videoId/fail',
    validate(existingVideoIdParamSchema, 'params'),
    validate(failUploadSchema, 'body'),
    videoController.failUpload
);

export default router;
