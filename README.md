# Video Transcoder — Backend & AWS Architecture

A scalable, event-driven video ingestion, adaptive bitrate (ABR) HLS transcoding, and CDN delivery backend built with **Node.js (Express 5)**, **MongoDB (Mongoose)**, **Redis**, **FFmpeg/FFprobe**, and **AWS** (**S3**, **EventBridge**, **Lambda**, **ECS Fargate**, and **CloudFront Signed Cookies**).

> This document focuses exclusively on the **backend API** and **AWS serverless/container architecture**.

---

## Table of Contents

1. [System Architecture](#system-architecture)
2. [End-to-End Video Lifecycle & State Machine](#end-to-end-video-lifecycle--state-machine)
3. [Backend API Architecture (`backend/`)](#backend-api-architecture-backend)
4. [AWS Infrastructure & Pipeline (`aws/`)](#aws-infrastructure--pipeline-aws)
5. [Transcoding Engine (ECS Fargate Worker)](#transcoding-engine-ecs-fargate-worker)
6. [CloudFront Delivery & Signed Cookies](#cloudfront-delivery--signed-cookies)
7. [Error Handling & Failure Recovery](#error-handling--failure-recovery)
8. [Redis Keys & Data Structures](#redis-keys--data-structures)
9. [Environment Variables Reference](#environment-variables-reference)
10. [Testing & Scripts](#testing--scripts)

---

## System Architecture

The architecture is separated into two distinct pipelines so upload/transcoding and playback/streaming never mix:

### 1. Upload & Transcoding Pipeline

```mermaid
flowchart LR
    Client["Client"]
    API["Express 5 API<br/>(backend/)"]
    DB[("MongoDB<br/>videos collection")]
    S3Raw[("S3 Raw Bucket<br/>raw-videos/{videoId}.{ext}")]
    EB["Amazon EventBridge<br/>(default bus)"]
    Producer["Lambda:<br/>video-transcode-producer"]
    Redis[("Redis<br/>Queue & Progress")]
    SweeperSched["EventBridge Schedule<br/>(Every 10 min)"]
    Sweeper["Lambda:<br/>video-transcoder-queue-sweeper"]
    ConsumerSched["EventBridge Schedule<br/>(Every 5 min)"]
    Consumer["Lambda:<br/>video-transcoder-consumer"]
    ECS["ECS Fargate Worker<br/>(FFmpeg + FFprobe)"]
    S3Out[("S3 Processed Output<br/>processed/{videoId}/")]

    Client -->|"1. Request batch presigned URLs"| API
    API -->|"2. Create doc: status=uploading"| DB
    API -->|"3. Return presigned PUT URLs"| Client
    Client -->|"4. Direct PUT upload"| S3Raw
    S3Raw -->|"5. Object Created event"| EB
    EB -->|"6. Trigger"| Producer
    Producer -->|"7. status=uploaded, queuedInRedis=false"| DB
    Producer -->|"8. LPUSH job"| Redis
    Producer -->|"9. queuedInRedis=true"| DB

    SweeperSched -.->|"Scheduled trigger (every 10 min)"| Sweeper
    Sweeper -.->|"9a. Find stale unqueued docs"| DB
    Sweeper -.->|"9b. Re-queue missed jobs"| Redis

    ConsumerSched -->|"Scheduled trigger (every 5 min)"| Consumer
    Consumer -->|"10. Check LLEN"| Redis
    Consumer -->|"11. ListTasks / RunTask"| ECS
    ECS -->|"12. LMOVE job"| Redis
    ECS -->|"13. Claim: status=processing"| DB
    ECS -->|"14. Download raw video"| S3Raw
    ECS -->|"15. Live progress %"| Redis
    ECS -->|"16. Upload fMP4 HLS + thumbnail"| S3Out
    ECS -->|"17. Mark status=processed"| DB
    ECS -->|"18. Delete raw video"| S3Raw
```

### 2. Streaming & Playback Pipeline

```mermaid
flowchart LR
    Client["Client"]
    API["Express 5 API<br/>(backend/)"]
    DB[("MongoDB<br/>videos collection")]
    CF["CloudFront CDN<br/>(OAC + Signed Cookies)"]
    S3Out[("S3 Processed Output<br/>processed/{videoId}/")]

    Client -->|"1. GET /api/v1/videos/:videoId"| API
    API -->|"2. Fetch video metadata"| DB
    API -->|"3. Issue Signed Cookies & streamUrl"| Client
    Client -->|"4. Stream master.m3u8 & .m4s (with cookies)"| CF
    CF -->|"5. Fetch on cache miss (OAC)"| S3Out
    S3Out -->|"6. Return origin object"| CF
    CF -->|"7. Deliver cached/edge segments"| Client
```

### Core Design Principles
- **Zero video bytes through the API server:** Clients upload directly to S3 using short-lived presigned `PUT` URLs (5-minute expiry) and stream directly from CloudFront.
- **Decoupled, asynchronous transcoding:** S3 → EventBridge → Lambda → Redis → ECS Fargate ensures API latency stays low regardless of video size or transcoding duration.
- **Idempotent state transitions:** Every step checks the expected MongoDB `status` before transitioning, protecting against duplicate EventBridge events or concurrent workers.
- **Pay-per-use compute:** ECS Fargate worker tasks are launched on demand only when jobs exist in Redis and shut down automatically as soon as the queue is empty.

---

## End-to-End Video Lifecycle & State Machine

```mermaid
stateDiagram-v2
    [*] --> uploading: POST /presigned-urls/batch
    uploading --> failed: POST /:videoId/fail (client upload error/cancel)
    uploading --> uploaded: video-transcode-producer (S3 Object Created)
    uploaded --> processing: ECS Worker atomic claim (findOneAndUpdate)
    processing --> processed: FFmpeg + S3 upload succeeded
    processing --> uploaded: Transient failure (attempts < MAX_ATTEMPTS)
    processing --> failed: Permanent failure (attempts >= MAX_ATTEMPTS)
    uploaded --> failed: POST /:videoId/fail (if still uploading/processing)
```

> Note: `POST /api/v1/videos/:videoId/fail` only accepts transitions from `uploading` or `processing`. Once a video reaches `uploaded`, `processed`, or `failed`, it rejects the call with `409 Conflict`.

---

## Backend API Architecture (`backend/`)

### Folder Structure

```text
backend/
├── server.js                          # Entry point (env loading, DB connect, HTTP server)
├── src/
│   ├── app.js                         # Express 5 app, security, CORS, middleware, routes
│   ├── config/
│   │   ├── constants.js               # Video limits, formats, statuses, S3 & rate-limit config
│   │   └── validateSetup.js           # Boot-time env var validation (fails fast if missing)
│   ├── db/
│   │   ├── connection.js              # Mongoose connection
│   │   └── redis.js                   # Lazy ioredis client (disabled in test mode)
│   ├── lib/
│   │   ├── cloudfrontSigner.js        # Custom-policy CloudFront Signed Cookies generator
│   │   ├── logger.js                  # Pino structured logger
│   │   ├── s3Client.js                # AWS SDK v3 S3 client
│   │   └── schemas.js                 # Zod request validation schemas
│   ├── middlewares/
│   │   ├── errorHandler.middleware.js # Centralized error mapper & structured logging
│   │   ├── httpLogger.middleware.js   # pino-http request/response logging
│   │   └── validate.middleware.js     # Zod validation middleware (body, query, params)
│   ├── models/
│   │   └── video.model.js             # Mongoose Video schema
│   ├── controllers/v1/
│   │   └── video.controller.js        # Thin HTTP controllers (plus Signed Cookies on detail)
│   ├── routes/
│   │   ├── index.js                   # Mounts /api/v1
│   │   └── api/v1/
│   │       ├── index.js               # Mounts /videos
│   │       └── video.route.js         # Video endpoints + Zod validators
│   ├── services/v1/
│   │   └── video.service.js           # Core business logic (presign, list, batch status, detail)
│   └── utils/
│       ├── ApiError.js                # Custom operational error with statusCode
│       ├── asyncHandler.utils.js      # Express async error wrapper
│       ├── response.utils.js          # Standardized JSON response envelope
│       └── videoId.utils.js           # Safe videoId generator & validator
└── tests/
    ├── unit/                          # utils, schemas, video.service unit tests (Vitest)
    └── integration/                   # Supertest API integration tests
```

### Middleware Pipeline (`src/app.js`)
1. `helmet()` — sets security HTTP headers.
2. `cors({ origin, credentials: true })` — strictly allows configured dev/prod origins and enables `Set-Cookie` headers for CloudFront Signed Cookies.
3. `express.json({ limit: '16kb' })` & `express.urlencoded({ extended: true, limit: '16kb' })` — caps request body size to guard against oversized payloads.
4. `httpLogger` — Pino HTTP request/response logging.
5. Route-level Zod validation (`validate(schema, 'body' | 'query' | 'params')`).
6. 404 catch-all forwarding `ApiError(404)` to the central error handler.
7. `errorHandler` — normalizes errors into `{ success: false, message, payload: null }`.

### API Endpoints (`/api/v1/videos`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check (`200 { status: "OK" }`). |
| `GET` | `/api/v1/videos` | Paginated video list with optional `status` filter and case-insensitive `search` (on `title` and `description`). Uses a lean MongoDB projection (excludes `description`, `masterPlaylistKey`, `originalFileName`, `queuedInRedis`, `resolutions`, `uploadedAt`, `processedAt`) and returns global `statusCounts` via `$group` aggregation. |
| `POST` | `/api/v1/videos/presigned-urls/batch` | Validates 1–10 videos (allowed MIME types: `mp4`, `mov`, `webm`, `mkv`; size `1 KB`–`500 MB`), generates safe `videoId`s, binds `ContentType`, `ContentLength`, and `Metadata.videoid` into each S3 `PutObjectCommand` (5 min expiry), inserts MongoDB records with `status: "uploading"`, and returns upload URLs. |
| `POST` | `/api/v1/videos/status/batch` | Accepts `{ videoIds: string[] }` (1–50 IDs). Executes a **single Redis `MGET`** on `video:progress:<videoId>` with **zero MongoDB reads** for fast live polling. |
| `GET` | `/api/v1/videos/:videoId` | Fetches full watch-page details (`description`, `resolutions`, `streamUrl`, `uploadedAt`, `processedAt`). If `status === "processed"` and `streamUrl` exists, attaches CloudFront Signed Cookies via `Set-Cookie`. |
| `POST` | `/api/v1/videos/:videoId/fail` | Marks a video as `failed` with a sanitized `reason` (max 500 chars). Only permitted from `uploading` or `processing`. |

### Upload Security Safeguards
- **Strict MIME & size validation:** Both Zod (`schemas.js`) and `video.service.js` enforce allowed MIME types and exact byte limits (`1 KB` to `500 MB`, max `10` files per batch).
- **Signed headers:** Presigned `PUT` commands bind `content-type` and `content-length` as signable headers, preventing clients from uploading a different file type or size than declared.
- **Sanitized filenames & safe IDs:** Original filenames are stripped of path traversal segments; `videoId` must match safe character rules (16–128 chars: alphanumeric, `-`, `_`) or is auto-generated by the backend (24 random bytes → 48-char hex).
- **Server-controlled S3 keys:** Clients never choose the S3 path; the backend always writes to `raw-videos/<videoId>.<ext>`.

---

## AWS Infrastructure & Pipeline (`aws/`)

### 1. S3 Raw Bucket & Amazon EventBridge
- Clients upload directly to `raw-videos/<videoId>.<ext>` in the raw S3 bucket.
- **Amazon EventBridge notifications** are enabled on the S3 bucket (not direct S3-to-Lambda notifications).
- A rule on the **`default` event bus** matches `aws.s3` `Object Created` events under the `raw-videos/` prefix and invokes `video-transcode-producer`.

### 2. Lambda: `video-transcode-producer` (`aws/lambda/video-transcode-producer`)
- **Trigger:** EventBridge rule (`Object Created` on `raw-videos/`).
- Reads `event.detail.bucket.name`, `event.detail.object.key`, and `event.detail.object.size`.
- Extracts `videoId` from the filename.
- **Step 1 (Idempotent DB update):** Runs `updateOne({ videoId, status: 'uploading' }, { $set: { status: 'uploaded', s3Bucket, queuedInRedis: false, uploadedAt } })`. If `modifiedCount === 0` (duplicate event or already transitioned), exits cleanly with `200 { skipped: true }`.
- **Step 2 (Queue push):** Pushes `{ videoId, bucket, s3Key, size, attempts: 0, createdAt }` onto Redis list `video:transcode:queue` via `LPUSH`.
- **Step 3 (Confirm queued):** Updates `queuedInRedis: true` in MongoDB.

> Why set `queuedInRedis: false` first? If Redis is down or throws during Step 2, the video stays safely persisted in MongoDB as `status: 'uploaded', queuedInRedis: false`, allowing the sweeper Lambda to automatically recover it later.

### 3. Lambda: `video-transcoder-queue-sweeper` (`aws/lambda/video-transcoder-queue-sweeper`)
- **Trigger:** Amazon EventBridge Scheduler (runs **every 10 minutes**).
- Finds up to `SWEEP_BATCH_LIMIT` (default `20`) documents where:
  - `status: 'uploaded'`
  - `queuedInRedis: false`
  - `uploadedAt < now - STALE_UNQUEUED_MS` (default grace period: `2 minutes` so it never races an in-flight producer).
- Re-pushes each missed job into `video:transcode:queue` and flips `queuedInRedis: true` in MongoDB.

### 4. Lambda: `video-transcoder-consumer` (`aws/lambda/video-transcoder-consumer`)
- **Trigger:** Amazon EventBridge Scheduler (runs **every 5 minutes**).
- Reads `LLEN video:transcode:queue`. If `0`, exits immediately without touching ECS.
- Queries active Fargate tasks (`PROVISIONING`, `PENDING`, `RUNNING`) via `ListTasksCommand` for the configured cluster and task family.
- Computes `availableSlots = MAX_CONCURRENCY - activeTasks` (default `MAX_CONCURRENCY = 5`).
- Batch-launches only `Math.min(queueLength, availableSlots)` ECS Fargate tasks using `RunTaskCommand` with `awsvpcConfiguration` and `assignPublicIp: 'ENABLED'`.

---

## Transcoding Engine (ECS Fargate Worker)

Located in `aws/ecs-worker/`. Runs as a container that drains jobs from Redis until the queue is empty, then exits cleanly (`process.exit(0)`).

### Job Execution Steps
1. **Reliable Pop:** Moves a job atomically from the tail of `video:transcode:queue` to the head of `video:transcode:processing` using `redis.lmove(..., 'RIGHT', 'LEFT')`.
2. **Worker Identity & Atomic Claim:** Resolves the ECS Task ID from `ECS_CONTAINER_METADATA_URI_V4/task` and atomically claims the MongoDB record (`status: 'uploaded' → 'processing'`, setting `workerTaskId` and `processingStartedAt`). Skips if not in `uploaded` state.
3. **Download & Probe:** Streams the raw video from S3 to `/tmp/transcode/<videoId>/input.<ext>` and runs `ffprobe` (30s timeout).
   - Validates: video stream exists, dimensions are positive/finite, and duration is `> 0` and `<= 4 hours` (guards against corrupt or bomb files).
4. **Downward ABR Ladder Selection (`transcodePlan.js`):**
   Selects all rungs at or below the source video's short-side resolution, capped at **1080p** (never upscales):

   | Label | Height | Video Bitrate | Maxrate | Bufsize | Audio Bitrate | H.264 Level | Bandwidth |
   | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
   | `1080p` | 1080 | `5000k` | `5350k` | `7500k` | `128k` | `4.0` | `5,500,000` |
   | `720p` | 720 | `2800k` | `2996k` | `4200k` | `128k` | `3.1` | `3,100,000` |
   | `480p` | 480 | `1400k` | `1498k` | `2100k` | `96k` | `3.1` | `1,600,000` |
   | `360p` | 360 | `800k` | `856k` | `1200k` | `96k` | `3.0` | `950,000` |
   | `240p` | 240 | `450k` | `482k` | `675k` | `64k` | `2.1` | `550,000` |
   | `144p` | 144 | `220k` | `235k` | `330k` | `64k` | `2.0` | `300,000` |

5. **Single-Pass FFmpeg Transcoding:**
   - Uses `-filter_complex` `split` + `scale` (preserving aspect ratio and portrait/landscape orientation with even-aligned dimensions).
   - Video: `libx264`, `-preset veryfast`, `-profile:v main`, `-pix_fmt yuv420p`, frame-rate-independent 2s keyframes (`-force_key_frames expr:gte(t,n_forced*2)`), scene-cut disabled (`-sc_threshold 0`).
   - Packaging: **fMP4 HLS** (`init.mp4` + `seg_%03d.m4s`), 4-second segments, `independent_segments`, `vod` playlist type.
   - Audio (if present): single separate audio rendition, `48000 Hz`, normalized via `loudnorm=I=-16:TP=-1.5:LRA=11`.
   - Timeout: `TRANSCODE_TIMEOUT_MS` (default `30 minutes`, kills child process with `SIGKILL`).
6. **Live Progress Reporting:** Parses FFmpeg's `-progress pipe:1` (`out_time_ms` / `out_time_us`) and updates `video:progress:<videoId>` in Redis (`EX 3600`), throttled to at most once every 2 seconds (or at 99%).
7. **Master Playlist & Thumbnail:** Writes `master.m3u8` and extracts `thumbnail.jpg` from the source video (30s timeout).
8. **Ordered S3 Upload:** Uploads all files to `s3://<outputBucket>/processed/<videoId>/` with concurrency `12`.
   - **Ordering guarantee:** Segments, `init.mp4`, and `thumbnail.jpg` are uploaded **before** `.m3u8` playlists so players never fetch a manifest referencing a missing file.
   - **Cache headers:** Playlists get `public, max-age=60`; immutable segments, `init.mp4`, and thumbnails get `public, max-age=31536000, immutable`.
9. **Finalize & Cleanup:**
   - Marks MongoDB `status: 'processed'` with `masterPlaylistKey`, `thumbnailKey`, `resolutions`, `durationSeconds`, and `processedAt`.
   - Sets Redis progress to `100%` (`processed`).
   - Deletes the raw source file from the raw S3 bucket (`DeleteObjectCommand`).
   - Removes `/tmp/transcode/<videoId>` in `finally`.
   - Removes the job from `video:transcode:processing` (`redis.lrem`) in `main()`'s `finally`.

### Design Trade-Off: Single-Worker ABR vs. Chunked Fan-Out (YouTube Scale)

Large platforms like YouTube can afford massive clusters and custom hardware encoders to split a single video into many short chunks and transcode them in parallel across dozens of machines for minimal single-video latency.

For this project, we intentionally chose a **single-worker, single-pass design** (one ECS Fargate task handles all ABR bitrates of a video) for **cost efficiency and simplicity**:

- **Single decode pass:** FFmpeg's `-filter_complex` `split` decodes the source video once instead of once per resolution or chunk, reducing CPU usage and compute cost.
- **No fan-out overhead:** Avoids launching many containers per video, downloading the raw source repeatedly from S3, and stitching chunked `.m3u8` playlists back together.
- **Horizontal scaling across uploads:** Multiple concurrent uploads still run in parallel (one ECS task per video, up to `MAX_CONCURRENCY`), providing strong throughput per dollar for a smaller-scale project.

---

## CloudFront Delivery & Signed Cookies

- **Private Origin:** S3 bucket is kept private behind CloudFront **Origin Access Control (OAC)** with origin path set to `/processed`.
- **URL Normalization (`buildCloudFrontUrl` in `video.service.js`):** Automatically strips any leading `processed/` prefix from `thumbnailKey` and `masterPlaylistKey` so generated URLs match the CloudFront origin path (`https://<cdn-domain>/<videoId>/thumbnail.jpg` and `master.m3u8`).
- **Signed Cookies (`src/lib/cloudfrontSigner.js`):**
  - Uses `@aws-sdk/cloudfront-signer` (`getSignedCookies`) with a custom policy scoped to `${CLOUDFRONT_URL}/${videoId}/*`.
  - Expiration TTL: `Math.max(7200, (durationSeconds || 0) * 2)` seconds.
  - Attaches 3 cookies on `GET /api/v1/videos/:videoId` when the video is `processed`:
    - `CloudFront-Policy`
    - `CloudFront-Signature`
    - `CloudFront-Key-Pair-Id`
  - Cookie flags: `httpOnly: true`, `path: '/'`, `secure: true` & `sameSite: 'none'` in production (`sameSite: 'lax'` in dev). `domain` is only applied when `COOKIE_DOMAIN` is a valid hostname (no `://` or `/`).
  - Why Signed Cookies instead of per-chunk Signed URLs? A single wildcard policy authorizes `master.m3u8`, every variant playlist, and all `.m4s` segments while keeping CloudFront edge cache keys clean.

---

## Error Handling & Failure Recovery

Every layer of the backend and AWS pipeline has explicit error handling and recovery paths:

### 1. API & Validation Layer (`backend/`)
- **Startup env guard (`validateSetup.js`):** Checks all required env vars (`MONGO_URI`, `AWS_REGION`, `AWS_S3_BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`). If any are missing outside `test` mode, logs `fatal` and exits immediately (`process.exit(1)`).
- **Async error capture (`asyncHandler.utils.js`):** Wraps all async controllers so rejected promises always reach the central Express error handler without hanging requests.
- **Request validation (`validate.middleware.js` + Zod):** Validates `body`, `query`, and `params` before controllers run. Invalid requests return `400` with the first clear validation message.
- **Centralized Error Mapping (`errorHandler.middleware.js`):**
  - MongoDB duplicate key (`err.code === 11000`) → `409 Conflict`
  - Mongoose `CastError` → `400 Bad Request`
  - Mongoose `ValidationError` → `400 Bad Request`
  - `ZodError` → `400 Bad Request`
  - Express `entity.too.large` (> `16kb`) → `413 Payload Too Large`
  - Custom `ApiError` → uses its explicit `statusCode` and `message`
  - Unhandled/5xx errors → logged at `error` level with full stack trace via Pino; 4xx errors logged at `warn` level without stack noise.
- **Consistent response contract:** All responses return `{ success, message, payload }`.

### 2. Upload & S3 Layer
- **Duplicate `videoId` in batch:** Detected in-memory and against MongoDB before issuing presigned URLs → `409 Conflict`.
- **Client upload failure/cancellation:** Frontend calls `POST /api/v1/videos/:videoId/fail`, transitioning the record to `failed` with the reported `reason`. Concurrent status changes return `409 Conflict`.
- **Duplicate S3 EventBridge triggers:** `video-transcode-producer` uses a conditional `updateOne({ videoId, status: 'uploading' })`; repeated deliveries see `modifiedCount === 0` and safely no-op.

### 3. Redis Outage & Missed-Job Recovery
- **Producer Redis failure:** Because `video-transcode-producer` sets `status: 'uploaded'` and `queuedInRedis: false` **before** calling `redis.lpush()`, any Redis outage leaves the job marked unqueued in MongoDB. Once Redis recovers, `video-transcoder-queue-sweeper` finds all stale unqueued records (older than 2 minutes) and re-queues them automatically.
- **Batch status polling when Redis is unavailable:** `POST /api/v1/videos/status/batch` catches Redis read errors and malformed JSON entries gracefully without throwing a 500 or touching MongoDB.

### 4. Transcoding Worker Failures & Retries (`aws/ecs-worker`)
- **Duplicate worker claims:** Atomic `findOneAndUpdate({ videoId, status: 'uploaded' })` guarantees only one worker can transition a job to `processing`.
- **Reliable queue processing:** Jobs sit in `video:transcode:processing` via `LMOVE` while running and are only removed (`LREM`) in `finally`.
- **Process timeouts:** `ffprobe` and thumbnail extraction time out at `30s`; main `ffmpeg` transcode times out at `30 minutes` (`SIGKILL`).
- **Automatic retry loop:**
  - On any error in `processJob()`, `attempts` is incremented.
  - If `attempts < MAX_ATTEMPTS` (default `3`): resets status to `uploaded`, sets Redis progress back to `0`, and re-queues the job to `video:transcode:queue` via `LPUSH`.
  - If `attempts >= MAX_ATTEMPTS`: permanently marks MongoDB `status: 'failed'`, stores the truncated error message (`err.message.slice(0, 500)`) in `failureReason`, and updates Redis progress to `failed`.
- **Raw S3 deletion failure:** Wrapped in its own `try/catch` and logged as a warning—a failed cleanup **never** marks a successfully transcoded video as failed.
- **Disk cleanup:** `/tmp/transcode/<videoId>` is always deleted in `finally` to prevent ephemeral storage exhaustion across jobs.
- **Graceful fatal shutdown:** Any uncaught error in `main()` logs the fatal error, closes MongoDB and Redis connections, and exits with code `1`.

### 5. CloudFront Cookie Safety
- If `CLOUDFRONT_URL`, `CLOUDFRONT_KEY_PAIR_ID`, or `CLOUDFRONT_PRIVATE_KEY` are missing, `createSignedCookiesForVideo()` returns `null` rather than crashing the API.
- `COOKIE_DOMAIN` is validated against containing `://` or `/` before being passed to Express's `res.cookie()`, preventing `TypeError: option domain is invalid`.

---

## Redis Keys & Data Structures

| Key | Type | TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `video:transcode:queue` | List | None | FIFO job queue (`LPUSH` by producer/sweeper/retry, `LMOVE RIGHT -> LEFT` by worker). |
| `video:transcode:processing` | List | None | In-flight jobs currently held by active ECS workers (`LREM` on completion/failure). |
| `video:progress:<videoId>` | String (JSON) | `3600s` | Live progress snapshot `{ videoId, status, percent, updatedAt }` read by batch status polling. |

---

## Environment Variables Reference

### Backend API (`backend/.env.development` / `.env.production`)
| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | No | `development` | Runtime mode (`development`, `production`, `test`). |
| `PORT` | No | `3000` | Express server port. |
| `CLIENT_URL_DEV` | No | `http://localhost:5173` | Allowed CORS origin in dev. |
| `CLIENT_URL_PROD` | No | — | Allowed CORS origin in production. |
| `MONGO_URI` | Yes | — | MongoDB connection string. |
| `REDIS_URL` | No | — | Redis/Upstash TLS URL for batch progress polling. |
| `AWS_REGION` | Yes | — | AWS region for S3. |
| `AWS_S3_BUCKET_NAME` | Yes | — | Raw uploads S3 bucket name. |
| `AWS_ACCESS_KEY_ID` | Yes | — | IAM access key for presigning S3 uploads. |
| `AWS_SECRET_ACCESS_KEY` | Yes | — | IAM secret key for presigning S3 uploads. |
| `CLOUDFRONT_URL` | No | `""` | CloudFront distribution URL (e.g. `https://xxxx.cloudfront.net`). |
| `CLOUDFRONT_KEY_PAIR_ID` | No | `""` | CloudFront Public Key ID for Signed Cookies. |
| `CLOUDFRONT_PRIVATE_KEY` | No | `""` | RSA private key PEM (`\n`-escaped on a single line). |
| `COOKIE_DOMAIN` | No | `""` | Parent domain for prod cookies (e.g. `.yourdomain.com`). Leave empty in dev. |

### AWS Lambdas
- **`video-transcode-producer`:** `REDIS_URL`, `MONGO_URI`
- **`video-transcoder-queue-sweeper`:** `REDIS_URL`, `MONGO_URI`, optional `AWS_S3_BUCKET_NAME`, `STALE_UNQUEUED_MS` (`120000`), `SWEEP_BATCH_LIMIT` (`20`)
- **`video-transcoder-consumer`:** `REDIS_URL`, `ECS_CLUSTER`, `ECS_TASK_DEFINITION`, `ECS_TASK_FAMILY`, `ECS_SUBNETS`, `ECS_SECURITY_GROUPS`, optional `MAX_CONCURRENCY` (`5`)

### ECS Fargate Worker (`aws/ecs-worker`)
- `REDIS_URL`, `MONGO_URI`, `AWS_REGION` (default `ap-south-1`), `OUTPUT_S3_BUCKET_NAME` (optional, defaults to input bucket), `MAX_ATTEMPTS` (`3`), `TRANSCODE_TIMEOUT_MS` (`1800000`).

---

## Testing & Scripts

### Backend API
```bash
cd backend
npm run dev       # Start dev server with nodemon + .env.development
npm test          # Run Vitest unit & Supertest integration tests
```

Utility scripts in `backend/scripts/`:
- `testS3PresignedUpload.js` — End-to-end presigned upload check.
- `loadTestUploads.js` — Concurrent upload load-testing script.

### ECS Worker
```bash
cd aws/ecs-worker
npm test          # Run transcodePlan unit tests
```
