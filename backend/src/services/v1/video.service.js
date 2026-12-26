import path from 'node:path';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import VideoModel from '../../models/video.model.js';
import ApiError from '../../utils/ApiError.js';
import { generateVideoId } from '../../utils/videoId.utils.js';
import { CONSTANTS } from '../../config/constants.js';
import { getS3Client } from '../../lib/s3Client.js';
import { getRedisClient } from '../../db/redis.js';
import { buildClearKeyLicenseResponse } from '../../utils/clearKey.utils.js';

const { STATUS, ALLOWED_FORMATS, MIN_SIZE_BYTES, MAX_SIZE_BYTES, MAX_BATCH_FILES } = CONSTANTS.VIDEO;

function sanitizeOriginalFileName(fileName) {
    const base = path.basename(fileName).replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_').trim();
    return base.slice(0, 255) || 'video';
}

function buildCloudFrontUrl(s3Key) {
    const rawDomain = process.env.CLOUDFRONT_URL?.trim();
    if (!rawDomain || !s3Key) {
        return null;
    }

    const baseUrl = /^https?:\/\//i.test(rawDomain)
        ? rawDomain.replace(/\/+$/, '')
        : `https://${rawDomain.replace(/\/+$/, '')}`;
    const cleanKey = String(s3Key)
        .replace(/^\/+/, '')
        .replace(/^processed\//i, '');
    if (!cleanKey) {
        return null;
    }

    return `${baseUrl}/${cleanKey}`;
}

function serializeVideo(doc) {
    return {
        _id: doc._id ? String(doc._id) : undefined,
        videoId: doc.videoId,
        title: doc.title,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        status: doc.status,
        failureReason: doc.failureReason ?? null,
        thumbnailUrl: buildCloudFrontUrl(doc.thumbnailKey),
        durationSeconds: doc.durationSeconds ?? null,
        createdAt: doc.createdAt
    };
}

function serializeVideoDetail(doc) {
    const drmEnabled = Boolean(doc.drm?.enabled);
    return {
        ...serializeVideo(doc),
        description: doc.description ?? '',
        resolutions: doc.resolutions ?? [],
        streamUrl: buildCloudFrontUrl(doc.masterPlaylistKey),
        dashUrl: buildCloudFrontUrl(doc.dashManifestKey),
        drmEnabled,
        drmSystem: drmEnabled ? (doc.drm?.system || 'org.w3.clearkey') : null,
        licensePath: drmEnabled ? `/videos/${encodeURIComponent(doc.videoId)}/license` : null,
        uploadedAt: doc.uploadedAt ?? null,
        processedAt: doc.processedAt ?? null
    };
}

export async function createBatchPresignedUploads(videos) {
    if (!Array.isArray(videos) || videos.length === 0) {
        throw new ApiError(400, 'At least 1 video is required for batch upload.');
    }

    if (videos.length > MAX_BATCH_FILES) {
        throw new ApiError(400, `You can upload up to ${MAX_BATCH_FILES} videos at one time.`);
    }

    const maxMb = Math.round(MAX_SIZE_BYTES / (1024 * 1024));
    const bucket = process.env.AWS_S3_BUCKET_NAME;
    const seenIds = new Set();

    const prepared = videos.map((item) => {
        const formatConfig = ALLOWED_FORMATS[item.mimeType];
        if (!formatConfig) {
            throw new ApiError(400, `Unsupported video format for '${item.originalFileName}'.`);
        }

        if (typeof item.fileSize !== 'number' || item.fileSize < MIN_SIZE_BYTES) {
            throw new ApiError(
                400,
                `Video '${item.originalFileName}' is too small (minimum ${MIN_SIZE_BYTES} bytes).`
            );
        }

        if (item.fileSize > MAX_SIZE_BYTES) {
            throw new ApiError(
                400,
                `Video '${item.originalFileName}' exceeds the maximum allowed size of ${maxMb} MB.`
            );
        }

        const resolvedVideoId = item.videoId || generateVideoId();
        if (seenIds.has(resolvedVideoId)) {
            throw new ApiError(409, 'Duplicate videoId detected in batch upload request.');
        }
        seenIds.add(resolvedVideoId);

        const sanitizedFileName = sanitizeOriginalFileName(item.originalFileName);
        const s3Key = `${CONSTANTS.S3.RAW_PREFIX}/${resolvedVideoId}.${formatConfig.extension}`;

        return {
            ...item,
            resolvedVideoId,
            sanitizedFileName,
            s3Key
        };
    });

    const uploads = await Promise.all(
        prepared.map(async (item) => {
            const putCommand = new PutObjectCommand({
                Bucket: bucket,
                Key: item.s3Key,
                ContentType: item.mimeType,
                ContentLength: item.fileSize,
                Metadata: {
                    videoid: item.resolvedVideoId
                }
            });

            const uploadUrl = await getSignedUrl(getS3Client(), putCommand, {
                expiresIn: CONSTANTS.S3.PRESIGNED_EXPIRES_IN,
                unhoistableHeaders: new Set(['content-type']),
                signableHeaders: new Set(['content-type', 'content-length'])
            });

            const videoDoc = await VideoModel.create({
                videoId: item.resolvedVideoId,
                title: item.title,
                description: item.description || '',
                originalFileName: item.sanitizedFileName,
                mimeType: item.mimeType,
                fileSize: item.fileSize,
                s3Key: item.s3Key,
                status: STATUS.UPLOADING
            });

            return {
                video: serializeVideo(videoDoc),
                uploadUrl,
                expiresIn: CONSTANTS.S3.PRESIGNED_EXPIRES_IN,
                requiredHeaders: {
                    'Content-Type': item.mimeType
                }
            };
        })
    );

    return {
        uploads,
        count: uploads.length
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

export async function listVideos({ page = 1, limit = 20, status, search } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
    const skip = (safePage - 1) * safeLimit;
    const filter = {};
    if (status) {
        filter.status = status;
    }
    const trimmedSearch = typeof search === 'string' ? search.trim() : '';
    if (trimmedSearch) {
        const escaped = trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
            { title: { $regex: escaped, $options: 'i' } },
            { description: { $regex: escaped, $options: 'i' } }
        ];
    }

    const [videos, total, statusGroups] = await Promise.all([
        VideoModel.find(filter)
            .select('-description -masterPlaylistKey -dashManifestKey -drm -originalFileName -queuedInRedis -resolutions -uploadedAt -processedAt')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .lean(),
        VideoModel.countDocuments(filter),
        VideoModel.aggregate([
            { $group: { _id: '$status', count: { $sum: 1 } } }
        ])
    ]);

    const statusCounts = {
        all: 0,
        processed: 0,
        processing: 0,
        uploaded: 0,
        uploading: 0,
        failed: 0
    };

    for (const group of statusGroups || []) {
        const key = String(group?._id || '').toLowerCase();
        if (key in statusCounts) {
            statusCounts[key] = group.count;
            statusCounts.all += group.count;
        }
    }

    const totalPages = Math.max(1, Math.ceil(total / safeLimit));

    return {
        videos: videos.map(serializeVideo),
        statusCounts,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages,
            hasNextPage: safePage < totalPages,
            hasPrevPage: safePage > 1
        }
    };
}

export async function getVideoById(videoId) {
    const video = await VideoModel.findOne({ videoId }).lean();
    if (!video) {
        throw new ApiError(404, 'Video not found.');
    }
    return serializeVideoDetail(video);
}

export async function getBatchVideoStatuses(videoIds) {
    const uniqueIds = [...new Set(videoIds)];
    const statusMap = new Map();

    const redis = getRedisClient();
    if (redis && uniqueIds.length > 0) {
        try {
            const keys = uniqueIds.map((id) => `video:progress:${id}`);
            const rawValues = await redis.mget(...keys);
            rawValues.forEach((raw, idx) => {
                if (!raw) return;
                try {
                    const parsed = JSON.parse(raw);
                    const videoId = uniqueIds[idx];
                    statusMap.set(videoId, {
                        videoId,
                        status: parsed.status,
                        percent: parsed.percent ?? 0,
                        updatedAt: parsed.updatedAt ?? null
                    });
                } catch {
                    // Ignore malformed Redis entry and fall back to MongoDB
                }
            });
        } catch {
            // Fall back to MongoDB if Redis is unavailable
        }
    }

    const statuses = uniqueIds
        .map((id) => statusMap.get(id))
        .filter(Boolean);

    return { statuses };
}

export async function issueClearKeyLicense(videoId, requestedKids) {
    const video = await VideoModel.findOne({ videoId })
        .select('videoId status drm.enabled +drm.keyId +drm.key')
        .lean();

    if (!video) {
        throw new ApiError(404, 'Video not found.');
    }

    if (video.status !== STATUS.PROCESSED || !video.drm?.enabled) {
        throw new ApiError(409, 'DRM license is not available for this video.');
    }

    const license = buildClearKeyLicenseResponse(
        requestedKids,
        video.drm.keyId,
        video.drm.key
    );

    if (!license) {
        throw new ApiError(403, 'Requested key ID does not match this video.');
    }

    return license;
}

export default {
    createBatchPresignedUploads,
    failUpload,
    listVideos,
    getVideoById,
    getBatchVideoStatuses,
    issueClearKeyLicense
};
