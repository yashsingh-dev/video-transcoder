import { z } from 'zod';
import { CONSTANTS } from '../config/constants.js';
import { verifyFreshVideoId, verifyVideoIdFormat } from '../utils/videoId.utils.js';

const allowedMimeTypes = Object.keys(CONSTANTS.VIDEO.ALLOWED_FORMATS);
const sha256Base64Regex = /^[A-Za-z0-9+/]{43}=$/;

export const freshVideoIdSchema = z.string().superRefine((val, ctx) => {
    const check = verifyFreshVideoId(val);
    if (!check.valid) {
        ctx.addIssue({
            code: 'custom',
            message: check.reason
        });
    }
});

export const existingVideoIdParamSchema = z.object({
    videoId: z.string().superRefine((val, ctx) => {
        const check = verifyVideoIdFormat(val);
        if (!check.valid) {
            ctx.addIssue({
                code: 'custom',
                message: check.reason
            });
        }
    })
});

export const requestPresignedUrlSchema = z.object({
    videoId: freshVideoIdSchema,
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
        ),
    checksumSha256: z
        .string()
        .trim()
        .regex(sha256Base64Regex, 'checksumSha256 must be a valid Base64-encoded SHA-256 digest.')
});

export const failUploadSchema = z.object({
    reason: z
        .string()
        .trim()
        .max(500, 'Failure reason cannot exceed 500 characters.')
        .optional()
        .default('Client upload failed or was cancelled.')
});
