import Redis from 'ioredis';
import { logger } from '../lib/logger.js';

let redisClient = null;

export function getRedisClient() {
    if (process.env.NODE_ENV === 'test' || !process.env.REDIS_URL) {
        return null;
    }

    if (!redisClient) {
        redisClient = new Redis(process.env.REDIS_URL, {
            maxRetriesPerRequest: 2,
            enableReadyCheck: false,
            lazyConnect: true
        });
        redisClient.on('error', (err) => {
            logger.warn({ err: err.message }, 'Redis client error');
        });
    }

    return redisClient;
}

export default getRedisClient;
