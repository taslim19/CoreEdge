import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getStoredImage, hasSharedImageDatabase, ImageAlreadyExistsError, saveImage } from './db';

type Version = 'v1' | 'v2';
const MAX_BYTES = 2 * 1024 ** 3;
const TTL = 3600;
const namespacePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const bucketPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/;
const idPattern = /^[a-z0-9-]{1,80}$/;
const keyPattern = /^uploads\/v[12]\/[a-f0-9]{40}$/;
// No HTML or SVG served inline from the application origin.
const mediaTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/tiff', 'image/heic', 'image/heif', 'video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg', 'video/ogg', 'video/x-matroska', 'video/x-msvideo', 'video/3gpp', 'video/x-m4v', 'video/x-ms-wmv', 'video/3gpp2']);

export type HFImageRecord = {
    id: string;
    created_at: number;
    telegram_file_id: string;
    storage_type: 'hf';
    storage_bucket: string;
    storage_key: string;
    metadata: { size: number; type: string; version: Version };
    user_id?: string;
};

type Ticket = { id: string; bucket: string; key: string; size: number; type: string; version: Version; owner: string; exp: number };

export class HFUploadError extends Error {
    constructor(public status: number, public code: string, message: string) {
        super(message);
    }
}

export function hfWritesEnabled(): boolean {
    return process.env.UPLOAD_STORAGE_PROVIDER === 'hf';
}

function unavailable(): HFUploadError {
    return new HFUploadError(503, 'HF_UNAVAILABLE', 'Hugging Face storage is unavailable.');
}
function badTicket(): HFUploadError {
    return new HFUploadError(400, 'INVALID_UPLOAD_TOKEN', 'Upload session is invalid or expired. Start a new upload.');
}
function taken(): HFUploadError {
    return new HFUploadError(409, 'LINK_EXISTS', 'This link name is already in use. Choose another name.');
}

function readClient(namespace: string): S3Client {
    const accessKeyId = process.env.HF_S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.HF_S3_SECRET_ACCESS_KEY?.trim();
    if (!namespacePattern.test(namespace) || !accessKeyId || !secretAccessKey) throw unavailable();
    return new S3Client({
        endpoint: `https://${namespace}.s3.hf.co`, region: 'us-east-1', forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
        requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    });
}

function writeBucket(): string {
    const ns = process.env.HF_S3_NAMESPACE?.trim().toLowerCase() ?? '';
    const name = process.env.HF_S3_BUCKET?.trim() ?? '';
    if (!namespacePattern.test(ns) || !bucketPattern.test(name) || !hasSharedImageDatabase()) throw unavailable();
    return `${ns}/${name}`;
}
function target(bucket: string) {
    const parts = bucket.split('/');
    if (parts.length !== 2 || !bucketPattern.test(parts[1])) throw unavailable();
    return { client: readClient(parts[0]), Bucket: parts[1] };
}

function ticketSecret(): string {
    const secret = process.env.HF_UPLOAD_SIGNING_SECRET?.trim();
    if (!secret || secret.length < 32) throw unavailable();
    return secret;
}
function signature(payload: string): Buffer {
    return createHmac('sha256', ticketSecret()).update('voltedge-hf-upload:').update(payload).digest();
}
function sign(value: Ticket): string {
    const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${payload}.${signature(payload).toString('base64url')}`;
}
function verify(token: unknown, version: Version, owner?: string): Ticket {
    if (typeof token !== 'string' || token.length > 2048 || !/^[\w-]+\.[\w-]+$/.test(token)) throw badTicket();
    const [payload, supplied] = token.split('.');
    const mac = Buffer.from(supplied, 'base64url');
    const expected = signature(payload);
    if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) throw badTicket();
    let t: Ticket;
    try { t = JSON.parse(Buffer.from(payload, 'base64url').toString()); }
    catch { throw badTicket(); }
    if (!t || t.version !== version || t.owner !== (owner ?? '') || !Number.isSafeInteger(t.exp) ||
        t.exp <= Math.floor(Date.now() / 1000) || !idPattern.test(t.id) || !keyPattern.test(t.key) ||
        !Number.isSafeInteger(t.size) || t.size < 1 || t.size > MAX_BYTES || !mediaTypes.has(t.type)) throw badTicket();
    return t;
}

function media(size: unknown, type: unknown): { size: number; type: string } {
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1) {
        throw new HFUploadError(400, 'INVALID_FILE_SIZE', 'File size must be a positive integer.');
    }
    if (size > MAX_BYTES) throw new HFUploadError(413, 'FILE_TOO_LARGE', 'File exceeds the 2 GB limit.');
    if (typeof type !== 'string' || !mediaTypes.has(type.toLowerCase())) {
        throw new HFUploadError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Choose a supported image or video file.');
    }
    return { size, type: type.toLowerCase() };
}

async function newTicket(input: Record<string, unknown>, version: Version, owner?: string): Promise<Ticket> {
    const { size, type } = media(input.fileSize, input.contentType);
    const custom = input.customId;
    if (custom != null && (typeof custom !== 'string' || custom.length > 80)) {
        throw new HFUploadError(400, 'INVALID_LINK_NAME', 'Use a link name of up to 80 characters.');
    }
    const id = typeof custom === 'string' && custom ? custom.toLowerCase().replace(/[^a-z0-9-]/g, '-') : randomBytes(9).toString('hex');
    const bucket = writeBucket();
    if (await getStoredImage(id)) throw taken();
    return { id, bucket, key: `uploads/${version}/${randomBytes(20).toString('hex')}`, size, type, version,
        owner: owner ?? '', exp: Math.floor(Date.now() / 1000) + TTL };
}

export async function beginHFUpload(input: Record<string, unknown>, version: Version, owner?: string) {
    ticketSecret();
    const t = await newTicket(input, version, owner);
    const { client, Bucket } = target(t.bucket);
    let uploadUrl: string;
    try {
        uploadUrl = await getSignedUrl(client, new PutObjectCommand({ Bucket, Key: t.key,
            ContentType: t.type, ContentLength: t.size, IfNoneMatch: '*' }), {
            expiresIn: TTL, signableHeaders: new Set(['content-type', 'content-length', 'if-none-match']),
        });
        const signed = new URL(uploadUrl).searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? [];
        if (!['content-type', 'content-length', 'if-none-match'].every(h => signed.includes(h))) throw unavailable();
    } catch { throw unavailable(); }
    finally { client.destroy(); }
    return { id: t.id, objectKey: t.key, uploadUrl, uploadToken: sign(t), provider: 'hf' as const };
}

function toRecord(t: Ticket, createdAt = Date.now()): HFImageRecord {
    return { id: t.id, created_at: createdAt, telegram_file_id: t.key, storage_type: 'hf',
        storage_bucket: t.bucket, storage_key: t.key, metadata: { size: t.size, type: t.type, version: t.version },
        ...(t.owner ? { user_id: t.owner } : {}) };
}

async function persist(t: Ticket): Promise<{ record: HFImageRecord; created: boolean }> {
    const record = toRecord(t);
    let created: boolean;
    try { created = await saveImage(record, 'web', t.owner || undefined); }
    catch (e) {
        if (e instanceof ImageAlreadyExistsError) throw taken();
        throw unavailable();
    }
    if (created) return { record, created };
    const stored = await getStoredImage(t.id);
    if (!stored || stored.storage_type !== 'hf' || stored.storage_bucket !== t.bucket || stored.storage_key !== t.key) throw taken();
    return { record: toRecord(t, stored.created_at), created };
}

export async function finishHFUpload(token: unknown, version: Version, owner?: string) {
    const t = verify(token, version, owner);
    const { client, Bucket } = target(t.bucket);
    try {
        const head = await client.send(new HeadObjectCommand({ Bucket, Key: t.key }), { abortSignal: AbortSignal.timeout(15_000) });
        if (head.ContentLength !== t.size || head.ContentType?.toLowerCase() !== t.type) {
            throw new HFUploadError(409, 'UPLOAD_MISMATCH', 'Stored media does not match the upload session.');
        }
    } catch (e) {
        if (e instanceof HFUploadError) throw e;
        if (typeof e === 'object' && e && '$metadata' in e && (e.$metadata as { httpStatusCode?: number }).httpStatusCode === 404) {
            throw new HFUploadError(409, 'UPLOAD_NOT_FOUND', 'The file has not reached storage. Retry the upload.');
        }
        throw unavailable();
    } finally { client.destroy(); }
    return persist(t);
}

export async function storeHFUpload(file: Blob, customId: unknown, version: Version, owner?: string) {
    if (!(file instanceof Blob)) throw new HFUploadError(400, 'MISSING_FILE', 'Choose a file to upload.');
    // App-server multipart parsing is for small files only. Direct uploads bypass it.
    if (file.size > 10 * 1024 ** 2) throw new HFUploadError(413, 'DIRECT_UPLOAD_REQUIRED', 'Use the upload init and complete endpoints for files over 10 MB.');
    const t = await newTicket({ fileSize: file.size, contentType: file.type, customId }, version, owner);
    const { client, Bucket } = target(t.bucket);
    try {
        await client.send(new PutObjectCommand({ Bucket, Key: t.key, Body: Buffer.from(await file.arrayBuffer()),
            ContentType: t.type, ContentLength: t.size, IfNoneMatch: '*' }), { abortSignal: AbortSignal.timeout(30_000) });
    } catch { throw unavailable(); }
    finally { client.destroy(); }
    return (await persist(t)).record;
}

export async function streamHFObject(bucket: string, key: string, contentType: string, range: string | null, signal: AbortSignal): Promise<Response> {
    if (!keyPattern.test(key) || !mediaTypes.has(contentType)) return new Response('Unsupported media', { status: 415 });
    if (range && !/^bytes=(\d+-\d*|-\d+)$/.test(range)) return new Response('Invalid byte range', { status: 416 });
    const { client, Bucket } = target(bucket);
    let signed: string;
    try {
        signed = await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), { expiresIn: 60 });
    } finally { client.destroy(); }
    // Follow the provider's CDN redirect server-side; never expose the signed gateway URL.
    const response = await fetch(signed, { headers: range ? { Range: range } : undefined, cache: 'no-store', signal });
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Type': contentType, 'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges' });
    if (!response.ok || !response.body) {
        await response.body?.cancel();
        const contentRange = response.headers.get('content-range');
        if (response.status === 416 && contentRange) headers.set('Content-Range', contentRange);
        headers.set('Content-Type', 'text/plain');
        const status = response.status === 416 ? 416 : response.status === 404 ? 404 : 502;
        return new Response(status === 416 ? 'Invalid byte range' : 'Media unavailable', { status, headers });
    }
    for (const h of ['content-length', 'content-range', 'accept-ranges']) {
        const v = response.headers.get(h);
        if (v && (h !== 'content-length' || !response.headers.get('content-encoding'))) headers.set(h, v);
    }
    return new Response(response.body, { status: response.status, headers });
}
