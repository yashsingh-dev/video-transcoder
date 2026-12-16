// Keep MIN_SIZE_BYTES, MAX_SIZE_BYTES, MAX_BATCH_FILES, ALLOWED_FORMATS,
// STATUS, and ID synced with frontend/src/config/constants.js.

export const CONSTANTS = {
    VIDEO: {
        MIN_SIZE_BYTES: 1024, // 1 KB minimum to reject empty/corrupt files
        MAX_SIZE_BYTES: 500 * 1024 * 1024, // 500 MB max per single video
        MAX_BATCH_FILES: 10, // Maximum number of videos allowed in one batch upload
        ALLOWED_FORMATS: {
            'video/mp4': { extension: 'mp4', label: 'MP4' },
            'video/quicktime': { extension: 'mov', label: 'MOV' },
            'video/webm': { extension: 'webm', label: 'WebM' },
            'video/x-matroska': { extension: 'mkv', label: 'MKV' }
        },
        STATUS: {
            UPLOADING: 'uploading',
            UPLOADED: 'uploaded',
            PROCESSING: 'processing',
            PROCESSED: 'processed',
            FAILED: 'failed'
        },
        ID: {
            MIN_LENGTH: 16,
            MAX_LENGTH: 128,
            DEFAULT_BYTES: 24 // 48-char hex string when backend generates an ID
        }
    },
    S3: {
        RAW_PREFIX: 'raw-videos',
        PRESIGNED_EXPIRES_IN: 300 // 5 minutes
    },
    RATE_LIMIT: {
        WINDOW_MS: 15 * 60 * 1000,
        MAX_PRESIGN_REQUESTS: 30
    }
};
