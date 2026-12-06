"use client";

import React, { useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import './home.css';
import {
    Copy, Check, QrCode, ArrowRight, ExternalLink, Sun, Moon, MessageSquare, History,
    File as FileIcon, Image as ImageIcon, Video
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';

interface HistoryItem {
    id: string;
    url: string;
    timestamp: number;
    name?: string;
    contentType?: string;
}

function UploadPreview({ url, contentType }: { url: string; contentType?: string }) {
    const [failed, setFailed] = useState(false);
    const isImage = contentType?.startsWith('image/');
    const Icon = isImage ? ImageIcon : contentType?.startsWith('video/') ? Video : FileIcon;

    return (
        <span className="ve-preview" aria-hidden="true">
            <Icon size={20} />
            {isImage && !failed && (
                <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
            )}
        </span>
    );
}

const EXAMPLE_URL = 'https://voltedge.link/i/launch-reel';

async function browserUploadSettings() {
    try {
        const response = await fetch('/api/v1/upload/init', { cache: 'no-store' });
        const data = await response.json();
        return data?.provider === 'hf' && Number.isSafeInteger(data.directThreshold) && data.directThreshold >= 0
            ? data.directThreshold as number
            : 10 * 1024 * 1024;
    } catch {
        return 10 * 1024 * 1024;
    }
}

export default function Home() {
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [result, setResult] = useState<HistoryItem | null>(null);
    const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
    const [customId, setCustomId] = useState('');
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [showQr, setShowQr] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [showToast, setShowToast] = useState(false);
    const [theme, setTheme] = useState<'dark' | 'light'>('light');
    const [isTelegram, setIsTelegram] = useState(false);
    const [uploadName, setUploadName] = useState('');
    const fileInput = useRef<HTMLInputElement>(null);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [copyError, setCopyError] = useState<string | null>(null);
    const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    }, []);

    useEffect(() => {
        try {
            const savedHistory: unknown = JSON.parse(localStorage.getItem('voltedge_history') || '[]');
            if (Array.isArray(savedHistory)) {
                setHistory(savedHistory.filter((item): item is HistoryItem => {
                    if (!item || typeof item.id !== 'string' || typeof item.url !== 'string' ||
                        typeof item.timestamp !== 'number' || !Number.isFinite(item.timestamp) ||
                        (item.name !== undefined && typeof item.name !== 'string') ||
                        (item.contentType !== undefined && typeof item.contentType !== 'string')) return false;
                    try {
                        const url = new URL(item.url, window.location.origin);
                        return url.protocol === 'http:' || url.protocol === 'https:';
                    } catch { return false; }
                }).slice(0, 5));
            }
        } catch { console.warn('Recent upload history could not be loaded.'); }

        const savedTheme = localStorage.getItem('voltedge_theme') as 'dark' | 'light';
        if (savedTheme === 'dark' || savedTheme === 'light') {
            setTheme(savedTheme);
            document.documentElement.setAttribute('data-theme', savedTheme);
        } else {
            document.documentElement.setAttribute('data-theme', 'light');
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
        const newHistory = [item, ...history.filter(previous => previous.id !== item.id)].slice(0, 5);
        setHistory(newHistory);
        try {
            localStorage.setItem('voltedge_history', JSON.stringify(newHistory));
        } catch { console.warn('Recent upload history could not be saved on this device.'); }
    };

    const copyToClipboard = useCallback(async (text: string) => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
        setCopiedUrl(null);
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
            setCopiedUrl(text);
            setShowToast(true);
            copyTimer.current = setTimeout(() => {
                setCopiedUrl(null);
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

        setUploadName(file.name);
        setUploading(true);
        setUploadProgress(0);
        setResult(null);
        setShowQr(false);

        try {
            const directThreshold = await browserUploadSettings();
            if (file.size > directThreshold) {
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

                const { id, uploadUrl, publicUrl, objectKey, provider, uploadToken } = initData.data;

                setUploadProgress(10);
                await new Promise<void>((resolve, reject) => {
                    const xhr = new XMLHttpRequest();

                    xhr.open('PUT', uploadUrl, true);
                    xhr.setRequestHeader('Content-Type', file.type);
                    if (provider === 'hf') xhr.setRequestHeader('If-None-Match', '*');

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
                        storageUrl: publicUrl,
                        ...(uploadToken ? { uploadToken } : {})
                    })
                });

                const completeData = await completeResponse.json();
                if (!completeData.success) {
                    throw new Error(completeData.error?.message || 'Failed to complete upload');
                }

                setUploadProgress(100);
                const data = completeData.data;
                const item: HistoryItem = { id: data.id, url: data.url, timestamp: Date.now(), name: file.name, contentType: file.type };
                setResult(item);
                saveToHistory(item);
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
                            const item: HistoryItem = { id: data.id, url: data.url, timestamp: Date.now(), name: file.name, contentType: file.type };
                            setResult(item);
                            saveToHistory(item);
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

    const openPicker = () => {
        if (!uploading) fileInput.current?.click();
    };

    return (
        <div className="ve">
            <header className="cobalt-nav">
                <div className="cobalt-nav-inner ve-nav-inner">
                    <Link href="/" className="cobalt-brand">VoltEdge</Link>
                    <nav className="cobalt-nav-links" aria-label="Main navigation">
                        <a href="#upload" aria-current="page">Upload</a>
                        <Link href="/dashboard">Dashboard</Link>
                        <Link href="/docs">Docs</Link>
                    </nav>
                    <button
                        type="button"
                        className="cobalt-theme"
                        onClick={toggleTheme}
                        aria-label="Toggle theme"
                        aria-pressed={theme === 'dark'}
                    >
                        {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
                    </button>
                </div>
            </header>

            <main id="main-content" tabIndex={-1}>
                <section className="ve-hero" aria-labelledby="ve-headline">
                    <div className="cobalt-wrap ve-hero-grid">
                        <h1 id="ve-headline">Files in.<br />Links out.</h1>
                        <p>Upload up to 2 GB. Get a direct URL you can share or use in your app.</p>
                    </div>
                </section>

                <section className="ve-upload" id="upload" aria-labelledby="ve-upload-heading">
                    <div className="cobalt-wrap">
                        <div className="ve-upload-head">
                            <h2 id="ve-upload-heading">Upload a file</h2>
                            <span className="ve-limit">2 GB max</span>
                        </div>
                        <input
                            ref={fileInput}
                            id="fileInput"
                            type="file"
                            hidden
                            disabled={uploading}
                            accept="image/*,video/*"
                            onChange={(e) => {
                                const file = e.currentTarget.files?.[0];
                                e.currentTarget.value = '';
                                if (file) handleUpload(file);
                            }}
                        />
                        <div
                            className={`ve-drop${isDragging ? ' is-drag' : ''}${uploading ? ' is-uploading' : ''}`}
                            onDragOver={(e) => { if (uploading) { e.preventDefault(); return; } handleDragOver(e); }}
                            onDragLeave={handleDragLeave}
                            onDrop={(e) => { if (uploading) { e.preventDefault(); return; } handleDrop(e); }}
                            onClick={openPicker}
                        >
                            <div>
                                <h3>Drop your media here</h3>
                                <p>Or choose a file from your device.</p>
                            </div>
                            <button
                                type="button"
                                className="ve-button ve-choose"
                                disabled={uploading}
                                aria-describedby="ve-upload-formats"
                                onClick={(e) => { e.stopPropagation(); openPicker(); }}
                            >
                                Choose file
                            </button>
                            <span id="ve-upload-formats" className="ve-sr-only">Accepts images and videos up to 2 GB.</span>
                        </div>

                        <div className="ve-field">
                            <label htmlFor="custom-name">Custom link name (optional)</label>
                            <input
                                id="custom-name"
                                type="text"
                                placeholder="e.g. launch-reel"
                                value={customId}
                                disabled={uploading}
                                autoCapitalize="none"
                                spellCheck={false}
                                aria-describedby="custom-name-help"
                                onChange={(e) => setCustomId(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                            />
                            <p className="ve-sr-only" id="custom-name-help">Letters, numbers and hyphens. Leave blank for an automatic link.</p>
                        </div>
                    </div>
                </section>

                <section className="ve-output" aria-labelledby="ve-output-heading">
                    <div className="cobalt-wrap">
                        <h2 id="ve-output-heading">What you get</h2>
                        <p className="ve-sr-only" role="status">
                            {uploading ? 'Uploading' : result && !uploadError ? 'Link ready' : ''}
                        </p>
                        {uploading && (
                            <div className="ve-card ve-state ve-state--loading">
                                <h3>Uploading</h3>
                                <div
                                    className="ve-state-detail"
                                    role="progressbar"
                                    aria-label={`Uploading ${uploadName}`}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={uploadProgress ?? 0}
                                >
                                    {uploadName} · {uploadProgress ?? 0}%
                                </div>
                            </div>
                        )}
                        {uploadError && (
                            <div className="ve-card ve-state ve-state--error">
                                <div role="alert">
                                    <h3>Upload failed</h3>
                                    <p className="ve-state-detail">{uploadError}</p>
                                </div>
                                <button type="button" className="ve-button" onClick={openPicker}>Try again</button>
                            </div>
                        )}
                        {result && (
                            <div className="ve-card ve-state ve-state--ready">
                                <div className="ve-result-body">
                                    <UploadPreview key={result.url} url={result.url} contentType={result.contentType} />
                                    <div>
                                        <h3>Link ready</h3>
                                        <p className="ve-result-name">{result.name || 'Uploaded file'}</p>
                                        <a className="ve-result-url" href={result.url} target="_blank" rel="noopener noreferrer">
                                            {displayUrl(result.url)}
                                        </a>
                                    </div>
                                </div>
                                <div className="ve-result-actions">
                                    <button type="button" className="ve-button" onClick={() => copyToClipboard(result.url)}>
                                        {copiedUrl === result.url ? 'Copied' : 'Copy link'}
                                    </button>
                                    <button
                                        type="button"
                                        className="ve-button ve-icon-button"
                                        onClick={() => setShowQr(!showQr)}
                                        aria-label="Show QR code"
                                        aria-expanded={showQr}
                                        aria-controls="ve-result-qr"
                                    >
                                        <QrCode size={16} aria-hidden="true" />
                                    </button>
                                    <a className="ve-button ve-icon-button" href={result.url} target="_blank" rel="noopener noreferrer" aria-label="Open link">
                                        <ExternalLink size={16} aria-hidden="true" />
                                    </a>
                                </div>
                                <div className="ve-qr" id="ve-result-qr" hidden={!showQr}>
                                    {showQr && <QRCodeSVG value={result.url} size={140} title="QR code for your upload link" />}
                                </div>
                            </div>
                        )}
                        {!uploading && !uploadError && !result && (
                            <div className="ve-card ve-example">
                                <div>
                                    <p className="ve-example-name">Example · launch-reel.mp4</p>
                                    <code className="ve-example-url">{displayUrl(EXAMPLE_URL)}</code>
                                </div>
                                <button
                                    type="button"
                                    className="ve-button"
                                    onClick={() => copyToClipboard(EXAMPLE_URL)}
                                >
                                    {copiedUrl === EXAMPLE_URL ? 'Copied' : 'Copy link'}
                                </button>
                            </div>
                        )}
                        {copyError && <p className="ve-card ve-copy-error" role="alert">{copyError}</p>}

                        <Link href="/docs" className="ve-api-link">
                            Uploading from code? Read the API docs <ArrowRight size={14} aria-hidden="true" />
                        </Link>

                        {history.length > 0 && (
                            <div className="ve-history">
                                <button
                                    type="button"
                                    className="ve-button"
                                    aria-expanded={isHistoryOpen}
                                    aria-controls="ve-history-list"
                                    onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                                >
                                    <History size={14} aria-hidden="true" />
                                    {isHistoryOpen ? 'Hide recent uploads' : `Recent uploads (${history.length})`}
                                </button>
                                <ul className="ve-card ve-history-list" id="ve-history-list" hidden={!isHistoryOpen}>
                                    {history.map((item) => (
                                        <li className="ve-history-row" key={item.id}>
                                            <UploadPreview url={item.url} contentType={item.contentType} />
                                            <div className="ve-history-file">
                                                <a className="ve-history-name" href={item.url} target="_blank" rel="noopener noreferrer">
                                                    {item.name || 'Uploaded file'}
                                                </a>
                                                {!item.name && <span className="ve-history-note">Filename wasn’t saved for this older upload.</span>}
                                            </div>
                                            <span className="ve-history-time">
                                                {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                            <button
                                                type="button"
                                                className="ve-button ve-icon-button"
                                                onClick={() => copyToClipboard(item.url)}
                                                aria-label={`Copy link for ${item.name || 'uploaded file'}`}
                                            >
                                                {copiedUrl === item.url ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        {isTelegram && (
                            <a href="https://t.me/voltedgebot" target="_blank" rel="noopener noreferrer" className="ve-card ve-bot">
                                <MessageSquare size={18} aria-hidden="true" />
                                <span><strong>Prefer Telegram?</strong><br />Upload straight from the bot</span>
                                <ArrowRight size={15} aria-hidden="true" />
                            </a>
                        )}
                    </div>
                </section>
            </main>

            <footer className="ve-footer">
                <div className="cobalt-wrap ve-footer-grid">
                    <div className="ve-footer-intro">
                        <Link href="/" className="cobalt-brand">VoltEdge</Link>
                        <p>Upload images and videos. Share a direct link.</p>
                    </div>
                    <nav className="ve-footer-group" aria-label="Product links">
                        <h2>Product</h2>
                        <a href="#upload">Upload</a>
                        <Link href="/dashboard">Dashboard</Link>
                        <Link href="/docs">API docs</Link>
                    </nav>
                    <nav className="ve-footer-group" aria-label="Open source links">
                        <h2>Open source</h2>
                        <a href="https://github.com/taslim19/CoreEdge">GitHub</a>
                        <a href="https://github.com/taslim19/CoreEdge#readme">Self-hosting</a>
                        <a href="https://github.com/taslim19/CoreEdge/issues">Report an issue</a>
                    </nav>
                    <nav className="ve-footer-group" aria-label="Community links">
                        <h2>Community</h2>
                        <a href="https://t.me/voltedgebot">Telegram bot</a>
                        <a href="https://t.me/Hunter_Update">Updates</a>
                        <a href="https://t.me/Hunter_Supports">Support</a>
                    </nav>
                </div>
                <div className="cobalt-wrap">
                    <div className="ve-footer-meta">
                        <span>VoltEdge</span>
                        <a href="https://github.com/taslim19/CoreEdge/blob/main/LICENSE">MIT license</a>
                    </div>
                </div>
            </footer>

            <AnimatePresence>
                {showToast && (
                    <motion.div
                        className="ve-card ve-toast"
                        role="status"
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 12 }}
                    >
                        <Check size={14} aria-hidden="true" />
                        Copied to clipboard
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
