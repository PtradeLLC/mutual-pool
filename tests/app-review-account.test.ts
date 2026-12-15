// The App Store / Google Play reviewer account (REVIEW_ACCOUNT_EMAILS), end to
// end against a DEMO_MODE Direct Pay server (npm run test:directpay): verified
// without a real identity check, two sample pods with fictional members, never
// charged, no deadlines, resettable by an admin.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const CRON_HEADERS = { 'content-type': 'application/json', 'x-cron-secret': process.env.CRON_SECRET || '' };
const REVIEWER = { id: `usr_app_reviewer_${Date.now()}`, name: 'App Reviewer', email: 'app.reviewer@example.test' };
const headersFor = (u: { id: string; name: string; email: string }, extra: Record<string, string> = {}) => ({
  'content-type': 'application/json',
  'x-user-id': u.id,
  'x-user-name': u.name,
  'x-user-email': u.email,
  'x-user-kyc-status': 'UNVERIFIED',
  ...extra,
});
const reviewer = headersFor(REVIEWER);
const admin = headersFor({ id: `usr_rev_admin_${Date.now()}`, name: 'Admin', email: 'rev.admin@example.test' }, { 'x-user-role': 'Admin' });
async function api(path: string, headers: Record<string, string>, body?: unknown) {
  const res = await fetch(`${BASE_URL}${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const samplePods = async (h: Record<string, string>) => ((await api('/api/pods', h)).body as any[]).filter(p => p.reviewSample);
const view = async (podId: string) => (await api(`/api/pods/${podId}/direct-pay`, reviewer)).body;

test('the reviewer is verified on sign-in, approved to advertise, and gets two sample pods', async () => {
  const me = await api('/api/users/current', reviewer);
  assert.equal(me.status, 200);
  assert.equal(me.body.kycStatus, 'VERIFIED', 'identity treated as verified');
  assert.equal(me.body.reviewAccount, true);
  assert.equal((await api('/api/advertiser/status', reviewer)).body.status, 'APPROVED');
  const pods = await samplePods(reviewer);
  assert.equal(pods.length, 2, JSON.stringify(pods.map((p: any) => p.name)));
  // Other members don't see them.
  const other = headersFor({ id: `usr_rev_other_${Date.now()}`, name: 'Other', email: 'other.rev@example.test' });
  assert.equal((await samplePods(other)).length, 0);
  assert.notEqual((await api('/api/users/current', other)).body.reviewAccount, true, 'only listed emails become review accounts');
});

test('receiving: the fictional members have paid; the reviewer confirms. Paying: the recipient confirms "I paid"', async () => {
  const pods = await samplePods(reviewer);
  const receiving = pods.find((p: any) => /payout week/.test(p.name));
  const paying = pods.find((p: any) => /turn to pay/.test(p.name));
  const rv = await view(receiving.id);
  assert.equal(rv.toConfirm.length, 3, 'three sample payments to confirm');
  const ok = await api(`/api/direct-pay/payments/${rv.toConfirm[0].id}/received`, reviewer, {});
  assert.equal(ok.body.payment.status, 'CONFIRMED');

  const pv = await view(paying.id);
  assert.equal(pv.week.confirmedCount, 2, 'two others already paid and were confirmed');
  assert.equal(pv.myPayments.length, 1);
  assert.equal(pv.myPayments[0].status, 'DUE');
  const sent = await api(`/api/direct-pay/payments/${pv.myPayments[0].id}/sent`, reviewer, { method: 'ZELLE' });
  assert.equal(sent.body.payment.status, 'SENT');
  await new Promise(r => setTimeout(r, 3800));
  const after = await view(paying.id);
  assert.equal(after.myPayments.length, 0, 'nothing left to pay');
  assert.equal(after.week.confirmedCount, 3, 'the fictional recipient confirmed it (3 of 3)');
});

test('the reviewer is never billed, and sample pods never go late', async () => {
  const pods = await samplePods(reviewer);
  const due = new Date((await view(pods[0].id)).week.dueAt);
  for (const days of [1, 3, 5]) {
    const r = await api('/api/platform/schedule/delinquency-tick', CRON_HEADERS, { now: new Date(due.getTime() + days * 86_400_000).toISOString() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  const fees = (await api('/api/direct-pay/fees', reviewer)).body;
  assert.equal(fees.unbilledUsd, 0);
  assert.equal(fees.overdue, null);
  for (const p of await samplePods(reviewer)) {
    const v = await view(p.id);
    assert.equal(v.week.cycleWeek, 1, 'the week never closes');
    assert.ok(!(v.myPayments || []).some((x: any) => x.late), 'never late');
  }
  const me = (await api('/api/users/current', reviewer)).body;
  assert.ok(!me.accountRestriction, 'never restricted');
});

test('admins see the review account and can reset its sample pods', async () => {
  const before = (await samplePods(reviewer)).map((p: any) => p.id).sort();
  assert.equal((await api('/api/admin/review-accounts', reviewer)).status, 403);
  const list = await api('/api/admin/review-accounts', admin);
  const acct = list.body.accounts.find((a: any) => a.email === REVIEWER.email);
  assert.equal(acct.ready, true);
  assert.equal(acct.samplePods.length, 2);
  const reset = await api('/api/admin/review-accounts/reset', admin, {});
  assert.equal(reset.body.reset, 1);
  const after = (await samplePods(reviewer)).map((p: any) => p.id).sort();
  assert.equal(after.length, 2);
  assert.notDeepEqual(after, before, 'fresh sample pods');
  const rv = await view((await samplePods(reviewer)).find((p: any) => /payout week/.test(p.name)).id);
  assert.equal(rv.toConfirm.length, 3, 'back to three payments to confirm');
});
