# Tracking-only mode ("Direct Pay"): plan

Status, 2026-12-04: phases 1–6 (section 6) are built behind `DIRECT_PAY_ENABLED=true` (off by default). Fees (phase 5) are in `src/server/directPayFees.ts`; `DIRECT_PAY_FEES=off` turns them off for a fee-free beta. Not built: screenshot proof uploads, reminder Web Push/SMS, and other countries. Before real members: **Lawyer** review (section 8), live Stripe keys, and testing the pay links on real iOS and Android phones. Items marked **Decision** need the founder; items marked **Lawyer** need counsel before launch.

How fees work as built (section 4): each fee is owed only once a payment is CONFIRMED (5% to the payer, 10% to the recipient). Fees are billed together every Friday at 9am Eastern for the payments confirmed before then, to a card or bank the member adds through Stripe Checkout (setup mode) before their pod can start. Cards are bundled until $10 (`DIRECT_PAY_CARD_BUNDLE_MIN_USD`) or 28 days. A failed charge is retried once after 72 hours; if that fails too the account is restricted (no creating, joining or starting pods) until the member pays with "Pay now". Admin Ops shows totals, overdue members and any charge Stripe didn't confirm.

## 1. The model in one paragraph

MutualPool never holds, moves or touches member money. Each week, every member pays that week's recipient directly with a payment app they already use (Cash App, Venmo, PayPal, Zelle; later Monzo, Revolut or a Nigerian bank transfer). MutualPool runs everything around the money: the rotation, the schedule, one-tap payment links with the amount filled in, reminders, two-sided confirmation, the pod's payment record, each member's reliability history, and the consequences of missing a payment. MutualPool earns its own service fee, charged by Stripe, which is MutualPool's own revenue and never member money.

Why this works now: with no money passing through MutualPool, there is no money-transmission question for MutualPool, no banking partner to wait for, and no capital requirement (see the Astra and Increase replies). **Lawyer:** confirm this before launch.

## 2. A week in a Direct Pay pod

Example: a 10-member pod at $20 a week. This week's recipient is Ana. The other 9 members each pay her $20, and Ana receives $180. As in today's bank pods, the recipient doesn't pay in her own week ([src/server/bankPods.ts](src/server/bankPods.ts)), so it evens out over the cycle.

| When | Payer (Ben) sees | Recipient (Ana) sees |
|---|---|---|
| **Fri evening** (week opens, after last week closes) | "Week 3: pay Ana $20 by Thursday" card, with buttons for the apps Ana accepts | "Your payout week. 0 of 9 payments so far" |
| **Ben taps "Pay with Cash App"** | Cash App opens with Ana's $cashtag, $20 and the note `MutualPool · Sunset Pod · Wk 3 · MP-7F3K` filled in | — |
| **Ben returns to MutualPool** | "Did you send it?" → **Yes, I paid** (optionally add a screenshot or the app's transaction ID). Status: *Sent, waiting for Ana* | Ben's row changes to **Sent** with a "Confirm" button. Pod chat: "Ben sent his week 3 payment to Ana" |
| **Ana checks her Cash App** | — | Taps **Received** (or **Not received**). Ben's row turns green. Progress: 1 of 9, $20 of $180 |
| **Wed** | Reminder if not yet paid: "Due tomorrow: $20 to Ana" | Can tap **Remind** on anyone who hasn't paid (friendly, rate-limited) |
| **Thu 11:59 pm (pod time zone)** | Deadline. Unpaid → **Late**; the pod is told, as today's default controls already do | Sees who's late |
| **Fri** | Week closes. Paid and confirmed → on-time payment added to Ben's record | "You received $180 from 9 members." Celebration screen |

### Payment states

```
DUE ──payer taps "I paid"──▶ SENT ──recipient "Received"──▶ CONFIRMED
 │                            │
 │                            ├─recipient "Not received"──▶ DISPUTED ──▶ RESOLVED (paid / not paid)
 │                            └─no answer by week close ──▶ UNCONFIRMED (stays open; never auto-confirmed)
 └─deadline passes─▶ LATE ──paid later──▶ SENT … (late payment recorded)
                      └─grace ends──▶ MISSED (default; existing default controls take over)
```

Rules (decided 2026-12-03):
- **Only the recipient's "Received" confirms a payment.** Nothing is ever auto-confirmed, however long the recipient takes.
- **Opening a payment app is not proof of payment.** Tapping a pay button only logs "opened Cash App". The payer must come back and tap "Yes, I paid" as a separate step, and that only moves the payment to SENT.
- **A SENT payment that's still unconfirmed at week close becomes UNCONFIRMED, not MISSED.** The payer acted in good faith, so no default is recorded against them. The recipient keeps getting reminders. After 48 hours the payment goes to the admin review queue, where the payer can add a transaction ID or screenshot and an admin decides.
- **On-time credit** for the payer's reliability record is given only once the payment is CONFIRMED (or RESOLVED as paid).

## 3. Making it feel native to MutualPool

The goal: members should feel MutualPool is doing the work, with the payment app as a single tap in the middle.

1. **"How you get paid" in the profile.** Members add one or more payout methods at sign-up or before their payout week:
   - US: Cash App ($cashtag), Venmo (@username), PayPal (paypal.me name), Zelle (email or phone).
   - Later: UK Monzo.me / Revolut, Nigeria bank account name + number + bank (or Opay/PalmPay).
   - Formats are checked when entered. The recipient confirms that the handle shows their own name, so payers don't send money to a stranger.
   - Privacy: a member's handles are shown only to their own pod's members, and only during that member's payout week.
2. **One-tap pay buttons with everything filled in.** These are deep links, to be tested on iOS and Android before launch:
   - Cash App `https://cash.app/$tag/20`
   - Venmo `https://venmo.com/<user>?txn=pay&amount=20&note=…`
   - PayPal `https://paypal.me/<user>/20USD`
   - Monzo `https://monzo.me/<user>/20?d=…`
   - Zelle has no public deep link: show Ana's Zelle email or phone with a **Copy** button and "Open your bank app".
3. **A reference code in every payment note** (`MP-7F3K`). Recipients can match payments in their app at a glance, and it helps settle disputes.
4. **The recipient's checklist is the centrepiece**, and is also shown (read-only) to every member, so the whole pod sees the week's obligations and builds a shared record over time. It shows a progress ring ("7 of 9, $140 of $180"), each payer's state, one-tap **Received**, and a celebration when the pot is complete. Reuse the look of `PodMilestoneProgress`.
5. **Pod chat narrates the week.** System messages appear in the existing pod thread (`postPodMessage`, [src/server/chatManager.ts](src/server/chatManager.ts)): "Ben paid Ana ✓", "All 9 payments in for week 3 🎉", "Cara is late for week 3". Pods police themselves best when everyone can see.
6. **Reminders on a rhythm** (in-app and email; Web Push and SMS later): "week open" (Fri), "due tomorrow" (Wed), "due today" (Thu morning), "late" (Fri). The `DEPOSIT_REMINDER` notification type already exists but is never sent.
7. **A reliability record members are proud of.** "Paid on time 24 of 24 weeks" and "Completed 3 pods" appear on the member's card in pods and invites. This becomes the real enforcement and MutualPool's moat: a payment history that only exists here.
8. **Language that never implies MutualPool holds money.** No "balance", "wallet", "Treasury", "Add funds" or "Withdraw" in Direct Pay. Use "Your payment", "Paid", "Received" and "Your payout week". The dashboard shows totals saved and received as a *record*, not a balance.
9. **Any currency.** MutualPool doesn't move the money, so a pod can be in USD, GBP, EUR or NGN with that country's apps. Pods need a `currency` field (today everything is USD). Launch US-only; add countries one at a time. **Lawyer:** check each country.

## 4. Fees: keep today's rates

Decided 2026-12-03: **no membership or per-pod fee.** New members are already cautious, and "you get back what you put in, minus our fee" is the easiest promise to trust. So the fee rates stay as they are in the code (`FEES` in [src/lib/legal.ts](src/lib/legal.ts), [src/lib/contributionFees.ts](src/lib/contributionFees.ts)). Only how they're collected changes: MutualPool charges them separately through Stripe, as its own revenue, because the contributions never pass through MutualPool.

**Same rates, same payer, at the same moment as today:**

| Fee | Today (money passes through) | Direct Pay | Example, $20 pod, 10 members |
|---|---|---|---|
| 5% reserve fee | Added to each weekly debit | Charged to each payer when they mark a payment SENT (or at Thursday's deadline) | $1.00 per payer per week |
| 10% platform fee | Taken off what the recipient receives | Charged to the recipient at week close, on the confirmed payments only | $18.00 on a $180 payout |

Over a full cycle each member pays exactly what they pay today. For example, a member pays 9 × $1 in reserve fees plus $18 in platform fee in their payout week = $27, the same $27 as the current model.

**How to charge them cheaply:**
- **Stripe ACH bank debit (preferred).** A one-time bank authorization at sign-up (the debit-mandate flow in `StripeBankModal` exists). Stripe charges 0.8% (capped at $5) for ACH, so about a cent on a $1 fee.
- **Card as a fallback.** Card fees (2.9% + 30¢) would eat about a third of a $1 charge, so for card payers, bundle the weekly 5% fees into one charge a month.
- Failed fee charges are handled like a late payment: the member is told, retried once, then the account is restricted until it's paid.

**The 5% reserve fee needs a purpose.** Today it funds a reserve that covers missed payments. In Direct Pay there are two options:
- **(a) Keep "Pod Protection".** If a member misses, MutualPool pays the recipient the missed amount from its own funds, using MutualPool's own business Cash App or PayPal. This is a strong selling point for cautious members. **Lawyer:** a promise funded by members' fees could be treated as insurance or a guarantee.
- **(b) If the lawyer says no,** relabel the 5% as part of the service fee, and say plainly that missed payments aren't covered.

Also:
- **The 3% host reward** (part of the 10%, for the last-slot holder) becomes a fee credit, since MutualPool no longer pays money to members.
- **MutualPool must never charge a member's card or bank to pay another member.** That would be moving member money again. Stripe only ever collects MutualPool's own fees.

## 5. Missed payments without a reserve

This is the biggest change. Unless the lawyer clears "Pod Protection" (section 4, option a), MutualPool doesn't guarantee the pot: if a member doesn't pay, the recipient receives less. Even with Pod Protection, prevention matters most:

1. **Launch with invite-only "Trusted Circle" pods.** Members invite people they know (`TrustedCircleInviter` exists). Open matchmaking with strangers comes later, once members have reliability records.
2. **Keep the pot-size cap ladder and the trust-ordered rotation** ([src/server/rotation.ts](src/server/rotation.ts)): new members can only join small pots, and the first half of the rotation goes to the most trusted members. The "has an authorized bank debit" trust signal (`NEW_WITH_MANDATE`) has no meaning in Direct Pay; replace it with "identity verified" (`KycVerificationModal` exists).
3. **Keep the default controls** ([src/server/defaultControls.ts](src/server/defaultControls.ts)): the pod is told immediately, there's a grace period, then the member is removed and their account restricted until they pay, and a second default triggers a pause/cover vote. Drop the step that starts ACH collection. Raise the grace period from 24 to 48 hours (`DEFAULT_REMOVAL_GRACE_HOURS=48`), since app payments are manual.
4. **Repayment path:** a member in default pays the person they owe through the same pay buttons. The recipient confirms, the default is settled, and the account is restored (`applyDefaultRecovery` / `maybeRestoreAccount` already exist).
5. **Swaps stay; hardship advances pause.** Swapping payout weeks is only reordering, so it stays. MutualPool-funded hardship advances stop: they would mean MutualPool paying members.
6. **Honest copy at sign-up and in the pod agreement:** "MutualPool doesn't hold your money. Members pay each other directly. We organise, remind, record and enforce the pod's rules." Add "and don't guarantee payments" unless Pod Protection is approved.

## 6. What changes in the code

All of this sits behind a new rail value, so the ledger and bank-rail code stays untouched and parked.

### Phase 1: the switch
- Add `paymentRail: 'DIRECT'` (`src/types.ts:337`) and an env setting so new pods default to DIRECT in production.
- In DIRECT mode:
  - Skip the deposit charges at create and join (`server.ts:3754-3796`, `:4137-4148`).
  - Skip the Thursday and Friday money sweeps for DIRECT pods.
  - Hide Treasury, Add Funds, Withdraw, custody and bank-setup screens.
- Park the Astra rail (provider ruled out).

### Phase 2: payout methods
- Add `payoutMethods` to the user profile, with format validation and the name-confirmation step.
- Reveal a member's methods only to their own pod, only during that member's payout week.

### Phase 3: weekly payment records
- New persisted collection `directPayments`, one record per payer, per pod, per week. Fields: `podId`, `cycleWeek`, `payerId`, `recipientId`, `amount`, `currency`, `reference`, `status`, `method`, `sentAt`, `confirmedAt`, `proofImageId?`, `dispute?`.
- Routes: `mark-sent`, `confirm`, `not-received`, `nudge`, plus admin dispute resolution.
- Scheduler (reuse [src/server/sweepSchedule.ts](src/server/sweepSchedule.ts)):
  - Friday: close the week, and record late and missed payments through the existing `recordDepositDefault`.
  - Friday: open the next week and create its records.
  - Reminders Wed, Thu and Fri.
  - The 48-hour auto-confirm.
- Optional screenshot proof: reuse the avatar upload path (`server.ts:2877`, sharp, 5 MB cap). Delete screenshots 90 days after the pod ends. Don't send them to an AI model at launch, for privacy.

### Phase 4: the experience
- Components: the pay card, the recipient checklist, the pod-chat system messages, reminder emails (`mailer.ts`), and reliability badges on member cards.
- Rewrite `UpcomingPayments` and `PlatformScheduleBanner` for "due Thursday" instead of "debit Thursday".

### Phase 5: fees
- Card on file and the Stripe charge for the chosen fee model.
- Update `FEES` and the Terms copy (`src/lib/legal.ts`).

### Phase 6: copy, terms and tests
- Pod agreement, Terms, FAQ and landing page for "members pay each other directly".
- Tests:
  - The state machine.
  - Auto-confirm.
  - Defaults and recovery.
  - Privacy of payout methods.
  - No money routes reachable for DIRECT pods.

## 7. Decisions

Made 2026-12-03:
1. **Fees:** keep the current 5% reserve fee and 10% platform fee; no membership or per-pod fee (section 4).
2. **Invite-only** pods at launch.
3. **Payment apps:** Cash App, Venmo, PayPal and Zelle.
4. **No auto-confirm.** Only the recipient's "Received" confirms a payment, and opening a payment app is not proof of payment (section 2).
5. **Payment week:** opens Friday, due Thursday.
6. **Grace period:** 48 hours, set by `DEFAULT_REMOVAL_GRACE_HOURS` so it can be changed to 24.
7. **US-only** at launch.

8. **Fee timing** (2026-12-04): fees are owed when a payment is confirmed and charged on Fridays, so nobody pays a fee on a payment that didn't happen.

Still open:
- **The 5% fee:** Pod Protection (a) or relabel (b), after the lawyer's answer (section 4). Built as (b) for now: the copy calls it a 5% fee on each payment and says plainly that MutualPool doesn't cover missed payments.
- **The 3% host reward:** not offered in Direct Pay pods for now. Option: turn it into a fee credit for the pod's host.

## 8. Questions for the lawyer

1. Confirm MutualPool isn't a money transmitter when members pay each other directly and MutualPool only organises, records and charges its own fee.
2. MutualPool keeps charging a 5% fee on each payment and a 10% fee on each payout, collected separately by Stripe. Is that fine when the contributions themselves never pass through MutualPool? Can the 5% fund "Pod Protection" (MutualPool paying a recipient from its own funds when a member misses), or would that be insurance or a guarantee?
3. Can MutualPool restrict accounts and publish reliability records (e.g. "missed 1 payment") to pod members? Are there credit-reporting (FCRA) or defamation concerns?
4. Do the pod agreement and Terms properly state that MutualPool doesn't hold or guarantee money?
5. Do Cash App's, Venmo's or PayPal's terms allow recurring personal payments organised by a third-party app? (Members use their personal accounts to pay friends, and MutualPool isn't a party.)
6. Are there state rules on ROSCAs or "lottery-like" rotations to watch?
7. Before adding the UK or Nigeria: is a tracking-only model regulated there?
