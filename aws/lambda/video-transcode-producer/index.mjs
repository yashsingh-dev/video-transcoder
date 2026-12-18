import crypto from 'node:crypto';
import Redis from 'ioredis';
import { MongoClient } from 'mongodb';
import { ECSClient, ListTasksCommand, RunTaskCommand } from '@aws-sdk/client-ecs';

const QUEUE_KEY = 'video:transcode:queue';
const LAUNCH_MUTEX_KEY = 'video:transcode:launch_mutex';
const MAX_CONCURRENCY = Number(process.env.MAX_CONCURRENCY || 5);
const STALE_UNQUEUED_MS = 2 * 60 * 1000; // 2 minutes grace period before sweeper re-queues

const ecs = new ECSClient({ region: process.env.AWS_REGION || 'ap-south-1' });

const RELEASE_LOCK_LUA = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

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

async function getActiveTaskCount() {
  const cluster = process.env.ECS_CLUSTER;
  const family = process.env.ECS_TASK_FAMILY;

  // ListTasks with desiredStatus=RUNNING includes PROVISIONING, PENDING, and RUNNING tasks
  const res = await ecs.send(
    new ListTasksCommand({
      cluster,
      family,
      desiredStatus: 'RUNNING',
    })
  );
  return res.taskArns?.length || 0;
}

async function acquireMutex(redisClient, ownerToken, ttlSeconds = 15, maxAttempts = 50) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const acquired = await redisClient.set(LAUNCH_MUTEX_KEY, ownerToken, 'EX', ttlSeconds, 'NX');
    if (acquired === 'OK') {
      return 'acquired';
    }
    const jitterMs = 150 + Math.floor(Math.random() * 100);
    await new Promise((resolve) => setTimeout(resolve, jitterMs));

    if ((await getActiveTaskCount()) >= MAX_CONCURRENCY) {
      return 'capacity_full';
    }
  }
  return 'timeout';
}

async function launchEcsTasks(redisClient, desiredCount = 1) {
  if (!process.env.ECS_CLUSTER || !process.env.ECS_TASK_DEFINITION) {
    return { launched: 0, reason: 'ecs_not_configured' };
  }

  // Fast-path: exit immediately if 5 containers are already running (0 Redis mutex calls)
  const initialActive = await getActiveTaskCount();
  if (initialActive >= MAX_CONCURRENCY) {
    console.log(`Concurrency limit already reached (${initialActive}/${MAX_CONCURRENCY} active). Skipping mutex.`);
    return { launched: 0, activeTasks: initialActive };
  }

  const ownerToken = crypto.randomUUID();
  const lockStatus = await acquireMutex(redisClient, ownerToken);

  if (lockStatus !== 'acquired') {
    console.log(`Stopped waiting for launch mutex (${lockStatus}). Jobs stay queued in Redis.`);
    return { launched: 0, reason: lockStatus };
  }

  try {
    const activeTasks = await getActiveTaskCount();
    const availableSlots = MAX_CONCURRENCY - activeTasks;
    if (availableSlots <= 0) {
      console.log(`Concurrency limit reached (${activeTasks}/${MAX_CONCURRENCY} active). Jobs stay queued in Redis.`);
      return { launched: 0, activeTasks };
    }

    const tasksToLaunch = Math.min(desiredCount, availableSlots);
    const subnets = (process.env.ECS_SUBNETS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const securityGroups = (process.env.ECS_SECURITY_GROUPS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const runRes = await ecs.send(
      new RunTaskCommand({
        cluster: process.env.ECS_CLUSTER,
        taskDefinition: process.env.ECS_TASK_DEFINITION,
        launchType: 'FARGATE',
        count: tasksToLaunch,
        networkConfiguration: {
          awsvpcConfiguration: {
            subnets,
            securityGroups,
            assignPublicIp: 'ENABLED',
          },
        },
      })
    );

    const taskArns = (runRes.tasks || []).map((t) => t.taskArn);
    console.log(`Launched ${taskArns.length} ECS Fargate worker task(s):`, taskArns);
    return { launched: taskArns.length, taskArns, activeTasks: activeTasks + taskArns.length };
  } finally {
    await redisClient.eval(RELEASE_LOCK_LUA, 1, LAUNCH_MUTEX_KEY, ownerToken);
  }
}

async function handleScheduledSweep() {
  const videos = await getVideosCollection();
  const redisClient = getRedis();

  // 1. Re-queue any 'uploaded' videos that missed Redis (e.g. during a Redis outage)
  const staleCutoff = new Date(Date.now() - STALE_UNQUEUED_MS);
  const missedVideos = await videos
    .find({
      status: 'uploaded',
      queuedInRedis: false,
      uploadedAt: { $lt: staleCutoff },
    })
    .limit(20)
    .toArray();

  let requeuedCount = 0;
  for (const doc of missedVideos) {
    const bucket = doc.s3Bucket || process.env.AWS_S3_BUCKET_NAME;
    if (!bucket || !doc.s3Key) continue;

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

  // 2. Ensure ECS workers are running if jobs are waiting in Redis
  const queueLength = await redisClient.llen(QUEUE_KEY);
  let ecsResult = { launched: 0, queueLength };

  if (queueLength > 0) {
    ecsResult = await launchEcsTasks(redisClient, queueLength);
  }

  console.log('Scheduled sweep completed:', { requeuedCount, queueLength, ecs: ecsResult });
  return {
    statusCode: 200,
    body: JSON.stringify({ sweep: true, requeuedCount, queueLength, ecs: ecsResult }),
  };
}

export const handler = async (event) => {
  // Handle periodic EventBridge Scheduler sweep
  if (event?.source === 'video-transcoder.scheduler') {
    return handleScheduledSweep();
  }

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

  // 2. Push job to custom Redis FIFO queue
  const redisClient = getRedis();
  const job = {
    videoId,
    bucket,
    s3Key,
    size,
    attempts: 0,
    createdAt: new Date().toISOString(),
  };
  await redisClient.lpush(QUEUE_KEY, JSON.stringify(job));
  await videos.updateOne(
    { videoId, status: 'uploaded' },
    { $set: { queuedInRedis: true, updatedAt: new Date() } }
  );
  console.log('Queued transcode job:', job);

  // 3. Spin up an ECS Fargate worker if fewer than MAX_CONCURRENCY (5) are running
  const ecsResult = await launchEcsTasks(redisClient);

  return {
    statusCode: 200,
    body: JSON.stringify({ queued: true, videoId, ecs: ecsResult }),
  };
};
