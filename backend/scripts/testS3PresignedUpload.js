import { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const REQUIRED_ENV = [
    'AWS_REGION',
    'AWS_S3_BUCKET_NAME',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY'
];

const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(', ')}`);
    console.error('Run with: node --env-file=.env.development scripts/testS3PresignedUpload.js');
    process.exit(1);
}

const region = process.env.AWS_REGION;
const bucket = process.env.AWS_S3_BUCKET_NAME;

const s3Client = new S3Client({
    region,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
    }
});

async function run() {
    const testKey = `healthcheck/presigned-test-${Date.now()}.txt`;
    const testBody = `S3 pre-signed URL test at ${new Date().toISOString()}`;
    const contentType = 'text/plain';

    console.log(`Testing S3 bucket "${bucket}" in region "${region}"...`);

    const putCommand = new PutObjectCommand({
        Bucket: bucket,
        Key: testKey,
        ContentType: contentType
    });
    const presignedUrl = await getSignedUrl(s3Client, putCommand, { expiresIn: 60 });
    console.log('1. Generated pre-signed URL successfully.');

    const uploadRes = await fetch(presignedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: testBody
    });

    if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new Error(`Pre-signed PUT failed (${uploadRes.status} ${uploadRes.statusText}): ${errText}`);
    }
    console.log(`2. Uploaded test object via pre-signed URL (HTTP ${uploadRes.status}, ETag: ${uploadRes.headers.get('etag')}).`);

    const headRes = await s3Client.send(new HeadObjectCommand({ Bucket: bucket, Key: testKey }));
    console.log(`3. Verified object exists in S3 (ContentLength: ${headRes.ContentLength} bytes).`);

    await s3Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: testKey }));
    console.log('4. Cleaned up test object from S3.');

    console.log('\nPASS: S3 pre-signed URL upload is working properly.');
}

run().catch((err) => {
    console.error('FAIL:', err.message);
    process.exit(1);
});
