import { createHash, timingSafeEqual } from 'node:crypto';

function isValidSecret(value: string | null | undefined): value is string {
    return typeof value === 'string' && value.length >= 1 && value.length <= 256
        && !/[^A-Za-z0-9_-]/.test(value);
}

export function isTelegramWebhookAuthenticated(token: string | null, secret: string | undefined): boolean {
    if (!isValidSecret(secret) || !isValidSecret(token)) {
        return false;
    }

    // Fixed-size digests permit constant-time comparison even for unequal token lengths.
    return timingSafeEqual(
        createHash('sha256').update(token).digest(),
        createHash('sha256').update(secret).digest()
    );
}
