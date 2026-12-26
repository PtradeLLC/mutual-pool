// Filling a removed member's seat in a Direct Pay safety-net pod
// (src/server/podVacancy.ts, SAFETY_NET_SPEC.md section 10).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DirectPayment, Pod, User } from '../src/types';
import { initDirectPay, directPayCollection, closeWeek, directPayTick } from '../src/server/directPay';
import {
  initPodVacancy, vacancyOpened, decideVacancy, vacancyTick, openSeat, seatTerms, fillSeat, canDecide,
  DECIDE_WINDOW_MS, CATCH_UP_LEAD_MS, VacancyError,
} from '../src/server/podVacancy';

const NOW = new Date('2026-12-12T15:00:00Z'); // Saturday: week 2 is open
const HOUR = 3_600_000;

function setup() {
  directPayCollection.set([]);
  const users: User[] = [];
  const pods: Pod[] = [];
  const notices: Array<{ userId: string; title: string }> = [];
  const emails: Array<{ userId: string; kind: string }> = [];
  const missed: string[] = [];
  initPodVacancy({
    audit: () => {},
    notify: (userId, _pod, _type, title) => { notices.push({ userId, title }); },
    email: (userId, kind) => { emails.push({ userId, kind }); },
    chat: () => {},
    persist: () => {},
  });
  initDirectPay({
    users: () => users, pods: () => pods, audit: () => {}, notify: () => {}, email: () => {}, chat: () => {}, notifyAdmins: () => {},
    recordMissed: (_pod, member) => { missed.push(member.userId); return `dflt_${member.userId}`; },
    settleMissed: () => {}, onCompleted: () => {}, persist: () => {},
  });
  const user = (id: string) => {
    const u = { id, displayName: id, email: `${id}@example.test` } as User;
    users.push(u);
    return u;
  };
  // Six members; fay (slot 4) was removed in week 2 before her payout, so the
  // rotation moved up and the pod now runs 5 weeks.
  const ids = ['ana', 'ben', 'cy', 'dee', 'eve'];
  ids.forEach(user);
  const pod = {
    id: 'pod_1', name: 'Test pod', status: 'ACTIVE', paymentRail: 'DIRECT', directPayFeeModel: 'SAFETY_NET', podType: 'TRUSTED_CIRCLE',
    inviteCode: 'ABC123', createdBy: 'ana', creatorName: 'ana', depositTier: 10, sizeTier: 6, currentCycleWeek: 2, totalCycles: 5,
    directWeek: { cycleWeek: 2, openedAt: '2026-12-11T05:00:00Z', dueAt: '2026-12-18T05:00:00Z' },
    members: ids.map((userId, i) => ({ id: `pm_${i}`, podId: 'pod_1', userId, displayName: userId, rotationIndex: i, hasReceivedPayout: i === 0, payoutCycleWeek: i === 0 ? 1 : undefined, delinquencyStatus: 'CLEAN' })),
  } as unknown as Pod;
  pods.push(pod);
  const pay = (payer: string, recipient: string, week: number, over: Partial<DirectPayment> = {}) => {
    const p = {
      id: `dp_${payer}_${week}`, podId: pod.id, podName: pod.name, cycleWeek: week, payerUserId: payer, payerName: payer,
      recipientUserId: recipient, recipientName: recipient, amountUsd: 10, currency: 'USD', reference: 'MP', status: 'DUE',
      dueAt: pod.directWeek!.dueAt, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), reminders: [], nudges: [], ...over,
    } as DirectPayment;
    directPayCollection.get().push(p);
    return p;
  };
  // Week 1: everyone paid ana (fay too). Week 2: everyone but fay owes ben.
  for (const id of ['ben', 'cy', 'dee', 'eve']) pay(id, 'ana', 1, { status: 'CONFIRMED', dueAt: '2026-12-11T05:00:00Z' });
  for (const id of ['ana', 'cy', 'dee', 'eve']) pay(id, 'ben', 2);
  return { users, pods, pod, notices, emails, missed, user, pay };
}

const fay = { userId: 'fay', displayName: 'fay' };

test('creator pools: the seat goes to the next follower, never to a vote or a public listing, while enrollment is open', () => {
  const s = setup();
  let open = true;
  initPodVacancy({ audit: () => {}, notify: userId => { s.notices.push({ userId, title: '' }); }, email: () => {}, chat: () => {}, persist: () => {}, poolOpen: () => open });
  Object.assign(s.pod, { createdBy: 'pool:1', creatorPoolId: '1', creatorId: 'rae', creatorName: 'Rae' });
  const v = vacancyOpened(s.pod, fay, NOW)!;
  assert.equal(v.status, 'FOLLOWER');
  assert.ok(s.notices.some(n => n.userId === 'rae'), 'the creator is told, though not a member');
  assert.equal(canDecide(s.pod, 'ana'), false);
  assert.throws(() => decideVacancy(s.pod, v.id, s.users[0], 'PUBLIC', NOW), (e: VacancyError) => e.status === 403);
  vacancyTick(s.pods, new Date(NOW.getTime() + DECIDE_WINDOW_MS + HOUR));
  assert.equal(v.status, 'FOLLOWER', 'not listed after 48 hours');
  assert.equal(seatTerms(s.pod, NOW)!.payoutWeek, 6, 'last: the creator holds no slot');
  // A creator who saves in the pod stays last.
  s.pod.creatorId = 'eve';
  assert.equal(seatTerms(s.pod, NOW)!.payoutWeek, 5);
  assert.equal(seatTerms(s.pod, NOW)!.beforeCreator, true);
  open = false;
  vacancyTick(s.pods, NOW);
  assert.equal(v.closedReason, 'ENROLLMENT_CLOSED');
  assert.equal(vacancyOpened(s.pod, fay, NOW), null, 'no seat once enrollment has closed');
});

test('a seat opens for a member removed before their payout; the creator is asked first', () => {
  const s = setup();
  const v = vacancyOpened(s.pod, fay, NOW)!;
  assert.equal(v.status, 'DECIDING');
  assert.equal(v.firstShortWeek, 2, 'fay hadn\'t paid ben this week');
  assert.equal(v.decideBy, new Date(NOW.getTime() + DECIDE_WINDOW_MS).toISOString());
  assert.equal(s.notices[0].userId, 'ana', 'the creator is told first');
  assert.match(s.notices[0].title, /Fill fay's seat/);
  assert.deepEqual(s.notices.slice(1).map(n => n.userId), ['ben', 'cy', 'dee', 'eve']);
  assert.deepEqual(s.emails, [{ userId: 'ana', kind: 'pod_seat_decide' }]);
  assert.equal(openSeat(s.pod), undefined, 'nobody can take it until it is offered');

  const late = setup();
  late.pod.currentCycleWeek = 4;
  assert.equal(vacancyOpened(late.pod, fay, NOW), null, 'fewer than 2 weeks left after this one');
  const old = setup();
  old.pod.directPayFeeModel = 'PER_PAYMENT';
  assert.equal(vacancyOpened(old.pod, fay, NOW), null, 'pods on the old fees keep the old rules');
});

test('the creator decides; undecided after 48 hours it is listed publicly; too late, it closes', () => {
  const s = setup();
  const v = vacancyOpened(s.pod, fay, NOW)!;
  assert.throws(() => decideVacancy(s.pod, v.id, s.users[1], 'PUBLIC', NOW), (e: unknown) => e instanceof VacancyError && e.status === 403);
  decideVacancy(s.pod, v.id, s.users[0], 'INVITE', NOW);
  assert.equal(openSeat(s.pod)?.status, 'INVITE');
  decideVacancy(s.pod, v.id, s.users[0], 'PUBLIC', NOW);
  assert.equal(openSeat(s.pod)?.status, 'PUBLIC', 'the choice can change while the seat is open');
  decideVacancy(s.pod, v.id, s.users[0], 'NO_REPLACEMENT', NOW);
  assert.equal(v.status, 'CLOSED');
  assert.equal(openSeat(s.pod), undefined);
  assert.throws(() => decideVacancy(s.pod, v.id, s.users[0], 'PUBLIC', NOW), (e: unknown) => e instanceof VacancyError && e.code === 'SEAT_CLOSED');

  const t = setup();
  const w = vacancyOpened(t.pod, fay, NOW)!;
  vacancyTick(t.pods, new Date(NOW.getTime() + DECIDE_WINDOW_MS - HOUR));
  assert.equal(w.status, 'DECIDING');
  vacancyTick(t.pods, new Date(NOW.getTime() + DECIDE_WINDOW_MS));
  assert.equal(w.status, 'PUBLIC', 'no decision in 48 hours: listed publicly');
  assert.ok(t.notices.some(n => n.userId === 'cy' && /listed publicly/.test(n.title)));
  t.pod.currentCycleWeek = 4;
  vacancyTick(t.pods, new Date(NOW.getTime() + 10 * 24 * HOUR));
  assert.equal(w.status, 'CLOSED');
  assert.equal(w.closedReason, 'TOO_LATE');

  const u = setup();
  u.pod.members = u.pod.members.filter(m => m.userId !== 'ana');
  assert.ok(canDecide(u.pod, 'cy'), 'the creator left: any member decides');
});

test('taking the seat (creator already paid): the last payout week, and a catch-up to each recipient who was short', () => {
  const s = setup();
  const v = vacancyOpened(s.pod, fay, NOW)!;
  // Week 2 closes and week 3 (to cy) opens before anyone takes the seat.
  s.pod.members[1].hasReceivedPayout = true;
  s.pod.currentCycleWeek = 3;
  s.pod.directWeek = { cycleWeek: 3, openedAt: '2026-12-18T05:00:00Z', dueAt: '2026-12-25T05:00:00Z' };
  for (const id of ['ana', 'ben', 'dee', 'eve']) s.pay(id, 'cy', 3, { dueAt: '2026-12-25T05:00:00Z' });
  decideVacancy(s.pod, v.id, s.users[0], 'PUBLIC', NOW);

  const joinAt = new Date('2026-12-23T15:00:00Z'); // Wednesday, 38 hours before week 3's deadline
  const terms = seatTerms(s.pod, joinAt)!;
  assert.equal(terms.payoutWeek, 6);
  assert.deepEqual(terms.catchUps.map(c => [c.cycleWeek, c.recipientName]), [[2, 'ben'], [3, 'cy']]);
  assert.equal(terms.laterPayments, 2, 'weeks 4 and 5');
  assert.equal(terms.payUsd, 40);
  assert.equal(terms.receiveUsd, 50, 'every member pays them in week 6');
  assert.equal(terms.catchUpDueAt, new Date(joinAt.getTime() + CATCH_UP_LEAD_MS).toISOString(), 'at least 72 hours to pay');

  const gus = s.user('gus');
  const { member } = fillSeat(s.pod, gus, 'Gus Example', joinAt);
  assert.equal(member.rotationIndex, 5);
  assert.equal(member.agreementSignatureName, 'Gus Example');
  assert.equal(s.pod.totalCycles, 6);
  assert.equal(v.status, 'FILLED');
  const mine = directPayCollection.get().filter(p => p.payerUserId === 'gus');
  assert.deepEqual(mine.map(p => [p.cycleWeek, p.recipientUserId, Boolean(p.catchUp)]), [[2, 'ben', true], [3, 'cy', false]]);
  assert.ok(s.notices.some(n => n.userId === 'ben' && /gus will pay you/.test(n.title)));
  assert.ok(s.notices.some(n => n.userId === 'cy' && /gus will pay you/.test(n.title)));
  assert.throws(() => fillSeat(s.pod, s.user('hal'), 'Hal', joinAt), (e: unknown) => e instanceof VacancyError && e.code === 'NO_OPEN_SEAT');

  // Everyone else pays on time; week 3 closes at its deadline. Gus's payment has its own, later deadline.
  for (const p of directPayCollection.get()) if (p.payerUserId !== 'gus') p.status = 'CONFIRMED';
  closeWeek(s.pod, new Date('2026-12-25T05:00:00Z'));
  const gus3 = mine.find(p => p.cycleWeek === 3)!;
  assert.equal(gus3.late, undefined, 'not late yet');
  assert.equal(s.pod.directWeek?.cycleWeek, 4);
  // Both are missed at their own deadline.
  directPayTick(new Date(new Date(terms.catchUpDueAt).getTime() + 60_000));
  assert.deepEqual(mine.map(p => Boolean(p.late)), [true, true]);
  assert.deepEqual(s.missed, ['gus', 'gus']);
});

test('the creator keeps the last payout week: the newcomer is paid the week before', () => {
  const s = setup();
  s.pod.createdBy = 'eve'; // eve holds the last slot (week 5), as creators do
  s.pod.creatorName = 'eve';
  const v = vacancyOpened(s.pod, fay, NOW)!;
  decideVacancy(s.pod, v.id, s.users[4], 'PUBLIC', NOW);
  const terms = seatTerms(s.pod, NOW)!;
  assert.equal(terms.payoutWeek, 5);
  assert.equal(terms.beforeCreator, true);
  assert.equal(terms.creatorName, 'eve');
  assert.equal(terms.laterPayments, 3, 'weeks 3 and 4, and eve in week 6');
  const { member } = fillSeat(s.pod, s.user('gus'), 'Gus Example', NOW);
  assert.equal(member.rotationIndex, 4, 'week 5');
  assert.equal(s.pod.members.find(m => m.userId === 'eve')!.rotationIndex, 5, 'the creator moves to week 6 and stays last');
  assert.deepEqual(s.pod.members.map(m => m.userId), ['ana', 'ben', 'cy', 'dee', 'gus', 'eve']);
  assert.equal(s.pod.totalCycles, 6);
  assert.ok(s.notices.some(n => n.userId === 'eve' && /took the open seat/.test(n.title)));
});

test('the member who was removed can\'t take their own seat back', () => {
  const s = setup();
  const v = vacancyOpened(s.pod, fay, NOW)!;
  decideVacancy(s.pod, v.id, s.users[0], 'PUBLIC', NOW);
  assert.throws(() => fillSeat(s.pod, s.user('fay'), 'Fay', NOW), (e: unknown) => e instanceof VacancyError && e.status === 403);
});
