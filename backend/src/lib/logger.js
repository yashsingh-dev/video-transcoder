import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

export const logger = pino({
    level: isTest ? 'silent' : (process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug')),
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            '*.password',
            '*.confirmPassword',
            '*.token',
            '*.accessToken',
            '*.refreshToken',
            '*.secret',
            '*.secretKey',
            '*.accessKeyId',
            '*.secretAccessKey',
            '*.uploadUrl',
            'reqBody.password',
            'reqBody.confirmPassword',
            'reqBody.token',
            'reqBody.secret',
            'resBody.token',
            'resBody.accessToken',
            'resBody.refreshToken',
            'resBody.payload.uploadUrl',
            'resBody.payload.token'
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
