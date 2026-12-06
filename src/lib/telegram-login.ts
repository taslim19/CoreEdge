import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const TELEGRAM_AUTH_MAX_AGE_SECONDS = 300;
export const TELEGRAM_AUTH_FUTURE_TOLERANCE_SECONDS = 30;

export class TelegramLoginError extends Error {
    readonly status: number;
    readonly code: string;

    constructor(
        message = 'Invalid or expired Telegram login data',
        status = 401,
        code = 'INVALID_TELEGRAM_DATA',
    ) {
        super(message);
        this.name = 'TelegramLoginError';
        this.status = status;
        this.code = code;
    }
}

export type TelegramMiniAppUser = Record<string, unknown> & { id: number; first_name: string };

// Parse the raw query ourselves: URLSearchParams silently repairs malformed
// percent encoding and must not collapse duplicate (including encoded) keys.
function parseFields(raw: unknown): Map<string, string> {
    if (typeof raw !== 'string' || !raw) throw new TelegramLoginError();
    const fields = new Map<string, string>();
    for (const pair of raw.split('&')) {
        const separator = pair.indexOf('=');
        if (separator < 1) throw new TelegramLoginError();
        let key: string;
        let value: string;
        try {
            key = decodeURIComponent(pair.slice(0, separator).replace(/\+/g, ' '));
            value = decodeURIComponent(pair.slice(separator + 1).replace(/\+/g, ' '));
        } catch {
            throw new TelegramLoginError();
        }
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || /[\r\n\0]/.test(key + value) || fields.has(key)) {
            throw new TelegramLoginError();
        }
        fields.set(key, value);
    }
    return fields;
}

function verifyFields(raw: unknown, botToken: string | undefined, miniApp: boolean, nowSeconds: number): Map<string, string> {
    if (!botToken?.trim()) {
        throw new TelegramLoginError('Telegram login is not configured', 503, 'TELEGRAM_UNAVAILABLE');
    }
    const fields = parseFields(raw);
    const hash = fields.get('hash');
    if (!hash || !/^[a-fA-F0-9]{64}$/.test(hash)) throw new TelegramLoginError();

    // Both bot-token HMAC flows exclude ONLY hash. In particular, the Mini App
    // signature field remains signed; excluding it belongs to the Ed25519 flow.
    const checkString = [...fields.keys()].filter(key => key !== 'hash').sort()
        .map(key => `${key}=${fields.get(key)}`).join('\n');
    const secret = miniApp
        ? createHmac('sha256', 'WebAppData').update(botToken).digest()
        : createHash('sha256').update(botToken).digest();
    const expected = createHmac('sha256', secret).update(checkString).digest();
    if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) throw new TelegramLoginError();

    const rawDate = fields.get('auth_date');
    const authDate = Number(rawDate);
    if (!rawDate || !/^[1-9]\d*$/.test(rawDate) || !Number.isSafeInteger(authDate)
        || !Number.isSafeInteger(nowSeconds)
        || nowSeconds - authDate > TELEGRAM_AUTH_MAX_AGE_SECONDS
        || authDate - nowSeconds > TELEGRAM_AUTH_FUTURE_TOLERANCE_SECONDS) {
        throw new TelegramLoginError();
    }
    return fields;
}

export function verifyTelegramLoginWidget(
    rawQuery: string,
    botToken: string | undefined,
    nowSeconds = Math.floor(Date.now() / 1000),
): { id: string } {
    const fields = verifyFields(rawQuery, botToken, false, nowSeconds);
    const id = fields.get('id');
    if (!id || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) || !fields.get('first_name')) {
        throw new TelegramLoginError();
    }
    return { id };
}

export function verifyTelegramMiniApp(
    initData: unknown,
    botToken: string | undefined,
    nowSeconds = Math.floor(Date.now() / 1000),
): TelegramMiniAppUser {
    const fields = verifyFields(initData, botToken, true, nowSeconds);
    let user: unknown;
    try {
        user = JSON.parse(fields.get('user') || '');
    } catch {
        throw new TelegramLoginError();
    }
    if (!user || typeof user !== 'object' || Array.isArray(user)) throw new TelegramLoginError();
    const candidate = user as Record<string, unknown>;
    if (typeof candidate.id !== 'number' || !Number.isSafeInteger(candidate.id) || candidate.id <= 0
        || typeof candidate.first_name !== 'string' || !candidate.first_name
        || ['last_name', 'username', 'photo_url'].some(key => candidate[key] !== undefined && typeof candidate[key] !== 'string')) {
        throw new TelegramLoginError();
    }
    return candidate as TelegramMiniAppUser;
}
