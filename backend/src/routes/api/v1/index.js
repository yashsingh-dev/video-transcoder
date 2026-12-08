import express from 'express';
import videoRoutes from './video.route.js';

const router = express.Router();

router.use('/videos', videoRoutes);

export default router;
