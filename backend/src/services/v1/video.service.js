import path from 'node:path';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import VideoModel from '../../models/video.model.js';
import ApiError from '../../utils/ApiError.js';
import { generateVideoId } from '../../utils/videoId.utils.js';
import { CONSTANTS } from '../../config/constants.js';
import { getS3Client } from '../../lib/s3Client.js';

const { STATUS, ALLOWED_FORMATS } = CONSTANTS.VIDEO;

function sanitizeOriginalFileName(fileName) {
    const base = path.basename(fileName).replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_').trim();
    return base.slice(0, 255) || 'video';
}

function serializeVideo(doc) {
    return {
        videoId: doc.videoId,
        title: doc.title,
        description: doc.description,
        originalFileName: doc.originalFileName,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        s3Key: doc.s3Key,
        status: doc.status,
        failureReason: doc.failureReason,
        uploadedAt: doc.uploadedAt,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt
    };
}

export async function createPresignedUpload({
    videoId,
    title,
    description,
    originalFileName,
    mimeType,
    fileSize
}) {
    const formatConfig = ALLOWED_FORMATS[mimeType];
    if (!formatConfig) {
        throw new ApiError(400, 'Unsupported video format.');
    }

    const resolvedVideoId = videoId || generateVideoId();

    const existing = await VideoModel.exists({ videoId: resolvedVideoId });
    if (existing) {
        throw new ApiError(409, 'Video ID already exists. Please generate a new upload session.');
    }

    const sanitizedFileName = sanitizeOriginalFileName(originalFileName);
    const s3Key = `${CONSTANTS.S3.RAW_PREFIX}/${resolvedVideoId}.${formatConfig.extension}`;
    const bucket = process.env.AWS_S3_BUCKET_NAME;

    const putCommand = new PutObjectCommand({
        Bucket: bucket,
        Key: s3Key,
        ContentType: mimeType,
        ContentLength: fileSize,
        Metadata: {
            videoid: resolvedVideoId
        }
    });

    const uploadUrl = await getSignedUrl(getS3Client(), putCommand, {
        expiresIn: CONSTANTS.S3.PRESIGNED_EXPIRES_IN,
        unhoistableHeaders: new Set(['content-type']),
        signableHeaders: new Set(['content-type', 'content-length'])
    });

    const videoDoc = await VideoModel.create({
        videoId: resolvedVideoId,
        title,
        description,
        originalFileName: sanitizedFileName,
        mimeType,
        fileSize,
        s3Key,
        status: STATUS.UPLOADING
    });

    return {
        video: serializeVideo(videoDoc),
        uploadUrl,
        expiresIn: CONSTANTS.S3.PRESIGNED_EXPIRES_IN,
        requiredHeaders: {
            'Content-Type': mimeType
        }
    };
}

export async function failUpload(videoId, reason) {
    const video = await VideoModel.findOne({ videoId });
    if (!video) {
        throw new ApiError(404, 'Video upload session not found.');
    }

    const allowedFailureOrigins = [STATUS.UPLOADING, STATUS.PROCESSING];
    if (!allowedFailureOrigins.includes(video.status)) {
        throw new ApiError(409, `Cannot mark video as failed from status '${video.status}'.`);
    }

    const updated = await VideoModel.findOneAndUpdate(
        { videoId, status: { $in: allowedFailureOrigins } },
        {
            $set: {
                status: STATUS.FAILED,
                failureReason: reason || 'Upload failed.'
            }
        },
        { returnDocument: 'after' }
    );

    if (!updated) {
        throw new ApiError(409, 'Video status changed concurrently.');
    }

    return serializeVideo(updated);
}

export async function listVideos() {
    const videos = await VideoModel.find().sort({ createdAt: -1 }).limit(50).lean();
    return videos.map(serializeVideo);
}

export async function getVideoById(videoId) {
    const video = await VideoModel.findOne({ videoId }).lean();
    if (!video) {
        throw new ApiError(404, 'Video not found.');
    }
    return serializeVideo(video);
}

export default {
    createPresignedUpload,
    failUpload,
    listVideos,
    getVideoById
};
