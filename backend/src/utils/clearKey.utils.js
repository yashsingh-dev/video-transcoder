export function hexToBase64Url(hex) {
    if (typeof hex !== 'string' || !/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) {
        throw new Error('Invalid hex string for ClearKey conversion.');
    }
    return Buffer.from(hex, 'hex')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

export function base64UrlToHex(b64u) {
    if (typeof b64u !== 'string' || !b64u.trim()) {
        return '';
    }
    const base64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    return Buffer.from(base64 + '='.repeat(padLen), 'base64').toString('hex').toLowerCase();
}

/**
 * Builds a W3C EME ClearKey JSON Web Key (JWK) Set response matching any requested `kids`.
 * Returns null if none of the requested key IDs match the video's stored keyId.
 */
export function buildClearKeyLicenseResponse(requestedKids, storedKeyIdHex, storedKeyHex) {
    if (!Array.isArray(requestedKids) || !storedKeyIdHex || !storedKeyHex) {
        return null;
    }

    const normalizedStoredKid = storedKeyIdHex.toLowerCase();
    const matched = requestedKids.some((kid) => base64UrlToHex(kid) === normalizedStoredKid);
    if (!matched) {
        return null;
    }

    return {
        keys: [
            {
                kty: 'oct',
                kid: hexToBase64Url(normalizedStoredKid),
                k: hexToBase64Url(storedKeyHex.toLowerCase())
            }
        ],
        type: 'temporary'
    };
}
