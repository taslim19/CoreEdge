# Security rollout: Telegram ingress, login, JWT, and direct uploads

This change closes the first four findings in the December 2026 source audit. It does not claim to resolve the other findings or establish that a deployment has been exercised.

## Deployment prerequisites

Generate independent random secrets in a trusted local shell with `openssl rand -hex 32`. Do not reuse the same value across purposes or copy an example value.

| Setting | Purpose | Required when |
| --- | --- | --- |
| `TELEGRAM_WEBHOOK_SECRET` | Authenticates Telegram webhook deliveries | Using the bot webhook |
| `JWT_SECRET` | Signs and verifies account sessions | Using account authentication |
| `R2_UPLOAD_SIGNING_SECRET` | Authenticates R2 upload completion tickets | Creating new R2 direct uploads |
| `HF_UPLOAD_SIGNING_SECRET` | Existing HF upload-ticket authentication | Creating or completing HF uploads |

Keep `TELEGRAM_BOT_TOKEN` configured for both Telegram login verification and bot operation. New signed R2 registrations require the shared Redis database, not the local development fallback. Storage credentials remain server-side.

Missing security configuration must not be worked around by re-enabling unsigned requests or restoring a known fallback secret.

## Rollout order

1. Configure the required secrets in the target deployment before publishing the new server code. Keep the existing HF signing secret if HF uploads are in flight.
2. Deploy the server and matching browser client together. Old unsigned R2 upload completions are intentionally rejected: restart those uploads with the updated client.
3. Register the webhook with Telegram's `setWebhook` method using `secret_token` equal to the deployed `TELEGRAM_WEBHOOK_SECRET`. The README contains an environment-variable-based command. Confirm Telegram returns `ok: true`; merely setting the environment variable does not update Telegram's webhook registration.
4. If a previous JWT secret was missing, shared, weak, or exposed, replace it with a new random value. Rotation invalidates sessions signed with the old key; users must sign in again. Previously issued sessions do not become trustworthy just because the login route has been fixed.
5. Retain existing storage credentials and metadata needed to read historical Telegram, R2, and HF links. Changing the provider for new writes is not a migration of old files.

No webhook registration, deployment environment modification, or production key rotation is performed by committing this change.

## Telegram integration changes

Webhook authentication is checked before interpreting incoming commands. Production shell and JavaScript evaluation commands are removed, including their help text.

Telegram Login Widget callbacks and Mini App login submissions must carry Telegram-signed data. Login data is accepted for at most 300 seconds, with a 30-second future-clock tolerance; request fresh Mini App `initData` when signing in after that window. User IDs and profile fields from an unsigned request must never establish an account session. Keep the Telegram-authenticated signed payload intact: do not rebuild Mini App `initData` from `initDataUnsafe` or a decoded user object.

## Direct-upload client migration

Both versioned R2 direct-upload APIs now use an opaque `uploadToken`, just as HF already did:

1. Initialize through the appropriate `/api/v1/upload/init` or `/api/v2/upload/init` endpoint.
2. Upload the file to the returned signed URL, preserving every required signed header returned by initialization.
3. Complete using the returned `uploadToken`. Preserve API v2 authentication on both initialization and completion.

Do not synthesize a ticket, send only an object ID/key, or treat client-supplied size, MIME type, public URL, or storage provider as authoritative metadata. The server binds registration to signed initialization metadata and verifies the uploaded object before registration. Retrying completion must not create a second record or increment usage twice.

New signed R2 objects use the `signed-uploads/<version>/` namespace, separate from legacy multipart writers under `uploads/<version>/`. Preserve that separation: adding an unsigned writer to the signed namespace would undermine object immutability even if Redis rejects record replacement. Existing R2 objects retain their original keys and remain readable.

Completion routes select the signed ticket protocol rather than relying on the current write-provider setting, so an outstanding valid ticket can still complete after switching the provider for new uploads. Keep the corresponding signing key and storage access available for the lifetime of those outstanding tickets.

## Verification boundary

The user requested source-only work: no application server, build, typecheck, browser session, dependency installation, or runtime test execution. Regression test sources may be added, but their presence is not a passing test result. Source parsing and diff checks do not verify live Telegram delivery, account sign-in, Redis atomic behavior, or a real storage upload.

After deployment, operators should verify those flows in their controlled environment, including rejection of missing or altered webhook secrets, tampered/stale Telegram login data, invalid JWTs, unsigned upload completions, altered tickets, mismatched object metadata, and repeated completion attempts. Do not describe the deployment as verified until those checks have actually run.
