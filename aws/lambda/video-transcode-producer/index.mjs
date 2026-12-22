/**
 * video-transcode-producer
 * Trigger: S3 Object Created EventBridge Rule (raw-videos/ prefix)
 *
 * Required Environment Variables:
 * - REDIS_URL   : Upstash/Redis TLS connection string (e.g. rediss://default:<pass>@<host>:6379)
 * - MONGO_URI   : MongoDB connection string (e.g. mongodb+srv://<user>:<pass>@<cluster>/<db>)
 */

import Redis from 'ioredis';
import { MongoClient } from 'mongodb';

const QUEUE_KEY = 'video:transcode:queue';

let redis;
function getRedis() {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: false,
    });
  }
  return redis;
}

let mongoClient;
async function getVideosCollection() {
  if (!mongoClient) {
    mongoClient = new MongoClient(process.env.MONGO_URI);
    await mongoClient.connect();
  }
  return mongoClient.db().collection('videos');
}

export const handler = async (event) => {
  const bucket = event?.detail?.bucket?.name;
  const s3Key = event?.detail?.object?.key;
  const size = event?.detail?.object?.size;

  if (!bucket || !s3Key) {
    console.warn('Ignoring non-S3 event:', JSON.stringify(event));
    return { statusCode: 400, body: 'Invalid S3 event' };
  }

  const fileName = s3Key.split('/').pop() || '';
  const videoId = fileName.replace(/\.[^/.]+$/, '');

  // 1. Idempotent MongoDB transition: uploading -> uploaded
  // queuedInRedis starts as false so the sweeper can recover if Redis push fails.
  const videos = await getVideosCollection();
  const dbResult = await videos.updateOne(
    { videoId, status: 'uploading' },
    {
      $set: {
        status: 'uploaded',
        s3Bucket: bucket,
        queuedInRedis: false,
        uploadedAt: new Date(),
        failureReason: null,
        updatedAt: new Date(),
      },
    }
  );

  if (dbResult.modifiedCount === 0) {
    console.log(`Skipping duplicate or non-uploading event for videoId=${videoId}`);
    return { statusCode: 200, body: JSON.stringify({ skipped: true, videoId }) };
  }

  // // TEMP TEST: Simulate Redis being down (leaves status='uploaded' & queuedInRedis=false)
  // console.warn(`Simulated Redis outage for videoId=${videoId}`);
  // return { statusCode: 503, body: JSON.stringify({ simulatedRedisDown: true, videoId }) };

  // 2. Push job to Redis FIFO queue
  const job = {
    videoId,
    bucket,
    s3Key,
    size,
    attempts: 0,
    createdAt: new Date().toISOString(),
  };

  await getRedis().lpush(QUEUE_KEY, JSON.stringify(job));

  // 3. Mark as queued in MongoDB
  await videos.updateOne(
    { videoId, status: 'uploaded' },
    { $set: { queuedInRedis: true, updatedAt: new Date() } }
  );

  console.log('Queued transcode job:', job);
  return {
    statusCode: 200,
    body: JSON.stringify({ queued: true, videoId }),
  };
};
