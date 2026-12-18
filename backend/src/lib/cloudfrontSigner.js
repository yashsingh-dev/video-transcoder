import { getSignedCookies } from '@aws-sdk/cloudfront-signer';

function normalizeBaseUrl(rawDomain) {
    const trimmed = rawDomain?.trim();
    if (!trimmed) return null;
    return /^https?:\/\//i.test(trimmed)
        ? trimmed.replace(/\/+$/, '')
        : `https://${trimmed.replace(/\/+$/, '')}`;
}

function normalizePrivateKey(rawKey) {
    const trimmed = rawKey?.trim();
    if (!trimmed) return null;
    return trimmed.replace(/\\n/g, '\n');
}

export function createSignedCookiesForVideo(videoId, { ttlSeconds = 7200 } = {}) {
    const baseUrl = normalizeBaseUrl(process.env.CLOUDFRONT_URL);
    const keyPairId = process.env.CLOUDFRONT_KEY_PAIR_ID?.trim();
    const privateKey = normalizePrivateKey(process.env.CLOUDFRONT_PRIVATE_KEY);

    if (!baseUrl || !keyPairId || !privateKey || !videoId) {
        return null;
    }

    const safeTtl = Math.max(60, Math.floor(ttlSeconds));
    const expiresAt = Math.floor(Date.now() / 1000) + safeTtl;

    const policy = JSON.stringify({
        Statement: [
            {
                Resource: `${baseUrl}/${videoId}/*`,
                Condition: {
                    DateLessThan: {
                        'AWS:EpochTime': expiresAt
                    }
                }
            }
        ]
    });

    const cookies = getSignedCookies({
        keyPairId,
        privateKey,
        policy
    });

    return {
        cookies,
        ttlSeconds: safeTtl,
        expiresAt
    };
}
