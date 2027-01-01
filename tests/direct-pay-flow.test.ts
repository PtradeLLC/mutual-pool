// Direct Pay end to end: a DEMO_MODE server with DIRECT_PAY_ENABLED=true
// (npm run test:directpay). Members pay each other; MutualPool holds none of
// it, records every payment, enforces the deadline, and pays a missed payment
// from the safety net (SAFETY_NET_SPEC.md).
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

test('Direct Pay: invite-only pods, members pay each other, weekly safety-net fee, the safety net covers a miss', async () => {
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

  // Creating and joining are free: the 5% safety-net fee is billed weekly once the pod runs.
  const podBody = JSON.stringify({ name: `DP Pod ${Date.now()}`, sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE', activationPolicy: 'WHEN_FULL' });
  const created = await api('/api/pods', { method: 'POST', headers: headers(ana), body: podBody });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.directPayFeeModel, 'SAFETY_NET');
  const podId = created.body.id;
  assert.equal(created.body.paymentRail, 'DIRECT');
  assert.equal(created.body.autoOpenOnExpire, false);
  assert.equal(created.body.currentWeeklyCollected, 0);

  for (const u of [ben, cara]) {
    const joined = await api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(u), body: JSON.stringify({ inviteCode: created.body.inviteCode }) });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.body.charged.totalChargedAmount, 0, 'nothing charged to join');
  }
  assert.equal((await feesOf(ana)).unbilledUsd, 0);
  for (const u of [ana, ben, cara]) {
    const signed = await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
    assert.equal(signed.status, 200, JSON.stringify(signed.body));
  }

  // Can't start until everyone has a card or bank for fees and a way to get paid.
  const noCards = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(ana), body: JSON.stringify({}) });
  assert.equal(noCards.status, 400);
  for (const u of [ana, ben, cara]) {
    const added = await addFeeCard(u);
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal(added.body.fees.billing.kind, 'CARD');
  }
  const early = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(ana), body: JSON.stringify({}) });
  assert.equal(early.status, 400);
  assert.equal(early.body.error, 'MEMBERS_PAYOUT_METHODS_MISSING');

  const bad = await api('/api/direct-pay/methods', { method: 'PUT', headers: headers(ana), body: JSON.stringify({ methods: [{ type: 'CASHAPP', handle: '$AnaTag', accountName: ana.name }] }) });
  assert.equal(bad.status, 400, 'must confirm the account is theirs');
  for (const [u, tag] of [[ana, 'AnaTag'], [ben, 'BenTag'], [cara, 'CaraTag']] as const) assert.equal((await addCashApp(u, tag)).status, 200);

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

  // Each step is also emailed: the week opening (payment due / payout week),
  // "I paid" to the recipient, and the confirmation to the payer.
  await new Promise(r => setTimeout(r, 2500));
  const kindsTo = async (u: TestUser) => (await api(`/api/admin/emails?to=${encodeURIComponent(`${u.id}@example.test`)}`, { headers: headers(makeUser('Admin'), { 'x-user-role': 'Admin' }) })).body.emails as Array<{ kind: string; subject: string }>;
  const p1Mail = await kindsTo(payer1);
  assert.ok(p1Mail.some(m => m.kind === 'notify_deposit_due' && /^Week 1: pay /.test(m.subject)), 'payment due: ' + JSON.stringify(p1Mail.map(m => m.subject)));
  assert.ok(p1Mail.some(m => m.kind === 'notify_deposit_confirmed' && /confirmed your payment/.test(m.subject)), 'payment confirmed');
  const recMail = await kindsTo(recipient);
  assert.ok(recMail.some(m => m.kind === 'notify_payout_ready'), 'payout week');
  assert.ok(recMail.some(m => m.kind === 'notify_deposit_confirmed' && /says they paid you/.test(m.subject)), '"I paid" reaches the recipient');

  // Each payer owes the 5% safety-net fee on this week's payment ($1); the recipient the 10% platform fee ($2).
  await tick(new Date());
  assert.equal((await feesOf(payer1)).unbilledUsd, 1);
  assert.equal((await feesOf(recipient)).unbilledUsd, 2);
  const paid = await api('/api/direct-pay/fees/pay-now', { method: 'POST', headers: headers(recipient), body: '{}' });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.charge.status, 'SUCCEEDED');
  assert.equal(paid.body.fees.paidUsd, 2);
  const net = (await viewOf(payer1)).safetyNet;
  assert.equal(net.weeklyFeeUsd, 1);
  assert.equal(net.mine.dueUsd, 1);

  // payer2 never pays (and their fee card now declines). A teammate nudges them.
  const pay2 = (await viewOf(payer2)).myPayments[0];
  assert.equal((await api(`/api/direct-pay/payments/${pay2.id}/nudge`, { method: 'POST', headers: headers(payer1), body: '{}' })).status, 200);
  await addFeeCard(payer2, 'pm_demo_decline_payer2');

  // Deadline passes: week 1 closes, payer2 is late, week 2 opens.
  const due = new Date(locked.body.directWeek.dueAt);
  const closed = await tick(new Date(due.getTime() + 60_000));
  assert.equal(closed.directPay.weeksClosed, 1);
  const after = await viewOf(payer2);
  const late = after.myPayments.find((p: { cycleWeek: number }) => p.cycleWeek === 1);
  assert.equal(late.late, true);
  assert.equal(after.week.cycleWeek, 2);

  // 48 hours later, still unpaid: removed from the pod, and the safety net pays
  // the recipient $18 ($20 less the 10% platform fee).
  await tick(new Date(due.getTime() + 49 * 3_600_000));
  await tick(new Date(due.getTime() + 50 * 3_600_000));
  const pod = (await api(`/api/pods/${podId}`, { headers: headers(recipient) })).body;
  const podObj = pod.pod || pod;
  assert.equal(podObj.members.some((m: { userId: string }) => m.userId === payer2.id), false, 'removed after the grace period');
  // The member who missed is emailed (late, then removed and restricted).
  await new Promise(r => setTimeout(r, 2500));
  const p2Mail = (await api(`/api/admin/emails?to=${encodeURIComponent(`${payer2.id}@example.test`)}`, { headers: headers(makeUser('Admin'), { 'x-user-role': 'Admin' }) })).body.emails as Array<{ kind: string; subject: string }>;
  assert.ok(p2Mail.some(m => /late|missed/i.test(m.subject) || /missed/.test(m.kind)), 'late or missed payment email: ' + JSON.stringify(p2Mail.map(m => `${m.kind}: ${m.subject}`)));
  assert.ok(p2Mail.some(m => /restricted|removed/i.test(m.subject)), 'removal or restriction email');
  const recSide = await viewOf(recipient);
  assert.equal(recSide.safetyNet.covered.length, 1);
  assert.equal(recSide.safetyNet.covered[0].netUsd, 18);
  assert.equal(recSide.safetyNet.covered[0].status, 'PAID', 'demo members have a payout account');
  assert.equal(recSide.history.find((h: { cycleWeek: number }) => h.cycleWeek === 1).covered, 1);

  // The missed payment is now owed to MutualPool, not the recipient: it can't be marked paid.
  assert.equal((await api(`/api/direct-pay/payments/${pay2.id}/sent`, { method: 'POST', headers: headers(payer2), body: JSON.stringify({ method: 'CASHAPP' }) })).status, 409);
  // The automatic charge to payer2's card was declined: still restricted, still owing $20.
  assert.equal((await feesOf(payer2)).safetyNet.owedUsd, 20);
  const blocked = await api('/api/pods', { method: 'POST', headers: headers(payer2), body: JSON.stringify({ name: 'Nope', sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error, 'ACCOUNT_RESTRICTED');

  // A working card and Pay now: repaid, and the account is restored.
  await addFeeCard(payer2, 'pm_demo_good_payer2');
  const repaid = await api('/api/direct-pay/safety-net/repay', { method: 'POST', headers: headers(payer2), body: '{}' });
  assert.equal(repaid.status, 200, JSON.stringify(repaid.body));
  assert.equal(repaid.body.charge.amountUsd, 20);
  assert.equal(repaid.body.safetyNet.owedUsd, 0);
  const retry = await api('/api/pods', { method: 'POST', headers: headers(payer2), body: JSON.stringify({ name: `Back ${Date.now()}`, sizeTier: 3, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));

  // Admins see the safety net: fees in, the payout, the repayment.
  const adminNet = await api('/api/admin/direct-pay/safety-net', { headers: headers(makeUser('Admin'), { 'x-user-role': 'Admin' }) });
  assert.equal(adminNet.status, 200);
  assert.ok(adminNet.body.recentPayouts.some((p: { podId: string }) => p.podId === podId));
  assert.ok(adminNet.body.totals.recoveriesUsd >= 20);
});

test('Direct Pay: an unconfirmed payment is never auto-confirmed and goes to admin review', async () => {
  const a = makeUser('Dee');
  const b = makeUser('Eli');
  const admin = makeUser('Admin');
  await addFeeCard(a);
  await addFeeCard(b);
  const created = await api('/api/pods', { method: 'POST', headers: headers(a), body: JSON.stringify({ name: `DP Review ${Date.now()}`, sizeTier: 2, depositTier: 20, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  assert.equal((await api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(b), body: JSON.stringify({ inviteCode: created.body.inviteCode }) })).status, 200);
  for (const u of [a, b]) await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
  await addCashApp(a, 'DeeTag');
  await addCashApp(b, 'EliTag');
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

test('Direct Pay fees: nothing is charged to join; a declined fee bill is retried, then restricts the account until paid', async () => {
  const fay = makeUser('Fay');
  const gus = makeUser('Gus');
  await addFeeCard(gus);
  const created = await api('/api/pods', { method: 'POST', headers: headers(gus), body: JSON.stringify({ name: `DP Fees ${Date.now()}`, sizeTier: 2, depositTier: 50, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  const join = () => api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(fay), body: JSON.stringify({ inviteCode: created.body.inviteCode }) });
  await addFeeCard(fay, 'pm_demo_decline_fay');
  assert.equal((await join()).status, 200, 'joining charges nothing, so a declining card doesn\'t matter yet');
  for (const u of [fay, gus]) await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
  await addCashApp(fay, 'FayTag');
  await addCashApp(gus, 'GusTag');
  const locked = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(gus), body: '{}' });
  assert.equal(locked.status, 200, JSON.stringify(locked.body));
  // Fay's card starts declining before she owes her platform fee.
  await addFeeCard(fay, 'pm_demo_decline_fay2');

  // Play the weeks until Fay has been paid (she owes 10% of her $50 payout, and
  // $2.50 safety-net fee on her $50 payment if she paid Gus first).
  let due = new Date(locked.body.directWeek.dueAt);
  let fayOwes = 5;
  for (let week = 1; week <= 2; week += 1) {
    const view = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(gus) })).body;
    const recipient = view.week.recipient.userId === fay.id ? fay : gus;
    const payer = recipient === fay ? gus : fay;
    const pay = (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(payer) })).body.myPayments[0];
    await api(`/api/direct-pay/payments/${pay.id}/sent`, { method: 'POST', headers: headers(payer), body: JSON.stringify({ method: 'CASHAPP' }) });
    assert.equal((await api(`/api/direct-pay/payments/${pay.id}/received`, { method: 'POST', headers: headers(recipient), body: '{}' })).status, 200);
    if (recipient === fay) break;
    fayOwes += 2.5;
    await tick(new Date(due.getTime() + 60_000));
    due = new Date((await api(`/api/pods/${podId}/direct-pay`, { headers: headers(gus) })).body.week.dueAt);
  }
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

test('Direct Pay: a member removed before their payout leaves a seat; the creator lists it and the newcomer is paid just before the creator', async () => {
  const people = ['Hana', 'Ivo', 'Jo', 'Kai', 'Lu'].map(makeUser);
  const [creator] = people;
  for (const u of people) await addFeeCard(u);
  const created = await api('/api/pods', { method: 'POST', headers: headers(creator), body: JSON.stringify({ name: `DP Seat ${Date.now()}`, sizeTier: 5, depositTier: 10, podType: 'TRUSTED_CIRCLE' }) });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  for (const u of people.slice(1)) assert.equal((await api(`/api/pods/${podId}/join`, { method: 'POST', headers: headers(u), body: JSON.stringify({ inviteCode: created.body.inviteCode }) })).status, 200);
  for (const u of people) {
    await api(`/api/pods/${podId}/agreement/sign`, { method: 'POST', headers: headers(u), body: JSON.stringify({ signatureName: u.name }) });
    await addCashApp(u, `${u.name.split(' ')[0]}Tag`);
  }
  const locked = await api(`/api/pods/${podId}/lock`, { method: 'POST', headers: headers(creator), body: '{}' });
  assert.equal(locked.status, 200, JSON.stringify(locked.body));

  // Week 1: everyone pays except one member who isn't the creator or the recipient.
  const viewOf = async (u: TestUser) => (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(u) })).body;
  const recipientId = (await viewOf(creator)).week.recipient.userId;
  const missing = people.find(u => u.id !== recipientId && u !== creator)!;
  const recipient = people.find(u => u.id === recipientId)!;
  for (const u of people) {
    if (u === missing || u.id === recipientId) continue;
    const pay = (await viewOf(u)).myPayments[0];
    await api(`/api/direct-pay/payments/${pay.id}/sent`, { method: 'POST', headers: headers(u), body: JSON.stringify({ method: 'CASHAPP' }) });
    await api(`/api/direct-pay/payments/${pay.id}/received`, { method: 'POST', headers: headers(recipient), body: '{}' });
  }
  const due = new Date(locked.body.directWeek.dueAt);
  await tick(new Date(due.getTime() + 60_000));
  assert.equal((await viewOf(creator)).vacancies.seats.length, 0, 'still inside the 48 hours');
  await tick(new Date(due.getTime() + 49 * 3_600_000));

  // Removed before their payout: a seat opens and the creator decides.
  const seats = (await viewOf(creator)).vacancies.seats;
  assert.equal(seats.length, 1);
  assert.equal(seats[0].status, 'DECIDING');
  assert.equal(seats[0].canDecide, true);
  const other = people.find(u => u !== creator && u !== missing)!;
  assert.equal((await viewOf(other)).vacancies.seats[0].canDecide, false);
  const notCreator = await api(`/api/pods/${podId}/direct-pay/vacancies/${seats[0].id}`, { method: 'POST', headers: headers(other), body: JSON.stringify({ choice: 'PUBLIC' }) });
  assert.equal(notCreator.status, 403);
  const listed = await api(`/api/pods/${podId}/direct-pay/vacancies/${seats[0].id}`, { method: 'POST', headers: headers(creator), body: JSON.stringify({ choice: 'PUBLIC' }) });
  assert.equal(listed.status, 200, JSON.stringify(listed.body));

  // Listed publicly: a stranger sees it, without the removed member's name.
  const newcomer = makeUser('Mo');
  const publicPod = (await api('/api/pods', { headers: headers(newcomer) })).body.find((p: { id: string }) => p.id === podId);
  assert.equal(publicPod.directPayVacancies[0].status, 'PUBLIC');
  assert.equal(publicPod.directPayVacancies[0].removedName, '');
  const terms = (await api(`/api/pods/${podId}/direct-pay/seat`, { headers: headers(newcomer) })).body;
  assert.equal(terms.payoutWeek, 4, 'the week before the creator\'s');
  assert.equal(terms.beforeCreator, true);
  assert.equal(terms.catchUps.length, 1, 'this week\'s recipient was short a payment');

  const take = (body: Record<string, unknown>) => api(`/api/pods/${podId}/direct-pay/seat`, { method: 'POST', headers: headers(newcomer), body: JSON.stringify(body) });
  assert.equal((await take({ signatureName: 'Mo Example', agreementAccepted: true })).body.error, 'FEE_METHOD_REQUIRED');
  await addFeeCard(newcomer);
  assert.equal((await take({ signatureName: 'Mo Example', agreementAccepted: true })).body.error, 'PAYOUT_METHOD_REQUIRED');
  await addCashApp(newcomer, 'MoTag');
  assert.equal((await take({ signatureName: 'Mo Example' })).body.error, 'AGREEMENT_REQUIRED');
  const taken = await take({ signatureName: 'Mo Example', agreementAccepted: true });
  assert.equal(taken.status, 200, JSON.stringify(taken.body));
  assert.equal(taken.body.member.rotationIndex, 3);
  const after = taken.body.pod;
  assert.equal(after.members.find((m: { userId: string }) => m.userId === creator.id).rotationIndex, 4, 'the creator stays last');

  const mine = (await viewOf(newcomer)).myPayments;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].cycleWeek, 2);
  assert.equal((await take({ signatureName: 'Mo Example', agreementAccepted: true })).status, 409, 'the seat is filled');
  assert.equal((await viewOf(creator)).vacancies.seats.length, 0);
});

test('Direct Pay: Creator Pools are coming soon; creators on the waitlist are told they will be notified', async () => {
  const creator = makeUser('Nia');
  const follower = makeUser('Oz');
  const open = await api('/api/creator/pools', { method: 'POST', headers: headers(creator), body: JSON.stringify({ depositTier: 20 }) });
  assert.equal(open.status, 409);
  assert.equal(open.body.error, 'CREATOR_POOLS_COMING_SOON');
  const seat = await api('/api/c/anyone/join', { method: 'POST', headers: headers(follower), body: JSON.stringify({ signatureName: 'Oz Example' }) });
  assert.equal(seat.body.error, 'CREATOR_POOLS_COMING_SOON');
  assert.equal((await api('/api/creator/me', { headers: headers(creator) })).body.comingSoon, true);
  const waitlist = await api('/api/creators/interest', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Nia Example', email: 'nia@example.test', handle: '@nia_example', platforms: ['instagram'], followers: 5000, inUS: true }),
  });
  assert.equal(waitlist.status, 200, JSON.stringify(waitlist.body));
  assert.equal(waitlist.body.comingSoon, true);
  const lainie = await api('/api/ai/voice-guide', { method: 'POST', headers: headers(creator), body: JSON.stringify({ query: 'How do creator pools work for my followers?' }) });
  assert.match(lainie.body.displayText, /coming soon/i);
});

test('Direct Pay: an admin removal has the same consequences as the automatic one, and never more', async () => {
  const people = ['Ada', 'Bea', 'Cal', 'Dov', 'Eli', 'Fay'].map(makeUser);
  const creator = people[0];
  const admin = makeUser('Admin');
  const send = (u: TestUser, path: string, body: unknown = {}) => api(path, { method: 'POST', headers: headers(u), body: JSON.stringify(body) });
  const remove = (podId: string, u: TestUser) => api('/api/admin/delinquency/handle', {
    method: 'POST', headers: headers(admin, { 'x-user-role': 'Admin' }), body: JSON.stringify({ podId, memberUserId: u.id, actionChoice: 'REMOVE' }),
  });
  for (const u of people) { await addFeeCard(u); await addCashApp(u, `${u.name.split(' ')[0]}Tag`); }
  const created = await send(creator, '/api/pods', { name: `DP Admin ${Date.now()}`, sizeTier: 6, depositTier: 20, podType: 'TRUSTED_CIRCLE', activationPolicy: 'MANUAL' });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const podId = created.body.id;
  const viewOf = async (u: TestUser) => (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(u) })).body;
  const extra = makeUser('Gus');
  const joinPod = (u: TestUser) => send(u, `/api/pods/${podId}/join`, { inviteCode: created.body.inviteCode });
  for (const u of people.slice(1, 5)) assert.equal((await joinPod(u)).status, 200);

  // Still filling: the member just leaves, and the pod stays private.
  assert.equal((await joinPod(extra)).status, 200);
  const early = await remove(podId, extra);
  assert.equal(early.status, 200, JSON.stringify(early.body));
  assert.equal(early.body.podListedPublicly, false);
  assert.equal(early.body.pod.podType, 'TRUSTED_CIRCLE');
  assert.equal((await joinPod(people[5])).status, 200);
  for (const u of people) await send(u, `/api/pods/${podId}/agreement/sign`, { signatureName: u.name });
  const locked = await send(creator, `/api/pods/${podId}/lock`);
  assert.equal(locked.status, 200, JSON.stringify(locked.body));

  const recipientId = (await viewOf(creator)).week.recipient.userId;
  const recipient = people.find(u => u.id === recipientId)!;
  const members = locked.body.members as Array<{ userId: string; rotationIndex: number }>;
  const slotOf = (u: TestUser) => members.find(m => m.userId === u.id)!.rotationIndex;
  const others = people.filter(u => u !== recipient && u !== creator).sort((a, b) => slotOf(a) - slotOf(b));
  const [sender, late, , upToDate] = others;

  // Up to date and not paid yet: owes nothing, isn't restricted, and leaves a seat.
  assert.equal((await api('/api/admin/delinquency/handle', { method: 'POST', headers: headers(creator), body: JSON.stringify({ podId, memberUserId: upToDate.id, actionChoice: 'REMOVE' }) })).status, 403, 'admins only');
  const clean = await remove(podId, upToDate);
  assert.equal(clean.status, 200, JSON.stringify(clean.body));
  assert.equal(clean.body.owedUsd, 0);
  assert.match(clean.body.message, /owe nothing/);
  assert.equal(clean.body.pod.podType, 'TRUSTED_CIRCLE');
  assert.equal(clean.body.pod.members.length, 5);
  assert.ok(!(await api('/api/users/current', { headers: headers(upToDate) })).body.accountRestriction);
  let v = await viewOf(creator);
  assert.equal(v.week.expectedCount, 4, 'their open payment is cancelled');
  assert.equal(v.vacancies.seats[0].status, 'DECIDING');

  // Money in flight is settled first.
  const paySent = async (u: TestUser) => {
    const p = (await viewOf(u)).myPayments[0];
    assert.equal((await send(u, `/api/direct-pay/payments/${p.id}/sent`, { method: 'CASHAPP' })).status, 200);
    return p.id;
  };
  const sentId = await paySent(sender);
  assert.equal((await remove(podId, sender)).body.error, 'PAYMENT_UNCONFIRMED');
  assert.equal((await remove(podId, recipient)).body.error, 'PAYOUT_WEEK_OPEN');
  await send(recipient, `/api/direct-pay/payments/${sentId}/received`);
  for (const u of [creator, ...others.filter(o => o !== sender && o !== late && o !== upToDate)]) {
    const id = await paySent(u);
    await send(recipient, `/api/direct-pay/payments/${id}/received`);
  }

  // Behind, still inside the 48 hours: owes only the missed payment; the safety net pays the recipient.
  const due = new Date(locked.body.directWeek.dueAt);
  await tick(new Date(due.getTime() + 60_000));
  assert.equal((await remove(podId, recipient)).body.error, 'PAID_AND_UP_TO_DATE', 'the safety net is not made to pay for someone who pays');
  const behind = await remove(podId, late);
  assert.equal(behind.status, 200, JSON.stringify(behind.body));
  assert.equal(behind.body.owedUsd, 20, 'the missed payment, not the rest of the rotation');
  assert.equal(behind.body.pod.members.length, 4);
  assert.equal((await api('/api/users/current', { headers: headers(late) })).body.accountRestriction.owedUsd, 20);
  await tick(new Date(due.getTime() + 120_000));
  v = await viewOf(recipient);
  assert.equal(v.safetyNet.covered.length, 1);
  assert.equal(v.safetyNet.covered[0].netUsd, 18);
  assert.equal((await remove(podId, late)).status, 404, 'already gone');
});

test('Direct Pay: an admin removes a member who missed after being paid; the safety net covers each later week as it comes', async () => {
  const people = ['Hal', 'Ira', 'Joy', 'Kim'].map(makeUser);
  const creator = people[0];
  const admin = makeUser('Admin');
  const send = (u: TestUser, path: string, body: unknown = {}) => api(path, { method: 'POST', headers: headers(u), body: JSON.stringify(body) });
  for (const u of people) { await addFeeCard(u); await addCashApp(u, `${u.name.split(' ')[0]}Tag`); }
  const created = await send(creator, '/api/pods', { name: `DP Paid ${Date.now()}`, sizeTier: 4, depositTier: 20, podType: 'TRUSTED_CIRCLE', activationPolicy: 'MANUAL' });
  const podId = created.body.id;
  for (const u of people.slice(1)) await send(u, `/api/pods/${podId}/join`, { inviteCode: created.body.inviteCode });
  for (const u of people) await send(u, `/api/pods/${podId}/agreement/sign`, { signatureName: u.name });
  const locked = await send(creator, `/api/pods/${podId}/lock`);
  assert.equal(locked.status, 200, JSON.stringify(locked.body));
  const viewOf = async (u: TestUser) => (await api(`/api/pods/${podId}/direct-pay`, { headers: headers(u) })).body;
  const first = people.find(u => u.id === locked.body.members.find((m: any) => m.rotationIndex === 0).userId)!;
  const payWeek = async (skip?: TestUser) => {
    const w = (await viewOf(creator)).week;
    const to = people.find(u => u.id === w.recipient.userId)!;
    for (const u of people) {
      if (u === to || u === skip) continue;
      const p = (await viewOf(u)).myPayments.find((x: any) => x.cycleWeek === w.cycleWeek);
      await send(u, `/api/direct-pay/payments/${p.id}/sent`, { method: 'CASHAPP' });
      await send(to, `/api/direct-pay/payments/${p.id}/received`);
    }
    return new Date(w.dueAt);
  };
  await tick(new Date((await payWeek()).getTime() + 60_000));
  const due2 = await payWeek(first);
  await addFeeCard(first, 'pm_demo_decline_paid');
  await tick(new Date(due2.getTime() + 60_000));

  const removed = await api('/api/admin/delinquency/handle', { method: 'POST', headers: headers(admin, { 'x-user-role': 'Admin' }), body: JSON.stringify({ podId, memberUserId: first.id, actionChoice: 'REMOVE' }) });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(removed.body.owedUsd, 20, 'only the week they missed so far');
  assert.equal(removed.body.pod.totalCycles, 4, 'nobody loses their turn');
  await tick(new Date(due2.getTime() + 120_000));
  const owed = async () => (await api('/api/users/current', { headers: headers(first) })).body.accountRestriction?.owedUsd;
  const third = people.find(u => u.id === locked.body.members.find((m: any) => m.rotationIndex === 2).userId)!;
  const covered = (await viewOf(third)).safetyNet.covered;
  assert.deepEqual(covered.map((c: any) => c.cycleWeek), [2, 3], 'the missed week, and this week now that it is open');
  assert.equal(await owed(), 40, 'week 4 is added when it comes');
});

test('Partner Pools are switched off by default: approving works, opening and joining are refused', async () => {
  const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
  const as = (id: string, role?: string) => ({ 'content-type': 'application/json', 'x-user-id': id, 'x-user-name': 'Kit Example', 'x-user-email': `${id}@example.test`, ...(role ? { 'x-user-role': role } : {}) });
  const call = async (path: string, h: Record<string, string>, body?: unknown) => {
    const r = await fetch(`${base}${path}`, body ? { method: 'POST', headers: h, body: JSON.stringify(body) } : { headers: h });
    return { status: r.status, body: await r.json() as any };
  };
  const boss = as('usr_partner_off_admin', 'Admin');
  const sent = await call('/api/partners/inquiry', { 'content-type': 'application/json' }, { orgName: 'Switched Off Co', contactName: 'Sam Lead', contactEmail: 'sam@example.test' });
  const approved = await call(`/api/admin/partner-inquiries/${sent.body.inquiry.id}/approve`, boss, {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.enabled, false);
  const p = approved.body.partners[0];
  assert.equal((await call(`/api/admin/partners/${p.id}/pools`, boss, { depositTier: 20 })).body.error, 'PARTNER_POOLS_OFF');
  const member = as('usr_partner_off_member');
  const page = (await call(`/api/p/${p.handle}?code=${p.joinCode}`, member)).body;
  assert.equal(page.comingSoon, true);
  assert.equal(page.pool, null);
  assert.equal((await call(`/api/p/${p.handle}/join`, member, { code: p.joinCode })).body.error, 'PARTNER_POOLS_OFF');
});

test('Direct Pay: larger pods unlock with the $50 and $100 tiers, and an invite code finds its pod', async () => {
  const fresh = makeUser('Nia');
  const newMember = headers(fresh, { 'x-user-account-age-days': '5', 'x-user-completed-pods-count': '0' });
  const create = (h: Record<string, string>, sizeTier: number) => api('/api/pods', {
    method: 'POST', headers: h, body: JSON.stringify({ name: `Large ${sizeTier} ${Date.now()}`, sizeTier, depositTier: 5, podType: 'TRUSTED_CIRCLE', category: 'Warehouse & Logistics' }),
  });
  const refused = await create(newMember, 21);
  assert.equal(refused.status, 400);
  assert.equal(refused.body.error, 'POD_SIZE_RESTRICTION');
  assert.equal((await create(newMember, 20)).status, 200);

  const creator = makeUser('Omar');
  assert.equal((await create(headers(creator), 51)).body.error, 'INVALID_INPUT');
  const large = await create(headers(creator), 22);
  assert.equal(large.status, 200, JSON.stringify(large.body));
  assert.equal(large.body.sizeTier, 22);
  assert.equal(large.body.totalCycles, 22);
  assert.equal(large.body.largePod, true);

  // The code finds the pod, without showing a non-member its private details.
  const find = (u: TestUser, code: unknown) => api('/api/pods/find-by-code', { method: 'POST', headers: headers(u), body: JSON.stringify({ code }) });
  const guest = makeUser('Pia');
  const found = await find(guest, String(large.body.inviteCode).toLowerCase());
  assert.equal(found.status, 200, JSON.stringify(found.body));
  assert.equal(found.body.pod.id, large.body.id);
  assert.equal(found.body.alreadyMember, false);
  assert.equal(found.body.pod.inviteCode, '');
  assert.ok(found.body.pod.members.every((m: { email?: string }) => m.email === undefined));
  assert.equal((await find(creator, large.body.inviteCode)).body.alreadyMember, true);
  for (const code of ['ZZZZZ9', '', null, 'x', 'A'.repeat(50)]) assert.equal((await find(guest, code)).status, 404, String(code));

  // It fills past 20.
  const people = Array.from({ length: 21 }, (_, i) => makeUser(`L${i}`));
  for (const u of people) {
    const joined = await api(`/api/pods/${large.body.id}/join`, { method: 'POST', headers: headers(u), body: JSON.stringify({ inviteCode: large.body.inviteCode }) });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
  }
  const late = await api(`/api/pods/${large.body.id}/join`, { method: 'POST', headers: headers(guest), body: JSON.stringify({ inviteCode: large.body.inviteCode }) });
  assert.equal(late.status, 400, 'the pod is full at 22');
});
