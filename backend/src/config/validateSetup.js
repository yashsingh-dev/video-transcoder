import { logger } from '../lib/logger.js';

const REQUIRED_KEYS = [
    'MONGO_URI',
    'AWS_REGION',
    'AWS_S3_BUCKET_NAME',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY'
];

const OPTIONAL_KEYS = [
    { key: 'NODE_ENV', default: 'development' },
    { key: 'PORT', default: '3000' },
    { key: 'CLIENT_URL_DEV', default: 'http://localhost:5173' },
    { key: 'CLOUDFRONT_URL', default: '' },
    { key: 'CLOUDFRONT_KEY_PAIR_ID', default: '' },
    { key: 'CLOUDFRONT_PRIVATE_KEY', default: '' },
    { key: 'COOKIE_DOMAIN', default: '' }
];

export function validateSetup() {
    if (process.env.NODE_ENV === 'test') {
        return;
    }

    const missing = REQUIRED_KEYS.filter((key) => !process.env[key]?.trim());
    if (missing.length > 0) {
        logger.fatal({ missing }, `Missing required environment variables: ${missing.join(', ')}`);
        process.exit(1);
    }

    for (const { key, default: fallback } of OPTIONAL_KEYS) {
        if (!process.env[key]) {
            process.env[key] = fallback;
            logger.warn({ key, default: fallback }, `Optional env var ${key} not set; using default`);
        }
    }
}

validateSetup();
