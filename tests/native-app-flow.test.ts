// iOS/Android app support, end to end against a DEMO_MODE server
// (npm run test:integration): phone registration for push notifications, the
// app's origins, Apple/Google app-link files, the Stripe return page and the
// minimum app version.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
let seq = 0;
function makeUser(prefix: string) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_app_${prefix}_${nonce}`, name: `App ${prefix} ${seq}` };
}
type TestUser = ReturnType<typeof makeUser>;
function headers(u: TestUser, extra: Record<string, string> = {}) {
  return {
    'content-type': 'application/json',
    'x-user-id': u.id,
    'x-user-name': u.name,
    'x-user-email': `${u.id}@example.test`,
    ...extra,
  };
}
async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const text = await res.text();
  let body: any = {};
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, headers: res.headers };
}
const adminHeaders = headers(makeUser('admin'), { 'x-user-role': 'Admin' });
const token = (n: number) => `fcm_flow_token_${n}_${Date.now()}_abcdefghijklmnopqrstuvwxyz`;
async function pushTokensOf(u: TestUser): Promise<{ token: string; platform: string }[]> {
  const r = await api('/api/users', { headers: adminHeaders });
  return (r.body as any[]).find(x => x.id === u.id)?.pushTokens || [];
}

test('a phone registers for push, moves to the next member who signs in on it, and is removed on sign-out', async () => {
  const ana = makeUser('ana');
  const ben = makeUser('ben');
  const t1 = token(1);

  assert.equal((await api('/api/users/push-tokens', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: t1, platform: 'ios' }) })).status, 401);
  assert.equal((await api('/api/users/push-tokens', { method: 'POST', headers: headers(ana), body: JSON.stringify({ token: 'bad', platform: 'ios' }) })).status, 400);
  assert.equal((await api('/api/users/push-tokens', { method: 'POST', headers: headers(ana), body: JSON.stringify({ token: t1, platform: 'windows' }) })).status, 400);

  const r = await api('/api/users/push-tokens', { method: 'POST', headers: headers(ana), body: JSON.stringify({ token: t1, platform: 'ios' }) });
  assert.equal(r.status, 200);
  assert.equal(r.body.phones, 1);
  assert.deepEqual((await pushTokensOf(ana)).map(t => t.platform), ['ios']);

  // Ben signs in on the same phone.
  await api('/api/users/push-tokens', { method: 'POST', headers: headers(ben), body: JSON.stringify({ token: t1, platform: 'ios' }) });
  assert.equal((await pushTokensOf(ana)).length, 0);
  assert.equal((await pushTokensOf(ben)).length, 1);

  // Other members never see phone tokens.
  const dir = await api('/api/users', { headers: headers(ana) });
  assert.ok(!JSON.stringify(dir.body).includes(t1));

  const del = await api('/api/users/push-tokens', { method: 'DELETE', headers: headers(ben), body: JSON.stringify({ token: t1 }) });
  assert.equal(del.status, 200);
  assert.equal(del.body.phones, 0);
});

test('the iOS and Android apps may call the API (CORS), including the app header', async () => {
  for (const origin of ['capacitor://localhost', 'https://localhost']) {
    const res = await fetch(`${BASE_URL}/api/public/config`, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,x-app-platform' },
    });
    assert.equal(res.status, 204, origin);
    assert.equal(res.headers.get('access-control-allow-origin'), origin);
    assert.match(res.headers.get('access-control-allow-headers') || '', /X-App-Platform/);
  }
  const other = await fetch(`${BASE_URL}/api/public/config`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example.test', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(other.status, 403);
});

test('Apple and Google app-link files are served for the configured app', async () => {
  const aasa = await api('/.well-known/apple-app-site-association');
  assert.equal(aasa.status, 200);
  assert.match(aasa.headers.get('content-type') || '', /application\/json/);
  assert.deepEqual(aasa.body.applinks.details[0].appIDs, ['ABCDE12345.com.themutualpool.app']);
  const links = await api('/.well-known/assetlinks.json');
  assert.equal(links.status, 200);
  assert.equal(links.body[0].target.package_name, 'com.themutualpool.app');
});

test('the Stripe return page hands the result back to the app', async () => {
  for (const path of ['/app-return?fees=success&session_id=cs_test_1', '/app-return/?topup=cancelled']) {
    const r = await api(path);
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type') || '', /text\/html/);
    assert.match(r.body, /mutualpool:\/\/return\?/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});

test('public config tells old apps to update and where to get the new one', async () => {
  const r = await api('/api/public/config');
  assert.equal(r.body.minAppVersion, '1.0.0');
  assert.match(r.body.playStoreUrl, /id=com\.themutualpool\.app$/);
});

test('deleting an account forgets its phones', async () => {
  const cara = makeUser('cara');
  await api('/api/users/push-tokens', { method: 'POST', headers: headers(cara), body: JSON.stringify({ token: token(3), platform: 'android' }) });
  assert.equal((await pushTokensOf(cara)).length, 1);
  const del = await api('/api/account/delete', { method: 'POST', headers: headers(cara), body: JSON.stringify({ confirm: 'DELETE' }) });
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.equal((await pushTokensOf(cara)).length, 0);
});
