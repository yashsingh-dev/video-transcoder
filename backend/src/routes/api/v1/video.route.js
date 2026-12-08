import express from 'express';
import videoController from '../../../controllers/v1/video.controller.js';
import validate from '../../../middlewares/validate.middleware.js';
import createPresignRateLimiter from '../../../middlewares/rateLimiter.middleware.js';
import {
    existingVideoIdParamSchema,
    failUploadSchema,
    requestPresignedUrlSchema
} from '../../../lib/schemas.js';

const router = express.Router();
const presignLimiter = createPresignRateLimiter();

router.get('/', videoController.listVideos);
router.get('/:videoId', validate(existingVideoIdParamSchema, 'params'), videoController.getVideoById);

router.post(
    '/presigned-url',
    presignLimiter,
    validate(requestPresignedUrlSchema, 'body'),
    videoController.requestPresignedUrl
);

router.post(
    '/:videoId/complete',
    validate(existingVideoIdParamSchema, 'params'),
    videoController.completeUpload
);

router.post(
    '/:videoId/fail',
    validate(existingVideoIdParamSchema, 'params'),
    validate(failUploadSchema, 'body'),
    videoController.failUpload
);

export default router;
