import express from 'express';
import apiV1Routes from './api/v1/index.js';

const router = express.Router();

router.use('/api/v1', apiV1Routes);

export default router;
