export type KYCStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'FAILED';

export type UserRole = 'RIDER' | 'DRIVER' | 'POD_ADMIN' | 'SUPER_ADMIN' | 'Admin' | 'ADMIN' | 'ADVERTISER' | 'Advertiser';

export const isAdminUser = (user?: User | null): boolean => {
  if (!user || !user.id || user.id === 'usr_guest') return false;
  if (user.isAdmin) return true;
  const role = String(user.role || '').trim().toUpperCase();
  return (
    role === 'ADMIN' ||
    role === 'SUPER_ADMIN' ||
    role === 'PLATFORM_ADMIN' ||
    role === 'SITE_ADMIN'
  );
};

export const isAdvertiserUser = (user?: User | null): boolean => {
  if (!user || !user.id || user.id === 'usr_guest') return false;
  if (isAdminUser(user)) return false;
  const role = String(user.role || '').trim().toUpperCase();
  return role === 'ADVERTISER' || role === 'BRAND_ADVERTISER' || role.includes('ADVERTISER');
};

export const isCourierUser = (user?: User | null): boolean => {
  if (!user || !user.id || user.id === 'usr_guest') return false;
  return !isAdminUser(user) && !isAdvertiserUser(user);
};

export const isAdvertiserOrAdmin = (user?: User | null): boolean => {
  if (!user || !user.id || user.id === 'usr_guest') return false;
  return isAdminUser(user) || isAdvertiserUser(user);
};

// 'Other' = the member doesn't work for a delivery/rideshare fleet ("Non-essential/Other").
export type GigPlatform = 'Uber Eats' | 'Lyft' | 'DoorDash' | 'Instacart' | 'Amazon Flex' | 'Grubhub' | 'Spark' | 'Partner Provider' | 'Other';

export interface ExternalBankAccount {
  bankName: string;
  last4: string;
  routingNumber: string;
  accountType: 'CHECKING' | 'SAVINGS';
  status: 'LINKED' | 'NOT_LINKED' | 'PENDING_VERIFICATION';
  linkedAt?: string;
}

// Authorization (Stripe us_bank_account mandate) to debit the member's bank for
// amounts they owe: a missed weekly deposit, anything the platform advanced for
// them, and the deposits still owed after a payout-then-default. Collected
// before a member creates or joins a pod; debits are initiated by an admin.
export type DebitMandateStatus = 'ACTIVE' | 'PENDING' | 'REVOKED' | 'FAILED';

export interface DebitMandate {
  status: DebitMandateStatus;
  stripeCustomerId?: string;
  paymentMethodId?: string;
  mandateId?: string;
  setupIntentId?: string;
  bankName?: string;
  last4?: string;
  fingerprint?: string;
  // Routing number and the account holder name given for the debited account.
  routingNumber?: string;
  accountHolderName?: string;
  acceptedAt?: string;
  revokedAt?: string;
  termsVersion?: string;
}

export interface DigitalCard {
  id?: string;
  last4: string;
  brand: string;
  expMonth: number;
  expYear: number;
  cardholderName?: string;
  isDefault?: boolean;
  addedAt?: string;
}

export interface StripeTreasuryAccount {
  stripeAccountId: string; // Connect Custom Account ID
  stripeFinAccountId: string; // Treasury Financial Account ID
  balanceUsd: number;
  pendingInboundUsd: number;
  totalPayoutsReceivedUsd: number;
  fdicPassThroughEligible: boolean;
  status: 'ACTIVE' | 'RESTRICTED' | 'PENDING_REQUIREMENTS' | 'UNINITIALIZED';
  digitalCards?: DigitalCard[];
}

export interface User {
  id: string;
  email: string;
  emailVerified?: boolean;
  // Stripe bank-account fingerprints from Connect onboarding: identify the same
  // person across accounts (one welcome match per person, host-reward checks).
  identityFingerprints?: string[];
  // What the member's community calls a savings circle (id in src/data/roscaTraditions.ts).
  traditionId?: string;
  // Language signals used to decide which translations to add next.
  preferredLanguage?: string;   // language chosen in the app
  // Terms of Service acceptance (version from src/lib/legal.ts), recorded by the server.
  termsAcceptedVersion?: string;
  termsAcceptedAt?: string;
  browserLanguage?: string;     // device language (primary Accept-Language tag)
  displayName: string;
  name?: string;
  city?: string;
  avatarUrl?: string;
  platform: GigPlatform;
  role: UserRole;
  isAdmin?: boolean;
  deliveryPlatforms?: string[];
  currentPodId?: string;
  accountAgeDays: number;
  kycStatus: KYCStatus;
  kycVerifiedAt?: string;
  treasury: StripeTreasuryAccount;
  externalBank: ExternalBankAccount;
  digitalCards?: DigitalCard[];
  // Stripe Customer on the platform account (holds the debit payment method).
  stripeCustomerId?: string;
  // DEMO_MODE only: set to false to stop the Thursday sweep topping this account
  // up, so tests can make a member miss a deposit.
  demoAutoFund?: boolean;
  // Set when a card top-up was refunded or charged back: withdrawals and new
  // pods are blocked until an admin clears it.
  riskHold?: { reason: string; at: string; amountUsd?: number; stripeRef?: string };
  debitMandate?: DebitMandate;
  // Direct Pay: where this member is paid in their payout week (src/server/directPay.ts).
  // Shown only to their own pod's members while a payment to them is open.
  payoutMethods?: PayoutMethod[];
  // Direct Pay: the card or bank MutualPool bills its own fees to (src/server/directPayFees.ts).
  feeBilling?: FeeBillingMethod;
  // Direct Pay: a fee charge failed. `restricted` after the retry also fails.
  feesOverdue?: { since: string; amountUsd: number; failedCharges: number; restricted?: boolean };
  accountRestriction?: AccountRestriction;
  // Bank account in the member's name at Column (see src/server/custody.ts).
  custody?: MemberCustody;
  // Astra connection for bank payments (src/server/astraRail.ts). Tokens are encrypted.
  astra?: AstraMemberState;
  // Earnings routed into the MutualPool account from outside (employer or gig platform direct
  // deposit). Keeps premium perks unlocked while deposits keep arriving.
  earningsDeposit?: EarningsDepositRecord;
  // Derived by the API from earningsDeposit; never stored.
  premium?: PremiumStatus;
  completedPodsCount: number;
  welcomeMatchReceived?: boolean;
  welcomeMatchAmountUsd?: number;
  isHardshipInactive?: boolean;
  hardshipOwedUsd?: number;
  lastHardshipRequestedAt?: string;
  activeHardshipRequestId?: string;
  createdAt?: string;
  payoutHolds?: PayoutHold[];
  // Legal name from identity verification (sent to Column with the account
  // application), used to check bank account ownership. Not secret.
  legalName?: string;
  // An admin confirmed the bank owner name for this account (routing:last4).
  bankNameReviewedFor?: string;
  // The member turned off anonymous usage and error data (App health).
  usageDataOptOut?: boolean;
  /** Set when the member deleted their account (personal details removed; the record stays for financial history). */
  deletedAt?: string;
  /** App Store / Google Play reviewer account (REVIEW_ACCOUNT_EMAILS): identity treated as verified, fees never charged. */
  reviewAccount?: boolean;
  /** A fictional member of the reviewer's sample pods (no email, never charged). */
  reviewSample?: boolean;
  /** The member turned off the Monday/Friday savings tip emails (src/server/savingsTips.ts). */
  savingsTipsOptOut?: boolean;
  /** When the member finished the dashboard Setup guide (all steps done and their first pod created); it never shows again. */
  setupGuideDoneAt?: string;
  /** Phones signed in to the iOS/Android app that get push notifications (src/server/push.ts). */
  pushTokens?: { token: string; platform: 'ios' | 'android'; addedAt: string }[];
}

export function calculateAccountAgeDays(createdAt?: string, fallbackDays: number = 1): number {
  const fallback = typeof fallbackDays === 'number' && !isNaN(fallbackDays) && fallbackDays > 0 ? fallbackDays : 1;
  if (!createdAt) return fallback;
  const createdTime = new Date(createdAt).getTime();
  if (isNaN(createdTime) || createdTime <= 0) return fallback;
  const diffMs = Date.now() - createdTime;
  // Calculate total elapsed full days
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(fallback, days, 1);
}

// Pod sizes a creator can choose: any whole number from 2 to 20, because not
// everyone knows many people they trust. A cycle lasts one week per member, so
// size is capped. Creators who have unlocked the $50 and $100 tiers
// (higherTiersUnlocked) can go up to MAX_UNLOCKED_POD_SIZE: 50 weeks.
// Shared by the create form and the server check. Creator pools are always 20.
export const MIN_POD_SIZE = 2;
export const MAX_POD_SIZE = 20;
export type PodSizeTier = number;
export const DEFAULT_POD_SIZE: PodSizeTier = 10;
// Quick picks shown in the create form and the landing calculator.
export const POD_SIZE_SUGGESTIONS = [5, 10, 15, 20] as const;
export const isValidPodSize = (n: unknown): n is PodSizeTier =>
  typeof n === 'number' && Number.isInteger(n) && n >= MIN_POD_SIZE && n <= MAX_POD_SIZE;

// Partner Pools (PARTNER_POOLS_SPEC.md): an admin sets the pod size for each
// organization's pool, up to 50 members (50 weeks).
export const MAX_PARTNER_POD_SIZE = 50;

// 90 days on MutualPool or one completed pod unlocks the $50 and $100 weekly
// tiers and pods of more than MAX_POD_SIZE members.
export const MAX_UNLOCKED_POD_SIZE = 50;
export const higherTiersUnlocked = (user: { accountAgeDays?: number; completedPodsCount?: number }): boolean =>
  (user.accountAgeDays || 0) >= 90 || (user.completedPodsCount || 0) >= 1;
export const maxPodSizeFor = (user: { accountAgeDays?: number; completedPodsCount?: number }): number =>
  higherTiersUnlocked(user) ? MAX_UNLOCKED_POD_SIZE : MAX_POD_SIZE;

/** The most members a pod may fill to. */
export const maxPodSizeOf = (pod: { partnerPool?: boolean; largePod?: boolean }): number =>
  pod.partnerPool ? MAX_PARTNER_POD_SIZE : pod.largePod ? MAX_UNLOCKED_POD_SIZE : MAX_POD_SIZE;

// Pods created before the cap could be larger (50 to 10,000). Active ones keep
// their size; one still forming is capped at MAX_POD_SIZE so it can't fill past
// it, unless it already has more members (it can still lock early).
export function capFormingPodSize<T extends { status?: string; partnerPool?: boolean; largePod?: boolean; sizeTier: number; depositTier: number; members?: unknown[]; totalCycles?: number; weeklyPoolTarget?: number }>(pod: T): T {
  // Sized by an admin (partner pools), or by a creator who unlocked larger pods.
  if (pod.partnerPool || pod.largePod) return pod;
  if (pod.status !== 'FORMING' || !(pod.sizeTier > MAX_POD_SIZE) || (pod.members?.length || 0) > MAX_POD_SIZE) return pod;
  return { ...pod, sizeTier: MAX_POD_SIZE, totalCycles: MAX_POD_SIZE, weeklyPoolTarget: MAX_POD_SIZE * pod.depositTier };
}
// Gig pods use 5, 10, 20, 50 and 100; creator pools use 10 to 100 in steps of 10.
export type DepositTier = 5 | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90 | 100;
export type PodStatus = 'FORMING' | 'LOCKED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';

/**
 * A sample pod for app-store reviewers (see the review account in server.ts):
 * fictional members, no deadlines enforced and no fees, so nothing real moves.
 */
export const isSandboxPod = (pod?: { reviewSample?: boolean } | null): boolean => Boolean(pod?.reviewSample);
export type DelinquencyStatus = 'CLEAN' | 'GRACE_PERIOD' | 'DELINQUENT';
export type PodType = 'TRUSTED_CIRCLE' | 'OPEN_POD';

export interface InvitedContact {
  id: string;
  name: string;
  emailOrPhone: string;
  isExistingMember: boolean;
  memberUserId?: string;
  status: 'PENDING_INVITE' | 'INVITED' | 'JOINED';
  invitedAt: string;
  invitedByUserId?: string;
  invitedByName?: string;
}

export type PayoutClaimStatus = 'AUTOMATED_TREASURY_TRANSFER' | 'DISBURSED_TO_BANK' | 'EARMARKED_IN_TREASURY';

export interface PodMembership {
  id: string; // e.g. "pm_101"
  podId: string;
  userId: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  platform: GigPlatform;
  rotationIndex: number; // 0..N-1
  hasReceivedPayout: boolean;
  payoutCycleWeek?: number;
  payoutClaimStatus?: PayoutClaimStatus;
  payoutStripeTransferId?: string;
  payoutProcessedAt?: string;
  payoutNetAmountUsd?: number;
  // The fee split applied to this member's payout, as charged at the time.
  payoutFee?: {
    hostType: 'USER' | 'MUTUALPOOL';
    grossUsd: number;
    totalFeeRate: number;
    totalFeeUsd: number;
    hostRewardRate: number;
    hostRewardUsd: number;
    platformFeeRate: number;
    platformFeeUsd: number;
    netPayoutUsd: number;
  };
  agreementSignedAt?: string;
  agreementSignatureName?: string;
  delinquencyStatus: DelinquencyStatus;
  isHardshipInactive?: boolean;
  hardshipStatus?: 'NONE' | 'PENDING_APPROVAL' | 'INACTIVE_HOLD' | 'REPAID';
  joinedAt: string;
  invitedByUserId?: string;
  invitedByName?: string;
  // Trust tier when the rotation was locked; early slots (the first half) go
  // to the most trusted members. See src/server/rotation.ts.
  trustAtLock?: 'COMPLETED_POD' | 'EARNINGS_DEPOSIT' | 'TENURED' | 'NEW_WITH_MANDATE' | 'NEW';
  // Creator pools: evidence recorded when the member authorized debits and
  // signed the agreement while taking their seat.
  authorization?: DebitAuthorizationEvidence;
}

export interface DebitAuthorizationEvidence {
  at: string;
  ip?: string;
  userAgent?: string;
  agreementVersion: string;
  agreementTextSha256: string;
  signatureName: string;
  mandateId?: string;
  mandateLast4?: string;
}

// A slot in a running creator-pool pod whose member was removed before being
// paid. The next follower to join takes it; it is deleted (later members move
// up a week) if still empty the week before its payout.
export interface HeldSlot {
  rotationIndex: number;
  heldSince: string;
  vacatedByUserId: string;
  vacatedByName: string;
}

export type ActivationPolicy = 'WHEN_FULL' | 'FLEXIBLE_EARLY';

export type CampaignAgreementStatus = 'PENDING_SIGNATURE' | 'OPTED_IN' | 'OPTED_OUT';

export interface PodCampaignAgreement {
  optedIn: boolean;
  status: CampaignAgreementStatus;
  signerUserId: string;
  signerFirstName: string;
  signerLastName: string;
  signerFullName: string;
  signedAt: string;
  acknowledgedTerms: boolean;
  contractVersion: string;
  termsTitle: string;
}

export interface Pod {
  id: string;
  name: string;
  description: string;
  category: string;
  podType: PodType;
  activationPolicy?: ActivationPolicy;
  inviteWindowDays: number;
  autoOpenOnExpire: boolean;
  inviteCode: string;
  invitedContacts: InvitedContact[];
  // MIN_POD_SIZE to MAX_POD_SIZE for new pods; pods created before the cap may be larger.
  sizeTier: number;
  depositTier: DepositTier;
  status: PodStatus;
  cycleStartDate?: string;
  activatedAt?: string;
  currentCycleWeek: number;
  totalCycles: number;
  agreementVersion: string;
  holdingFinAccountId: string;
  createdBy: string;
  creatorName: string;
  createdAt: string;
  members: PodMembership[];
  memberCount?: number;
  weeklyPoolTarget: number;
  currentWeeklyCollected: number;
  welcomeMatchGranted?: boolean;
  welcomeMatchAmountUsd?: number;
  // Contingency buffer: covers a member's missed weekly deposit so the payout
  // stays whole. Funded by the welcome match (contingencyBufferInitialUsd) and
  // by the 5% contribution on every deposit (feeBufferContributedUsd). Unused
  // member contributions are refunded pro rata when the pod completes.
  contingencyBufferUsd?: number;
  contingencyBufferInitialUsd?: number;
  feeBufferContributedUsd?: number;
  feeBufferRefundedUsd?: number;
  isPrioritizedForReplacement?: boolean;
  replacementVacanciesCount?: number;
  campaignAgreement?: PodCampaignAgreement;
  /**
   * How money moves. 'BANK': free to create/join; once active, each week every
   * member's bank is debited for that week's recipient through the bank-payments
   * provider (src/server/bankPods.ts). Unset = the MutualPool ledger.
   */
  paymentRail?: 'LEDGER' | 'BANK' | 'DIRECT';
  /**
   * Direct Pay pods (paymentRail 'DIRECT'): members pay each week's recipient
   * directly (Cash App, Venmo, PayPal, Zelle); MutualPool never holds the money.
   * The open week and when its payments are due (src/server/directPay.ts).
   */
  directWeek?: { cycleWeek: number; openedAt: string; dueAt: string };
  /**
   * How MutualPool charges a Direct Pay pod (SAFETY_NET_SPEC.md).
   * PER_PAYMENT: 5% of each confirmed payment from the payer, 10% from the
   * recipient (pods that started before the safety net). SAFETY_NET: a 5%
   * safety-net fee billed weekly (the rest of it in the member's payout week),
   * the 10% platform fee on payouts, and missed payments paid from the safety net.
   */
  directPayFeeModel?: DirectPayFeeModel;
  /** Members removed for a missed payment (safety-net pods): who still owes later weeks. */
  safetyNetDefaulters?: Array<{ userId: string; displayName: string; paidOut: boolean; removedAt: string; removedInWeek: number; defaultId: string }>;
  /** Seats left by members removed before their payout (src/server/podVacancy.ts). */
  directPayVacancies?: DirectPayVacancy[];
  stewardshipMode?: 'CREATOR_MANAGED' | 'AUTONOMOUS_AI';
  managedBy?: 'CREATOR' | 'SYSTEM_AI';
  stewardName?: string;
  systemEscrowActive?: boolean;
  systemEscrowDrawnUsd?: number;
  creatorDefaultedAt?: string;
  creatorLastInRotation?: boolean;
  creatorHostRewardRate?: number; // 0.03 (3% of gross pool)
  creatorStewardshipEarningsUsd?: number;
  hostRewardRecipientUserId?: string; // Current recipient of the 3% weekly payout stewardship reward (defaults to creator; transfers if creator switches spot)
  hostRewardRecipientName?: string; // Name of the active 3% weekly reward beneficiary
  // Number of early rotation slots (from slot 1) filled by trust, fixed at lock.
  earlySlotCount?: number;
  // Pot at lock (members × deposit); pots over $1,000 need seasoned early slots.
  potAtLockUsd?: number;
  // Default controls: open/last pause vote, and whether the remaining members
  // agreed to cover missing deposits (split each Thursday) instead of pausing.
  pauseVote?: PodPauseVote;
  pausedAt?: string;
  pauseReason?: string;
  coverShareActive?: boolean;
  // After a member is removed for a default, the remaining members vote on
  // listing the pod publicly to fill the slot (or keeping it private).
  replacementVote?: PodReplacementVote;
  // Once every member has been paid, the creator chooses to start a new round
  // (a new pod linked here) or close the pod.
  completedAt?: string;
  renewalDecision?: 'PENDING' | 'RENEWED' | 'CLOSED';
  renewedFromPodId?: string;
  // Who hosts the pod. Unset means USER (a member created it). MUTUALPOOL pods
  // are opened by the platform for a Savings Range: no member host, so the
  // whole payout fee goes to MutualPool (src/server/payoutFees.ts).
  hostType?: 'USER' | 'MUTUALPOOL';
  hostId?: string;
  // MutualPool's share of each pot, fixed when the pod is created.
  applicableFeeRate?: number;
  savingsRangeId?: string;
  savingsPurpose?: string;
  renewedToPodId?: string;
  // The pod's own holding account at Column (created on first movement).
  custody?: PodCustody;
  // Creator pools (CREATOR_POOLS_SPEC.md): the pool this pod belongs to, the
  // creator who hosts it (and earns the 3%), its number within the pool, open
  // slots waiting for a follower, and when the last follower joined.
  creatorPoolId?: string;
  creatorId?: string;
  poolSequence?: number;
  // The pool belongs to a partner organization (PARTNER_POOLS_SPEC.md): creatorId
  // is the organization's id, not a member's, and nobody earns the 3%.
  partnerPool?: boolean;
  // More than MAX_POD_SIZE members, made by a creator who had unlocked that.
  largePod?: boolean;
  // Partner pods all start together, by this date at the latest.
  startsBy?: string;
  heldSlots?: HeldSlot[];
  lastJoinAt?: string;
  // Missing deposits the buffer could not cover, by cycle week (members who
  // voted to cover split these too).
  creatorShortfallUsdByWeek?: Record<string, number>;
  /** Sample pod for an app-store reviewer (isSandboxPod). */
  reviewSample?: boolean;
  reviewerUserId?: string;
}

// ---------------------------------------------------------------------------
// Creator Pools
// ---------------------------------------------------------------------------
export type SocialPlatform = 'instagram' | 'tiktok' | 'youtube';
export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = ['instagram', 'tiktok', 'youtube'];

export interface CreatorSocialAccount {
  platform: SocialPlatform;
  externalId: string;
  handle: string;
  followers: number;
  connectedAt: string;
  refreshedAt: string;
  // OAUTH: read from the platform. ADMIN: entered by an administrator after a
  // manual check. DEMO: test environments only.
  verifiedBy: 'OAUTH' | 'ADMIN' | 'DEMO';
}

export type CreatorStatus = 'PENDING' | 'APPROVED' | 'SUSPENDED';

export interface CreatorProfile {
  id: string; // creator_<userId>
  userId: string;
  // Lowercase link name: themutualpool.com/c/<handle>
  handle: string;
  displayName: string;
  bio?: string;
  status: CreatorStatus;
  accounts: CreatorSocialAccount[];
  termsAcceptedVersion?: string;
  termsAcceptedAt?: string;
  approvedAt?: string;
  suspendedAt?: string;
  suspendedReason?: string;
  // Commission paid to the creator so far (3% of weekly pots).
  earningsUsd: number;
  createdAt: string;
  updatedAt: string;
}

export type CreatorPoolStatus = 'OPEN' | 'CLOSED' | 'COMPLETED' | 'SUSPENDED';
export type CreatorPoolCloseReason = 'CREATOR' | 'ENROLLMENT_PERIOD_ENDED' | 'FOLLOWER_CAP' | 'CREATOR_SUSPENDED' | 'ADMIN' | 'PARTNER_SUSPENDED';

export interface CreatorPool {
  id: string;
  creatorId: string;
  creatorName: string;
  handle: string;
  // 1 for the creator's first pool, 2 for the next, and so on.
  sequence: number;
  name: string;
  description: string;
  depositTier: DepositTier;
  // $70-$100 pools only take followers with a completed pod.
  completedMembersOnly: boolean;
  // The creator also takes the last slot of Pod 1.
  creatorParticipates: boolean;
  // DIRECT: its pods run on Direct Pay (members pay each other). Absent: the wallet system.
  paymentRail?: 'DIRECT';
  // Partner Pools: opened by an admin for an organization (creatorId is the
  // PartnerOrg id), with its own pod size. Creator pools are always 20.
  partnerPool?: boolean;
  podSize?: number;
  status: CreatorPoolStatus;
  openedAt: string;
  enrollmentEndsAt: string;
  closedAt?: string;
  closedReason?: CreatorPoolCloseReason;
  completedAt?: string;
  podIds: string[];
  seatedCount: number;
  followerCap: number;
  createdAt: string;
  updatedAt: string;
}

// An organization approved by an admin (usually from a pilot request) whose
// people can join its pools with a private code or a verified work email.
export interface PartnerOrg {
  id: string; // partner_...
  inquiryId?: string;
  // Link name: themutualpool.com/p/<handle>
  handle: string;
  name: string;
  contactName?: string;
  // The account with this verified email sees the group's totals, never members.
  contactEmail: string;
  joinCode: string;
  emailDomains: string[];
  status: 'ACTIVE' | 'SUSPENDED';
  approvedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatorWaitlistEntry {
  id: string;
  creatorId: string;
  userId?: string;
  email?: string;
  createdAt: string;
  notifiedAt?: string;
  notifiedPoolId?: string;
}

export type TaxClassification = 'INDIVIDUAL' | 'SOLE_PROPRIETOR' | 'SINGLE_MEMBER_LLC' | 'C_CORPORATION' | 'S_CORPORATION' | 'PARTNERSHIP' | 'LLC' | 'OTHER';

// W-9 details. The tax ID is stored encrypted (src/server/taxIdCrypto.ts) and
// never returned by the API except in the admin year-end export.
export interface CreatorTaxForm {
  id: string; // tax_<userId>
  userId: string;
  legalName: string;
  businessName?: string;
  taxClassification: TaxClassification;
  address: { line1: string; line2?: string; city: string; state: string; postalCode: string };
  tinType: 'SSN' | 'EIN';
  tinEncrypted: string;
  tinLast4: string;
  signatureName: string;
  signedAt: string;
  ip?: string;
  tinMatch: 'UNCHECKED' | 'MATCHED' | 'MISMATCH';
  createdAt: string;
  updatedAt: string;
}

// Part of a payout that can't be withdrawn yet (creator pools: a member's
// first payout when they have no completed pod and no direct deposit).
export interface PayoutHold {
  podId: string;
  amountUsd: number;
  releaseAt: string;
  createdAt: string;
}

// A missed weekly deposit, and what the member still owes because of it.
// Reported to admins, who may recover it by ACH debit under the member's mandate.
export type DepositDefaultStatus = 'OPEN' | 'COLLECTING' | 'RECOVERED' | 'WRITTEN_OFF';
export type DepositDefaultTrigger = 'THURSDAY_SWEEP' | 'ADMIN_COVER_GAP' | 'ADMIN_REMOVE' | 'AUTO_REMOVE' | 'DIRECT_PAY_MISSED';
export type DefaultRecoverySource = 'MEMBER_BALANCE' | 'MEMBER_DEPOSIT' | 'ACH_DEBIT' | 'WRITE_OFF' | 'DIRECT_PAYMENT' | 'SAFETY_NET_REPAYMENT';

// ---------------------------------------------------------------------------
// Direct Pay (tracking-only): members pay each other; MutualPool keeps the record.
// ---------------------------------------------------------------------------
export type PayoutMethodType = 'CASHAPP' | 'VENMO' | 'PAYPAL' | 'ZELLE';

export interface PayoutMethod {
  type: PayoutMethodType;
  // $cashtag (without $), Venmo username (without @), paypal.me name, or a
  // Zelle email / US phone number.
  handle: string;
  // The name this account shows to people paying it; the member confirmed it is theirs.
  accountName: string;
  confirmedAt: string;
}

// DUE: not marked paid yet. SENT: the payer says they paid (not proof).
// CONFIRMED: the recipient (or an admin) confirmed it arrived. DISPUTED: the
// recipient says it did not arrive. Nothing is ever confirmed automatically.
// COVERED: missed, and paid to the recipient from the safety net instead.
export type DirectPaymentStatus = 'DUE' | 'SENT' | 'CONFIRMED' | 'DISPUTED' | 'COVERED';

export interface DirectPayment {
  id: string;
  podId: string;
  podName: string;
  cycleWeek: number;
  payerUserId: string;
  payerName: string;
  recipientUserId: string;
  recipientName: string;
  amountUsd: number;
  currency: 'USD';
  // Short code put in the payment note so the recipient can match it.
  reference: string;
  status: DirectPaymentStatus;
  dueAt: string;
  createdAt: string;
  updatedAt: string;
  // Not marked paid by the deadline (stays true once set, for the record).
  late?: boolean;
  lateAt?: string;
  // The missed-payment default recorded when the deadline passed unpaid.
  defaultId?: string;
  // Opening a payment app is logged, never treated as proof of payment.
  appOpens?: Array<{ method: PayoutMethodType; at: string }>;
  sentAt?: string;
  sentMethod?: PayoutMethodType;
  // Optional transaction ID or note from the payer.
  payerNote?: string;
  confirmedAt?: string;
  confirmedBy?: 'RECIPIENT' | 'ADMIN';
  disputes?: Array<{ at: string; note?: string }>;
  // Waiting too long for the recipient, or disputed: in the admin review queue.
  escalatedAt?: string;
  resolution?: { outcome: 'PAID' | 'NOT_PAID'; at: string; byUserId: string; byName: string; note?: string };
  reminders?: string[];
  nudges?: Array<{ byUserId: string; at: string }>;
  // Safety-net pods: the payment the safety net made instead (SafetyNetPayout id).
  safetyNetPayoutId?: string;
  coveredAt?: string;
  // A member who filled an open seat paying a recipient who was short a payment
  // in an earlier week (src/server/podVacancy.ts).
  catchUp?: boolean;
}

// Host Reward (Direct Pay): 3% of each payment a recipient confirms, out of
// MutualPool's 10% platform fee, earned by the pod's creator once that fee is
// collected (src/server/hostRewards.ts, SAFETY_NET_SPEC.md section 13).
export interface HostReward {
  id: string;
  hostUserId: string;
  hostName: string;
  podId: string;
  podName: string;
  cycleWeek: number;
  // The PAYOUT fee it comes from (one per confirmed payment).
  feeId: string;
  baseUsd: number;
  // Negative for a CLAWBACK (the fee's charge was returned after the reward was paid).
  amountUsd: number;
  kind: 'REWARD' | 'CLAWBACK';
  // EARNED: waiting to be paid. PAYING: in a payout. PAID. VOID: not owed (reason says why).
  status: 'EARNED' | 'PAYING' | 'PAID' | 'VOID';
  voidReason?: string;
  payoutId?: string;
  createdAt: string;
  updatedAt: string;
}

// One Stripe transfer of a host's rewards to their Stripe payout account.
export interface HostRewardPayout {
  id: string;
  hostUserId: string;
  hostName: string;
  rewardIds: string[];
  amountUsd: number;
  status: 'AWAITING_ACCOUNT' | 'PROCESSING' | 'PAID' | 'NEEDS_REVIEW';
  // Stripe idempotency key for the current attempt (a new one only after a clear refusal).
  transferKey: string;
  attempts: number;
  refusals?: number;
  transferId?: string;
  lastAttemptAt?: string;
  firstAttemptAt?: string;
  failureReason?: string;
  lastReminderAt?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

// A seat left by a member removed (for a missed payment) before their payout,
// in a safety-net pod (SAFETY_NET_SPEC.md section 10).
export interface DirectPayVacancy {
  id: string;
  removedUserId: string;
  removedName: string;
  removedAt: string;
  removedInWeek: number;
  // The first week whose recipient is one payment short (a newcomer pays it as a catch-up).
  firstShortWeek: number;
  // DECIDING: the creator is choosing. INVITE / PUBLIC: open to an invited / any verified member.
  // FOLLOWER: creator pools, open to the next follower who joins through the creator's link.
  status: 'DECIDING' | 'INVITE' | 'PUBLIC' | 'FOLLOWER' | 'FILLED' | 'CLOSED';
  // Undecided by then: listed publicly.
  decideBy: string;
  decidedByUserId?: string;
  decidedByName?: string;
  decidedAt?: string;
  filledByUserId?: string;
  filledByName?: string;
  filledAt?: string;
  closedAt?: string;
  closedReason?: 'NO_REPLACEMENT' | 'TOO_LATE' | 'POD_ENDED' | 'ENROLLMENT_CLOSED';
}

export interface FeeBillingMethod {
  status: 'ACTIVE' | 'PENDING' | 'FAILED' | 'REMOVED';
  kind: 'CARD' | 'BANK';
  stripeCustomerId?: string;
  paymentMethodId?: string;
  mandateId?: string;
  setupIntentId?: string;
  brand?: string;
  bankName?: string;
  last4?: string;
  addedAt: string;
}

// One MutualPool fee on a Direct Pay payment: the payer's 5% (PAYMENT, older
// pods), the recipient's 10% (PAYOUT), or the 5% safety-net fee (SAFETY_NET).
// Billed through Stripe weekly.
export interface DirectPayFee {
  id: string;
  userId: string;
  userName: string;
  podId: string;
  podName: string;
  cycleWeek: number;
  paymentId: string;
  // SAFETY_NET: the 5% safety-net fee on one payment, billed after its week.
  kind: 'PAYMENT' | 'PAYOUT' | 'SAFETY_NET';
  rate: number;
  baseUsd: number;
  amountUsd: number;
  status: 'UNBILLED' | 'BILLING' | 'PAID' | 'WAIVED';
  chargeId?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
  waivedReason?: string;
}

export type DirectPayFeeModel = 'PER_PAYMENT' | 'SAFETY_NET';

// A member repaying what the safety net covered for a payment they missed
// (SAFETY_NET_SPEC.md section 6). The safety-net fee itself is a DirectPayFee.
export interface SafetyNetCharge {
  id: string;
  // Repaying what the safety net covered (the safety-net fee itself is a DirectPayFee).
  kind: 'REPAYMENT';
  userId: string;
  userName: string;
  podId?: string;
  podName?: string;
  amountUsd: number;
  refundedUsd: number;
  method: 'CARD' | 'BANK';
  last4?: string;
  status: 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'NEEDS_REVIEW';
  trigger: 'AUTO' | 'MEMBER';
  stripePaymentIntentId?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
  settledAt?: string;
}

// A payment from the safety net to a recipient whose payment was missed.
export interface SafetyNetPayout {
  id: string;
  podId: string;
  podName: string;
  cycleWeek: number;
  paymentId: string;
  recipientUserId: string;
  recipientName: string;
  payerUserId: string;
  payerName: string;
  defaultId?: string;
  grossUsd: number;
  platformFeeUsd: number;
  netUsd: number;
  status: 'AWAITING_ACCOUNT' | 'PROCESSING' | 'PAID' | 'WITHHELD' | 'NEEDS_REVIEW';
  // Stripe idempotency key for the current attempt (a new one only after a clear refusal).
  transferKey: string;
  attempts: number;
  transferId?: string;
  lastAttemptAt?: string;
  firstAttemptAt?: string;
  failureReason?: string;
  // Clear refusals other than a low Stripe balance; review after MAX_REFUSALS.
  refusals?: number;
  withheldReason?: string;
  lastReminderAt?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

// One movement in or out of the safety net. The balance is their sum.
export interface SafetyNetEntry {
  id: string;
  kind: 'FEE_IN' | 'REFUND' | 'PAYOUT' | 'RECOVERY' | 'SEED' | 'ADJUSTMENT';
  amountUsd: number; // signed: + into the safety net, - out of it
  podId?: string;
  userId?: string;
  ref?: string;
  note?: string;
  by?: string;
  at: string;
}

export interface SafetyNetSettings {
  id: 'settings';
  // Admins are alerted when the balance falls below this (0 = largest active worst case).
  lowBalanceAlertUsd: number;
  lastLowAlertAt?: string;
  lastLowAlertBalanceUsd?: number;
  // Last alert that MutualPool's Stripe balance was too low to send a payout.
  lastStripeLowAlertAt?: string;
}

export interface DirectPayFeeCharge {
  id: string;
  userId: string;
  userName: string;
  feeIds: string[];
  amountUsd: number;
  // NONE: there was no payment method on file to charge.
  method: 'CARD' | 'BANK' | 'NONE';
  last4?: string;
  status: 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'NEEDS_REVIEW' | 'RETURNED';
  trigger: 'WEEKLY' | 'RETRY' | 'MEMBER';
  stripePaymentIntentId?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
  settledAt?: string;
}

export interface DepositDefault {
  id: string;
  podId: string;
  podName: string;
  userId: string;
  userName: string;
  cycleWeek: number;
  depositTierUsd: number;
  trigger: DepositDefaultTrigger;
  // Who fronted the missed deposit (owed back to the platform).
  bufferCoveredUsd: number;   // pod contingency buffer (welcome match)
  escrowCoveredUsd: number;   // platform system escrow
  // Nobody fronted it: that week's pot was short.
  potShortfallUsd: number;
  // Deposits still owed under the Pod Agreement when a member who already
  // received the pot is removed (the payout-then-default case).
  remainingObligationUsd: number;
  owedUsd: number;
  recoveredUsd: number;
  // Recovered money that has not been fronted by anyone yet: bridges the pod's
  // pot one deposit per week (see the Thursday sweep).
  reserveUsd: number;
  recoveries: Array<{ at: string; amountUsd: number; source: DefaultRecoverySource; ref?: string }>;
  status: DepositDefaultStatus;
  memberRemoved: boolean;
  payoutReceivedUsd: number;
  writeOffReason?: string;
  // Last pod cycle week in which the reserve bridged a deposit (one bridge per week).
  lastBridgedCycleWeek?: number;
  // Default controls (src/server/defaultControls.ts): the member and the rest of
  // the pod are told at once; if nothing is paid by removalDueAt the member is
  // removed from the pod, their account is restricted and collection starts.
  memberNotifiedAt?: string;
  podNotifiedAt?: string;
  removalDueAt?: string;
  autoRemovedAt?: string;
  collectionStartedAt?: string;
  secondDefaultNoticeAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Custody: where member money actually sits (src/server/custody.ts).
//   ledger  - the in-memory ledger is the only record (demo / pre-launch)
//   column  - every member, pod and platform balance is a real bank account at
//             Column; ledger moves are settled as Column book transfers.
// ---------------------------------------------------------------------------
export type CustodyProviderName = 'ledger' | 'column';
export type MemberCustodyStatus = 'PENDING' | 'VERIFIED' | 'MANUAL_REVIEW' | 'DENIED' | 'FROZEN';
export interface EarningsDepositRecord {
  lastAt: string;
  lastAmountUsd: number;
  count: number;
  /** Who sent the last deposit, when the bank told us (company name or ACH description). */
  lastSource?: string;
  /** Gig platform recognised on the last deposit (see src/server/earnings.ts). */
  lastPlatform?: string;
  /** Every gig platform whose payouts have arrived, so the member can see which are switched over. */
  platforms?: string[];
}

/** Premium perks: unlocked by good standing in a pod (src/server/premium.ts). */
export interface PremiumStatus {
  active: boolean;
  /** On-time weekly deposits in a row (capped at `required`), from the member's best pod. */
  onTimeDeposits: number;
  required: number;
  podId?: string;
  podName?: string;
  /** Why it isn't active: no active pod, behind on a deposit, or still building the streak. */
  reason?: 'NO_ACTIVE_POD' | 'BEHIND' | 'BUILDING';
}

// --- Bank payments (provider-neutral rail, src/server/bankRail.ts) ------------
/** A member's Astra connection. Tokens are AES-GCM encrypted (never sent to the client). */
export interface AstraMemberState {
  astraUserId: string;
  /** Astra user status: only 'approved' users can move money. */
  status: 'approved' | 'pending' | 'retry' | 'document' | 'suspended' | 'rejected' | 'closed';
  accessTokenEnc: string;
  accessTokenExpiresAt: string;
  refreshTokenEnc: string;
  /** Refresh tokens last 10 days; renewed weekly and on every use. */
  refreshTokenExpiresAt: string;
  /** The member's linked bank account (Astra account id) used for debits and payouts. */
  accountId?: string;
  bankName?: string;
  bankMask?: string;
  connectedAt: string;
  updatedAt: string;
}

export type RailTransferKind = 'CONTRIBUTION' | 'RESERVE_COVER';
export type RailTransferStatus = 'pending' | 'processed' | 'failed' | 'cancelled';

export interface RailTransfer {
  id: string;
  /** Provider that moved the money (e.g. 'astra'). */
  provider: string;
  /** The provider's id for the transfer. */
  providerRef: string;
  kind: RailTransferKind;
  status: RailTransferStatus;
  /** Amount moved from the source (a contribution includes the reserve fee). */
  amountUsd: number;
  /** Non-refundable 5% fee that funds MutualPool's reserve. */
  reserveFeeUsd: number;
  /** MutualPool's fee on the payout (10% of the contribution). */
  platformFeeUsd: number;
  payerUserId?: string;
  recipientUserId: string;
  podId: string;
  cycleWeek: number;
  failureCode?: string;
  failureReason?: string;
  /** CONTRIBUTION that failed: the RESERVE_COVER transfer that paid the recipient instead. */
  coveredByTransferId?: string;
  /** RESERVE_COVER: the failed contribution it replaced. */
  coversTransferId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberCustody {
  provider: 'column';
  entityId: string;
  bankAccountId: string;
  accountNumberId: string;
  accountNumberLast4: string;
  routingNumber: string;
  status: MemberCustodyStatus;
  // External bank linked for ACH funding and withdrawals.
  counterpartyId?: string;
  counterpartyLast4?: string;
  counterpartyName?: string;
  counterpartyRoutingNumber?: string;
  counterpartyLinkedAt?: string;
  // Set when a linked bank replaced an earlier one (withdrawals to a new bank
  // wait a few days for creator-pool members and creators).
  counterpartyChangedAt?: string;
  // The linked bank accepts RTP/FedNow: withdrawals land in seconds instead of by ACH.
  realtimeEligible?: boolean;
  counterpartyBankName?: string;
  createdAt: string;
  updatedAt: string;
}
export interface PodCustody {
  provider: 'column';
  bankAccountId: string;
  accountNumberId: string;
  createdAt: string;
}
// Platform-owned Column accounts. One document, id 'platform'.
export interface CustodySettings {
  id: 'platform';
  entityId: string;
  operatingAccountId: string;      // float: card top-ups fronted, recoveries, reserves
  operatingAccountNumberId?: string;
  escrowAccountId: string;         // System Deposits Escrow: bridges missed deposits
  revenueAccountId: string;        // fees
  webhookEndpointId?: string;
  processedEventIds?: string[];    // recent Column event ids (idempotent webhooks)
  updatedAt: string;
}
export type CustodyAccountRef =
  | { kind: 'member'; userId: string }
  | { kind: 'pod'; podId: string }
  | { kind: 'platform'; account: 'operating' | 'escrow' | 'revenue' }
  | { kind: 'external'; label: string };   // outside Column: a member's own bank, Stripe
export type CustodyPurpose =
  | 'DEPOSIT' | 'DEPOSIT_FEE' | 'PAYOUT' | 'PAYOUT_FEE' | 'HOST_REWARD' | 'WELCOME_MATCH'
  | 'ESCROW_BRIDGE' | 'ESCROW_REPAYMENT' | 'BUFFER_RESTORE' | 'RESERVE_BRIDGE'
  | 'BUFFER_CONTRIBUTION' | 'BUFFER_REFUND'
  | 'HARDSHIP_ADVANCE' | 'HARDSHIP_REPAYMENT' | 'COVER_SHARE' | 'COLLECTION'
  | 'TOPUP' | 'WITHDRAWAL' | 'ADJUSTMENT';
export type CustodyMovementStatus = 'PENDING' | 'SETTLED' | 'FAILED' | 'RETURNED';
// One money movement. In ledger mode it is a record; in column mode it is
// executed as a book transfer (or tracked as an ACH transfer) at Column.
export interface CustodyMovement {
  id: string;
  from: CustodyAccountRef;
  to: CustodyAccountRef;
  amountUsd: number;
  purpose: CustodyPurpose;
  description: string;
  refs: { podId?: string; userId?: string; cycleWeek?: number; depositId?: string; withdrawalId?: string; stripeRef?: string; defaultId?: string; requestId?: string };
  provider: CustodyProviderName;
  status: CustodyMovementStatus;
  columnTransferId?: string;
  columnTransferKind?: 'book' | 'ach' | 'realtime';
  attempts: number;
  lastError?: string;
  createdAt: string;
  settledAt?: string;
  updatedAt: string;
}

// An account limited because of an unsettled deposit default: no creating or
// joining pods, no swaps, votes or hardship requests until every default is
// paid in full, at which point the account is restored automatically.
export interface AccountRestriction {
  status: 'RESTRICTED';
  reason: 'DEPOSIT_DEFAULT';
  since: string;
  defaultIds: string[];
  owedUsd: number;
}

// Opened when two or more members of one pod have unsettled defaults. The
// members not in default decide: pause the pod, or keep going and split the
// missing deposits among themselves each week until the defaults are settled.
export type PodPauseVoteChoice = 'PAUSE' | 'COVER';
export type PodReplacementVoteChoice = 'OPEN' | 'KEEP';
export interface PodReplacementVote {
  id: string;
  openedAt: string;
  closesAt: string;
  removedUserId: string;
  removedUserName: string;
  eligibleVoterIds: string[];
  votes: Record<string, PodReplacementVoteChoice>;
  status: 'OPEN' | 'RESOLVED';
  outcome?: PodReplacementVoteChoice;
  resolvedAt?: string;
}
export interface PodPauseVote {
  id: string;
  openedAt: string;
  closesAt: string;
  defaultIds: string[];
  defaulterUserIds: string[];
  eligibleVoterIds: string[];
  votes: Record<string, PodPauseVoteChoice>;
  status: 'OPEN' | 'RESOLVED';
  outcome?: PodPauseVoteChoice;
  resolvedAt?: string;
}

// NEEDS_REVIEW: Stripe gave an ambiguous answer (timeout/outage); an admin must
// confirm in the Stripe dashboard whether the debit exists before retrying.
export type AchCollectionStatus = 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'RETURNED' | 'NEEDS_REVIEW';

// One ACH debit against a member's mandate, initiated by an admin for a default.
export interface AchCollection {
  id: string;
  defaultId: string;
  userId: string;
  podId: string;
  amountUsd: number;
  status: AchCollectionStatus;
  stripePaymentIntentId?: string;
  stripeMandateId?: string;
  bankLast4?: string;
  failureReason?: string;
  initiatedByUserId: string;
  initiatedByName: string;
  createdAt: string;
  updatedAt: string;
  settledAt?: string;
}

export type PodDetailTab = 'rotation' | 'circle' | 'deposits' | 'reprioritize' | 'audit' | 'hardship' | 'activity' | 'payments';

export type HardshipRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAID_OFF';

export interface HardshipFundRequest {
  id: string;
  podId: string;
  podName: string;
  userId: string;
  userName: string;
  creatorUserId: string;
  depositAmount: number;
  feeAmount: number;
  totalPayoffAmount: number;
  status: HardshipRequestStatus;
  requestedAt: string;
  approvedAt?: string;
  approvedByUserId?: string;
  approvedCycleWeek?: number;
  rejectedAt?: string;
  rejectedByUserId?: string;
  rejectionReason?: string;
  paidOffAt?: string;
  reason?: string;
  // Advisory fraud-risk assessment shown to the reviewing admin (src/server/hardshipRisk.ts).
  riskScore?: number;
  riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  riskReasons?: string[];
}

export type CycleStatus = 'COLLECTING' | 'PAID_OUT' | 'DELINQUENT_GAP' | 'FAILED';

export interface WeeklyCycle {
  id: string;
  podId: string;
  weekNumber: number;
  recipientUserId: string;
  recipientDisplayName: string;
  totalPoolAmount: number;
  stripeTransferId?: string;
  status: CycleStatus;
  payoutClaimStatus?: PayoutClaimStatus;
  dueDate: string;
  processedAt?: string;
}

export interface Deposit {
  id: string;
  membershipId: string;
  podId: string;
  cycleId: string;
  userId: string;
  userName: string;
  amount: number;
  stripePaymentId: string;
  status: 'COMPLETE' | 'PENDING' | 'FAILED' | 'REFUNDED';
  createdAt: string;
  scheduledSweepType?: 'THURSDAY_AUTOMATED' | 'MANUAL_DEPOSIT';
}

export interface PaymentHistoryItem {
  id: string;
  type: 'DEPOSIT' | 'PAYOUT';
  podId: string;
  podName: string;
  amount: number;
  status: 'COMPLETED' | 'PENDING' | 'FAILED';
  date: string;
  formattedDate?: string;
  cycleWeek?: number;
  stripePaymentId?: string;
  stripeTransferId?: string;
  description: string;
  paymentMethod?: string;
}

export type SettlementPhase = 'COLLECTION_PENDING' | 'SETTLEMENT_BUFFER' | 'PAYOUT_DISBURSING';

export interface PlatformScheduleStatus {
  weeklyDepositDay: 'THURSDAY';
  weeklyDepositTime: '12:00 AM';
  weeklyPayoutDay: 'FRIDAY';
  weeklyPayoutTime: '12:00 AM';
  timezone: string;
  nextDepositDate: string;
  nextPayoutDate: string;
  msUntilNextDeposit: number;
  msUntilNextPayout: number;
  currentPhase: SettlementPhase;
  phaseLabel: string;
  phaseDescription: string;
  lastThursdaySweepAt?: string;
  lastFridaySweepAt?: string;
  activePodsCount: number;
  totalWeeklyTargetVolumeUsd: number;
}

export interface SweepExecutionResult {
  sweepType: 'THURSDAY_DEPOSITS' | 'FRIDAY_PAYOUTS';
  executedAt: string;
  success: boolean;
  activePodsEvaluated: number;
  totalTransactionsCount: number;
  totalVolumeUsd: number;
  failedCount: number;
  details: string[];
}

export type ReprioritizationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ReprioritizationRequest {
  id: string;
  podId: string;
  membershipId: string;
  requesterUserId: string;
  requesterName: string;
  currentRotationIndex: number;
  desiredRotationIndex: number;
  reason: string;
  status: ReprioritizationStatus;
  votesFor: number;
  votesAgainst: number;
  quorumNeeded: number;
  votedUserIds: string[];
  createdAt: string;
  decidedAt?: string;
}

export type SwapRequestStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXECUTED';

export interface SwapRequest {
  id: string;
  podId: string;
  podName: string;
  requesterUserId: string;
  requesterName: string;
  requesterSlot: number;
  targetUserId: string;
  targetName: string;
  targetSlot: number;
  status: SwapRequestStatus;
  createdAt: string;
  updatedAt: string;
  note?: string;
}

export type NotificationType = 
  | 'SWAP_EXECUTED' 
  | 'SWAP_REQUESTED' 
  | 'SWAP_ACCEPTED' 
  | 'SWAP_DECLINED' 
  | 'HARDSHIP_REQUESTED' 
  | 'HARDSHIP_APPROVED' 
  | 'HARDSHIP_REJECTED' 
  | 'POD_JOINED' 
  | 'PAYOUT_READY' 
  | 'PAYOUT_RECEIVED'
  | 'DEPOSIT_REMINDER' 
  | 'DEPOSIT_DUE'
  | 'DEPOSIT_CONFIRMED'
  | 'PAYMENT_FAILED'
  | 'POD_MEMBER_DEFAULT'
  | 'ACCOUNT_RESTRICTED'
  | 'ACCOUNT_RESTORED'
  | 'POD_PAUSE_VOTE'
  | 'POD_PAUSED'
  | 'POD_RESUMED'
  | 'POD_REPLACEMENT_VOTE'
  | 'POD_COMPLETED'
  | 'STATUS_CHANGE'
  | 'GENERAL';

export interface AppNotification {
  id: string;
  userId: string;
  senderUserId?: string;
  senderName?: string;
  podId?: string;
  podName?: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: string;
  podId?: string;
  actorId: string;
  actorName: string;
  action: 
    | 'POD_CREATED'
    | 'HOSTED_POD_CREATED'
    | 'HERO_CAMPAIGN_UPDATED'
    | 'SAVINGS_RANGE_UPDATED'
    | 'AGREEMENT_SIGNED'
    | 'ROTATION_LOCKED'
    | 'DEPOSIT_COMPLETED'
    | 'PAYOUT_EXECUTED'
    | 'REPRIORITIZATION_REQUESTED'
    | 'REPRIORITIZATION_VOTED'
    | 'SLOT_SWAP_EXECUTED'
    | 'KYC_VERIFIED'
    | 'BANK_LINKED'
    | 'USER_REGISTERED'
    | 'WEBHOOK_EVENT'
    | 'DELINQUENCY_HANDLED'
    | 'MEMBER_REMOVED'
    | 'TREASURY_WITHDRAWAL'
    | 'PERK_CREATED'
    | 'PERK_UPDATED'
    | 'PERK_STATUS_CHANGED'
    | 'PERK_DELETED'
    | 'WELCOME_MATCH_GRANTED'
    | 'CONTINGENCY_BUFFER_USED'
    | 'HARDSHIP_REQUESTED'
    | 'HARDSHIP_APPROVED'
    | 'HARDSHIP_REPAID'
    | 'HARDSHIP_REJECTED'
    | 'CAMPAIGN_AGREEMENT_RECORDED'
    | 'COURIER_GEAR_VERIFIED_PAYOUT'
    | 'AUTONOMOUS_STEWARDSHIP_ACTIVATED'
    | 'SYSTEM_ESCROW_DEPOSIT_DISBURSED'
    | 'CREATOR_HOST_REWARD_DISBURSED'
    | 'THURSDAY_AUTOMATED_DEPOSIT_SWEEP'
    | 'FRIDAY_AUTOMATED_PAYOUT_SWEEP'
    | 'CONTINGENCY_BUFFER_BRIDGED_DEPOSIT'
    | 'CONTINGENCY_BUFFER_REFUNDED'
    | 'DEPOSIT_DEFAULT_RECORDED'
    | 'DEFAULT_RECOVERY_APPLIED'
    | 'DEFAULT_RESERVE_BRIDGED_DEPOSIT'
    | 'DEFAULT_WRITTEN_OFF'
    | 'DEBIT_MANDATE_ACCEPTED'
    | 'DEBIT_MANDATE_REVOKED'
    | 'ACH_COLLECTION_INITIATED'
    | 'ACH_COLLECTION_SETTLED'
    | 'ACH_COLLECTION_FAILED'
    | 'MEMBER_AUTO_REMOVED'
    | 'ACCOUNT_RESTRICTED'
    | 'ACCOUNT_RESTORED'
    | 'POD_PAUSE_VOTE_OPENED'
    | 'POD_PAUSE_VOTED'
    | 'POD_PAUSED'
    | 'POD_RESUMED'
    | 'COVER_SHARE_CHARGED'
    | 'POD_REPLACEMENT_VOTE_OPENED'
    | 'POD_REPLACEMENT_VOTED'
    | 'POD_OPENED_TO_PUBLIC'
    | 'POD_COMPLETED'
    | 'POD_RENEWAL_CLOSED'
    | 'POD_RENEWED'
    | 'CUSTODY_ACCOUNT_OPENED'
    | 'CUSTODY_MOVEMENT_FAILED'
    | 'CUSTODY_ACH_SETTLED'
    | 'CUSTODY_ACH_RETURNED'
    | 'CREATOR_APPROVED'
    | 'CREATOR_SUSPENDED'
    | 'CREATOR_RESTORED'
    | 'CREATOR_ACCOUNT_CONNECTED'
    | 'CREATOR_POOL_OPENED'
    | 'PARTNER_APPROVED'
    | 'PARTNER_UPDATED'
    | 'CREATOR_POOL_CLOSED'
    | 'CREATOR_POOL_COMPLETED'
    | 'CREATOR_SEAT_TAKEN'
    | 'CREATOR_SEAT_RELEASED'
    | 'CREATOR_POD_STARTED'
    | 'CREATOR_SLOT_HELD'
    | 'CREATOR_SLOT_REMOVED'
    | 'CREATOR_ANNOUNCEMENT'
    | 'CREATOR_TAX_FORM_SUBMITTED'
    | 'CREATOR_TAX_EXPORT';
  detail: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type PerkCategory =
  | 'Quick Meals & Food Trucks'
  | 'Coffee & Rest Stops'
  | 'Tires & Roadside Repair'
  | 'Car Wash & Detailing'
  | 'Fuel Delivery & EV Charging'
  | 'Phone & Data Deals'
  | 'Massage & Body Care'
  | 'Fitness & Recovery'
  | 'Laundry & Dry Cleaning'
  | 'Parking & Tolls'
  | 'Bike & Scooter Service'
  | 'Gear & Safety Equipment'
  | 'Grooming & Haircuts'
  | 'Childcare & Pet Care';

export type PerkRedemptionType = 'CODE' | 'LINK' | 'VOUCHER' | 'PARTNER_API';

export type PerkStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'SUSPENDED';

export type PerkTier = 'STANDARD' | 'PREMIUM';

export interface Perk {
  id: string;
  title: string;
  category: PerkCategory;
  /** PREMIUM perks unlock for members who route earnings into their MutualPool account (see premium status). */
  tier?: PerkTier;
  /** Set by the API for the requesting member: true when a PREMIUM perk is not unlocked for them. */
  locked?: boolean;
  provider: string;
  description: string;
  valueBadge: string;
  redemptionType: PerkRedemptionType;
  redemptionData: string;
  eligibility?: string;
  submittedBy?: string;
  submittedByUserId?: string;
  status: PerkStatus;
  iconName: string;
  imageUrl?: string;
  logoUrl?: string;
  redeemedCount: number;
  partnerEmail?: string;
  partnerNotes?: string;
}

export interface Redemption {
  id: string;
  userId: string;
  perkId: string;
  perkTitle: string;
  redeemedAt: string;
  codeOrLink: string;
}

export function mergeMembers(members1: PodMembership[] = [], members2: PodMembership[] = []): PodMembership[] {
  const result: PodMembership[] = [];

  const findIndex = (m: PodMembership) => {
    return result.findIndex(existing => {
      if (m.id && existing.id && m.id.trim() === existing.id.trim()) return true;
      if (m.userId && existing.userId && m.userId.trim() === existing.userId.trim()) return true;
      if (m.displayName && existing.displayName && m.displayName.trim().toLowerCase() === existing.displayName.trim().toLowerCase()) return true;
      if ((m as any).email && (existing as any).email && (m as any).email.trim().toLowerCase() === (existing as any).email.trim().toLowerCase()) return true;
      return false;
    });
  };

  for (const m of [...members1, ...members2]) {
    if (!m) continue;
    const idx = findIndex(m);
    if (idx === -1) {
      result.push({ ...m });
    } else {
      const existing = result[idx];
      result[idx] = {
        ...existing,
        ...m,
        id: existing.id || m.id,
        userId: existing.userId || m.userId,
        displayName: m.displayName || existing.displayName,
        agreementSignedAt: m.agreementSignedAt || existing.agreementSignedAt,
        agreementSignatureName: m.agreementSignatureName || existing.agreementSignatureName,
        hasReceivedPayout: m.hasReceivedPayout || existing.hasReceivedPayout,
      };
    }
  }

  return result.sort((a, b) => (a.rotationIndex ?? 0) - (b.rotationIndex ?? 0));
}

export function mergePodObjects(p1: Pod, p2: Pod): Pod {
  const cleanP2: Partial<Pod> = {};
  if (p2 && typeof p2 === 'object') {
    for (const [key, val] of Object.entries(p2)) {
      if (val !== undefined && val !== null) {
        (cleanP2 as any)[key] = val;
      }
    }
  }

  const mergedMembers = mergeMembers(p1.members || [], p2.members || []);
  const calculatedCount = mergedMembers.length;
  const storedCount = Math.max(p1.memberCount || 0, p2.memberCount || 0, cleanP2.memberCount || 0, calculatedCount);

  return {
    ...p1,
    ...cleanP2,
    id: cleanP2.id || p1.id,
    name: cleanP2.name || p1.name || 'Savings Circle',
    status: cleanP2.status || p1.status || 'FORMING',
    members: mergedMembers,
    memberCount: Math.max(1, storedCount),
    // The newer copy's own figure: never assume a week is fully collected.
    currentWeeklyCollected: cleanP2.currentWeeklyCollected ?? p1.currentWeeklyCollected ?? 0,
  };
}

export const DEMO_POD_IDS = new Set<string>([
  'pod_metro_riders_20',
  'pod_national_starter_50',
  'pod_veteran_fleet_100',
]);

export function isDemoPod(p: any): boolean {
  if (!p) return true;
  const pod = (p.pod && p.pod.id) ? p.pod : p;
  if (!pod || !pod.id) return true;
  if (DEMO_POD_IDS.has(pod.id)) return true;
  if (pod.name && typeof pod.name === 'string' && (
    pod.name.includes('National Gig Starter Pod') ||
    pod.name.includes('Veteran Fleet Mutual Pool') ||
    pod.name.includes('Metro Delivery Riders Pod')
  )) {
    return true;
  }
  return false;
}

export interface AdvertiserInquiry {
  id: string;
  brandName: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  websiteUrl?: string;
  targetMarkets: string[];
  campaignObjective: string;
  estimatedBudget: string;
  fleetSizeTarget: number;
  campaignDurationWeeks: number;
  apparelTypes: string[];
  customNotes?: string;
  submittedAt: string;
  status: 'NEW' | 'CONTACTED' | 'PROPOSAL_SENT' | 'ACTIVE';
  /** What the brand wants printed (logo, name, message, contact details). */
  brandKit?: import('./lib/brandKit').BrandKit;
  /** The gear design made from it when the brand was approved. */
  gearDesignId?: string;
}

export interface AdCampaign {
  id: string;
  title: string;
  brandName: string;
  brandLogo?: string;
  brandColor?: string;
  description: string;
  bannerUrl?: string;
  targetMetro: string;
  deliveryPlatforms: string[];
  dailyPayout: number;
  weeklyEstimatedEarnings: number;
  maxCouriersTarget: number;
  activeCouriersCount: number;
  durationWeeks: number;
  startDate?: string;
  endDate?: string;
  impressionsTarget?: number;
  currentImpressions?: number;
  payoutTerms?: string;
  gearRequired: string[];
  requirements: string[];
  // 'pending': submitted by an advertiser, not yet approved by MutualPool.
  // Couriers only see 'recruiting' and 'active' campaigns.
  status: 'pending' | 'recruiting' | 'active' | 'completed' | 'paused' | 'rejected';
  createdAt?: string;
  createdByUserId?: string;
  approvedAt?: string;
  approvedByUserId?: string;
  rejectionReason?: string;
  // Lifecycle (src/server/campaignLifecycle.ts): the advertiser launches,
  // pauses, resumes and ends the campaign; it ends by itself at endsAt.
  launchedAt?: string;
  endsAt?: string;
  pausedAt?: string;
  completedAt?: string;
  endedReason?: 'ADVERTISER' | 'ADMIN' | 'SCHEDULE';
  endEmailSentAt?: string;
  /** Shift pay the advertiser has funded, recorded by an admin. Couriers are paid
   *  by Stripe transfer only up to this amount (src/server/shiftPayouts.ts). */
  payoutBudgetUsd?: number;
  payoutBudgetUpdatedAt?: string;
  payoutBudgetUpdatedBy?: string;
  /** Read-only, computed for admins and the campaign owner. */
  payoutsUsedUsd?: number;
  payoutsOwedUsd?: number;
  payoutBudgetLeftUsd?: number | null;
}

export interface CourierCampaignParticipation {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  campaignId: string;
  campaignTitle: string;
  brandName: string;
  dailyRate: number;
  totalEarningsAccumulated: number;
  status: 'applied' | 'approved' | 'active' | 'completed' | 'paused';
  apparelDeliveryStatus: 'processing' | 'shipped' | 'delivered';
  /** Set by MutualPool when the gear ships (never made up on the device). */
  apparelShipmentTracking?: string;
  apparelCarrier?: string;
  apparelTrackingUrl?: string;
  gearDeliveryAddress?: {
    street: string;
    city: string;
    state: string;
    zipCode: string;
  };
  gearSizes?: {
    jacketSize: string;
    shirtSize: string;
  };
  enrolledAt: string;
}

export interface PhotoSpotCheck {
  id: string;
  timestamp: string; // e.g. "1:42 PM"
  promptedAt: number; // epoch ms
  respondedAt?: number; // epoch ms
  status: 'PENDING' | 'VERIFIED' | 'MISSED' | 'REJECTED';
  photoUrl?: string;
  locationLabel?: string;
  responseWindowSeconds: number; // e.g. 300 (5 mins)
  secondsToRespond?: number;
}

export interface ActiveShiftSession {
  id: string;
  campaignId: string;
  campaignTitle: string;
  brandName: string;
  brandColor?: string;
  dailyRate: number;
  targetMetro: string;
  platform: 'DoorDash' | 'UberEats' | 'Grubhub' | 'Instacart' | 'Relay' | 'Postmates';
  courierId: string;
  courierName: string;
  startedAt: number; // epoch ms
  startFormatted: string; // e.g. "12:15 PM"
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  currentMiles: number;
  estimatedImpressions: number;
  spotChecks: PhotoSpotCheck[];
  activePrompt?: PhotoSpotCheck | null;
  // Future checks are scheduled by the server; only their number is shared.
  checksRemaining?: number;
  neighborhood: string;
  lastGpsPing?: {
    neighborhood: string;
    speedMph: number;
    accuracyMeters: number;
    heading: string;
  };
}

export type GearVerificationStatus = 'PENDING_VERIFICATION' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED';

export interface VisionVerificationResult {
  matched: boolean;
  confidenceScore: number;
  detectedBrand: string;
  expectedBrand: string;
  matchedCampaignTitle?: string;
  gearItemsDetected?: string[];
  visualFindings: string;
  decisionReason: string;
  status: 'VERIFIED' | 'REJECTED';
  modelUsed?: string;
  comparedAt?: string;
}

export interface CourierGearItemCheck {
  itemName: string;
  isEquipped: boolean;
  photoUrl?: string;
}

export interface CourierGearVerification {
  id: string;
  shiftId: string;
  courierId: string;
  campaignId: string;
  verifiedAt?: string;
  status: GearVerificationStatus;
  gearItems: CourierGearItemCheck[];
  overallPhotoUrl?: string;
  checklistCompleted: boolean;
  complianceScore: number; // 0-100
  verifiedBy?: string;
  visionResult?: VisionVerificationResult;
}

export interface CampaignShiftLog {
  id: string;
  campaignId: string;
  campaignTitle: string;
  brandName: string;
  courierId: string;
  courierName: string;
  courierAvatar?: string;
  platform: 'DoorDash' | 'UberEats' | 'Grubhub' | 'Instacart' | 'Relay' | 'Postmates';
  metro: string;
  neighborhood: string;
  date: string;
  startTime: string;
  endTime: string;
  durationHours: number;
  milesTraveled: number;
  estimatedImpressions: number;
  courierPayoutEarned: number;
  verifiedGps: boolean;
  verifiedPhoto: boolean;
  gearVerificationStatus?: GearVerificationStatus;
  gearVerification?: CourierGearVerification;
  payoutStatus?: 'PENDING_GEAR_VERIFICATION' | 'PROCESSING' | 'PAID' | 'WITHHELD' | 'NEEDS_REVIEW';
  payoutTransferId?: string;
  spotChecks?: PhotoSpotCheck[];
  spotChecksCount?: number;
  spotChecksVerified?: number;
  complianceScore: number; // 0-100
  notes?: string;
}

export interface CampaignDailyMetric {
  date: string;
  dayLabel: string;
  impressions: number;
  activeCouriers: number;
  shiftsCompleted: number;
  spend: number;
}

export interface CampaignZoneMetric {
  zoneName: string;
  metro: string;
  activeCouriers: number;
  impressions: number;
  footTrafficScore: string;
  popularPlatform: string;
}

export type ChatMessageType = 'TEXT' | 'SWAP_OFFER' | 'POD_ANNOUNCEMENT' | 'SYSTEM';

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderPlatform?: GigPlatform | string;
  recipientId?: string;
  podId?: string;
  content: string;
  type?: ChatMessageType;
  createdAt: string;
  readBy: string[];
  metadata?: Record<string, unknown>;
}

export interface ChatParticipant {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  platform?: GigPlatform | string;
  isOnline?: boolean;
}

export interface ChatThread {
  id: string;
  type: 'DIRECT' | 'POD';
  name: string;
  avatar?: string;
  participantIds: string[];
  participantProfiles?: ChatParticipant[];
  podId?: string;
  podName?: string;
  lastMessage?: {
    content: string;
    senderName: string;
    senderId: string;
    createdAt: string;
  };
  unreadCount?: number;
  updatedAt: string;
  isOnline?: boolean;
}

// ==========================================
// FOURTHWALL SPONSORED APPAREL GEAR TYPES
// ==========================================

export type GearProductType = 
  | 'WINDBREAKER' 
  | 'HOODIE' 
  | 'DELIVERY_BAG' 
  | 'FLEET_POLO' 
  | 'COURIER_CAP';

export type GearPrintZone = 
  | 'FRONT_CHEST' 
  | 'BACK_FULL' 
  | 'LEFT_SLEEVE' 
  | 'RIGHT_SLEEVE' 
  | 'FRONT_FLAP' 
  | 'CROWN';

export type GearColor = 
  | 'BLACK' 
  | 'NAVY' 
  | 'NEON_LIME' 
  | 'STEALTH_CHARCOAL' 
  | 'SAFETY_ORANGE' 
  | 'WHITE';

export type GearDesignStatus = 
  | 'DRAFT' 
  | 'PENDING_APPROVAL' 
  | 'APPROVED' 
  | 'DISPATCHED_TO_FOURTHWALL' 
  | 'PRINTING' 
  | 'COMPLETED' 
  | 'REJECTED'
  | 'CANCELLED';

export interface GearDesignZoneConfig {
  zone: GearPrintZone;
  label: string;
  sponsorMessage: string;
  subMessage?: string;
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  textColor: string;
  badgeStyle: 'NONE' | 'OUTLINED' | 'HIGH_VIS_BOX' | 'REFLECTIVE_SHIELD';
  logoBadgeUrl?: string;
  active: boolean;
  qrCodeUrl?: string;
  qrCodeEnabled?: boolean;
  qrCodePosition?: 'NEXT_TO_TEXT' | 'ABOVE_TEXT' | 'BELOW_TEXT';
  // AI art direction chosen in Gear Studio (src/lib/gearArtSpec.ts). When set,
  // the print file is drawn from it instead of fontSize/textColor/badgeStyle.
  artDirection?: import('./lib/gearArtSpec').ZoneArtSpec;
  // AI illustration chosen in Gear Studio (src/server/gearIllustration.ts):
  // printed with the words in the same print area.
  illustrationId?: string;
  // The brand's own details (Partner Promo Apparel page). When set, the front
  // prints its logo and name, the back its message and contact circles.
  brandKit?: import('./lib/brandKit').BrandKit;
  // MutualPool's standard sleeve: "Advertise with us", QR code and both logos.
  brandSleeve?: boolean;
}

export interface GearCatalogItem {
  type: GearProductType;
  name: string;
  category: string;
  description: string;
  availableColors: GearColor[];
  supportedZones: {
    zone: GearPrintZone;
    label: string;
    maxCharacters: number;
    dimensions: string;
  }[];
  materialSpec: string;
}

// Which Fourthwall product template a gear type is printed on (set by an admin
// in Fourthwall setup; see src/server/gearFulfillment.ts). id = gear type.
export interface FourthwallGearSetup {
  id: GearProductType;
  templateId: string;
  templateName: string;
  templateBrand?: string;
  minimumOrder?: number;
  regions: { region: string; name: string; method?: string }[];
  templateColors: string[];
  zoneRegions: Partial<Record<GearPrintZone, string>>;
  regionSizes: Record<string, { width: number; height: number }>;
  colorMap: Partial<Record<GearColor, string>>;
  /** What one unit costs MutualPool at Fourthwall (before shipping). */
  unitCostUsd?: number;
  /** What sponsors pay per unit; unset = cost plus the default markup (src/server/gearPricing.ts). */
  sponsorPriceUsd?: number;
  updatedAt: string;
  updatedBy: string;
}

export interface GearDesignOrder {
  id: string;
  ownerUserId?: string;
  campaignId?: string;
  campaignTitle?: string;
  sponsorBrand: string;
  sponsorContactEmail: string;
  sponsorContactName: string;
  gearType: GearProductType;
  gearName: string;
  baseColor: GearColor;
  quantity: number;
  /** MutualPool's price to the sponsor per unit (not Fourthwall's cost). */
  unitCostUsd: number;
  /** unitCostUsd x quantity: what the sponsor pays for the gear. */
  totalEstimatedCostUsd: number;
  /** Admin only: Fourthwall's estimated cost per unit when the design was saved. */
  fourthwallUnitCostUsd?: number;
  zones: Record<string, GearDesignZoneConfig>;
  status: GearDesignStatus;
  submittedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  adminNotes?: string;
  // Fourthwall: the hidden product made on approval, then the order for it.
  fourthwallProductId?: string;
  fourthwallColorName?: string;
  fourthwallMockups?: string[];
  fourthwallOrderId?: string;
  fourthwallOrderNumber?: string;
  // Fourthwall's own order status (CONFIRMED, IN_PRODUCTION, SHIPPED, ...).
  fourthwallOrderStatus?: string;
  fourthwallOrderUpdatedAt?: string;
  fourthwallOrderCostUsd?: number;
  fourthwallOrderUnits?: number;
  fourthwallOrderSizes?: Record<string, number>;
  fourthwallShipToSummary?: string;
  // Saved before the order request is sent, cleared once Fourthwall answers.
  fourthwallOrderPlacing?: boolean;
  fourthwallOrderedBy?: string;
  fourthwallError?: string;
  /** @deprecated Fourthwall sends no tracking link; kept for old records. */
  fourthwallTrackingUrl?: string;
  fourthwallProductionStage?: 'SUBMITTED' | 'ARTWORK_VALIDATED' | 'PRINT_QUEUE' | 'IN_PRODUCTION' | 'FULFILLED' | 'CANCELLED';
  fourthwallRawResponse?: any;
  createdAt: string;
  updatedAt: string;
}



