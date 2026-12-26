import express from 'express';
import videoController from '../../../controllers/v1/video.controller.js';
import validate from '../../../middlewares/validate.middleware.js';
import {
    batchVideoStatusSchema,
    clearKeyLicenseSchema,
    existingVideoIdParamSchema,
    failUploadSchema,
    listVideosQuerySchema,
    requestBatchPresignedUrlsSchema
} from '../../../lib/schemas.js';

const router = express.Router();

router.get('/', validate(listVideosQuerySchema, 'query'), videoController.listVideos);
router.post(
    '/status/batch',
    validate(batchVideoStatusSchema, 'body'),
    videoController.getBatchVideoStatuses
);
router.get('/:videoId', validate(existingVideoIdParamSchema, 'params'), videoController.getVideoById);

router.post(
    '/presigned-urls/batch',
    validate(requestBatchPresignedUrlsSchema, 'body'),
    videoController.requestBatchPresignedUrls
);

router.post(
    '/:videoId/license',
    express.json({ type: '*/*', limit: '16kb' }),
    validate(existingVideoIdParamSchema, 'params'),
    validate(clearKeyLicenseSchema, 'body'),
    videoController.getClearKeyLicense
);

router.post(
    '/:videoId/fail',
    validate(existingVideoIdParamSchema, 'params'),
    validate(failUploadSchema, 'body'),
    videoController.failUpload
);

export default router;
