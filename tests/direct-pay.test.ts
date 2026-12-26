// Direct Pay (src/server/directPay.ts): payout-method rules, payment links,
// deadlines, and the weekly payment record. Pure + in-memory, no server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeHandle, validatePayoutMethods, payLink, amountText, displayHandle, paymentReference, directPayDueAt,
  initDirectPay, directPayCollection, openWeek, directPayTick, markSent, confirmReceived, reportNotReceived,
  nudge, resolvePayment, logAppOpened, podPayments, podView, reliability, reviewQueue, recipientRemoved,
  DirectPayError, type DirectPayDeps,
} from '../src/server/directPay';
import type { Pod, User, PodMembership, DirectPayment } from '../src/types';

const HOUR = 3_600_000;

test('handles are normalized and validated per app', () => {
  assert.equal(normalizeHandle('CASHAPP', '$AnaExample'), 'AnaExample');
  assert.equal(normalizeHandle('CASHAPP', 'https://cash.app/$AnaExample'), 'AnaExample');
  assert.equal(normalizeHandle('CASHAPP', '$12345'), null, 'a cashtag needs a letter');
  assert.equal(normalizeHandle('VENMO', '@Ana-Example'), 'Ana-Example');
  assert.equal(normalizeHandle('VENMO', 'https://account.venmo.com/u/Ana-Example'), 'Ana-Example');
  assert.equal(normalizeHandle('VENMO', '@abc'), null, 'Venmo usernames are 5+ characters');
  assert.equal(normalizeHandle('PAYPAL', 'paypal.me/AnaExample'), 'AnaExample');
  assert.equal(normalizeHandle('PAYPAL', 'ana example'), null);
  assert.equal(normalizeHandle('ZELLE', 'Ana@Example.com'), 'ana@example.com');
  assert.equal(normalizeHandle('ZELLE', '(212) 555-0147'), '+12125550147');
  assert.equal(normalizeHandle('ZELLE', '555-0147'), null);
  assert.equal(displayHandle({ type: 'ZELLE', handle: '+12125550147' }), '(212) 555-0147');
  assert.equal(displayHandle({ type: 'CASHAPP', handle: 'AnaExample' }), '$AnaExample');
});

test('payout methods must be confirmed as the member\'s own, one per app', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const ok = validatePayoutMethods([{ type: 'CASHAPP', handle: '$AnaExample', accountName: 'Ana Example', confirmed: true }], now);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.methods[0].confirmedAt, now.toISOString());

  const unconfirmed = validatePayoutMethods([{ type: 'CASHAPP', handle: '$AnaExample', accountName: 'Ana Example' }], now);
  assert.equal(unconfirmed.ok, false);
  const dup = validatePayoutMethods([
    { type: 'VENMO', handle: '@Ana-Example', accountName: 'Ana Example', confirmed: true },
    { type: 'VENMO', handle: '@Ana-Other1', accountName: 'Ana Example', confirmed: true },
  ], now);
  assert.equal(dup.ok, false);
  const noName = validatePayoutMethods([{ type: 'PAYPAL', handle: 'AnaExample', accountName: ' ', confirmed: true }], now);
  assert.equal(noName.ok, false);

  // Unchanged accounts keep their original confirmation time.
  const later = new Date('2026-12-10T12:00:00Z');
  const again = validatePayoutMethods([{ type: 'CASHAPP', handle: 'AnaExample', accountName: 'Ana Example', confirmed: true }], later, ok.ok ? ok.methods : []);
  assert.ok(again.ok && again.methods[0].confirmedAt === now.toISOString());
});

test('pay links fill in the recipient and amount; Zelle has none', () => {
  assert.equal(amountText(20), '20');
  assert.equal(amountText(20.5), '20.50');
  assert.equal(payLink({ type: 'CASHAPP', handle: 'AnaExample' }, 20, 'n'), 'https://cash.app/$AnaExample/20');
  assert.equal(payLink({ type: 'PAYPAL', handle: 'AnaExample' }, 20, 'n'), 'https://paypal.me/AnaExample/20USD');
  assert.equal(payLink({ type: 'VENMO', handle: 'Ana-Example' }, 20, 'MutualPool Wk 3 MP-ABCD'), 'https://venmo.com/Ana-Example?txn=pay&amount=20&note=MutualPool%20Wk%203%20MP-ABCD');
  assert.equal(payLink({ type: 'ZELLE', handle: 'ana@example.com' }, 20, 'n'), null);
  assert.match(paymentReference('pod_1', 3, 'usr_1'), /^MP-[A-Z2-9]{4}$/);
  assert.equal(paymentReference('pod_1', 3, 'usr_1'), paymentReference('pod_1', 3, 'usr_1'));
});

test('payments are due at the end of the first Thursday at least 4 days away (New York time)', () => {
  const tz = 'America/New_York';
  // Week opened at Friday 00:00 ET (Dec 4) -> due end of Thursday Dec 10 (Fri Dec 11 00:00 EST = 05:00Z).
  assert.equal(directPayDueAt(new Date('2026-12-04T05:00:00Z'), tz).toISOString(), '2026-12-11T05:00:00.000Z');
  // Pod started Monday noon: this Thursday is too soon, so the next one.
  assert.equal(directPayDueAt(new Date('2026-12-07T17:00:00Z'), tz).toISOString(), '2026-12-18T05:00:00.000Z');
  // Sunday morning: this Thursday is 4+ days away.
  assert.equal(directPayDueAt(new Date('2026-12-06T15:00:00Z'), tz).toISOString(), '2026-12-11T05:00:00.000Z');
  // Across the March DST change (Mar 8, 2026): Thursday Mar 12 ends at 00:00 EDT = 04:00Z.
  assert.equal(directPayDueAt(new Date('2026-03-06T05:00:00Z'), tz).toISOString(), '2026-03-13T04:00:00.000Z');
});

// ---------------------------------------------------------------------------
// The weekly record, with fake dependencies
// ---------------------------------------------------------------------------

function user(id: string, name: string, withMethod = true): User {
  return {
    id, displayName: name, email: `${id}@example.test`, completedPodsCount: 0,
    payoutMethods: withMethod ? [{ type: 'CASHAPP', handle: `${name.replace(/\W/g, '')}1`, accountName: name, confirmedAt: '2026-12-01T00:00:00Z' }] : [],
  } as unknown as User;
}
function member(u: User, idx: number): PodMembership {
  return { id: `pm_${u.id}`, podId: 'pod_dp', userId: u.id, displayName: u.displayName, platform: 'Other', rotationIndex: idx, hasReceivedPayout: false, delinquencyStatus: 'CLEAN', joinedAt: '2026-12-01T00:00:00Z' } as unknown as PodMembership;
}

function setup(memberCount = 3) {
  directPayCollection.set([]);
  const names = ['Ana Example', 'Ben Example', 'Cara Example', 'Dev Example'].slice(0, memberCount);
  const users = names.map((n, i) => user(`usr_${i}`, n));
  const pod = {
    id: 'pod_dp', name: 'Test Pod', paymentRail: 'DIRECT', status: 'ACTIVE', depositTier: 20, sizeTier: memberCount,
    currentCycleWeek: 1, totalCycles: memberCount, members: users.map((u, i) => member(u, i)),
  } as unknown as Pod;
  const log = { notes: [] as Array<{ userId: string; title: string }>, chat: [] as string[], admin: [] as string[], missed: [] as string[], settled: [] as string[], completed: 0 };
  const deps: DirectPayDeps = {
    users: () => users,
    pods: () => [pod],
    audit: () => {},
    notify: (userId, _pod, _type, title) => { log.notes.push({ userId, title }); },
    email: () => {},
    chat: (_pod, content) => { log.chat.push(content); },
    notifyAdmins: title => { log.admin.push(title); },
    recordMissed: (_pod, m, p) => { log.missed.push(`${m.userId}:${p.cycleWeek}`); return `dflt_${m.userId}_${p.cycleWeek}`; },
    settleMissed: id => { log.settled.push(id); },
    onCompleted: () => { log.completed += 1; },
    persist: () => {},
  };
  initDirectPay(deps);
  return { users, pod, log };
}

const throwsCode = (fn: () => unknown, code: string) => assert.throws(fn, (e: unknown) => e instanceof DirectPayError && e.code === code);

test('a week opens one payment per member except the recipient', () => {
  const { pod, users, log } = setup(3);
  const opened = new Date('2026-12-04T05:00:00Z');
  const created = openWeek(pod, opened);
  assert.equal(created.length, 2);
  assert.ok(created.every(p => p.recipientUserId === users[0].id && p.status === 'DUE' && p.amountUsd === 20));
  assert.equal(pod.directWeek?.dueAt, '2026-12-11T05:00:00.000Z');
  assert.equal(openWeek(pod, opened).length, 2, 'opening again does not duplicate');
  assert.equal(podPayments(pod.id, 1).length, 2);
  assert.ok(log.chat.some(c => c.includes('Week 1 is open')));
});

test('only the payer marks sent, only the recipient confirms; opening an app proves nothing', () => {
  const { pod, users } = setup(3);
  const now = new Date('2026-12-04T05:00:00Z');
  const [ben] = openWeek(pod, now);
  const [ana, benU, cara] = users;
  assert.equal(ben.payerUserId, benU.id);

  logAppOpened(ben.id, benU, 'CASHAPP', now);
  assert.equal(ben.status, 'DUE', 'opening Cash App does not mark the payment sent');

  throwsCode(() => markSent(ben.id, cara, { method: 'CASHAPP' }, now), 'NOT_PAYER');
  throwsCode(() => markSent(ben.id, benU, { method: 'BITCOIN' }, now), 'INVALID_METHOD');
  markSent(ben.id, benU, { method: 'CASHAPP', note: 'txn 123' }, now);
  assert.equal(ben.status, 'SENT');
  throwsCode(() => markSent(ben.id, benU, { method: 'CASHAPP' }, now), 'ALREADY_SENT');

  throwsCode(() => confirmReceived(ben.id, benU, now), 'NOT_RECIPIENT');
  throwsCode(() => confirmReceived(ben.id, cara, now), 'NOT_RECIPIENT');
  confirmReceived(ben.id, ana, now);
  assert.equal(ben.status, 'CONFIRMED');
  assert.equal(ben.confirmedBy, 'RECIPIENT');
});

test('unconfirmed payments are never auto-confirmed; they go to admin review', () => {
  const { pod, users, log } = setup(3);
  const open = new Date('2026-12-04T05:00:00Z');
  const [ben] = openWeek(pod, open);
  markSent(ben.id, users[1], { method: 'VENMO' }, new Date('2026-12-08T12:00:00Z'));

  // Ten days later, through the deadline and the review window.
  for (let h = 0; h <= 240; h += 6) directPayTick(new Date(open.getTime() + h * HOUR));
  const p = directPayCollection.get().find(x => x.id === ben.id)!;
  assert.equal(p.status, 'SENT', 'still SENT: only the recipient (or an admin) can confirm');
  assert.ok(!p.late, 'marked paid before the deadline, so not late');
  assert.ok(p.escalatedAt, 'escalated to admin review');
  assert.ok(reviewQueue().some(x => x.id === ben.id));
  assert.ok(log.admin.some(t => t.includes('waiting for confirmation')));
  assert.ok(!log.missed.includes(`${users[1].id}:1`), 'no default for a payer who marked it paid');
});

test('the deadline closes the week: unpaid payments are late and recorded as missed, next week opens', () => {
  const { pod, users, log } = setup(3);
  const open = new Date('2026-12-04T05:00:00Z');
  const [ben, cara] = openWeek(pod, open);
  markSent(ben.id, users[1], { method: 'CASHAPP' }, open);
  confirmReceived(ben.id, users[0], open);

  directPayTick(new Date('2026-12-10T15:00:00Z')); // Thursday 10am ET, before the deadline: still week 1
  assert.equal(pod.currentCycleWeek, 1);
  assert.ok(log.notes.some(n => n.userId === users[2].id && n.title.startsWith('Due today')), 'Thursday reminder');

  directPayTick(new Date('2026-12-11T05:01:00Z'));
  assert.equal(cara.late, true);
  assert.equal(cara.defaultId, `dflt_${users[2].id}_1`);
  assert.deepEqual(log.missed, [`${users[2].id}:1`]);
  const rec = pod.members.find(m => m.userId === users[0].id)!;
  assert.equal(rec.hasReceivedPayout, true);
  assert.equal(rec.payoutNetAmountUsd, 20, 'only confirmed payments count toward the payout');
  assert.equal(pod.currentCycleWeek, 2);
  const week2 = podPayments(pod.id, 2);
  assert.equal(week2.length, 2);
  assert.ok(week2.every(p => p.recipientUserId === users[1].id));
  assert.equal(pod.directWeek?.dueAt, '2026-12-18T05:00:00.000Z');

  // Cara pays late; Ana confirms: the default is settled.
  markSent(cara.id, users[2], { method: 'CASHAPP' }, new Date('2026-12-11T09:00:00Z'));
  confirmReceived(cara.id, users[0], new Date('2026-12-11T10:00:00Z'));
  assert.deepEqual(log.settled, [`dflt_${users[2].id}_1`]);
  assert.equal(rec.payoutNetAmountUsd, 40);
  assert.deepEqual(reliability(users[2].id, new Date('2026-12-11T10:00:00Z')), { onTime: 0, total: 1, late: 1 });
  assert.deepEqual(reliability(users[1].id, new Date('2026-12-11T10:00:00Z')), { onTime: 1, total: 1, late: 0 });
});

test('the last week completes the pod', () => {
  const { pod, users, log } = setup(2);
  const open = new Date('2026-12-04T05:00:00Z');
  const [p1] = openWeek(pod, open);
  markSent(p1.id, users[1], { method: 'CASHAPP' }, open);
  confirmReceived(p1.id, users[0], open);
  directPayTick(new Date('2026-12-11T05:01:00Z'));
  assert.equal(pod.currentCycleWeek, 2);
  const [p2] = podPayments(pod.id, 2);
  markSent(p2.id, users[0], { method: 'CASHAPP' }, new Date('2026-12-12T00:00:00Z'));
  confirmReceived(p2.id, users[1], new Date('2026-12-12T01:00:00Z'));
  directPayTick(new Date('2026-12-18T05:01:00Z'));
  assert.equal(pod.status, 'COMPLETED');
  assert.equal(log.completed, 1);
  assert.equal(pod.directWeek, undefined);
});

test('disputes, nudges and admin resolution', () => {
  const { pod, users, log } = setup(3);
  const now = new Date('2026-12-04T05:00:00Z');
  const [ben, cara] = openWeek(pod, now);

  // Nudge: members only, not your own, once per 12 hours.
  nudge(cara.id, users[1], now);
  throwsCode(() => nudge(cara.id, users[1], new Date(now.getTime() + HOUR)), 'NUDGE_COOLDOWN');
  nudge(cara.id, users[1], new Date(now.getTime() + 13 * HOUR));
  throwsCode(() => nudge(cara.id, users[2], now), 'OWN_PAYMENT');
  throwsCode(() => nudge(cara.id, { id: 'usr_x', displayName: 'Stranger' } as User, now), 'NOT_MEMBER');

  // Dispute: only after it is marked sent.
  throwsCode(() => reportNotReceived(ben.id, users[0], {}, now), 'NOT_SENT');
  markSent(ben.id, users[1], { method: 'PAYPAL' }, now);
  reportNotReceived(ben.id, users[0], { note: 'nothing in PayPal' }, now);
  assert.equal(ben.status, 'DISPUTED');
  assert.ok(ben.escalatedAt);
  assert.ok(log.admin.some(t => t.includes('disputed')));

  // Admin finds it wasn't paid, after the deadline: reopened, late, default recorded.
  resolvePayment(ben.id, { id: 'adm', displayName: 'Admin' } as User, { outcome: 'NOT_PAID' }, new Date('2026-12-11T06:00:00Z'));
  assert.equal(ben.status, 'DUE');
  assert.equal(ben.late, true);
  assert.ok(log.missed.includes(`${users[1].id}:1`));

  // Paid again and confirmed by an admin.
  markSent(ben.id, users[1], { method: 'PAYPAL', note: 'PP-998' }, new Date('2026-12-11T07:00:00Z'));
  resolvePayment(ben.id, { id: 'adm', displayName: 'Admin' } as User, { outcome: 'PAID' }, new Date('2026-12-11T08:00:00Z'));
  assert.equal(ben.status, 'CONFIRMED');
  assert.equal(ben.confirmedBy, 'ADMIN');
  assert.ok(log.settled.includes(`dflt_${users[1].id}_1`));
});

test('the pod view only shows handles and references to the people involved', () => {
  const { pod, users } = setup(3);
  const now = new Date('2026-12-04T05:00:00Z');
  const [ben] = openWeek(pod, now);
  const [ana, benU, cara] = users;

  const benView = podView(pod, benU, false, now);
  assert.equal(benView.myPayments.length, 1);
  assert.equal(benView.myPayments[0].methods.length, 1, 'the payer sees the recipient\'s handle');
  assert.match(String(benView.myPayments[0].methods[0].link), /^https:\/\/cash\.app\//);
  assert.equal(benView.week?.expectedCount, 2);

  const caraView = podView(pod, cara, false, now);
  const benRowForCara = caraView.week!.payments.find(p => p.id === ben.id)!;
  assert.equal('reference' in benRowForCara, false, 'other members do not see the reference');
  assert.equal(benRowForCara.canNudge, true);

  const anaView = podView(pod, ana, false, now);
  assert.equal(anaView.myPayments.length, 0, 'the recipient owes nothing this week');
  markSent(ben.id, benU, { method: 'CASHAPP', note: 'txn 7' }, now);
  const anaAfter = podView(pod, ana, false, now);
  assert.equal(anaAfter.toConfirm.length, 1);
  assert.equal(anaAfter.toConfirm[0].payerNote, 'txn 7');
  assert.equal(podView(pod, benU, false, now).myPayments[0].methods.length, 0, 'handles hidden once marked sent');
});

test('if this week\'s recipient is removed, unpaid payments move to the member now in that slot', () => {
  const { pod, users } = setup(4);
  const now = new Date('2026-12-04T05:00:00Z');
  openWeek(pod, now);
  const [ana, ben] = users;
  const benPays = podPayments(pod.id, 1).find(p => p.payerUserId === ben.id)!;
  // Remove Ana (week 1 recipient); everyone moves up a slot, as removeMemberFromRotation does.
  pod.members = pod.members.filter(m => m.userId !== ana.id);
  for (const m of pod.members) m.rotationIndex -= 1;
  recipientRemoved(pod, ana.id, now);
  const left = podPayments(pod.id, 1) as DirectPayment[];
  assert.equal(left.some(p => p.payerUserId === ben.id), false, 'Ben is now the recipient, so he owes nothing');
  assert.ok(left.every(p => p.recipientUserId === ben.id));
  assert.equal(left.length, 2);
  assert.ok(!left.includes(benPays));
});

// ---------------------------------------------------------------------------
// Lainie's Direct Pay answers (src/lib/directPayKnowledge.ts)
// ---------------------------------------------------------------------------
import { isDirectPayQuestion, directPayAnswer, DIRECT_PAY_RULES } from '../src/lib/directPayKnowledge';

test('Lainie routes Direct Pay questions to the right answer', () => {
  const topic = (q: string) => directPayAnswer(q, 'en').displayText.split('\n')[0];
  assert.match(topic('How do I pay with Venmo?'), /Paying each week/);
  assert.match(topic('When do I get my payout?'), /Getting paid/);
  assert.match(topic('What are the fees?'), /Fees/);
  assert.match(topic('What happens if someone misses a payment?'), /Late and missed/);
  assert.match(topic('Can I join an open pod?'), /invite-only/);
  assert.match(topic('What is MutualPool?'), /What is MutualPool/);
  assert.equal(isDirectPayQuestion('How do I get paid for my campaign shift?'), false, 'shift pay is its own topic');
  assert.equal(isDirectPayQuestion('Tell me about perks'), false);
});

test('Lainie never says MutualPool holds, debits or insures pod money in Direct Pay', () => {
  const questions = ['how do I pay', 'how do I get paid', 'fees', 'missed payment', 'join a pod', 'what is mutualpool'];
  for (const lang of ['en', 'es', 'fr']) {
    for (const q of questions) {
      const a = directPayAnswer(q, lang);
      assert.ok(a.spokenText && a.displayText && a.suggestedActions.length > 0, `${lang}: ${q}`);
      const text = `${a.spokenText} ${a.displayText}`;
      assert.doesNotMatch(text, /FDIC insured|FDIC-insured|[Pp]od buffer|Treasury|[Aa]uto-?debit|\bACH\b/, `${lang}: ${q}`);
    }
  }
  assert.match(DIRECT_PAY_RULES, /NEVER holds/);
  assert.match(DIRECT_PAY_RULES, /Nothing is ever confirmed automatically/);
});

test('Lainie: open seats get their own answer, and the 5% is billed after each payment', () => {
  for (const [q, lang] of [['How does someone fill an open seat?', 'en'], ['¿Cómo se ocupa un lugar libre?', 'es'], ['Comment reprendre une place libre ?', 'fr']] as const) {
    assert.ok(isDirectPayQuestion(q), q);
    const a = directPayAnswer(q, lang);
    assert.match(a.displayText.split('\n')[0], /🪑/, q);
    assert.match(a.displayText, /72/, `${q}: the catch-up deadline`);
    assert.match(a.displayText, /Open seat · paid near the end/, `${q}: quotes the badge as it appears (English)`);
    assert.match(a.displayText, /Take the open seat/, `${q}: quotes the button as it appears (English)`);
  }
  assert.match(directPayAnswer('What are the fees?', 'en').displayText, /the Friday after you pay/);
  assert.match(DIRECT_PAY_RULES, /billed weekly on the Friday right after that week's Thursday deadline/);
  assert.match(DIRECT_PAY_RULES, /reminded every 3 days/);
  assert.match(DIRECT_PAY_RULES, /Take the open seat/);
});

test('Lainie: while Direct Pay is on, Creator Pools are coming soon (and she says how creators are told)', async () => {
  const { creatorPoolsAnswer, CREATOR_POOLS_COMING_SOON_BRIEF } = await import('../src/lib/creatorPoolsKnowledge');
  for (const [lang, soon] of [['en', /coming soon/i], ['es', /pronto/i], ['fr', /bientôt/i]] as const) {
    const a = creatorPoolsAnswer(lang, true);
    assert.match(a.displayText, soon, lang);
    assert.doesNotMatch(a.displayText, /1,000\+|1 000\+/, `${lang}: no instructions for opening a pool`);
  }
  assert.match(creatorPoolsAnswer('en', true).displayText, /email you/);
  assert.doesNotMatch(creatorPoolsAnswer('en').displayText, /coming soon/i, 'unchanged when the wallet is on');
  assert.match(CREATOR_POOLS_COMING_SOON_BRIEF, /NOT open yet/);
});

test('Lainie: once Creator Pools are open on Direct Pay, she explains the live rules', async () => {
  const { creatorPoolsAnswer, CREATOR_POOLS_DIRECT_BRIEF } = await import('../src/lib/creatorPoolsKnowledge');
  for (const lang of ['en', 'es', 'fr']) {
    const a = creatorPoolsAnswer(lang, false, true);
    assert.doesNotMatch(a.displayText, /coming soon|pronto|bientôt|balance|buffer|saldo|solde/i, lang);
    assert.match(a.displayText, /5\s?%/, lang);
    assert.match(a.displayText, /3\s?%/, lang);
  }
  assert.match(CREATOR_POOLS_DIRECT_BRIEF, /48/);
  assert.doesNotMatch(CREATOR_POOLS_DIRECT_BRIEF, /NOT open yet/);
});

test('Lainie: brand campaigns route to gear shipping, campaign end, advertiser approval and launch/pause/end', async () => {
  const { isCampaignQuestion, campaignAnswer, CAMPAIGN_RULES } = await import('../src/lib/campaignKnowledge');
  const title = (q: string, lang = 'en') => campaignAnswer(q, lang).displayText.split('\n')[0];
  for (const q of ['when will my campaign gear arrive?', 'how do I track my hoodie shipping', 'can I change my address for the gear']) {
    assert.ok(isCampaignQuestion(q), q);
    assert.match(title(q), /Your campaign gear/, q);
  }
  assert.match(title('what happens when a campaign ended?'), /When a campaign ends/);
  assert.match(title('how do I get approved as an advertiser'), /Advertisers: approval/);
  assert.match(title('how do I pause my campaign'), /Launching, pausing and ending/);
  assert.match(title('can I end my campaign early'), /Launching, pausing and ending/);
  assert.match(title('how much does a brand shift pay'), /Brand campaigns for couriers/);
  // Words that only look like campaign words don't misroute.
  assert.match(title('tell me about your sponsorship program'), /Brand campaigns for couriers/, '"sponsorship" is not shipping');
  assert.equal(isCampaignQuestion('cómo marco mi pago como hecho'), false, '"marco" is not a brand');
  assert.equal(isCampaignQuestion('quand est mon tour de versement'), false);
  assert.equal(isCampaignQuestion('can I shift my payout week to later?'), false, 'moving a payout week is not a campaign shift');
  assert.ok(isCampaignQuestion('how do I start a shift'));
  // Spanish and French quote the English button labels.
  assert.match(campaignAnswer('¿cómo pauso mi campaña?', 'es').displayText, /"Pause"/);
  assert.match(campaignAnswer('comment suivre mon équipement de campagne', 'fr').displayText, /« Shipped »/);
  assert.match(campaignAnswer('anunciante solicitud de campaña', 'es').displayText, /"Submit Campaign Inquiry"/);
  // The advertiser page button opens the advertiser page.
  assert.ok(campaignAnswer('how do I get approved as an advertiser', 'en').suggestedActions.some(a => a.action === 'OPEN_ADVERTISER'));
  // The prompt covers the new flows and never names the print provider.
  for (const fact of ['Preparing your gear', 'Submit Campaign Inquiry', 'Launch', 'paused time is added', 'emailed the results', 'keep the gear']) assert.ok(CAMPAIGN_RULES.includes(fact), fact);
  assert.ok(!/fourthwall/i.test(CAMPAIGN_RULES + JSON.stringify([campaignAnswer('advertiser gear studio', 'en'), campaignAnswer('advertiser gear studio', 'es'), campaignAnswer('advertiser gear studio', 'fr')])));
});
