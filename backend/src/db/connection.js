import mongoose from 'mongoose';
import { logger } from '../lib/logger.js';

const MONGO_OPTIONS = {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 7000,
    socketTimeoutMS: 45000,
    autoIndex: process.env.NODE_ENV !== 'production'
};

export async function dbConnection() {
    try {
        const mongo = await mongoose.connect(process.env.MONGO_URI, MONGO_OPTIONS);
        logger.info({ host: mongo.connection.host }, 'MongoDB connection established successfully');
    } catch (error) {
        logger.fatal({ err: error.message }, 'Failed to establish MongoDB connection. Terminating process');
        process.exit(1);
    }
}

export default dbConnection;
