import { NextRequest, NextResponse } from 'next/server';
import { getImage } from '@/lib/db';
import { getTelegramFileUrl } from '@/lib/telegram';
import { streamHFObject } from '@/lib/hf-storage';
import { renderMediaViewer } from '@/lib/media-viewer';

export const runtime = 'nodejs';

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id: rawId } = await params;

    const hasExtension = rawId.includes('.');
    const id = hasExtension ? rawId.split('.')[0] : rawId;

    try {
        const record = await getImage(id);

        if (!record) {
            return new NextResponse('Image not found', { status: 404 });
        }

        // Detect TelegramBot to serve raw content for better previews
        const userAgent = req.headers.get('user-agent') || '';
        const isTelegramBot = userAgent.toLowerCase().includes('telegrambot');

        // Get file URL based on storage type
        const storageType = record.storage_type;
        const storageUrl = record.storage_url;

        let fileUrl = '';
        if (storageType === 'r2') {
            fileUrl = storageUrl || '';
        } else if (storageType !== 'hf') {
            fileUrl = await getTelegramFileUrl(record.telegram_file_id);
        }

        const proxyImage = async () => {
            if (storageType === 'hf') {
                if (!record.storage_bucket || !record.storage_key) {
                    return new NextResponse('Media unavailable', { status: 502 });
                }
                try {
                    return await streamHFObject(record.storage_bucket, record.storage_key,
                        record.metadata?.type, req.headers.get('range'), req.signal);
                } catch {
                    // Do not log or return provider URLs or credentials.
                    return new NextResponse('Media unavailable', { status: 502 });
                }
            }
            try {
                const headers = new Headers();
                headers.set('Cache-Control', 'public, max-age=31536000, immutable');
                
                // Always add CORS headers for video playback
                const origin = req.headers.get('origin') || req.headers.get('referer')?.split('/').slice(0, 3).join('/') || '*';
                headers.set('Access-Control-Allow-Origin', origin === '*' ? '*' : origin);
                headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
                headers.set('Access-Control-Allow-Headers', 'Range, Content-Type');
                headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
                headers.set('Accept-Ranges', 'bytes');
                
                // Support range requests for video streaming
                const rangeHeader = req.headers.get('range');
                let blob: Blob;
                let contentType: string;
                let totalSize: number;
                
                if (storageType === 'r2') {
                    // Use R2 download helper for direct access
                    const { downloadFromR2 } = await import('@/lib/r2');
                    const objectKey = (record as any).telegram_file_id; // R2 object key is stored here
                    
                    // Get file size from metadata (we already have it stored)
                    totalSize = record.metadata?.size || 0;
                    contentType = record.metadata?.type || 'application/octet-stream';
                    
                    if (rangeHeader && totalSize > 0) {
                        // Parse range request
                        const parts = rangeHeader.replace(/bytes=/, '').split('-');
                        const start = parseInt(parts[0], 10);
                        const end = parts[1] ? parseInt(parts[1], 10) : (totalSize - 1);
                        const actualEnd = Math.min(end, totalSize - 1);
                        
                        // Download only the requested range
                        const rangeResult = await downloadFromR2(objectKey, { start, end: actualEnd }, record.storage_bucket);
                        blob = rangeResult.blob;
                        contentType = rangeResult.contentType || contentType;
                        
                        headers.set('Content-Type', contentType);
                        headers.set('Content-Range', `bytes ${start}-${actualEnd}/${totalSize}`);
                        headers.set('Content-Length', blob.size.toString());
                        
                        return new NextResponse(blob, { 
                            status: 206, 
                            headers 
                        });
                    } else {
                        // Full file download
                        const result = await downloadFromR2(objectKey, undefined, record.storage_bucket);
                        blob = result.blob;
                        contentType = result.contentType || contentType;
                        totalSize = result.contentLength || totalSize || blob.size;
                    }
                } else {
                    // Fetch from Telegram
                    const response = await fetch(fileUrl, rangeHeader ? {
                        headers: { Range: rangeHeader }
                    } : {});
                    
                    if (!response.ok) {
                        throw new Error(`Failed to fetch file: ${response.statusText}`);
                    }
                    
                    blob = await response.blob();
                    contentType = response.headers.get('Content-Type') || record.metadata?.type || 'image/jpeg';
                    totalSize = parseInt(response.headers.get('Content-Length') || '0', 10) || blob.size;
                    
                    // Handle range response from Telegram
                    if (response.status === 206 && rangeHeader) {
                        const contentRange = response.headers.get('Content-Range');
                        if (contentRange) {
                            headers.set('Content-Range', contentRange);
                        }
                        headers.set('Content-Type', contentType);
                        headers.set('Content-Length', blob.size.toString());
                        return new NextResponse(blob, { 
                            status: 206, 
                            headers 
                        });
                    }
                }
                
                headers.set('Content-Type', contentType);
                headers.set('Content-Length', totalSize.toString());
                return new NextResponse(blob, { headers });
            } catch (error: any) {
                console.error('Proxy error:', error);
                return new NextResponse(`Error loading file: ${error.message}`, { 
                    status: 500,
                    headers: { 'Content-Type': 'text/plain' }
                });
            }
        };

        const accept = req.headers.get('accept') || '';
        if (hasExtension || (!accept.includes('text/html') && !isTelegramBot)) {
            return proxyImage();
        }

        return new NextResponse(renderMediaViewer({ ...record, id }), {
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
            },
        });
    } catch (error) {
        console.error('Redirection error:', error);
        return new NextResponse('Internal server error', { status: 500 });
    }
}
