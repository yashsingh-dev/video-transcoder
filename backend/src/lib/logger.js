import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

export const logger = pino({
    level: isTest ? 'silent' : (process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug')),
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            '*.secret',
            '*.accessKeyId',
            '*.secretAccessKey',
            'uploadUrl'
        ],
        censor: '[REDACTED]'
    },
    transport: !isProduction && !isTest
        ? {
            target: 'pino-pretty',
            options: {
                colorize: true,
                translateTime: 'SYS:standard',
                ignore: 'pid,hostname'
            }
        }
        : undefined
});
