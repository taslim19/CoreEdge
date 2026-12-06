'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    Key, Plus, Trash2, Copy, Check, LogOut, User,
    Webhook as WebhookIcon, X, AlertCircle, Sun, Moon, Send
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { handleTabKeyDown } from '@/lib/tab-navigation';
import './dashboard.css';

declare global {
    interface Window {
        google: any;
        handleGoogleResponse: (response: any) => void;
    }
}

interface User {
    id: string;
    email: string;
    created_at: number;
    last_login?: number;
    role?: string;
}

interface ApiKey {
    id: string;
    name: string;
    prefix: string;
    rate_limit: number;
    created_at: number;
    last_used?: number;
    is_active: boolean;
}

interface Webhook {
    id: string;
    url: string;
    events: string[];
    is_active: boolean;
    created_at: number;
}

type Theme = 'dark' | 'light';

type Notice = {
    kind: 'success' | 'error';
    message: string;
};

function TelegramIcon() {
    // Telegram's official paper-plane geometry: https://telegram.org/img/t_logo.svg
    return (
        <svg width="20" height="20" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
            <circle cx="64" cy="64" r="64" fill="#229ED9" />
            <path
                d="M28.9700376,63.3244248 C47.6273373,55.1957357 60.0684594,49.8368063 66.2934036,47.2476366 C84.0668845,39.855031 87.7600616,38.5708563 90.1672227,38.528 C90.6966555,38.5191258 91.8804274,38.6503351 92.6472251,39.2725385 C93.294694,39.7979149 93.4728387,40.5076237 93.5580865,41.0057381 C93.6433345,41.5038525 93.7494885,42.63857 93.6651041,43.5252052 C92.7019529,53.6451182 88.5344133,78.2034783 86.4142057,89.5379542 C85.5170662,94.3339958 83.750571,95.9420841 82.0403991,96.0994568 C78.3237996,96.4414641 75.5015827,93.6432685 71.9018743,91.2836143 C66.2690414,87.5912212 63.0868492,85.2926952 57.6192095,81.6896017 C51.3004058,77.5256038 55.3966232,75.2369981 58.9976911,71.4967761 C59.9401076,70.5179421 76.3155302,55.6232293 76.6324771,54.2720454 C76.6721165,54.1030573 76.7089039,53.4731496 76.3346867,53.1405352 C75.9604695,52.8079208 75.4081573,52.921662 75.0095933,53.0121213 C74.444641,53.1403447 65.4461175,59.0880351 48.0140228,70.8551922 C45.4598218,72.6091037 43.1463059,73.4636682 41.0734751,73.4188859 C38.7883453,73.3695169 34.3926725,72.1268388 31.1249416,71.0646282 C27.1169366,69.7617838 23.931454,69.0729605 24.208838,66.8603276 C24.3533167,65.7078514 25.9403832,64.5292172 28.9700376,63.3244248 Z"
                fill="#FFFFFF"
            />
        </svg>
    );
}

function GoogleIcon() {
    return (
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
                d="M21.6 12.23c0-.71-.06-1.4-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.24c1.9-1.75 2.98-4.33 2.98-7.35z"
                fill="#4285F4"
            />
            <path
                d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.5c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.59A10 10 0 0 0 12 22z"
                fill="#34A853"
            />
            <path
                d="M6.41 13.92A6 6 0 0 1 6.1 12c0-.66.11-1.3.31-1.92V7.49H3.06A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.51l3.35-2.59z"
                fill="#FBBC05"
            />
            <path
                d="M12 5.96c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2A10 10 0 0 0 3.06 7.49l3.35 2.59C7.2 7.72 9.4 5.96 12 5.96z"
                fill="#EA4335"
            />
        </svg>
    );
}

function Brand() {
    return (
        <Link href="/" className="cobalt-brand vd-brand" aria-label="VoltEdge home">
            <span className="vd-brand-word">
                VoltEdge
            </span>
        </Link>
    );
}

function ThemeButton({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
    return (
        <button
            type="button"
            className="cobalt-theme vd-theme"
            onClick={onToggle}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title="Toggle theme"
        >
            {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
        </button>
    );
}

function TopBar() {
    return (
        <header className="cobalt-nav vd-nav">
            <div className="cobalt-nav-inner vd-nav-inner">
                <Brand />
                <nav className="cobalt-nav-links vd-links" aria-label="Primary">
                    <Link href="/">Upload</Link>
                    <Link href="/dashboard" aria-current="page">Dashboard</Link>
                    <Link href="/docs">Docs</Link>
                </nav>
            </div>
        </header>
    );
}

function AccountControls({
    theme,
    onToggleTheme,
    name,
    email,
    avatarUrl,
    onSignOut,
}: {
    theme: Theme;
    onToggleTheme: () => void;
    name: string;
    email: string;
    avatarUrl?: string;
    onSignOut: () => void;
}) {
    const initial = name.trim().charAt(0).toUpperCase() || 'A';

    return (
        <div className="vd-account-controls">
            <span className="vd-user">
                <span className="vd-avatar" aria-hidden="true">
                    {avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatarUrl} alt="" />
                    ) : initial}
                </span>
                <span className="vd-user-meta">
                    <b>{name}</b>
                    <span>{email}</span>
                </span>
            </span>
            <ThemeButton theme={theme} onToggle={onToggleTheme} />
            <button type="button" className="vd-btn vd-btn--ghost" onClick={onSignOut} title="Sign out">
                <LogOut size={14} aria-hidden="true" />
                Sign out
            </button>
        </div>
    );
}

export default function Dashboard() {
    const router = useRouter();
    const [user, setUser] = useState<User | null>(null);
    const [tgUser, setTgUser] = useState<any>(null);
    const [isTelegram, setIsTelegram] = useState(false);
    const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
    const [webhooks, setWebhooks] = useState<Webhook[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'keys' | 'webhooks' | 'settings'>('keys');
    const [showCreateKey, setShowCreateKey] = useState(false);
    const [newKeyName, setNewKeyName] = useState('');
    const [newKeyRateLimit, setNewKeyRateLimit] = useState(100);
    const [newKeyValue, setNewKeyValue] = useState<string | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [showCreateWebhook, setShowCreateWebhook] = useState(false);
    const [newWebhookUrl, setNewWebhookUrl] = useState('');
    const [newWebhookEvents, setNewWebhookEvents] = useState<string[]>(['upload']);
    const [theme, setTheme] = useState<Theme>('light');
    const [notice, setNotice] = useState<Notice | null>(null);
    const [testingId, setTestingId] = useState<string | null>(null);

    useEffect(() => {
        const savedTheme = localStorage.getItem('voltedge_theme') as Theme | null;
        if (savedTheme === 'light' || savedTheme === 'dark') {
            setTheme(savedTheme);
            document.documentElement.setAttribute('data-theme', savedTheme);
        } else {
            document.documentElement.setAttribute('data-theme', 'light');
        }
    }, []);

    const toggleTheme = () => {
        const next: Theme = theme === 'dark' ? 'light' : 'dark';
        setTheme(next);
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('voltedge_theme', next);
    };

    useEffect(() => {
        if (!notice) return;
        const timer = window.setTimeout(() => setNotice(null), 3400);
        return () => window.clearTimeout(timer);
    }, [notice]);

    useEffect(() => {
        checkAuth();
    }, []);

    const checkAuth = async () => {
        try {
            // Check for Telegram WebApp environment first
            if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.initDataUnsafe?.user) {
                const tgApp = (window as any).Telegram.WebApp;
                tgApp.ready();
                setIsTelegram(true);
                setTgUser(tgApp.initDataUnsafe.user);

                try {
                    const tgRes = await fetch('/api/v2/auth/telegram', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            initData: tgApp.initData,
                            user: tgApp.initDataUnsafe.user
                        })
                    });

                    if (tgRes.ok) {
                        const tgData = await tgRes.json();
                        setUser(tgData.data.user);
                        loadData();
                        setLoading(false);
                        return; // Successfully authenticated via Telegram
                    }
                } catch (tgError) {
                    console.error('Telegram auth failed', tgError);
                }
            }

            const res = await fetch('/api/v2/auth/me');
            if (res.ok) {
                const data = await res.json();
                setUser(data.data);
                loadData();
            } else {
                router.push('/dashboard?login=true');
            }
        } catch (error) {
            router.push('/dashboard?login=true');
        } finally {
            setLoading(false);
        }
    };

    const loadData = async () => {
        try {
            const [keysRes, webhooksRes] = await Promise.all([
                fetch('/api/v2/keys'),
                fetch('/api/v2/webhooks')
            ]);

            if (keysRes.ok) {
                const keysData = await keysRes.json();
                setApiKeys(keysData.data || []);
            }

            if (webhooksRes.ok) {
                const webhooksData = await webhooksRes.json();
                setWebhooks(webhooksData.data || []);
            }
        } catch (error) {
            console.error('Failed to load data:', error);
        }
    };

    const handleLogout = async () => {
        await fetch('/api/v2/auth/logout', { method: 'POST' });
        router.push('/');
    };

    const readError = async (res: Response, fallback: string) => {
        try {
            const data = await res.json();
            return data?.error?.message || fallback;
        } catch {
            return fallback;
        }
    };

    const createApiKey = async () => {
        if (!newKeyName.trim()) return;

        try {
            const res = await fetch('/api/v2/keys', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newKeyName,
                    rate_limit: newKeyRateLimit
                })
            });

            if (res.ok) {
                const data = await res.json();
                setNewKeyValue(data.data.key);
                setNewKeyName('');
                setNewKeyRateLimit(100);
                loadData();
                setNotice({ kind: 'success', message: 'API key created. Copy it before leaving this page.' });
            } else {
                const message = await readError(res, 'Could not create the API key.');
                setNotice({ kind: 'error', message });
            }
        } catch (error) {
            console.error('Failed to create API key:', error);
            setNotice({ kind: 'error', message: 'Network error. Please try again.' });
        }
    };

    const deleteApiKey = async (id: string) => {
        if (!confirm('Are you sure you want to delete this API key?')) return;

        try {
            const res = await fetch(`/api/v2/keys/${id}`, { method: 'DELETE' });
            if (res.ok) {
                loadData();
                setNotice({ kind: 'success', message: 'API key revoked.' });
            } else {
                const message = await readError(res, 'Could not revoke the API key.');
                setNotice({ kind: 'error', message });
            }
        } catch (error) {
            console.error('Failed to delete API key:', error);
            setNotice({ kind: 'error', message: 'Network error. Please try again.' });
        }
    };

    const copyToClipboard = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopiedKey(id);
        setTimeout(() => setCopiedKey(null), 2000);
        setNotice({ kind: 'success', message: 'Copied to clipboard' });
    };

    const createWebhook = async () => {
        if (!newWebhookUrl.trim()) return;

        try {
            const res = await fetch('/api/v2/webhooks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: newWebhookUrl,
                    events: newWebhookEvents
                })
            });

            if (res.ok) {
                setNewWebhookUrl('');
                setNewWebhookEvents(['upload']);
                setShowCreateWebhook(false);
                loadData();
                setNotice({ kind: 'success', message: 'Webhook endpoint created.' });
            } else {
                const message = await readError(res, 'Could not create the webhook.');
                setNotice({ kind: 'error', message });
            }
        } catch (error) {
            console.error('Failed to create webhook:', error);
            setNotice({ kind: 'error', message: 'Network error. Please try again.' });
        }
    };

    const deleteWebhook = async (id: string) => {
        if (!confirm('Are you sure you want to delete this webhook?')) return;

        try {
            const res = await fetch(`/api/v2/webhooks/${id}`, { method: 'DELETE' });
            if (res.ok) {
                loadData();
                setNotice({ kind: 'success', message: 'Webhook deleted.' });
            } else {
                const message = await readError(res, 'Could not delete the webhook.');
                setNotice({ kind: 'error', message });
            }
        } catch (error) {
            console.error('Failed to delete webhook:', error);
            setNotice({ kind: 'error', message: 'Network error. Please try again.' });
        }
    };

    const testWebhook = async (webhook: Webhook) => {
        setTestingId(webhook.id);

        try {
            // Cross-origin delivery is fire-and-forget: use a simple request so the
            // browser can dispatch it without a preflight, and be honest about it.
            await fetch(webhook.url, {
                method: 'POST',
                mode: 'no-cors',
                headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
                body: JSON.stringify({
                    event: 'test',
                    url: webhook.url,
                    timestamp: new Date().toISOString()
                })
            });
            setNotice({
                kind: 'success',
                message: 'Test event dispatched. The browser cannot confirm delivery for cross-origin endpoints.'
            });
        } catch (error) {
            console.error('Webhook test failed:', error);
            setNotice({ kind: 'error', message: 'Could not reach the webhook URL from this browser.' });
        } finally {
            setTestingId(null);
        }
    };

    if (loading) {
        return (
            <div className="vd">
                <TopBar />
                <main id="main-content" tabIndex={-1} className="vd-main" aria-busy="true">
                    <div className="cobalt-wrap vd-shell">
                        <span className="vd-sr-only">Loading...</span>
                        <div className="vd-pagehead" aria-hidden="true">
                            <div className="vd-skel-heading">
                                <div className="vd-skel vd-skel--title" />
                                <div className="vd-skel vd-skel--sub" />
                            </div>
                            <div className="vd-skel vd-skel--action" />
                        </div>
                        <div className="vd-skel vd-skel--tabs" aria-hidden="true" />
                        <div className="vd-skel-list" aria-hidden="true">
                            <div className="vd-skel vd-skel--row" />
                            <div className="vd-skel vd-skel--row" />
                            <div className="vd-skel vd-skel--callout" />
                        </div>
                    </div>
                </main>
            </div>
        );
    }

    if (!user) {
        return (
            <div className="vd vd--auth">
                <header className="cobalt-nav vd-nav">
                    <div className="cobalt-nav-inner vd-nav-inner">
                        <Brand />
                        <ThemeButton theme={theme} onToggle={toggleTheme} />
                    </div>
                </header>
                <LoginForm onSuccess={checkAuth} />
                <p className="vd-auth-foot">© 2026 VoltEdge</p>
            </div>
        );
    }

    const displayName = isTelegram && tgUser
        ? tgUser.first_name || tgUser.username || 'User'
        : user.email.split('@')[0] || 'Account';
    const displayEmail = user.email;
    const avatarUrl = isTelegram && tgUser?.photo_url ? tgUser.photo_url : undefined;

    return (
        <div className={`vd ${isTelegram ? 'is-telegram' : ''}`}>
            <TopBar />

            <main id="main-content" tabIndex={-1} className="vd-main">
                <div className="cobalt-wrap vd-shell">
                    <section className="vd-pagehead">
                        <div>
                            <h1>Developer workspace</h1>
                            <p>Manage the credentials and endpoints your integrations use.</p>
                        </div>
                        {activeTab !== 'settings' && (
                            <button
                                type="button"
                                className="vd-btn vd-btn--primary vd-page-action"
                                onClick={activeTab === 'keys' ? () => setShowCreateKey(true) : () => setShowCreateWebhook(true)}
                            >
                                {activeTab === 'keys' ? 'Create API key' : 'Create webhook'}
                            </button>
                        )}
                    </section>

                    <div className="vd-tabs" role="tablist" aria-label="Dashboard sections" aria-orientation="horizontal" onKeyDown={handleTabKeyDown}>
                        <button
                            type="button"
                            role="tab"
                            id="vd-tab-keys"
                            aria-selected={activeTab === 'keys'}
                            tabIndex={activeTab === 'keys' ? 0 : -1}
                            aria-controls="vd-panel-keys"
                            className={`vd-tab ${activeTab === 'keys' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('keys')}
                        >
                            API keys
                        </button>
                        <button
                            type="button"
                            role="tab"
                            id="vd-tab-webhooks"
                            aria-selected={activeTab === 'webhooks'}
                            tabIndex={activeTab === 'webhooks' ? 0 : -1}
                            aria-controls="vd-panel-webhooks"
                            className={`vd-tab ${activeTab === 'webhooks' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('webhooks')}
                        >
                            Webhooks
                        </button>
                        <button
                            type="button"
                            role="tab"
                            id="vd-tab-settings"
                            aria-selected={activeTab === 'settings'}
                            tabIndex={activeTab === 'settings' ? 0 : -1}
                            aria-controls="vd-panel-settings"
                            className={`vd-tab ${activeTab === 'settings' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('settings')}
                        >
                            Settings
                        </button>
                    </div>

                    {(['keys', 'webhooks', 'settings'] as const).map((panelTab) => (
                        <div
                            key={panelTab}
                            id={`vd-panel-${panelTab}`}
                            className="vd-workspace-panel"
                            role="tabpanel"
                            aria-labelledby={`vd-tab-${panelTab}`}
                            tabIndex={0}
                            hidden={activeTab !== panelTab}
                        >
                            {activeTab === panelTab && <>
                            {activeTab === 'keys' && (
                                <section className="vd-sec">
                                    <div className="vd-sec-head">
                                        <h2>API keys</h2>
                                        <span className="vd-section-note">{apiKeys.length} {apiKeys.length === 1 ? 'record' : 'records'}</span>
                                    </div>

                                    <AnimatePresence>
                                        {newKeyValue && (
                                            <motion.div
                                                className="vd-reveal"
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                exit={{ opacity: 0 }}
                                                transition={{ duration: 0.18 }}
                                            >
                                                <div className="vd-reveal-head">
                                                    <div>
                                                        <h3>API key created</h3>
                                                        <p>Save this key now. You won&apos;t be able to see it again.</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="vd-icon-btn"
                                                        onClick={() => setNewKeyValue(null)}
                                                        aria-label="Dismiss new key"
                                                    >
                                                        <X size={15} aria-hidden="true" />
                                                    </button>
                                                </div>
                                                <div className="vd-keybox">
                                                    <code>{newKeyValue}</code>
                                                    <button
                                                        type="button"
                                                        className="vd-btn vd-btn--ghost vd-btn--sm"
                                                        onClick={() => copyToClipboard(newKeyValue, 'new')}
                                                    >
                                                        {copiedKey === 'new' ? (
                                                            <Check size={14} aria-hidden="true" />
                                                        ) : (
                                                            <Copy size={14} aria-hidden="true" />
                                                        )}
                                                        {copiedKey === 'new' ? 'Copied' : 'Copy'}
                                                    </button>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                    {showCreateKey && (
                                        <form className="vd-formcard" aria-label="Create API key" onSubmit={(event) => { event.preventDefault(); void createApiKey(); }}>
                                            <div className="vd-formcard-head">
                                                <h3>Create API key</h3>
                                                <p>Name the key so you can recognize it later.</p>
                                            </div>
                                            <div className="vd-formgrid">
                                                <label className="vd-input">
                                                    <span>Key name</span>
                                                    <input
                                                        type="text"
                                                        required
                                                        name="keyName"
                                                        aria-describedby="vd-key-name-help"
                                                        placeholder="Key name (e.g., Production, Development)"
                                                        value={newKeyName}
                                                        onChange={(e) => setNewKeyName(e.target.value)}
                                                    />
                                                    <small id="vd-key-name-help" className="vd-field-help">Use an app or environment name, such as Production.</small>
                                                </label>
                                                <label className="vd-input">
                                                    <span>Rate limit</span>
                                                    <input
                                                        type="number"
                                                        required
                                                        name="rateLimit"
                                                        aria-describedby="vd-key-rate-help"
                                                        placeholder="Rate limit (default: 100)"
                                                        value={newKeyRateLimit}
                                                        onChange={(e) => setNewKeyRateLimit(parseInt(e.target.value) || 100)}
                                                        min={1}
                                                        step={1}
                                                    />
                                                    <small id="vd-key-rate-help" className="vd-field-help">Requests per minute. Minimum 1; default 100.</small>
                                                </label>
                                            </div>
                                            <div className="vd-form-actions">
                                                <button
                                                    type="submit"
                                                    className="vd-btn vd-btn--primary"
                                                    disabled={!newKeyName.trim()}
                                                >
                                                    Create API key
                                                </button>
                                                <button
                                                    type="button"
                                                    className="vd-btn vd-btn--ghost"
                                                    onClick={() => setShowCreateKey(false)}
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </form>
                                    )}

                                    {apiKeys.length === 0 ? (
                                        <div className="vd-empty">
                                            <span className="vd-empty-icon">
                                                <Key size={20} aria-hidden="true" />
                                            </span>
                                            <h3>No API keys found</h3>
                                            <p>Create a key to authenticate requests from your application. Keep the full key in your server environment.</p>
                                            <button
                                                type="button"
                                                className="vd-btn vd-btn--ghost"
                                                onClick={() => setShowCreateKey(true)}
                                            >
                                                <Plus size={14} aria-hidden="true" />
                                                Create API key
                                            </button>
                                        </div>
                                    ) : (
                                        <ul className="vd-list">
                                            {apiKeys.map((key) => (
                                                <li key={key.id}>
                                                    <article className={`vd-row vd-row--key ${!key.is_active ? 'is-muted' : ''}`}>
                                                        <div className="vd-row-main">
                                                            <div className="vd-row-title">
                                                                <h3>{key.name}</h3>
                                                                {!key.is_active && (
                                                                    <span className="vd-pill vd-pill--danger">Revoked</span>
                                                                )}
                                                            </div>
                                                            <div className="vd-keymask">
                                                                <code>
                                                                    {key.prefix}
                                                                    <span className="vd-keymask-dots" aria-hidden="true">
                                                                        ••••••
                                                                    </span>
                                                                </code>
                                                            </div>
                                                            <div className="vd-meta">
                                                                <span>ID: <b>{key.id.slice(0, 8)}</b></span>
                                                                <span>
                                                                    Rate limit <b>{key.rate_limit}/min</b>
                                                                </span>
                                                                {key.last_used ? (
                                                                    <span>
                                                                        Last used{' '}
                                                                        <b>{new Date(key.last_used).toLocaleDateString()}</b>
                                                                    </span>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                        <div className="vd-row-actions">
                                                            <button
                                                                type="button"
                                                                className="vd-mini"
                                                                onClick={() => copyToClipboard(key.id, `id-${key.id}`)}
                                                                aria-label={`Copy ID for ${key.name}`}
                                                                title="Copy key ID"
                                                            >
                                                                {copiedKey === `id-${key.id}` ? (
                                                                    <Check size={15} aria-hidden="true" />
                                                                ) : (
                                                                    <Copy size={15} aria-hidden="true" />
                                                                )}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="vd-text-btn vd-text-btn--danger"
                                                                onClick={() => deleteApiKey(key.id)}
                                                                aria-label={`Revoke ${key.name}`}
                                                                title="Revoke key"
                                                            >
                                                                Revoke
                                                            </button>
                                                        </div>
                                                    </article>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    <aside className="vd-guide" aria-labelledby="vd-key-guide-title">
                                        <h3 id="vd-key-guide-title">Use your key in a request</h3>
                                        <code>X-API-Key: px_your_key</code>
                                    </aside>
                                </section>
                            )}

                            {activeTab === 'webhooks' && (
                                <section className="vd-sec">
                                    <div className="vd-sec-head">
                                        <h2>Webhooks</h2>
                                        <span className="vd-section-note">{webhooks.length} {webhooks.length === 1 ? 'endpoint' : 'endpoints'}</span>
                                    </div>

                                    {showCreateWebhook && (
                                        <form className="vd-formcard" aria-label="Create webhook" onSubmit={(event) => { event.preventDefault(); void createWebhook(); }}>
                                            <div className="vd-formcard-head">
                                                <h3>New webhook</h3>
                                                <p>Point VoltEdge at an HTTPS endpoint you control.</p>
                                            </div>
                                            <label className="vd-input">
                                                <span>Target URL</span>
                                                <input
                                                    type="url"
                                                    required
                                                    name="webhookUrl"
                                                    autoComplete="url"
                                                    aria-describedby="vd-webhook-url-help"
                                                    placeholder="Target URL (https://example.com/webhook)"
                                                    value={newWebhookUrl}
                                                    onChange={(e) => setNewWebhookUrl(e.target.value)}
                                                />
                                                <small id="vd-webhook-url-help" className="vd-field-help">Use a full HTTPS URL for an endpoint you control.</small>
                                            </label>
                                            <fieldset className="vd-input vd-event-fields">
                                                <legend>Events</legend>
                                                <div className="vd-checks">
                                                    <label className="vd-check">
                                                        <input
                                                            type="checkbox"
                                                            checked={newWebhookEvents.includes('upload')}
                                                            onChange={(e) =>
                                                                setNewWebhookEvents(
                                                                    e.target.checked
                                                                        ? [...newWebhookEvents.filter((x) => x !== 'upload'), 'upload']
                                                                        : newWebhookEvents.filter((x) => x !== 'upload')
                                                                )
                                                            }
                                                        />
                                                        <span>upload</span>
                                                    </label>
                                                    <label className="vd-check">
                                                        <input
                                                            type="checkbox"
                                                            checked={newWebhookEvents.includes('delete')}
                                                            onChange={(e) =>
                                                                setNewWebhookEvents(
                                                                    e.target.checked
                                                                        ? [...newWebhookEvents.filter((x) => x !== 'delete'), 'delete']
                                                                        : newWebhookEvents.filter((x) => x !== 'delete')
                                                                )
                                                            }
                                                        />
                                                        <span>delete</span>
                                                    </label>
                                                </div>
                                            </fieldset>
                                            <div className="vd-form-actions">
                                                <button
                                                    type="submit"
                                                    className="vd-btn vd-btn--primary"
                                                    disabled={!newWebhookUrl.trim()}
                                                >
                                                    Create webhook
                                                </button>
                                                <button
                                                    type="button"
                                                    className="vd-btn vd-btn--ghost"
                                                    onClick={() => setShowCreateWebhook(false)}
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </form>
                                    )}

                                    {webhooks.length === 0 ? (
                                        <div className="vd-empty">
                                            <span className="vd-empty-icon">
                                                <WebhookIcon size={20} aria-hidden="true" />
                                            </span>
                                            <h3>No webhooks configured</h3>
                                            <p>Add an endpoint to be notified automatically when upload or delete events happen.</p>
                                            <button
                                                type="button"
                                                className="vd-btn vd-btn--ghost"
                                                onClick={() => setShowCreateWebhook(true)}
                                            >
                                                <Plus size={14} aria-hidden="true" />
                                                Create webhook
                                            </button>
                                        </div>
                                    ) : (
                                        <ul className="vd-list">
                                            {webhooks.map((webhook) => (
                                                <li key={webhook.id}>
                                                    <article className={`vd-row ${!webhook.is_active ? 'is-muted' : ''}`}>
                                                        <span className="vd-row-icon">
                                                            <WebhookIcon size={16} aria-hidden="true" />
                                                        </span>
                                                        <div className="vd-row-main">
                                                            <div className="vd-row-title">
                                                                <h3 className="vd-row-url">{webhook.url}</h3>
                                                                {webhook.is_active ? (
                                                                    <span className="vd-pill vd-pill--success">Active</span>
                                                                ) : (
                                                                    <span className="vd-pill vd-pill--danger">Inactive</span>
                                                                )}
                                                            </div>
                                                            <div className="vd-chiplist">
                                                                {webhook.events.map((event) => (
                                                                    <span key={event} className="vd-chip">
                                                                        {event}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                            <div className="vd-meta">
                                                                <span>
                                                                    ID <b>{webhook.id.slice(0, 8)}</b>
                                                                </span>
                                                                <span>
                                                                    Created{' '}
                                                                    <b>{new Date(webhook.created_at).toLocaleDateString()}</b>
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="vd-row-actions">
                                                            <button
                                                                type="button"
                                                                className="vd-btn vd-btn--ghost vd-btn--sm"
                                                                onClick={() => testWebhook(webhook)}
                                                                disabled={testingId === webhook.id}
                                                                title="Send a test request to this endpoint"
                                                            >
                                                                <Send size={13} aria-hidden="true" />
                                                                {testingId === webhook.id ? 'Sending...' : 'Send test'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="vd-mini vd-mini--danger"
                                                                onClick={() => deleteWebhook(webhook.id)}
                                                                aria-label={`Delete webhook ${webhook.url}`}
                                                                title="Delete webhook"
                                                            >
                                                                <Trash2 size={15} aria-hidden="true" />
                                                            </button>
                                                        </div>
                                                    </article>
                                                </li>
                                            ))}
                                        </ul>
                                    )}

                                    <aside className="vd-guide" aria-labelledby="vd-webhook-guide-title">
                                        <h3 id="vd-webhook-guide-title">Verify your integration</h3>
                                        <p>A dispatched test does not confirm delivery. Check your server logs to verify it arrived.</p>
                                    </aside>
                                </section>
                            )}

                            {activeTab === 'settings' && (
                                <section className="vd-sec">
                                    <div className="vd-sec-head">
                                        <h2>Settings</h2>
                                        <span className="vd-section-note">Account details</span>
                                    </div>

                                    <dl className="vd-panel">
                                        <div className="vd-def">
                                            <dt className="vd-def-label">Account type</dt>
                                            <dd className="vd-def-value">{isTelegram ? 'Telegram' : user.role || 'User'}</dd>
                                        </div>
                                        <div className="vd-def">
                                            <dt className="vd-def-label">Account email</dt>
                                            <dd className="vd-def-value">
                                                <User size={15} aria-hidden="true" />
                                                <span className="vd-break">{user.email}</span>
                                            </dd>
                                        </div>
                                        <div className="vd-def">
                                            <dt className="vd-def-label">Account ID</dt>
                                            <dd className="vd-def-value vd-def-value--mono">
                                                <span className="vd-break">{user.id}</span>
                                                <button
                                                    type="button"
                                                    className="vd-mini"
                                                    onClick={() => copyToClipboard(user.id, 'user-id')}
                                                    aria-label="Copy account ID"
                                                    title="Copy account ID"
                                                >
                                                    {copiedKey === 'user-id' ? (
                                                        <Check size={14} aria-hidden="true" />
                                                    ) : (
                                                        <Copy size={14} aria-hidden="true" />
                                                    )}
                                                </button>
                                            </dd>
                                        </div>
                                        <div className="vd-def">
                                            <dt className="vd-def-label">Member since</dt>
                                            <dd className="vd-def-value">
                                                {new Date(user.created_at).toLocaleDateString(undefined, {
                                                    year: 'numeric',
                                                    month: 'long',
                                                    day: 'numeric'
                                                })}
                                            </dd>
                                        </div>
                                        {user.last_login ? (
                                            <div className="vd-def">
                                                <dt className="vd-def-label">Previous session</dt>
                                                <dd className="vd-def-value">
                                                    {new Date(user.last_login).toLocaleString()}
                                                </dd>
                                            </div>
                                        ) : null}
                                    </dl>

                                    <div className="vd-session">
                                        <div>
                                            <h3>Session</h3>
                                            <p>Sign out of this browser. Your API keys stay active.</p>
                                        </div>
                                        <button type="button" className="vd-btn vd-btn--ghost" onClick={handleLogout}>
                                            <LogOut size={14} aria-hidden="true" />
                                            Sign out
                                        </button>
                                    </div>
                                </section>
                            )}
                            </>}
                        </div>
                    ))}

                </div>
            </main>

            <footer className="cobalt-wrap vd-shell vd-footer">
                <AccountControls
                    theme={theme}
                    onToggleTheme={toggleTheme}
                    name={displayName}
                    email={displayEmail}
                    avatarUrl={avatarUrl}
                    onSignOut={handleLogout}
                />
                <div className="vd-footer-links-row">
                    <span>© 2026 VoltEdge</span>
                    <nav className="vd-footer-links" aria-label="Footer">
                        <Link href="/">Home</Link>
                        <Link href="/docs">Docs</Link>
                        <Link href="/dashboard">Dashboard</Link>
                        <a href="https://github.com/taslim19/CoreEdge" target="_blank" rel="noreferrer">
                            GitHub
                        </a>
                    </nav>
                </div>
            </footer>

            <div className="vd-toast-wrap">
                <AnimatePresence>
                    {notice && (
                        <motion.div
                            key={`${notice.kind}-${notice.message}`}
                            className={`vd-toast vd-toast--${notice.kind}`}
                            role={notice.kind === 'error' ? 'alert' : 'status'}
                            aria-atomic="true"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.18 }}
                        >
                            <span className="vd-toast-dot" aria-hidden="true" />
                            <span>{notice.message}</span>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
    const [isLogin, setIsLogin] = useState(true);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showToast, setShowToast] = useState(false);
    const [toastMessage, setToastMessage] = useState('Coming Soon!');
    const telegramWidgetContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        window.handleGoogleResponse = async (response: any) => {
            setLoading(true);
            try {
                const res = await fetch('/api/v2/auth/google', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ credential: response.credential })
                });
                const data = await res.json();

                if (data.success) {
                    onSuccess();
                } else {
                    setError(data.error?.message || 'Google Auth Failed');
                }
            } catch (err) {
                setError('Google Auth Error');
            } finally {
                setLoading(false);
            }
        };
    }, [onSuccess]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const endpoint = isLogin ? '/api/v2/auth/login' : '/api/v2/auth/register';
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });

            const data = await res.json();

            if (res.ok) {
                onSuccess();
            } else {
                setError(data.error?.message || 'An error occurred');
            }
        } catch (err) {
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleSocialLogin = (provider: string) => {
        if (provider === 'google') {
            if (window.google) {
                window.google.accounts.id.initialize({
                    client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '',
                    callback: window.handleGoogleResponse
                });
                window.google.accounts.id.prompt();
            } else {
                setError('Google Script not loaded');
            }
        } else if (provider === 'telegram') {
            const isMiniApp = (window as any).Telegram?.WebApp?.initData;

            if (isMiniApp) {
                setToastMessage('Auto-authenticating via Telegram...');
                setShowToast(true);
                setTimeout(() => {
                    setShowToast(false);
                    onSuccess();
                }, 2000);
            } else if (telegramWidgetContainerRef.current && telegramWidgetContainerRef.current.children.length === 0) {
                setToastMessage('Loading Telegram Login...');
                setShowToast(true);

                const script = document.createElement('script');
                script.src = 'https://telegram.org/js/telegram-widget.js?22';
                script.setAttribute('data-telegram-login', 'voltedgebot');
                script.setAttribute('data-size', 'large');
                script.setAttribute('data-auth-url', '/api/v2/auth/telegram');
                script.setAttribute('data-request-access', 'write');
                script.async = true;
                telegramWidgetContainerRef.current.appendChild(script);

                setTimeout(() => setShowToast(false), 2000);
            } else {
                setToastMessage('Please use the widget below');
                setShowToast(true);
                setTimeout(() => setShowToast(false), 3000);
            }
        } else {
            setToastMessage('Coming Soon!');
            setShowToast(true);
            setTimeout(() => setShowToast(false), 3000);
        }
    };

    return (
        <main id="main-content" tabIndex={-1} className="vd-auth-main">
            <div className="vd-auth-card">
                <span className="vd-eyebrow">
                    Console access
                </span>
                <h1>{isLogin ? 'Login' : 'Sign Up'}</h1>
                <p className="vd-auth-sub">{isLogin ? 'Welcome back!' : 'Create your account'}</p>

                {error && (
                    <div className="vd-alert" role="alert">
                        <AlertCircle size={16} aria-hidden="true" />
                        <span>{error}</span>
                    </div>
                )}

                <form className="vd-auth-form" onSubmit={handleSubmit} aria-busy={loading}>
                    <label className="vd-input">
                        <span>Email</span>
                        <input
                            type="email"
                            name="email"
                            autoComplete="email"
                            placeholder="Email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                    </label>
                    <label className="vd-input">
                        <span>Password</span>
                        <input
                            type="password"
                            name="password"
                            autoComplete={isLogin ? 'current-password' : 'new-password'}
                            aria-describedby="vd-password-help"
                            placeholder="Password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            minLength={8}
                        />
                        <small id="vd-password-help" className="vd-field-help">Use at least 8 characters.</small>
                    </label>
                    <button
                        type="submit"
                        className="vd-btn vd-btn--primary vd-btn--lg vd-btn--block"
                        disabled={loading}
                    >
                        {loading ? 'Please wait...' : isLogin ? 'Login' : 'Sign Up'}
                    </button>
                </form>

                <div className="vd-or">
                    <span>or</span>
                </div>

                <div className="vd-social">
                    <button type="button" className="vd-social-btn" onClick={() => handleSocialLogin('telegram')}>
                        <TelegramIcon />
                        Continue with Telegram
                    </button>

                    <div ref={telegramWidgetContainerRef} className="vd-telegram-container" />

                    <button type="button" className="vd-social-btn" onClick={() => handleSocialLogin('google')}>
                        <GoogleIcon />
                        Continue with Google
                    </button>
                </div>

                <p className="vd-auth-switch">
                    {isLogin ? "Don't have an account? " : 'Already have an account? '}
                    <button
                        type="button"
                        onClick={() => {
                            setIsLogin(!isLogin);
                            setError('');
                        }}
                    >
                        {isLogin ? 'Sign up' : 'Login'}
                    </button>
                </p>

                <Link href="/" className="vd-back">
                    ← Back to home
                </Link>
            </div>

            <AnimatePresence>
                {showToast && (
                    <motion.div
                        className="vd-toast-wrap"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.18 }}
                    >
                        <div className="vd-toast" role="status">
                            <span className="vd-toast-dot" aria-hidden="true" />
                            <span>{toastMessage}</span>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </main>
    );
}
