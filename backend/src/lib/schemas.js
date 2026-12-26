import { z } from 'zod';
import { CONSTANTS } from '../config/constants.js';
import { isSafeVideoId } from '../utils/videoId.utils.js';

const allowedMimeTypes = Object.keys(CONSTANTS.VIDEO.ALLOWED_FORMATS);

const safeVideoIdSchema = z
    .string()
    .trim()
    .refine(isSafeVideoId, {
        message: `Video ID must be ${CONSTANTS.VIDEO.ID.MIN_LENGTH}-${CONSTANTS.VIDEO.ID.MAX_LENGTH} safe characters (letters, numbers, '-' or '_').`
    });

export const existingVideoIdParamSchema = z.object({
    videoId: safeVideoIdSchema
});

export const requestPresignedUrlSchema = z.object({
    videoId: z.preprocess(
        (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
        safeVideoIdSchema.optional()
    ),
    title: z
        .string()
        .trim()
        .min(1, 'Video title is required.')
        .max(120, 'Video title cannot exceed 120 characters.'),
    description: z
        .string()
        .trim()
        .max(1000, 'Description cannot exceed 1000 characters.')
        .optional()
        .default(''),
    originalFileName: z
        .string()
        .trim()
        .min(1, 'Original file name is required.')
        .max(255, 'File name cannot exceed 255 characters.'),
    mimeType: z
        .string()
        .trim()
        .toLowerCase()
        .transform((val) =>
            val === 'video/matroska' || val === 'application/x-matroska'
                ? 'video/x-matroska'
                : val
        )
        .refine((val) => allowedMimeTypes.includes(val), {
            message: `Unsupported video format. Allowed formats: ${Object.values(CONSTANTS.VIDEO.ALLOWED_FORMATS).map((f) => f.label).join(', ')}.`
        }),
    fileSize: z
        .number({ error: 'File size must be a valid number in bytes.' })
        .int('File size must be an integer byte count.')
        .min(
            CONSTANTS.VIDEO.MIN_SIZE_BYTES,
            `Video file is too small (minimum ${CONSTANTS.VIDEO.MIN_SIZE_BYTES} bytes).`
        )
        .max(
            CONSTANTS.VIDEO.MAX_SIZE_BYTES,
            `Video file exceeds the maximum allowed size of ${Math.round(CONSTANTS.VIDEO.MAX_SIZE_BYTES / (1024 * 1024))} MB.`
        )
});

export const requestBatchPresignedUrlsSchema = z.object({
    videos: z
        .array(requestPresignedUrlSchema)
        .min(1, 'At least 1 video is required for batch upload.')
        .max(
            CONSTANTS.VIDEO.MAX_BATCH_FILES,
            `You can upload up to ${CONSTANTS.VIDEO.MAX_BATCH_FILES} videos at one time.`
        )
});

export const failUploadSchema = z.object({
    reason: z
        .string()
        .trim()
        .max(500, 'Failure reason cannot exceed 500 characters.')
        .optional()
        .default('Client upload failed or was cancelled.')
});

export const listVideosQuerySchema = z.object({
    page: z.coerce
        .number({ error: 'Page must be a valid integer.' })
        .int('Page must be an integer.')
        .min(1, 'Page must be at least 1.')
        .default(1),
    limit: z.coerce
        .number({ error: 'Limit must be a valid integer.' })
        .int('Limit must be an integer.')
        .min(1, 'Limit must be at least 1.')
        .max(50, 'Limit cannot exceed 50.')
        .default(20),
    status: z
        .enum(Object.values(CONSTANTS.VIDEO.STATUS))
        .optional(),
    search: z
        .string()
        .trim()
        .max(120, 'Search query cannot exceed 120 characters.')
        .optional()
});

export const batchVideoStatusSchema = z.object({
    videoIds: z
        .array(safeVideoIdSchema)
        .min(1, 'At least 1 videoId is required.')
        .max(50, 'Cannot query more than 50 videos at one time.')
});

export const clearKeyLicenseSchema = z.object({
    kids: z
        .array(z.string().trim().min(1, 'Key ID cannot be empty.'))
        .min(1, 'At least 1 key ID is required.')
        .max(20, 'Cannot request more than 20 keys at once.'),
    type: z.string().trim().optional()
});
