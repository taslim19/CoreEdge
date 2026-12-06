import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, getUserWebhooks, triggerWebhook } from '@/lib/db';
import { sendLog } from '@/lib/telegram';
import { authenticateRequest } from '@/lib/auth';
import { finishHFUpload, HFUploadError } from '@/lib/hf-storage';
import { finishR2Upload, R2UploadError, uploadTokenProvider } from '@/lib/r2-upload';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
    // Authenticate request (optional - supports both API key and JWT)
    const auth = await authenticateRequest(req);

    // Determine rate limit based on authentication
    const ip = req.headers.get('x-forwarded-for') || 'anonymous';
    let rateLimitKey: string;
    let rateLimitValue: number;
    let rateLimitWindow: number;

    if (auth?.apiKey) {
        rateLimitKey = `upload:apikey:${auth.apiKey.id}`;
        rateLimitValue = auth.apiKey.rate_limit || 100;
        rateLimitWindow = 60;
    } else if (auth?.userId) {
        rateLimitKey = `upload:user:${auth.userId}`;
        rateLimitValue = 50;
        rateLimitWindow = 60;
    } else {
        rateLimitKey = `upload:${ip}`;
        rateLimitValue = 20;
        rateLimitWindow = 60;
    }

    const limit = await rateLimit(rateLimitKey, rateLimitValue, rateLimitWindow);

    if (!limit.success) {
        return NextResponse.json({
            success: false,
            error: {
                code: 'RATE_LIMIT_EXCEEDED',
                message: `Too many uploads. Try again in ${limit.remaining === 0 ? 'a minute' : 'a moment'}.`
            }
        }, {
            status: 429,
            headers: {
                'X-RateLimit-Limit': (limit.limit ?? rateLimitValue).toString(),
                'X-RateLimit-Remaining': (limit.remaining ?? 0).toString()
            }
        });
    }

    const headers = {
        'X-RateLimit-Limit': (limit.limit ?? rateLimitValue).toString(),
        'X-RateLimit-Remaining': (limit.remaining ?? 0).toString()
    };

    try {
        let body: unknown;
        try { body = await req.json(); }
        catch { throw new R2UploadError(400, 'INVALID_REQUEST', 'Expected a JSON object.'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new R2UploadError(400, 'INVALID_REQUEST', 'Expected a JSON object.');
        }
        const token = (body as Record<string, unknown>).uploadToken;
        // Both providers' outstanding tickets survive write-provider changes.
        const provider = uploadTokenProvider(token);
        if (provider === 'hf') {
            const { record, created } = await finishHFUpload(token, 'v2', auth?.userId);
            const { id, created_at, metadata, user_id } = record;
            const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ||
                (req.headers.get('host') ? `http://${req.headers.get('host')}` : '');
            const publicUrl = `${baseUrl}/i/${id}`;

            if (created) {
                const authInfo = auth?.apiKey ? `API Key: ${auth.apiKey.prefix}...` : user_id ? `User: ${user_id}` : 'Anonymous';
                await sendLog(`🌐 <b>New API v2 Direct Upload (HF)</b>\n\n${authInfo}\nType: ${metadata.type}\nSize: ${(metadata.size / 1024 / 1024).toFixed(2)} MB\nLink: ${publicUrl}`)
                    .catch(() => console.error('HF v2 completion log failed'));

                if (user_id) {
                    try {
                        const webhooks = await getUserWebhooks(user_id);
                        for (const webhook of webhooks) {
                            await triggerWebhook(webhook, 'upload', {
                                id,
                                url: publicUrl,
                                size: metadata.size,
                                type: metadata.type,
                                created_at
                            }).catch(() => console.error('HF v2 completion webhook failed'));
                        }
                    } catch {
                        console.error('HF v2 completion webhook lookup failed');
                    }
                }
            }

            return NextResponse.json({
                success: true,
                data: {
                    id,
                    url: publicUrl,
                    direct_url: `${publicUrl}.jpg`,
                    timestamp: created_at,
                    authenticated: !!auth
                }
            }, { headers });
        }

        const { record, created } = await finishR2Upload(token, 'v2', auth?.userId);
        const { id, metadata: { size: fileSize, type: contentType } } = record;

        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ||
            (req.headers.get('host') ? `http://${req.headers.get('host')}` : '');

        const publicUrl = `${baseUrl}/i/${id}`;

        const authInfo = auth?.apiKey ? `API Key: ${auth.apiKey.prefix}...` : auth?.userId ? `User: ${auth.userId}` : 'Anonymous';
        if (created) {
            await sendLog(`🌐 <b>New API v2 Direct Upload (R2)</b>\n\n${authInfo}\nType: ${contentType}\nSize: ${(fileSize / 1024 / 1024).toFixed(2)} MB\nLink: ${publicUrl}`)
                .catch(() => console.error('R2 v2 completion log failed'));
        }

        if (created && auth?.userId) {
            try {
                const webhooks = await getUserWebhooks(auth.userId);
                for (const webhook of webhooks) {
                    await triggerWebhook(webhook, 'upload', {
                        id,
                        url: publicUrl,
                        size: fileSize,
                        type: contentType,
                        created_at: record.created_at
                    }).catch(() => console.error('R2 v2 completion webhook failed'));
                }
            } catch {
                console.error('R2 v2 completion webhook lookup failed');
            }
        }

        return NextResponse.json({
            success: true,
            data: {
                id,
                url: publicUrl,
                direct_url: `${baseUrl}/i/${id}.jpg`,
                timestamp: record.created_at,
                authenticated: !!auth
            }
        }, { headers });
    } catch (error: unknown) {
        if (error instanceof HFUploadError || error instanceof R2UploadError) {
            return NextResponse.json({
                success: false,
                error: { code: error.code, message: error.message }
            }, { status: error.status });
        }
        console.error('Upload complete failed');
        return NextResponse.json({
            success: false,
            error: { code: 'INTERNAL_ERROR', message: 'Failed to complete upload' }
        }, { status: 500 });
    }
}
