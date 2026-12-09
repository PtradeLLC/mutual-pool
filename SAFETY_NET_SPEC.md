# Direct Pay safety net: logic spec

Status: **built on branch `feat/safety-net-terms`, not yet deployed.** The
member-facing wording (Terms, Pod Agreement, FAQ, Lainie, calculator, fee
panel) and the logic below ship together.

Code:
- `src/server/safetyNet.ts`: fee accrual, coverage, payouts, ledger
- `src/server/directPayFees.ts`: Friday billing of all Direct Pay fees
- `src/server/podVacancy.ts`: filling a removed member's seat
- wired in `server.ts`

Tests: `tests/safety-net.test.ts`, `tests/pod-vacancy.test.ts` and `tests/direct-pay-flow.test.ts`.

Revised 2026-12-08: the 5% is now charged **weekly, after each payment**,
instead of up front (the up-front version was never deployed), and a removed
member's seat can be filled (section 10).

## 1. Decisions

| Topic | Decision |
|---|---|
| Name | **Safety-net fee** (5%) and **platform fee** (10%) |
| Safety-net fee | 5% of each payment a member makes, **charged weekly**, on the Friday fee bill right after that week's Thursday deadline: billed for a week the member was covered, **never in advance**, before and after their payout week alike |
| Platform fee | 10% of the recipient's payout, on the Friday fee bill after their payout week |
| Refunds | None needed: nothing is charged before a pod runs, and nothing is billed in advance. Fees already billed are non-refundable, even with no misses |
| The fund | **One safety net owned by MutualPool**, shared across all Direct Pay pods. Each pod is shown its own share (contributed / used) |
| Coverage | **Automatic and in full**: every missed payment is paid to the recipient, less the 10% platform fee |
| Recipient payout account | Stripe Connect, set up **only when a safety-net payment is due** |
| Member who missed | Owes the covered amount to MutualPool (not the recipient); restricted until repaid |
| Removed member's seat | Can be filled if the removed member **hadn't been paid out** (section 10). The creator decides: invite someone, list the pod publicly, or continue smaller. No decision in 48h: listed publicly |

## 2. Amounts

For a pod with weekly amount `D` and `N` members:

| Amount | Formula | Example: 6 members, $10 |
|---|---|---|
| Payments each member makes | `N - 1` | 5 |
| Weekly safety-net fee (per payment) | `round2(D * 5%)` | $0.50 |
| Each member's total over the pod | `round2(D * 5% * (N - 1))` | $2.50 |
| Full payout | `D * (N - 1)` | $50.00 |
| Platform fee on a payout | `round2(10% * confirmed member payments that week)` | $5.00 |
| Safety-net payment for one missed payment | `round2(D * 90%)` | $9.00 |
| What the member who missed owes MutualPool | `D` per missed payment | $10.00 |

The platform fee is charged only on payments members confirmed. The safety-net payment already has it taken out, so it is never charged twice.

## 3. Charging the safety-net fee

All Direct Pay fees are `DirectPayFee` records billed by the existing Friday `billingTick`. The same rules apply:
- 09:00 ET on Fridays;
- card amounts under $10 are bundled for up to 28 days;
- a failed charge is retried after 72h, and a second failure restricts the account;
- Pay now clears it.

New fee kind `SAFETY_NET`, accrued by `safetyNetTick` (every minute) for pods on the `SAFETY_NET` model:

1. **Weekly.** For every payment in the pod (`DirectPayment`, any week), the payer owes `round2(amount * 5%)`, billed after that week, not before.
   - id `fee_${paymentId}_SAFETY_NET`
   - accrued once the payment's deadline has passed, or it was marked paid, so it lands on the Friday bill right after the Thursday deadline (09:00 ET, about 9 hours later)
   - a member who misses the payment still owes it
   - the same every week, before and after the member's payout week. (A draft billed the 5% on all remaining payments in the payout week, in advance; dropped 2026-12-08, since a large pod would mean one large bill.)
2. **Cancelled payments.** A fee whose payment no longer exists (cancelled when a member was removed) is waived if it hasn't been billed yet. Payments still open aren't billed, so a cancelled one usually never had a fee.
3. **Ledger.** When a fee bill that includes `SAFETY_NET` fees succeeds, each fee adds a `FEE_IN` entry (ref = fee id). If the bill is returned later, an `ADJUSTMENT` takes it back out.
4. **Starting a pod** needs every member to have a fee card or bank (unchanged). Nothing is charged at create or join.

## 4. Charging the platform fee

- The existing Friday `billingTick`, failure handling (72h retry, then restricted) and card bundling.
- `PAYOUT` fees accrue as payments are confirmed.
- The `PAYMENT` kind (5% per confirmed payment) only applies to `PER_PAYMENT` pods (section 11).

## 5. Missed payment → safety-net payment

**Trigger.** `removeDirectPayDefaulter` fires 48h after the deadline. That is the point where the payment becomes missed.

**What it creates.** A `SafetyNetPayout` (`snpay_${paymentId}`):
- gross `D`
- platform fee `round2(D * 10%)`
- net = gross − fee
- status `AWAITING_ACCOUNT | PROCESSING | PAID | WITHHELD | NEEDS_REVIEW`

**Member who had already been paid.** Every later week, their payment is opened and covered as the week opens.

**Member who hadn't been paid.** Their other open payments are cancelled; their payout week drops out of the rotation. Their seat can be filled (section 10).

**Paying it.** Reuse the shift-pay pattern ([src/server/shiftPayouts.ts](src/server/shiftPayouts.ts), `transferToConnectedAccount`):
- **No ready payout account:** the payout waits in `AWAITING_ACCOUNT`. The recipient is told in the app and by email right away, then every 3 days, with no deadline. It pays automatically once the account is ready.
- **Unclear Stripe failure:** retry with the same idempotency key; after 24h move to `NEEDS_REVIEW`.
- **Clear refusal:** retry with a new key after an hour; after 3 refusals move to `NEEDS_REVIEW`.
- **Stripe balance too low** (`balance_insufficient`): admins are alerted (at most daily), and the payout retries hourly without counting toward the 3 refusals.

**Fraud.** An admin can set `WITHHELD` with a reason. A withheld payout is never sent, and the payer doesn't owe it.

**After coverage.** The payment shows "Covered by the safety net"; "I paid" and "Received" are no longer possible on it.

## 6. Recovery from the member who missed

- Each covered payment adds `D` to what they owe. The first missed week is already on their default; later covered weeks add to it.
- Their fee card or bank is charged automatically each time a payment of theirs is covered. They can also tap **Pay now** in "How you pay and get paid".
- Recovered money is a `RECOVERY` entry. Paying everything restores the account.

## 7. The safety-net ledger

- **No separate bank account.** Safety-net fees land in MutualPool's Stripe balance like any fee, and payouts are Connect transfers from that balance. The ledger is the record of what belongs to the safety net.
- **The money must stay in Stripe.** Payouts can only be sent from MutualPool's *available* Stripe balance, and Stripe's automatic payouts sweep that balance to the bank. So:
  1. Add the starting money in the Stripe Dashboard (Balances → Add funds).
  2. Turn on a **minimum balance** in Stripe's payout settings, so the safety net isn't paid out to the bank.
  3. Record it in Admin Ops ("Record money added"). This only updates the ledger; it moves no money.
- Entries:

  | Kind | Effect | When |
  |---|---|---|
  | `FEE_IN` | + | A safety-net fee was paid |
  | `PAYOUT` | − | Safety-net payment paid |
  | `RECOVERY` | + | Member who missed repaid |
  | `SEED` | + | Admin records MutualPool money added |
  | `ADJUSTMENT` | ± | Admin correction (with a reason), or a returned payment |

- **Balance** = the sum of all entries. **A pod's share** = the sum of its own entries.
- **Coverage never waits for the balance.** Admins are alerted when the balance is below the alert level (default: the largest active pod's worst case), daily, and at once when it goes negative.

## 8. Risk controls (already built)

- **Pot cap ladder** ([src/server/rotation.ts](src/server/rotation.ts)): $1,000 pots until a member's first clean completed pod, then $2,500, then $5,000, then no cap.
- **Early turns by trust:** in pots above $1,000, the first half of the rotation needs seasoned members. The creator always takes the last turn.
- **Replacements are paid near the end**, just before the creator (section 10), so they pay almost every remaining week before they receive anything. After their payout they owe one payment, to the creator; the safety net covers it if they skip it.

## 9. Screens

- **Create / join:** "5% safety-net fee on each payment, billed the Friday after you pay, with your other MutualPool fees". Nothing is charged at create or join.
- **Pod page:**
  - the pod's safety-net share and covered payments
  - the open-seat card (section 10)
  - the vacancy decision for the creator
- **Recipient:** banner when a safety-net payment is waiting, with the payout account setup link.
- **Member who missed:** "You owe MutualPool $X", with a Pay now button.
- **Admin:** balance, ledger, payouts by status, withhold or retry, owed list, record money added, low-balance alert setting.

## 10. Filling a removed member's seat

**When a seat opens.** A member of an `ACTIVE` safety-net pod is removed for a missed payment **before they were paid out**, and at least 2 weeks are left after the current one. A member removed after their payout leaves no seat: the safety net covers their later weeks (section 5).

**State.** `pod.directPayVacancies[]`:
- `id`, the removed member, `removedAt`, `removedInWeek`
- `firstShortWeek`: the first week whose recipient is one payment short
- `status`: `DECIDING | INVITE | PUBLIC | FILLED | CLOSED`
- `decideBy`: removal + 48h
- who decided and when
- who filled it, or why it closed (`NO_REPLACEMENT | TOO_LATE | POD_ENDED`)

**Who decides.** The creator, who is told first (app and email). The other members are told next that the creator is deciding. If the creator is no longer in the pod, any member can decide.

**Choices.**
- **Find a replacement** (`INVITE`): someone with the pod's invite code or an invitation can take the seat.
- **List publicly** (`PUBLIC`): any verified member can take the seat. The pod shows in Explore with an "Open seat" badge.
- **Continue smaller** (`CLOSED`, `NO_REPLACEMENT`).

A choice can be changed while the seat is open. **No decision by `decideBy`:** the seat is listed publicly automatically and the members are told. Once fewer than 2 weeks are left after the current one, an open seat closes (`TOO_LATE`).

**Joining an open seat** (`POST /api/pods/:id/direct-pay/seat`). The usual join checks apply:
- verified identity
- not restricted
- pot cap
- a fee card or bank
- at least one way to get paid (Cash App, Venmo, PayPal or Zelle)

The member signs the Pod Agreement in the same step. Then:
- **The creator stays last.** If the creator is still in the pod and hasn't been paid, the newcomer takes the creator's week (`totalCycles`) and the creator moves back one week (`totalCycles + 1`). If the creator has left, the newcomer takes the last week (`totalCycles + 1`). The creator is told their new week.
- **Catch-up:** for every week from `firstShortWeek` to the current week, they pay that week's recipient `D` (the payment the removed member would have made). These are due at least 72 hours after joining, or at the current week's deadline if that's later. A missed catch-up follows the normal missed-payment rules.
- From then on they pay every week like any member, with the 5% weekly safety-net fee.
- The recipients owed a catch-up, the creator and the pod are told.

**Why it balances.** Every original member again pays and receives one payment per other member. The newcomer receives a full payout after paying fewer weeks; the difference is what the removed member paid before defaulting, which they lose (decision d).

## 11. Existing pods and switching over

- `pod.directPayFeeModel: 'PER_PAYMENT' | 'SAFETY_NET'`.
- **Pods already `ACTIVE` at deploy** keep `PER_PAYMENT`: the old 5% per confirmed payment, and no safety net and no seat filling. The Terms say the terms in force when you joined a pod apply to that pod.
- **Pods still `FORMING` at deploy, and new pods:** `SAFETY_NET`. Members of forming pods are told once.
- **Version bumps**, so everyone re-accepts:
  - `TERMS_VERSION` in [src/lib/legal.ts](src/lib/legal.ts)
  - `DIRECT_PAY_AGREEMENT_VERSION` (two copies: `src/server/directPay.ts` and `src/components/PodAgreementModal.tsx`)

## 12. Decisions (settled 2026-12-08)

**a. Charge the member who missed automatically: yes.** Their fee card or bank is charged for what they owe each time a payment of theirs is covered. If it fails they're told, stay restricted, and can tap Pay now.

**b. Starting money: about $1,000** (one worst-case default of the largest pot new members can join). Put into MutualPool's Stripe balance (Stripe → Balances → Add funds, kept there with a Stripe minimum balance), then recorded in Admin Ops → Safety net ("Record money added"). See section 7.

**c. Recipient never sets up a payout account: no deadline.** Reminders every 3 days (app and email); the payout stays in Admin Ops until it's paid.

**d. Member removed before being paid:** they lose the payments they already made. Their seat can be filled (section 10); otherwise the pod continues one member smaller.

**e. Weekly instead of up front** (revised 2026-12-08): each payment's 5% is billed the Friday after it, so members are billed for a week they were covered and larger pods never mean a large bill. Billing the remaining weeks in advance after a payout was considered and dropped.

**f. Seat filling** (2026-12-08): only for members removed before their payout. The creator decides first; undecided after 48h means a public listing. Replacements are paid just before the creator, who keeps the last payout week (decided 2026-12-08, over putting the newcomer last).

**g. Lawyer review:** the up-front version was verbally approved on 2026-12-08. **The weekly version and seat filling need review again.**

## 13. Host Reward (3%)

Added 2026-12-09. Code: `src/server/hostRewards.ts`; tests: `tests/host-rewards.test.ts`.

- **What:** 3% of each payment a recipient confirms goes to the pod's creator (the host), out of the 10% platform fee. The recipient still pays 10%; MutualPool keeps 7%. Example, 10 members at $100: each $900 payout carries a $90 platform fee, so the host gets $27; over the pod, 9 × $27 = $243.
- **Earned** when the recipient's platform fee (a `PAYOUT` fee) is actually paid: the `onPayoutFeesPaid` hook in `directPayFees.ts`. One `HostReward` per fee (`hr_${feeId}_${n}`).
- **Not earned:**
  - on the host's own payout week;
  - on payments the safety net covered (no platform fee is collected on them);
  - in MutualPool-hosted pods;
  - after the host left or was removed;
  - while the host's account is restricted, on hold or behind on fees (the reward is recorded as `VOID` with a reason).
- **Reversed:** if the fee charge is returned, an unpaid reward is voided; a paid one becomes a `CLAWBACK` that is netted against the next payment.
- **Paid:**
  - monthly (rewards earned in an earlier month, ET), and at once when the pod ends;
  - one Stripe Connect transfer per host (`HostRewardPayout`), with the same idempotency, retry, review and low-Stripe-balance rules as safety-net payouts;
  - no payout account yet: they're asked to set one up, reminded every 3 days, with no deadline.
- **Creator pools:** a creator-pool pod's host is the creator (`pod.creatorId`), who holds no slot. These pods still run on the older wallet system, so the reward applies once they move to Direct Pay.
- **Screens:**
  - "How you pay and get paid": earned, on its way and paid, plus the payout-account prompt;
  - the pod page: who hosts the pod, and what it has earned for the host;
  - Admin Ops: Host Rewards totals, retry or mark paid.
- **Before real money moves:** tax reporting. Rewards are taxable income; hosts paid $600+ a year need a 1099. Turn on Stripe Connect tax reporting, or collect W-9s as creator pools do. The lawyer and accountant should review.
