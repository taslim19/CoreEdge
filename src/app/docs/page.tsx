'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { handleTabKeyDown } from '@/lib/tab-navigation';
import type { ReactNode } from 'react';
import Link from 'next/link';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Box,
    Check,
    Copy,
    Info,
    Link2,
    ShieldCheck,
    Sun,
    Moon,
} from 'lucide-react';
import './docs.css';

type Language = 'bash' | 'python' | 'javascript' | 'go';
type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type CopyHandler = (text: string, id: string) => void;

const LANGUAGES: Language[] = ['bash', 'python', 'javascript', 'go'];

type NavItem = {
    href: string;
    label: string;
    method?: HttpMethod;
};

type NavGroup = {
    id: string;
    label: string;
    items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
    {
        id: 'getting-started',
        label: 'Getting started',
        items: [{ href: '#getting-started', label: 'Overview' }],
    },
    {
        id: 'authentication',
        label: 'Authentication',
        items: [
            { href: '#authentication', label: 'Overview' },
            { href: '#auth-keys', label: 'Credentials' },
            { href: '#rate-limits', label: 'Rate limits' },
            { href: '#quick-start', label: 'Quick start' },
        ],
    },
    {
        id: 'uploads-v1',
        label: 'Uploads v1',
        items: [
            { href: '#upload', label: '/api/v1/upload', method: 'POST' },
            { href: '#upload-init', label: '/api/v1/upload/init', method: 'POST' },
            { href: '#upload-complete', label: '/api/v1/upload/complete', method: 'POST' },
            { href: '#info', label: '/api/v1/info/[id]', method: 'GET' },
        ],
    },
    {
        id: 'uploads-v2',
        label: 'Uploads v2',
        items: [
            { href: '#v2-upload', label: '/api/v2/upload', method: 'POST' },
            { href: '#v2-upload-init', label: '/api/v2/upload/init', method: 'POST' },
            { href: '#v2-upload-complete', label: '/api/v2/upload/complete', method: 'POST' },
        ],
    },
    {
        id: 'api-keys',
        label: 'API keys',
        items: [
            { href: '#api-keys', label: 'List and create', method: 'GET' },
            { href: '#revoke-key', label: 'Revoke a key', method: 'DELETE' },
        ],
    },
    {
        id: 'webhooks',
        label: 'Webhooks',
        items: [
            { href: '#webhooks', label: 'Overview', method: 'POST' },
            { href: '#webhook-payload', label: 'Payload' },
            { href: '#telegram-bot', label: 'Telegram bot' },
            { href: '#sdk', label: 'SDKs' },
        ],
    },
    {
        id: 'errors',
        label: 'Errors',
        items: [
            { href: '#errors', label: 'Error format' },
            { href: '#error-codes', label: 'Status codes' },
        ],
    },
];

const SPY_IDS: string[] = Array.from(
    new Set(NAV_GROUPS.flatMap((group) => [group.id, ...group.items.map((item) => item.href.slice(1))]))
);

type TocItem = { id: string; label: string; group: string; sub?: boolean };

const TOC: TocItem[] = [
    { id: 'getting-started', label: 'Getting started', group: 'Getting started' },
    { id: 'authentication', label: 'Authentication', group: 'Authentication' },
    { id: 'auth-keys', label: 'Credentials', group: 'Authentication', sub: true },
    { id: 'rate-limits', label: 'Rate limits', group: 'Authentication', sub: true },
    { id: 'quick-start', label: 'Quick start', group: 'Authentication', sub: true },
    { id: 'uploads-v1', label: 'Uploads v1', group: 'Uploads v1' },
    { id: 'upload', label: 'POST /api/v1/upload', group: 'Uploads v1', sub: true },
    { id: 'upload-init', label: 'POST /upload/init', group: 'Uploads v1', sub: true },
    { id: 'upload-complete', label: 'POST /upload/complete', group: 'Uploads v1', sub: true },
    { id: 'info', label: 'GET /api/v1/info/[id]', group: 'Uploads v1', sub: true },
    { id: 'uploads-v2', label: 'Uploads v2', group: 'Uploads v2' },
    { id: 'v2-upload', label: 'POST /api/v2/upload', group: 'Uploads v2', sub: true },
    { id: 'v2-upload-init', label: 'POST /upload/init', group: 'Uploads v2', sub: true },
    { id: 'v2-upload-complete', label: 'POST /upload/complete', group: 'Uploads v2', sub: true },
    { id: 'api-keys', label: 'API keys', group: 'API keys' },
    { id: 'revoke-key', label: 'Revoke a key', group: 'API keys', sub: true },
    { id: 'webhooks', label: 'Webhooks', group: 'Webhooks' },
    { id: 'webhook-payload', label: 'Payload', group: 'Webhooks', sub: true },
    { id: 'telegram-bot', label: 'Telegram bot', group: 'Webhooks', sub: true },
    { id: 'sdk', label: 'SDKs', group: 'Webhooks', sub: true },
    { id: 'errors', label: 'Errors', group: 'Errors' },
    { id: 'error-codes', label: 'Status codes', group: 'Errors', sub: true },
];

function MethodBadge({ method }: { method: HttpMethod }) {
    return <span className={`docs-method docs-method--${method.toLowerCase()}`}>{method}</span>;
}

function Anchor({ id, label }: { id: string; label: string }) {
    return (
        <a className="docs-anchor" href={`#${id}`} aria-label={`Link to ${label}`}>
            <Link2 size={13} aria-hidden="true" />
        </a>
    );
}

function Callout({
    variant = 'note',
    title,
    children,
}: {
    variant?: 'note' | 'warn' | 'success';
    title?: string;
    children: ReactNode;
}) {
    const Icon = variant === 'warn' ? AlertTriangle : variant === 'success' ? ShieldCheck : Info;
    return (
        <div className={`docs-callout${variant === 'note' ? '' : ` docs-callout--${variant}`}`}>
            <Icon size={16} className="docs-callout-icon" aria-hidden="true" />
            <div className="docs-callout-body">
                {title ? <span className="docs-callout-title">{title}</span> : null}
                <p>{children}</p>
            </div>
        </div>
    );
}

function CodeBlock({
    id,
    label,
    code,
    copied,
    onCopy,
}: {
    id: string;
    label: string;
    code: string;
    copied: string | null;
    onCopy: CopyHandler;
}) {
    const isCopied = copied === id;
    return (
        <div className="docs-code">
            <div className="docs-code-head">
                <span className="docs-code-label">{label}</span>
                <button
                    type="button"
                    className={`docs-copy${isCopied ? ' is-copied' : ''}`}
                    onClick={() => onCopy(code, id)}
                    aria-label={isCopied ? 'Copied' : `Copy ${label}`}
                >
                    {isCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                    {isCopied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre tabIndex={0} role="region" aria-label={`${label} code example`}>
                <code>{code}</code>
            </pre>
        </div>
    );
}

function Endpoint({
    method,
    path,
    desc,
    tags,
}: {
    method: HttpMethod;
    path: ReactNode;
    desc: string;
    tags?: string[];
}) {
    return (
        <div className="docs-endpoint">
            <div className="docs-endpoint-head">
                <MethodBadge method={method} />
                <span className="docs-endpoint-path">{path}</span>
            </div>
            <span className="docs-endpoint-desc">{desc}</span>
            {tags && tags.length > 0 ? (
                <div className="docs-endpoint-tags">
                    {tags.map((tag) => (
                        <span className="docs-chip" key={tag}>
                            {tag}
                        </span>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

export default function Docs() {
    const [copied, setCopied] = useState<string | null>(null);
    const [copyStatus, setCopyStatus] = useState('');
    const copyFailed = copyStatus.startsWith('Copy unavailable.');
    const copyTrigger = useRef<HTMLElement | null>(null);
    const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const v1TabsId = useId();
    const v2TabsId = useId();

    useEffect(() => () => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    }, []);
    const [baseUrl, setBaseUrl] = useState('');
    const [activeLang, setActiveLang] = useState<Language>('bash');
    const [activeSection, setActiveSection] = useState('getting-started');
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');

    useEffect(() => {
        setBaseUrl(window.location.origin);

        const savedTheme = localStorage.getItem('voltedge_theme') as 'dark' | 'light' | null;
        const initialTheme = savedTheme || 'dark';
        setTheme(initialTheme);
        document.documentElement.setAttribute('data-theme', initialTheme);
    }, []);

    useEffect(() => {
        const onScroll = () => {
            const threshold = window.scrollY + 132;
            let current = SPY_IDS[0];
            for (const id of SPY_IDS) {
                const element = document.getElementById(id);
                if (!element) continue;
                const top = element.getBoundingClientRect().top + window.scrollY;
                if (top <= threshold) current = id;
            }
            setActiveSection(current);
        };

        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
        };
    }, []);

    const toggleTheme = () => {
        const nextTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
        document.documentElement.setAttribute('data-theme', nextTheme);
        localStorage.setItem('voltedge_theme', nextTheme);
    };

    const copyCode = useCallback<CopyHandler>((text, id) => {
        if (copyTimer.current !== null) clearTimeout(copyTimer.current);
        setCopied(null);
        setCopyStatus('');
        copyTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const done = () => {
            setCopied(id);
            setCopyStatus('Code copied to clipboard.');
            if (copyTimer.current !== null) clearTimeout(copyTimer.current);
            copyTimer.current = setTimeout(() => {
                setCopied(null);
                setCopyStatus('');
                copyTimer.current = null;
            }, 2000);
        };

        const fallbackCopy = () => {
            const textArea = document.createElement('textarea');
            textArea.value = text;
            textArea.setAttribute('readonly', '');
            textArea.style.position = 'fixed';
            textArea.style.top = '-9999px';
            document.body.appendChild(textArea);
            const previousFocus = document.activeElement;
            let succeeded = false;
            try {
                textArea.select();
                succeeded = document.execCommand('copy');
            } catch {
                /* Report unavailable clipboard access without claiming success. */
            } finally {
                document.body.removeChild(textArea);
                if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
            }
            if (succeeded) done();
            else {
                setCopied(null);
                setCopyStatus('Copy unavailable. Select the code and copy it manually.');
            }
        };

        if (navigator.clipboard?.writeText) {
            navigator.clipboard
                .writeText(text)
                .then(done)
                .catch(() => {
                    fallbackCopy();
                });
            return;
        }

        fallbackCopy();
    }, []);

    const base = baseUrl || 'http://localhost:3000';
    const publicBase = baseUrl || 'https://voltedge.link';

    const snippets: Record<Language, string> = {
        bash: `curl -X POST ${base}/api/v1/upload \\
  -F "file=@/path/to/image.jpg" \\
  -F "customId=my-slug"`,
        python: `import requests

url = "${base}/api/v1/upload"
files = {'file': open('image.jpg', 'rb')}
data = {'customId': 'my-slug'}

response = requests.post(url, files=files, data=data)
print(response.json())`,
        javascript: `const formData = new FormData();
formData.append('file', imageFile);
formData.append('customId', 'my-slug');

const res = await fetch('${base}/api/v1/upload', {
  method: 'POST',
  body: formData
});

const data = await res.json();
console.log(data);`,
        go: `package main

import (
    "bytes"
    "io"
    "mime/multipart"
    "net/http"
    "os"
)

func main() {
    url := "${base}/api/v1/upload"
    // ... setup multipart/form-data request ...
    // Full example omitted for brevity
}`,
    };

    const v2Snippets: Record<Language, string> = {
        bash: `curl -X POST ${base}/api/v2/upload \\
  -H "X-API-Key: px_your_key" \\
  -F "file=@/path/to/image.jpg" \\
  -F "customId=my-slug"`,
        python: `import requests

url = "${base}/api/v2/upload"
headers = {'X-API-Key': 'px_your_key'}
files = {'file': open('image.jpg', 'rb')}
data = {'customId': 'my-slug'}

response = requests.post(url, headers=headers, files=files, data=data)
print(response.json())`,
        javascript: `const formData = new FormData();
formData.append('file', imageFile);
formData.append('customId', 'my-slug');

const res = await fetch('${base}/api/v2/upload', {
  method: 'POST',
  headers: { 'X-API-Key': 'px_your_key' },
  body: formData
});

const data = await res.json();
console.log(data);`,
        go: `package main

import (
    "bytes"
    "io"
    "mime/multipart"
    "net/http"
    "os"
)

func main() {
    url := "${base}/api/v2/upload"
    // ... setup multipart/form-data request with X-API-Key ...
    // Full example omitted for brevity
}`,
    };

    const responseExample = `{
  "success": true,
  "data": {
    "id": "my-slug",
    "url": "${publicBase}/i/my-slug",
    "direct_url": "${publicBase}/i/my-slug.jpg",
    "timestamp": 1705500000000
  }
}`;

    const v2ResponseExample = `{
  "success": true,
  "data": {
    "id": "my-slug",
    "url": "${publicBase}/i/my-slug",
    "direct_url": "${publicBase}/i/my-slug.jpg",
    "timestamp": 1705500000000,
    "authenticated": true
  }
}`;

    const activeGroup = NAV_GROUPS.find(
        (group) => group.id === activeSection || group.items.some((item) => item.href === `#${activeSection}`)
    );
    const activeGroupIndex = activeGroup ? NAV_GROUPS.indexOf(activeGroup) : 0;
    const previousGroup = activeGroupIndex > 0 ? NAV_GROUPS[activeGroupIndex - 1] : null;
    const nextGroup = activeGroupIndex < NAV_GROUPS.length - 1 ? NAV_GROUPS[activeGroupIndex + 1] : null;
    const activeSnippet = snippets[activeLang];
    const activeV2Snippet = v2Snippets[activeLang];

    return (
        <div className="docs">
            <div className={copyFailed ? 'docs-copy-feedback' : 'docs-sr-only'}>
                <p role="status" aria-atomic="true">{copyStatus}</p>
                {copyFailed && <button type="button" onClick={() => {
                    setCopyStatus('');
                    if (copyTrigger.current?.isConnected) copyTrigger.current.focus({ preventScroll: true });
                }}>Dismiss</button>}
            </div>
            <header className="docs-topbar">
                <div className="docs-topbar-inner">
                    <Link href="/" className="docs-brand">
                        <span className="docs-wordmark">VoltEdge</span>
                    </Link>
                    <span className="docs-topbar-tag">API Reference</span>

                    <nav className="docs-toplinks" aria-label="Primary">
                        <Link href="/dashboard">Dashboard</Link>
                        <Link href="/docs" className="is-active" aria-current="page">
                            Docs
                        </Link>
                    </nav>

                    <div className="docs-topbar-actions">
                        <button
                            type="button"
                            className="docs-theme-btn"
                            onClick={toggleTheme}
                            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                        >
                            {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
                        </button>
                    </div>
                </div>
            </header>

            <div className="docs-shell">
                <aside className="docs-sidebar" aria-label="Documentation">
                    {NAV_GROUPS.map((group) => (
                        <div className="docs-nav-group" key={group.id}>
                            <p className="docs-nav-label">{group.label}</p>
                            {group.items.map((item, index) => {
                                const isActive =
                                    activeSection === item.href.slice(1) ||
                                    (activeSection === group.id && index === 0);
                                return (
                                    <a
                                        key={item.href}
                                        href={item.href}
                                        className={`docs-nav-link${isActive ? ' is-active' : ''}`}
                                        aria-current={isActive ? 'true' : undefined}
                                    >
                                        {item.method ? (
                                            <span className={`docs-nav-method docs-nav-method--${item.method.toLowerCase()}`}>
                                                {item.method}
                                            </span>
                                        ) : null}
                                        <span className="docs-nav-text">{item.label}</span>
                                    </a>
                                );
                            })}
                        </div>
                    ))}

                    <div className="docs-sidebar-card">
                        <b>API v2 beta</b>
                        <p>Keys, JWT sessions, direct R2 uploads and webhooks are available today.</p>
                        <Link href="/dashboard">Open dashboard</Link>
                    </div>
                </aside>

                <main className="docs-main" id="main-content" tabIndex={-1}>
                    <details className="docs-mobile-index">
                        <summary>Browse API reference <span>Sections and endpoints</span></summary>
                        <nav aria-label="Mobile documentation index">
                            {NAV_GROUPS.map((group) => (
                                <div key={group.id}>
                                    <a className="docs-mobile-group" href={`#${group.id}`}>{group.label}</a>
                                    {group.items.map((item) => (
                                        <a key={item.href} href={item.href}>
                                            {item.method ? <MethodBadge method={item.method} /> : null}
                                            {item.label}
                                        </a>
                                    ))}
                                </div>
                            ))}
                        </nav>
                    </details>
                    <header className="docs-hero">
                        <span className="docs-eyebrow">
                            <span className="docs-dot" aria-hidden="true" />
                            VoltEdge API
                        </span>
                        <h1>VoltEdge API reference</h1>
                        <p className="docs-hero-lead">
                            The complete reference for VoltEdge developers. Upload and manage images, GIFs, and
                            videos through a <strong>REST API</strong> backed by Telegram edge storage.
                        </p>
                        <div className="docs-hero-meta">
                            <span className="docs-chip docs-chip--accent">API v1.0.0</span>
                            <span className="docs-chip">v2 beta</span>
                            <span className="docs-chip">JSON</span>
                            <span className="docs-chip">REST</span>
                            <span className="docs-chip docs-chip--success">2 GB max</span>
                        </div>
                        <nav className="docs-start-links" aria-label="Start integrating">
                            <a href="#upload">Send your first upload <ArrowRight size={16} aria-hidden="true" /></a>
                            <a href="#auth-keys">Read authentication <ArrowRight size={16} aria-hidden="true" /></a>
                        </nav>
                    </header>

                    {/* ================= GETTING STARTED ================= */}
                    <section className="docs-section" id="getting-started">
                        <h2 className="docs-h2">
                            Getting started
                            <Anchor id="getting-started" label="Getting started" />
                        </h2>
                        <p className="docs-section-intro">
                            VoltEdge provides a high-performance REST API for uploading and managing images, GIFs,
                            and videos via our Telegram-backed edge storage. Our storage is 100% free,
                            decentralized, and infinitely scalable.
                        </p>

                        <Callout variant="note" title="Pro Tip">
                            All API responses are in JSON format. We recommend using versioned endpoints (e.g.,{' '}
                            <code className="docs-code-inline">/api/v1/...</code>) for better stability.
                        </Callout>

                        <div className="docs-grid">
                            <div className="docs-card">
                                <b>Base URL</b>
                                <p>
                                    <code className="docs-code-inline">{base}</code>
                                </p>
                            </div>
                            <div className="docs-card">
                                <b>Content type</b>
                                <p>application/json for JSON endpoints, multipart/form-data for direct uploads.</p>
                            </div>
                            <div className="docs-card">
                                <b>Authentication</b>
                                <p>None on v1. API key or JWT on v2 for higher limits.</p>
                            </div>
                            <div className="docs-card">
                                <b>Max upload</b>
                                <p>2 GB per file. Files above 50 MB route to R2 when R2 storage is enabled.</p>
                            </div>
                        </div>
                    </section>

                    {/* ================= AUTHENTICATION ================= */}
                    <section className="docs-section" id="authentication">
                        <h2 className="docs-h2">
                            Authentication
                            <Anchor id="authentication" label="Authentication" />
                        </h2>
                        <h3 className="docs-h3 docs-h3--first">
                            API v1 (Public Access)
                        </h3>
                        <p className="docs-p">
                            The VoltEdge Public API v1 is <strong>open access</strong>. No API keys are required to
                            upload or retrieve image metadata. However, to prevent abuse, we implement global rate
                            limiting based on IP addresses (20 requests/minute).
                        </p>

                        <h3 className="docs-h3" id="auth-keys">
                            API v2 credentials
                            <Anchor id="auth-keys" label="API v2 credentials" />
                        </h3>
                        <div className="docs-badge-row">
                            <span className="docs-chip docs-chip--accent">Beta</span>
                            <span className="docs-chip">API keys</span>
                            <span className="docs-chip">JWT</span>
                        </div>
                        <p className="docs-p">
                            API v2 introduces authentication with <strong>API Keys</strong> and{' '}
                            <strong>JWT tokens</strong>. Create an account and generate API keys from the{' '}
                            <Link href="/dashboard" className="docs-link">
                                Dashboard
                            </Link>{' '}
                            for higher rate limits and advanced features.
                        </p>

                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Authentication methods">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Method</th>
                                        <th>Header</th>
                                        <th>Used for</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>API key</td>
                                        <td>
                                            <code>X-API-Key: px_...</code>
                                        </td>
                                        <td>Server-to-server integrations and scripts</td>
                                    </tr>
                                    <tr>
                                        <td>JWT</td>
                                        <td>
                                            <code>Authorization: Bearer &lt;token&gt;</code>
                                        </td>
                                        <td>Dashboard sessions and signed-in users</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <p className="docs-p">
                            Login and registration return a JWT and also set an HTTP-only{' '}
                            <code className="docs-code-inline">auth_token</code> cookie valid for 7 days.
                        </p>

                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Authentication endpoints">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Endpoint</th>
                                        <th>Purpose</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>POST /api/v2/auth/register</code>
                                        </td>
                                        <td>Create an account with email and password</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>POST /api/v2/auth/login</code>
                                        </td>
                                        <td>Exchange email and password for a JWT</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>GET /api/v2/auth/me</code>
                                        </td>
                                        <td>Return the authenticated user profile</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>POST /api/v2/auth/logout</code>
                                        </td>
                                        <td>Clear the auth cookie</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <h3 className="docs-h3" id="rate-limits">
                            Rate limits
                            <Anchor id="rate-limits" label="Rate limits" />
                        </h3>
                        <p className="docs-p">
                            To ensure peak performance for all VoltEdge users, we implement a fair-use rate limiting
                            policy. Limits are applied per IP address unless a credential is supplied.
                        </p>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Rate limits">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Tier</th>
                                        <th>Limit</th>
                                        <th>Window</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>Anonymous (v1 upload)</td>
                                        <td>20 requests</td>
                                        <td>1 minute</td>
                                    </tr>
                                    <tr>
                                        <td>Public (info)</td>
                                        <td>60 requests</td>
                                        <td>1 minute</td>
                                    </tr>
                                    <tr>
                                        <td>Authenticated (JWT)</td>
                                        <td>50 requests</td>
                                        <td>1 minute</td>
                                    </tr>
                                    <tr>
                                        <td>API key</td>
                                        <td>Custom (default: 100 requests)</td>
                                        <td>1 minute</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p className="docs-p">
                            Exceeding these limits will result in a <strong>429 Too Many Requests</strong> response.
                            Upload responses include <code className="docs-code-inline">X-RateLimit-Limit</code> and{' '}
                            <code className="docs-code-inline">X-RateLimit-Remaining</code> headers.
                        </p>

                        <h3 className="docs-h3" id="quick-start">
                            Quick start
                            <Anchor id="quick-start" label="Quick start" />
                        </h3>
                        <ol className="docs-steps">
                            <li className="docs-step">
                                <span className="docs-step-num">1</span>
                                <span>
                                    Visit the{' '}
                                    <Link href="/dashboard" className="docs-link">
                                        Dashboard
                                    </Link>{' '}
                                    to create an account.
                                </span>
                            </li>
                            <li className="docs-step">
                                <span className="docs-step-num">2</span>
                                <span>Generate an API key from the Dashboard.</span>
                            </li>
                            <li className="docs-step">
                                <span className="docs-step-num">3</span>
                                <span>
                                    Use the API key in the <code className="docs-code-inline">X-API-Key</code>{' '}
                                    header.
                                </span>
                            </li>
                        </ol>
                        <CodeBlock
                            id="quick-start-code"
                            label="Bash"
                            code={`curl ${base}/api/v2/upload \\
  -H "X-API-Key: px_your_key" \\
  -F "file=@image.jpg"`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                    </section>

                    {/* ================= UPLOADS V1 ================= */}
                    <section className="docs-section" id="uploads-v1">
                        <h2 className="docs-h2">
                            Uploads v1
                            <Anchor id="uploads-v1" label="Uploads v1" />
                        </h2>
                        <p className="docs-section-intro">
                            Version 1 is open access and rate limited per IP address. Use the multipart endpoint for
                            files up to 2 GB, or the init and complete pair to upload directly to presigned R2
                            storage.
                        </p>

                        <h3 className="docs-h3" id="upload">
                            Upload a file
                            <Anchor id="upload" label="Upload a file" />
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v1/upload"
                            desc="Upload media files (Images, GIFs, Videos). Returns a clean URL that utilizes our edge redirection proxy."
                            tags={['multipart/form-data', 'max 2 GB', 'public']}
                        />

                        <h4 className="docs-h4">Request body</h4>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Upload v1 request body">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Field</th>
                                        <th>Type</th>
                                        <th>Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>file</code>
                                        </td>
                                        <td>File</td>
                                        <td>Multipart file (Image/GIF/Video, max 2GB)</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>customId</code>
                                        </td>
                                        <td>String</td>
                                        <td>Optional vanity slug for the link</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div className="docs-code">
                            <div className="docs-code-head">
                                <div className="docs-tabs" role="tablist" aria-label="Code examples" onKeyDown={handleTabKeyDown}>
                                    {LANGUAGES.map((lang) => (
                                        <button
                                            key={lang}
                                            type="button"
                                            role="tab"
                                            id={`${v1TabsId}-tab-${lang}`}
                                            aria-controls={`${v1TabsId}-panel-${lang}`}
                                            tabIndex={activeLang === lang ? 0 : -1}
                                            aria-selected={activeLang === lang}
                                            className={activeLang === lang ? 'is-active' : undefined}
                                            onClick={() => setActiveLang(lang)}
                                        >
                                            {lang.toUpperCase()}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    className={`docs-copy${copied === 'v1-upload-snippet' ? ' is-copied' : ''}`}
                                    onClick={() => copyCode(activeSnippet, 'v1-upload-snippet')}
                                    aria-label="Copy code"
                                >
                                    {copied === 'v1-upload-snippet' ? (
                                        <Check size={12} aria-hidden="true" />
                                    ) : (
                                        <Copy size={12} aria-hidden="true" />
                                    )}
                                    {copied === 'v1-upload-snippet' ? 'Copied' : 'Copy'}
                                </button>
                            </div>
                            {LANGUAGES.map((lang) => (
                                <pre
                                    key={lang}
                                    id={`${v1TabsId}-panel-${lang}`}
                                    role="tabpanel"
                                    aria-labelledby={`${v1TabsId}-tab-${lang}`}
                                    tabIndex={0}
                                    hidden={activeLang !== lang}
                                >
                                    <code>{snippets[lang]}</code>
                                </pre>
                            ))}
                        </div>

                        <h4 className="docs-h4">Response example</h4>
                        <CodeBlock
                            id="v1-upload-response"
                            label="JSON"
                            code={responseExample}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <Callout variant="note" title="Storage routing">
                            Files above 50 MB are sent to R2 when the deployment has R2 enabled. Smaller files are
                            uploaded to Telegram and served through the edge redirect.
                        </Callout>

                        <h3 className="docs-h3" id="upload-init">
                            Initialize a direct upload
                            <Anchor id="upload-init" label="Initialize a direct upload" />
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v1/upload/init"
                            desc="Create a presigned R2 upload URL for direct, large-file uploads. Returns a 1-hour upload URL and the eventual public URL."
                            tags={['application/json', 'presigned PUT', '1 hour']}
                        />

                        <h4 className="docs-h4">Request body</h4>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Initialize v1 upload request body">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Field</th>
                                        <th>Type</th>
                                        <th>Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>fileName</code>
                                        </td>
                                        <td>String</td>
                                        <td>Original file name, used to derive the object key</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>fileSize</code>
                                        </td>
                                        <td>Number</td>
                                        <td>Size in bytes. Maximum 2 GB</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>contentType</code>
                                        </td>
                                        <td>String</td>
                                        <td>MIME type, for example image/jpeg</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>customId</code>
                                        </td>
                                        <td>String</td>
                                        <td>Optional vanity slug for the link</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <CodeBlock
                            id="v1-init-request"
                            label="JSON request"
                            code={`{
  "fileName": "image.jpg",
  "fileSize": 204800,
  "contentType": "image/jpeg",
  "customId": "my-slug"
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <CodeBlock
                            id="v1-init-response"
                            label="JSON response"
                            code={`{
  "success": true,
  "data": {
    "id": "my-slug",
    "uploadUrl": "https://r2.example.com/presigned...",
    "publicUrl": "https://cdn.example.com/uploads/v1/my-slug",
    "objectKey": "uploads/v1/my-slug"
  }
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <Callout variant="warn" title="R2 required">
                            Direct uploads return <code className="docs-code-inline">503 R2_NOT_CONFIGURED</code> when
                            object storage is not enabled. The presigned URL expires after 1 hour.
                        </Callout>

                        <h3 className="docs-h3" id="upload-complete">
                            Complete a direct upload
                            <Anchor id="upload-complete" label="Complete a direct upload" />
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v1/upload/complete"
                            desc="Finalize a presigned upload after the file has been PUT to uploadUrl. Saves the record and returns the public link."
                            tags={['application/json', 'after PUT']}
                        />

                        <h4 className="docs-h4">Request body</h4>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Complete v1 upload request body">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Field</th>
                                        <th>Type</th>
                                        <th>Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>id</code>
                                        </td>
                                        <td>String</td>
                                        <td>ID returned by the init call</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>objectKey</code>
                                        </td>
                                        <td>String</td>
                                        <td>Object key returned by the init call</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>fileSize</code>
                                        </td>
                                        <td>Number</td>
                                        <td>Uploaded size in bytes</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>contentType</code>
                                        </td>
                                        <td>String</td>
                                        <td>Uploaded MIME type</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>storageUrl</code>
                                        </td>
                                        <td>String</td>
                                        <td>Optional public URL of the stored object</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <CodeBlock
                            id="v1-complete-request"
                            label="JSON request"
                            code={`{
  "id": "my-slug",
  "objectKey": "uploads/v1/my-slug",
  "fileSize": 204800,
  "contentType": "image/jpeg",
  "storageUrl": "https://cdn.example.com/uploads/v1/my-slug"
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <CodeBlock
                            id="v1-complete-response"
                            label="JSON response"
                            code={responseExample}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="info">
                            Get metadata
                            <Anchor id="info" label="Get metadata" />
                        </h3>
                        <Endpoint
                            method="GET"
                            path={
                                <>
                                    /api/v1/info/<em>[id]</em>
                                </>
                            }
                            desc="Retrieve real-time statistics and deep metadata for any image hosted on VoltEdge."
                            tags={['public', '60 req/min']}
                        />
                        <CodeBlock
                            id="v1-info-response"
                            label="JSON response"
                            code={`{
  "success": true,
  "data": {
    "id": "example-id",
    "url": "https://voltedge.link/i/example-id",
    "views": 42,
    "created_at": 1705500000000,
    "metadata": {
      "size": 102400,
      "type": "image/jpeg"
    }
  }
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                    </section>

                    {/* ================= UPLOADS V2 ================= */}
                    <section className="docs-section" id="uploads-v2">
                        <h2 className="docs-h2">
                            Uploads v2
                            <Anchor id="uploads-v2" label="Uploads v2" />
                        </h2>
                        <p className="docs-section-intro">
                            Version 2 accepts optional authentication. Requests signed with an API key or JWT get
                            higher limits, account ownership, and webhook delivery. Every upload response adds an{' '}
                            <code className="docs-code-inline">authenticated</code> boolean.
                        </p>

                        <Callout variant="note" title="Beta">
                            Version 2 is in beta. Endpoint paths and payloads are stable but may gain fields before
                            general availability.
                        </Callout>

                        <h3 className="docs-h3" id="v2-upload">
                            Upload a file
                            <Anchor id="v2-upload" label="Upload a file" />
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v2/upload"
                            desc="Multipart upload with optional API key or JWT authentication. Accepts the same file and customId fields as v1."
                            tags={['multipart/form-data', 'max 2 GB', 'auth optional']}
                        />

                        <h4 className="docs-h4">Request body</h4>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Upload v2 request body">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Field</th>
                                        <th>Type</th>
                                        <th>Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>file</code>
                                        </td>
                                        <td>File</td>
                                        <td>Multipart file (Image/GIF/Video, max 2GB)</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>customId</code>
                                        </td>
                                        <td>String</td>
                                        <td>Optional vanity slug for the link</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div className="docs-code">
                            <div className="docs-code-head">
                                <div className="docs-tabs" role="tablist" aria-label="API v2 code examples" onKeyDown={handleTabKeyDown}>
                                    {LANGUAGES.map((lang) => (
                                        <button
                                            key={lang}
                                            type="button"
                                            role="tab"
                                            id={`${v2TabsId}-tab-${lang}`}
                                            aria-controls={`${v2TabsId}-panel-${lang}`}
                                            tabIndex={activeLang === lang ? 0 : -1}
                                            aria-selected={activeLang === lang}
                                            className={activeLang === lang ? 'is-active' : undefined}
                                            onClick={() => setActiveLang(lang)}
                                        >
                                            {lang.toUpperCase()}
                                        </button>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    className={`docs-copy${copied === 'v2-upload-snippet' ? ' is-copied' : ''}`}
                                    onClick={() => copyCode(activeV2Snippet, 'v2-upload-snippet')}
                                    aria-label="Copy code"
                                >
                                    {copied === 'v2-upload-snippet' ? (
                                        <Check size={12} aria-hidden="true" />
                                    ) : (
                                        <Copy size={12} aria-hidden="true" />
                                    )}
                                    {copied === 'v2-upload-snippet' ? 'Copied' : 'Copy'}
                                </button>
                            </div>
                            {LANGUAGES.map((lang) => (
                                <pre
                                    key={lang}
                                    id={`${v2TabsId}-panel-${lang}`}
                                    role="tabpanel"
                                    aria-labelledby={`${v2TabsId}-tab-${lang}`}
                                    tabIndex={0}
                                    hidden={activeLang !== lang}
                                >
                                    <code>{v2Snippets[lang]}</code>
                                </pre>
                            ))}
                        </div>

                        <CodeBlock
                            id="v2-upload-response"
                            label="JSON response"
                            code={v2ResponseExample}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="v2-upload-init">
                            Initialize a direct upload
                            <Anchor id="v2-upload-init" label="Initialize a direct upload" />
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v2/upload/init"
                            desc="Create a presigned R2 upload URL. Authentication is optional and selects the rate limit tier."
                            tags={['application/json', 'presigned PUT', '1 hour']}
                        />

                        <h4 className="docs-h4">Request body</h4>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Initialize v2 upload request body">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Field</th>
                                        <th>Type</th>
                                        <th>Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>fileName</code>
                                        </td>
                                        <td>String</td>
                                        <td>Original file name, used to derive the object key</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>fileSize</code>
                                        </td>
                                        <td>Number</td>
                                        <td>Size in bytes. Maximum 2 GB</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>contentType</code>
                                        </td>
                                        <td>String</td>
                                        <td>MIME type, for example image/jpeg</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>customId</code>
                                        </td>
                                        <td>String</td>
                                        <td>Optional vanity slug for the link</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <CodeBlock
                            id="v2-init-response"
                            label="JSON response"
                            code={`{
  "success": true,
  "data": {
    "id": "my-slug",
    "uploadUrl": "https://r2.example.com/presigned...",
    "publicUrl": "https://cdn.example.com/uploads/v2/my-slug",
    "objectKey": "uploads/v2/my-slug"
  }
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="v2-upload-complete">
                            Complete a direct upload
                            <Anchor id="v2-upload-complete" label="Complete a direct upload" />
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v2/upload/complete"
                            desc="Finalize a presigned upload. Authenticated users get ownership recorded and upload webhooks fired."
                            tags={['application/json', 'after PUT']}
                        />

                        <CodeBlock
                            id="v2-complete-request"
                            label="JSON request"
                            code={`{
  "id": "my-slug",
  "objectKey": "uploads/v2/my-slug",
  "fileSize": 204800,
  "contentType": "image/jpeg",
  "storageUrl": "https://cdn.example.com/uploads/v2/my-slug"
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <CodeBlock
                            id="v2-complete-response"
                            label="JSON response"
                            code={v2ResponseExample}
                            copied={copied}
                            onCopy={copyCode}
                        />
                    </section>

                    {/* ================= API KEYS ================= */}
                    <section className="docs-section" id="api-keys">
                        <h2 className="docs-h2">
                            API keys
                            <Anchor id="api-keys" label="API keys" />
                        </h2>
                        <p className="docs-section-intro">
                            Keys are scoped to your account and can be managed from the Dashboard or over the API.
                            Send the key in the <code className="docs-code-inline">X-API-Key</code> header. The full
                            secret is returned only once at creation.
                        </p>

                        <h3 className="docs-h3 docs-h3--first" id="api-keys-list">
                            List keys
                        </h3>
                        <Endpoint
                            method="GET"
                            path="/api/v2/keys"
                            desc="List every API key on the authenticated account, including prefix, limit, and last use."
                            tags={['JWT required']}
                        />
                        <CodeBlock
                            id="keys-list-response"
                            label="JSON response"
                            code={`{
  "success": true,
  "data": [
    {
      "id": "key_01H...",
      "name": "Production",
      "prefix": "px_12345678",
      "rate_limit": 100,
      "created_at": 1705500000000,
      "last_used": null,
      "is_active": true
    }
  ]
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="create-key">
                            Create a key
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v2/keys"
                            desc="Generate a new API key. The secret is shown in this response only; store it immediately."
                            tags={['JWT required']}
                        />
                        <CodeBlock
                            id="keys-create-request"
                            label="JSON request"
                            code={`{
  "name": "Production",
  "rate_limit": 100
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <Callout variant="warn" title="Shown once">
                            The <code className="docs-code-inline">key</code> field contains the full secret and cannot
                            be retrieved again. Revoke and recreate the key if it is lost.
                        </Callout>

                        <h3 className="docs-h3" id="revoke-key">
                            Revoke or delete a key
                            <Anchor id="revoke-key" label="Revoke or delete a key" />
                        </h3>
                        <Endpoint method="PATCH" path={<> /api/v2/keys/<em>[id]</em> </>} desc="Deactivate an API key without deleting its history." tags={['JWT required']} />
                        <Endpoint method="DELETE" path={<> /api/v2/keys/<em>[id]</em> </>} desc="Permanently delete an API key owned by the authenticated user." tags={['JWT required']} />
                        <CodeBlock
                            id="keys-revoke-response"
                            label="JSON response"
                            code={`{
  "success": true,
  "message": "API key revoked successfully"
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                    </section>

                    {/* ================= WEBHOOKS ================= */}
                    <section className="docs-section" id="webhooks">
                        <h2 className="docs-h2">
                            Webhooks
                            <Anchor id="webhooks" label="Webhooks" />
                        </h2>
                        <p className="docs-section-intro">
                            Webhooks notify your server when an authenticated upload completes or an image is
                            deleted. Register a URL, choose events, and optionally set a secret. Deliveries are JSON
                            POST requests.
                        </p>

                        <h3 className="docs-h3 docs-h3--first" id="webhooks-list">
                            List webhooks
                        </h3>
                        <Endpoint
                            method="GET"
                            path="/api/v2/webhooks"
                            desc="Return all webhook endpoints registered to the authenticated account."
                            tags={['JWT required']}
                        />

                        <h3 className="docs-h3" id="create-webhook">
                            Create a webhook
                        </h3>
                        <Endpoint
                            method="POST"
                            path="/api/v2/webhooks"
                            desc="Register an HTTPS endpoint for upload or delete events."
                            tags={['JWT required', 'events: upload, delete']}
                        />
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="Webhook request body">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Field</th>
                                        <th>Type</th>
                                        <th>Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td>
                                            <code>url</code>
                                        </td>
                                        <td>String</td>
                                        <td>Webhook URL. Must be a valid absolute URL</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>events</code>
                                        </td>
                                        <td>String[]</td>
                                        <td>Any of upload, delete. Defaults to upload</td>
                                    </tr>
                                    <tr>
                                        <td>
                                            <code>secret</code>
                                        </td>
                                        <td>String</td>
                                        <td>Optional value sent as X-VoltEdge-Signature</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <CodeBlock
                            id="webhook-create-request"
                            label="JSON request"
                            code={`{
  "url": "https://example.com/hooks/voltedge",
  "events": ["upload", "delete"],
  "secret": "whsec_example"
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <CodeBlock
                            id="webhook-create-response"
                            label="JSON response"
                            code={`{
  "success": true,
  "data": {
    "id": "wh_01H...",
    "url": "https://example.com/hooks/voltedge",
    "events": ["upload", "delete"],
    "is_active": true,
    "created_at": 1705500000000
  }
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="webhook-payload">
                            Delivery payload
                            <Anchor id="webhook-payload" label="Delivery payload" />
                        </h3>
                        <p className="docs-p">
                            Each delivery is a POST with <code className="docs-code-inline">Content-Type: application/json</code>{' '}
                            and a <code className="docs-code-inline">User-Agent: VoltEdge-Webhook/1.0</code> header.
                            When a secret is configured it is sent in the{' '}
                            <code className="docs-code-inline">X-VoltEdge-Signature</code> header.
                        </p>
                        <CodeBlock
                            id="webhook-payload-example"
                            label="JSON payload"
                            code={`{
  "event": "upload",
  "timestamp": 1705500000000,
  "data": {
    "id": "my-slug",
    "url": "${publicBase}/i/my-slug",
    "size": 204800,
    "type": "image/jpeg",
    "created_at": 1705500000000
  }
}`}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="telegram-bot">
                            Telegram bot
                            <Anchor id="telegram-bot" label="Telegram bot" />
                        </h3>
                        <p className="docs-p">
                            VoltEdge comes with a built-in Telegram Bot that allows you to upload images directly
                            from your chat. No API calls or dashboard visits required.
                        </p>
                        <div className="docs-card">
                            <b>Available commands</b>
                            <ul className="docs-list">
                                <li>
                                    <code>/start</code> - Initialize the bot
                                </li>
                                <li>
                                    <code>/upload</code> - View upload instructions
                                </li>
                                <li>
                                    <code>/tgm</code> - Rapid upload mode
                                </li>
                            </ul>
                        </div>

                        <h4 className="docs-h4">Webhook setup</h4>
                        <p className="docs-p">
                            To enable the bot, you must point your Telegram Bot token to the following webhook
                            endpoint:
                        </p>
                        <CodeBlock
                            id="telegram-webhook-path"
                            label="Endpoint"
                            code="/api/webhook/telegram"
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <CodeBlock
                            id="telegram-webhook-url"
                            label="Full URL"
                            code="https://your-domain.com/api/webhook/telegram"
                            copied={copied}
                            onCopy={copyCode}
                        />
                        <Callout variant="note" title="Note">
                            The bot handles both high-resolution Photos and Documents (when sent as images).
                        </Callout>

                        <h3 className="docs-h3" id="sdk">
                            Official SDKs
                            <Anchor id="sdk" label="Official SDKs" />
                        </h3>
                        <p className="docs-p">
                            We are developing official libraries to help you integrate VoltEdge into your projects
                            even faster. Coming soon to all major package managers.
                        </p>
                        <div className="docs-grid">
                            {['Node.js', 'Python', 'Go', 'PHP'].map((sdk) => (
                                <div className="docs-card docs-sdk-card" key={sdk}>
                                    <span className="docs-sdk-icon">
                                        <Box size={17} aria-hidden="true" />
                                    </span>
                                    <b>{sdk}</b>
                                    <p>Coming Soon</p>
                                </div>
                            ))}
                        </div>
                    </section>

                    {/* ================= ERRORS ================= */}
                    <section className="docs-section" id="errors">
                        <h2 className="docs-h2">
                            Errors
                            <Anchor id="errors" label="Errors" />
                        </h2>
                        <p className="docs-section-intro">
                            VoltEdge uses standard HTTP response codes to indicate the success or failure of an API
                            request. All error responses follow this JSON structure:
                        </p>
                        <CodeBlock
                            id="error-envelope"
                            label="JSON"
                            code={`{
   "success": false,
   "error": {
     "code": "UPLOAD_FAILED",
     "message": "The file provided is too large or not a valid image."
   }
 }`}
                            copied={copied}
                            onCopy={copyCode}
                        />

                        <h3 className="docs-h3" id="error-codes">
                            Status codes
                            <Anchor id="error-codes" label="Status codes" />
                        </h3>
                        <div className="docs-table-wrap" tabIndex={0} role="region" aria-label="HTTP status codes">
                            <table className="docs-table">
                                <thead>
                                    <tr>
                                        <th>Code</th>
                                        <th>Meaning</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td className="docs-table-num">400</td>
                                        <td>Bad Request (Missing parameters)</td>
                                    </tr>
                                    <tr>
                                        <td className="docs-table-num">401</td>
                                        <td>Unauthorized (Missing or invalid credentials)</td>
                                    </tr>
                                    <tr>
                                        <td className="docs-table-num">403</td>
                                        <td>Forbidden (Key belongs to another account)</td>
                                    </tr>
                                    <tr>
                                        <td className="docs-table-num">404</td>
                                        <td>Not Found (Invalid image ID)</td>
                                    </tr>
                                    <tr>
                                        <td className="docs-table-num">409</td>
                                        <td>Conflict (Email already registered)</td>
                                    </tr>
                                    <tr>
                                        <td className="docs-table-num">429</td>
                                        <td>Too Many Requests (Rate limit exceeded)</td>
                                    </tr>
                                    <tr>
                                        <td className="docs-table-num">500</td>
                                        <td>Internal Server Error</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <Callout variant="warn" title="Retries">
                            <code className="docs-code-inline">429</code> responses are safe to retry after the
                            window resets. Do not retry a <code className="docs-code-inline">400</code> until the
                            request body is corrected.
                        </Callout>
                    </section>

                    <nav className="docs-pager" aria-label="Previous and next sections">
                        {previousGroup ? (
                            <a href={previousGroup.items[0]?.href ?? `#${previousGroup.id}`}>
                                <span>
                                    <ArrowLeft size={10} aria-hidden="true" /> Previous
                                </span>
                                <b>{previousGroup.label}</b>
                            </a>
                        ) : (
                            <span className="docs-pager-empty" aria-hidden="true" />
                        )}
                        {nextGroup ? (
                            <a
                                href={nextGroup.items[0]?.href ?? `#${nextGroup.id}`}
                                className="docs-pager-next"
                            >
                                <span>
                                    Next <ArrowRight size={10} aria-hidden="true" />
                                </span>
                                <b>{nextGroup.label}</b>
                            </a>
                        ) : (
                            <span className="docs-pager-empty" aria-hidden="true" />
                        )}
                    </nav>

                    <div className="docs-foot">
                        <span>VoltEdge API reference · v1.0.0 · v2 beta</span>
                        <Link href="/">Back to home</Link>
                    </div>
                </main>

                <aside className="docs-toc" aria-label="On this page">
                    <p className="docs-toc-label">On this page</p>
                    {TOC.map((item) => {
                        const isActive = item.sub
                            ? activeSection === item.id
                            : activeGroup?.label === item.group;
                        return (
                            <a
                                key={item.id}
                                href={`#${item.id}`}
                                className={`${item.sub ? 'docs-toc-sub' : ''}${isActive ? ' is-active' : ''}`.trim()}
                            >
                                {item.label}
                            </a>
                        );
                    })}
                </aside>
            </div>
        </div>
    );
}
