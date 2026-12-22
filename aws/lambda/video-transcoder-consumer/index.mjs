/**
 * video-transcoder-consumer
 * Trigger: EventBridge Schedule (e.g. rate(5 minutes) or rate(1 minute))
 *
 * Required Environment Variables:
 * - REDIS_URL            : Upstash/Redis TLS connection string (e.g. rediss://default:<pass>@<host>:6379)
 * - ECS_CLUSTER          : ECS cluster name (e.g. video-transcoder-cluster)
 * - ECS_TASK_DEFINITION  : ECS task definition family:revision (e.g. video-transcoder-worker:1)
 * - ECS_TASK_FAMILY      : ECS task definition family name (e.g. video-transcoder-worker)
 * - ECS_SUBNETS          : Comma-separated default VPC subnet IDs (e.g. subnet-xxx,subnet-yyy)
 * - ECS_SECURITY_GROUPS  : Comma-separated security group IDs (e.g. sg-xxx)
 *
 * Optional Environment Variables:
 * - MAX_CONCURRENCY      : Max concurrent ECS Fargate worker tasks (default: 5)
 */

import Redis from 'ioredis';
import { ECSClient, ListTasksCommand, RunTaskCommand } from '@aws-sdk/client-ecs';

const QUEUE_KEY = 'video:transcode:queue';
const MAX_CONCURRENCY = Number(process.env.MAX_CONCURRENCY || 5);

const ecs = new ECSClient({ region: 'ap-south-1' });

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

async function getActiveTaskCount() {
  // ListTasks with desiredStatus=RUNNING includes PROVISIONING, PENDING, and RUNNING tasks
  const res = await ecs.send(
    new ListTasksCommand({
      cluster: process.env.ECS_CLUSTER,
      family: process.env.ECS_TASK_FAMILY,
      desiredStatus: 'RUNNING',
    })
  );
  return res.taskArns?.length || 0;
}

export const handler = async () => {
  if (!process.env.ECS_CLUSTER || !process.env.ECS_TASK_DEFINITION) {
    console.error('Missing required ECS_CLUSTER or ECS_TASK_DEFINITION env vars.');
    return { statusCode: 500, body: JSON.stringify({ error: 'ecs_not_configured' }) };
  }

  // 1. Check if there are any waiting jobs in Redis
  const queueLength = await getRedis().llen(QUEUE_KEY);
  if (queueLength === 0) {
    console.log('Queue is empty. No ECS tasks needed.');
    return { statusCode: 200, body: JSON.stringify({ launched: 0, queueLength: 0 }) };
  }

  // 2. Check active ECS Fargate tasks (single scheduled invocation, no mutex needed)
  const activeTasks = await getActiveTaskCount();
  const availableSlots = MAX_CONCURRENCY - activeTasks;

  if (availableSlots <= 0) {
    console.log(
      `Concurrency limit reached (${activeTasks}/${MAX_CONCURRENCY} active, ${queueLength} queued).`
    );
    return {
      statusCode: 200,
      body: JSON.stringify({ launched: 0, queueLength, activeTasks }),
    };
  }

  // 3. Batch-launch only what is needed, capped at availableSlots
  const tasksToLaunch = Math.min(queueLength, availableSlots);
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
  console.log(
    `Launched ${taskArns.length} ECS Fargate task(s) (active: ${activeTasks} -> ${activeTasks + taskArns.length}/${MAX_CONCURRENCY}, queue: ${queueLength}):`,
    taskArns
  );

  return {
    statusCode: 200,
    body: JSON.stringify({
      launched: taskArns.length,
      taskArns,
      queueLength,
      activeTasks: activeTasks + taskArns.length,
    }),
  };
};
