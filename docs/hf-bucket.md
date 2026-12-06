# Hugging Face Hub Bucket pilot

This is an opt-in backend for **new browser and v1/v2 API uploads**. It uses a private Hugging Face **Hub Bucket**, not Space disk or a dataset repo. Do not migrate or delete existing R2/Telegram objects. Legacy Telegram bot and unversioned upload behavior is unchanged.

## Setup

1. Create a dedicated private bucket. Create Hugging Face S3 gateway credentials with only the bucket access needed to read and write objects. See [HF's S3 gateway guide](https://huggingface.co/docs/hub/en/storage-buckets-s3).
2. Keep the existing Redis configuration and add the following server-side variables to an isolated pilot deployment or environment:

   ```dotenv
   UPLOAD_STORAGE_PROVIDER=hf
   HF_S3_NAMESPACE=your-hf-user-or-org
   HF_S3_BUCKET=your-bucket-name
   HF_S3_ACCESS_KEY_ID=
   HF_S3_SECRET_ACCESS_KEY=
   HF_UPLOAD_SIGNING_SECRET=
   ```

   Enter the values in the host's secret settings; do not commit credentials. Generate a stable signing secret with `openssl rand -hex 32` and use the same value on every instance. Redis is required for HF writes. Keep R2 settings and Telegram settings for existing links.

## Uploads and delivery

- With HF enabled, the browser uses the versioned `init` → signed `PUT` → `complete` flow for every file, so media bytes do not pass through the app's upload endpoint. HF signs `Content-Type`, `Content-Length`, and `If-None-Match`; API callers must send the declared body and supplied `Content-Type` with `If-None-Match: *`. Browsers set `Content-Length` themselves when uploading a File. Call `complete` with `{ "uploadToken": "..." }` and the same v2 account credentials used at init, if applicable. Never log or share presigned URLs or upload tokens.
- Small uploads through `/api/v1/upload` and `/api/v2/upload` are routed to HF when enabled. Host request-body limits can be smaller than the application's 10 MiB threshold. Clients may use `init` for smaller files as well if the host rejects form uploads. This pilot retains the existing 2 GiB per-file limit and does not implement multipart resume.
- A record stores the HF namespace/bucket and object key. The stable URL is still `/i/<id>`; direct media is streamed by VoltEdge without making the HF bucket public, and single byte ranges are forwarded for seeking. A private bucket does **not** make VoltEdge's share links private.
- Only supported image and video MIME types are accepted in the HF path; SVG and HTML are not served inline from the app origin.

## Pilot and rollback

- Start with a small file via form upload, then a browser upload over the direct-upload threshold. Check preflight, signed PUT, completion, size/type validation, duplicate names, retries, and unchanged old R2 and Telegram links. Test a video via an unsigned share link in a logged-out browser and confirm seeking returns `206` and correct bytes. Test within the 2 GiB ceiling before raising it separately.
- Use a dedicated bucket, monitor quota/traffic, and remove known abandoned test objects. An init without complete can leave an unreferenced object if the PUT succeeded; this pilot does not implement automatic cleanup or a hard storage quota. Do not expose the pilot broadly until you have a quota/abuse and cleanup policy.
- Set `UPLOAD_STORAGE_PROVIDER=r2` (or remove it) to restore previous behavior for new uploads. Keep the HF credentials, bucket, and existing records to serve HF links. Do not rotate the signing secret during outstanding upload sessions if those sessions need to complete. Changing the write bucket does not move old objects; credentials must retain access to all buckets backing existing links.
