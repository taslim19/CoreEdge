"use client";

import React, { useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { handleTabKeyDown } from '@/lib/tab-navigation';
import './home.css';
import {
    Upload, Copy, Check,
    QrCode, ArrowRight, ExternalLink,
    Image as ImageIcon, Sun, Moon, MessageSquare,
    LayoutDashboard, Link2,
    FileUp, Github, ArrowUpRight,
    History
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';

interface HistoryItem {
    id: string;
    url: string;
    timestamp: number;
}

type ApiTab = 'curl' | 'node' | 'response';

export default function Home() {
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [result, setResult] = useState<{ id: string; url: string } | null>(null);
    const [copied, setCopied] = useState(false);
    const [customId, setCustomId] = useState('');
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [showQr, setShowQr] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [showToast, setShowToast] = useState(false);
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [isTelegram, setIsTelegram] = useState(false);
    const [apiTab, setApiTab] = useState<ApiTab>('curl');
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [copyError, setCopyError] = useState<string | null>(null);
    const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    }, []);

    useEffect(() => {
        const savedHistory = localStorage.getItem('voltedge_history');
        if (savedHistory) {
            try { setHistory(JSON.parse(savedHistory)); } catch (e) { console.error('Failed to load history', e); }
        }

        const savedTheme = localStorage.getItem('voltedge_theme') as 'dark' | 'light';
        if (savedTheme) {
            setTheme(savedTheme);
            document.documentElement.setAttribute('data-theme', savedTheme);
        } else {
            document.documentElement.setAttribute('data-theme', 'dark');
        }

        if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.initData) {
            setIsTelegram(true);
        }

    }, []);

    const toggleTheme = () => {
        const newTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(newTheme);
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('voltedge_theme', newTheme);
    };

    const saveToHistory = (item: HistoryItem) => {
        const newHistory = [item, ...history].slice(0, 5);
        setHistory(newHistory);
        localStorage.setItem('voltedge_history', JSON.stringify(newHistory));
    };

    const copyToClipboard = useCallback(async (text: string) => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
        setCopied(false);
        setShowToast(false);
        setCopyError(null);

        try {
            if (navigator.clipboard) {
                await navigator.clipboard.writeText(text);
            } else {
                const previousFocus = document.activeElement;
                const textArea = document.createElement('textarea');
                textArea.value = text;
                textArea.readOnly = true;
                textArea.className = 've-copy-fallback';
                document.body.appendChild(textArea);
                try {
                    textArea.select();
                    if (!document.execCommand('copy')) throw new Error('Copy unavailable');
                } finally {
                    textArea.remove();
                    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
                }
            }
            setCopied(true);
            setShowToast(true);
            copyTimer.current = setTimeout(() => {
                setCopied(false);
                setShowToast(false);
                copyTimer.current = null;
            }, 2000);
        } catch {
            setCopyError('Copy was blocked by your browser. Select the link and copy it manually.');
        }
    }, []);

    const uploadFile = async (file: File) => {
        setUploadError(null);
        setCopyError(null);
        if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
            setUploadError('Choose an image or video file to upload.');
            return;
        }

        if (file.size > 2 * 1024 * 1024 * 1024) {
            setUploadError('This file exceeds the 2 GB limit. Choose a smaller file.');
            return;
        }

        setUploading(true);
        setUploadProgress(0);
        setResult(null);
        setShowQr(false);

        const LARGE_FILE_THRESHOLD = 10 * 1024 * 1024;
        const useDirectUpload = file.size > LARGE_FILE_THRESHOLD;

        try {
            if (useDirectUpload) {
                setUploadProgress(5);
                const initResponse = await fetch('/api/v1/upload/init', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fileName: file.name,
                        fileSize: file.size,
                        contentType: file.type,
                        customId: customId || undefined
                    })
                });

                const initData = await initResponse.json();
                if (!initData.success) {
                    throw new Error(initData.error?.message || 'Failed to initialize upload');
                }

                const { id, uploadUrl, publicUrl, objectKey } = initData.data;

                setUploadProgress(10);
                await new Promise<void>((resolve, reject) => {
                    const xhr = new XMLHttpRequest();

                    xhr.open('PUT', uploadUrl, true);
                    xhr.setRequestHeader('Content-Type', file.type);

                    xhr.upload.onprogress = (event) => {
                        if (event.lengthComputable) {
                            const uploadPercent = Math.round((event.loaded / event.total) * 80);
                            setUploadProgress(10 + uploadPercent);
                        }
                    };

                    xhr.onload = () => {
                        if (xhr.status >= 200 && xhr.status < 300) {
                            resolve();
                        } else {
                            reject(new Error(`Upload failed with status ${xhr.status}`));
                        }
                    };

                    xhr.onerror = () => reject(new Error('Network error during upload'));
                    xhr.onabort = () => reject(new Error('Upload aborted'));

                    xhr.send(file);
                });

                setUploadProgress(95);
                const completeResponse = await fetch('/api/v1/upload/complete', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        id,
                        objectKey,
                        fileSize: file.size,
                        contentType: file.type,
                        storageUrl: publicUrl
                    })
                });

                const completeData = await completeResponse.json();
                if (!completeData.success) {
                    throw new Error(completeData.error?.message || 'Failed to complete upload');
                }

                setUploadProgress(100);
                const data = completeData.data;
                setResult(data);
                saveToHistory({ id: data.id, url: data.url, timestamp: Date.now() });
                setCustomId('');
            } else {
                const formData = new FormData();
                formData.append('file', file);
                if (customId) formData.append('customId', customId);

                await new Promise<void>((resolve, reject) => {
                    const xhr = new XMLHttpRequest();

                    xhr.open('POST', '/api/v1/upload', true);

                    xhr.upload.onprogress = (event) => {
                        if (event.lengthComputable) {
                            const percent = Math.round((event.loaded / event.total) * 100);
                            setUploadProgress(percent);
                        }
                    };

                    xhr.onload = () => {
                        try {
                            const json = JSON.parse(xhr.responseText || '{}');
                            if (!json.success) {
                                reject(new Error(json.error?.message || 'Upload failed'));
                                return;
                            }
                            const data = json.data;
                            setResult(data);
                            saveToHistory({ id: data.id, url: data.url, timestamp: Date.now() });
                            setCustomId('');
                            resolve();
                        } catch (err) {
                            reject(err);
                        }
                    };

                    xhr.onerror = () => reject(new Error('Network error during upload'));
                    xhr.onabort = () => reject(new Error('Upload aborted'));

                    xhr.send(formData);
                });
            }
        } catch (err: any) {
            setUploadError(err.message || 'Upload failed. Please try again.');
        } finally {
            setUploading(false);
            setUploadProgress(null);
            setIsDragging(false);
        }
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = () => setIsDragging(false);

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) uploadFile(file);
    };

    const handleUpload = (file: File) => {
        uploadFile(file);
    };

    const displayUrl = (url: string) => url.replace(/^https?:\/\//, '');

    const codeViews: Record<ApiTab, string> = {
        curl: [
            '<span class="c"># Upload with an API key</span>',
            '<span class="k">curl</span> -X POST https://voltedge.link/api/v2/upload \\',
            '  -H <span class="s">"X-API-Key: YOUR_KEY"</span> \\',
            '  -F <span class="s">"file=@cover.png"</span> \\',
            '  -F <span class="s">"customId=launch-day"</span>',
        ].join('\n'),
        node: [
            '<span class="c">// Node 18+ / fetch</span>',
            '<span class="k">const</span> body = <span class="k">new</span> FormData();',
            "body.append(<span class=\"s\">'file'</span>, file);",
            "body.append(<span class=\"s\">'customId'</span>, <span class=\"s\">'launch-day'</span>);",
            '',
            "<span class=\"k\">await</span> fetch(<span class=\"s\">'https://voltedge.link/api/v2/upload'</span>, {",
            "  method: <span class=\"s\">'POST'</span>,",
            "  headers: { <span class=\"s\">'X-API-Key'</span>: key },",
            '  body,',
            '});',
        ].join('\n'),
        response: [
            '{',
            '  <span class="p">"success"</span>: <span class="n">true</span>,',
            '  <span class="p">"data"</span>: {',
            '    <span class="p">"id"</span>: <span class="s">"launch-day"</span>,',
            '    <span class="p">"url"</span>: <span class="s">"https://voltedge.link/i/launch-day"</span>,',
            '    <span class="p">"views"</span>: <span class="n">0</span>,',
            '    <span class="p">"created_at"</span>: <span class="n">1764873600000</span>',
            '  }',
            '}',
        ].join('\n')
    };


    return (
        <div className="ve">
            <header className="ve-nav">
                <div className="ve-nav-inner">
                    <Link href="/" className="ve-brand">
                        <span>VoltEdge</span>
                    </Link>

                    <nav className="ve-links" aria-label="Main navigation">
                        <a href="#features">Features</a>
                        <a href="#api">API</a>
                    </nav>

                    <div className="ve-nav-actions">
                        <button
                            className="ve-icon-btn"
                            onClick={toggleTheme}
                            aria-label="Toggle theme"
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>
                        <Link href="/docs" className="ve-nav-docs">Docs</Link>
                        <Link href="/dashboard" className="ve-btn ve-btn--ghost">
                            <LayoutDashboard size={14} />
                            Dashboard
                        </Link>
                        <a href="#upload" className="ve-btn ve-btn--primary">
                            Upload a file
                            <ArrowRight size={14} />
                        </a>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex={-1}>
                {/* ---------------- HERO ---------------- */}
                <section className="ve-hero">
                    <div className="ve-shell">
                        <div className="ve-hero-grid">
                            <motion.div
                                className="ve-hero-copy"
                                initial={{ opacity: 0.85 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.3 }}
                            >
                                <h1>Media hosting<br />for developers</h1>
                                <p className="ve-hero-sub">
                                    Upload images and video up to 2 GB. Get a shareable link
                                    with a custom name, in your browser or through the API.
                                </p>

                                <div className="ve-cta-row">
                                    <a href="#upload" className="ve-btn ve-btn--primary ve-btn--lg">
                                        <Upload size={15} />
                                        Upload a file
                                    </a>
                                    <Link href="/docs" className="ve-btn ve-btn--ghost ve-btn--lg">
                                        Read API docs
                                        <ArrowRight size={15} />
                                    </Link>
                                </div>

                                <p className="ve-hero-meta">Browser uploads do not require an account.</p>
                            </motion.div>

                            <motion.div
                                className="ve-hero-visual"
                                initial={{ opacity: 0.85, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, ease: [0.2, 0.65, 0.3, 0.9] }}
                            >
                                <div className="ve-upload" id="upload">
                                    <div className="ve-upload-head">
                                        <span className="ve-upload-title">
                                            <Upload size={13} aria-hidden="true" />
                                            New upload
                                        </span>
                                        <span className="ve-upload-state" role="status" aria-live="polite">
                                            <span className={uploading ? 've-dot ve-dot--amber' : 've-dot'} />
                                            {uploading ? 'Uploading' : 'Ready'}
                                        </span>
                                    </div>

                                    <label className="ve-field-label" htmlFor="custom-name">Custom link name <span>(optional)</span></label>
                                    <div className="ve-field">
                                        <span className="ve-field-prefix">voltedge.link/i/</span>
                                        <input
                                            id="custom-name"
                                            type="text"
                                            placeholder="custom-slug"
                                            value={customId}
                                            disabled={uploading}
                                            autoCapitalize="none"
                                            spellCheck={false}
                                            aria-describedby="custom-name-help"
                                            onChange={(e) => setCustomId(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                                        />
                                    </div>

                                    <p className="ve-field-help" id="custom-name-help">Letters, numbers and hyphens. Leave blank for an automatic link.</p>

                                    <div
                                        className={`ve-drop ${isDragging ? 'is-drag' : ''} ${uploading ? 'is-uploading' : ''}`}
                                        onDragOver={(e) => { if (uploading) { e.preventDefault(); return; } handleDragOver(e); }}
                                        onDragLeave={handleDragLeave}
                                        onDrop={(e) => { if (uploading) { e.preventDefault(); return; } handleDrop(e); }}
                                        onClick={() => !uploading && document.getElementById('fileInput')?.click()}
                                        role={uploading ? undefined : 'button'}
                                        tabIndex={uploading ? -1 : 0}
                                        aria-disabled={uploading}
                                        aria-label={uploading ? "Uploading file" : "Choose an image or video to upload"}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                if (!uploading) document.getElementById('fileInput')?.click();
                                            }
                                        }}
                                    >
                                        <input
                                            type="file"
                                            id="fileInput"
                                            hidden
                                            disabled={uploading}
                                            accept="image/*,video/*"
                                            onChange={(e) => {
                                                const file = e.currentTarget.files?.[0];
                                                e.currentTarget.value = '';
                                                if (file) handleUpload(file);
                                            }}
                                        />

                                        <div className="ve-drop-inner">
                                            {uploading ? (
                                                <>
                                                    <div className="ve-ring-wrap" role="progressbar" aria-label="File upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress ?? 0}>
                                                        <svg width="92" height="92" aria-hidden="true">
                                                            <circle className="ve-ring-track" cx="46" cy="46" r="40" strokeWidth="3" />
                                                            <circle
                                                                className="ve-ring-bar"
                                                                cx="46"
                                                                cy="46"
                                                                r="40"
                                                                strokeWidth="3"
                                                                strokeDasharray={2 * Math.PI * 40}
                                                                strokeDashoffset={2 * Math.PI * 40 * (1 - (uploadProgress || 0) / 100)}
                                                            />
                                                        </svg>
                                                        <span className="ve-ring-label">{uploadProgress || 0}%</span>
                                                    </div>
                                                    <div className="ve-drop-title">Uploading to the edge…</div>
                                                    <div className="ve-drop-sub">
                                                        {uploadProgress && uploadProgress > 90 ? 'Writing metadata' : 'Streaming to object storage'}
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <motion.div className="ve-drop-icon" whileHover={{ y: -2 }} transition={{ duration: 0.18 }}>
                                                        <FileUp size={20} />
                                                    </motion.div>
                                                    <div className="ve-drop-title">Drop your media here</div>
                                                    <div className="ve-drop-sub">or click to browse your files</div>
                                                    <div className="ve-drop-formats">
                                                        <span className="ve-chip">PNG</span>
                                                        <span className="ve-chip">JPG</span>
                                                        <span className="ve-chip">WEBP</span>
                                                        <span className="ve-chip">MP4</span>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {uploadError && <p className="ve-feedback-error" role="alert">{uploadError}</p>}
                                    {copyError && <p className="ve-feedback-error" role="alert">{copyError}</p>}

                                    <div className="ve-upload-foot">
                                        <span>Images and video</span>
                                        <span>Up to 2 GB per file</span>
                                    </div>

                                    <AnimatePresence>
                                        {result && (
                                            <motion.div
                                                className="ve-result"
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: 10 }}
                                                transition={{ duration: 0.25 }}
                                            >
                                                <div className="ve-result-top">
                                                    <div className="ve-thumb">
                                                        {/\.(png|jpe?g|webp|gif|avif)$/i.test(result.url) ? (
                                                            <img src={result.url} alt="" />
                                                        ) : (
                                                            <ImageIcon size={15} />
                                                        )}
                                                    </div>
                                                    <div className="ve-result-meta">
                                                        <span className="ve-result-kicker" role="status">
                                                            <Check size={9} strokeWidth={3} />
                                                            Link ready
                                                        </span>
                                                        <a
                                                            className="ve-result-url"
                                                            href={result.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                        >
                                                            {displayUrl(result.url)}
                                                        </a>
                                                    </div>
                                                    <div className="ve-result-actions">
                                                        <button
                                                            className="ve-mini-btn"
                                                            onClick={() => setShowQr(!showQr)}
                                                            aria-label="Show QR code"
                                                            aria-expanded={showQr}
                                                        >
                                                            <QrCode size={14} />
                                                        </button>
                                                        <button
                                                            className="ve-mini-btn"
                                                            onClick={() => copyToClipboard(result.url)}
                                                            aria-label="Copy link"
                                                        >
                                                            {copied ? <Check size={14} /> : <Copy size={14} />}
                                                        </button>
                                                        <a
                                                            className="ve-mini-btn"
                                                            href={result.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            aria-label="Open link"
                                                        >
                                                            <ExternalLink size={14} />
                                                        </a>
                                                    </div>
                                                </div>

                                                {showQr && (
                                                    <motion.div
                                                        className="ve-qr"
                                                        initial={{ opacity: 0, height: 0 }}
                                                        animate={{ opacity: 1, height: 'auto' }}
                                                        style={{ overflow: 'hidden' }}
                                                    >
                                                        <QRCodeSVG value={result.url} size={140} />
                                                    </motion.div>
                                                )}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                    {history.length > 0 && (
                                        <div className="ve-history">
                                            <button
                                                className="ve-history-toggle"
                                                aria-expanded={isHistoryOpen}
                                                onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                                            >
                                                <History size={12} />
                                                {isHistoryOpen ? 'Hide recent uploads' : `Recent uploads (${history.length})`}
                                            </button>

                                            <AnimatePresence>
                                                {isHistoryOpen && (
                                                    <motion.div
                                                        className="ve-history-list"
                                                        initial={{ opacity: 0, height: 0 }}
                                                        animate={{ opacity: 1, height: 'auto' }}
                                                        exit={{ opacity: 0, height: 0 }}
                                                    >
                                                        {history.map((item) => (
                                                            <div className="ve-history-row" key={item.id}>
                                                                <div className="ve-history-thumb">
                                                                    <img src={`/i/${item.id}.jpg`} alt="" />
                                                                </div>
                                                                <span className="ve-history-name">/i/{item.id}</span>
                                                                <span className="ve-history-time">
                                                                    {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                                <button
                                                                    className="ve-mini-btn"
                                                                    onClick={() => copyToClipboard(item.url)}
                                                                    aria-label="Copy link"
                                                                >
                                                                    <Copy size={12} />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    )}
                                </div>

                                {isTelegram && (
                                    <a
                                        href="https://t.me/voltedgebot"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="ve-bot"
                                    >
                                        <span className="ve-bot-icon">
                                            <MessageSquare size={16} fill="currentColor" />
                                        </span>
                                        <span className="ve-bot-text">
                                            <b>Prefer Telegram?</b>
                                            <span>Upload straight from the bot</span>
                                        </span>
                                        <ArrowRight size={15} />
                                    </a>
                                )}
                            </motion.div>
                        </div>
                    </div>
                </section>

                {/* The live upload above is the product visual; no simulated controls. */}
                <section className="ve-section ve-sharing" id="features">
                    <div className="ve-shell ve-sharing-grid">
                        <div className="ve-section-head">
                            <h2>Links made for sharing</h2>
                            <p>Choose a name, send a QR code, or use the URL in your application.</p>
                        </div>
                        <div className="ve-feature-list">
                            <article className="ve-feature-row">
                                <Link2 size={22} aria-hidden="true" />
                                <div><h3>Name your link</h3><p>Set a custom name before uploading, or let VoltEdge generate an ID.</p></div>
                            </article>
                            <article className="ve-feature-row">
                                <QrCode size={22} aria-hidden="true" />
                                <div><h3>Share a QR code</h3><p>Open the QR code beside your uploaded file and share the same link across devices.</p></div>
                            </article>
                            <article className="ve-feature-row">
                                <ArrowUpRight size={22} aria-hidden="true" />
                                <div><h3>Deliver the media</h3><p>A 302 redirect sends each visitor to the stored file, without an extra download page.</p></div>
                            </article>
                        </div>
                    </div>
                </section>

                {/* ---------------- API ---------------- */}
                <section className="ve-section" id="api">
                    <div className="ve-shell">
                        <div className="ve-api-grid">
                            <div className="ve-api-copy">
                                <h2>Media uploads in your code</h2>
                                <p>
                                    Send a file and receive its link as JSON. Use an API key
                                    for authenticated uploads, then manage keys and webhooks in the dashboard.
                                </p>
                                <p className="ve-api-note">In the browser, files over 10 MB upload directly to storage. Progress stays visible while the file transfers.</p>
                                <Link href="/docs" className="ve-btn ve-btn--ghost">
                                    Read API docs
                                    <ArrowUpRight size={14} />
                                </Link>
                            </div>

                            <div className="ve-code-window">
                                <div className="ve-code-head">
                                    <div className="ve-code-tabs" role="tablist" aria-label="Upload API example" onKeyDown={handleTabKeyDown}>
                                        {(['curl', 'node', 'response'] as ApiTab[]).map((tab) => (
                                            <button
                                                key={tab}
                                                className={apiTab === tab ? 'is-active' : ''}
                                                onClick={() => setApiTab(tab)}
                                                id={`home-api-tab-${tab}`}
                                                role="tab"
                                                aria-selected={apiTab === tab}
                                                aria-controls={`home-api-panel-${tab}`}
                                                tabIndex={apiTab === tab ? 0 : -1}
                                            >
                                                {tab === 'curl' ? 'cURL' : tab === 'node' ? 'Node' : '200 OK'}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                {(['curl', 'node', 'response'] as ApiTab[]).map((tab) => (
                                    <div
                                        key={tab}
                                        id={`home-api-panel-${tab}`}
                                        className="ve-code-body"
                                        role="tabpanel"
                                        aria-labelledby={`home-api-tab-${tab}`}
                                        hidden={apiTab !== tab}
                                        tabIndex={0}
                                        dangerouslySetInnerHTML={{ __html: codeViews[tab] }}
                                    />
                                ))}
                                <div className="ve-code-foot">
                                    <span>POST /api/v2/upload</span>
                                    <span>{apiTab === 'response' ? 'application/json' : 'upload · authenticated'}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ---------------- CTA ---------------- */}
                <div className="ve-shell">
                    <section className="ve-cta">
                        <h2>Your next media upload</h2>
                        <p>
                            Upload an image or video without signing up.
                            Use the dashboard to manage API keys and webhooks.
                        </p>
                        <div className="ve-cta-row">
                            <a href="#upload" className="ve-btn ve-btn--primary ve-btn--lg">
                                <Upload size={15} />
                                Upload a file
                            </a>
                            <Link href="/dashboard" className="ve-btn ve-btn--ghost ve-btn--lg">
                                Open dashboard
                                <ArrowRight size={15} />
                            </Link>
                        </div>
                        <div className="ve-cta-note">MIT licensed · self-hostable · open source</div>
                    </section>
                </div>

                {/* ---------------- FOOTER ---------------- */}
                <footer className="ve-footer">
                    <div className="ve-shell">
                        <div className="ve-footer-grid">
                            <div className="ve-footer-brand">
                                <Link href="/" className="ve-brand">
                                    <span>VoltEdge</span>
                                </Link>
                                <p>
                                    Media hosting for images and video.
                                    Upload a file, choose a link, and share it.
                                </p>
                            </div>

                            <div className="ve-footer-cols">
                                <div className="ve-footer-col">
                                    <b>Product</b>
                                    <a href="#upload">Upload</a>
                                    <a href="#features">Features</a>
                                    <Link href="/dashboard">Dashboard</Link>
                                    <Link href="/docs">API docs</Link>
                                </div>
                                <div className="ve-footer-col">
                                    <b>Resources</b>
                                    <a href="https://github.com/taslim19/CoreEdge" target="_blank" rel="noopener noreferrer">
                                        GitHub
                                    </a>
                                    <a href="https://github.com/taslim19/CoreEdge#readme" target="_blank" rel="noopener noreferrer">
                                        Self-hosting
                                    </a>
                                    <a href="https://github.com/taslim19/CoreEdge/issues" target="_blank" rel="noopener noreferrer">
                                        Issues
                                    </a>
                                </div>
                                <div className="ve-footer-col">
                                    <b>Community</b>
                                    <a href="https://t.me/Hunter_Update" target="_blank" rel="noopener noreferrer">Channel</a>
                                    <a href="https://t.me/Hunter_Supports" target="_blank" rel="noopener noreferrer">Support</a>
                                    <a href="https://t.me/voltedgebot" target="_blank" rel="noopener noreferrer">Telegram bot</a>
                                </div>
                            </div>
                        </div>

                        <div className="ve-footer-bottom">
                            <span>© 2026 VoltEdge</span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Github size={11} />
                                Forked from PixEdge · MIT
                            </span>
                        </div>
                    </div>
                </footer>
            </main>

            <AnimatePresence>
                {showToast && (
                    <motion.div
                        className="ve-toast"
                        role="status"
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 12 }}
                    >
                        <span className="ve-toast-check">
                            <Check size={10} strokeWidth={3.5} />
                        </span>
                        Copied to clipboard
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
