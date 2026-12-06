// Deterministic, isolated source regression tests. No server, database, real
// environment, credentials, or network. Node's built-in TypeScript transform
// strips types; the tiny import/export adapter loads only these known modules.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHash, createHmac } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

const NOW = 1700000000;
const TOKEN = '123456:test-only-not-a-real-bot-token';
const root = path.resolve(__dirname, '..');
const user = { id: 1234567890123, first_name: 'Alice + 雪', username: 'alice' };
const widgetFields = { id: String(user.id), first_name: user.first_name, auth_date: String(NOW) };
const miniFields = { auth_date: String(NOW), query_id: 'test+/=', user: JSON.stringify(user) };

function loadSource(relativePath, mocks = {}) {
    const filename = path.join(root, relativePath);
    const names = [];
    const output = stripTypeScriptTypes(readFileSync(filename, 'utf8'))
        .replace(/^import (.+) from (['"][^'"]+['"]);?$/gm, (_match, bindings, specifier) =>
            `const ${bindings} = require(${specifier});`)
        .replace(/^export (async )?(function|class|const) (\w+)/gm, (_match, asyncKeyword = '', kind, name) => {
            names.push(name);
            return `${asyncKeyword}${kind} ${name}`;
        });
    const module = { exports: {} };
    runInNewContext(`${output}\nObject.assign(module.exports, { ${names.join(', ')} });`, {
        exports: module.exports, module,
        require: id => Object.hasOwn(mocks, id) ? mocks[id] : require(id),
        Buffer, URL, console,
        process: { env: { TELEGRAM_BOT_TOKEN: TOKEN, NODE_ENV: 'test' } },
        Date: class extends Date { static now() { return NOW * 1000; } },
    }, { filename });
    return module.exports;
}
const verifier = loadSource('src/lib/telegram-login.ts');

function sign(fields, miniApp, explicitCheckString) {
    const checkString = explicitCheckString ?? Object.keys(fields).sort().map(key => `${key}=${fields[key]}`).join('\n');
    const key = miniApp
        ? createHmac('sha256', 'WebAppData').update(TOKEN).digest()
        : createHash('sha256').update(TOKEN).digest();
    const hash = createHmac('sha256', key).update(checkString).digest('hex');
    // Deliberately send reverse ordering to exercise verifier canonicalization.
    return new URLSearchParams([...Object.entries(fields).reverse(), ['hash', hash]]).toString();
}
const widget = (overrides = {}) => sign({ ...widgetFields, ...overrides }, false);
const mini = (overrides = {}) => sign({ ...miniFields, ...overrides }, true);
const reject = callback => assert.throws(callback, verifier.TelegramLoginError);

test('distinct Widget and Mini App algorithms, Unicode, plus and percent decoding', () => {
    assert.equal(verifier.verifyTelegramLoginWidget(widget(), TOKEN, NOW).id, String(user.id));
    assert.equal(JSON.stringify(verifier.verifyTelegramMiniApp(mini(), TOKEN, NOW)), JSON.stringify(user));
    reject(() => verifier.verifyTelegramLoginWidget(sign(widgetFields, true), TOKEN, NOW));
    reject(() => verifier.verifyTelegramMiniApp(sign(miniFields, false), TOKEN, NOW));
    reject(() => verifier.verifyTelegramMiniApp(mini(), 'different-bot-token', NOW));
    reject(() => verifier.verifyTelegramLoginWidget(widget(), 'different-bot-token', NOW));
});

test('ASCII sorting and all signed fields, including optional Mini App signature', () => {
    const fields = { ...miniFields, signature: 'test-ed25519-opaque-signature', Z: 'upper', _x: 'underscore' };
    const literal = `Z=upper\n_x=underscore\nauth_date=${NOW}\nquery_id=test+/=\nsignature=test-ed25519-opaque-signature\nuser=${JSON.stringify(user)}`;
    const signed = sign(fields, true, literal);
    assert.equal(verifier.verifyTelegramMiniApp(signed, TOKEN, NOW).id, user.id);
    reject(() => verifier.verifyTelegramMiniApp(signed.replace('opaque', 'forged'), TOKEN, NOW));
    const { signature, ...withoutSignature } = fields;
    reject(() => verifier.verifyTelegramMiniApp(`${sign(withoutSignature, true)}&signature=${signature}`, TOKEN, NOW));
    reject(() => verifier.verifyTelegramMiniApp(`${mini()}&unsigned_extra=evil`, TOKEN, NOW));
});

test('auth_date has inclusive 300-second age and 30-second future limits', () => {
    for (const [make, verify] of [[widget, verifier.verifyTelegramLoginWidget], [mini, verifier.verifyTelegramMiniApp]]) {
        for (const offset of [-300, 0, 30]) verify(make({ auth_date: String(NOW + offset) }), TOKEN, NOW);
        for (const date of [String(NOW - 301), String(NOW + 31), '', '0', '-1', '1.5', '1e9', '01700000000', '9007199254740992']) {
            reject(() => verify(make({ auth_date: date }), TOKEN, NOW));
        }
        const fields = make === widget ? { ...widgetFields } : { ...miniFields };
        delete fields.auth_date;
        reject(() => verify(sign(fields, make === mini), TOKEN, NOW));
    }
});

test('missing/blank configuration fails closed and malformed hashes never reach unsafe comparison', () => {
    for (const [raw, verify] of [[widget(), verifier.verifyTelegramLoginWidget], [mini(), verifier.verifyTelegramMiniApp]]) {
        for (const token of [undefined, '', '   ']) {
            assert.throws(() => verify(raw, token, NOW), error => error.status === 503);
        }
        for (const hash of ['', 'a', 'aa'.repeat(31), 'aa'.repeat(33), 'gg'.repeat(32), '00'.repeat(32)]) {
            reject(() => verify(raw.replace(/hash=[^&]*/, `hash=${hash}`), TOKEN, NOW));
        }
    }
});

test('reject duplicate decoded keys, malformed percent/UTF-8, separators and newline ambiguity', () => {
    for (const [raw, verify] of [[widget(), verifier.verifyTelegramLoginWidget], [mini(), verifier.verifyTelegramMiniApp]]) {
        for (const suffix of ['&auth_date=1700000000', '&%61uth_date=1700000000', '&hash=00', '&%68ash=00',
            '&x=%', '&x=%GG', '&x=%C0%AF', '&x=%FF', '&x=%0A', '&x=%0D', '&x=%00', '&x%0A=y', '&=x', '&bare', '&']) {
            reject(() => verify(raw + suffix, TOKEN, NOW));
        }
    }
    reject(() => verifier.verifyTelegramMiniApp(`${mini()}&user=${encodeURIComponent(JSON.stringify(user))}`, TOKEN, NOW));
    reject(() => verifier.verifyTelegramLoginWidget(widget({ first_name: 'Alice\nid=999' }), TOKEN, NOW));
});

test('identity must be a valid positive safe Telegram ID inside authenticated data', () => {
    for (const id of ['-1', '0', '01', '1e3', 'abc', '9007199254740992']) {
        reject(() => verifier.verifyTelegramLoginWidget(widget({ id }), TOKEN, NOW));
    }
    for (const invalid of ['{', 'null', '[]', '{}', JSON.stringify({ ...user, id: '123' }),
        JSON.stringify({ ...user, id: -1 }), JSON.stringify({ ...user, id: 1.5 }),
        JSON.stringify({ ...user, id: 9007199254740992 }), JSON.stringify({ ...user, first_name: 123 })]) {
        reject(() => verifier.verifyTelegramMiniApp(mini({ user: invalid }), TOKEN, NOW));
    }
    const { user: ignored, ...noUser } = miniFields;
    reject(() => verifier.verifyTelegramMiniApp(sign(noUser, true), TOKEN, NOW));
    for (const invalid of [undefined, null, {}, [], '', 123]) reject(() => verifier.verifyTelegramMiniApp(invalid, TOKEN, NOW));
});

function routeHarness() {
    const calls = [];
    const account = { id: 'internal-user', email: `tg_${user.id}@telegram.local`, created_at: 123 };
    const response = (body, status = 200) => ({ body, status, cookies: { set: (...args) => calls.push(['cookie', ...args]) } });
    const route = loadSource('src/app/api/v2/auth/telegram/route.ts', {
        'next/server': { NextResponse: {
            json: (body, options) => response(body, options?.status),
            redirect: url => ({ ...response(null, 307), url: String(url) }),
        } },
        '@/lib/telegram-login': verifier,
        '@/lib/db': {
            getUserByEmail: async email => { calls.push(['lookup', email]); return account; },
            createUser: async () => { throw new Error('Unexpected account creation'); },
            updateUserLastLogin: async id => { calls.push(['lastLogin', id]); },
        },
        '@/lib/auth': { generateToken: payload => { calls.push(['token', payload]); return 'test-session'; } },
    });
    return { route, calls };
}

test('POST ignores forged external user, uses verified initData identity, keeps response/cookie UX', async () => {
    const { route, calls } = routeHarness();
    const result = await route.POST({ json: async () => ({ initData: mini(), user: { id: 999, first_name: 'Forged' } }) });
    assert.equal(result.status, 200);
    assert.equal(calls[0][1], `tg_${user.id}@telegram.local`);
    assert.equal(result.body.data.user.telegramData.id, user.id);
    assert.equal(result.body.data.user.telegramData.first_name, user.first_name);
    assert.equal(result.body.data.token, 'test-session');
    assert.equal(calls.find(call => call[0] === 'cookie')[1], 'auth_token');
    assert.equal(calls.find(call => call[0] === 'cookie')[3].httpOnly, true);
    const withoutClientUser = await route.POST({ json: async () => ({ initData: mini() }) });
    assert.equal(withoutClientUser.status, 200);
    assert.equal(withoutClientUser.body.data.user.telegramData.id, user.id);
});

test('GET verifies before lookup, retains dashboard redirect and session cookie', async () => {
    const { route, calls } = routeHarness();
    const result = await route.GET({ url: `https://example.test/api/v2/auth/telegram?${widget()}` });
    assert.equal(result.url, 'https://example.test/dashboard');
    assert.equal(calls[0][1], `tg_${user.id}@telegram.local`);
    assert.equal(calls.find(call => call[0] === 'cookie')[1], 'auth_token');
});

test('invalid GET and POST never perform account lookup, last-login mutation or token generation', async () => {
    for (const initData of [mini().replace(/hash=[^&]*/, `hash=${'00'.repeat(32)}`), mini({ auth_date: String(NOW - 301) })]) {
        const { route, calls } = routeHarness();
        const result = await route.POST({ json: async () => ({ initData, user }) });
        assert.equal(result.status, 401);
        assert.equal(calls.length, 0);
    }
    for (const body of [{ user }, {}, null, { initData: {} }]) {
        const { route, calls } = routeHarness();
        assert.equal((await route.POST({ json: async () => body })).status, 400);
        assert.equal(calls.length, 0);
    }
    const { route, calls } = routeHarness();
    assert.equal((await route.GET({ url: `https://example.test/api/v2/auth/telegram?${widget()}&id=999` })).status, 401);
    assert.equal((await route.POST({ json: async () => { throw new SyntaxError('bad JSON'); } })).status, 400);
    assert.equal(calls.length, 0);
});
