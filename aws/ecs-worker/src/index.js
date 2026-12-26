import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import Redis from 'ioredis';
import { MongoClient } from 'mongodb';
import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import {
  buildMp4FfmpegArgs,
  buildShakaPackagerArgs,
  buildThumbnailArgs,
  generateClearKeyPair,
  parseProbeMetadata,
  selectDownwardLadder,
} from './transcodePlan.js';

const QUEUE_KEY = 'video:transcode:queue';
const PROCESSING_KEY = 'video:transcode:processing';
const MAX_ATTEMPTS = Number(process.env.MAX_ATTEMPTS || 3);
const TRANSCODE_TIMEOUT_MS = Number(process.env.TRANSCODE_TIMEOUT_MS || 30 * 60 * 1000);
const WORK_ROOT = '/tmp/transcode';

const s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });
const redis = new Redis(process.env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: false,
});
const mongoClient = new MongoClient(process.env.MONGO_URI);

let cachedTaskId = null;
async function getEcsTaskId() {
  if (cachedTaskId) return cachedTaskId;

  // AWS ECS Fargate automatically injects ECS_CONTAINER_METADATA_URI_V4 into every running container.
  const metaUri = process.env.ECS_CONTAINER_METADATA_URI_V4;
  if (!metaUri) return 'local';
  
  try {
    const res = await fetch(`${metaUri}/task`);
    const data = await res.json();
    cachedTaskId = data?.TaskARN?.split('/').pop() || 'unknown';
  } catch {
    cachedTaskId = 'unknown';
  }
  return cachedTaskId;
}

function runCommand(bin, args, timeoutMs, onStdoutLine) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let lineBuffer = '';

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`${bin} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (onStdoutLine) {
        lineBuffer += text;
        const lines = lineBuffer.split('\n');
        lineBuffer = lines.pop() || '';
        for (const line of lines) {
          onStdoutLine(line.trim());
        }
      } else {
        stdout += text;
      }
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${bin} exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

async function setVideoProgress(videoId, status, percent) {
  const payload = JSON.stringify({
    videoId,
    status,
    percent,
    updatedAt: new Date().toISOString(),
  });
  await redis.set(`video:progress:${videoId}`, payload, 'EX', 3600);
}

async function downloadFromS3(bucket, key, destPath) {
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  await pipeline(res.Body, createWriteStream(destPath));
}

async function collectFiles(dir, prefix) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const key = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath, key)));
    } else {
      files.push({ fullPath, key, name: entry.name });
    }
  }
  return files;
}

async function uploadDirectoryToS3(localDir, outputBucket, s3Prefix, concurrency = 12) {
  const allFiles = await collectFiles(localDir, s3Prefix);
  const isManifestFile = (name) => name.endsWith('.m3u8') || name.endsWith('.mpd');
  // Upload segments/init.mp4/thumbnail before .m3u8/.mpd manifests so players never reference missing files
  allFiles.sort((a, b) => Number(isManifestFile(a.name)) - Number(isManifestFile(b.name)));

  let index = 0;
  async function worker() {
    while (index < allFiles.length) {
      const file = allFiles[index++];
      const isPlaylist = file.name.endsWith('.m3u8');
      const isDashManifest = file.name.endsWith('.mpd');
      const isManifest = isPlaylist || isDashManifest;
      const isJpeg = file.name.endsWith('.jpg') || file.name.endsWith('.jpeg');
      const contentType = isPlaylist
        ? 'application/vnd.apple.mpegurl'
        : isDashManifest
          ? 'application/dash+xml'
          : file.name.endsWith('.m4s')
            ? 'video/iso.segment'
            : file.name.endsWith('.mp4')
              ? 'video/mp4'
              : file.name.endsWith('.ts')
                ? 'video/mp2t'
                : isJpeg
                  ? 'image/jpeg'
                  : 'application/octet-stream';

      await s3.send(
        new PutObjectCommand({
          Bucket: outputBucket,
          Key: file.key,
          Body: createReadStream(file.fullPath),
          ContentType: contentType,
          CacheControl: isManifest ? 'public, max-age=60' : 'public, max-age=31536000, immutable',
        })
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, allFiles.length) }, worker));
}

async function processJob(rawJob, videos) {
  const job = JSON.parse(rawJob);
  const { videoId, bucket, s3Key } = job;
  const workDir = path.join(WORK_ROOT, videoId);
  const ext = path.extname(s3Key) || '.mp4';
  const inputPath = path.join(workDir, `input${ext}`);
  const intermediateDir = path.join(workDir, 'mp4');
  const outputDir = path.join(workDir, 'hls');

  const workerTaskId = await getEcsTaskId();

  // Claim job atomically in MongoDB (idempotent guard against duplicate processing)
  const claimed = await videos.findOneAndUpdate(
    { videoId, status: 'uploaded' },
    {
      $set: {
        status: 'processing',
        workerTaskId,
        processingStartedAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    console.log(`Skipping videoId=${videoId}: not in 'uploaded' state.`);
    return;
  }

  try {
    await fs.mkdir(intermediateDir, { recursive: true });
    await fs.mkdir(outputDir, { recursive: true });

    console.log(`[${videoId}] Downloading s3://${bucket}/${s3Key}...`);
    await downloadFromS3(bucket, s3Key, inputPath);

    console.log(`[${videoId}] Probing stream metadata with ffprobe...`);
    const { stdout: probeOut } = await runCommand(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_streams', '-show_format', inputPath],
      30_000
    );
    const meta = parseProbeMetadata(JSON.parse(probeOut));
    const ladder = selectDownwardLadder(meta.shortSide);

    for (const rung of ladder) {
      await fs.mkdir(path.join(outputDir, rung.label), { recursive: true });
    }
    if (meta.hasAudio) {
      await fs.mkdir(path.join(outputDir, 'audio'), { recursive: true });
    }

    console.log(
      `[${videoId}] Transcoding (${meta.width}x${meta.height}, ${meta.durationSeconds}s) -> [${ladder.map((r) => r.label).join(', ')}]`
    );
    await setVideoProgress(videoId, 'processing', 0);

    let lastSentAt = 0;
    let lastPercent = 0;
    const ffmpegArgs = buildMp4FfmpegArgs({
      inputPath,
      intermediateDir,
      ladder,
      hasAudio: meta.hasAudio,
      isPortrait: meta.isPortrait,
    });
    await runCommand('ffmpeg', ffmpegArgs, TRANSCODE_TIMEOUT_MS, (line) => {
      const match = /^out_time_(?:ms|us)=(\d+)$/.exec(line);
      if (!match) return;
      const outTimeSec = Number(match[1]) / 1_000_000;
      const percent = Math.min(90, Math.max(0, Math.round((outTimeSec / meta.durationSeconds) * 90)));
      const now = Date.now();
      if (percent > lastPercent && (now - lastSentAt >= 2000 || percent === 90)) {
        lastSentAt = now;
        lastPercent = percent;
        setVideoProgress(videoId, 'processing', percent).catch(() => {});
      }
    });

    const { keyId, key } = generateClearKeyPair();
    const packagerArgs = buildShakaPackagerArgs({
      intermediateDir,
      outputDir,
      ladder,
      hasAudio: meta.hasAudio,
      keyId,
      key,
    });
    console.log(`[${videoId}] Encrypting & packaging CENC ClearKey streams with Shaka Packager...`);
    await setVideoProgress(videoId, 'processing', 93);
    await runCommand('packager', packagerArgs, 5 * 60 * 1000);

    const thumbnailPath = path.join(outputDir, 'thumbnail.jpg');
    const thumbnailArgs = buildThumbnailArgs({
      inputPath,
      outputPath: thumbnailPath,
      durationSeconds: meta.durationSeconds,
      isPortrait: meta.isPortrait,
    });
    console.log(`[${videoId}] Extracting thumbnail from source video...`);
    await setVideoProgress(videoId, 'processing', 96);
    await runCommand('ffmpeg', thumbnailArgs, 30_000);

    const outputBucket = process.env.OUTPUT_S3_BUCKET_NAME || bucket;
    const outputPrefix = `processed/${videoId}`;
    console.log(`[${videoId}] Uploading encrypted DASH/HLS output & thumbnail to s3://${outputBucket}/${outputPrefix}/...`);
    await uploadDirectoryToS3(outputDir, outputBucket, outputPrefix);

    await videos.updateOne(
      { videoId, status: 'processing' },
      {
        $set: {
          status: 'processed',
          masterPlaylistKey: `${outputPrefix}/master.m3u8`,
          dashManifestKey: `${outputPrefix}/manifest.mpd`,
          thumbnailKey: `${outputPrefix}/thumbnail.jpg`,
          drm: {
            enabled: true,
            scheme: 'cenc',
            system: 'org.w3.clearkey',
            keyId,
            key,
          },
          resolutions: ladder.map((r) => r.label),
          durationSeconds: meta.durationSeconds,
          processedAt: new Date(),
          failureReason: null,
          updatedAt: new Date(),
        },
      }
    );
    await setVideoProgress(videoId, 'processed', 100);
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: s3Key }));
      console.log(`[${videoId}] Deleted raw source s3://${bucket}/${s3Key}`);
    } catch (delErr) {
      console.warn(`[${videoId}] Failed to delete raw source s3://${bucket}/${s3Key}:`, delErr.message);
    }
    console.log(`[${videoId}] Completed successfully.`);
  } catch (err) {
    console.error(`[${videoId}] Failed:`, err.message);
    const attempts = (job.attempts || 0) + 1;

    if (attempts < MAX_ATTEMPTS) {
      await setVideoProgress(videoId, 'uploaded', 0).catch(() => {});
      await videos.updateOne(
        { videoId, status: 'processing' },
        { $set: { status: 'uploaded', updatedAt: new Date() } }
      );
      await redis.lpush(QUEUE_KEY, JSON.stringify({ ...job, attempts }));
      console.log(`[${videoId}] Requeued for retry (${attempts}/${MAX_ATTEMPTS}).`);
    } else {
      await setVideoProgress(videoId, 'failed', 0).catch(() => {});
      await videos.updateOne(
        { videoId, status: 'processing' },
        {
          $set: {
            status: 'failed',
            failureReason: err.message.slice(0, 500),
            updatedAt: new Date(),
          },
        }
      );
    }
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

async function main() {
  await mongoClient.connect();
  const videos = mongoClient.db().collection('videos');

  console.log('ECS Worker started. Draining Redis queue.....');

  while (true) {
    // Reliable queue pop: move from queue tail to processing list
    const rawJob = await redis.lmove(QUEUE_KEY, PROCESSING_KEY, 'RIGHT', 'LEFT');
    if (!rawJob) {
      console.log('Queue is empty. Shutting down worker.');
      break;
    }

    try {
      await processJob(rawJob, videos);
    } finally {
      await redis.lrem(PROCESSING_KEY, 1, rawJob);
    }
  }

  await mongoClient.close();
  await redis.quit();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('Fatal worker error:', err);
  await mongoClient.close().catch(() => {});
  await redis.quit().catch(() => {});
  process.exit(1);
});
