import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

const SAMPLE_DIR = process.env.SAMPLE_DIR || '/Users/apple/Pictures/sample videos';
const API_BASE_URL = process.env.API_URL || 'http://localhost:3000/api/v1';
const USER_COUNT = Number(process.env.LOAD_USERS || 10);
const MIN_VIDEOS_PER_USER = Number(process.env.MIN_VIDEOS_PER_USER || 7);
const MAX_VIDEOS_PER_USER = Number(process.env.MAX_VIDEOS_PER_USER || 10);
const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB cap

const EXT_TO_MIME = {
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska'
};

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateClientVideoId() {
    return crypto.randomBytes(24).toString('hex');
}

async function loadEligibleSampleVideos() {
    const entries = await fsp.readdir(SAMPLE_DIR, { withFileTypes: true });
    const eligible = [];

    for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        const mimeType = EXT_TO_MIME[ext];
        if (!mimeType) continue;

        const fullPath = path.join(SAMPLE_DIR, entry.name);
        const stat = await fsp.stat(fullPath);
        if (stat.size >= 1024 && stat.size <= MAX_FILE_SIZE_BYTES) {
            eligible.push({
                name: entry.name,
                path: fullPath,
                size: stat.size,
                mimeType
            });
        }
    }

    return eligible;
}

async function uploadSingleToS3(uploadItem, file) {
    const stream = Readable.toWeb(fs.createReadStream(file.path));
    const res = await fetch(uploadItem.uploadUrl, {
        method: 'PUT',
        headers: {
            ...uploadItem.requiredHeaders,
            'Content-Length': String(file.size)
        },
        body: stream,
        duplex: 'half'
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`S3 PUT failed (${res.status}): ${errText.slice(0, 200)}`);
    }
}

async function simulateUser(userIndex, eligibleFiles) {
    const count = randomInt(MIN_VIDEOS_PER_USER, MAX_VIDEOS_PER_USER);
    const chosenFiles = Array.from({ length: count }, () => {
        const idx = randomInt(0, eligibleFiles.length - 1);
        return eligibleFiles[idx];
    });

    const batchPayload = chosenFiles.map((file, i) => ({
        videoId: generateClientVideoId(),
        title: `LoadTest U${userIndex} V${i + 1} - ${path.parse(file.name).name}`.slice(0, 120),
        description: `Simulated concurrent upload by user ${userIndex}`,
        originalFileName: file.name,
        mimeType: file.mimeType,
        fileSize: file.size
    }));

    console.log(`[User ${userIndex}] Requesting batch pre-signed URLs for ${count} videos...`);

    const presignRes = await fetch(`${API_BASE_URL}/videos/presigned-urls/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videos: batchPayload })
    });

    const presignJson = await presignRes.json();
    if (!presignRes.ok) {
        throw new Error(
            `[User ${userIndex}] Batch presign failed (${presignRes.status}): ${presignJson?.message || 'Unknown error'}`
        );
    }

    const uploads = presignJson?.payload?.uploads || [];
    console.log(`[User ${userIndex}] Starting parallel S3 upload of ${uploads.length} videos...`);

    const results = await Promise.allSettled(
        uploads.map((uploadItem, idx) => uploadSingleToS3(uploadItem, chosenFiles[idx]))
    );

    let succeeded = 0;
    let failed = 0;
    let uploadedBytes = 0;

    results.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
            succeeded += 1;
            uploadedBytes += chosenFiles[idx].size;
        } else {
            failed += 1;
            console.error(
                `[User ${userIndex}] Video ${uploads[idx]?.video?.videoId} failed:`,
                result.reason?.message
            );
        }
    });

    console.log(
        `[User ${userIndex}] Done: ${succeeded}/${uploads.length} succeeded (${(uploadedBytes / (1024 * 1024)).toFixed(1)} MB)`
    );

    return { userIndex, total: uploads.length, succeeded, failed, uploadedBytes };
}

async function main() {
    const eligibleFiles = await loadEligibleSampleVideos();
    if (eligibleFiles.length === 0) {
        console.error(`No eligible videos <= 100 MB found in "${SAMPLE_DIR}"`);
        process.exit(1);
    }

    console.log(
        `Found ${eligibleFiles.length} sample videos <= 100 MB. Launching ${USER_COUNT} concurrent users (${MIN_VIDEOS_PER_USER}-${MAX_VIDEOS_PER_USER} videos each)...`
    );

    const startedAt = Date.now();
    const userResults = await Promise.allSettled(
        Array.from({ length: USER_COUNT }, (_, i) => simulateUser(i + 1, eligibleFiles))
    );
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);

    let totalVideos = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;
    let totalBytes = 0;

    for (const res of userResults) {
        if (res.status === 'fulfilled') {
            totalVideos += res.value.total;
            totalSucceeded += res.value.succeeded;
            totalFailed += res.value.failed;
            totalBytes += res.value.uploadedBytes;
        } else {
            console.error('User simulation failed:', res.reason?.message);
        }
    }

    console.log('\n=== Load Test Summary ===');
    console.log(`Users:     ${USER_COUNT}`);
    console.log(`Videos:    ${totalSucceeded}/${totalVideos} uploaded (${totalFailed} failed)`);
    console.log(`Data Sent: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
    console.log(`Duration:  ${elapsedSec}s`);
}

main().catch((err) => {
    console.error('Fatal load test error:', err);
    process.exit(1);
});
