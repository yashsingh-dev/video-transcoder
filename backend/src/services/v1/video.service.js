import path from 'node:path';
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import VideoModel from '../../models/video.model.js';
import ApiError from '../../utils/ApiError.js';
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
    fileSize,
    checksumSha256
}) {
    const formatConfig = ALLOWED_FORMATS[mimeType];
    if (!formatConfig) {
        throw new ApiError(400, 'Unsupported video format.');
    }

    const existing = await VideoModel.exists({ videoId });
    if (existing) {
        throw new ApiError(409, 'Video ID already exists. Please generate a new upload session.');
    }

    const sanitizedFileName = sanitizeOriginalFileName(originalFileName);
    const s3Key = `${CONSTANTS.S3.RAW_PREFIX}/${videoId}.${formatConfig.extension}`;
    const bucket = process.env.AWS_S3_BUCKET_NAME;

    const putCommand = new PutObjectCommand({
        Bucket: bucket,
        Key: s3Key,
        ContentType: mimeType,
        ContentLength: fileSize,
        ChecksumSHA256: checksumSha256,
        Metadata: {
            videoid: videoId
        }
    });

    const uploadUrl = await getSignedUrl(getS3Client(), putCommand, {
        expiresIn: CONSTANTS.S3.PRESIGNED_EXPIRES_IN,
        unhoistableHeaders: new Set(['content-type', 'x-amz-checksum-sha256']),
        signableHeaders: new Set(['content-type', 'content-length', 'x-amz-checksum-sha256'])
    });

    const videoDoc = await VideoModel.create({
        videoId,
        title,
        description,
        originalFileName: sanitizedFileName,
        mimeType,
        fileSize,
        checksumSha256,
        s3Key,
        status: STATUS.UPLOADING
    });

    return {
        video: serializeVideo(videoDoc),
        uploadUrl,
        expiresIn: CONSTANTS.S3.PRESIGNED_EXPIRES_IN,
        requiredHeaders: {
            'Content-Type': mimeType,
            'x-amz-checksum-sha256': checksumSha256
        }
    };
}

export async function completeUpload(videoId) {
    const video = await VideoModel.findOne({ videoId });
    if (!video) {
        throw new ApiError(404, 'Video upload session not found.');
    }

    if (video.status !== STATUS.UPLOADING) {
        throw new ApiError(409, `Cannot complete upload when video status is '${video.status}'.`);
    }

    const bucket = process.env.AWS_S3_BUCKET_NAME;
    let headResult;
    try {
        headResult = await getS3Client().send(
            new HeadObjectCommand({
                Bucket: bucket,
                Key: video.s3Key
            })
        );
    } catch (err) {
        if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
            throw new ApiError(400, 'Video file has not been uploaded to S3 yet.');
        }
        throw err;
    }

    const sizeMatches = headResult.ContentLength === video.fileSize;
    const typeMatches = headResult.ContentType === video.mimeType;
    const metadataMatches = headResult.Metadata?.videoid === video.videoId;

    if (!sizeMatches || !typeMatches || !metadataMatches) {
        await VideoModel.findOneAndUpdate(
            { videoId, status: STATUS.UPLOADING },
            {
                $set: {
                    status: STATUS.FAILED,
                    failureReason: 'S3 object verification failed (size, type, or metadata mismatch).'
                }
            }
        );
        throw new ApiError(400, 'Uploaded S3 object failed integrity verification.');
    }

    const updated = await VideoModel.findOneAndUpdate(
        { videoId, status: STATUS.UPLOADING },
        {
            $set: {
                status: STATUS.UPLOADED,
                uploadedAt: new Date(),
                failureReason: null
            }
        },
        { returnDocument: 'after' }
    );

    if (!updated) {
        throw new ApiError(409, 'Video status changed concurrently while completing upload.');
    }

    return serializeVideo(updated);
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
    completeUpload,
    failUpload,
    listVideos,
    getVideoById
};
