// Pod size cap: which sizes are allowed, and how pods created before the cap are treated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { POD_SIZE_SUGGESTIONS, MIN_POD_SIZE, MAX_POD_SIZE, DEFAULT_POD_SIZE, isValidPodSize, capFormingPodSize, mergePodObjects, maxPodSizeFor, maxPodSizeOf } from '../src/types';
import { inviteCodeFrom } from '../src/lib/inviteCode';
import { directPayTotals, weeklyPayoutUsd } from '../src/lib/podAmounts';

test('pods can have any whole number of members from 2 to 20, 10 by default', () => {
  assert.equal(MIN_POD_SIZE, 2);
  assert.equal(MAX_POD_SIZE, 20);
  assert.equal(DEFAULT_POD_SIZE, 10);
  assert.deepEqual([...POD_SIZE_SUGGESTIONS], [5, 10, 15, 20]);
  for (let n = 2; n <= 20; n++) assert.equal(isValidPodSize(n), true, String(n));
  for (const n of [0, 1, 21, 50, 100, 500, 10000, 2.5, -3, NaN, '20', null, undefined]) assert.equal(isValidPodSize(n), false, String(n));
});

const pod = (over: Partial<{ status: string; sizeTier: number; depositTier: number; members: unknown[]; totalCycles: number; weeklyPoolTarget: number }>) => ({
  status: 'FORMING', sizeTier: 500, depositTier: 20, members: [{}, {}, {}], totalCycles: 500, weeklyPoolTarget: 10_000, ...over,
});

test('a forming pod created larger than 20 is capped at 20', () => {
  const capped = capFormingPodSize(pod({}));
  assert.equal(capped.sizeTier, 20);
  assert.equal(capped.totalCycles, 20);
  assert.equal(capped.weeklyPoolTarget, 400);
  assert.equal(capped.members.length, 3, 'members are untouched');
});

test('active pods, pods within the cap, and forming pods already past 20 members keep their size', () => {
  const active = pod({ status: 'ACTIVE' });
  assert.equal(capFormingPodSize(active), active);
  const small = pod({ sizeTier: 20, totalCycles: 20, weeklyPoolTarget: 400 });
  assert.equal(capFormingPodSize(small), small);
  const crowded = pod({ members: Array.from({ length: 21 }, () => ({})) });
  assert.equal(capFormingPodSize(crowded), crowded, 'it can still lock early with the members it has');
});

test('the pod page shows what was really paid, never a week assumed to be collected', () => {
  const p = (over: object) => ({ id: 'p', name: 'P', status: 'ACTIVE', depositTier: 50, memberCount: 10, members: [], currentWeeklyCollected: 0, ...over }) as any;
  assert.equal(mergePodObjects(p({}), p({})).currentWeeklyCollected, 0);
  assert.equal(mergePodObjects(p({ currentWeeklyCollected: 500 }), p({ currentWeeklyCollected: 50 })).currentWeeklyCollected, 50, 'a new week starts over');

  const totals = directPayTotals({
    week: { expectedCount: 9, confirmedCount: 3, coveredCount: 1, expectedUsd: 450, confirmedUsd: 150, coveredUsd: 50 },
    history: [{ confirmed: 8, covered: 1 }, { confirmed: 3, covered: 1 }],
  }, 50);
  assert.deepEqual(totals.week, { receivedUsd: 200, expectedUsd: 450, receivedCount: 4, expectedCount: 9 });
  assert.equal(totals.allWeeksUsd, 650);
  assert.deepEqual(directPayTotals({ week: null, history: [] }, 50), { week: null, allWeeksUsd: 0 });
});

test('a Direct Pay payout comes from the other members', () => {
  assert.equal(weeklyPayoutUsd({ paymentRail: 'DIRECT', depositTier: 50 }, 20), 950);
  assert.equal(weeklyPayoutUsd({ paymentRail: 'DIRECT', depositTier: 50 }, 1), 0);
  assert.equal(weeklyPayoutUsd({ depositTier: 50 }, 20), 1000);
});

test('90 days or one completed pod unlocks pods of up to 50, as it does $50 and $100', () => {
  assert.equal(maxPodSizeFor({ accountAgeDays: 89, completedPodsCount: 0 }), 20);
  assert.equal(maxPodSizeFor({}), 20);
  assert.equal(maxPodSizeFor({ accountAgeDays: 90, completedPodsCount: 0 }), 50);
  assert.equal(maxPodSizeFor({ accountAgeDays: 3, completedPodsCount: 1 }), 50);

  assert.equal(maxPodSizeOf({}), 20);
  assert.equal(maxPodSizeOf({ largePod: true }), 50);
  const large = { ...pod({ sizeTier: 40, totalCycles: 40, weeklyPoolTarget: 800 }), largePod: true };
  assert.equal(capFormingPodSize(large), large, 'an unlocked pod keeps its size after a restart');
});

test('an invite code is read from what the member typed or from a pasted link', () => {
  assert.equal(inviteCodeFrom(' ab12cd '), 'AB12CD');
  assert.equal(inviteCodeFrom('https://example.com/?podId=pod_1&inviteCode=Ab12Cd'), 'AB12CD');
  assert.equal(inviteCodeFrom('https://example.com/?inviteCode=AB12CD&podId=pod_1'), 'AB12CD');
});
