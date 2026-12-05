// Direct Pay end to end: a DEMO_MODE server with DIRECT_PAY_ENABLED=true
// (npm run test:directpay). Members pay each other; MutualPool charges and
// holds nothing, records every payment, and enforces the deadline.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const CRON_HEADERS = { 'content-type': 'application/json', 'x-cron-secret': process.env.CRON_SECRET || '' };

let seq = 0;
function makeUser(prefix: string) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_dp_${prefix}_${nonce}`, name: `${prefix} Example` };
}
type TestUser = ReturnType<typeof makeUser>;
function headers(u: TestUser, extra: Record<string, string> = {}) {
  return {
    'content-type': 'application/json',
    'x-user-id': u.id,
    'x-user-name': u.name,
    'x-user-email': `${u.id}@example.test`,
    'x-user-kyc-status': 'VERIFIED',
    'x-user-account-age-days': '400',
    'x-user-completed-pods-count': '2',
    ...extra,
  };
}
async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}
const tick = async (now: Date) => {
  const r = await api('/api/platform/schedule/delinquency-tick', { method: 'POST', headers: CRON_HEADERS, body: JSON.stringify({ now: now.toISOString() }) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
// DEMO_MODE simulates Stripe: pm_demo_decline* cards are declined.
const addFeeCard = (u: TestUser, paymentMethodId?: string) => api('/api/direct-pay/fees/setup', {
  method: 'POST', headers: headers(u), body: JSON.stringify({ kind: 'CARD', ...(paymentMethodId ? { paymentMethodId } : {}) }),
});
const feesOf = async (u: TestUser) => (await api('/api/direct-pay/fees', { headers: headers(u) })).body;
const addCashApp = (u: TestUser, tag: string) => api('/api/direct-pay/methods', {
  method: 'PUT', headers: headers(u), body: JSON.stringify({ methods: [{ type: 'CASHAPP', handle: `$${tag}`, accountName: u.name, confirmed: true }] }),
});

test('Direct Pay: invite-only pods, free to join, members pay each other, deadline enforced', async () => {
  const ana = makeUser('Ana');
  const ben = makeUser('Ben');
  const cara = makeUser('Cara');
  const stranger = makeUser('Sam');

  const status = await api('/api/payments/status', { headers: headers(ana) });
  assert.equal(status.body.mode, 'DIRECT');

  // Lainie answers from the Direct Pay knowledge (no AI key in tests: the quick answers).
  const lainie = await api('/api/ai/voice-guide', { method: 'POST', headers: headers(ana), body: JSON.stringify({ query: 'How do I pay my weekly payment?' }) });
  assert.equal(lainie.status, 200, JSON.stringify(lainie.body));
  assert.match(lainie.body.displayText, /Cash App/);
  assert.doesNotMatch(lainie.body.displayText, /balance|Treasury/i);

  // Invite-only: no Open pods, no strangers matched into hosted pods.
  const open = await api('/api/pods', { method: 'POST', headers: headers(ana), body: JSON.stringify({ name: 'Open DP', sizeTier: 3, depositTier: 20, podType: 'OPEN_POD' }) });
  assert.equal(open.status, 403);
  assert.equal(open.body.error, 'INVITE_ONLY');
  assert.equal((await api('/api/savings-range/matches', { headers: headers(stranger) })).status, 403);

  const created = await api('/api/pods', { method: 'POST', headers: headers(ana), body: JSON.stringify({ name: `DP Pod ${Date.now()}`, sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE', activationPolicy: 'WHEN_FULL' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  assert.equal(created.body.paymentRail, 'DIRECT');
  assert.equal(created.body.autoOpenOnExpire, false);
  assert.equal(created.body.currentWeeklyCollected, 0);

  for (const u of [ben, cara]) {
    const joined = await api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(u), body: JSON.stringify({ inviteCode: created.body.inviteCode }) });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.body.charged.totalChargedAmount, 0, 'joining is free');
  }
  for (const u of [ana, ben, cara]) {
    const signed = await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
    assert.equal(signed.status, 200, JSON.stringify(signed.body));
  }

  // Can't start until everyone can be paid.
  const early = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(ana), body: JSON.stringify({}) });
  assert.equal(early.status, 400);
  assert.equal(early.body.error, 'MEMBERS_PAYOUT_METHODS_MISSING');

  const bad = await api('/api/direct-pay/methods', { method: 'PUT', headers: headers(ana), body: JSON.stringify({ methods: [{ type: 'CASHAPP', handle: '$AnaTag', accountName: ana.name }] }) });
  assert.equal(bad.status, 400, 'must confirm the account is theirs');
  for (const [u, tag] of [[ana, 'AnaTag'], [ben, 'BenTag'], [cara, 'CaraTag']] as const) assert.equal((await addCashApp(u, tag)).status, 200);

  // ...and until everyone has a card or bank for MutualPool's fees.
  const noFees = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(ana), body: JSON.stringify({}) });
  assert.equal(noFees.status, 400);
  assert.equal(noFees.body.error, 'MEMBERS_FEE_METHOD_MISSING');
  for (const u of [ana, ben, cara]) {
    const added = await addFeeCard(u);
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal(added.body.fees.billing.kind, 'CARD');
  }

  const locked = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(ana), body: JSON.stringify({}) });
  assert.equal(locked.status, 200, JSON.stringify(locked.body));
  assert.equal(locked.body.status, 'ACTIVE');
  assert.ok(locked.body.directWeek?.dueAt, 'week 1 is open');

  // The ledger deposit route refuses Direct Pay pods.
  assert.equal((await api(`/api/pods/${podId}/deposit`, { method: 'POST', headers: headers(ben), body: JSON.stringify({}) })).status, 409);
  // Strangers can't see the payments.
  assert.equal((await api(`/api/pods/${podId}/direct-pay`, { headers: headers(stranger) })).status, 403);

  // Week 1: find the recipient and the two payers.
  const viewOf = async (u: TestUser) => (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(u) })).body;
  const v = await viewOf(ana);
  const recipientId: string = v.week.recipient.userId;
  const people = [ana, ben, cara];
  const recipient = people.find(p => p.id === recipientId)!;
  const [payer1, payer2] = people.filter(p => p.id !== recipientId);
  assert.equal(v.week.expectedCount, 2);

  const p1View = await viewOf(payer1);
  assert.equal(p1View.myPayments.length, 1);
  const pay1 = p1View.myPayments[0];
  assert.match(pay1.methods[0].link, /^https:\/\/cash\.app\/\$\w+Tag\/20$/);
  assert.match(pay1.note, /^MutualPool Wk 1 MP-/);

  // Opening the app proves nothing; "I paid" moves it to SENT; only the recipient confirms.
  await api(`/api/direct-pay/payments/${pay1.id}/opened`, { method: 'POST', headers: headers(payer1), body: JSON.stringify({ method: 'CASHAPP' }) });
  assert.equal((await viewOf(payer1)).myPayments[0].status, 'DUE');
  const sent = await api(`/api/direct-pay/payments/${pay1.id}/sent`, { method: 'POST', headers: headers(payer1), body: JSON.stringify({ method: 'CASHAPP', note: 'ref 42' }) });
  assert.equal(sent.body.payment.status, 'SENT');
  assert.equal((await api(`/api/direct-pay/payments/${pay1.id}/received`, { method: 'POST', headers: headers(payer2), body: '{}' })).status, 403);
  const recView = await viewOf(recipient);
  assert.equal(recView.toConfirm.length, 1);
  assert.equal(recView.toConfirm[0].payerNote, 'ref 42');
  const ok = await api(`/api/direct-pay/payments/${pay1.id}/received`, { method: 'POST', headers: headers(recipient), body: '{}' });
  assert.equal(ok.body.payment.status, 'CONFIRMED');

  // MutualPool's fees on the confirmed $20: 5% to the payer, 10% to the recipient, billed separately.
  assert.equal((await feesOf(payer1)).unbilledUsd, 1);
  assert.equal((await feesOf(recipient)).unbilledUsd, 2);
  assert.equal((await feesOf(payer2)).unbilledUsd, 0, 'no fee on a payment not made');
  const paid = await api('/api/direct-pay/fees/pay-now', { method: 'POST', headers: headers(payer1), body: '{}' });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.charge.status, 'SUCCEEDED');
  assert.equal(paid.body.fees.paidUsd, 1);
  assert.equal(paid.body.fees.unbilledUsd, 0);

  // payer2 never pays. A teammate nudges them.
  const pay2 = (await viewOf(payer2)).myPayments[0];
  assert.equal((await api(`/api/direct-pay/payments/${pay2.id}/nudge`, { method: 'POST', headers: headers(payer1), body: '{}' })).status, 200);

  // Deadline passes: week 1 closes, payer2 is late, week 2 opens.
  const due = new Date(locked.body.directWeek.dueAt);
  const closed = await tick(new Date(due.getTime() + 60_000));
  assert.equal(closed.directPay.weeksClosed, 1);
  const after = await viewOf(payer2);
  const late = after.myPayments.find((p: { cycleWeek: number }) => p.cycleWeek === 1);
  assert.equal(late.late, true);
  assert.equal(after.week.cycleWeek, 2);

  // 48 hours later, still unpaid: removed from the pod and restricted.
  await tick(new Date(due.getTime() + 49 * 3_600_000));
  const pod = (await api(`/api/pods/${podId}`, { headers: headers(recipient) })).body;
  const podObj = pod.pod || pod;
  assert.equal(podObj.members.some((m: { userId: string }) => m.userId === payer2.id), false, 'removed after the grace period');
  const blocked = await api('/api/pods', { method: 'POST', headers: headers(payer2), body: JSON.stringify({ name: 'Nope', sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error, 'ACCOUNT_RESTRICTED');

  // They pay late; the recipient confirms; the account is restored.
  const owed = (await viewOf(payer2)).myPayments.find((p: { cycleWeek: number }) => p.cycleWeek === 1);
  assert.ok(owed.methods.length > 0, 'still shown where to pay');
  assert.equal((await api(`/api/direct-pay/payments/${owed.id}/sent`, { method: 'POST', headers: headers(payer2), body: JSON.stringify({ method: 'CASHAPP' }) })).status, 200);
  assert.equal((await api(`/api/direct-pay/payments/${owed.id}/received`, { method: 'POST', headers: headers(recipient), body: '{}' })).status, 200);
  const retry = await api('/api/pods', { method: 'POST', headers: headers(payer2), body: JSON.stringify({ name: `Back ${Date.now()}`, sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
});

test('Direct Pay: an unconfirmed payment is never auto-confirmed and goes to admin review', async () => {
  const a = makeUser('Dee');
  const b = makeUser('Eli');
  const admin = makeUser('Admin');
  const created = await api('/api/pods', { method: 'POST', headers: headers(a), body: JSON.stringify({ name: `DP Review ${Date.now()}`, sizeTier: 2, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  assert.equal((await api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(b), body: JSON.stringify({ inviteCode: created.body.inviteCode }) })).status, 200);
  for (const u of [a, b]) await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
  await addCashApp(a, 'DeeTag');
  await addCashApp(b, 'EliTag');
  await addFeeCard(a);
  await addFeeCard(b);
  const locked = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(a), body: '{}' });
  assert.equal(locked.status, 200, JSON.stringify(locked.body));

  const view = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(a) })).body;
  const payer = view.week.recipient.userId === a.id ? b : a;
  const pay = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(payer) })).body.myPayments[0];
  await api(`/api/direct-pay/payments/${pay.id}/sent`, { method: 'POST', headers: headers(payer), body: JSON.stringify({ method: 'CASHAPP' }) });

  const due = new Date(locked.body.directWeek.dueAt);
  await tick(new Date(due.getTime() + 60_000));
  await tick(new Date(due.getTime() + 72 * 3_600_000));
  const still = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(payer) })).body.myPayments.find((p: { id: string }) => p.id === pay.id);
  assert.equal(still.status, 'SENT', 'never confirmed automatically');
  assert.equal(still.late, false, 'marked paid on time, so not late');
  assert.equal(still.inReview, true);

  const queue = await api('/api/admin/direct-pay/review', { headers: headers(admin, { 'x-user-role': 'Admin' }) });
  assert.equal(queue.status, 200);
  assert.ok(queue.body.payments.some((p: { id: string }) => p.id === pay.id));
  const resolved = await api(`/api/admin/direct-pay/payments/${pay.id}/resolve`, { method: 'POST', headers: headers(admin, { 'x-user-role': 'Admin' }), body: JSON.stringify({ outcome: 'PAID', note: 'Screenshot checked' }) });
  assert.equal(resolved.status, 200, JSON.stringify(resolved.body));
  assert.equal(resolved.body.payment.status, 'CONFIRMED');
});

test('Direct Pay fees: a declined card is retried, then restricts the account until paid', async () => {
  const fay = makeUser('Fay');
  const gus = makeUser('Gus');
  const created = await api('/api/pods', { method: 'POST', headers: headers(gus), body: JSON.stringify({ name: `DP Fees ${Date.now()}`, sizeTier: 2, depositTier: 50, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  assert.equal((await api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(fay), body: JSON.stringify({ inviteCode: created.body.inviteCode }) })).status, 200);
  for (const u of [fay, gus]) await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
  await addCashApp(fay, 'FayTag');
  await addCashApp(gus, 'GusTag');
  await addFeeCard(fay, 'pm_demo_decline_fay');
  await addFeeCard(gus);
  const locked = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(gus), body: '{}' });
  assert.equal(locked.status, 200, JSON.stringify(locked.body));

  // Make sure Fay is a payer this week: whoever pays, confirm it.
  const view = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(gus) })).body;
  const recipient = view.week.recipient.userId === fay.id ? fay : gus;
  const payer = recipient === fay ? gus : fay;
  const pay = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(payer) })).body.myPayments[0];
  await api(`/api/direct-pay/payments/${pay.id}/sent`, { method: 'POST', headers: headers(payer), body: JSON.stringify({ method: 'CASHAPP' }) });
  assert.equal((await api(`/api/direct-pay/payments/${pay.id}/received`, { method: 'POST', headers: headers(recipient), body: '{}' })).status, 200);
  const fayOwes = payer === fay ? 2.5 : 5; // 5% of $50 as payer, 10% as recipient
  assert.equal((await feesOf(fay)).unbilledUsd, fayOwes);

  const first = await api('/api/direct-pay/fees/pay-now', { method: 'POST', headers: headers(fay), body: '{}' });
  assert.equal(first.status, 200);
  assert.equal(first.body.charge.status, 'FAILED');
  assert.equal(first.body.fees.overdue.failedCharges, 1);
  assert.ok(!first.body.fees.overdue.restricted, 'one failure: told, not restricted yet');

  const second = await api('/api/direct-pay/fees/pay-now', { method: 'POST', headers: headers(fay), body: '{}' });
  assert.equal(second.body.fees.overdue.restricted, true);
  const blocked = await api('/api/pods', { method: 'POST', headers: headers(fay), body: JSON.stringify({ name: 'Blocked', sizeTier: 2, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error, 'FEES_OVERDUE');

  // A working card, then Pay now: paid, and the restriction lifts.
  await addFeeCard(fay, 'pm_demo_good_fay');
  const fixed = await api('/api/direct-pay/fees/pay-now', { method: 'POST', headers: headers(fay), body: '{}' });
  assert.equal(fixed.body.charge.status, 'SUCCEEDED');
  assert.equal(fixed.body.fees.overdue, null);
  assert.equal(fixed.body.fees.paidUsd, fayOwes);
  const allowed = await api('/api/pods', { method: 'POST', headers: headers(fay), body: JSON.stringify({ name: `Fay again ${Date.now()}`, sizeTier: 2, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
});
