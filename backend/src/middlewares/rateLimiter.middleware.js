import ApiError from '../utils/ApiError.js';
import { CONSTANTS } from '../config/constants.js';

/**
 * Lightweight in-memory fixed-window rate limiter to protect presigned URL signing.
 */
export function createPresignRateLimiter({
    windowMs = CONSTANTS.RATE_LIMIT.WINDOW_MS,
    max = CONSTANTS.RATE_LIMIT.MAX_PRESIGN_REQUESTS
} = {}) {
    const buckets = new Map();

    return (req, res, next) => {
        if (process.env.NODE_ENV === 'test') {
            return next();
        }

        const key = req.ip || 'unknown';
        const now = Date.now();
        const entry = buckets.get(key);

        if (!entry || now >= entry.resetAt) {
            buckets.set(key, { count: 1, resetAt: now + windowMs });
            return next();
        }

        entry.count += 1;
        if (entry.count > max) {
            const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
            res.set('Retry-After', String(retryAfterSec));
            return next(new ApiError(429, `Too many upload requests. Please try again in ${retryAfterSec}s.`));
        }

        return next();
    };
}

export default createPresignRateLimiter;
