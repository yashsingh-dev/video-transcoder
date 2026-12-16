import crypto from 'node:crypto';
import pinoHttp from 'pino-http';
import { logger } from '../lib/logger.js';

const pinoMiddleware = pinoHttp({
    logger,
    genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID(),
    autoLogging: {
        ignore: (req) => req.method === 'OPTIONS' || req.url === '/api/health' || req.url === '/'
    },
    customReceivedMessage: (req) => `--> ${req.method} ${req.originalUrl || req.url}`,
    customReceivedObject: (req) => {
        const body = req.body;
        return body && Object.keys(body).length > 0 ? { reqBody: body } : {};
    },
    customSuccessMessage: (req, res, responseTime) =>
        `<-- ${req.method} ${req.originalUrl || req.url} ${res.statusCode} (${responseTime}ms)`,
    customSuccessObject: (req, res, loggableObject) => ({
        ...loggableObject,
        ...(res.locals._logBody !== undefined ? { resBody: res.locals._logBody } : {})
    }),
    customErrorMessage: (req, res, err) =>
        `<-- ${req.method} ${req.originalUrl || req.url} ${res.statusCode}: ${err.message}`,
    customErrorObject: (req, res, err, loggableObject) => ({
        ...loggableObject,
        ...(res.locals._logBody !== undefined ? { resBody: res.locals._logBody } : {})
    }),
    customLogLevel: (req, res, err) => {
        if (res.statusCode >= 500 || err) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
    }
});

export function httpLogger(req, res, next) {
    const originalJson = res.json.bind(res);
    res.json = (body) => {
        res.locals._logBody = body;
        return originalJson(body);
    };

    return pinoMiddleware(req, res, next);
}

export default httpLogger;
