import { NextRequest, NextResponse } from 'next/server';
import { isR2Configured } from '@/lib/r2';
import { rateLimit } from '@/lib/db';
import { beginR2Upload, R2UploadError } from '@/lib/r2-upload';
import { beginHFUpload, hfWritesEnabled, HFUploadError } from '@/lib/hf-storage';

export function GET() {
    const hf = hfWritesEnabled();
    return NextResponse.json({ provider: hf ? 'hf' : 'legacy', directThreshold: hf ? 0 : 10 * 1024 * 1024 }, {
        headers: { 'Cache-Control': 'no-store' }
    });
}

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

    const useHF = hfWritesEnabled();
    if (!useHF && !isR2Configured()) {
        return NextResponse.json({
            success: false,
            error: { code: 'R2_NOT_CONFIGURED', message: 'Direct uploads are not available. R2 is not configured.' }
        }, { status: 503 });
    }

    try {
        let body: unknown;
        try { body = await req.json(); }
        catch { throw new R2UploadError(400, 'INVALID_REQUEST', 'Expected a JSON object.'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new R2UploadError(400, 'INVALID_REQUEST', 'Expected a JSON object.');
        }
        if (useHF) {
            const upload = await beginHFUpload(body as Record<string, unknown>, 'v1');
            const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ||
                (req.headers.get('host') ? `http://${req.headers.get('host')}` : '');
            return NextResponse.json({
                success: true,
                data: { ...upload, publicUrl: `${baseUrl}/i/${upload.id}` }
            });
        }

        const upload = await beginR2Upload(body as Record<string, unknown>, 'v1');
        return NextResponse.json({ success: true, data: upload });
    } catch (error: unknown) {
        if (error instanceof HFUploadError || error instanceof R2UploadError) {
            return NextResponse.json({
                success: false,
                error: { code: error.code, message: error.message }
            }, { status: error.status });
        }
        console.error('Upload initialization failed');
        return NextResponse.json({
            success: false,
            error: { code: 'INTERNAL_ERROR', message: 'Failed to initialize upload' }
        }, { status: 500 });
    }
}
