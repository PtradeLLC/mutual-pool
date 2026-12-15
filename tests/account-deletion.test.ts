// Account deletion (App Store / Google Play requirement), end to end against a
// DEMO_MODE server (npm run test:integration). Also: the "Sign in with Apple"
// switch in the public config.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
let seq = 0;
function makeUser(prefix: string) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_del_${prefix}_${nonce}`, name: `Del ${prefix} ${seq}`, account: `acct_del_${prefix}_${nonce}` };
}
type TestUser = ReturnType<typeof makeUser>;
const emailOf = (u: TestUser) => `${u.id}@example.test`;
function headers(u: TestUser, extra: Record<string, string> = {}) {
  return {
    'content-type': 'application/json',
    'x-user-id': u.id,
    'x-user-name': u.name,
    'x-user-email': emailOf(u),
    'x-user-kyc-status': 'VERIFIED',
    'x-user-account-age-days': '400',
    'x-user-completed-pods-count': '2',
    'x-user-treasury-stripe-account-id': u.account,
    ...extra,
  };
}
async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
const adminHeaders = headers(makeUser('admin'), { 'x-user-role': 'Admin' });

test('public config says whether Sign in with Apple is on (off until it is set up)', async () => {
  const r = await api('/api/public/config');
  assert.equal(r.status, 200);
  assert.equal(r.body.appleSignIn, false);
});

test("a member in a pod that hasn't finished is told what to settle first", async () => {
  const u = makeUser('inpod');
  assert.equal((await api('/api/users/treasury/topup', { method: 'POST', headers: headers(u), body: JSON.stringify({ amount: 500 }) })).status, 200);
  assert.equal((await api('/api/users/debit-mandate/accept', { method: 'POST', headers: headers(u), body: '{}' })).status, 200);
  const name = `Delete test ${Date.now()}`;
  const pod = await api('/api/pods', { method: 'POST', headers: headers(u), body: JSON.stringify({ name, podType: 'TRUSTED_CIRCLE', sizeTier: 20, depositTier: 20, activationPolicy: 'FLEXIBLE_EARLY', invitedContacts: [] }) });
  assert.ok(pod.status === 200 || pod.status === 201, JSON.stringify(pod.body));
  const check = await api('/api/account/deletion', { headers: headers(u) });
  assert.equal(check.body.canDelete, false);
  const inPod = check.body.blockers.find((b: any) => b.code === 'POD_IN_PROGRESS');
  assert.ok(inPod && inPod.message.includes(name), JSON.stringify(check.body));
  const refused = await api('/api/account/delete', { method: 'POST', headers: headers(u), body: JSON.stringify({ confirm: 'DELETE' }) });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'CANNOT_DELETE_YET');
});

test("admins can't delete their account here", async () => {
  const check = await api('/api/account/deletion', { headers: adminHeaders });
  assert.ok(check.body.blockers.some((b: any) => b.code === 'ADMIN'));
});

test('a member deletes their account: confirmed, emailed, details removed, signed out', async () => {
  const u = makeUser('leaver');
  assert.equal((await api('/api/account/deletion', { headers: { 'content-type': 'application/json' } })).status, 401);
  const before = await api('/api/account/deletion', { headers: headers(u) });
  assert.equal(before.status, 200);
  assert.equal(before.body.canDelete, true, JSON.stringify(before.body));

  const noConfirm = await api('/api/account/delete', { method: 'POST', headers: headers(u), body: JSON.stringify({ confirm: 'yes' }) });
  assert.equal(noConfirm.status, 400);
  assert.equal(noConfirm.body.error, 'CONFIRM_REQUIRED');

  const deleted = await api('/api/account/delete', { method: 'POST', headers: headers(u), body: JSON.stringify({ confirm: 'delete' }) });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
  assert.equal(deleted.body.deleted, true);

  // The old sign-in no longer works.
  assert.equal((await api('/api/account/deletion', { headers: headers(u) })).status, 401);

  // A confirmation went to the address on the account.
  const log = await api(`/api/admin/emails?to=${encodeURIComponent(emailOf(u))}`, { headers: adminHeaders });
  assert.ok(log.body.emails.some((m: any) => m.kind === 'account_deleted'), JSON.stringify(log.body.emails.map((m: any) => m.kind)));
});
