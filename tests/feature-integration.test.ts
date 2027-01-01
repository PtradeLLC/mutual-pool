import test from 'node:test';
import assert from 'node:assert/strict';
import { getUpcomingCycleDates, formatTimeRemaining } from '../src/utils/platformSchedule';

// Runs against a DEMO_MODE server (npm run test:integration), where x-user-* headers
// stand in for Firebase sign-in and the demo top-up endpoint funds test accounts.
const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const CRON_HEADERS = { 'content-type': 'application/json', 'x-cron-secret': process.env.CRON_SECRET || '' };

function makeTestUser(prefix: string) {
  const nonce = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  return {
    id: `usr_test_${prefix}_${nonce}`,
    name: `Test ${prefix} ${nonce.slice(-4)}`,
    email: `${prefix}_${nonce}@gigmutual.test`,
    platform: 'DoorDash',
    role: 'RIDER',
  };
}

function getUserHeaders(user: ReturnType<typeof makeTestUser>) {
  return {
    'content-type': 'application/json',
    'x-user-id': user.id,
    'x-user-name': user.name,
    'x-user-email': user.email,
    'x-user-kyc-status': 'VERIFIED',
    'x-user-account-age-days': '180',
    'x-user-completed-pods-count': '2',
    'x-user-platform': user.platform,
    'x-user-role': user.role,
  };
}

// Pods charge deposits from the member's Treasury balance, so fund test users first.
async function acceptDebitMandate(user: ReturnType<typeof makeTestUser>) {
  const res = await fetch(`${BASE_URL}/api/users/debit-mandate/accept`, { method: 'POST', headers: getUserHeaders(user), body: '{}' });
  assert.equal(res.status, 200, `demo mandate failed with ${res.status}`);
}

async function fund(user: ReturnType<typeof makeTestUser>, amount = 500) {
  const res = await fetch(`${BASE_URL}/api/users/treasury/topup`, {
    method: 'POST',
    headers: getUserHeaders(user),
    body: JSON.stringify({ amount }),
  });
  assert.equal(res.status, 200, `demo top-up failed with ${res.status}`);
  // Every member authorizes bank debits before creating or joining a pod.
  await acceptDebitMandate(user);
}

test('0a. Pod creation is refused until the member has authorized bank debits', async () => {
  const noMandate = makeTestUser('nomandate_t0');
  const res = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(noMandate),
    body: JSON.stringify({ name: `No Mandate Pod ${Date.now()}`, sizeTier: 20, depositTier: 20 }),
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'DEBIT_MANDATE_REQUIRED');
});

test('0. Pod creation is rejected when the Treasury balance cannot cover the deposit', async () => {
  const broke = makeTestUser('broke_t0');
  await acceptDebitMandate(broke);
  const res = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(broke),
    body: JSON.stringify({ name: `Unfunded Pod ${Date.now()}`, sizeTier: 20, depositTier: 20 }),
  });
  assert.equal(res.status, 402);
});

test('1. Pod Creation Flow: POST /api/pods creates a new savings pod as expected', async () => {
  const creator = makeTestUser('creator_t1');
  await fund(creator);
  const podPayload = {
    name: `Test Pod 1 - ${Date.now()}`,
    description: 'Automated test pod for deposit and payout verification',
    category: 'DoorDash Drivers Club',
    sizeTier: 20,
    depositTier: 50,
    stewardshipMode: 'MEMBER_HOSTED',
    activationPolicy: 'FLEXIBLE_EARLY',
  };

  const response = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify(podPayload),
  });

  if (response.status !== 200) {
    console.error('Test 1 failed with status:', response.status, await response.text());
  }
  assert.equal(response.status, 200, `Expected 200 OK from POST /api/pods, got ${response.status}`);
  const createdPod = await response.json();

  assert.ok(createdPod.id, 'Pod should have a unique ID');
  assert.equal(createdPod.name, podPayload.name);
  assert.equal(createdPod.depositTier, 50);
  assert.equal(createdPod.sizeTier, 20);
  assert.equal(createdPod.status, 'FORMING');
  assert.equal(createdPod.createdBy, creator.id);
  assert.ok(Array.isArray(createdPod.members), 'Pod should have members array');
  assert.equal(createdPod.members.length, 1, 'Creator should be automatically added as first member');
  assert.equal(createdPod.members[0].userId, creator.id);
});

test('1b. Pods have 2 to 20 members, or up to 50 for an experienced creator', async () => {
  const creator = makeTestUser('size_t1b');
  await fund(creator);
  const create = (sizeTier: number) => fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({ name: `Size Pod ${sizeTier} ${Date.now()}`, sizeTier, depositTier: 20, activationPolicy: 'FLEXIBLE_EARLY' }),
  });

  // Larger pods (and fractions or fewer than 2) are refused, so a pod's last member never waits years.
  for (const sizeTier of [51, 100, 500, 1000, 5000, 10000, 1, 0, 2.5]) {
    const res = await create(sizeTier);
    assert.equal(res.status, 400, `size ${sizeTier} should be refused`);
    assert.equal((await res.json()).error, 'INVALID_INPUT');
  }

  const res = await create(10);
  assert.equal(res.status, 200);
  const pod = await res.json();
  assert.equal(pod.sizeTier, 10);
  assert.equal(pod.totalCycles, 10, 'a 10-member pod runs for 10 weeks');
  assert.equal(pod.weeklyPoolTarget, 200);
  assert.equal(pod.members[0].rotationIndex, 9, 'the creator takes the last of the 10 slots');

  // A small circle: 4 people who trust each other.
  const small = await create(4);
  assert.equal(small.status, 200);
  const four = await small.json();
  assert.equal(four.sizeTier, 4);
  assert.equal(four.totalCycles, 4, 'a 4-member pod runs for 4 weeks');
  assert.equal(four.weeklyPoolTarget, 80);
  assert.equal(four.members[0].rotationIndex, 3, 'the creator takes the last of the 4 slots');
});

test('2. Member Join, Pod Agreement Signing & Pod Activation', async () => {
  const creator = makeTestUser('creator_t2');
  const member = makeTestUser('member_t2');
  await fund(creator);
  await fund(member);

  // Step A: Create pod
  const podRes = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      name: `Two-Member Test Pod ${Date.now()}`,
      description: 'Pod for testing agreement signing and deposit sweeps',
      category: 'Rideshare & Courier',
      sizeTier: 20,
      depositTier: 20,
      activationPolicy: 'FLEXIBLE_EARLY',
    }),
  });
  assert.equal(podRes.status, 200);
  const pod = await podRes.json();

  // Step B: Creator signs agreement
  const creatorSignRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/agreement/sign`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      signatureName: creator.name,
      confirmedAgreementVersion: 'v2.0-2026',
    }),
  });
  assert.equal(creatorSignRes.status, 200);

  // Step C: Member 2 Joins
  const joinRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/join`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({
      inviteCode: pod.inviteCode,
    }),
  });
  if (joinRes.status !== 200) {
    console.error('Test 2 joinRes failed:', joinRes.status, await joinRes.text());
  }
  assert.equal(joinRes.status, 200);
  const joinedPod = await joinRes.json();
  assert.equal(joinedPod.members.length, 2, 'Pod should now have 2 members');

  // Step D: Member 2 signs agreement with automated Thursday/Friday acknowledgment
  const signRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/agreement/sign`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({
      signatureName: member.name,
      confirmedAgreementVersion: 'v2.0-2026',
    }),
  });
  assert.equal(signRes.status, 200);
  const signResult = await signRes.json();
  assert.equal(signResult.success, true);
  assert.ok(signResult.member.agreementSignedAt, 'Member agreementSignedAt timestamp must be set');
  assert.equal(signResult.member.agreementSignatureName, member.name);

  // Step E: Lock & Activate Pod
  const lockRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/lock`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      forceEarly: true,
    }),
  });
  assert.equal(lockRes.status, 200);
  const lockedPod = await lockRes.json();
  assert.equal(lockedPod.status, 'ACTIVE');
  assert.equal(lockedPod.currentCycleWeek, 1);
});

test('3. Deposits Process: Manual Deposit & Automated Thursday Deposit Sweep', async () => {
  const creator = makeTestUser('creator_t3');
  const member = makeTestUser('member_t3');
  await fund(creator);
  await fund(member);

  // Step A: Create pod
  const podRes = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      name: `Deposit Test Pod ${Date.now()}`,
      category: 'DoorDash Drivers Club',
      sizeTier: 20,
      depositTier: 50,
      activationPolicy: 'FLEXIBLE_EARLY',
    }),
  });
  assert.equal(podRes.status, 200);
  const pod = await podRes.json();

  // Creator signs
  await fetch(`${BASE_URL}/api/pods/${pod.id}/agreement/sign`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      signatureName: creator.name,
      confirmedAgreementVersion: 'v2.0-2026',
    }),
  });

  // Member joins & signs
  const joinRes3 = await fetch(`${BASE_URL}/api/pods/${pod.id}/join`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({ inviteCode: pod.inviteCode }),
  });
  assert.equal(joinRes3.status, 200);

  await fetch(`${BASE_URL}/api/pods/${pod.id}/agreement/sign`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({
      signatureName: member.name,
      confirmedAgreementVersion: 'v2.0-2026',
    }),
  });

  // Lock pod to make it ACTIVE
  const lockRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/lock`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({ forceEarly: true }),
  });
  assert.equal(lockRes.status, 200);

  // Week 1 deposits were charged at create/join time, so a manual deposit is a duplicate.
  const depositRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/deposit`, {
    method: 'POST',
    headers: getUserHeaders(creator),
  });
  assert.equal(depositRes.status, 409);
  const depositData = await depositRes.json();
  assert.equal(depositData.error, 'ALREADY_DEPOSITED');

  // Members cannot trigger sweeps themselves
  const memberSweepRes = await fetch(`${BASE_URL}/api/platform/schedule/sweep`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({ sweepType: 'THURSDAY_DEPOSITS' }),
  });
  assert.equal(memberSweepRes.status, 403);

  // Test Automated Thursday Deposit Sweep (scheduler): POST /api/platform/schedule/sweep
  const sweepRes = await fetch(`${BASE_URL}/api/platform/schedule/sweep`, {
    method: 'POST',
    headers: CRON_HEADERS,
    body: JSON.stringify({
      sweepType: 'THURSDAY_DEPOSITS',
    }),
  });
  assert.equal(sweepRes.status, 200);
  const sweepData = await sweepRes.json();
  assert.equal(sweepData.success, true);
  assert.equal(sweepData.sweepType, 'THURSDAY_DEPOSITS');
  assert.ok(sweepData.result.executedAt, 'Sweep should record executedAt timestamp');
  assert.ok(sweepData.result.activePodsEvaluated >= 1, 'Should evaluate active pods');
});

test('4. Withdrawal & Payout Process: Friday Payout Sweep & Treasury Bank Withdrawal', async () => {
  const creator = makeTestUser('creator_t4');
  const member = makeTestUser('member_t4');
  await fund(creator);
  await fund(member);

  // Create an active pod for payout testing
  const podRes = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      name: `Payout Test Pod ${Date.now()}`,
      category: 'General Gig Workers',
      sizeTier: 20,
      depositTier: 50,
      activationPolicy: 'FLEXIBLE_EARLY',
    }),
  });
  assert.equal(podRes.status, 200);
  const pod = await podRes.json();

  await fetch(`${BASE_URL}/api/pods/${pod.id}/agreement/sign`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      signatureName: creator.name,
      confirmedAgreementVersion: 'v2.0-2026',
    }),
  });

  const joinRes4 = await fetch(`${BASE_URL}/api/pods/${pod.id}/join`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({ inviteCode: pod.inviteCode }),
  });
  assert.equal(joinRes4.status, 200);

  await fetch(`${BASE_URL}/api/pods/${pod.id}/agreement/sign`, {
    method: 'POST',
    headers: getUserHeaders(member),
    body: JSON.stringify({
      signatureName: member.name,
      confirmedAgreementVersion: 'v2.0-2026',
    }),
  });

  const lockRes = await fetch(`${BASE_URL}/api/pods/${pod.id}/lock`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({ forceEarly: true }),
  });
  assert.equal(lockRes.status, 200);

  // Trigger Friday Payout Sweep: POST /api/platform/schedule/sweep
  const payoutSweepRes = await fetch(`${BASE_URL}/api/platform/schedule/sweep`, {
    method: 'POST',
    headers: CRON_HEADERS,
    body: JSON.stringify({
      sweepType: 'FRIDAY_PAYOUTS',
    }),
  });
  assert.equal(payoutSweepRes.status, 200);
  const payoutSweepData = await payoutSweepRes.json();
  assert.equal(payoutSweepData.success, true);
  assert.equal(payoutSweepData.sweepType, 'FRIDAY_PAYOUTS');
  assert.ok(payoutSweepData.result.executedAt);

  // Fetch updated pod to verify rotation recipient received payout
  const updatedPodRes = await fetch(`${BASE_URL}/api/pods/${pod.id}`, {
    headers: getUserHeaders(creator),
  });
  const updatedPod = await updatedPodRes.json();
  const recipient = (updatedPod.members || []).find((m: any) => m.rotationIndex === 0);
  assert.ok(recipient, 'Recipient member at rotation index 0 should exist');
  assert.equal(recipient.hasReceivedPayout, true, 'Recipient should have hasReceivedPayout = true');
  assert.ok(recipient.payoutStripeTransferId, 'Recipient should have a ledger payout reference recorded');
  // 2 members x $50 collected, minus the 10% payout fee
  assert.equal(recipient.payoutNetAmountUsd, 90);

  // Test Treasury Payout Withdrawal to External Bank: POST /api/treasury/payouts/withdraw
  const withdrawRes = await fetch(`${BASE_URL}/api/treasury/payouts/withdraw`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-user-id': recipient.userId,
      'x-user-name': recipient.displayName,
    },
    body: JSON.stringify({
      amount: 25,
      podId: pod.id,
    }),
  });
  if (withdrawRes.status !== 200) {
    console.error('Test 4 withdrawRes failed:', withdrawRes.status, await withdrawRes.text());
  }
  assert.equal(withdrawRes.status, 200);
  const withdrawData = await withdrawRes.json();
  assert.equal(withdrawData.success, true);
  assert.equal(withdrawData.amountWithdrawn, 25);
  assert.ok(withdrawData.withdrawTransferId, 'Should have generated an outbound withdrawal transfer ID');
});

test('5. Upcoming Payments & Payment History Endpoints & Schedule Calculations', async () => {
  const creator = makeTestUser('creator_t5');
  await fund(creator);

  // Test Schedule Status endpoint
  const scheduleRes = await fetch(`${BASE_URL}/api/platform/schedule`, { headers: getUserHeaders(creator) });
  assert.equal(scheduleRes.status, 200);
  const scheduleData = await scheduleRes.json();
  assert.equal(scheduleData.weeklyDepositDay, 'THURSDAY');
  assert.equal(scheduleData.weeklyDepositTime, '12:00 AM');
  assert.equal(scheduleData.weeklyPayoutDay, 'FRIDAY');
  assert.equal(scheduleData.weeklyPayoutTime, '12:00 AM');
  assert.ok(scheduleData.nextDepositDate, 'Should return next Thursday deposit date');
  assert.ok(scheduleData.nextPayoutDate, 'Should return next Friday payout date');

  // Create a pod and deposit for creator to have historical items
  const podRes = await fetch(`${BASE_URL}/api/pods`, {
    method: 'POST',
    headers: getUserHeaders(creator),
    body: JSON.stringify({
      name: `History Pod ${Date.now()}`,
      category: 'General Gig Workers',
      sizeTier: 20,
      depositTier: 20,
      activationPolicy: 'FLEXIBLE_EARLY',
    }),
  });
  assert.equal(podRes.status, 200);

  // Test Payment History endpoint: GET /api/user/payment-history
  const historyRes = await fetch(`${BASE_URL}/api/user/payment-history`, {
    headers: {
      'x-user-id': creator.id,
      'x-user-name': creator.name,
    },
  });
  assert.equal(historyRes.status, 200);
  const historyData = await historyRes.json();
  assert.equal(historyData.success, true);
  assert.ok(Array.isArray(historyData.history), 'History should be an array');
  assert.ok(historyData.history.length > 0, 'User should have recorded deposits and/or payouts');

  const sampleItem = historyData.history[0];
  assert.ok(sampleItem.id, 'History item must have an id');
  assert.ok(sampleItem.type === 'DEPOSIT' || sampleItem.type === 'PAYOUT', 'Type must be DEPOSIT or PAYOUT');
  assert.ok(sampleItem.amount > 0, 'Amount must be positive');
  assert.ok(sampleItem.status, 'Status must exist');
  assert.ok(sampleItem.date, 'Date must exist');
  assert.ok(sampleItem.description, 'Description must exist');

  // Test getUpcomingCycleDates(3) utility
  const fixedNow = new Date('2026-10-02T12:00:00Z'); // Friday afternoon
  const upcomingCycles = getUpcomingCycleDates(3, fixedNow);

  assert.equal(upcomingCycles.length, 3, 'Should generate exactly 3 upcoming cycle pairs');
  upcomingCycles.forEach((cycle, idx) => {
    assert.equal(cycle.cycleIndex, idx);
    assert.ok(cycle.thursdayDate instanceof Date);
    assert.ok(cycle.fridayDate instanceof Date);
    // Thursday is day 4 of week, Friday is day 5
    assert.equal(cycle.thursdayDate.getDay(), 4, 'Thursday date must fall on Thursday (day 4)');
    assert.equal(cycle.fridayDate.getDay(), 5, 'Friday date must fall on Friday (day 5)');
    assert.ok(cycle.thursdayIso);
    assert.ok(cycle.fridayIso);
    assert.ok(cycle.label);
  });

  const countdown = formatTimeRemaining(3600000 * 25);
  assert.ok(countdown.formatted.includes('d') || countdown.formatted.includes('h'), 'Countdown formatting should format hours/days');
});
