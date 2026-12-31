# Partner Pools: Product and Engineering Spec

Status: built December 31, 2026 and controlled by `PARTNER_POOLS_ENABLED` (default off; it also needs `DIRECT_PAY_ENABLED=true`). The owner reported a lawyer's approval on December 31, 2026 and asked for it to be switched on.

An organization (an employer, a church, a union) offers MutualPool pods to its own people. Partner Pools reuse the Creator Pools engine (`CREATOR_POOLS_SPEC.md`) and follow the live Direct Pay pod rules. This file covers what is different.

## Rules

| Topic | Rule |
|---|---|
| **Who can host** | An organization an admin approves from its pilot request (Admin Ops, Partner pilot requests). Approving opens nothing and emails nobody. |
| **Who opens a pool** | An admin, one open pool per partner at a time. They set the pod size, weekly payment, most people and sign-up days. |
| **Who can join** | People with the private link's code, or a verified email at one of the partner's work domains. Public domains such as gmail.com can't be used. Then the same steps as any Direct Pay pod: US, identity, a way to be paid, a card or bank for fees, a signed agreement (`partner-pool-2026-12`). |
| **Pod size** | 5 to 50, set for each pool (default 20). Ordinary pods and Creator Pools stay at 20 or fewer. |
| **Filling and starting** | A new pod is created when one fills. **All of a pool's pods start together** when sign-up closes: on its date (default 14 days, at most 56), when the member limit is reached, or when an admin starts it early. Anyone who no longer meets the joining requirements is released first. |
| **Uneven groups** | At the start, people are split evenly over as few pods as possible: 45 people in pods of 20 become 15, 15 and 15. A pod that started as soon as it filled could not be evened out later, which is why they wait. |
| **Pot limit** | The live limit applies: a member with no completed pod can join a pot of up to $1,000 (size × weekly payment). That is $50 a week with 20 members, and $20 a week with 50. |
| **Pilot limit** | 100 people in a pool (`PARTNER_MEMBER_CAP`). |
| **What the partner sees** | Totals on `/p/<handle>`, for the account whose verified email is the contact's: people joined, pods running, pods finished. Never who joined, who is behind or when anyone is paid. The contact can't take a seat, because pod members see each other's payment status. Other coworkers in a pod do see it, managers included; the agreement says so. |
| **Host reward** | None. The full 10% platform fee stays with MutualPool. |
| **Missed payments** | The live rules: 48 hours, then removal, and the safety net pays. The seat isn't refilled, because sign-up has closed; the pod continues with one member fewer. |
| **Suspending a partner** | Its page closes and people waiting for a pod are released. Running pods carry on. |

While the switch is off, opening a pool, taking a seat and starting pods are refused, and the page says "coming soon". Admins can still approve partners.

## What 50 members changes

| | 20 members at $50 | 50 members at $20 | 50 members at $50 |
|---|---|---|---|
| Payout before fees | $950 | $980 | $2,450 |
| Length | 20 weeks | 50 weeks | 50 weeks |
| Open to new members | Yes | Yes | No (over the $1,000 limit) |
| Most the safety net could pay if the first person paid stops | $855 | $882 | $2,205 |

A bigger pod doesn't give members more money overall: each person receives what they pay in, less fees. It gives either a bigger payout or a smaller weekly payment, over a longer time.

## Before turning the switch on

1. Lawyer review: the agreement, an employer's or church's role (including any appearance of pressure to join), privacy, and the safety net's exposure.
2. Check the safety net's balance against the pools you plan to open.
3. Native Spanish and French review of the new text.
4. Set the `PARTNER_POOLS_ENABLED` Fly secret to `true`.

## Code

- Rules: `src/server/partnerPools.ts`. Routes and starting pods: `server.ts` (search "Partner Pools").
- A partner's pool is a `CreatorPool` with `partnerPool: true`; its `creatorId` is the `PartnerOrg` id, so no member counts as its host.
- Screens: `PartnerJoinPage.tsx`, `PartnerPoolControls.tsx` (Admin Ops).
- Tests: `tests/partner-pools.test.ts` and `tests/partner-pools-flow.test.ts` (`npm run test:partners`).
