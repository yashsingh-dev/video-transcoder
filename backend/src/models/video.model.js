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
            default: CONSTANTS.VIDEO.STATUS.UPLOADING,
            index: true
        },
        failureReason: {
            type: String,
            default: null
        },
        masterPlaylistKey: {
            type: String,
            default: null
        },
        thumbnailKey: {
            type: String,
            default: null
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

videoSchema.index(
    { createdAt: 1 },
    {
        expireAfterSeconds: 7 * 24 * 60 * 60, // 7 days
        partialFilterExpression: { status: CONSTANTS.VIDEO.STATUS.UPLOADING }
    }
);

const VideoModel = mongoose.models.Video || mongoose.model('Video', videoSchema);

export default VideoModel;
