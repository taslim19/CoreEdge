"use client";

import React, { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import './home.css';
import {
    Upload, Copy, Check, Zap, Shield, Globe,
    QrCode, Code2, ArrowRight, ExternalLink,
    Image as ImageIcon, Sun, Moon, MessageSquare,
    LayoutDashboard, Link2, Infinity as InfinityIcon,
    FileUp, Database, Share2, Github, ArrowUpRight,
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
    const [scrolled, setScrolled] = useState(false);
    const [apiTab, setApiTab] = useState<ApiTab>('curl');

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

        const onScroll = () => setScrolled(window.scrollY > 12);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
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

    const copyToClipboard = useCallback((text: string) => {
        const performCopy = () => {
            setCopied(true);
            setShowToast(true);
            setTimeout(() => {
                setCopied(false);
                setShowToast(false);
            }, 2000);
        };

        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(performCopy);
        } else {
            const textArea = document.createElement('textarea');
            textArea.value = text;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            performCopy();
            document.body.removeChild(textArea);
        }
    }, []);

    const uploadFile = async (file: File) => {
        if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
            alert('Please upload an image or video file');
            return;
        }

        if (file.size > 2 * 1024 * 1024 * 1024) {
            alert('File too large. Max size is 2GB.');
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
            alert(err.message || 'Upload failed');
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
            <header className={`ve-nav ${scrolled ? 'is-scrolled' : ''}`}>
                <div className="ve-nav-inner">
                    <Link href="/" className="ve-brand">
                        <span className="ve-brand-mark">
                            <Zap size={15} strokeWidth={2.6} fill="currentColor" />
                        </span>
                        <span><b>Volt</b><i>Edge</i></span>
                    </Link>

                    <nav className="ve-links">
                        <a href="#features">Features</a>
                        <a href="#how">How it works</a>
                        <a href="#api">API</a>
                        <Link href="/docs">Docs</Link>
                    </nav>

                    <div className="ve-nav-actions">
                        <button
                            className="ve-icon-btn"
                            onClick={toggleTheme}
                            aria-label="Toggle theme"
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>
                        <Link href="/dashboard" className="ve-btn ve-btn--ghost">
                            <LayoutDashboard size={14} />
                            Dashboard
                        </Link>
                        <a href="#upload" className="ve-btn ve-btn--primary">
                            Upload
                            <ArrowRight size={14} />
                        </a>
                    </div>
                </div>
            </header>

            <main>
                {/* ---------------- HERO ---------------- */}
                <section className="ve-hero">
                    <div className="ve-shell">
                        <div className="ve-hero-grid">
                            <motion.div
                                className="ve-hero-copy"
                                initial={{ opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5, ease: [0.2, 0.65, 0.3, 0.9] }}
                            >
                                <div className="ve-eyebrow">
                                    <span className="ve-dot" />
                                    v2 API is live
                                </div>
                                <h1>
                                    Media hosting,<br />
                                    <span className="ve-grad">at the edge.</span>
                                </h1>
                                <p className="ve-hero-sub">
                                    Drop an image or video, get a global link in under a second.
                                    Storage runs on Telegram, metadata on Redis, delivery on a
                                    single <strong>302 redirect</strong>. No buckets, no egress bill.
                                </p>

                                <div className="ve-cta-row">
                                    <a href="#upload" className="ve-btn ve-btn--primary ve-btn--lg">
                                        <Upload size={15} />
                                        Upload a file
                                    </a>
                                    <Link href="/docs" className="ve-btn ve-btn--ghost ve-btn--lg">
                                        Read the API
                                        <ArrowRight size={15} />
                                    </Link>
                                </div>

                                <div className="ve-hero-meta">
                                    <span><Check size={12} /> No account needed</span>
                                    <span><Check size={12} /> Up to 2 GB</span>
                                    <span><Check size={12} /> Images &amp; video</span>
                                </div>
                            </motion.div>

                            <motion.div
                                className="ve-hero-visual"
                                initial={{ opacity: 0, y: 22 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.55, delay: 0.12, ease: [0.2, 0.65, 0.3, 0.9] }}
                            >
                                <div className="ve-upload" id="upload">
                                    <div className="ve-upload-head">
                                        <span className="ve-upload-title">
                                            <Upload size={13} />
                                            New upload
                                        </span>
                                        <span className="ve-upload-state">
                                            <span className={uploading ? 've-dot ve-dot--amber' : 've-dot'} />
                                            {uploading ? 'in flight' : 'ready'}
                                        </span>
                                    </div>

                                    <div className="ve-field">
                                        <span className="ve-field-prefix">voltedge.link/i/</span>
                                        <input
                                            type="text"
                                            placeholder="custom-slug"
                                            value={customId}
                                            onChange={(e) => setCustomId(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                                            aria-label="Custom file name"
                                        />
                                        <span className="ve-field-tag">optional</span>
                                    </div>

                                    <div
                                        className={`ve-drop ${isDragging ? 'is-drag' : ''} ${uploading ? 'is-uploading' : ''}`}
                                        onDragOver={handleDragOver}
                                        onDragLeave={handleDragLeave}
                                        onDrop={handleDrop}
                                        onClick={() => !uploading && document.getElementById('fileInput')?.click()}
                                        role="button"
                                        tabIndex={0}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') document.getElementById('fileInput')?.click();
                                        }}
                                    >
                                        <input
                                            type="file"
                                            id="fileInput"
                                            hidden
                                            accept="image/*,video/*"
                                            onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
                                        />

                                        <div className="ve-drop-inner">
                                            {uploading ? (
                                                <>
                                                    <div className="ve-ring-wrap">
                                                        <svg width="92" height="92">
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
                                                    <div className="ve-drop-icon">
                                                        <FileUp size={20} />
                                                    </div>
                                                    <div className="ve-drop-title">Drop your media here</div>
                                                    <div className="ve-drop-sub">or click to browse your files</div>
                                                    <div className="ve-drop-formats">
                                                        <span className="ve-chip">PNG</span>
                                                        <span className="ve-chip">JPG</span>
                                                        <span className="ve-chip">WEBP</span>
                                                        <span className="ve-chip">MP4</span>
                                                        <span className="ve-chip">2 GB</span>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="ve-upload-foot">
                                        <span>302 edge delivery</span>
                                        <span>no egress fees</span>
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
                                                        <span className="ve-result-kicker">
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

                {/* ---------------- METRICS ---------------- */}
                <div className="ve-metrics">
                    <div className="ve-shell">
                        <div className="ve-metrics-grid">
                            <div className="ve-metric">
                                <div className="ve-metric-value">302 <small>redirect</small></div>
                                <div className="ve-metric-label">Bytes never touch the origin</div>
                            </div>
                            <div className="ve-metric">
                                <div className="ve-metric-value">∞ <small>storage</small></div>
                                <div className="ve-metric-label">Backed by a Telegram channel</div>
                            </div>
                            <div className="ve-metric">
                                <div className="ve-metric-value">2 GB <small>max</small></div>
                                <div className="ve-metric-label">Direct-to-storage uploads</div>
                            </div>
                            <div className="ve-metric">
                                <div className="ve-metric-value">v2 <small>api</small></div>
                                <div className="ve-metric-label">Keys, rate limits, webhooks</div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="ve-shell">
                    <div className="ve-stack">
                        <span className="ve-stack-label">Built on</span>
                        <div className="ve-stack-list">
                            <span>Next.js</span><i>/</i>
                            <span>Telegram Bot API</span><i>/</i>
                            <span>Upstash Redis</span><i>/</i>
                            <span>Cloudflare R2</span><i>/</i>
                            <span>Vercel Edge</span>
                        </div>
                    </div>
                </div>

                {/* ---------------- FEATURES ---------------- */}
                <section className="ve-section" id="features">
                    <div className="ve-shell">
                        <div className="ve-section-head">
                            <div>
                                <span className="ve-eyebrow">Why it&apos;s fast</span>
                                <h2>Infrastructure you never have to think about.</h2>
                            </div>
                            <p>
                                No origin servers, no object storage bill, no purge queue.
                                Just a thin edge layer in front of infrastructure that already exists.
                            </p>
                        </div>

                        <div className="ve-bento">
                            <div className="ve-card ve-card--a">
                                <span className="ve-badge-302">HTTP 302</span>
                                <div className="ve-card-icon"><Zap size={16} /></div>
                                <h3>Delivery without the detour</h3>
                                <p>
                                    Every request is answered with a 302 straight to the file.
                                    Your bytes skip our servers entirely, so latency stays flat
                                    no matter how much traffic arrives.
                                </p>
                                <div className="ve-card-visual">
                                    <div className="ve-path">
                                        <span className="ve-node"><i><Share2 size={12} /></i>You</span>
                                        <span className="ve-wire" />
                                        <span className="ve-node is-hot"><i><Zap size={12} /></i>Edge</span>
                                        <span className="ve-wire" />
                                        <span className="ve-node"><i><Database size={12} /></i>Storage</span>
                                        <span className="ve-wire" />
                                        <span className="ve-node"><i><Globe size={12} /></i>Viewer</span>
                                    </div>
                                </div>
                            </div>

                            <div className="ve-card ve-card--b">
                                <div className="ve-card-icon"><InfinityIcon size={16} /></div>
                                <h3>Storage that never fills up</h3>
                                <p>
                                    Objects live in a Telegram channel you control. No buckets to
                                    provision, no capacity planning, no invoice at the end of the month.
                                </p>
                                <div className="ve-card-visual">
                                    <div className="ve-infinity">∞</div>
                                    <div className="ve-card-foot">
                                        <span>0 GB provisioned</span>
                                        <b>free at scale</b>
                                    </div>
                                </div>
                            </div>

                            <div className="ve-card ve-card--c">
                                <div className="ve-card-icon"><Code2 size={16} /></div>
                                <h3>API v2</h3>
                                <p>Keys, rate limits and webhooks. Drop it into a script in minutes.</p>
                                <div className="ve-mini-code">
                                    <span className="c"># authenticated upload</span>{'\n'}
                                    <span className="k">POST</span> /api/v2/upload{'\n'}
                                    <span className="k">X-API-Key:</span> <span className="s">ve_live_•••</span>
                                </div>
                                <div className="ve-card-foot">
                                    <span>REST · JSON</span>
                                    <b>v2 stable</b>
                                </div>
                            </div>

                            <div className="ve-card ve-card--d">
                                <div className="ve-card-icon"><Link2 size={16} /></div>
                                <h3>Links you&apos;d actually share</h3>
                                <p>
                                    Claim a human-readable slug instead of a random hash.
                                    Predictable URLs make great READMEs, decks and QR codes.
                                </p>
                                <div className="ve-url-stack">
                                    <div className="ve-url-row is-active">
                                        <i>/i/</i>
                                        <span>launch-day</span>
                                        <span className="ve-url-tag">custom</span>
                                    </div>
                                    <div className="ve-url-row">
                                        <i>/i/</i>
                                        <span>OGz8Jq2a</span>
                                        <span className="ve-url-tag">auto</span>
                                    </div>
                                    <div className="ve-url-row">
                                        <i>/i/</i>
                                        <span>team-avatar-2026</span>
                                        <span className="ve-url-tag">custom</span>
                                    </div>
                                </div>
                            </div>

                            <div className="ve-card ve-card--e">
                                <div className="ve-card-icon"><QrCode size={16} /></div>
                                <h3>Scan, share, done</h3>
                                <p>Every upload ships with a QR code and view counter. No extra tooling.</p>
                                <div className="ve-tile-row">
                                    <div className="ve-qr-tile">
                                        <QRCodeSVG value="https://voltedge.link/i/demo" size={62} />
                                    </div>
                                    <div className="ve-tile-copy">
                                        <b>QR included</b>
                                        <span>Print it, pin it, put it on a slide.</span>
                                    </div>
                                </div>
                                <div className="ve-card-foot">
                                    <span>views tracked</span>
                                    <b>per asset</b>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ---------------- HOW ---------------- */}
                <section className="ve-section" id="how">
                    <div className="ve-shell">
                        <div className="ve-section-head">
                            <div>
                                <span className="ve-eyebrow">Under the hood</span>
                                <h2>Three steps. One redirect.</h2>
                            </div>
                            <p>
                                The whole pipeline is stateless. Any request can be served from
                                any region without touching a database you have to operate.
                            </p>
                        </div>

                        <div className="ve-steps">
                            <div className="ve-step">
                                <div className="ve-step-num">01</div>
                                <h3>Drop the file</h3>
                                <p>
                                    Drag it into the card above, send it to the bot, or
                                    <code>POST</code> it to the API. Files under 10 MB go through the
                                    server; anything bigger uploads straight to storage.
                                </p>
                            </div>
                            <div className="ve-step">
                                <div className="ve-step-num">02</div>
                                <h3>We pin the object</h3>
                                <p>
                                    The bot forwards your media to the storage channel and writes
                                    the metadata — size, type, slug, timestamp — to Upstash Redis.
                                </p>
                            </div>
                            <div className="ve-step">
                                <div className="ve-step-num">03</div>
                                <h3>Share the link</h3>
                                <p>
                                    Copy the URL, grab the QR, or read it from the JSON endpoint.
                                    Every request after that is a cheap redirect at the edge.
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ---------------- API ---------------- */}
                <section className="ve-section" id="api">
                    <div className="ve-shell">
                        <div className="ve-api-grid">
                            <div className="ve-api-copy">
                                <span className="ve-eyebrow">Developer API</span>
                                <h2>One endpoint. Every upload.</h2>
                                <p>
                                    Anonymous calls work out of the box. Add an API key when you
                                    need higher limits, webhooks, or a record of everything you shipped.
                                </p>
                                <ul className="ve-api-list">
                                    <li><Check size={14} /> API keys with custom rate limits</li>
                                    <li><Check size={14} /> JWT and key auth, both supported</li>
                                    <li><Check size={14} /> Webhooks on upload and delete</li>
                                    <li><Check size={14} /> Versioned, stable JSON responses</li>
                                </ul>
                                <Link href="/docs" className="ve-btn ve-btn--ghost">
                                    Full API reference
                                    <ArrowUpRight size={14} />
                                </Link>
                            </div>

                            <div className="ve-code-window">
                                <div className="ve-code-head">
                                    <div className="ve-code-dots">
                                        <i /><i /><i />
                                    </div>
                                    <div className="ve-code-tabs">
                                        {(['curl', 'node', 'response'] as ApiTab[]).map((tab) => (
                                            <button
                                                key={tab}
                                                className={apiTab === tab ? 'is-active' : ''}
                                                onClick={() => setApiTab(tab)}
                                            >
                                                {tab === 'curl' ? 'cURL' : tab === 'node' ? 'Node' : '200 OK'}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="ve-code-body" dangerouslySetInnerHTML={{ __html: codeViews[apiTab] }} />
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
                        <span className="ve-eyebrow">
                            <span className="ve-dot" />
                            No signup required
                        </span>
                        <h2>Your next upload belongs at the edge.</h2>
                        <p>
                            The card at the top works right now, without an account. Add a key
                            when you want limits, webhooks and history.
                        </p>
                        <div className="ve-cta-row">
                            <a href="#upload" className="ve-btn ve-btn--primary ve-btn--lg">
                                <Upload size={15} />
                                Upload a file
                            </a>
                            <Link href="/dashboard" className="ve-btn ve-btn--ghost ve-btn--lg">
                                Create an account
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
                                    <span className="ve-brand-mark">
                                        <Zap size={15} strokeWidth={2.6} fill="currentColor" />
                                    </span>
                                    <span><b>Volt</b><i>Edge</i></span>
                                </Link>
                                <p>
                                    Edge media hosting on infrastructure that already exists.
                                    Upload fast, pay nothing, share anywhere.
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
