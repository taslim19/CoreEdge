import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME;
const R2_PUBLIC_BASE_URL = process.env.R2_PUBLIC_BASE_URL;

let r2Client: S3Client | null = null;

function getR2Client(): S3Client {
  if (!r2Client) {
    if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
      throw new Error('Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.');
    }

    r2Client = new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      // Presigned PUTs do not have a body available for optional checksum generation.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    });
  }

  return r2Client;
}

export function isR2Configured(): boolean {
  return !!(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET_NAME);
}

export async function uploadToR2(file: Blob, key: string, contentType?: string): Promise<string> {
  if (!R2_BUCKET_NAME) {
    throw new Error('R2_BUCKET_NAME is not set');
  }

  const client = getR2Client();
  const arrayBuffer = await file.arrayBuffer();

  await client.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      Body: Buffer.from(arrayBuffer),
      ContentType: contentType || 'application/octet-stream',
    })
  );

  if (R2_PUBLIC_BASE_URL) {
    // If user configured a public base URL (e.g. https://files.example.com)
    return `${R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`;
  }

  // Fallback: direct R2 URL (requires bucket to be public)
  return `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET_NAME}/${key}`;
}

export function r2UploadBucket(): string {
  if (!R2_BUCKET_NAME) throw new Error('R2_BUCKET_NAME is not set');
  return R2_BUCKET_NAME;
}

export async function createR2PresignedUrl(
  key: string,
  contentType?: string,
  expiresInSeconds: number = 3600,
  session?: { bucket: string; size: number }
): Promise<{ uploadUrl: string; publicUrl?: string }> {
  const bucket = session?.bucket ?? r2UploadBucket();
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType || 'application/octet-stream',
    ...(session ? { ContentLength: session.size, IfNoneMatch: '*' } : {}),
  });
  const requiredHeaders = ['content-type', 'content-length', 'if-none-match'];
  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: expiresInSeconds,
    ...(session ? { signableHeaders: new Set(requiredHeaders) } : {}),
  });
  if (session) {
    const signed = new URL(uploadUrl).searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? [];
    if (!requiredHeaders.every(header => signed.includes(header))) {
      throw new Error('R2 upload URL did not bind the required headers');
    }
  }
  const publicUrl = R2_PUBLIC_BASE_URL
    ? `${R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`
    : session ? undefined : `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${bucket}/${key}`;
  return { uploadUrl, publicUrl };
}

export async function headR2Object(bucket: string, key: string) {
  return getR2Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }), {
    abortSignal: AbortSignal.timeout(15_000),
  });
}

export async function downloadFromR2(key: string, range?: { start: number; end: number }, bucket = r2UploadBucket()): Promise<{ blob: Blob; contentType: string; contentLength: number }> {
  const client = getR2Client();
  
  const commandParams: any = {
    Bucket: bucket,
    Key: key,
  };
  
  // Add Range header if specified (for video streaming)
  if (range) {
    commandParams.Range = `bytes=${range.start}-${range.end}`;
  }

  const command = new GetObjectCommand(commandParams);
  const response = await client.send(command);
  
  if (!response.Body) {
    throw new Error('Failed to download file from R2');
  }

  const contentType = response.ContentType || 'application/octet-stream';
  const contentLength = response.ContentLength || 0;

  // Use transformToWebStream for better compatibility
  const stream = response.Body.transformToWebStream();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  
  // Combine all chunks into a single Uint8Array
  const totalLength = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  
  return {
    blob: new Blob([combined], { type: contentType }),
    contentType,
    contentLength: contentLength || combined.length
  };
}
