// Source-only regression tests; run explicitly with: node --test src/lib/auth.test.cjs
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const jwt = require('jsonwebtoken');

const source = readFileSync(path.join(__dirname, 'auth.ts'), 'utf8');
// Node 22.13+ strips types; isolate JWT helpers from unrelated DB/Next imports.
const compiled = stripTypeScriptTypes(source)
    .replace(/^import .+;\r?$/gm, '')
    .replace(/^export /gm, '')
    + '\nmodule.exports = { generateToken, verifyToken };';
const claims = { userId: 'regression-user', email: 'regression@test.invalid', type: 'user' };
const validSecret = randomBytes(32).toString('hex');

// Isolate configuration without reading/changing the real environment or loading DB/Next.
function loadAuth(secret) {
    const env = secret === undefined ? {} : { JWT_SECRET: secret };
    const module = { exports: {} };
    vm.runInNewContext(compiled, {
        module,
        process: { env },
        Buffer,
        jwt,
    }, { filename: 'auth.ts' });
    return { auth: module.exports, env };
}

test('missing config does not throw at import, but signing/verification fail closed', () => {
    const { auth, env } = loadAuth(undefined);
    assert.throws(() => auth.generateToken(claims), /JWT_SECRET/);
    const signed = jwt.sign(claims, validSecret, { algorithm: 'HS256' });
    assert.equal(auth.verifyToken(signed), null);

    // Config is checked at use time, not captured or defaulted during module loading.
    env.JWT_SECRET = validSecret;
    const token = auth.generateToken(claims);
    assert.equal(auth.verifyToken(token).userId, claims.userId);
    delete env.JWT_SECRET;
    assert.equal(auth.verifyToken(token), null);
    assert.throws(() => auth.generateToken(claims), /JWT_SECRET/);
});

test('empty, short, whitespace, repetitive, and long placeholder config is rejected', () => {
    for (const secret of [
        '', 'short', ' '.repeat(40), 'x'.repeat(64), ` ${validSecret}`,
        'your_jwt_secret_replace_before_production',
        'CHANGE-ME-before-deploying-this-application',
        'replace_me_with_a_random_32_byte_value',
        'a-default-secret-with-more-than-32-bytes',
        'example-secret-with-more-than-32-bytes',
        'placeholder-secret-with-more-than-32-bytes',
    ]) {
        const { auth } = loadAuth(secret);
        assert.throws(() => auth.generateToken(claims), /JWT_SECRET/);
        const token = jwt.sign(claims, secret || validSecret, { algorithm: 'HS256' });
        assert.equal(auth.verifyToken(token), null);
    }
});

test('valid secrets support HS256 roundtrip with the existing seven-day expiry', () => {
    const { auth } = loadAuth(validSecret);
    for (const type of ['user', 'apikey']) {
        const payload = { ...claims, type };
        const token = auth.generateToken(payload);
        const verified = auth.verifyToken(token);
        assert.equal(verified.userId, payload.userId);
        assert.equal(verified.email, payload.email);
        assert.equal(verified.type, type);
        assert.equal(verified.exp - verified.iat, 7 * 24 * 60 * 60);
        assert.equal(jwt.decode(token, { complete: true }).header.alg, 'HS256');
    }
});

test('tampered, wrong-key, expired, malformed, and non-HS256 tokens are rejected', () => {
    const { auth } = loadAuth(validSecret);
    const token = auth.generateToken(claims);
    const parts = token.split('.');
    parts[2] = (parts[2][0] === 'a' ? 'b' : 'a') + parts[2].slice(1);
    for (const invalid of [
        parts.join('.'),
        'not-a-jwt',
        jwt.sign(claims, randomBytes(32).toString('hex')),
        jwt.sign(claims, validSecret, { expiresIn: -1 }),
        jwt.sign(claims, validSecret, { algorithm: 'HS384' }),
        jwt.sign(claims, validSecret, { algorithm: 'HS512' }),
        jwt.sign(claims, '', { algorithm: 'none' }),
    ]) {
        assert.equal(auth.verifyToken(invalid), null);
    }
});

test('signed tokens must have the expected claim types and token kind', () => {
    const { auth } = loadAuth(validSecret);
    for (const payload of [
        'not-an-object', {}, { ...claims, userId: 123 }, { ...claims, userId: ' ' },
        { ...claims, email: null }, { ...claims, email: '' }, { ...claims, type: 'admin' },
    ]) {
        assert.equal(auth.verifyToken(jwt.sign(payload, validSecret, { algorithm: 'HS256' })), null);
    }
});
