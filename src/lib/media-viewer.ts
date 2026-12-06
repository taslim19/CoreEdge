import type { ImageRecord } from './db';

// This route returns a standalone document, so app layouts/styles do not reach it.
function escapeHTML(value: string | number): string {
    const entities: Record<string, string> = {
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    };
    return String(value).replace(/[&<>"']/g, character => entities[character] ?? character);
}

export function renderMediaViewer(record: ImageRecord): string {
    const isVideo = record.metadata?.type?.startsWith('video/') === true;
    const label = isVideo ? 'Video preview' : 'Image preview';
    // Keep existing raw-media URLs and content negotiation intact.
    const source = escapeHTML(`/i/${encodeURIComponent(record.id)}${isVideo ? '.mp4' : '.jpg'}`);
    const id = escapeHTML(record.id);
    const type = escapeHTML(record.metadata?.type || 'Unknown');
    const bytes = Number(record.metadata?.size);
    const size = Number.isFinite(bytes) && bytes >= 0
        ? bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`
        : 'Unknown';
    const views = Number.isFinite(Number(record.views)) ? Math.max(0, Number(record.views)).toLocaleString('en-US') : '0';
    const date = new Date(record.created_at);
    const validDate = Number.isFinite(date.getTime());
    const dateLabel = validDate ? new Intl.DateTimeFormat('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
    }).format(date) : 'Unknown';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${label} | VoltEdge</title>
    <meta property="og:title" content="VoltEdge Media">
    <meta property="og:site_name" content="VoltEdge">
    ${isVideo ? `<meta property="og:type" content="video.other">
    <meta property="og:video" content="${source}">
    <meta property="og:video:type" content="${type}">
    <meta property="og:video:width" content="1280">
    <meta property="og:video:height" content="720">` : `<meta property="og:type" content="website">
    <meta property="og:image" content="${source}">`}
    <meta name="twitter:card" content="summary_large_image">
    <link rel="icon" href="/icon.svg" type="image/svg+xml">
    <link rel="preload" href="/fonts/Inter-Variable.woff2" as="font" type="font/woff2" crossorigin>
    <script>try { if (localStorage.getItem('voltedge_theme') === 'dark') document.documentElement.dataset.theme = 'dark'; } catch {}</script>
    <style>
        @font-face { font-family: Inter; src: url('/fonts/Inter-Variable.woff2') format('woff2'); font-weight: 400 700; font-display: swap; }
        @font-face { font-family: 'Space Grotesk'; src: url('/fonts/SpaceGrotesk-Variable.woff2') format('woff2'); font-weight: 400 700; font-display: swap; }
        @font-face { font-family: 'IBM Plex Mono'; src: url('/fonts/IBMPlexMono-Regular.woff2') format('woff2'); font-weight: 400; font-display: swap; }
        :root { color-scheme: light; --paper: #f4f2ec; --surface: #fffdf9; --ink: #181d2a; --muted: #50586b; --rule: #c8c9cf; --blue: #173ad4; --on-blue: #fff; --stage: #eae8e2; }
        html[data-theme='dark'] { color-scheme: dark; --paper: #101525; --surface: #192238; --ink: #edf1fd; --muted: #b2bed9; --rule: #43516f; --blue: #a9bfff; --on-blue: #101525; --stage: #111a2d; }
        * { box-sizing: border-box; }
        body { margin: 0; background: var(--paper); color: var(--ink); font: 400 15px/1.6 Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
        a { color: inherit; text-underline-offset: 3px; }
        a:focus-visible, video:focus-visible { outline: 3px solid var(--blue); outline-offset: 4px; }
        [hidden] { display: none !important; }
        .wrap { width: min(100%, 1080px); padding-inline: clamp(18px, 3.7vw, 44px); margin-inline: auto; }
        .header { border-bottom: 1px solid var(--rule); }
        .header-inner { min-height: 70px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
        .brand { display: inline-flex; align-items: center; gap: 7px; font: 700 27px/1.1 'Space Grotesk', Inter, sans-serif; letter-spacing: -.035em; text-decoration: none; }
        .brand::before { content: ''; width: 8px; height: 19px; background: var(--blue); }
        .header-link { color: var(--muted); font-size: 13px; font-weight: 600; text-decoration: none; }
        .header-link:hover { color: var(--blue); }
        main { padding-block: clamp(24px, 4vw, 44px); }
        .heading { display: flex; align-items: end; justify-content: space-between; gap: 20px; margin-bottom: 22px; }
        .heading-copy { min-width: 0; }
        .eyebrow { margin: 0 0 5px; color: var(--muted); font-size: 13px; }
        h1 { margin: 0; font: 600 clamp(26px, 4vw, 38px)/1.2 'Space Grotesk', Inter, sans-serif; letter-spacing: -.035em; overflow-wrap: anywhere; }
        .actions { display: flex; flex-wrap: wrap; gap: 8px; flex-shrink: 0; }
        .button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 10px 16px; border: 1px solid var(--rule); border-radius: 6px; background: var(--surface); text-decoration: none; font-size: 13px; font-weight: 600; }
        .button:hover { border-color: var(--blue); }
        .button.primary { color: var(--on-blue); background: var(--blue); border-color: var(--blue); }
        figure { margin: 0; border: 1px solid var(--rule); border-radius: 6px; overflow: hidden; background: var(--surface); }
        .stage { display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; min-height: 260px; padding: clamp(12px, 2.5vw, 28px); background: var(--stage); }
        .media { display: block; width: auto; height: auto; max-width: 100%; max-height: 72vh; max-height: 72svh; object-fit: contain; }
        video.media { background: #000; }
        figcaption { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px 18px; padding: 12px 18px; border-top: 1px solid var(--rule); color: var(--muted); font-size: 13px; }
        figcaption a { color: var(--blue); }
        .error { padding: 40px 12px; text-align: center; }
        .error p { margin: 0 0 8px; }
        .error a { color: var(--blue); }
        .metadata { display: grid; grid-template-columns: 1.3fr 1fr .7fr 1.2fr; gap: 0 24px; margin: 24px 0 0; padding: 18px 0; border-block: 1px solid var(--rule); }
        .metadata > div { min-width: 0; }
        dt { color: var(--muted); font-size: 12px; }
        dd { margin: 4px 0 0; font-size: 14px; overflow-wrap: anywhere; }
        .footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px 18px; margin-top: 18px; color: var(--muted); font-size: 12px; }
        .identifier { font-family: 'IBM Plex Mono', ui-monospace, monospace; overflow-wrap: anywhere; }
        @media (max-width: 600px) {
            .header-inner { min-height: 62px; }
            .brand { font-size: 24px; }
            .heading { flex-direction: column; align-items: stretch; gap: 16px; }
            .actions .button { flex: 1; }
            .stage { min-height: 200px; }
            .media { max-height: 68vh; max-height: 68svh; }
            .metadata { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
        }
        @media (forced-colors: active) { .button, figure, .metadata { border-color: CanvasText; } .brand::before { background: LinkText; } }
    </style>
</head>
<body>
    <header class="header">
        <div class="wrap header-inner">
            <a class="brand" href="/" aria-label="VoltEdge home">VoltEdge</a>
            <a class="header-link" href="/docs">API reference</a>
        </div>
    </header>
    <main class="wrap" id="main-content" data-media-id="${id}">
        <div class="heading">
            <div class="heading-copy">
                <p class="eyebrow">Shared ${isVideo ? 'video' : 'image'}</p>
                <h1 id="media-title">${label}</h1>
            </div>
            <nav class="actions" aria-label="File actions">
                <a class="button" href="/">Upload new</a>
                <a class="button primary" id="download" href="${source}" download>Download file</a>
            </nav>
        </div>
        <figure aria-labelledby="media-title">
            <div class="stage">
                ${isVideo ? `<video class="media" id="media" src="${source}" playsinline controls preload="metadata" aria-label="Shared video"></video>` : `<img class="media" id="media" src="${source}" alt="Shared image" decoding="async">`}
                <div class="error" id="media-error" role="status" hidden>
                    <p>The preview could not be loaded.</p>
                    <a href="${source}">Open the original file</a>
                </div>
            </div>
            <figcaption>
                <span>${isVideo ? 'Use the player controls to play or seek.' : 'Scaled to fit. The original file is unchanged.'}</span>
                <a href="${source}" target="_blank" rel="noopener noreferrer">Open original</a>
            </figcaption>
        </figure>
        <dl class="metadata" aria-label="File details">
            <div><dt>File type</dt><dd>${type}</dd></div>
            <div><dt>Size</dt><dd>${size}</dd></div>
            <div><dt>Views</dt><dd>${views}</dd></div>
            <div><dt>Uploaded · UTC</dt><dd>${validDate ? `<time datetime="${date.toISOString()}">${dateLabel}</time>` : dateLabel}</dd></div>
        </dl>
        <footer class="footer">
            <span class="identifier">Link ID: ${id}</span>
            <span>Hosted with VoltEdge</span>
        </footer>
    </main>
    <script>
        const media = document.getElementById('media');
        const showError = () => {
            media.hidden = true;
            document.getElementById('media-error').hidden = false;
        };
        media.addEventListener('error', showError);
        if (media.tagName === 'IMG' && media.complete && !media.naturalWidth) showError();
        if (media.tagName === 'VIDEO' && media.error) showError();
        // Names from older records are absent server-side. Use the name already
        // saved by this browser, without guessing or modifying the shared URL.
        try {
            const history = JSON.parse(localStorage.getItem('voltedge_history') || '[]');
            const id = document.getElementById('main-content').dataset.mediaId;
            const entry = Array.isArray(history) ? history.find(item => item && item.id === id) : null;
            if (entry && typeof entry.name === 'string' && entry.name.trim()) {
                document.getElementById('media-title').textContent = entry.name;
                document.title = entry.name + ' | VoltEdge';
                document.getElementById('download').download = entry.name;
                if (media.tagName === 'IMG') media.alt = entry.name;
            }
        } catch {}
    </script>
</body>
</html>`;
}
