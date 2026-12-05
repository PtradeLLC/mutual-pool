# MutualPool launch checklist

Last reviewed: 2026-12-01, from the code on `main` (commit db68132), the production setup on Fly, and the live site. Section 3 updated 2026-12-02.

How to read it:
- **[ ]** still to do. **[x]** done. **(decide)** needs a decision from Chris before it can be built.
- Nothing here has been tried with real members or real money. The automated tests (294) use simulated members and fake payment providers.
- The **money model** decision (section 1) changes a large part of everything else. Many features were built on the old "balance held in MutualPool's Stripe account" model.

---

## 1. Decisions that unblock everything else

- [ ] **(decide) Money model.** Today's model (members top up a balance held in MutualPool's Stripe account) must not go live with real money. Options:
  - **Astra**: a licensed partner moves money between members' banks. Waiting on Astra's written approval and answers (bank linking, member-to-member transfers, fees, reserve, FBO account).
  - **Tracking only**: members pay each other directly (Cash App, Venmo, Zelle); MutualPool runs the schedule and charges its own service fee through Stripe.
- [ ] **(decide) Pilot or public.** A small invite-only pilot first is strongly recommended (see section 6).
- [ ] **(decide) Which features launch.** Creator pools still depend on the money model; Gear Studio needs Fourthwall credentials and setup (section 3).
- [x] **(decided 2026-12-02) Who pays brand-campaign shift pay:** MutualPool pays couriers automatically by Stripe transfer, funded by advertiser invoices, up to the funding an admin records per campaign.
- [ ] **(decide) Creator pools at launch?** The spec plans a 1–2 creator pilot. It depends on the money model too (creator payouts, buffer cover).

## 2. Money and legal (blockers)

- [ ] **Fintech lawyer review** of the chosen money model, before any live payment keys go in.
- [ ] **Build the chosen money model** and switch the features that depend on it. Today these all assume the Stripe balance:
  - top-ups;
  - withdrawals;
  - the bank-debit authorization;
  - weekly debits and payouts;
  - the welcome match;
  - the pod buffer and reserve cover;
  - hardship advances;
  - debt collection after a default;
  - creator payouts.
- [ ] **Identity verification for the chosen model.** In production it currently runs through Stripe's onboarding. With Astra, Astra may do it; with tracking only, decide whether you need it at all.
- [ ] **Live-key safeguard** (optional, small): refuse member top-ups if a live Stripe key is ever set while the old model is still in the code.
- [ ] **Rewrite the Terms of Service** (live version 2026-10-21) for the chosen model. Today they:
  - describe the "Treasury balance held in MutualPool's account with Stripe";
  - say identity is verified through Stripe;
  - describe the 5% as a refundable pod buffer, but the bank-payments design makes it a non-refundable reserve fee;
  - limit eligibility to delivery and rideshare workers, which conflicts with the "Non-essential/Other" option at sign-up;
  - don't cover creators or creator pools;
  - don't describe how a member disputes a debit they didn't authorize (bank-debit rules, Reg E).
- [ ] **Rewrite the Pod Agreement** (`src/components/PodAgreementModal.tsx`). It contradicts the Terms and the code:
  - It says "There are no fees". The Terms have a 10% payout fee and a 5% buffer.
  - It says the payout order is a random shuffle. The code ranks early slots by track record, and the creator takes the last slot.
  - It says a member is "automatically removed" once the welcome match covers them. The Terms describe a grace period and a bank debit.
  - The version each member signed isn't stored, only written into the audit log text.
- [ ] **Rewrite the Privacy Policy** (live version 2026-11-09). It:
  - says money and identity are handled by Stripe;
  - says the database is Google Firebase (it's Postgres on Fly);
  - says "we never see your government ID", but creator tax forms collect an SSN or EIN;
  - mentions push notifications, which don't exist;
  - doesn't name several services: Resend (email), Fly.io, Runway, Instagram/TikTok/Google sign-in for creators, the chosen payment provider, ui-avatars and Unsplash images, Google Fonts.
- [ ] **Creator terms.** Today they're 5 short bullets. The spec requires legal review of the creator terms and disclosures.
- [ ] **Eligibility checks.** The Terms require 18+ and US residence. Nothing checks age (it relies on the identity provider). The US-only check exists only for creator pools. There's no list of states you won't serve; ask the lawyer whether you need one.
- [ ] **Governing law.** It's Delaware, marked "Confirm with counsel" in `src/lib/legal.ts`.
- [ ] **Tax forms.** Creator W-9s and a 1099-NEC export exist. Host rewards have none. Shift pay goes through Stripe Connect, so turn on Stripe's 1099 tax reporting for connected accounts (Stripe dashboard → Connect → Tax reporting) or collect W-9s. Ask the lawyer or an accountant what applies.
- [ ] **Shift pay in the Terms.** Section 9 should say pay goes to the courier's bank through Stripe, one paid shift per campaign per day, and only while the campaign is funded.

## 3. Features that don't finish in production

- [x] **Brand-campaign shift pay** (built 2026-12-02, `src/server/shiftPayouts.ts`). Verified shifts are paid by Stripe transfer to the courier's own Stripe account, straight to their bank; nothing goes into a MutualPool balance.
  - Couriers need Stripe identity and bank setup before starting a shift. One paid shift per campaign per day.
  - An admin records each campaign's funding (Admin → Shift pay) once the advertiser has paid. Shifts stop when the funding is used up.
  - Unclear Stripe responses retry safely with the same idempotency key; anything still unclear after 20 hours, or refused 8 times, goes to the admin queue.
  - [ ] **Before real couriers:** keep enough money in the Stripe balance to cover funded campaigns, and turn on Stripe 1099 reporting (section 2).
- [x] **Premium perks** (2026-12-02, `src/server/premium.ts`): unlock with 4 on-time weekly deposits in a row in an active pod; locked while behind or on a hardship hold. The Perks page shows progress.
- [ ] **Gear Studio (Fourthwall).** Rewritten 2026-12-02 for Fourthwall's Open API (`src/server/fourthwallClient.ts`, `gearFulfillment.ts`, `gearArtwork.ts`). Approving a design renders its artwork and creates a hidden Fourthwall product (free); an admin then enters sizes and a shipping address, checks Fourthwall's price and places the order, which Fourthwall charges to the shop. Orders can't be placed twice (the design id is the order id).
  - [x] **Real API test (2026-12-02):** credentials work; a hidden test product ("MutualPool TEST" hoodie) was created with correct artwork and mockups; Fourthwall priced 2 hoodies shipped at $89.97 and refused only because the shop has no payment method.
  - Through the API, Fourthwall can't make a delivery bag (no backpack supports it) or hi-vis colors on these products; the windbreaker is embroidery-only (no QR code). The studio offers sponsors only gear and colors that have been set up.
  - Suggested products: hoodie = Cotton Heritage Unisex Premium Hoodie (DTF), polo = SOL'S Premium Pique Polo (DTF), cap = Otto Cap Mid-Profile (DTF).
  - [ ] Set `FOURTHWALL_API_USERNAME`, `FOURTHWALL_API_PASSWORD` and `FOURTHWALL_WEBHOOK_SECRET` as Fly secrets. Remove the unused `FOURTHWALL_API_URL` and `FOURTHWALL_SHOP_ID`.
  - [ ] Add a payment method in Fourthwall (orders are refused without one).
  - [ ] In Admin → Fourthwall setup, choose the Fourthwall product for each gear item and check its print areas and colors.
  - [ ] First real test: approve one design and check the product and mockups in Fourthwall before ordering anything.
  - [x] Deploy the new Dockerfile (it installs a font; without it the artwork text is blank). Deployed 2026-12-02.
  - [ ] Deploy the follow-up fixes from the real test (sleeve text, duplicate print areas, embroidered QR check, studio availability).
- [x] **Profile photos** (2026-12-02): uploaded to the server, resized to 256px WebP, stored in Postgres and served from `/api/avatars/…`.
- [x] **Phone invites** (2026-12-02): a "Text invite" button opens the member's own messages app with the invite filled in. MutualPool sends no texts.
- [ ] **Bank payments with Astra** (if chosen): MutualPool's fees aren't collected yet, reserve cover isn't available, and the hardship fund and welcome match are paused for bank-paid pods.

## 4. Data and operations

- [ ] **Move to Managed Postgres** (`DEPLOY.md` already lists it). Today it's Fly's unmanaged single-node Postgres with 5 days of daily snapshots.
- [ ] **Do a backup restore drill** once, and write down the steps. There's no backup or restore script.
- [ ] **Alert when saving to the database fails.** The health check turns "degraded", but no alert is sent.
- [ ] **External uptime monitor** (e.g. a free uptime checker on `/api/health`). Today only Fly's own health check exists.
- [ ] **Account deletion and data export.** The Privacy Policy promises them, but there's no tooling to do either; today it's "email support".
- [ ] **Remove leftover Column setup.** Delete the `CUSTODY_PROVIDER` and `COLUMN_WEBHOOK_SECRET` secrets on Fly, and update `DEPLOY.md`, which still calls Column the custodian.
- [ ] **Update the site description.** The meta description still says "payments processed by Stripe".
- [ ] **Single server machine.** Fine for launch size, but it's a single point of failure. A restart takes the app down for about a minute.

## 5. Security fixes (small)

- [ ] **Creator-pool join skips two checks.** `POST /api/c/:handle/join` isn't covered by the Terms-accepted check or the money rate limit.
- [ ] **Unlimited anonymous telemetry.** `/api/telemetry` accepts anonymous posts with no rate limit, which could fill memory and the database.
- [ ] **Some routes skip the general rate limit:** `/api/creator*`, `/api/c/*`, `/api/payments/*`, `/api/hero`, `/api/financial-profile`, `/api/savings-range(s)`, `/api/partners`.
- [ ] **Four cron routes compare the secret with plain `===`.** Switch them to the timing-safe check used elsewhere.
- [ ] **Add a Content-Security-Policy** and turn off the `X-Powered-By` header.
- [ ] **Keep the Firebase admin key file out of Docker builds.** Add `*firebase-adminsdk*.json` to `.dockerignore`; today the file is uploaded to Fly's builder, though it doesn't reach the final image.
- [x] Demo logins and demo headers can't be used in production. The server refuses to start in production with demo mode on, and admin rights come only from Firebase.
- [x] All webhooks check signatures (Stripe, Astra, Fourthwall).

## 6. Testing before people use it

- [ ] **Walk through every screen on the live site** with test accounts, using the feature table below.
- [ ] **End-to-end test of the chosen money model** in the provider's sandbox: join, weekly debit, payout, missed payment, refund.
- [ ] **Invite-only pilot.** A few real circles with people you know, for at least one full rotation, before the public launch.
- [ ] **Native-speaker review** of the Spanish and French text (already in `DEPLOY.md` for the ad narration; the app text needs it too).
- [ ] **Remove or fix the stale test** `tests/pod-route.test.ts`. It isn't run, and it imports something that no longer exists.

## 7. Feature status

"Ready" means: built, works in production with the services that are set up, and covered by automated tests. It does **not** mean tested by real members.

| Feature | Status | Notes |
|---|---|---|
| Sign-up, sign-in (email, Google, phone) | Ready | Firebase |
| Profile, Terms acceptance | Ready | |
| Pods: create, join, invite, lock, swaps, votes, renewal | Ready, but depends on money model | Create/join requires identity check plus bank authorization |
| Weekly cycle, rotation, payouts | Rules ready; money depends on model | Runs every minute on the server |
| Top-ups and withdrawals | Old model; must change | Section 2 |
| Identity verification | Works via Stripe; depends on model | |
| Hardship requests and fund | Ready on old model; paused on Astra | |
| Welcome match, pod buffer, reserve cover | Old model; must change | |
| Perks (standard) | Ready | Empty in production until partners add perks |
| Perks (premium) | Ready | 4 on-time deposits in a row |
| Brand campaigns and shifts | Ready (test keys) | Paid by Stripe transfer up to recorded funding |
| Gear Studio (Fourthwall) | **Needs setup** | Rebuilt for the Open API; credentials, payment method and product setup needed |
| Creator pools | Built; depends on model and legal | Instagram, TikTok, Google keys and tax-ID key are set |
| Hero campaigns (AI landing images) | Ready | Gemini, Groq, Runway keys set |
| AI assistant "Lainie" | Ready | Falls back to built-in answers without AI keys |
| Chat | Works; only security checks tested | |
| Email notifications | Ready | Resend key set |
| In-app notifications | Ready | |
| SMS and push notifications | **Not built** | Phone invites go from the member's own phone; Privacy Policy mentions push |
| Support form, FAQ | Ready | Goes to support@themutualpool.com |
| Admin console | Ready | |
| App health and alerts | Ready | Alert webhook set |
| Financial awareness, savings ranges | Ready | |
| Legal pages | Live but **out of date** | Section 2 |
| Spanish and French | Built | Needs native review |
| Other countries | Blocked in production | US only |
