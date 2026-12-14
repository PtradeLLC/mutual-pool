// Member emails, end to end against a DEMO_MODE server (npm run test:integration):
// important notifications are also emailed, callers' own emails aren't doubled,
// admin alerts stay in-app, and the events that used to send nothing now do
// (welcome, pod created, pod joined). Read back through the admin email log.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
let seq = 0;
function makeUser(prefix: string) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_mail_${prefix}_${nonce}`, name: `Mail ${prefix} ${seq}`, account: `acct_mail_${prefix}_${nonce}` };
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
const admin = makeUser('admin');
const adminHeaders = headers(admin, { 'x-user-role': 'Admin' });

async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
// Notification copies are sent ~1.5 s after the notification.
const settle = () => new Promise(r => setTimeout(r, 2500));
async function emailsTo(u: TestUser): Promise<Array<{ subject: string; kind: string; status: string }>> {
  const r = await api(`/api/admin/emails?to=${encodeURIComponent(emailOf(u))}`, { headers: adminHeaders });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.emails;
}
async function fund(u: TestUser, amount = 500) {
  assert.equal((await api('/api/users/treasury/topup', { method: 'POST', headers: headers(u), body: JSON.stringify({ amount }) })).status, 200);
  assert.equal((await api('/api/users/debit-mandate/accept', { method: 'POST', headers: headers(u), body: '{}' })).status, 200);
}

test('only admins can read the email log', async () => {
  const someone = makeUser('nosy');
  assert.equal((await api('/api/admin/emails', { headers: headers(someone) })).status, 403);
  const r = await api('/api/admin/emails', { headers: adminHeaders });
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.status.configured, 'boolean');
});

test('a new member gets one welcome email', async () => {
  const u = makeUser('new');
  await api('/api/users/current', { headers: headers(u) });
  await api('/api/users/current', { headers: headers(u) });
  await settle();
  const welcome = (await emailsTo(u)).filter(m => m.kind === 'welcome');
  assert.equal(welcome.length, 1);
  assert.equal(welcome[0].subject, 'Welcome to MutualPool');
});

test('creating a pod emails the creator; joining emails the new member and the creator', async () => {
  const creator = makeUser('creator');
  const friend = makeUser('friend');
  await fund(creator);
  await fund(friend);
  await settle(); // let the welcome emails go first
  const name = `Mail circle ${Date.now()}`;
  const created = await api('/api/pods', { method: 'POST', headers: headers(creator), body: JSON.stringify({ name, podType: 'TRUSTED_CIRCLE', sizeTier: 20, depositTier: 20, activationPolicy: 'FLEXIBLE_EARLY', invitedContacts: [] }) });
  assert.ok(created.status === 200 || created.status === 201, JSON.stringify(created.body));
  const pod = created.body.pod || created.body;
  await settle();
  const ready = (await emailsTo(creator)).find(m => m.subject === `Your pod "${name}" is ready`);
  assert.ok(ready, 'creator is emailed that the pod is ready');
  assert.equal(ready!.kind, 'notify_status_change');

  const joined = await api(`/api/pods/${pod.id}/join`, { method: 'POST', headers: headers(friend), body: JSON.stringify({ inviteCode: pod.inviteCode }) });
  assert.equal(joined.status, 200, JSON.stringify(joined.body));
  await settle();
  assert.ok((await emailsTo(friend)).some(m => m.subject === `You're in "${name}"`), 'the new member is emailed');
  const creatorMail = await emailsTo(creator);
  assert.ok(creatorMail.some(m => m.subject === `${friend.name} joined "${name}"`), 'the creator is emailed: ' + JSON.stringify(creatorMail.map(m => m.subject)));
});

test("a caller's own email isn't doubled by the notification copy, and admin alerts stay in-app", async () => {
  const brand = makeUser('brand');
  await api('/api/users/current', { headers: headers(brand) });
  await settle();
  const inquiry = await api('/api/campaigns/advertiser-inquiry', { method: 'POST', headers: headers(brand), body: JSON.stringify({ brandName: 'MailBrand', contactName: brand.name, contactEmail: emailOf(brand) }) });
  assert.equal(inquiry.status, 200, JSON.stringify(inquiry.body));
  await settle();
  const receipt = (await emailsTo(brand)).filter(m => m.kind === 'advertiser_inquiry_received');
  assert.equal(receipt.length, 1, 'the brand gets a receipt');
  // The admins were alerted in-app (notifyAdmins), not emailed.
  assert.equal((await emailsTo(admin)).filter(m => m.kind.startsWith('notify_')).length, 0);

  const review = await api(`/api/admin/advertiser-inquiries/${inquiry.body.inquiry.id}/review`, { method: 'POST', headers: adminHeaders, body: JSON.stringify({ decision: 'APPROVE' }) });
  assert.equal(review.status, 200);
  await settle();
  const mail = await emailsTo(brand);
  assert.equal(mail.filter(m => m.kind === 'advertiser_approved').length, 1, 'the approval email');
  assert.equal(mail.filter(m => m.kind === 'notify_status_change' && /approved to advertise/.test(m.subject)).length, 0, 'no second copy of it');
});
