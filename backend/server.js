import './src/config/validateSetup.js';
import http from 'node:http';
import mongoose from 'mongoose';
import app from './src/app.js';
import dbConnection from './src/db/connection.js';
import { logger } from './src/lib/logger.js';

const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

await dbConnection();

const server = http.createServer(app);

server.listen(PORT, () => {
    logger.info({ port: PORT, environment: NODE_ENV }, `HTTP server running on port ${PORT} [${NODE_ENV}]`);
});

const shutdown = async () => {
    logger.info('Shutting down HTTP server...');
    server.close(async () => {
        await mongoose.connection.close();
        process.exit(0);
    });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
