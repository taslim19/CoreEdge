import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getStoredImage, hasSharedImageDatabase, ImageAlreadyExistsError, saveImage } from './db';
import { createR2PresignedUrl, headR2Object, r2UploadBucket } from './r2';

type Version = 'v1' | 'v2';
const MAX_BYTES = 2 * 1024 ** 3;
const TTL = 3600;
const mediaTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/tiff', 'image/heic', 'image/heif', 'video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg', 'video/ogg', 'video/x-matroska', 'video/x-msvideo', 'video/3gpp', 'video/x-m4v', 'video/x-ms-wmv', 'video/3gpp2']);
type Ticket = { provider: 'r2'; id: string; bucket: string; key: string; publicUrl?: string; size: number; type: string; version: Version; owner: string; exp: number };
export type R2ImageRecord = {
    id: string;
    created_at: number;
    telegram_file_id: string;
    storage_type: 'r2';
    storage_bucket: string;
    storage_key: string;
    storage_url?: string;
    metadata: { size: number; type: string; version: Version };
    user_id?: string;
};

export class R2UploadError extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
}
const unavailable = () => new R2UploadError(503, 'R2_UNAVAILABLE', 'R2 direct upload storage is unavailable.');
const badTicket = () => new R2UploadError(400, 'INVALID_UPLOAD_TOKEN', 'Upload session is invalid or expired. Start a new upload.');
const taken = () => new R2UploadError(409, 'LINK_EXISTS', 'This link name is already in use. Choose another name.');

// HF tickets already in flight retain their original two-segment format. Never
// use the current write provider (or a client provider field) to route completion.
export function uploadTokenProvider(token: unknown): 'r2' | 'hf' {
    if (typeof token !== 'string' || token.length > 4096) throw badTicket();
    if (/^r2\.[\w-]+\.[\w-]+$/.test(token)) return 'r2';
    if (/^[\w-]+\.[\w-]+$/.test(token)) return 'hf';
    throw badTicket();
}

function secret(): string {
    const value = process.env.R2_UPLOAD_SIGNING_SECRET?.trim();
    if (!value || Buffer.byteLength(value, 'utf8') < 32 || !hasSharedImageDatabase()) throw unavailable();
    return value;
}
function signature(payload: string): Buffer {
    return createHmac('sha256', secret()).update('voltedge-r2-upload:').update(payload).digest();
}
function sign(ticket: Ticket): string {
    const payload = Buffer.from(JSON.stringify(ticket)).toString('base64url');
    return `r2.${payload}.${signature(payload).toString('base64url')}`;
}
function verify(token: unknown, version: Version, owner?: string): Ticket {
    if (uploadTokenProvider(token) !== 'r2') throw badTicket();
    const [, payload, supplied] = (token as string).split('.');
    const mac = Buffer.from(supplied, 'base64url');
    const expected = signature(payload);
    if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) throw badTicket();
    let t: Ticket;
    try { t = JSON.parse(Buffer.from(payload, 'base64url').toString()); }
    catch { throw badTicket(); }
    if (!t || t.provider !== 'r2' || t.version !== version || t.owner !== (owner ?? '') ||
        !Number.isSafeInteger(t.exp) || t.exp <= Math.floor(Date.now() / 1000) ||
        typeof t.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(t.id) ||
        typeof t.bucket !== 'string' || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(t.bucket) ||
        typeof t.key !== 'string' || !new RegExp(`^signed-uploads/${version}/[a-f0-9]{40}$`).test(t.key) ||
        !Number.isSafeInteger(t.size) || t.size < 1 || t.size > MAX_BYTES || !mediaTypes.has(t.type)) throw badTicket();
    if (t.publicUrl !== undefined) {
        if (typeof t.publicUrl !== 'string' || t.publicUrl.length > 2048) throw badTicket();
        try {
            const url = new URL(t.publicUrl);
            if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
                !url.pathname.endsWith(`/${t.key}`)) throw badTicket();
        } catch { throw badTicket(); }
    }
    return t;
}

export async function beginR2Upload(input: Record<string, unknown>, version: Version, owner?: string) {
    secret();
    const { fileSize, contentType, customId } = input;
    if (typeof fileSize !== 'number' || !Number.isSafeInteger(fileSize) || fileSize < 1) {
        throw new R2UploadError(400, 'INVALID_FILE_SIZE', 'File size must be a positive integer.');
    }
    if (fileSize > MAX_BYTES) throw new R2UploadError(413, 'FILE_TOO_LARGE', 'File exceeds the 2 GB limit.');
    if (typeof contentType !== 'string' || !mediaTypes.has(contentType.toLowerCase())) {
        throw new R2UploadError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Choose a supported image or video file.');
    }
    if (customId != null && (typeof customId !== 'string' || customId.length > 80)) {
        throw new R2UploadError(400, 'INVALID_LINK_NAME', 'Use a link name of up to 80 characters.');
    }
    const id = typeof customId === 'string' && customId ? customId.toLowerCase().replace(/[^a-z0-9-]/g, '-') : randomBytes(9).toString('hex');
    if (await getStoredImage(id)) throw taken();
    const bucket = r2UploadBucket();
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) throw unavailable();
    // Legacy multipart writers only address uploads/{version}/{sanitizedId}.
    // Keep signed objects outside that namespace so those unconditional PUTs
    // cannot replace content after this session's HEAD verification.
    const key = `signed-uploads/${version}/${randomBytes(20).toString('hex')}`;
    let urls: { uploadUrl: string; publicUrl?: string };
    try { urls = await createR2PresignedUrl(key, contentType.toLowerCase(), TTL, { bucket, size: fileSize }); }
    catch { throw unavailable(); }
    const ticket: Ticket = { provider: 'r2', id, bucket, key, publicUrl: urls.publicUrl, size: fileSize,
        type: contentType.toLowerCase(), version, owner: owner ?? '', exp: Math.floor(Date.now() / 1000) + TTL };
    const uploadToken = sign(ticket);
    // Catch invalid public URL configuration before a client uploads anything.
    verify(uploadToken, version, owner);
    return { id, objectKey: key, ...urls, uploadToken, provider: 'r2' as const };
}

function toRecord(t: Ticket, createdAt = Date.now()): R2ImageRecord {
    return { id: t.id, created_at: createdAt, telegram_file_id: t.key, storage_type: 'r2', storage_bucket: t.bucket,
        storage_key: t.key, ...(t.publicUrl ? { storage_url: t.publicUrl } : {}), metadata: { size: t.size, type: t.type, version: t.version },
        ...(t.owner ? { user_id: t.owner } : {}) };
}

export async function finishR2Upload(token: unknown, version: Version, owner?: string) {
    const t = verify(token, version, owner);
    try {
        const head = await headR2Object(t.bucket, t.key);
        if (head.ContentLength !== t.size || head.ContentType?.toLowerCase() !== t.type) {
            throw new R2UploadError(409, 'UPLOAD_MISMATCH', 'Stored media does not match the upload session.');
        }
    } catch (e) {
        if (e instanceof R2UploadError) throw e;
        if (typeof e === 'object' && e && '$metadata' in e && (e.$metadata as { httpStatusCode?: number }).httpStatusCode === 404) {
            throw new R2UploadError(409, 'UPLOAD_NOT_FOUND', 'The file has not reached storage. Retry the upload.');
        }
        throw unavailable();
    }
    const record = toRecord(t);
    let created: boolean;
    try { created = await saveImage(record, 'web', t.owner || undefined); }
    catch (e) {
        if (e instanceof ImageAlreadyExistsError) throw taken();
        throw unavailable();
    }
    if (created) return { record, created };
    const stored = await getStoredImage(t.id);
    if (!stored || stored.storage_type !== 'r2' || stored.storage_bucket !== t.bucket || stored.storage_key !== t.key) throw taken();
    return { record: toRecord(t, stored.created_at), created };
}
