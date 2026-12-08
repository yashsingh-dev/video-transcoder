import response from '../utils/response.utils.js';
import { logger } from '../lib/logger.js';

const errorHandler = (err, req, res, next) => {
    let statusCode = err.statusCode || 500;
    let message = err.message || 'An unexpected error occurred. Please try again later.';

    if (err.code === 11000) {
        statusCode = 409;
        const field = Object.keys(err.keyValue || {})[0] || 'resource';
        message = `A record with this ${field} already exists.`;
    } else if (err.name === 'CastError') {
        statusCode = 400;
        message = `Invalid format for '${err.path}'.`;
    } else if (err.name === 'ValidationError') {
        statusCode = 400;
        const firstError = Object.values(err.errors || {})[0];
        message = firstError?.message || 'Invalid input data.';
    } else if (err.name === 'ZodError') {
        statusCode = 400;
        message = err.issues?.[0]?.message || 'Validation failed.';
    } else if (err.type === 'entity.too.large') {
        statusCode = 413;
        message = 'Request payload is too large.';
    }

    const logContext = {
        statusCode,
        errName: err.name,
        errCode: err.code || undefined,
        ...(statusCode >= 500 ? { stack: err.stack } : {})
    };

    const activeLogger = req?.log || logger;

    if (statusCode >= 500) {
        activeLogger.error(logContext, `Internal server error: ${message}`);
    } else {
        activeLogger.warn(logContext, `Client request failed (${statusCode}): ${message}`);
    }

    return response(res, statusCode, message);
};

export default errorHandler;
