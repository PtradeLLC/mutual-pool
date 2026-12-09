import React, { useState } from 'react';
import { Pod, User } from '../types';
import { FileText, CheckCircle2, Lock, ShieldCheck, AlertTriangle, X } from 'lucide-react';
import { TREASURY_PROGRAM_ENABLED } from '../lib/treasuryClaims';
import { FEES } from '../lib/legal';

// Direct Pay pods (src/server/directPay.ts): members pay each other directly.
const DIRECT_PAY_AGREEMENT_VERSION = 'direct-pay-v3-2026-12';
const usd = (n: number) => `$${n.toFixed(2)}`;

const DirectPayAgreementText: React.FC<{ pod: Pod }> = ({ pod }) => {
  const amount = Number(pod.depositTier) || 0;
  const members = pod.sizeTier || pod.members.length;
  const weekTotal = amount * Math.max(1, members - 1);
  const payments = Math.max(1, members - 1);
  const weeklySafetyNetFee = amount * FEES.depositFeeRate;
  const safetyNetTotal = weeklySafetyNetFee * payments;
  const snPct = Math.round(FEES.depositFeeRate * 100);
  const sections: Array<[string, React.ReactNode]> = [
    ['1. How this pod works', <>Every week each member pays that week&apos;s recipient {usd(amount)} directly. With {members} members, the recipient receives {usd(amount)} from each of the other {members - 1} ({usd(weekTotal)} in total). The rotation order is fixed when the creator starts the pod; the creator takes the last turn, and the first half of the rotation goes to the members with the longest track record. The pod runs for {pod.totalCycles || members} weeks, one turn each.</>],
    ['2. You pay each other directly', <>Payments go from your own Cash App, Venmo, PayPal, Zelle or bank account straight to the recipient. <strong>MutualPool never receives, holds or moves this money.</strong> MutualPool organizes the pod, reminds everyone, and keeps the record. Opening an app from MutualPool is not proof of payment: a payment counts once the recipient confirms it (or MutualPool confirms it after a review).</>],
    ['3. Deadlines and your commitment', <>Each week opens on Friday and payment is due by the end of Thursday, Eastern Time. You commit to paying every week of the cycle, including after you have received your own payout.</>],
    ['4. Confirming honestly', <>When it&apos;s your payout week, check your app and tap Received for each payment that arrives, or Not received if it doesn&apos;t. Falsely marking a payment as sent, or falsely denying one arrived, breaks this agreement. In a dispute MutualPool may ask both members for evidence (such as the transaction ID) and decide for the pod&apos;s records; that doesn&apos;t move or refund any money.</>],
    ['5. Missed payments and the safety net', <>A payment not marked as sent by the deadline is late and the whole pod is told. If it is still unpaid 48 hours later, it is missed and the member is removed from the pod. <strong>MutualPool&apos;s safety net then pays the recipient the missed amount automatically</strong> (less the {Math.round(FEES.payoutFeeRate * 100)}% platform fee). A recipient who needs a safety-net payment is asked to set up a Stripe payout account to receive it. The member who missed the payment owes that amount to MutualPool, not to the recipient, and their account is restricted until they repay it. If they had already received their payout, the safety net also pays each later recipient the payment they would have made, and they owe all of it to MutualPool. The default may be shared with the pod.</>],
    ["6. Filling a removed member's seat", <>If a member is removed for a missed payment before they received their payout, and at least 2 weeks are left after the current one, the creator is told first and decides: invite a replacement, list the pod publicly so any verified MutualPool member can take the seat, or continue with one member fewer. If the creator doesn&apos;t decide within 48 hours, the seat is listed publicly automatically. If the creator is no longer in the pod, any member can decide. A new member takes the payout week just before the creator&apos;s, and the creator&apos;s payout week moves back one week, so the creator stays last. If the creator is no longer in the pod, the new member takes the last payout week. A new member signs this agreement. They pay each recipient who was short a payment since the removal (a catch-up payment, due at least 72 hours after joining), then pay every week like everyone else. A member removed after their payout leaves no seat: the safety net covers their remaining weeks.</>],
    ["7. MutualPool's fees", <><strong>Safety-net fee:</strong> {snPct}% of each payment you make ({usd(weeklySafetyNetFee)} a week here), billed on MutualPool&apos;s Friday fee bill right after each week&apos;s Thursday deadline, so you are only billed for a week you were covered, never in advance. It is billed every week you make a payment, before and after your payout week alike. If you miss a payment, you still owe that week&apos;s safety-net fee. Over the pod you pay {usd(safetyNetTotal)} in total ({payments} payments × {usd(weeklySafetyNetFee)}), whichever week you are paid. Nothing is charged when you sign. It funds the safety net shared by all Direct Pay pods and is not refundable. <strong>Platform fee:</strong> {Math.round(FEES.payoutFeeRate * 100)}% of the payments you confirm in your payout week (about {usd(weekTotal * FEES.payoutFeeRate)} here), billed on the Friday after your payout week. Both are charged to the card or bank you add for fees in &quot;How you pay and get paid&quot;. <strong>Host Reward:</strong> {Math.round(FEES.hostRewardRate * 100)}% of the payments each recipient confirms (about {usd(weekTotal * FEES.hostRewardRate)} a week here) goes to the pod&apos;s creator out of that platform fee, so you pay nothing extra. It is paid monthly once the fee is collected, never on the creator&apos;s own payout week (pods hosted by MutualPool have none).</>],
    ['8. Swaps and votes', <>Two members may swap payout weeks if both agree, and a member facing an emergency may ask the pod to vote them into the next slot (more than half must agree). Hardship advances are not available in Direct Pay pods.</>],
    ['9. What members see', <>Pod members see your name, photo, each week&apos;s payment status and your payment record. Your payout accounts are shown only to your pod, and only while a payment to you is open.</>],
  ];
  return (
    <>
      <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-[#005FB8] font-medium">
        <strong>PLAIN-LANGUAGE SUMMARY:</strong> You and the other members of &quot;{pod.name}&quot; agree to pay each other {usd(amount)} a week, directly, until everyone has had a turn. MutualPool keeps the record and reminds everyone; it never holds the money. If someone misses a payment, MutualPool&apos;s safety net pays the recipient instead.
      </div>
      {sections.map(([title, body]) => (
        <section key={title}>
          <h4 className="font-bold text-[#111827] text-sm mb-1">{title}</h4>
          <p>{body}</p>
        </section>
      ))}
    </>
  );
};

interface PodAgreementModalProps {
  pod: Pod;
  user: User;
  onClose: () => void;
  onSigned: (updatedPod?: Pod) => void;
  /** Taking an open seat in a running Direct Pay pod: signing joins the pod (src/server/podVacancy.ts). */
  seat?: { inviteCode?: string };
}

export const PodAgreementModal: React.FC<PodAgreementModalProps> = ({ pod, user, onClose, onSigned, seat }) => {
  const isDirectPay = pod.paymentRail === 'DIRECT';
  const [signatureName, setSignatureName] = useState(user.displayName);
  const [acknowledged, setAcknowledged] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acknowledged) {
      setError('You must acknowledge all terms before signing.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(seat ? `/api/pods/${pod.id}/direct-pay/seat` : `/api/pods/${pod.id}/agreement/sign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': user.id,
          'x-user-email': user.email || '',
          'x-user-name': user.displayName || '',
        },
        body: JSON.stringify(seat ? { signatureName, agreementAccepted: true, inviteCode: seat.inviteCode } : { signatureName }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Signing failed');
      }

      // Construct guaranteed updated pod object
      const nowIso = new Date().toISOString();
      const updatedMembers = pod.members ? [...pod.members] : [];
      const userIdx = updatedMembers.findIndex(m => 
        (m && m.userId && user.id && m.userId === user.id) ||
        (m && m.displayName && user.displayName && m.displayName.trim().toLowerCase() === user.displayName.trim().toLowerCase())
      );

      if (userIdx !== -1) {
        updatedMembers[userIdx] = {
          ...updatedMembers[userIdx],
          agreementSignedAt: nowIso,
          agreementSignatureName: signatureName || user.displayName,
        };
      } else {
        updatedMembers.push({
          id: `pm_${pod.id}_${user.id}`,
          podId: pod.id,
          userId: user.id,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          platform: user.platform,
          rotationIndex: updatedMembers.length,
          hasReceivedPayout: false,
          delinquencyStatus: 'CLEAN',
          joinedAt: nowIso,
          agreementSignedAt: nowIso,
          agreementSignatureName: signatureName || user.displayName,
        });
      }

      const returnedPod: Pod = (data && data.pod) ? data.pod : {
        ...pod,
        members: updatedMembers,
        agreementVersion: isDirectPay ? DIRECT_PAY_AGREEMENT_VERSION : 'v2.0-2026',
      };

      onSigned(returnedPod);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Agreement signature failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#DDE1E6] rounded-xl max-w-2xl w-full p-6 shadow-2xl relative max-h-[90vh] flex flex-col text-[#111827]">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 shrink-0">
          <div className="p-3 rounded-xl bg-blue-50 text-[#005FB8]">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-[#111827]">{isDirectPay ? 'Pod Agreement (Direct Pay)' : 'Pod Mutual Agreement v2.0-2026'}</h3>
            <p className="text-xs text-[#6B7280]">{pod.name} ({pod.sizeTier} Members @ ${pod.depositTier}/wk)</p>
          </div>
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs shrink-0">
            {error}
          </div>
        )}

        {/* Scrollable Document Text */}
        <div className="overflow-y-auto space-y-4 text-xs text-[#4B5563] bg-[#F8FAFC] p-5 rounded-lg border border-[#E2E8F0] flex-1 leading-relaxed mb-4">
          {isDirectPay ? <DirectPayAgreementText pod={pod} /> : (<>
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-md text-[#005FB8] font-medium">
            <strong>PLAIN-LANGUAGE SUMMARY:</strong> This is a legally binding agreement for a digital Rotating Savings and Credit Association (ROSCA). All deposits are committed to weekly member rotation payouts.
          </div>

          <section>
            <h4 className="font-bold text-[#111827] text-sm mb-1">1. Fixed Rotation Order (No Random Lotteries)</h4>
            <p>
              When this pod fills to capacity, a one-time cryptographically secure random shuffle will fix the payout rotation indices (0 through {pod.sizeTier - 1}). Once established, this rotation order is permanent for all {pod.totalCycles} cycles and cannot be re-randomized.
            </p>
          </section>

          <section>
            <h4 className="font-bold text-[#111827] text-sm mb-1">2. No Guaranteed Interest or Investment Returns</h4>
            <p>
              Mutual savings pools are interest-free financial tools. Members deposit exactly ${pod.depositTier}.00 weekly for {pod.totalCycles} weeks and receive one lump sum payout of ${pod.weeklyPoolTarget}.00. There are no fees, dividends, or interest payments accrued.
            </p>
          </section>

          <section>
            <h4 className="font-bold text-[#111827] text-sm mb-1">3. Automated Weekly Deposit Withdrawals & Automatic Payouts</h4>
            <p>
              By signing this agreement, the member explicitly authorizes Mutual Pool and its banking partners to execute automatic weekly deposit withdrawals of ${pod.depositTier}.00 from their linked payment method or account balance on scheduled collection days (Thursdays at 12:00 AM Midnight). When it is the member’s assigned rotation turn, the full weekly lump-sum payout of ${pod.weeklyPoolTarget}.00 will be automatically disbursed directly into their account (Fridays at 12:00 AM Midnight) without requiring manual claims or manual intervention.
            </p>
          </section>

          <section>
            <h4 className="font-bold text-[#111827] text-sm mb-1">4. Emergency Reprioritization & Voluntary Swaps</h4>
            <p>
              Members facing urgent financial hardship (e.g., vehicle repairs, medical emergencies) may submit a formal Reprioritization Request. Advancement requires a formal pod vote meeting a 50%+1 quorum threshold. Two consenting members may also execute a voluntary slot swap before payout. Every rotation modification is written to an immutable audit log.
            </p>
          </section>

          <section>
            <h4 className="font-bold text-[#111827] text-sm mb-1">5. Missed Deposit, Account Balance Deduction & Welcome Match Policy</h4>
            <p>
              Weekly deposits close on scheduled cycle cutoffs. Upon payment or delinquency recovery, the full deposit amount is deducted directly from the member's account balance (gig earnings or MutualPool balance). If the member's balance is insufficient, the <strong>Welcome Match Credited / First-Cycle Contingency Reserve</strong> covers the remainder. Once the Welcome Match kicks in due to insufficient user balance, the member is automatically removed from the Pod due to missed deposit default, and the Pod is publicly listed as an Open Pod with high replacement priority to fill the vacant spot.
            </p>
          </section>

          <section>
            {TREASURY_PROGRAM_ENABLED ? (
              <>
                <h4 className="font-bold text-[#111827] text-sm mb-1">6. FDIC Pass-Through Disclosure</h4>
                <p>
                  Pod cycle balances sit in accounts at our partner bank, Member FDIC. Deposits are FDIC-insured pass-through up to $250,000 per user, subject to standard policy conditions.
                </p>
              </>
            ) : (
              <>
                <h4 className="font-bold text-[#111827] text-sm mb-1">6. Custody of Funds</h4>
                <p>
                  Deposits and payouts move between MutualPool accounts. Between deposit and payout, member and pod balances are recorded in MutualPool's ledger and held with our payments and banking partners for your benefit. MutualPool is a financial technology platform, not a bank, and member balances are not FDIC insured.
                </p>
              </>
            )}
          </section>

          <section>
            <h4 className="font-bold text-[#111827] text-sm mb-1">7. Mutual Pool First Deposit Welcome Match & Contingency Buffer</h4>
            <p>
              For new pod creators with verified KYC accounts, Mutual Pool provides a 100% platform-funded Welcome Match equal to the pod deposit tier (${(pod.welcomeMatchAmountUsd || pod.contingencyBufferInitialUsd || pod.depositTier || 20).toFixed(2)}). This non-withdrawable promotional credit is deposited directly into the pod's First-Cycle Contingency Buffer to safeguard rotation payout schedules against missed deposits during Cycle 1. If the pod disbands prior to activation, unspent match funds revert to Mutual Pool Treasury.
            </p>
          </section>
          </>)}
        </div>

        {/* Signature Controls */}
        <form onSubmit={handleSign} className="space-y-3 shrink-0">
          <label htmlFor="pod-agreement-ack" className="flex items-start gap-2.5 text-xs text-[#111827] cursor-pointer bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0]">
            <input
              id="pod-agreement-ack"
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5 rounded border-gray-300 text-[#005FB8] focus:ring-[#005FB8] shrink-0"
            />
            <span>
              {isDirectPay
                ? "I have read and agree to the Pod Agreement (Direct Pay): I will pay each week's recipient directly and on time for the whole cycle, confirm payments to me honestly, pay MutualPool's fees (the weekly safety-net fee on each payment I make and the platform fee on my payout), take the payout week I am given (just before the creator's, or the last week if the creator has left) and make any catch-up payments if I am filling a removed member's seat, and repay MutualPool for any missed payment of mine that the safety net covers."
                : 'I have read, understood, and agree to abide by all 7 clauses of the Pod Mutual Agreement v2.0-2026, including automated weekly deposit withdrawals and automated rotation payouts.'}
            </span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pod-agreement-signature" className="block text-xs font-semibold text-[#111827] mb-1">
                Digital Signature (Type Full Name)
              </label>
              <input
                id="pod-agreement-signature"
                type="text"
                required
                value={signatureName}
                onChange={(e) => setSignatureName(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-lg px-3.5 py-2 text-sm text-[#111827] font-serif focus:outline-none focus:border-[#005FB8]"
                placeholder="e.g. Marcus Vance"
              />
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="w-1/2 py-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-[#111827] font-semibold text-xs border border-gray-300 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !acknowledged}
                className="w-1/2 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-xs"
              >
                {loading ? (
                  <span>Signing...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{seat ? 'e-Sign and take the seat' : 'e-Sign Pod Agreement'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
