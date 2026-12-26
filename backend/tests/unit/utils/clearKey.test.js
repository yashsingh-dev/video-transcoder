import { describe, it, expect } from 'vitest';
import {
    base64UrlToHex,
    buildClearKeyLicenseResponse,
    hexToBase64Url
} from '../../../src/utils/clearKey.utils.js';

describe('clearKey.utils', () => {
    it('round-trips hex strings through unpadded base64url', () => {
        const hex = 'f3c5e0361e6654b28f8049c778b23946';
        const b64u = hexToBase64Url(hex);

        expect(b64u).not.toContain('=');
        expect(b64u).not.toContain('+');
        expect(b64u).not.toContain('/');
        expect(base64UrlToHex(b64u)).toBe(hex);
    });

    it('returns W3C JWK Set when requested kid matches stored keyId', () => {
        const keyId = 'f3c5e0361e6654b28f8049c778b23946';
        const key = 'a4631a153a443df9eed0593043db7519';
        const requestedKid = hexToBase64Url(keyId);

        const res = buildClearKeyLicenseResponse([requestedKid], keyId, key);
        expect(res).toEqual({
            keys: [
                {
                    kty: 'oct',
                    kid: requestedKid,
                    k: hexToBase64Url(key)
                }
            ],
            type: 'temporary'
        });
    });

    it('returns null when requested kid does not match stored keyId', () => {
        const keyId = 'f3c5e0361e6654b28f8049c778b23946';
        const wrongKid = hexToBase64Url('00000000000000000000000000000000');
        const key = 'a4631a153a443df9eed0593043db7519';

        expect(buildClearKeyLicenseResponse([wrongKid], keyId, key)).toBeNull();
    });
});
