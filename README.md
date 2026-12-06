# VoltEdge

**Upload media. Share a link. Keep control of your storage.**

[![Next.js](https://img.shields.io/badge/Next.js-App_Router-111111?logo=nextdotjs)](https://nextjs.org/)
[![Storage](https://img.shields.io/badge/Storage-HF_Hub_Buckets-FFD21E?logo=huggingface)](https://huggingface.co/docs/hub/en/storage-buckets-s3)
[![Redis](https://img.shields.io/badge/Metadata-Upstash_Redis-00E699)](https://upstash.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

VoltEdge is an open-source image and video hosting application built with Next.js. It includes a browser uploader, shareable media pages, versioned upload APIs, an account dashboard, and Telegram integration. Redis stores metadata; media lives in the configured backend.

**This guide uses a private Hugging Face Hub Bucket for new browser/API uploads.** Cloudflare R2 and Telegram remain supported for compatible deployments and historical links. Selecting HF does not migrate old files or mirror uploads into Telegram.

[Live application](https://hunters.indevs.in/) · [API reference](https://hunters.indevs.in/docs) · [HF setup](docs/hf-bucket.md) · [Security rollout](docs/security-rollout.md)

## Contents

- [Features](#features)
- [Storage architecture](#storage-architecture)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Telegram setup](#telegram-setup)
- [API usage](#api-usage)
- [Limits and operational notes](#limits-and-operational-notes)
- [Security and verification](#security-and-verification)
- [Project structure](#project-structure)
- [Contributing and support](#contributing-and-support)

## Features

- **Browser uploads:** drag-and-drop images/videos, progress, copyable links, QR codes, and recent uploads on the current device.
- **Cobalt Relay interface:** responsive Upload, Dashboard, and API Docs pages, light/dark themes, self-hosted fonts, and reduced-motion support.
- **Media viewer:** responsive standalone image/video pages with video controls, file details, and download/raw-media actions.
- **Private HF storage:** direct-to-bucket signed uploads, server-side object verification, and streamed delivery through stable application URLs.
- **Versioned APIs:** v1 compatibility and v2 optional account/API-key authentication, with small-file form uploads and a direct-upload protocol.
- **Accounts and dashboard:** email/password authentication, verified Telegram sign-in, API-key management, and upload-webhook configuration. Google sign-in requires additional configuration.
- **Metadata and counters:** media size/type, creation time, and view counters stored in Redis.
- **Custom link IDs:** readable slugs remain separate from random object keys in signed upload flows.

Storage, traffic, and execution limits depend on your providers and deployment. This project does not provide unlimited storage or guaranteed free hosting.

### Technology

| Layer | Implementation |
| --- | --- |
| Application | Next.js App Router, React, TypeScript, Node.js route handlers |
| Interface | CSS, Framer Motion, Lucide icons, self-hosted fonts |
| Storage | HF Hub Buckets / optional Cloudflare R2 through the AWS S3 SDK; Telegram Bot API for legacy/bot paths |
| Metadata | Upstash Redis |
| Authentication | JWT sessions, bcrypt password hashing, verified Telegram data, optional Google ID tokens |
| Utilities | QR code generation and Vercel Analytics |

## Storage architecture

```mermaid
flowchart LR
    Client[Browser / API client] -->|Initialize upload| App[Next.js application]
    App -->|Signed URL and ticket| Client
    Client -->|Conditional signed PUT| HF[Private HF Hub Bucket]
    Client -->|Complete with ticket| App
    App -->|HEAD: verify size and MIME| HF
    App -->|Atomic registration| Redis[Upstash Redis]
    Visitor[Share-link visitor] -->|/i/id| App
    App -->|Stream media / byte range| HF
    Redis -->|Record and provider| App
    App --> Legacy[Existing R2 / Telegram media]
```

| Upload path | With `UPLOAD_STORAGE_PROVIDER=hf` |
| --- | --- |
| Browser uploader | HF direct upload: `init` → signed `PUT` → `complete` |
| `/api/v1/upload` and `/api/v2/upload` | HF form upload for small files; direct upload for larger files |
| Versioned `/upload/init` and `/upload/complete` | Signed HF sessions; outstanding valid R2 tickets can still complete after switching providers |
| Telegram bot uploads | Existing Telegram/optional R2 handling; not switched to HF |
| Unversioned `/api/upload` | Legacy Telegram upload; prefer the versioned APIs |
| Existing `/i/<id>` links | Read from the provider recorded for that file |

**Set `UPLOAD_STORAGE_PROVIDER=hf` explicitly.** HF is the setup recommended here, not the implicit code default: unset/non-`hf` retains legacy/R2 selection for new uploads. This README does not change application routing.

HF uses a **Hub Bucket and S3 gateway key pair**, not Space disk, a dataset repository, or an ordinary `hf_...` access token in place of S3 keys. Shared Redis is required for HF and signed R2 registrations. A private bucket does not make the application's share links private: anyone with a link can access it.

Keep the buckets, credentials, and Redis records behind old links. Provider selection changes new writes; it does not migrate historical files. HF uploads may produce Telegram log messages, not a second media copy.

## Quick start

### 1. Prepare the services

- A Node.js environment compatible with your resolved Next.js version. Node.js 22.13+ is also needed by the Node type-stripping regression sources.
- An Upstash Redis database with its **REST URL and REST token**.
- A private HF Hub Bucket and S3 gateway credentials with the required bucket permissions.
- A Telegram bot and destination chat/channel for Telegram features and logs; give the bot permission to post there.
- A public HTTPS application URL for deployed Telegram login and webhook delivery.

See [the HF setup guide](docs/hf-bucket.md) and [HF's S3 gateway documentation](https://huggingface.co/docs/hub/en/storage-buckets-s3).

### 2. Clone and configure

```sh
git clone https://github.com/taslim19/CoreEdge.git
cd CoreEdge
cp .env.example .env.local
```

The example file still selects R2: **change it to `hf`**. Configure your own values:

```dotenv
NEXT_PUBLIC_BASE_URL=https://your-domain.example
UPLOAD_STORAGE_PROVIDER=hf

UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

HF_S3_NAMESPACE=your-hf-user-or-organization
HF_S3_BUCKET=your-private-bucket
HF_S3_ACCESS_KEY_ID=
HF_S3_SECRET_ACCESS_KEY=
HF_UPLOAD_SIGNING_SECRET=

JWT_SECRET=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
TELEGRAM_WEBHOOK_SECRET=
```

Empty fields are intentional; fill them before using the corresponding features. Never commit `.env.local` or real credentials.

Generate each signing/authentication secret **independently** in a trusted terminal:

```sh
openssl rand -hex 32
```

Run it separately for `JWT_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, and `HF_UPLOAD_SIGNING_SECRET`. Do not reuse one output across purposes. HF-only new uploads do **not** need `R2_UPLOAD_SIGNING_SECRET`.

### 3. Install and run locally

```sh
yarn install
yarn dev
```

For local browser work, use `NEXT_PUBLIC_BASE_URL=http://localhost:3000`. Use a public HTTPS deployment and the appropriate BotFather domain configuration for deployed Telegram login/webhooks.

Production commands:

```sh
yarn build
yarn start
```

These are operator instructions, not a claim that this README update ran them. The repository tracks `yarn.lock`, so these examples use Yarn. Several dependencies use `latest`, and lockfile coverage needs review; inspect resolved versions before deploying. Do not assume installs are reproducible across dates.

### 4. Deploy

Import your fork into Vercel, or deploy to a compatible Node.js host. Add the variables above to the intended environment, including its public base URL, then deploy.

- Environment-variable changes in Vercel need a new deployment before the app uses them.
- Configure bucket CORS for your application origin, `PUT`, and signed request headers including `Content-Type` and `If-None-Match`. Browsers set `Content-Length` themselves; the signed upload still binds it.
- Keep signing secrets consistent across instances and throughout init/completion.
- Register the Telegram webhook **separately**. Redeploying alone does not update Telegram's registered secret.

## Environment variables

### Core and HF storage

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_BASE_URL` | Application origin for links/callbacks; HTTPS in production, without a trailing slash |
| `UPLOAD_STORAGE_PROVIDER` | Set `hf` for new HF browser/versioned API uploads; unset/non-`hf` retains legacy/R2 selection |
| `UPSTASH_REDIS_REST_URL` | Shared metadata database REST endpoint |
| `UPSTASH_REDIS_REST_TOKEN` | Server-side Redis REST credential |
| `HF_S3_NAMESPACE` | HF user/organization namespace serving the bucket |
| `HF_S3_BUCKET` | Bucket name within that namespace |
| `HF_S3_ACCESS_KEY_ID` | HF S3 gateway access-key ID |
| `HF_S3_SECRET_ACCESS_KEY` | HF S3 gateway secret key |
| `HF_UPLOAD_SIGNING_SECRET` | Stable independent HF ticket secret; at least 32 characters |
| `JWT_SECRET` | Strong independent session secret; at least 32 UTF-8 bytes, not a placeholder/default |

### Telegram and optional account integrations

| Variable | Purpose |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Bot API operations and Telegram login-signature verification |
| `TELEGRAM_CHAT_ID` | Destination/storage chat for existing bot integrations |
| `TELEGRAM_WEBHOOK_SECRET` | Ingress secret matching Telegram's registered `secret_token` |
| `TELEGRAM_LOG_CHANNEL_ID` | Optional separate log destination |
| `ADMIN_ID` | Optional Telegram user ID for remaining admin commands; does not enable shell/eval |
| `GOOGLE_CLIENT_ID` | Optional server-side Google ID-token audience |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Matching optional public browser Google client ID |

### Optional R2 compatibility

Cloudflare R2 is **not required for new HF uploads**. Retain these when you need R2 reads or choose R2 writes:

| Variable | Purpose |
| --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare account containing the R2 bucket |
| `R2_ACCESS_KEY_ID` | Server-side R2 S3 access-key ID |
| `R2_SECRET_ACCESS_KEY` | Server-side R2 S3 secret key |
| `R2_BUCKET_NAME` | R2 bucket; fallback for older records without an explicit bucket |
| `R2_PUBLIC_BASE_URL` | Optional public delivery base; signed uploads can also use private R2 objects |
| `R2_UPLOAD_SIGNING_SECRET` | Independent secret ≥32 UTF-8 bytes for new signed R2 direct-upload sessions |
| `USE_R2_STORAGE` | Set `true` to enable existing R2 handling for large legacy multipart/bot uploads when configured |

New signed R2 objects use `signed-uploads/<version>/`, separate from legacy multipart keys. Do not introduce unsigned writers into that namespace. Do not delete old R2 files until they are migrated or their links are no longer needed.

## Telegram setup

### Website sign-in

The server verifies Login Widget/Mini App signatures and signed user identity. It does not trust a separately supplied client user object. Login data has a 300-second maximum age and 30-second future-clock tolerance.

For a fork:

1. Configure the bot's website domain through BotFather for your public application domain.
2. Match the widget's username to your `TELEGRAM_BOT_TOKEN`. It currently uses `voltedgebot` in [`src/app/dashboard/page.tsx`](src/app/dashboard/page.tsx); this is not currently an environment setting.
3. Configure `JWT_SECRET`, deploy, and test **Continue with Telegram** through to the dashboard.

The current deployment's Telegram sign-in was confirmed working by its operator. That does not verify a new fork's bot/domain configuration. Google sign-in is optional and needs matching browser/server client IDs and its own authorized-origin setup.

### Bot webhook

Configure `TELEGRAM_WEBHOOK_SECRET` in the deployment first. In your trusted shell, make the bot token, public base URL, and **same secret** available as environment variables, then register:

```sh
curl --fail-with-body --silent --show-error --request POST \
  "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  --data-urlencode "url=${NEXT_PUBLIC_BASE_URL}/api/webhook/telegram" \
  --data-urlencode "secret_token=${TELEGRAM_WEBHOOK_SECRET}"
```

Expect `"ok": true`. Setting Vercel variables alone does not configure Telegram. Rerun registration when the URL or secret changes; a redeploy with unchanged settings does not require it.

Ingress validates `X-Telegram-Bot-Api-Secret-Token` before parsing updates. Production `/sh` and `/eval` handlers have been removed.

Bot workflows include `/start`, `/help`, `/stats`, `/ping`, and replying to supported media with `/upload` or `/tgm`. `/logs` and `/usage` require the configured `ADMIN_ID`. Direct supported-media messages are handled in private chats; reply-based upload can operate in groups. The current handler processes photos, animations, and image/video documents, but not native `message.video` updates; send video as a document for this path.

Bot upload handling is separate from HF browser/API storage. The current backend uses the **Bot API**, not GramJS/MTProto; it needs no Telegram user-session string. Actual Bot API transfer limits still apply.

## API usage

Prefer v2 for account/API-key integration; v1 remains available. Versioned upload authentication is currently optional. Public share links are not authenticated downloads.

### Endpoint overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/upload`, `/api/v2/upload` | Small-file multipart upload: `file`, optional `customId` |
| `POST` | `/api/v1/upload/init`, `/api/v2/upload/init` | Initialize signed direct upload |
| `POST` | `/api/v1/upload/complete`, `/api/v2/upload/complete` | Complete with `{ "uploadToken": "..." }` |
| `GET` | `/api/v1/info/<id>` | Media metadata |
| `GET` | `/i/<id>` | Share/media viewer; response also depends on request headers |
| `POST` | `/api/v2/auth/register`, `/api/v2/auth/login` | Email/password registration and login |
| `GET` | `/api/v2/auth/me` | Current authenticated account |
| `POST` | `/api/v2/auth/logout` | Log out |
| `GET`, `POST` | `/api/v2/auth/telegram` | Verified Widget callback / Mini App `initData` |
| `POST` | `/api/v2/auth/google` | Optional Google ID-token authentication |
| `GET`, `POST` | `/api/v2/keys` | List/create API keys |
| `DELETE`, `PATCH` | `/api/v2/keys/<id>` | Delete / revoke an owned API key |
| `GET`, `POST` | `/api/v2/webhooks` | List/create upload notification webhooks |

V2 uploads accept `X-API-Key: <your-key>`, `Authorization: Bearer <your-token>`, or the existing `auth_token` cookie. Account/key management requires appropriate authentication. Keep session tokens and API keys out of public URLs.

### Small-file upload

An HF form upload must be at or below **10 MiB**; the host can impose a smaller body limit. Prefer direct uploads when that limit is unknown.

```sh
BASE_URL=https://your-domain.example

curl --fail-with-body --silent --show-error \
  --request POST "${BASE_URL}/api/v2/upload" \
  --header "X-API-Key: ${VOLTEDGE_API_KEY}" \
  --form "file=@./photo.jpg" \
  --form "customId=my-photo"
```

Set `VOLTEDGE_API_KEY` in your shell first, or omit that header for anonymous access. Do not manually set multipart `Content-Type`; curl supplies the boundary.

### Direct upload: init → PUT → complete

This works with HF and signed R2. The example requires **curl, jq, wc, tr, and basename**, a JPEG input, and an API key already set in your shell.

```sh
set -eu
BASE_URL=https://your-domain.example
FILE=./photo.jpg
CONTENT_TYPE=image/jpeg
FILE_SIZE=$(wc -c < "$FILE" | tr -d '[:space:]')

INIT_BODY=$(jq -n \
  --arg fileName "$(basename "$FILE")" \
  --arg contentType "$CONTENT_TYPE" \
  --argjson fileSize "$FILE_SIZE" \
  '{fileName: $fileName, fileSize: $fileSize, contentType: $contentType}')

INIT_RESPONSE=$(curl --fail-with-body --silent --show-error \
  --request POST "${BASE_URL}/api/v2/upload/init" \
  --header "X-API-Key: ${VOLTEDGE_API_KEY}" \
  --header 'Content-Type: application/json' \
  --data "$INIT_BODY")

UPLOAD_URL=$(printf '%s' "$INIT_RESPONSE" | jq -er '.data.uploadUrl')
UPLOAD_TOKEN=$(printf '%s' "$INIT_RESPONSE" | jq -er '.data.uploadToken')

curl --fail-with-body --silent --show-error \
  --request PUT "$UPLOAD_URL" \
  --header "Content-Type: ${CONTENT_TYPE}" \
  --header "Content-Length: ${FILE_SIZE}" \
  --header 'If-None-Match: *' \
  --data-binary "@${FILE}"

COMPLETE_BODY=$(jq -n --arg uploadToken "$UPLOAD_TOKEN" \
  '{uploadToken: $uploadToken}')

curl --fail-with-body --silent --show-error \
  --request POST "${BASE_URL}/api/v2/upload/complete" \
  --header "X-API-Key: ${VOLTEDGE_API_KEY}" \
  --header 'Content-Type: application/json' \
  --data "$COMPLETE_BODY"
```

- Send the declared MIME, exact body length, and `If-None-Match: *` on storage PUT. Browser `File` uploads set their own `Content-Length`.
- Use the same API version and v2 account identity at init and complete. Do not initialize anonymously and complete under a different identity.
- Tickets expire after one hour. Do not share/log them or presigned URLs.
- Completion verifies storage and derives metadata from the signed ticket. Client IDs, keys, sizes, and URLs are not a substitute for a ticket.
- Completion retries are idempotent. If a repeated conditional PUT returns `412`, try completing the existing session rather than overwriting it; the server still checks size and MIME.
- Outstanding valid HF/R2 tickets can complete after switching providers if their signing keys and storage access remain available.
- The returned `url` is the stable application link. Extension-based raw routes do not transcode: a compatibility `direct_url` ending in `.jpg` does not turn video into JPEG.

### Rate limits and webhooks

Versioned upload routes use Redis-backed limits: anonymous requests generally receive 20 requests/minute, authenticated v2 accounts 50, and API keys their configured limit (default 100). Init and complete also consume requests; these are not counts of completed uploads per minute.

Authenticated v2 uploads can emit `upload` notifications to configured webhooks. Delivery is best-effort: do not rely on a retry queue, cryptographic webhook HMAC verification, delete notifications, or a webhook DELETE endpoint. The existing `X-VoltEdge-Signature` header carries the configured secret verbatim, not a payload HMAC; treat it as a bearer secret and use HTTPS. Do not confuse outbound notification authentication with the separate Telegram ingress secret. These controls are not a hard aggregate quota or an abuse-prevention policy.

For account request/response examples, use the [API Docs page](https://hunters.indevs.in/docs) and route sources.

## Limits and operational notes

- **Per-file ceiling:** still **2 GiB**. Selecting HF does not raise it.
- **Host limits:** multipart requests, function duration, streaming, and memory remain subject to the hosting platform. Direct PUT bypasses application upload-body limits; HF downloads still pass through the app.
- **Formats:** HF/signed R2 accept an explicit image/video MIME allowlist, not arbitrary files. HTML and SVG are rejected on those paths.
- **No multipart resume:** direct upload is a single PUT, not resumable multipart storage upload.
- **Quotas/cleanup:** provider limits apply. Hard aggregate storage caps and automatic abandoned-object cleanup are not implemented.
- **Filenames:** results/history save names and MIME locally in `voltedge_history`; older entries can lack them. The viewer can reuse local history. Filenames are not yet server-persisted or recoverable across devices.
- **Share IDs:** `/i/<id>` is intentional routing, separate from display labels and object keys.
- **No HF-to-Telegram mirror:** log messages are not duplicate stored media.
- **Legacy paths:** unversioned uploads and Telegram/R2 handling do not inherit every guarantee of signed-upload paths.

## Security and verification

The first four critical source-audit findings were addressed with:

1. Telegram webhook-secret validation before processing, and removal of shell/eval execution.
2. Server verification of Widget/Mini App signatures, freshness, and signed user identity.
3. Removal of the known JWT fallback; invalid configuration fails closed.
4. Signed, owner/version-bound R2 completion, object verification, atomic registration, and an isolated storage namespace.

Read [the security rollout guide](docs/security-rollout.md) before upgrading. Old unsigned R2 completions must restart via init. JWT rotation invalidates sessions. Keep outstanding upload tickets and historical reads in mind when rotating secrets or changing providers.

This does not claim every audit finding is resolved. Keep credentials server-side, apply appropriate outbound webhook restrictions, and review legacy routes, quotas, and dependencies before broad public exposure.

Regression sources:

- [`src/lib/telegram-webhook-auth.test.ts`](src/lib/telegram-webhook-auth.test.ts)
- [`tests/telegram-login.test.cjs`](tests/telegram-login.test.cjs)
- [`src/lib/auth.test.cjs`](src/lib/auth.test.cjs)
- [`tests/r2-upload.test.mjs`](tests/r2-upload.test.mjs)

Their presence is not a passing result. There is no project-wide test script or CI workflow. Source parsing/diff checks do not prove live Redis, storage, or Telegram behavior. Telegram sign-in on the current deployment was confirmed by its operator, not by running the complete regression suite.

## Project structure

```text
src/app/page.tsx                       Browser uploader
src/app/dashboard/page.tsx             Accounts, API keys, webhooks
src/app/docs/page.tsx                  API documentation
src/app/api/v1/                        Compatibility API
src/app/api/v2/                        Authenticated-capable API
src/app/api/webhook/telegram/          Authenticated bot ingress
src/app/i/[id]/route.ts                Provider-aware media serving
src/lib/hf-storage.ts                 HF tickets, verification, streaming
src/lib/r2-upload.ts                   Signed R2 sessions
src/lib/r2.ts                          R2 storage access / old reads
src/lib/db.ts                         Redis records, registration, counters
src/lib/auth.ts                       JWT/API-key authentication
src/lib/telegram-login.ts             Telegram sign-in verification
src/lib/telegram-webhook-auth.ts      Telegram ingress authentication
src/lib/media-viewer.ts                Standalone Cobalt media viewer
public/fonts/                         Self-hosted fonts and licenses
docs/hf-bucket.md                      HF setup and rollback
docs/security-rollout.md               Security settings and migration
```

## Contributing and support

Open an issue with reproducible details or submit a focused pull request. Keep credentials out of issues, screenshots, logs, and commits. Provider changes should explain how old links stay readable and failed uploads are handled.

- [Repository](https://github.com/taslim19/CoreEdge)
- [Issues](https://github.com/taslim19/CoreEdge/issues)
- [Updates: @Hunter_Update](https://t.me/Hunter_Update)
- [Support: @Hunter_Supports](https://t.me/Hunter_Supports)

## License and credits

Distributed under the [MIT License](LICENSE). Vendored font licenses are under `public/fonts/`.

Forked from [GeekLuffy/PixEdge](https://github.com/GeekLuffy/PixEdge). Maintained in [taslim19/CoreEdge](https://github.com/taslim19/CoreEdge).
