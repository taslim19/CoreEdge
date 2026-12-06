import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import { isTelegramWebhookAuthenticated } from './telegram-webhook-auth';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const babel = require('next/dist/compiled/babel/bundle');

const secret = 'test_Secret-0123456789';
const routeSource = readFileSync(path.join(process.cwd(), 'src/app/api/webhook/telegram/route.ts'), 'utf8');

// Evaluate only transpiled route source with isolated environment and inert service mocks.
// Never import the real Telegram, Redis or storage clients, or read deployment secrets.
function loadRoute(configuredSecret: string | undefined) {
    const calls: string[] = [];
    const services = new Proxy({}, {
        get: (_target, name) => async () => { calls.push(String(name)); },
    });
    const module = { exports: {} as { POST: (request: unknown) => Promise<Response> } };
    runInNewContext(babel.core().transformSync(routeSource, {
        filename: 'route.ts',
        configFile: false,
        babelrc: false,
        presets: [babel.presetTypescript()],
        plugins: [babel.pluginTransformModulesCommonjs()],
    }).code, {
        module,
        exports: module.exports,
        process: { env: { TELEGRAM_WEBHOOK_SECRET: configuredSecret, ADMIN_ID: '42' } },
        console: { error: () => { calls.push('console.error'); } },
        require: (name: string) => {
            if (name === 'next/server') return { NextResponse: Response };
            if (name === '@/lib/telegram-webhook-auth') return { isTelegramWebhookAuthenticated };
            if (['@/lib/telegram', '@/lib/db', '@/lib/r2'].includes(name)) return services;
            if (['os', 'fs/promises'].includes(name)) return {};
            throw new Error(`Unexpected production import: ${name}`);
        },
    });
    return { POST: module.exports.POST, calls };
}

test('webhook token must match exactly and satisfy Telegram secret syntax', () => {
    assert.equal(isTelegramWebhookAuthenticated(secret, secret), true);
    for (const value of ['a', 'A'.repeat(256), 'a-Z_09']) {
        assert.equal(isTelegramWebhookAuthenticated(value, value), true);
    }
    for (const value of [undefined, '', ' ', 'invalid.token', 'x'.repeat(257), 'secret\n', 'é']) {
        assert.equal(isTelegramWebhookAuthenticated(secret, value), false);
        assert.equal(isTelegramWebhookAuthenticated(value ?? null, secret), false);
    }
    for (const value of [null, 'wrong', secret.toLowerCase(), `${secret}x`, secret.slice(1), `${secret},${secret}`]) {
        assert.equal(isTelegramWebhookAuthenticated(value, secret), false);
    }
});

test('ingress rejects before reading JSON or invoking any service, including forged admin messages', async () => {
    for (const [configured, token] of [
        [undefined, secret], ['', secret], ['invalid secret', secret], ['x'.repeat(257), secret],
        [secret, null], [secret, 'wrong'], [secret, `${secret}x`], [secret, `${secret},${secret}`],
    ]) {
        const { POST, calls } = loadRoute(configured ?? undefined);
        let bodyReads = 0;
        const response = await POST({
            headers: { get: () => token },
            json: async () => {
                bodyReads++;
                return { message: { from: { id: 42 }, text: '/sh echo unexpected' } };
            },
        });
        assert.equal(response.status, 401);
        assert.equal(bodyReads, 0);
        assert.deepEqual(calls, []);
    }
});

test('authenticated updates still reach body parsing', async () => {
    const { POST, calls } = loadRoute(secret);
    let bodyReads = 0;
    const response = await POST({
        headers: { get: () => secret },
        json: async () => { bodyReads++; return {}; },
    });
    assert.equal(response.status, 200);
    assert.equal(bodyReads, 1);
    assert.deepEqual(calls, []);
});

test('removed execution commands behave as unknown text even for the admin', async () => {
    for (const text of ['/sh echo hi', 'sh echo hi', '/eval print(1)', 'eval print(1)', '/SH@bot echo hi', '/eval@bot 1']) {
        const { POST, calls } = loadRoute(secret);
        const response = await POST({
            headers: { get: () => secret },
            json: async () => ({ message: { chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Admin' }, text } }),
        });
        assert.equal(response.status, 200);
        assert.deepEqual(calls, ['sendMessage']);
    }
    assert.doesNotMatch(routeSource, /child_process|promisify|execAsync|\beval\b|\/sh\b|tmpdir|writeFile|unlink/);
});
