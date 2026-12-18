import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import httpLogger from './middlewares/httpLogger.middleware.js';
import errorHandler from './middlewares/errorHandler.middleware.js';
import routes from './routes/index.js';
import ApiError from './utils/ApiError.js';

const app = express();

const allowedOrigins = [
    process.env.CLIENT_URL_DEV || 'http://localhost:5173',
    process.env.CLIENT_URL_PROD
].filter(Boolean);

app.use(helmet());
app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }
            return callback(new ApiError(403, 'Origin not allowed by CORS policy.'));
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: true
    })
);
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: true, limit: '16kb' }));
app.use(httpLogger);

app.get(['/', '/api/health'], (req, res) => {
    return res.status(200).json({ status: 'OK' });
});

app.use(routes);

app.use((req, res, next) => {
    next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
});

app.use(errorHandler);

export default app;
