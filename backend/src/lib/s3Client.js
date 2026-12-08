import { S3Client } from '@aws-sdk/client-s3';

let cachedClient = null;

export function getS3Client() {
    if (!cachedClient) {
        cachedClient = new S3Client({
            region: process.env.AWS_REGION || 'ap-south-1',
            credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ''
            }
        });
    }
    return cachedClient;
}
