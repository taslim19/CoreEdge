import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/db';
import { sendLog, uploadToTelegram, sendMessage } from '@/lib/telegram';
import { downloadFromR2 } from '@/lib/r2';
import { finishHFUpload, HFUploadError } from '@/lib/hf-storage';
import { finishR2Upload, R2UploadError, uploadTokenProvider } from '@/lib/r2-upload';

export async function POST(req: NextRequest) {
    const ip = req.headers.get('x-forwarded-for') || 'anonymous';
    const limit = await rateLimit(`upload:${ip}`, 20, 60);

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
                'X-RateLimit-Limit': (limit.limit ?? 20).toString(),
                'X-RateLimit-Remaining': (limit.remaining ?? 0).toString()
            }
        });
    }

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
            const { record, created } = await finishHFUpload(token, 'v1');
            const { id, created_at, metadata } = record;
            const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ||
                (req.headers.get('host') ? `http://${req.headers.get('host')}` : '');
            const publicUrl = `${baseUrl}/i/${id}`;

            if (created) {
                await sendLog(`📦 <b>New Web Direct Upload (HF)</b>\n\nID: ${id}\nType: ${metadata.type}\nSize: ${(metadata.size / 1024 / 1024).toFixed(2)} MB\nLink: ${publicUrl}`)
                    .catch(() => console.error('HF v1 completion log failed'));
            }

            return NextResponse.json({
                success: true,
                data: { id, url: publicUrl, direct_url: `${publicUrl}.jpg`, timestamp: created_at }
            });
        }

        const { record, created } = await finishR2Upload(token, 'v1');
        const { id, telegram_file_id: objectKey, metadata: { size: fileSize, type: contentType } } = record;

        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ||
            (req.headers.get('host') ? `http://${req.headers.get('host')}` : '');

        const publicUrl = `${baseUrl}/i/${id}`;

        // Forward to Telegram chat
        // Telegram has file size limits: Photos 10MB, Videos 50MB, Documents 50MB
        // For files larger than these limits, send a notification message instead
        const TELEGRAM_PHOTO_LIMIT = 10 * 1024 * 1024; // 10MB
        const TELEGRAM_VIDEO_LIMIT = 50 * 1024 * 1024; // 50MB
        const TELEGRAM_ANIMATION_LIMIT = 50 * 1024 * 1024; // 50MB

        let mediaType: 'photo' | 'animation' | 'video' = 'photo';
        if (contentType.startsWith('video/')) mediaType = 'video';
        if (contentType === 'image/gif') mediaType = 'animation';

        const getTelegramLimit = () => {
            if (mediaType === 'photo') return TELEGRAM_PHOTO_LIMIT;
            if (mediaType === 'video') return TELEGRAM_VIDEO_LIMIT;
            if (mediaType === 'animation') return TELEGRAM_ANIMATION_LIMIT;
            return TELEGRAM_VIDEO_LIMIT; // Default
        };

        const telegramLimit = getTelegramLimit();
        const isFileTooLarge = fileSize > telegramLimit;

        const forwardToTelegram = async () => {
            try {
                if (isFileTooLarge) {
                    // File is too large for Telegram - send notification message instead
                    console.log(`[Telegram Forward] File too large (${(fileSize / 1024 / 1024).toFixed(2)} MB > ${(telegramLimit / 1024 / 1024).toFixed(0)} MB), sending notification only`);
                    const chatId = process.env.TELEGRAM_CHAT_ID;
                    if (chatId) {
                        try {
                            console.log(`[Telegram Forward] Sending notification to chat ${chatId}...`);
                            await sendMessage(
                                chatId,
                                `📦 <b>Large File Uploaded via Web (R2)</b>\n\n` +
                                `Type: ${contentType}\n` +
                                `Size: ${(fileSize / 1024 / 1024).toFixed(2)} MB\n` +
                                `ID: <code>${id}</code>\n\n` +
                                `🔗 <a href="${publicUrl}">View File</a>\n\n` +
                                `<i>File too large for Telegram upload (limit: ${(telegramLimit / 1024 / 1024).toFixed(0)}MB). Stored in R2 only.</i>`,
                                'HTML'
                            );
                            console.log(`[Telegram Forward] ✅ Notification sent successfully`);
                        } catch (msgError: any) {
                            console.error(`[Telegram Forward] ❌ Failed to send notification:`, msgError);
                        }
                    } else {
                        console.error(`[Telegram Forward] ❌ TELEGRAM_CHAT_ID not configured`);
                    }
                    await sendLog(`📦 <b>Large File Upload (R2 Only)</b>\n\nID: ${id}\nType: ${contentType}\nSize: ${(fileSize / 1024 / 1024).toFixed(2)} MB\nLink: ${publicUrl}`);
                } else {
                    // File is within Telegram limits - upload it
                    console.log(`[Telegram Forward] Starting for ${id}, size: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);
                    const result = await downloadFromR2(objectKey, undefined, record.storage_bucket);
                    const fileBlob = result.blob;
                    console.log(`[Telegram Forward] Downloaded from R2, size: ${(fileBlob.size / 1024 / 1024).toFixed(2)} MB`);

                    console.log(`[Telegram Forward] Uploading to Telegram as ${mediaType}...`);
                    await uploadToTelegram(
                        fileBlob,
                        `upload_${id}`,
                        `📦 <b>Uploaded via Web (R2)</b>\n\nType: ${contentType}\nSize: ${(fileSize / 1024 / 1024).toFixed(2)} MB\nLink: ${publicUrl}`,
                        mediaType
                    );
                    console.log(`[Telegram Forward] ✅ Success for ${id}`);
                    await sendLog(`✅ <b>R2 Upload & Telegram Forward Complete</b>\n\nID: ${id}\nType: ${contentType}\nSize: ${(fileSize / 1024 / 1024).toFixed(2)} MB\nLink: ${publicUrl}`);
                }
            } catch (telegramError: any) {
                console.error(`[Telegram Forward] ❌ Failed for ${id}:`, telegramError);
                await sendLog(`⚠️ <b>R2 Upload Complete</b> (Telegram forward failed)\n\nID: ${id}\nType: ${contentType}\nSize: ${(fileSize / 1024 / 1024).toFixed(2)} MB\nError: ${telegramError.message || String(telegramError)}\nLink: ${publicUrl}`);
            }
        };

        // For files <50MB, wait for Telegram notification/upload to complete
        // For larger files, do it async (don't block response)
        const shouldWaitForTelegram = fileSize < 50 * 1024 * 1024;

        if (created && shouldWaitForTelegram) {
            await forwardToTelegram();
        } else if (created) {
            forwardToTelegram().catch(err => {
                console.error('[Telegram Forward] Unhandled error:', err);
            });
        }

        return NextResponse.json({
            success: true,
            data: {
                id,
                url: publicUrl,
                direct_url: `${baseUrl}/i/${id}.jpg`,
                timestamp: record.created_at
            }
        });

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
