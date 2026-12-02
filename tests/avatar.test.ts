// Profile photo upload: resized on the server and served from /api/avatars/:id.
// Runs against the DEMO_MODE test server (see scripts/run-server-tests.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const stamp = Date.now().toString(36);
const userHeaders = (id: string) => ({ 'content-type': 'application/json', 'x-user-id': id, 'x-user-name': 'Photo Tester', 'x-user-email': `${id}@example.test` });

async function api(path: string, id: string, body?: unknown) {
  const res = await fetch(`${BASE_URL}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: userHeaders(id), body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

test('an uploaded photo is resized, stored, served and kept on the profile', async () => {
  const id = `usr_avatar_${stamp}`;
  const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 0, g: 95, b: 184 } } }).png().toBuffer();
  const up = await api('/api/users/avatar', id, { photo: `data:image/png;base64,${png.toString('base64')}` });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.match(up.body.avatarUrl, /^\/api\/avatars\/av_[a-z0-9_]+$/);
  assert.equal(up.body.user.avatarUrl, up.body.avatarUrl);

  const img = await fetch(`${BASE_URL}${up.body.avatarUrl}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/webp');
  const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
  assert.deepEqual([meta.width, meta.height], [256, 256]);

  // Saving the profile keeps the uploaded photo; another member's photo URL is refused.
  const synced = await api('/api/users/sync', id, { avatarUrl: up.body.avatarUrl });
  assert.equal(synced.body.user.avatarUrl, up.body.avatarUrl);
  const other = `usr_avatar_other_${stamp}`;
  await api('/api/users/current', other);
  const stolen = await api('/api/users/sync', other, { avatarUrl: up.body.avatarUrl });
  assert.notEqual(stolen.body.user.avatarUrl, up.body.avatarUrl);

  // A new upload replaces the old one.
  const again = await api('/api/users/avatar', id, { photo: `data:image/png;base64,${png.toString('base64')}` });
  assert.notEqual(again.body.avatarUrl, up.body.avatarUrl);
  assert.equal((await fetch(`${BASE_URL}${up.body.avatarUrl}`)).status, 404);
});

test('photo upload rejects anything that is not a readable image', async () => {
  const id = `usr_avatar_bad_${stamp}`;
  assert.equal((await api('/api/users/avatar', id, { photo: 'https://example.com/me.png' })).status, 400);
  assert.equal((await api('/api/users/avatar', id, { photo: 'data:image/png;base64,bm90IGFuIGltYWdl' })).status, 400);
  assert.equal((await api('/api/users/avatar', id, { photo: 'data:text/html;base64,PGgxPmhpPC9oMT4=' })).status, 400);
  const anon = await fetch(`${BASE_URL}/api/users/avatar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(anon.status, 401);
});
