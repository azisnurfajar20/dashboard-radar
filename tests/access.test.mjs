import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createAccessService } from '../server/access.mjs';
import { createApp } from '../server/app.mjs';
import { readConfig } from '../server/config.mjs';
import { createSheetFixture, period } from './helpers.mjs';

const ownerId = 'a06dce0e-ba43-4c95-97e9-a22c89391f92';
const settings = readConfig({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'public-test-key',
  RADAR_OWNER_USER_ID: ownerId,
});
const identity = { id: ownerId, email: 'owner@example.test' };

test('verified owner signs in independently of Sheets', async () => {
  const access = createAccessService({ settings, fetcher: async (url, { headers }) => {
    assert.equal(url, settings.supabaseUrl + '/auth/v1/user');
    assert.equal(headers.authorization, 'Bearer owner-session');
    assert.equal(headers.apikey, settings.supabaseAnonKey);
    return Response.json(identity);
  } });
  assert.deepEqual(await access.principalFromToken('owner-session'), {
    id: ownerId, authUserId: ownerId, email: identity.email, name: identity.email,
  });
});

test('an empty, invalid, or multiple owner UID setting grants no access', async () => {
  for (const value of ['', 'owner@example.test', ownerId + ',' + randomUUID()]) {
    const { ownerUserId } = readConfig({ RADAR_OWNER_USER_ID: value });
    const access = createAccessService({ settings: { ...settings, ownerUserId },
      fetcher: () => assert.fail('Unexpected Auth request') });
    await assert.rejects(access.principalFromToken('token'), { status: 503, code: 'OWNER_NOT_CONFIGURED' });
  }
});

test('missing Supabase settings, invalid sessions, and unavailable Auth deny access', async () => {
  const unconfigured = createAccessService({ settings: readConfig({ RADAR_OWNER_USER_ID: ownerId }) });
  await assert.rejects(unconfigured.principalFromToken('token'), { status: 503, code: 'SUPABASE_NOT_CONFIGURED' });
  for (const [status, expected] of [[401, 'SESSION_EXPIRED'], [503, 'SUPABASE_UNAVAILABLE']]) {
    const access = createAccessService({ settings, fetcher: async () => new Response(null, { status }) });
    await assert.rejects(access.principalFromToken('expired-session'), { status, code: expected });
  }
});

test('only the owner can read data and make audited changes through the API', async t => {
  const otherUser = { ...identity, id: randomUUID(), user_metadata: { role: 'Admin', id: ownerId } };
  const access = createAccessService({ settings, fetcher: async (_url, { headers }) =>
    Response.json(headers.authorization === 'Bearer owner-session' ? identity : otherUser) });
  const fixture = createSheetFixture({ periods: [period()] });
  const server = createApp({ access, sheets: fixture.sheets }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  function request(path, token, body) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body === undefined) return fetch(base + path, { headers });
    return fetch(base + path, {
      method: 'POST',
      headers: { ...headers, Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify(body),
    });
  }
  assert.equal((await request('/api/bootstrap')).status, 401);
  for (const path of ['/api/auth/me', '/api/bootstrap', '/api/periods', '/api/schools', '/api/logs']) {
    assert.equal((await request(path, 'other-session')).status, 403, path);
  }
  const school = { name: 'SMK Baru', region: 'Cilacap', tier: 'Tier 2', periodId: 'prd_2026' };
  const newPeriod = { name: '2027/2028' };
  for (const [path, body] of [['/api/schools', school], ['/api/periods', newPeriod]]) {
    assert.equal((await request(path, 'other-session', body)).status, 403);
  }
  assert.equal(fixture.writes.length, 0);
  assert.equal((await request('/api/bootstrap', 'owner-session')).status, 200);
  assert.equal((await request('/api/schools', 'owner-session', school)).status, 201);
  assert.equal((await request('/api/periods', 'owner-session', newPeriod)).status, 201);
  assert.deepEqual(fixture.tables.audit.records.map(row => row.id_pengguna), [ownerId, ownerId]);
});

test('Vercel auth rate limiting keys by the platform client IP without proxy validation warnings', async t => {
  const errorLog = t.mock.method(console, 'error', () => {});
  const access = { async principalFromToken() { return identity; } };
  const server = createApp({ settings: readConfig({ VERCEL: '1' }), access }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/auth/me';
  const request = (clientIp, forwarded = 'for=198.51.100.2') => fetch(url, {
    headers: { Authorization: 'Bearer owner-session', 'X-Forwarded-For': clientIp, Forwarded: forwarded },
  });
  for (let count = 0; count < 30; count++) {
    const response = await request('2001:db8:1234::1');
    assert.equal(response.status, 200);
    await response.json();
  }
  const sameSubnet = await request('2001:db8:1234::2', 'for=198.51.100.3');
  assert.equal(sameSubnet.status, 429);
  await sameSubnet.text();
  const otherClient = await request('203.0.113.15');
  assert.equal(otherClient.status, 200);
  await otherClient.json();
  assert.equal(errorLog.mock.callCount(), 0);
});
