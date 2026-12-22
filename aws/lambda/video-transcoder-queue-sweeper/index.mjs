/**
 * video-transcoder-queue-sweeper
 * Trigger: EventBridge Schedule (e.g. rate(5 minutes) or rate(10 minutes))
 *
 * Required Environment Variables:
 * - REDIS_URL           : Upstash/Redis TLS connection string (e.g. rediss://default:<pass>@<host>:6379)
 * - MONGO_URI           : MongoDB connection string (e.g. mongodb+srv://<user>:<pass>@<cluster>/<db>)
 *
 * Optional Environment Variables:
 * - AWS_S3_BUCKET_NAME  : Fallback S3 bucket name if a document is missing s3Bucket
 * - STALE_UNQUEUED_MS   : Grace period in ms before re-queueing missed docs (default: 120000 / 2 min)
 * - SWEEP_BATCH_LIMIT   : Max missed documents to re-queue per run (default: 20)
 */

import Redis from 'ioredis';
import { MongoClient } from 'mongodb';

const QUEUE_KEY = 'video:transcode:queue';
const STALE_UNQUEUED_MS = Number(process.env.STALE_UNQUEUED_MS || 2 * 60 * 1000); // 2 minutes grace period
const BATCH_LIMIT = Number(process.env.SWEEP_BATCH_LIMIT || 20);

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

export const handler = async () => {
  const videos = await getVideosCollection();
  const staleCutoff = new Date(Date.now() - STALE_UNQUEUED_MS);

  // Find uploaded videos that missed Redis (e.g., during a Redis outage)
  const missedVideos = await videos
    .find({
      status: 'uploaded',
      queuedInRedis: false,
      uploadedAt: { $lt: staleCutoff },
    })
    .limit(BATCH_LIMIT)
    .toArray();

  if (missedVideos.length === 0) {
    console.log('Sweep complete: no missed videos found.');
    return { statusCode: 200, body: JSON.stringify({ requeuedCount: 0 }) };
  }

  const redisClient = getRedis();
  let requeuedCount = 0;

  for (const doc of missedVideos) {
    const bucket = doc.s3Bucket || process.env.AWS_S3_BUCKET_NAME;
    if (!bucket || !doc.s3Key) {
      console.warn(`Skipping videoId=${doc.videoId}: missing bucket or s3Key.`);
      continue;
    }

    const job = {
      videoId: doc.videoId,
      bucket,
      s3Key: doc.s3Key,
      size: doc.fileSize,
      attempts: 0,
      createdAt: new Date().toISOString(),
    };

    await redisClient.lpush(QUEUE_KEY, JSON.stringify(job));
    await videos.updateOne(
      { videoId: doc.videoId, status: 'uploaded' },
      { $set: { queuedInRedis: true, updatedAt: new Date() } }
    );
    requeuedCount += 1;
  }

  console.log(`Sweep complete: requeued ${requeuedCount} missed video(s).`);
  return {
    statusCode: 200,
    body: JSON.stringify({ requeuedCount }),
  };
};
