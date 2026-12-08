// Keep MAX_VIDEO_SIZE_BYTES, MIN_VIDEO_SIZE_BYTES, ALLOWED_VIDEO_FORMATS,
// VIDEO_STATUS, and VIDEO_ID synced with frontend/src/config/constants.js.

export const CONSTANTS = {
    VIDEO: {
        MIN_SIZE_BYTES: 1024, // 1 KB minimum to reject empty/corrupt files
        MAX_SIZE_BYTES: 500 * 1024 * 1024, // 500 MB max per single upload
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
            PREFIX: 'vid',
            RANDOM_HEX_LENGTH: 24, // 12 random bytes encoded as hex
            CHECKSUM_LENGTH: 8,    // 8 hex chars from SHA-256 integrity tag
            MAX_AGE_MS: 24 * 60 * 60 * 1000, // Reject IDs older than 24 hours
            MAX_FUTURE_SKEW_MS: 5 * 60 * 1000 // Allow up to 5 minutes client clock skew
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
