/**
 * auth.test.js — login / signup / session flows (runs without a database)
 */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:1/civicax_test';
const { app } = require('../index');

let server;
let base;

async function call(path, { method = 'GET', body, token, cookie } = {}) {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json(), setCookie: res.headers.get('set-cookie') };
}

describe('Authentication', () => {
  before(async () => {
    await new Promise((resolve) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); }); });
  });
  after(async () => { await new Promise((resolve) => server.close(resolve)); });

  it('demo accounts require the demo password', async () => {
    const bad = await call('/auth/login', { method: 'POST', body: { email: 'admin@civicax.demo', password: 'wrong-password' } });
    assert.equal(bad.status, 401);
    assert.equal(bad.json.code, 'INVALID_CREDENTIALS');

    const ok = await call('/auth/login', { method: 'POST', body: { email: 'Admin@CivicaX.demo ', password: 'demo1234' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.data.user.role, 'admin');
    assert.ok(ok.json.data.accessToken);
    assert.match(ok.setCookie || '', /refreshToken=/);
  });

  it('includes the responder demo account', async () => {
    const r = await call('/auth/login', { method: 'POST', body: { email: 'responder@civicax.demo', password: 'demo1234' } });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.user.role, 'responder');
  });

  it('a database outage never logs in unknown accounts', async () => {
    const r = await call('/auth/login', { method: 'POST', body: { email: 'admin-hacker@evil.test', password: 'anything1' } });
    assert.notEqual(r.status, 200);
    assert.ok([401, 503].includes(r.status));
  });

  it('returns field-level validation errors instead of crashing', async () => {
    const r = await call('/auth/register', { method: 'POST', body: { name: 'A', email: 'nope', password: '123' } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'VALIDATION_ERROR');
    assert.ok(r.json.field);
    const weak = await call('/auth/register', { method: 'POST', body: { name: 'Asha', email: 'asha@example.com', password: 'onlyletters' } });
    assert.equal(weak.status, 400);
    assert.equal(weak.json.field, 'password');
  });

  it('signup works offline as a citizen-only guest session, and /me resolves it', async () => {
    const r = await call('/auth/register', { method: 'POST', body: { name: 'Asha Devi', email: 'Asha@Example.com', password: 'river2026' } });
    assert.equal(r.status, 201);
    assert.equal(r.json.data.user.role, 'citizen');
    assert.equal(r.json.data.user.email, 'asha@example.com');
    const me = await call('/auth/me', { token: r.json.data.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.json.data.user.email, 'asha@example.com');
    assert.equal(me.json.data.user.role, 'citizen');
  });

  it('cannot register a reserved demo email', async () => {
    const r = await call('/auth/register', { method: 'POST', body: { name: 'Fake', email: 'gov@civicax.demo', password: 'river2026' } });
    assert.equal(r.status, 409);
  });

  it('refresh rotates the session from the httpOnly cookie', async () => {
    const login = await call('/auth/login', { method: 'POST', body: { email: 'gov@civicax.demo', password: 'demo1234' } });
    const cookie = login.setCookie.split(';')[0];
    const r = await call('/auth/refresh', { method: 'POST', cookie });
    assert.equal(r.status, 200);
    assert.ok(r.json.data.accessToken);
    assert.equal(r.json.data.user.role, 'government');
  });

  it('rejects missing and forged tokens', async () => {
    assert.equal((await call('/auth/me')).status, 401);
    assert.equal((await call('/auth/me', { token: 'demo_token_admin_123' })).status, 401);
  });

  it('role guards apply to demo sessions', async () => {
    const citizen = await call('/auth/login', { method: 'POST', body: { email: 'citizen@civicax.demo', password: 'demo1234' } });
    const r = await call('/sos/active', { token: citizen.json.data.accessToken });
    assert.equal(r.status, 403);
  });
});
