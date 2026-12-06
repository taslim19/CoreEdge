// Source regression suite; deliberately not executed during the security patch.
// When execution is authorized: node --test tests/r2-upload.test.mjs
// Loads TypeScript in an isolated VM with fake storage/database; no credentials,
// network calls, application startup, or live database writes are needed.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';

const require = createRequire(import.meta.url);
const babel = require('next/dist/compiled/babel/core');
const root = new URL('../', import.meta.url);
function load(file, imports, env, clock) {
    const source = readFileSync(new URL(file, root), 'utf8');
    const { code: outputText } = babel.transformSync(source, {
        filename: file, babelrc: false, configFile: false,
        presets: [require('next/dist/compiled/babel/preset-typescript')],
        plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
    });
    const module = { exports: {} };
    class Clock extends Date { static now() { return clock.now; } }
    vm.runInNewContext(outputText, {
        module, exports: module.exports, Buffer, URL, AbortSignal, Date: Clock,
        process: { env }, console: { log() {}, error() {} },
        require(name) {
            if (Object.hasOwn(imports, name)) return imports[name];
            if (name.startsWith('node:')) return require(name);
            throw new Error(`Unexpected import: ${name}`);
        },
    }, { filename: file });
    return module.exports;
}

const input = { fileName: 'photo.jpg', fileSize: 123, contentType: 'image/jpeg', customId: 'my-photo' };
const fails = (status, code) => error => error?.status === status && error?.code === code;
function harness() {
    const env = { R2_UPLOAD_SIGNING_SECRET: 'unit-test-only-secret-not-a-real-credential-123456' };
    const clock = { now: 1_800_000_000_000 };
    const records = new Map();
    const calls = { head: [], presign: [], save: [], logs: [], hf: [] };
    const state = { shared: true, bucket: 'initial-bucket', publicBase: 'https://cdn.example.test', head: { ContentLength: 123, ContentType: 'image/jpeg' }, headError: null };
    class ImageAlreadyExistsError extends Error {}
    const db = {
        hasSharedImageDatabase: () => state.shared,
        getStoredImage: async id => records.get(id) ?? null,
        ImageAlreadyExistsError,
        saveImage: async record => {
            calls.save.push(record);
            const prior = records.get(record.id);
            if (prior) {
                if (prior.storage_type !== record.storage_type || prior.storage_bucket !== record.storage_bucket || prior.storage_key !== record.storage_key) {
                    throw new ImageAlreadyExistsError();
                }
                return false;
            }
            records.set(record.id, record);
            return true;
        },
        rateLimit: async () => ({ success: true }),
        getUserWebhooks: async () => [],
    };
    const r2 = {
        r2UploadBucket: () => state.bucket,
        createR2PresignedUrl: async (key, type, ttl, session) => {
            calls.presign.push({ key, type, ttl, session });
            return { uploadUrl: 'https://upload.example.test/signed', ...(state.publicBase ? { publicUrl: `${state.publicBase}/${key}` } : {}) };
        },
        headR2Object: async (bucket, key) => {
            calls.head.push({ bucket, key });
            if (state.headError) throw state.headError;
            return state.head;
        },
        downloadFromR2: async () => { throw new Error('Unexpected download in test'); },
    };
    const helper = load('src/lib/r2-upload.ts', { './db': db, './r2': r2 }, env, clock);
    function route(version, endpoint = 'complete') {
        class HFUploadError extends Error {}
        const hf = {
            HFUploadError,
            hfWritesEnabled: () => env.UPLOAD_STORAGE_PROVIDER === 'hf',
            beginHFUpload: async () => ({ provider: 'hf', uploadToken: 'payload.signature' }),
            finishHFUpload: async (token, receivedVersion, owner) => {
                calls.hf.push({ token, version: receivedVersion, owner });
                // An old two-segment HF ticket remains delegated to its original verifier.
                if (token !== 'payload.signature') throw new HFUploadError();
                return { record: { id: 'hf-photo', created_at: clock.now, metadata: { size: 123, type: 'image/jpeg' } }, created: false };
            },
        };
        return load(`src/app/api/${version}/upload/${endpoint}/route.ts`, {
            'next/server': { NextResponse: { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) } },
            '@/lib/db': db,
            '@/lib/r2': { ...r2, isR2Configured: () => true },
            '@/lib/r2-upload': helper,
            '@/lib/hf-storage': hf,
            '@/lib/auth': { authenticateRequest: async request => request.auth ?? null },
            '@/lib/telegram': { sendLog: async text => calls.logs.push(text) },
        }, env, clock);
    }
    const request = (body, userId) => ({ headers: { get: () => null }, json: async () => body, ...(userId ? { auth: { userId } } : {}) });
    return { env, clock, state, calls, records, helper, route, request };
}

function resign(ticket, secret) {
    const payload = Buffer.from(JSON.stringify(ticket)).toString('base64url');
    const mac = createHmac('sha256', secret).update('voltedge-r2-upload:').update(payload).digest('base64url');
    return `r2.${payload}.${mac}`;
}

test('R2 init signs server metadata and creates independent unpredictable object keys', async () => {
    const h = harness();
    const a = await h.helper.beginR2Upload(input, 'v2', 'owner-a');
    const b = await h.helper.beginR2Upload(input, 'v2', 'owner-a');
    assert.equal(a.provider, 'r2');
    assert.notEqual(a.objectKey, b.objectKey);
    assert.match(a.objectKey, /^signed-uploads\/v2\/[a-f0-9]{40}$/);
    assert.ok(!a.objectKey.endsWith(input.customId));
    const ticket = JSON.parse(Buffer.from(a.uploadToken.split('.')[1], 'base64url'));
    assert.equal(ticket.owner, 'owner-a');
    assert.equal(ticket.bucket, 'initial-bucket');
    assert.equal(ticket.version, 'v2');
    assert.equal(ticket.size, input.fileSize);
    assert.equal(ticket.type, input.contentType);
    assert.equal(ticket.exp, Math.floor(h.clock.now / 1000) + 3600);
    assert.equal(h.calls.presign[0].session.size, input.fileSize);
    assert.equal(h.calls.presign[0].session.bucket, ticket.bucket);
});

test('signed objects cannot be addressed through legacy multipart custom IDs', async () => {
    for (const version of ['v1', 'v2']) {
        const h = harness();
        const session = await h.helper.beginR2Upload(input, version);
        const leaf = session.objectKey.split('/').at(-1);
        assert.match(session.objectKey, new RegExp(`^signed-uploads/${version}/[a-f0-9]{40}$`));
        for (const customId of [leaf, session.objectKey, `../${session.objectKey}`]) {
            const legacyId = customId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
            assert.notEqual(`uploads/${version}/${legacyId}`, session.objectKey);
        }
        // Guard the model above against changes to either legacy writer.
        const source = readFileSync(new URL(`src/app/api/${version}/upload/route.ts`, root), 'utf8');
        assert.ok(source.includes("customId.toLowerCase().replace(/[^a-z0-9-]/g, '-')"));
        assert.ok(source.includes('const objectKey = `uploads/' + version + '/${id}`;'));
    }
});

test('missing/short signing secret or missing shared DB fails closed without presigning', async () => {
    for (const value of [undefined, '', 'short']) {
        const h = harness();
        h.env.R2_UPLOAD_SIGNING_SECRET = value;
        await assert.rejects(h.helper.beginR2Upload(input, 'v1'), fails(503, 'R2_UNAVAILABLE'));
        assert.equal(h.calls.presign.length, 0);
    }
    const h = harness(); h.state.shared = false;
    await assert.rejects(h.helper.beginR2Upload(input, 'v1'), fails(503, 'R2_UNAVAILABLE'));
});

test('init rejects unsafe type, noninteger/nonpositive sizes, oversized files and invalid IDs', async () => {
    const cases = [
        [{ fileSize: 0 }, 400], [{ fileSize: -1 }, 400], [{ fileSize: 1.5 }, 400],
        [{ fileSize: '123' }, 400], [{ fileSize: NaN }, 400], [{ fileSize: 2 * 1024 ** 3 + 1 }, 413],
        [{ contentType: 'image/svg+xml' }, 415], [{ contentType: 'text/html' }, 415],
        [{ contentType: {} }, 415], [{ customId: {} }, 400], [{ customId: 'x'.repeat(81) }, 400],
    ];
    for (const [extra, status] of cases) {
        const h = harness();
        await assert.rejects(h.helper.beginR2Upload({ ...input, ...extra }, 'v1'), e => e.status === status);
        assert.equal(h.calls.presign.length, 0);
    }
});

test('token tampering, missing token, owner swap, API-version swap and expiry fail before HEAD/save', async () => {
    const h = harness();
    const { uploadToken } = await h.helper.beginR2Upload(input, 'v2', 'owner-a');
    const parts = uploadToken.split('.');
    const tampered = [parts[0], (parts[1][0] === 'A' ? 'B' : 'A') + parts[1].slice(1), parts[2]].join('.');
    for (const token of [undefined, null, '', {}, 'r2.broken', tampered, uploadToken + '.extra']) {
        await assert.rejects(h.helper.finishR2Upload(token, 'v2', 'owner-a'), fails(400, 'INVALID_UPLOAD_TOKEN'));
    }
    await assert.rejects(h.helper.finishR2Upload(uploadToken, 'v2', 'owner-b'), fails(400, 'INVALID_UPLOAD_TOKEN'));
    await assert.rejects(h.helper.finishR2Upload(uploadToken, 'v2'), fails(400, 'INVALID_UPLOAD_TOKEN'));
    await assert.rejects(h.helper.finishR2Upload(uploadToken, 'v1', 'owner-a'), fails(400, 'INVALID_UPLOAD_TOKEN'));
    h.clock.now += 3600_000;
    await assert.rejects(h.helper.finishR2Upload(uploadToken, 'v2', 'owner-a'), fails(400, 'INVALID_UPLOAD_TOKEN'));
    assert.equal(h.calls.head.length, 0);
    assert.equal(h.calls.save.length, 0);
});

test('even correctly MACed malformed payloads and key/version mismatch are rejected', async () => {
    const h = harness();
    const { uploadToken } = await h.helper.beginR2Upload(input, 'v2');
    const ticket = JSON.parse(Buffer.from(uploadToken.split('.')[1], 'base64url'));
    for (const changed of [{ key: 'uploads/v2/' + 'a'.repeat(40) }, { key: 'signed-uploads/v1/' + 'a'.repeat(40) }, { size: 0 }, { type: 'text/html' }, { bucket: '../elsewhere' }, { publicUrl: 'https://evil.example/wrong-key' }]) {
        await assert.rejects(h.helper.finishR2Upload(resign({ ...ticket, ...changed }, h.env.R2_UPLOAD_SIGNING_SECRET), 'v2'), fails(400, 'INVALID_UPLOAD_TOKEN'));
    }
    assert.equal(h.calls.head.length, 0);
});

test('HEAD checks exact actual type/length and maps absent/unavailable objects without persistence', async () => {
    for (const head of [{ ContentLength: 124, ContentType: 'image/jpeg' }, { ContentLength: 123, ContentType: 'text/html' }, {}]) {
        const h = harness(); const { uploadToken } = await h.helper.beginR2Upload(input, 'v1');
        h.state.head = head;
        await assert.rejects(h.helper.finishR2Upload(uploadToken, 'v1'), fails(409, 'UPLOAD_MISMATCH'));
        assert.equal(h.calls.save.length, 0);
    }
    for (const [error, code, status] of [[{ $metadata: { httpStatusCode: 404 } }, 'UPLOAD_NOT_FOUND', 409], [new Error('provider down'), 'R2_UNAVAILABLE', 503]]) {
        const h = harness(); const { uploadToken } = await h.helper.beginR2Upload(input, 'v1');
        h.state.headError = error;
        await assert.rejects(h.helper.finishR2Upload(uploadToken, 'v1'), fails(status, code));
        assert.equal(h.calls.save.length, 0);
    }
});

test('completion uses signed bucket/URL across config rollback and is idempotent', async () => {
    const h = harness();
    const upload = await h.helper.beginR2Upload(input, 'v2', 'owner-a');
    h.state.bucket = 'changed-bucket'; h.state.publicBase = 'https://changed.example.test';
    h.env.UPLOAD_STORAGE_PROVIDER = 'hf';
    const a = await h.helper.finishR2Upload(upload.uploadToken, 'v2', 'owner-a');
    h.clock.now += 5000;
    const b = await h.helper.finishR2Upload(upload.uploadToken, 'v2', 'owner-a');
    assert.equal(a.created, true); assert.equal(b.created, false);
    assert.equal(a.record.storage_bucket, 'initial-bucket');
    assert.equal(a.record.storage_key, upload.objectKey);
    assert.equal(a.record.storage_url, upload.publicUrl);
    assert.equal(a.record.user_id, 'owner-a');
    assert.equal(a.record.created_at, b.record.created_at);
    assert.ok(h.calls.head.every(call => call.bucket === 'initial-bucket' && call.key === upload.objectKey));
});

test('private R2 records omit invented public storage URLs', async () => {
    const h = harness(); h.state.publicBase = undefined;
    const upload = await h.helper.beginR2Upload(input, 'v1');
    assert.equal(upload.publicUrl, undefined);
    const { record } = await h.helper.finishR2Upload(upload.uploadToken, 'v1');
    assert.equal(Object.hasOwn(record, 'storage_url'), false);
    assert.equal(record.storage_type, 'r2');
    assert.equal(record.storage_bucket, 'initial-bucket');
});

test('two sessions racing for one link cannot overwrite each other', async () => {
    const h = harness();
    const a = await h.helper.beginR2Upload(input, 'v1');
    const b = await h.helper.beginR2Upload(input, 'v1');
    await h.helper.finishR2Upload(a.uploadToken, 'v1');
    await assert.rejects(h.helper.finishR2Upload(b.uploadToken, 'v1'), fails(409, 'LINK_EXISTS'));
    assert.equal(h.records.get(input.customId).storage_key, a.objectKey);
    await assert.rejects(h.helper.beginR2Upload(input, 'v1'), fails(409, 'LINK_EXISTS'));
});

test('both complete routes reject unsigned legacy bodies even while HF writes are selected', async () => {
    for (const version of ['v1', 'v2']) {
        const h = harness(); h.env.UPLOAD_STORAGE_PROVIDER = 'hf';
        const result = await h.route(version).POST(h.request({ id: 'victim', objectKey: 'arbitrary', fileSize: 123, contentType: 'image/jpeg', storageUrl: 'https://evil.example' }));
        assert.equal(result.status, 400);
        assert.equal(result.body.error.code, 'INVALID_UPLOAD_TOKEN');
        assert.equal(h.calls.head.length, 0); assert.equal(h.calls.save.length, 0);
    }
});

test('v2 complete ignores client metadata and only notifies once for a validated R2 ticket while HF writes are selected', async () => {
    const h = harness();
    const upload = await h.helper.beginR2Upload(input, 'v2', 'owner-a');
    h.env.UPLOAD_STORAGE_PROVIDER = 'hf';
    const body = { uploadToken: upload.uploadToken, id: 'victim', objectKey: 'unrelated', fileSize: 1, contentType: 'text/html', storageUrl: 'https://evil.example' };
    const route = h.route('v2');
    const first = await route.POST(h.request(body, 'owner-a'));
    const second = await route.POST(h.request(body, 'owner-a'));
    assert.equal(first.status, 200); assert.equal(second.status, 200);
    assert.equal(first.body.data.id, input.customId);
    assert.equal(h.calls.logs.length, 1);
    assert.equal(h.records.get(input.customId).storage_key, upload.objectKey);
    assert.equal(h.records.has('victim'), false);
});

test('HF two-segment tickets still complete after provider rollback without R2 secret', async () => {
    for (const version of ['v1', 'v2']) {
        const h = harness(); delete h.env.R2_UPLOAD_SIGNING_SECRET;
        h.env.UPLOAD_STORAGE_PROVIDER = 'legacy';
        const result = await h.route(version).POST(h.request({ uploadToken: 'payload.signature' }, version === 'v2' ? 'owner-a' : undefined));
        assert.equal(result.status, 200);
        assert.equal(h.calls.hf.length, 1);
        assert.equal(h.calls.hf[0].version, version);
        assert.equal(h.calls.hf[0].owner, version === 'v2' ? 'owner-a' : undefined);
        assert.equal(h.calls.head.length, 0); assert.equal(h.calls.save.length, 0);
    }
});

test('both init/complete routes reject invalid JSON objects without storage work', async () => {
    for (const version of ['v1', 'v2']) for (const endpoint of ['init', 'complete']) {
        const h = harness(); const route = h.route(version, endpoint);
        for (const body of [null, [], 'not an object']) {
            const result = await route.POST(h.request(body));
            assert.equal(result.status, 400);
        }
        const request = h.request(null); request.json = async () => { throw new SyntaxError('bad json'); };
        assert.equal((await route.POST(request)).status, 400);
        assert.equal(h.calls.head.length, 0); assert.equal(h.calls.presign.length, 0);
    }
});

test('R2 adapter signs conditional PUT, size/type, and HEADs the explicit ticket bucket', async () => {
    const env = { R2_ACCOUNT_ID: 'fake-account', R2_ACCESS_KEY_ID: 'test-key', R2_SECRET_ACCESS_KEY: 'test-secret', R2_BUCKET_NAME: 'current-bucket' };
    const clock = { now: 1_800_000_000_000 };
    const commands = [];
    let signedHeaders = 'content-length;content-type;host;if-none-match';
    let signedCommand;
    class Command { constructor(input) { this.input = input; } }
    class S3Client {
        constructor(options) {
            assert.equal(options.requestChecksumCalculation, 'WHEN_REQUIRED');
            assert.equal(options.responseChecksumValidation, 'WHEN_REQUIRED');
        }
        async send(command) { commands.push(command); return { ContentLength: 123 }; }
    }
    const r2 = load('src/lib/r2.ts', {
        '@aws-sdk/client-s3': { S3Client, PutObjectCommand: Command, HeadObjectCommand: Command, GetObjectCommand: Command },
        '@aws-sdk/s3-request-presigner': { getSignedUrl: async (_client, command, options) => {
            signedCommand = command;
            assert.equal(options.signableHeaders.has('if-none-match'), true);
            assert.equal(options.signableHeaders.has('content-length'), true);
            assert.equal(options.signableHeaders.has('content-type'), true);
            return `https://upload.example.test/?X-Amz-SignedHeaders=${signedHeaders}`;
        } },
    }, env, clock);
    const urls = await r2.createR2PresignedUrl('uploads/v1/test-key', 'image/jpeg', 3600, { bucket: 'ticket-bucket', size: 123 });
    assert.equal(signedCommand.input.Bucket, 'ticket-bucket');
    assert.equal(signedCommand.input.ContentLength, 123);
    assert.equal(signedCommand.input.ContentType, 'image/jpeg');
    assert.equal(signedCommand.input.IfNoneMatch, '*');
    assert.equal(urls.publicUrl, undefined);
    await r2.headR2Object('ticket-bucket', 'uploads/v1/test-key');
    assert.equal(commands[0].input.Bucket, 'ticket-bucket');
    assert.equal(commands[0].input.Key, 'uploads/v1/test-key');
    signedHeaders = 'host';
    await assert.rejects(r2.createR2PresignedUrl('uploads/v1/test-key', 'image/jpeg', 3600, { bucket: 'ticket-bucket', size: 123 }), /required headers/);
});

test('browser always sends token-only completion and conditional PUT for both providers', () => {
    const source = readFileSync(new URL('src/app/page.tsx', root), 'utf8');
    assert.match(source, /body: JSON\.stringify\(\{ uploadToken \}\)/);
    assert.match(source, /provider === 'hf' \|\| provider === 'r2'/);
    assert.match(source, /setRequestHeader\('If-None-Match', '\*'\)/);
});
