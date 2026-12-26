import mongoose from 'mongoose';
import { CONSTANTS } from '../config/constants.js';

const videoSchema = new mongoose.Schema(
    {
        videoId: {
            type: String,
            required: true,
            unique: true,
            index: true,
            trim: true
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 120
        },
        description: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ''
        },
        originalFileName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 255
        },
        mimeType: {
            type: String,
            required: true,
            enum: Object.keys(CONSTANTS.VIDEO.ALLOWED_FORMATS)
        },
        fileSize: {
            type: Number,
            required: true,
            min: CONSTANTS.VIDEO.MIN_SIZE_BYTES,
            max: CONSTANTS.VIDEO.MAX_SIZE_BYTES
        },
        s3Bucket: {
            type: String,
            default: null
        },
        s3Key: {
            type: String,
            required: true,
            unique: true
        },
        queuedInRedis: {
            type: Boolean,
            default: false
        },
        workerTaskId: {
            type: String,
            default: null
        },
        status: {
            type: String,
            enum: Object.values(CONSTANTS.VIDEO.STATUS),
            default: CONSTANTS.VIDEO.STATUS.UPLOADING
        },
        failureReason: {
            type: String,
            default: null
        },
        masterPlaylistKey: {
            type: String,
            default: null
        },
        dashManifestKey: {
            type: String,
            default: null
        },
        thumbnailKey: {
            type: String,
            default: null
        },
        drm: {
            enabled: {
                type: Boolean,
                default: false
            },
            scheme: {
                type: String,
                default: null
            },
            system: {
                type: String,
                default: null
            },
            keyId: {
                type: String,
                default: null,
                select: false
            },
            key: {
                type: String,
                default: null,
                select: false
            }
        },
        resolutions: {
            type: [String],
            default: []
        },
        durationSeconds: {
            type: Number,
            default: null
        },
        uploadedAt: {
            type: Date,
            default: null
        },
        processingStartedAt: {
            type: Date,
            default: null
        },
        processedAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

// 1. Default library listing: VideoModel.find({}).sort({ createdAt: -1 })
videoSchema.index({ createdAt: -1 });

// 2. Filtered listing + statusCounts aggregation: find({ status }).sort({ createdAt: -1 })
videoSchema.index({ status: 1, createdAt: -1 });

// 3. Queue sweeper: tiny partial index covering only unqueued 'uploaded' videos
videoSchema.index(
    { uploadedAt: 1 },
    {
        partialFilterExpression: {
            status: CONSTANTS.VIDEO.STATUS.UPLOADED,
            queuedInRedis: false
        }
    }
);

// 4. Auto-expire abandoned 'uploading' documents after 7 days
videoSchema.index(
    { createdAt: 1 },
    {
        expireAfterSeconds: 7 * 24 * 60 * 60, // 7 days
        partialFilterExpression: { status: CONSTANTS.VIDEO.STATUS.UPLOADING }
    }
);

const VideoModel = mongoose.models.Video || mongoose.model('Video', videoSchema);

export default VideoModel;
