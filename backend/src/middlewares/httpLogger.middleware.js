import crypto from 'node:crypto';
import pinoHttp from 'pino-http';
import { logger } from '../lib/logger.js';

export const httpLogger = pinoHttp({
    logger,
    genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID(),
    autoLogging: {
        ignore: (req) => req.method === 'OPTIONS' || req.url === '/api/health' || req.url === '/'
    },
    customReceivedMessage: (req) => `--> ${req.method} ${req.originalUrl || req.url}`,
    customSuccessMessage: (req, res, responseTime) =>
        `<-- ${req.method} ${req.originalUrl || req.url} ${res.statusCode} (${responseTime}ms)`,
    customErrorMessage: (req, res, err) =>
        `<-- ${req.method} ${req.originalUrl || req.url} ${res.statusCode}: ${err.message}`,
    customLogLevel: (req, res, err) => {
        if (res.statusCode >= 500 || err) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
    }
});

export default httpLogger;
