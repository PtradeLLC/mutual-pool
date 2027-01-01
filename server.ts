import 'dotenv/config';
process.noDeprecation = true;
// An uncaught exception leaves in-memory state undefined: persist what we can and
// let the platform restart the instance.
process.on('uncaughtException', (err) => {
  console.error('[Process UncaughtException]', err);
  flushNow().finally(() => process.exit(1));
});
process.on('unhandledRejection', (reason) => {
  console.error('[Process UnhandledRejection]', reason);
});
import express from 'express';
type Request = express.Request;
type Response = express.Response;
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { PremiumStatus, PerkTier, 
  User, Pod, PodMembership, Perk, PerkStatus, AuditLogEntry, 
  ReprioritizationRequest, Deposit, WeeklyCycle, Redemption, InvitedContact,
  HardshipFundRequest, AppNotification, NotificationType, SwapRequest,
  PlatformScheduleStatus, SweepExecutionResult, PaymentHistoryItem,
  DepositDefault, DirectPayment, AchCollection, DefaultRecoverySource, DebitMandate, AdCampaign, AccountRestriction, PodPauseVoteChoice, PodPauseVote, PodReplacementVoteChoice, PodReplacementVote, CustodyMovement, CustodySettings, CustodyAccountRef, CustodyPurpose } from './src/types';
import {
  getNextThursdayMidnight,
  getNextFridayMidnight,
  getPlatformScheduleStatus,
  PLATFORM_SCHEDULE_CONFIG
} from './src/utils/platformSchedule';
import { 
  INITIAL_USERS, INITIAL_PODS, INITIAL_PERKS, INITIAL_AUDIT_LOGS 
} from './src/data/initialData';
import { getAuthAdmin, getMessagingAdmin } from './src/config/firebase';
import { addPushToken, removePushToken, sendPush, isValidPushToken } from './src/server/push';
import { appleAppSiteAssociation, androidAssetLinks, appReturnPage } from './src/server/appLinks';
import { type SavingsTip, type SavingsTipsSettings, type TipSlot, defaultSavingsTipsSettings, nextSlot, dueSlot, writeTip, checkTip, tipProviders, renderTipEmail, unsubscribeUrl, verifyUnsubscribeToken, DRAFT_LEAD_MS, LATE_SEND_WINDOW_MS } from './src/server/savingsTips';
import { IS_PRODUCTION, DEMO_MODE, DATA_DIR, assertProductionConfig, getAllowedOrigins, parseMoneyAmount, EARLY_SLOT_TENURE_DAYS, DEBIT_MANDATE_REQUIRED } from './src/server/runtime';
import { planRotation, findEarlySlotViolation, trustTier, trustLabel, potCapUsd, NEW_MEMBER_POT_CAP_USD, POT_CAP_LADDER_USD, earlySlotsNeedSeasoned, creatorTrustRank, creatorTrustLabel } from './src/server/rotation';
import { createStorageAdapter, storageConfigProblems } from './src/server/storage';
import { assessHardshipRisk } from './src/server/hardshipRisk';
import { generateSpotCheckSchedule, nextCheckAfter, MISSED_GRACE_MS, MAX_CHECKS_PER_SHIFT } from './src/server/shiftSchedule';
import { FEES, TERMS_VERSION, hasAcceptedCurrentTerms } from './src/lib/legal';
import { buildLegalDocument, renderLegalHtml } from './src/server/legalPages';
import { isTraditionId } from './src/data/roscaTraditions';
import { TREASURY_PROGRAM_ENABLED, sanitizeVoiceGuidePayload } from './src/lib/treasuryClaims';
import { registerCollection, hydrateFromStorage, isPersistenceEnabled, requestFlush, flushNow, persistNow, startAutoFlush, getPersistenceHealth, onBeforeShutdown } from './src/server/persistence';
import { sendEmail, getOutboundEmails, setOutboundEmails, getMailerStatus, escapeHtml } from './src/server/mailer';
import { reportIncident, recentIncidents, incidentCounts, noteAiFailure } from './src/server/alerts';
import { DEFAULT_REMOVAL_GRACE_MS, PAUSE_VOTE_DEFAULTERS, buildPauseVote, buildReplacementVote, coverShareUsd, defaultingUserIds, isUnsettled, removalDue, resolvePauseVote, resolveReplacementVote, tallyPauseVote, tallyReplacementVote } from './src/server/defaultControls';
import { normalizeInviteContact } from './src/lib/inviteContacts';
import { custodyMode, custodyStatus, fundFromBank, handleColumnEvent, initCustody, linkExternalBank, memberBalanceAtColumn, pendingMovements, provisionMemberAccount, recordMovement, rememberEvent, settlePendingMovements, withdrawToBank } from './src/server/custody';
import { verifyColumnSignature, getBankAccount as getColumnBankAccount } from './src/services/column';
import { dueSweeps, weekKeyFor, runId as sweepRunId, SweepRun, SweepType } from './src/server/sweepSchedule';
import { avatarUrlFor } from './src/utils/avatar';
import { apiRateLimiter, authRateLimiter, aiRateLimiter, publicFormRateLimiter, brandPreviewRateLimiter, brandLogoRateLimiter, moneyRateLimiter, countryContextMiddleware, validateCountryCurrency } from './src/middleware';
import { SUPPORTED_COUNTRIES, US_CONFIG } from './src/config/countries';
import { PaymentProviderFactory } from './src/services/payments/factory';
import {
  getStripe,
  createDepositPaymentIntent,
  createConnectOnboardingLink,
  createConnectAccount,
  createDepositCheckoutSession,
  transferToConnectedAccount,
  getOrCreateCustomer,
  createDebitMandateCheckoutSession,
  retrieveSetupIntentForSession,
  retrievePaymentMethod,
  createAchDebit,
  createFeeBillingCheckoutSession,
  createFeeCharge,
} from './src/services/stripe';
import Groq from 'groq-sdk';
import { openaiJsonReply, pickJson, parseGearVerdict, OPENAI_FAST_MODEL } from './src/server/openaiText';
import { speak, lainieVoice, VOICE_SAMPLE_RATE } from './src/server/openaiVoice';
import {
  setupWebSocketServer,
  configureChatManager,
  getThreadsForUser,
  getMessagesForThread,
  createMessage,
  markThreadMessagesAsRead,
  getOrCreateDirectThread,
  isThreadParticipant,
  ensureThreadForUser,
  getChatThreads,
  setChatThreads,
  getChatMessages,
  setChatMessages,
  pushToUser,
  postPodMessage,
} from './src/server/chatManager';
import { FOURTHWALL_GEAR_CATALOG, INITIAL_GEAR_DESIGNS } from './src/services/fourthwall';
import { createDemoFourthwall, createFourthwallClient, fourthwallConfigFromEnv, FourthwallApiError, FOURTHWALL_EXTERNAL_SOURCE, moneyValue, type FourthwallApi } from './src/server/fourthwallClient';
import { suggestSetup, applySetupOverrides, productProblem, explainOrderProblem, createProductForDesign, sizesForColor, orderItems, parseShipTo, externalOrderRequest, placeOrderOnce, recordOrder, applyOrderStatus, orderFromWebhook, findDesignForOrder } from './src/server/gearFulfillment';
import { GearDesignOrder, FourthwallGearSetup, PhotoSpotCheck, CampaignShiftLog, MIN_POD_SIZE, MAX_POD_SIZE, isValidPodSize, capFormingPodSize, MAX_UNLOCKED_POD_SIZE, higherTiersUnlocked, maxPodSizeOf } from './src/types';
import type { CreatorProfile, CreatorPool, CreatorWaitlistEntry, PartnerOrg, CreatorTaxForm, CreatorPoolCloseReason, SocialPlatform, TaxClassification, DebitAuthorizationEvidence } from './src/types';
import { SOCIAL_PLATFORMS } from './src/types';
import type { GearColor, GearPrintZone, GearDesignZoneConfig } from './src/types';
import sharp from 'sharp';
import { sanitizeArtSpec, GARMENT_HEX } from './src/lib/gearArtSpec';
import { designVariants } from './src/server/gearArtDirector';
import { renderDesignPng } from './src/server/gearDesigner';
import { renderZoneArtwork, renderZoneImage, catalogZonePixels, isPrintableQrUrl } from './src/server/gearArtwork';
import { renderBrandFront, renderBrandBack, setBrandLogoResolver, isPrintable } from './src/server/brandApparel';
import { processLogo, LogoError } from './src/server/brandLogo';
import { cleanBrandKit, hasBackPrint, normalizeWebsite, normalizePhone, MAX_LOGO_BYTES, type BrandKit } from './src/lib/brandKit';
import { makeIllustrations, storableIllustration, setIllustrationResolver, illustrationsEnabled, canIllustrate, IllustrationError, ILLUSTRATION_MODEL } from './src/server/gearIllustration';
import { advertiserStatus } from './src/server/advertiserApproval';
import { parseGearDetails, applyGearUpdate, courierEnrollmentView, trackingUrl, type CampaignEnrollment } from './src/server/campaignGear';
import { actionForStatus, applyCampaignAction, endCampaign, campaignsDueToEnd, campaignResults, campaignEndedEmail, type CampaignAction, type CampaignEndReason, type LifecycleCampaign } from './src/server/campaignLifecycle';
import { GEAR_MARKUP, gearPrices, gearUnitCost, gearUnitPrice, orderMargin, parsePriceInput, templateUnitCost } from './src/server/gearPricing';
import {
  CREATOR_POD_SIZE, CREATOR_MIN_FOLLOWERS, CREATOR_FIRST_POOL_DEPOSITS, CREATOR_LATER_POOL_DEPOSITS, CREATOR_POOL_FOLLOWER_CAP,
  CREATOR_TERMS_VERSION, CREATOR_POOL_AGREEMENT_VERSION, CREATOR_ENROLLMENT_DAYS, FIRST_PAYOUT_HOLD_BUSINESS_DAYS,
  normalizeHandle, handleProblem, totalFollowers, followerCountsFresh, creatorReadiness, isCreatorReady,
  allowedDeposits, completedMembersOnly, enrollmentEndsAt, poolClosedReason, followerPodLimit, activeCreatorPodCount,
  chooseSeat, canHoldSlot, heldSlotReleaseDue, collapseSlot, isStalled, addBusinessDays, heldBalanceUsd,
  creatorEarnsCommission, JoinQueue, creatorPoolAgreementText, withdrawalBankProblem, bankAccountKey,
  creatorPoolsEnabled, creatorPoolDirectAgreementText, CREATOR_POOL_DIRECT_AGREEMENT_VERSION, CREATOR_TERMS_DIRECT_VERSION,
} from './src/server/creatorPools';
import {
  partnerPoolsEnabled, evenSplit, newJoinCode, normalizeJoinCode, parseEmailDomains, suggestHandle, partnerAccess, isPartnerContact,
  partnerPoolAgreementText, PARTNER_AGREEMENT_VERSION, PARTNER_DEPOSITS, PARTNER_MEMBER_CAP, PARTNER_POD_SIZE_MIN, PARTNER_POD_SIZE_MAX,
  PARTNER_POD_SIZE_DEFAULT, PARTNER_ENROLLMENT_DAYS_DEFAULT, PARTNER_ENROLLMENT_DAYS_MAX,
} from './src/server/partnerPools';
import {
  defaultHeroSettings, applySettingsPatch, trendDedupeKey, isDuplicateTrend, evaluateCampaignPolicy, campaignWindow, scheduleProblem,
  liveState, pickActiveCampaign, scheduledDiscoveryDue, nextScheduledRefresh, refreshSlots, monthlyDaysOf, emptyCounts, addCounts, clickThroughRate, engagementScore, contentFromConcept, buildImagePrompt,
  HERO_CATEGORIES, ENGAGEMENT_WEIGHTS, LIMITS as HERO_LIMITS, sensitiveTopics, normalizeCampaignSlides, slideOrder,
} from './src/lib/heroCampaigns';
import type {
  HeroTrend, HeroCampaign, HeroAsset, HeroPerformance, HeroSettings, PolicyResult, CampaignApproval, CampaignConcept, TrendAnalysis,
  PerformanceCounts, PublicHeroCampaign, PublicHeroSlide, CampaignContent, FactCheck,
} from './src/lib/heroCampaigns';
import { getHeroAiProvider, heroAiStatus, describeAiError, optimizeHeroImage } from './src/server/heroAi';
import type { HeroAiProvider } from './src/server/heroAi';
import { payoutFeeSplit, hostTypeOf, platformFeeRateFor, MUTUALPOOL_HOST_ID, MUTUALPOOL_HOST_NAME } from './src/server/payoutFees';
import {
  defaultSavingsRanges, validateProfileInput, computeEstimate, monthlyEquivalentCents, profileIsComplete, missingForCompletion,
  findSavingsRange, savingsRangeProblem, rankHostedPods, weeksToGoal, HOSTED_POD_DEPOSIT_TIERS, SAVINGS_PURPOSES,
} from './src/lib/financialAwareness';
import type { FinancialProfile, SavingsRange, ExpenseRecord, SavingsPurposeId } from './src/lib/financialAwareness';
import { taxIdKey, encryptTaxId, decryptTaxId, normalizeTaxId, csvCell } from './src/server/taxIdCrypto';
import { isCreatorPoolsQuestion, creatorPoolsAnswer, CREATOR_POOLS_BRIEF, CREATOR_POOLS_DIRECT_BRIEF, CREATOR_POOLS_COMING_SOON_BRIEF } from './src/lib/creatorPoolsKnowledge';
import { isPartnerPoolsQuestion, partnerPoolsAnswer, partnerPoolsBrief, POD_SIZE_BRIEF } from './src/lib/partnerPoolsKnowledge';
import { isDirectPayQuestion, directPayAnswer, DIRECT_PAY_RULES } from './src/lib/directPayKnowledge';
import { isCampaignQuestion, campaignAnswer, CAMPAIGN_RULES } from './src/lib/campaignKnowledge';
import {
  cleanText as cleanTelemetryText, pathTemplate, simplifyUserAgent, errorFingerprint, recordError, markStep, mergeJourneys, computeFunnel, symbolicateStack,
  FUNNELS, CLIENT_STEPS, dayId, TELEMETRY_DAYS_KEPT,
} from './src/server/telemetry';
import type { AppErrorGroup, UserJourney, TelemetryDay } from './src/server/telemetry';
import { SourceMapConsumer } from 'source-map-js';
import { platformConfigured, signState, verifyState, authorizeUrl, exchangeAndReadProfile } from './src/server/creatorSocial';
import { initRail, railCollections, railEnabled, railStatus, railReport, canContribute, canReceive, paymentsReady, reconcilePendingTransfers, podTransfers } from './src/server/bankRail';
import { premiumStanding, PREMIUM_ON_TIME_REQUIRED } from './src/server/premium';
import { payShift, payDueShifts, resolveShiftPayout, payoutAccountReady, campaignBudgetLeftUsd, campaignPayoutsUsedUsd, campaignPayoutsOwedUsd, type PayableShift, type ShiftPayoutDeps, type AdminResolution } from './src/server/shiftPayouts';
import { initBankPods, isBankPod, membersNotReady, startWeekContributions, finishWeek, handleFailedContribution } from './src/server/bankPods';
import { setRailProvider, RailError } from './src/server/bankRail';
import { initDirectPayFees, directPayFeesEnabled, directPayFeeCollection, directPayFeeChargeCollection, accrueFees, billingTick as directPayBillingTick, settleFeeCharge, isFeeCharge, payNow as payDirectPayFeesNow, resolveCharge as resolveDirectPayFeeCharge, setFeeBilling, feeMandateRevoked, feeSummary as directPayFeeSummary, adminFeeView as directPayAdminFeeView, membersWithoutFeeBilling, feesRestricted, hasFeeBilling, FeeError } from './src/server/directPayFees';
import { initHostRewards, hostRewardCollection, hostRewardPayoutCollection, payoutFeesPaid as hostRewardFeesPaid, payoutFeesReturned as hostRewardFeesReturned, hostRewardTick, adminPayoutAction as hostRewardPayoutAction, memberView as hostRewardMemberView, podView as hostRewardPodView, adminView as hostRewardAdminView, earningsByPod as hostRewardEarningsByPod, paidInYearUsd as hostRewardPaidInYearUsd, HostRewardError } from './src/server/hostRewards';
import { initPodVacancy, vacancyOpened, decideVacancy, vacancyTick, seatTerms, fillSeat, openSeat, openVacancies, vacancyView, VacancyError } from './src/server/podVacancy';
import { initSafetyNet, safetyNetChargeCollection, safetyNetPayoutCollection, safetyNetLedgerCollection, safetyNetSettingsCollection, usesSafetyNet, safetyNetFeesPaid, safetyNetFeesReturned, memberRemoved as safetyNetMemberRemoved, settleCharge as settleSafetyNetCharge, isSafetyNetCharge, chargeReversed as safetyNetChargeReversed, resolveCharge as resolveSafetyNetCharge, chargeRepayment as chargeSafetyNetRepayment, safetyNetTick, addMoney as addSafetyNetMoney, setLowBalanceAlert as setSafetyNetLowBalanceAlert, adminPayoutAction as safetyNetPayoutAction, memberView as safetyNetMemberView, podView as safetyNetPodView, adminView as safetyNetAdminView, SafetyNetError } from './src/server/safetyNet';
import { initDirectPay, DIRECT_PAY_AGREEMENT_VERSION, directPayEnabled, isDirectPod, directPayCollection, openWeek as openDirectPayWeek, directPayTick, membersWithoutPayoutMethod, validatePayoutMethods, podView as directPayPodView, memberOverview as directPayMemberOverview, canViewPod as canViewDirectPayPod, logAppOpened, markSent as markDirectPaymentSent, confirmReceived as confirmDirectPayment, reportNotReceived as reportDirectPaymentNotReceived, nudge as nudgeDirectPayment, resolvePayment as resolveDirectPayment, reviewQueue as directPayReviewQueue, recipientRemoved as directPayRecipientRemoved, cancelOpenPayments as cancelDirectPayments, adminRemovalProblem, DirectPayError, DIRECT_PAY_GRACE_MS, PAYOUT_METHOD_LABELS, displayHandle } from './src/server/directPay';
import { astraProvider, initAstra, connectUrl as astraConnectUrl, completeConnect as completeAstraConnect, refreshMember as refreshAstraMember, refreshAllTokens as refreshAstraTokens, handleWebhook as handleAstraWebhook, memberView as astraMemberView, asRailError as astraRailError } from './src/server/astraRail';
import { verifyWebhookSignature as verifyAstraSignature } from './src/services/astra';

let groqClient: Groq | null = null;
function getGroqClient(): Groq | null {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: process.env.GROQ_API_KEY,
      timeout: 30_000,
      maxRetries: 1,
    });
  }
  return groqClient;
}

const PORT = Number(process.env.PORT) || 3000;

const PODS_FILE = path.join(DATA_DIR, 'pods_data.json');
const USERS_FILE = path.join(DATA_DIR, 'users_data.json');

function safeWriteFile(filePath: string, data: string): void {
  // Production state lives in the storage backend (src/server/persistence.ts); JSON files are a dev convenience.
  if (IS_PRODUCTION) return;
  try {
    // Skip no-op writes: they churn the disk and trigger file watchers for nothing.
    if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === data) return;
    fs.writeFileSync(filePath, data, 'utf8');
  } catch {
    try {
      const tmpPath = path.join('/tmp', path.basename(filePath));
      fs.writeFileSync(tmpPath, data, 'utf8');
    } catch {
      // Quietly ignore in read-only serverless
    }
  }
}

function safeReadFile(filePath: string): string | null {
  if (IS_PRODUCTION) return null;
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
  } catch {}
  try {
    const tmpPath = path.join('/tmp', path.basename(filePath));
    if (fs.existsSync(tmpPath)) {
      return fs.readFileSync(tmpPath, 'utf8');
    }
  } catch {}
  return null;
}

function mergeMembers(members1: PodMembership[] = [], members2: PodMembership[] = []): PodMembership[] {
  const result: PodMembership[] = [];

  const findIndex = (m: PodMembership) => {
    return result.findIndex(existing => {
      if (m.id && existing.id && m.id.trim() === existing.id.trim()) return true;
      if (m.userId && existing.userId && m.userId.trim() === existing.userId.trim()) return true;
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

function mergePodObjects(p1: Pod, p2: Pod): Pod {
  const mergedMembers = mergeMembers(p1.members || [], p2.members || []);
  const calculatedCount = mergedMembers.length;
  const storedCount = Math.max((p1 as any).memberCount || 0, (p2 as any).memberCount || 0, calculatedCount);
  // Direct Pay pods collect nothing here: members pay each other.
  const highestCollected = p1.paymentRail === 'DIRECT' || p2.paymentRail === 'DIRECT' ? 0 : Math.max(
    p1.currentWeeklyCollected || 0,
    p2.currentWeeklyCollected || 0,
    storedCount * (p1.depositTier || p2.depositTier || 20)
  );

  return {
    ...p1,
    ...p2,
    members: mergedMembers,
    memberCount: Math.max(1, storedCount),
    currentWeeklyCollected: highestCollected,
  } as Pod;
}

const DEMO_POD_IDS_SERVER = new Set<string>([
  'pod_metro_riders_20',
  'pod_national_starter_50',
  'pod_veteran_fleet_100',
]);

function isDemoPodServer(p: any): boolean {
  if (!p) return true;
  const pod = (p.pod && p.pod.id) ? p.pod : p;
  if (!pod || !pod.id) return true;
  if (DEMO_POD_IDS_SERVER.has(pod.id)) return true;
  if (IS_PRODUCTION) return false; // real pods are never dropped because of their name
  if (pod.name && typeof pod.name === 'string' && (
    pod.name.includes('National Gig Starter Pod') ||
    pod.name.includes('Veteran Fleet Mutual Pool') ||
    pod.name.includes('Metro Delivery Riders Pod')
  )) {
    return true;
  }
  return false;
}

function loadPodsFromDisk(): Pod[] {
  const map = new Map<string, Pod>();
  try {
    const raw = safeReadFile(PODS_FILE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        for (const p of parsed) {
          if (p && p.id && !isDemoPodServer(p)) {
            const existing = map.get(p.id);
            map.set(p.id, existing ? mergePodObjects(existing, p) : p);
          }
        }
      }
    }
  } catch (err) {
    console.error('Error loading pods_data.json:', err);
  }
  return Array.from(map.values()).map(capFormingPodSize);
}

function savePodsToDisk() {
  if (isPersistenceEnabled()) {
    requestFlush();
    return;
  }
  try {
    safeWriteFile(PODS_FILE, JSON.stringify(pods.filter(p => p && p.id), null, 2));
  } catch (err) {
    console.error('Error saving pods_data.json:', err);
  }
}

// Storage is read once at boot (hydrateFromStorage); memory is the source of truth.
async function syncPodsFromFirestore(): Promise<Pod[]> {
  return pods;
}

function loadUsersFromDisk(): User[] {
  if (IS_PRODUCTION) return [];
  try {
    const raw = safeReadFile(USERS_FILE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const map = new Map<string, User>();
        for (const u of INITIAL_USERS) map.set(u.id, u);
        for (const u of parsed) {
          if (u && u.id) map.set(u.id, u);
        }
        return Array.from(map.values());
      }
    }
  } catch (err) {
    console.error('Error loading users_data.json:', err);
  }
  return [...INITIAL_USERS];
}

function saveUsersToDisk() {
  if (isPersistenceEnabled()) {
    requestFlush();
    return;
  }
  try {
    safeWriteFile(USERS_FILE, JSON.stringify(users, null, 2));
  } catch (err) {
    console.error('Error saving users_data.json:', err);
  }
}

// State Store
let users: User[] = loadUsersFromDisk();
let pods: Pod[] = loadPodsFromDisk();

const NOTIFICATIONS_FILE = path.join(DATA_DIR, 'notifications_data.json');

function loadNotificationsFromDisk(): AppNotification[] {
  if (IS_PRODUCTION) return [];
  try {
    const raw = safeReadFile(NOTIFICATIONS_FILE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (err) {
    console.error('Error loading notifications_data.json:', err);
  }
  return [
    {
      id: 'notif_seed_1',
      userId: 'usr_verified_101',
      senderUserId: 'usr_uber_102',
      senderName: 'Sarah Jenkins',
      podId: 'pod_metro_riders_20',
      podName: 'Metro Delivery Riders Pod',
      type: 'SWAP_EXECUTED',
      title: 'Spot Swap Executed',
      message: 'Sarah Jenkins executed a spot swap with you in "Metro Delivery Riders Pod". You are now scheduled for Slot #1 (Week 1)!',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    },
    {
      id: 'notif_seed_2',
      userId: 'usr_verified_101',
      senderUserId: 'usr_door_103',
      senderName: 'Marcus Vance',
      podId: 'pod_metro_riders_20',
      podName: 'Metro Delivery Riders Pod',
      type: 'SWAP_REQUESTED',
      title: 'Spot Swap Intent Notice',
      message: 'Marcus Vance expressed intent to swap payout spots with you for Week 2 in "Metro Delivery Riders Pod".',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    },
    {
      id: 'notif_seed_3',
      userId: 'usr_verified_101',
      type: 'PAYOUT_READY',
      title: 'Weekly Pool Disbursed',
      message: 'Your MutualPool account received $400.00 from "Moses Boxing Pod" weekly cycle payout.',
      isRead: true,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    }
  ];
}

function saveNotificationsToDisk() {
  if (isPersistenceEnabled()) {
    requestFlush();
    return;
  }
  try {
    safeWriteFile(NOTIFICATIONS_FILE, JSON.stringify(notifications, null, 2));
  } catch (err) {
    console.error('Error saving notifications_data.json:', err);
  }
}

async function syncNotificationsFromFirestore(): Promise<AppNotification[]> {
  return notifications;
}

let notifications: AppNotification[] = loadNotificationsFromDisk();

const SWAP_REQUESTS_FILE = path.join(DATA_DIR, 'swap_requests_data.json');

function loadSwapRequestsFromDisk(): SwapRequest[] {
  try {
    const raw = safeReadFile(SWAP_REQUESTS_FILE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Error loading swap_requests_data.json:', err);
  }
  return [];
}

function saveSwapRequestsToDisk() {
  if (isPersistenceEnabled()) {
    requestFlush();
    return;
  }
  try {
    safeWriteFile(SWAP_REQUESTS_FILE, JSON.stringify(swapRequests, null, 2));
  } catch (err) {
    console.error('Error saving swap_requests_data.json:', err);
  }
}

async function syncSwapRequestsFromFirestore(): Promise<SwapRequest[]> {
  return swapRequests;
}

let swapRequests: SwapRequest[] = loadSwapRequestsFromDisk();

// Records are matched to users by exact user id only. Matching on display
// names or emails (and substrings of them) let users read and act on each
// other's notifications, swaps and payments.
function isUserTargetMatch(targetKey: string | undefined, user: User): boolean {
  return Boolean(targetKey && user && user.id && targetKey === user.id);
}

function isNotificationForUser(n: AppNotification, user: User): boolean {
  if (!n || !user) return false;
  if (isUserTargetMatch(n.userId, user)) return true;

  const meta = (n.metadata || {}) as Record<string, any>;
  if (isUserTargetMatch(meta.targetUserId, user) || isUserTargetMatch(meta.targetMemberUserId, user)) return true;

  // Notifications addressed to a pod membership id belong to that membership's user.
  for (const p of pods) {
    const membership = p?.members?.find(m => m && m.userId === user.id);
    if (membership && membership.id && (n.userId === membership.id || meta.targetMemberId === membership.id)) return true;
  }
  return false;
}

// --- Notification emails ---
// Important notifications are also emailed (money, pod membership, account
// status, swaps and votes). GENERAL ones are in-app only unless the caller asks.
// Callers that send their own, richer email for the same event don't double up:
// the copy is sent a moment later and skipped if the member was already
// emailed just then. The same message to the same member goes at most once
// every 6 hours (e.g. repeated payment nudges).
const EMAILED_NOTIFICATION_TYPES = new Set<string>([
  'SWAP_EXECUTED', 'SWAP_REQUESTED', 'SWAP_ACCEPTED', 'SWAP_DECLINED',
  'HARDSHIP_REQUESTED', 'HARDSHIP_APPROVED', 'HARDSHIP_REJECTED',
  'POD_JOINED', 'PAYOUT_READY', 'PAYOUT_RECEIVED',
  'DEPOSIT_REMINDER', 'DEPOSIT_DUE', 'DEPOSIT_CONFIRMED', 'PAYMENT_FAILED', 'POD_MEMBER_DEFAULT',
  'ACCOUNT_RESTRICTED', 'ACCOUNT_RESTORED',
  'POD_PAUSE_VOTE', 'POD_PAUSED', 'POD_RESUMED', 'POD_REPLACEMENT_VOTE', 'POD_COMPLETED',
  'STATUS_CHANGE',
]);
const NOTIFICATION_EMAIL_DELAY_MS = 1500;
const NOTIFICATION_EMAIL_REPEAT_MS = 6 * 60 * 60 * 1000;
const notificationEmailSentAt = new Map<string, number>();

/** The member a notification is for (some pod notifications are addressed to the membership id). */
function notificationRecipient(n: AppNotification): User | undefined {
  const direct = users.find(u => u.id === n.userId);
  if (direct) return direct;
  const pod = n.podId ? pods.find(p => p.id === n.podId) : undefined;
  const member = pod?.members?.find(m => m.id === n.userId);
  return member ? users.find(u => u.id === member.userId) : undefined;
}

/** Subject lines without the in-app emoji. */
const plainSubject = (title: string) => title.replace(/^[^\p{L}\p{N}"'(]+/u, '').trim() || 'MutualPool update';

function scheduleNotificationEmail(n: AppNotification, mode: 'auto' | 'force'): void {
  if (mode === 'auto' && !EMAILED_NOTIFICATION_TYPES.has(n.type)) return;
  const queuedAt = Date.now();
  setTimeout(() => {
    try {
      const user = notificationRecipient(n);
      if (!user?.email || user.id === 'usr_guest') return;
      const address = user.email.trim().toLowerCase();
      // The caller already sent its own email about this just now (automatic
      // copies of other notifications don't count: those are separate events).
      // A caller sends its own email in the same request: just before or after.
      const recent = getOutboundEmails().some(m => !m.kind.startsWith('notify_') && m.kind !== 'welcome' && m.kind !== 'savings_tip' && m.to.trim().toLowerCase() === address && new Date(m.createdAt).getTime() >= queuedAt - 250);
      if (recent) return;
      const subject = plainSubject(n.title);
      const key = `${user.id}|${subject}`;
      const last = notificationEmailSentAt.get(key) || 0;
      if (Date.now() - last < NOTIFICATION_EMAIL_REPEAT_MS) return;
      notificationEmailSentAt.set(key, Date.now());
      const first = (user.displayName || '').split(' ')[0] || 'there';
      sendEmail({
        to: user.email,
        kind: `notify_${n.type.toLowerCase()}`,
        subject,
        text: `Hi ${first},\n\n${n.message}${n.podName ? `\n\nPod: ${n.podName}` : ''}\n\nOpen MutualPool: ${appUrl()}\n\nYou're getting this email because it's about your MutualPool account.`,
        onChange: requestFlush,
      });
    } catch (err) {
      console.warn('[notification email]', err);
    }
  }, NOTIFICATION_EMAIL_DELAY_MS).unref?.();
}

/** First sign-in: what MutualPool is and how to get started. */
function sendWelcomeEmail(user: User): void {
  if (!user.email) return;
  const first = (user.displayName || '').split(' ')[0] || 'there';
  const weekly = directPayEnabled()
    ? "Each week one member receives the pot, and everyone else pays them directly with Cash App, Venmo, PayPal or Zelle. MutualPool keeps track, reminds everyone, and its safety net pays the recipient if someone misses a payment."
    : 'Each week everyone contributes and one member receives the pot, on a fixed rotation.';
  sendEmail({
    to: user.email,
    kind: 'welcome',
    subject: 'Welcome to MutualPool',
    text: `Hi ${first},\n\nWelcome to MutualPool, the easy way to save together with people you trust.\n\nHow to get started:\n1. Verify your identity in the app (a few minutes, through Stripe).\n2. Start a Trusted Circle and share its invite code with the people you're saving with, or join one with a code someone sent you.\n3. ${weekly}\n\nQuestions? Ask Lainie, the assistant in the app, or contact us from the Help Center.\n\nThe MutualPool team\n${appUrl()}`,
    onChange: requestFlush,
  });
}

/**
 * In-app notification (and, for important types, an email: see above).
 * opts.email: false = in-app only; true = email even if the type usually isn't.
 */
function createNotification(notif: Omit<AppNotification, 'id' | 'createdAt' | 'isRead'>, opts: { email?: boolean } = {}): AppNotification {
  const newNotif: AppNotification = {
    ...notif,
    id: `notif_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  notifications.unshift(newNotif);
  saveNotificationsToDisk();
  // The app polls notifications (and the member's balance) slowly; tell it now.
  pushToUser(newNotif.userId, { type: 'REFRESH', scope: 'notifications' });
  const metaEmail = (newNotif.metadata as Record<string, unknown> | undefined)?.email;
  const wanted = opts.email ?? (typeof metaEmail === 'boolean' ? metaEmail : undefined);
  if (wanted !== false) scheduleNotificationEmail(newNotif, wanted === true ? 'force' : 'auto');
  queueNotificationPush(newNotif);
  return newNotif;
}

// Every notification also goes to the member's phones (iOS/Android app), once:
// the same title to the same member is not pushed again within 2 minutes.
const PUSH_REPEAT_MS = 2 * 60 * 1000;
const notificationPushSentAt = new Map<string, number>();
function queueNotificationPush(n: AppNotification): void {
  const user = notificationRecipient(n);
  if (!user?.pushTokens?.length || user.deletedAt || user.reviewSample) return;
  const key = `${user.id}|${n.title}`;
  if (Date.now() - (notificationPushSentAt.get(key) || 0) < PUSH_REPEAT_MS) return;
  notificationPushSentAt.set(key, Date.now());
  const before = user.pushTokens.length;
  void sendPush(user, { title: n.title, body: n.message, url: n.actionUrl, notificationId: n.id }, getMessagingAdmin())
    .then(r => { if (r.removedTokens || (user.pushTokens?.length || 0) !== before) requestFlush(); })
    .catch(err => console.warn('[push]', err));
}

// Pure lookup. This must never create pods or add the caller as a member:
// membership checks throughout the routes depend on it.
async function findPodById(id: string, _currentUser?: User): Promise<Pod | undefined> {
  if (!id) return undefined;

  let pod = pods.find(p => p && p.id === id);
  // With Firestore persistence enabled, memory is the source of truth.
  if (pod || isPersistenceEnabled()) return pod;

  if (!pod) {
    try {
      const diskPods = loadPodsFromDisk();
      for (const dp of diskPods) {
        if (dp && dp.id) {
          const idx = pods.findIndex(p => p.id === dp.id);
          if (idx >= 0) {
            pods[idx] = mergePodObjects(pods[idx], dp);
          } else {
            pods.push(dp);
          }
        }
      }
    } catch (err) {
      console.error('Error reloading pods in findPodById:', err);
    }
    pod = pods.find(p => p && p.id === id);
  }

  return pod;
}

// Only store the contact fields we define, never arbitrary client objects.
function sanitizeInvitedContacts(raw: unknown, inviter: User): InvitedContact[] {
  if (!Array.isArray(raw)) return [];
  const out: InvitedContact[] = [];
  const seen = new Set<string>();
  for (const c of raw.slice(0, 200)) {
    if (!c || typeof c !== 'object') continue;
    const normalized = normalizeInviteContact((c as any).emailOrPhone);
    if (!normalized || seen.has(normalized.value)) continue;
    seen.add(normalized.value);
    const emailOrPhone = normalized.value;
    if (inviter.email && emailOrPhone === inviter.email.toLowerCase()) continue; // no self-invites
    const name = typeof (c as any).name === 'string' ? (c as any).name.trim().slice(0, 120) : '';
    const registeredUser = normalized.kind === 'email' ? users.find(u => u && u.email && u.email.toLowerCase() === emailOrPhone) : undefined;
    out.push({
      id: `ic_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      name: name || emailOrPhone,
      emailOrPhone,
      isExistingMember: !!registeredUser,
      memberUserId: registeredUser?.id,
      status: registeredUser ? 'PENDING_INVITE' : 'INVITED',
      invitedAt: new Date().toISOString(),
      invitedByUserId: inviter.id,
      invitedByName: inviter.displayName,
    } as InvitedContact);
  }
  return out;
}

// Exact lookup of a pod member by user id or membership id. Never adds members.
function findPodMember(pod: Pod, targetKey: string | undefined): PodMembership | undefined {
  if (!pod || !pod.members || !targetKey) return undefined;
  return pod.members.find(m => m && (m.userId === targetKey || m.id === targetKey));
}

function isPodMember(pod: Pod | undefined, user: User | null | undefined): boolean {
  return Boolean(pod && user && pod.members?.some(m => m && m.userId === user.id));
}

// --- ANTI-COLLUSION ---
// Hardship caps: platform money a single pod can draw through hardship requests.
const HARDSHIP_MAX_APPROVED_PER_POD_PER_CYCLE = 1;
const HARDSHIP_MAX_OUTSTANDING_PER_POD = 2;

// Stable identifiers for the real person behind an account. In production these
// are the Stripe bank-account fingerprints captured from Connect onboarding, so
// a second account paid out to the same bank counts as the same person. Without
// any (demo/dev), the account id stands in.
function getIdentityKeys(user: User | null | undefined): string[] {
  if (!user) return [];
  const fingerprints = (user.identityFingerprints || []).filter(Boolean).map(f => `bank:${f}`);
  if (fingerprints.length) return fingerprints;
  return IS_PRODUCTION ? [] : [`user:${user.id}`];
}

function sharesIdentity(a: User | null | undefined, b: User | null | undefined): boolean {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  const keysA = new Set((a.identityFingerprints || []).filter(Boolean));
  return (b.identityFingerprints || []).some(f => keysA.has(f));
}

// The creator's 3% host reward applies once the pod has at least one other
// member who is KYC-verified and is not the creator under a second account.
function isHostRewardEligible(pod: Pod): boolean {
  const creator = users.find(u => u && u.id === pod.createdBy);
  return (pod.members || []).some(m => {
    if (!m || !m.userId || m.userId === pod.createdBy) return false;
    const memberUser = users.find(u => u && u.id === m.userId);
    return Boolean(memberUser && memberUser.kycStatus === 'VERIFIED' && !sharesIdentity(creator, memberUser));
  });
}

// --- ROTATION ORDER ---
// The creator is placed in the final rotation slot when the pod locks: being paid
// last is what makes members trust the pod. The 3% host reward is the incentive
// for holding that slot, so it always belongs to whoever holds the final slot:
// the creator, or a member who took it over through a swap or reprioritization.
function getFinalSlotMember(pod: Pod): PodMembership | undefined {
  let last: PodMembership | undefined;
  for (const m of pod.members || []) {
    if (m && m.userId && (!last || m.rotationIndex > last.rotationIndex)) last = m;
  }
  return last;
}

// Lock the rotation and start the pod. A one-time cryptographically random
// order within trust tiers: the early slots (first half of the rotation) go to
// the most trusted members, and a pot over $1,000 needs seasoned members in all
// of them (src/server/rotation.ts). A member creator always takes the final
// slot (skin in the game); MutualPool-hosted pods have no creator member, so
// every slot is drawn. Changes nothing when the rotation cannot be planned.
type RotationPlanResult = ReturnType<typeof planRotation>;
type LockResult =
  | { ok: true; plan: Exclude<RotationPlanResult, { error: string }>; potUsd: number }
  | { ok: false; plan: Extract<RotationPlanResult, { error: string }>; potUsd: number };
function lockPodRotation(pod: Pod): LockResult {
  const creatorMember = pod.members.find(m => m.userId === pod.createdBy);
  const nonCreatorMembers = pod.members.filter(m => m.userId !== pod.createdBy);

  const potUsd = podPotUsd(pod);
  const trustByUser = new Map(nonCreatorMembers.map(m => [m.userId, trustOf(users.find(x => x && x.id === m.userId))]));
  const plan = planRotation(
    nonCreatorMembers.map(m => ({ userId: m.userId, trust: trustByUser.get(m.userId) || 0 })),
    { totalMembers: pod.members.length, potUsd, randomInt: n => crypto.randomInt(n) },
  );
  if ('error' in plan) return { ok: false, plan, potUsd };

  const byUserId = new Map(nonCreatorMembers.map(m => [m.userId, m]));
  const finalOrderedMembers: PodMembership[] = plan.order.map((userId, idx) => {
    const m = byUserId.get(userId)!;
    m.rotationIndex = idx;
    m.trustAtLock = trustLabel(trustByUser.get(userId) || 0);
    return m;
  });
  if (creatorMember) {
    creatorMember.rotationIndex = finalOrderedMembers.length; // Final slot (e.g. slot 4 in 5-member pod, slot 19 in 20-member pod)
    creatorMember.trustAtLock = trustLabel(trustOf(users.find(x => x && x.id === creatorMember.userId)));
    finalOrderedMembers.push(creatorMember);
  }

  pod.members = finalOrderedMembers;
  pod.earlySlotCount = plan.earlyCount;
  pod.potAtLockUsd = potUsd;
  pod.creatorLastInRotation = hostTypeOf(pod) !== 'MUTUALPOOL';
  syncHostRewardRecipient(pod);
  pod.status = 'ACTIVE';
  pod.cycleStartDate = new Date().toISOString();
  pod.totalCycles = pod.members.length;
  pod.weeklyPoolTarget = pod.members.length * pod.depositTier;
  return { ok: true, plan, potUsd };
}

// Keep the stored reward recipient (used in audit logs/notifications) in step
// with the final slot. Unset means the creator holds it.
function syncHostRewardRecipient(pod: Pod): void {
  const last = getFinalSlotMember(pod);
  if (!last || last.userId === pod.createdBy || hostTypeOf(pod) === 'MUTUALPOOL') {
    delete pod.hostRewardRecipientUserId;
    delete pod.hostRewardRecipientName;
  } else {
    pod.hostRewardRecipientUserId = last.userId;
    pod.hostRewardRecipientName = last.displayName;
  }
}

// Remove a member without disturbing anyone else's turn. Slots already paid out
// keep their week numbers; only unpaid slots after the removed one move up by
// one week, so nobody is paid twice or skipped and the final slot stays final.
function removeMemberFromRotation(pod: Pod, userId: string): void {
  const removed = pod.members.find(m => m && m.userId === userId);
  if (!removed) return;
  pod.members = pod.members.filter(m => m && m.userId !== userId);
  pod.memberCount = pod.members.length;

  if (pod.status === 'ACTIVE') {
    const currentSlot = (pod.currentCycleWeek || 1) - 1; // this week's (unpaid) recipient
    if (removed.rotationIndex >= currentSlot) {
      for (const m of pod.members) {
        if (m.rotationIndex > removed.rotationIndex) m.rotationIndex -= 1;
      }
      // Creator pools: open slots behind the removed one move up too.
      if (pod.heldSlots?.length) {
        pod.heldSlots = pod.heldSlots.map(s => (s.rotationIndex > removed.rotationIndex ? { ...s, rotationIndex: s.rotationIndex - 1 } : s));
      }
      pod.totalCycles = Math.max(0, (pod.totalCycles || pod.members.length + 1) - 1);
    }
    pod.weeklyPoolTarget = pod.members.length * pod.depositTier;
  }
  pod.members.sort((a, b) => a.rotationIndex - b.rotationIndex);
  syncHostRewardRecipient(pod);
}

// The 5% on every weekly deposit is not platform revenue: it goes into the
// pod's own contingency buffer, which covers a member's missed deposit so the
// week's payout stays whole. What is left when the pod completes is refunded
// to the members (see releaseContingencyBuffer).
function contributeFeeToBuffer(pod: Pod, userId: string, feeUsd: number, cycleWeek: number, depositId?: string): void {
  const fee = roundCents(feeUsd);
  if (fee <= 0) return;
  pod.contingencyBufferUsd = roundCents((pod.contingencyBufferUsd || 0) + fee);
  pod.feeBufferContributedUsd = roundCents((pod.feeBufferContributedUsd || 0) + fee);
  mv(MEMBER(userId), POD(pod.id), fee, 'BUFFER_CONTRIBUTION', `Week ${cycleWeek} contingency buffer contribution (5% of deposit)`, { podId: pod.id, userId, cycleWeek, depositId });
}

// When a pod completes: members get their unused buffer contributions back
// pro rata (by deposits made), and whatever is left of the welcome-match
// cushion returns to the platform (it is never paid out as a bonus).
function releaseContingencyBuffer(pod: Pod): void {
  const remaining = roundCents(Number(pod.contingencyBufferUsd) || 0);
  const initial = roundCents(Number(pod.contingencyBufferInitialUsd) || 0);
  const contributed = roundCents(Number(pod.feeBufferContributedUsd) || 0);
  const grant = welcomeMatchGrants.find(g => g.podId === pod.id && g.status === 'ACTIVE');
  pod.contingencyBufferUsd = 0;

  // Members first: their contributions come back before the platform's cushion.
  let memberShare = roundCents(Math.min(remaining, contributed));
  const counts = new Map<string, number>();
  for (const d of deposits) {
    if (d && d.podId === pod.id && d.status === 'COMPLETE' && d.userId && d.userId !== 'usr_system_escrow_liquidity' && pod.members.some(m => m && m.userId === d.userId)) {
      counts.set(d.userId, (counts.get(d.userId) || 0) + 1);
    }
  }
  const totalDeposits = Array.from(counts.values()).reduce((a, b) => a + b, 0);
  let refunded = 0;
  if (memberShare > 0 && totalDeposits > 0) {
    for (const [userId, count] of counts) {
      const share = Math.floor((memberShare * count / totalDeposits) * 100) / 100; // whole cents; dust goes to the platform
      if (share <= 0) continue;
      const u = users.find(x => x && x.id === userId);
      if (!u) continue;
      creditLedger(u, share);
      refunded = roundCents(refunded + share);
      mv(POD(pod.id), MEMBER(userId), share, 'BUFFER_REFUND', 'Unused contingency buffer refunded at pod completion', { podId: pod.id, userId });
      createNotification({
        userId,
        type: 'PAYOUT_RECEIVED',
        title: 'Contingency buffer refund',
        message: `"${pod.name}" completed with its contingency buffer unused. Your share of the 5% contributions, $${share.toFixed(2)}, is back in your balance.`,
        podId: pod.id,
      });
    }
  }
  pod.feeBufferRefundedUsd = roundCents((pod.feeBufferRefundedUsd || 0) + refunded);
  const platformShare = roundCents(remaining - refunded);
  if (platformShare > 0) mv(POD(pod.id), PLATFORM('operating'), platformShare, 'WELCOME_MATCH', 'Unused welcome match (and rounding) returned to MutualPool', { podId: pod.id });
  if (refunded > 0) {
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Treasury', 'CONTINGENCY_BUFFER_REFUNDED',
      `Pod "${pod.name}" completed. $${refunded.toFixed(2)} of unused contingency buffer (members' 5% contributions, $${contributed.toFixed(2)} in total) refunded pro rata to ${counts.size} member(s); $${roundCents(contributed - refunded).toFixed(2)} of contributions were used to cover missed deposits.`,
      { contributedUsd: contributed, refundedUsd: refunded, usedUsd: roundCents(contributed - refunded) });
  }
  const welcomeReturned = roundCents(Math.min(platformShare, initial));
  for (const g of welcomeMatchGrants.filter(g => g.podId === pod.id && g.status === 'ACTIVE')) {
    g.usedUsd = roundCents(Math.max(0, initial - welcomeReturned));
    g.releasedUsd = welcomeReturned;
    g.status = 'RELEASED';
    g.releasedAt = new Date().toISOString();
  }
  // Privacy policy: people invited who never joined are forgotten when the pod completes.
  if (Array.isArray(pod.invitedContacts)) {
    pod.invitedContacts = pod.invitedContacts.filter(ic => ic && ic.status === 'JOINED');
  }
  // Recovered-default reserves that never got used go back to the platform too.
  for (const d of depositDefaults.filter(x => x.podId === pod.id && (x.reserveUsd || 0) > 0)) {
    const leftover = roundCents(d.reserveUsd);
    d.reserveUsd = 0;
    d.updatedAt = new Date().toISOString();
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'DEFAULT_RECOVERY_APPLIED',
      `Pod completed: $${leftover.toFixed(2)} of recovered funds from ${d.userName}'s default were not needed to bridge deposits and return to the platform.`,
      { defaultId: d.id, returnedUsd: leftover });
  }
  if (initial > 0 || grant) {
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Treasury', 'WELCOME_MATCH_RELEASED' as any,
      `Pod "${pod.name}" completed. Welcome match cushion: $${roundCents(initial - welcomeReturned).toFixed(2)} used to cover missed deposits; $${welcomeReturned.toFixed(2)} unused, returned to the platform.`,
      { initialUsd: initial, usedUsd: roundCents(initial - welcomeReturned), returnedUsd: welcomeReturned });
  }
}

function assessHardshipRequest(request: HardshipFundRequest) {
  const others = hardshipRequests.filter(r => r.id !== request.id && r.userId === request.userId && r.status !== 'REJECTED');
  const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const requester = users.find(u => u.id === request.userId);
  return assessHardshipRisk({
    priorRequestsWithSameCreator: others.filter(r => r.creatorUserId === request.creatorUserId).length,
    priorRequestsTotal: others.length,
    creatorRecentApprovals: hardshipRequests.filter(r =>
      r.id !== request.id && r.creatorUserId === request.creatorUserId && r.userId !== request.userId &&
      (r.status === 'APPROVED' || r.status === 'PAID_OFF') && new Date(r.approvedAt || r.requestedAt).getTime() >= ninetyDaysAgo
    ).length,
    memberDepositsInPod: deposits.filter(d => d && d.podId === request.podId && d.userId === request.userId && d.status === 'COMPLETE' && !String(d.stripePaymentId || '').startsWith('ledger_hardship')).length,
    accountAgeDays: calculateAccountAgeDays(requester?.createdAt, requester?.accountAgeDays),
    requesterIsCreator: request.userId === request.creatorUserId,
  });
}

// Why a pod can't take on another approved hardship right now (null = ok).
function hardshipCapProblem(pod: Pod): string | null {
  const forPod = hardshipRequests.filter(r => r.podId === pod.id);
  const approvedThisCycle = forPod.filter(r => (r.status === 'APPROVED' || r.status === 'PAID_OFF') && r.approvedCycleWeek === pod.currentCycleWeek).length;
  if (approvedThisCycle >= HARDSHIP_MAX_APPROVED_PER_POD_PER_CYCLE) {
    return `This pod has already used its hardship allowance for week ${pod.currentCycleWeek}.`;
  }
  const outstanding = forPod.filter(r => r.status === 'APPROVED').length;
  if (outstanding >= HARDSHIP_MAX_OUTSTANDING_PER_POD) {
    return `This pod already has ${outstanding} unpaid hardship advances; one must be repaid first.`;
  }
  return null;
}

// --- EMAIL ---
function appUrl(): string {
  return (process.env.APP_URL || 'https://themutualpool.com').replace(/\/+$/, '');
}

// --- iOS / Android apps ---
/** The request came from the iOS or Android app (src/lib/apiClient.ts sets this). */
function fromNativeApp(req: Request): boolean {
  const p = String(req.headers['x-app-platform'] || '').toLowerCase();
  return p === 'ios' || p === 'android';
}
/**
 * Where Stripe's hosted pages send the member back. From the app that's the
 * /app-return page, which reopens the app; otherwise the default (APP_URL).
 */
function stripeReturnBase(req: Request): string | undefined {
  return fromNativeApp(req) ? `${appUrl()}/app-return` : undefined;
}

function sendPodInvitationEmail(pod: Pod, contact: InvitedContact): void {
  const to = (contact.emailOrPhone || '').trim();
  if (!to.includes('@')) return; // phone numbers: no SMS provider yet
  const link = `${appUrl()}/?podId=${encodeURIComponent(pod.id)}${pod.podType === 'TRUSTED_CIRCLE' && pod.inviteCode ? `&inviteCode=${encodeURIComponent(pod.inviteCode)}` : ''}`;
  sendEmail({
    to,
    kind: 'pod_invitation',
    subject: `${contact.invitedByName || pod.creatorName} invited you to the "${pod.name}" savings pod`,
    text: `${contact.invitedByName || pod.creatorName} invited you to join their MutualPool savings pod "${pod.name}".

How it works: ${pod.sizeTier} members each put in $${pod.depositTier} a week, and every week one member receives the whole pot, in a fixed order, until everyone has had a turn.

Join here: ${link}${pod.podType === 'TRUSTED_CIRCLE' && pod.inviteCode ? `
Invite code: ${pod.inviteCode}` : ''}

You'll verify your identity and bank with Stripe before joining. If you weren't expecting this, you can ignore it; we won't email you about this pod again.`,
    onChange: requestFlush,
  });
}

function emailAdmins(kind: string, subject: string, text: string): void {
  for (const admin of adminUsers()) sendEmail({ to: admin.email, kind, subject, text, onChange: requestFlush });
}

// --- PAYOUT-THEN-DEFAULT CONTROLS ---
// 1. The pot a member may join, and the early rotation slots, follow their
//    track record (src/server/rotation.ts).
// 2. Every member authorizes bank debits before joining, and admins can recover
//    what a defaulting member owes through that mandate.

// Pods whose money never sits in the MutualPool ledger: bank payments (the
// provider moves it) and Direct Pay (members pay each other).
function isOffLedgerPod(pod?: Pod | null): boolean {
  return isBankPod(pod) || isDirectPod(pod);
}

function hasActiveDebitMandate(user: User | null | undefined): boolean {
  return user?.debitMandate?.status === 'ACTIVE';
}

// Completed pods that count toward trust: pods completed without a default on
// record. An unresolved default drops a member to zero until it is settled.
function cleanCompletedPods(user: User | null | undefined): number {
  if (!user) return 0;
  const mine = depositDefaults.filter(d => d.userId === user.id);
  if (mine.some(d => d.status === 'OPEN' || d.status === 'COLLECTING')) return 0;
  const podsWithDefault = new Set(mine.map(d => d.podId)).size;
  return Math.max(0, (Number(user.completedPodsCount) || 0) - podsWithDefault);
}

function trustOf(user: User | null | undefined): number {
  if (!user) return 0;
  return trustTier({
    cleanCompletedPods: cleanCompletedPods(user),
    accountAgeDays: calculateAccountAgeDays(user.createdAt, user.accountAgeDays),
    hasDebitMandate: hasActiveDebitMandate(user),
  }, EARLY_SLOT_TENURE_DAYS);
}

// Full pot of a pod (every slot filled): what a joiner is signing up to be near.
function podMaxPotUsd(pod: Pod): number {
  return (Number(pod.sizeTier) || 0) * (Number(pod.depositTier) || 0);
}

// Pot the rotation actually plays for: members at lock × deposit.
function podPotUsd(pod: Pod): number {
  return (pod.members?.length || 0) * (Number(pod.depositTier) || 0);
}

// Why this member may not join a pod of this size, or null.
function potCapProblem(user: User, pod: Pod): { error: string; message: string; capUsd: number; potUsd: number; cleanCompletedPods: number } | null {
  const done = cleanCompletedPods(user);
  const cap = potCapUsd(done);
  const pot = podMaxPotUsd(pod);
  if (pot <= cap) return null;
  const nextCap = done + 1 < POT_CAP_LADDER_USD.length ? `$${POT_CAP_LADDER_USD[done + 1].toLocaleString()}` : 'any size';
  const hasOpenDefault = depositDefaults.some(d => d.userId === user.id && (d.status === 'OPEN' || d.status === 'COLLECTING'));
  return {
    error: 'POT_CAP',
    message: hasOpenDefault
      ? `You have an unresolved missed deposit, so you can only join pods with a total pot of up to $${cap.toLocaleString()} until it is settled. This pod's pot is $${pot.toLocaleString()}.`
      : `This pod's full pot is $${pot.toLocaleString()}. With ${done} completed pod${done === 1 ? '' : 's'} you can join pods up to $${cap.toLocaleString()}; completing one more unlocks ${nextCap}.`,
    capUsd: cap,
    potUsd: pot,
    cleanCompletedPods: done,
  };
}

function debitMandateRequiredResponse(res: Response) {
  return res.status(403).json({
    error: 'DEBIT_MANDATE_REQUIRED',
    message: 'Before creating or joining a pod, authorize MutualPool to debit your bank account for missed weekly deposits. Open Treasury & payouts to set it up.',
  });
}

// Members as the rotation rules see them: with trust resolved from the user records.
function slotHolders(pod: Pod) {
  return (pod.members || []).filter(m => m && m.userId).map(m => ({
    userId: m.userId,
    displayName: m.displayName,
    rotationIndex: m.rotationIndex,
    trust: trustOf(users.find(u => u && u.id === m.userId)),
  }));
}

// Why a proposed rotation (members with their would-be indices) breaks the
// early-slot rule, or null if it doesn't.
function earlySlotViolationMessage(pod: Pod, holders: ReturnType<typeof slotHolders>): string | null {
  // Creator-pool pods are ordered by trust when they start, but nobody is
  // blocked from a slot afterwards (CREATOR_POOLS_SPEC.md section 6).
  if (pod.creatorPoolId) return null;
  const v = findEarlySlotViolation(holders, pod.potAtLockUsd ?? podPotUsd(pod));
  if (!v) return null;
  const slots = `the first ${v.earlyCount} slot${v.earlyCount === 1 ? '' : 's'}`;
  if (v.reason === 'LARGE_POT_NEEDS_SEASONED') {
    return `${v.member.displayName} can't take slot #${v.member.rotationIndex + 1}: in pods with a pot over $1,000, ${slots} need members with a completed pod or ${EARLY_SLOT_TENURE_DAYS}+ days on MutualPool.`;
  }
  return `${v.member.displayName} can't take slot #${v.member.rotationIndex + 1} ahead of ${v.behind.displayName}: ${slots} go to the members with the longest track record (completed pods, then ${EARLY_SLOT_TENURE_DAYS}+ days on MutualPool).`;
}

function adminUsers(): User[] {
  return users.filter(u => u && (u.isAdmin || isAdminRole(u.role)));
}

function notifyAdmins(input: { title: string; message: string; podId?: string; podName?: string; type?: NotificationType; metadata?: Record<string, unknown> }): void {
  for (const admin of adminUsers()) {
    try {
      createNotification({
        userId: admin.id,
        type: input.type || 'GENERAL',
        title: input.title,
        message: input.message,
        podId: input.podId,
        podName: input.podName,
        metadata: input.metadata,
      }, { email: false });
    } catch (err) {
      console.warn('[notifyAdmins]', err);
    }
  }
}

function findOpenDefault(podId: string, userId: string, cycleWeek: number): DepositDefault | undefined {
  return depositDefaults.find(d => d.podId === podId && d.userId === userId && d.cycleWeek === cycleWeek && (d.status === 'OPEN' || d.status === 'COLLECTING'));
}

function defaultRemainingUsd(d: DepositDefault): number {
  return roundCents(Math.max(0, (Number(d.owedUsd) || 0) - (Number(d.recoveredUsd) || 0)));
}

function refreshDefaultStatus(d: DepositDefault): void {
  d.owedUsd = roundCents((d.bufferCoveredUsd || 0) + (d.escrowCoveredUsd || 0) + (d.potShortfallUsd || 0) + (d.remainingObligationUsd || 0));
  if (d.status === 'WRITTEN_OFF') return;
  const inFlight = achCollections.some(c => c.defaultId === d.id && (c.status === 'PROCESSING' || c.status === 'NEEDS_REVIEW'));
  if (defaultRemainingUsd(d) <= 0.005) d.status = 'RECOVERED';
  else d.status = inFlight ? 'COLLECTING' : 'OPEN';
  d.updatedAt = new Date().toISOString();
  // Paying every default in full restores a restricted account automatically.
  if (d.status === 'RECOVERED') maybeRestoreAccount(d.userId);
}

// Record (or extend) the default for a member's missed deposit this cycle and
// tell every admin. Amounts describe who fronted the deposit.
function recordDepositDefault(input: {
  pod: Pod;
  member: PodMembership;
  trigger: DepositDefault['trigger'];
  bufferCoveredUsd?: number;
  escrowCoveredUsd?: number;
  potShortfallUsd?: number;
  remainingObligationUsd?: number;
  memberRemoved?: boolean;
}): DepositDefault {
  const { pod, member } = input;
  const cycleWeek = pod.currentCycleWeek || 1;
  const nowIso = new Date().toISOString();
  let d = findOpenDefault(pod.id, member.userId, cycleWeek)
    || depositDefaults.find(x => x.podId === pod.id && x.userId === member.userId && x.cycleWeek === cycleWeek && x.status !== 'WRITTEN_OFF');
  const isNew = !d;
  if (!d) {
    d = {
      id: newLedgerId('dflt'),
      podId: pod.id,
      podName: pod.name,
      userId: member.userId,
      userName: member.displayName,
      cycleWeek,
      depositTierUsd: pod.depositTier,
      trigger: input.trigger,
      bufferCoveredUsd: 0,
      escrowCoveredUsd: 0,
      potShortfallUsd: 0,
      remainingObligationUsd: 0,
      owedUsd: 0,
      recoveredUsd: 0,
      reserveUsd: 0,
      recoveries: [],
      status: 'OPEN',
      memberRemoved: false,
      payoutReceivedUsd: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    depositDefaults.unshift(d);
  }
  d.bufferCoveredUsd = roundCents((d.bufferCoveredUsd || 0) + (input.bufferCoveredUsd || 0));
  d.escrowCoveredUsd = roundCents((d.escrowCoveredUsd || 0) + (input.escrowCoveredUsd || 0));
  d.potShortfallUsd = roundCents((d.potShortfallUsd || 0) + (input.potShortfallUsd || 0));
  d.remainingObligationUsd = roundCents((d.remainingObligationUsd || 0) + (input.remainingObligationUsd || 0));
  if (input.memberRemoved) d.memberRemoved = true;
  if (member.hasReceivedPayout) d.payoutReceivedUsd = roundCents(Number(member.payoutNetAmountUsd) || 0);
  refreshDefaultStatus(d);

  const memberUser = users.find(u => u && u.id === member.userId);
  const mandate = memberUser?.debitMandate?.status === 'ACTIVE' ? `bank debit mandate on file (••••${memberUser?.debitMandate?.last4 || '????'})` : 'NO bank debit mandate';
  const tookPayout = d.payoutReceivedUsd > 0 ? ` ⚠️ Member already received this pod's payout ($${d.payoutReceivedUsd.toFixed(2)}).` : '';
  addAuditLog(
    pod.id,
    'SYSTEM',
    'MutualPool Default Monitor',
    'DEPOSIT_DEFAULT_RECORDED',
    `${isNew ? 'Recorded' : 'Updated'} deposit default for ${member.displayName} (Week ${cycleWeek}, ${input.trigger}). Owed: $${d.owedUsd.toFixed(2)} (buffer $${d.bufferCoveredUsd.toFixed(2)}, escrow $${d.escrowCoveredUsd.toFixed(2)}, pot shortfall $${d.potShortfallUsd.toFixed(2)}, remaining obligation $${d.remainingObligationUsd.toFixed(2)}).${tookPayout} ${mandate}.`,
    { defaultId: d.id, memberUserId: member.userId, cycleWeek, owedUsd: d.owedUsd, payoutReceivedUsd: d.payoutReceivedUsd, memberRemoved: d.memberRemoved, trigger: input.trigger }
  );
  notifyAdmins({
    type: 'PAYMENT_FAILED',
    title: d.payoutReceivedUsd > 0 ? '🚨 Default after payout' : '⚠️ Missed deposit recorded',
    message: `${member.displayName} missed the Week ${cycleWeek} deposit in "${pod.name}". Owed: $${d.owedUsd.toFixed(2)}.${tookPayout} ${mandate}. Review in Admin Ops → Deposit Defaults.`,
    podId: pod.id,
    podName: pod.name,
    metadata: { defaultId: d.id, memberUserId: member.userId, owedUsd: d.owedUsd, payoutReceivedUsd: d.payoutReceivedUsd },
  });
  if (isNew) {
    sendEmail({
      to: memberUser?.email,
      kind: 'missed_deposit',
      subject: `Missed deposit in "${pod.name}" (week ${cycleWeek})`,
      text: `Hi ${member.displayName},

Your $${pod.depositTier.toFixed(2)} weekly deposit for "${pod.name}" (week ${cycleWeek}) could not be taken from your MutualPool balance.

Please add funds and make the deposit from the pod page within 24 hours of this notice. The other members of your pod have been told.

If it is still unpaid after 24 hours, you will be removed from the pod, your account will be restricted (no creating or joining pods, swaps, votes or hardship requests) until everything you owe is paid in full, and the amount will be debited from your bank account under the authorization you gave when you joined. Paying in full restores your account automatically.

Open MutualPool: ${appUrl()}`,
      onChange: requestFlush,
    });
    emailAdmins('admin_default', `${d.payoutReceivedUsd > 0 ? 'Default after payout' : 'Missed deposit'}: ${member.displayName} in "${pod.name}"`,
      `${member.displayName} missed the week ${cycleWeek} deposit in "${pod.name}". Owed: $${d.owedUsd.toFixed(2)}.${tookPayout} ${mandate}.

Review: ${appUrl()} → Admin Ops → Deposit Defaults.`);
    if (d.payoutReceivedUsd > 0) reportIncident('error', 'default_after_payout', `${member.displayName} defaulted after taking $${d.payoutReceivedUsd.toFixed(2)} in "${pod.name}"`, { defaultId: d.id, podId: pod.id, userId: member.userId });
  }
  if (isNew && input.trigger === 'THURSDAY_SWEEP') {
    // Default controls: the whole pod is told, the 24-hour clock starts, and a
    // second defaulting member in the same pod opens the pause vote.
    d.memberNotifiedAt = nowIso;
    d.removalDueAt = new Date(Date.now() + DEFAULT_REMOVAL_GRACE_MS).toISOString();
    const hoursText = `${Math.round(DEFAULT_REMOVAL_GRACE_MS / 3_600_000)} hours`;
    notifyPodMembers(pod, {
      type: 'POD_MEMBER_DEFAULT',
      title: `⚠️ ${member.displayName} missed this week's deposit`,
      message: `${member.displayName} did not make the Week ${cycleWeek} deposit ($${pod.depositTier.toFixed(2)}) in "${pod.name}". They have ${hoursText} to pay before they are removed from the pod and their account is restricted. ${d.bufferCoveredUsd > 0 ? 'The pod’s contingency buffer covered this week, so Friday’s payout is not affected.' : 'This week’s pot is short by that amount until it is paid.'}`,
      excludeUserId: member.userId,
      metadata: { defaultId: d.id, memberUserId: member.userId, removalDueAt: d.removalDueAt },
      email: {
        kind: 'pod_member_default',
        subject: `${member.displayName} missed this week's deposit in "${pod.name}"`,
        text: `${member.displayName} did not make the Week ${cycleWeek} deposit ($${pod.depositTier.toFixed(2)}) in your pod "${pod.name}".

They have ${hoursText} from now to pay. If they do not, they are removed from the pod, their account is restricted until they have paid in full, and the amount is collected from their bank account under the authorization they gave when they joined.

${d.bufferCoveredUsd > 0 ? 'The pod’s contingency buffer covered this week, so Friday’s payout is not affected.' : 'Until it is paid, this week’s pot is short by that amount.'} You are being told because every member of a pod should know where it stands. A friendly nudge from a teammate often resolves this fastest.`,
      },
    });
    d.podNotifiedAt = nowIso;
    // Creator pools: the vote opens only when the buffer can't cover the week.
    if (pod.creatorPoolId) {
      if ((input.potShortfallUsd || 0) > 0) noteCreatorShortfall(pod, cycleWeek, input.potShortfallUsd || 0);
    } else {
      checkPodDefaultThreshold(pod, d);
    }
  }
  return d;
}

// ---------------------------------------------------------------------------
// Default controls: pod-wide notice, timed removal + account restriction,
// automatic collection, restoration on full repayment, and the pause vote.
// Rules and constants: src/server/defaultControls.ts.
// ---------------------------------------------------------------------------
function restrictionFor(user: User | undefined | null): AccountRestriction | null {
  if (!user) return null;
  const fresh = users.find(u => u && u.id === user.id) || user;
  return fresh.accountRestriction?.status === 'RESTRICTED' ? fresh.accountRestriction : null;
}
function accountRestrictedResponse(res: Response, user: User) {
  const r = restrictionFor(user);
  return res.status(403).json({
    error: 'ACCOUNT_RESTRICTED',
    message: (r?.defaultIds || []).every(id => depositDefaults.find(x => x.id === id)?.trigger === 'DIRECT_PAY_MISSED')
      ? `Your account is restricted because of a missed pod payment ($${(r?.owedUsd || 0).toFixed(2)} owed). Pay the member you owe from the pod page; once they confirm it, your account is restored automatically.`
      : `Your account is restricted because of an unsettled missed deposit ($${(r?.owedUsd || 0).toFixed(2)} owed). Pay it in full from your pod page, or add funds so it can be collected, and your account is restored automatically.`,
    restriction: r,
  });
}
function podMemberUsers(pod: Pod, excludeUserId?: string): User[] {
  const out: User[] = [];
  for (const m of pod.members) {
    if (!m || !m.userId || m.userId === excludeUserId) continue;
    const u = users.find(x => x && x.id === m.userId);
    if (u) out.push(u);
  }
  return out;
}
// One in-app notification (and optionally one email) to every member of a pod.
function notifyPodMembers(pod: Pod, input: {
  type: NotificationType;
  title: string;
  message: string;
  excludeUserId?: string;
  metadata?: Record<string, unknown>;
  email?: { kind: string; subject: string; text: string };
}): void {
  for (const u of podMemberUsers(pod, input.excludeUserId)) {
    try {
      createNotification({ userId: u.id, type: input.type, title: input.title, message: input.message, podId: pod.id, podName: pod.name, metadata: input.metadata }, { email: input.email ? false : undefined });
      if (input.email) {
        sendEmail({
          to: u.email,
          kind: input.email.kind,
          subject: input.email.subject,
          text: `Hi ${u.displayName},

${input.email.text}

Open MutualPool: ${appUrl()}`,
          onChange: requestFlush,
        });
      }
    } catch (err) {
      console.warn('[notifyPodMembers]', err);
    }
  }
}
function unsettledDefaultsFor(userId: string): DepositDefault[] {
  return depositDefaults.filter(d => d.userId === userId && isUnsettled(d));
}
// Restrict an account over an unsettled default. Idempotent: re-running only
// refreshes the amount owed.
function restrictAccount(user: User | undefined, d: DepositDefault): void {
  if (!user) return;
  const open = unsettledDefaultsFor(user.id);
  if (open.length === 0) return;
  const owed = roundCents(open.reduce((s, x) => s + defaultRemainingUsd(x), 0));
  const already = user.accountRestriction?.status === 'RESTRICTED';
  user.accountRestriction = {
    status: 'RESTRICTED',
    reason: 'DEPOSIT_DEFAULT',
    since: already ? user.accountRestriction!.since : new Date().toISOString(),
    defaultIds: open.map(x => x.id),
    owedUsd: owed,
  };
  saveUsersToDisk();
  if (already) return;
  // Direct Pay defaults are settled by paying the member owed, never by MutualPool collecting.
  const direct = open.every(x => x.trigger === 'DIRECT_PAY_MISSED');
  if (direct) {
    addAuditLog(d.podId, 'SYSTEM', 'MutualPool Default Monitor', 'ACCOUNT_RESTRICTED',
      `${user.displayName}'s account was restricted: $${owed.toFixed(2)} in missed Direct Pay payments. No new pods, swaps or votes until they are paid and confirmed.`,
      { userId: user.id, owedUsd: owed, defaultIds: open.map(x => x.id) });
    createNotification({
      userId: user.id,
      type: 'ACCOUNT_RESTRICTED',
      title: '🔒 Account restricted',
      message: `Your account is restricted until your missed payments ($${owed.toFixed(2)}) are paid to the members you owe and confirmed by them. Pay from the pod page. Everything is restored automatically once it's settled.`,
      podId: d.podId,
      podName: d.podName,
      metadata: { defaultIds: open.map(x => x.id), owedUsd: owed },
    });
    sendEmail({
      to: user.email,
      kind: 'account_restricted',
      subject: 'Your MutualPool account is restricted',
      text: `Hi ${user.displayName},

Your MutualPool account is restricted because $${owed.toFixed(2)} in missed pod payments hasn't been paid.

While restricted you cannot create or join pods, swap slots or vote. Pay the members you owe from the pod page; once they confirm the payments arrived, your account is restored automatically.

Open MutualPool: ${appUrl()}`,
      onChange: requestFlush,
    });
    return;
  }
  addAuditLog(d.podId, 'SYSTEM', 'MutualPool Default Monitor', 'ACCOUNT_RESTRICTED',
    `${user.displayName}'s account was restricted: $${owed.toFixed(2)} owed from missed deposits. No new pods, swaps, votes or hardship requests until it is paid in full.`,
    { userId: user.id, owedUsd: owed, defaultIds: open.map(x => x.id) });
  createNotification({
    userId: user.id,
    type: 'ACCOUNT_RESTRICTED',
    title: '🔒 Account restricted',
    message: `Your account is restricted until the $${owed.toFixed(2)} you owe from missed deposits is paid in full. You can still add funds and pay. Everything is restored automatically once it is settled.`,
    podId: d.podId,
    podName: d.podName,
    metadata: { defaultIds: open.map(x => x.id), owedUsd: owed },
  });
  sendEmail({
    to: user.email,
    kind: 'account_restricted',
    subject: 'Your MutualPool account is restricted',
    text: `Hi ${user.displayName},

Your MutualPool account is restricted because $${owed.toFixed(2)} from missed deposits is still unpaid.

While restricted you cannot create or join pods, swap slots, vote, or request hardship help. You can still add funds to your balance and pay what you owe. As soon as it is paid in full, your account is restored automatically.

If it is not paid, the amount is debited from your linked bank account under the authorization you gave when you joined.

Open MutualPool: ${appUrl()}`,
    onChange: requestFlush,
  });
}
function maybeRestoreAccount(userId: string): void {
  const user = users.find(u => u && u.id === userId);
  if (!user || user.accountRestriction?.status !== 'RESTRICTED') return;
  if (unsettledDefaultsFor(userId).length > 0) return;
  const since = user.accountRestriction.since;
  const last = depositDefaults.find(d => d.userId === userId);
  delete user.accountRestriction;
  saveUsersToDisk();
  addAuditLog(last?.podId || '', 'SYSTEM', 'MutualPool Default Monitor', 'ACCOUNT_RESTORED',
    `${user.displayName}'s account was restored: every missed deposit has been paid in full (restricted since ${since}).`,
    { userId });
  createNotification({
    userId,
    type: 'ACCOUNT_RESTORED',
    title: '✅ Account restored',
    message: 'Everything you owed from missed deposits is paid. Your account is fully restored: you can create and join pods again.',
  });
  sendEmail({
    to: user.email,
    kind: 'account_restored',
    subject: 'Your MutualPool account is restored',
    text: `Hi ${user.displayName},

Everything you owed from missed deposits has been paid in full, so your MutualPool account is fully restored. You can create and join pods again.

Thank you for settling it.

Open MutualPool: ${appUrl()}`,
    onChange: requestFlush,
  });
}
// Split this week's uncovered shortfall among the members who are not in
// default (the COVER outcome of a pause vote). Cover deposits are recorded as
// ordinary deposits with a dep_cover_ id, so the week is never charged twice.
function applyCoverShare(pod: Pod, cycleWeek: number, details: string[]): void {
  if (!pod.coverShareActive || pod.status !== 'ACTIVE') return;
  const cycleId = `cyc_w${cycleWeek}`;
  const shortfall = pod.creatorPoolId
    // Creator pools track every uncovered gap by week (missed deposits and the
    // empty slots of members removed after being paid).
    ? roundCents(Number(pod.creatorShortfallUsdByWeek?.[String(cycleWeek)]) || 0)
    : roundCents(depositDefaults
      .filter(d => d.podId === pod.id && d.cycleWeek === cycleWeek && isUnsettled(d))
      .reduce((s, d) => s + (Number(d.potShortfallUsd) || 0), 0));
  const alreadyCovered = roundCents(deposits
    .filter(d => d && d.podId === pod.id && d.cycleId === cycleId && d.status === 'COMPLETE' && d.id.startsWith('dep_cover_'))
    .reduce((s, d) => s + d.amount, 0));
  const remaining = roundCents(Math.max(0, shortfall - alreadyCovered));
  if (remaining <= 0) return;
  const defaulters = new Set(defaultingUserIds(pod.id, depositDefaults));
  const coverers = pod.members.filter(m => m && m.userId && !defaulters.has(m.userId));
  const share = coverShareUsd(remaining, coverers.length);
  if (share <= 0) return;
  let covered = 0;
  for (const m of coverers) {
    const u = users.find(x => x && x.id === m.userId);
    if (!u) continue;
    if (!debitLedger(u, share)) {
      createNotification({ userId: u.id, type: 'DEPOSIT_DUE', title: 'Cover share could not be taken', message: `Your $${share.toFixed(2)} share of this week's missing deposits in "${pod.name}" could not be taken: your balance is too low. Add funds so the pod stays whole.`, podId: pod.id, podName: pod.name });
      details.push(`[${pod.name}] Cover share $${share.toFixed(2)} not available from ${m.displayName}`);
      continue;
    }
    deposits.unshift({
      id: `dep_cover_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      membershipId: m.id,
      podId: pod.id,
      cycleId,
      userId: m.userId,
      userName: m.displayName,
      amount: share,
      stripePaymentId: newLedgerId('ledger_cover'),
      status: 'COMPLETE',
      createdAt: new Date().toISOString(),
    });
    pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + share);
    mv(MEMBER(u.id), POD(pod.id), share, 'COVER_SHARE', `Week ${cycleWeek} cover share`, { podId: pod.id, userId: u.id, cycleWeek });
    covered = roundCents(covered + share);
    createNotification({ userId: u.id, type: 'DEPOSIT_CONFIRMED', title: '🤝 Cover share taken', message: `$${share.toFixed(2)}, your equal share of this week's missing deposits in "${pod.name}", was taken from your balance as the members agreed.`, podId: pod.id, podName: pod.name, metadata: { cycleWeek, share } });
    details.push(`[${pod.name}] Cover share $${share.toFixed(2)} from ${m.displayName} (Week ${cycleWeek})`);
  }
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'COVER_SHARE_CHARGED',
    `Members covered $${covered.toFixed(2)} of this week's $${remaining.toFixed(2)} shortfall ($${share.toFixed(2)} each from ${coverers.length} member(s)) as agreed in the pause vote.`,
    { cycleWeek, shortfallUsd: remaining, coveredUsd: covered, shareUsd: share });
}
function applyPauseVoteOutcome(pod: Pod, outcome: PodPauseVoteChoice, now: Date): void {
  const vote = pod.pauseVote;
  if (!vote || vote.status !== 'OPEN') return;
  vote.status = 'RESOLVED';
  vote.outcome = outcome;
  vote.resolvedAt = now.toISOString();
  const { pause, cover, eligible } = tallyPauseVote(vote);
  const tallyText = `${pause} to pause, ${cover} to cover, of ${eligible} eligible`;
  if (outcome === 'PAUSE') {
    pod.status = 'PAUSED';
    pod.pausedAt = now.toISOString();
    pod.pauseReason = pod.creatorPoolId
      ? `Missed deposits the buffer could not cover (vote: ${tallyText}).`
      : `Two or more members in unsettled default (vote: ${tallyText}).`;
    pod.coverShareActive = false;
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_PAUSED',
      `Pod paused by member vote (${tallyText}). Weekly deposits and payouts are on hold until the missed deposits are settled and an administrator resumes the pod.`,
      { voteId: vote.id, pause, cover, eligible });
    notifyPodMembers(pod, {
      type: 'POD_PAUSED',
      title: '⏸️ Pod paused',
      message: `"${pod.name}" is paused (vote: ${tallyText}). No deposits are taken and no payouts made until the missed deposits are settled and the pod is resumed. Money in your balance stays yours.`,
      metadata: { voteId: vote.id },
      email: {
        kind: 'pod_paused',
        subject: `"${pod.name}" is paused`,
        text: `The members of "${pod.name}" voted to pause the pod (${tallyText}).

While paused, no weekly deposits are taken and no payouts are made. Money already in your MutualPool balance stays yours. The pod resumes once the missed deposits are settled and an administrator restarts it. We will keep you informed.`,
      },
    });
    notifyAdmins({ type: 'STATUS_CHANGE', title: '⏸️ Pod paused by vote', message: `"${pod.name}" was paused by its members (${tallyText}). Resume it from Admin Ops once the defaults are settled.`, podId: pod.id, podName: pod.name, metadata: { voteId: vote.id } });
  } else {
    pod.coverShareActive = true;
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_PAUSE_VOTED',
      `Members voted to keep the pod going and cover the missing deposits between them (${tallyText}). Each Thursday the shortfall is split among the members not in default until the defaults are settled.`,
      { voteId: vote.id, pause, cover, eligible });
    notifyPodMembers(pod, {
      type: 'POD_PAUSE_VOTE',
      title: '🤝 Pod continues: members will cover',
      message: `"${pod.name}" stays active (vote: ${tallyText}). Each Thursday the missing deposits are split equally among the members not in default and taken from their balances, until the defaults are settled or the members are replaced.`,
      metadata: { voteId: vote.id },
      email: {
        kind: 'pod_cover',
        subject: `"${pod.name}" continues: members will cover the missing deposits`,
        text: `The members of "${pod.name}" voted to keep the pod going (${tallyText}).

Each Thursday, the deposits missed by the members in default are split equally among the rest of you and taken from your MutualPool balances, until those defaults are settled or the members are replaced. Keep enough balance to cover your own deposit plus your share.`,
      },
    });
    applyCoverShare(pod, pod.currentCycleWeek || 1, []);
  }
  savePodsToDisk();
}
function openPauseVote(pod: Pod, newest: DepositDefault): void {
  const now = new Date();
  const vote = buildPauseVote({ id: newLedgerId('pvote'), pod, defaults: depositDefaults, now });
  pod.pauseVote = vote;
  const names = vote.defaulterUserIds.map(id =>
    pod.members.find(m => m.userId === id)?.displayName
    || depositDefaults.find(d => d.userId === id && d.podId === pod.id)?.userName
    || 'a member');
  const closes = new Date(vote.closesAt).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET';
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_PAUSE_VOTE_OPENED',
    `Pause vote opened: ${names.join(' and ')} have unsettled missed deposits. ${vote.eligibleVoterIds.length} member(s) may vote PAUSE or COVER until ${closes}.`,
    { voteId: vote.id, defaulterUserIds: vote.defaulterUserIds, closesAt: vote.closesAt });
  notifyPodMembers(pod, {
    type: 'POD_PAUSE_VOTE',
    title: '🗳️ Pod Pause notice: your vote is needed',
    message: `${names.join(' and ')} both have unsettled missed deposits in "${pod.name}", which puts the pod at high risk. Members not in default can vote to PAUSE the pod or to COVER the missing deposits between them each week. The vote closes ${closes}. If it is not decided, the pod pauses.`,
    metadata: { voteId: vote.id, podId: pod.id },
    email: {
      kind: 'pod_pause_vote',
      subject: `Pod Pause notice for "${pod.name}": your vote is needed`,
      text: `${names.join(' and ')} both have unsettled missed deposits in "${pod.name}". That makes the pod high risk, so it is up to the members who are paying to decide what happens next:

• PAUSE: deposits and payouts stop until the defaults are settled.
• COVER: the pod keeps going and the remaining members split the missing deposits each Thursday until the defaults are settled.

Vote from the pod page. The vote closes ${closes}. If it is not decided by then, the pod pauses.`,
    },
  });
  notifyAdmins({
    type: 'STATUS_CHANGE',
    title: '🗳️ Pod pause vote opened',
    message: `"${pod.name}" has ${vote.defaulterUserIds.length} members in unsettled default (${names.join(', ')}). The ${vote.eligibleVoterIds.length} remaining member(s) are voting to pause or cover until ${closes}.`,
    podId: pod.id,
    podName: pod.name,
    metadata: { voteId: vote.id, defaulterUserIds: vote.defaulterUserIds },
  });
  // The newest defaulter is told they are the second default in this pod.
  newest.secondDefaultNoticeAt = now.toISOString();
  const second = users.find(u => u && u.id === newest.userId);
  if (second) {
    const owed = defaultRemainingUsd(newest);
    createNotification({
      userId: second.id,
      type: 'PAYMENT_FAILED',
      title: '⚠️ Second default in your pod',
      message: `You are the second member of "${pod.name}" with an unsettled missed deposit. The other members are now voting on whether to pause the pod. Paying what you owe ($${owed.toFixed(2)}) right away is the only way to prevent that.`,
      podId: pod.id,
      podName: pod.name,
      metadata: { defaultId: newest.id, voteId: vote.id },
    });
    sendEmail({
      to: second.email,
      kind: 'second_default_notice',
      subject: `Second default in "${pod.name}": the pod may be paused`,
      text: `Hi ${second.displayName},

You are the second member of "${pod.name}" with an unsettled missed deposit. Because two members are now in default, the other members are voting on whether to pause the pod.

Paying what you owe ($${owed.toFixed(2)}) right away is the only way to prevent that. Add funds to your balance and make the deposit from the pod page.

Open MutualPool: ${appUrl()}`,
      onChange: requestFlush,
    });
  }
  savePodsToDisk();
}
function checkPodDefaultThreshold(pod: Pod, newest: DepositDefault): void {
  if (pod.status !== 'ACTIVE') return;
  if (pod.pauseVote?.status === 'OPEN') return;
  const current = defaultingUserIds(pod.id, depositDefaults);
  if (current.length < PAUSE_VOTE_DEFAULTERS) return;
  // Members already chose to cover these defaulters: only a new one reopens the question.
  if (pod.pauseVote?.status === 'RESOLVED' && pod.pauseVote.outcome === 'COVER') {
    const prev = new Set(pod.pauseVote.defaulterUserIds);
    if (current.every(id => prev.has(id))) return;
  }
  openPauseVote(pod, newest);
}
function etDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET';
}
// After a removal from a private pod: the remaining members decide whether to
// list the pod publicly so a verified member can take the open slot.
function openReplacementVote(pod: Pod, removed: PodMembership): void {
  const now = new Date();
  const vote = buildReplacementVote({ id: newLedgerId('rvote'), pod, defaults: depositDefaults, removedUserId: removed.userId, removedUserName: removed.displayName, now });
  pod.replacementVote = vote;
  const closes = etDateTime(vote.closesAt);
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_REPLACEMENT_VOTE_OPENED',
    `Replacement vote opened after ${removed.displayName} was removed: ${vote.eligibleVoterIds.length} member(s) may vote to list the pod publicly (OPEN) or keep it private (KEEP) until ${closes}.`,
    { voteId: vote.id, removedUserId: removed.userId, closesAt: vote.closesAt });
  notifyPodMembers(pod, {
    type: 'POD_REPLACEMENT_VOTE',
    title: '🗳️ Fill the open slot? Your vote is needed',
    message: `${removed.displayName}'s slot in "${pod.name}" is open. Vote to list the pod publicly so a verified member can take over the remaining weeks, or keep it private and continue with ${pod.members.length} members. The vote closes ${closes}; if undecided, the pod stays private.`,
    excludeUserId: removed.userId,
    metadata: { voteId: vote.id, removedUserId: removed.userId },
    email: {
      kind: 'pod_replacement_vote',
      subject: `Fill the open slot in "${pod.name}"? Your vote is needed`,
      text: `${removed.displayName} was removed from "${pod.name}", so one slot is open. The members decide what happens next:

• OPEN: list the pod publicly so a verified MutualPool member can take over the remaining weeks.
• KEEP: stay private and continue with ${pod.members.length} members.

Vote from the pod page. The vote closes ${closes}. If it is not decided by then, the pod stays private.`,
    },
  });
}
function applyReplacementVoteOutcome(pod: Pod, outcome: PodReplacementVoteChoice, now: Date): void {
  const vote = pod.replacementVote;
  if (!vote || vote.status !== 'OPEN') return;
  vote.status = 'RESOLVED';
  vote.outcome = outcome;
  vote.resolvedAt = now.toISOString();
  const { open, keep, eligible } = tallyReplacementVote(vote);
  const tallyText = `${open} to open, ${keep} to keep private, of ${eligible} eligible`;
  if (outcome === 'OPEN') {
    pod.podType = 'OPEN_POD';
    pod.isPrioritizedForReplacement = true;
    pod.replacementVacanciesCount = (pod.replacementVacanciesCount || 0) + 1;
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_OPENED_TO_PUBLIC',
      `Members voted to list the pod publicly to fill ${vote.removedUserName}'s slot (${tallyText}).`, { voteId: vote.id, open, keep, eligible });
    notifyPodMembers(pod, {
      type: 'POD_REPLACEMENT_VOTE',
      title: '🌐 Pod listed publicly to fill the slot',
      message: `"${pod.name}" is now listed as an Open Pod (vote: ${tallyText}). A verified member can take over the open slot's remaining weeks.`,
      metadata: { voteId: vote.id },
      email: { kind: 'pod_opened_public', subject: `"${pod.name}" is now listed publicly`, text: `The members of "${pod.name}" voted to list the pod publicly (${tallyText}) so a verified member can fill the open slot. You will be told when someone joins.` },
    });
  } else {
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_REPLACEMENT_VOTED',
      `Members voted to keep the pod private and continue with ${pod.members.length} members (${tallyText}).`, { voteId: vote.id, open, keep, eligible });
    notifyPodMembers(pod, {
      type: 'POD_REPLACEMENT_VOTE',
      title: '🔒 Pod stays private',
      message: `"${pod.name}" stays private and continues with ${pod.members.length} members (vote: ${tallyText}).`,
      metadata: { voteId: vote.id },
      email: { kind: 'pod_kept_private', subject: `"${pod.name}" stays private`, text: `The members of "${pod.name}" voted to keep the pod private (${tallyText}). The rotation continues with ${pod.members.length} members.` },
    });
  }
  savePodsToDisk();
}
// Every member has been paid: thank the pod and give the creator the choice to
// start a new round (a new pod with the same settings, members invited) or close it.
function onPodCompleted(pod: Pod): void {
  if (pod.completedAt) return;
  // Creator-pool pods have no "new round" step: the creator opens new pools.
  if (pod.creatorPoolId) {
    completeCreatorPod(pod);
    return;
  }
  // MutualPool-hosted pods have no creator to renew them: members rejoin
  // through Join a Pod, which matches them to the next pod in their range.
  if (hostTypeOf(pod) === 'MUTUALPOOL') {
    const doneIso = new Date().toISOString();
    pod.completedAt = doneIso;
    pod.renewalDecision = 'CLOSED';
    addAuditLog(pod.id, 'SYSTEM', MUTUALPOOL_HOST_NAME, 'POD_COMPLETED', 'Every member has received a payout. This MutualPool-hosted pod is complete.', { memberCount: pod.members.length });
    notifyPodMembers(pod, {
      type: 'POD_COMPLETED',
      title: '🎉 Savings cycle complete',
      message: `Every member of "${pod.name}" has received their payout. You kept your commitment week after week. Use Join a Pod to start your next cycle.`,
      metadata: { completedAt: doneIso },
      email: { kind: 'pod_completed', subject: `"${pod.name}" is complete`, text: `Every member of "${pod.name}" has received their payout. Thank you for seeing it through.\n\nWhen you are ready for your next savings cycle, open MutualPool and choose Join a Pod.` },
    });
    return;
  }
  const nowIso = new Date().toISOString();
  pod.completedAt = nowIso;
  pod.renewalDecision = 'PENDING';
  if (pod.pauseVote?.status === 'OPEN') { pod.pauseVote.status = 'RESOLVED'; pod.pauseVote.resolvedAt = nowIso; }
  if (pod.replacementVote?.status === 'OPEN') { pod.replacementVote.status = 'RESOLVED'; pod.replacementVote.resolvedAt = nowIso; }
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool', 'POD_COMPLETED', `Every member has received a payout. ${pod.creatorName} may start a new round or close the pod.`, { memberCount: pod.members.length });
  notifyPodMembers(pod, {
    type: 'POD_COMPLETED',
    title: '🎉 Pod complete',
    message: `Every member of "${pod.name}" has received their payout. Thank you for seeing it through. ${pod.creatorName} can now start a new round with the same group or close the pod; you will be invited if a new round starts.`,
    excludeUserId: pod.createdBy,
    metadata: { completedAt: nowIso },
    email: { kind: 'pod_completed', subject: `"${pod.name}" is complete`, text: `Every member of "${pod.name}" has received their payout. Thank you for seeing it through.\n\n${pod.creatorName} can now start a new round with the same group or close the pod. If a new round starts you will receive an invitation.` },
  });
  const creator = users.find(u => u && u.id === pod.createdBy);
  if (creator) {
    createNotification({
      userId: creator.id,
      type: 'POD_COMPLETED',
      title: '🎉 Your pod is complete. Start a new round?',
      message: `Every member of "${pod.name}" has been paid out. Open the pod page to start a new round with the same settings (your members are invited automatically) or to close it.`,
      podId: pod.id,
      podName: pod.name,
      metadata: { completedAt: nowIso, renewal: true },
    });
    sendEmail({
      to: creator.email,
      kind: 'pod_completed_creator',
      subject: `"${pod.name}" is complete: start a new round?`,
      text: `Hi ${creator.displayName},

Every member of "${pod.name}" has received their payout. Well done.

You now have a choice, from the pod page:
• Start a new round: a new pod with the same settings; your members are invited automatically.
• Close the pod: it stays in your history as completed.

Open MutualPool: ${appUrl()}`,
      onChange: requestFlush,
    });
  }
}
// A new pod created as "a new round" of a completed one: link the two and
// invite the previous members.
function linkRenewal(newPod: Pod, fromPodId: unknown): void {
  if (typeof fromPodId !== 'string' || !fromPodId) return;
  const old = pods.find(p => p && p.id === fromPodId);
  if (!old || old.createdBy !== newPod.createdBy || old.status !== 'COMPLETED' || old.renewalDecision === 'RENEWED') return;
  old.renewalDecision = 'RENEWED';
  old.renewedToPodId = newPod.id;
  newPod.renewedFromPodId = old.id;
  addAuditLog(old.id, newPod.createdBy, newPod.creatorName, 'POD_RENEWED', `${newPod.creatorName} started a new round: "${newPod.name}".`, { newPodId: newPod.id });
  for (const m of old.members) {
    if (!m || !m.userId || m.userId === newPod.createdBy) continue;
    const u = users.find(x => x && x.id === m.userId);
    if (!u) continue;
    createNotification({
      userId: u.id,
      type: 'POD_JOINED',
      title: `🔁 New round of "${old.name}"`,
      message: `${newPod.creatorName} started "${newPod.name}" with the same settings as your completed pod. Join with invite code ${newPod.inviteCode} from Explore Pods, or ask ${newPod.creatorName} for the invite link.`,
      podId: newPod.id,
      podName: newPod.name,
      metadata: { inviteCode: newPod.inviteCode, renewedFromPodId: old.id },
    });
    sendEmail({
      to: u.email,
      kind: 'pod_renewal_invite',
      subject: `${newPod.creatorName} started a new round of "${old.name}"`,
      text: `Hi ${u.displayName},

${newPod.creatorName} started a new round: "${newPod.name}", with the same weekly deposit ($${newPod.depositTier.toFixed(2)}) and settings as the pod you just completed together.

Invite code: ${newPod.inviteCode}

Open MutualPool: ${appUrl()}`,
      onChange: requestFlush,
    });
  }
}
// 24 hours after the notice and still unpaid: out of the pod, account
// restricted, collection started.
function autoRemoveDefaultedMember(d: DepositDefault, now: Date): void {
  const pod = pods.find(p => p && p.id === d.podId);
  const user = users.find(u => u && u.id === d.userId);
  const hoursText = `${Math.round(DEFAULT_REMOVAL_GRACE_MS / 3_600_000)} hours`;
  d.autoRemovedAt = now.toISOString();
  if (pod && pod.status === 'ACTIVE') {
    const member = pod.members.find(m => m && m.userId === d.userId);
    if (member) {
      recordRemovalDefault(pod, member, 'AUTO_REMOVE'); // extends this default with the deposits still owed
      // Creator pools hold an unpaid member's slot for the next follower and
      // never vote on listing the pod (CREATOR_POOLS_SPEC.md section 8).
      const creatorOutcome = pod.creatorPoolId ? removeCreatorPodMember(pod, member) : null;
      if (!creatorOutcome) removeMemberFromRotation(pod, d.userId);
      // An Open Pod is public already: just flag the vacancy. A Trusted Circle
      // stays private unless the remaining members vote to list it.
      const alreadyPublic = !creatorOutcome && pod.podType === 'OPEN_POD';
      if (alreadyPublic) {
        pod.isPrioritizedForReplacement = true;
        pod.replacementVacanciesCount = (pod.replacementVacanciesCount || 0) + 1;
      }
      const slotText = creatorOutcome === 'RETURNED'
        ? creatorRemovalText('RETURNED')
        : creatorOutcome === 'HELD'
        ? 'Their slot is open for the next follower who joins.'
        : creatorOutcome === 'PAID'
          ? "They had already been paid, so their slot can't be refilled. The pod's buffer covers their share each week."
          : creatorOutcome === 'COLLAPSED'
            ? 'Their payout week was too close to refill, so the slot was removed and everyone after it moves up a week.'
            : alreadyPublic
              ? 'The slot is open for a replacement member.'
              : 'The remaining members will vote on listing the pod publicly to fill the slot.';
      addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'MEMBER_AUTO_REMOVED',
        `${member.displayName} was removed from "${pod.name}": the Week ${d.cycleWeek} missed deposit was not paid within ${hoursText} of notice. Still owed: $${defaultRemainingUsd(d).toFixed(2)}. ${slotText}`,
        { defaultId: d.id, memberUserId: d.userId, remainingMembers: pod.memberCount });
      notifyPodMembers(pod, {
        type: 'STATUS_CHANGE',
        title: '👋 Member removed after missed deposit',
        message: `${member.displayName} was removed from "${pod.name}" after not paying the Week ${d.cycleWeek} deposit within ${hoursText}. What they owe is being collected under their bank debit authorization. ${slotText}`,
        excludeUserId: d.userId,
        metadata: { defaultId: d.id, memberUserId: d.userId },
        email: {
          kind: 'pod_member_removed',
          subject: `${member.displayName} was removed from "${pod.name}"`,
          text: `${member.displayName} was removed from your pod "${pod.name}" after not paying the Week ${d.cycleWeek} deposit within ${hoursText} of notice.

What they owe ($${defaultRemainingUsd(d).toFixed(2)}) is being collected under their bank debit authorization. Money recovered repays whoever fronted the deposit first, then bridges the pod's later weeks. ${slotText}`,
        },
      });
      if (!creatorOutcome && !alreadyPublic && pod.status === 'ACTIVE') openReplacementVote(pod, member);
      savePodsToDisk();
    }
  }
  if (user) {
    createNotification({
      userId: user.id,
      type: 'STATUS_CHANGE',
      title: 'Removed from pod after missed deposit',
      message: `You were removed from "${d.podName}" because the Week ${d.cycleWeek} deposit was not paid within ${hoursText}. You still owe $${defaultRemainingUsd(d).toFixed(2)}, which is collected under your bank debit authorization. Pay it in full to restore your account.`,
      podId: d.podId,
      podName: d.podName,
      metadata: { defaultId: d.id },
    });
    restrictAccount(user, d);
  }
  d.updatedAt = now.toISOString();
}
// Runs every minute from the scheduler (and on demand from the tick endpoint).
async function runDelinquencyTick(now: Date = new Date()): Promise<{ removed: number; collectionsStarted: number; votesResolved: number; creatorChanges: number; directPay: { weeksClosed: number; reminders: number; escalated: number } }> {
  let removed = 0;
  let collectionsStarted = 0;
  let votesResolved = 0;
  // Direct Pay: close weeks whose deadline passed (recording missed payments),
  // send reminders, escalate unconfirmed payments.
  let directPay = { weeksClosed: 0, reminders: 0, escalated: 0 };
  try {
    directPay = directPayTick(now);
  } catch (err) {
    console.error('[Direct Pay] tick failed:', err);
  }
  // Direct Pay fees: Friday billing of the week's confirmed payments, and retries.
  try {
    await directPayBillingTick(now);
  } catch (err) {
    console.error('[Direct Pay] fee billing failed:', err);
  }
  // Safety net: cover missed payments, pay recipients, collect from members who missed.
  try {
    await safetyNetTick(now);
  } catch (err) {
    console.error('[Safety net] tick failed:', err);
  }
  // Host Rewards: pay hosts monthly and when a pod ends.
  try {
    await hostRewardTick(now);
  } catch (err) {
    console.error('[Host rewards] tick failed:', err);
  }
  // Open seats: list undecided ones publicly after 48h, close ones too late to fill.
  try {
    vacancyTick(pods, now);
  } catch (err) {
    console.error('[Direct Pay] seat tick failed:', err);
  }
  // Brand campaigns whose run is over end by themselves (the advertiser is emailed).
  try {
    const due = campaignsDueToEnd(campaigns as LifecycleCampaign[], now);
    for (const c of due) campaignEnder?.(c, 'SCHEDULE', now);
    if (due.length) requestFlush();
  } catch (err) {
    console.error('[Campaigns] lifecycle tick failed:', err);
  }
  for (const d of [...depositDefaults]) {
    if (!removalDue(d, now)) continue;
    // Direct Pay: removal and restriction only. There is no bank collection.
    if (d.trigger === 'DIRECT_PAY_MISSED') {
      try {
        removeDirectPayDefaulter(d, now);
        removed += 1;
      } catch (err) {
        console.error('[Direct Pay] removal failed:', err);
      }
      continue;
    }
    try {
      autoRemoveDefaultedMember(d, now);
      removed += 1;
    } catch (err) {
      console.error('[Default controls] auto-remove failed:', err);
      continue;
    }
    if (!d.collectionStartedAt) {
      d.collectionStartedAt = now.toISOString();
      try {
        const r = await startAchCollection(d, { id: 'SYSTEM', displayName: 'MutualPool Default Monitor' }, undefined);
        if (r.ok) {
          collectionsStarted += 1;
        } else {
          const why = String((r.body as { message?: string }).message || (r.body as { error?: string }).error || 'unknown');
          addAuditLog(d.podId, 'SYSTEM', 'MutualPool Default Monitor', 'DELINQUENCY_HANDLED', `Automatic ACH collection could not start for ${d.userName}: ${why} Admins can retry from Admin Ops.`, { defaultId: d.id });
          notifyAdmins({ type: 'PAYMENT_FAILED', title: '⚠️ Automatic collection not started', message: `${d.userName} was removed from "${d.podName}" but the ACH debit could not start: ${why} Review in Admin Ops → Deposit Defaults.`, podId: d.podId, podName: d.podName, metadata: { defaultId: d.id } });
        }
      } catch (err) {
        console.error('[Default controls] auto-collection failed:', err);
      }
    }
  }
  for (const pod of pods) {
    if (!pod) continue;
    if (pod.pauseVote?.status === 'OPEN') {
      const outcome = resolvePauseVote(pod.pauseVote, now);
      if (outcome) {
        applyPauseVoteOutcome(pod, outcome, now);
        votesResolved += 1;
      }
    }
    if (pod.replacementVote?.status === 'OPEN') {
      const outcome = resolveReplacementVote(pod.replacementVote, now);
      if (outcome) {
        applyReplacementVoteOutcome(pod, outcome, now);
        votesResolved += 1;
      }
    }
  }
  // Creator pools: close pools after their enrollment period, start or
  // dissolve pods that stopped filling, remove held slots whose week came.
  let creatorChanges = 0;
  try {
    creatorChanges = runCreatorPoolTick(now);
  } catch (err) {
    console.error('[Creator pools] tick failed:', err);
  }
  if (removed || collectionsStarted || votesResolved || creatorChanges) {
    savePodsToDisk();
    saveUsersToDisk();
    requestFlush();
  }
  return { removed, collectionsStarted, votesResolved, creatorChanges, directPay };
}

// ---------------------------------------------------------------------------
// Direct Pay defaults (src/server/directPay.ts). Nobody fronts a missed Direct
// Pay payment (MutualPool holds no money), so the default records what the
// payer owes that week's recipient. The member and pod are told at once; if it
// is still unpaid after DIRECT_PAY_GRACE_MS the member is removed and their
// account restricted. It is settled only when the recipient (or an admin)
// confirms the payment arrived. There is no bank collection.
// ---------------------------------------------------------------------------
function recordDirectPayDefault(pod: Pod, member: PodMembership, payment: DirectPayment): string | null {
  const nowIso = new Date().toISOString();
  const cycleWeek = payment.cycleWeek;
  const existing = depositDefaults.find(x => x.podId === pod.id && x.userId === member.userId && x.cycleWeek === cycleWeek && x.trigger === 'DIRECT_PAY_MISSED' && x.status !== 'WRITTEN_OFF');
  if (existing) return existing.id;
  const d: DepositDefault = {
    id: newLedgerId('dflt'),
    podId: pod.id,
    podName: pod.name,
    userId: member.userId,
    userName: member.displayName,
    cycleWeek,
    depositTierUsd: pod.depositTier,
    trigger: 'DIRECT_PAY_MISSED',
    bufferCoveredUsd: 0,
    escrowCoveredUsd: 0,
    potShortfallUsd: roundCents(payment.amountUsd),
    remainingObligationUsd: 0,
    owedUsd: 0,
    recoveredUsd: 0,
    reserveUsd: 0,
    recoveries: [],
    status: 'OPEN',
    memberRemoved: false,
    payoutReceivedUsd: member.hasReceivedPayout ? roundCents(Number(member.payoutNetAmountUsd) || 0) : 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  depositDefaults.unshift(d);
  refreshDefaultStatus(d);
  d.memberNotifiedAt = nowIso;
  d.podNotifiedAt = nowIso;
  d.removalDueAt = new Date(new Date(payment.lateAt || nowIso).getTime() + DIRECT_PAY_GRACE_MS).toISOString();
  const hoursText = `${Math.round(DIRECT_PAY_GRACE_MS / 3_600_000)} hours`;
  const amount = `$${payment.amountUsd.toFixed(2)}`;
  const tookPayout = d.payoutReceivedUsd > 0 ? ' They have already received their own payout in this pod.' : '';
  const memberUser = users.find(u => u && u.id === member.userId);
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'DEPOSIT_DEFAULT_RECORDED',
    `${member.displayName} did not mark their week ${cycleWeek} payment of ${amount} to ${payment.recipientName} as paid by the deadline (Direct Pay).${tookPayout}`,
    { defaultId: d.id, memberUserId: member.userId, cycleWeek, paymentId: payment.id, trigger: 'DIRECT_PAY_MISSED', owedUsd: d.owedUsd });
  createNotification({
    userId: member.userId,
    type: 'PAYMENT_FAILED',
    title: `Week ${cycleWeek} payment is late`,
    message: `You haven't marked your ${amount} payment to ${payment.recipientName} in "${pod.name}" as paid. Send it now from the pod page and tap "I paid". If it isn't paid within ${hoursText}, you'll be removed from the pod and your account restricted until it's settled.`,
    podId: pod.id,
    podName: pod.name,
    metadata: { defaultId: d.id, paymentId: payment.id },
  });
  sendEmail({
    to: memberUser?.email,
    kind: 'direct_pay_missed',
    subject: `Late: your week ${cycleWeek} payment in "${pod.name}"`,
    text: `Hi ${member.displayName},

Your week ${cycleWeek} payment of ${amount} to ${payment.recipientName} in "${pod.name}" wasn't marked as paid by the deadline. The other members of your pod have been told.

Please send it now with Cash App, Venmo, PayPal or Zelle from the pod page, then tap "I paid". It's settled once ${payment.recipientName} confirms it arrived.

If it isn't paid within ${hoursText}, you'll be removed from the pod and your account will be restricted (no creating or joining pods) until it's settled.

Open MutualPool: ${appUrl()}`,
    onChange: requestFlush,
  });
  notifyPodMembers(pod, {
    type: 'POD_MEMBER_DEFAULT',
    title: `${member.displayName} hasn't paid this week`,
    message: `${member.displayName} didn't mark their week ${cycleWeek} payment (${amount}) to ${payment.recipientName} as paid by the deadline. They have ${hoursText} before they're removed from the pod. A friendly nudge often helps.`,
    excludeUserId: member.userId,
    metadata: { defaultId: d.id, memberUserId: member.userId, removalDueAt: d.removalDueAt },
  });
  notifyAdmins({
    type: 'PAYMENT_FAILED',
    title: d.payoutReceivedUsd > 0 ? '🚨 Direct Pay: missed payment after payout' : 'Direct Pay: missed payment',
    message: `${member.displayName} didn't pay week ${cycleWeek} (${amount} to ${payment.recipientName}) in "${pod.name}".${tookPayout}`,
    podId: pod.id,
    podName: pod.name,
    metadata: { defaultId: d.id, paymentId: payment.id },
  });
  if (d.payoutReceivedUsd > 0) reportIncident('error', 'default_after_payout', `${member.displayName} missed a Direct Pay payment after receiving their payout in "${pod.name}"`, { defaultId: d.id, podId: pod.id, userId: member.userId });
  // Nobody can be charged to cover a Direct Pay pod, so there is no cover vote:
  // admins decide what happens when several members fall behind.
  const behind = defaultingUserIds(pod.id, depositDefaults);
  if (behind.length >= PAUSE_VOTE_DEFAULTERS) {
    notifyAdmins({ type: 'PAYMENT_FAILED', title: 'Direct Pay: several members behind', message: `${behind.length} members of "${pod.name}" have unpaid weeks. Consider pausing the pod.`, podId: pod.id, podName: pod.name, metadata: { memberUserIds: behind } });
  }
  return d.id;
}

// A late Direct Pay payment was confirmed: settle that much of the default.
function settleDirectPayDefault(defaultId: string, payment: DirectPayment): void {
  const d = depositDefaults.find(x => x.id === defaultId);
  if (!d || d.status === 'RECOVERED' || d.status === 'WRITTEN_OFF') return;
  const applied = roundCents(Math.min(payment.amountUsd, defaultRemainingUsd(d)));
  if (applied <= 0) return;
  d.recoveredUsd = roundCents((d.recoveredUsd || 0) + applied);
  d.recoveries.push({ at: new Date().toISOString(), amountUsd: applied, source: 'DIRECT_PAYMENT', ref: payment.id });
  refreshDefaultStatus(d); // restores the account once every default is settled
  addAuditLog(d.podId, 'SYSTEM', 'MutualPool Default Monitor', 'DEFAULT_RECOVERY_APPLIED',
    `${d.userName}'s late week ${d.cycleWeek} payment of $${applied.toFixed(2)} to ${payment.recipientName} was confirmed. Remaining owed: $${defaultRemainingUsd(d).toFixed(2)}. Status: ${d.status}.`,
    { defaultId: d.id, amountUsd: applied, source: 'DIRECT_PAYMENT', paymentId: payment.id, status: d.status });
  savePodsToDisk();
  saveUsersToDisk();
}

// Safety-net pods (src/server/safetyNet.ts): each payment the safety net covers
// beyond the first missed week adds to the member's default, so the account
// stays restricted until they repay MutualPool.
function addSafetyNetOwed(defaultId: string, amountUsd: number, ref: string): void {
  const d = depositDefaults.find(x => x.id === defaultId);
  if (!d) return;
  d.remainingObligationUsd = roundCents((d.remainingObligationUsd || 0) + amountUsd);
  if (d.status === 'WRITTEN_OFF') return;
  refreshDefaultStatus(d);
  addAuditLog(d.podId, 'SYSTEM', 'MutualPool Safety Net', 'DEFAULT_OBLIGATION_ADDED' as any,
    `The safety net covered another of ${d.userName}'s payments ($${amountUsd.toFixed(2)}). Now owed to MutualPool: $${defaultRemainingUsd(d).toFixed(2)}.`,
    { defaultId: d.id, amountUsd, ref });
  restrictAccount(users.find(u => u && u.id === d.userId), d);
}

// A member repaid the safety net: settle their removed-member defaults in
// safety-net pods, oldest first. Paying everything restores the account.
function applySafetyNetRepayment(userId: string, amountUsd: number, ref: string): void {
  let left = roundCents(amountUsd);
  const open = depositDefaults
    .filter(d => d.userId === userId && d.trigger === 'DIRECT_PAY_MISSED' && d.memberRemoved && (d.status === 'OPEN' || d.status === 'COLLECTING') && usesSafetyNet(pods.find(p => p && p.id === d.podId)))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const at = new Date().toISOString();
  for (const d of open) {
    if (left <= 0.005) break;
    const applied = roundCents(Math.min(left, defaultRemainingUsd(d)));
    if (applied <= 0) continue;
    d.recoveredUsd = roundCents((d.recoveredUsd || 0) + applied);
    d.recoveries.push({ at, amountUsd: applied, source: 'SAFETY_NET_REPAYMENT', ref });
    refreshDefaultStatus(d);
    left = roundCents(left - applied);
    addAuditLog(d.podId, 'SYSTEM', 'MutualPool Safety Net', 'DEFAULT_RECOVERY_APPLIED',
      `${d.userName} repaid $${applied.toFixed(2)} that the safety net covered (week ${d.cycleWeek} default). Remaining owed: $${defaultRemainingUsd(d).toFixed(2)}. Status: ${d.status}.`,
      { defaultId: d.id, amountUsd: applied, source: 'SAFETY_NET_REPAYMENT', ref });
  }
  const user = users.find(u => u && u.id === userId);
  const stillOpen = unsettledDefaultsFor(userId);
  if (user && stillOpen.length) restrictAccount(user, stillOpen[0]);
  if (left > 0.005) {
    notifyAdmins({ type: 'PAYMENT_FAILED', title: 'Safety-net repayment larger than the default', message: `${user?.displayName || userId} repaid $${left.toFixed(2)} more than their open defaults (ref ${ref}). Check their defaults in Admin Ops.`, metadata: { userId, ref } });
  }
  savePodsToDisk();
  saveUsersToDisk();
}

// Still unpaid when the grace period ends (or an admin ends it early): out of
// the pod and restricted.
function removeDirectPayDefaulter(d: DepositDefault, now: Date, byAdmin?: User): void {
  const pod = pods.find(p => p && p.id === d.podId);
  const user = users.find(u => u && u.id === d.userId);
  const hoursText = `${Math.round(DIRECT_PAY_GRACE_MS / 3_600_000)} hours`;
  const unpaidText = byAdmin ? 'was missed' : `wasn't made within ${hoursText} of the deadline`;
  d.autoRemovedAt = now.toISOString();
  if (pod && pod.status === 'ACTIVE') {
    const member = pod.members.find(m => m && m.userId === d.userId);
    if (member) {
      const safetyNet = usesSafetyNet(pod);
      // Already paid out: they still owe the weeks they would have paid others.
      // (Safety-net pods add each week as the safety net covers it.)
      if (member.hasReceivedPayout && !safetyNet) {
        const weeksLeft = Math.max(0, (pod.totalCycles || pod.members.length) - (pod.currentCycleWeek || 1));
        if (weeksLeft > 0) d.remainingObligationUsd = roundCents((d.remainingObligationUsd || 0) + weeksLeft * (Number(pod.depositTier) || 0));
      }
      d.memberRemoved = true;
      // Other weeks they missed in this pod are part of the same removal.
      for (const x of openDirectDefaults(pod, d.userId)) {
        x.memberRemoved = true;
        x.autoRemovedAt = d.autoRemovedAt;
      }
      refreshDefaultStatus(d);
      if (safetyNet) safetyNetMemberRemoved(pod, member, d.id, now);
      removeMemberFromRotation(pod, d.userId);
      directPayRecipientRemoved(pod, d.userId, now);
      // Removed before their payout: their seat can be filled. The creator is asked first.
      const seat = safetyNet && !member.hasReceivedPayout ? vacancyOpened(pod, member, now) : null;
      addAuditLog(pod.id, byAdmin?.id || 'SYSTEM', byAdmin?.displayName || 'MutualPool Default Monitor', byAdmin ? 'MEMBER_REMOVED' : 'MEMBER_AUTO_REMOVED',
        `${member.displayName} was removed from "${pod.name}"${byAdmin ? ' by an admin' : ''}: the week ${d.cycleWeek} payment ${unpaidText} (Direct Pay). Still owed: $${defaultRemainingUsd(d).toFixed(2)}.`,
        { defaultId: d.id, memberUserId: d.userId, remainingMembers: pod.memberCount });
      notifyPodMembers(pod, {
        type: 'STATUS_CHANGE',
        title: 'Member removed after missed payment',
        message: `${member.displayName} was removed from "${pod.name}" after not paying week ${d.cycleWeek}${byAdmin ? '' : ` within ${hoursText}`}. ${safetyNet ? `MutualPool's safety net pays the recipient instead. ${member.hasReceivedPayout ? 'They had already received their payout, so the safety net also covers their share in each later week.' : `Later payout weeks move up by one.${!seat ? '' : seat.status === 'FOLLOWER' ? ' Their seat is open to the next follower who joins.' : ' Their seat can be filled: see the pod page.'}`}` : (member.hasReceivedPayout ? 'They had already received their payout; MutualPool is following up on what they owe.' : 'Later payout weeks move up by one.')}`,
        excludeUserId: d.userId,
        metadata: { defaultId: d.id, memberUserId: d.userId },
      });
      try {
        postPodMessage(pod, { senderId: 'system', senderName: 'MutualPool', content: `${member.displayName} was removed from the pod after not paying week ${d.cycleWeek}.`, type: 'SYSTEM', metadata: { kind: 'direct_pay_member_removed' } });
      } catch (err) {
        console.warn('[Direct Pay] chat', err);
      }
      if (member.hasReceivedPayout) {
        notifyAdmins({ type: 'PAYMENT_FAILED', title: '🚨 Direct Pay: member removed after payout', message: `${member.displayName} was removed from "${pod.name}" after receiving their payout. Owed: $${defaultRemainingUsd(d).toFixed(2)}.`, podId: pod.id, podName: pod.name, metadata: { defaultId: d.id } });
      }
      savePodsToDisk();
    }
  }
  if (user) {
    createNotification({
      userId: user.id,
      type: 'STATUS_CHANGE',
      title: 'Removed from pod after missed payment',
      message: usesSafetyNet(pod)
        ? `You were removed from "${d.podName}" because your week ${d.cycleWeek} payment ${unpaidText}. MutualPool's safety net is paying the recipient, so you now owe that amount to MutualPool (not the recipient). We'll charge your card or bank on file; you can also pay it in "How you pay and get paid". Your account is restricted until it's repaid.`
        : `You were removed from "${d.podName}" because your week ${d.cycleWeek} payment ${unpaidText}. Your account is restricted until it's settled: pay the member you owe from the pod page.`,
      podId: d.podId,
      podName: d.podName,
      metadata: { defaultId: d.id },
    });
    restrictAccount(user, d);
  }
  d.updatedAt = now.toISOString();
}

// Payments a member missed in a Direct Pay pod and still owes, oldest first.
function openDirectDefaults(pod: Pod, userId: string): DepositDefault[] {
  return depositDefaults
    .filter(d => d.podId === pod.id && d.userId === userId && d.trigger === 'DIRECT_PAY_MISSED' && !d.memberRemoved && (d.status === 'OPEN' || d.status === 'COLLECTING'))
    .sort((a, b) => a.cycleWeek - b.cycleWeek);
}

// An admin removes a member of a running Direct Pay pod. Behind on a payment:
// exactly what happens after the grace period (safety net, restriction, open
// seat), only now. Up to date and not paid out yet: they owe nothing, and their
// seat can be filled. Check adminRemovalProblem first.
function adminRemoveDirectMember(pod: Pod, member: PodMembership, admin: User, now: Date): { owedUsd: number; message: string } {
  const missed = openDirectDefaults(pod, member.userId);
  const seatText = () => {
    const seat = [...(pod.directPayVacancies || [])].reverse().find(v => v.removedUserId === member.userId && v.status !== 'CLOSED' && v.status !== 'FILLED');
    return !seat ? '' : seat.status === 'FOLLOWER' ? ' Their seat is open to the next follower who joins.' : ' Their seat can now be filled from the pod page.';
  };
  if (missed.length) {
    const safetyNet = usesSafetyNet(pod);
    const paidOut = Boolean(member.hasReceivedPayout);
    removeDirectPayDefaulter(missed[0], now, admin);
    const owedUsd = roundCents(missed.reduce((s, d) => s + defaultRemainingUsd(d), 0));
    const covered = !safetyNet ? '' : ` The safety net pays the recipient instead.${paidOut ? ' They had already been paid, so it also covers their later weeks, and each one is added to what they owe when it comes due.' : ''}`;
    return { owedUsd, message: `${member.displayName} was removed and their account is restricted. They owe $${owedUsd.toFixed(2)}.${covered}${seatText()}` };
  }
  cancelDirectPayments(pod, member);
  removeMemberFromRotation(pod, member.userId);
  directPayRecipientRemoved(pod, member.userId, now);
  vacancyOpened(pod, member, now, 'ADMIN');
  const seat = seatText();
  addAuditLog(pod.id, admin.id, admin.displayName, 'MEMBER_REMOVED',
    `${member.displayName} was removed from "${pod.name}" by an admin before their payout and with no missed payments. They owe nothing.${seat}`,
    { memberUserId: member.userId, remainingMembers: pod.memberCount });
  notifyPodMembers(pod, {
    type: 'STATUS_CHANGE',
    title: 'A member was removed',
    message: `MutualPool removed ${member.displayName} from "${pod.name}". Later payout weeks move up by one.${seat}`,
    excludeUserId: member.userId,
    metadata: { memberUserId: member.userId },
  });
  try {
    postPodMessage(pod, { senderId: 'system', senderName: 'MutualPool', content: `${member.displayName} was removed from the pod by MutualPool.`, type: 'SYSTEM', metadata: { kind: 'direct_pay_member_removed' } });
  } catch (err) {
    console.warn('[Direct Pay] chat', err);
  }
  createNotification({
    userId: member.userId,
    type: 'STATUS_CHANGE',
    title: `Removed from "${pod.name}"`,
    message: `MutualPool removed you from "${pod.name}". You don't owe any more payments in this pod, so please don't send one. If you have questions, contact support.`,
    podId: pod.id,
    podName: pod.name,
  });
  return { owedUsd: 0, message: `${member.displayName} was removed. They had no missed payments, so they owe nothing.${seat}` };
}

// Deposits the member still owes under the Pod Agreement if they drop out now.
function remainingObligationUsd(pod: Pod, userId: string): number {
  const made = deposits.filter(d => d && d.podId === pod.id && d.userId === userId && d.status === 'COMPLETE').length;
  const total = pod.totalCycles || pod.members.length;
  return roundCents(Math.max(0, total - made) * (pod.depositTier || 0));
}

// Apply recovered money to a default: repay the platform escrow first, then the
// pod's contingency buffer, then hold the rest as a reserve that bridges the
// pod's pot in later weeks (or this week's pot, if it is still open).
function applyDefaultRecovery(d: DepositDefault, amountUsd: number, source: DefaultRecoverySource, ref?: string): void {
  let remaining = roundCents(Math.min(amountUsd, defaultRemainingUsd(d)));
  if (remaining <= 0) return;
  const applied = remaining;
  const pod = pods.find(p => p && p.id === d.podId);
  if (source === 'MEMBER_BALANCE' || source === 'MEMBER_DEPOSIT') mv(MEMBER(d.userId), PLATFORM('operating'), applied, 'COLLECTION', `Missed deposit repaid from balance (${source})`, { podId: d.podId, userId: d.userId, defaultId: d.id, cycleWeek: d.cycleWeek });

  const alreadyRepaid = (bucket: 'escrow' | 'buffer' | 'other') => {
    // Recoveries fill buckets in order; derive what each bucket has received so far.
    const recovered = Number(d.recoveredUsd) || 0;
    const escrow = Number(d.escrowCoveredUsd) || 0;
    const buffer = Number(d.bufferCoveredUsd) || 0;
    if (bucket === 'escrow') return Math.min(recovered, escrow);
    if (bucket === 'buffer') return Math.min(Math.max(0, recovered - escrow), buffer);
    return Math.max(0, recovered - escrow - buffer);
  };

  const toEscrow = roundCents(Math.min(remaining, Math.max(0, (d.escrowCoveredUsd || 0) - alreadyRepaid('escrow'))));
  if (toEscrow > 0 && pod) {
    pod.systemEscrowDrawnUsd = roundCents(Math.max(0, (pod.systemEscrowDrawnUsd || 0) - toEscrow));
    mv(PLATFORM('operating'), PLATFORM('escrow'), toEscrow, 'ESCROW_REPAYMENT', 'Recovered default repays the system escrow', { podId: d.podId, userId: d.userId, defaultId: d.id });
    remaining = roundCents(remaining - toEscrow);
  } else if (toEscrow > 0) {
    remaining = roundCents(remaining - toEscrow);
  }

  const toBuffer = roundCents(Math.min(remaining, Math.max(0, (d.bufferCoveredUsd || 0) - alreadyRepaid('buffer'))));
  if (toBuffer > 0) {
    if (pod && pod.status !== 'COMPLETED') {
      pod.contingencyBufferUsd = roundCents((pod.contingencyBufferUsd || 0) + toBuffer);
      mv(PLATFORM('operating'), POD(pod.id), toBuffer, 'BUFFER_RESTORE', 'Recovered default restores the pod buffer', { podId: pod.id, userId: d.userId, defaultId: d.id });
    }
    remaining = roundCents(remaining - toBuffer);
  }

  if (remaining > 0) {
    if (pod && pod.status === 'ACTIVE' && pod.currentCycleWeek === d.cycleWeek && (d.potShortfallUsd || 0) > 0) {
      // This week's pot is still open: fill the shortfall directly.
      const toPot = roundCents(Math.min(remaining, d.potShortfallUsd));
      pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + toPot);
      if (pod.creatorPoolId && pod.creatorShortfallUsdByWeek) {
        const key = String(d.cycleWeek);
        pod.creatorShortfallUsdByWeek[key] = roundCents(Math.max(0, (pod.creatorShortfallUsdByWeek[key] || 0) - toPot));
      }
      remaining = roundCents(remaining - toPot);
    }
    if (remaining > 0) d.reserveUsd = roundCents((d.reserveUsd || 0) + remaining);
  }

  d.recoveredUsd = roundCents((d.recoveredUsd || 0) + applied);
  d.recoveries.push({ at: new Date().toISOString(), amountUsd: applied, source, ref });
  refreshDefaultStatus(d);

  if (pod && d.status === 'RECOVERED') {
    const member = pod.members.find(m => m && m.userId === d.userId);
    if (member && member.delinquencyStatus !== 'DELINQUENT') member.delinquencyStatus = 'CLEAN';
  }
  addAuditLog(
    d.podId,
    'SYSTEM',
    'MutualPool Default Monitor',
    'DEFAULT_RECOVERY_APPLIED',
    `Recovered $${applied.toFixed(2)} of ${d.userName}'s Week ${d.cycleWeek} default via ${source}${ref ? ` (${ref})` : ''}: $${toEscrow.toFixed(2)} repaid platform escrow, $${toBuffer.toFixed(2)} restored the contingency buffer, remainder held as pod reserve. Remaining owed: $${defaultRemainingUsd(d).toFixed(2)}. Status: ${d.status}.`,
    { defaultId: d.id, amountUsd: applied, source, ref, toEscrow, toBuffer, remainingUsd: defaultRemainingUsd(d), status: d.status }
  );
}

// A member removed from a live pod after taking its payout owes the deposits
// they committed to for the rest of the rotation.
function recordRemovalDefault(pod: Pod, member: PodMembership, trigger: DepositDefault['trigger']): DepositDefault | null {
  if (!member.hasReceivedPayout) return null;
  const obligation = remainingObligationUsd(pod, member.userId);
  if (obligation <= 0) return null;
  return recordDepositDefault({ pod, member, trigger, remainingObligationUsd: obligation, memberRemoved: true });
}

// Record a mandate from a succeeded SetupIntent (Checkout return or webhook).
// `pm` may be an expanded PaymentMethod object or its id.
async function applyDebitMandateSetup(si: any): Promise<User | null> {
  if (!si || !si.id) return null;
  const customerId = typeof si.customer === 'string' ? si.customer : si.customer?.id;
  const target = users.find(u => u && (u.id === si.metadata?.userId || (customerId && u.stripeCustomerId === customerId)));
  if (!target) {
    console.warn('[Debit Mandate] SetupIntent for unknown user:', si.id);
    return null;
  }
  if (si.status !== 'succeeded') {
    if (!hasActiveDebitMandate(target)) {
      target.debitMandate = { ...(target.debitMandate || {}), status: si.status === 'canceled' ? 'FAILED' : 'PENDING', setupIntentId: si.id, stripeCustomerId: customerId || target.stripeCustomerId };
      saveUsersToDisk();
    }
    return target;
  }
  if (target.debitMandate?.status === 'ACTIVE' && target.debitMandate.setupIntentId === si.id) return target; // webhook redelivery

  let pm: any = si.payment_method;
  if (pm && typeof pm === 'string' && !DEMO_MODE) {
    try { pm = await retrievePaymentMethod(pm); } catch (err) { console.warn('[Debit Mandate] Could not retrieve payment method:', err); }
  }
  const bank = pm && typeof pm === 'object' ? pm.us_bank_account || {} : {};
  const mandateId = typeof si.mandate === 'string' ? si.mandate : si.mandate?.id;
  target.stripeCustomerId = customerId || target.stripeCustomerId;
  target.debitMandate = {
    status: 'ACTIVE',
    stripeCustomerId: target.stripeCustomerId,
    paymentMethodId: typeof pm === 'string' ? pm : pm?.id,
    mandateId,
    setupIntentId: si.id,
    bankName: bank.bank_name || undefined,
    last4: bank.last4 || undefined,
    fingerprint: bank.fingerprint || undefined,
    routingNumber: bank.routing_number || undefined,
    accountHolderName: (pm && typeof pm === 'object' && pm.billing_details?.name) || undefined,
    acceptedAt: new Date().toISOString(),
    termsVersion: TERMS_VERSION,
  };
  if (bank.fingerprint) {
    target.identityFingerprints = Array.from(new Set([...(target.identityFingerprints || []), bank.fingerprint]));
  }
  saveUsersToDisk();
  addAuditLog(undefined, target.id, target.displayName, 'DEBIT_MANDATE_ACCEPTED',
    `Authorized bank debits for amounts owed under the Pod Agreement (${bank.bank_name || 'bank'} ••••${bank.last4 || '????'}; Stripe mandate ${mandateId || 'n/a'}).`,
    { setupIntentId: si.id, mandateId, last4: bank.last4 });
  createNotification({
    userId: target.id,
    type: 'STATUS_CHANGE',
    title: 'Bank debit authorization on file',
    message: `You authorized MutualPool to debit ${bank.bank_name || 'your bank'} ••••${bank.last4 || ''} for missed weekly deposits and amounts you owe under your pod agreements. You can now create and join pods.`,
  });
  return target;
}

// Direct Pay: record the card or bank a member added for MutualPool's fees.
async function applyFeeBillingSetup(si: any): Promise<User | null> {
  if (!si || !si.id) return null;
  const customerId = typeof si.customer === 'string' ? si.customer : si.customer?.id;
  const target = users.find(u => u && u.id === si.metadata?.userId);
  if (!target) {
    console.warn('[Fee billing] SetupIntent for unknown user:', si.id);
    return null;
  }
  if (si.status !== 'succeeded') {
    if (!hasFeeBilling(target)) {
      target.feeBilling = { ...(target.feeBilling || { kind: 'CARD', addedAt: new Date().toISOString() }), status: si.status === 'canceled' ? 'FAILED' : 'PENDING', setupIntentId: si.id, stripeCustomerId: customerId || target.stripeCustomerId };
      saveUsersToDisk();
    }
    return target;
  }
  if (target.feeBilling?.status === 'ACTIVE' && target.feeBilling.setupIntentId === si.id) return target; // redelivery
  let pm: any = si.payment_method;
  if (pm && typeof pm === 'string' && !DEMO_MODE) {
    try { pm = await retrievePaymentMethod(pm); } catch (err) { console.warn('[Fee billing] Could not retrieve payment method:', err); }
  }
  const isBank = Boolean(pm && typeof pm === 'object' && (pm.type === 'us_bank_account' || pm.us_bank_account));
  const card = pm && typeof pm === 'object' ? pm.card || {} : {};
  const bank = pm && typeof pm === 'object' ? pm.us_bank_account || {} : {};
  target.stripeCustomerId = customerId || target.stripeCustomerId;
  setFeeBilling(target, {
    status: 'ACTIVE',
    kind: isBank ? 'BANK' : 'CARD',
    stripeCustomerId: target.stripeCustomerId,
    paymentMethodId: typeof pm === 'string' ? pm : pm?.id,
    mandateId: typeof si.mandate === 'string' ? si.mandate : si.mandate?.id,
    setupIntentId: si.id,
    brand: isBank ? undefined : card.brand || undefined,
    bankName: isBank ? bank.bank_name || undefined : undefined,
    last4: (isBank ? bank.last4 : card.last4) || undefined,
    addedAt: new Date().toISOString(),
  });
  saveUsersToDisk();
  return target;
}

function markMandateRevoked(mandateId: string): void {
  const target = users.find(u => u && u.debitMandate?.mandateId === mandateId);
  if (!target || !target.debitMandate || target.debitMandate.status === 'REVOKED') return;
  target.debitMandate.status = 'REVOKED';
  target.debitMandate.revokedAt = new Date().toISOString();
  saveUsersToDisk();
  addAuditLog(undefined, target.id, target.displayName, 'DEBIT_MANDATE_REVOKED', `Bank debit mandate ${mandateId} became inactive at Stripe.`, { mandateId });
  const inPods = pods.filter(p => p && p.status === 'ACTIVE' && p.members.some(m => m && m.userId === target.id)).map(p => p.name);
  notifyAdmins({
    title: '⚠️ Bank debit mandate revoked',
    message: `${target.displayName}'s bank debit authorization is no longer active${inPods.length ? ` while in active pod(s): ${inPods.join(', ')}` : ''}. Missed deposits can no longer be collected by ACH.`,
    metadata: { memberUserId: target.id, mandateId },
  });
}

// Outcome of an ACH debit, from the Stripe PaymentIntent webhooks.
function settleAchCollection(paymentIntentId: string, outcome: 'SUCCEEDED' | 'FAILED' | 'RETURNED', reason?: string): boolean {
  const c = achCollections.find(x => x.stripePaymentIntentId === paymentIntentId);
  if (!c) return true; // not ours (or already purged): nothing to apply
  const d = depositDefaults.find(x => x.id === c.defaultId);
  if (!d) return true;
  const nowIso = new Date().toISOString();
  if (c.status === outcome) return true; // redelivery
  const member = users.find(u => u && u.id === c.userId);

  if (outcome === 'SUCCEEDED') {
    if (c.status !== 'PROCESSING') return true;
    c.status = 'SUCCEEDED';
    c.settledAt = nowIso;
    c.updatedAt = nowIso;
    applyDefaultRecovery(d, c.amountUsd, 'ACH_DEBIT', paymentIntentId);
    addAuditLog(d.podId, 'SYSTEM', 'Stripe', 'ACH_COLLECTION_SETTLED', `ACH debit of $${c.amountUsd.toFixed(2)} from ${d.userName} settled (${paymentIntentId}).`, { collectionId: c.id, defaultId: d.id, amountUsd: c.amountUsd });
    notifyAdmins({ title: '✅ ACH collection settled', message: `$${c.amountUsd.toFixed(2)} collected from ${d.userName} for the Week ${d.cycleWeek} default in "${d.podName}". Remaining owed: $${defaultRemainingUsd(d).toFixed(2)}.`, podId: d.podId, podName: d.podName, metadata: { collectionId: c.id, defaultId: d.id } });
    if (member) createNotification({ userId: member.id, type: 'DEPOSIT_CONFIRMED', title: 'Bank debit completed', message: `$${c.amountUsd.toFixed(2)} was debited from your bank account ••••${c.bankLast4 || ''} toward the missed deposit in "${d.podName}" (Week ${d.cycleWeek}).`, podId: d.podId });
  } else if (outcome === 'FAILED') {
    if (c.status !== 'PROCESSING') return true;
    c.status = 'FAILED';
    c.failureReason = (reason || 'Payment failed').slice(0, 300);
    c.updatedAt = nowIso;
    refreshDefaultStatus(d);
    addAuditLog(d.podId, 'SYSTEM', 'Stripe', 'ACH_COLLECTION_FAILED', `ACH debit of $${c.amountUsd.toFixed(2)} from ${d.userName} failed: ${c.failureReason} (${paymentIntentId}).`, { collectionId: c.id, defaultId: d.id, reason: c.failureReason });
    notifyAdmins({ type: 'PAYMENT_FAILED', title: '❌ ACH collection failed', message: `The $${c.amountUsd.toFixed(2)} debit from ${d.userName} for "${d.podName}" failed: ${c.failureReason}.`, podId: d.podId, podName: d.podName, metadata: { collectionId: c.id, defaultId: d.id } });
    if (member) createNotification({ userId: member.id, type: 'PAYMENT_FAILED', title: 'Bank debit failed', message: `The $${c.amountUsd.toFixed(2)} debit for the missed deposit in "${d.podName}" could not be completed (${c.failureReason}). Please fund your balance or contact support.`, podId: d.podId });
  } else {
    // Returned after settlement (e.g. disputed/unauthorized). The money is gone
    // again: reopen the default; pod-level effects already applied stay as a platform cost.
    if (c.status !== 'SUCCEEDED') return true;
    c.status = 'RETURNED';
    c.failureReason = (reason || 'ACH return').slice(0, 300);
    c.updatedAt = nowIso;
    d.recoveredUsd = roundCents(Math.max(0, (d.recoveredUsd || 0) - c.amountUsd));
    d.recoveries.push({ at: nowIso, amountUsd: -c.amountUsd, source: 'ACH_DEBIT', ref: `${paymentIntentId}:returned` });
    refreshDefaultStatus(d);
    addAuditLog(d.podId, 'SYSTEM', 'Stripe', 'ACH_COLLECTION_FAILED', `ACH debit of $${c.amountUsd.toFixed(2)} from ${d.userName} was RETURNED after settlement: ${c.failureReason} (${paymentIntentId}). Default reopened.`, { collectionId: c.id, defaultId: d.id, reason: c.failureReason, returned: true });
    notifyAdmins({ type: 'PAYMENT_FAILED', title: '🚨 ACH debit returned', message: `The $${c.amountUsd.toFixed(2)} debit from ${d.userName} for "${d.podName}" was returned by the bank (${c.failureReason}). The default has been reopened.`, podId: d.podId, podName: d.podName, metadata: { collectionId: c.id, defaultId: d.id } });
  }
  savePodsToDisk();
  saveUsersToDisk();
  return true;
}

// A refunded or charged-back card top-up: the money Stripe gave us is gone, so
// it comes back out of the member's ledger. Whatever the balance can't cover
// stays owed, and the account is held (no withdrawals, no new pods) until an
// admin has looked at it.
function reverseTopup(paymentIntentId: string, amountUsd: number, eventType: string, reason?: string): boolean {
  const payment = (processedPayments as any[]).find(p => p.paymentIntentId === paymentIntentId || p.id === paymentIntentId);
  if (!payment) return true; // not a top-up we credited
  const target = users.find(u => u && u.id === payment.userId);
  if (!target) return true;
  const ref = `${eventType}:${paymentIntentId}`;
  if (auditLogs.some(l => l.metadata && (l.metadata as any).ref === ref)) return true; // redelivery
  const amount = roundCents(Math.min(Number(amountUsd) || payment.amountUsd, payment.amountUsd));
  const available = roundCents(Number(target.treasury?.balanceUsd) || 0);
  const taken = roundCents(Math.min(available, amount));
  if (taken > 0) debitLedger(target, taken);
  const shortfall = roundCents(amount - taken);
  target.riskHold = {
    reason: eventType === 'charge.dispute.created' ? `Card payment disputed (${reason || 'chargeback'})` : `Card payment refunded (${reason || 'refund'})`,
    at: new Date().toISOString(),
    amountUsd: shortfall,
    stripeRef: paymentIntentId,
  };
  saveUsersToDisk();
  addAuditLog(undefined, 'SYSTEM', 'Stripe', 'TREASURY_TOPUP_REVERSED' as any,
    `${eventType} on top-up ${paymentIntentId}: $${amount.toFixed(2)} reversed. $${taken.toFixed(2)} taken from ${target.displayName}'s balance; $${shortfall.toFixed(2)} still owed. Account on hold pending admin review.`,
    { ref, paymentIntentId, amount, taken, shortfall, userId: target.id });
  reportIncident('error', 'topup_reversed', `${eventType} for ${target.displayName}: $${amount.toFixed(2)} (shortfall $${shortfall.toFixed(2)})`, { userId: target.id, paymentIntentId });
  notifyAdmins({ type: 'PAYMENT_FAILED', title: '🚨 Card top-up reversed', message: `${target.displayName}'s $${amount.toFixed(2)} card deposit was ${eventType === 'charge.dispute.created' ? 'disputed' : 'refunded'}. $${taken.toFixed(2)} recovered from their balance, $${shortfall.toFixed(2)} outstanding. Their account is on hold until you clear it in Admin Ops.`, metadata: { userId: target.id, paymentIntentId, shortfall } });
  createNotification({ userId: target.id, type: 'PAYMENT_FAILED', title: 'Account on hold', message: `A card payment of $${amount.toFixed(2)} to your account was ${eventType === 'charge.dispute.created' ? 'disputed by the cardholder' : 'refunded'}. Withdrawals and new pods are paused while we review it. Contact support if this is unexpected.` });
  return true;
}

function feesOverdueResponse(res: Response) {
  return res.status(403).json({
    error: 'FEES_OVERDUE',
    message: 'Your MutualPool fees are overdue. Update your card or bank in "How you pay and get paid" and tap Pay now to create, join or start pods again.',
  });
}

function riskHoldResponse(res: Response, user: User) {
  return res.status(403).json({
    error: 'ACCOUNT_ON_HOLD',
    message: `Your account is on hold (${user.riskHold?.reason || 'under review'}). Withdrawals and new pods are paused until MutualPool has reviewed it. Please contact support.`,
  });
}

// --- INTERNAL LEDGER ---
// Pod deposits and payouts move money between members' Treasury ledger
// balances. Real money only enters via verified Stripe webhooks and only leaves
// via Stripe transfers (withdrawals), so a ledger debit must never go negative.
function newLedgerId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

// Custody: record (and, with CUSTODY_PROVIDER=column, execute at the bank) a
// money movement that the ledger just made. Never throws into a money path.
const MEMBER = (userId: string): CustodyAccountRef => ({ kind: 'member', userId });
const POD = (podId: string): CustodyAccountRef => ({ kind: 'pod', podId });
const PLATFORM = (account: 'operating' | 'escrow' | 'revenue'): CustodyAccountRef => ({ kind: 'platform', account });
function mv(from: CustodyAccountRef, to: CustodyAccountRef, amountUsd: number, purpose: CustodyPurpose, description: string, refs: CustodyMovement['refs'] = {}): void {
  try {
    recordMovement({ from, to, amountUsd, purpose, description, refs });
  } catch (err) {
    console.warn('[custody] movement not recorded:', err);
  }
}

function debitLedger(user: User, amount: number): boolean {
  if (!user.treasury || !Number.isFinite(amount) || amount <= 0) return false;
  const balance = Number(user.treasury.balanceUsd) || 0;
  if (balance + 1e-9 < amount) return false;
  user.treasury.balanceUsd = roundCents(balance - amount);
  return true;
}

function creditLedger(user: User, amount: number): void {
  if (!user.treasury) user.treasury = createUserRecord(user.id, user.email, user.displayName).treasury;
  user.treasury.balanceUsd = roundCents((Number(user.treasury.balanceUsd) || 0) + amount);
}

function insufficientFunds(res: Response, required: number, user: User) {
  return res.status(402).json({
    error: 'INSUFFICIENT_FUNDS',
    message: `This requires $${required.toFixed(2)} but your Treasury balance is $${(Number(user.treasury?.balanceUsd) || 0).toFixed(2)}. Add funds first.`,
    requiredUsd: required,
  });
}

function isPodCreator(pod: Pod | undefined, user: User | null | undefined): boolean {
  return Boolean(pod && user && pod.createdBy === user.id);
}

// Non-members see a pod's public listing only: no invite code, contacts,
// member emails or payout transfer ids.
function toPodView(pod: Pod, viewer: User | null, viewerIsAdmin: boolean): Pod {
  if (viewerIsAdmin || isPodMember(pod, viewer) || isPodCreator(pod, viewer)) return pod;
  const { inviteCode: _code, invitedContacts: _contacts, holdingFinAccountId: _fa, ...rest } = pod as any;
  return {
    ...rest,
    inviteCode: '',
    invitedContacts: [],
    holdingFinAccountId: '',
    ...(pod.directPayVacancies ? { directPayVacancies: pod.directPayVacancies.map(v => ({ id: v.id, status: v.status, decideBy: v.decideBy, removedAt: v.removedAt, removedInWeek: v.removedInWeek, firstShortWeek: v.firstShortWeek, removedUserId: '', removedName: '' })) } : {}),
    members: (pod.members || []).map(m => {
      const { email: _email, payoutStripeTransferId: _tr, ...publicMember } = m as any;
      return publicMember;
    }),
  } as Pod;
}

// Seed data is for local development only; production state is hydrated from Firestore at boot.
let perks: Perk[] = IS_PRODUCTION ? [] : [...INITIAL_PERKS];
let auditLogs: AuditLogEntry[] = IS_PRODUCTION ? [] : [...INITIAL_AUDIT_LOGS];
let hardshipRequests: HardshipFundRequest[] = [];
let reprioritizationRequests: ReprioritizationRequest[] = IS_PRODUCTION ? [] : [
  {
    id: 'req_1',
    podId: 'pod_metro_riders_20',
    membershipId: 'pm_3',
    requesterUserId: 'usr_devon',
    requesterName: 'Devon Miller',
    currentRotationIndex: 2,
    desiredRotationIndex: 2,
    reason: 'Transmission repair needed urgently for DoorDash deliveries. Requesting early payout clearance.',
    status: 'PENDING',
    votesFor: 3,
    votesAgainst: 0,
    quorumNeeded: 11, // 50%+1 of 20 members
    votedUserIds: ['usr_marcus', 'usr_elena', 'usr_devon'],
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  }
];
let deposits: Deposit[] = IS_PRODUCTION ? [] : [
  {
    id: 'dep_101',
    membershipId: 'pm_1',
    podId: 'pod_metro_riders_20',
    cycleId: 'cyc_3',
    userId: 'usr_marcus',
    userName: 'Marcus Vance',
    amount: 20,
    stripePaymentId: 'pi_3xMarcusDep101',
    status: 'COMPLETE',
    createdAt: new Date(Date.now() - 172800000).toISOString(),
  },
  {
    id: 'dep_102',
    membershipId: 'pm_2',
    podId: 'pod_metro_riders_20',
    cycleId: 'cyc_3',
    userId: 'usr_elena',
    userName: 'Elena Rostova',
    amount: 20,
    stripePaymentId: 'pi_3xElenaDep102',
    status: 'COMPLETE',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'dep_103',
    membershipId: 'pm_3',
    podId: 'pod_metro_riders_20',
    cycleId: 'cyc_3',
    userId: 'usr_devon',
    userName: 'Devon Miller',
    amount: 20,
    stripePaymentId: 'pi_3xDevonDep103',
    status: 'COMPLETE',
    createdAt: new Date().toISOString(),
  }
];
let redemptions: Redemption[] = [];
// Stripe objects (Checkout sessions / PaymentIntents) already credited to a
// member's ledger. Makes webhook redelivery idempotent.
let processedPayments: Array<{ id: string; userId: string; amountUsd: number; processedAt: string }> = [];
// Member withdrawals (Stripe transfers). Persisted BEFORE the transfer is created so
// a crash or ambiguous Stripe error can be reconciled instead of paying twice.
interface WithdrawalRecord {
  id: string;
  userId: string;
  amountUsd: number;
  destinationAccountId: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'NEEDS_REVIEW';
  stripeTransferId?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}
let withdrawals: WithdrawalRecord[] = [];
// One welcome match per verified person, keyed on identity (see getIdentityKeys).
interface WelcomeMatchGrant {
  id: string;
  identityKey: string;
  userId: string;
  podId: string;
  amountUsd: number;
  usedUsd: number;
  releasedUsd: number;
  status: 'ACTIVE' | 'RELEASED';
  grantedAt: string;
  releasedAt?: string;
}
let welcomeMatchGrants: WelcomeMatchGrant[] = [];
// Missed deposits and what each defaulting member still owes (src/types.ts
// DepositDefault), plus the admin-initiated ACH debits that recover them.
let depositDefaults: DepositDefault[] = [];
let achCollections: AchCollection[] = [];
// Creator Pools (CREATOR_POOLS_SPEC.md): approved creators, their pools, the
// "notify me" list for each creator, and W-9s (tax ID encrypted).
let creatorProfiles: CreatorProfile[] = [];
let creatorPools: CreatorPool[] = [];
let partnerOrgs: PartnerOrg[] = [];
let creatorWaitlist: CreatorWaitlistEntry[] = [];
let creatorTaxForms: CreatorTaxForm[] = [];
// Brand campaigns are a server-side catalog: advertisers submit, MutualPool
// approves, couriers can only start shifts against approved ones.
let campaigns: AdCampaign[] = [];
// Set where the campaign routes are registered; the scheduler tick ends campaigns through it.
let campaignEnder: ((c: LifecycleCampaign, reason: CampaignEndReason, now: Date) => void) | null = null;
// Couriers who enrolled in a brand campaign: where to ship their gear, its
// shipping status, and who to tell when the campaign ends (src/server/campaignGear.ts).
let campaignEnrollments: CampaignEnrollment[] = [];
// Settlement sweep runs by week (src/server/sweepSchedule.ts).
let sweepRuns: SweepRun[] = [];
let custodyMovements: CustodyMovement[] = [];
let custodySettings: CustodySettings | null = null;
// Messages from the public contact form.
interface SupportMessage { id: string; name: string; email: string; message: string; userId?: string; createdAt: string; }
let supportMessages: SupportMessage[] = [];
// Brand-campaign shifts. The server draws a secret, randomized schedule of
// gear spot checks per shift; see the shift routes for the lifecycle.
type ShiftCheckStatus = 'SCHEDULED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'MISSED';
interface ShiftCheck {
  id: string;
  dueAt: number;
  windowSeconds: number;
  status: ShiftCheckStatus;
  promptedAt?: number;
  respondedAt?: number;
  secondsToRespond?: number;
  visionResult?: any;
}
// Payout fields (amount, status, Stripe transfer, retries) come from PayableShift
// (src/server/shiftPayouts.ts).
interface ShiftRecord extends PayableShift {
  campaign: { id: string; title: string; brandName: string; brandColor?: string; gearRequired: string[]; dailyPayout: number; targetMetro: string };
  platform: string;
  neighborhood: string;
  startedAt: number;
  status: 'ACTIVE' | 'COMPLETED';
  checks: ShiftCheck[];
  startVision?: any;
  finalVision?: any;
  complianceScore?: number;
}
let shifts: ShiftRecord[] = [];

// Uploaded profile photos, resized on the server and served from /api/avatars/:id.
// A new upload gets a new id, so the URL can be cached forever.
interface AvatarAsset {
  id: string;
  userId: string;
  mimeType: string;
  bytes: number;
  dataBase64: string;
  createdAt: string;
}
let avatars: AvatarAsset[] = [];
const AVATAR_PATH = /^\/api\/avatars\/(av_[a-z0-9_]+)$/;

// Charges a member's fee payment method (Direct Pay fees and the safety net).
// Demo/tests: pm_demo_decline* simulates a declined card; bank payments stay processing.
async function chargeFeePaymentMethod({ user, billing, amountUsd, chargeId, description, metadata }: { user: User; billing: NonNullable<User['feeBilling']>; amountUsd: number; chargeId: string; description: string; metadata: Record<string, string> }): Promise<{ id: string; status: string }> {
  // App-store reviewer and sample members: never charged (and never accrue fees).
  if (user.reviewAccount || user.reviewSample) {
    const err: any = new Error('This account is never charged.');
    err.type = 'StripeCardError';
    throw err;
  }
  if (DEMO_MODE) {
    if (String(billing.paymentMethodId || '').startsWith('pm_demo_decline')) {
      const err: any = new Error('Your card was declined.');
      err.type = 'StripeCardError';
      throw err;
    }
    return { id: `pi_demo_${chargeId}`, status: billing.kind === 'BANK' ? 'processing' : 'succeeded' };
  }
  return createFeeCharge({
    customerId: billing.stripeCustomerId || user.stripeCustomerId!,
    paymentMethodId: billing.paymentMethodId!,
    kind: billing.kind,
    mandateId: billing.mandateId,
    amountUsd,
    idempotencyKey: chargeId,
    description,
    metadata,
  });
}

// Where the safety net pays a member: their Stripe Connect account, once it can
// receive transfers (set up from "How you pay and get paid").
function safetyNetPayoutAccount(user: User): string | null {
  const id = String(user.treasury?.stripeAccountId || '');
  if (!id.startsWith('acct_')) return null;
  if (!DEMO_MODE && id.startsWith('acct_1xCustom_')) return null;
  return user.treasury?.status === 'ACTIVE' ? id : null;
}

// Brand-campaign shift pay: Stripe transfers to the courier's connected account,
// limited to each campaign's funded budget (src/server/shiftPayouts.ts).
function shiftPayoutDeps(): ShiftPayoutDeps {
  return {
    transfer: req => (DEMO_MODE ? Promise.resolve({ id: `tr_demo_${req.idempotencyKey}` }) : transferToConnectedAccount(req)),
    persistNow: () => persistNow(),
    findCourier: id => users.find(u => u && u.id === id),
    findCampaign: id => campaigns.find(c => c && c.id === id),
    allShifts: () => shifts,
    skipAccountCheck: DEMO_MODE,
    unlimitedWithoutBudget: DEMO_MODE,
    onPaid: shift => {
      const amount = `$${(shift.payoutAmountUsd || 0).toFixed(2)}`;
      createNotification({
        userId: shift.courierId,
        type: 'PAYOUT_RECEIVED',
        title: 'Shift pay sent',
        message: `${amount} for your ${shift.campaign.brandName} shift is on its way to your bank account. Stripe usually posts it within 2 business days.`,
        metadata: { shiftId: shift.id, campaignId: shift.campaign.id, transferId: shift.payoutTransferId },
      });
      addAuditLog('CAMPAIGN_EARNINGS', shift.courierId, shift.courierName, 'PAYOUT_EXECUTED',
        `Paid ${amount} shift pay for "${shift.campaign.title}" by Stripe transfer ${shift.payoutTransferId}.`,
        { shiftId: shift.id, campaignId: shift.campaign.id, transferId: shift.payoutTransferId, amountUsd: shift.payoutAmountUsd });
    },
    onProblem: (level, kind, message, shift) => {
      reportIncident(level, kind, message, { shiftId: shift.id, campaignId: shift.campaign.id, courierId: shift.courierId });
    },
  };
}

// Calendar day in New York, for "one paid shift per campaign per day".
function newYorkDay(ms: number): string {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

// Helper: Add immutable Audit Log entry
function addAuditLog(
  podId: string | undefined, 
  actorId: string, 
  actorName: string, 
  action: AuditLogEntry['action'], 
  detail: string,
  metadata?: Record<string, unknown>
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `log_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    podId,
    actorId,
    actorName,
    action,
    detail,
    metadata,
    createdAt: new Date().toISOString(),
  };
  // Append-only constraint: unshift for reverse chronological view
  auditLogs.unshift(entry);
  return entry;
}

function getHeaderValue(req: Request, headerName: string): string | undefined {
  if (!req || !req.headers) return undefined;
  const lowerName = headerName.toLowerCase();
  const value = req.headers[lowerName] !== undefined ? req.headers[lowerName] : req.headers[headerName];
  if (Array.isArray(value)) {
    return value.find((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }
  return typeof value === 'string' ? value : (value !== undefined && value !== null ? String(value) : undefined);
}

function getQueryValue(req: Request, key: string): string | undefined {
  if (!req) return undefined;
  if (req.query && req.query[key] !== undefined) {
    const value = req.query[key];
    if (Array.isArray(value)) {
      return value.find((item): item is string => typeof item === 'string' && item.trim().length > 0);
    }
    return typeof value === 'string' ? value : String(value);
  }
  try {
    if (req.url && req.url.includes('?')) {
      const u = new URL(req.url, 'http://localhost');
      const param = u.searchParams.get(key);
      if (param !== null) return param;
    }
  } catch {}
  return undefined;
}

function calculateAccountAgeDays(createdAt?: string, fallbackDays: number = 1): number {
  const fallback = typeof fallbackDays === 'number' && !isNaN(fallbackDays) && fallbackDays > 0 ? fallbackDays : 1;
  if (!createdAt) return fallback;
  const createdTime = new Date(createdAt).getTime();
  if (isNaN(createdTime) || createdTime <= 0) return fallback;
  const diffMs = Date.now() - createdTime;
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(fallback, days, 1);
}

function getHeaderNumber(req: Request, headerName: string): number | undefined {
  const rawValue = getHeaderValue(req, headerName);
  if (!rawValue) return undefined;
  const parsed = Number(rawValue);
  return Number.isFinite(parsed) ? parsed : undefined;
}

// --- IDENTITY ---
// Identity comes only from a verified Firebase ID token (see the auth middleware
// below). Admin rights come only from the `admin` custom claim on that token,
// set with scripts/set-admin-claim.ts.
//
// DEMO_MODE (development only) additionally accepts x-user-id / demo tokens and
// x-user-* profile headers so the integration tests can simulate many users.

function getDemoProfileFromHeaders(req: Request) {
  const rawKycStatus = getHeaderValue(req, 'x-user-kyc-status')?.toUpperCase();
  const kycStatus: User['kycStatus'] = rawKycStatus === 'VERIFIED' || rawKycStatus === 'PENDING' || rawKycStatus === 'FAILED' || rawKycStatus === 'UNVERIFIED'
    ? rawKycStatus
    : 'PENDING';

  const accountAgeDays = getHeaderNumber(req, 'x-user-account-age-days') ?? 1;
  const completedPodsCount = getHeaderNumber(req, 'x-user-completed-pods-count') ?? 0;
  const platform = getHeaderValue(req, 'x-user-platform') || 'DoorDash';
  const role = (getHeaderValue(req, 'x-user-role') as User['role'] | undefined) || 'RIDER';
  const treasuryStripeAccountId = getHeaderValue(req, 'x-user-treasury-stripe-account-id') || '';
  const treasuryStripeFinAccountId = getHeaderValue(req, 'x-user-treasury-stripe-fin-account-id') || '';
  const treasuryStatus = getHeaderValue(req, 'x-user-treasury-status') || (kycStatus === 'VERIFIED' ? 'ACTIVE' : 'UNINITIALIZED');

  return {
    kycStatus,
    accountAgeDays,
    completedPodsCount,
    platform,
    role,
    treasuryStripeAccountId,
    treasuryStripeFinAccountId,
    treasuryStatus,
  };
}

function createUserRecord(id: string, email: string, displayName: string, avatarUrl?: string | null): User {
  const nowIso = new Date().toISOString();
  return {
    id,
    email,
    displayName,
    avatarUrl: avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=005FB8&color=fff&size=200`,
    platform: 'DoorDash',
    role: 'RIDER',
    createdAt: nowIso,
    accountAgeDays: calculateAccountAgeDays(nowIso, 1),
    kycStatus: 'UNVERIFIED',
    treasury: {
      stripeAccountId: '',
      stripeFinAccountId: '',
      balanceUsd: 0,
      pendingInboundUsd: 0,
      totalPayoutsReceivedUsd: 0,
      fdicPassThroughEligible: false,
      status: 'UNINITIALIZED' as User['treasury']['status'],
    },
    externalBank: {
      bankName: '',
      last4: '',
      routingNumber: '',
      accountType: 'CHECKING',
      status: 'NOT_LINKED',
    },
    completedPodsCount: 0,
  };
}

// DEMO_MODE only: lets tests seed KYC status, account age, etc. through x-user-* headers.
function applyDemoProfileHeaders(found: User, req: Request): void {
  const profile = getDemoProfileFromHeaders(req);
  found.platform = found.platform || (profile.platform as any);
  if (profile.role && !found.role) found.role = profile.role;
  if (profile.accountAgeDays > (found.accountAgeDays || 0)) {
    found.accountAgeDays = profile.accountAgeDays;
  }
  if (found.accountAgeDays && found.accountAgeDays > 1) {
    const createdTime = found.createdAt ? new Date(found.createdAt).getTime() : NaN;
    const elapsed = isNaN(createdTime) ? 0 : Math.floor((Date.now() - createdTime) / (1000 * 60 * 60 * 24));
    if (elapsed < found.accountAgeDays) {
      found.createdAt = new Date(Date.now() - found.accountAgeDays * 24 * 60 * 60 * 1000).toISOString();
    }
  } else if (!found.createdAt) {
    found.createdAt = new Date().toISOString();
  }
  found.accountAgeDays = calculateAccountAgeDays(found.createdAt, found.accountAgeDays);
  if (profile.completedPodsCount > (found.completedPodsCount || 0)) {
    found.completedPodsCount = profile.completedPodsCount;
  }
  if (profile.kycStatus === 'VERIFIED' || found.kycStatus === 'VERIFIED') {
    found.kycStatus = 'VERIFIED';
    found.kycVerifiedAt = found.kycVerifiedAt || new Date().toISOString();
    if (!found.treasury) {
      found.treasury = {
        stripeAccountId: profile.treasuryStripeAccountId || `acct_1xCustom_${Date.now()}`,
        stripeFinAccountId: profile.treasuryStripeFinAccountId || `fa_1xTreasury_${Date.now()}`,
        balanceUsd: 0.00,
        pendingInboundUsd: 0.00,
        totalPayoutsReceivedUsd: 0.00,
        fdicPassThroughEligible: true,
        status: 'ACTIVE',
      };
    } else {
      found.treasury.status = 'ACTIVE';
      found.treasury.fdicPassThroughEligible = true;
      if (!found.treasury.stripeAccountId) {
        found.treasury.stripeAccountId = profile.treasuryStripeAccountId || `acct_1xCustom_${Date.now()}`;
      }
      if (!found.treasury.stripeFinAccountId) {
        found.treasury.stripeFinAccountId = profile.treasuryStripeFinAccountId || `fa_1xTreasury_${Date.now()}`;
      }
    }
  }
}

// Scheduled jobs (cycle payouts, settlement sweeps) may be triggered by an admin
// or by the scheduler presenting CRON_SECRET in the x-cron-secret header.
function isSystemRequest(req: Request): boolean {
  if (checkIsAdmin(req)) return true;
  const secret = process.env.CRON_SECRET;
  const provided = getHeaderValue(req, 'x-cron-secret');
  if (!secret || !provided || secret.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(provided));
}

// Routes that only exist to simulate money/KYC flows in development.
function requireDemoMode(_req: Request, res: Response, next: express.NextFunction) {
  if (!DEMO_MODE) {
    return res.status(404).json({ error: 'NOT_AVAILABLE', message: 'This endpoint is only available in demo mode.' });
  }
  next();
}

function isAdminRole(role: unknown): boolean {
  return typeof role === 'string' && role.toUpperCase().includes('ADMIN');
}

function getCurrentUser(req: Request): User | null {
  return ((req as any).authenticatedUser as User | undefined) || null;
}

function checkIsAdmin(req: Request): boolean {
  return (req as any).authIsAdmin === true;
}

export const app = express();
app.set('trust proxy', 1);
// Payment-provider tokens (encrypted at rest) never leave the server, whichever
// route returns a user record.
const SERVER_ONLY_FIELDS = new Set(['accessTokenEnc', 'refreshTokenEnc']);
app.set('json replacer', (key: string, value: unknown) => (SERVER_ONLY_FIELDS.has(key) ? undefined : value));


// Serverless & Standard Express socket / connection stabilizer
app.use((req, res, next) => {
  if (!req.socket) {
    (req as any).socket = { remoteAddress: '127.0.0.1' };
  }
  if (!(req as any).connection) {
    (req as any).connection = (req as any).socket;
  }
  if (!req.socket.remoteAddress) {
    (req.socket as any).remoteAddress = '127.0.0.1';
  }
  next();
});

// Firebase sign-in served from our own domain. The site's auth domain is
// themutualpool.com, so Google's sign-in returns to themutualpool.com/__/auth/…
// and these requests are passed through, untouched, to the project's Firebase
// Hosting domain. Registered before body parsing (bodies are forwarded raw) and
// before our security headers (Firebase sets its own, including the framing
// rules its sign-in iframe needs on www.themutualpool.com).
const FIREBASE_AUTH_ORIGIN = `https://${process.env.FIREBASE_AUTH_PROXY_HOST || `${process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'mutualpool-a7a3e'}.firebaseapp.com`}`;
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'content-length', 'content-encoding']);
app.use(['/__/auth', '/__/firebase'], async (req: Request, res: Response) => {
  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined || HOP_BY_HOP.has(name.toLowerCase()) || name.toLowerCase() === 'accept-encoding') continue;
      headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    let body: Buffer | undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      body = Buffer.concat(chunks);
    }
    const upstream = await fetch(`${FIREBASE_AUTH_ORIGIN}${req.originalUrl}`, {
      method: req.method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    res.status(upstream.status);
    upstream.headers.forEach((value, name) => {
      if (HOP_BY_HOP.has(name.toLowerCase()) || name.toLowerCase() === 'set-cookie') return;
      res.setHeader(name, value);
    });
    const cookies = (upstream.headers as any).getSetCookie?.() as string[] | undefined;
    if (cookies?.length) res.setHeader('Set-Cookie', cookies);
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    console.error('[auth proxy] Firebase sign-in request failed:', String((err as any)?.message || err));
    if (!res.headersSent) res.status(502).type('text/plain').send('Sign-in is temporarily unavailable. Please try again.');
  }
});

// Serverless & Standard Express body parsing middlewares
app.use((req, res, next) => {
  if (res.headersSent) return next();

  // If already parsed as object by platform (e.g. Vercel), skip re-reading stream
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && Object.keys(req.body).length > 0) {
    return next();
  }

  // GET/HEAD/OPTIONS requests don't need body parsing stream listeners
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    if (!req.body || typeof req.body !== 'object') {
      req.body = {};
    }
    return next();
  }

  express.json({
    limit: '10mb',
    // Keep the exact bytes: Stripe/Fourthwall webhook signatures are computed over the raw body.
    verify: (r, _res, buf) => { (r as any).rawBody = buf; },
  })(req, res, () => {
    express.urlencoded({ extended: true, limit: '10mb' })(req, res, () => {
      if (req.body !== undefined && req.body !== null) {
        if (typeof req.body === 'string' && req.body.trim().length > 0) {
          try {
            req.body = JSON.parse(req.body);
          } catch {}
        } else if (Buffer.isBuffer(req.body)) {
          try {
            req.body = JSON.parse(req.body.toString('utf-8'));
          } catch {}
        }
      }
      if (!req.body || typeof req.body !== 'object') {
        req.body = {};
      }
      next();
    });
  });
});

// CORS (allowlisted origins only) + security headers
const allowedOrigins = new Set(getAllowedOrigins());
app.use((req, res, next) => {
  if (res.headersSent) return next();
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key, X-App-Language, X-App-Platform');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (IS_PRODUCTION) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (req.method === 'OPTIONS') {
    return res.status(origin && allowedOrigins.has(origin) ? 204 : 403).end();
  }
  next();
});

// Never leak internal error details to clients in production: strip
// message/details/stack from generic 500 JSON bodies. Other 5xx codes (502/503)
// carry deliberate, user-facing messages.
if (IS_PRODUCTION) {
  app.use((req, res, next) => {
    const originalJson = res.json.bind(res);
    res.json = (body: any) => {
      if (res.statusCode === 500 && body && typeof body === 'object' && !Array.isArray(body)) {
        const { message: _m, details: _d, stack: _s, ...rest } = body;
        return originalJson({ ...rest, error: rest.error || 'SERVER_ERROR' });
      }
      return originalJson(body);
    };
    next();
  });
}

// Attach Server-Side Country Context (derived strictly from host / domain)
app.use(countryContextMiddleware);

// Dynamic Web App Manifest - Adapts name, short_name, scope, and description based on incoming country domain
app.get(['/manifest.json', '/site.webmanifest'], (req: Request, res: Response) => {
  const country = req.country || US_CONFIG;
  const manifest = {
    id: `/?country=${country.countryCode}`,
    name: country.pwa.name,
    short_name: country.pwa.shortName,
    description: country.pwa.description,
    icons: [
      {
        src: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    theme_color: country.pwa.themeColor,
    background_color: country.pwa.backgroundColor,
    display: 'standalone',
    start_url: '/',
    scope: '/',
  };
  res.setHeader('Content-Type', 'application/manifest+json');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(manifest);
});

// iOS/Android apps: links that open the app (src/server/appLinks.ts). Apple
// and Google fetch these files; each is served once its env var is set.
app.get(['/.well-known/apple-app-site-association', '/apple-app-site-association'], (_req: Request, res: Response) => {
  const body = appleAppSiteAssociation();
  if (!body) return res.status(404).json({ error: 'NOT_CONFIGURED' });
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(body);
});
app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
  const body = androidAssetLinks();
  if (!body) return res.status(404).json({ error: 'NOT_CONFIGURED' });
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(body);
});
// Stripe sends members who started in the app here; it reopens the app.
app.get(['/app-return', '/app-return/'], (req: Request, res: Response) => {
  const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(appReturnPage(q, appUrl()));
});

// Country configuration endpoints
app.get('/api/country/current', (req: Request, res: Response) => {
  res.json({
    success: true,
    country: req.country || US_CONFIG,
  });
});

app.get('/api/country/all', (_req: Request, res: Response) => {
  res.json({
    success: true,
    countries: SUPPORTED_COUNTRIES,
  });
});

// Several routes are also registered without the /api prefix; limiters must cover both.
const API_PATH = /^\/(api\/)?(admin|campaigns|chats|fourthwall|health|notifications|perks|platform|pods|user|users|treasury|hardship|audit-logs|ai|webhooks|country)(\/|$)/;
const MONEY_PATH = /^\/(api\/)?(users\/treasury|treasury|pods\/[^/]+\/(join|deposit)|hardship|perks\/(redeem|submit))(\/|$)/;
const AI_PATH = /^\/(api\/)?(ai\/|campaigns\/gear-verify|campaigns\/shifts\/(start|[^/]+\/(spot-check|complete)))/;
const limitWhen = (pattern: RegExp, limiter: express.RequestHandler): express.RequestHandler =>
  (req, res, next) => (pattern.test(req.path) ? limiter(req, res, next) : next());

// Pre-auth limiter for the (demo-only) credential routes.
app.use(['/api/users/login', '/api/users/register', '/api/users/switch'], authRateLimiter);

// Firebase Admin error codes that mean the token itself is not acceptable.
// Anything else (app/network-error, auth/internal-error, timeouts) is a failure
// to check it, not a reason to sign the member out.
const TOKEN_REJECTION_CODES = new Set([
  'auth/id-token-expired', 'auth/id-token-revoked', 'auth/invalid-id-token', 'auth/argument-error',
  'auth/invalid-argument', 'auth/user-disabled', 'auth/user-not-found', 'auth/project-not-found',
  'auth/session-cookie-expired', 'auth/session-cookie-revoked',
]);
function isTokenRejection(code: string): boolean {
  // An unrecognised error without a code is treated as a bad token, as before.
  return !code || TOKEN_REJECTION_CODES.has(code);
}

// Firebase ID token verification for all routes. This is the ONLY place identity
// is established; handlers read it through getCurrentUser()/checkIsAdmin().
app.use(async (req: Request, res: Response, next) => {
  let uid: string | null = null;
  let email: string | null = null;
  let emailVerified = false;
  let name: string | null = null;
  let picture: string | null = null;
  let isAdmin = false;

  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7).trim() : '';

  if (token && !(DEMO_MODE && (token.startsWith('demo_token_') || token.startsWith('usr_')))) {
    const authAdmin = getAuthAdmin();
    if (!authAdmin) {
      console.error('[Auth] Firebase Admin is not initialised; cannot verify ID tokens.');
      return res.status(503).json({ error: 'AUTH_UNAVAILABLE', message: 'Authentication is temporarily unavailable.' });
    }
    try {
      const decoded = await authAdmin.verifyIdToken(token);
      uid = decoded.uid;
      email = decoded.email || null;
      emailVerified = decoded.email_verified === true;
      name = (decoded.name as string) || null;
      picture = (decoded.picture as string) || null;
      isAdmin = decoded.admin === true;
    } catch (err: any) {
      // Only a token that is itself bad means the member is signed out. If the
      // check could not be made (Google's signing keys unreachable, a timeout),
      // say so with a 503: answering 401 would sign the member out over a
      // passing network problem.
      const code = String(err?.code || err?.errorInfo?.code || '');
      if (!isTokenRejection(code)) {
        console.error('[Auth] Could not verify an ID token:', code || err?.message || err);
        return res.status(503).json({ error: 'AUTH_UNAVAILABLE', message: 'Sign-in could not be checked just now. Please try again in a moment.' });
      }
      return res.status(401).json({ error: 'INVALID_TOKEN', message: 'Your session has expired. Please sign in again.' });
    }
  }

  if (!uid && DEMO_MODE) {
    const demoToken = token.startsWith('demo_token_') ? token.replace('demo_token_', '') : token.startsWith('usr_') ? token : '';
    uid = demoToken || getHeaderValue(req, 'x-user-id') || getQueryValue(req, 'userId') || null;
    email = getHeaderValue(req, 'x-user-email') || null;
    emailVerified = Boolean(email);
    name = getHeaderValue(req, 'x-user-name') || null;
  }

  if (uid) {
    let found = users.find(u => u && u.id === uid);
    if (found?.deletedAt) return next();
    if (!found) {
      const userEmail = email || '';
      const displayName = (name && name !== 'Verified Member' ? name : '') || userEmail.split('@')[0] || 'Mutual Member';
      found = createUserRecord(uid, userEmail, displayName, picture);
      found.emailVerified = emailVerified;
      users.push(found);
      saveUsersToDisk();
      sendWelcomeEmail(found);
    } else if (email && (found.email !== email || found.emailVerified !== emailVerified)) {
      // An unverified address must not be able to claim another member's invites.
      found.email = email;
      found.emailVerified = emailVerified;
    }

    if (DEMO_MODE) {
      applyDemoProfileHeaders(found, req);
      if (!found.termsAcceptedVersion) {
        found.termsAcceptedVersion = TERMS_VERSION;
        found.termsAcceptedAt = new Date().toISOString();
      }
      isAdmin = isAdmin || isAdminRole(found.role) || isAdminRole(getHeaderValue(req, 'x-user-role'));
      // Mirror production so admin-targeted notifications reach demo admins too.
      if (isAdmin) found.isAdmin = true;
    } else if (isAdmin) {
      found.role = 'Admin';
      found.isAdmin = true;
    } else if (isAdminRole(found.role) || found.isAdmin) {
      // Stored roles never grant admin; only the verified custom claim does.
      found.role = 'RIDER';
      found.isAdmin = false;
    }

    // Language signals (used to decide which translations to add). Only the
    // primary tag is kept, e.g. "vi" or "zh-tw"; nothing else from the headers.
    const langTag = (v: string | undefined) => {
      const tag = (v || '').split(',')[0].split(';')[0].trim().toLowerCase();
      return /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(tag) ? tag : undefined;
    };
    const browserLanguage = langTag(getHeaderValue(req, 'accept-language'));
    const preferredLanguage = langTag(getHeaderValue(req, 'x-app-language'));
    if (browserLanguage && found.browserLanguage !== browserLanguage) {
      found.browserLanguage = browserLanguage;
      requestFlush();
    }
    if (preferredLanguage && found.preferredLanguage !== preferredLanguage) {
      found.preferredLanguage = preferredLanguage;
      requestFlush();
    }

    if (!found.reviewAccount && found.emailVerified && isReviewEmail(found.email)) {
      try { prepareReviewAccount(found); } catch (err) { console.error('[review account]', err); }
    }

    (req as any).authenticatedUser = found;
    (req as any).authIsAdmin = isAdmin;
    (req as any).user = { uid: found.id, email: found.email, displayName: found.displayName };
  }
  next();
});

// After any mutating API request, persist changed state promptly.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.on('finish', () => requestFlush());
  }
  next();
});

// Limiters keyed by the authenticated user (falling back to IP for anonymous callers).
app.use(limitWhen(API_PATH, apiRateLimiter));
// Global daily budget for AI calls (per-user limits don't cap a crowd).
const AI_DAILY_CALL_BUDGET = Math.max(100, Number(process.env.AI_DAILY_CALL_BUDGET) || 5000);
let aiBudgetDay = '';
let aiCallsToday = 0;
app.use((req, res, next) => {
  if (!AI_PATH.test(req.path) || req.method !== 'POST') return next();
  const today = new Date().toISOString().slice(0, 10);
  if (aiBudgetDay !== today) { aiBudgetDay = today; aiCallsToday = 0; }
  if (aiCallsToday >= AI_DAILY_CALL_BUDGET) {
    if (aiCallsToday === AI_DAILY_CALL_BUDGET) reportIncident('warning', 'ai_budget_exhausted', `AI daily call budget (${AI_DAILY_CALL_BUDGET}) reached`, {});
    aiCallsToday += 1;
    return res.status(503).json({ error: 'AI_BUDGET_EXHAUSTED', message: 'Verification is temporarily unavailable. Please try again later.' });
  }
  aiCallsToday += 1;
  next();
});
app.use(limitWhen(AI_PATH, aiRateLimiter));
app.use(['/api/campaigns/advertiser-inquiry'], publicFormRateLimiter);
app.use(limitWhen(MONEY_PATH, moneyRateLimiter));

// Members must have accepted the current Terms before moving money.
const TERMS_PATH = /^\/(api\/)?(pods(\/[^/]+\/(join|deposit|direct-pay\/seat))?|users\/treasury\/checkout-session|treasury\/payouts\/withdraw|hardship\/request|campaigns\/shifts\/start)$/;
app.use((req, res, next) => {
  if (req.method !== 'POST' || !TERMS_PATH.test(req.path)) return next();
  const user = getCurrentUser(req);
  if (user && !hasAcceptedCurrentTerms(user)) {
    return res.status(403).json({ error: 'TERMS_REQUIRED', message: 'Please accept the current Terms of Service to continue.', termsVersion: TERMS_VERSION });
  }
  next();
});

// Production-ready Health check endpoint
app.get(['/api/health', '/health'], (req, res) => {
  const persistence = getPersistenceHealth();
  const healthy = !IS_PRODUCTION || (persistence.enabled && persistence.consecutiveFailures < 3);
  const body: Record<string, unknown> = {
    status: healthy ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
  };
  if (checkIsAdmin(req)) {
    Object.assign(body, {
      persistence,
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      connectWebhookConfigured: Boolean(process.env.STRIPE_CONNECT_WEBHOOK_SECRET),
      aiConfigured: Boolean(process.env.OPENAI_API_KEY || process.env.GROQ_API_KEY),
      mailer: getMailerStatus(),
      custody: custodyStatus(),
      alertWebhookConfigured: Boolean(process.env.ALERT_WEBHOOK_URL),
      incidentsLast24h: incidentCounts(),
      recentIncidents: recentIncidents(20),
      sweeps: sweepRuns.slice(0, 6),
      uptime: Math.floor(process.uptime()),
      mode: process.env.NODE_ENV || 'development',
      demoMode: DEMO_MODE,
    });
  }
  res.status(healthy ? 200 : 503).json(body);
});

// --- API ROUTES ---

  // 1. Current user profile & member directory
  app.get(['/api/users/current', '/users/current'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    user.accountAgeDays = calculateAccountAgeDays(user.createdAt, user.accountAgeDays);
    res.json(withPremium(user));
  });

  // iOS/Android app: this phone gets push notifications for the signed-in
  // member (src/server/push.ts). DELETE on sign-out.
  app.post('/api/users/push-tokens', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const { token, platform } = (req.body || {}) as { token?: unknown; platform?: unknown };
    if (!isValidPushToken(token) || (platform !== 'ios' && platform !== 'android')) {
      return res.status(400).json({ error: 'INVALID_TOKEN', message: 'A push token and platform (ios or android) are required.' });
    }
    addPushToken(user, token, platform, users);
    saveUsersToDisk();
    res.json({ success: true, phones: user.pushTokens?.length || 0 });
  });
  app.delete('/api/users/push-tokens', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const { token } = (req.body || {}) as { token?: unknown };
    if (typeof token !== 'string') return res.status(400).json({ error: 'INVALID_TOKEN', message: 'Which phone? A push token is required.' });
    if (removePushToken(user, token)) saveUsersToDisk();
    res.json({ success: true, phones: user.pushTokens?.length || 0 });
  });

  // Dashboard Setup guide finished: all steps done and the member's first pod
  // created (src/lib/setupGuide.ts). Recorded once so the guide stays gone on
  // every device, even if a step later needs attention again.
  app.post('/api/users/setup-guide/done', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    if (!pods.some(p => p && p.createdBy === user.id)) {
      return res.status(409).json({ error: 'NO_POD_YET', message: 'Create your first pod to finish the setup guide.' });
    }
    if (!user.setupGuideDoneAt) {
      user.setupGuideDoneAt = new Date().toISOString();
      saveUsersToDisk();
    }
    res.json({ success: true, setupGuideDoneAt: user.setupGuideDoneAt });
  });

  // Members may only edit plain profile fields on their own record. Balances,
  // KYC, roles, Stripe and bank details are server-controlled.
  app.post(['/api/users/sync', '/users/sync'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const body = (req.body || {}) as Partial<User>;
    const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

    const displayName = text(body.displayName, 80);
    if (displayName) user.displayName = displayName;
    const name = text(body.name, 120);
    if (name) user.name = name;
    const city = text(body.city, 120);
    if (city !== undefined) user.city = city;
    const avatarUrl = text(body.avatarUrl, 2048);
    const ownUpload = avatarUrl?.match(AVATAR_PATH);
    if (avatarUrl && (/^https:\/\//i.test(avatarUrl) || (ownUpload && avatars.some(a => a.id === ownUpload[1] && a.userId === user.id)))) {
      user.avatarUrl = avatarUrl;
    }
    const platform = text(body.platform, 40);
    if (platform) user.platform = platform as User['platform'];
    if (Array.isArray(body.deliveryPlatforms)) {
      user.deliveryPlatforms = body.deliveryPlatforms.filter(p => typeof p === 'string').map(p => p.slice(0, 40)).slice(0, 10);
    }
    if (body.traditionId === null || body.traditionId === '') {
      user.traditionId = undefined;
    } else if (isTraditionId(body.traditionId)) {
      user.traditionId = body.traditionId;
    }
    saveUsersToDisk();
    res.json({ success: true, user });
  });

  // Profile photo upload: a data URL from the browser, stored as a 256px WebP.
  const avatarUploads = new Map<string, number[]>();
  app.post('/api/users/avatar', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const photo = req.body?.photo;
    const match = typeof photo === 'string' ? photo.match(/^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,([A-Za-z0-9+/=]+)$/i) : null;
    if (!match) return res.status(400).json({ error: 'INVALID_PHOTO', message: 'Choose a PNG, JPEG, WebP or GIF image.' });
    const input = Buffer.from(match[2], 'base64');
    if (input.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'PHOTO_TOO_LARGE', message: 'Image file must be smaller than 5MB.' });
    const now = Date.now();
    const recent = (avatarUploads.get(user.id) || []).filter(t => now - t < 60 * 60 * 1000);
    if (recent.length >= 20) return res.status(429).json({ error: 'TOO_MANY_UPLOADS', message: 'Too many photo uploads. Try again in an hour.' });
    avatarUploads.set(user.id, [...recent, now]);

    let output: Buffer;
    try {
      const sharp = (await import('sharp')).default;
      output = await sharp(input, { limitInputPixels: 50_000_000 })
        .rotate() // respect the phone's orientation flag
        .resize({ width: 256, height: 256, fit: 'cover', position: 'attention' })
        .webp({ quality: 80 })
        .toBuffer();
    } catch (err) {
      console.warn('[avatar] could not process upload:', String((err as any)?.message || err));
      return res.status(400).json({ error: 'INVALID_PHOTO', message: 'That image could not be read. Try a different photo.' });
    }
    const asset: AvatarAsset = {
      id: `av_${now.toString(36)}_${crypto.randomBytes(5).toString('hex')}`,
      userId: user.id,
      mimeType: 'image/webp',
      bytes: output.length,
      dataBase64: output.toString('base64'),
      createdAt: new Date(now).toISOString(),
    };
    // One photo per member: the previous upload is replaced.
    avatars = avatars.filter(a => a.userId !== user.id);
    avatars.push(asset);
    user.avatarUrl = `/api/avatars/${asset.id}`;
    saveUsersToDisk();
    requestFlush();
    res.status(201).json({ success: true, avatarUrl: user.avatarUrl, user });
  });

  app.get('/api/avatars/:id', (req: Request, res: Response) => {
    const asset = avatars.find(a => a.id === req.params.id);
    if (!asset) return res.status(404).json({ error: 'NOT_FOUND' });
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(Buffer.from(asset.dataBase64, 'base64'));
  });

  // Record acceptance of the current Terms of Service (version + time, server clock).
  app.post('/api/users/accept-terms', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    if (req.body?.version !== TERMS_VERSION) {
      return res.status(409).json({ error: 'TERMS_VERSION_MISMATCH', message: 'A newer version of the terms is in force. Please reload and review it.', termsVersion: TERMS_VERSION });
    }
    if (user.termsAcceptedVersion !== TERMS_VERSION) {
      user.termsAcceptedVersion = TERMS_VERSION;
      user.termsAcceptedAt = new Date().toISOString();
      saveUsersToDisk();
      addAuditLog(undefined, user.id, user.displayName, 'TERMS_ACCEPTED' as any, `Accepted Terms of Service version ${TERMS_VERSION}.`, { termsVersion: TERMS_VERSION });
    }
    res.json({ success: true, user });
  });

  app.get(['/api/users', '/users'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    if (checkIsAdmin(req)) {
      users.forEach(u => {
        if (u) u.accountAgeDays = calculateAccountAgeDays(u.createdAt, u.accountAgeDays);
      });
      return res.json(users);
    }
    // Public directory only: no emails, balances, bank or KYC details.
    res.json(users.filter(Boolean).map(u => ({
      id: u.id,
      displayName: u.displayName,
      avatarUrl: u.avatarUrl,
      platform: u.platform,
      city: u.city,
      role: isAdminRole(u.role) ? 'RIDER' : u.role,
      completedPodsCount: u.completedPodsCount,
    })));
  });

  // --- DEMO_MODE-only simulations (development & integration tests) ---
  // In production, sign-in is Firebase Auth, KYC and bank linking happen in
  // Stripe Connect onboarding, and deposits go through Stripe Checkout.
  app.post('/api/users/login', requireDemoMode, (req: Request, res: Response) => {
    const { email, userId } = req.body;
    let found = users.find(u => u.id === userId);
    if (!found && email) {
      found = users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
    }
    if (!found) {
      return res.status(404).json({ error: 'No account found matching those credentials' });
    }
    res.json(found);
  });

  app.post('/api/users/register', requireDemoMode, (req: Request, res: Response) => {
    const { displayName, email, platform, initialDeposit, autoVerifyKyc } = req.body;

    if (!displayName || !email) {
      return res.status(400).json({ error: 'Name and email are required for registration' });
    }

    const existing = users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
    if (existing) {
      return res.status(400).json({ error: 'An account with this email already exists' });
    }

    const newUserId = `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const avatars = [
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200',
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200',
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200',
    ];
    const randomAvatar = avatars[Math.floor(Math.random() * avatars.length)];

    const nowIso = new Date().toISOString();
    const newUser: User = {
      id: newUserId,
      displayName,
      email,
      platform: platform || 'DoorDash',
      role: 'DRIVER',
      kycStatus: autoVerifyKyc ? 'VERIFIED' : 'PENDING',
      kycVerifiedAt: autoVerifyKyc ? nowIso : undefined,
      createdAt: nowIso,
      accountAgeDays: calculateAccountAgeDays(nowIso, 1),
      completedPodsCount: 0,
      avatarUrl: randomAvatar,
      treasury: {
        stripeAccountId: autoVerifyKyc ? `acct_1xCustom_${Date.now()}` : '',
        stripeFinAccountId: autoVerifyKyc ? `fa_1xTreasury_${Date.now()}` : '',
        balanceUsd: initialDeposit ? parseFloat(initialDeposit) : 0,
        pendingInboundUsd: 0,
        totalPayoutsReceivedUsd: 0,
        status: autoVerifyKyc ? 'ACTIVE' : 'PENDING_REQUIREMENTS',
        fdicPassThroughEligible: !!autoVerifyKyc,
      },
      externalBank: {
        bankName: '',
        last4: '',
        routingNumber: '',
        accountType: 'CHECKING',
        status: 'NOT_LINKED',
      },
    };

    users.push(newUser);
    saveUsersToDisk();

    addAuditLog(
      undefined,
      newUser.id,
      newUser.displayName,
      'USER_REGISTERED',
      newUser.platform === 'Other'
        ? 'Registered new member profile (no delivery fleet). Initial Treasury account created.'
        : `Registered new driver profile on ${newUser.platform} fleet network. Initial Treasury account created.`,
      { platform: newUser.platform, autoVerifyKyc }
    );

    res.status(201).json({
      success: true,
      user: newUser,
      message: 'Account created successfully',
    });
  });

  app.post('/api/users/switch', requireDemoMode, (req: Request, res: Response) => {
    const { userId } = req.body;
    const found = users.find(u => u.id === userId);
    if (!found) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(found);
  });

  // 2. Stripe Identity KYC Verification Simulation
  app.post(['/api/users/kyc/verify', '/users/kyc/verify'], requireDemoMode, (req: Request, res: Response) => {
    try {
      if (res.headersSent) return;

      let user = getCurrentUser(req);
      if (!user) {
        const rawId = getHeaderValue(req, 'x-user-id') || 'usr_marcus';
        const rawName = getHeaderValue(req, 'x-user-name') || (req.body?.fullName) || 'Verified Member';
        const rawEmail = getHeaderValue(req, 'x-user-email') || `${rawId}@mutualpool.org`;
        user = {
          id: rawId,
          email: rawEmail,
          displayName: rawName,
          avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(rawName)}&background=005FB8&color=fff&size=200`,
          platform: 'DoorDash',
          role: 'RIDER',
          accountAgeDays: 14,
          kycStatus: 'UNVERIFIED',
          treasury: {
            stripeAccountId: '',
            stripeFinAccountId: '',
            balanceUsd: 0,
            pendingInboundUsd: 0,
            totalPayoutsReceivedUsd: 0,
            status: 'UNINITIALIZED',
            fdicPassThroughEligible: false,
          },
          externalBank: { bankName: '', last4: '', routingNumber: '', accountType: 'CHECKING', status: 'NOT_LINKED' },
          completedPodsCount: 0,
        };
        users.push(user);
      }

      const body = req.body || {};
      const { idType, documentNumber, fullName, ssnLast4 } = body;

      let targetUser = users.find(u => u && u.id === user!.id);
      if (!targetUser) {
        targetUser = user;
        users.push(targetUser);
      }

      targetUser.kycStatus = 'VERIFIED';
      targetUser.kycVerifiedAt = new Date().toISOString();
      if (fullName && typeof fullName === 'string' && fullName.trim()) {
        targetUser.displayName = fullName.trim();
      }
      
      if (!targetUser.treasury) {
        targetUser.treasury = {
          stripeAccountId: '',
          stripeFinAccountId: '',
          balanceUsd: 0,
          pendingInboundUsd: 0,
          totalPayoutsReceivedUsd: 0,
          status: 'UNINITIALIZED',
          fdicPassThroughEligible: false,
        };
      }

      // Provision Stripe Custom Account & Treasury Financial Account if missing
      if (!targetUser.treasury.stripeAccountId) {
        targetUser.treasury.stripeAccountId = `acct_1xCustom_${Date.now()}`;
      }
      if (!targetUser.treasury.stripeFinAccountId) {
        targetUser.treasury.stripeFinAccountId = `fa_1xTreasury_${Date.now()}`;
      }
      targetUser.treasury.status = 'ACTIVE';
      targetUser.treasury.fdicPassThroughEligible = true;

      saveUsersToDisk();

      addAuditLog(
        undefined,
        targetUser.id,
        targetUser.displayName || 'User',
        'KYC_VERIFIED' as any,
        `Completed Stripe Identity verification (${idType || 'Driver License'}, SSN: ***-**-${ssnLast4 || '4321'}). Stripe Custom Account ${targetUser.treasury.stripeAccountId} and Treasury Financial Account ${targetUser.treasury.stripeFinAccountId} activated${TREASURY_PROGRAM_ENABLED ? ' with FDIC pass-through coverage' : ''}.`,
        { idType, fullName }
      );

      return res.json({
        success: true,
        user: targetUser,
        message: 'Stripe Identity KYC Verification Successful. Treasury Account Activated.',
      });
    } catch (err) {
      console.error('[/api/users/kyc/verify] error:', err);
      if (!res.headersSent) {
        return res.status(500).json({ error: 'KYC verification failed on server.', message: err instanceof Error ? err.message : String(err) });
      }
    }
  });

  // 3. Bank Account Linking (Stripe Financial Connections)
  app.post('/api/users/bank/link', requireDemoMode, (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Please sign in.' });
      }

      const body = req.body || {};
      const { bankName, accountNumber, routingNumber, accountType } = body;

      let targetUser = users.find(u => u && u.id === user.id);
      if (!targetUser) {
        targetUser = user;
        users.push(targetUser);
      }

      const last4 = String(accountNumber || '4821').slice(-4);
      targetUser.externalBank = {
        bankName: bankName || 'Chase Bank',
        last4,
        routingNumber: routingNumber || '021000021',
        accountType: accountType || 'CHECKING',
        status: 'LINKED',
        linkedAt: new Date().toISOString(),
      };

      addAuditLog(
        undefined,
        targetUser.id,
        targetUser.displayName || 'User',
        'BANK_LINKED' as any,
        `Linked external bank account (${targetUser.externalBank.bankName} ending in ${last4}) for transfers.`,
        { bankName, last4 }
      );

      // Demo stand-in for the Stripe debit mandate collected in production.
      if (!hasActiveDebitMandate(targetUser)) {
        targetUser.stripeCustomerId = targetUser.stripeCustomerId || `cus_demo_${targetUser.id}`;
        applyDebitMandateSetup({
          id: `seti_demo_${targetUser.id}_${Date.now()}`,
          status: 'succeeded',
          customer: targetUser.stripeCustomerId,
          mandate: `mandate_demo_${targetUser.id}`,
          metadata: { userId: targetUser.id, kind: 'debit_mandate' },
          payment_method: { id: `pm_demo_${targetUser.id}`, us_bank_account: { bank_name: targetUser.externalBank.bankName, last4, fingerprint: `fp_demo_${targetUser.id}` } },
        }).catch(err => console.warn('[bank/link demo mandate]', err));
      }

      saveUsersToDisk();

      res.json({
        success: true,
        user: targetUser,
      });
    } catch (err) {
      console.error('[/api/users/bank/link] error:', err);
      res.status(500).json({ error: 'Failed to link bank account.', message: err instanceof Error ? err.message : String(err) });
    }
  });

  // 3b. MutualPool account Account Test Deposit / Top-up Endpoint
  app.post('/api/users/treasury/topup', requireDemoMode, (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }

      const { amount, sourceCardNumber, autoFund } = req.body || {};
      const depositAmount = Number(amount) || 0;
      const platformFee = Math.round(depositAmount * FEES.depositFeeRate * 100) / 100;
      const totalChargedAmount = depositAmount + platformFee;

      let targetUser = users.find(u => u && u.id === user.id);
      if (!targetUser) {
        targetUser = user;
        users.push(targetUser);
      }

      if (!targetUser.treasury) {
        targetUser.treasury = {
          stripeAccountId: `acct_1xCustom_${Date.now()}`,
          stripeFinAccountId: `fa_1xTreasury_${Date.now()}`,
          balanceUsd: 0,
          pendingInboundUsd: 0,
          totalPayoutsReceivedUsd: 0,
          fdicPassThroughEligible: true,
          status: 'ACTIVE',
        };
      }

      const cleanCard = (sourceCardNumber || '4242424242424242').replace(/\D/g, '');
      const last4 = cleanCard.slice(-4) || '4242';
      const { paymentIntentId } = req.body || {};
      const inboundTransferId = paymentIntentId || `it_stripe_treasury_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

      if (typeof autoFund === 'boolean') targetUser.demoAutoFund = autoFund;
      targetUser.treasury.balanceUsd += depositAmount;
      mv(PLATFORM('operating'), MEMBER(targetUser.id), depositAmount, 'TOPUP', 'Demo top-up', { userId: targetUser.id });
      saveUsersToDisk();

      addAuditLog(
        undefined,
        targetUser.id,
        targetUser.displayName || 'User',
        'TREASURY_TOPUP' as any,
        `Processed demo top-up (${inboundTransferId}) of $${depositAmount.toFixed(2)} USD base deposit ($${platformFee.toFixed(2)} 5% platform fee, $${totalChargedAmount.toFixed(2)} total charged) from test card ending in ${last4} into Treasury Account ${targetUser.treasury.stripeFinAccountId || 'Active Treasury'}. Net credited to Treasury Balance: $${depositAmount.toFixed(2)}.`,
        { amount: depositAmount, platformFee, totalChargedAmount, last4, inboundTransferId, paymentIntentId }
      );

      res.json({
        success: true,
        inboundTransferId,
        addedAmount: depositAmount,
        platformFee,
        totalChargedAmount,
        newBalance: targetUser.treasury.balanceUsd,
        user: targetUser,
      });
    } catch (err) {
      console.error('[/api/users/treasury/topup] error:', err);
      res.status(500).json({ error: 'Failed to top up Treasury account.', message: err instanceof Error ? err.message : String(err) });
    }
  });

  // 3a. Stripe Checkout session for Treasury top-ups (production deposit flow)
  app.post('/api/users/treasury/checkout-session', async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      const depositAmount = parseMoneyAmount(req.body?.amount, { max: 10_000 });
      if (depositAmount === null || depositAmount < 1) {
        return res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter an amount between $1 and $10,000.' });
      }
      // No fee on top-ups: the 5% deposit fee is charged when money goes into a pod (see Terms).
      const platformFee = 0;

      const session = await createDepositCheckoutSession({
        userId: user.id,
        email: user.email,
        depositAmountUsd: depositAmount,
        platformFeeUsd: platformFee,
        returnBase: stripeReturnBase(req),
      });
      res.json({ success: true, url: session.url, sessionId: session.id, depositAmount, platformFee, totalCharged: depositAmount + platformFee });
    } catch (err: any) {
      console.error('[/api/users/treasury/checkout-session] error:', err);
      res.status(500).json({ error: 'FAILED_TO_CREATE_CHECKOUT_SESSION' });
    }
  });

  // 3b-1. Create Stripe PaymentIntent for secure client-side Elements checkout (PCI SAQ A Compliant)
  app.post('/api/users/treasury/create-payment-intent', validateCountryCurrency, async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }

      const country = req.country || US_CONFIG;
      const { amount, podId, description } = req.body || {};
      const depositAmount = parseMoneyAmount(amount, { max: 10_000 });
      if (depositAmount === null) {
        return res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter an amount between $0.01 and $10,000.' });
      }
      // No fee on top-ups: the 5% deposit fee is charged when money goes into a pod (see Terms).
      const platformFee = 0;
      const totalCharged = depositAmount;

      // Non-US markets are not live: pods and balances are kept in USD, so a
      // deposit in local currency has nowhere to land yet. Outside production the
      // market's provider runs against its test keys.
      if (country.countryCode !== 'US' && IS_PRODUCTION) {
        return res.status(503).json({ error: 'MARKET_NOT_AVAILABLE', message: `${country.countryName} is not open yet.` });
      }
      if (country.countryCode !== 'US') {
        const provider = PaymentProviderFactory.getProvider(country);
        const providerIntent = await provider.createDepositIntent({
          amountMinorUnits: Math.round(depositAmount * 100),
          currency: country.currency.code,
          userId: user.id,
          userEmail: user.email,
          podId,
          description: description || `${country.countryName} Pod Deposit for ${user.displayName || user.email}`,
        });
        if (!providerIntent.success) {
          return res.status(502).json({ error: 'PAYMENT_PROVIDER_ERROR', provider: provider.providerId, message: providerIntent.error || 'The payment provider could not start the deposit.' });
        }

        return res.json({
          success: true,
          provider: provider.providerId,
          clientSecret: providerIntent.clientSecret,
          redirectUrl: providerIntent.redirectUrl,
          paymentIntentId: providerIntent.paymentIntentId,
          currency: country.currency.code,
          depositAmount,
          platformFee,
          totalCharged,
        });
      }

      // Default US MutualPool account flow
      const intent = await createDepositPaymentIntent(
        totalCharged,
        user.id,
        podId,
        description || `MutualPool Treasury Top-up for ${user.displayName || user.email}`,
        depositAmount
      );

      return res.json({
        success: true,
        provider: 'stripe_treasury',
        currency: 'USD',
        clientSecret: intent.clientSecret,
        paymentIntentId: intent.paymentIntentId,
        depositAmount,
        platformFee,
        totalCharged,
      });
    } catch (err: any) {
      console.error('[/api/users/treasury/create-payment-intent] error:', err);
      return res.status(500).json({ error: 'FAILED_TO_CREATE_PAYMENT_INTENT', message: err?.message });
    }
  });

  // 3b-2. Stripe Connect onboarding (identity verification + payout bank account)
  app.post('/api/users/connect/onboarding-link', async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }

      if (!user.treasury) {
        user.treasury = createUserRecord(user.id, user.email, user.displayName).treasury;
      }
      let accountId = user.treasury.stripeAccountId;
      if (!accountId || (!DEMO_MODE && !accountId.startsWith('acct_')) || accountId.startsWith('acct_1xCustom_')) {
        if (DEMO_MODE) {
          accountId = `acct_1xCustom_${Date.now()}`;
        } else {
          const account = await createConnectAccount(user.id, user.email, user.displayName);
          accountId = account.id;
        }
        user.treasury.stripeAccountId = accountId;
        user.treasury.status = 'PENDING_REQUIREMENTS';
        saveUsersToDisk();
      }

      const onboardingUrl = await createConnectOnboardingLink(accountId, stripeReturnBase(req));
      return res.json({ success: true, url: onboardingUrl, accountId });
    } catch (err: any) {
      console.error('[/api/users/connect/onboarding-link] error:', err);
      return res.status(500).json({ error: 'FAILED_TO_GENERATE_ONBOARDING_LINK' });
    }
  });

  // 3b-3. Refresh Stripe Connect status (called when the member returns from onboarding;
  // the account.updated webhook keeps it current afterwards).
  app.post('/api/users/connect/refresh', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const accountId = user.treasury?.stripeAccountId || '';
    if (DEMO_MODE || !accountId.startsWith('acct_')) {
      return res.json({ success: true, user });
    }
    try {
      const account = await getStripe().accounts.retrieve(accountId, { expand: ['external_accounts'] });
      applyConnectAccountUpdate(account);
      return res.json({ success: true, user });
    } catch (err: any) {
      console.error('[/api/users/connect/refresh] error:', err?.message);
      return res.status(502).json({ error: 'STRIPE_UNAVAILABLE', message: 'Could not refresh your verification status. Please try again shortly.' });
    }
  });

  // 3b-4. Bank debit mandate (ACH): authorize once, before creating or joining a pod.
  app.post('/api/users/debit-mandate/checkout-session', async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      if (hasActiveDebitMandate(user)) {
        return res.status(409).json({ error: 'MANDATE_ALREADY_ACTIVE', message: 'Bank debits are already authorized on this account.', user });
      }
      if (DEMO_MODE) {
        return res.status(400).json({ error: 'NOT_AVAILABLE_IN_DEMO', message: 'In demo mode, link a bank in Treasury & payouts to simulate the debit authorization.' });
      }
      const customerId = await getOrCreateCustomer(user);
      if (user.stripeCustomerId !== customerId) {
        user.stripeCustomerId = customerId;
        saveUsersToDisk();
      }
      const session = await createDebitMandateCheckoutSession({ userId: user.id, customerId, returnBase: stripeReturnBase(req) });
      res.json({ success: true, url: session.url, sessionId: session.id });
    } catch (err: any) {
      console.error('[/api/users/debit-mandate/checkout-session] error:', err?.message);
      res.status(500).json({ error: 'FAILED_TO_CREATE_MANDATE_SESSION', message: 'Could not start the bank authorization. Please try again.' });
    }
  });

  // Called when the member returns from Checkout (the webhook keeps it current afterwards).
  app.post('/api/users/debit-mandate/refresh', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (DEMO_MODE || !sessionId.startsWith('cs_')) {
      return res.json({ success: true, user });
    }
    try {
      const si = await retrieveSetupIntentForSession(sessionId);
      if (si && si.metadata?.userId === user.id) await applyDebitMandateSetup(si);
      return res.json({ success: true, user });
    } catch (err: any) {
      console.error('[/api/users/debit-mandate/refresh] error:', err?.message);
      return res.status(502).json({ error: 'STRIPE_UNAVAILABLE', message: 'Could not confirm the bank authorization yet. It will update automatically.' });
    }
  });

  // DEMO_MODE only: simulate a completed mandate (integration tests, local demos).
  app.post('/api/users/debit-mandate/accept', requireDemoMode, async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const last4 = String(req.body?.last4 || '6789').slice(-4);
    const fingerprint = typeof req.body?.fingerprint === 'string' ? req.body.fingerprint : `fp_demo_${user.id}`;
    user.stripeCustomerId = user.stripeCustomerId || `cus_demo_${user.id}`;
    await applyDebitMandateSetup({
      id: `seti_demo_${user.id}_${Date.now()}`,
      status: 'succeeded',
      customer: user.stripeCustomerId,
      mandate: `mandate_demo_${user.id}`,
      metadata: { userId: user.id, kind: 'debit_mandate' },
      payment_method: {
        id: `pm_demo_${user.id}`,
        billing_details: { name: typeof req.body?.accountHolderName === 'string' ? req.body.accountHolderName : undefined },
        us_bank_account: { bank_name: req.body?.bankName || 'Demo Bank', last4, fingerprint, routing_number: typeof req.body?.routingNumber === 'string' ? req.body.routingNumber : undefined },
      },
    });
    // DEMO_MODE only: stands in for the legal name from identity verification.
    if (typeof req.body?.legalName === 'string' && req.body.legalName.trim()) user.legalName = req.body.legalName.trim().slice(0, 120);
    res.json({ success: true, user });
  });

  // 3c. Leave Pod Endpoint
  app.post(['/api/pods/:id/leave', '/pods/:id/leave'], async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      const pod = await findPodById(req.params.id, user);
      if (!pod) {
        return res.status(404).json({ error: 'Pod not found' });
      }

      // Creator pools: a member can leave a pod that hasn't started and get their deposit back.
      if (pod.creatorPoolId && pod.status === 'FORMING') {
        const seat = pod.members.find(m => m && m.userId === user.id);
        if (!seat) return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'You are not a member of this pod.' });
        returnCreatorSeat(pod, seat, 'left before the pod started');
        savePodsToDisk();
        saveUsersToDisk();
        requestFlush();
        // Direct Pay seats are free, so there is nothing to refund.
        return res.json({ success: true, pod, refunded: !isDirectPod(pod) });
      }

      // MutualPool-hosted pods: the same before the pod starts, so nobody's
      // deposit waits on a pod that has not filled.
      if (hostTypeOf(pod) === 'MUTUALPOOL' && pod.status === 'FORMING') {
        const seat = pod.members.find(m => m && m.userId === user.id);
        if (!seat) return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'You are not a member of this pod.' });
        refundFormingSeat(pod, seat, 'left before the pod started');
        pod.members.forEach((m, idx) => { m.rotationIndex = idx; });
        savePodsToDisk();
        saveUsersToDisk();
        requestFlush();
        return res.json({ success: true, pod, refunded: true });
      }

      const hasEveryMemberReceivedPayout = pod.members && pod.members.length > 0 && (pod.status === 'COMPLETED' || pod.members.every(m => m.hasReceivedPayout));

      if (!hasEveryMemberReceivedPayout) {
        return res.status(400).json({
          error: 'LEAVE_LOCKED',
          message: 'You cannot leave this pod until every member has taken a turn to get their rotation payout.'
        });
      }

      if (!isPodMember(pod, user)) {
        return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'You are not a member of this pod.' });
      }
      pod.members = pod.members.filter(m => m && m.userId !== user.id);

      savePodsToDisk();

      addAuditLog(
        pod.id,
        user.id,
        user.displayName || 'Verified Member',
        'POD_COMPLETED' as any,
        `Member "${user.displayName}" left pod "${pod.name}" after all members completed rotation payouts.`
      );

      return res.json({ success: true, pod });
    } catch (err: any) {
      console.error('[POST /api/pods/:id/leave] Error:', err);
      return res.status(500).json({ error: 'LEAVE_FAILED', message: err?.message || 'Failed to leave pod.' });
    }
  });

  // 4. Pods List & Details
  app.get(['/api/pods', '/pods'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    try {
      await syncPodsFromFirestore();
    } catch (err) {
      console.error('[/api/pods] sync error:', err);
    }
    const isAdmin = checkIsAdmin(req);
    // Creator-pool pods are joined through the creator's link, not browsed.
    const visible = (p: Pod) => {
      // A reviewer's sample pods are theirs (and admins') only.
      if (p.reviewSample) return isAdmin || p.reviewerUserId === user.id;
      return !p.creatorPoolId || isAdmin || p.creatorId === user.id || isPodMember(p, user);
    };
    res.json(pods.filter(p => !isDemoPodServer(p) && visible(p)).map(p => toPodView(p, user, isAdmin)));
  });

  app.get(['/api/pods/:id', '/pods/:id'], async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      const pod = await findPodById(req.params.id, user);
      if (!pod) {
        return res.status(404).json({ error: 'Pod not found' });
      }
      const isAdmin = checkIsAdmin(req);
      if (!isAdmin && !isPodMember(pod, user) && !isPodCreator(pod, user)) {
        // Who is in an organization's pod is between its members.
        if (pod.partnerPool) return res.status(404).json({ error: 'Pod not found' });
        return res.json(toPodView(pod, user, false));
      }

      // Attached deposits and requests
      const podDeposits = deposits.filter(d => d.podId === pod.id);
      const podRequests = reprioritizationRequests.filter(r => r.podId === pod.id);
      const podLogs = auditLogs.filter(l => l.podId === pod.id);

      res.json({
        ...pod,
        deposits: podDeposits,
        reprioritizationRequests: podRequests,
        auditLogs: podLogs,
      });
    } catch (err) {
      console.error('[/api/pods/:id] error:', err);
      res.status(500).json({ error: 'Failed to fetch pod details.' });
    }
  });

  // 5. Create Pod (Enforces Tenure & Deposit Tier Guardrails)
  app.post(['/api/pods', '/pods'], async (req: Request, res: Response) => {
   try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const body = req.body || {};
    const { 
      name, 
      description, 
      category, 
      sizeTier, 
      depositTier, 
      podType, 
      activationPolicy,
      inviteWindowDays, 
      autoOpenOnExpire, 
      invitedContacts 
    } = body;

    // Validate required fields before doing any money math
    if (!name || typeof name !== 'string' || !name.trim() || name.length > 120) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Pod name is required (max 120 characters).' });
    }
    if (description !== undefined && (typeof description !== 'string' || description.length > 2000)) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Description must be at most 2000 characters.' });
    }
    if (invitedContacts !== undefined && (!Array.isArray(invitedContacts) || invitedContacts.length > 200)) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'invitedContacts must be a list of at most 200 contacts.' });
    }
    for (const c of Array.isArray(invitedContacts) ? invitedContacts : []) {
      const raw = c && typeof c === 'object' ? (c as any).emailOrPhone : c;
      if (!normalizeInviteContact(raw)) {
        return res.status(400).json({ error: 'INVALID_CONTACT', message: `"${String(raw ?? '').slice(0, 60)}" is not a valid email address or phone number. Fix or remove it and try again.`, contact: String(raw ?? '').slice(0, 254) });
      }
    }
    if (category !== undefined && (typeof category !== 'string' || category.length > 80)) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'category must be at most 80 characters.' });
    }
    const validDepositTiers = [5, 10, 20, 50, 100];
    const requestedSize = Number(sizeTier);
    if (!Number.isInteger(requestedSize) || requestedSize < MIN_POD_SIZE || requestedSize > MAX_UNLOCKED_POD_SIZE) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: `A pod can have ${MIN_POD_SIZE} to ${MAX_UNLOCKED_POD_SIZE} members.` });
    }
    if (!validDepositTiers.includes(Number(depositTier))) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'depositTier must be one of ' + validDepositTiers.join(', ') });
    }

    const requestedActivationPolicy = activationPolicy === 'FLEXIBLE_EARLY' ? 'FLEXIBLE_EARLY' : 'WHEN_FULL';

    // Hard Gate: KYC Must be Verified
    if (user.kycStatus !== 'VERIFIED') {
      return res.status(403).json({
        error: 'KYC_REQUIRED',
        message: 'You must complete Stripe Identity KYC verification before creating a mutual savings pod.'
      });
    }
    // Bank payments: creating is free; weekly debits start once the pod is full.
    // The member needs verified bank payments instead of a Stripe debit mandate
    // and a balance.
    // Direct Pay (DIRECT_PAY_ENABLED): members pay each week's recipient
    // directly; MutualPool charges and holds nothing. Invite-only at launch.
    const onDirectPay = directPayEnabled();
    const onBankRail = !onDirectPay && railEnabled();
    const offLedger = onDirectPay || onBankRail;
    if (onDirectPay && podType === 'OPEN_POD') {
      return res.status(403).json({ error: 'INVITE_ONLY', message: 'MutualPool is invite-only for now: create a Trusted Circle and invite people you know.' });
    }
    if (onBankRail && !paymentsReady(users.find(u => u.id === user.id) || user)) {
      return res.status(400).json({ error: 'PAYMENTS_SETUP_REQUIRED', message: 'Set up bank payments (verify your details and link your bank) before creating a pod.' });
    }
    if (!offLedger && DEBIT_MANDATE_REQUIRED && !hasActiveDebitMandate(user)) {
      return debitMandateRequiredResponse(res);
    }
    if (user.riskHold) return riskHoldResponse(res, user);
    if (restrictionFor(user)) return accountRestrictedResponse(res, user);
    if (feesRestricted(users.find(u => u && u.id === user.id) || user)) return feesOverdueResponse(res);

    // Hard Gate: Maximum 3 Created Pods per User Limit (Anti-Fraud & Financial Integrity Policy)
    const userActiveCreatedPodsCount = pods.filter(p => {
      if (!p || !p.id) return false;
      return p.createdBy === user.id && p.status !== 'COMPLETED';
    }).length;

    if (userActiveCreatedPodsCount >= 3) {
      return res.status(403).json({
        error: 'POD_CREATION_LIMIT_EXCEEDED',
        message: `Pod creation limit reached: You currently have ${userActiveCreatedPodsCount} active/forming Pods created (limit: 3). To prevent fraudulent activities and protect community funds, users are restricted to a maximum of 3 concurrent created Pods. You may create another Pod once an existing one completes its full cycle.`
      });
    }

    // Tenure Rule Enforcement:
    const isSeasoned = higherTiersUnlocked(user);
    if (!isSeasoned && requestedSize > MAX_POD_SIZE) {
      return res.status(400).json({
        error: 'POD_SIZE_RESTRICTION',
        message: `New accounts can create pods of up to ${MAX_POD_SIZE} members. Up to ${MAX_UNLOCKED_POD_SIZE} unlocks after 90 days on MutualPool or one completed pod.`
      });
    }
    if (!isSeasoned && depositTier > 20) {
      return res.status(400).json({
        error: 'DEPOSIT_TIER_RESTRICTION',
        message: 'New accounts can start at $5, $10, or $20 a week. $50 and $100 unlock after 90 days on MutualPool or one completed pod.'
      });
    }

    // Open Pod Rule: Requires at least 1 completed cycle or seasoned status
    const requestedPodType = podType === 'OPEN_POD' ? 'OPEN_POD' : 'TRUSTED_CIRCLE';
    if (requestedPodType === 'OPEN_POD' && user.completedPodsCount < 1 && user.accountAgeDays < 90) {
      return res.status(400).json({
        error: 'OPEN_POD_RESTRICTION',
        message: 'Creating an Open Pod requires having completed at least 1 full Trusted Circle pod cycle with no missed payments.'
      });
    }

    const randomCode = crypto.randomBytes(5).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase().padEnd(6, 'X');
    const podId = `pod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const baseDepositAmount = Number(depositTier);
    const platformFee = Math.round(baseDepositAmount * FEES.depositFeeRate * 100) / 100;
    const totalChargedAmount = baseDepositAmount + platformFee;

    // Check Welcome Match Eligibility (Matches 100% of selected deposit tier for verified KYC first pod creation)
    const creatorUser = users.find(u => u.id === user.id);
    const isKycVerified = user.kycStatus === 'VERIFIED' || creatorUser?.kycStatus === 'VERIFIED';
    // One welcome match per verified person: checked against every identity key
    // (bank fingerprint) this person has, not just this account.
    const creatorIdentityKeys = getIdentityKeys(creatorUser || user);
    const identityAlreadyMatched = creatorIdentityKeys.some(key => welcomeMatchGrants.some(g => g.identityKey === key));
    const isEligibleForWelcomeMatch = isKycVerified && !creatorUser?.welcomeMatchReceived && creatorIdentityKeys.length > 0 && !identityAlreadyMatched;
    // The welcome match is paused on bank payments.
    const welcomeMatchAmount = !offLedger && isEligibleForWelcomeMatch ? baseDepositAmount : 0;

    // Ledger rail: charge the creator's first deposit from their Treasury
    // balance (the welcome match goes only to the pod's contingency buffer).
    // Bank payments: nothing is charged until the pod is full and running.
    if (!creatorUser) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Your account could not be found. Please sign in again.' });
    if (!offLedger && !debitLedger(creatorUser, totalChargedAmount)) {
      return insufficientFunds(res, totalChargedAmount, creatorUser);
    }
    if (welcomeMatchAmount > 0) {
      creatorUser.welcomeMatchReceived = true;
      creatorUser.welcomeMatchAmountUsd = welcomeMatchAmount;
      const grantedAt = new Date().toISOString();
      for (const identityKey of creatorIdentityKeys) {
        welcomeMatchGrants.push({
          id: newLedgerId('wm'),
          identityKey,
          userId: creatorUser.id,
          podId,
          amountUsd: welcomeMatchAmount,
          usedUsd: 0,
          releasedUsd: 0,
          status: 'ACTIVE',
          grantedAt,
        });
      }
    }

    const creatorMemberId = `pm_${Date.now()}_1`;
    if (!offLedger) {
      mv(MEMBER(creatorUser.id), POD(podId), baseDepositAmount, 'DEPOSIT', 'Week 1 deposit (pod created)', { podId, userId: creatorUser.id, cycleWeek: 1 });
      mv(MEMBER(creatorUser.id), POD(podId), platformFee, 'BUFFER_CONTRIBUTION', 'Week 1 contingency buffer contribution (5% of deposit)', { podId, userId: creatorUser.id, cycleWeek: 1 });
      if (welcomeMatchAmount > 0) mv(PLATFORM('operating'), POD(podId), welcomeMatchAmount, 'WELCOME_MATCH', 'Welcome match into the pod buffer', { podId, userId: creatorUser.id });

      // Process initial deposit record for creator (Member #1)
      const initialDeposit: Deposit = {
        id: newLedgerId('dep_init'),
        membershipId: creatorMemberId,
        podId: podId,
        cycleId: `cyc_w1`,
        userId: user.id,
        userName: user.displayName,
        amount: baseDepositAmount,
        stripePaymentId: newLedgerId('ledger_create_pod'),
        status: 'COMPLETE',
        createdAt: new Date().toISOString(),
      };
      deposits.unshift(initialDeposit);
    }

    const newPod: Pod = {
      id: podId,
      name: name.trim(),
      description: description || 'Community gig worker mutual savings pool',
      category: category || 'General Gig Workers',
      podType: requestedPodType,
      activationPolicy: requestedActivationPolicy,
      inviteWindowDays: Number(inviteWindowDays) || 7,
      autoOpenOnExpire: onDirectPay ? false : autoOpenOnExpire !== false,
      inviteCode: randomCode,
      invitedContacts: sanitizeInvitedContacts(invitedContacts, user),
      sizeTier: requestedSize,
      ...(requestedSize > MAX_POD_SIZE ? { largePod: true } : {}),
      depositTier: Number(depositTier) as Pod['depositTier'],
      status: 'FORMING',
      currentCycleWeek: 1,
      totalCycles: requestedSize,
      agreementVersion: onDirectPay ? DIRECT_PAY_AGREEMENT_VERSION : 'v2.0-2026',
      holdingFinAccountId: `fa_pod_holding_${Date.now()}`,
      createdBy: user.id,
      creatorName: user.displayName,
      createdAt: new Date().toISOString(),
      weeklyPoolTarget: Number(sizeTier) * Number(depositTier),
      currentWeeklyCollected: offLedger ? 0 : baseDepositAmount,
      ...(onDirectPay ? { paymentRail: 'DIRECT' as const } : onBankRail ? { paymentRail: 'BANK' as const } : {}),
      welcomeMatchGranted: welcomeMatchAmount > 0,
      welcomeMatchAmountUsd: welcomeMatchAmount,
      contingencyBufferUsd: offLedger ? 0 : roundCents(welcomeMatchAmount + platformFee),
      contingencyBufferInitialUsd: welcomeMatchAmount,
      feeBufferContributedUsd: offLedger ? 0 : platformFee,
      feeBufferRefundedUsd: 0,
      stewardshipMode: 'CREATOR_MANAGED',
      managedBy: 'CREATOR',
      creatorLastInRotation: true,
      systemEscrowActive: false,
      systemEscrowDrawnUsd: 0,
      members: [
        {
          id: creatorMemberId,
          podId: podId,
          userId: user.id,
          displayName: user.displayName,
          email: user.email,
          avatarUrl: user.avatarUrl,
          platform: user.platform,
          rotationIndex: Number(sizeTier) - 1, // Pod creator is placed in the final rotation slot (Slot #N) by default
          hasReceivedPayout: false,
          delinquencyStatus: 'CLEAN',
          joinedAt: new Date().toISOString(),
        } as any
      ],
    };

    // Direct Pay: new pods use the safety net (5% safety-net fee billed weekly; SAFETY_NET_SPEC.md).
    if (onDirectPay) newPod.directPayFeeModel = 'SAFETY_NET';

    pods.unshift(newPod);
    linkRenewal(newPod, body.renewedFromPodId); // "start a new round" of a completed pod
    savePodsToDisk();
    saveUsersToDisk();
    for (const ic of newPod.invitedContacts) sendPodInvitationEmail(newPod, ic);
    const invitedCount = (newPod.invitedContacts || []).length;
    createNotification({
      userId: user.id,
      type: 'STATUS_CHANGE',
      title: `Your pod "${newPod.name}" is ready`,
      message: `${newPod.sizeTier} members at $${newPod.depositTier} a week. Share invite code ${newPod.inviteCode} with the people you're saving with${invitedCount ? ` (we've emailed the ${invitedCount} ${invitedCount === 1 ? 'person' : 'people'} you invited)` : ''}. We'll let you know as members join and when the pod starts.`,
      podId: newPod.id,
      podName: newPod.name,
      metadata: { podId: newPod.id },
    });

    const policyLabel = requestedActivationPolicy === 'WHEN_FULL' 
      ? 'Wait Until 100% Full Capacity' 
      : 'Flexible Early Activation Allowed';

    addAuditLog(
      newPod.id,
      user.id,
      user.displayName,
      'POD_CREATED',
      onDirectPay
        ? `Created new 🔒 Trusted Circle pod "${newPod.name}" (${newPod.sizeTier} members @ $${newPod.depositTier}/wk) on Direct Pay: members pay each week's recipient directly and MutualPool holds none of it. Nothing charged now (the 5% safety-net fee is billed weekly once it runs). Activation Policy: ${policyLabel}. Invite Code: ${newPod.inviteCode}.`
        : onBankRail
        ? `Created new ${newPod.podType === 'TRUSTED_CIRCLE' ? '🔒 Trusted Circle' : '🌐 Open'} pod "${newPod.name}" (${newPod.sizeTier} members @ $${newPod.depositTier}/wk) on bank payments. Nothing charged now: weekly contributions ($${baseDepositAmount.toFixed(2)} + $${platformFee.toFixed(2)} reserve fee) start once the pod is full. Activation Policy: ${policyLabel}. Invite Code: ${newPod.inviteCode}.`
        : `Created new ${newPod.podType === 'TRUSTED_CIRCLE' ? '🔒 Trusted Circle' : '🌐 Open'} pod "${newPod.name}" (${newPod.sizeTier} members @ $${newPod.depositTier}/wk). Initial pool deposit charged: $${baseDepositAmount.toFixed(2)} deposit + $${platformFee.toFixed(2)} (5% platform fee) = $${totalChargedAmount.toFixed(2)} total. Activation Policy: ${policyLabel}. Invite Code: ${newPod.inviteCode}. Holding Account ${newPod.holdingFinAccountId} initialized.`,
      { baseDepositAmount, platformFee, totalChargedAmount: offLedger ? 0 : totalChargedAmount, sizeTier, depositTier, paymentRail: onDirectPay ? 'DIRECT' : onBankRail ? 'BANK' : 'LEDGER' }
    );

    if (welcomeMatchAmount > 0) {
      addAuditLog(
        newPod.id,
        user.id,
        user.displayName,
        'WELCOME_MATCH_GRANTED',
        `🎁 Mutual Pool Founding Member Welcome Match granted! $${welcomeMatchAmount.toFixed(2)} promotional match funded 100% directly from Mutual Pool Treasury into pod "${newPod.name}" First-Cycle Contingency Buffer (Non-withdrawable promotional reserve protecting rotation continuity against missed deposits in Cycle 1).`,
        { welcomeMatchAmount, fundedBy: 'Mutual Pool Treasury', creatorUserId: user.id }
      );
    }

    res.json(newPod);
   } catch (err: any) {
     console.error('[POST /api/pods] error:', err);
     res.status(500).json({
       error: 'POD_CREATION_FAILED',
       message: err?.message || 'Failed to create pod due to an internal error.',
     });
   }
  });

  // 5b. Add / Invite Contacts to Pod's Trusted Circle (Friends of Friends Enabled)
  app.post(['/api/pods/:id/contacts', '/pods/:id/contacts'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const pod = await findPodById(req.params.id, user);

    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }

    // Verify user is a member or creator of the pod
    const isMemberOrCreator = pod.createdBy === user.id || pod.members.some(m => m.userId === user.id);
    if (!isMemberOrCreator) {
      return res.status(403).json({ error: 'Only active members or the pod creator can invite contacts to this pod.' });
    }

    const { contacts } = req.body || {}; // array of { name, emailOrPhone }
    if (!Array.isArray(contacts) || contacts.length > 100) {
      return res.status(400).json({ error: 'Contacts list must be an array of at most 100 contacts' });
    }

    if (!pod.invitedContacts) pod.invitedContacts = [];

    const addedContacts: InvitedContact[] = [];

    const rejected: string[] = [];
    contacts.forEach((c: { name: string; emailOrPhone: string }) => {
      if (!c || typeof c !== 'object') return;
      const normalized = normalizeInviteContact(c.emailOrPhone);
      if (!normalized) { rejected.push(String(c.emailOrPhone ?? '').slice(0, 60)); return; }
      if (c.name !== undefined && (typeof c.name !== 'string' || c.name.length > 120)) return;
      const cleanContact = normalized.value;
      
      // Check if existing
      const existsInPod = pod.invitedContacts.some(ic => ic.emailOrPhone.toLowerCase() === cleanContact);
      if (existsInPod) return;

      // Cross reference with registered users
      const registeredUser = users.find(u => u && u.email && u.email.toLowerCase() === cleanContact);

      const newInvitedContact: InvitedContact = {
        id: `ic_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        name: (c.name || '').trim() || cleanContact,
        emailOrPhone: cleanContact,
        isExistingMember: !!registeredUser,
        memberUserId: registeredUser?.id,
        status: registeredUser ? 'PENDING_INVITE' : 'INVITED',
        invitedAt: new Date().toISOString(),
        invitedByUserId: user.id,
        invitedByName: user.displayName,
      };

      pod.invitedContacts.push(newInvitedContact);
      addedContacts.push(newInvitedContact);
      sendPodInvitationEmail(pod, newInvitedContact);
    });

    savePodsToDisk();

    const isCreator = user.id === pod.createdBy;
    const auditMsg = isCreator
      ? `Creator ${user.displayName} invited ${addedContacts.length} contacts to Trusted Circle for pod "${pod.name}".`
      : `Member ${user.displayName} invited ${addedContacts.length} contacts to Trusted Circle for pod "${pod.name}" (Friends of Friends network expansion).`;

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'POD_CREATED',
      auditMsg
    );

    res.json({
      success: true,
      pod,
      addedContacts,
      rejected,
    });
  });

  // 5c. Convert Trusted Circle Pod to Open Pod
  app.post(['/api/pods/:id/convert-open', '/pods/:id/convert-open'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const pod = await findPodById(req.params.id, user);

    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }

    if (pod.createdBy !== user.id) {
      return res.status(403).json({ error: 'Only the pod creator can convert this pod to an Open Pod.' });
    }

    pod.podType = 'OPEN_POD';
    savePodsToDisk();

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'POD_CREATED',
      `Converted pod "${pod.name}" from Trusted Circle to Open Pod. Remaining spots are now open to all verified members.`
    );

    res.json({ success: true, pod });
  });

  // The pod an invite code belongs to, so a member can check it before joining.
  // Limited like the join route, so codes can't be guessed in bulk.
  app.post('/api/pods/find-by-code', moneyRateLimiter, (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const pod = /^[A-Z0-9]{6,8}$/.test(code)
      ? pods.find(p => p && String(p.inviteCode || '').trim().toUpperCase() === code
        // These have their own ways in: a creator's or organization's link, a reviewer's sample.
        && !p.creatorPoolId && !p.partnerPool && !p.reviewSample && !isDemoPodServer(p)
        && (!directPayEnabled() || isDirectPod(p))
        && (p.status === 'FORMING' || Boolean(isDirectPod(p) && openSeat(p)) || isPodMember(p, user)))
      : undefined;
    if (!pod) return res.status(404).json({ error: 'CODE_NOT_FOUND', message: 'No pod taking new members has that code.' });
    res.json({ pod: toPodView(pod, user, false), alreadyMember: isPodMember(pod, user) });
  });

  // 6. Join Pod (Supports Friends of Friends Referral Attribution)
  const activeJoins = new Set<string>();
  app.post(['/api/pods/:id/join', '/pods/:id/join'], async (req: Request, res: Response) => {
    const joinKey = `${getCurrentUser(req)?.id || 'anon'}:${req.params.id}`;
    if (activeJoins.has(joinKey)) {
      return res.status(409).json({ error: 'JOIN_IN_PROGRESS', message: 'Your join request is already being processed.' });
    }
    activeJoins.add(joinKey);
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      const { inviteCode, refUserId, refName } = req.body || {};
      const pod = await findPodById(req.params.id);

      if (!pod) {
        return res.status(404).json({ error: 'Pod not found' });
      }

      if (pod.creatorPoolId) {
        return res.status(400).json({ error: 'CREATOR_POOL_POD', message: "This pod belongs to a creator's pool. Join through the creator's link." });
      }
      if (!pod.members) pod.members = [];
      if (!pod.invitedContacts) pod.invitedContacts = [];

      if (user.kycStatus !== 'VERIFIED') {
        return res.status(403).json({
          error: 'KYC_REQUIRED',
          message: 'You must complete Stripe Identity KYC verification before joining a mutual savings pod.'
        });
      }

      if (user.isHardshipInactive) {
        return res.status(403).json({
          error: 'HARDSHIP_HOLD',
          message: `Your account is currently on hold due to a Financial Hardship Fund disbursed on your behalf ($${user.hardshipOwedUsd?.toFixed(2) || '0.00'} owed). Please pay off your hardship balance (deposit + 7% service fee) to reactivate your account and participate in pools.`
        });
      }
      // Bank-payments pods are free to join; the member needs bank payments set
      // up (verified, bank linked and debits authorized) instead of a Stripe mandate.
      const joinOnBankRail = isBankPod(pod);
      const joinOnDirectPay = isDirectPod(pod);
      const joinOffLedger = joinOnBankRail || joinOnDirectPay;
      // While Direct Pay is on, only Direct Pay pods take new members, so no
      // new member money ever lands in the MutualPool ledger.
      if (directPayEnabled() && !joinOnDirectPay) {
        return res.status(403).json({ error: 'POD_NOT_AVAILABLE', message: 'This pod is not taking new members.' });
      }
      if (joinOnBankRail && !railEnabled()) {
        return res.status(503).json({ error: 'BANK_PAYMENTS_OFF', message: 'Bank payments are temporarily unavailable. Please try again later.' });
      }
      if (joinOnBankRail && !paymentsReady(users.find(u => u.id === user.id) || user)) {
        return res.status(400).json({ error: 'PAYMENTS_SETUP_REQUIRED', message: 'Set up bank payments (verify your details and link your bank) before joining this pod.' });
      }
      if (!joinOffLedger && DEBIT_MANDATE_REQUIRED && !hasActiveDebitMandate(user)) {
        return debitMandateRequiredResponse(res);
      }
      if (user.riskHold) return riskHoldResponse(res, user);
      if (restrictionFor(user)) return accountRestrictedResponse(res, user);
      if (feesRestricted(users.find(u => u && u.id === user.id) || user)) return feesOverdueResponse(res);
      // Join cap ladder: how big a pot a member may join grows with completed pods.
      if (pod.createdBy !== user.id) {
        const capProblem = potCapProblem(users.find(u => u && u.id === user.id) || user, pod);
        if (capProblem) return res.status(403).json(capProblem);
      }

      // Pods created before the size cap may be larger; none fills past its limit.
      const sizeTier = Math.min(pod.sizeTier || MAX_POD_SIZE, maxPodSizeOf(pod));

      if (pod.members.length >= sizeTier) {
        return res.status(400).json({ error: 'Pod has reached its maximum size tier capacity.' });
      }

      if (pod.status !== 'FORMING') {
        return res.status(400).json({ error: 'POD_NOT_FORMING', message: 'This pod is no longer accepting new members.' });
      }

      const existing = pod.members.find(m => m && m.userId === user.id);
      if (existing) {
        return res.status(400).json({ error: 'You are already a member of this pod.' });
      }

      // MutualPool-hosted pods group members by Savings Range: the member's
      // confirmed weekly commitment must fall in the pod's range.
      const hostedProblem = hostedPodJoinProblem(pod, user);
      if (hostedProblem) return res.status(403).json(hostedProblem);

      // Check matching contact in invitedContacts safely
      const userEmailClean = (user.email || '').trim().toLowerCase();
      const contactMatch = pod.invitedContacts.find(ic => {
        if (!ic) return false;
        const icEmail = (ic.emailOrPhone || '').trim().toLowerCase();
        return (user.emailVerified && userEmailClean && icEmail === userEmailClean) || (ic.memberUserId && ic.memberUserId === user.id);
      });

      // Check Trusted Circle restrictions if pod is TRUSTED_CIRCLE and user is not creator
      if (pod.podType === 'TRUSTED_CIRCLE' && pod.createdBy !== user.id) {
        const isInvited = !!contactMatch;
        const expectedCode = String(pod.inviteCode || '').trim().toUpperCase();
        const providedCode = String(inviteCode || '').trim().toUpperCase();
        const isCodeValid = expectedCode.length > 0 && providedCode === expectedCode;

        if (!isInvited && !isCodeValid) {
          return res.status(403).json({
            error: 'INVITE_REQUIRED',
            message: providedCode.length > 0
              ? `Invalid invite code "${providedCode}". Please verify the code provided by the pod creator and try again.`
              : 'This is a private Trusted Circle pod. Enter a valid invite code or request an invite from a pod member.'
          });
        }
      }

      // Determine inviter attribution
      let inviterId = contactMatch?.invitedByUserId;
      let inviterDisplayName = contactMatch?.invitedByName;

      if (!inviterId && refUserId) {
        const refMember = pod.members.find(m => m && m.userId === refUserId);
        if (refMember) {
          inviterId = refMember.userId;
          inviterDisplayName = refMember.displayName;
        }
      }

      if (!inviterId && refName) {
        inviterDisplayName = refName;
      }

      if (!inviterId && !inviterDisplayName && hostTypeOf(pod) !== 'MUTUALPOOL') {
        // Default to pod creator
        inviterId = pod.createdBy;
        inviterDisplayName = pod.creatorName;
      }

      // Ledger rail: charge the first deposit + 5% platform fee before adding the
      // member. Bank payments: joining is free; weekly debits start when it's full.
      const baseDepositAmount = pod.depositTier || 20;
      const platformFee = Math.round(baseDepositAmount * FEES.depositFeeRate * 100) / 100;
      const totalChargedAmount = baseDepositAmount + platformFee;
      const targetUser = users.find(u => u && u.id === user.id) || user;
      if (!joinOffLedger) {
        if (!debitLedger(targetUser, totalChargedAmount)) {
          return insufficientFunds(res, totalChargedAmount, targetUser);
        }
        saveUsersToDisk();
        mv(MEMBER(targetUser.id), POD(pod.id), baseDepositAmount, 'DEPOSIT', 'First deposit (joined pod)', { podId: pod.id, userId: targetUser.id, cycleWeek: pod.currentCycleWeek || 1 });
        contributeFeeToBuffer(pod, targetUser.id, platformFee, pod.currentCycleWeek || 1);
      }

      const memberDisplayName = user.displayName && user.displayName !== 'Verified Member' ? user.displayName : (user.email ? user.email.split('@')[0] : 'Member');
      const newMember: PodMembership = {
        id: `pm_${Date.now()}_${pod.members.length + 1}`,
        podId: pod.id,
        userId: user.id,
        displayName: memberDisplayName,
        email: user.email,
        avatarUrl: user.avatarUrl || '',
        platform: user.platform || 'DoorDash',
        rotationIndex: pod.members.length,
        hasReceivedPayout: false,
        delinquencyStatus: 'CLEAN',
        joinedAt: new Date().toISOString(),
        invitedByUserId: inviterId,
        invitedByName: inviterDisplayName,
      };

      pod.members.push(newMember);
      pod.memberCount = pod.members.length;

      // Record completed deposit for joining member (ledger rail only)
      if (!joinOffLedger) {
      const joinDeposit: Deposit = {
        id: newLedgerId('dep_join'),
        membershipId: newMember.id,
        podId: pod.id,
        cycleId: `cyc_w${pod.currentCycleWeek || 1}`,
        userId: user.id,
        userName: user.displayName || 'Verified Member',
        amount: baseDepositAmount,
        stripePaymentId: newLedgerId('ledger_join_pod'),
        status: 'COMPLETE',
        createdAt: new Date().toISOString(),
      };

      if (!deposits) deposits = [];
      deposits.unshift(joinDeposit);
      pod.currentWeeklyCollected = (pod.currentWeeklyCollected || 0) + baseDepositAmount;
      }

      try {
        savePodsToDisk();
      } catch (saveErr) {
        console.warn('[Join Pod] savePodsToDisk error:', saveErr);
      }

      // Update invited contact status if matched
      if (contactMatch) {
        contactMatch.status = 'JOINED';
      }

      try {
        addAuditLog(
          pod.id,
          user.id,
          user.displayName || 'Verified Member',
          joinOffLedger ? 'MEMBER_JOINED' as any : 'DEPOSIT_COMPLETED',
          joinOffLedger
            ? `Joined pod "${pod.name}"${inviterDisplayName ? ` (Invited by ${inviterDisplayName})` : ''} on ${joinOnDirectPay ? 'Direct Pay' : 'bank payments'}. Nothing charged now. Weekly ${joinOnDirectPay ? 'payments between members' : 'contributions'} start once the pod starts.`
            : `Joined pod "${pod.name}"${inviterDisplayName ? ` (Invited by ${inviterDisplayName})` : ''} and deposited $${baseDepositAmount.toFixed(2)} into Treasury holding account ${pod.holdingFinAccountId} for Week ${pod.currentCycleWeek || 1} cycle ($${platformFee.toFixed(2)} 5% platform fee, $${totalChargedAmount.toFixed(2)} total charged).`,
          { baseDepositAmount, platformFee, totalChargedAmount, cycleWeek: pod.currentCycleWeek || 1 }
        );
      } catch (auditErr) {
        console.warn('[Join Pod] addAuditLog error:', auditErr);
      }

      try {
        const joinedCount = pod.members.length;
        createNotification({
          userId: user.id,
          type: 'POD_JOINED',
          title: `You're in "${pod.name}"`,
          message: `You joined "${pod.name}" (${joinedCount} of ${pod.sizeTier} members). ${joinOnDirectPay ? "Nothing is charged now. Once the pod starts, each week you pay that week's recipient directly, and we'll remind you when a payment is due." : 'Weekly contributions start once the pod starts.'}`,
          podId: pod.id,
          podName: pod.name,
        });
        // Ordinary pods record their creator as createdBy; creator-pool pods as creatorId.
        const podCreatorId = pod.createdBy || pod.creatorId;
        if (podCreatorId && podCreatorId !== user.id) {
          createNotification({
            userId: podCreatorId,
            type: 'POD_JOINED',
            title: `${user.displayName || 'A new member'} joined "${pod.name}"`,
            message: `${joinedCount} of ${pod.sizeTier} members have joined "${pod.name}".`,
            podId: pod.id,
            podName: pod.name,
          });
        }
      } catch (notifyErr) {
        console.warn('[Join Pod] notify error:', notifyErr);
      }

      return res.json({
        ...pod,
        pod,
        user: targetUser,
        charged: joinOffLedger
          ? { baseDepositAmount: 0, platformFee: 0, totalChargedAmount: 0 }
          : { baseDepositAmount, platformFee, totalChargedAmount },
      });
    } catch (err: any) {
      console.error('[POST /api/pods/:id/join] Error:', err);
      return res.status(500).json({ error: 'JOIN_FAILED', message: err?.message || 'Server error joining pod.' });
    } finally {
      activeJoins.delete(joinKey);
    }
  });

  // 7. Digital Signature on Pod Agreement
  app.post(['/api/pods/:id/agreement/sign', '/pods/:id/agreement/sign'], async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      const { signatureName } = req.body || {};
      const pod = await findPodById(req.params.id, user);

      if (!pod) {
        return res.status(404).json({ error: 'Pod not found' });
      }

      // Signing never adds members: joining (with invite, KYC and payment checks) does.
      const member = pod.members.find(m => m.userId === user.id);
      if (!member) {
        return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'Join this pod before signing its agreement.' });
      }

      member.agreementSignedAt = new Date().toISOString();
      member.agreementSignatureName = (typeof signatureName === 'string' && signatureName.trim() ? signatureName.trim().slice(0, 120) : '') || user.displayName;

      savePodsToDisk();

      addAuditLog(
        pod.id,
        user.id,
        user.displayName,
        'AGREEMENT_SIGNED',
        `Signed legal Pod Agreement v2.0-2026 as "${member.agreementSignatureName}". Confirmed understanding of fixed rotation order, automated weekly deposit withdrawals (Thursdays), automated rotation payouts (Fridays), ${TREASURY_PROGRAM_ENABLED ? 'FDIC pass-through coverage, ' : ''}and delinquency handling.`
      );

      // MutualPool-hosted pods have no creator to lock them: they start once
      // they are full and everyone has signed.
      startHostedPodIfReady(pod);

      res.json({ success: true, member, pod });
    } catch (err: any) {
      console.error('Error in agreement/sign:', err);
      res.status(500).json({ error: 'SERVER_ERROR', message: err.message || 'Failed to sign agreement' });
    }
  });

  // 8. Lock Pod & Generate Fixed Rotation Order
  app.post(['/api/pods/:id/lock', '/pods/:id/lock'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const pod = await findPodById(req.params.id, user);

    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }

    const { forceEarly } = req.body || {};

    if (pod.creatorPoolId) {
      return res.status(400).json({ error: 'CREATOR_POOL_POD', message: 'Creator-pool pods start on their own when they are full.' });
    }
    if (pod.createdBy !== user.id && !checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Only the pod creator can lock rotation and activate the pod.' });
    }
    if (pod.status !== 'FORMING') {
      return res.status(400).json({ error: 'POD_NOT_FORMING', message: 'This pod has already been activated.' });
    }

    if (pod.members.length < 2) {
      return res.status(400).json({
        error: 'MINIMUM_MEMBERS_REQUIRED',
        message: 'A mutual savings pod requires at least 2 signed members to lock rotation and activate.'
      });
    }

    // Check activation policy vs capacity
    const isFull = pod.members.length >= pod.sizeTier;
    if (pod.activationPolicy === 'WHEN_FULL' && !isFull && !forceEarly) {
      return res.status(400).json({
        error: 'ACTIVATION_POLICY_WHEN_FULL',
        message: `This Pod is set to "Activate Only When 100% Full" (${pod.members.length}/${pod.sizeTier} members). To activate early before filling all spots, confirm early activation.`,
        requiresConfirmation: true
      });
    }

    // Check if all members signed
    const unsigned = pod.members.filter(m => !m.agreementSignedAt);
    if (unsigned.length > 0) {
      return res.status(400).json({
        error: 'UNSIGNED_MEMBERS',
        message: `Cannot lock pod. ${unsigned.length} member(s) have not digitally signed the Pod Agreement yet.`
      });
    }

    // Bank payments: every member must be able to pay and receive before week 1.
    if (isBankPod(pod)) {
      const notReady = membersNotReady(pod);
      if (notReady.length > 0) {
        return res.status(400).json({
          error: 'MEMBERS_PAYMENTS_NOT_READY',
          message: `${notReady.length} member(s) still need to finish bank payment setup: ${notReady.map(m => m.displayName).join(', ')}.`,
          members: notReady.map(m => ({ userId: m.userId, displayName: m.displayName })),
        });
      }
    }

    // Direct Pay: every member needs somewhere to be paid before week 1.
    if (isDirectPod(pod)) {
      const missing = membersWithoutPayoutMethod(pod);
      if (missing.length > 0) {
        return res.status(400).json({
          error: 'MEMBERS_PAYOUT_METHODS_MISSING',
          message: `${missing.length} member(s) still need to add how they get paid (Cash App, Venmo, PayPal or Zelle): ${missing.map(m => m.displayName).join(', ')}.`,
          members: missing.map(m => ({ userId: m.userId, displayName: m.displayName })),
        });
      }
      // MutualPool bills its fees to a card or bank each member adds.
      const noFeeMethod = membersWithoutFeeBilling(pod);
      if (noFeeMethod.length > 0) {
        return res.status(400).json({
          error: 'MEMBERS_FEE_METHOD_MISSING',
          message: `${noFeeMethod.length} member(s) still need to add a card or bank for MutualPool's fees: ${noFeeMethod.map(m => m.displayName).join(', ')}.`,
          members: noFeeMethod.map(m => ({ userId: m.userId, displayName: m.displayName })),
        });
      }
      const owing = pod.members.filter(m => m && feesRestricted(users.find(u => u && u.id === m.userId)));
      if (owing.length > 0) {
        return res.status(400).json({
          error: 'MEMBERS_FEES_OVERDUE',
          message: `${owing.map(m => m.displayName).join(', ')} must pay overdue MutualPool fees before the pod can start.`,
          members: owing.map(m => ({ userId: m.userId, displayName: m.displayName })),
        });
      }
    }

    const locked = lockPodRotation(pod);
    if (locked.ok === false) {
      const plan = locked.plan;
      return res.status(400).json({
        error: plan.error,
        message: `Can't lock yet: this pod plays for $${locked.potUsd.toLocaleString()} a week, so its first ${plan.earlyCount} payout slot${plan.earlyCount === 1 ? '' : 's'} must go to members with a completed pod or ${EARLY_SLOT_TENURE_DAYS}+ days on MutualPool, and it has ${plan.seasonedCount} (the creator always takes the last slot). Invite ${plan.shortfall} more established member${plan.shortfall === 1 ? '' : 's'}, or lower the pot.`,
        earlySlotCount: plan.earlyCount,
        seasonedCount: plan.seasonedCount,
        shortfall: plan.shortfall,
        potUsd: locked.potUsd,
      });
    }
    const { plan, potUsd } = locked;

    // Record Partner Campaign Agreement contract if submitted by creator
    if (req.body.campaignAgreement || req.body.campaignOptIn !== undefined || req.body.optedIn !== undefined) {
      const agr = req.body.campaignAgreement || {};
      const isOptIn = agr.optedIn !== undefined
        ? Boolean(agr.optedIn)
        : req.body.optedIn !== undefined
          ? Boolean(req.body.optedIn)
          : Boolean(req.body.campaignOptIn);

      const nameParts = (user.displayName || '').trim().split(' ');
      const defaultFirst = nameParts[0] || '';
      const defaultLast = nameParts.slice(1).join(' ') || '';

      const firstName = (agr.signerFirstName || req.body.signerFirstName || req.body.firstName || defaultFirst).trim();
      const lastName = (agr.signerLastName || req.body.signerLastName || req.body.lastName || defaultLast).trim();
      const fullName = (agr.signerFullName || `${firstName} ${lastName}`.trim() || user.displayName || 'Pod Creator');

      pod.campaignAgreement = {
        optedIn: isOptIn,
        status: isOptIn ? 'OPTED_IN' : 'OPTED_OUT',
        signerUserId: user.id,
        signerFirstName: firstName,
        signerLastName: lastName,
        signerFullName: fullName,
        signedAt: new Date().toISOString(),
        acknowledgedTerms: Boolean(agr.acknowledgedTerms ?? req.body.acknowledgedTerms ?? isOptIn),
        contractVersion: 'v1.0-courier-ad-partner',
        termsTitle: 'Partner Brand Ambassador & Campaign Gear Agreement',
      };
    }

    // Direct Pay: week 1 opens now (due the end of the first Thursday at least 4 days away).
    if (isDirectPod(pod)) openDirectPayWeek(pod);

    savePodsToDisk();
    requestFlush();

    const auditDetail = isFull
      ? `Pod reached full capacity (${pod.sizeTier}/${pod.sizeTier}) and locked rotation order.`
      : `Pod locked and activated early under ${pod.activationPolicy === 'FLEXIBLE_EARLY' ? 'Flexible Early Activation policy' : 'Creator Early Lock override'} with ${pod.members.length}/${pod.sizeTier} members.`;

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'ROTATION_LOCKED',
      `${auditDetail} 1-time cryptographically secure random shuffle within trust tiers set rotation order 0 to ${pod.members.length - 1} (pot $${potUsd.toLocaleString()}; slots 1-${plan.earlyCount} to the most established members${earlySlotsNeedSeasoned(potUsd) ? ', seasoned required' : ''}).${plan.unseasonedEarly.length ? ` ${plan.unseasonedEarly.length} early slot(s) held by new members with a bank debit mandate (small pot).` : ''}${
        pod.campaignAgreement
          ? pod.campaignAgreement.optedIn
            ? ` Creator executed Partner Brand Ad Agreement as "${pod.campaignAgreement.signerFullName}" (Opted In: Free gear delivery & daily route pay enabled).`
            : ` Creator opted out of Partner Brand Ad program as "${pod.campaignAgreement.signerFullName}".`
          : ''
      }`,
      { 
        totalMembers: pod.members.length, 
        agreementVersion: pod.agreementVersion, 
        activationPolicy: pod.activationPolicy,
        campaignAgreement: pod.campaignAgreement || null,
        earlySlotCount: plan.earlyCount,
        potUsd,
        unseasonedEarlyUserIds: plan.unseasonedEarly,
      }
    );

    res.json(pod);
  });

  // 8b. Dedicated Campaign Agreement Endpoint
  app.post(['/api/pods/:id/campaign-agreement', '/pods/:id/campaign-agreement'], async (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      if (!user) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      }
      const pod = await findPodById(req.params.id, user);
      if (!pod) {
        return res.status(404).json({ error: 'Pod not found' });
      }

      const isCreator = pod.createdBy === user.id || checkIsAdmin(req);
      if (!isCreator) {
        return res.status(403).json({ error: 'Only the Pod creator can sign or submit the partner campaign agreement.' });
      }

      const { optedIn, firstName, lastName, acknowledgedTerms } = req.body || {};
      const isOptIn = Boolean(optedIn);

      const nameParts = (user.displayName || '').trim().split(' ');
      const sFirst = (firstName || nameParts[0] || '').trim();
      const sLast = (lastName || nameParts.slice(1).join(' ') || '').trim();
      const sFull = `${sFirst} ${sLast}`.trim() || user.displayName || 'Pod Creator';

      pod.campaignAgreement = {
        optedIn: isOptIn,
        status: isOptIn ? 'OPTED_IN' : 'OPTED_OUT',
        signerUserId: user.id,
        signerFirstName: sFirst,
        signerLastName: sLast,
        signerFullName: sFull,
        signedAt: new Date().toISOString(),
        acknowledgedTerms: Boolean(acknowledgedTerms),
        contractVersion: 'v1.0-courier-ad-partner',
        termsTitle: 'Partner Brand Ambassador & Campaign Gear Agreement',
      };

      savePodsToDisk();

      addAuditLog(
        pod.id,
        user.id,
        user.displayName,
        'CAMPAIGN_AGREEMENT_RECORDED',
        isOptIn
          ? `Pod Creator executed Partner Brand Ad Agreement as "${sFull}" (Opted In: Free gear delivery & daily route pay enabled).`
          : `Pod Creator opted out of Partner Brand Ad program as "${sFull}".`,
        { campaignAgreement: pod.campaignAgreement }
      );

      return res.json({ success: true, pod, campaignAgreement: pod.campaignAgreement });
    } catch (err: any) {
      console.error('[POST /api/pods/:id/campaign-agreement] Error:', err);
      return res.status(500).json({ error: 'SERVER_ERROR', message: err?.message || 'Failed to record campaign agreement' });
    }
  });

  // 9. Deposit Weekly Funds to MutualPool account Holding Account
  app.post(['/api/pods/:id/deposit', '/pods/:id/deposit'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const pod = await findPodById(req.params.id, user);

    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }
    if (isDirectPod(pod)) {
      return res.status(409).json({ error: 'DIRECT_PAY_POD', message: "Members of this pod pay each other directly. Pay this week's recipient from the pod page." });
    }

    if (user.kycStatus !== 'VERIFIED') {
      return res.status(403).json({ error: 'KYC required before making deposits.' });
    }

    const member = pod.members.find(m => m.userId === user.id);
    if (!member) {
      return res.status(403).json({ error: 'Not a member of this pod.' });
    }
    if (pod.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'POD_NOT_ACTIVE', message: 'Deposits can only be made into an active pod.' });
    }
    const cycleId = `cyc_w${pod.currentCycleWeek}`;
    if (deposits.some(d => d && d.podId === pod.id && d.userId === user.id && d.cycleId === cycleId && d.status === 'COMPLETE')) {
      return res.status(409).json({ error: 'ALREADY_DEPOSITED', message: 'You have already made this week\'s deposit.' });
    }

    // Deduct from Treasury balance with 5% platform fee
    const baseDepositAmount = pod.depositTier;
    const platformFee = Math.round(baseDepositAmount * FEES.depositFeeRate * 100) / 100;
    const totalChargedAmount = baseDepositAmount + platformFee;
    const stripePaymentId = newLedgerId('ledger_deposit');

    const targetUser = users.find(u => u.id === user.id) || user;
    if (!debitLedger(targetUser, totalChargedAmount)) {
      return insufficientFunds(res, totalChargedAmount, targetUser);
    }
    mv(MEMBER(targetUser.id), POD(pod.id), baseDepositAmount, 'DEPOSIT', `Week ${pod.currentCycleWeek || 1} deposit (member)`, { podId: pod.id, userId: targetUser.id, cycleWeek: pod.currentCycleWeek || 1 });
    contributeFeeToBuffer(pod, targetUser.id, platformFee, pod.currentCycleWeek || 1);

    const newDeposit: Deposit = {
      id: newLedgerId('dep'),
      membershipId: member.id,
      podId: pod.id,
      cycleId,
      userId: user.id,
      userName: user.displayName,
      amount: baseDepositAmount,
      stripePaymentId,
      status: 'COMPLETE',
      createdAt: new Date().toISOString(),
    };

    deposits.unshift(newDeposit);
    const openDefault = findOpenDefault(pod.id, user.id, pod.currentCycleWeek);
    if (openDefault) {
      // The Thursday sweep already recorded this miss (and bridged the pot if it
      // could): the late deposit repays that instead of counting twice.
      applyDefaultRecovery(openDefault, baseDepositAmount, 'MEMBER_DEPOSIT', newDeposit.id);
    } else {
      pod.currentWeeklyCollected += baseDepositAmount;
    }
    if (member.delinquencyStatus === 'GRACE_PERIOD') member.delinquencyStatus = 'CLEAN';
    savePodsToDisk();
    saveUsersToDisk();

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'DEPOSIT_COMPLETED',
      `Deposited $${baseDepositAmount.toFixed(2)} into Treasury holding account ${pod.holdingFinAccountId} for Week ${pod.currentCycleWeek} cycle ($${platformFee.toFixed(2)} 5% platform fee, $${totalChargedAmount.toFixed(2)} total charged). Stripe Transfer ID: ${stripePaymentId}.${openDefault ? ' Applied to the open missed-deposit record for this week.' : ''}`,
      { baseDepositAmount, platformFee, totalChargedAmount, cycleWeek: pod.currentCycleWeek }
    );

    res.json({
      success: true,
      deposit: newDeposit,
      currentWeeklyCollected: pod.currentWeeklyCollected,
      weeklyPoolTarget: pod.weeklyPoolTarget,
    });
  });

  // Concurrency Lock Map to eliminate race conditions on cycle processing and withdrawals
  const activeCycleLocks = new Set<string>();

  // 10. Process Weekly Cycle Payout to their MutualPool account (Option A: Automated Earmarked Settlement)
  app.post(['/api/pods/:id/cycle/process', '/pods/:id/cycle/process'], async (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Cycle payouts are processed by the platform scheduler or an administrator.' });
    }
    const user = getCurrentUser(req) || ({ id: 'system', displayName: 'Platform Scheduler' } as User);

    const podId = req.params.id;
    if (activeCycleLocks.has(podId)) {
      return res.status(409).json({ error: 'LOCKED', message: 'A payout cycle is already being processed for this pod. Please retry in a moment.' });
    }

    activeCycleLocks.add(podId);
    try {
      const pod = await findPodById(podId, user);

      if (!pod) {
        return res.status(404).json({ error: 'Pod not found' });
      }
      if (isOffLedgerPod(pod)) {
        return res.status(409).json({ error: 'OFF_LEDGER_POD', message: 'This pod does not pay out from the MutualPool ledger.' });
      }

      if (pod.status !== 'ACTIVE') {
        return res.status(400).json({ error: 'Pod is not active.' });
      }

      if (pod.creatorPoolId) releaseDueHeldSlots(pod);
      // Find recipient for current week (matching rotationIndex === currentCycleWeek - 1)
      const targetIndex = pod.currentCycleWeek - 1;
      const recipientMember = pod.members.find(m => m.rotationIndex === targetIndex);

      if (!recipientMember) {
        return res.status(400).json({ error: `No recipient assigned for rotation index ${targetIndex}.` });
      }

      // Atomic idempotent protection against double-payout
      if (recipientMember.hasReceivedPayout && recipientMember.payoutCycleWeek === pod.currentCycleWeek) {
        return res.status(400).json({ 
          error: 'ALREADY_PAID', 
          message: `Payout for cycle week ${pod.currentCycleWeek} has already been processed for ${recipientMember.displayName}.` 
        });
      }

      const recipientUser = users.find(u => u.id === recipientMember.userId);
      if (!recipientUser) {
        return res.status(400).json({ error: 'RECIPIENT_NOT_FOUND', message: 'The rotation recipient has no account record.' });
      }
      // Only pay out what was actually collected this cycle.
      const grossPayoutAmount = roundCents(Number(pod.currentWeeklyCollected) || 0);
      if (grossPayoutAmount <= 0) {
        return res.status(400).json({ error: 'NOTHING_COLLECTED', message: 'No deposits have been collected for this cycle yet.' });
      }
      
      const isAutonomousAI = pod.stewardshipMode === 'AUTONOMOUS_AI';
      // Identify active 3% weekly reward beneficiary (defaults to creator; transfers if creator switches spot)
      // 3% host reward: whoever holds the final rotation slot (normally the creator).
      // Creator pools: the 3% goes to the creator hosting the pool, while their
      // creator account is in good standing; otherwise MutualPool keeps it.
      const activeRewardRecipientUserId = pod.creatorPoolId ? (pod.creatorId || '') : (getFinalSlotMember(pod)?.userId || pod.createdBy);
      const hostRewardUser = users.find(u => u.id === activeRewardRecipientUserId);
      const isBeneficiaryActiveInPod = pod.creatorPoolId
        ? creatorEarnsCommission(creatorProfileOf(activeRewardRecipientUserId), Boolean(hostRewardUser))
        : pod.members.some(m => m.userId === activeRewardRecipientUserId) && isHostRewardEligible(pod);
      const isTransferredFromCreator = !pod.creatorPoolId && activeRewardRecipientUserId !== pod.createdBy;

      // 10% payout fee (e.g. $400 pot - $40 = $360 net). Member-hosted pods pay 3%
      // of the pot to the host and 7% to MutualPool; MutualPool-hosted pods have no
      // member host, so the whole 10% is MutualPool's (src/server/payoutFees.ts).
      const feeSplit = payoutFeeSplit({
        grossUsd: grossPayoutAmount,
        hostType: hostTypeOf(pod),
        hostRewardApplies: Boolean(!isAutonomousAI && hostRewardUser && isBeneficiaryActiveInPod),
      });
      const totalPayoutFee = feeSplit.totalFeeUsd;
      const netPayoutAmount = feeSplit.netPayoutUsd;
      const creatorHostReward = feeSplit.hostRewardUsd;
      const platformFeeRetained = feeSplit.platformFeeUsd;

      if (creatorHostReward > 0 && hostRewardUser) {
        // Credit Active Host/Spot Beneficiary Treasury ledger with 3% host stewardship reward
        creditLedger(hostRewardUser, creatorHostReward);
        mv(POD(pod.id), MEMBER(hostRewardUser.id), creatorHostReward, 'HOST_REWARD', `Week ${pod.currentCycleWeek} host reward`, { podId: pod.id, userId: hostRewardUser.id, cycleWeek: pod.currentCycleWeek });
        hostRewardUser.treasury.totalPayoutsReceivedUsd = roundCents((hostRewardUser.treasury.totalPayoutsReceivedUsd || 0) + creatorHostReward);
        pod.creatorStewardshipEarningsUsd = (pod.creatorStewardshipEarningsUsd || 0) + creatorHostReward;
        if (pod.creatorPoolId) recordCreatorCommission(hostRewardUser.id, creatorHostReward);

        // Notify Beneficiary of Host Reward disbursement
        const rewardTitle = isTransferredFromCreator
          ? '🎉 3% Weekly Spot Stewardship Reward Disbursed'
          : '🎉 3% Host Stewardship Reward Disbursed';
        const rewardMsg = pod.creatorPoolId
            ? `You earned +$${creatorHostReward.toFixed(2)} (3% of the $${grossPayoutAmount.toFixed(2)} pot) hosting "${pod.name}" this week. Added to your MutualPool balance.`
            : isTransferredFromCreator
          ? `You earned +$${creatorHostReward.toFixed(2)} (3% of $${grossPayoutAmount.toFixed(2)} pool) for holding the final rotation stewardship spot in "${pod.name}" (Week ${pod.currentCycleWeek} payout)! Funds added to your MutualPool balance.`
          : `You earned +$${creatorHostReward.toFixed(2)} (3% of $${grossPayoutAmount.toFixed(2)} pool) for hosting "${pod.name}" Week ${pod.currentCycleWeek} payout! Funds added to your MutualPool balance.`;

        createNotification({
          userId: hostRewardUser.id,
          type: 'PAYOUT_RECEIVED',
          title: rewardTitle,
          message: rewardMsg,
          podId: pod.id,
        });

        addAuditLog(
          pod.id,
          hostRewardUser.id,
          hostRewardUser.displayName,
          'CREATOR_HOST_REWARD_DISBURSED',
          `🎉 Disbursed 3% Host Stewardship Reward ($${creatorHostReward.toFixed(2)}) to ${isTransferredFromCreator ? 'Spot Beneficiary (Transferred via Creator Swap)' : 'Pod Creator'} ${hostRewardUser.displayName} for Week ${pod.currentCycleWeek} payout. Remaining 7% ($${platformFeeRetained.toFixed(2)}) retained for Platform Treasury.`,
          { 
            recipientUserId: hostRewardUser.id,
            isTransferredFromCreator,
            creatorHostReward, 
            platformFeeRetained, 
            grossPayoutAmount, 
            totalPayoutFee,
            weekNumber: pod.currentCycleWeek 
          }
        );
      }

      // The payout is credited to the recipient's Treasury ledger ("earmarked").
      // Real money leaves only when the member withdraws (Stripe transfer), so
      // paying here AND transferring would pay twice.
      const stripeTransferId = newLedgerId('ledger_payout');
      creditLedger(recipientUser, netPayoutAmount);
      mv(POD(pod.id), MEMBER(recipientUser.id), netPayoutAmount, 'PAYOUT', `Week ${pod.currentCycleWeek} payout`, { podId: pod.id, userId: recipientUser.id, cycleWeek: pod.currentCycleWeek });
      mv(POD(pod.id), PLATFORM('revenue'), platformFeeRetained, 'PAYOUT_FEE', `Week ${pod.currentCycleWeek} payout fee`, { podId: pod.id, cycleWeek: pod.currentCycleWeek });
      recipientUser.treasury.totalPayoutsReceivedUsd = roundCents((recipientUser.treasury.totalPayoutsReceivedUsd || 0) + netPayoutAmount);

      if (pod.creatorPoolId && recipientUser && needsFirstPayoutHold(recipientUser, pod.id)) {
        addPayoutHold(recipientUser, pod, netPayoutAmount);
      }
      recipientMember.hasReceivedPayout = true;
      recipientMember.payoutCycleWeek = pod.currentCycleWeek;
      recipientMember.payoutClaimStatus = 'EARMARKED_IN_TREASURY';
      recipientMember.payoutStripeTransferId = stripeTransferId;
      recipientMember.payoutProcessedAt = new Date().toISOString();
      recipientMember.payoutNetAmountUsd = netPayoutAmount;
      recipientMember.payoutFee = feeSplit;

      // Reset weekly collected for next cycle
      pod.currentWeeklyCollected = 0;
    
    // Log audit entry with Option A details & 10% fee breakdown
    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'PAYOUT_EXECUTED',
      `Week ${pod.currentCycleWeek} payout credited to Treasury ledger (${stripeTransferId}) for ${recipientMember.displayName} (Rotation #${recipientMember.rotationIndex}). Gross Pool: $${grossPayoutAmount.toFixed(2)}. 10% payout fee deducted: -$${totalPayoutFee.toFixed(2)} (${creatorHostReward > 0 ? `3% / $${creatorHostReward.toFixed(2)} to Creator Host, 7% / $${platformFeeRetained.toFixed(2)} to Platform` : feeSplit.hostType === 'MUTUALPOOL' ? `MutualPool-hosted pod: 100% / $${totalPayoutFee.toFixed(2)} to MutualPool` : `100% / $${totalPayoutFee.toFixed(2)} to Platform System Escrow`}). Net amount paid to user: $${netPayoutAmount.toFixed(2)}. Funds earmarked in member's MutualPool account account.`,
      { 
        stripeTransferId, 
        recipientId: recipientMember.userId, 
        grossPayoutAmount,
        payoutFee: totalPayoutFee,
        creatorHostReward,
        platformFeeRetained,
        hostType: feeSplit.hostType,
        payoutFeeRate: feeSplit.totalFeeRate,
        hostRewardRate: feeSplit.hostRewardRate,
        platformFeeRate: feeSplit.platformFeeRate,
        stewardshipMode: pod.stewardshipMode || 'CREATOR_MANAGED',
        netPayoutAmount, 
        weekNumber: pod.currentCycleWeek,
        payoutClaimStatus: 'EARMARKED_IN_TREASURY'
      }
    );

    // Advance cycle week automatically - Option A ensures no rotation pauses
    if (pod.currentCycleWeek >= pod.totalCycles) {
      pod.status = 'COMPLETED';
      releaseContingencyBuffer(pod);
      // Grant completed pod credit to members
      pod.members.forEach(m => {
        const u = users.find(usr => usr.id === m.userId);
        if (u) u.completedPodsCount += 1;
      });
      onPodCompleted(pod);
    } else {
      pod.currentCycleWeek += 1;
    }

    savePodsToDisk();
    saveUsersToDisk();

    res.json({
      success: true,
      stripeTransferId,
      grossPayoutAmount,
      payoutFee: totalPayoutFee,
      creatorHostReward,
      platformFeeRetained,
      hostType: feeSplit.hostType,
      platformFeeRate: feeSplit.platformFeeRate,
      creatorStewardshipEarningsUsd: pod.creatorStewardshipEarningsUsd || 0,
      payoutAmount: netPayoutAmount,
      recipientName: recipientMember.displayName,
      payoutClaimStatus: 'EARMARKED_IN_TREASURY',
      nextCycleWeek: pod.currentCycleWeek,
      podStatus: pod.status,
    });
  } catch (cycleErr: any) {
    console.error('[/api/pods/:id/cycle/process] error:', cycleErr);
    res.status(500).json({ error: 'CYCLE_PROCESSING_FAILED', message: cycleErr?.message || 'Failed to process cycle payout' });
  } finally {
    activeCycleLocks.delete(podId);
  }
  });

  // 10b. Withdraw Treasury ledger balance to the member's bank via their Stripe
  // Connect account (Stripe pays out to the bank collected during onboarding).
  const activeWithdrawals = new Set<string>();
  app.post('/api/treasury/payouts/withdraw', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { podId } = req.body || {};
    const targetUser = users.find(u => u.id === user.id) || user;
    if (targetUser.riskHold) return riskHoldResponse(res, targetUser);
    const balance = Number(targetUser.treasury?.balanceUsd) || 0;
    // Creator pools: a first payout on hold, and creator earnings before a W-9
    // is on file, stay in the balance but can't be withdrawn yet.
    const onHoldUsd = withdrawalHoldUsd(targetUser);
    const withdrawable = roundCents(Math.max(0, balance - onHoldUsd));
    const withdrawAmount = req.body?.amount === undefined ? withdrawable : parseMoneyAmount(req.body.amount);
    if (onHoldUsd > 0 && (withdrawAmount === null || withdrawAmount > withdrawable || withdrawable <= 0)) {
      return res.status(403).json({
        error: 'FUNDS_ON_HOLD',
        message: withdrawalHoldMessage(targetUser, withdrawable),
        withdrawableUsd: withdrawable,
        onHoldUsd,
      });
    }
    if (withdrawAmount === null || withdrawAmount <= 0) {
      return res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter a valid withdrawal amount.' });
    }
    const bankProblem = creatorPoolWithdrawalBankProblem(targetUser);
    if (bankProblem) return res.status(403).json(bankProblem);

    const columnWithdrawal = custodyMode() === 'column' && !DEMO_MODE;
    const accountId = columnWithdrawal ? `column_cp_${targetUser.custody?.counterpartyId || ''}` : (targetUser.treasury?.stripeAccountId || '');
    const payoutsReady = columnWithdrawal
      ? targetUser.kycStatus === 'VERIFIED' && Boolean(targetUser.custody?.bankAccountId && targetUser.custody?.counterpartyId)
      : targetUser.kycStatus === 'VERIFIED' && targetUser.treasury?.status === 'ACTIVE' && accountId.startsWith('acct_');
    if (!payoutsReady) {
      return res.status(400).json({
        error: 'PAYOUT_ACCOUNT_REQUIRED',
        message: columnWithdrawal ? 'Open your MutualPool bank account and link an external bank before withdrawing.' : 'Finish Stripe onboarding (identity + bank account) before withdrawing.',
      });
    }

    if (activeWithdrawals.has(targetUser.id)) {
      return res.status(409).json({ error: 'WITHDRAWAL_IN_PROGRESS', message: 'A withdrawal is already being processed.' });
    }
    activeWithdrawals.add(targetUser.id);
    try {
      if (withdrawals.some(w => w.userId === targetUser.id && w.status === 'NEEDS_REVIEW')) {
        return res.status(409).json({ error: 'WITHDRAWAL_UNDER_REVIEW', message: 'A previous withdrawal is being verified. Please contact support before withdrawing again.' });
      }
      // Debit first so concurrent requests can't spend the same balance.
      if (!debitLedger(targetUser, withdrawAmount)) {
        return insufficientFunds(res, withdrawAmount, targetUser);
      }
      const nowIso = new Date().toISOString();
      const withdrawal: WithdrawalRecord = {
        id: newLedgerId('wd'),
        userId: targetUser.id,
        amountUsd: withdrawAmount,
        destinationAccountId: accountId,
        status: 'PENDING',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      withdrawals.unshift(withdrawal);

      // The debit and the pending record must be durable before money leaves.
      if (!(await persistNow())) {
        creditLedger(targetUser, withdrawAmount);
        withdrawals = withdrawals.filter(w => w.id !== withdrawal.id);
        return res.status(503).json({ error: 'WITHDRAWAL_UNAVAILABLE', message: 'Withdrawals are temporarily unavailable. Your balance has not changed.' });
      }

      let withdrawTransferId: string;
      try {
        if (DEMO_MODE) {
          withdrawTransferId = `tr_demo_${withdrawal.id}`;
          mv(MEMBER(targetUser.id), { kind: 'external', label: 'demo bank' }, withdrawAmount, 'WITHDRAWAL', 'Demo withdrawal', { userId: targetUser.id, withdrawalId: withdrawal.id });
        } else if (columnWithdrawal) {
          // ACH credit from the member's Column account to their linked bank.
          const movement = await withdrawToBank(targetUser, withdrawAmount, withdrawal.id);
          withdrawTransferId = movement.columnTransferId || movement.id;
        } else {
          const transfer = await transferToConnectedAccount({
            destinationAccountId: accountId,
            amountUsd: withdrawAmount,
            idempotencyKey: withdrawal.id,
            description: 'MutualPool member withdrawal',
            metadata: { userId: targetUser.id, withdrawalId: withdrawal.id },
          });
          withdrawTransferId = transfer.id;
        }
      } catch (stripeErr: any) {
        withdrawal.updatedAt = new Date().toISOString();
        withdrawal.error = String(stripeErr?.message || stripeErr).slice(0, 500);
        // Stripe definitively refused the request: nothing was transferred, so refund the ledger.
        const definitelyRejected = ['StripeInvalidRequestError', 'StripeCardError', 'StripePermissionError', 'StripeAuthenticationError'].includes(stripeErr?.type)
          || (typeof stripeErr?.statusCode === 'number' && stripeErr.statusCode >= 400 && stripeErr.statusCode < 500 && stripeErr.statusCode !== 408 && stripeErr.statusCode !== 429)
          || (stripeErr?.name === 'ColumnError' && typeof stripeErr?.status === 'number' && stripeErr.status >= 400 && stripeErr.status < 500 && stripeErr.status !== 408 && stripeErr.status !== 429)
          || /^(MEMBER_ACCOUNT_|EXTERNAL_BANK_MISSING)/.test(String(stripeErr?.message || ''));
        if (definitelyRejected) {
          withdrawal.status = 'FAILED';
          creditLedger(targetUser, withdrawAmount);
          saveUsersToDisk();
          console.error('[Withdrawal] Stripe rejected transfer; ledger debit rolled back:', withdrawal.error);
          return res.status(502).json({ error: 'WITHDRAWAL_FAILED', message: 'The transfer could not be completed. Your balance has not changed.' });
        }
        // Ambiguous (timeout, outage): the transfer may have gone through. Keep the
        // debit and flag for reconciliation against Stripe using the idempotency key.
        withdrawal.status = 'NEEDS_REVIEW';
        saveUsersToDisk();
        reportIncident('error', 'withdrawal_needs_review', `Withdrawal ${withdrawal.id} ($${withdrawAmount.toFixed(2)}) for ${targetUser.displayName} got an ambiguous Stripe error: ${withdrawal.error}`, { withdrawalId: withdrawal.id, userId: targetUser.id });
        return res.status(502).json({ error: 'WITHDRAWAL_PENDING_REVIEW', message: 'We could not confirm the transfer with Stripe. Your withdrawal is being verified and your balance will be corrected if it did not go through.' });
      }

      withdrawal.status = 'COMPLETED';
      withdrawal.stripeTransferId = withdrawTransferId;
      withdrawal.updatedAt = new Date().toISOString();

      if (podId) {
        const member = pods.find(p => p.id === podId)?.members.find(m => m.userId === targetUser.id);
        if (member) member.payoutClaimStatus = 'DISBURSED_TO_BANK';
      } else {
        pods.forEach(p => p.members.forEach(m => {
          if (m.userId === targetUser.id && m.payoutClaimStatus === 'EARMARKED_IN_TREASURY') {
            m.payoutClaimStatus = 'DISBURSED_TO_BANK';
          }
        }));
      }

      savePodsToDisk();
      saveUsersToDisk();

      addAuditLog(
        podId,
        targetUser.id,
        targetUser.displayName,
        'PAYOUT_EXECUTED',
        `Withdrew $${withdrawAmount.toFixed(2)} from Treasury ledger to connected Stripe account (transfer ${withdrawTransferId}).`,
        { withdrawTransferId, withdrawAmount }
      );

      res.json({
        success: true,
        withdrawTransferId,
        amountWithdrawn: withdrawAmount,
        remainingBalance: targetUser.treasury.balanceUsd,
        user: targetUser,
      });
    } finally {
      activeWithdrawals.delete(targetUser.id);
    }
  });

  // =========================================================================
  // 10c. Synchronized Platform Settlement Heartbeat (Thursdays 12AM Deposits / Fridays 12AM Payouts)
  // =========================================================================
  let lastThursdaySweepDate = '';
  let lastFridaySweepDate = '';
  let lastThursdaySweepResult: SweepExecutionResult | null = null;
  let lastFridaySweepResult: SweepExecutionResult | null = null;

  async function executeThursdayDepositSweep(): Promise<SweepExecutionResult> {
    const executedAt = new Date().toISOString();
    const details: string[] = [];
    let activePodsEvaluated = 0;
    let totalTransactionsCount = 0;
    let totalVolumeUsd = 0;
    let failedCount = 0;

    // Bank-payments pods run through src/server/bankPods.ts instead.
    let activePods = pods.filter(p => p && p.status === 'ACTIVE' && !isOffLedgerPod(p));

    // DEMO_MODE only: auto-activate a pod so the sweep can be exercised locally.
    if (DEMO_MODE && activePods.length === 0) {
      const candidatePod = pods.find(p => p && !isOffLedgerPod(p) && (p.status === 'FORMING' || p.status === 'LOCKED') && Array.isArray(p.members) && p.members.length >= 2) ||
                           pods.find(p => p && !isOffLedgerPod(p) && (p.status === 'FORMING' || p.status === 'LOCKED') && Array.isArray(p.members) && p.members.length >= 1);
      if (candidatePod) {
        candidatePod.status = 'ACTIVE';
        candidatePod.currentCycleWeek = 1;
        candidatePod.currentWeeklyCollected = 0;
        candidatePod.activatedAt = new Date().toISOString();
        // Clear previous simulation deposits for this candidate pod so fresh sweeps can be tested repeatedly
        deposits = deposits.filter(d => !d || d.podId !== candidatePod.id);
        if (Array.isArray(candidatePod.members)) {
          candidatePod.members.forEach((m, idx) => {
            m.rotationIndex = idx;
            m.hasReceivedPayout = false;
            m.payoutCycleWeek = undefined;
            m.payoutClaimStatus = undefined;
          });
        }
        activePods = [candidatePod];
        details.push(`[${candidatePod.name}] Auto-activated for cycle rotation (Week 1) for sweep simulation.`);
      }
    }

    activePodsEvaluated = activePods.length;

    if (activePodsEvaluated === 0) {
      details.push('Notice: There are currently no pods available in rotation. Create a pod to simulate weekly member deposit sweeps.');
      return {
        sweepType: 'THURSDAY_DEPOSITS',
        executedAt,
        success: true,
        activePodsEvaluated: 0,
        totalTransactionsCount: 0,
        totalVolumeUsd: 0,
        failedCount: 0,
        details,
      };
    }

    for (const pod of activePods) {
      if (!pod || !Array.isArray(pod.members) || pod.members.length === 0) continue;
      const cycleWeek = pod.currentCycleWeek || 1;
      const baseDepositAmount = pod.depositTier || 20;
      const platformFee = Math.round(baseDepositAmount * FEES.depositFeeRate * 100) / 100;
      const totalChargedAmount = baseDepositAmount + platformFee;

      for (const member of pod.members) {
        if (!member || !member.userId) continue;

        // Check if member already deposited for this pod's current cycle week
        const alreadyDeposited = (deposits || []).some(d =>
          d &&
          d.podId === pod.id &&
          d.userId === member.userId &&
          d.cycleId === `cyc_w${cycleWeek}` &&
          d.status === 'COMPLETE'
        );

        if (alreadyDeposited) {
          continue;
        }

        const targetUser = users.find(u => u && u.id === member.userId);
        if (DEMO_MODE && targetUser && targetUser.demoAutoFund !== false) {
          if (!targetUser.treasury) {
            targetUser.treasury = createUserRecord(targetUser.id, targetUser.email, targetUser.displayName).treasury;
          }
          if ((targetUser.treasury.balanceUsd || 0) < totalChargedAmount) {
            // DEMO_MODE only: replenish test balances so sweeps simulate smoothly
            targetUser.treasury.balanceUsd = Math.max(100, (targetUser.treasury.balanceUsd || 0) + totalChargedAmount * 2);
          }
        }
        const userBalance = targetUser?.treasury?.balanceUsd || 0;

        if (targetUser && debitLedger(targetUser, totalChargedAmount)) {
          const stripePaymentId = newLedgerId('ledger_auto_thu');
          const newDeposit: Deposit = {
            id: `dep_thu_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
            membershipId: member.id || `mem_${Date.now()}`,
            podId: pod.id,
            cycleId: `cyc_w${cycleWeek}`,
            userId: member.userId,
            userName: member.displayName || targetUser?.displayName || 'Member',
            amount: baseDepositAmount,
            stripePaymentId,
            status: 'COMPLETE',
            createdAt: new Date().toISOString(),
            scheduledSweepType: 'THURSDAY_AUTOMATED',
          };

          deposits.unshift(newDeposit);
          pod.currentWeeklyCollected = (pod.currentWeeklyCollected || 0) + baseDepositAmount;
          totalTransactionsCount += 1;
          mv(MEMBER(member.userId), POD(pod.id), baseDepositAmount, 'DEPOSIT', `Week ${cycleWeek} deposit (Thursday sweep)`, { podId: pod.id, userId: member.userId, cycleWeek, depositId: newDeposit.id });
          contributeFeeToBuffer(pod, member.userId, platformFee, cycleWeek, newDeposit.id);
          totalVolumeUsd += baseDepositAmount;

          try {
            createNotification({
              userId: member.userId,
              type: 'DEPOSIT_CONFIRMED',
              title: '🗓️ Thursday Automated Deposit Debited',
              message: `Your weekly contribution of $${baseDepositAmount.toFixed(2)} was successfully auto-debited for "${pod.name}" (Week ${cycleWeek}). Funds secured in Treasury escrow for Friday payout settlement.`,
              podId: pod.id,
            });
          } catch (notifErr) {
            console.warn('[Sweep Notification Warning]', notifErr);
          }

          try {
            addAuditLog(
              pod.id,
              member.userId,
              member.displayName || targetUser?.displayName || 'Member',
              'THURSDAY_AUTOMATED_DEPOSIT_SWEEP',
              `Thursday 12:00 AM Automated Sweep: Auto-debited $${baseDepositAmount.toFixed(2)} ($${platformFee.toFixed(2)} fee, $${totalChargedAmount.toFixed(2)} total) from ${member.displayName || member.userId} for Week ${cycleWeek}. Stripe Ref: ${stripePaymentId}.`,
              { baseDepositAmount, platformFee, totalChargedAmount, cycleWeek, scheduledSweep: 'THURSDAY_12AM' }
            );
          } catch (auditErr) {
            console.warn('[Sweep AuditLog Warning]', auditErr);
          }

          details.push(`[${pod.name}] Auto-debited $${baseDepositAmount} from ${member.displayName || member.userId} (Week ${cycleWeek})`);
        } else {
          failedCount += 1;
          let bufferDrawn = false;
          if (findOpenDefault(pod.id, member.userId, cycleWeek)) {
            // Already recorded for this week (sweep re-run): don't bridge or report twice.
            details.push(`[${pod.name}] ${member.displayName || member.userId} still owes this week's deposit (default already recorded).`);
            continue;
          }
          // The pod's contingency buffer (welcome match + 5% of every deposit)
          // covers as much of the missed deposit as it can.
          const bridgedUsd = roundCents(Math.min(Number(pod.contingencyBufferUsd) || 0, baseDepositAmount));
          if (bridgedUsd > 0) {
            pod.contingencyBufferUsd = roundCents((pod.contingencyBufferUsd || 0) - bridgedUsd);
            pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + bridgedUsd);
            bufferDrawn = true;

            try {
              addAuditLog(
                pod.id,
                'SYSTEM',
                'MutualPool Contingency Engine',
                'CONTINGENCY_BUFFER_BRIDGED_DEPOSIT',
                `🛡️ Contingency buffer bridged $${bridgedUsd.toFixed(2)} of the $${baseDepositAmount.toFixed(2)} deposit for ${member.displayName || member.userId} during the Thursday sweep so the Friday payout holds. Remaining buffer: $${pod.contingencyBufferUsd.toFixed(2)}.`,
                { bridgedUserId: member.userId, amount: bridgedUsd, depositUsd: baseDepositAmount, cycleWeek }
              );
            } catch (auditErr) {
              console.warn('[Sweep AuditLog Warning]', auditErr);
            }
          }

          member.delinquencyStatus = member.delinquencyStatus === 'DELINQUENT' ? 'DELINQUENT' : 'GRACE_PERIOD';
          try {
            recordDepositDefault({
              pod,
              member,
              trigger: 'THURSDAY_SWEEP',
              bufferCoveredUsd: bridgedUsd,
              potShortfallUsd: roundCents(baseDepositAmount - bridgedUsd),
            });
          } catch (defaultErr) {
            console.warn('[Sweep Default Record Warning]', defaultErr);
          }

          try {
            createNotification({
              userId: member.userId,
              type: 'PAYMENT_FAILED',
              title: '⚠️ Thursday Deposit Attention Required',
              message: `Thursday auto-debit for "${pod.name}" had insufficient balance ($${userBalance.toFixed(2)}). Add funds and make the deposit within 24 hours, or you will be removed from the pod, your account restricted, and the amount collected from your bank. The other members have been told.`,
              podId: pod.id,
            });
          } catch (notifErr) {
            console.warn('[Sweep Notification Warning]', notifErr);
          }

          details.push(`[${pod.name}] Incomplete debit for ${member.displayName || member.userId}: Balance $${userBalance} < $${totalChargedAmount}${bufferDrawn ? ' (Contingency buffer bridged)' : ''}`);
        }
      }

      // Creator pools: the buffer covers the empty slots of members removed
      // after being paid; anything it can't cover opens the pause vote.
      if (pod.creatorPoolId) bridgeCreatorPodVacancies(pod, cycleWeek, baseDepositAmount, details);

      // COVER outcome of a pause vote: the members not in default split what is missing.
      if (pod.coverShareActive) applyCoverShare(pod, cycleWeek, details);

      // Money recovered from earlier defaults (ACH debits, later balance) that
      // nobody had fronted bridges one deposit per week for the slot that was lost.
      for (const d of depositDefaults.filter(x => x.podId === pod.id && x.memberRemoved && (x.reserveUsd || 0) > 0 && x.lastBridgedCycleWeek !== cycleWeek)) {
        const bridged = roundCents(Math.min(d.reserveUsd, baseDepositAmount));
        if (bridged <= 0) continue;
        d.lastBridgedCycleWeek = cycleWeek; // one bridge per week, even if the sweep re-runs
        d.reserveUsd = roundCents(d.reserveUsd - bridged);
        d.updatedAt = new Date().toISOString();
        pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + bridged);
        mv(PLATFORM('operating'), POD(pod.id), bridged, 'RESERVE_BRIDGE', `Week ${cycleWeek} bridged from recovered default funds`, { podId: pod.id, cycleWeek, defaultId: d.id });
        totalVolumeUsd += bridged;
        try {
          addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'DEFAULT_RESERVE_BRIDGED_DEPOSIT',
            `Thursday sweep: $${bridged.toFixed(2)} recovered from ${d.userName}'s default bridged the vacated slot's Week ${cycleWeek} deposit. Reserve left: $${d.reserveUsd.toFixed(2)}.`,
            { defaultId: d.id, bridgedUsd: bridged, cycleWeek, reserveLeftUsd: d.reserveUsd });
        } catch (auditErr) {
          console.warn('[Sweep AuditLog Warning]', auditErr);
        }
        details.push(`[${pod.name}] Bridged $${bridged.toFixed(2)} from recovered default funds (${d.userName})`);
      }
    }

    savePodsToDisk();
    saveUsersToDisk();
    const persisted = await persistNow();
    if (!persisted) reportIncident('critical', 'sweep_persist_failed', 'Thursday deposit sweep ran but its results could not be saved', { executedAt });

    return {
      sweepType: 'THURSDAY_DEPOSITS',
      executedAt,
      success: persisted,
      activePodsEvaluated,
      totalTransactionsCount,
      totalVolumeUsd,
      failedCount,
      details,
    };
  }

  async function executeFridayPayoutSweep(): Promise<SweepExecutionResult> {
    const executedAt = new Date().toISOString();
    const details: string[] = [];
    let activePodsEvaluated = 0;
    let totalTransactionsCount = 0;
    let totalVolumeUsd = 0;
    let failedCount = 0;

    // Bank-payments pods run through src/server/bankPods.ts instead.
    let activePods = pods.filter(p => p && p.status === 'ACTIVE' && !isOffLedgerPod(p));

    // DEMO_MODE only: auto-activate a funded pod so the sweep can be exercised locally.
    if (DEMO_MODE && activePods.length === 0) {
      const candidatePod = pods.find(p => p && !isOffLedgerPod(p) && (p.status === 'FORMING' || p.status === 'LOCKED') && Array.isArray(p.members) && p.members.length >= 2) ||
                           pods.find(p => p && !isOffLedgerPod(p) && (p.status === 'FORMING' || p.status === 'LOCKED') && Array.isArray(p.members) && p.members.length >= 1);
      if (candidatePod) {
        candidatePod.status = 'ACTIVE';
        candidatePod.currentCycleWeek = 1;
        const tier = candidatePod.depositTier || 20;
        candidatePod.currentWeeklyCollected = tier * (candidatePod.members?.length || 2);
        if (Array.isArray(candidatePod.members)) {
          candidatePod.members.forEach((m, idx) => {
            m.rotationIndex = idx;
            m.hasReceivedPayout = false;
            m.payoutCycleWeek = undefined;
            m.payoutClaimStatus = undefined;
          });
        }
        activePods = [candidatePod];
        details.push(`[${candidatePod.name}] Auto-activated for cycle rotation with funded pot for Friday payout simulation.`);
      }
    }

    activePodsEvaluated = activePods.length;

    if (activePodsEvaluated === 0) {
      details.push('Notice: There are currently no pods available in rotation. Create a pod to simulate weekly member payout disbursements.');
      return {
        sweepType: 'FRIDAY_PAYOUTS',
        executedAt,
        success: true,
        activePodsEvaluated: 0,
        totalTransactionsCount: 0,
        totalVolumeUsd: 0,
        failedCount: 0,
        details,
      };
    }

    for (const pod of activePods) {
      if (!pod || !Array.isArray(pod.members) || pod.members.length === 0) continue;
      // An empty creator-pool slot whose week has come is removed first, so
      // the member behind it is paid instead.
      if (pod.creatorPoolId) releaseDueHeldSlots(pod);
      const cycleWeek = pod.currentCycleWeek || 1;
      const targetIndex = cycleWeek - 1;
      const recipientMember = pod.members.find(m => m && m.rotationIndex === targetIndex);

      if (!recipientMember) {
        failedCount += 1;
        details.push(`[${pod.name}] No member assigned for rotation index ${targetIndex}.`);
        continue;
      }

      if (recipientMember.hasReceivedPayout && recipientMember.payoutCycleWeek === cycleWeek) {
        details.push(`[${pod.name}] Recipient ${recipientMember.displayName || recipientMember.userId} already received Week ${cycleWeek} payout.`);
        continue;
      }

      const recipientUser = users.find(u => u && u.id === recipientMember.userId);
      // Only pay out what was actually collected this cycle.
      const grossPayoutAmount = roundCents(Number(pod.currentWeeklyCollected) || 0);
      if (!recipientUser || grossPayoutAmount <= 0) {
        failedCount += 1;
        details.push(`[${pod.name}] Skipped Week ${cycleWeek} payout: ${!recipientUser ? 'recipient account not found' : 'no deposits collected'}.`);
        continue;
      }
      const isAutonomousAI = pod.stewardshipMode === 'AUTONOMOUS_AI';
      // 3% host reward: whoever holds the final rotation slot (normally the creator).
      // Creator pools: the 3% goes to the creator hosting the pool, while their
      // creator account is in good standing; otherwise MutualPool keeps it.
      const activeRewardRecipientUserId = pod.creatorPoolId ? (pod.creatorId || '') : (getFinalSlotMember(pod)?.userId || pod.createdBy);
      const hostRewardUser = users.find(u => u && u.id === activeRewardRecipientUserId);
      const isBeneficiaryActiveInPod = pod.creatorPoolId
        ? creatorEarnsCommission(creatorProfileOf(activeRewardRecipientUserId), Boolean(hostRewardUser))
        : pod.members.some(m => m && m.userId === activeRewardRecipientUserId) && isHostRewardEligible(pod);
      const isTransferredFromCreator = !pod.creatorPoolId && activeRewardRecipientUserId !== pod.createdBy;

      // Same split as the manual payout: 3% host + 7% MutualPool in member-hosted
      // pods, the whole 10% to MutualPool in MutualPool-hosted pods.
      const feeSplit = payoutFeeSplit({
        grossUsd: grossPayoutAmount,
        hostType: hostTypeOf(pod),
        hostRewardApplies: Boolean(!isAutonomousAI && hostRewardUser && isBeneficiaryActiveInPod),
      });
      const totalPayoutFee = feeSplit.totalFeeUsd;
      const netPayoutAmount = feeSplit.netPayoutUsd;
      const creatorHostReward = feeSplit.hostRewardUsd;
      const platformFeeRetained = feeSplit.platformFeeUsd;

      if (creatorHostReward > 0 && hostRewardUser) {

        if (!hostRewardUser.treasury) {
          hostRewardUser.treasury = {
            stripeAccountId: '',
            stripeFinAccountId: '',
            balanceUsd: 0,
            pendingInboundUsd: 0,
            totalPayoutsReceivedUsd: 0,
            fdicPassThroughEligible: true,
            status: 'ACTIVE',
          };
        }
        hostRewardUser.treasury.balanceUsd = (hostRewardUser.treasury.balanceUsd || 0) + creatorHostReward;
        mv(POD(pod.id), MEMBER(hostRewardUser.id), creatorHostReward, 'HOST_REWARD', `Week ${cycleWeek} host reward`, { podId: pod.id, userId: hostRewardUser.id, cycleWeek });
        hostRewardUser.treasury.totalPayoutsReceivedUsd = (hostRewardUser.treasury.totalPayoutsReceivedUsd || 0) + creatorHostReward;
        pod.creatorStewardshipEarningsUsd = (pod.creatorStewardshipEarningsUsd || 0) + creatorHostReward;
        if (pod.creatorPoolId) recordCreatorCommission(hostRewardUser.id, creatorHostReward);

        try {
          const rewardTitle = isTransferredFromCreator
            ? '🎉 Friday 3% Spot Stewardship Reward Disbursed'
            : '🎉 Friday 3% Host Stewardship Reward Disbursed';
          const rewardMsg = pod.creatorPoolId
            ? `You earned +$${creatorHostReward.toFixed(2)} (3% of the $${grossPayoutAmount.toFixed(2)} pot) hosting "${pod.name}" this week. Added to your MutualPool balance.`
            : isTransferredFromCreator
            ? `You earned +$${creatorHostReward.toFixed(2)} (3% of $${grossPayoutAmount.toFixed(2)} pool) for holding the final rotation stewardship spot in "${pod.name}" Week ${cycleWeek} Friday payout! Funds added to your MutualPool balance.`
            : `You earned +$${creatorHostReward.toFixed(2)} (3% of $${grossPayoutAmount.toFixed(2)} pool) for hosting "${pod.name}" Week ${cycleWeek} Friday payout! Funds added to your MutualPool balance.`;

          createNotification({
            userId: hostRewardUser.id,
            type: 'PAYOUT_RECEIVED',
            title: rewardTitle,
            message: rewardMsg,
            podId: pod.id,
          });
        } catch (notifErr) {
          console.warn('[Sweep Notification Warning]', notifErr);
        }
      }

      const stripeTransferId = newLedgerId('ledger_payout_fri');

      if (recipientUser) {
        if (!recipientUser.treasury) {
          recipientUser.treasury = {
            stripeAccountId: '',
            stripeFinAccountId: '',
            balanceUsd: 0,
            pendingInboundUsd: 0,
            totalPayoutsReceivedUsd: 0,
            fdicPassThroughEligible: true,
            status: 'ACTIVE',
          };
        }
        recipientUser.treasury.balanceUsd = (recipientUser.treasury.balanceUsd || 0) + netPayoutAmount;
        mv(POD(pod.id), MEMBER(recipientUser.id), netPayoutAmount, 'PAYOUT', `Week ${cycleWeek} payout`, { podId: pod.id, userId: recipientUser.id, cycleWeek });
        mv(POD(pod.id), PLATFORM('revenue'), platformFeeRetained, 'PAYOUT_FEE', `Week ${cycleWeek} payout fee`, { podId: pod.id, cycleWeek });
        recipientUser.treasury.totalPayoutsReceivedUsd = (recipientUser.treasury.totalPayoutsReceivedUsd || 0) + netPayoutAmount;
      }

      if (pod.creatorPoolId && recipientUser && needsFirstPayoutHold(recipientUser, pod.id)) {
        addPayoutHold(recipientUser, pod, netPayoutAmount);
      }
      recipientMember.hasReceivedPayout = true;
      recipientMember.payoutCycleWeek = cycleWeek;
      recipientMember.payoutClaimStatus = 'EARMARKED_IN_TREASURY';
      recipientMember.payoutStripeTransferId = stripeTransferId;
      recipientMember.payoutProcessedAt = new Date().toISOString();
      recipientMember.payoutNetAmountUsd = netPayoutAmount;
      recipientMember.payoutFee = feeSplit;

      pod.currentWeeklyCollected = 0;

      try {
        createNotification({
          userId: recipientMember.userId,
          type: 'PAYOUT_READY',
          title: '🎉 Friday Automated Payout Disbursed!',
          message: `Your rotating lump-sum savings payout of $${netPayoutAmount.toFixed(2)} net ($${grossPayoutAmount.toFixed(2)} gross pool - 10% platform fee) for "${pod.name}" has been credited to your MutualPool account!`,
          podId: pod.id,
        });
      } catch (notifErr) {
        console.warn('[Sweep Notification Warning]', notifErr);
      }

      try {
        addAuditLog(
          pod.id,
          recipientMember.userId,
          recipientMember.displayName || 'Member',
          'FRIDAY_AUTOMATED_PAYOUT_SWEEP',
          `Friday 12:00 AM Automated Payout Sweep: Disbursed $${netPayoutAmount.toFixed(2)} net ($${grossPayoutAmount.toFixed(2)} gross pool, -$${totalPayoutFee.toFixed(2)} 10% fee) to ${recipientMember.displayName || recipientMember.userId} (Rotation #${recipientMember.rotationIndex + 1}) to their MutualPool account. Transfer Ref: ${stripeTransferId}.`,
          {
            stripeTransferId,
            recipientId: recipientMember.userId,
            grossPayoutAmount,
            payoutFee: totalPayoutFee,
            creatorHostReward,
            platformFeeRetained,
            hostType: feeSplit.hostType,
            payoutFeeRate: feeSplit.totalFeeRate,
            hostRewardRate: feeSplit.hostRewardRate,
            platformFeeRate: feeSplit.platformFeeRate,
            netPayoutAmount,
            weekNumber: cycleWeek,
            scheduledSweep: 'FRIDAY_12AM',
            payoutClaimStatus: 'EARMARKED_IN_TREASURY',
          }
        );
      } catch (auditErr) {
        console.warn('[Sweep AuditLog Warning]', auditErr);
      }

      const totalCycles = pod.totalCycles || (pod.members ? pod.members.length : 1);
      if (cycleWeek >= totalCycles) {
        pod.status = 'COMPLETED';
        releaseContingencyBuffer(pod);
        pod.members.forEach(m => {
          if (!m || !m.userId) return;
          const u = users.find(usr => usr && usr.id === m.userId);
          if (u) u.completedPodsCount = (u.completedPodsCount || 0) + 1;
        });
        onPodCompleted(pod);
        details.push(`[${pod.name}] Final Week ${cycleWeek} payout complete. Pod marked COMPLETED!`);
      } else {
        pod.currentCycleWeek = cycleWeek + 1;
        details.push(`[${pod.name}] Disbursed $${netPayoutAmount.toFixed(2)} to ${recipientMember.displayName || recipientMember.userId}. Advanced to Week ${pod.currentCycleWeek}.`);
      }

      totalTransactionsCount += 1;
      totalVolumeUsd += netPayoutAmount;
    }

    savePodsToDisk();
    saveUsersToDisk();
    const persisted = await persistNow();
    if (!persisted) reportIncident('critical', 'sweep_persist_failed', 'Friday payout sweep ran but its results could not be saved', { executedAt });

    return {
      sweepType: 'FRIDAY_PAYOUTS',
      executedAt,
      success: persisted,
      activePodsEvaluated,
      totalTransactionsCount,
      totalVolumeUsd,
      failedCount,
      details,
    };
  }

  // One sweep at a time; records each run by settlement week so a restart or
  // an external trigger never runs the same week twice (src/server/sweepSchedule.ts).
  let sweepInProgress = false;
  async function runSweep(type: SweepType, trigger: SweepRun['trigger']): Promise<SweepExecutionResult> {
    if (sweepInProgress) {
      throw Object.assign(new Error('A sweep is already running.'), { code: 'SWEEP_IN_PROGRESS' });
    }
    sweepInProgress = true;
    const weekKey = weekKeyFor(new Date());
    const id = sweepRunId(type, weekKey);
    let run = sweepRuns.find(r => r.id === id);
    if (!run) {
      run = { id, type, weekKey, startedAt: new Date().toISOString(), trigger };
      sweepRuns.unshift(run);
      if (sweepRuns.length > 200) sweepRuns.length = 200;
    } else {
      run.startedAt = new Date().toISOString();
      run.trigger = trigger;
      run.completedAt = undefined;
    }
    try {
      const result = type === 'THURSDAY_DEPOSITS' ? await executeThursdayDepositSweep() : await executeFridayPayoutSweep();
      // Bank-payments pods: Thursday starts the bank debits, Friday closes the week.
      if (railEnabled() && pods.some(p => p && p.status === 'ACTIVE' && isBankPod(p))) {
        const dw = type === 'THURSDAY_DEPOSITS' ? await startWeekContributions(pods) : await finishWeek(pods);
        result.activePodsEvaluated += dw.podsEvaluated;
        result.totalTransactionsCount += dw.transfers;
        result.totalVolumeUsd += dw.volumeUsd;
        result.failedCount += dw.failed;
        result.details.push(...dw.details.map(line => `[Bank payments] ${line}`));
      }
      if (type === 'THURSDAY_DEPOSITS') lastThursdaySweepResult = result; else lastFridaySweepResult = result;
      run.completedAt = new Date().toISOString();
      run.success = result.success;
      run.summary = { transactions: result.totalTransactionsCount, volumeUsd: roundCents(result.totalVolumeUsd), failed: result.failedCount };
      if (!result.success) reportIncident('critical', 'sweep_failed', `${type} (${weekKey}) did not complete cleanly`, { trigger });
      else if (result.failedCount > 0) reportIncident('warning', 'sweep_missed_deposits', `${type} (${weekKey}): ${result.failedCount} member(s) could not be debited`, { trigger });
      requestFlush();
      return result;
    } catch (err: any) {
      run.completedAt = new Date().toISOString();
      run.success = false;
      reportIncident('critical', 'sweep_crashed', `${type} (${weekKey}) threw: ${err?.message || err}`, { trigger });
      requestFlush();
      throw err;
    } finally {
      sweepInProgress = false;
    }
  }

  // Automatic scheduling with catch-up. Only where runs are recorded durably
  // (production / persistence on); in plain development the sweeps are manual.
  async function runDueSweeps(): Promise<void> {
    if (sweepInProgress) return;
    for (const due of dueSweeps(new Date(), sweepRuns)) {
      // Friday only after this week's Thursday has actually completed.
      if (due.type === 'FRIDAY_PAYOUTS' && !sweepRuns.some(r => r.type === 'THURSDAY_DEPOSITS' && r.weekKey === due.weekKey && r.completedAt && r.success !== false)) return;
      console.log(`[Scheduled Sweeps] Running ${due.type} for week ${due.weekKey}`);
      try {
        await runSweep(due.type, 'SCHEDULER');
      } catch (err) {
        console.error('[Scheduled Sweeps] error:', err);
        return;
      }
    }
  }
  function startSweepScheduler(): void {
    if (!(IS_PRODUCTION || isPersistenceEnabled())) return;
    // Give storage hydration a moment, then check every minute.
    setTimeout(() => { runDueSweeps().catch(err => console.error('[Scheduled Sweeps] startup error:', err)); }, 15_000).unref();
    const sweepInterval = setInterval(() => {
      runDueSweeps()
        .then(() => runDelinquencyTick())
        .then(() => settlePendingMovements())
        .then(() => payDueShifts(shiftPayoutDeps()))
        .catch(err => console.error('[Scheduled Sweeps] tick error:', err));
    }, 60_000);
    if (typeof sweepInterval.unref === 'function') sweepInterval.unref();
  }
  (app as any).locals.startSweepScheduler = startSweepScheduler;

  // Endpoint: Get Real-Time Platform Settlement Schedule Status
  app.get(['/api/platform/schedule', '/platform/schedule'], (req: Request, res: Response) => {
    if (!getCurrentUser(req)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const status = getPlatformScheduleStatus(new Date());
    const activePods = pods.filter(p => p && p.status === 'ACTIVE');
    status.activePodsCount = activePods.length;
    status.totalWeeklyTargetVolumeUsd = activePods.reduce((sum, p) => sum + (p.weeklyPoolTarget || (p.depositTier * (p.members?.length || p.sizeTier))), 0);
    status.lastThursdaySweepAt = lastThursdaySweepResult?.executedAt;
    status.lastFridaySweepAt = lastFridaySweepResult?.executedAt;

    // Sweep details name members and amounts: admins only.
    const summarize = (r: SweepExecutionResult | null) => (r && !checkIsAdmin(req) ? { ...r, details: [] } : r);
    res.json({
      ...status,
      lastThursdaySweepResult: summarize(lastThursdaySweepResult),
      lastFridaySweepResult: summarize(lastFridaySweepResult),
    });
  });

  // Endpoint: Manually / Test Trigger Scheduled Sweep
  app.post(['/api/platform/schedule/sweep', '/platform/schedule/sweep'], async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    if (!isSystemRequest(req)) {
      return res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'Sweeps are run by the platform scheduler or an administrator.' });
    }
    const { sweepType } = req.body || {};

    if (sweepType !== 'THURSDAY_DEPOSITS' && sweepType !== 'FRIDAY_PAYOUTS') {
      return res.status(400).json({ 
        success: false,
        error: 'INVALID_SWEEP_TYPE', 
        message: 'sweepType must be THURSDAY_DEPOSITS or FRIDAY_PAYOUTS' 
      });
    }

    try {
      const result = await runSweep(sweepType, checkIsAdmin(req) ? 'MANUAL' : 'CRON');

      return res.json({
        success: result.success,
        sweepType,
        result,
      });
    } catch (err: any) {
      if (err?.code === 'SWEEP_IN_PROGRESS') {
        return res.status(409).json({ success: false, error: 'SWEEP_IN_PROGRESS', message: err.message });
      }
      console.error(`[Manual Sweep Trigger: ${sweepType}] Error:`, err);
      return res.status(500).json({ 
        success: false,
        error: 'SWEEP_FAILED', 
        message: err?.message || 'Sweep execution failed' 
      });
    }
  });

  // Endpoint: Get Pod Settlement Schedule
  app.get(['/api/pods/:id/settlement-schedule', '/pods/:id/settlement-schedule'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const pod = await findPodById(req.params.id, user);

    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }
    if (!isPodMember(pod, user) && !isPodCreator(pod, user) && !checkIsAdmin(req)) {
      return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'You are not a member of this pod.' });
    }

    const schedule = getPlatformScheduleStatus(new Date());
    const cycleWeek = pod.currentCycleWeek || 1;
    const targetIndex = cycleWeek - 1;
    const recipientMember = pod.members.find(m => m.rotationIndex === targetIndex);

    let userDepositCompleted = false;
    if (user) {
      userDepositCompleted = deposits.some(d =>
        d.podId === pod.id &&
        d.userId === user.id &&
        d.cycleId === `cyc_w${cycleWeek}` &&
        d.status === 'COMPLETE'
      );
    }

    res.json({
      podId: pod.id,
      podName: pod.name,
      currentCycleWeek: cycleWeek,
      weeklyDepositAmount: pod.depositTier,
      currentTurnRecipient: recipientMember ? {
        userId: recipientMember.userId,
        displayName: recipientMember.displayName,
        rotationIndex: recipientMember.rotationIndex,
        hasReceivedPayout: recipientMember.hasReceivedPayout,
      } : null,
      userDepositCompleted,
      schedule,
    });
  });

  // Endpoint: Get Authenticated User Payment & Payout History
  app.get(['/api/user/payment-history', '/user/payment-history'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'User session required.' });
    }

    const history: PaymentHistoryItem[] = [];

    // 1. User deposits
    for (const d of (deposits || [])) {
      if (d.userId === user.id) {
        const pod = pods.find(p => p.id === d.podId);
        let parsedWeek = 1;
        if (d.cycleId) {
          const match = d.cycleId.match(/\d+/);
          if (match) parsedWeek = parseInt(match[0], 10);
        }

        history.push({
          id: d.id,
          type: 'DEPOSIT',
          podId: d.podId,
          podName: pod?.name || 'Mutual Savings Pod',
          amount: d.amount,
          status: d.status === 'COMPLETE' ? 'COMPLETED' : (d.status === 'PENDING' ? 'PENDING' : 'FAILED'),
          date: d.createdAt,
          cycleWeek: parsedWeek,
          stripePaymentId: d.stripePaymentId,
          description: `Weekly contribution for ${pod?.name || 'Mutual Pod'} (Cycle Week ${parsedWeek})`,
          paymentMethod: 'MutualPool account / Bank',
        });
      }
    }

    // 2. User rotation payouts across all pods
    for (const pod of pods) {
      const member = (pod.members || []).find(m => m.userId === user.id);

      if (member && member.hasReceivedPayout) {
        const weekNum = member.payoutCycleWeek || (member.rotationIndex + 1);
        history.push({
          id: member.payoutStripeTransferId || `payout_${pod.id}_${user.id}`,
          type: 'PAYOUT',
          podId: pod.id,
          podName: pod.name,
          amount: member.payoutNetAmountUsd ?? (pod.weeklyPoolTarget || (pod.depositTier * (pod.members?.length || pod.sizeTier))),
          status: 'COMPLETED',
          date: member.payoutProcessedAt || pod.cycleStartDate || pod.createdAt || new Date().toISOString(),
          cycleWeek: weekNum,
          stripeTransferId: member.payoutStripeTransferId,
          description: `Rotating lump-sum payout for ${pod.name} (Cycle Week ${weekNum})`,
          paymentMethod: 'MutualPool account',
        });
      }
    }

    // Sort descending by date (most recent first)
    history.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    res.json({
      success: true,
      totalCount: history.length,
      history,
    });
  });

  // 10d. AI LLM Vision Gear Verification Against Active Campaign Rotation
  // AI gear verification, shared by the endpoint below and by shift spot checks.
  const gearVerifyHandler = async (req: Request, res: Response) => {
    try {
      const { courierPhoto, campaign, checkedGear } = req.body || {};
      const sampleTag = DEMO_MODE ? req.body?.sampleTag : undefined;
      // Photos must be uploaded inline. Fetching arbitrary URLs from the server
      // would let callers probe internal services (SSRF).
      if (courierPhoto !== undefined && (typeof courierPhoto !== 'string' || !courierPhoto.startsWith('data:image/') || courierPhoto.length > 8_000_000)) {
        return res.status(400).json({ error: 'INVALID_PHOTO', message: 'Upload the photo as an image (max ~6MB).' });
      }

      if (!campaign || !campaign.id) {
        return res.status(400).json({ error: 'Campaign details are required for gear verification.' });
      }

      const expectedBrand = campaign.brandName || 'Brand Partner';
      const campaignTitle = campaign.title || 'Brand Ambassador Campaign';
      const gearRequired = Array.isArray(campaign.gearRequired) && campaign.gearRequired.length > 0 
        ? campaign.gearRequired 
        : ['Branded Waterproof 45L Delivery Bag', 'Official Partner Thermal Hoodie', 'High-Visibility Reflective Armband'];

      const prompt = `You are an AI Vision Verification Auditor for MutualPool Gig Delivery Ad Campaigns.
Your job is to compare the courier's uploaded gear selfie photo against the CURRENT ACTIVE CAMPAIGN in rotation this week.

CONTEXT & ACTIVE ROTATION RULE:
- Active Campaign in Rotation: "${campaignTitle}"
- Expected Brand Name: "${expectedBrand}"
- Brand Colors / Aesthetic: ${campaign.brandColor || 'Official Brand'}
- Required Campaign Gear Items: ${gearRequired.join(', ')}
- Description: ${campaign.description || 'Active brand promotional rotation for gig delivery ambassadors.'}
- Target Metro: ${campaign.targetMetro || 'National'}
${sampleTag ? `- Photo Metadata / Test Tag: ${sampleTag}` : ''}

CRITICAL VERIFICATION OBJECTIVE:
- We must prevent Couriers from uploading gear from OLD EXPIRED CAMPAIGNS (e.g. wearing last week's Campaign A gear when Campaign B is active this week), competitor brands, or unbranded personal apparel.
- Check if the apparel, bag, hoodie, jacket, cap, or decals in the photo visually match the CURRENT ACTIVE CAMPAIGN brand ("${expectedBrand}").
- If the photo exhibits gear or logos from another brand or an expired campaign (or is tagged MISMATCH_EXPIRED_CAMPAIGN), or if it is unbranded civilian clothes (or tagged UNBRANDED), mark matched as FALSE and status as REJECTED.
- If the photo matches the active campaign brand ("${expectedBrand}"), mark matched as TRUE and status as VERIFIED.

Output strictly a JSON object conforming to:
  {
  "matched": boolean,
  "status": "VERIFIED" | "REJECTED",
  "confidenceScore": number (0-100),
  "detectedBrand": string,
  "expectedBrand": "${expectedBrand}",
  "matchedCampaignTitle": "${campaignTitle}",
  "gearItemsDetected": string[],
  "visualFindings": string,
  "decisionReason": string
}`;
      const photoMessage = [{ role: 'user' as const, content: [{ type: 'text' as const, text: prompt }, { type: 'image_url' as const, image_url: { url: String(courierPhoto || '') } }] }];
      const verdict = (reply: string, modelUsed: string) => res.json({
        success: true,
        modelUsed,
        comparedAt: new Date().toISOString(),
        ...parseGearVerdict(reply),
        expectedBrand,
        matchedCampaignTitle: campaignTitle,
      });

      if (process.env.OPENAI_API_KEY && courierPhoto) {
        try {
          return verdict(await openaiJsonReply(photoMessage, { effort: 'low', maxTokens: 3000, timeoutMs: 30_000 }), OPENAI_FAST_MODEL());
        } catch (openaiErr: any) {
          console.warn('OpenAI gear photo check failed, trying Groq:', openaiErr?.message);
          noteAiFailure('OpenAI', 'gear photo checks', openaiErr);
        }
      }

      const groq = getGroqClient();
      if (groq && courierPhoto) {
        try {
          const model = 'qwen/qwen3.6-27b';
          const completion = await groq.chat.completions.create({ model, messages: photoMessage, temperature: 0.6, max_completion_tokens: 2048, top_p: 0.95 });
          return verdict(completion.choices[0]?.message?.content || '', model);
        } catch (groqErr: any) {
          console.warn('Groq gear photo check failed:', groqErr?.message);
          noteAiFailure('Groq', 'gear photo checks', groqErr);
        }
      }

      // Fail closed: without a model verdict, never report the gear as verified.
      if (!DEMO_MODE) {
        return res.status(503).json({
          error: 'VERIFICATION_UNAVAILABLE',
          message: 'Gear verification is temporarily unavailable. Please try again shortly.',
        });
      }

      // DEMO_MODE rule evaluator / fallback
      const isMismatchTest = sampleTag === 'MISMATCH_EXPIRED_CAMPAIGN' || 
        (typeof courierPhoto === 'string' && (courierPhoto.includes('mismatch') || courierPhoto.includes('liquiddeath') || courierPhoto.includes('expired') || courierPhoto.includes('0a1dd7228f2d')));
      const isUnbrandedTest = sampleTag === 'UNBRANDED' ||
        (typeof courierPhoto === 'string' && (courierPhoto.includes('casual') || courierPhoto.includes('unbranded')));

      if (isMismatchTest) {
        return res.json({
          success: true,
          matched: false,
          status: 'REJECTED',
          confidenceScore: 96,
          detectedBrand: 'Expired Campaign Gear / Competitor',
          expectedBrand: expectedBrand,
          matchedCampaignTitle: campaignTitle,
          gearItemsDetected: ['Legacy Delivery Backpack', 'Non-matching apparel'],
          visualFindings: `Vision analysis detected legacy brand apparel from an expired weekly rotation. Visual emblems do not match active campaign "${expectedBrand}".`,
          decisionReason: `Campaign Mismatch Detected: The photo shows gear from a previous or different campaign. Only active rotation "${expectedBrand}" gear qualifies for daily payout.`,
          modelUsed: 'demo rules',
          comparedAt: new Date().toISOString(),
        });
      }

      if (isUnbrandedTest) {
        return res.json({
          success: true,
          matched: false,
          status: 'REJECTED',
          confidenceScore: 92,
          detectedBrand: 'Unbranded / Civilian Attire',
          expectedBrand: expectedBrand,
          matchedCampaignTitle: campaignTitle,
          gearItemsDetected: ['Civilian jacket', 'Generic bag'],
          visualFindings: `No official campaign insignia, thermal logos, or partner decals detected for "${expectedBrand}".`,
          decisionReason: `Unbranded Gear: Courier must wear official "${expectedBrand}" ambassador gear before shift payout can be released.`,
          modelUsed: 'demo rules',
          comparedAt: new Date().toISOString(),
        });
      }

      // Approved match
      return res.json({
        success: true,
        matched: true,
        status: 'VERIFIED',
        confidenceScore: 98,
        detectedBrand: expectedBrand,
        expectedBrand: expectedBrand,
        matchedCampaignTitle: campaignTitle,
        gearItemsDetected: gearRequired,
        visualFindings: `Vision model verified official "${expectedBrand}" campaign logo, colorway, and required delivery apparel in photo.`,
        decisionReason: `Full Visual Match: Courier is actively equipped with current rotation gear for "${expectedBrand}" (${campaignTitle}). Payout release authorized.`,
        modelUsed: 'demo rules',
        comparedAt: new Date().toISOString(),
      });

    } catch (err: any) {
      console.error('Error in /api/campaigns/gear-verify:', err);
      return res.status(500).json({
        error: 'VISION_VERIFICATION_ERROR',
        message: err?.message || 'Failed to complete gear verification'
      });
    }
  };

  async function verifyGearPhoto(input: { courierPhoto?: string; campaign: any; checkedGear?: Record<string, boolean>; sampleTag?: string }): Promise<{ status: number; payload: any }> {
    const captured = { status: 200, payload: null as any };
    const fakeRes: any = {
      status(code: number) { captured.status = code; return fakeRes; },
      json(payload: any) { captured.payload = payload; return fakeRes; },
    };
    await gearVerifyHandler({ body: input } as Request, fakeRes as Response);
    return captured;
  }

  app.post(['/api/campaigns/gear-verify', '/campaigns/gear-verify'], async (req: Request, res: Response) => {
    if (!getCurrentUser(req)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { courierPhoto, campaignId, checkedGear } = req.body || {};
    const sampleTag = DEMO_MODE ? req.body?.sampleTag : undefined;
    const catalogCampaign = campaigns.find(c => c.id === campaignId && (c.status === 'recruiting' || c.status === 'active'));
    // The brand to check for comes from the catalog, never from the request (prompt injection, self-set expectations).
    const campaign = catalogCampaign ? toShiftCampaign(catalogCampaign) : (DEMO_MODE && req.body?.campaign ? req.body.campaign : null);
    if (!campaign) {
      return res.status(400).json({ error: 'INVALID_CAMPAIGN', message: 'Choose an active campaign first.' });
    }
    const result = await verifyGearPhoto({ courierPhoto, campaign, checkedGear, sampleTag });
    res.status(result.status).json(result.payload);
  });

  // 10d. Brand-campaign shifts with randomized AI gear spot checks.
  // The server owns the shift: it draws a secret schedule when the shift
  // starts, surfaces a check only once it is due, verifies every selfie with
  // the vision model and decides payout eligibility at the end. Future check
  // times are never sent to the client, so couriers can't anticipate them.
  const SHIFT_FALLBACK_GEAR = ['Branded Waterproof 45L Delivery Bag', 'Official Partner Thermal Hoodie', 'High-Visibility Reflective Armband'];
  const SHIFT_MAX_AGE_MS = 18 * 60 * 60 * 1000;
  const SPOT_CHECK_PASS_RATE = 0.75;

  function shiftTimeLabel(ms: number): string {
    return new Date(ms).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }

  function isInlinePhoto(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith('data:image/') && value.length <= 8_000_000;
  }

  function toShiftCampaign(c: AdCampaign): ShiftRecord['campaign'] {
    return {
      id: c.id,
      title: c.title,
      brandName: c.brandName,
      brandColor: c.brandColor,
      gearRequired: c.gearRequired.length ? c.gearRequired : SHIFT_FALLBACK_GEAR,
      dailyPayout: c.dailyPayout,
      targetMetro: c.targetMetro,
    };
  }

  // Campaign catalog: advertisers submit, MutualPool approves, couriers see
  // only approved campaigns.
  const cleanText = (v: unknown, max: number, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
  const cleanList = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x: unknown) => typeof x === 'string' && x.trim()).map((x: string) => x.trim().slice(0, 80)).slice(0, max) : []);
  function sanitizeCampaignInput(body: any, existing?: AdCampaign): AdCampaign | { error: string } {
    const title = cleanText(body?.title, 140, existing?.title);
    const brandName = cleanText(body?.brandName, 80, existing?.brandName);
    if (!title || !brandName) return { error: 'Campaign title and brand name are required.' };
    const dailyPayout = body?.dailyPayout === undefined ? existing?.dailyPayout : parseMoneyAmount(body.dailyPayout, { max: 1000 });
    if (dailyPayout === null || dailyPayout === undefined || dailyPayout <= 0) return { error: 'Daily payout must be between $0.01 and $1,000.' };
    const int = (v: unknown, fallback: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), max) : fallback;
    };
    const brandColor = cleanText(body?.brandColor, 20, existing?.brandColor || '');
    return {
      id: existing?.id || newLedgerId('camp'),
      title,
      brandName,
      brandLogo: /^https:\/\//i.test(String(body?.brandLogo || '')) ? String(body.brandLogo).slice(0, 2048) : existing?.brandLogo,
      brandColor: /^#[0-9a-fA-F]{3,8}$/.test(brandColor) ? brandColor : existing?.brandColor,
      description: cleanText(body?.description, 2000, existing?.description || ''),
      bannerUrl: /^https:\/\//i.test(String(body?.bannerUrl || '')) ? String(body.bannerUrl).slice(0, 2048) : existing?.bannerUrl,
      targetMetro: cleanText(body?.targetMetro, 80, existing?.targetMetro || 'National'),
      deliveryPlatforms: cleanList(body?.deliveryPlatforms, 10).length ? cleanList(body?.deliveryPlatforms, 10) : (existing?.deliveryPlatforms || []),
      dailyPayout,
      weeklyEstimatedEarnings: roundCents(dailyPayout * int(body?.shiftsPerWeek, 5, 7)),
      maxCouriersTarget: int(body?.maxCouriersTarget, existing?.maxCouriersTarget ?? 50, 100000),
      activeCouriersCount: existing?.activeCouriersCount ?? 0,
      durationWeeks: int(body?.durationWeeks, existing?.durationWeeks ?? 4, 104),
      startDate: cleanText(body?.startDate, 40, existing?.startDate || '') || undefined,
      endDate: cleanText(body?.endDate, 40, existing?.endDate || '') || undefined,
      payoutTerms: cleanText(body?.payoutTerms, 500, existing?.payoutTerms || '') || undefined,
      gearRequired: cleanList(body?.gearRequired, 10).length ? cleanList(body?.gearRequired, 10) : (existing?.gearRequired || []),
      requirements: cleanList(body?.requirements, 20).length ? cleanList(body?.requirements, 20) : (existing?.requirements || []),
      status: existing?.status || 'pending',
      createdAt: existing?.createdAt || new Date().toISOString(),
      createdByUserId: existing?.createdByUserId,
      approvedAt: existing?.approvedAt,
      approvedByUserId: existing?.approvedByUserId,
      rejectionReason: existing?.rejectionReason,
      // Only an admin records funding (POST /api/admin/campaigns/:id/payout-budget).
      payoutBudgetUsd: existing?.payoutBudgetUsd,
      payoutBudgetUpdatedAt: existing?.payoutBudgetUpdatedAt,
      payoutBudgetUpdatedBy: existing?.payoutBudgetUpdatedBy,
    };
  }

  app.get('/api/campaigns', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    const isAdmin = checkIsAdmin(req);
    const visible = campaigns.filter(c => {
      if (isAdmin) return true;
      if (c.status === 'recruiting' || c.status === 'active') return true;
      return Boolean(user && c.createdByUserId === user.id);
    });
    res.json({ campaigns: visible });
  });

  app.post('/api/campaigns', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const mine = campaigns.filter(c => c.createdByUserId === user.id && c.status === 'pending').length;
    if (!checkIsAdmin(req) && mine >= 10) {
      return res.status(429).json({ error: 'TOO_MANY_PENDING', message: 'You already have 10 campaigns awaiting review.' });
    }
    const campaign = sanitizeCampaignInput(req.body);
    if ('error' in campaign) return res.status(400).json({ error: 'INVALID_CAMPAIGN', message: campaign.error });
    campaign.createdByUserId = user.id;
    if (checkIsAdmin(req)) {
      campaign.status = 'recruiting';
      campaign.approvedAt = new Date().toISOString();
      campaign.approvedByUserId = user.id;
    }
    campaigns.unshift(campaign);
    requestFlush();
    addAuditLog(undefined, user.id, user.displayName, 'CAMPAIGN_SUBMITTED' as any,
      `${checkIsAdmin(req) ? 'Created' : 'Submitted'} brand campaign "${campaign.title}" (${campaign.brandName}, $${campaign.dailyPayout.toFixed(2)}/shift). Status: ${campaign.status}.`,
      { campaignId: campaign.id, dailyPayout: campaign.dailyPayout, status: campaign.status });
    if (campaign.status === 'pending') {
      notifyAdmins({ title: 'New brand campaign to review', message: `${user.displayName} submitted "${campaign.title}" (${campaign.brandName}) at $${campaign.dailyPayout.toFixed(2)} per shift.`, metadata: { campaignId: campaign.id } });
    }
    res.status(201).json({ campaign });
  });

  // A campaign ends once: results to the advertiser by email, with an invitation
  // to run another (src/server/campaignLifecycle.ts).
  function finishCampaign(campaign: LifecycleCampaign, reason: CampaignEndReason, now: Date, actor?: { id: string; displayName: string }): void {
    endCampaign(campaign, reason, now);
    const results = campaignResults(campaign.id, shifts);
    addAuditLog(undefined, actor?.id || 'SYSTEM', actor?.displayName || 'Scheduler', 'CAMPAIGN_STATUS_CHANGED' as any,
      `Campaign "${campaign.title}" ended (${reason === 'SCHEDULE' ? 'its run was over' : reason === 'ADMIN' ? 'by an admin' : 'by the advertiser'}). ${results.shifts} verified shifts, ${results.couriers} couriers.`,
      { campaignId: campaign.id, reason, ...results });
    const owner = users.find(u => u.id === campaign.createdByUserId);
    if (owner) {
      createNotification({
        userId: owner.id,
        type: 'STATUS_CHANGE',
        title: `Campaign ended: ${campaign.title}`,
        message: `${results.shifts} verified courier shifts by ${results.couriers} couriers. Start another campaign any time from Campaigns.`,
        metadata: { campaignId: campaign.id },
      });
    }
    // Campaigns an admin created for a brand have no advertiser inbox to write to.
    if (owner && !isAdminRole(owner.role) && !owner.isAdmin && owner.email && !campaign.endEmailSentAt) {
      const mail = campaignEndedEmail(campaign, results, { name: (owner.displayName || '').split(' ')[0] || 'there', appUrl: appUrl() });
      if (sendEmail({ to: owner.email, kind: 'campaign_ended', subject: mail.subject, text: mail.text, onChange: requestFlush })) {
        campaign.endEmailSentAt = now.toISOString();
      }
    }
    // Couriers who enrolled or worked a shift on it: in the app and by email.
    const courierIds = new Set<string>([
      ...campaignEnrollments.filter(e => e.campaignId === campaign.id).map(e => e.userId),
      ...shifts.filter(sh => sh.campaign.id === campaign.id).map(sh => sh.courierId),
    ]);
    courierIds.delete(campaign.createdByUserId || '');
    for (const id of courierIds) {
      const courier = users.find(u => u.id === id);
      if (!courier) continue;
      const mine = shifts.filter(sh => sh.campaign.id === campaign.id && sh.courierId === id && sh.status === 'COMPLETED' && sh.payoutEligible).length;
      const thanks = mine ? `You completed ${mine} verified shift${mine === 1 ? '' : 's'} for it; pay for verified shifts is still sent as usual.` : 'No more shifts can be started for it.';
      createNotification({
        userId: id,
        type: 'STATUS_CHANGE',
        title: `Campaign ended: ${campaign.brandName}`,
        message: `"${campaign.title}" has ended. ${thanks} Find another campaign in Campaigns.`,
        metadata: { campaignId: campaign.id },
      });
      if (courier.email) {
        sendEmail({
          to: courier.email,
          kind: 'campaign_ended_courier',
          subject: `The ${campaign.brandName} campaign has ended`,
          text: `Hi ${(courier.displayName || '').split(' ')[0] || 'there'},\n\nThe brand campaign "${campaign.title}" for ${campaign.brandName} has ended, so new shifts can't be started for it.\n\n${thanks}\n\nThanks for repping ${campaign.brandName}. You can keep the campaign gear unless the campaign said otherwise. New campaigns are listed under Campaigns in the app:\n${appUrl()}\n\nThe MutualPool team`,
          onChange: requestFlush,
        });
      }
    }
    if (reason !== 'ADMIN') {
      notifyAdmins({ title: '🏁 Campaign ended', message: `"${campaign.title}" (${campaign.brandName}) ended${reason === 'SCHEDULE' ? ' at the end of its run' : ' by the advertiser'}. ${results.shifts} verified shifts.`, metadata: { campaignId: campaign.id } });
    }
  }
  campaignEnder = (c, reason, now) => finishCampaign(c, reason, now);


  // A courier enrolls in a live campaign with where to ship the gear and their
  // sizes (one record per courier and campaign). Enrolling again before the
  // gear ships updates the address and sizes.
  app.post('/api/campaigns/:id/enroll', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user || user.id === 'usr_guest') return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const campaign = campaigns.find(c => c.id === req.params.id);
    if (!campaign || (campaign.status !== 'recruiting' && campaign.status !== 'active')) {
      return res.status(409).json({ error: 'CAMPAIGN_NOT_OPEN', message: 'This campaign is not taking couriers right now.' });
    }
    if (campaign.createdByUserId === user.id) return res.status(400).json({ error: 'OWN_CAMPAIGN', message: "You can't enroll in your own campaign." });
    const details = parseGearDetails(req.body, user.displayName || '');
    if ('error' in details) return res.status(400).json({ error: 'INVALID_SHIPPING', message: details.error });
    let enrollment = campaignEnrollments.find(e => e.campaignId === campaign.id && e.userId === user.id);
    const isNew = !enrollment;
    if (!enrollment) {
      enrollment = { id: `cenr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, campaignId: campaign.id, userId: user.id, enrolledAt: new Date().toISOString(), gearStatus: 'TO_SHIP' };
      campaignEnrollments.push(enrollment);
    }
    if (!enrollment.gearStatus || enrollment.gearStatus === 'TO_SHIP') {
      enrollment.shipTo = details.shipTo;
      enrollment.sizes = details.sizes;
    }
    requestFlush();
    if (isNew) {
      createNotification({
        userId: user.id,
        type: 'STATUS_CHANGE',
        title: `You're enrolled: ${campaign.brandName}`,
        message: `You're enrolled in "${campaign.title}". We'll ship your campaign gear to ${enrollment.shipTo?.city || 'the address you gave'} and tell you when it ships. Once it arrives, start shifts from Campaigns wearing it.`,
        metadata: { campaignId: campaign.id, enrollmentId: enrollment.id },
      });
      notifyAdmins({ title: '📦 Campaign gear to ship', message: `${user.displayName} enrolled in "${campaign.title}" (${campaign.brandName}). Ship their gear from Admin Ops > Campaign gear shipping.`, metadata: { campaignId: campaign.id, enrollmentId: enrollment.id } });
    }
    res.json({ enrollment: courierEnrollmentView(enrollment, campaign) });
  });

  // A courier's own enrollments and gear status.
  app.get('/api/campaigns/enrollments/mine', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user || user.id === 'usr_guest') return res.json({ enrollments: [] });
    res.json({ enrollments: campaignEnrollments.filter(e => e.userId === user.id).map(e => courierEnrollmentView(e, campaigns.find(c => c.id === e.campaignId))) });
  });

  // Admin: every enrollment with where to ship the gear.
  app.get('/api/admin/campaign-enrollments', (req: Request, res: Response) => {
    if (!getCurrentUser(req) || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    res.json({
      enrollments: campaignEnrollments.map(e => {
        const courier = users.find(u => u.id === e.userId);
        return {
          ...courierEnrollmentView(e, campaigns.find(c => c.id === e.campaignId)),
          courier: { id: e.userId, name: courier?.displayName || 'Unknown courier', email: courier?.email || null },
        };
      }).sort((a, b) => (a.gearStatus === 'TO_SHIP' ? 0 : 1) - (b.gearStatus === 'TO_SHIP' ? 0 : 1) || a.enrolledAt.localeCompare(b.enrolledAt)),
    });
  });

  // Admin records that a courier's gear shipped (carrier + tracking) or arrived.
  app.post('/api/admin/campaign-enrollments/:id/gear', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const enrollment = campaignEnrollments.find(e => e.id === req.params.id);
    if (!enrollment) return res.status(404).json({ error: 'NOT_FOUND', message: 'Enrollment not found.' });
    const refused = applyGearUpdate(enrollment, req.body, admin.id, new Date());
    if (refused) return res.status(400).json({ error: 'INVALID_UPDATE', message: refused });
    requestFlush();
    const campaign = campaigns.find(c => c.id === enrollment.campaignId);
    const courier = users.find(u => u.id === enrollment.userId);
    addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any,
      `Campaign gear for ${courier?.displayName || enrollment.userId} (${campaign?.title || enrollment.campaignId}): ${enrollment.gearStatus}${enrollment.trackingNumber ? ` via ${enrollment.carrier} ${enrollment.trackingNumber}` : ''}.`,
      { enrollmentId: enrollment.id, campaignId: enrollment.campaignId, gearStatus: enrollment.gearStatus });
    if (courier && enrollment.gearStatus === 'SHIPPED') {
      const url = trackingUrl(enrollment.carrier, enrollment.trackingNumber);
      const brand = campaign?.brandName || 'campaign';
      createNotification({
        userId: courier.id,
        type: 'STATUS_CHANGE',
        title: `Your ${brand} gear has shipped`,
        message: `${enrollment.carrier} tracking ${enrollment.trackingNumber}. You'll see it under Campaigns.`,
        metadata: { campaignId: enrollment.campaignId, enrollmentId: enrollment.id },
        ...(url ? { actionUrl: url } : {}),
      });
      if (courier.email) {
        sendEmail({
          to: courier.email,
          kind: 'campaign_gear_shipped',
          subject: `Your ${brand} gear is on its way`,
          text: `Hi ${(courier.displayName || '').split(' ')[0] || 'there'},\n\nYour gear for the campaign "${campaign?.title || ''}" has shipped.\n\nCarrier: ${enrollment.carrier}\nTracking number: ${enrollment.trackingNumber}${url ? `\nTrack it: ${url}` : ''}\n\nWhen it arrives, wear it on your shifts for this campaign; the app checks for it in your shift photos.\n\nThe MutualPool team\n${appUrl()}`,
          onChange: requestFlush,
        });
      }
    } else if (courier && enrollment.gearStatus === 'DELIVERED') {
      createNotification({ userId: courier.id, type: 'STATUS_CHANGE', title: `Your ${campaign?.brandName || 'campaign'} gear was delivered`, message: `You can start shifts for "${campaign?.title || 'the campaign'}" wearing it.`, metadata: { campaignId: enrollment.campaignId, enrollmentId: enrollment.id } });
    }
    res.json({ enrollment: courierEnrollmentView(enrollment, campaign) });
  });

  // The advertiser who owns the campaign (or an admin) launches, pauses,
  // resumes or ends it. Body: { action } or the older { status }.
  app.post('/api/campaigns/:id/status', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const campaign = campaigns.find(c => c.id === req.params.id) as LifecycleCampaign | undefined;
    if (!campaign) return res.status(404).json({ error: 'CAMPAIGN_NOT_FOUND' });
    if (campaign.createdByUserId !== user.id && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN' });
    const raw = req.body?.action;
    const action: CampaignAction | null = ['launch', 'pause', 'resume', 'end'].includes(raw) ? raw : actionForStatus(campaign.status, req.body?.status);
    if (!action) return res.status(400).json({ error: 'INVALID_ACTION', message: 'Choose launch, pause, resume or end.' });
    if (!campaign.approvedAt) return res.status(409).json({ error: 'NOT_APPROVED', message: 'This campaign has not been approved by MutualPool yet.' });
    const now = new Date();
    const refused = applyCampaignAction(campaign, action, now);
    if (refused) return res.status(409).json({ error: 'INVALID_TRANSITION', message: refused });
    if (action === 'end') {
      finishCampaign(campaign, checkIsAdmin(req) && campaign.createdByUserId !== user.id ? 'ADMIN' : 'ADVERTISER', now, user);
    } else {
      addAuditLog(undefined, user.id, user.displayName, 'CAMPAIGN_STATUS_CHANGED' as any, `Campaign "${campaign.title}": ${action}${campaign.endsAt && action !== 'pause' ? ` (runs until ${campaign.endsAt.slice(0, 10)})` : ''}.`, { campaignId: campaign.id, action, status: campaign.status });
    }
    requestFlush();
    res.json({ campaign });
  });

  app.post('/api/admin/campaigns/:id/status', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const campaign = campaigns.find(c => c.id === req.params.id);
    if (!campaign) return res.status(404).json({ error: 'CAMPAIGN_NOT_FOUND' });
    const status = req.body?.status;
    if (!['recruiting', 'active', 'paused', 'completed', 'rejected'].includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });
    if (status === 'rejected') {
      campaign.rejectionReason = cleanText(req.body?.rejectionReason, 500, 'Not approved');
    } else if (!campaign.approvedAt) {
      campaign.approvedAt = new Date().toISOString();
      campaign.approvedByUserId = admin.id;
    }
    const lc = campaign as LifecycleCampaign;
    const now = new Date();
    if (status === 'completed' && campaign.status !== 'completed') {
      finishCampaign(lc, 'ADMIN', now, admin);
    } else if (status === 'active' && (campaign.status === 'recruiting' || campaign.status === 'paused') && campaign.approvedAt) {
      if (campaign.status === 'recruiting' && !lc.launchedAt) applyCampaignAction(lc, 'launch', now);
      else if (campaign.status === 'paused') applyCampaignAction(lc, 'resume', now);
      else campaign.status = status;
    } else if (status === 'paused' && (campaign.status === 'active' || campaign.status === 'recruiting')) {
      applyCampaignAction(lc, 'pause', now);
    } else {
      campaign.status = status;
    }
    requestFlush();
    addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any, `Admin set campaign "${campaign.title}" to ${status}${status === 'rejected' ? `: ${campaign.rejectionReason}` : ''}.`, { campaignId: campaign.id, status });
    if (campaign.createdByUserId) {
      createNotification({ userId: campaign.createdByUserId, type: 'STATUS_CHANGE', title: `Campaign ${status === 'rejected' ? 'not approved' : 'approved'}`, message: status === 'rejected' ? `"${campaign.title}" was not approved: ${campaign.rejectionReason}` : `"${campaign.title}" is now ${status} and visible to couriers.`, metadata: { campaignId: campaign.id } });
    }
    res.json({ campaign });
  });

  // --- Shift pay (src/server/shiftPayouts.ts) ---------------------------------------
  function campaignPayoutSummary(c: AdCampaign) {
    return {
      id: c.id,
      title: c.title,
      brandName: c.brandName,
      status: c.status,
      dailyPayout: c.dailyPayout,
      payoutBudgetUsd: c.payoutBudgetUsd ?? null,
      payoutBudgetUpdatedAt: c.payoutBudgetUpdatedAt,
      payoutsUsedUsd: campaignPayoutsUsedUsd(c.id, shifts),
      payoutsOwedUsd: campaignPayoutsOwedUsd(c.id, shifts),
      payoutBudgetLeftUsd: campaignBudgetLeftUsd(c, shifts),
    };
  }

  function shiftPayoutRow(sh: ShiftRecord) {
    return {
      shiftId: sh.id,
      campaignId: sh.campaign.id,
      campaignTitle: sh.campaign.title,
      brandName: sh.campaign.brandName,
      courierId: sh.courierId,
      courierName: sh.courierName,
      completedAt: sh.completedAt ? new Date(sh.completedAt).toISOString() : null,
      amountUsd: sh.payoutAmountUsd ?? (sh.payoutEligible ? sh.campaign.dailyPayout : 0),
      status: sh.payoutStatus,
      inFlight: Boolean(sh.payoutInFlight),
      transferId: sh.payoutTransferId,
      paidAt: sh.payoutPaidAt ? new Date(sh.payoutPaidAt).toISOString() : null,
      attempts: sh.payoutAttempts || 0,
      nextAttemptAt: sh.payoutNextAttemptAt ? new Date(sh.payoutNextAttemptAt).toISOString() : null,
      error: sh.payoutError,
      errorCode: sh.payoutErrorCode,
      idempotencyKey: sh.payoutKeyVersion ? `shiftpay_${sh.id}_${sh.payoutKeyVersion}` : null,
      resolvedBy: sh.payoutResolvedBy,
      resolutionNote: sh.payoutResolutionNote,
    };
  }

  app.get('/api/admin/shift-payouts', (req: Request, res: Response) => {
    if (!getCurrentUser(req) || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const open = shifts.filter(sh => sh.payoutStatus === 'PROCESSING' || sh.payoutStatus === 'NEEDS_REVIEW');
    const recent = shifts.filter(sh => sh.payoutStatus === 'PAID' || (sh.payoutStatus === 'WITHHELD' && sh.payoutResolvedBy)).slice(0, 100);
    const key = String(process.env.STRIPE_SECRET_KEY || '');
    res.json({
      stripeMode: DEMO_MODE ? 'demo' : key.startsWith('sk_live_') || key.startsWith('rk_live_') ? 'live' : 'test',
      campaigns: campaigns.filter(c => c.status !== 'rejected').map(campaignPayoutSummary),
      open: open.map(shiftPayoutRow),
      recent: recent.map(shiftPayoutRow),
    });
  });

  // An admin records how much shift pay the advertiser has funded.
  app.post('/api/admin/campaigns/:id/payout-budget', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const campaign = campaigns.find(c => c.id === req.params.id);
    if (!campaign) return res.status(404).json({ error: 'CAMPAIGN_NOT_FOUND' });
    const raw = req.body?.payoutBudgetUsd;
    const budget = raw === 0 || raw === '0' ? 0 : parseMoneyAmount(raw, { max: 1_000_000 });
    if (budget === null || budget < 0) return res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter the funded amount in dollars.' });
    const used = campaignPayoutsUsedUsd(campaign.id, shifts);
    if (budget + 0.001 < used) return res.status(409).json({ error: 'BELOW_PAID', message: `$${used.toFixed(2)} has already been paid (or may have been) for this campaign. The budget can't be lower.` });
    const before = campaign.payoutBudgetUsd;
    campaign.payoutBudgetUsd = budget;
    campaign.payoutBudgetUpdatedAt = new Date().toISOString();
    campaign.payoutBudgetUpdatedBy = admin.id;
    requestFlush();
    addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any,
      `Recorded shift-pay funding for "${campaign.title}": $${budget.toFixed(2)} (was ${typeof before === 'number' ? `$${before.toFixed(2)}` : 'not set'}).`,
      { campaignId: campaign.id, payoutBudgetUsd: budget, previous: before ?? null });
    // Payouts that were waiting for funding go out now.
    for (const sh of shifts) {
      if (sh.campaign.id === campaign.id && sh.payoutStatus === 'PROCESSING' && sh.payoutErrorCode === 'AWAITING_CAMPAIGN_FUNDING') sh.payoutNextAttemptAt = Date.now();
    }
    payDueShifts(shiftPayoutDeps()).catch(err => console.error('[shift pay]', err));
    res.json({ campaign: campaignPayoutSummary(campaign) });
  });

  // After checking Stripe: it was paid (record the transfer), it wasn't (send
  // again), or it shouldn't be paid (cancel).
  app.post('/api/admin/shift-payouts/:id/resolve', async (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const shift = shifts.find(sh => sh.id === req.params.id);
    if (!shift) return res.status(404).json({ error: 'SHIFT_NOT_FOUND' });
    const resolution = req.body?.resolution as AdminResolution;
    if (!['PAID_IN_STRIPE', 'NOT_PAID_RETRY', 'CANCEL'].includes(resolution)) return res.status(400).json({ error: 'INVALID_RESOLUTION' });
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    if (resolution === 'CANCEL' && !note) return res.status(400).json({ error: 'NOTE_REQUIRED', message: 'Say why this payout is cancelled.' });
    const problem = resolveShiftPayout(shift, resolution, { adminId: admin.id, transferId: typeof req.body?.transferId === 'string' ? req.body.transferId.trim() : undefined, note });
    if (problem) return res.status(409).json({ error: 'CANNOT_RESOLVE', message: problem });
    if (!(await persistNow())) return res.status(503).json({ error: 'SAVE_FAILED', message: 'Could not save. Try again.' });
    addAuditLog('CAMPAIGN_EARNINGS', admin.id, admin.displayName, 'PAYOUT_EXECUTED',
      `Admin resolved shift ${shift.id} payout for ${shift.courierName} as ${resolution}${shift.payoutTransferId ? ` (transfer ${shift.payoutTransferId})` : ''}${note ? `: ${note}` : ''}.`,
      { shiftId: shift.id, resolution, transferId: shift.payoutTransferId });
    if (resolution === 'CANCEL') {
      createNotification({ userId: shift.courierId, type: 'STATUS_CHANGE', title: 'Shift pay cancelled', message: `Pay for your ${shift.campaign.brandName} shift was cancelled: ${note}. Contact support if you think this is a mistake.`, metadata: { shiftId: shift.id } });
    } else if (resolution === 'NOT_PAID_RETRY') {
      try { await payShift(shift, shiftPayoutDeps()); } catch (err) { console.error('[shift pay]', err); }
    }
    res.json({ payout: shiftPayoutRow(shift) });
  });

  // Surface due checks, expire unanswered ones and keep scheduling new ones
  // while the shift runs. Returns true if anything changed.
  function advanceShift(shift: ShiftRecord, now = Date.now()): boolean {
    if (shift.status !== 'ACTIVE') return false;
    let changed = false;
    for (const c of shift.checks) {
      if (c.status === 'SCHEDULED' && now >= c.dueAt) {
        c.status = 'PENDING';
        c.promptedAt = c.dueAt;
        changed = true;
      }
      if (c.status === 'PENDING' && now > (c.promptedAt ?? c.dueAt) + c.windowSeconds * 1000 + MISSED_GRACE_MS) {
        c.status = 'MISSED';
        changed = true;
      }
    }
    const last = shift.checks[shift.checks.length - 1];
    const lastSettled = !last || (last.status !== 'SCHEDULED' && last.status !== 'PENDING');
    if (lastSettled && shift.checks.length < MAX_CHECKS_PER_SHIFT) {
      shift.checks.push({ ...nextCheckAfter(Math.max(now, last ? last.dueAt : now)), status: 'SCHEDULED' });
      changed = true;
    }
    return changed;
  }

  function shiftCompliance(shift: ShiftRecord) {
    const settled = shift.checks.filter(c => c.status === 'VERIFIED' || c.status === 'REJECTED' || c.status === 'MISSED');
    const verified = settled.filter(c => c.status === 'VERIFIED').length;
    const rejected = settled.filter(c => c.status === 'REJECTED').length;
    const missed = settled.filter(c => c.status === 'MISSED').length;
    return { due: settled.length, verified, rejected, missed, score: settled.length ? Math.round((verified / settled.length) * 100) : 100 };
  }

  // What the client sees: past/current checks only; future ones are a count.
  function toShiftView(shift: ShiftRecord) {
    const mapCheck = (c: ShiftCheck): PhotoSpotCheck => ({
      id: c.id,
      timestamp: shiftTimeLabel(c.promptedAt ?? c.dueAt),
      promptedAt: c.promptedAt ?? c.dueAt,
      respondedAt: c.respondedAt,
      status: c.status as PhotoSpotCheck['status'],
      responseWindowSeconds: c.windowSeconds,
      secondsToRespond: c.secondsToRespond,
      locationLabel: `${shift.neighborhood}, ${shift.campaign.targetMetro}`,
    });
    const pending = shift.checks.find(c => c.status === 'PENDING');
    return {
      id: shift.id,
      campaignId: shift.campaign.id,
      campaignTitle: shift.campaign.title,
      brandName: shift.campaign.brandName,
      brandColor: shift.campaign.brandColor,
      dailyRate: shift.campaign.dailyPayout,
      targetMetro: shift.campaign.targetMetro,
      platform: shift.platform,
      courierId: shift.courierId,
      courierName: shift.courierName,
      startedAt: shift.startedAt,
      startFormatted: shiftTimeLabel(shift.startedAt),
      status: shift.status,
      currentMiles: 0,
      estimatedImpressions: 0,
      neighborhood: shift.neighborhood,
      spotChecks: shift.checks.filter(c => c.status !== 'SCHEDULED').map(mapCheck),
      activePrompt: pending ? mapCheck(pending) : null,
      checksRemaining: shift.checks.filter(c => c.status === 'SCHEDULED').length,
    };
  }

  function requireOwnShift(req: Request, res: Response): { user: User; shift: ShiftRecord } | null {
    const user = getCurrentUser(req);
    if (!user) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
      return null;
    }
    const shift = shifts.find(sh => sh.id === req.params.id && sh.courierId === user.id);
    if (!shift) {
      res.status(404).json({ error: 'SHIFT_NOT_FOUND' });
      return null;
    }
    return { user, shift };
  }

  app.post('/api/campaigns/shifts/start', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { campaignId, platform, neighborhood, startPhoto } = req.body || {};
    const sampleTag = DEMO_MODE ? req.body?.sampleTag : undefined;
    // Campaigns, including the brand to check for and the pay rate, come only
    // from the server-side catalog, never from the request.
    const catalogCampaign = campaigns.find(c => c.id === campaignId && (c.status === 'recruiting' || c.status === 'active'));
    if (!catalogCampaign) {
      return res.status(400).json({ error: 'INVALID_CAMPAIGN', message: 'Choose an active campaign to start a shift.' });
    }
    const campaign = toShiftCampaign(catalogCampaign);
    // Shift pay goes straight to the courier's bank through Stripe, so they need
    // a payout account before they start.
    if (!DEMO_MODE && !payoutAccountReady(users.find(u => u.id === user.id) || user)) {
      return res.status(403).json({ error: 'PAYOUT_ACCOUNT_REQUIRED', message: 'Finish identity and bank setup with Stripe so you can be paid for shifts.' });
    }
    const today = newYorkDay(Date.now());
    if (shifts.some(sh => sh.courierId === user.id && sh.campaign.id === campaign.id && sh.status === 'COMPLETED' && sh.payoutEligible && sh.completedAt && newYorkDay(sh.completedAt) === today)) {
      return res.status(409).json({ error: 'SHIFT_ALREADY_PAID_TODAY', message: "You've already completed a paid shift for this campaign today. Come back tomorrow." });
    }
    // Only start a shift the campaign's funded budget can pay for, counting
    // shifts already under way.
    const budgetLeft = campaignBudgetLeftUsd(catalogCampaign, shifts);
    const othersActive = shifts.filter(sh => sh.status === 'ACTIVE' && sh.campaign.id === campaign.id && sh.courierId !== user.id).length;
    if (budgetLeft === null ? !DEMO_MODE : budgetLeft + 0.001 < campaign.dailyPayout * (othersActive + 1)) {
      return res.status(409).json({ error: 'CAMPAIGN_FULLY_BOOKED', message: 'This campaign has no paid shifts available right now. Check back later.' });
    }
    if (startPhoto !== undefined && !isInlinePhoto(startPhoto)) {
      return res.status(400).json({ error: 'INVALID_PHOTO', message: 'Upload the photo as an image (max ~6MB).' });
    }
    if (!startPhoto && !DEMO_MODE) {
      return res.status(400).json({ error: 'PHOTO_REQUIRED', message: 'Take a selfie wearing the campaign gear to start your shift.' });
    }

    const now = Date.now();
    const existing = shifts.find(sh => sh.courierId === user.id && sh.status === 'ACTIVE');
    if (existing) {
      if (now - existing.startedAt < SHIFT_MAX_AGE_MS) {
        advanceShift(existing, now);
        return res.status(409).json({ error: 'SHIFT_ALREADY_ACTIVE', message: 'You already have a shift in progress.', shift: toShiftView(existing) });
      }
      // Left running for too long: close it without payout.
      existing.status = 'COMPLETED';
      existing.completedAt = now;
      existing.payoutEligible = false;
      existing.payoutStatus = 'WITHHELD';
    }

    const vision = await verifyGearPhoto({ courierPhoto: startPhoto, campaign, sampleTag });
    if (vision.status !== 200) {
      return res.status(vision.status).json(vision.payload);
    }
    if (!vision.payload?.matched) {
      return res.status(409).json({ error: 'GEAR_NOT_VERIFIED', message: 'The campaign gear was not recognized in your photo.', vision: vision.payload });
    }

    const shift: ShiftRecord = {
      id: newLedgerId('shift'),
      courierId: user.id,
      courierName: user.displayName,
      campaign,
      platform: typeof platform === 'string' ? platform.slice(0, 40) : 'DoorDash',
      neighborhood: typeof neighborhood === 'string' ? neighborhood.slice(0, 120) : campaign.targetMetro,
      startedAt: now,
      status: 'ACTIVE',
      checks: generateSpotCheckSchedule({ startedAt: now }).map(c => ({ ...c, status: 'SCHEDULED' as const })),
      startVision: vision.payload,
    };
    shifts.unshift(shift);
    requestFlush();
    addAuditLog('CAMPAIGN_EARNINGS', user.id, user.displayName, 'COURIER_SHIFT_STARTED' as any,
      `Started a ${campaign.brandName} shift (${campaign.title}) in ${shift.neighborhood}; start gear selfie verified. ${shift.checks.length} randomized spot checks scheduled.`,
      { shiftId: shift.id, campaignId: campaign.id, scheduledChecks: shift.checks.length });
    res.status(201).json({ shift: toShiftView(shift) });
  });

  app.get('/api/campaigns/shifts/active', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const shift = shifts.find(sh => sh.courierId === user.id && sh.status === 'ACTIVE');
    if (!shift) return res.json({ shift: null });
    if (advanceShift(shift)) requestFlush();
    res.json({ shift: toShiftView(shift) });
  });

  // Courier answers the current spot check with a live selfie.
  app.post('/api/campaigns/shifts/:id/spot-check', async (req: Request, res: Response) => {
    const own = requireOwnShift(req, res);
    if (!own) return;
    const { user, shift } = own;
    if (shift.status !== 'ACTIVE') {
      return res.status(409).json({ error: 'SHIFT_NOT_ACTIVE' });
    }
    const now = Date.now();
    advanceShift(shift, now);
    const check = shift.checks.find(c => c.status === 'PENDING');
    if (!check) {
      requestFlush();
      return res.status(409).json({ error: 'NO_PROMPT', message: 'There is no spot check waiting for you right now.', shift: toShiftView(shift) });
    }
    const { photo } = req.body || {};
    const sampleTag = DEMO_MODE ? req.body?.sampleTag : undefined;
    if (photo !== undefined && !isInlinePhoto(photo)) {
      return res.status(400).json({ error: 'INVALID_PHOTO', message: 'Upload the photo as an image (max ~6MB).' });
    }
    if (!photo && !DEMO_MODE) {
      return res.status(400).json({ error: 'PHOTO_REQUIRED', message: 'Take a live selfie to answer the spot check.' });
    }

    const vision = await verifyGearPhoto({ courierPhoto: photo, campaign: shift.campaign, sampleTag });
    if (vision.status !== 200) {
      return res.status(vision.status).json(vision.payload);
    }
    check.respondedAt = now;
    check.secondsToRespond = Math.max(0, Math.round((now - (check.promptedAt ?? check.dueAt)) / 1000));
    check.visionResult = vision.payload;
    check.status = vision.payload?.matched ? 'VERIFIED' : 'REJECTED';
    advanceShift(shift, now); // schedules the next one if this was the last
    requestFlush();
    addAuditLog('CAMPAIGN_EARNINGS', user.id, user.displayName, 'COURIER_SPOT_CHECK' as any,
      `Spot check ${check.status.toLowerCase()} for ${shift.campaign.brandName} shift (answered in ${check.secondsToRespond}s).`,
      { shiftId: shift.id, checkId: check.id, status: check.status, confidence: vision.payload?.confidenceScore });
    res.json({ shift: toShiftView(shift), check: { ...check, dueAt: undefined } });
  });

  // Demo/admin: make the next scheduled check due immediately.
  app.post('/api/campaigns/shifts/:id/force-prompt', (req: Request, res: Response) => {
    if (!DEMO_MODE && !checkIsAdmin(req)) {
      return res.status(403).json({ error: 'FORBIDDEN' });
    }
    const own = requireOwnShift(req, res);
    if (!own) return;
    const { shift } = own;
    const now = Date.now();
    advanceShift(shift, now);
    if (!shift.checks.some(c => c.status === 'PENDING')) {
      const next = shift.checks.find(c => c.status === 'SCHEDULED');
      if (next) next.dueAt = now;
      else shift.checks.push({ ...nextCheckAfter(now), dueAt: now, status: 'SCHEDULED' });
      advanceShift(shift, now);
    }
    requestFlush();
    res.json({ shift: toShiftView(shift) });
  });

  // End the shift: final gear check + spot-check record decide payout eligibility.
  app.post('/api/campaigns/shifts/:id/complete', async (req: Request, res: Response) => {
    const own = requireOwnShift(req, res);
    if (!own) return;
    const { user, shift } = own;
    if (shift.status !== 'ACTIVE') {
      return res.status(409).json({ error: 'SHIFT_NOT_ACTIVE' });
    }
    const { gearPhoto, checkedGear, forfeit } = req.body || {};
    const sampleTag = DEMO_MODE ? req.body?.sampleTag : undefined;
    const now = Date.now();
    advanceShift(shift, now);

    let finalVision: any = null;
    if (!forfeit) {
      if (gearPhoto !== undefined && !isInlinePhoto(gearPhoto)) {
        return res.status(400).json({ error: 'INVALID_PHOTO', message: 'Upload the photo as an image (max ~6MB).' });
      }
      if (!gearPhoto && !DEMO_MODE) {
        return res.status(400).json({ error: 'PHOTO_REQUIRED', message: 'Attach a live gear photo to finish your shift.' });
      }
      const vision = await verifyGearPhoto({ courierPhoto: gearPhoto, campaign: shift.campaign, checkedGear, sampleTag });
      if (vision.status !== 200) {
        return res.status(vision.status).json(vision.payload);
      }
      finalVision = vision.payload;
      if (!finalVision?.matched) {
        // Let the courier retake the photo; nothing is finalised yet.
        return res.status(409).json({ error: 'GEAR_NOT_VERIFIED', message: 'The campaign gear was not recognized in your photo.', vision: finalVision });
      }
    }

    // An unanswered prompt at the end counts as missed.
    for (const c of shift.checks) if (c.status === 'PENDING') c.status = 'MISSED';
    const compliance = shiftCompliance(shift);
    const eligible = Boolean(finalVision?.matched) && compliance.rejected === 0 &&
      (compliance.due === 0 || compliance.verified / compliance.due >= SPOT_CHECK_PASS_RATE);

    shift.status = 'COMPLETED';
    shift.completedAt = now;
    shift.finalVision = finalVision;
    shift.complianceScore = compliance.score;
    shift.payoutEligible = eligible;
    const payoutEarned = eligible ? shift.campaign.dailyPayout : 0;
    shift.payoutAmountUsd = payoutEarned;
    shift.payoutStatus = eligible && payoutEarned > 0 ? 'PROCESSING' : 'WITHHELD';
    requestFlush();
    // Pay now; anything that can't be paid yet is retried by the scheduler.
    if (shift.payoutStatus === 'PROCESSING') {
      try { await payShift(shift, shiftPayoutDeps()); } catch (err) { console.error('[shift pay]', err); }
    }
    // payShift updates the record; read the outcome back.
    const payoutNow = (shift as PayableShift).payoutStatus;

    const durationHours = Math.max(0.1, Math.round(((now - shift.startedAt) / 3_600_000) * 100) / 100);
    const view = toShiftView(shift);
    const log: CampaignShiftLog = {
      id: shift.id,
      campaignId: shift.campaign.id,
      campaignTitle: shift.campaign.title,
      brandName: shift.campaign.brandName,
      courierId: shift.courierId,
      courierName: shift.courierName,
      courierAvatar: user.avatarUrl,
      platform: shift.platform as CampaignShiftLog['platform'],
      metro: shift.campaign.targetMetro,
      neighborhood: shift.neighborhood,
      date: new Date(shift.startedAt).toISOString().split('T')[0],
      startTime: shiftTimeLabel(shift.startedAt),
      endTime: shiftTimeLabel(now),
      durationHours,
      milesTraveled: Math.round(durationHours * 4.2 * 10) / 10,
      estimatedImpressions: Math.floor(durationHours * 1650),
      courierPayoutEarned: payoutEarned,
      verifiedGps: true,
      verifiedPhoto: Boolean(finalVision?.matched),
      gearVerificationStatus: finalVision?.matched ? 'VERIFIED' : 'REJECTED',
      // Couriers see "processing" while an admin checks an unconfirmed payout.
      payoutStatus: payoutNow === 'NEEDS_REVIEW' ? 'PROCESSING' : payoutNow,
      payoutTransferId: shift.payoutTransferId,
      spotChecks: view.spotChecks,
      spotChecksCount: compliance.due,
      spotChecksVerified: compliance.verified,
      complianceScore: compliance.score,
      notes: eligible
        ? `Gear verified at start, ${compliance.verified}/${compliance.due} random spot checks and the final check. $${payoutEarned.toFixed(2)} daily rate ${payoutNow === 'PAID' ? 'sent to your bank account through Stripe' : 'being sent to your bank account through Stripe'}.`
        : `Payout withheld: ${forfeit ? 'shift ended without final gear check' : `${compliance.rejected} rejected / ${compliance.missed} missed of ${compliance.due} random spot checks`}.`,
    };
    addAuditLog('CAMPAIGN_EARNINGS', user.id, user.displayName, 'COURIER_GEAR_VERIFIED_PAYOUT',
      `Shift completed for "${shift.campaign.title}": compliance ${compliance.score}% (${compliance.verified} verified, ${compliance.rejected} rejected, ${compliance.missed} missed). Payout ${shift.payoutStatus}${payoutEarned ? ` $${payoutEarned.toFixed(2)}` : ''}.`,
      { shiftId: shift.id, campaignId: shift.campaign.id, complianceScore: compliance.score, payoutStatus: shift.payoutStatus, payoutEarned });
    res.json({ shift: log, vision: finalVision });
  });

  // --- FINANCIAL HARDSHIP FUND ENDPOINTS ---

  // 1. Submit Financial Hardship Fund Request
  app.post('/api/hardship/request', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    const { podId, reason } = req.body;

    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const pod = pods.find(p => p.id === podId);
    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }
    // Paused for Direct Pay pods: MutualPool holds no money there to advance.
    if (isDirectPod(pod)) {
      return res.status(409).json({ error: 'HARDSHIP_PAUSED', message: 'The Hardship Fund is paused for Direct Pay pods, because MutualPool does not hold or advance money in them. You can still ask another member to swap payout weeks.' });
    }
    // Paused for pods on bank payments: a missed week is covered by
    // MutualPool's reserve instead.
    if (isBankPod(pod)) {
      return res.status(409).json({ error: 'HARDSHIP_PAUSED', message: 'The Hardship Fund is paused for pods on bank payments. If you miss a week, MutualPool’s reserve covers your pod and you can catch up later.' });
    }

    const member = pod.members.find(m => m.userId === user.id);
    if (!member) {
      return res.status(403).json({ error: 'You are not a member of this pod.' });
    }
    if (restrictionFor(user)) return accountRestrictedResponse(res, user);

    // Enforcement 1: Members are only eligible after first 3 months (90 days) of participating as members of a pod
    const bypassTenureCheck = DEMO_MODE && Boolean(req.body?.bypassTenureCheck);
    const joinedDateMs = new Date(member.joinedAt || pod.createdAt).getTime();
    const daysParticipating = Math.floor((Date.now() - joinedDateMs) / (1000 * 60 * 60 * 24));
    
    if (daysParticipating < 90 && !bypassTenureCheck) {
      const daysRemaining = 90 - daysParticipating;
      return res.status(400).json({ 
        error: 'THREE_MONTH_TENURE_REQUIRED', 
        message: `Members are only eligible to request a Financial Hardship Fund after the first 3 months (90 days) of participating in a pod. You currently have ${daysParticipating} days of pod membership (${daysRemaining} days remaining).` 
      });
    }

    // Enforcement 2: Account must be paid up and up to date
    if (user.isHardshipInactive || (user.hardshipOwedUsd && user.hardshipOwedUsd > 0)) {
      return res.status(400).json({ 
        error: 'ACTIVE_HARDSHIP_HOLD', 
        message: `Your account must be paid up and up to date to request hardship assistance. You currently have an outstanding hardship balance of $${(user.hardshipOwedUsd || 0).toFixed(2)}. Please pay it off first.` 
      });
    }

    const existingPending = hardshipRequests.find(r => r.userId === user.id && r.status === 'PENDING');
    if (existingPending) {
      return res.status(400).json({ 
        error: 'PENDING_REQUEST_EXISTS', 
        message: 'You already have a pending Financial Hardship Fund request awaiting review by MutualPool.' 
      });
    }

    // Enforcement 3: Subsequent requests can only be made every 4 months (120 days)
    if (user.lastHardshipRequestedAt) {
      const lastDate = new Date(user.lastHardshipRequestedAt).getTime();
      const now = Date.now();
      const fourMonthsMs = 120 * 24 * 60 * 60 * 1000;
      if (now - lastDate < fourMonthsMs && !bypassTenureCheck) {
        const daysRemaining = Math.ceil((fourMonthsMs - (now - lastDate)) / (24 * 60 * 60 * 1000));
        return res.status(400).json({ 
          error: 'FOUR_MONTH_COOLDOWN', 
          message: `Financial Hardship Fund requests are limited to once every 4 months (120 days) once paid up. You can submit a new request in ${daysRemaining} days.` 
        });
      }
    }

    if (pod.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'POD_NOT_ACTIVE', message: 'Hardship assistance is only available while the pod is active.' });
    }
    const capProblem = hardshipCapProblem(pod);
    if (capProblem) {
      return res.status(400).json({ error: 'HARDSHIP_CAP_REACHED', message: capProblem });
    }

    const depositAmount = pod.depositTier;
    const feeAmount = Math.round(depositAmount * FEES.hardshipRepaymentFeeRate * 100) / 100;
    const totalPayoffAmount = Math.round((depositAmount + feeAmount) * 100) / 100;

    const newRequest: HardshipFundRequest = {
      id: newLedgerId('req_hardship'),
      podId: pod.id,
      podName: pod.name,
      userId: user.id,
      userName: user.displayName,
      creatorUserId: pod.createdBy,
      depositAmount,
      feeAmount,
      totalPayoffAmount,
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
      reason: (typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 1000) : '') || 'Financial hardship covering weekly deposit',
    };

    const risk = assessHardshipRequest(newRequest);
    newRequest.riskScore = risk.score;
    newRequest.riskLevel = risk.level;
    newRequest.riskReasons = risk.reasons;
    hardshipRequests.unshift(newRequest);
    
    const targetUser = users.find(u => u.id === user.id);
    if (targetUser) {
      targetUser.lastHardshipRequestedAt = newRequest.requestedAt;
    }
    member.hardshipStatus = 'PENDING_APPROVAL';

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'HARDSHIP_REQUESTED',
      `Requested Financial Hardship Fund of $${depositAmount}.00 for pod "${pod.name}". Request sent to MutualPool for review.`,
      { depositAmount, feeAmount, totalPayoffAmount }
    );

    // Notify Pool Creator if creator is not the requester
    if (pod.createdBy && pod.createdBy !== user.id && hostTypeOf(pod) !== 'MUTUALPOOL') {
      createNotification({
        userId: pod.createdBy,
        senderUserId: user.id,
        senderName: user.displayName,
        podId: pod.id,
        podName: pod.name,
        type: 'HARDSHIP_REQUESTED',
        title: 'Emergency Hardship Fund Request',
        message: `${user.displayName} submitted an emergency hardship request ($${depositAmount}.00) for "${pod.name}". MutualPool is reviewing it.`,
      });
    }

    res.json(newRequest);
  });

  // 2. Fetch Hardship Requests for User / Creator / Admin
  app.get('/api/hardship/requests', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const isAdmin = checkIsAdmin(req);
    const userRequests = hardshipRequests.filter(r =>
      isAdmin || r.userId === user.id || r.creatorUserId === user.id
    );
    if (isAdmin) {
      for (const r of userRequests) {
        if (r.status !== 'PENDING') continue;
        const risk = assessHardshipRequest(r);
        r.riskScore = risk.score;
        r.riskLevel = risk.level;
        r.riskReasons = risk.reasons;
      }
      return res.json(userRequests);
    }
    // Risk details are for reviewers only.
    res.json(userRequests.map(({ riskScore: _s, riskLevel: _l, riskReasons: _r, ...rest }) => rest));
  });

  // 3. Pool Creator Approves Financial Hardship Fund Request
  app.post('/api/hardship/approve', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    const { requestId } = req.body;

    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const request = hardshipRequests.find(r => r.id === requestId);
    if (!request) {
      return res.status(404).json({ error: 'Hardship request not found' });
    }

    if (request.status !== 'PENDING') {
      return res.status(400).json({ error: `Request is already ${request.status.toLowerCase()}.` });
    }

    const pod = pods.find(p => p.id === request.podId);
    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }

    // Approval puts platform money into the pot, so it is never left to the pod
    // creator (who could collude with the member): an administrator decides.
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Hardship requests are reviewed and approved by MutualPool.' });
    }
    if (pod.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'POD_NOT_ACTIVE', message: 'The pod is no longer active.' });
    }
    const capProblem = hardshipCapProblem(pod);
    if (capProblem) {
      return res.status(400).json({ error: 'HARDSHIP_CAP_REACHED', message: capProblem });
    }
    const cycleId = `cyc_w${pod.currentCycleWeek}`;
    if (deposits.some(d => d && d.podId === pod.id && d.userId === request.userId && d.cycleId === cycleId && d.status === 'COMPLETE')) {
      return res.status(400).json({ error: 'ALREADY_DEPOSITED', message: 'This member has already deposited for the current week; there is nothing to cover.' });
    }

    // Step A: System disburses deposit amount into the pool on user's behalf
    pod.currentWeeklyCollected += request.depositAmount;

    const targetMember = pod.members.find(m => m.userId === request.userId);
    if (targetMember) {
      const hardshipDeposit: Deposit = {
        id: newLedgerId('dep_hardship'),
        membershipId: targetMember.id,
        podId: pod.id,
        cycleId: `cyc_w${pod.currentCycleWeek}`,
        userId: request.userId,
        userName: request.userName,
        amount: request.depositAmount,
        stripePaymentId: newLedgerId('ledger_hardship_disbursed'),
        status: 'COMPLETE',
        createdAt: new Date().toISOString(),
      };
      deposits.unshift(hardshipDeposit);

      // Step B: User account placed on inactive hold
      targetMember.isHardshipInactive = true;
      targetMember.hardshipStatus = 'INACTIVE_HOLD';
      targetMember.delinquencyStatus = 'DELINQUENT';
    }

    const targetUser = users.find(u => u.id === request.userId);
    if (targetUser) {
      targetUser.isHardshipInactive = true;
      targetUser.hardshipOwedUsd = request.totalPayoffAmount;
      targetUser.activeHardshipRequestId = request.id;
    }

    // The advance comes out of MutualPool's escrow for every approved request
    // (the repayment later moves the same amount back from the member).
    mv(PLATFORM('escrow'), POD(pod.id), request.depositAmount, 'HARDSHIP_ADVANCE', 'Hardship advance deposited on the member\'s behalf', { podId: pod.id, userId: request.userId, requestId: request.id, cycleWeek: pod.currentCycleWeek || 1 });

    // If the person going on Hardship Inactive Hold is the Creator:
    // Autonomous AI Custodian / System Stewardship immediately takes over!
    if (pod.createdBy === request.userId) {
      pod.stewardshipMode = 'AUTONOMOUS_AI';
      pod.managedBy = 'SYSTEM_AI';
      pod.stewardName = '🤖 Lainie (Autonomous System Custodian)';
      pod.systemEscrowActive = true;
      pod.creatorDefaultedAt = new Date().toISOString();
      pod.systemEscrowDrawnUsd = (pod.systemEscrowDrawnUsd || 0) + request.depositAmount;

      addAuditLog(
        pod.id,
        'usr_system_escrow_liquidity',
        '🤖 Lainie (Autonomous System Custodian)',
        'AUTONOMOUS_STEWARDSHIP_ACTIVATED',
        `🤖 Pod Creator ${request.userName} entered Financial Hardship Inactive Hold. Autonomous AI Custodian (Lainie) and System Deposits Escrow have assumed full pod management. Weekly payouts and deposits are 100% platform guaranteed.`,
        { creatorUserId: request.userId, totalPayoffAmount: request.totalPayoffAmount }
      );
    }

    // Step C: Pool prioritized & made public for replacement prospective member(s) to join
    pod.podType = 'OPEN_POD';
    pod.isPrioritizedForReplacement = true;
    pod.replacementVacanciesCount = (pod.replacementVacanciesCount || 0) + 1;

    // Step D: Request marked as approved
    request.status = 'APPROVED';
    request.approvedAt = new Date().toISOString();
    request.approvedByUserId = user.id;
    request.approvedCycleWeek = pod.currentCycleWeek;

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'HARDSHIP_APPROVED',
      `MutualPool review (${user.displayName}) APPROVED Financial Hardship Fund for ${request.userName}. System disbursed $${request.depositAmount.toFixed(2)} deposit into pool. User placed on INACTIVE HOLD (Payoff required: $${request.totalPayoffAmount.toFixed(2)} including 7% service fee). Pool prioritized & made public for prospective replacement members.`,
      { requestId: request.id, totalPayoffAmount: request.totalPayoffAmount, depositAmount: request.depositAmount }
    );

    res.json({
      success: true,
      request,
      pod,
    });
  });

  // 3b. Administrator rejects a hardship request
  app.post('/api/hardship/reject', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Hardship requests are reviewed by MutualPool.' });
    }
    const { requestId, reason } = req.body || {};
    const request = hardshipRequests.find(r => r.id === requestId);
    if (!request) {
      return res.status(404).json({ error: 'Hardship request not found' });
    }
    if (request.status !== 'PENDING') {
      return res.status(400).json({ error: `Request is already ${request.status.toLowerCase()}.` });
    }

    request.status = 'REJECTED';
    request.rejectedAt = new Date().toISOString();
    request.rejectedByUserId = user.id;
    request.rejectionReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : undefined;

    const pod = pods.find(p => p.id === request.podId);
    const member = pod?.members.find(m => m.userId === request.userId);
    if (member && member.hardshipStatus === 'PENDING_APPROVAL') member.hardshipStatus = 'NONE';
    // A rejected request should not start the 4-month cooldown.
    const requester = users.find(u => u.id === request.userId);
    if (requester && requester.lastHardshipRequestedAt === request.requestedAt) requester.lastHardshipRequestedAt = undefined;

    addAuditLog(request.podId, user.id, user.displayName, 'HARDSHIP_REJECTED' as any,
      `Hardship request from ${request.userName} rejected by MutualPool review.${request.rejectionReason ? ` Reason: ${request.rejectionReason}` : ''}`,
      { requestId: request.id });
    createNotification({
      userId: request.userId,
      podId: request.podId,
      podName: request.podName,
      type: 'HARDSHIP_REJECTED' as any,
      title: 'Hardship request not approved',
      message: `Your hardship request for "${request.podName}" was not approved.${request.rejectionReason ? ` ${request.rejectionReason}` : ''} Your regular weekly deposit is still due.`,
    } as any);

    res.json({ success: true, request });
  });

  // 4. Inactive User Repays Hardship Balance + 7% Fee to Reactivate Account
  app.post('/api/hardship/repay', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    const { requestId } = req.body;

    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const request = requestId
      ? hardshipRequests.find(r => r.id === requestId)
      : hardshipRequests.find(r => r.userId === user.id && r.status === 'APPROVED');
    if (!request || request.status !== 'APPROVED') {
      return res.status(404).json({ error: 'Active approved hardship request not found' });
    }

    // Repayment is paid by the member who received the hardship fund.
    if (request.userId !== user.id) {
      return res.status(403).json({ error: 'Unauthorized to repay this hardship request' });
    }

    const targetUser = users.find(u => u.id === request.userId);
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    const totalPayoff = request.totalPayoffAmount;
    if (!debitLedger(targetUser, totalPayoff)) {
      return insufficientFunds(res, totalPayoff, targetUser);
    }
    mv(MEMBER(targetUser.id), PLATFORM('escrow'), Math.min(totalPayoff, request.depositAmount), 'HARDSHIP_REPAYMENT', 'Hardship advance repaid', { userId: targetUser.id, requestId: request.id, podId: request.podId });
    if (totalPayoff > request.depositAmount) mv(MEMBER(targetUser.id), PLATFORM('revenue'), roundCents(totalPayoff - request.depositAmount), 'HARDSHIP_REPAYMENT', 'Hardship repayment fee', { userId: targetUser.id, requestId: request.id, podId: request.podId });

    request.status = 'PAID_OFF';
    request.paidOffAt = new Date().toISOString();

    // Reactivate account
    targetUser.isHardshipInactive = false;
    targetUser.hardshipOwedUsd = 0;
    targetUser.activeHardshipRequestId = undefined;

    // Reactivate member status in pods
    pods.forEach(p => {
      p.members.forEach(m => {
        if (m.userId === targetUser.id && m.isHardshipInactive) {
          m.isHardshipInactive = false;
          m.hardshipStatus = 'REPAID';
          m.delinquencyStatus = 'CLEAN';
        }
      });
    });

    addAuditLog(
      request.podId,
      targetUser.id,
      targetUser.displayName,
      'HARDSHIP_REPAID',
      `User ${targetUser.displayName} paid off Financial Hardship Fund balance ($${totalPayoff.toFixed(2)} including 7% service fee). Account successfully reactivated for pool participation!`,
      { requestId: request.id, totalPayoff }
    );

    res.json({
      success: true,
      request,
      user: targetUser,
    });
  });

  // 11. Emergency Reprioritization Request & Voting
  app.post(['/api/pods/:id/reprioritize/request', '/pods/:id/reprioritize/request'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { reason } = req.body || {};
    if (restrictionFor(user)) return accountRestrictedResponse(res, user);
    const pod = await findPodById(req.params.id, user);

    if (!pod) {
      return res.status(404).json({ error: 'Pod not found' });
    }

    const member = pod.members.find(m => m.userId === user.id);
    if (!member) {
      return res.status(403).json({ error: 'Not a member of this pod.' });
    }
    if (pod.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'POD_NOT_ACTIVE', message: 'Reprioritization is only available while the pod is active.' });
    }
    if (reprioritizationRequests.some(r => r.podId === pod.id && r.requesterUserId === user.id && r.status === 'PENDING')) {
      return res.status(409).json({ error: 'PENDING_REQUEST_EXISTS', message: 'You already have a pending reprioritization request for this pod.' });
    }

    // The vote would swap the requester into the next-up slot: it must respect the early-slot tenure rule.
    {
      const desired = pod.currentCycleWeek - 1;
      const proposed = slotHolders(pod).map(h => {
        if (h.userId === user.id) return { ...h, rotationIndex: desired };
        if (h.rotationIndex === desired) return { ...h, rotationIndex: member.rotationIndex };
        return h;
      });
      const violation = earlySlotViolationMessage(pod, proposed);
      if (violation) {
        return res.status(403).json({ error: 'EARLY_SLOT_TENURE', message: violation });
      }
    }

    const newRequest: ReprioritizationRequest = {
      id: newLedgerId('req'),
      podId: pod.id,
      membershipId: member.id,
      requesterUserId: user.id,
      requesterName: user.displayName,
      currentRotationIndex: member.rotationIndex,
      desiredRotationIndex: pod.currentCycleWeek - 1, // Next up!
      reason: (typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 1000) : '') || 'Emergency hardship request',
      status: 'PENDING',
      votesFor: 1, // Auto-vote from requester
      votesAgainst: 0,
      quorumNeeded: Math.floor(pod.members.length / 2) + 1,
      votedUserIds: [user.id],
      createdAt: new Date().toISOString(),
    };

    reprioritizationRequests.unshift(newRequest);

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'REPRIORITIZATION_REQUESTED',
      `Submitted emergency reprioritization request to advance from Rotation #${member.rotationIndex} to Rotation #${newRequest.desiredRotationIndex}. Reason: "${newRequest.reason}". Requires ${newRequest.quorumNeeded} votes.`,
      { requestId: newRequest.id, reason: newRequest.reason }
    );

    res.json(newRequest);
  });

  app.post(['/api/pods/:id/reprioritize/vote', '/pods/:id/reprioritize/vote'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { requestId, vote } = req.body || {}; // vote: 'FOR' | 'AGAINST'
    const pod = await findPodById(req.params.id, user);

    if (!pod) return res.status(404).json({ error: 'Pod not found' });

    const request = reprioritizationRequests.find(r => r.id === requestId && r.podId === pod.id);
    if (!request || request.status !== 'PENDING') {
      return res.status(400).json({ error: 'Active request not found.' });
    }
    if (!isPodMember(pod, user)) {
      return res.status(403).json({ error: 'Only members of this pod can vote.' });
    }
    if (vote !== 'FOR' && vote !== 'AGAINST') {
      return res.status(400).json({ error: 'vote must be FOR or AGAINST.' });
    }

    if (request.votedUserIds.includes(user.id)) {
      return res.status(400).json({ error: 'You have already voted on this request.' });
    }

    request.votedUserIds.push(user.id);
    if (vote === 'FOR') request.votesFor += 1;
    else request.votesAgainst += 1;

    // Check if Quorum Reached
    if (request.votesFor >= request.quorumNeeded) {
      request.status = 'APPROVED';
      request.decidedAt = new Date().toISOString();

      // Swap rotation index with current next up member
      const requesterMember = pod.members.find(m => m.userId === request.requesterUserId);
      const targetMember = pod.members.find(m => m.rotationIndex === request.desiredRotationIndex);

      const tenureViolation = requesterMember && targetMember
        ? earlySlotViolationMessage(pod, slotHolders(pod).map(h => {
            if (h.userId === requesterMember.userId) return { ...h, rotationIndex: targetMember.rotationIndex };
            if (h.userId === targetMember.userId) return { ...h, rotationIndex: requesterMember.rotationIndex };
            return h;
          }))
        : null;
      if (tenureViolation) {
        request.status = 'REJECTED';
        addAuditLog(pod.id, 'SYSTEM', 'MutualPool Rotation Rules', 'REPRIORITIZATION_VOTED',
          `Emergency reprioritization request ${request.id} reached quorum but was REJECTED by the early-slot tenure rule: ${tenureViolation}`,
          { requestId: request.id, votesFor: request.votesFor, tenureViolation });
        return res.json({ request, pod, rejectedReason: tenureViolation });
      }

      if (requesterMember && targetMember) {
        const oldIndex = requesterMember.rotationIndex;
        requesterMember.rotationIndex = request.desiredRotationIndex;
        targetMember.rotationIndex = oldIndex;
        // If the final slot changed hands, the 3% host reward moves with it.
        syncHostRewardRecipient(pod);
        savePodsToDisk();

        addAuditLog(
          pod.id,
          user.id,
          user.displayName,
          'REPRIORITIZATION_VOTED',
          `Emergency reprioritization request ${request.id} APPROVED by pod quorum (${request.votesFor}/${pod.members.length} votes FOR). ${requesterMember.displayName} moved to Rotation #${requesterMember.rotationIndex}.`,
          { requestId: request.id, votesFor: request.votesFor }
        );
      }
    } else if (request.votesAgainst > pod.members.length - request.quorumNeeded) {
      request.status = 'REJECTED';
      request.decidedAt = new Date().toISOString();

      addAuditLog(
        pod.id,
        user.id,
        user.displayName,
        'REPRIORITIZATION_VOTED',
        `Emergency reprioritization request ${request.id} REJECTED by pod vote.`,
        { requestId: request.id }
      );
    }

    res.json({ request, pod });
  });

  // 12. GET Active Swap Requests for a Pod
  app.get(['/api/pods/:id/swap-requests', '/pods/:id/swap-requests'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    await syncSwapRequestsFromFirestore();

    const podId = req.params.id;
    const requests = swapRequests.filter(sr =>
      sr.podId === podId && (sr.requesterUserId === user.id || sr.targetUserId === user.id)
    );
    res.json({ swapRequests: requests });
  });

  // 12.1 Send or Create Swap Trade Request
  const handleSwapRequest = async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { targetMemberUserId, targetUserId, memberId, note } = req.body || {};
    const targetId = targetMemberUserId || targetUserId || memberId;
    if (restrictionFor(user)) return accountRestrictedResponse(res, user);
    const pod = await findPodById(req.params.id, user);

    if (!pod) return res.status(404).json({ error: 'Pod not found' });

    const senderMember = findPodMember(pod, user.id);
    const targetMember = findPodMember(pod, targetId);

    if (!senderMember || senderMember.userId !== user.id) {
      return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'You are not a member of this pod.' });
    }
    if (!targetMember || !targetMember.userId || targetMember.userId === user.id) {
      return res.status(400).json({ error: 'Target member could not be located in this pod.' });
    }

    const targetUserIdToNotify = targetMember.userId;

    // Check if existing pending or accepted request between these members in this pod
    let swapReq = swapRequests.find(sr =>
      sr.podId === pod.id &&
      (
        (sr.requesterUserId === user.id && sr.targetUserId === targetUserIdToNotify) ||
        (sr.requesterUserId === targetUserIdToNotify && sr.targetUserId === user.id)
      ) &&
      (sr.status === 'PENDING' || sr.status === 'ACCEPTED')
    );

    const nowIso = new Date().toISOString();

    if (!swapReq) {
      swapReq = {
        id: `sr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        podId: pod.id,
        podName: pod.name,
        requesterUserId: user.id,
        requesterName: user.displayName,
        requesterSlot: (senderMember?.rotationIndex ?? 0) + 1,
        targetUserId: targetUserIdToNotify,
        targetName: targetMember.displayName,
        targetSlot: (targetMember.rotationIndex ?? 0) + 1,
        status: 'PENDING',
        createdAt: nowIso,
        updatedAt: nowIso,
        note: typeof note === 'string' ? note.slice(0, 500) : '',
      };
      swapRequests.unshift(swapReq);
    } else {
      swapReq.status = 'PENDING';
      swapReq.requesterUserId = user.id;
      swapReq.requesterName = user.displayName;
      swapReq.requesterSlot = (senderMember?.rotationIndex ?? 0) + 1;
      swapReq.targetUserId = targetUserIdToNotify;
      swapReq.targetName = targetMember.displayName;
      swapReq.targetSlot = (targetMember.rotationIndex ?? 0) + 1;
      swapReq.updatedAt = nowIso;
      if (typeof note === 'string' && note) swapReq.note = note.slice(0, 500);
    }
    saveSwapRequestsToDisk();

    const isCreatorInvolved = (pod.createdBy && (user.id === pod.createdBy || targetUserIdToNotify === pod.createdBy));
    const creatorMemberInPod = pod.members.find(m => m.userId === pod.createdBy);
    const creatorSlot = (creatorMemberInPod?.rotationIndex ?? (pod.members.length - 1)) + 1;
    let creatorNoteSuffix = '';
    if (isCreatorInvolved) {
      if (user.id === pod.createdBy) {
        creatorNoteSuffix = ` 🌟 Notice: As Pod Creator requesting to switch spots, your 3% weekly Host Stewardship Reward on all teammate payouts will automatically transfer to ${targetMember.displayName} upon execution.`;
      } else {
        creatorNoteSuffix = ` 🌟 Notice: You are trading spots with Pod Creator ${user.displayName}. If accepted, the Creator's 3% weekly Host Stewardship Reward on all teammate payouts will transfer to YOU!`;
      }
    }

    const notification = createNotification({
      userId: targetUserIdToNotify,
      senderUserId: user.id,
      senderName: user.displayName,
      podId: pod.id,
      podName: pod.name,
      type: 'SWAP_REQUESTED',
      title: 'Spot Trade Request Received',
      message: `${user.displayName} (Slot #${(senderMember?.rotationIndex ?? 0) + 1}) sent you a spot trade request for Slot #${(targetMember.rotationIndex ?? 0) + 1} in "${pod.name}". Please accept or decline to confirm.${creatorNoteSuffix}`,
      metadata: {
        requestId: swapReq.id,
        swapRequestId: swapReq.id,
        podId: pod.id,
        podName: pod.name,
        requesterUserId: user.id,
        requesterName: user.displayName,
        targetUserId: targetUserIdToNotify,
        targetMemberId: targetMember.id,
        targetMemberUserId: targetMember.userId,
        targetName: targetMember.displayName,
        isCreatorInvolved,
      }
    });

    res.json({ success: true, swapRequest: swapReq, notification });
  };

  app.post(['/api/pods/:id/notify-swap-intent', '/pods/:id/notify-swap-intent'], handleSwapRequest);
  app.post(['/api/pods/:id/swap-request', '/pods/:id/swap-request'], handleSwapRequest);

  // 12.2 Respond to Swap Trade Request (Accept / Decline)
  app.post(['/api/pods/:id/swap-request/:requestId/respond', '/pods/:id/swap-request/:requestId/respond'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const { action } = req.body || {}; // 'ACCEPT' | 'DECLINE'
    const requestId = req.params.requestId;
    if (action === 'ACCEPT' && restrictionFor(user)) return accountRestrictedResponse(res, user);

    const swapReq = swapRequests.find(sr => sr.id === requestId && sr.podId === req.params.id);
    if (!swapReq) {
      return res.status(404).json({ error: 'Swap request not found.' });
    }
    // Only the member who received the request can accept or decline it.
    if (swapReq.targetUserId !== user.id) {
      return res.status(403).json({ error: 'Only the requested member can respond to this swap request.' });
    }
    if (swapReq.status !== 'PENDING') {
      return res.status(400).json({ error: `This swap request is already ${String(swapReq.status).toLowerCase()}.` });
    }

    const nowIso = new Date().toISOString();

    if (action === 'ACCEPT') {
      swapReq.status = 'ACCEPTED';
      swapReq.updatedAt = nowIso;
      saveSwapRequestsToDisk();

      // Notify requester that request was accepted
      createNotification({
        userId: swapReq.requesterUserId,
        senderUserId: user.id,
        senderName: user.displayName,
        podId: swapReq.podId,
        podName: swapReq.podName,
        type: 'SWAP_ACCEPTED',
        title: 'Spot Trade Accepted! Ready to Swap',
        message: `${user.displayName} ACCEPTED your spot trade request in "${swapReq.podName}". You can now click "Execute Mutual Spot Swap" to finalize the trade!`,
        metadata: {
          requestId: swapReq.id,
          swapRequestId: swapReq.id,
          podId: swapReq.podId,
          podName: swapReq.podName,
          targetUserId: swapReq.requesterUserId,
          targetName: swapReq.requesterName,
        }
      });

      return res.json({ success: true, swapRequest: swapReq, message: 'Swap request accepted! The spot swap can now be executed.' });
    } else if (action === 'DECLINE') {
      swapReq.status = 'DECLINED';
      swapReq.updatedAt = nowIso;
      saveSwapRequestsToDisk();

      createNotification({
        userId: swapReq.requesterUserId,
        senderUserId: user.id,
        senderName: user.displayName,
        podId: swapReq.podId,
        podName: swapReq.podName,
        type: 'SWAP_DECLINED',
        title: 'Spot Trade Request Declined',
        message: `${user.displayName} declined your spot trade request in "${swapReq.podName}".`,
        metadata: {
          requestId: swapReq.id,
          swapRequestId: swapReq.id,
          podId: swapReq.podId,
          podName: swapReq.podName,
          targetUserId: swapReq.requesterUserId,
          targetName: swapReq.requesterName,
        }
      });

      return res.json({ success: true, swapRequest: swapReq, message: 'Swap request declined.' });
    } else {
      return res.status(400).json({ error: 'Invalid action. Must be ACCEPT or DECLINE.' });
    }
  });

  // 12.3 Execute Voluntary Slot Swap (Requires Prior Acceptance)
  app.post(['/api/pods/:id/swap', '/pods/:id/swap'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { targetMemberUserId, targetUserId, memberId, swapRequestId } = req.body || {};
    const targetId = targetMemberUserId || targetUserId || memberId;
    const pod = await findPodById(req.params.id, user);

    if (!pod) return res.status(404).json({ error: 'Pod not found' });

    const member1 = findPodMember(pod, user.id);
    const member2 = findPodMember(pod, targetId);

    if (!member1 || !member2 || member1.userId !== user.id || !member2.userId || member1.userId === member2.userId) {
      return res.status(400).json({ error: 'Both members must be in the pod.' });
    }

    if (member1.hasReceivedPayout || member2.hasReceivedPayout) {
      return res.status(400).json({ error: 'Cannot swap slots if either member has already received a payout.' });
    }

    // Verify mutual consent: an ACCEPTED request between exactly these two members.
    const validRequest = swapRequests.find(sr =>
      sr.podId === pod.id &&
      sr.status === 'ACCEPTED' &&
      (!swapRequestId || sr.id === swapRequestId) &&
      (
        (sr.requesterUserId === member1.userId && sr.targetUserId === member2.userId) ||
        (sr.requesterUserId === member2.userId && sr.targetUserId === member1.userId)
      )
    );

    if (!validRequest) {
      return res.status(400).json({
        error: 'SWAP_NOT_ACCEPTED',
        message: `Mutual consent required! ${member2.displayName} must accept your trade request first before you can execute the spot swap.`
      });
    }

    // Early slots follow trust: a swap can't move a less established member ahead.
    const tenureViolation = earlySlotViolationMessage(pod, slotHolders(pod).map(h => {
      if (h.userId === member1.userId) return { ...h, rotationIndex: member2.rotationIndex };
      if (h.userId === member2.userId) return { ...h, rotationIndex: member1.rotationIndex };
      return h;
    }));
    if (tenureViolation) {
      return res.status(403).json({ error: 'EARLY_SLOT_TENURE', message: tenureViolation });
    }

    const tempIndex = member1.rotationIndex;
    member1.rotationIndex = member2.rotationIndex;
    member2.rotationIndex = tempIndex;

    // The 3% host reward belongs to whoever now holds the final slot.
    const oldRewardRecipientId = pod.hostRewardRecipientUserId || pod.createdBy;
    syncHostRewardRecipient(pod);
    const newRewardRecipientId = pod.hostRewardRecipientUserId || pod.createdBy;
    const newRewardRecipientName = pod.hostRewardRecipientName || pod.creatorName;
    const hostRewardTransferred = newRewardRecipientId !== oldRewardRecipientId;

    savePodsToDisk();

    validRequest.status = 'EXECUTED';
    validRequest.updatedAt = new Date().toISOString();
    saveSwapRequestsToDisk();

    const auditMessage = hostRewardTransferred
      ? `Voluntary rotation slot swap executed between ${member1.displayName} (now #${member1.rotationIndex + 1}) and ${member2.displayName} (now #${member2.rotationIndex + 1}) following mutual confirmation. 🌟 Pod Creator switched places: 3% weekly Host Stewardship Reward on all teammate payouts successfully transferred to ${newRewardRecipientName}.`
      : `Voluntary rotation slot swap executed between ${member1.displayName} (now #${member1.rotationIndex + 1}) and ${member2.displayName} (now #${member2.rotationIndex + 1}) following mutual confirmation.`;

    addAuditLog(
      pod.id,
      user.id,
      user.displayName,
      'SLOT_SWAP_EXECUTED',
      auditMessage,
      { 
        member1Id: member1.userId || member1.id, 
        member2Id: member2.userId || member2.id,
        hostRewardTransferred,
        hostRewardRecipientUserId: pod.hostRewardRecipientUserId,
        hostRewardRecipientName: pod.hostRewardRecipientName,
      }
    );

    // Notify target member
    const targetRewardExtraMsg = (hostRewardTransferred && newRewardRecipientId === (member2.userId || member2.id))
      ? ` 🌟 As part of this spot swap with the Pod Creator, you are now the active beneficiary of the 3% weekly Host Stewardship Reward on all teammate payouts!`
      : '';

    createNotification({
      userId: member2.userId || member2.id,
      senderUserId: user.id,
      senderName: user.displayName,
      podId: pod.id,
      podName: pod.name,
      type: 'SWAP_EXECUTED',
      title: 'Spot Swap Executed!',
      message: `${user.displayName} executed the mutual spot swap with you in "${pod.name}". You are now assigned to Slot #${member2.rotationIndex + 1} (Week ${member2.rotationIndex + 1}).${targetRewardExtraMsg}`,
      metadata: {
        podId: pod.id,
        podName: pod.name,
        targetUserId: member2.userId || member2.id,
        targetName: member2.displayName,
        hostRewardTransferred,
        newRewardRecipientId,
      }
    });

    // Notify initiator
    const initiatorRewardExtraMsg = (hostRewardTransferred && newRewardRecipientId === (member1.userId || member1.id))
      ? ` 🌟 As part of this spot swap with the Pod Creator, you are now the active beneficiary of the 3% weekly Host Stewardship Reward on all teammate payouts!`
      : (hostRewardTransferred && user.id === pod.createdBy)
      ? ` 🌟 Notice: You traded spots for an early payout. Your 3% weekly Host Stewardship Reward has been transferred to ${member2.displayName}.`
      : '';

    createNotification({
      userId: member1.userId || member1.id,
      senderUserId: member2.userId || member2.id,
      senderName: member2.displayName,
      podId: pod.id,
      podName: pod.name,
      type: 'SWAP_EXECUTED',
      title: 'Spot Swap Completed',
      message: `You successfully completed the spot swap with ${member2.displayName} in "${pod.name}". You are now assigned to Slot #${member1.rotationIndex + 1} (Week ${member1.rotationIndex + 1}).${initiatorRewardExtraMsg}`,
      metadata: {
        podId: pod.id,
        podName: pod.name,
        targetUserId: member1.userId || member1.id,
        targetName: member1.displayName,
        hostRewardTransferred,
        newRewardRecipientId,
      }
    });

    res.json({ success: true, pod, swapRequest: validRequest });
  });

  // 12.2 Notification System Endpoints
  app.get(['/api/notifications', '/notifications'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    try {
      await syncPodsFromFirestore();
    } catch (e) {}
    try {
      await syncSwapRequestsFromFirestore();
    } catch (e) {}
    try {
      await syncNotificationsFromFirestore();
    } catch (e) {}

    const userNotifs = notifications.filter(n => isNotificationForUser(n, user));
    const unreadCount = userNotifs.filter(n => !n.isRead).length;

    res.json({
      notifications: userNotifs,
      unreadCount,
    });
  });

  app.post(['/api/notifications/:id/read', '/notifications/:id/read'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    const { id } = req.params;
    const notif = notifications.find(n => n.id === id && isNotificationForUser(n, user));
    if (notif) {
      notif.isRead = true;
      saveNotificationsToDisk();
    }

    const userNotifs = notifications.filter(n => isNotificationForUser(n, user));
    const unreadCount = userNotifs.filter(n => !n.isRead).length;

    res.json({ success: true, notification: notif, unreadCount });
  });

  app.post(['/api/notifications/read-all', '/notifications/read-all'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    for (const n of notifications) {
      if (isNotificationForUser(n, user)) {
        n.isRead = true;
      }
    }
    saveNotificationsToDisk();

    res.json({ success: true, unreadCount: 0 });
  });

  app.delete(['/api/notifications/:id', '/notifications/:id'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    const { id } = req.params;
    notifications = notifications.filter(n => !(n.id === id && isNotificationForUser(n, user)));
    saveNotificationsToDisk();

    res.json({ success: true });
  });

  app.post(['/api/notifications/:id/delete', '/notifications/:id/delete'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    const { id } = req.params;
    notifications = notifications.filter(n => !(n.id === id && isNotificationForUser(n, user)));
    saveNotificationsToDisk();

    res.json({ success: true });
  });

  // 13. Perks Marketplace
  // ---------- Premium perks: unlocked by good standing in a pod (src/server/premium.ts) ----------
  const premiumStatus = (user: User | null | undefined): PremiumStatus =>
    premiumStanding(user?.id, { pods, deposits, railTransfersForPod: podTransfers });
  const withPremium = (user: User) => ({ ...user, premium: premiumStatus(user) });
  const perkTier = (perk: Perk): PerkTier => perk.tier || 'STANDARD';

  app.get('/api/perks', (req: Request, res: Response) => {
    const viewer = getCurrentUser(req);
    const premium = premiumStatus(viewer);
    const { category, search } = req.query;
    let filtered = perks.filter(p => p.status === 'APPROVED');

    if (category && category !== 'All') {
      filtered = filtered.filter(p => p.category === category);
    }

    if (search) {
      const q = (search as string).toLowerCase();
      filtered = filtered.filter(p => 
        p.title.toLowerCase().includes(q) || 
        p.provider.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    }

    // Redemption codes/links are a member benefit, revealed through /api/perks/redeem.
    res.json(filtered.map(({ redemptionData: _code, partnerEmail: _email, partnerNotes: _notes, ...publicPerk }) => ({
      ...publicPerk,
      tier: perkTier(publicPerk as Perk),
      locked: perkTier(publicPerk as Perk) === 'PREMIUM' && !premium.active,
    })));
  });

  app.post('/api/perks/redeem', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const { perkId } = req.body;

    const perk = perks.find(p => p.id === perkId);
    if (!perk || perk.status !== 'APPROVED') return res.status(404).json({ error: 'Perk not found' });

    if (perkTier(perk) === 'PREMIUM' && !premiumStatus(users.find(u => u && u.id === user.id) || user).active) {
      return res.status(403).json({
        error: 'PREMIUM_REQUIRED',
        message: `This is a premium perk. It unlocks once you've made ${PREMIUM_ON_TIME_REQUIRED} weekly deposits on time in an active pod.`,
        premium: premiumStatus(user),
      });
    }

    const existingRedemption = redemptions.find(r => r.userId === user.id && r.perkId === perk.id);
    if (existingRedemption) {
      return res.json({ success: true, redemption: existingRedemption, perk });
    }

    perk.redeemedCount += 1;

    const redemption: Redemption = {
      id: newLedgerId('red'),
      userId: user.id,
      perkId: perk.id,
      perkTitle: perk.title,
      codeOrLink: perk.redemptionData,
      redeemedAt: new Date().toISOString(),
    };

    redemptions.unshift(redemption);

    res.json({
      success: true,
      redemption,
      perk,
    });
  });

  // Demo/test only: simulate an employer or gig-platform deposit landing in the member's
  // MutualPool account. In production this happens through the Column webhook.
  app.post('/api/platform/demo/earnings-deposit', (req: Request, res: Response) => {
    if (!DEMO_MODE) return res.status(404).json({ error: 'NOT_FOUND' });
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
    if (!(amount > 0) || amount > 10000) return res.status(400).json({ error: 'INVALID_AMOUNT' });
    let target = users.find(u => u && u.id === user.id);
    if (!target) { target = user; users.push(target); }
    creditLedger(target, amount);
    target.earningsDeposit = {
      lastAt: new Date().toISOString(),
      lastAmountUsd: amount,
      count: (target.earningsDeposit?.count || 0) + 1,
      lastSource: String(req.body?.source || 'Demo employer').slice(0, 60),
    };
    saveUsersToDisk();
    res.json({ success: true, user: withPremium(target) });
  });

  // Partners may submit offers with or without an account. Submissions are always
  // PENDING admin review, and never create, link to or return user accounts.
  app.post(['/api/perks/submit', '/perks/submit'], publicFormRateLimiter, (req: Request, res: Response) => {
    try {
      const user = getCurrentUser(req);
      const body = req.body || {};
      const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

      const title = text(body.title, 140);
      const category = text(body.category, 60);
      if (!title || !category) {
        return res.status(400).json({ error: 'Title and category are required.' });
      }
      const effectiveEmail = text(body.partnerEmail, 254) || text(body.guestEmail, 254) || '';
      if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail)) {
        return res.status(400).json({ error: 'A valid contact email is required.' });
      }
      const finalProvider = text(body.provider, 120) || text(body.guestDisplayName, 120) || (user ? user.displayName : '') || effectiveEmail || 'Community Partner';
      const httpsUrl = (v: unknown) => {
        const url = text(v, 2048);
        return url && /^https:\/\//i.test(url) ? url : undefined;
      };

      const newPerk: Perk = {
        id: `perk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        title,
        category: category as Perk['category'],
        provider: finalProvider,
        description: text(body.description, 2000) || '',
        valueBadge: text(body.valueBadge, 80) || 'Special Member Discount',
        redemptionType: body.redemptionType === 'LINK' ? 'LINK' : (text(body.redemptionType, 20) as Perk['redemptionType']) || 'CODE',
        redemptionData: text(body.redemptionData, 500) || 'PENDING_APPROVAL',
        eligibility: text(body.eligibility, 300) || 'All verified members',
        submittedBy: user ? user.displayName : (effectiveEmail || finalProvider),
        submittedByUserId: user ? user.id : 'usr_guest',
        partnerEmail: effectiveEmail || user?.email,
        partnerNotes: text(body.partnerNotes, 2000),
        status: 'PENDING',
        iconName: 'Gift',
        imageUrl: httpsUrl(body.imageUrl),
        logoUrl: httpsUrl(body.logoUrl),
        redeemedCount: 0,
      };

      perks.unshift(newPerk);

      addAuditLog(
        undefined,
        user ? user.id : 'usr_guest',
        user ? user.displayName : finalProvider,
        'PERK_CREATED' as any,
        `Partner/User submitted perk offer: "${title}" (${finalProvider}) - Status: PENDING`,
        { perkId: newPerk.id, title, provider: finalProvider, status: 'PENDING' }
      );

      return res.json({
        success: true,
        perk: newPerk,
        createdAccount: false,
        message: 'Partner benefit offer submitted successfully! An Admin will review and approve it shortly.',
      });
    } catch (err) {
      console.error('[/api/perks/submit] error:', err);
      return res.status(500).json({ error: 'Failed to submit perk offer. Please check your submission and try again.' });
    }
  });

  app.get('/api/perks/my-offers', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const isAdmin = checkIsAdmin(req);
    res.json(perks.filter(p => isAdmin || p.submittedByUserId === user.id));
  });

  // Which languages members use: guides which translations to add next.
  app.get('/api/admin/language-stats', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }
    const count = (pick: (u: User) => string | undefined) => {
      const counts: Record<string, number> = {};
      for (const u of users) {
        const v = u && pick(u);
        if (v) counts[v] = (counts[v] || 0) + 1;
      }
      return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([language, members]) => ({ language, members }));
    };
    const traditions: Record<string, number> = {};
    for (const u of users) {
      if (u?.traditionId) traditions[u.traditionId] = (traditions[u.traditionId] || 0) + 1;
    }
    res.json({
      totalMembers: users.filter(Boolean).length,
      appLanguage: count(u => u.preferredLanguage),
      deviceLanguage: count(u => u.browserLanguage),
      traditions: Object.entries(traditions).sort((a, b) => b[1] - a[1]).map(([traditionId, members]) => ({ traditionId, members })),
    });
  });

  app.get('/api/admin/perks/pending', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }
    res.json(perks.filter(p => p.status === 'PENDING'));
  });

  app.get('/api/admin/perks/all', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }
    res.json(perks);
  });

  app.post('/api/admin/perks', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }

    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'User context required.' });

    const { title, category, provider, description, valueBadge, redemptionType, redemptionData, eligibility, status, partnerEmail, partnerNotes, imageUrl, logoUrl } = req.body;

    if (!title || !category || !provider) {
      return res.status(400).json({ error: 'Title, category, and provider are required.' });
    }

    const newPerk: Perk = {
      id: `perk_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      title,
      category,
      provider,
      description: description || '',
      valueBadge: valueBadge || 'Verified Partner Offer',
      redemptionType: redemptionType || 'CODE',
      redemptionData: redemptionData || 'PARTNER-PERK-VIP',
      eligibility: eligibility || 'All verified members',
      submittedBy: user.displayName || 'Site Admin',
      status: status || 'APPROVED',
      iconName: 'Sparkles',
      imageUrl: imageUrl || undefined,
      logoUrl: logoUrl || undefined,
      redeemedCount: 0,
      partnerEmail,
      partnerNotes,
    };

    perks.unshift(newPerk);

    addAuditLog(
      undefined,
      user.id,
      user.displayName,
      'PERK_CREATED' as any,
      `Admin added new verified partner perk: "${title}" (${provider})`,
      { perkId: newPerk.id, title, provider }
    );

    res.status(201).json({ success: true, perk: newPerk });
  });

  app.put('/api/admin/perks/:id', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }

    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'User context required.' });

    const perk = perks.find(p => p.id === req.params.id);
    if (!perk) return res.status(404).json({ error: 'Perk not found' });

    const { title, category, provider, description, valueBadge, redemptionType, redemptionData, eligibility, status, partnerEmail, partnerNotes, imageUrl, logoUrl } = req.body;

    if (title !== undefined) perk.title = title;
    if (category !== undefined) perk.category = category;
    if (provider !== undefined) perk.provider = provider;
    if (description !== undefined) perk.description = description;
    if (valueBadge !== undefined) perk.valueBadge = valueBadge;
    if (redemptionType !== undefined) perk.redemptionType = redemptionType;
    if (redemptionData !== undefined) perk.redemptionData = redemptionData;
    if (eligibility !== undefined) perk.eligibility = eligibility;
    if (status !== undefined) perk.status = status;
    if (partnerEmail !== undefined) perk.partnerEmail = partnerEmail;
    if (partnerNotes !== undefined) perk.partnerNotes = partnerNotes;
    if (imageUrl !== undefined) perk.imageUrl = imageUrl;
    if (logoUrl !== undefined) perk.logoUrl = logoUrl;

    addAuditLog(
      undefined,
      user.id,
      user.displayName,
      'PERK_UPDATED' as any,
      `Admin updated partner perk details for "${perk.title}" (${perk.provider})`,
      { perkId: perk.id, title: perk.title, status: perk.status }
    );

    res.json({ success: true, perk });
  });

  app.post('/api/admin/perks/:id/status', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'User context required.' });

    const perk = perks.find(p => p.id === req.params.id);
    if (!perk) return res.status(404).json({ error: 'Perk not found' });

    const isAdmin = checkIsAdmin(req);
    const isOwner = perk.submittedByUserId === user.id;

    if (!isAdmin && !isOwner) {
      return res.status(403).json({ error: 'Access denied. You can only manage your own partner perk offers.' });
    }

    const { status } = req.body; // 'APPROVED' | 'PENDING' | 'REJECTED' | 'SUSPENDED'
    if (!['APPROVED', 'PENDING', 'REJECTED', 'SUSPENDED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    // Owners can pause their own offer; publishing or rejecting requires an admin.
    if (!isAdmin && status !== 'SUSPENDED' && !(status === 'PENDING' && perk.status === 'SUSPENDED')) {
      return res.status(403).json({ error: 'Only an administrator can approve or reject perk offers.' });
    }

    perk.status = status;

    addAuditLog(
      undefined,
      user.id,
      user.displayName,
      'PERK_STATUS_CHANGED' as any,
      `Perk status changed for "${perk.title}" to ${status} by ${isAdmin ? 'Admin' : 'Partner'}`,
      { perkId: perk.id, status }
    );

    res.json({ success: true, perk });
  });

  app.post('/api/admin/perks/:id/approve', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }

    const perk = perks.find(p => p.id === req.params.id);
    if (!perk) return res.status(404).json({ error: 'Perk not found' });

    perk.status = 'APPROVED';
    res.json({ success: true, perk });
  });

  app.delete('/api/admin/perks/:id', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }

    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'User context required.' });

    const idx = perks.findIndex(p => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Perk not found' });

    const removed = perks.splice(idx, 1)[0];

    addAuditLog(
      undefined,
      user.id,
      user.displayName,
      'PERK_DELETED' as any,
      `Admin deleted partner perk "${removed.title}" (${removed.provider}) from marketplace`,
      { perkId: removed.id, title: removed.title }
    );

    res.json({ success: true, removedPerkId: req.params.id });
  });

  // 14. Immutable Audit Logs
  app.get('/api/audit-logs', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const isAdmin = checkIsAdmin(req);
    const { podId } = req.query;
    if (podId) {
      const pod = pods.find(p => p.id === podId);
      if (!isAdmin && !(pod && (isPodMember(pod, user) || isPodCreator(pod, user)))) {
        return res.status(403).json({ error: 'NOT_A_MEMBER', message: 'You are not a member of this pod.' });
      }
      return res.json(auditLogs.filter(l => l.podId === podId));
    }
    res.json(isAdmin ? auditLogs : auditLogs.filter(l => l.actorId === user.id));
  });

  // 15. Stripe webhook. Every event must carry a valid signature over the raw
  // body; this is the only place real money is credited to member ledgers.
  // Returns false when the event could not be applied yet (Stripe should retry).
  function creditTopup(paymentId: string, userId: string | undefined, amountUsd: number, source: string, paymentIntentId?: string): boolean {
    if (!userId || !Number.isFinite(amountUsd) || amountUsd <= 0) {
      console.error(`[Stripe Webhook] ${source} ${paymentId} is missing userId/amount metadata; not credited.`);
      return true; // malformed for good: retrying will not help
    }
    if (processedPayments.some(p => p.id === paymentId)) return true;
    const target = users.find(u => u && u.id === userId);
    if (!target) {
      console.error(`[Stripe Webhook] ${source} ${paymentId} references unknown user ${userId}; will retry.`);
      return false;
    }
    const amount = roundCents(amountUsd);
    creditLedger(target, amount);
    mv(PLATFORM('operating'), MEMBER(target.id), amount, 'TOPUP', `Card top-up via Stripe (${source})`, { userId: target.id, stripeRef: paymentId });
    processedPayments.push({ id: paymentId, userId, amountUsd: amount, processedAt: new Date().toISOString(), ...(paymentIntentId ? { paymentIntentId } : {}) } as any);
    saveUsersToDisk();
    addAuditLog(undefined, target.id, target.displayName, 'TREASURY_TOPUP' as any,
      `Treasury top-up of $${amount.toFixed(2)} confirmed by Stripe (${paymentId}).`, { paymentId, amount, source });
    createNotification({
      userId: target.id,
      type: 'DEPOSIT_CONFIRMED',
      title: 'Funds added',
      message: `$${amount.toFixed(2)} was added to your Treasury balance.`,
    } as any);
    return true;
  }

  function applyConnectAccountUpdate(account: any): void {
    const target = users.find(u => u?.treasury?.stripeAccountId === account?.id);
    if (!target) return;
    const ready = Boolean(account.details_submitted && account.payouts_enabled && account.capabilities?.transfers === 'active');
    const wasVerified = target.kycStatus === 'VERIFIED';
    target.kycStatus = ready ? 'VERIFIED' : (account.details_submitted ? 'PENDING' : target.kycStatus);
    if (ready && !wasVerified) {
      createNotification({ userId: target.id, type: 'STATUS_CHANGE', title: 'Your identity is verified', message: "Thanks: your identity is verified. You can now create and join pods on MutualPool." });
    }
    if (ready && !target.kycVerifiedAt) target.kycVerifiedAt = new Date().toISOString();
    target.treasury.status = (ready ? 'ACTIVE' : 'PENDING_REQUIREMENTS') as User['treasury']['status'];
    target.treasury.fdicPassThroughEligible = false;
    const bank = account.external_accounts?.data?.find((x: any) => x?.object === 'bank_account');
    const fingerprints = (account.external_accounts?.data || [])
      .map((x: any) => x?.fingerprint)
      .filter((f: unknown): f is string => typeof f === 'string' && f.length > 0);
    if (fingerprints.length) {
      target.identityFingerprints = Array.from(new Set([...(target.identityFingerprints || []), ...fingerprints]));
    }
    if (bank) {
      target.externalBank = {
        bankName: bank.bank_name || 'Bank account',
        last4: bank.last4 || '',
        routingNumber: '',
        accountType: 'CHECKING',
        status: 'LINKED',
        linkedAt: target.externalBank?.linkedAt || new Date().toISOString(),
      } as User['externalBank'];
    }
    saveUsersToDisk();
  }

  app.post('/api/webhooks/stripe', async (req: Request, res: Response) => {
    const sig = req.headers['stripe-signature'];
    // Account (platform) and Connect webhook endpoints each have their own secret.
    const secrets = [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter(Boolean) as string[];
    const rawBody: Buffer | undefined = (req as any).rawBody;

    if (secrets.length === 0 || !sig || !rawBody) {
      return res.status(400).send('Webhook Error: missing signature or webhook secret');
    }
    let event: any = null;
    for (const secret of secrets) {
      try {
        event = getStripe().webhooks.constructEvent(rawBody, sig as string, secret);
        break;
      } catch {
        // try the next secret
      }
    }
    if (!event) {
      console.error('[Stripe Webhook] Signature verification failed');
      return res.status(400).send('Webhook Error: invalid signature');
    }

    try {
      const obj = event.data?.object || {};
      let applied = true;
      switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded':
          if (obj.metadata?.kind === 'treasury_topup' && obj.payment_status === 'paid') {
            applied = creditTopup(obj.id, obj.metadata.userId, Number(obj.metadata.depositAmountUsd), 'checkout.session', typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id);
          } else if (obj.metadata?.kind === 'fee_billing' && obj.mode === 'setup' && obj.setup_intent) {
            const si = typeof obj.setup_intent === 'object' ? obj.setup_intent : (DEMO_MODE ? null : await retrieveSetupIntentForSession(obj.id, 'fee_billing'));
            if (si) await applyFeeBillingSetup(si);
          } else if (obj.metadata?.kind === 'debit_mandate' && obj.mode === 'setup' && obj.setup_intent) {
            const si = typeof obj.setup_intent === 'object' ? obj.setup_intent : (DEMO_MODE ? null : await retrieveSetupIntentForSession(obj.id));
            if (si) await applyDebitMandateSetup(si);
          }
          break;
        case 'setup_intent.succeeded':
        case 'setup_intent.setup_failed':
        case 'setup_intent.canceled':
          if (obj.metadata?.kind === 'fee_billing') {
            await applyFeeBillingSetup(obj);
          } else if (obj.metadata?.kind === 'debit_mandate' || users.some(u => u && u.stripeCustomerId && u.stripeCustomerId === obj.customer)) {
            await applyDebitMandateSetup(obj);
          }
          break;
        case 'mandate.updated':
          if (obj.status === 'inactive' && obj.id) {
            if (!feeMandateRevoked(obj.id)) markMandateRevoked(obj.id);
          }
          break;
        case 'payment_intent.succeeded':
          if (obj.metadata?.kind === 'treasury_topup') {
            applied = creditTopup(obj.id, obj.metadata.userId, Number(obj.metadata.depositAmountUsd), 'payment_intent');
          } else if (obj.metadata?.kind === 'ach_default_collection') {
            applied = settleAchCollection(obj.id, 'SUCCEEDED');
          } else if (obj.metadata?.kind === 'direct_pay_fees') {
            applied = settleFeeCharge(obj.id, 'SUCCEEDED');
          } else if (obj.metadata?.kind === 'safety_net') {
            applied = settleSafetyNetCharge(obj.id, 'SUCCEEDED');
          }
          break;
        case 'payment_intent.payment_failed':
        case 'payment_intent.canceled':
          if (obj.metadata?.kind === 'ach_default_collection') {
            applied = settleAchCollection(obj.id, 'FAILED', obj.last_payment_error?.message || obj.cancellation_reason || event.type);
          } else if (obj.metadata?.kind === 'direct_pay_fees') {
            applied = settleFeeCharge(obj.id, 'FAILED', obj.last_payment_error?.message || obj.cancellation_reason || event.type);
          } else if (obj.metadata?.kind === 'safety_net') {
            applied = settleSafetyNetCharge(obj.id, 'FAILED', obj.last_payment_error?.message || obj.cancellation_reason || event.type);
          }
          break;
        case 'charge.dispute.created':
        case 'charge.refunded':
          if (obj.payment_intent && isSafetyNetCharge(String(obj.payment_intent))) {
            // Our own refunds are already recorded; anything else goes to an admin.
            applied = safetyNetChargeReversed(String(obj.payment_intent), event.type, Number(event.type === 'charge.refunded' ? obj.amount_refunded : obj.amount) / 100, obj.reason);
          } else if (obj.payment_intent && isFeeCharge(String(obj.payment_intent))) {
            // A fee charge was refunded or disputed: the fees are owed again.
            applied = settleFeeCharge(String(obj.payment_intent), 'FAILED', obj.reason || event.type);
          } else if (obj.payment_intent && achCollections.some(c => c.stripePaymentIntentId === obj.payment_intent)) {
            applied = settleAchCollection(String(obj.payment_intent), 'RETURNED', obj.reason || event.type);
          } else if (obj.payment_intent) {
            // A card top-up was refunded or charged back: take the money back out
            // of the ledger and hold the account until an admin reviews it.
            applied = reverseTopup(String(obj.payment_intent), event.type === 'charge.refunded' ? Number(obj.amount_refunded) / 100 : Number(obj.amount) / 100, event.type, obj.reason);
          }
          break;
        case 'account.updated':
          applyConnectAccountUpdate(obj);
          break;
        default:
          break;
      }
      if (!applied) {
        return res.status(500).json({ error: 'WEBHOOK_NOT_APPLIED' });
      }
    } catch (whErr) {
      // Let Stripe retry: the handlers are idempotent.
      console.error('[Stripe Webhook] Error in event handler:', whErr);
      return res.status(500).json({ error: 'WEBHOOK_HANDLER_FAILED' });
    }

    // Only acknowledge once the credit is durable; otherwise Stripe retries.
    if (!(await persistNow())) {
      return res.status(500).json({ error: 'WEBHOOK_PERSIST_FAILED' });
    }
    res.json({ received: true });
  });

  // 16. Operations & Member Recovery: Delinquency & Missed Deposit Auto-Deduction Engine
  app.post(['/api/admin/delinquency/handle', '/api/pods/:podId/recover-missed-deposit'], (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized: User session required' });
    const podId = req.params.podId || req.body.podId;
    const { memberUserId, actionChoice = 'COVER_GAP' } = req.body; // actionChoice: 'GRACE_PERIOD' | 'COVER_GAP' | 'REMOVE'

    const pod = pods.find(p => p.id === podId);
    if (!pod) return res.status(404).json({ error: 'Pod not found' });

    // Admins can take any action. A pod creator may only grant a grace period;
    // deductions, platform escrow draws and removals are operations decisions.
    const isAdmin = checkIsAdmin(req);
    const isCreatorGrace = pod.createdBy === user.id && actionChoice === 'GRACE_PERIOD';
    if (!isAdmin && !isCreatorGrace) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Only an administrator can take this delinquency action.' });
    }
    if (!['GRACE_PERIOD', 'COVER_GAP', 'REMOVE'].includes(actionChoice)) {
      return res.status(400).json({ error: 'INVALID_ACTION', message: 'actionChoice must be GRACE_PERIOD, COVER_GAP or REMOVE.' });
    }
    // Direct Pay: MutualPool holds no money, so it can't cover a member's week.
    if (isDirectPod(pod) && actionChoice === 'COVER_GAP') {
      return res.status(409).json({ error: 'DIRECT_PAY_POD', message: "Members of this pod pay each other directly, so MutualPool can't cover a missed week." });
    }

    const member = pod.members.find(m => m.userId === memberUserId);
    if (!member) return res.status(404).json({ error: 'Member not found in this pod' });

    // Direct Pay: the same consequences as the automatic removal, never the wallet's.
    if (isDirectPod(pod) && actionChoice === 'REMOVE' && pod.status !== 'FORMING') {
      if (pod.status !== 'ACTIVE') return res.status(409).json({ error: 'POD_NOT_RUNNING', message: 'Members can only be removed before a pod starts or while it is running.' });
      const problem = adminRemovalProblem(pod, member, openDirectDefaults(pod, member.userId).length > 0);
      if (problem) return res.status(409).json(problem);
      const removal = adminRemoveDirectMember(pod, member, user, new Date());
      savePodsToDisk();
      saveUsersToDisk();
      return res.json({ success: true, outcome: 'MEMBER_REMOVED', balanceDeducted: 0, welcomeMatchUsed: 0, removedFromPod: true, podListedPublicly: false, pod, ...removal });
    }

    const memberUser = users.find(u => u.id === memberUserId);
    const requiredDeposit = pod.depositTier || 20;

    let outcome = 'RESOLVED';
    let balanceDeducted = 0;
    let welcomeMatchUsed = 0;
    let removedFromPod = false;
    let podListedPublicly = false;

    if (actionChoice === 'GRACE_PERIOD') {
      member.delinquencyStatus = 'GRACE_PERIOD';
      outcome = 'GRACE_PERIOD_GRANTED';

      addAuditLog(
        pod.id,
        user.id,
        user.displayName,
        'DELINQUENCY_HANDLED',
        `Granted 24-hour grace period to ${member.displayName} for missed deposit in pod "${pod.name}".`,
        { memberUserId, actionChoice }
      );
    } else if (actionChoice === 'REMOVE') {
      // Direct removal. A member leaving after taking the pot owes the rest of their deposits.
      const removalDefault = recordRemovalDefault(pod, member, 'ADMIN_REMOVE');
      // Creator pools: hold the slot for the next follower (or refund a seat in
      // a pod that hasn't started); the pod is never listed publicly.
      const creatorOutcome = pod.creatorPoolId ? removeCreatorPodMember(pod, member) : null;
      if (!creatorOutcome) removeMemberFromRotation(pod, memberUserId);
      if (removalDefault) restrictAccount(memberUser, removalDefault);
      // Direct Pay pods are invite-only: one that is still filling stays private.
      if (!creatorOutcome && !isDirectPod(pod)) {
        pod.podType = 'OPEN_POD';
        pod.isPrioritizedForReplacement = true;
        pod.replacementVacanciesCount = (pod.replacementVacanciesCount || 0) + 1;
        podListedPublicly = true;
      }
      removedFromPod = true;
      outcome = 'MEMBER_REMOVED';

      addAuditLog(
        pod.id,
        user.id,
        user.displayName,
        'MEMBER_REMOVED',
        creatorOutcome
          ? `Removed member ${member.displayName} from creator pod "${pod.name}". ${creatorRemovalText(creatorOutcome)}`
          : `Removed member ${member.displayName} from pod "${pod.name}" per mutual agreement.${podListedPublicly ? ' Pod is now publicly listed as Open Pod with replacement priority.' : ''}`,
        { memberUserId, actionChoice, remainingMembers: pod.memberCount }
      );
    } else if (actionChoice === 'COVER_GAP') {
      // Step 1: Check account balance (MutualPool account / daily wage supplement earnings)
      const currentBalance = memberUser?.treasury?.balanceUsd || 0;

      const existingDefault = findOpenDefault(pod.id, memberUserId, pod.currentCycleWeek || 1);
      if (currentBalance >= requiredDeposit) {
        // Case A: Account balance is SUFFICIENT to cover full deposit
        balanceDeducted = requiredDeposit;
        if (memberUser) debitLedger(memberUser, requiredDeposit);
        if (existingDefault) {
          // The sweep already bridged/recorded this week: the deduction repays it.
          applyDefaultRecovery(existingDefault, requiredDeposit, 'MEMBER_BALANCE', 'admin_cover_gap');
        } else {
          pod.currentWeeklyCollected = (pod.currentWeeklyCollected || 0) + requiredDeposit;
        }
        member.delinquencyStatus = 'CLEAN';
        outcome = 'FULL_BALANCE_DEDUCTED';

        // Record deposit
        const newDeposit: Deposit = {
          id: newLedgerId('dep_autodeduct'),
          membershipId: member.id,
          podId: pod.id,
          cycleId: `cyc_w${pod.currentCycleWeek || 1}`,
          userId: member.userId,
          userName: member.displayName,
          amount: requiredDeposit,
          stripePaymentId: newLedgerId('ledger_autodeduct'),
          status: 'COMPLETE',
          createdAt: new Date().toISOString(),
        };
        deposits.unshift(newDeposit);

        addAuditLog(
          pod.id,
          user.id,
          user.displayName,
          'DEPOSIT_COMPLETED',
          `💳 Full missed deposit of $${requiredDeposit.toFixed(2)} auto-deducted directly from ${member.displayName}'s account balance. Delinquency resolved and member remains active in pod "${pod.name}".`,
          { memberUserId, balanceDeducted, remainingBalance: memberUser?.treasury?.balanceUsd }
        );

        createNotification({
          userId: member.userId,
          type: 'DEPOSIT_DUE',
          title: 'Weekly Deposit Auto-Deducted',
          message: `$${requiredDeposit.toFixed(2)} full weekly deposit was successfully deducted from your account balance for pod "${pod.name}". Your rotation standing is CLEAN.`,
          podId: pod.id,
        });
      } else {
        // Case B: Account balance is INSUFFICIENT to cover full deposit
        // Available balance is deducted first, then Welcome Match Credited covers the remainder
        balanceDeducted = roundCents(Math.max(0, currentBalance));
        if (memberUser && balanceDeducted > 0) debitLedger(memberUser, balanceDeducted);

        let systemEscrowUsed = 0;
        if (existingDefault) {
          // The sweep already recorded the miss. The member's balance repays it;
          // platform escrow covers whatever is still missing from this week's pot.
          if (balanceDeducted > 0) applyDefaultRecovery(existingDefault, balanceDeducted, 'MEMBER_BALANCE', 'admin_cover_gap');
          const potStillShort = roundCents(Math.max(0, (existingDefault.potShortfallUsd || 0) - Math.max(0, (existingDefault.recoveredUsd || 0) - (existingDefault.escrowCoveredUsd || 0) - (existingDefault.bufferCoveredUsd || 0))));
          if (potStillShort > 0 && pod.status === 'ACTIVE' && pod.currentCycleWeek === existingDefault.cycleWeek) {
            systemEscrowUsed = potStillShort;
            pod.systemEscrowActive = true;
            pod.systemEscrowDrawnUsd = roundCents((pod.systemEscrowDrawnUsd || 0) + systemEscrowUsed);
            mv(PLATFORM('escrow'), POD(pod.id), systemEscrowUsed, 'ESCROW_BRIDGE', 'System escrow covered a missed deposit', { podId: pod.id, userId: memberUserId, cycleWeek: pod.currentCycleWeek || 1 });
            pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + systemEscrowUsed);
            existingDefault.potShortfallUsd = roundCents(existingDefault.potShortfallUsd - systemEscrowUsed);
            existingDefault.escrowCoveredUsd = roundCents((existingDefault.escrowCoveredUsd || 0) + systemEscrowUsed);
            refreshDefaultStatus(existingDefault);
          }
          welcomeMatchUsed = 0;
        } else {
          const remainder = requiredDeposit - balanceDeducted;
          const availableWelcomeMatch = pod.contingencyBufferUsd || 0;
          welcomeMatchUsed = Math.min(remainder, availableWelcomeMatch);
          pod.contingencyBufferUsd = Math.max(0, availableWelcomeMatch - welcomeMatchUsed);

          // System Liquidity Escrow Account advances any remaining uncovered gap
          systemEscrowUsed = Math.max(0, remainder - welcomeMatchUsed);
          if (systemEscrowUsed > 0) {
            pod.systemEscrowActive = true;
            pod.systemEscrowDrawnUsd = (pod.systemEscrowDrawnUsd || 0) + systemEscrowUsed;
          }

          pod.currentWeeklyCollected = (pod.currentWeeklyCollected || 0) + requiredDeposit;
        }

        // Record deposit with split metadata
        const newDeposit: Deposit = {
          id: newLedgerId('dep_split'),
          membershipId: member.id,
          podId: pod.id,
          cycleId: `cyc_w${pod.currentCycleWeek || 1}`,
          userId: member.userId,
          userName: member.displayName,
          amount: requiredDeposit,
          stripePaymentId: newLedgerId('ledger_split_wm'),
          status: 'COMPLETE',
          createdAt: new Date().toISOString(),
        };
        deposits.unshift(newDeposit);

        // Check if the defaulting member is the Pod Creator
        const isCreatorDefaulting = pod.createdBy === memberUserId;

        // ENFORCEMENT: Welcome Match Credited / Escrow kicked in due to insufficient user balance
        // The user must be taken off the Pod due to missed payment/deposit, and Pod is publicly listed.
        // What the platform fronted, and the deposits still owed if they already took the pot, become a reported default.
        recordDepositDefault({
          pod,
          member,
          trigger: 'ADMIN_COVER_GAP',
          bufferCoveredUsd: welcomeMatchUsed,
          escrowCoveredUsd: existingDefault ? 0 : systemEscrowUsed,
          remainingObligationUsd: member.hasReceivedPayout ? remainingObligationUsd(pod, memberUserId) : 0,
          memberRemoved: true,
        });
        const creatorOutcome = pod.creatorPoolId ? removeCreatorPodMember(pod, member) : null;
        if (!creatorOutcome) {
          removeMemberFromRotation(pod, memberUserId);
          pod.podType = 'OPEN_POD';
          pod.isPrioritizedForReplacement = true;
          pod.replacementVacanciesCount = (pod.replacementVacanciesCount || 0) + 1;
          podListedPublicly = true;
        }
        removedFromPod = true;
        outcome = 'WELCOME_MATCH_REMAINDER_APPLIED_MEMBER_REMOVED';

        if (isCreatorDefaulting) {
          // Autonomous AI Custodian / System Stewardship immediately takes over
          pod.stewardshipMode = 'AUTONOMOUS_AI';
          pod.managedBy = 'SYSTEM_AI';
          pod.stewardName = '🤖 Lainie (Autonomous System Custodian)';
          pod.systemEscrowActive = true;
          pod.creatorDefaultedAt = new Date().toISOString();

          addAuditLog(
            pod.id,
            'usr_system_escrow_liquidity',
            '🤖 Lainie (Autonomous System Custodian)',
            'AUTONOMOUS_STEWARDSHIP_ACTIVATED',
            `🛡️ Autonomous AI Custodian Protocol Activated: Pod Creator ${member.displayName} defaulted on deposit and was removed. System Stewardship (Lainie) and the Platform System Deposits Escrow Account have taken over. All weekly deposits and payouts will continue with 100% platform-backed liquidity.`,
            { creatorUserId: memberUserId, systemEscrowUsed, remainingBuffer: pod.contingencyBufferUsd }
          );

          // Notify all remaining members that AI Custodian has assumed stewardship
          pod.members.forEach((m) => {
            createNotification({
              userId: m.userId,
              type: 'STATUS_CHANGE',
              title: '🤖 Autonomous AI Custodian Active',
              message: `The Pod Creator defaulted on a deposit. The system (Lainie AI Custodian) has autonomously taken over Pod stewardship. All weekly deposits and payouts are 100% secured by the System Deposits Escrow Account.`,
              podId: pod.id,
            });
          });
        }

        addAuditLog(
          pod.id,
          user.id,
          user.displayName,
          'CONTINGENCY_BUFFER_USED',
          `🛡️ Missed Deposit Resolution: $${balanceDeducted.toFixed(2)} deducted from ${member.displayName}'s balance; remainder $${welcomeMatchUsed.toFixed(2)} covered by Welcome Match Contingency Reserve ${systemEscrowUsed > 0 ? `+ $${systemEscrowUsed.toFixed(2)} drawn from System Deposits Escrow` : ''} (remaining buffer: $${pod.contingencyBufferUsd.toFixed(2)}). Due to insufficient funds default, ${member.displayName} was removed from pod "${pod.name}"${pod.creatorPoolId ? '.' : ', and the pod is now publicly listed as an Open Pod with replacement priority.'}`,
          {
            memberUserId,
            balanceDeducted,
            welcomeMatchUsed,
            systemEscrowUsed,
            isCreatorDefaulting,
            remainingBuffer: pod.contingencyBufferUsd,
            removedFromPod: true,
            podListedPublicly: true,
          }
        );

        createNotification({
          userId: member.userId,
          type: 'STATUS_CHANGE',
          title: 'Removed from Pod - Insufficient Balance',
          message: `Your account balance ($${balanceDeducted.toFixed(2)}) was insufficient for your $${requiredDeposit.toFixed(2)} deposit in "${pod.name}". The remaining $${welcomeMatchUsed.toFixed(2)} was covered by the Welcome Match Reserve. You have been removed from the rotation${pod.creatorPoolId ? '.' : ' and the pod is now publicly listed for a replacement.'}`,
          podId: pod.id,
        });
      }
    }

    savePodsToDisk();
    saveUsersToDisk();

    res.json({
      success: true,
      outcome,
      balanceDeducted,
      welcomeMatchUsed,
      removedFromPod,
      podListedPublicly,
      pod,
      remainingBufferUsd: pod.contingencyBufferUsd,
    });
  });

  // Public contact form: stored, and emailed to support.
  app.post('/api/support/contact', publicFormRateLimiter, (req: Request, res: Response) => {
    const name = cleanText(req.body?.name, 120);
    const email = cleanText(req.body?.email, 254);
    const message = cleanText(req.body?.message, 4000);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'A valid email address and a message are required.' });
    }
    const user = getCurrentUser(req);
    const record: SupportMessage = { id: newLedgerId('support'), name: name || email, email, message, userId: user?.id, createdAt: new Date().toISOString() };
    supportMessages.unshift(record);
    if (supportMessages.length > 5000) supportMessages.length = 5000;
    requestFlush();
    sendEmail({
      to: process.env.SUPPORT_EMAIL || 'support@themutualpool.com',
      kind: 'support_contact',
      subject: `Support request from ${record.name}`,
      text: `From: ${record.name} <${email}>${user ? ` (user ${user.id})` : ''}\n\n${message}`,
      onChange: requestFlush,
    });
    res.json({ success: true });
  });

  // Operations review queue: money movements Stripe answered ambiguously, and
  // accounts on hold after a card reversal. Admins resolve them here after
  // checking the Stripe dashboard.
  app.get('/api/admin/reviews', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const nameOf = (id: string) => users.find(u => u && u.id === id)?.displayName || id;
    res.json({
      withdrawals: withdrawals.filter(w => w.status === 'NEEDS_REVIEW').map(w => ({ ...w, userName: nameOf(w.userId) })),
      collections: achCollections.filter(c => c.status === 'NEEDS_REVIEW').map(c => ({ ...c, userName: nameOf(c.userId) })),
      riskHolds: users.filter(u => u && u.riskHold).map(u => ({ userId: u.id, displayName: u.displayName, email: u.email, balanceUsd: roundCents(Number(u.treasury?.balanceUsd) || 0), ...u.riskHold })),
      supportMessages: supportMessages.slice(0, 50),
    });
  });

  // outcome COMPLETED: the transfer exists in Stripe (pass its id). FAILED: it does not; refund the ledger.
  app.post('/api/admin/withdrawals/:id/resolve', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const w = withdrawals.find(x => x.id === req.params.id);
    if (!w) return res.status(404).json({ error: 'NOT_FOUND' });
    if (w.status !== 'NEEDS_REVIEW') return res.status(400).json({ error: 'NOT_UNDER_REVIEW', message: `Withdrawal is ${w.status}.` });
    const outcome = req.body?.outcome;
    const member = users.find(u => u && u.id === w.userId);
    if (outcome === 'COMPLETED') {
      const transferId = cleanText(req.body?.stripeTransferId, 80);
      if (!transferId.startsWith('tr_')) return res.status(400).json({ error: 'TRANSFER_ID_REQUIRED', message: 'Enter the Stripe transfer id (tr_...) that paid this withdrawal.' });
      w.status = 'COMPLETED';
      w.stripeTransferId = transferId;
    } else if (outcome === 'FAILED') {
      w.status = 'FAILED';
      if (member) creditLedger(member, w.amountUsd);
    } else {
      return res.status(400).json({ error: 'INVALID_OUTCOME', message: 'outcome must be COMPLETED or FAILED.' });
    }
    w.updatedAt = new Date().toISOString();
    saveUsersToDisk();
    addAuditLog(undefined, admin.id, admin.displayName, 'TREASURY_WITHDRAWAL', `Resolved withdrawal ${w.id} ($${w.amountUsd.toFixed(2)}) under review as ${w.status}${w.stripeTransferId ? ` (${w.stripeTransferId})` : ' and refunded the balance'}.`, { withdrawalId: w.id, outcome: w.status });
    if (member) createNotification({ userId: member.id, type: 'STATUS_CHANGE', title: outcome === 'COMPLETED' ? 'Withdrawal confirmed' : 'Withdrawal reversed', message: outcome === 'COMPLETED' ? `Your $${w.amountUsd.toFixed(2)} withdrawal was confirmed with Stripe.` : `Your $${w.amountUsd.toFixed(2)} withdrawal did not go through; the amount is back in your balance.` });
    res.json({ success: true, withdrawal: w });
  });

  // outcome PROCESSING: Stripe shows the debit (pass its id; the webhook finishes it). FAILED: no debit exists.
  app.post('/api/admin/collections/:id/resolve', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const c = achCollections.find(x => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: 'NOT_FOUND' });
    if (c.status !== 'NEEDS_REVIEW') return res.status(400).json({ error: 'NOT_UNDER_REVIEW', message: `Collection is ${c.status}.` });
    const d = depositDefaults.find(x => x.id === c.defaultId);
    const outcome = req.body?.outcome;
    if (outcome === 'PROCESSING') {
      const piId = cleanText(req.body?.stripePaymentIntentId, 80);
      if (!piId.startsWith('pi_')) return res.status(400).json({ error: 'PAYMENT_INTENT_ID_REQUIRED', message: 'Enter the Stripe PaymentIntent id (pi_...) of the debit.' });
      c.status = 'PROCESSING';
      c.stripePaymentIntentId = piId;
      c.failureReason = undefined;
    } else if (outcome === 'FAILED') {
      c.status = 'FAILED';
    } else {
      return res.status(400).json({ error: 'INVALID_OUTCOME', message: 'outcome must be PROCESSING or FAILED.' });
    }
    c.updatedAt = new Date().toISOString();
    if (d) refreshDefaultStatus(d);
    requestFlush();
    addAuditLog(d?.podId, admin.id, admin.displayName, 'ACH_COLLECTION_INITIATED', `Resolved ACH collection ${c.id} under review as ${c.status}${c.stripePaymentIntentId ? ` (${c.stripePaymentIntentId})` : ''}.`, { collectionId: c.id, outcome: c.status });
    res.json({ success: true, collection: c });
  });

  app.post('/api/admin/users/:id/clear-hold', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const member = users.find(u => u && u.id === req.params.id);
    if (!member) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    if (!member.riskHold) return res.status(400).json({ error: 'NO_HOLD', message: 'This account is not on hold.' });
    const hold = member.riskHold;
    delete member.riskHold;
    saveUsersToDisk();
    addAuditLog(undefined, admin.id, admin.displayName, 'RISK_HOLD_CLEARED' as any, `Cleared account hold on ${member.displayName} (${hold.reason}; outstanding $${(hold.amountUsd || 0).toFixed(2)}). Note: ${cleanText(req.body?.note, 500, 'none')}`, { userId: member.id, hold });
    createNotification({ userId: member.id, type: 'STATUS_CHANGE', title: 'Account hold cleared', message: 'MutualPool has reviewed your account. Withdrawals and pods are available again.' });
    res.json({ success: true, user: member });
  });

  // 16b. Deposit defaults: every missed deposit and what is still owed, for admins.
  function defaultView(d: DepositDefault) {
    const member = users.find(u => u && u.id === d.userId);
    const mandate = member?.debitMandate;
    return {
      ...d,
      remainingUsd: defaultRemainingUsd(d),
      memberMandate: mandate ? { status: mandate.status, bankName: mandate.bankName, last4: mandate.last4 } : { status: 'NONE' },
      memberEmail: member?.email,
      memberBalanceUsd: roundCents(Number(member?.treasury?.balanceUsd) || 0),
      collections: achCollections.filter(c => c.defaultId === d.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  app.get('/api/admin/defaults', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }
    const all = depositDefaults.map(defaultView);
    const open = all.filter(d => d.status === 'OPEN' || d.status === 'COLLECTING');
    res.json({
      defaults: all,
      summary: {
        openCount: open.length,
        owedUsd: roundCents(open.reduce((sum, d) => sum + d.remainingUsd, 0)),
        recoveredUsd: roundCents(all.reduce((sum, d) => sum + (d.recoveredUsd || 0), 0)),
        payoutThenDefaultCount: open.filter(d => d.payoutReceivedUsd > 0).length,
        processingCollections: achCollections.filter(c => c.status === 'PROCESSING').length,
      },
    });
  });

  // Admin-initiated ACH debit under the member's mandate. ACH settles later: the
  // Stripe webhook marks the collection settled/failed and applies the recovery.
  // Start an ACH debit for what a default still owes, under the member's
  // mandate. Used by the admin endpoint below and by the default controls
  // (automatic collection after the 24-hour window).
  type AchStartResult = { ok: boolean; status: number; body: Record<string, unknown> };
  async function startAchCollection(d: DepositDefault, admin: { id: string; displayName: string }, requestedAmount: unknown): Promise<AchStartResult> {
    const fail = (status: number, body: Record<string, unknown>): AchStartResult => ({ ok: false, status, body });
    if (d.status === 'WRITTEN_OFF' || d.status === 'RECOVERED') {
      return fail(400, { error: 'DEFAULT_CLOSED', message: `This default is ${d.status.toLowerCase().replace('_', ' ')}.` });
    }
    // Direct Pay: the money is owed to another member, so MutualPool never collects it.
    if (d.trigger === 'DIRECT_PAY_MISSED') {
      return fail(400, { error: 'DIRECT_PAY_DEFAULT', message: `${d.userName} owes another member directly (Direct Pay). It is settled when they pay that member and the payment is confirmed, never by MutualPool collecting it.` });
    }
    if (achCollections.some(c => c.defaultId === d.id && (c.status === 'PROCESSING' || c.status === 'NEEDS_REVIEW'))) {
      return fail(409, { error: 'COLLECTION_IN_PROGRESS', message: 'An ACH debit for this default is already processing or awaiting review. Resolve it first.' });
    }
    const member = users.find(u => u && u.id === d.userId);
    const mandate = member?.debitMandate;
    if (!member || !mandate || mandate.status !== 'ACTIVE' || !mandate.paymentMethodId || !(mandate.stripeCustomerId || member.stripeCustomerId)) {
      return fail(400, { error: 'NO_ACTIVE_MANDATE', message: `${d.userName} has no active bank debit mandate; nothing can be collected by ACH.` });
    }
    const remaining = defaultRemainingUsd(d);
    const amount = requestedAmount === undefined || requestedAmount === null || requestedAmount === ''
      ? remaining
      : parseMoneyAmount(requestedAmount as string | number, { max: 10_000 });
    if (amount === null || amount <= 0 || amount > remaining + 1e-9) {
      return fail(400, { error: 'INVALID_AMOUNT', message: `Enter an amount between $0.01 and $${remaining.toFixed(2)} (what is still owed).` });
    }

    const nowIso = new Date().toISOString();
    const collection: AchCollection = {
      id: newLedgerId('ach'),
      defaultId: d.id,
      userId: d.userId,
      podId: d.podId,
      amountUsd: roundCents(amount),
      status: 'PROCESSING',
      stripeMandateId: mandate.mandateId,
      bankLast4: mandate.last4,
      initiatedByUserId: admin.id,
      initiatedByName: admin.displayName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    achCollections.unshift(collection);
    d.status = 'COLLECTING';
    d.updatedAt = nowIso;

    // The record must be durable before Stripe is asked to move money.
    if (!(await persistNow())) {
      achCollections = achCollections.filter(c => c.id !== collection.id);
      refreshDefaultStatus(d);
      return fail(503, { error: 'COLLECTION_UNAVAILABLE', message: 'Collections are temporarily unavailable. Nothing was debited.' });
    }

    try {
      if (DEMO_MODE) {
        collection.stripePaymentIntentId = `pi_demo_${collection.id}`;
      } else {
        const intent = await createAchDebit({
          customerId: mandate.stripeCustomerId || member.stripeCustomerId!,
          paymentMethodId: mandate.paymentMethodId,
          mandateId: mandate.mandateId,
          amountUsd: collection.amountUsd,
          idempotencyKey: collection.id,
          description: `MutualPool: missed deposit, "${d.podName}" week ${d.cycleWeek}`,
          metadata: { kind: 'ach_default_collection', collectionId: collection.id, defaultId: d.id, userId: d.userId, podId: d.podId },
        });
        collection.stripePaymentIntentId = intent.id;
        if (intent.status === 'succeeded') {
          settleAchCollection(intent.id, 'SUCCEEDED');
        } else if (intent.status === 'canceled' || intent.status === 'requires_payment_method') {
          settleAchCollection(intent.id, 'FAILED', `Stripe status ${intent.status}`);
        }
      }
    } catch (stripeErr: any) {
      collection.failureReason = String(stripeErr?.message || stripeErr).slice(0, 300);
      collection.updatedAt = new Date().toISOString();
      const definitelyRejected = ['StripeInvalidRequestError', 'StripeCardError', 'StripePermissionError', 'StripeAuthenticationError'].includes(stripeErr?.type)
        || (typeof stripeErr?.statusCode === 'number' && stripeErr.statusCode >= 400 && stripeErr.statusCode < 500 && stripeErr.statusCode !== 408 && stripeErr.statusCode !== 429);
      if (definitelyRejected) {
        collection.status = 'FAILED';
        refreshDefaultStatus(d);
        console.error('[ACH collect] Stripe rejected the debit:', collection.failureReason);
        return fail(502, { error: 'COLLECTION_FAILED', message: 'Stripe could not start the debit. Nothing was collected.', collection });
      }
      // Timeout/outage: Stripe may have created the debit. Keep the record so the
      // idempotency key is reused and let an admin confirm in the dashboard.
      collection.status = 'NEEDS_REVIEW';
      refreshDefaultStatus(d);
      reportIncident('error', 'ach_collection_needs_review', `ACH debit ${collection.id} for ${d.userName} ($${collection.amountUsd.toFixed(2)}) got an ambiguous Stripe error: ${collection.failureReason}`, { collectionId: collection.id, defaultId: d.id });
      return fail(502, { error: 'COLLECTION_PENDING_REVIEW', message: 'We could not confirm the debit with Stripe. It is flagged for review; do not retry until it is resolved.', collection });
    }
    collection.updatedAt = new Date().toISOString();

    addAuditLog(d.podId, admin.id, admin.displayName, 'ACH_COLLECTION_INITIATED',
      `Initiated ACH debit of $${collection.amountUsd.toFixed(2)} from ${d.userName} (bank ••••${mandate.last4 || '????'}) for the Week ${d.cycleWeek} default in "${d.podName}" (${collection.stripePaymentIntentId}).`,
      { collectionId: collection.id, defaultId: d.id, amountUsd: collection.amountUsd, paymentIntentId: collection.stripePaymentIntentId });
    createNotification({
      userId: member.id,
      type: 'DEPOSIT_DUE',
      title: 'Bank debit for a missed deposit',
      message: `Under your bank debit authorization, MutualPool is debiting $${collection.amountUsd.toFixed(2)} from ${mandate.bankName || 'your bank'} ••••${mandate.last4 || ''} for the missed Week ${d.cycleWeek} deposit in "${d.podName}". It usually settles within 4 business days.`,
      podId: d.podId,
      metadata: { collectionId: collection.id, defaultId: d.id },
    });
    sendEmail({
      to: member.email,
      kind: 'ach_debit_notice',
      subject: `Bank debit of $${collection.amountUsd.toFixed(2)} for a missed deposit`,
      text: `Hi ${member.displayName},

Under the bank debit authorization you gave MutualPool, we are debiting $${collection.amountUsd.toFixed(2)} from ${mandate.bankName || 'your bank account'} ending ${mandate.last4 || '????'} for the missed week ${d.cycleWeek} deposit in "${d.podName}".

It usually settles within 4 business days. If you believe this is a mistake, reply to this email before it settles.

MutualPool`,
      onChange: requestFlush,
    });
    savePodsToDisk();
    return { ok: true, status: 200, body: { success: true, collection, default: defaultView(d) } };
  }


  app.post('/api/admin/defaults/:id/collect', async (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }
    const d = depositDefaults.find(x => x.id === req.params.id);
    if (!d) return res.status(404).json({ error: 'DEFAULT_NOT_FOUND', message: 'Default record not found.' });
    const r = await startAchCollection(d, { id: admin.id, displayName: admin.displayName }, req.body?.amountUsd);
    return res.status(r.status).json(r.body);
  });

  // Member vote when two or more members of a pod are in unsettled default:
  // PAUSE the pod, or COVER the missing deposits between the remaining members.
  app.post(['/api/pods/:id/pause-vote', '/pods/:id/pause-vote'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = await findPodById(req.params.id, user);
    if (!pod) return res.status(404).json({ error: 'Pod not found' });
    const vote = pod.pauseVote;
    if (!vote || vote.status !== 'OPEN') return res.status(400).json({ error: 'NO_OPEN_VOTE', message: 'There is no open pause vote for this pod.' });
    const choice = String(req.body?.choice || '').toUpperCase();
    if (choice !== 'PAUSE' && choice !== 'COVER') return res.status(400).json({ error: 'INVALID_CHOICE', message: 'choice must be PAUSE or COVER.' });
    if (!vote.eligibleVoterIds.includes(user.id)) return res.status(403).json({ error: 'NOT_ELIGIBLE', message: 'Only members who are not in default can vote.' });
    vote.votes[user.id] = choice;
    addAuditLog(pod.id, user.id, user.displayName, 'POD_PAUSE_VOTED', `${user.displayName} voted ${choice} in the pod pause vote.`, { voteId: vote.id, choice });
    const now = new Date();
    const outcome = resolvePauseVote(vote, now);
    if (outcome) applyPauseVoteOutcome(pod, outcome, now);
    savePodsToDisk();
    requestFlush();
    res.json({ success: true, vote: pod.pauseVote, podStatus: pod.status, tally: tallyPauseVote(pod.pauseVote as PodPauseVote) });
  });

  // Member vote after a removal from a private pod: list it publicly (OPEN) to
  // fill the slot, or keep it private (KEEP).
  app.post(['/api/pods/:id/replacement-vote', '/pods/:id/replacement-vote'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = await findPodById(req.params.id, user);
    if (!pod) return res.status(404).json({ error: 'Pod not found' });
    const vote = pod.replacementVote;
    if (!vote || vote.status !== 'OPEN') return res.status(400).json({ error: 'NO_OPEN_VOTE', message: 'There is no open replacement vote for this pod.' });
    const choice = String(req.body?.choice || '').toUpperCase();
    if (choice !== 'OPEN' && choice !== 'KEEP') return res.status(400).json({ error: 'INVALID_CHOICE', message: 'choice must be OPEN or KEEP.' });
    if (!vote.eligibleVoterIds.includes(user.id)) return res.status(403).json({ error: 'NOT_ELIGIBLE', message: 'Only members who are not in default can vote.' });
    vote.votes[user.id] = choice;
    addAuditLog(pod.id, user.id, user.displayName, 'POD_REPLACEMENT_VOTED', `${user.displayName} voted ${choice} on listing the pod publicly.`, { voteId: vote.id, choice });
    const now = new Date();
    const outcome = resolveReplacementVote(vote, now);
    if (outcome) applyReplacementVoteOutcome(pod, outcome, now);
    savePodsToDisk();
    requestFlush();
    res.json({ success: true, vote: pod.replacementVote, podType: pod.podType, tally: tallyReplacementVote(pod.replacementVote as PodReplacementVote) });
  });

  // Creator's choice once a pod is complete. Closing is recorded here; starting
  // a new round goes through POST /api/pods with renewedFromPodId, which links
  // the pods and invites the previous members.
  app.post(['/api/pods/:id/renewal', '/pods/:id/renewal'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = await findPodById(req.params.id, user);
    if (!pod) return res.status(404).json({ error: 'Pod not found' });
    if (pod.createdBy !== user.id && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Only the pod creator can decide this.' });
    if (pod.status !== 'COMPLETED') return res.status(400).json({ error: 'NOT_COMPLETED', message: 'The pod has not completed yet.' });
    if (pod.renewalDecision === 'RENEWED') return res.status(409).json({ error: 'ALREADY_RENEWED', message: 'A new round of this pod has already been started.' });
    const decision = String(req.body?.decision || '').toUpperCase();
    if (decision !== 'CLOSE') return res.status(400).json({ error: 'INVALID_DECISION', message: 'decision must be CLOSE; to start a new round create a pod with renewedFromPodId.' });
    pod.renewalDecision = 'CLOSED';
    addAuditLog(pod.id, user.id, user.displayName, 'POD_RENEWAL_CLOSED', `${user.displayName} closed the pod after completion.`, {});
    notifyPodMembers(pod, {
      type: 'POD_COMPLETED',
      title: `"${pod.name}" has been closed`,
      message: `${pod.creatorName} closed "${pod.name}" after everyone was paid out. Thank you for being part of it. You can join or create another pod any time.`,
      excludeUserId: user.id,
    });
    savePodsToDisk();
    requestFlush();
    res.json({ success: true, pod });
  });

  // ---------------------------------------------------------------------------
  // Custody (Column): the member's own bank account, their linked external
  // bank, ACH funding, and the bank's webhooks. See src/server/custody.ts.
  // ---------------------------------------------------------------------------
  const publicCustody = (u: User) => {
    const c = u.custody;
    if (!c) return null;
    return {
      status: c.status,
      accountNumberLast4: c.accountNumberLast4,
      routingNumber: c.routingNumber,
      externalBankLast4: c.counterpartyLast4 || null,
      externalBankName: c.counterpartyName || null,
      openedAt: c.createdAt,
    };
  };
  const custodyDisabled = (res: Response) => res.status(400).json({ error: 'CUSTODY_DISABLED', message: 'Bank accounts are not enabled on this server (CUSTODY_PROVIDER).' });
  const custodyProviderError = (res: Response, err: unknown) => {
    const e = err as { status?: number; message?: string; code?: string };
    const message = String(e?.message || err);
    if (/^MEMBER_ACCOUNT_MISSING/.test(message)) return res.status(400).json({ error: 'MEMBER_ACCOUNT_MISSING', message: 'Open your MutualPool bank account first.' });
    if (/^EXTERNAL_BANK_MISSING/.test(message)) return res.status(400).json({ error: 'EXTERNAL_BANK_MISSING', message: 'Link an external bank account first.' });
    if (/^MEMBER_ACCOUNT_/.test(message)) return res.status(409).json({ error: message, message: 'Your bank account is not active yet.' });
    console.error('[custody] provider error:', message);
    return res.status(502).json({ error: 'CUSTODY_PROVIDER_ERROR', message: 'The bank could not complete the request. Nothing was changed. Please try again.' });
  };

  app.get(['/api/users/custody', '/users/custody'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const target = users.find(u => u && u.id === user.id) || user;
    let balances: unknown = null;
    let directDeposit: { routingNumber: string; accountNumber: string } | null = null;
    if (custodyMode() === 'column' && target.custody?.bankAccountId) {
      if (req.query.sync === '1') {
        try { balances = await memberBalanceAtColumn(target); } catch (err) { console.warn('[custody] balance sync failed:', err); }
      }
      // The full account number is fetched from the bank on request and never stored.
      if (req.query.reveal === '1' && target.custody.status === 'VERIFIED') {
        try {
          const acct = await getColumnBankAccount(target.custody.bankAccountId);
          directDeposit = { routingNumber: acct.routing_number, accountNumber: acct.default_account_number };
        } catch (err) { console.warn('[custody] account reveal failed:', err); }
      }
    }
    const mine = custodyMovements.filter(m => m.refs.userId === target.id || (m.from.kind === 'member' && m.from.userId === target.id) || (m.to.kind === 'member' && m.to.userId === target.id)).slice(0, 25);
    res.json({ mode: custodyMode(), account: publicCustody(target), balances, directDeposit, movements: mine });
  });

  // Open the member's bank account at Column. Identity details are sent to the
  // bank and never stored here; only Column ids are kept on the member.
  app.post(['/api/users/custody/account', '/users/custody/account'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    if (custodyMode() !== 'column') return custodyDisabled(res);
    const target = users.find(u => u && u.id === user.id) || user;
    if (target.kycStatus !== 'VERIFIED') return res.status(403).json({ error: 'KYC_REQUIRED', message: 'Verify your identity before opening a bank account.' });
    if (target.custody?.bankAccountId) return res.json({ success: true, account: publicCustody(target) });
    const b = req.body || {};
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const firstName = text(b.firstName, 60);
    const lastName = text(b.lastName, 60);
    const dateOfBirth = text(b.dateOfBirth, 10);
    const ssn = text(b.ssn, 11).replace(/\D/g, '');
    const phone = text(b.phone, 20);
    const address = b.address || {};
    const line1 = text(address.line1, 120);
    const line2 = text(address.line2, 120);
    const city = text(address.city, 80);
    const state = text(address.state, 2).toUpperCase();
    const postalCode = text(address.postalCode, 10);
    const problems: string[] = [];
    if (!firstName || !lastName) problems.push('first and last name');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) problems.push('date of birth (YYYY-MM-DD)');
    if (!/^\d{9}$/.test(ssn)) problems.push('9-digit Social Security Number or ITIN');
    if (!line1 || !city || !/^[A-Z]{2}$/.test(state) || !/^\d{5}(-\d{4})?$/.test(postalCode)) problems.push('US street address');
    if (problems.length) return res.status(400).json({ error: 'INVALID_INPUT', message: `Please provide: ${problems.join(', ')}.` });
    try {
      const c = await provisionMemberAccount(target, { firstName, lastName, dateOfBirth, ssn, phone: phone || undefined, address: { line1, line2: line2 || undefined, city, state, postalCode } });
      target.legalName = `${firstName} ${lastName}`;
      saveUsersToDisk();
      requestFlush();
      createNotification({ userId: target.id, type: 'STATUS_CHANGE', title: '🏦 MutualPool bank account opened', message: c.status === 'VERIFIED' ? `Your account ending ${c.accountNumberLast4} is ready. Link an external bank to fund it, or use it as a direct-deposit destination.` : 'Your account is being verified by the bank. We will tell you when it is ready.' });
      res.json({ success: true, account: publicCustody(target) });
    } catch (err) {
      return custodyProviderError(res, err);
    }
  });

  // Link the member's external bank (account + routing) for ACH funding and withdrawals.
  app.post(['/api/users/custody/external-bank', '/users/custody/external-bank'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    if (custodyMode() !== 'column') return custodyDisabled(res);
    const target = users.find(u => u && u.id === user.id) || user;
    const b = req.body || {};
    const accountNumber = String(b.accountNumber || '').replace(/\D/g, '');
    const routingNumber = String(b.routingNumber || '').replace(/\D/g, '');
    const accountType = b.accountType === 'savings' ? 'savings' : 'checking';
    if (!/^\d{4,17}$/.test(accountNumber) || !/^\d{9}$/.test(routingNumber)) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Enter a valid account number and 9-digit routing number.' });
    }
    try {
      await linkExternalBank(target, { accountNumber, routingNumber, accountType, name: target.legalName || target.displayName });
      saveUsersToDisk();
      requestFlush();
      if (target.custody?.counterpartyChangedAt) {
        const last4 = target.custody.counterpartyLast4 || '';
        createNotification({ userId: target.id, type: 'STATUS_CHANGE', title: 'Your withdrawal bank was changed', message: `Withdrawals now go to the account ending ${last4}. If you didn't make this change, contact support right away.` });
        sendEmail({ to: target.email, kind: 'bank_changed', subject: 'Your MutualPool withdrawal bank was changed', text: `Hi ${target.displayName},\n\nThe bank account for your MutualPool withdrawals was changed to the account ending ${last4}.\n\nIf you made this change, you don't need to do anything. If you didn't, contact support right away.\n\n${appUrl()}`, onChange: requestFlush });
      }
      res.json({ success: true, account: publicCustody(target) });
    } catch (err) {
      return custodyProviderError(res, err);
    }
  });

  // Pull money from the linked external bank into the member's account (ACH
  // debit). The balance is credited when the bank reports it settled.
  app.post(['/api/users/custody/fund', '/users/custody/fund'], async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    if (custodyMode() !== 'column') return custodyDisabled(res);
    const target = users.find(u => u && u.id === user.id) || user;
    if (target.riskHold) return riskHoldResponse(res, target);
    const amount = parseMoneyAmount(req.body?.amount, { max: 5_000 });
    if (amount === null || amount < 1) return res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter an amount between $1 and $5,000.' });
    try {
      const movement = await fundFromBank(target, amount);
      createNotification({ userId: target.id, type: 'DEPOSIT_DUE', title: '🏦 Bank transfer started', message: `$${amount.toFixed(2)} is on its way from your bank ending ${target.custody?.counterpartyLast4 || ''}. It usually arrives in 1 to 2 business days and is added to your balance when it settles.`, metadata: { movementId: movement.id } });
      requestFlush();
      res.json({ success: true, movement });
    } catch (err) {
      return custodyProviderError(res, err);
    }
  });

  // Column webhooks: ACH settlement and returns, book transfers, identity.
  app.post('/api/webhooks/column', async (req: Request, res: Response) => {
    const rawBody: Buffer | undefined = (req as any).rawBody;
    // Column issues one signing secret per endpoint. With an endpoint per domain
    // (mutual-pool.fly.dev and themutualpool.com) list both, comma-separated.
    const secrets = String(process.env.COLUMN_WEBHOOK_SECRET || '').split(',').map(s => s.trim()).filter(Boolean);
    const signature = getHeaderValue(req, 'column-signature');
    if (!rawBody || secrets.length === 0) return res.status(503).json({ error: 'WEBHOOK_NOT_CONFIGURED' });
    if (!secrets.some(secret => verifyColumnSignature(rawBody, signature, secret))) {
      reportIncident('error', 'column_webhook_bad_signature', `Column webhook signature did not verify (endpoint ${getHeaderValue(req, 'webhook-endpoint-id') || 'unknown'})`);
      return res.status(400).json({ error: 'BAD_SIGNATURE' });
    }
    let event: any;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return res.status(400).json({ error: 'BAD_JSON' }); }
    if (!event?.id || !event?.type) return res.status(400).json({ error: 'BAD_EVENT' });
    if (!rememberEvent(String(event.id))) return res.json({ received: true, outcome: 'duplicate' });
    try {
      const outcome = await handleColumnEvent(event);
      savePodsToDisk();
      saveUsersToDisk();
      console.log(`[column webhook] ${event.type} ${event.id} -> ${outcome}`);
      res.json({ received: true, outcome });
    } catch (err) {
      console.error('[column webhook] handler failed:', err);
      res.status(500).json({ error: 'HANDLER_FAILED' });
    }
  });

  // --- Bank payments (src/server/bankRail.ts; provider: src/server/astraRail.ts) ----
  // Off until the provider is configured (and BANK_RAIL_ENABLED=true in production).
  const paymentsOff = (res: Response) => res.status(404).json({ error: 'BANK_PAYMENTS_OFF', message: 'Bank payments are not available yet.' });
  const paymentsFail = (res: Response, err: unknown) => {
    const e = astraRailError(err);
    if (e instanceof RailError) return res.status(e.status).json({ error: e.code, message: e.message });
    console.error('[payments]', err);
    return res.status(502).json({ error: 'PAYMENTS_UNAVAILABLE', message: 'Our payments partner is unavailable. Please try again shortly.' });
  };

  // Public (no sign-in): lets the landing page, Terms and copy match the payment mode.
  app.get('/api/public/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({
      directPay: directPayEnabled(),
      directPayFees: directPayEnabled() && directPayFeesEnabled(),
      // "Sign in with Apple" shows once Apple and Firebase are configured (APPLE_SIGNIN_ENABLED=true).
      appleSignIn: process.env.APPLE_SIGNIN_ENABLED === 'true',
      // iOS/Android apps older than this ask the member to update (MIN_APP_VERSION, e.g. "1.2.0").
      minAppVersion: process.env.MIN_APP_VERSION || null,
      appStoreUrl: process.env.APP_STORE_URL || null,
      playStoreUrl: process.env.PLAY_STORE_URL || 'https://play.google.com/store/apps/details?id=com.themutualpool.app',
    });
  });

  app.get('/api/payments/status', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    // Direct Pay: nothing to link. Creating and joining are free; members add
    // how they get paid before their pod starts.
    if (directPayEnabled()) {
      const me = users.find(u => u && u.id === user.id) || user;
      const methods = me.payoutMethods || [];
      return res.json({
        enabled: true,
        provider: 'direct',
        mode: 'DIRECT',
        ready: true,
        payoutMethods: methods.map(m => ({ type: m.type, label: PAYOUT_METHOD_LABELS[m.type], handle: displayHandle(m) })),
        feesEnabled: directPayFeesEnabled(),
        feeBilling: me.feeBilling && me.feeBilling.status === 'ACTIVE' ? { kind: me.feeBilling.kind, brand: me.feeBilling.brand || null, bankName: me.feeBilling.bankName || null, last4: me.feeBilling.last4 || null } : null,
        feesOverdue: me.feesOverdue || null,
      });
    }
    if (!railEnabled()) return res.json({ ...railStatus(), ready: false });
    res.json({
      ...railStatus(),
      ...astraMemberView(user),
      canContribute: canContribute(user),
      canReceive: canReceive(user),
      // Ready to create/join pods on bank payments.
      ready: paymentsReady(user),
    });
  });

  // ---- Direct Pay (src/server/directPay.ts, TRACKING_ONLY_PLAN.md) ----
  const directPayFail = (res: Response, err: unknown) => {
    if (err instanceof DirectPayError) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[direct pay]', err);
    return res.status(500).json({ error: 'DIRECT_PAY_FAILED', message: 'Something went wrong. Please try again.' });
  };

  // The member's own payout methods (where they are paid in their payout week).
  app.get('/api/direct-pay/methods', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id) || user;
    res.json({ enabled: directPayEnabled(), methods: me.payoutMethods || [] });
  });

  app.put('/api/direct-pay/methods', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id);
    if (!me) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Your account could not be found. Please sign in again.' });
    const result = validatePayoutMethods(req.body?.methods, new Date(), me.payoutMethods || []);
    if (result.ok === false) return res.status(400).json({ error: 'INVALID_PAYOUT_METHOD', message: result.message });
    if (result.methods.length === 0 && pods.some(p => p && isDirectPod(p) && p.status === 'ACTIVE' && p.members.some(m => m && m.userId === me.id))) {
      return res.status(409).json({ error: 'PAYOUT_METHOD_REQUIRED', message: 'Keep at least one way to get paid while you are in a running pod.' });
    }
    me.payoutMethods = result.methods;
    saveUsersToDisk();
    requestFlush();
    addAuditLog(undefined, me.id, me.displayName, 'PAYOUT_METHODS_UPDATED' as any,
      `Updated how they get paid: ${result.methods.map(m => PAYOUT_METHOD_LABELS[m.type]).join(', ') || 'none'}.`,
      { types: result.methods.map(m => m.type) });
    res.json({ success: true, methods: result.methods });
  });

  // The dashboard: the member's payments, confirmations and payout weeks across their pods.
  app.get('/api/direct-pay/me', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id) || user;
    res.json(directPayMemberOverview(me));
  });

  // The pod page: this week's payments, the viewer's own payments and what they need to confirm.
  app.get('/api/pods/:id/direct-pay', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = pods.find(p => p && p.id === req.params.id);
    if (!pod || !isDirectPod(pod)) return res.status(404).json({ error: 'NOT_FOUND', message: 'Pod not found.' });
    const isAdmin = checkIsAdmin(req);
    const me = users.find(u => u && u.id === user.id) || user;
    if (!canViewDirectPayPod(pod, me, isAdmin)) return res.status(403).json({ error: 'NOT_MEMBER', message: 'Only members of this pod can see its payments.' });
    res.json({ ...directPayPodView(pod, me, isAdmin), safetyNet: safetyNetPodView(pod, me), hostReward: hostRewardPodView(pod, me), vacancies: vacancyView(pod, me, pod.members.some(m => m && m.userId === me.id) || isAdmin) });
  });

  // ---- Open seats (src/server/podVacancy.ts, SAFETY_NET_SPEC.md section 10) ----
  const vacancyFail = (res: Response, err: unknown) => {
    if (err instanceof VacancyError) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[Direct Pay seat]', err);
    return res.status(500).json({ error: 'SEAT_FAILED', message: 'Something went wrong. Please try again.' });
  };
  // The creator (or a member, if the creator left) decides: INVITE, PUBLIC or NO_REPLACEMENT.
  app.post('/api/pods/:id/direct-pay/vacancies/:vacancyId', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = pods.find(p => p && p.id === req.params.id);
    if (!pod || !isDirectPod(pod)) return res.status(404).json({ error: 'NOT_FOUND', message: 'Pod not found.' });
    const me = users.find(u => u && u.id === user.id) || user;
    try {
      const vacancy = decideVacancy(pod, req.params.vacancyId, me, req.body?.choice);
      savePodsToDisk();
      requestFlush();
      res.json({ success: true, vacancy, vacancies: vacancyView(pod, me, true) });
    } catch (err) {
      vacancyFail(res, err);
    }
  });
  // What taking the open seat means (payout week, catch-up payments), before signing.
  app.get('/api/pods/:id/direct-pay/seat', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = pods.find(p => p && p.id === req.params.id);
    // Creator pools: the seat is taken through the creator's link (/api/c/:handle/join).
    const terms = pod && !pod.creatorPoolId ? seatTerms(pod) : null;
    if (!pod || !terms) return res.status(404).json({ error: 'NO_OPEN_SEAT', message: 'This pod has no open seat right now.' });
    res.json({ podId: pod.id, podName: pod.name, ...terms });
  });
  // Take the open seat: the usual join checks, and the Pod Agreement signed in the same step.
  app.post('/api/pods/:id/direct-pay/seat', moneyRateLimiter, async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const joinKey = `${user.id}:${req.params.id}`;
    if (activeJoins.has(joinKey)) return res.status(409).json({ error: 'JOIN_IN_PROGRESS', message: 'Your request is already being processed.' });
    activeJoins.add(joinKey);
    try {
      const pod = pods.find(p => p && p.id === req.params.id);
      if (!pod || !isDirectPod(pod)) return res.status(404).json({ error: 'NOT_FOUND', message: 'Pod not found.' });
      if (pod.creatorPoolId) return res.status(400).json({ error: 'CREATOR_POOL_POD', message: "This pod belongs to a creator's pool. Join through the creator's link." });
      const seat = openSeat(pod);
      if (!seat) return res.status(409).json({ error: 'NO_OPEN_SEAT', message: 'This pod has no open seat right now.' });
      const me = users.find(u => u && u.id === user.id) || user;
      if (pod.members.some(m => m && m.userId === me.id)) return res.status(400).json({ error: 'ALREADY_MEMBER', message: 'You are already a member of this pod.' });
      if (me.kycStatus !== 'VERIFIED') return res.status(403).json({ error: 'KYC_REQUIRED', message: 'Verify your identity before joining a pod.' });
      if (me.isHardshipInactive) return res.status(403).json({ error: 'HARDSHIP_HOLD', message: 'Your account is on hold. Pay off your hardship balance to join pods again.' });
      if (me.riskHold) return riskHoldResponse(res, me);
      if (restrictionFor(me)) return accountRestrictedResponse(res, me);
      if (feesRestricted(me)) return feesOverdueResponse(res);
      const capProblem = potCapProblem(me, pod);
      if (capProblem) return res.status(403).json(capProblem);
      if (seat.status === 'INVITE') {
        const email = (me.email || '').trim().toLowerCase();
        const invited = (pod.invitedContacts || []).some(ic => ic && ((me.emailVerified && email && (ic.emailOrPhone || '').trim().toLowerCase() === email) || ic.memberUserId === me.id));
        const code = String(req.body?.inviteCode || '').trim().toUpperCase();
        const codeOk = Boolean(pod.inviteCode) && code === String(pod.inviteCode).trim().toUpperCase();
        if (!invited && !codeOk) return res.status(403).json({ error: 'INVITE_REQUIRED', message: code ? `Invalid invite code "${code.slice(0, 20)}".` : 'This seat is for someone the pod invites. Enter the invite code you were given.' });
      }
      if (!hasFeeBilling(me)) return res.status(400).json({ error: 'FEE_METHOD_REQUIRED', message: 'Add a card or bank for MutualPool fees first (in "How you pay and get paid"): the 5% safety-net fee is billed weekly once you\'re in.' });
      if (!(me.payoutMethods || []).length) return res.status(400).json({ error: 'PAYOUT_METHOD_REQUIRED', message: 'Add how you get paid (Cash App, Venmo, PayPal or Zelle) in "How you pay and get paid" first.' });
      const signatureName = typeof req.body?.signatureName === 'string' ? req.body.signatureName.trim().slice(0, 120) : '';
      if (req.body?.agreementAccepted !== true || !signatureName) return res.status(400).json({ error: 'AGREEMENT_REQUIRED', message: 'Sign the Pod Agreement to take the seat.' });
      const { member, terms } = fillSeat(pod, me, signatureName);
      savePodsToDisk();
      requestFlush();
      res.json({ success: true, pod, member, seat: terms });
    } catch (err) {
      vacancyFail(res, err);
    } finally {
      activeJoins.delete(joinKey);
    }
  });

  const directPayAction = (fn: (id: string, me: User, body: Record<string, unknown>) => DirectPayment) => (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id) || user;
    try {
      const p = fn(req.params.id, me, (req.body || {}) as Record<string, unknown>);
      res.json({ success: true, payment: { id: p.id, status: p.status, late: Boolean(p.late) } });
    } catch (err) {
      directPayFail(res, err);
    }
  };
  // Logged only: opening a payment app is never proof of payment.
  app.post('/api/direct-pay/payments/:id/opened', directPayAction((id, me, b) => logAppOpened(id, me, b.method)));
  app.post('/api/direct-pay/payments/:id/sent', directPayAction((id, me, b) => {
    const p = markDirectPaymentSent(id, me, { method: b.method, note: b.note });
    // A reviewer paying a fictional member: that member "confirms" it shortly after.
    const rec = users.find(u => u?.id === p.recipientUserId);
    if (rec?.reviewSample) setTimeout(() => { try { confirmDirectPayment(p.id, rec); requestFlush(); } catch { /* already handled */ } }, 3000).unref?.();
    return p;
  }));
  app.post('/api/direct-pay/payments/:id/received', directPayAction((id, me) => confirmDirectPayment(id, me)));
  app.post('/api/direct-pay/payments/:id/not-received', directPayAction((id, me, b) => reportDirectPaymentNotReceived(id, me, { note: b.note })));
  app.post('/api/direct-pay/payments/:id/nudge', directPayAction((id, me) => nudgeDirectPayment(id, me)));

  // ---- Direct Pay fees (src/server/directPayFees.ts): billed to a card or bank the member adds ----
  const feeFail = (res: Response, err: unknown) => {
    if (err instanceof FeeError) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[direct pay fees]', err);
    return res.status(500).json({ error: 'FEES_FAILED', message: 'Something went wrong. Please try again.' });
  };

  app.get('/api/direct-pay/fees', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id) || user;
    res.json({ ...directPayFeeSummary(me), safetyNet: safetyNetMemberView(me), hostRewards: hostRewardMemberView(me) });
  });

  // Start adding a card or bank for fees: returns a Stripe Checkout (setup) URL.
  app.post('/api/direct-pay/fees/setup', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id);
    if (!me) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Your account could not be found. Please sign in again.' });
    if (!directPayFeesEnabled()) return res.status(400).json({ error: 'FEES_OFF', message: 'MutualPool fees are not being charged right now.' });
    if (DEMO_MODE) {
      // Demo/tests: simulate a completed Stripe setup.
      const kind = req.body?.kind === 'BANK' ? 'BANK' : 'CARD';
      me.stripeCustomerId = me.stripeCustomerId || `cus_demo_${me.id}`;
      const pmId = typeof req.body?.paymentMethodId === 'string' ? req.body.paymentMethodId : `pm_demo_fee_${me.id}`;
      await applyFeeBillingSetup({
        id: `seti_demo_fee_${me.id}_${Date.now()}`,
        status: 'succeeded',
        customer: me.stripeCustomerId,
        mandate: kind === 'BANK' ? `mandate_demo_fee_${me.id}` : undefined,
        metadata: { userId: me.id, kind: 'fee_billing' },
        payment_method: kind === 'BANK'
          ? { id: pmId, type: 'us_bank_account', us_bank_account: { bank_name: 'Demo Bank', last4: '6789' } }
          : { id: pmId, type: 'card', card: { brand: 'visa', last4: '4242' } },
      });
      return res.json({ success: true, simulated: true, fees: directPayFeeSummary(me) });
    }
    try {
      const customerId = await getOrCreateCustomer(me);
      if (me.stripeCustomerId !== customerId) {
        me.stripeCustomerId = customerId;
        saveUsersToDisk();
      }
      const session = await createFeeBillingCheckoutSession({ userId: me.id, customerId, returnBase: stripeReturnBase(req) });
      res.json({ success: true, url: session.url });
    } catch (err: any) {
      console.error('[/api/direct-pay/fees/setup] error:', err?.message);
      res.status(502).json({ error: 'STRIPE_UNAVAILABLE', message: 'Could not open the card and bank setup. Please try again.' });
    }
  });

  // Called when the member returns from Stripe Checkout (the webhook keeps it current afterwards).
  app.post('/api/direct-pay/fees/refresh', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id) || user;
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!DEMO_MODE && sessionId.startsWith('cs_')) {
      try {
        const si = await retrieveSetupIntentForSession(sessionId, 'fee_billing');
        if (si && si.metadata?.userId === me.id) await applyFeeBillingSetup(si);
      } catch (err: any) {
        console.error('[/api/direct-pay/fees/refresh] error:', err?.message);
        return res.status(502).json({ error: 'STRIPE_UNAVAILABLE', message: 'Could not confirm your card or bank yet. It will update automatically.' });
      }
    }
    res.json({ success: true, fees: directPayFeeSummary(me) });
  });

  app.post('/api/direct-pay/fees/pay-now', moneyRateLimiter, async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id);
    if (!me) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Your account could not be found. Please sign in again.' });
    try {
      const charge = await payDirectPayFeesNow(me);
      res.json({ success: charge.status !== 'FAILED', charge, fees: directPayFeeSummary(me) });
    } catch (err) {
      feeFail(res, err);
    }
  });

  // ---- Safety net (src/server/safetyNet.ts, SAFETY_NET_SPEC.md) ----
  const safetyNetFail = (res: Response, err: unknown) => {
    if (err instanceof SafetyNetError) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[safety net]', err);
    return res.status(500).json({ error: 'SAFETY_NET_FAILED', message: 'Something went wrong. Please try again.' });
  };
  // The member repays what the safety net covered for their missed payments.
  app.post('/api/direct-pay/safety-net/repay', moneyRateLimiter, async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const me = users.find(u => u && u.id === user.id);
    if (!me) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'Your account could not be found. Please sign in again.' });
    try {
      const charge = await chargeSafetyNetRepayment(me, 'MEMBER');
      res.json({ success: Boolean(charge && charge.status !== 'FAILED'), charge, safetyNet: safetyNetMemberView(me) });
    } catch (err) {
      safetyNetFail(res, err);
    }
  });
  app.get('/api/pods/:id/safety-net', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    const pod = pods.find(p => p && p.id === req.params.id);
    if (!pod || !isDirectPod(pod)) return res.status(404).json({ error: 'NOT_FOUND', message: 'Pod not found.' });
    const me = users.find(u => u && u.id === user.id) || user;
    if (!checkIsAdmin(req) && !canViewDirectPayPod(pod, me, false)) return res.status(403).json({ error: 'NOT_MEMBER', message: 'Only members of this pod can see this.' });
    res.json(safetyNetPodView(pod, me));
  });

  // Host Rewards (src/server/hostRewards.ts): what hosts earned, and payments needing a hand.
  app.get('/api/admin/direct-pay/host-rewards', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    res.json(hostRewardAdminView());
  });
  app.post('/api/admin/direct-pay/host-rewards/payouts/:id', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    const admin = getCurrentUser(req);
    if (!admin) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    try {
      const payout = hostRewardPayoutAction(admin, req.params.id, req.body?.action, { transferId: req.body?.transferId });
      res.json({ success: true, payout, hostRewards: hostRewardAdminView() });
    } catch (err) {
      if (err instanceof HostRewardError) return res.status(err.status).json({ error: err.code, message: err.message });
      console.error('[host rewards admin]', err);
      res.status(500).json({ error: 'FAILED', message: 'Something went wrong.' });
    }
  });

  app.get('/api/admin/direct-pay/safety-net', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    res.json(safetyNetAdminView());
  });
  const safetyNetAdmin = (fn: (admin: User, req: Request) => unknown) => (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    const admin = getCurrentUser(req);
    if (!admin) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    try {
      const result = fn(admin, req);
      res.json({ success: true, result, safetyNet: safetyNetAdminView() });
    } catch (err) {
      safetyNetFail(res, err);
    }
  };
  // Add MutualPool money (SEED) or correct the balance (ADJUSTMENT, with a reason).
  app.post('/api/admin/direct-pay/safety-net/money', safetyNetAdmin((admin, req) => addSafetyNetMoney(admin, req.body?.kind, req.body?.amountUsd, req.body?.note)));
  app.post('/api/admin/direct-pay/safety-net/settings', safetyNetAdmin((admin, req) => setSafetyNetLowBalanceAlert(admin, req.body?.lowBalanceAlertUsd)));
  app.post('/api/admin/direct-pay/safety-net/payouts/:id', safetyNetAdmin((admin, req) => safetyNetPayoutAction(admin, req.params.id, req.body?.action, { reason: req.body?.reason, transferId: req.body?.transferId })));
  app.post('/api/admin/direct-pay/safety-net/charges/:id/resolve', safetyNetAdmin((admin, req) => {
    const charge = resolveSafetyNetCharge(req.params.id, req.body?.outcome);
    addAuditLog(charge.podId, admin.id, admin.displayName, 'SAFETY_NET_CHARGE_RESOLVED' as any, `Resolved safety-net charge ${charge.id} for ${charge.userName} as ${charge.status}.`, { chargeId: charge.id });
    return charge;
  }));

  app.get('/api/admin/direct-pay/fees', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    res.json(directPayAdminFeeView());
  });
  app.post('/api/admin/direct-pay/fee-charges/:id/resolve', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    const admin = getCurrentUser(req);
    try {
      const charge = resolveDirectPayFeeCharge(req.params.id, req.body?.outcome);
      addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Admin', 'DIRECT_PAY_FEES_RESOLVED' as any, `Resolved fee charge ${charge.id} for ${charge.userName} as ${charge.status}.`, { chargeId: charge.id });
      res.json({ success: true, charge });
    } catch (err) {
      feeFail(res, err);
    }
  });

  // Admin review: disputed payments, and payments marked paid but unconfirmed 48h after the deadline.
  app.get('/api/admin/direct-pay/review', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    res.json({ payments: directPayReviewQueue() });
  });
  app.post('/api/admin/direct-pay/payments/:id/resolve', (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Administrator role required.' });
    const admin = getCurrentUser(req);
    if (!admin) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    try {
      const p = resolveDirectPayment(req.params.id, admin, req.body || {});
      res.json({ success: true, payment: p });
    } catch (err) {
      directPayFail(res, err);
    }
  });

  // Start (or redo) the member's Astra connection: returns Astra's sign-in URL.
  app.post('/api/payments/astra/connect', (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    if (!railEnabled()) return paymentsOff(res);
    if (restrictionFor(user)) return accountRestrictedResponse(res, user);
    res.json({ url: astraConnectUrl(user, appUrl(), typeof req.body?.phone === 'string' ? req.body.phone : undefined) });
  });

  // Astra redirects the member's browser here. The signed state identifies them.
  app.get('/api/payments/astra/callback', async (req: Request, res: Response) => {
    const back = (outcome: string) => res.redirect(`${appUrl()}/?payments=${outcome}`);
    if (!railEnabled()) return back('unavailable');
    const code = getQueryValue(req, 'code');
    const state = getQueryValue(req, 'state');
    if (!code || !state) return back(getQueryValue(req, 'error') ? 'cancelled' : 'failed');
    try {
      const connectedUser = await completeAstraConnect(code, state, appUrl());
      back(connectedUser.astra?.accountId ? 'connected' : 'no_bank');
    } catch (err) {
      console.error('[astra callback]', err instanceof Error ? err.message : err);
      back('failed');
    }
  });

  app.post('/api/payments/astra/refresh', async (req: Request, res: Response) => {
    const user = getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    if (!railEnabled()) return paymentsOff(res);
    try {
      await refreshAstraMember(user);
      res.json({ ...railStatus(), ...astraMemberView(user), ready: paymentsReady(user) });
    } catch (err) {
      paymentsFail(res, err);
    }
  });

  // Astra webhooks: transfer_created / transfer_updated (thin payload; we fetch the transfer).
  app.post('/api/webhooks/astra', async (req: Request, res: Response) => {
    if (!railEnabled()) return paymentsOff(res);
    const rawBody: Buffer | undefined = (req as any).rawBody;
    if (!rawBody || !verifyAstraSignature(rawBody, getHeaderValue(req, 'astra-verification'), process.env.ASTRA_API_SECRET)) {
      return res.status(401).json({ error: 'BAD_SIGNATURE' });
    }
    let event: any;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch { return res.status(400).json({ error: 'BAD_JSON' }); }
    try {
      res.json({ received: true, note: await handleAstraWebhook(event) });
    } catch (err) {
      console.error('[astra webhook]', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'WEBHOOK_FAILED' });
    }
  });

  // Weekly: keep members' Astra refresh tokens (10-day life) alive.
  app.post('/api/platform/schedule/astra-refresh-tokens', async (req: Request, res: Response) => {
    const provided = getHeaderValue(req, 'x-cron-secret');
    const cronOk = Boolean(process.env.CRON_SECRET) && provided === process.env.CRON_SECRET;
    if (!cronOk && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN' });
    if (!railEnabled()) return paymentsOff(res);
    res.json({ success: true, ...(await refreshAstraTokens()) });
  });

  app.get('/api/admin/payments', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    res.json(railReport());
  });

  // Re-check pending transfers with the provider (fallback if a webhook was missed).
  app.post('/api/platform/schedule/payments-reconcile', async (req: Request, res: Response) => {
    const provided = getHeaderValue(req, 'x-cron-secret');
    const cronOk = Boolean(process.env.CRON_SECRET) && provided === process.env.CRON_SECRET;
    if (!cronOk && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN' });
    if (!railEnabled()) return paymentsOff(res);
    res.json({ success: true, ...(await reconcilePendingTransfers()) });
  });

  app.get('/api/admin/custody', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    res.json({
      status: custodyStatus(),
      pending: pendingMovements().slice(0, 100),
      failed: custodyMovements.filter(m => m.status === 'FAILED' || m.status === 'RETURNED').slice(0, 100),
      recent: custodyMovements.slice(0, 100),
    });
  });

  // Execute pending book transfers now (the scheduler does this every minute).
  app.post('/api/platform/schedule/custody-settle', async (req: Request, res: Response) => {
    const provided = getHeaderValue(req, 'x-cron-secret');
    const cronOk = Boolean(process.env.CRON_SECRET) && provided === process.env.CRON_SECRET;
    if (!cronOk && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN' });
    const result = await settlePendingMovements();
    savePodsToDisk();
    res.json({ success: true, mode: custodyMode(), ...result });
  });

  // Admin: resume a paused pod once its defaults are settled (or force it).
  app.post('/api/admin/pods/:id/resume', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    const pod = pods.find(p => p && p.id === req.params.id);
    if (!pod) return res.status(404).json({ error: 'Pod not found' });
    if (pod.status !== 'PAUSED') return res.status(400).json({ error: 'NOT_PAUSED', message: 'This pod is not paused.' });
    const stillDefaulting = defaultingUserIds(pod.id, depositDefaults).filter(id => pod.members.some(m => m.userId === id));
    if (stillDefaulting.length > 0 && !req.body?.force) {
      return res.status(409).json({ error: 'DEFAULTS_UNSETTLED', message: `${stillDefaulting.length} current member(s) still have unsettled defaults. Settle or remove them first, or pass force: true.` });
    }
    pod.status = 'ACTIVE';
    pod.pausedAt = undefined;
    pod.pauseReason = undefined;
    addAuditLog(pod.id, admin.id, admin.displayName, 'POD_RESUMED', `Pod resumed by ${admin.displayName}. Weekly deposits and payouts continue from Week ${pod.currentCycleWeek || 1}.`, { force: Boolean(req.body?.force) });
    notifyPodMembers(pod, {
      type: 'POD_RESUMED',
      title: '▶️ Pod resumed',
      message: `"${pod.name}" is active again. Weekly deposits and payouts continue from Week ${pod.currentCycleWeek || 1}.`,
      email: { kind: 'pod_resumed', subject: `"${pod.name}" has resumed`, text: `"${pod.name}" is active again. Weekly deposits and payouts continue from Week ${pod.currentCycleWeek || 1}. Keep enough balance for Thursday.` },
    });
    savePodsToDisk();
    requestFlush();
    res.json({ success: true, pod });
  });

  // Run the default controls now (the scheduler does this every minute). The
  // cron secret or an admin may call it; DEMO_MODE accepts a clock override so
  // tests can jump past the 24-hour window.
  app.post('/api/platform/schedule/delinquency-tick', async (req: Request, res: Response) => {
    const provided = getHeaderValue(req, 'x-cron-secret');
    const cronOk = Boolean(process.env.CRON_SECRET) && provided === process.env.CRON_SECRET;
    if (!cronOk && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN' });
    let now = new Date();
    if (DEMO_MODE && req.body?.now) {
      const t = new Date(req.body.now);
      if (!isNaN(t.getTime())) now = t;
    }
    const result = await runDelinquencyTick(now);
    res.json({ success: true, now: now.toISOString(), ...result });
  });

  app.post('/api/admin/defaults/:id/write-off', (req: Request, res: Response) => {
    const admin = getCurrentUser(req);
    if (!admin || !checkIsAdmin(req)) {
      return res.status(403).json({ error: 'Access denied. Administrator role required.' });
    }
    const d = depositDefaults.find(x => x.id === req.params.id);
    if (!d) return res.status(404).json({ error: 'DEFAULT_NOT_FOUND', message: 'Default record not found.' });
    if (achCollections.some(c => c.defaultId === d.id && c.status === 'PROCESSING')) {
      return res.status(409).json({ error: 'COLLECTION_IN_PROGRESS', message: 'Wait for the processing ACH debit to settle before writing this off.' });
    }
    const reason = (typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '') || 'Written off by administrator';
    const remaining = defaultRemainingUsd(d);
    d.status = 'WRITTEN_OFF';
    d.writeOffReason = reason;
    d.updatedAt = new Date().toISOString();
    d.recoveries.push({ at: d.updatedAt, amountUsd: remaining, source: 'WRITE_OFF', ref: reason });
    addAuditLog(d.podId, admin.id, admin.displayName, 'DEFAULT_WRITTEN_OFF', `Wrote off $${remaining.toFixed(2)} still owed by ${d.userName} for the Week ${d.cycleWeek} default in "${d.podName}": ${reason}`, { defaultId: d.id, writtenOffUsd: remaining, reason });
    res.json({ success: true, default: defaultView(d) });
  });

  // 11. Autonomous / System Escrow Deposit Injection for Vacant or Defaulted Slots
  // Platform escrow advances: administrators / scheduler only, once per vacant
  // or defaulted slot per cycle.
  app.post(['/api/pods/:id/system-deposit', '/pods/:id/system-deposit'], async (req: Request, res: Response) => {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'System escrow deposits are restricted to administrators.' });
    }
    const user = getCurrentUser(req);
    const pod = await findPodById(req.params.id, user || undefined);
    if (!pod) return res.status(404).json({ error: 'Pod not found' });
    if (isOffLedgerPod(pod)) {
      return res.status(409).json({ error: 'OFF_LEDGER_POD', message: 'This pod does not hold money in the MutualPool ledger, so there is nothing to deposit into.' });
    }
    if (pod.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'POD_NOT_ACTIVE', message: 'System deposits can only be made into an active pod.' });
    }
    const cycleId = `cyc_w${pod.currentCycleWeek || 1}`;
    const memberDepositsThisCycle = deposits.filter(d => d && d.podId === pod.id && d.cycleId === cycleId && d.status === 'COMPLETE').length;
    if (memberDepositsThisCycle >= (pod.members?.length || 0)) {
      return res.status(400).json({ error: 'CYCLE_FULLY_FUNDED', message: 'Every slot already has a deposit for this cycle.' });
    }

    const depositAmount = pod.depositTier || 20;
    pod.currentWeeklyCollected = (pod.currentWeeklyCollected || 0) + depositAmount;
    pod.systemEscrowActive = true;
    pod.systemEscrowDrawnUsd = (pod.systemEscrowDrawnUsd || 0) + depositAmount;

    const sysDeposit: Deposit = {
      id: newLedgerId('dep_system_escrow'),
      membershipId: `pm_system_escrow_${pod.id}`,
      podId: pod.id,
      cycleId: `cyc_w${pod.currentCycleWeek || 1}`,
      userId: 'usr_system_escrow_liquidity',
      userName: '🤖 System Deposits Escrow Account',
      amount: depositAmount,
      stripePaymentId: newLedgerId('ledger_system_escrow'),
      status: 'COMPLETE',
      createdAt: new Date().toISOString(),
    };
    deposits.unshift(sysDeposit);

    addAuditLog(
      pod.id,
      'usr_system_escrow_liquidity',
      '🤖 Lainie (Autonomous System Custodian)',
      'SYSTEM_ESCROW_DEPOSIT_DISBURSED',
      `🤖 Disbursed $${depositAmount.toFixed(2)} deposit from Platform System Deposits Escrow Account for Week ${pod.currentCycleWeek}. Total system liquidity advanced to pod: $${pod.systemEscrowDrawnUsd.toFixed(2)}. Payout pot is 100% whole.`,
      { depositAmount, cycleWeek: pod.currentCycleWeek, totalEscrowDrawn: pod.systemEscrowDrawnUsd }
    );

    savePodsToDisk();

    res.json({
      success: true,
      pod,
      deposit: sysDeposit,
      systemEscrowDrawnUsd: pod.systemEscrowDrawnUsd,
      currentWeeklyCollected: pod.currentWeeklyCollected,
    });
  });

// --- ADVERTISER / BRAND PARTNER CAMPAIGN INQUIRIES ---
const ADVERTISER_INQUIRIES_FILE = path.join(DATA_DIR, 'advertiser_inquiries.json');

function loadAdvertiserInquiries(): any[] {
  if (IS_PRODUCTION) return [];
  try {
    const data = safeReadFile(ADVERTISER_INQUIRIES_FILE);
    if (data) {
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Failed to load advertiser inquiries:', err);
  }
  return [];
}

let advertiserInquiries: any[] = loadAdvertiserInquiries();

function saveAdvertiserInquiries(inquiries: any[]) {
  if (isPersistenceEnabled()) {
    requestFlush();
    return;
  }
  try {
    safeWriteFile(ADVERTISER_INQUIRIES_FILE, JSON.stringify(inquiries, null, 2));
  } catch (err) {
    console.error('Failed to save advertiser inquiries:', err);
  }
}

app.post('/api/campaigns/advertiser-inquiry', async (req: Request, res: Response) => {
  try {
    const {
      brandName,
      contactName,
      contactEmail,
      contactPhone,
      websiteUrl,
      targetMarkets,
      campaignObjective,
      estimatedBudget,
      fleetSizeTarget,
      campaignDurationWeeks,
      apparelTypes,
      customNotes,
      brandKit: rawBrandKit,
    } = req.body;

    if (!brandName || !contactEmail) {
      return res.status(400).json({ error: 'Brand name and contact email are required' });
    }
    const tooLong = [brandName, contactName, contactEmail, contactPhone, websiteUrl, campaignObjective, estimatedBudget]
      .some(v => v !== undefined && (typeof v !== 'string' || v.length > 300))
      || (customNotes !== undefined && (typeof customNotes !== 'string' || customNotes.length > 5000))
      || (targetMarkets !== undefined && (!Array.isArray(targetMarkets) || targetMarkets.length > 50))
      || (apparelTypes !== undefined && (!Array.isArray(apparelTypes) || apparelTypes.length > 20));
    if (tooLong) {
      return res.status(400).json({ error: 'One or more fields are too long or invalid.' });
    }

    // What they want printed (optional). Its logo was uploaded beforehand.
    let brandKit: BrandKit | null = null;
    if (rawBrandKit !== undefined && rawBrandKit !== null) {
      brandKit = cleanBrandKit(typeof rawBrandKit === 'object' ? { ...rawBrandKit, brandName: rawBrandKit.brandName || brandName } : rawBrandKit);
      if (!brandKit) return res.status(400).json({ error: 'INVALID_BRAND_KIT', message: 'Check your apparel details and try again.' });
      if (rawBrandKit.websiteUrl && !normalizeWebsite(rawBrandKit.websiteUrl)) return res.status(400).json({ error: 'INVALID_WEBSITE', message: 'Check the website for the QR code, for example yourbrand.com.' });
      if (rawBrandKit.phone && !normalizePhone(rawBrandKit.phone)) return res.status(400).json({ error: 'INVALID_PHONE', message: 'Check the phone number to print, for example (555) 010-0199.' });
      if (brandKit.logoId && !keepBrandLogo(brandKit.logoId)) return res.status(409).json({ error: 'LOGO_EXPIRED', message: 'Please upload your logo again.' });
    }

    const sender = getCurrentUser(req);
    const newInquiry = {
      id: `inq_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      // Signed in: the approval applies to this account (see advertiserApproval.ts).
      ...(sender && sender.id !== 'usr_guest' ? { userId: sender.id } : {}),
      brandName: String(brandName).trim(),
      contactName: String(contactName || 'Partner').trim(),
      contactEmail: String(contactEmail).trim(),
      contactPhone: contactPhone ? String(contactPhone).trim() : '',
      websiteUrl: websiteUrl ? String(websiteUrl).trim() : '',
      targetMarkets: Array.isArray(targetMarkets) ? targetMarkets.map(String).map(s => s.slice(0, 60)) : ['national'],
      campaignObjective: String(campaignObjective || 'Brand Awareness'),
      estimatedBudget: String(estimatedBudget || '$5,000 - $15,000'),
      fleetSizeTarget: Number(fleetSizeTarget) || 100,
      campaignDurationWeeks: Number(campaignDurationWeeks) || 4,
      apparelTypes: Array.isArray(apparelTypes) ? apparelTypes.map(String).map(s => s.slice(0, 40)) : ['hoodie'],
      customNotes: customNotes ? String(customNotes).trim() : '',
      ...(brandKit ? { brandKit } : {}),
      submittedAt: new Date().toISOString(),
      status: 'NEW',
    };

    advertiserInquiries.unshift(newInquiry);
    sendEmail({
      to: newInquiry.contactEmail,
      kind: 'advertiser_inquiry_received',
      subject: `We received your campaign inquiry for ${newInquiry.brandName}`,
      text: `Hi ${newInquiry.contactName},\n\nThanks for your interest in running a campaign with MutualPool. We received your inquiry for ${newInquiry.brandName} and will review it shortly. We'll email you at this address once your brand is approved, so you can design courier gear and launch your campaign.${newInquiry.brandKit ? `\n\nWe also received your hoodie design: ${[newInquiry.brandKit.logoId ? 'your logo' : '', 'your brand name', newInquiry.brandKit.messageTop || newInquiry.brandKit.messageMain ? 'your message' : '', newInquiry.brandKit.websiteUrl || newInquiry.brandKit.phone || newInquiry.brandKit.location ? 'your contact details' : ''].filter(Boolean).join(', ')}. Nothing is printed until your brand is approved.` : ''}\n\nThe MutualPool team\n${appUrl()}/advertise`,
      onChange: requestFlush,
    });
    saveAdvertiserInquiries(advertiserInquiries);

    console.log(`[Advertiser Inquiry] New campaign lead ${newInquiry.id}`);
    notifyAdmins({
      type: 'STATUS_CHANGE',
      title: '📣 New advertiser inquiry',
      message: `${newInquiry.brandName} (${newInquiry.contactName}, ${newInquiry.contactEmail}) asked to launch a campaign${newInquiry.brandKit ? ' and sent a hoodie design' : ''}. Approve or decline it in Admin Ops > Advertiser inquiries.`,
      metadata: { advertiserInquiryId: newInquiry.id },
    });

    res.json({
      success: true,
      message: 'Campaign inquiry submitted successfully. A Brand Partnerships Director will reach out within 24 hours.',
      inquiry: { id: newInquiry.id, brandName: newInquiry.brandName, submittedAt: newInquiry.submittedAt, status: newInquiry.status },
    });
  } catch (err: any) {
    console.error('Error submitting advertiser inquiry:', err);
    res.status(500).json({ error: 'Failed to submit advertiser inquiry', details: err?.message });
  }
});

// --- PARTNERS PAGE: pilot requests from employers, fleets, unions and platforms ---
let partnerInquiries: any[] = [];
const PARTNER_TYPES = new Set(['fleet', 'warehouse', 'hospitality', 'union', 'church', 'platform', 'other']);
const PARTNER_INTERESTS = new Set(['pods', 'perks', 'payroll', 'apparel', 'cobrand']);
const PARTNER_STATUSES = new Set(['NEW', 'CONTACTED', 'WON', 'DECLINED']);

// Every admin gets the whole request by email; replying writes to the partner.
function emailAdminsAboutPartner(q: any): void {
  const line = (label: string, value: unknown) => (value ? `\n${label}: ${value}` : '');
  const text = `${q.orgName} asked for a MutualPool pilot from the Partners page. The page promises a reply within two business days.

Organization: ${q.orgName}${line('Partner type', q.orgType)}${line('Contact', q.contactName)}${line('Email', q.contactEmail)}${line('Phone', q.contactPhone)}${line('Workforce size', q.workforceSize)}${line('City or metro', q.metro)}${line('Pay schedule', q.payCadence)}${line('Interested in', q.interests.join(', '))}${line('Page language', q.language)}${q.notes ? `\n\nNotes:\n${q.notes}` : ''}

Reply to this email to write to them. Then update the request in Admin Ops, under Partner pilot requests: ${appUrl()}`;
  const recipients = new Set(adminUsers().map(a => (a.email || '').trim().toLowerCase()).filter(Boolean));
  if (!recipients.size) recipients.add(process.env.SUPPORT_EMAIL || 'support@themutualpool.com');
  for (const to of recipients) {
    sendEmail({
      to,
      kind: 'admin_partner_inquiry',
      subject: `New partner pilot request: ${q.orgName.replace(/\s+/g, ' ')}`,
      text,
      replyTo: q.contactEmail,
      footer: 'You are getting this because you are a MutualPool administrator.',
      onChange: requestFlush,
    });
  }
}

app.post('/api/partners/inquiry', publicFormRateLimiter, (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const orgName = str(b.orgName, 120);
    const contactName = str(b.contactName, 120);
    const contactEmail = str(b.contactEmail, 200);
    if (!orgName || !contactName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      return res.status(400).json({ error: 'VALIDATION', message: 'Organization, contact name and a valid work email are required.' });
    }
    const orgType = PARTNER_TYPES.has(String(b.orgType)) ? String(b.orgType) : 'other';
    const interests = Array.isArray(b.interests) ? b.interests.map(String).filter(i => PARTNER_INTERESTS.has(i)).slice(0, 5) : [];
    const workforceSize = Number(b.workforceSize);
    const inquiry = {
      id: `pin_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      orgName,
      orgType,
      contactName,
      contactEmail,
      contactPhone: str(b.contactPhone, 40),
      workforceSize: Number.isFinite(workforceSize) && workforceSize > 0 ? Math.min(Math.round(workforceSize), 1_000_000) : undefined,
      metro: str(b.metro, 120),
      payCadence: ['weekly', 'biweekly', 'daily', 'other'].includes(String(b.payCadence)) ? String(b.payCadence) : 'other',
      interests,
      notes: str(b.notes, 3000),
      language: getHeaderValue(req, 'x-app-language') || 'en',
      submittedAt: new Date().toISOString(),
      status: 'NEW',
    };
    partnerInquiries.unshift(inquiry);
    requestFlush();
    notifyAdmins({
      type: 'STATUS_CHANGE',
      title: '🤝 New partner pilot request',
      message: `${inquiry.orgName} (${inquiry.orgType}) asked for a pilot. Contact ${inquiry.contactName}, ${inquiry.contactEmail}${inquiry.metro ? `, ${inquiry.metro}` : ''}.`,
      metadata: { partnerInquiryId: inquiry.id },
    });
    emailAdminsAboutPartner(inquiry);
    console.log(`[Partner Inquiry] ${inquiry.id} ${inquiry.orgName} (${inquiry.orgType})`);
    sendEmail({
      to: contactEmail,
      kind: 'partner_inquiry_received',
      subject: 'We received your MutualPool pilot request',
      text: `Hi ${contactName},\n\nThanks for your interest in bringing MutualPool to ${orgName}. We received your pilot request and will be in touch shortly to talk through next steps.\n\nThe MutualPool team\n${appUrl()}/partners`,
      onChange: requestFlush,
    });
    res.json({ success: true, inquiry: { id: inquiry.id, submittedAt: inquiry.submittedAt } });
  } catch (err: any) {
    console.error('Error submitting partner inquiry:', err);
    res.status(500).json({ error: 'FAILED_TO_SUBMIT' });
  }
});

app.get('/api/admin/partner-inquiries', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) {
    return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  }
  res.json({ inquiries: partnerInquiries });
});

app.post('/api/admin/partner-inquiries/:id/status', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user || !checkIsAdmin(req)) {
    return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  }
  const inquiry = partnerInquiries.find(q => q.id === req.params.id);
  if (!inquiry) return res.status(404).json({ error: 'Request not found' });
  const status = String(req.body?.status || '');
  if (!PARTNER_STATUSES.has(status)) return res.status(400).json({ error: 'Invalid status' });
  if (inquiry.status !== status) {
    inquiry.status = status;
    inquiry.statusUpdatedAt = new Date().toISOString();
    inquiry.statusUpdatedBy = user.displayName || 'Admin';
    requestFlush();
  }
  res.json({ success: true, inquiry });
});

// ===========================================================================
// APP HEALTH & USAGE INSIGHT (src/server/telemetry.ts). In-house only.
// Errors users hit (grouped, by screen), journey funnels, screen views and
// feedback. Users who opt out of usage data are never recorded or counted.
// ===========================================================================
let appErrors: AppErrorGroup[] = [];
let userJourneys: UserJourney[] = [];
let telemetryDays: TelemetryDay[] = [];
let userFeedback: Array<{
  id: string; at: string; kind: 'easy' | 'hard' | 'problem'; step?: string; comment: string; screen: string;
  userId?: string; appVersion?: string; lastError?: string; breadcrumbs: string[]; browser: string; os: string; device: string; state: 'NEW' | 'DONE';
}> = [];
const journeyIndex = new Map<string, UserJourney>();
function reindexJourneys() {
  journeyIndex.clear();
  for (const j of userJourneys) if (j?.id) journeyIndex.set(j.id, j);
}
const errorSessionSeen = new Set<string>();
const daySessionSeen = new Set<string>();
const MAX_FEEDBACK = 3000;

function telemetryDay(now: Date): TelemetryDay {
  const id = dayId(now);
  let d = telemetryDays.find(x => x.id === id);
  if (!d) {
    d = { id, date: id.slice(4), screens: {}, errorsByScreen: {}, sessions: 0, updatedAt: now.toISOString() };
    telemetryDays.push(d);
    const cutoff = new Date(now.getTime() - TELEMETRY_DAYS_KEPT * 86_400_000).toISOString().slice(0, 10);
    telemetryDays = telemetryDays.filter(x => x.date >= cutoff);
    appErrors = appErrors.filter(e => e.lastSeen.slice(0, 10) >= cutoff);
    errorSessionSeen.clear();
    daySessionSeen.clear();
  }
  return d;
}

function bumpCounter(map: Record<string, number>, key: string, maxKeys = 300) {
  if (map[key] === undefined && Object.keys(map).length >= maxKeys) return;
  map[key] = (map[key] || 0) + 1;
}

const usageDataOff = (u?: User | null) => Boolean(u?.usageDataOptOut);

app.post('/api/telemetry', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (usageDataOff(user)) return res.status(204).end();
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items.slice(0, 40) : [];
  const visitorId = typeof b.visitorId === 'string' && /^[a-z0-9]{8,40}$/i.test(b.visitorId) ? b.visitorId : '';
  const sessionId = typeof b.sessionId === 'string' && /^[a-z0-9]{8,40}$/i.test(b.sessionId) ? b.sessionId : '';
  const appVersion = typeof b.appVersion === 'string' ? b.appVersion.slice(0, 24) : undefined;
  const language = typeof b.language === 'string' ? b.language.slice(0, 5) : undefined;
  const country = (req as any).country?.countryCode;
  const ua = String(req.headers['user-agent'] || '');
  const now = new Date();
  const day = telemetryDay(now);
  const userKey = user ? user.id : visitorId ? `v:${visitorId}` : '';

  if (sessionId && !daySessionSeen.has(sessionId)) {
    daySessionSeen.add(sessionId);
    day.sessions += 1;
  }
  // Steps taken before signing in carry over to the account.
  if (user && visitorId) {
    const visitor = journeyIndex.get(`v:${visitorId}`);
    if (visitor) {
      const own = journeyIndex.get(user.id) || { id: user.id, steps: {}, updatedAt: now.toISOString() };
      mergeJourneys(own, visitor);
      if (!journeyIndex.has(user.id)) { userJourneys.push(own); journeyIndex.set(user.id, own); }
      userJourneys = userJourneys.filter(j => j.id !== visitor.id);
      journeyIndex.delete(visitor.id);
    }
  }

  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    if (it.t === 'screen' && typeof it.screen === 'string') {
      bumpCounter(day.screens, cleanTelemetryText(it.screen, 60));
    } else if (it.t === 'step' && typeof it.step === 'string' && (CLIENT_STEPS as readonly string[]).includes(it.step) && userKey) {
      let j = journeyIndex.get(userKey);
      if (!j) { j = { id: userKey, steps: {}, updatedAt: now.toISOString() }; userJourneys.push(j); journeyIndex.set(userKey, j); }
      markStep(j, it.step, now);
    } else if (it.t === 'error' && ['crash', 'error', 'api', 'ui'].includes(it.kind) && typeof it.message === 'string') {
      const report = {
        kind: it.kind as AppErrorGroup['kind'],
        message: cleanTelemetryText(it.message, 300),
        stack: typeof it.stack === 'string' ? it.stack.slice(0, 6000) : undefined,
        method: typeof it.method === 'string' ? it.method.slice(0, 8).toUpperCase() : undefined,
        path: typeof it.path === 'string' ? pathTemplate(it.path) : undefined,
        status: Number.isFinite(Number(it.status)) ? Number(it.status) : undefined,
        code: typeof it.code === 'string' ? cleanTelemetryText(it.code, 60) : undefined,
        screen: typeof it.screen === 'string' ? it.screen : 'unknown',
        breadcrumbs: Array.isArray(it.breadcrumbs) ? it.breadcrumbs.filter((x: unknown) => typeof x === 'string').slice(-10) : [],
      };
      const fp = errorFingerprint(report);
      const seenKey = `${fp}|${sessionId || userKey}`;
      const newSession = !errorSessionSeen.has(seenKey);
      if (newSession) errorSessionSeen.add(seenKey);
      const existing = appErrors.find(e => e.id === fp);
      const { group, reopened, shouldAlert } = recordError(existing, report, {
        fingerprint: fp, now, userKey: userKey || `s:${sessionId}`, userId: user?.id, ua, appVersion, language, country, newSession,
      });
      if (!existing) appErrors.push(group);
      bumpCounter(day.errorsByScreen, cleanTelemetryText(report.screen, 60) || 'unknown');
      if (shouldAlert) {
        const where = Object.entries(group.screens).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => s).join(', ');
        reportIncident('warning', 'client_error', `${reopened ? 'Back again' : 'New problem'} in the app (${group.userIds.length} users, on ${where}): ${group.kind === 'api' ? `${group.method} ${group.path} → ${group.status} ${group.code || ''}` : group.message}`, { errorId: group.id });
      }
    }
  }
  day.updatedAt = now.toISOString();
  requestFlush();
  res.status(204).end();
});

app.post('/api/telemetry/preference', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const target = users.find(u => u && u.id === user.id) || user;
  target.usageDataOptOut = req.body?.optOut === true;
  if (target.usageDataOptOut) {
    userJourneys = userJourneys.filter(j => j.id !== target.id);
    journeyIndex.delete(target.id);
  }
  saveUsersToDisk();
  requestFlush();
  res.json({ success: true, usageDataOptOut: target.usageDataOptOut });
});

app.post('/api/feedback', publicFormRateLimiter, (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  const b = req.body || {};
  const kind = ['easy', 'hard', 'problem'].includes(b.kind) ? b.kind : null;
  if (!kind) return res.status(400).json({ error: 'VALIDATION' });
  const comment = cleanTelemetryText(b.comment, 2000);
  if (kind === 'problem' && comment.length < 3 && !b.lastError) return res.status(400).json({ error: 'VALIDATION', message: 'Tell us what went wrong.' });
  const ua = simplifyUserAgent(String(req.headers['user-agent'] || ''));
  const entry = {
    id: newLedgerId('fb'),
    at: new Date().toISOString(),
    kind,
    step: typeof b.step === 'string' ? cleanTelemetryText(b.step, 60) : undefined,
    comment,
    screen: cleanTelemetryText(b.screen, 60) || 'unknown',
    userId: user?.id,
    appVersion: typeof b.appVersion === 'string' ? b.appVersion.slice(0, 24) : undefined,
    lastError: b.lastError ? cleanTelemetryText(b.lastError, 300) : undefined,
    breadcrumbs: Array.isArray(b.breadcrumbs) ? b.breadcrumbs.filter((x: unknown) => typeof x === 'string').slice(-10).map((x: string) => cleanTelemetryText(x, 80)) : [],
    browser: ua.browser, os: ua.os, device: ua.device,
    state: 'NEW' as const,
  };
  userFeedback = [entry, ...userFeedback].slice(0, MAX_FEEDBACK);
  if (kind === 'problem') {
    notifyAdmins({ type: 'STATUS_CHANGE', title: '🐞 Problem reported', message: `On ${entry.screen}: "${comment.slice(0, 160)}"${entry.lastError ? ` (last error: ${entry.lastError.slice(0, 80)})` : ''}. See Admin Ops → App health → Feedback.`, metadata: { feedbackId: entry.id } });
  }
  requestFlush();
  res.json({ success: true });
});

// Journeys = steps the app reported + steps derived from what the server
// already records (so every existing user is included).
function buildJourneys(): UserJourney[] {
  const out = new Map<string, UserJourney>();
  const get = (id: string) => {
    let j = out.get(id);
    if (!j) { j = { id, steps: {}, updatedAt: '' }; out.set(id, j); }
    return j;
  };
  const set = (id: string, step: string, at?: string) => {
    if (!at || isNaN(new Date(at).getTime())) return;
    const j = get(id);
    if (!j.steps[step] || at < j.steps[step]) j.steps[step] = at;
  };
  const optedOut = new Set(users.filter(u => u?.usageDataOptOut).map(u => u.id));
  for (const j of userJourneys) {
    if (!j || optedOut.has(j.id)) continue;
    for (const [s, at] of Object.entries(j.steps)) set(j.id, s, at);
  }
  for (const u of users) {
    if (!u || optedOut.has(u.id)) continue;
    set(u.id, 'account_created', u.createdAt);
    if (u.kycStatus === 'VERIFIED') set(u.id, 'identity_verified', u.kycVerifiedAt || u.createdAt);
    if (u.debitMandate?.acceptedAt) set(u.id, 'bank_authorized', u.debitMandate.acceptedAt);
  }
  for (const m of custodyMovements) {
    const uid = m?.refs?.userId;
    if (!uid || optedOut.has(uid)) continue;
    if (m.purpose === 'TOPUP') set(uid, 'funds_added', m.createdAt);
  }
  for (const p of pods) {
    if (!p) continue;
    const pool = p.creatorPoolId ? creatorPools.find(x => x.id === p.creatorPoolId) : undefined;
    if (!p.creatorPoolId && p.createdBy && !optedOut.has(p.createdBy)) set(p.createdBy, 'pod_created', p.createdAt);
    for (const m of p.members || []) {
      if (!m?.userId || optedOut.has(m.userId)) continue;
      if (p.creatorPoolId && !p.partnerPool) {
        if (m.userId !== p.creatorId) {
          set(m.userId, 'follower_seated', m.joinedAt);
          if (pool && !optedOut.has(pool.creatorId)) set(pool.creatorId, 'creator_first_follower', m.joinedAt);
        }
      } else if (m.userId !== p.createdBy) {
        set(m.userId, 'pod_joined', m.joinedAt);
      }
      if (m.payoutProcessedAt) set(m.userId, 'first_payout', m.payoutProcessedAt);
    }
  }
  for (const c of creatorProfiles) {
    if (!c || optedOut.has(c.userId)) continue;
    set(c.userId, 'creator_profile_created', c.createdAt);
    const connected = c.accounts.map(a => a.connectedAt).sort()[0];
    set(c.userId, 'creator_account_connected', connected);
    set(c.userId, 'creator_approved', c.approvedAt);
  }
  for (const pool of creatorPools) {
    if (pool && !pool.partnerPool && !optedOut.has(pool.creatorId)) set(pool.creatorId, 'creator_pool_opened', pool.openedAt);
  }
  return Array.from(out.values());
}

const sourceMapCache = new Map<string, InstanceType<typeof SourceMapConsumer> | null>();
function loadClientSourceMap(file: string) {
  if (!/^assets\/[A-Za-z0-9_.-]+\.js$/.test(file)) return null;
  if (sourceMapCache.has(file)) return sourceMapCache.get(file)!;
  let consumer: InstanceType<typeof SourceMapConsumer> | null = null;
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'dist', `${file}.map`), 'utf8');
    consumer = new SourceMapConsumer(JSON.parse(raw));
  } catch {
    consumer = null;
  }
  sourceMapCache.set(file, consumer);
  return consumer;
}

// A visitor arrived from a sleeve QR code. Counted once per visitor and design
// every 12 hours; nothing about the visitor is stored.
app.post('/api/track/sleeve-scan', (req: Request, res: Response) => {
  const raw = typeof req.body?.designId === 'string' ? req.body.designId : '';
  const designId = /^gdes_[A-Za-z0-9_]{4,80}$/.test(raw) ? raw : '';
  const key = `${req.ip || 'unknown'}|${designId}`;
  const now = Date.now();
  if (now - (recentSleeveScans.get(key) || 0) < SLEEVE_SCAN_REPEAT_MS) return res.json({ counted: false });
  recentSleeveScans.set(key, now);
  if (recentSleeveScans.size > 20_000) for (const [k, t] of recentSleeveScans) if (now - t > SLEEVE_SCAN_REPEAT_MS) recentSleeveScans.delete(k);
  const st = sleeveStats();
  const day = new Date(now).toISOString().slice(0, 10);
  st.total += 1;
  st.byDay[day] = (st.byDay[day] || 0) + 1;
  if (designId && gearDesigns.some(d => d.id === designId)) st.byDesign[designId] = (st.byDesign[designId] || 0) + 1;
  else st.untagged += 1;
  st.updatedAt = new Date(now).toISOString();
  requestFlush();
  res.json({ counted: true });
});

app.get('/api/admin/sleeve-scans', (req: Request, res: Response) => {
  if (!getCurrentUser(req) || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const st = sleeveStats();
  const since = (days: number) => {
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    return Object.entries(st.byDay).filter(([d]) => d > cutoff).reduce((a, [, n]) => a + n, 0);
  };
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10)).map(d => ({ day: d, scans: st.byDay[d] || 0 }));
  const designs = Object.entries(st.byDesign).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id, scans]) => {
    const d = gearDesigns.find(x => x.id === id);
    return { designId: id, scans, sponsorBrand: d?.sponsorBrand || 'Deleted design', gearName: d?.gearName || '', status: d?.status || null };
  });
  res.json({ total: st.total, last7Days: since(7), last30Days: since(30), untagged: st.untagged, days, designs });
});

// --- App Store / Google Play reviewer account ---------------------------------
// Reviewers must sign in and use the real app without a real identity check or
// real money. Accounts whose (verified) email is listed in REVIEW_ACCOUNT_EMAILS
// become review accounts on sign-in:
//   - identity treated as verified; Terms accepted; payout and fee methods on
//     file (fees never accrue or charge for them: see directPayFees/safetyNet);
//   - approved as an advertiser (Gear Studio);
//   - two sample Direct Pay pods with fictional members (no email, never
//     charged): one where the reviewer is this week's recipient (payments to
//     confirm), one where the reviewer pays (the recipient confirms a few
//     seconds after "I paid"). Sample pods never close, remind or escalate.
// An admin can reset the sample pods (Admin Ops > App review account), and they
// reset themselves on sign-in once their week is past due.
const REVIEW_SAMPLES = [
  { key: 'ana', name: 'Ana Sample', zelle: 'ana.sample@example.test' },
  { key: 'ben', name: 'Ben Sample', zelle: 'ben.sample@example.test' },
  { key: 'cara', name: 'Cara Sample', zelle: 'cara.sample@example.test' },
];
const reviewEmails = () => (process.env.REVIEW_ACCOUNT_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
const isReviewEmail = (email?: string) => Boolean(email && reviewEmails().includes(email.trim().toLowerCase()));

function reviewSampleMember(key: string, name: string, zelle: string): User {
  const id = `usr_review_sample_${key}`;
  let u = users.find(x => x?.id === id);
  if (!u) {
    u = createUserRecord(id, '', name, undefined);
    users.push(u);
  }
  const now = new Date().toISOString();
  Object.assign(u, {
    email: '',
    displayName: name,
    reviewSample: true,
    kycStatus: 'VERIFIED',
    kycVerifiedAt: u.kycVerifiedAt || now,
    termsAcceptedVersion: TERMS_VERSION,
    termsAcceptedAt: u.termsAcceptedAt || now,
    accountAgeDays: 400,
    completedPodsCount: 2,
    payoutMethods: [{ type: 'ZELLE', handle: zelle, accountName: name, confirmedAt: now }],
    feeBilling: { kind: 'CARD', status: 'ACTIVE', brand: 'visa', last4: '4242', paymentMethodId: 'pm_review_never_charged', addedAt: now },
  } as Partial<User>);
  return u;
}

function reviewPod(reviewer: User, name: string, order: User[], creator: User): Pod {
  const id = `pod_review_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  const pod: Pod = {
    id,
    name,
    description: 'Sample pod for app review: the other members are fictional and no real money moves.',
    category: 'Sample',
    podType: 'TRUSTED_CIRCLE',
    activationPolicy: 'FLEXIBLE_EARLY',
    inviteWindowDays: 7,
    autoOpenOnExpire: false,
    inviteCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
    invitedContacts: [],
    sizeTier: order.length as Pod['sizeTier'],
    depositTier: 25 as Pod['depositTier'],
    status: 'ACTIVE',
    currentCycleWeek: 1,
    totalCycles: order.length,
    agreementVersion: DIRECT_PAY_AGREEMENT_VERSION,
    holdingFinAccountId: `fa_review_${id}`,
    createdBy: creator.id,
    creatorName: creator.displayName,
    createdAt: now,
    cycleStartDate: now,
    weeklyPoolTarget: order.length * 25,
    currentWeeklyCollected: 0,
    paymentRail: 'DIRECT',
    directPayFeeModel: 'SAFETY_NET',
    welcomeMatchGranted: false,
    welcomeMatchAmountUsd: 0,
    contingencyBufferUsd: 0,
    contingencyBufferInitialUsd: 0,
    feeBufferContributedUsd: 0,
    feeBufferRefundedUsd: 0,
    stewardshipMode: 'CREATOR_MANAGED',
    managedBy: 'CREATOR',
    creatorLastInRotation: true,
    systemEscrowActive: false,
    systemEscrowDrawnUsd: 0,
    reviewSample: true,
    reviewerUserId: reviewer.id,
    members: order.map((u, idx) => ({
      id: `mem_${id}_${idx}`,
      podId: id,
      userId: u.id,
      displayName: u.displayName,
      email: u.email,
      platform: u.platform,
      rotationIndex: idx,
      hasReceivedPayout: false,
      delinquencyStatus: 'CLEAN',
      joinedAt: now,
    })) as any,
  } as Pod;
  pods.unshift(pod);
  openDirectPayWeek(pod);
  return pod;
}

/** (Re)creates the reviewer's two sample pods with fresh week-1 payments. */
function seedReviewPods(reviewer: User): Pod[] {
  const old = new Set(pods.filter(p => p?.reviewSample && p.reviewerUserId === reviewer.id).map(p => p.id));
  if (old.size) {
    pods = pods.filter(p => !old.has(p.id));
    directPayCollection.set(directPayCollection.get().filter(p => !old.has(p.podId)));
  }
  const [ana, ben, cara] = REVIEW_SAMPLES.map(m => reviewSampleMember(m.key, m.name, m.zelle));
  // 1. The reviewer receives this week: the others have tapped "I paid"; the reviewer confirms.
  const receiving = reviewPod(reviewer, 'Sample circle: your payout week', [reviewer, ben, cara, ana], ana);
  for (const p of directPayCollection.get().filter(x => x.podId === receiving.id && x.status === 'DUE')) {
    const payer = users.find(u => u.id === p.payerUserId)!;
    markDirectPaymentSent(p.id, payer, { method: 'ZELLE', note: 'Sample payment' });
  }
  // 2. The reviewer pays this week: two others already paid and were confirmed.
  const paying = reviewPod(reviewer, 'Sample circle: your turn to pay', [ben, reviewer, cara, ana], ana);
  for (const p of directPayCollection.get().filter(x => x.podId === paying.id && x.status === 'DUE' && x.payerUserId !== reviewer.id)) {
    const payer = users.find(u => u.id === p.payerUserId)!;
    markDirectPaymentSent(p.id, payer, { method: 'ZELLE', note: 'Sample payment' });
    confirmDirectPayment(p.id, ben);
  }
  savePodsToDisk();
  saveUsersToDisk();
  requestFlush();
  return [receiving, paying];
}

function prepareReviewAccount(user: User): void {
  const now = new Date().toISOString();
  Object.assign(user, {
    reviewAccount: true,
    kycStatus: 'VERIFIED',
    kycVerifiedAt: user.kycVerifiedAt || now,
    termsAcceptedVersion: TERMS_VERSION,
    termsAcceptedAt: user.termsAcceptedAt || now,
    accountAgeDays: Math.max(user.accountAgeDays || 0, 400),
    completedPodsCount: Math.max(user.completedPodsCount || 0, 2),
    payoutMethods: user.payoutMethods?.length ? user.payoutMethods : [{ type: 'ZELLE', handle: user.email, accountName: user.displayName, confirmedAt: now }],
    feeBilling: { kind: 'CARD', status: 'ACTIVE', brand: 'visa', last4: '4242', paymentMethodId: 'pm_review_never_charged', addedAt: now },
  } as Partial<User>);
  delete user.feesOverdue;
  delete user.accountRestriction;
  // Anything billed before review mode is waived.
  for (const f of directPayFeeCollection.get()) if (f.userId === user.id && f.status === 'UNBILLED') { f.status = 'WAIVED'; (f as any).waivedReason = 'App review account'; f.updatedAt = now; }
  // Approved advertiser, so Gear Studio can be tried end to end.
  if (!advertiserInquiries.some(i => i.userId === user.id && i.status === 'APPROVED')) {
    advertiserInquiries.unshift({ id: `inq_review_${crypto.randomBytes(3).toString('hex')}`, userId: user.id, brandName: 'App Review Brand', contactName: user.displayName, contactEmail: user.email, status: 'APPROVED', submittedAt: now, reviewedAt: now, reviewNote: 'App review account' });
    saveAdvertiserInquiries(advertiserInquiries);
  }
  const mine = pods.filter(p => p?.reviewSample && p.reviewerUserId === user.id);
  const stale = mine.some(p => p.directWeek?.dueAt && new Date(p.directWeek.dueAt).getTime() < Date.now());
  if (mine.length < 2 || stale) seedReviewPods(user);
  addAuditLog(undefined, user.id, user.displayName, 'STATUS_CHANGE' as any, 'Prepared the app review account (identity treated as verified, never charged, sample pods).', { userId: user.id });
  saveUsersToDisk();
  requestFlush();
}

app.get('/api/admin/review-accounts', (req: Request, res: Response) => {
  if (!getCurrentUser(req) || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  res.json({
    accounts: reviewEmails().map(email => {
      const u = users.find(x => x?.email && x.email.trim().toLowerCase() === email);
      const samplePods = u ? pods.filter(p => p?.reviewSample && p.reviewerUserId === u.id) : [];
      return {
        email,
        signedUp: Boolean(u),
        emailVerified: Boolean(u?.emailVerified),
        ready: Boolean(u?.reviewAccount),
        samplePods: samplePods.map(p => ({ id: p.id, name: p.name, dueAt: p.directWeek?.dueAt || null })),
      };
    }),
  });
});

app.post('/api/admin/review-accounts/reset', (req: Request, res: Response) => {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  let reset = 0;
  for (const email of reviewEmails()) {
    const u = users.find(x => x?.email && x.email.trim().toLowerCase() === email);
    if (!u?.reviewAccount) continue;
    seedReviewPods(u);
    reset += 1;
  }
  addAuditLog(undefined, admin.id, admin.displayName, 'STATUS_CHANGE' as any, `Reset ${reset} app review account(s).`, {});
  res.json({ reset });
});

// --- Account deletion (App Store / Google Play requirement) -------------------
// A member deletes their own account from the profile screen. It's refused
// (with what to do) while it would leave money or other members in the lurch:
// pods that haven't completed, money owed either way, live campaigns. Deleting
// removes the sign-in and personal details; the member's name becomes "Deleted
// member" in other members' history. Financial records (amounts, dates) and
// fraud-prevention keys are kept as the Privacy Policy describes.
const DELETED_NAME = 'Deleted member';

function accountDeletionBlockers(user: User): Array<{ code: string; message: string }> {
  const out: Array<{ code: string; message: string }> = [];
  const money = (n: number) => `$${n.toFixed(2)}`;
  if (user.isAdmin || isAdminRole(user.role)) out.push({ code: 'ADMIN', message: 'Administrator accounts can\'t be deleted here. Ask another administrator to remove your admin access first.' });
  const open = pods.filter(p => p && p.status !== 'COMPLETED' && (p.members || []).some(m => m?.userId === user.id));
  if (open.length) out.push({ code: 'POD_IN_PROGRESS', message: `You're still in ${open.map(p => `"${p.name}"`).join(', ')}. Leave pods that haven't started, and wait for running pods to finish, so the other members aren't left short.` });
  const net = safetyNetMemberView(user);
  const owed = net?.owedUsd || 0;
  if (owed > 0.004) out.push({ code: 'SAFETY_NET_OWED', message: `You owe MutualPool ${money(owed)} for a missed payment. Pay it in "How you pay and get paid" first.` });
  const fees = directPayFeeSummary(user);
  const feesDue = Math.round(((fees.unbilledUsd || 0) + (fees.processingUsd || 0)) * 100) / 100;
  if (feesDue > 0.004 || user.feesOverdue) out.push({ code: 'FEES_DUE', message: `You have ${money(Math.max(feesDue, user.feesOverdue?.amountUsd || 0))} in MutualPool fees still to be billed or paid. Pay them now in "How you pay and get paid", or wait for Friday's bill to clear.` });
  if (unsettledDefaultsFor(user.id).length) out.push({ code: 'MISSED_DEPOSIT', message: 'You have a missed deposit that hasn\'t been settled yet. Settle it first.' });
  const balance = Number(user.treasury?.balanceUsd) || 0;
  if (balance > 0.004) out.push({ code: 'BALANCE', message: `You have ${money(balance)} in your MutualPool balance. Withdraw it first.` });
  const reward = hostRewardMemberView(user);
  const owedToYou = Math.round(((net?.waitingUsd || 0) + (reward ? reward.earnedUsd + reward.waitingForAccountUsd + reward.processingUsd : 0)) * 100) / 100;
  if (owedToYou > 0.004) out.push({ code: 'OWED_TO_YOU', message: `MutualPool still owes you ${money(owedToYou)}. Set up your payout account in "How you pay and get paid" so we can pay you, then delete your account.` });
  const live = campaigns.filter(c => c.createdByUserId === user.id && ['pending', 'recruiting', 'active', 'paused'].includes(c.status));
  if (live.length) out.push({ code: 'LIVE_CAMPAIGNS', message: `Your campaign${live.length === 1 ? '' : 's'} ${live.map(c => `"${c.title}"`).join(', ')} ${live.length === 1 ? 'is' : 'are'} still running. End ${live.length === 1 ? 'it' : 'them'} under Campaigns first.` });
  return out;
}

app.get('/api/account/deletion', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user || user.id === 'usr_guest') return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const blockers = accountDeletionBlockers(user);
  res.json({ canDelete: blockers.length === 0, blockers });
});

app.post('/api/account/delete', async (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user || user.id === 'usr_guest') return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (String(req.body?.confirm || '').trim().toUpperCase() !== 'DELETE') return res.status(400).json({ error: 'CONFIRM_REQUIRED', message: 'Type DELETE to confirm.' });
  const blockers = accountDeletionBlockers(user);
  if (blockers.length) return res.status(409).json({ error: 'CANNOT_DELETE_YET', message: blockers[0].message, blockers });

  const now = new Date().toISOString();
  const email = user.email;
  const first = (user.displayName || '').split(' ')[0] || 'there';
  if (email) {
    sendEmail({
      to: email,
      kind: 'account_deleted',
      subject: 'Your MutualPool account was deleted',
      text: `Hi ${first},\n\nYour MutualPool account has been deleted, as you asked. Your sign-in and personal details have been removed. We keep only the records the law requires (such as payment amounts and dates) and what we need to prevent fraud, as our Privacy Policy explains.\n\nIf you didn't ask for this, reply to this email or contact us from the Help Center straight away.\n\nThe MutualPool team\n${appUrl()}`,
      onChange: requestFlush,
    });
  }

  // The sign-in itself (Firebase). If this fails the account still can't be used: deleted accounts are signed out.
  if (!DEMO_MODE) {
    try { await getAuthAdmin()?.deleteUser(user.id); } catch (err) { console.warn('[account delete] sign-in not removed:', (err as Error)?.message); }
  }

  // Personal details on the account.
  const keepId = user.id;
  Object.assign(user, {
    email: '',
    emailVerified: false,
    displayName: DELETED_NAME,
    deletedAt: now,
    role: 'RIDER',
    isAdmin: false,
    usageDataOptOut: true,
    externalBank: { bankName: '', last4: '', routingNumber: '', accountType: 'CHECKING', status: 'NOT_LINKED' },
    digitalCards: [],
    payoutMethods: [],
  } as Partial<User>);
  for (const k of ['name', 'legalName', 'city', 'avatarUrl', 'deliveryPlatforms', 'feeBilling', 'debitMandate', 'preferredLanguage', 'browserLanguage', 'traditionId', 'currentPodId', 'premium', 'earningsDeposit', 'pushTokens'] as const) delete (user as any)[k];

  // Their name in other members' history.
  for (const pod of pods) {
    for (const m of pod.members || []) if (m?.userId === keepId) { (m as any).displayName = DELETED_NAME; delete (m as any).avatarUrl; }
    for (const ic of pod.invitedContacts || []) if (ic?.memberUserId === keepId) { ic.name = DELETED_NAME; ic.emailOrPhone = ''; }
  }
  for (const p of directPayCollection.get()) {
    if (p.payerUserId === keepId) p.payerName = DELETED_NAME;
    if (p.recipientUserId === keepId) p.recipientName = DELETED_NAME;
  }
  setChatMessages(getChatMessages().map(m => (m.senderId === keepId ? { ...m, senderName: DELETED_NAME, senderAvatar: undefined } : m)));
  for (const t of getChatThreads()) for (const pp of t.participantProfiles || []) if ((pp as any).userId === keepId || (pp as any).id === keepId) { (pp as any).displayName = DELETED_NAME; (pp as any).name = DELETED_NAME; delete (pp as any).avatarUrl; }

  // Things that are only theirs.
  notifications = notifications.filter(n => n.userId !== keepId);
  avatars = avatars.filter(a => a.userId !== keepId);
  gearIllustrations = gearIllustrations.filter(a => a.ownerUserId !== keepId);
  for (const e of campaignEnrollments) if (e.userId === keepId) { delete e.shipTo; delete e.sizes; }

  addAuditLog(undefined, keepId, DELETED_NAME, 'ACCOUNT_DELETED' as any, 'Member deleted their account. Personal details removed; financial records kept.', { userId: keepId });
  saveUsersToDisk();
  savePodsToDisk();
  saveNotificationsToDisk();
  requestFlush();
  res.json({ deleted: true });
});

// Email log for admins: what MutualPool sent (or tried to), newest first.
// ?to= filters by address; ?kind= by type. Bodies are not included.
app.get('/api/admin/emails', (req: Request, res: Response) => {
  if (!getCurrentUser(req) || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const to = typeof req.query.to === 'string' ? req.query.to.trim().toLowerCase() : '';
  const kind = typeof req.query.kind === 'string' ? req.query.kind.trim() : '';
  const list = getOutboundEmails()
    .filter(m => (!to || m.to.toLowerCase().includes(to)) && (!kind || m.kind === kind || m.kind.startsWith(kind)))
    .slice(0, 300)
    .map(m => ({ id: m.id, to: m.to, subject: m.subject, kind: m.kind, status: m.status, error: m.error || null, createdAt: m.createdAt, sentAt: m.sentAt || null,
      // Tests only (DEMO_MODE): the text and headers, e.g. to follow an unsubscribe link.
      ...(DEMO_MODE && req.query.full === '1' ? { text: m.text, headers: m.headers || null, replyTo: m.replyTo || null } : {}) }));
  res.json({ status: getMailerStatus(), emails: list });
});

app.get('/api/admin/app-health', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const since = new Date(Date.now() - days * 86_400_000);
  const sinceDay = since.toISOString().slice(0, 10);
  const journeys = buildJourneys();
  const screens: Record<string, { views: number; errors: number }> = {};
  let sessions = 0;
  for (const d of telemetryDays) {
    if (d.date < sinceDay) continue;
    sessions += d.sessions;
    for (const [s, n] of Object.entries(d.screens)) (screens[s] ||= { views: 0, errors: 0 }).views += n;
    for (const [s, n] of Object.entries(d.errorsByScreen)) (screens[s] ||= { views: 0, errors: 0 }).errors += n;
  }
  const feedbackInRange = userFeedback.filter(f => f.at >= since.toISOString());
  const byStep: Record<string, { easy: number; hard: number }> = {};
  for (const f of feedbackInRange) {
    if (f.kind === 'problem' || !f.step) continue;
    (byStep[f.step] ||= { easy: 0, hard: 0 })[f.kind as 'easy' | 'hard'] += 1;
  }
  res.json({
    days,
    sessions,
    errors: appErrors
      .filter(e => e.lastSeen >= since.toISOString())
      .map(e => ({
        id: e.id, kind: e.kind, message: e.message, method: e.method, path: e.path, status: e.status, code: e.code,
        count: e.count, users: e.userIds.length, sessions: e.sessions, screens: e.screens, firstSeen: e.firstSeen, lastSeen: e.lastSeen,
        lastAppVersion: e.lastAppVersion, state: e.state,
      }))
      .sort((a, b) => (a.state === b.state ? b.users - a.users || b.lastSeen.localeCompare(a.lastSeen) : a.state === 'OPEN' ? -1 : 1)),
    funnels: FUNNELS.map(f => computeFunnel(f, journeys, since)),
    screens: Object.entries(screens).map(([screen, v]) => ({ screen, ...v, errorRate: v.views ? Math.round((v.errors / v.views) * 1000) / 10 : null }))
      .sort((a, b) => b.views - a.views),
    feedback: {
      byStep,
      entries: feedbackInRange.slice(0, 200),
    },
  });
});

app.get('/api/admin/app-health/errors/:id', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const e = appErrors.find(x => x.id === req.params.id);
  if (!e) return res.status(404).json({ error: 'NOT_FOUND' });
  res.json({
    ...e,
    userIds: undefined,
    users: e.userIds.length,
    samples: e.samples.map(s => ({ ...s, stack: s.stack ? symbolicateStack(s.stack, loadClientSourceMap) : undefined })),
  });
});

app.post('/api/admin/app-health/errors/:id/resolve', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const e = appErrors.find(x => x.id === req.params.id);
  if (!e) return res.status(404).json({ error: 'NOT_FOUND' });
  e.state = 'RESOLVED';
  e.resolvedAt = new Date().toISOString();
  requestFlush();
  res.json({ success: true });
});

app.post('/api/admin/app-health/feedback/:id/done', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const f = userFeedback.find(x => x.id === req.params.id);
  if (!f) return res.status(404).json({ error: 'NOT_FOUND' });
  f.state = 'DONE';
  requestFlush();
  res.json({ success: true });
});

// ===========================================================================
// AI HERO CAMPAIGNS
//
// Discovers current trends (search-grounded), drafts campaign concepts and a
// hero image for the ones that fit MutualPool, and shows the approved, in-date
// campaign as the first slide of the landing-page hero. Manual approval is the
// default; automatic publication is an explicit administrator switch and never
// applies to sensitive, brand-related or unverified material. Whenever there is
// no valid campaign the landing page shows its evergreen hero.
// Rules: src/lib/heroCampaigns.ts. AI calls: src/server/heroAi.ts.
// ===========================================================================
let heroTrends: HeroTrend[] = [];
let heroCampaigns: HeroCampaign[] = [];
let heroAssets: HeroAsset[] = [];
let heroPerformance: HeroPerformance[] = [];
let heroSettingsDoc: HeroSettings | null = null;
interface HeroRun { id: string; at: string; kind: 'DISCOVERY' | 'CAMPAIGN' | 'IMAGE' | 'COPY'; trigger: string; ok: boolean; summary: string; error?: string }
let heroRuns: HeroRun[] = [];
// One AI job at a time (they are slow and cost money).
let heroBusy: { kind: HeroRun['kind']; label: string; startedAt: string } | null = null;
const heroAssetBytes = new Map<string, Buffer>();
const HERO_SYSTEM_ACTOR = { id: 'SYSTEM', displayName: 'MutualPool (automatic)' };
const HERO_KEEP_TRENDS = 200;
const HERO_KEEP_CAMPAIGNS = 200;

function heroSettings(): HeroSettings {
  if (!heroSettingsDoc) heroSettingsDoc = defaultHeroSettings(new Date().toISOString());
  return heroSettingsDoc;
}
function heroPerfOf(campaignId: string): HeroPerformance {
  let perf = heroPerformance.find(p => p && p.campaignId === campaignId);
  if (!perf) {
    perf = { id: campaignId, campaignId, ...emptyCounts(), byDay: {}, registeredUserIds: [], podUserIds: [], updatedAt: new Date().toISOString() };
    heroPerformance.push(perf);
  }
  return perf;
}
function heroRecordRun(run: Omit<HeroRun, 'id' | 'at'>): void {
  heroRuns = [{ id: `hrun_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, at: new Date().toISOString(), ...run }, ...heroRuns].slice(0, 30);
  if (!run.ok) reportIncident('warning', 'hero_campaign_job_failed', `${run.kind}: ${run.error || run.summary}`, { trigger: run.trigger });
  requestFlush();
}
// The copy rules for one slide (the lead slide when no index is given). The
// lead slide's result is the campaign's: it decides approval. Other slides
// that fail are simply left off the hero.
function heroPolicyFor(campaign: HeroCampaign, slide?: number): PolicyResult {
  const trend = heroTrends.find(t => t && t.id === campaign.trendId);
  const index = slide === undefined ? campaign.selectedConcept : slide;
  const content = slide === undefined ? campaign.content : (campaign.slideContent?.[slide] || campaign.content);
  return evaluateCampaignPolicy(content, {
    factCheck: campaign.slideFactChecks?.[index] ?? null,
    sensitivity: campaign.sensitivity,
    brandsMentioned: campaign.brandsMentioned,
    trendText: `${campaign.trendTitle} ${campaign.trendDescription}`,
    trendVerified: trend ? trend.verified : Boolean(campaign.trendSourceUrl),
    blockedTerms: heroSettings().blockedTerms,
  });
}
function heroLog(campaign: HeroCampaign, action: CampaignApproval['action'], actor: { id: string; displayName: string }, note?: string): void {
  campaign.approvals = [...(campaign.approvals || []), { action, byUserId: actor.id, byName: actor.displayName, at: new Date().toISOString(), note }].slice(-60);
  campaign.updatedAt = new Date().toISOString();
}
function heroDeleteAsset(assetId: string | null | undefined): void {
  if (!assetId) return;
  heroAssets = heroAssets.filter(a => a && a.id !== assetId);
  heroAssetBytes.delete(assetId);
}
function heroDeleteCampaignAssets(c: HeroCampaign): void {
  for (const id of new Set([c.assetId, ...(c.slideAssets || [])])) heroDeleteAsset(id);
  if (c.slideAssets) c.slideAssets = c.slideAssets.map(() => null);
  c.assetId = null;
}
const heroHasAsset = (id: string | null | undefined) => Boolean(id && heroAssets.some(a => a && a.id === id));

// Expired campaigns stop showing the moment their end date passes (the public
// route checks dates itself); this records it and tidies old records.
function heroRetireExpired(now = new Date()): number {
  let retired = 0;
  for (const c of heroCampaigns) {
    if (!c || (c.status !== 'APPROVED' && c.status !== 'PAUSED')) continue;
    if (new Date(c.endAt).getTime() > now.getTime()) continue;
    c.status = 'RETIRED';
    c.retiredReason = 'EXPIRED';
    heroLog(c, 'EXPIRED', HERO_SYSTEM_ACTOR, 'The campaign reached its end date.');
    retired += 1;
  }
  for (const t of heroTrends) {
    if (t && t.status === 'NEW' && new Date(t.suggestedExpiresAt).getTime() <= now.getTime()) t.status = 'EXPIRED';
  }
  if (heroTrends.length > HERO_KEEP_TRENDS) heroTrends = heroTrends.slice(0, HERO_KEEP_TRENDS);
  if (heroCampaigns.length > HERO_KEEP_CAMPAIGNS) {
    const dropped = heroCampaigns.slice(HERO_KEEP_CAMPAIGNS).filter(c => c.status === 'RETIRED' || c.status === 'REJECTED');
    const dropIds = new Set(dropped.map(c => c.id));
    for (const c of dropped) heroDeleteCampaignAssets(c);
    heroCampaigns = heroCampaigns.filter(c => !dropIds.has(c.id));
    heroPerformance = heroPerformance.filter(p => !dropIds.has(p.campaignId));
  }
  if (retired) requestFlush();
  return retired;
}

function heroActiveCampaign(now = new Date()): HeroCampaign | null {
  for (const c of heroCampaigns) if (c && c.concepts?.length) normalizeCampaignSlides(c);
  // A live campaign stays on the hero as long as any of its slides can be
  // shown, even when the lead slide cannot.
  return pickActiveCampaign(heroCampaigns, now, c => slideOrder(c).some(i => heroSlideShown(c, i)));
}
// Whether a slide is on the hero right now (when its campaign is live).
function heroSlideShown(c: HeroCampaign, i: number): boolean {
  if (i !== c.selectedConcept && (c.hiddenSlides || []).includes(i)) return false;
  return heroHasAsset(c.slideAssets?.[i]) && heroPolicyFor(c, i).ok;
}
function heroPublicView(c: HeroCampaign): PublicHeroCampaign {
  const slides: PublicHeroSlide[] = slideOrder(c).filter(i => heroSlideShown(c, i)).map(i => {
    const content = c.slideContent![i];
    return {
      index: i,
      label: content.label,
      headline: content.headline,
      description: content.description,
      ctaLabel: content.ctaLabel,
      ctaDestination: content.ctaDestination,
      imageUrl: `/api/hero/assets/${c.slideAssets![i]}`,
      imageAlt: content.imageAlt,
    };
  });
  return { id: c.id, endAt: c.endAt, slides };
}

// --- AI jobs ---

// Makes (or replaces) the image for one slide. On failure the slide keeps the
// image it had.
async function heroMakeImage(campaign: HeroCampaign, provider: HeroAiProvider, slide = campaign.selectedConcept): Promise<void> {
  normalizeCampaignSlides(campaign);
  const concept = campaign.concepts[slide] || campaign.concepts[0];
  const prompt = buildImagePrompt(concept?.imagePrompt || campaign.slideContent![slide].headline, campaign.brandsMentioned);
  try {
    const generated = await provider.generateImage(prompt);
    const image = await optimizeHeroImage(generated);
    const asset: HeroAsset = {
      id: `hasset_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      campaignId: campaign.id,
      mimeType: image.mimeType,
      width: image.width,
      height: image.height,
      bytes: image.data.length,
      dataBase64: image.data.toString('base64'),
      prompt,
      model: generated.model,
      createdAt: new Date().toISOString(),
    };
    const previous = campaign.slideAssets![slide];
    heroAssets.push(asset);
    campaign.slideAssets![slide] = asset.id;
    campaign.slideImageErrors![slide] = null;
    if (previous && !campaign.slideAssets!.includes(previous)) heroDeleteAsset(previous);
  } catch (err) {
    campaign.slideImageErrors![slide] = describeAiError(err);
    throw err;
  } finally {
    normalizeCampaignSlides(campaign);
    campaign.updatedAt = new Date().toISOString();
  }
}

// Images for several slides, two at a time. Returns how many failed; each
// failure is recorded on its slide.
async function heroMakeImages(campaign: HeroCampaign, provider: HeroAiProvider, slides: number[]): Promise<{ made: number; failed: number; firstError?: string }> {
  const queue = [...slides];
  let made = 0;
  let failed = 0;
  let firstError: string | undefined;
  const worker = async () => {
    for (let slide = queue.shift(); slide !== undefined; slide = queue.shift()) {
      try {
        await heroMakeImage(campaign, provider, slide);
        made += 1;
      } catch (err) {
        failed += 1;
        firstError = firstError || describeAiError(err);
      }
      requestFlush();
    }
  };
  await Promise.all([worker(), worker()]);
  return { made, failed, firstError };
}
const heroMissingImages = (c: HeroCampaign) => c.concepts.map((_, i) => i).filter(i => !heroHasAsset(c.slideAssets?.[i]));

// Checks slide copy against what MutualPool offers. A failed check (provider
// down) marks the copy UNCHECKED, which a person then has to approve.
async function heroFactCheck(copies: CampaignContent[], provider: HeroAiProvider): Promise<FactCheck[]> {
  try {
    return await provider.factCheck(copies);
  } catch (err) {
    console.warn('[hero] fact check unavailable:', describeAiError(err));
    const at = new Date().toISOString();
    return copies.map(() => ({ status: 'UNCHECKED' as const, claims: [], checkedAt: at }));
  }
}

async function heroWriteConcepts(trend: HeroTrend, provider: HeroAiProvider): Promise<{ analysis: TrendAnalysis; concepts: CampaignConcept[]; factChecks: FactCheck[] }> {
  let last: { analysis: TrendAnalysis; concepts: CampaignConcept[] } | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    last = await provider.generateConcepts(trend, heroSettings());
    if (last.concepts.length >= 3) break;
  }
  if (!last || last.concepts.length < 3) throw new Error(`The model returned ${last?.concepts.length || 0} usable concepts; at least 3 are required.`);
  const checks = await heroFactCheck(last.concepts.map(c => contentFromConcept(c, 'Trending now')), provider);
  // Concepts that pass the copy rules and the fact check come first, so the
  // lead slide is a clean one whenever there is one.
  const passes = (c: CampaignConcept, i: number) => evaluateCampaignPolicy(contentFromConcept(c, 'Trending now'), {
    sensitivity: trend.sensitivity, brandsMentioned: trend.brandsMentioned, trendText: `${trend.title} ${trend.description}`, trendVerified: trend.verified, blockedTerms: heroSettings().blockedTerms, factCheck: checks[i],
  }).ok;
  const order = last.concepts.map((c, i) => ({ c, i, ok: passes(c, i) })).sort((a, b) => Number(b.ok) - Number(a.ok)).slice(0, 6);
  return { analysis: last.analysis, concepts: order.map(o => o.c), factChecks: order.map(o => checks[o.i]) };
}

// Drafts a campaign for a trend: analysis, at least three concepts, an image.
// In automatic mode a clean, low-risk campaign is published straight away.
async function heroCreateCampaign(trend: HeroTrend, actor: { id: string; displayName: string }, provider: HeroAiProvider): Promise<HeroCampaign> {
  if (!trend.verified) throw new Error('This trend has no verified source, so no campaign can be made from it.');
  const settings = heroSettings();
  const { analysis, concepts, factChecks } = await heroWriteConcepts(trend, provider);
  const now = new Date();
  // Twice-monthly refresh: the campaign holds the hero until the next refresh
  // (or until its event has passed, whichever is sooner).
  const runUntil = settings.discoveryEnabled && settings.discoveryCadence === 'TWICE_MONTHLY' ? refreshSlots(now, monthlyDaysOf(settings)).next.toISOString() : null;
  const window = campaignWindow({ startAt: now, category: trend.category, settings, eventDate: trend.eventDate, suggestedExpiresAt: trend.suggestedExpiresAt, suggestedDurationDays: concepts[0].suggestedDurationDays, runUntil });
  const campaign: HeroCampaign = {
    id: `hcamp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    trendId: trend.id,
    trendTitle: trend.title,
    trendDescription: trend.description,
    trendSourceName: trend.sourceName,
    trendSourceUrl: trend.sourceUrl,
    category: trend.category,
    status: 'DRAFT',
    priority: settings.defaultPriority,
    startAt: window.startAt,
    endAt: window.endAt,
    analysis,
    concepts,
    selectedConcept: 0,
    content: contentFromConcept(concepts[0], 'Trending now'),
    assetId: null,
    slideContent: concepts.map(c => contentFromConcept(c, 'Trending now')),
    slideAssets: concepts.map(() => null),
    slideImageErrors: concepts.map(() => null),
    slideFactChecks: factChecks,
    hiddenSlides: [],
    policy: { ok: false, issues: [], warnings: [], requiresManualReview: true, reviewReasons: [] },
    sensitivity: trend.sensitivity,
    brandsMentioned: trend.brandsMentioned,
    approvals: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  campaign.policy = heroPolicyFor(campaign);
  heroLog(campaign, 'GENERATED', actor, `${concepts.length} concepts from "${trend.title}".`);
  heroCampaigns.unshift(campaign);
  trend.status = 'CAMPAIGN_CREATED';
  requestFlush();
  // One image per concept: every concept becomes a slide on the hero.
  const images = await heroMakeImages(campaign, provider, slideOrder(campaign));
  if (images.failed) console.warn(`[hero] ${images.failed} of ${concepts.length} slide images failed:`, images.firstError);
  if (settings.publishMode === 'AUTO' && campaign.assetId && campaign.policy.ok && !campaign.policy.requiresManualReview && trend.relevanceScore >= settings.relevanceThreshold) {
    campaign.status = 'APPROVED';
    campaign.publishedBy = 'AUTO';
    heroLog(campaign, 'AUTO_PUBLISHED', HERO_SYSTEM_ACTOR, 'Passed every check; published automatically.');
    addAuditLog(undefined, 'SYSTEM', 'MutualPool', 'HERO_CAMPAIGN_UPDATED', `Hero campaign "${campaign.content.headline}" was published automatically (${campaign.startAt.slice(0, 10)} to ${campaign.endAt.slice(0, 10)}).`, { campaignId: campaign.id, trendId: trend.id });
  }
  requestFlush();
  return campaign;
}

async function heroRunDiscovery(trigger: string, actor: { id: string; displayName: string }, provider: HeroAiProvider): Promise<{ found: number; added: number; campaigns: number }> {
  const settings = heroSettings();
  const now = new Date();
  const found = await provider.discoverTrends(settings, now);
  const recent = heroTrends.filter(t => t && now.getTime() - new Date(t.discoveredAt).getTime() < 30 * 86_400_000);
  const added: HeroTrend[] = [];
  for (const t of found) {
    const dedupeKey = trendDedupeKey(t.title);
    if (isDuplicateTrend({ dedupeKey, sourceUrl: '' }, [...recent, ...added])) continue;
    added.push({ ...t, id: `htrend_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`, discoveredAt: now.toISOString(), dedupeKey, status: 'NEW' });
  }
  heroTrends = [...added, ...heroTrends];
  requestFlush();
  // Draft campaigns for the best new trends. High-sensitivity ones wait for a person to ask.
  const candidates = added
    .filter(t => t.verified && t.sensitivity !== 'HIGH' && t.relevanceScore >= settings.relevanceThreshold)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, settings.campaignsPerRun);
  let campaigns = 0;
  for (const trend of candidates) {
    try {
      await heroCreateCampaign(trend, actor, provider);
      campaigns += 1;
    } catch (err) {
      heroRecordRun({ kind: 'CAMPAIGN', trigger, ok: false, summary: `No campaign for "${trend.title}".`, error: describeAiError(err) });
    }
  }
  heroRecordRun({ kind: 'DISCOVERY', trigger, ok: true, summary: `${found.length} trends found, ${added.length} new, ${campaigns} campaign draft${campaigns === 1 ? '' : 's'}.` });
  return { found: found.length, added: added.length, campaigns };
}

// Starts a job in the background; the admin screen polls for the result.
function heroStartJob(kind: HeroRun['kind'], label: string, trigger: string, work: (provider: HeroAiProvider) => Promise<string | void>): { started: boolean; reason?: string } {
  const provider = getHeroAiProvider(IS_PRODUCTION);
  if (!provider) return { started: false, reason: 'No AI provider is configured (OPENAI_API_KEY is not set).' };
  if (heroBusy) return { started: false, reason: `Another job is running (${heroBusy.label}). Try again when it finishes.` };
  heroBusy = { kind, label, startedAt: new Date().toISOString() };
  work(provider)
    .then(summary => { if (summary) heroRecordRun({ kind, trigger, ok: true, summary }); })
    .catch(err => heroRecordRun({ kind, trigger, ok: false, summary: `${label} failed.`, error: describeAiError(err) }))
    .finally(() => { heroBusy = null; requestFlush(); });
  return { started: true };
}

function heroTick(now = new Date()): void {
  try {
    heroRetireExpired(now);
    const settings = heroSettings();
    if (heroBusy || !scheduledDiscoveryDue(settings, now, heroRuns.filter(r => r.kind === 'DISCOVERY'))) return;
    heroStartJob('DISCOVERY', 'Scheduled trend discovery', 'SCHEDULE', async provider => { await heroRunDiscovery('SCHEDULE', HERO_SYSTEM_ACTOR, provider); });
  } catch (err) {
    console.error('[hero] tick error:', err);
  }
}
function startHeroScheduler(): void {
  const timer = setInterval(() => heroTick(), 5 * 60_000);
  if (typeof timer.unref === 'function') timer.unref();
}

// --- Savings tips (src/server/savingsTips.ts) ---
// A short email on saving habits every Monday and Friday at 9am Eastern, to
// members with a confirmed email who haven't unsubscribed. The AI writes each
// tip a day ahead; admins can read, edit or skip it in Admin Ops. Off until an
// admin turns it on.
let savingsTips: SavingsTip[] = [];
let savingsTipsSettingsDoc: SavingsTipsSettings | null = null;
let savingsTipsBusy: string | null = null;
const SAVINGS_TIP_SEND_GAP_MS = Number(process.env.SAVINGS_TIPS_SEND_GAP_MS ?? 600);

function savingsTipsSettings(): SavingsTipsSettings {
  if (!savingsTipsSettingsDoc) {
    savingsTipsSettingsDoc = defaultSavingsTipsSettings();
    requestFlush();
  }
  return savingsTipsSettingsDoc;
}

/** Who gets the tips: a confirmed email, not deleted, not unsubscribed. */
function savingsTipRecipients(): User[] {
  const seen = new Set<string>();
  return users.filter(u => {
    if (!u || u.id === 'usr_guest' || u.deletedAt || u.reviewSample || u.savingsTipsOptOut || !u.emailVerified) return false;
    const email = (u.email || '').trim().toLowerCase();
    if (!email || seen.has(email)) return false;
    seen.add(email);
    return true;
  });
}

function savingsTipForSlot(slot: string): SavingsTip | undefined {
  return savingsTips.find(t => t && t.slot === slot);
}

/** Write (or rewrite) the tip for a send slot. */
async function writeSavingsTipFor(slot: TipSlot, existing?: SavingsTip): Promise<SavingsTip> {
  const history = savingsTips.filter(t => t && t.id !== existing?.id && t.status !== 'SKIPPED').sort((a, b) => a.slot.localeCompare(b.slot));
  const written = await writeTip(slot.theme, history);
  if (written.note) console.warn('[savings tips] used a hand-written tip:', written.note);
  const tip: SavingsTip = {
    id: existing?.id || `tip_${slot.slot}_${crypto.randomBytes(3).toString('hex')}`,
    slot: slot.slot,
    sendAt: slot.at.toISOString(),
    theme: slot.theme,
    subject: written.subject,
    title: written.title,
    body: written.body,
    action: written.action,
    source: written.source,
    ...(written.model ? { model: written.model } : {}),
    ...(written.libraryId ? { libraryId: written.libraryId } : {}),
    status: 'DRAFT',
    createdAt: new Date().toISOString(),
  };
  savingsTips = [...savingsTips.filter(t => t && t.id !== tip.id), tip].sort((a, b) => a.slot.localeCompare(b.slot)).slice(-200);
  requestFlush();
  return tip;
}

function sendSavingsTipTo(tip: SavingsTip, user: User): void {
  const settings = savingsTipsSettings();
  const unsub = unsubscribeUrl(appUrl(), settings.secret, user.id);
  const first = (user.displayName || '').split(' ')[0] || 'there';
  const mail = renderTipEmail(tip, first, appUrl(), unsub);
  sendEmail({
    to: user.email,
    kind: 'savings_tip',
    subject: mail.subject,
    text: mail.text,
    footer: mail.footer,
    cta: mail.cta,
    // One-click unsubscribe in Gmail, Yahoo and Apple Mail (RFC 8058).
    headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    onChange: requestFlush,
  });
}

/** Send a tip to everyone, paced so the mail provider isn't flooded. */
async function sendSavingsTip(tip: SavingsTip): Promise<number> {
  tip.status = 'SENDING';
  requestFlush();
  const recipients = savingsTipRecipients();
  let sent = 0;
  for (const u of recipients) {
    // Someone may unsubscribe while a long send is running.
    if (u.savingsTipsOptOut) continue;
    sendSavingsTipTo(tip, u);
    sent += 1;
    if (SAVINGS_TIP_SEND_GAP_MS > 0) await new Promise(r => setTimeout(r, SAVINGS_TIP_SEND_GAP_MS));
  }
  tip.status = 'SENT';
  tip.sentAt = new Date().toISOString();
  tip.recipients = sent;
  addAuditLog(undefined, 'system', 'Savings tips', 'STATUS_CHANGE' as any, `Savings tip "${tip.title}" sent to ${sent} member(s).`, { tipId: tip.id });
  requestFlush();
  return sent;
}

/**
 * Every few minutes: write the next tip a day ahead, send a tip that's due,
 * and skip one that was missed by more than 12 hours.
 */
async function savingsTipsTick(now = new Date()): Promise<{ drafted?: string; sent?: number; skipped?: string }> {
  const result: { drafted?: string; sent?: number; skipped?: string } = {};
  const settings = savingsTipsSettings();
  if (!settings.enabled || savingsTipsBusy) return result;
  savingsTipsBusy = 'tick';
  try {
    const due = dueSlot(now);
    const enabledAt = settings.enabledAt ? new Date(settings.enabledAt).getTime() : 0;
    if (due && due.at.getTime() >= enabledAt) {
      let tip = savingsTipForSlot(due.slot);
      if (!tip) tip = await writeSavingsTipFor(due); // no draft yet (e.g. just turned on): write it now
      if (tip.status === 'DRAFT') result.sent = await sendSavingsTip(tip);
    }
    // A draft whose time passed long ago (server was down): never send it late.
    for (const t of savingsTips) {
      if (t?.status === 'DRAFT' && now.getTime() - new Date(t.sendAt).getTime() > LATE_SEND_WINDOW_MS) {
        t.status = 'SKIPPED';
        t.skippedReason = 'Missed its send time';
        result.skipped = t.slot;
        requestFlush();
      }
    }
    const next = nextSlot(now);
    if (next.at.getTime() - now.getTime() <= DRAFT_LEAD_MS && !savingsTipForSlot(next.slot)) {
      result.drafted = (await writeSavingsTipFor(next)).slot;
    }
  } catch (err) {
    console.error('[savings tips] tick error:', err);
  } finally {
    savingsTipsBusy = null;
  }
  return result;
}

function startSavingsTipsScheduler(): void {
  const timer = setInterval(() => { void savingsTipsTick(); }, 5 * 60_000);
  if (typeof timer.unref === 'function') timer.unref();
}

function savingsTipsView(now = new Date()) {
  const settings = savingsTipsSettings();
  const next = nextSlot(now);
  return {
    enabled: settings.enabled,
    updatedAt: settings.updatedAt,
    schedule: 'Mondays and Fridays at 9:00 am Eastern',
    next: { slot: next.slot, sendAt: next.at.toISOString(), theme: next.theme, tip: savingsTipForSlot(next.slot) || null },
    upcoming: savingsTips.filter(t => t && (t.status === 'DRAFT' || t.status === 'SENDING')).sort((a, b) => a.slot.localeCompare(b.slot)),
    history: savingsTips.filter(t => t && (t.status === 'SENT' || t.status === 'SKIPPED')).sort((a, b) => b.slot.localeCompare(a.slot)).slice(0, 20),
    recipients: savingsTipRecipients().length,
    unsubscribed: users.filter(u => u && !u.deletedAt && u.savingsTipsOptOut).length,
    writer: tipProviders().length ? `AI (${tipProviders().join(', then ')}), hand-written tips as backup` : 'Hand-written tips (no AI provider configured)',
    mailer: getMailerStatus().configured,
  };
}

function requireAdminUser(req: Request, res: Response): User | null {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) {
    res.status(403).json({ error: 'Access denied. Administrator role required.' });
    return null;
  }
  return admin;
}

app.get('/api/admin/savings-tips', (req: Request, res: Response) => {
  if (!requireAdminUser(req, res)) return;
  res.json(savingsTipsView());
});

app.post('/api/admin/savings-tips/settings', (req: Request, res: Response) => {
  const admin = requireAdminUser(req, res);
  if (!admin) return;
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'INVALID_INPUT', message: 'enabled (true or false) is required.' });
  const settings = savingsTipsSettings();
  if (req.body.enabled && !settings.enabled) settings.enabledAt = new Date().toISOString();
  settings.enabled = req.body.enabled;
  settings.updatedAt = new Date().toISOString();
  settings.updatedBy = admin.id;
  addAuditLog(undefined, admin.id, admin.displayName, 'STATUS_CHANGE' as any, `Savings tips turned ${settings.enabled ? 'on' : 'off'}.`, {});
  requestFlush();
  // Turning it on: write the next draft straight away so it can be reviewed.
  if (settings.enabled) void savingsTipsTick();
  res.json(savingsTipsView());
});

/** Write (or rewrite) the next tip now. */
app.post('/api/admin/savings-tips/generate', async (req: Request, res: Response) => {
  const admin = requireAdminUser(req, res);
  if (!admin) return;
  if (savingsTipsBusy) return res.status(409).json({ error: 'BUSY', message: 'A tip is being written or sent. Try again in a minute.' });
  const next = nextSlot(new Date());
  const existing = savingsTipForSlot(next.slot);
  if (existing && existing.status !== 'DRAFT') return res.status(409).json({ error: 'NOT_A_DRAFT', message: 'That tip has already gone out.' });
  savingsTipsBusy = 'generate';
  try {
    const tip = await writeSavingsTipFor(next, existing);
    addAuditLog(undefined, admin.id, admin.displayName, 'STATUS_CHANGE' as any, `Savings tip for ${tip.slot} ${existing ? 'rewritten' : 'written'} (${tip.source}).`, { tipId: tip.id });
    res.json({ tip, view: savingsTipsView() });
  } catch (err) {
    res.status(500).json({ error: 'WRITE_FAILED', message: 'The tip could not be written. Try again.' });
  } finally {
    savingsTipsBusy = null;
  }
});

// Tests and support: run the scheduler at a given time (DEMO_MODE only).
app.post('/api/admin/savings-tips/tick', async (req: Request, res: Response) => {
  if (!requireAdminUser(req, res)) return;
  if (!DEMO_MODE) return res.status(404).json({ error: 'NOT_FOUND' });
  const now = req.body?.now ? new Date(String(req.body.now)) : new Date();
  if (Number.isNaN(now.getTime())) return res.status(400).json({ error: 'INVALID_INPUT', message: 'now must be a date.' });
  res.json(await savingsTipsTick(now));
});

app.post('/api/admin/savings-tips/:id', (req: Request, res: Response) => {
  const admin = requireAdminUser(req, res);
  if (!admin) return;
  const tip = savingsTips.find(t => t && t.id === req.params.id);
  if (!tip) return res.status(404).json({ error: 'NOT_FOUND', message: 'Tip not found.' });
  if (tip.status !== 'DRAFT') return res.status(409).json({ error: 'NOT_A_DRAFT', message: 'Only a tip that hasn\'t gone out can be edited.' });
  const checked = checkTip({ subject: req.body?.subject ?? tip.subject, title: req.body?.title ?? tip.title, body: req.body?.body ?? tip.body, action: req.body?.action ?? tip.action });
  if ('reason' in checked) return res.status(400).json({ error: 'INVALID_TIP', message: `This tip can't go out: it ${checked.reason}.` });
  Object.assign(tip, checked.tip, { source: 'admin' as const, editedAt: new Date().toISOString(), editedBy: admin.id });
  delete tip.libraryId;
  addAuditLog(undefined, admin.id, admin.displayName, 'STATUS_CHANGE' as any, `Savings tip for ${tip.slot} edited.`, { tipId: tip.id });
  requestFlush();
  res.json({ tip });
});

app.post('/api/admin/savings-tips/:id/skip', (req: Request, res: Response) => {
  const admin = requireAdminUser(req, res);
  if (!admin) return;
  const tip = savingsTips.find(t => t && t.id === req.params.id);
  if (!tip) return res.status(404).json({ error: 'NOT_FOUND', message: 'Tip not found.' });
  const skip = req.body?.skip !== false;
  if (skip && tip.status !== 'DRAFT') return res.status(409).json({ error: 'NOT_A_DRAFT', message: 'Only a tip that hasn\'t gone out can be skipped.' });
  if (!skip && (tip.status !== 'SKIPPED' || new Date(tip.sendAt).getTime() <= Date.now())) return res.status(409).json({ error: 'CANNOT_RESTORE', message: 'Only a skipped tip whose send time hasn\'t passed can be restored.' });
  tip.status = skip ? 'SKIPPED' : 'DRAFT';
  if (skip) tip.skippedReason = `Skipped by ${admin.displayName || 'an admin'}`; else delete tip.skippedReason;
  addAuditLog(undefined, admin.id, admin.displayName, 'STATUS_CHANGE' as any, `Savings tip for ${tip.slot} ${skip ? 'skipped' : 'restored'}.`, { tipId: tip.id });
  requestFlush();
  res.json({ tip });
});

/** Send the tip to the admin's own email to see how it looks. */
app.post('/api/admin/savings-tips/:id/test', (req: Request, res: Response) => {
  const admin = requireAdminUser(req, res);
  if (!admin) return;
  const tip = savingsTips.find(t => t && t.id === req.params.id);
  if (!tip) return res.status(404).json({ error: 'NOT_FOUND', message: 'Tip not found.' });
  const me = users.find(u => u && u.id === admin.id) || admin;
  if (!me.email) return res.status(400).json({ error: 'NO_EMAIL', message: 'Your account has no email address.' });
  sendSavingsTipTo({ ...tip, subject: `[Test] ${tip.subject}` }, me);
  res.json({ success: true, to: me.email });
});

// Members: turn savings tips on or off (Edit Profile).
app.post('/api/users/email-preferences', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (typeof req.body?.savingsTips !== 'boolean') return res.status(400).json({ error: 'INVALID_INPUT', message: 'savingsTips (true or false) is required.' });
  const target = users.find(u => u && u.id === user.id) || user;
  if (req.body.savingsTips) delete target.savingsTipsOptOut; else target.savingsTipsOptOut = true;
  saveUsersToDisk();
  res.json({ success: true, savingsTips: !target.savingsTipsOptOut });
});

// The unsubscribe link in every tip. GET shows a confirmation button (mail
// scanners open links, so a visit alone changes nothing); POST unsubscribes,
// including mail apps' one-click unsubscribe (RFC 8058).
function unsubscribePage(title: string, message: string, form?: { u: string; t: string }): string {
  const button = form
    ? `<form method="post" action="/api/email/unsubscribe?u=${encodeURIComponent(form.u)}&amp;t=${encodeURIComponent(form.t)}"><button type="submit">Unsubscribe</button></form>`
    : `<a class="link" href="${escapeHtml(appUrl())}">Go to MutualPool</a>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#F8FAFC;color:#0F172A;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center}main{padding:32px 24px;max-width:380px}h1{font-size:22px;margin:0 0 8px}p{color:#475569;line-height:1.5;margin:0 0 24px}button,.link{display:inline-block;background:#005FB8;color:#fff;border:0;font:inherit;font-weight:600;padding:14px 24px;border-radius:12px;cursor:pointer;text-decoration:none}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${button}</main></body></html>`;
}
function unsubscribeTarget(req: Request): User | null {
  const u = String(req.query.u || '');
  const user = users.find(x => x && x.id === u);
  return user && verifyUnsubscribeToken(savingsTipsSettings().secret, user.id, req.query.t) ? user : null;
}
app.get('/api/email/unsubscribe', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const user = unsubscribeTarget(req);
  if (!user) return res.status(400).type('html').send(unsubscribePage('Link not recognised', 'This unsubscribe link is incomplete or out of date. You can turn savings tips off in the app under Edit Profile.'));
  if (user.savingsTipsOptOut) return res.type('html').send(unsubscribePage("You're unsubscribed", "You won't get savings tips any more. Emails about your pods and payments still arrive as usual."));
  res.type('html').send(unsubscribePage('Stop savings tips?', "You'll stop getting the Monday and Friday savings tips. Emails about your pods and payments will still arrive.", { u: user.id, t: String(req.query.t) }));
});
app.post('/api/email/unsubscribe', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const user = unsubscribeTarget(req);
  if (!user) return res.status(400).type('html').send(unsubscribePage('Link not recognised', 'This unsubscribe link is incomplete or out of date. You can turn savings tips off in the app under Edit Profile.'));
  if (!user.savingsTipsOptOut) {
    user.savingsTipsOptOut = true;
    saveUsersToDisk();
  }
  res.type('html').send(unsubscribePage("You're unsubscribed", "You won't get savings tips any more. Changed your mind? Turn them back on in the app under Edit Profile."));
});

// --- Public: the landing page ---

app.get('/api/hero/active', (_req: Request, res: Response) => {
  try {
    const active = heroActiveCampaign();
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ campaign: active ? heroPublicView(active) : null });
  } catch (err) {
    // The hero must never break: no campaign means the evergreen hero.
    console.error('[hero] active campaign error:', err);
    res.json({ campaign: null });
  }
});

app.get('/api/hero/assets/:id', (req: Request, res: Response) => {
  const asset = heroAssets.find(a => a && a.id === req.params.id);
  if (!asset) return res.status(404).json({ error: 'NOT_FOUND' });
  let bytes = heroAssetBytes.get(asset.id);
  if (!bytes) {
    bytes = Buffer.from(asset.dataBase64, 'base64');
    if (heroAssetBytes.size > 40) heroAssetBytes.clear();
    heroAssetBytes.set(asset.id, bytes);
  }
  // An asset never changes: a new image gets a new id.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Content-Type', asset.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(bytes);
});

// Impressions and button clicks, counted in aggregate. No visitor identifiers
// are stored; "unique" is the browser saying it has not seen this campaign before.
const heroEventSeen = new Map<string, number>();
app.post('/api/hero/events', (req: Request, res: Response) => {
  const { campaignId, type, unique } = req.body || {};
  const active = heroActiveCampaign();
  if (typeof campaignId !== 'string' || !active || active.id !== campaignId || (type !== 'impression' && type !== 'click')) {
    return res.json({ counted: false });
  }
  // The same visitor cannot inflate a number by repeating a request.
  const key = `${req.ip}|${campaignId}|${type}`;
  const nowMs = Date.now();
  if (heroEventSeen.size > 20_000) heroEventSeen.clear();
  if (nowMs - (heroEventSeen.get(key) || 0) < (type === 'impression' ? 30_000 : 3_000)) return res.json({ counted: false });
  heroEventSeen.set(key, nowMs);
  const perf = heroPerfOf(campaignId);
  const day = new Date().toISOString().slice(0, 10);
  const bucket = perf.byDay[day] || (perf.byDay[day] = emptyCounts());
  if (type === 'impression') {
    perf.impressions += 1; bucket.impressions += 1;
    if (unique === true) { perf.uniqueImpressions += 1; bucket.uniqueImpressions += 1; }
  } else {
    perf.clicks += 1; bucket.clicks += 1;
  }
  perf.updatedAt = new Date().toISOString();
  res.json({ counted: true });
});

// A signed-in member who arrived through a campaign. The server decides what
// counts from its own records: a new account, and a pod the member created,
// each at most once per member per campaign.
app.post('/api/hero/conversion', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const campaign = heroCampaigns.find(c => c && c.id === req.body?.campaignId);
  const nowMs = Date.now();
  if (!campaign || !campaign.approvals.some(a => a.action === 'APPROVED' || a.action === 'AUTO_PUBLISHED')
    || nowMs < new Date(campaign.startAt).getTime() || nowMs > new Date(campaign.endAt).getTime() + 7 * 86_400_000) {
    return res.json({ registration: false, podCreation: false });
  }
  const startMs = new Date(campaign.startAt).getTime();
  const perf = heroPerfOf(campaign.id);
  const day = new Date().toISOString().slice(0, 10);
  const bucket = perf.byDay[day] || (perf.byDay[day] = emptyCounts());
  const account = users.find(u => u && u.id === user.id) || user;
  let registration = false;
  let podCreation = false;
  if (account.createdAt && new Date(account.createdAt).getTime() >= startMs && !perf.registeredUserIds.includes(user.id) && perf.registeredUserIds.length < 5000) {
    perf.registeredUserIds.push(user.id);
    perf.registrations += 1; bucket.registrations += 1;
    registration = true;
  }
  const createdPod = pods.some(p => p && p.createdBy === user.id && !isDemoPodServer(p) && new Date(p.createdAt).getTime() >= startMs);
  if (createdPod && !perf.podUserIds.includes(user.id) && perf.podUserIds.length < 5000) {
    perf.podUserIds.push(user.id);
    perf.podCreations += 1; bucket.podCreations += 1;
    podCreation = true;
  }
  if (registration || podCreation) { perf.updatedAt = new Date().toISOString(); requestFlush(); }
  res.json({ registration, podCreation });
});

// --- Administration ---

function heroAdmin(req: Request, res: Response): User | null {
  if (!checkIsAdmin(req)) { res.status(403).json({ error: 'Access denied. Administrator role required.' }); return null; }
  return getCurrentUser(req) || ({ id: 'admin', displayName: 'Administrator' } as User);
}
function heroCampaignOr404(req: Request, res: Response): HeroCampaign | null {
  const campaign = heroCampaigns.find(c => c && c.id === req.params.id);
  if (!campaign) { res.status(404).json({ error: 'CAMPAIGN_NOT_FOUND' }); return null; }
  return campaign;
}
function heroAdminCampaignView(c: HeroCampaign, now: Date) {
  const perf = heroPerformance.find(p => p && p.campaignId === c.id);
  const counts: PerformanceCounts = perf ? { impressions: perf.impressions, uniqueImpressions: perf.uniqueImpressions, clicks: perf.clicks, registrations: perf.registrations, podCreations: perf.podCreations } : emptyCounts();
  normalizeCampaignSlides(c);
  const imageOf = (id: string | null | undefined) => {
    const asset = id ? heroAssets.find(a => a && a.id === id) : undefined;
    return asset ? { url: `/api/hero/assets/${asset.id}`, width: asset.width, height: asset.height, bytes: asset.bytes, mimeType: asset.mimeType, model: asset.model, prompt: asset.prompt, createdAt: asset.createdAt } : null;
  };
  const lead = imageOf(c.assetId);
  return {
    ...c,
    state: liveState(c, now),
    imageUrl: lead ? lead.url : null,
    image: lead,
    slides: c.concepts.map((_, i) => {
      const image = imageOf(c.slideAssets![i]);
      return {
        index: i,
        lead: i === c.selectedConcept,
        hidden: (c.hiddenSlides || []).includes(i),
        content: c.slideContent![i],
        imageUrl: image ? image.url : null,
        image,
        imageError: c.slideImageErrors![i] || null,
        factCheck: c.slideFactChecks?.[i] || null,
        policy: heroPolicyFor(c, i),
        onHero: heroSlideShown(c, i),
      };
    }),
    performance: { ...counts, clickThroughRate: clickThroughRate(counts), engagementScore: engagementScore(counts) },
  };
}

app.get('/api/admin/hero', (req: Request, res: Response) => {
  if (!heroAdmin(req, res)) return;
  const now = new Date();
  heroRetireExpired(now);
  const campaigns = heroCampaigns.map(c => heroAdminCampaignView(c, now));
  const byCategory = HERO_CATEGORIES.map(category => {
    const list = campaigns.filter(c => c.category === category && c.performance.impressions > 0);
    const total = list.reduce((sum, c) => addCounts(sum, c.performance), emptyCounts());
    return { category, campaigns: list.length, ...total, clickThroughRate: clickThroughRate(total), engagementScore: engagementScore(total) };
  }).filter(row => row.campaigns > 0);
  const active = heroActiveCampaign(now);
  res.json({
    settings: heroSettings(),
    ai: heroAiStatus(IS_PRODUCTION),
    busy: heroBusy,
    runs: heroRuns.slice(0, 12),
    nextRefreshAt: nextScheduledRefresh(heroSettings(), now, heroRuns.filter(r => r.kind === 'DISCOVERY')),
    activeCampaignId: active ? active.id : null,
    trends: heroTrends.slice(0, 60),
    campaigns,
    categoryPerformance: byCategory,
    engagementWeights: ENGAGEMENT_WEIGHTS,
  });
});

app.put('/api/admin/hero/settings', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const current = heroSettings();
  const body = req.body || {};
  // Automatic publication is switched on only by an explicit confirmation.
  if (body.publishMode === 'AUTO' && current.publishMode !== 'AUTO' && body.confirmAutoPublish !== true) {
    return res.status(400).json({ error: 'CONFIRMATION_REQUIRED', message: 'Confirm that campaigns passing every check may be published without review.' });
  }
  const result = applySettingsPatch(current, body, new Date().toISOString());
  if (result.ok === false) return res.status(400).json({ error: 'INVALID_SETTINGS', message: result.message });
  if (result.settings.publishMode === 'AUTO' && current.publishMode !== 'AUTO') {
    result.settings.autoPublishActivatedAt = new Date().toISOString();
    result.settings.autoPublishActivatedBy = admin.displayName;
  }
  heroSettingsDoc = result.settings;
  // Content rules changed: check every campaign that is or could go live again.
  for (const c of heroCampaigns) {
    if (c.status === 'RETIRED' || c.status === 'REJECTED') continue;
    c.policy = heroPolicyFor(c);
  }
  addAuditLog(undefined, admin.id, admin.displayName, 'HERO_CAMPAIGN_UPDATED', `Hero campaign settings updated (publishing: ${result.settings.publishMode}, scheduled discovery: ${!result.settings.discoveryEnabled ? 'off' : result.settings.discoveryCadence === 'TWICE_MONTHLY' ? `twice a month, on days ${monthlyDaysOf(result.settings).join(' and ')}` : `every ${result.settings.discoveryIntervalHours}h`}).`, { before: current, after: result.settings });
  requestFlush();
  res.json({ settings: heroSettingsDoc });
});

app.post('/api/admin/hero/discover', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const job = heroStartJob('DISCOVERY', 'Trend discovery', 'ADMIN', async provider => { await heroRunDiscovery('ADMIN', admin, provider); });
  if (!job.started) return res.status(409).json({ error: 'NOT_STARTED', message: job.reason });
  res.status(202).json({ started: true });
});

// A trend an administrator adds by hand, with the source they read it in. Used
// when search-based discovery is unavailable, or for something it missed.
app.post('/api/admin/hero/trends', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const body = req.body || {};
  const bad = (message: string) => res.status(400).json({ error: 'INVALID_INPUT', message });
  const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : '';
  const description = typeof body.description === 'string' ? body.description.replace(/\s+/g, ' ').trim() : '';
  if (title.length < 3 || title.length > 160) return bad('Give the trend a title (3 to 160 characters).');
  if (description.length < 10 || description.length > 600) return bad('Describe what is happening (10 to 600 characters).');
  if (!(HERO_CATEGORIES as readonly unknown[]).includes(body.category)) return bad('Choose a category.');
  const category = body.category as HeroTrend['category'];
  let source: URL | null = null;
  try {
    source = typeof body.sourceUrl === 'string' && body.sourceUrl.length <= 500 ? new URL(body.sourceUrl.trim()) : null;
  } catch {
    source = null;
  }
  if (!source || (source.protocol !== 'https:' && source.protocol !== 'http:')) return bad('Add a link to where this was reported (a web address starting with https://). A trend needs a source.');
  let eventDate: string | null = null;
  if (body.eventDate) {
    const t = new Date(body.eventDate).getTime();
    if (!Number.isFinite(t)) return bad('The event date is not a valid date.');
    eventDate = new Date(t).toISOString();
  }
  const brands: unknown[] = Array.isArray(body.brandsMentioned) ? body.brandsMentioned : [];
  if (brands.length > 8 || brands.some(b => typeof b !== 'string' || b.length > 60)) return bad('List up to 8 brand names.');
  const now = new Date();
  const dedupeKey = trendDedupeKey(title);
  const recent = heroTrends.filter(t => t && t.status !== 'DISMISSED' && t.status !== 'EXPIRED' && now.getTime() - new Date(t.discoveredAt).getTime() < 30 * 86_400_000);
  if (isDuplicateTrend({ dedupeKey, sourceUrl: '' }, recent)) return res.status(409).json({ error: 'DUPLICATE_TREND', message: 'A trend like this is already on the list.' });
  const settings = heroSettings();
  const eventMs = eventDate ? new Date(eventDate).getTime() : 0;
  const trend: HeroTrend = {
    id: `htrend_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    title,
    description,
    category,
    sourceName: (typeof body.sourceName === 'string' && body.sourceName.trim().slice(0, 120)) || source.hostname.replace(/^www\./, ''),
    sourceUrl: source.toString(),
    sources: [{ title: source.hostname.replace(/^www\./, ''), url: source.toString() }],
    publishedAt: null,
    eventDate,
    discoveredAt: now.toISOString(),
    region: settings.region,
    popularity: '',
    relevanceScore: 90,
    relevanceReason: `Added by ${admin.displayName}.`,
    suggestedExpiresAt: new Date(eventMs > now.getTime() ? eventMs + 86_400_000 : now.getTime() + settings.durationDays[category] * 86_400_000).toISOString(),
    verified: true,
    // The same topic checks as discovered trends: sensitive subjects need review.
    sensitivity: sensitiveTopics(`${title} ${description}`).length ? 'HIGH' : 'LOW',
    brandsMentioned: (brands as string[]).map(b => b.trim()).filter(Boolean),
    dedupeKey,
    status: 'NEW',
  };
  heroTrends.unshift(trend);
  addAuditLog(undefined, admin.id, admin.displayName, 'HERO_CAMPAIGN_UPDATED', `Added hero trend "${trend.title}" by hand (source: ${trend.sourceName}).`, { trendId: trend.id });
  requestFlush();
  res.json({ trend });
});

app.post('/api/admin/hero/trends/:id/generate', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const trend = heroTrends.find(t => t && t.id === req.params.id);
  if (!trend) return res.status(404).json({ error: 'TREND_NOT_FOUND' });
  if (!trend.verified) return res.status(400).json({ error: 'UNVERIFIED_TREND', message: 'This trend has no verified source, so no campaign can be made from it.' });
  const existing = heroCampaigns.find(c => c && c.trendId === trend.id && c.status !== 'REJECTED' && c.status !== 'RETIRED');
  if (existing) return res.status(409).json({ error: 'CAMPAIGN_EXISTS', message: 'This trend already has a campaign. Edit or regenerate that one.', campaignId: existing.id });
  const job = heroStartJob('CAMPAIGN', `Campaign for "${trend.title}"`, 'ADMIN', async provider => {
    const campaign = await heroCreateCampaign(trend, admin, provider);
    const missing = heroMissingImages(campaign).length;
    return `Drafted "${campaign.content.headline}": ${campaign.concepts.length} slides${missing ? `, ${missing} without an image (use "Make missing images")` : ', each with its own image'}.`;
  });
  if (!job.started) return res.status(409).json({ error: 'NOT_STARTED', message: job.reason });
  res.status(202).json({ started: true });
});

app.post('/api/admin/hero/trends/:id/dismiss', (req: Request, res: Response) => {
  if (!heroAdmin(req, res)) return;
  const trend = heroTrends.find(t => t && t.id === req.params.id);
  if (!trend) return res.status(404).json({ error: 'TREND_NOT_FOUND' });
  if (trend.status === 'NEW') trend.status = 'DISMISSED';
  requestFlush();
  res.json({ trend });
});

// Edit copy, pick another concept, or change the schedule. Every change is
// checked again; a published campaign cannot be edited into breaking a rule.
app.put('/api/admin/hero/campaigns/:id', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const campaign = heroCampaignOr404(req, res);
  if (!campaign) return;
  if (campaign.status === 'RETIRED' || campaign.status === 'REJECTED') return res.status(400).json({ error: 'CAMPAIGN_CLOSED', message: 'This campaign is closed and can no longer be edited.' });
  const body = req.body || {};
  normalizeCampaignSlides(campaign);
  const draft: HeroCampaign = {
    ...campaign,
    slideContent: campaign.slideContent!.map(sc => ({ ...sc })),
    hiddenSlides: [...(campaign.hiddenSlides || [])],
  };
  const isSlide = (v: unknown): v is number => Number.isInteger(v) && Boolean(campaign.concepts[v as number]);
  // Which concept leads the hero. Each slide keeps its own copy and image.
  if (body.selectedConcept !== undefined) {
    if (!isSlide(body.selectedConcept)) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Choose one of the listed concepts.' });
    draft.selectedConcept = body.selectedConcept;
    draft.hiddenSlides = draft.hiddenSlides!.filter(i => i !== body.selectedConcept);
  }
  // `slide` says which slide `content` edits; the lead slide when left out.
  const slide = body.slide === undefined ? draft.selectedConcept : body.slide;
  if (!isSlide(slide)) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Choose one of the listed slides.' });
  if (body.content !== undefined) {
    if (!body.content || typeof body.content !== 'object') return res.status(400).json({ error: 'INVALID_INPUT', message: 'content must be an object.' });
    const next: CampaignContent = { ...draft.slideContent![slide] };
    for (const key of ['label', 'headline', 'description', 'ctaLabel', 'ctaDestination', 'imageAlt'] as const) {
      if (body.content[key] === undefined) continue;
      if (typeof body.content[key] !== 'string' || body.content[key].length > 600) return res.status(400).json({ error: 'INVALID_INPUT', message: `${key} must be text.` });
      (next as any)[key] = body.content[key].replace(/\s+/g, ' ').trim();
    }
    next.imageAlt = next.imageAlt.slice(0, HERO_LIMITS.altChars);
    const before = draft.slideContent![slide];
    draft.slideContent![slide] = next;
    // Copy a person rewrote is theirs: the earlier AI check no longer applies
    // (the rule-based checks still do). "Check copy" can check it again.
    if (next.headline !== before.headline || next.description !== before.description || next.ctaLabel !== before.ctaLabel) {
      draft.slideFactChecks = [...(campaign.slideFactChecks || [])];
      draft.slideFactChecks[slide] = { status: 'EDITED', claims: [], checkedAt: new Date().toISOString() };
    }
  }
  // An administrator approves copy the AI fact check flagged. The rule-based
  // checks still apply; the flagged claims stay on record.
  if (body.approveCopy !== undefined) {
    if (body.approveCopy !== true) return res.status(400).json({ error: 'INVALID_INPUT', message: 'approveCopy must be true.' });
    const current = campaign.slideFactChecks?.[slide];
    if (!current || current.status !== 'FAILED') return res.status(400).json({ error: 'NOTHING_TO_APPROVE', message: 'Only copy the fact check flagged needs approving.' });
    draft.slideFactChecks = [...(campaign.slideFactChecks || [])];
    draft.slideFactChecks[slide] = { ...current, status: 'OVERRIDDEN', approvedBy: admin.displayName, checkedAt: new Date().toISOString() };
  }
  if (body.hidden !== undefined) {
    if (typeof body.hidden !== 'boolean') return res.status(400).json({ error: 'INVALID_INPUT', message: 'hidden must be true or false.' });
    if (body.hidden && slide === draft.selectedConcept) return res.status(400).json({ error: 'INVALID_INPUT', message: 'The lead slide cannot be hidden. Make another slide the lead first.' });
    draft.hiddenSlides = body.hidden ? [...draft.hiddenSlides!, slide] : draft.hiddenSlides!.filter(i => i !== slide);
  }
  if (body.priority !== undefined) {
    if (!Number.isInteger(body.priority) || body.priority < 1 || body.priority > 10) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Priority must be 1 to 10.' });
    draft.priority = body.priority;
  }
  if (body.startAt !== undefined || body.endAt !== undefined) {
    const startAt = body.startAt ?? campaign.startAt;
    const endAt = body.endAt ?? campaign.endAt;
    const problem = scheduleProblem(startAt, endAt, new Date());
    if (problem) return res.status(400).json({ error: 'INVALID_SCHEDULE', message: problem });
    draft.startAt = new Date(startAt).toISOString();
    draft.endAt = new Date(endAt).toISOString();
  }
  normalizeCampaignSlides(draft);
  const policy = heroPolicyFor(draft);
  if (campaign.status === 'APPROVED') {
    // On a published campaign each change is judged on its own: an edited
    // slide must pass the rules, and a new lead must pass and have an image.
    // Problems on other slides never block an edit.
    if (body.content !== undefined) {
      const edited = heroPolicyFor(draft, slide);
      if (!edited.ok) return res.status(400).json({ error: 'POLICY_VIOLATION', message: `This campaign is published, so the change was not saved: ${edited.issues[0]}`, issues: edited.issues });
    }
    if (body.selectedConcept !== undefined && body.selectedConcept !== campaign.selectedConcept) {
      if (!policy.ok) return res.status(400).json({ error: 'POLICY_VIOLATION', message: `That slide cannot lead a published campaign yet: ${policy.issues[0]}`, issues: policy.issues });
      if (!heroHasAsset(draft.slideAssets![draft.selectedConcept])) return res.status(400).json({ error: 'IMAGE_MISSING', message: 'That slide has no image yet, so it cannot lead a published campaign. Make its image first.' });
    }
  }
  Object.assign(campaign, {
    slideContent: draft.slideContent, slideFactChecks: draft.slideFactChecks, hiddenSlides: draft.hiddenSlides, selectedConcept: draft.selectedConcept,
    priority: draft.priority, startAt: draft.startAt, endAt: draft.endAt,
  });
  normalizeCampaignSlides(campaign);
  campaign.policy = heroPolicyFor(campaign);
  heroLog(campaign, body.hidden === true ? 'SLIDE_HIDDEN' : body.hidden === false ? 'SLIDE_SHOWN' : 'EDITED', admin,
    body.approveCopy === true ? `Slide ${slide + 1}: copy approved despite the fact check (${(campaign.slideFactChecks?.[slide]?.claims || []).join('; ')})`
      : body.hidden !== undefined || body.content !== undefined ? `Slide ${slide + 1}` : undefined);
  requestFlush();
  res.json({ campaign: heroAdminCampaignView(campaign, new Date()) });
});

app.post('/api/admin/hero/campaigns/:id/regenerate-image', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const campaign = heroCampaignOr404(req, res);
  if (!campaign) return;
  if (campaign.status === 'RETIRED' || campaign.status === 'REJECTED') return res.status(400).json({ error: 'CAMPAIGN_CLOSED', message: 'This campaign is closed.' });
  normalizeCampaignSlides(campaign);
  const body = req.body || {};
  // { missing: true } makes every slide image that is not there yet;
  // { slide: n } remakes one slide's image; nothing remakes the lead's.
  let slides: number[];
  if (body.missing === true) {
    slides = heroMissingImages(campaign);
    if (!slides.length) return res.status(400).json({ error: 'NOTHING_MISSING', message: 'Every slide already has an image.' });
  } else {
    const slide = body.slide === undefined ? campaign.selectedConcept : body.slide;
    if (!Number.isInteger(slide) || !campaign.concepts[slide]) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Choose one of the listed slides.' });
    slides = [slide];
  }
  const label = slides.length > 1 ? `${slides.length} slide images` : `New image for slide ${slides[0] + 1}`;
  const job = heroStartJob('IMAGE', label, 'ADMIN', async provider => {
    const result = await heroMakeImages(campaign, provider, slides);
    heroLog(campaign, 'REGENERATED_IMAGE', admin, `Slide${slides.length > 1 ? 's' : ''} ${slides.map(i => i + 1).join(', ')}`);
    if (!result.made) throw new Error(result.firstError || 'Image generation failed.');
    return `${result.made} new image${result.made === 1 ? '' : 's'} for "${campaign.content.headline}"${result.failed ? `; ${result.failed} failed: ${result.firstError}` : ''}.`;
  });
  if (!job.started) return res.status(409).json({ error: 'NOT_STARTED', message: job.reason });
  res.status(202).json({ started: true });
});

// Checks every slide's current copy against what MutualPool offers. Works on a
// live campaign too: slides that fail drop off the hero at once.
app.post('/api/admin/hero/campaigns/:id/fact-check', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const campaign = heroCampaignOr404(req, res);
  if (!campaign) return;
  if (campaign.status === 'RETIRED' || campaign.status === 'REJECTED') return res.status(400).json({ error: 'CAMPAIGN_CLOSED', message: 'This campaign is closed.' });
  normalizeCampaignSlides(campaign);
  const job = heroStartJob('COPY', `Checking the copy of "${campaign.content.headline}"`, 'ADMIN', async provider => {
    const copies = campaign.slideContent!.map(c => ({ ...c }));
    const checks = await provider.factCheck(copies);
    // Copy edited while the check ran is left as it is.
    // Copy edited while the check ran is left as it is, and so is copy an
    // administrator already approved over a flag.
    campaign.slideFactChecks = campaign.slideContent!.map((c, i) => {
      const prev = campaign.slideFactChecks![i];
      if (prev?.status === 'OVERRIDDEN') return prev;
      return c.headline === copies[i].headline && c.description === copies[i].description ? checks[i] : prev;
    });
    campaign.policy = heroPolicyFor(campaign);
    const failed = campaign.slideFactChecks.filter(c => c?.status === 'FAILED').length;
    heroLog(campaign, 'EDITED', admin, `Copy checked: ${failed} of ${checks.length} slides describe something MutualPool does not offer.`);
    return failed
      ? `${failed} of ${checks.length} slides describe something MutualPool does not offer and are off the hero. Rewrite them or hide them.`
      : `All ${checks.length} slides match what MutualPool offers.`;
  });
  if (!job.started) return res.status(409).json({ error: 'NOT_STARTED', message: job.reason });
  res.status(202).json({ started: true });
});

app.post('/api/admin/hero/campaigns/:id/regenerate-copy', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const campaign = heroCampaignOr404(req, res);
  if (!campaign) return;
  if (campaign.status !== 'DRAFT') return res.status(400).json({ error: 'NOT_A_DRAFT', message: 'Only a draft can have its copy regenerated. Pause or retire a published campaign first.' });
  const trend = heroTrends.find(t => t && t.id === campaign.trendId);
  if (!trend) return res.status(400).json({ error: 'TREND_NOT_FOUND', message: 'The trend behind this campaign is no longer on record.' });
  const job = heroStartJob('COPY', `New copy for "${campaign.trendTitle}"`, 'ADMIN', async provider => {
    const { analysis, concepts, factChecks } = await heroWriteConcepts(trend, provider);
    normalizeCampaignSlides(campaign);
    const label = campaign.content.label;
    const oldAssets = campaign.slideAssets || [];
    // New copy for every slide; each slide keeps the image it had until it is
    // remade. Images of slides that no longer exist are deleted.
    for (const id of oldAssets.slice(concepts.length)) heroDeleteAsset(id);
    campaign.analysis = analysis;
    campaign.concepts = concepts;
    campaign.selectedConcept = 0;
    campaign.slideContent = concepts.map((c, i) => ({ ...contentFromConcept(c, label), imageAlt: i === 0 ? campaign.content.imageAlt : contentFromConcept(c, label).imageAlt }));
    campaign.slideAssets = concepts.map((_, i) => oldAssets[i] || null);
    campaign.slideImageErrors = concepts.map(() => null);
    campaign.slideFactChecks = factChecks;
    campaign.hiddenSlides = [];
    normalizeCampaignSlides(campaign);
    campaign.policy = heroPolicyFor(campaign);
    heroLog(campaign, 'REGENERATED_COPY', admin);
    return `New copy for "${campaign.trendTitle}": ${concepts.length} concepts.`;
  });
  if (!job.started) return res.status(409).json({ error: 'NOT_STARTED', message: job.reason });
  res.status(202).json({ started: true });
});

app.post('/api/admin/hero/campaigns/:id/:action(approve|reject|pause|resume|retire)', (req: Request, res: Response) => {
  const admin = heroAdmin(req, res);
  if (!admin) return;
  const campaign = heroCampaignOr404(req, res);
  if (!campaign) return;
  const action = req.params.action;
  const body = req.body || {};
  const note = typeof body.note === 'string' ? body.note.slice(0, 300) : undefined;
  const now = new Date();
  const refuse = (message: string, error = 'INVALID_STATE') => res.status(400).json({ error, message });

  if (action === 'approve' || action === 'resume') {
    if (action === 'approve' && campaign.status !== 'DRAFT') return refuse('Only a draft can be approved.');
    if (action === 'resume' && campaign.status !== 'PAUSED') return refuse('Only a paused campaign can be resumed.');
    const startAt = body.startAt ?? campaign.startAt;
    const endAt = body.endAt ?? campaign.endAt;
    const problem = scheduleProblem(startAt, endAt, now);
    if (problem) return refuse(problem, 'INVALID_SCHEDULE');
    if (body.priority !== undefined && (!Number.isInteger(body.priority) || body.priority < 1 || body.priority > 10)) return refuse('Priority must be 1 to 10.', 'INVALID_INPUT');
    const policy = heroPolicyFor(campaign);
    campaign.policy = policy;
    if (!policy.ok) return res.status(400).json({ error: 'POLICY_VIOLATION', message: `Fix this before publishing: ${policy.issues[0]}`, issues: policy.issues });
    normalizeCampaignSlides(campaign);
    if (!heroHasAsset(campaign.assetId)) return refuse('The lead slide has no image yet. Make its image first.', 'IMAGE_MISSING');
    campaign.startAt = new Date(startAt).toISOString();
    campaign.endAt = new Date(endAt).toISOString();
    if (body.priority !== undefined) campaign.priority = body.priority;
    campaign.status = 'APPROVED';
    campaign.publishedBy = 'ADMIN';
    heroLog(campaign, action === 'approve' ? 'APPROVED' : 'RESUMED', admin, note);
  } else if (action === 'reject') {
    if (campaign.status !== 'DRAFT') return refuse('Only a draft can be rejected. Retire a published campaign instead.');
    campaign.status = 'REJECTED';
    heroLog(campaign, 'REJECTED', admin, note);
    const trend = heroTrends.find(t => t && t.id === campaign.trendId);
    if (trend) trend.status = 'DISMISSED';
    heroDeleteCampaignAssets(campaign);
  } else if (action === 'pause') {
    if (campaign.status !== 'APPROVED') return refuse('Only a published or scheduled campaign can be paused.');
    campaign.status = 'PAUSED';
    heroLog(campaign, 'PAUSED', admin, note);
  } else {
    if (campaign.status === 'RETIRED') return refuse('This campaign is already retired.');
    campaign.status = 'RETIRED';
    campaign.retiredReason = 'ADMIN';
    heroLog(campaign, 'RETIRED', admin, note);
  }
  addAuditLog(undefined, admin.id, admin.displayName, 'HERO_CAMPAIGN_UPDATED', `Hero campaign "${campaign.content.headline}": ${action}${action === 'approve' ? ` (${campaign.startAt.slice(0, 10)} to ${campaign.endAt.slice(0, 10)}, priority ${campaign.priority})` : ''}.`, { campaignId: campaign.id, action, note: note || null });
  requestFlush();
  res.json({ campaign: heroAdminCampaignView(campaign, now) });
});

// Scheduler hook (CRON_SECRET or an administrator): retire expired campaigns
// and run discovery if it is due, or now with { discover: true }.
app.post('/api/platform/schedule/hero-campaigns', (req: Request, res: Response) => {
  if (!isSystemRequest(req)) return res.status(403).json({ error: 'FORBIDDEN' });
  const now = req.body?.now && !IS_PRODUCTION ? new Date(req.body.now) : new Date();
  const retired = heroRetireExpired(now);
  let discovery: { started: boolean; reason?: string } = { started: false, reason: 'Not due.' };
  if (req.body?.discover === true) {
    discovery = heroStartJob('DISCOVERY', 'Trend discovery', 'CRON', async provider => { await heroRunDiscovery('CRON', HERO_SYSTEM_ACTOR, provider); });
  } else {
    heroTick(now);
  }
  res.json({ retired, discovery, busy: heroBusy });
});

// ===========================================================================
// FINANCIAL AWARENESS & SAVINGS RANGE
//
// A member's financial profile (goal, take-home pay, bills, confirmed weekly
// commitment) is private to that member: it lives in its own collection and is
// never attached to a user or pod record. The commitment places the member in
// a Savings Range (admin-configured), and Join a Pod matches them to
// MutualPool-hosted pods opened for that range. Hosted pods are ordinary pods
// (same deposits, sweeps, buffer, rotation and 10% payout fee) with no member
// host, so the whole payout fee goes to MutualPool (src/server/payoutFees.ts).
// Rules live in src/lib/financialAwareness.ts.
// ===========================================================================
let financialProfiles: FinancialProfile[] = [];
let savingsRanges: SavingsRange[] = [];

function allSavingsRanges(): SavingsRange[] {
  if (!savingsRanges.length) savingsRanges = defaultSavingsRanges(new Date().toISOString());
  return savingsRanges;
}
function financialProfileOf(userId: string): FinancialProfile | undefined {
  return financialProfiles.find(p => p && p.userId === userId);
}
// The member's range under today's thresholds (ranges can be edited after a
// profile was saved).
function currentRangeOf(profile: FinancialProfile | undefined): SavingsRange | null {
  if (!profile || profile.completionStatus !== 'COMPLETE') return null;
  return findSavingsRange(allSavingsRanges(), profile.confirmedWeeklyCommitmentCents);
}
function rangeView(range: SavingsRange | null) {
  if (!range) return null;
  return {
    id: range.id,
    name: range.name,
    minWeeklyCents: range.minWeeklyCents,
    maxWeeklyCents: range.maxWeeklyCents,
    podDepositTier: range.matchingCriteria.podDepositTier,
    podSize: range.matchingCriteria.podSize,
  };
}
function isHostedPod(pod: Pod | undefined | null): pod is Pod {
  return Boolean(pod && hostTypeOf(pod) === 'MUTUALPOOL');
}

// Discipline, commitment and progress, from the member's real pod records.
function savingsProgressOf(user: User, profile: FinancialProfile | undefined) {
  const totalContributedCents = Math.round(deposits
    .filter(d => d && d.userId === user.id && d.status === 'COMPLETE')
    .reduce((s, d) => s + (Number(d.amount) || 0), 0) * 100);
  const myPods = pods.filter(p => p && !isDemoPodServer(p) && isPodMember(p, user));
  const current = myPods.filter(p => p.status === 'ACTIVE' || p.status === 'FORMING');
  const target = profile?.targetSavingsCents || 0;
  return {
    totalContributedCents,
    completedContributions: deposits.filter(d => d && d.userId === user.id && d.status === 'COMPLETE').length,
    missedContributions: depositDefaults.filter(d => d && d.userId === user.id).length,
    weeklyObligationCents: current.reduce((s, p) => s + Math.round((Number(p.depositTier) || 0) * 100), 0),
    activePodCount: current.length,
    completedCycles: Number(user.completedPodsCount) || 0,
    payoutsReceivedCents: Math.round((Number(user.treasury?.totalPayoutsReceivedUsd) || 0) * 100),
    goalProgressPct: target > 0 ? Math.min(100, Math.floor((totalContributedCents * 100) / target)) : null,
  };
}

function financialProfileView(user: User) {
  const profile = financialProfileOf(user.id) || null;
  const estimate = profile ? computeEstimate(profile) : null;
  const range = currentRangeOf(profile || undefined);
  return {
    profile,
    estimate,
    savingsRange: rangeView(range),
    // Bills are higher than income, or the commitment is above what the estimate leaves each week.
    commitmentExceedsEstimate: Boolean(profile && estimate && !estimate.incomplete && profile.confirmedWeeklyCommitmentCents > estimate.proposedWeeklySavingsCents),
    weeksToGoal: profile ? weeksToGoal(profile.targetSavingsCents, profile.confirmedWeeklyCommitmentCents) : null,
    missing: profile ? missingForCompletion(profile) : ['targetSavingsCents', 'takeHomePayCents', 'confirmedWeeklyCommitmentCents'],
    progress: savingsProgressOf(user, profile || undefined),
  };
}

app.get('/api/financial-profile', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  res.json(financialProfileView(user));
});

// Create or replace the signed-in member's own profile. The server recomputes
// every total; client-side totals are never trusted.
app.put('/api/financial-profile', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const checked = validateProfileInput(req.body);
  if (checked.ok === false) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: checked.errors[0]?.message || 'Check the amounts and try again.', errors: checked.errors });
  }
  const input = checked.value;
  const nowIso = new Date().toISOString();
  const existing = financialProfileOf(user.id);
  const previousExpenses = new Map((existing?.expenses || []).map(e => [e.id, e]));
  const usedIds = new Set<string>();
  const expenses: ExpenseRecord[] = input.expenses.map(e => {
    const prior = e.id && !usedIds.has(e.id) ? previousExpenses.get(e.id) : undefined;
    const id = prior ? prior.id : `exp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    usedIds.add(id);
    const unchanged = prior && prior.name === e.name && prior.amountCents === e.amountCents && prior.frequency === e.frequency;
    return {
      id,
      userId: user.id,
      name: e.name,
      amountCents: e.amountCents,
      frequency: e.frequency,
      monthlyEquivalentCents: monthlyEquivalentCents(e.amountCents, e.frequency),
      createdAt: prior ? prior.createdAt : nowIso,
      updatedAt: unchanged ? prior!.updatedAt : nowIso,
    };
  });
  const estimate = computeEstimate({ takeHomePayCents: input.takeHomePayCents, incomeFrequency: input.incomeFrequency, expenses });
  const complete = profileIsComplete(input);
  const range = complete ? findSavingsRange(allSavingsRanges(), input.confirmedWeeklyCommitmentCents) : null;
  const profile: FinancialProfile = {
    id: user.id,
    userId: user.id,
    targetSavingsCents: input.targetSavingsCents,
    savingsPurpose: input.savingsPurpose,
    savingsPurposeText: input.savingsPurposeText,
    takeHomePayCents: input.takeHomePayCents,
    incomeFrequency: input.incomeFrequency,
    expenses,
    monthlyIncomeCents: estimate.monthlyIncomeCents,
    totalMonthlyExpensesCents: estimate.totalMonthlyExpensesCents,
    estimatedRemainingIncomeCents: estimate.estimatedRemainingIncomeCents,
    confirmedWeeklyCommitmentCents: input.confirmedWeeklyCommitmentCents,
    savingsRangeId: range ? range.id : null,
    completionStatus: complete ? 'COMPLETE' : 'INCOMPLETE',
    createdAt: existing ? existing.createdAt : nowIso,
    updatedAt: nowIso,
  };
  financialProfiles = [profile, ...financialProfiles.filter(p => p && p.userId !== user.id)];
  requestFlush();
  res.json(financialProfileView(user));
});

app.delete('/api/financial-profile', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  financialProfiles = financialProfiles.filter(p => p && p.userId !== user.id);
  requestFlush();
  res.json({ success: true });
});

// Active ranges, for display. Thresholds only: no member data.
app.get('/api/savings-ranges', (req: Request, res: Response) => {
  if (!getCurrentUser(req)) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  res.json({ ranges: allSavingsRanges().filter(r => r.active).sort((a, b) => a.minWeeklyCents - b.minWeeklyCents).map(rangeView) });
});

// --- MutualPool-hosted pods ---

function hostedPodsInRange(rangeId: string): Pod[] {
  return pods.filter(p => isHostedPod(p) && p.savingsRangeId === rangeId && !isDemoPodServer(p));
}
function hostedPodHasSeat(pod: Pod): boolean {
  return pod.status === 'FORMING' && (pod.members || []).length < Math.min(pod.sizeTier || MAX_POD_SIZE, MAX_POD_SIZE);
}

// Opens a hosted pod for a range. Called only by the server (range
// auto-provisioning) or an administrator; there is no member-facing route.
function createHostedPod(range: SavingsRange, opts: { depositTier?: number; sizeTier?: number; savingsPurpose?: SavingsPurposeId; name?: string; actorId: string; actorName: string }): Pod {
  const nowIso = new Date().toISOString();
  const depositTier = (opts.depositTier ?? range.matchingCriteria.podDepositTier) as Pod['depositTier'];
  const sizeTier = opts.sizeTier ?? range.matchingCriteria.podSize;
  const seq = hostedPodsInRange(range.id).length + 1;
  const id = `pod_mp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const pod: Pod = {
    id,
    name: (opts.name || '').trim() || `MutualPool ${range.name} Pod ${seq}`,
    description: `Hosted by MutualPool for members saving $${depositTier} a week (${range.name} savings range).`,
    category: 'MutualPool Hosted',
    podType: 'OPEN_POD',
    activationPolicy: 'WHEN_FULL',
    inviteWindowDays: 0,
    autoOpenOnExpire: false,
    inviteCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
    invitedContacts: [],
    sizeTier,
    depositTier,
    status: 'FORMING',
    currentCycleWeek: 1,
    totalCycles: sizeTier,
    agreementVersion: 'v2.0-2026',
    holdingFinAccountId: `fa_pod_holding_${Date.now()}`,
    createdBy: MUTUALPOOL_HOST_ID,
    creatorName: MUTUALPOOL_HOST_NAME,
    createdAt: nowIso,
    members: [],
    memberCount: 0,
    weeklyPoolTarget: sizeTier * depositTier,
    currentWeeklyCollected: 0,
    welcomeMatchGranted: false,
    welcomeMatchAmountUsd: 0,
    contingencyBufferUsd: 0,
    contingencyBufferInitialUsd: 0,
    feeBufferContributedUsd: 0,
    feeBufferRefundedUsd: 0,
    // Not AUTONOMOUS_AI: that mode means a defaulted creator's pod is backstopped
    // by platform escrow. A hosted pod runs on its members' deposits like any other.
    managedBy: 'SYSTEM_AI',
    stewardName: MUTUALPOOL_HOST_NAME,
    creatorLastInRotation: false,
    systemEscrowActive: false,
    systemEscrowDrawnUsd: 0,
    hostType: 'MUTUALPOOL',
    hostId: MUTUALPOOL_HOST_ID,
    applicableFeeRate: platformFeeRateFor('MUTUALPOOL'),
    savingsRangeId: range.id,
    savingsPurpose: opts.savingsPurpose,
  };
  pods.unshift(pod);
  addAuditLog(pod.id, opts.actorId, opts.actorName, 'HOSTED_POD_CREATED',
    `Opened MutualPool-hosted pod "${pod.name}" for the ${range.name} savings range (${sizeTier} members @ $${depositTier}/wk). Payout fee 10% of each pot, all to MutualPool (no member host reward).`,
    { savingsRangeId: range.id, sizeTier, depositTier, hostType: 'MUTUALPOOL', applicableFeeRate: pod.applicableFeeRate, savingsPurpose: opts.savingsPurpose || null });
  savePodsToDisk();
  return pod;
}

// Why this member may not join this hosted pod, or null. Other pods: null.
function hostedPodJoinProblem(pod: Pod, user: User): { error: string; message: string } | null {
  if (!isHostedPod(pod)) return null;
  const profile = financialProfileOf(user.id);
  if (!profile || profile.completionStatus !== 'COMPLETE') {
    return { error: 'FINANCIAL_PROFILE_REQUIRED', message: 'Complete Financial Awareness first: MutualPool-hosted pods are matched to your confirmed weekly savings commitment.' };
  }
  const range = currentRangeOf(profile);
  if (!range || range.id !== pod.savingsRangeId || profile.confirmedWeeklyCommitmentCents < Math.round((Number(pod.depositTier) || 0) * 100)) {
    return { error: 'SAVINGS_RANGE_MISMATCH', message: `This pod is for a different savings range than your weekly commitment${range ? ` (yours is ${range.name})` : ''}. Use Join a Pod to see the pods that match you.` };
  }
  return null;
}

// Hosted pods an administrator has already been told could not start (once per run).
const hostedStartAlerted = new Set<string>();

// A hosted pod starts by itself once it is full and every member has signed.
function startHostedPodIfReady(pod: Pod): boolean {
  if (!isHostedPod(pod) || pod.status !== 'FORMING') return false;
  if (pod.members.length < 2 || pod.members.length < pod.sizeTier) return false;
  if (pod.members.some(m => !m.agreementSignedAt)) return false;
  if (isBankPod(pod) && membersNotReady(pod).length > 0) return false;
  const locked = lockPodRotation(pod);
  if (locked.ok === false) {
    if (!hostedStartAlerted.has(pod.id)) {
      hostedStartAlerted.add(pod.id);
      notifyAdmins({ type: 'STATUS_CHANGE', title: '⚠️ Hosted pod could not start', message: `"${pod.name}" is full and signed, but its rotation could not be planned (${locked.plan.error}: ${locked.plan.seasonedCount} established members for ${locked.plan.earlyCount} early slots).`, podId: pod.id, podName: pod.name });
    }
    return false;
  }
  addAuditLog(pod.id, 'SYSTEM', MUTUALPOOL_HOST_NAME, 'ROTATION_LOCKED',
    `MutualPool-hosted pod reached full capacity (${pod.members.length}/${pod.sizeTier}), every member signed, and it started on its own. 1-time cryptographically secure random shuffle within trust tiers set rotation order 0 to ${pod.members.length - 1} (pot $${locked.potUsd.toLocaleString()}).`,
    { totalMembers: pod.members.length, agreementVersion: pod.agreementVersion, earlySlotCount: locked.plan.earlyCount, potUsd: locked.potUsd, hostType: 'MUTUALPOOL' });
  for (const m of pod.members) {
    createNotification({
      userId: m.userId,
      type: 'STATUS_CHANGE',
      title: `"${pod.name}" has started`,
      message: `Your pod is full and running. Your payout is in week ${m.rotationIndex + 1} of ${pod.totalCycles}. Deposits of $${Number(pod.depositTier).toFixed(2)} are taken every Thursday: keep your commitment week after week.`,
      podId: pod.id,
      podName: pod.name,
    });
  }
  savePodsToDisk();
  return true;
}

// Join a Pod: hosted pods in the member's Savings Range. Nobody is enrolled
// here; the member picks one and joins through POST /api/pods/:id/join.
app.get('/api/savings-range/matches', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (directPayEnabled()) {
    return res.status(403).json({ error: 'INVITE_ONLY', message: 'MutualPool is invite-only for now. Ask someone you know for an invite code, or create a Trusted Circle.' });
  }
  const profile = financialProfileOf(user.id);
  if (!profile || profile.completionStatus !== 'COMPLETE') {
    return res.json({ status: 'PROFILE_REQUIRED', savingsRange: null, pods: [], memberOf: [], bestPodId: null });
  }
  const range = currentRangeOf(profile);
  if (!range) {
    const lowest = allSavingsRanges().filter(r => r.active).sort((a, b) => a.minWeeklyCents - b.minWeeklyCents)[0];
    return res.json({
      status: 'NO_RANGE',
      savingsRange: null,
      lowestWeeklyCents: lowest ? lowest.minWeeklyCents : null,
      pods: [],
      memberOf: [],
      bestPodId: null,
    });
  }
  const inRange = hostedPodsInRange(range.id);
  const memberOf = inRange.filter(p => isPodMember(p, user) && p.status !== 'COMPLETED');
  let open = inRange.filter(p => hostedPodHasSeat(p) && !isPodMember(p, user));
  // Reuse a forming pod whenever one has a seat; open a new one only when none does.
  if (!open.length && range.matchingCriteria.autoProvision) {
    open = [createHostedPod(range, { actorId: 'SYSTEM', actorName: MUTUALPOOL_HOST_NAME })];
  }
  const ranked = rankHostedPods(
    open.map(p => ({ id: p.id, savingsRangeId: p.savingsRangeId, savingsPurpose: p.savingsPurpose as SavingsPurposeId | undefined, memberCount: p.members.length, sizeTier: p.sizeTier, createdAt: p.createdAt })),
    profile.savingsPurpose,
  );
  const account = users.find(u => u && u.id === user.id) || user;
  const matches = ranked.map(r => {
    const pod = open.find(p => p.id === r.id)!;
    const cap = potCapProblem(account, pod);
    return {
      pod: toPodView(pod, user, false),
      purposeMatch: Boolean(pod.savingsPurpose && pod.savingsPurpose === profile.savingsPurpose),
      seatsLeft: Math.max(0, pod.sizeTier - pod.members.length),
      eligible: !cap,
      ineligibleReason: cap ? cap.message : null,
      firstChargeUsd: roundCents(pod.depositTier * (1 + FEES.depositFeeRate)),
      potUsd: roundCents(pod.sizeTier * pod.depositTier),
      netPayoutUsd: payoutFeeSplit({ grossUsd: pod.sizeTier * pod.depositTier, hostType: 'MUTUALPOOL', hostRewardApplies: false }).netPayoutUsd,
    };
  });
  res.json({
    status: matches.some(m => m.eligible) ? 'MATCHED' : 'NO_PODS',
    savingsRange: rangeView(range),
    pods: matches,
    memberOf: memberOf.map(p => toPodView(p, user, false)),
    bestPodId: matches.find(m => m.eligible)?.pod.id || null,
  });
});

// --- Administration: ranges and hosted pods ---

function rangeInputFrom(body: any) {
  const c = body?.matchingCriteria || {};
  return {
    name: typeof body?.name === 'string' ? body.name.trim() : body?.name,
    minWeeklyCents: body?.minWeeklyCents,
    maxWeeklyCents: body?.maxWeeklyCents === undefined ? null : body.maxWeeklyCents,
    active: body?.active === undefined ? true : body.active,
    matchingCriteria: {
      purposes: c.purposes === undefined ? [] : c.purposes,
      podDepositTier: c.podDepositTier,
      podSize: c.podSize,
      autoProvision: c.autoProvision === undefined ? false : c.autoProvision,
    },
  };
}
// Thresholds changed: re-place every completed profile.
function reassignSavingsRanges(): void {
  for (const p of financialProfiles) {
    if (!p) continue;
    const range = currentRangeOf(p);
    p.savingsRangeId = range ? range.id : null;
  }
}

app.get('/api/admin/savings-ranges', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  // Counts only: individual financial profiles are never shown, even to administrators.
  const complete = financialProfiles.filter(p => p && p.completionStatus === 'COMPLETE');
  res.json({
    ranges: [...allSavingsRanges()].sort((a, b) => a.minWeeklyCents - b.minWeeklyCents).map(r => {
      const hosted = hostedPodsInRange(r.id);
      return {
        ...r,
        memberCount: complete.filter(p => currentRangeOf(p)?.id === r.id).length,
        hostedPods: hosted.map(p => ({ id: p.id, name: p.name, status: p.status, members: p.members.length, sizeTier: p.sizeTier, depositTier: p.depositTier, savingsPurpose: p.savingsPurpose || null, createdAt: p.createdAt })),
      };
    }),
    profilesCompleted: complete.length,
    profilesWithoutRange: complete.filter(p => !currentRangeOf(p)).length,
    depositTiers: HOSTED_POD_DEPOSIT_TIERS,
    purposes: SAVINGS_PURPOSES,
    podSize: { min: MIN_POD_SIZE, max: MAX_POD_SIZE },
    fees: { payoutFeeRate: FEES.payoutFeeRate, userPodPlatformRate: platformFeeRateFor('USER'), hostedPodPlatformRate: platformFeeRateFor('MUTUALPOOL') },
  });
});

app.post('/api/admin/savings-ranges', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const admin = getCurrentUser(req);
  const input = rangeInputFrom(req.body);
  const problem = savingsRangeProblem(input, allSavingsRanges(), { minPodSize: MIN_POD_SIZE, maxPodSize: MAX_POD_SIZE });
  if (problem) return res.status(400).json({ error: 'INVALID_RANGE', message: problem });
  const nowIso = new Date().toISOString();
  const range: SavingsRange = { id: `range_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, ...input, createdAt: nowIso, updatedAt: nowIso };
  savingsRanges.push(range);
  reassignSavingsRanges();
  addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Administrator', 'SAVINGS_RANGE_UPDATED', `Created savings range "${range.name}".`, { rangeId: range.id, after: range });
  requestFlush();
  res.json({ range });
});

app.put('/api/admin/savings-ranges/:id', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const admin = getCurrentUser(req);
  const range = allSavingsRanges().find(r => r.id === req.params.id);
  if (!range) return res.status(404).json({ error: 'RANGE_NOT_FOUND' });
  const input = rangeInputFrom({ ...range, ...req.body, matchingCriteria: { ...range.matchingCriteria, ...(req.body?.matchingCriteria || {}) } });
  const problem = savingsRangeProblem(input, allSavingsRanges().filter(r => r.id !== range.id), { minPodSize: MIN_POD_SIZE, maxPodSize: MAX_POD_SIZE });
  if (problem) return res.status(400).json({ error: 'INVALID_RANGE', message: problem });
  const before = { ...range, matchingCriteria: { ...range.matchingCriteria } };
  Object.assign(range, input, { updatedAt: new Date().toISOString() });
  reassignSavingsRanges();
  addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Administrator', 'SAVINGS_RANGE_UPDATED', `Updated savings range "${range.name}".`, { rangeId: range.id, before, after: range });
  requestFlush();
  res.json({ range });
});

app.post('/api/admin/hosted-pods', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  if (directPayEnabled()) {
    return res.status(409).json({ error: 'INVITE_ONLY', message: 'MutualPool-hosted (open) pods are off while Direct Pay is invite-only.' });
  }
  const admin = getCurrentUser(req);
  const body = req.body || {};
  const range = allSavingsRanges().find(r => r.id === body.savingsRangeId);
  if (!range || !range.active) return res.status(400).json({ error: 'RANGE_NOT_FOUND', message: 'Choose an active savings range.' });
  const depositTier = body.depositTier === undefined ? range.matchingCriteria.podDepositTier : Number(body.depositTier);
  const sizeTier = body.sizeTier === undefined ? range.matchingCriteria.podSize : Number(body.sizeTier);
  if (!(HOSTED_POD_DEPOSIT_TIERS as readonly number[]).includes(depositTier) || depositTier * 100 > range.minWeeklyCents) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: 'The weekly deposit must be an existing deposit tier and no more than the range minimum.' });
  }
  if (!isValidPodSize(sizeTier)) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: `A pod can have ${MIN_POD_SIZE} to ${MAX_POD_SIZE} members.` });
  }
  if (body.savingsPurpose !== undefined && body.savingsPurpose !== null && !(SAVINGS_PURPOSES as readonly unknown[]).includes(body.savingsPurpose)) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: 'savingsPurpose must come from the savings purpose list.' });
  }
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.length > 120)) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: 'Pod name must be at most 120 characters.' });
  }
  const purpose = (body.savingsPurpose || undefined) as SavingsPurposeId | undefined;
  // Do not open a second pod while an equivalent one still has seats.
  const duplicate = hostedPodsInRange(range.id).find(p => hostedPodHasSeat(p) && p.depositTier === depositTier && (p.savingsPurpose || undefined) === purpose);
  if (duplicate && body.allowDuplicate !== true) {
    return res.status(409).json({ error: 'HOSTED_POD_EXISTS', message: `"${duplicate.name}" is still forming with ${duplicate.sizeTier - duplicate.members.length} seats left. Fill it first, or confirm to open another.`, podId: duplicate.id });
  }
  const pod = createHostedPod(range, { depositTier, sizeTier, savingsPurpose: purpose, name: body.name, actorId: admin?.id || 'admin', actorName: admin?.displayName || 'Administrator' });
  requestFlush();
  res.json({ pod });
});

// ===========================================================================
// CREATOR POOLS (CREATOR_POOLS_SPEC.md)
//
// A creator opens a pool with one permanent link (/c/<handle>). Followers who
// finish every joining step take a seat; pods of 20 are created as they fill
// and start on their own. Pods are ordinary pods (weekly sweeps, defaults,
// chat) tagged with creatorPoolId; the creator earns 3% of each weekly pot.
// Rules live in src/server/creatorPools.ts.
// ===========================================================================
const CREATOR_POOL_REF = (poolId: string) => `pool:${poolId}`;
const creatorSafetyNotice = (creatorName: string) =>
  `Safety notice: MutualPool and ${creatorName} will never ask you to pay outside the app. Deposits only happen inside MutualPool. If anyone asks you to send money another way, report them.`;
// Direct Pay (members pay each other): the pools opened while it is on.
const creatorDirectNotice = (creatorName: string) =>
  `Safety notice: each week, pay only the member shown on this pod's page, to the account shown there. MutualPool and ${creatorName} will never message you asking for money or tell you to pay a different account. If anyone does, report them.`;
const isDirectPool = (pool?: CreatorPool | null): boolean => pool?.paymentRail === 'DIRECT';
const agreementVersionFor = (direct: boolean): string => (direct ? CREATOR_POOL_DIRECT_AGREEMENT_VERSION : CREATOR_POOL_AGREEMENT_VERSION);
const agreementTextFor = (direct: boolean, input: { creatorName: string; depositTier: number }): string =>
  (direct ? creatorPoolDirectAgreementText(input) : creatorPoolAgreementText(input));
const creatorTermsVersion = (): string => (directPayEnabled() ? CREATOR_TERMS_DIRECT_VERSION : CREATOR_TERMS_VERSION);
const CREATOR_JOIN_RATE_PER_MINUTE = Math.max(10, Number(process.env.CREATOR_JOIN_RATE_PER_MINUTE) || 300);
const creatorJoinQueues = new Map<string, JoinQueue>();
const creatorLastAnnouncementAt = new Map<string, number>();
const CREATOR_ANNOUNCEMENT_GAP_MS = 10 * 60 * 1000;

function creatorProfileOf(userId?: string): CreatorProfile | undefined {
  return userId ? creatorProfiles.find(p => p && p.userId === userId) : undefined;
}
function creatorProfileByHandle(handle: string): CreatorProfile | undefined {
  return creatorProfiles.find(p => p && p.handle === handle);
}
function taxFormOf(userId: string): CreatorTaxForm | undefined {
  return creatorTaxForms.find(f => f && f.userId === userId);
}
function userById(id?: string): User | undefined {
  return id ? users.find(u => u && u.id === id) : undefined;
}
function poolPodsOf(pool: CreatorPool): Pod[] {
  return pool.podIds.map(id => pods.find(p => p && p.id === id)).filter((p): p is Pod => Boolean(p));
}
function openPoolOf(creatorId: string): CreatorPool | undefined {
  return creatorPools.find(p => p && p.creatorId === creatorId && p.status === 'OPEN');
}
// The pool followers can join now: enrollment open, and on the payment system in use.
function joinablePoolOf(creatorId: string, now: Date): CreatorPool | undefined {
  const pool = openPoolOf(creatorId);
  return pool && !poolClosedReason(pool, now) && isDirectPool(pool) === directPayEnabled() ? pool : undefined;
}
const podSizeOfPool = (pool: CreatorPool): number => (pool.partnerPool && pool.podSize) || CREATOR_POD_SIZE;
function creatorLink(handle: string): string {
  return `${appUrl()}/c/${handle}`;
}
function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

// --- Commission, holds and withdrawals -------------------------------------

function recordCreatorCommission(userId: string, amountUsd: number): void {
  const profile = creatorProfileOf(userId);
  if (!profile) return;
  profile.earningsUsd = roundCents((profile.earningsUsd || 0) + amountUsd);
  profile.updatedAt = new Date().toISOString();
}

// A member's first payout from a creator pool is held for withdrawal when they
// have no completed pod and no gig earnings arriving by direct deposit.
function needsFirstPayoutHold(user: User, podId: string): boolean {
  if (cleanCompletedPods(user) >= 1) return false;
  if ((user.earningsDeposit?.count || 0) > 0) return false;
  if ((user.payoutHolds || []).length > 0) return false;
  return !pods.some(p => p && p.id !== podId && (p.members || []).some(m => m && m.userId === user.id && m.hasReceivedPayout));
}

function addPayoutHold(user: User, pod: Pod, amountUsd: number): void {
  const now = new Date();
  const releaseAt = addBusinessDays(now, FIRST_PAYOUT_HOLD_BUSINESS_DAYS);
  user.payoutHolds = [...(user.payoutHolds || []), { podId: pod.id, amountUsd: roundCents(amountUsd), releaseAt: releaseAt.toISOString(), createdAt: now.toISOString() }];
  const when = releaseAt.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'short', day: 'numeric' });
  createNotification({
    userId: user.id,
    type: 'PAYOUT_RECEIVED',
    title: 'Your first payout has a short hold',
    message: `Your $${amountUsd.toFixed(2)} payout from "${pod.name}" is in your balance. Because it's your first payout, it can be withdrawn from ${when}.`,
    podId: pod.id,
    podName: pod.name,
    metadata: { releaseAt: releaseAt.toISOString() },
  });
}

function withdrawalHoldUsd(user: User): number {
  const profile = creatorProfileOf(user.id);
  return heldBalanceUsd({
    payoutHolds: user.payoutHolds,
    now: new Date(),
    creatorEarningsUsd: profile?.earningsUsd,
    hasTaxForm: Boolean(taxFormOf(user.id)),
  });
}

function withdrawalHoldMessage(user: User, withdrawableUsd: number): string {
  const parts: string[] = [];
  const now = Date.now();
  const active = (user.payoutHolds || []).filter(h => new Date(h.releaseAt).getTime() > now);
  if (active.length) {
    const last = active.reduce((a, b) => (new Date(a.releaseAt) > new Date(b.releaseAt) ? a : b));
    parts.push(`Your first creator-pool payout can be withdrawn from ${new Date(last.releaseAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })}.`);
  }
  const profile = creatorProfileOf(user.id);
  if (profile && (profile.earningsUsd || 0) > 0 && !taxFormOf(user.id)) {
    parts.push('Add your tax details (W-9) in your Creator dashboard to withdraw your creator earnings.');
  }
  parts.push(`You can withdraw up to $${withdrawableUsd.toFixed(2)} now.`);
  return parts.join(' ');
}

// Creator-pool members and creators withdraw only to the bank account they
// authorized for debits, not to a bank changed in the last few days, and only
// when the account holder name matches their verified name (or an admin
// confirmed it). Returns the response body for a refused withdrawal, or null.
const bankReviewRequested = new Set<string>();
function involvedInCreatorPools(user: User): boolean {
  return Boolean(creatorProfileOf(user.id)) || pods.some(p => p && p.creatorPoolId && (p.members || []).some(m => m && m.userId === user.id));
}
function creatorPoolWithdrawalBankProblem(user: User): Record<string, unknown> | null {
  if (!involvedInCreatorPools(user)) return null;
  const problem = withdrawalBankProblem({
    mandate: user.debitMandate ? { last4: user.debitMandate.last4, routingNumber: user.debitMandate.routingNumber, accountHolderName: user.debitMandate.accountHolderName } : undefined,
    bank: user.custody ? { last4: user.custody.counterpartyLast4, routingNumber: user.custody.counterpartyRoutingNumber, changedAt: user.custody.counterpartyChangedAt } : undefined,
    legalName: user.legalName,
    nameReviewedFor: user.bankNameReviewedFor,
    now: new Date(),
  });
  if (!problem) return null;
  if (problem.code === 'BANK_MISMATCH') {
    return { error: 'WITHDRAWAL_DESTINATION_MISMATCH', message: `Withdrawals go only to the bank account you authorized for debits${problem.mandateLast4 ? ` (ending ${problem.mandateLast4})` : ''}. Link that same account to withdraw.` };
  }
  if (problem.code === 'BANK_RECENTLY_CHANGED') {
    const when = new Date(problem.availableAt).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return { error: 'BANK_RECENTLY_CHANGED', availableAt: problem.availableAt, message: `You changed your withdrawal bank recently. For your security, withdrawals to it open ${when} ET.` };
  }
  const key = `${user.id}|${bankAccountKey(user.debitMandate?.routingNumber, user.debitMandate?.last4)}`;
  if (!bankReviewRequested.has(key)) {
    bankReviewRequested.add(key);
    notifyAdmins({ type: 'STATUS_CHANGE', title: '🏦 Bank owner name needs review', message: `${user.displayName}'s bank account holder name ("${problem.holderName}") doesn't match their verified name ("${problem.legalName}"). Review it in Admin Ops → Creators → Bank name checks.`, metadata: { userId: user.id } });
  }
  return { error: 'WITHDRAWAL_REVIEW_REQUIRED', message: "The name on your bank account doesn't match your verified name, so we're checking it before your first withdrawal. This usually takes one business day. Contact support if your name changed." };
}

// --- Pods of a pool ----------------------------------------------------------

function createPoolPod(pool: CreatorPool, now: Date): Pod {
  const existing = poolPodsOf(pool);
  const seq = (existing.length ? Math.max(...existing.map(p => p.poolSequence || 0)) : 0) + 1;
  const nowIso = now.toISOString();
  const size = podSizeOfPool(pool);
  const id = `pod_${pool.partnerPool ? 'pp' : 'cp'}_${pool.id.slice(-6)}_${seq}_${crypto.randomBytes(3).toString('hex')}`;
  const pod: Pod = {
    id,
    name: `${pool.name} · Pod ${seq}`,
    description: pool.description || `${pool.creatorName}'s savings pool`,
    category: pool.partnerPool ? 'Partner Pool' : 'Creator Pool',
    podType: 'TRUSTED_CIRCLE',
    activationPolicy: 'WHEN_FULL',
    inviteWindowDays: 0,
    autoOpenOnExpire: false,
    inviteCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
    invitedContacts: [],
    sizeTier: size,
    depositTier: pool.depositTier,
    status: 'FORMING',
    currentCycleWeek: 1,
    totalCycles: size,
    agreementVersion: pool.partnerPool ? PARTNER_AGREEMENT_VERSION : agreementVersionFor(isDirectPool(pool)),
    // Direct Pay: members pay each other, with the safety net, like every live pod.
    ...(isDirectPool(pool) ? { paymentRail: 'DIRECT' as const, directPayFeeModel: 'SAFETY_NET' as const } : {}),
    holdingFinAccountId: `fa_pod_holding_${Date.now()}`,
    createdBy: CREATOR_POOL_REF(pool.id),
    creatorName: pool.creatorName,
    createdAt: nowIso,
    members: [],
    memberCount: 0,
    weeklyPoolTarget: size * pool.depositTier,
    currentWeeklyCollected: 0,
    welcomeMatchGranted: false,
    welcomeMatchAmountUsd: 0,
    contingencyBufferUsd: 0,
    contingencyBufferInitialUsd: 0,
    feeBufferContributedUsd: 0,
    feeBufferRefundedUsd: 0,
    stewardshipMode: 'CREATOR_MANAGED',
    managedBy: 'CREATOR',
    creatorLastInRotation: false,
    systemEscrowActive: false,
    systemEscrowDrawnUsd: 0,
    creatorHostRewardRate: pool.partnerPool ? 0 : FEES.hostRewardRate,
    ...(pool.partnerPool ? { partnerPool: true, startsBy: pool.enrollmentEndsAt } : {}),
    creatorPoolId: pool.id,
    creatorId: pool.creatorId,
    poolSequence: seq,
    heldSlots: [],
    lastJoinAt: nowIso,
  };
  pods.unshift(pod);
  pool.podIds.push(id);
  pool.updatedAt = nowIso;
  try {
    postPodMessage(pod, { senderId: 'system', senderName: 'MutualPool', content: isDirectPool(pool) ? creatorDirectNotice(pool.creatorName) : creatorSafetyNotice(pool.creatorName), type: 'SYSTEM', metadata: { pinned: true, kind: 'creator_safety_notice' } });
  } catch (err) {
    console.warn('[Creator pools] safety notice not posted:', err);
  }
  return pod;
}

type SeatFailure = { ok: false; error: 'INSUFFICIENT_FUNDS' | 'NO_HELD_SLOT'; totalUsd: number };
type SeatResult =
  | { ok: true; pod: Pod; member: PodMembership; kind: 'HELD' | 'FORMING' | 'NEW_POD' }
  | SeatFailure;

// Take a seat: charge the deposit for the pod's current week plus the 5%
// buffer contribution, add the member with their signed agreement, and start
// the pod if this seat filled it. Synchronous from check to seat, so two
// followers can never take the same seat.
function seatMember(pool: CreatorPool, user: User, opts: {
  signatureName: string;
  evidence?: DebitAuthorizationEvidence;
  asCreator?: boolean;
  countSeat?: boolean;
  heldOnly?: boolean;
  now?: Date;
}): SeatResult {
  const now = opts.now || new Date();
  const nowIso = now.toISOString();
  const deposit = pool.depositTier;
  const fee = roundCents(deposit * FEES.depositFeeRate);
  const total = roundCents(deposit + fee);
  if ((Number(user.treasury?.balanceUsd) || 0) < total) return { ok: false, error: 'INSUFFICIENT_FUNDS', totalUsd: total };

  const choice = chooseSeat(poolPodsOf(pool), user.id);
  if (opts.heldOnly && choice.kind !== 'HELD') return { ok: false, error: 'NO_HELD_SLOT', totalUsd: total };
  let pod: Pod;
  let rotationIndex: number;
  if (choice.kind === 'HELD') {
    pod = choice.pod;
    rotationIndex = choice.slot.rotationIndex;
    pod.heldSlots = (pod.heldSlots || []).filter(s => s.rotationIndex !== rotationIndex);
  } else if (choice.kind === 'FORMING') {
    pod = choice.pod;
    rotationIndex = pod.members.length;
  } else {
    pod = createPoolPod(pool, now);
    rotationIndex = 0;
  }
  const week = pod.status === 'ACTIVE' ? (pod.currentCycleWeek || 1) : 1;

  if (!debitLedger(user, total)) return { ok: false, error: 'INSUFFICIENT_FUNDS', totalUsd: total };
  mv(MEMBER(user.id), POD(pod.id), deposit, 'DEPOSIT', `Week ${week} deposit (took a seat in a creator pool)`, { podId: pod.id, userId: user.id, cycleWeek: week });
  contributeFeeToBuffer(pod, user.id, fee, week);

  const displayName = user.displayName && user.displayName !== 'Verified Member' ? user.displayName : (user.email ? user.email.split('@')[0] : 'Member');
  const member: PodMembership = {
    id: `pm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    podId: pod.id,
    userId: user.id,
    displayName,
    email: user.email,
    avatarUrl: user.avatarUrl || '',
    platform: user.platform || 'DoorDash',
    rotationIndex,
    hasReceivedPayout: false,
    delinquencyStatus: 'CLEAN',
    joinedAt: nowIso,
    agreementSignedAt: nowIso,
    agreementSignatureName: opts.signatureName,
    authorization: opts.evidence,
  };
  pod.members.push(member);
  pod.memberCount = pod.members.length;
  pod.lastJoinAt = nowIso;
  if (pod.status === 'ACTIVE') pod.weeklyPoolTarget = pod.members.length * pod.depositTier;
  deposits.unshift({
    id: newLedgerId('dep_seat'),
    membershipId: member.id,
    podId: pod.id,
    cycleId: `cyc_w${week}`,
    userId: user.id,
    userName: displayName,
    amount: deposit,
    stripePaymentId: newLedgerId('ledger_creator_seat'),
    status: 'COMPLETE',
    createdAt: nowIso,
  });
  pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + deposit);
  if (!opts.asCreator && opts.countSeat !== false) pool.seatedCount += 1;
  pool.updatedAt = nowIso;

  addAuditLog(pod.id, user.id, displayName, 'CREATOR_SEAT_TAKEN',
    `${displayName} took ${choice.kind === 'HELD' ? `the open slot #${rotationIndex + 1}` : 'a seat'} in "${pod.name}" and deposited $${deposit.toFixed(2)} for week ${week} ($${fee.toFixed(2)} to the buffer). Agreement ${CREATOR_POOL_AGREEMENT_VERSION} signed as "${opts.signatureName}".`,
    { poolId: pool.id, kind: choice.kind, rotationIndex, deposit, fee, cycleWeek: week, agreementTextSha256: opts.evidence?.agreementTextSha256 });

  if (choice.kind === 'HELD') {
    createNotification({
      userId: user.id, type: 'POD_JOINED', title: `You're in "${pod.name}"`,
      message: `You took an open slot in a pod that's already running. Your payout is in week ${rotationIndex + 1}. Deposits of $${deposit.toFixed(2)} are taken every Thursday until the pod ends in week ${pod.totalCycles}.`,
      podId: pod.id, podName: pod.name,
    });
    notifyPodMembers(pod, {
      type: 'STATUS_CHANGE', title: '👋 The open slot was filled',
      message: `${displayName} joined "${pod.name}" and took open slot #${rotationIndex + 1}.`,
      excludeUserId: user.id,
    });
  } else if (!opts.asCreator) {
    createNotification({
      userId: user.id, type: 'POD_JOINED', title: `You're in "${pod.name}"`,
      message: `${pod.members.length} of ${CREATOR_POD_SIZE} seats are taken. The pod starts as soon as it's full, and your payout week is drawn then.`,
      podId: pod.id, podName: pod.name,
    });
  }

  if (pod.status === 'FORMING' && pod.members.length >= CREATOR_POD_SIZE) startCreatorPod(pod, now);
  if (!opts.asCreator && pool.status === 'OPEN' && pool.seatedCount >= pool.followerCap) closeCreatorPool(pool, 'FOLLOWER_CAP', now);
  savePodsToDisk();
  saveUsersToDisk();
  requestFlush();
  return { ok: true, pod, member, kind: choice.kind };
}

// --- Direct Pay: seats are free, and the live pod rules run the pod -----------

// Why a member can't hold a seat in a pod that is starting, or null. The same
// things are checked when they join.
function directSeatProblem(user: User | undefined): { status: number; error: string; message: string } | null {
  if (!user) return { status: 404, error: 'USER_NOT_FOUND', message: 'Your account could not be found.' };
  if (user.kycStatus !== 'VERIFIED') return { status: 403, error: 'KYC_REQUIRED', message: 'Verify your identity before taking a seat.' };
  if (user.isHardshipInactive) return { status: 403, error: 'HARDSHIP_HOLD', message: 'Your account is on hold until your hardship balance is repaid.' };
  if (user.riskHold) return { status: 403, error: 'RISK_HOLD', message: 'Your account is on hold. Contact support.' };
  if (restrictionFor(user)) return { status: 403, error: 'ACCOUNT_RESTRICTED', message: 'Your account is restricted until what you owe is paid.' };
  if (feesRestricted(user)) return { status: 403, error: 'FEES_OVERDUE', message: 'Pay your overdue MutualPool fees first, in "How you pay and get paid".' };
  if (!(user.payoutMethods || []).length) return { status: 400, error: 'PAYOUT_METHOD_REQUIRED', message: 'Add how you get paid (Cash App, Venmo, PayPal or Zelle) in "How you pay and get paid" first.' };
  if (!hasFeeBilling(user)) return { status: 400, error: 'FEE_METHOD_REQUIRED', message: 'Add a card or bank for MutualPool fees in "How you pay and get paid" first. Nothing is charged until your pod is running.' };
  return null;
}

// The open seat (a member removed before their payout) this follower could take
// in one of the pool's running pods, oldest first.
function openCreatorSeat(pool: CreatorPool, userId: string): { pod: Pod; vacancyId: string } | null {
  const seats = poolPodsOf(pool)
    .filter(p => p.status === 'ACTIVE' && isDirectPod(p)
      && !p.members.some(m => m && m.userId === userId)
      && !(p.directPayVacancies || []).some(v => v.removedUserId === userId))
    .map(p => ({ pod: p, seat: openSeat(p) }))
    .filter((x): x is { pod: Pod; seat: NonNullable<ReturnType<typeof openSeat>> } => Boolean(x.seat))
    .sort((a, b) => a.seat.removedAt.localeCompare(b.seat.removedAt));
  return seats.length ? { pod: seats[0].pod, vacancyId: seats[0].seat.id } : null;
}

// Take a seat for free. With `openSeatIn`, the open seat of that running pod
// (catch-up payments first); otherwise the pod that is filling, or a new one,
// which starts when this seat fills it. Synchronous, so a seat is taken once.
// Partner pods don't start here: they start together when sign-up closes.
function seatDirectMember(pool: CreatorPool, user: User, opts: {
  signatureName: string;
  evidence: DebitAuthorizationEvidence;
  asCreator?: boolean;
  openSeatIn?: Pod;
  now: Date;
}): { pod: Pod; member: PodMembership; kind: 'HELD' | 'FORMING' | 'NEW_POD' } {
  const { now } = opts;
  const nowIso = now.toISOString();
  let pod: Pod;
  let member: PodMembership;
  let kind: 'HELD' | 'FORMING' | 'NEW_POD';
  if (opts.openSeatIn) {
    pod = opts.openSeatIn;
    kind = 'HELD';
    member = fillSeat(pod, user, opts.signatureName, now).member;
    member.authorization = opts.evidence;
  } else {
    const choice = chooseSeat(poolPodsOf(pool), user.id, podSizeOfPool(pool));
    kind = choice.kind === 'FORMING' ? 'FORMING' : 'NEW_POD';
    pod = choice.kind === 'FORMING' ? choice.pod : createPoolPod(pool, now);
    member = {
      id: `pm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      podId: pod.id,
      userId: user.id,
      displayName: user.displayName && user.displayName !== 'Verified Member' ? user.displayName : (user.email ? user.email.split('@')[0] : 'Member'),
      email: user.email,
      avatarUrl: user.avatarUrl || '',
      platform: user.platform || 'DoorDash',
      rotationIndex: pod.members.length,
      hasReceivedPayout: false,
      delinquencyStatus: 'CLEAN',
      joinedAt: nowIso,
      agreementSignedAt: nowIso,
      agreementSignatureName: opts.signatureName,
      authorization: opts.evidence,
    };
    pod.members.push(member);
    pod.memberCount = pod.members.length;
    if (!opts.asCreator) {
      createNotification({
        userId: user.id, type: 'POD_JOINED', title: `You're in "${pod.name}"`,
        message: pool.partnerPool
          ? `Your seat is saved. ${pool.creatorName}'s pods start together when sign-up closes, by ${etDateTime(pool.enrollmentEndsAt)}. We'll tell you your pod and payout week then. Nothing to pay until it starts.`
          : `${pod.members.length} of ${CREATOR_POD_SIZE} seats are taken. The pod starts as soon as it's full, and your payout week is drawn then. Nothing to pay until it starts.`,
        podId: pod.id, podName: pod.name,
      });
    }
  }
  pod.lastJoinAt = nowIso;
  if (!opts.asCreator) pool.seatedCount += 1;
  pool.updatedAt = nowIso;
  addAuditLog(pod.id, user.id, member.displayName, 'CREATOR_SEAT_TAKEN',
    `${member.displayName} took ${kind === 'HELD' ? 'an open seat' : 'a seat'} in "${pod.name}" (Direct Pay, nothing charged). Agreement ${opts.evidence.agreementVersion} signed as "${opts.signatureName}".`,
    { poolId: pool.id, kind, rotationIndex: member.rotationIndex, agreementTextSha256: opts.evidence.agreementTextSha256 });
  if (!pool.partnerPool && pod.status === 'FORMING' && pod.members.length >= CREATOR_POD_SIZE) startCreatorPod(pod, now, true);
  if (!opts.asCreator && pool.status === 'OPEN' && pool.seatedCount >= pool.followerCap) closeCreatorPool(pool, 'FOLLOWER_CAP', now);
  savePodsToDisk();
  requestFlush();
  return { pod, member, kind };
}

// A pod is about to start: members who can no longer pay or be paid lose their
// seat, so the others aren't held up or left short.
function releaseUnreadySeats(pod: Pod): void {
  for (const m of [...pod.members]) {
    const problem = directSeatProblem(userById(m.userId));
    if (!problem) continue;
    returnCreatorSeat(pod, m, `not ready when the pod was starting: ${problem.error}`);
    createNotification({ userId: m.userId, type: 'STATUS_CHANGE', title: 'Your seat was released', message: `"${pod.name}" was ready to start, but your account wasn't: ${problem.message} ${pod.partnerPool ? `You owe nothing. You can join ${pod.creatorName}'s next group when it opens.` : `You can take a new seat through ${pod.creatorName}'s link while enrollment is open.`}`, podName: pod.name });
  }
}

// Give back a seat in a pod that never started: deposit and buffer
// contribution return to the member's balance.
function refundFormingSeat(pod: Pod, member: PodMembership, reason: string): void {
  if (isDirectPod(pod) && pod.creatorPoolId) {
    pod.members = pod.members.filter(m => m && m.userId !== member.userId);
    pod.memberCount = pod.members.length;
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Creator Pools', 'CREATOR_SEAT_RELEASED', `${member.displayName}'s seat in "${pod.name}" was released (${reason}). Nothing had been charged.`, { userId: member.userId, reason });
    return;
  }
  const user = userById(member.userId);
  const seatDeposits = deposits.filter(d => d && d.podId === pod.id && d.userId === member.userId && d.status === 'COMPLETE');
  const depositTotal = roundCents(seatDeposits.reduce((s, d) => s + (Number(d.amount) || 0), 0));
  const fee = roundCents(Math.min(depositTotal * FEES.depositFeeRate, Number(pod.contingencyBufferUsd) || 0));
  for (const d of seatDeposits) d.status = 'REFUNDED';
  pod.currentWeeklyCollected = roundCents(Math.max(0, (pod.currentWeeklyCollected || 0) - depositTotal));
  pod.contingencyBufferUsd = roundCents(Math.max(0, (pod.contingencyBufferUsd || 0) - fee));
  pod.feeBufferContributedUsd = roundCents(Math.max(0, (pod.feeBufferContributedUsd || 0) - fee));
  if (user && depositTotal + fee > 0) {
    creditLedger(user, roundCents(depositTotal + fee));
    if (depositTotal > 0) mv(POD(pod.id), MEMBER(user.id), depositTotal, 'ADJUSTMENT', 'Seat returned: deposit refunded (pod did not start)', { podId: pod.id, userId: user.id });
    if (fee > 0) mv(POD(pod.id), MEMBER(user.id), fee, 'BUFFER_REFUND', 'Seat returned: buffer contribution refunded', { podId: pod.id, userId: user.id });
  }
  pod.members = pod.members.filter(m => m && m.userId !== member.userId);
  pod.memberCount = pod.members.length;
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Creator Pools', 'CREATOR_SEAT_RELEASED',
    `${member.displayName}'s seat in "${pod.name}" was returned (${reason}); $${roundCents(depositTotal + fee).toFixed(2)} refunded to their balance.`,
    { userId: member.userId, depositTotal, fee, reason });
}

// A member leaves (or is removed from) a creator pod before it starts: their
// deposit comes back and the seat opens for the next follower.
function returnCreatorSeat(pod: Pod, member: PodMembership, reason: string): void {
  refundFormingSeat(pod, member, reason);
  const pool = creatorPools.find(p => p && p.id === pod.creatorPoolId);
  if (pool && member.userId !== pool.creatorId) pool.seatedCount = Math.max(0, pool.seatedCount - 1);
  if (pool) pool.updatedAt = new Date().toISOString();
}

function creatorRemovalText(outcome: 'HELD' | 'PAID' | 'COLLAPSED' | 'RETURNED'): string {
  return outcome === 'HELD' ? 'Their slot is held for the next follower who joins.'
    : outcome === 'PAID' ? "They had already been paid, so the slot stays empty and the pod's buffer covers it each week."
      : outcome === 'RETURNED' ? 'The pod had not started, so their deposit was refunded and the seat reopened.'
        : 'Their payout week was too close to refill, so the slot was removed and everyone after it moves up a week.';
}

// The pod is full (or enrollment ended): draw the payout order and start.
function startCreatorPod(pod: Pod, now: Date, onlyIfFull = false): boolean {
  if (pod.status !== 'FORMING' || pod.members.length < 2) return false;
  const direct = isDirectPod(pod);
  if (direct) {
    releaseUnreadySeats(pod);
    if (pod.members.length < (onlyIfFull ? CREATOR_POD_SIZE : 2)) return false;
  }
  const nowIso = now.toISOString();
  const rankOf = (userId: string): number => {
    const u = userById(userId);
    if (!u) return 0;
    return creatorTrustRank({
      cleanCompletedPods: cleanCompletedPods(u),
      accountAgeDays: calculateAccountAgeDays(u.createdAt, u.accountAgeDays),
      hasDebitMandate: hasActiveDebitMandate(u),
      // Direct Pay: gig earnings don't arrive at MutualPool, so they don't rank members.
      hasEarningsDeposit: !direct && (u.earningsDeposit?.count || 0) > 0,
    }, EARLY_SLOT_TENURE_DAYS);
  };
  const creatorMember = pod.members.find(m => m && m.userId === pod.creatorId);
  const followers = pod.members.filter(m => m && m.userId !== pod.creatorId);
  const ranks = new Map(followers.map(m => [m.userId, rankOf(m.userId)]));
  const potUsd = pod.members.length * pod.depositTier;
  const plan = planRotation(
    followers.map(m => ({ userId: m.userId, trust: ranks.get(m.userId) || 0 })),
    { totalMembers: pod.members.length, potUsd, randomInt: n => crypto.randomInt(n), requireSeasonedEarly: false },
  );
  if ('error' in plan) return false;
  const byId = new Map(followers.map(m => [m.userId, m]));
  const ordered: PodMembership[] = plan.order.map((userId, idx) => {
    const m = byId.get(userId)!;
    m.rotationIndex = idx;
    m.trustAtLock = creatorTrustLabel(ranks.get(userId) || 0);
    return m;
  });
  if (creatorMember) {
    creatorMember.rotationIndex = ordered.length;
    creatorMember.trustAtLock = creatorTrustLabel(rankOf(creatorMember.userId));
    ordered.push(creatorMember);
  }
  pod.members = ordered;
  pod.memberCount = ordered.length;
  pod.earlySlotCount = plan.earlyCount;
  pod.potAtLockUsd = potUsd;
  pod.status = 'ACTIVE';
  pod.cycleStartDate = nowIso;
  pod.activatedAt = nowIso;
  pod.totalCycles = ordered.length;
  pod.weeklyPoolTarget = potUsd;
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Creator Pools', 'CREATOR_POD_STARTED',
    `"${pod.name}" started with ${ordered.length} members ($${potUsd.toLocaleString()} weekly pot). Payout order drawn at random within trust levels (completed pod, ${direct ? '' : 'direct deposit, '}90+ days, new).`,
    { members: ordered.length, potUsd, order: ordered.map(m => ({ userId: m.userId, slot: m.rotationIndex + 1, trust: m.trustAtLock })) });
  for (const m of ordered) {
    createNotification({
      userId: m.userId, type: 'STATUS_CHANGE', title: '🚀 Your pod has started',
      message: `"${pod.name}" has started with ${ordered.length} members. Your payout is in week ${m.rotationIndex + 1} of ${ordered.length}. ${direct ? `Every other week, send $${pod.depositTier.toFixed(2)} to that week's recipient by the end of Thursday, from the pod page.` : `Deposits of $${pod.depositTier.toFixed(2)} are taken every Thursday.`} Want to be paid sooner? Request a swap with another member.`,
      podId: pod.id, podName: pod.name, metadata: { slot: m.rotationIndex + 1 },
    });
  }
  const creator = userById(pod.creatorId);
  if (creator && !creatorMember) {
    createNotification({ userId: creator.id, type: 'STATUS_CHANGE', title: `Pod ${pod.poolSequence} has started`, message: `"${pod.name}" started with ${ordered.length} members. ${direct ? 'You earn 3% of the payments its members receive, paid monthly.' : 'You earn 3% of its pot every week.'}`, podId: pod.id, podName: pod.name });
  }
  // Direct Pay: week 1 opens now (due the end of the first Thursday at least 4 days away).
  if (direct) openDirectPayWeek(pod, now);
  savePodsToDisk();
  return true;
}

// A forming pod that stopped filling (or whose pool closed): its followers move
// into open slots of running pods first; the rest start together if there are
// at least two, otherwise the seat is returned.
function resolveStalledPod(pod: Pod, pool: CreatorPool, now: Date): void {
  if (pod.status !== 'FORMING') return;
  if (isDirectPod(pod)) {
    // Nobody is moved into a running pod's open seat: it comes with catch-up
    // payments they haven't agreed to.
    if (startCreatorPod(pod, now)) return;
    for (const m of [...pod.members]) {
      returnCreatorSeat(pod, m, 'the pod did not fill');
      createNotification({ userId: m.userId, type: 'STATUS_CHANGE', title: 'Your seat was released', message: `"${pod.name}" didn't get enough members to start, so your seat was released. You owe nothing.${pool.status === 'OPEN' ? ` You can take a new seat through ${pool.creatorName}'s link.` : ''}`, podName: pod.name });
    }
    pods = pods.filter(p => p && p.id !== pod.id);
    pool.podIds = pool.podIds.filter(id => id !== pod.id);
    pool.updatedAt = now.toISOString();
    return;
  }
  const followers = pod.members.filter(m => m && m.userId !== pod.creatorId)
    .sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());
  for (const m of followers) {
    const hasHeld = poolPodsOf(pool).some(p => p.id !== pod.id && p.status === 'ACTIVE' && (p.heldSlots || []).length > 0 && !p.members.some(x => x && x.userId === m.userId));
    if (!hasHeld) break;
    const user = userById(m.userId);
    if (!user) continue;
    refundFormingSeat(pod, m, 'moved to an open slot in a running pod');
    const seated = seatMember(pool, user, { signatureName: m.agreementSignatureName || user.displayName, evidence: m.authorization, countSeat: false, heldOnly: true, now });
    if (!seated.ok) {
      createNotification({ userId: user.id, type: 'STATUS_CHANGE', title: 'Your seat was returned', message: `"${pod.name}" didn't fill, and we couldn't move you to another pod (${(seated as SeatFailure).error === 'INSUFFICIENT_FUNDS' ? 'your balance was too low' : 'no open slot'}). Your deposit is back in your balance.`, podId: pod.id, podName: pod.name });
    }
  }
  if (pod.status !== 'FORMING') return;
  if (pod.members.length >= 2) {
    startCreatorPod(pod, now);
    return;
  }
  for (const m of [...pod.members]) {
    refundFormingSeat(pod, m, 'the pod did not fill');
    createNotification({ userId: m.userId, type: 'STATUS_CHANGE', title: 'Your seat was returned', message: `"${pod.name}" didn't get enough members to start, so your seat was returned and your deposit is back in your balance.`, podName: pod.name });
  }
  pods = pods.filter(p => p && p.id !== pod.id);
  pool.podIds = pool.podIds.filter(id => id !== pod.id);
  pool.updatedAt = now.toISOString();
}

// Partner Pools: sign-up has closed. Release members who can no longer pay or be
// paid, split everyone evenly over as few pods as possible, and start them all.
function startPartnerPods(pool: CreatorPool, now: Date): void {
  const forming = poolPodsOf(pool).filter(p => p.status === 'FORMING').sort((a, b) => (a.poolSequence || 0) - (b.poolSequence || 0));
  if (!forming.length) return;
  const suspended = pool.status === 'SUSPENDED';
  if (!suspended) forming.forEach(releaseUnreadySeats);
  const members = forming.flatMap(p => p.members);
  const sizes = suspended ? [] : evenSplit(members.length, podSizeOfPool(pool));
  if (!sizes.length) {
    for (const pod of forming) {
      for (const m of [...pod.members]) {
        returnCreatorSeat(pod, m, suspended ? 'the organization was suspended' : 'not enough people joined');
        createNotification({ userId: m.userId, type: 'STATUS_CHANGE', title: 'Your seat was released', message: `${suspended ? `${pool.creatorName}'s savings group was stopped` : `Not enough people joined ${pool.creatorName}'s savings group`}, so your seat was released. You owe nothing.`, podName: pod.name });
      }
    }
  }
  let next = 0;
  const starting = forming.slice(0, sizes.length);
  starting.forEach((pod, i) => {
    const mine = members.slice(next, next + sizes[i]);
    next += sizes[i];
    mine.forEach((m, idx) => { m.podId = pod.id; m.rotationIndex = idx; });
    pod.members = mine;
    pod.memberCount = mine.length;
    pod.sizeTier = mine.length;
  });
  const dropped = new Set(forming.slice(sizes.length).map(p => p.id));
  if (dropped.size) {
    pods = pods.filter(p => p && !dropped.has(p.id));
    pool.podIds = pool.podIds.filter(id => !dropped.has(id));
  }
  pool.updatedAt = now.toISOString();
  if (sizes.length) {
    addAuditLog(undefined, 'SYSTEM', 'MutualPool Partner Pools', 'CREATOR_POOL_CLOSED', `"${pool.name}": ${members.length} people split into ${sizes.length} pod${sizes.length === 1 ? '' : 's'} (${sizes.join(', ')}).`, { poolId: pool.id, sizes });
  }
  for (const pod of starting) startCreatorPod(pod, now);
  savePodsToDisk();
  requestFlush();
}

function closePartnerPool(pool: CreatorPool, reason: CreatorPoolCloseReason, now: Date): void {
  pool.status = reason === 'PARTNER_SUSPENDED' ? 'SUSPENDED' : 'CLOSED';
  pool.closedAt = now.toISOString();
  pool.closedReason = reason;
  pool.updatedAt = pool.closedAt;
  startPartnerPods(pool, now);
  const running = poolPodsOf(pool).filter(p => p.status === 'ACTIVE');
  const why = reason === 'FOLLOWER_CAP' ? `it reached ${pool.followerCap} people` : reason === 'ENROLLMENT_PERIOD_ENDED' ? 'its sign-up period ended' : reason === 'PARTNER_SUSPENDED' ? 'the partner was suspended' : 'an administrator closed it';
  addAuditLog(undefined, pool.creatorId, pool.creatorName, 'CREATOR_POOL_CLOSED', `Sign-up for "${pool.name}" closed: ${why}.`, { poolId: pool.id, reason, seatedCount: pool.seatedCount });
  notifyAdmins({ type: 'STATUS_CHANGE', title: `Partner sign-up closed: ${pool.creatorName}`, message: `"${pool.name}" closed because ${why}. ${running.length ? `${running.length} pod${running.length === 1 ? '' : 's'} started with ${running.map(p => p.members.length).join(', ')} members.` : 'No pod started.'}`, metadata: { poolId: pool.id } });
  maybeCompletePool(pool, now);
}

function closeCreatorPool(pool: CreatorPool, reason: CreatorPoolCloseReason, now: Date): void {
  if (pool.status !== 'OPEN') return;
  if (pool.partnerPool) return closePartnerPool(pool, reason, now);
  pool.status = reason === 'CREATOR_SUSPENDED' ? 'SUSPENDED' : 'CLOSED';
  pool.closedAt = now.toISOString();
  pool.closedReason = reason;
  pool.updatedAt = pool.closedAt;
  const why = reason === 'CREATOR' ? 'you closed enrollment'
    : reason === 'ENROLLMENT_PERIOD_ENDED' ? `its ${Math.round(CREATOR_ENROLLMENT_DAYS / 7)}-week enrollment period ended`
      : reason === 'FOLLOWER_CAP' ? `it reached ${pool.followerCap.toLocaleString()} followers`
        : 'your creator account was suspended';
  addAuditLog(undefined, pool.creatorId, pool.creatorName, 'CREATOR_POOL_CLOSED', `Enrollment in "${pool.name}" closed: ${why}.`, { poolId: pool.id, reason, seatedCount: pool.seatedCount });
  createNotification({
    userId: pool.creatorId, type: 'STATUS_CHANGE', title: 'Enrollment closed',
    message: `Enrollment in "${pool.name}" closed because ${why}. Its pods keep running until they complete${reason === 'CREATOR_SUSPENDED' ? '' : ', and you can open your next pool now'}.`,
    metadata: { poolId: pool.id },
  });
  for (const pod of poolPodsOf(pool)) {
    if (pod.status === 'FORMING') resolveStalledPod(pod, pool, now);
  }
  maybeCompletePool(pool, now);
}

function maybeCompletePool(pool: CreatorPool, now = new Date()): boolean {
  if (pool.status === 'OPEN' || pool.status === 'COMPLETED') return false;
  const poolPods = poolPodsOf(pool);
  if (poolPods.some(p => p.status !== 'COMPLETED')) return false;
  pool.status = 'COMPLETED';
  pool.completedAt = now.toISOString();
  pool.updatedAt = pool.completedAt;
  addAuditLog(undefined, pool.creatorId, pool.creatorName, 'CREATOR_POOL_COMPLETED', `Every pod in "${pool.name}" has completed (${poolPods.length} pod${poolPods.length === 1 ? '' : 's'}).`, { poolId: pool.id });
  if (!pool.partnerPool) createNotification({ userId: pool.creatorId, type: 'POD_COMPLETED', title: '🎉 Your pool is complete', message: `Every pod in "${pool.name}" has paid out all its members.`, metadata: { poolId: pool.id } });
  return true;
}

function completeCreatorPod(pod: Pod): void {
  const nowIso = new Date().toISOString();
  pod.completedAt = nowIso;
  pod.renewalDecision = 'CLOSED';
  if (pod.pauseVote?.status === 'OPEN') { pod.pauseVote.status = 'RESOLVED'; pod.pauseVote.resolvedAt = nowIso; }
  pod.heldSlots = [];
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool', 'POD_COMPLETED', 'Every member has received a payout.', { memberCount: pod.members.length });
  notifyPodMembers(pod, {
    type: 'POD_COMPLETED',
    title: '🎉 Pod complete',
    message: `Every member of "${pod.name}" has been paid. Members who made every ${isDirectPod(pod) ? 'payment' : 'deposit'} can now be in up to 3 ${pod.partnerPool ? 'group' : 'creator'} pods at a time.`,
    metadata: { completedAt: nowIso },
  });
  if (pod.creatorId && !pod.partnerPool && !pod.members.some(m => m && m.userId === pod.creatorId)) {
    createNotification({ userId: pod.creatorId, type: 'POD_COMPLETED', title: `Pod ${pod.poolSequence} is complete`, message: `Every member of "${pod.name}" has been paid out.`, podId: pod.id, podName: pod.name });
  }
  const pool = creatorPools.find(p => p && p.id === pod.creatorPoolId);
  if (pool) maybeCompletePool(pool);
}

// --- Removed members, held slots and shortfalls ------------------------------

// Returns what happened to the slot. HELD: kept open for the next follower.
// PAID: member had been paid, slot stays empty (buffer covers it each week).
// COLLAPSED: too close to its payout week, slot removed.
function removeCreatorPodMember(pod: Pod, member: PodMembership): 'HELD' | 'PAID' | 'COLLAPSED' | 'RETURNED' {
  if (pod.status === 'FORMING') {
    returnCreatorSeat(pod, member, 'removed before the pod started');
    return 'RETURNED';
  }
  if (member.hasReceivedPayout) {
    removeMemberFromRotation(pod, member.userId);
    return 'PAID';
  }
  if (pod.status === 'ACTIVE' && canHoldSlot(pod.currentCycleWeek || 1, member.rotationIndex)) {
    pod.members = pod.members.filter(m => m && m.userId !== member.userId);
    pod.memberCount = pod.members.length;
    pod.weeklyPoolTarget = pod.members.length * pod.depositTier;
    pod.heldSlots = [...(pod.heldSlots || []), {
      rotationIndex: member.rotationIndex,
      heldSince: new Date().toISOString(),
      vacatedByUserId: member.userId,
      vacatedByName: member.displayName,
    }];
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Creator Pools', 'CREATOR_SLOT_HELD',
      `Slot #${member.rotationIndex + 1} (payout week ${member.rotationIndex + 1}) is held for the next follower who joins.`,
      { rotationIndex: member.rotationIndex, vacatedByUserId: member.userId });
    return 'HELD';
  }
  removeMemberFromRotation(pod, member.userId);
  return 'COLLAPSED';
}

// Held slots whose payout is next week (or past) are removed: everyone after
// them moves up a week. Returns how many were removed.
function releaseDueHeldSlots(pod: Pod, now: Date = new Date()): number {
  const due = (pod.heldSlots || [])
    .filter(slot => heldSlotReleaseDue(pod.currentCycleWeek || 1, slot))
    .sort((a, b) => b.rotationIndex - a.rotationIndex);
  for (const slot of due) {
    collapseSlot(pod, slot.rotationIndex);
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Creator Pools', 'CREATOR_SLOT_REMOVED',
      `Nobody took open slot #${slot.rotationIndex + 1} before its payout week, so it was removed. Everyone after it moves up a week; the pod now ends in week ${pod.totalCycles}.`,
      { rotationIndex: slot.rotationIndex, at: now.toISOString() });
    notifyPodMembers(pod, {
      type: 'STATUS_CHANGE',
      title: 'Open slot removed',
      message: `Nobody took the open slot #${slot.rotationIndex + 1} in "${pod.name}" before its payout week, so it was removed. Everyone after it is paid a week earlier, and the pod now ends in week ${pod.totalCycles}.`,
    });
  }
  if (due.length) {
    pod.weeklyPoolTarget = pod.members.length * pod.depositTier;
    savePodsToDisk();
  }
  return due.length;
}

// A week's pot is short by more than the buffer could cover. Remembered by
// week (members who vote to cover split it), and the pause vote opens.
function noteCreatorShortfall(pod: Pod, cycleWeek: number, amountUsd: number): void {
  if (!(amountUsd > 0)) return;
  const key = String(cycleWeek);
  pod.creatorShortfallUsdByWeek = { ...(pod.creatorShortfallUsdByWeek || {}), [key]: roundCents((pod.creatorShortfallUsdByWeek?.[key] || 0) + amountUsd) };
  if (pod.status !== 'ACTIVE' || pod.coverShareActive || pod.pauseVote?.status === 'OPEN') return;
  const now = new Date();
  const vote = buildPauseVote({ id: newLedgerId('pvote'), pod, defaults: depositDefaults, now });
  pod.pauseVote = vote;
  const closes = etDateTime(vote.closesAt);
  addAuditLog(pod.id, 'SYSTEM', 'MutualPool Default Monitor', 'POD_PAUSE_VOTE_OPENED',
    `Week ${cycleWeek}'s pot is $${amountUsd.toFixed(2)} short: the buffer could not cover the missed deposits. ${vote.eligibleVoterIds.length} member(s) may vote PAUSE or COVER until ${closes}.`,
    { voteId: vote.id, shortfallUsd: amountUsd, cycleWeek, closesAt: vote.closesAt });
  notifyPodMembers(pod, {
    type: 'POD_PAUSE_VOTE',
    title: '🗳️ Your vote is needed',
    message: `This week's pot in "${pod.name}" is $${amountUsd.toFixed(2)} short: the pod's buffer can't cover the missed deposits. Vote to PAUSE the pod while what's owed is collected, or to COVER the gap between you each week. The vote closes ${closes}. If nobody votes, the pod pauses.`,
    metadata: { voteId: vote.id, podId: pod.id },
    email: {
      kind: 'pod_pause_vote',
      subject: `"${pod.name}": your vote is needed`,
      text: `This week's pot in "${pod.name}" is $${amountUsd.toFixed(2)} short because the pod's buffer can't cover the missed deposits.

Vote from the pod page:
• PAUSE: deposits and payouts stop while what's owed is collected.
• COVER: the pod keeps going and the members split the gap each Thursday.

The vote closes ${closes}. If nobody votes, the pod pauses.`,
    },
  });
  notifyAdmins({ type: 'STATUS_CHANGE', title: '🗳️ Creator pod pause vote opened', message: `"${pod.name}" is $${amountUsd.toFixed(2)} short in week ${cycleWeek}; members are voting until ${closes}.`, podId: pod.id, podName: pod.name, metadata: { voteId: vote.id } });
  savePodsToDisk();
}

// Members removed after being paid leave an empty slot for the rest of the
// pod. Each week: money recovered from them first, then the buffer.
function bridgeCreatorPodVacancies(pod: Pod, cycleWeek: number, depositUsd: number, details: string[]): void {
  const seen = new Set<string>();
  let shortfall = 0;
  for (const d of depositDefaults) {
    if (!d || d.podId !== pod.id || !d.memberRemoved || !(Number(d.payoutReceivedUsd) > 0)) continue;
    if (seen.has(d.userId)) continue;
    seen.add(d.userId);
    if (cycleWeek <= d.cycleWeek || d.lastBridgedCycleWeek === cycleWeek) continue;
    d.lastBridgedCycleWeek = cycleWeek;
    const fromReserve = roundCents(Math.min(Number(d.reserveUsd) || 0, depositUsd));
    if (fromReserve > 0) {
      d.reserveUsd = roundCents((d.reserveUsd || 0) - fromReserve);
      mv(PLATFORM('operating'), POD(pod.id), fromReserve, 'RESERVE_BRIDGE', `Week ${cycleWeek} bridged from recovered default funds`, { podId: pod.id, cycleWeek, defaultId: d.id });
    }
    const fromBuffer = roundCents(Math.min(Number(pod.contingencyBufferUsd) || 0, depositUsd - fromReserve));
    if (fromBuffer > 0) pod.contingencyBufferUsd = roundCents((pod.contingencyBufferUsd || 0) - fromBuffer);
    pod.currentWeeklyCollected = roundCents((pod.currentWeeklyCollected || 0) + fromReserve + fromBuffer);
    const gap = roundCents(depositUsd - fromReserve - fromBuffer);
    shortfall = roundCents(shortfall + gap);
    d.updatedAt = new Date().toISOString();
    addAuditLog(pod.id, 'SYSTEM', 'MutualPool Contingency Engine', 'CONTINGENCY_BUFFER_BRIDGED_DEPOSIT',
      `${d.userName}'s empty slot, week ${cycleWeek}: $${fromReserve.toFixed(2)} from money recovered from them and $${fromBuffer.toFixed(2)} from the buffer${gap > 0 ? `; $${gap.toFixed(2)} still short` : ''}. Buffer left: $${(pod.contingencyBufferUsd || 0).toFixed(2)}.`,
      { defaultId: d.id, cycleWeek, fromReserve, fromBuffer, gap });
    details.push(`[${pod.name}] Covered ${d.userName}'s empty slot: $${fromReserve.toFixed(2)} recovered + $${fromBuffer.toFixed(2)} buffer${gap > 0 ? `, $${gap.toFixed(2)} short` : ''}`);
  }
  if (shortfall > 0) noteCreatorShortfall(pod, cycleWeek, shortfall);
}

// Every minute (from runDelinquencyTick). Returns how many changes it made.
function runCreatorPoolTick(now: Date): number {
  let changes = 0;
  for (const pool of [...creatorPools]) {
    if (!pool) continue;
    // Switched off: nothing new starts; pods already running carry on.
    if (pool.partnerPool && !partnerPoolsOn()) {
      if (maybeCompletePool(pool, now)) changes += 1;
      continue;
    }
    if (pool.status === 'OPEN') {
      const reason = poolClosedReason(pool, now);
      if (reason === 'ENROLLMENT_PERIOD_ENDED' || reason === 'FOLLOWER_CAP') {
        closeCreatorPool(pool, reason, now);
        changes += 1;
      }
    }
    // Partner pods don't stall: they start together when sign-up closes (again here if that was interrupted).
    if (pool.partnerPool) {
      if (pool.status !== 'OPEN' && poolPodsOf(pool).some(p => p.status === 'FORMING')) {
        startPartnerPods(pool, now);
        changes += 1;
      }
    } else for (const pod of poolPodsOf(pool)) {
      if (pod.status === 'FORMING' && isStalled(pod, pool, now)) {
        resolveStalledPod(pod, pool, now);
        changes += 1;
      } else if (pod.status === 'ACTIVE' && (pod.heldSlots || []).length) {
        changes += releaseDueHeldSlots(pod, now);
      }
    }
    if (maybeCompletePool(pool, now)) changes += 1;
  }
  for (const u of users) {
    if (!u?.payoutHolds?.length) continue;
    const keep = u.payoutHolds.filter(h => new Date(h.releaseAt).getTime() > now.getTime());
    if (keep.length !== u.payoutHolds.length) {
      u.payoutHolds = keep;
      changes += 1;
    }
  }
  return changes;
}

// --- Creators ------------------------------------------------------------------

function creatorReadinessFor(user: User, profile?: CreatorProfile) {
  return creatorReadiness({
    accounts: profile?.accounts || [],
    kycVerified: user.kycStatus === 'VERIFIED',
    // Direct Pay: the 3% is paid to their Stripe payout account.
    hasDebitMandate: directPayEnabled() ? Boolean(safetyNetPayoutAccount(user)) : hasActiveDebitMandate(user),
    termsAcceptedVersion: profile?.termsAcceptedVersion,
    termsVersion: creatorTermsVersion(),
  });
}

function refreshCreatorApproval(profile: CreatorProfile, user: User): void {
  if (profile.status !== 'PENDING') return;
  if (!isCreatorReady(creatorReadinessFor(user, profile))) return;
  const nowIso = new Date().toISOString();
  profile.status = 'APPROVED';
  profile.approvedAt = nowIso;
  profile.updatedAt = nowIso;
  addAuditLog(undefined, user.id, user.displayName, 'CREATOR_APPROVED', `Approved as a creator (${totalFollowers(profile.accounts).toLocaleString()} followers across ${profile.accounts.map(a => a.platform).join(', ')}).`, { handle: profile.handle });
  createNotification({ userId: user.id, type: 'STATUS_CHANGE', title: "🎉 You're approved as a creator", message: `You can now open your first pool. Your link: ${creatorLink(profile.handle)}` });
}

// Direct Pay: how the last closed week went in each of these pods (this week's
// payments aren't due yet).
function lastWeekPaidByPod(list: Pod[]): Map<string, { expected: number; missed: number }> {
  const weekOf = new Map(list.filter(p => isDirectPod(p) && p.status === 'ACTIVE').map(p => [p.id, (p.currentCycleWeek || 1) - 1]));
  const out = new Map<string, { expected: number; missed: number }>();
  for (const p of directPayCollection.get()) {
    if (p.catchUp || weekOf.get(p.podId) !== p.cycleWeek) continue;
    const row = out.get(p.podId) || { expected: 0, missed: 0 };
    row.expected += 1;
    if (p.late) row.missed += 1;
    out.set(p.podId, row);
  }
  return out;
}
const openSeatsIn = (p: Pod): number => (isDirectPod(p) ? openVacancies(p).length : (p.heldSlots || []).length);

function poolSummary(pool: CreatorPool) {
  const poolPods = poolPodsOf(pool);
  const direct = isDirectPool(pool);
  const lastWeek = lastWeekPaidByPod(poolPods);
  const earned = direct ? hostRewardEarningsByPod(pool.creatorId) : null;
  const count = (s: Pod['status']) => poolPods.filter(p => p.status === s).length;
  let expected = 0;
  let missed = 0;
  for (const row of lastWeek.values()) {
    expected += row.expected;
    missed += row.missed;
  }
  for (const p of poolPods) {
    if (direct || p.status !== 'ACTIVE') continue;
    const week = p.currentCycleWeek || 1;
    const missedHere = depositDefaults.filter(d => d.podId === p.id && d.cycleWeek === week && isUnsettled(d)).length;
    expected += p.members.length + missedHere;
    missed += missedHere;
  }
  const now = new Date();
  return {
    ...pool,
    link: creatorLink(pool.handle),
    podCounts: { forming: count('FORMING'), active: count('ACTIVE'), paused: count('PAUSED'), completed: count('COMPLETED'), total: poolPods.length },
    membersNow: poolPods.reduce((s, p) => s + p.members.filter(m => m && m.userId !== pool.creatorId).length, 0),
    openSlots: poolPods.reduce((s, p) => s + openSeatsIn(p), 0),
    missedThisWeek: missed,
    onTimeRateThisWeek: expected > 0 ? Math.round(((expected - missed) / expected) * 1000) / 10 : null,
    earningsUsd: roundCents(poolPods.reduce((s, p) => s + (earned ? earned.get(p.id) || 0 : Number(p.creatorStewardshipEarningsUsd) || 0), 0)),
    enrollmentDaysLeft: pool.status === 'OPEN' ? Math.max(0, Math.ceil((new Date(pool.enrollmentEndsAt).getTime() - now.getTime()) / 86_400_000)) : 0,
  };
}

function creatorSelfView(user: User) {
  const fresh = userById(user.id) || user;
  const profile = creatorProfileOf(user.id);
  const readiness = creatorReadinessFor(fresh, profile);
  const pools = creatorPools.filter(p => p && p.creatorId === user.id).sort((a, b) => b.sequence - a.sequence);
  const tax = taxFormOf(user.id);
  const isFirstPool = pools.length === 0;
  return {
    profile: profile || null,
    readiness,
    ready: isCreatorReady(readiness),
    totalFollowers: totalFollowers(profile?.accounts || []),
    followerCountsFresh: followerCountsFresh(profile?.accounts || [], new Date()),
    minFollowers: CREATOR_MIN_FOLLOWERS,
    platforms: Object.fromEntries(SOCIAL_PLATFORMS.map(p => [p, platformConfigured(p)])),
    demoConnect: DEMO_MODE,
    termsVersion: creatorTermsVersion(),
    directPay: directPayEnabled(),
    depositOptions: allowedDeposits(isFirstPool),
    isFirstPool,
    completedOnlyFromUsd: 70,
    enrollmentDays: CREATOR_ENROLLMENT_DAYS,
    followerCap: CREATOR_POOL_FOLLOWER_CAP,
    pools: pools.map(poolSummary),
    openPoolId: pools.find(p => p.status === 'OPEN')?.id || null,
    link: profile ? creatorLink(profile.handle) : null,
    // Direct Pay: 3% of confirmed payments, paid monthly through Stripe (src/server/hostRewards.ts).
    earningsUsd: roundCents((profile?.earningsUsd || 0) + pools.filter(isDirectPool).reduce((s, p) => s + poolSummary(p).earningsUsd, 0)),
    hostReward: directPayEnabled() ? hostRewardMemberView(fresh) : null,
    taxForm: tax ? { legalName: tax.legalName, businessName: tax.businessName, tinType: tax.tinType, tinLast4: tax.tinLast4, signedAt: tax.signedAt, tinMatch: tax.tinMatch } : null,
    withdrawalHoldUsd: withdrawalHoldUsd(fresh),
    waitlistCount: creatorWaitlist.filter(w => w.creatorId === user.id && !w.notifiedAt).length,
  };
}

function notifyCreatorWaitlist(profile: CreatorProfile, pool: CreatorPool): void {
  const nowIso = new Date().toISOString();
  const link = creatorLink(profile.handle);
  for (const w of creatorWaitlist) {
    if (!w || w.creatorId !== profile.userId || w.notifiedAt) continue;
    w.notifiedAt = nowIso;
    w.notifiedPoolId = pool.id;
    const subject = `${profile.displayName} opened a new savings pool`;
    const text = `${profile.displayName} just opened "${pool.name}" on MutualPool: $${pool.depositTier} a week in pods of ${CREATOR_POD_SIZE}.\n\nTake your seat: ${link}\n\nYou're getting this because you asked to be notified when ${profile.displayName}'s next pool opens.`;
    const u = userById(w.userId);
    if (u) {
      createNotification({ userId: u.id, type: 'STATUS_CHANGE', title: subject, message: `"${pool.name}" is open: $${pool.depositTier} a week. Take your seat at ${link}`, metadata: { poolId: pool.id, handle: profile.handle } });
      sendEmail({ to: u.email, kind: 'creator_waitlist', subject, text, onChange: requestFlush });
    } else if (w.email) {
      sendEmail({ to: w.email, kind: 'creator_waitlist', subject, text, onChange: requestFlush });
    }
  }
}

function upsertCreatorAccount(profile: CreatorProfile, input: { platform: SocialPlatform; externalId: string; handle: string; followers: number; verifiedBy: 'OAUTH' | 'ADMIN' | 'DEMO' }): string | null {
  const taken = creatorProfiles.find(p => p && p.userId !== profile.userId && p.accounts.some(a => a.platform === input.platform && a.externalId === input.externalId));
  if (taken) return 'This account is already connected to another creator.';
  const nowIso = new Date().toISOString();
  const prev = profile.accounts.find(a => a.platform === input.platform);
  const account = {
    platform: input.platform,
    externalId: input.externalId,
    handle: input.handle.slice(0, 120),
    followers: Math.max(0, Math.floor(input.followers)),
    connectedAt: prev?.connectedAt || nowIso,
    refreshedAt: nowIso,
    verifiedBy: input.verifiedBy,
  };
  profile.accounts = [...profile.accounts.filter(a => a.platform !== input.platform), account];
  profile.updatedAt = nowIso;
  addAuditLog(undefined, profile.userId, profile.displayName, 'CREATOR_ACCOUNT_CONNECTED', `Connected ${input.platform} @${account.handle} (${account.followers.toLocaleString()} followers, ${input.verifiedBy}).`, { platform: input.platform, followers: account.followers, verifiedBy: input.verifiedBy });
  return null;
}

// --- Public pool page and joining -------------------------------------------------

// On Direct Pay, Creator Pools follow the live pod rules but stay closed until
// CREATOR_POOLS_ENABLED=true (the owner's decision): creators can still sign up
// and are told when they can open a pool. Pods already running keep running.
const creatorPoolsComingSoon = () => directPayEnabled() && !creatorPoolsEnabled();
const CREATOR_POOLS_SOON_MESSAGE = "Creator Pools are coming soon. We'll email you as soon as they're available.";
function creatorPoolsSoonResponse(res: Response) {
  return res.status(409).json({ error: 'CREATOR_POOLS_COMING_SOON', message: CREATOR_POOLS_SOON_MESSAGE });
}

function publicCreatorView(profile: CreatorProfile, viewer: User | null, req: Request) {
  const now = new Date();
  const open = creatorPoolsComingSoon() ? undefined : joinablePoolOf(profile.userId, now);
  const direct = isDirectPool(open);
  const owner = userById(profile.userId);
  // Direct Pay: the recipient doesn't pay in their own week.
  const payers = CREATOR_POD_SIZE - (direct ? 1 : 0);
  const pot = open ? payers * open.depositTier : 0;
  const forming = open ? poolPodsOf(open).filter(p => p.status === 'FORMING').sort((a, b) => (a.poolSequence || 0) - (b.poolSequence || 0))[0] : undefined;
  let viewerInfo: Record<string, unknown> = { signedIn: false };
  if (viewer) {
    const v = userById(viewer.id) || viewer;
    const done = cleanCompletedPods(v);
    const country = (req as any).country || US_CONFIG;
    const myPods = open ? poolPodsOf(open).filter(p => p.members.some(m => m && m.userId === v.id)) : [];
    viewerInfo = {
      signedIn: true,
      isCreator: v.id === profile.userId,
      inUS: country.countryCode === 'US',
      kycVerified: v.kycStatus === 'VERIFIED',
      hasDebitMandate: hasActiveDebitMandate(v),
      restricted: Boolean(restrictionFor(v) || v.riskHold || v.isHardshipInactive),
      balanceUsd: roundCents(Number(v.treasury?.balanceUsd) || 0),
      requiredUsd: open ? roundCents(open.depositTier * (1 + FEES.depositFeeRate)) : 0,
      cleanCompletedPods: done,
      podLimit: followerPodLimit(done),
      activeCreatorPods: activeCreatorPodCount(pods, v.id),
      meetsCompletedRequirement: !open?.completedMembersOnly || done >= 1,
      onWaitlist: creatorWaitlist.some(w => w.creatorId === profile.userId && !w.notifiedAt && w.userId === v.id),
      myPods: myPods.map(p => ({ id: p.id, name: p.name, status: p.status, members: p.members.length })),
      ...(direct ? {
        hasPayoutMethod: (v.payoutMethods || []).length > 0,
        hasFeeMethod: hasFeeBilling(v),
        feesOverdue: feesRestricted(v),
      } : {}),
    };
    // An open seat in a running pod they could take instead, with what it costs.
    const seat = open && direct && v.id !== profile.userId ? openCreatorSeat(open, v.id) : null;
    const terms = seat ? seatTerms(seat.pod, now) : null;
    if (seat && terms) {
      viewerInfo.openSeat = {
        vacancyId: seat.vacancyId,
        podName: seat.pod.name,
        payoutWeek: terms.payoutWeek,
        catchUps: terms.catchUps.map(c => ({ cycleWeek: c.cycleWeek, recipientName: c.recipientName })),
        catchUpUsd: roundCents(terms.catchUps.length * terms.weeklyUsd),
        catchUpDueAt: terms.catchUpDueAt,
        laterPayments: terms.laterPayments,
        payUsd: terms.payUsd,
        receiveUsd: roundCents(terms.receiveUsd * (1 - FEES.payoutFeeRate)),
      };
    }
  }
  return {
    comingSoon: creatorPoolsComingSoon(),
    creator: {
      handle: profile.handle,
      displayName: profile.displayName,
      bio: profile.bio || '',
      avatarUrl: owner?.avatarUrl || '',
      accounts: profile.accounts.map(a => ({ platform: a.platform, handle: a.handle, followers: a.followers })),
      totalFollowers: totalFollowers(profile.accounts),
    },
    pool: open ? {
      id: open.id,
      name: open.name,
      description: open.description,
      depositTier: open.depositTier,
      podSize: CREATOR_POD_SIZE,
      potUsd: pot,
      payoutUsd: roundCents(pot * (1 - FEES.payoutFeeRate)),
      creatorCommissionUsd: roundCents(pot * FEES.hostRewardRate),
      bufferContributionUsd: roundCents(open.depositTier * FEES.depositFeeRate),
      completedMembersOnly: open.completedMembersOnly,
      creatorParticipates: open.creatorParticipates,
      enrollmentEndsAt: open.enrollmentEndsAt,
      seatsTakenInCurrentPod: forming ? forming.members.length : 0,
      podsRunning: poolPodsOf(open).filter(p => p.status === 'ACTIVE').length,
      agreementVersion: agreementVersionFor(direct),
      agreementText: agreementTextFor(direct, { creatorName: profile.displayName, depositTier: open.depositTier }),
      directPay: direct,
    } : null,
    viewer: viewerInfo,
  };
}

app.get('/api/c/:handle', (req: Request, res: Response) => {
  const profile = creatorProfileByHandle(normalizeHandle(req.params.handle));
  if (!profile || profile.status === 'PENDING') return res.status(404).json({ error: 'CREATOR_NOT_FOUND', message: 'We could not find this creator.' });
  if (profile.status === 'SUSPENDED') return res.status(410).json({ error: 'CREATOR_UNAVAILABLE', message: "This creator's pool isn't available." });
  res.json(publicCreatorView(profile, getCurrentUser(req), req));
});

app.post('/api/c/:handle/join', (req: Request, res: Response) => {
  if (creatorPoolsComingSoon()) return creatorPoolsSoonResponse(res);
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Sign in to take your seat.' });
  const profile = creatorProfileByHandle(normalizeHandle(req.params.handle));
  if (!profile || profile.status !== 'APPROVED') return res.status(404).json({ error: 'CREATOR_NOT_FOUND', message: "This creator's pool isn't available." });
  const now = new Date();
  const pool = joinablePoolOf(profile.userId, now);
  if (!pool) {
    return res.status(409).json({ error: 'POOL_CLOSED', message: `Enrollment is closed. Ask to be notified when ${profile.displayName}'s next pool opens.` });
  }
  if (profile.userId === user.id) return res.status(400).json({ error: 'OWN_POOL', message: 'You host this pool.' });
  const country = (req as any).country || US_CONFIG;
  if (country.countryCode !== 'US') return res.status(403).json({ error: 'US_ONLY', message: "Creator pools aren't available in your country yet." });
  const target = userById(user.id) || user;
  if (target.kycStatus !== 'VERIFIED') return res.status(403).json({ error: 'KYC_REQUIRED', message: 'Verify your identity before taking a seat.' });
  if (target.isHardshipInactive) return res.status(403).json({ error: 'HARDSHIP_HOLD', message: 'Your account is on hold until your hardship balance is repaid.' });
  const direct = isDirectPool(pool);
  if (!direct && !hasActiveDebitMandate(target)) return debitMandateRequiredResponse(res);
  if (target.riskHold) return riskHoldResponse(res, target);
  if (restrictionFor(target)) return accountRestrictedResponse(res, target);
  if (direct) {
    if (feesRestricted(target)) return feesOverdueResponse(res);
    const problem = directSeatProblem(target);
    if (problem) return res.status(problem.status).json({ error: problem.error, message: problem.message });
  }
  const done = cleanCompletedPods(target);
  if (pool.completedMembersOnly && done < 1) {
    return res.status(403).json({ error: 'COMPLETED_POD_REQUIRED', message: `This pool ($${pool.depositTier} a week) is for members who have completed a pod. Complete one first, then come back.` });
  }
  const limit = followerPodLimit(done);
  if (activeCreatorPodCount(pods, target.id) >= limit) {
    return res.status(403).json({
      error: 'CREATOR_POD_LIMIT',
      message: limit === 1
        ? "You're already in a creator pod. After you complete your first pod, you can be in up to 3 at a time."
        : "You're already in 3 creator pods, the most at one time. You can join another when one completes.",
    });
  }
  const b = req.body || {};
  const signatureName = typeof b.signatureName === 'string' ? b.signatureName.trim().slice(0, 120) : '';
  if (b.agreementAccepted !== true || signatureName.length < 2) {
    return res.status(400).json({ error: 'AGREEMENT_REQUIRED', message: 'Read and sign the agreement to take your seat.' });
  }
  if (b.agreementVersion && b.agreementVersion !== agreementVersionFor(direct)) {
    return res.status(409).json({ error: 'AGREEMENT_CHANGED', message: 'The agreement was updated. Please read it again before signing.' });
  }
  let queue = creatorJoinQueues.get(pool.id);
  if (!queue) {
    queue = new JoinQueue(CREATOR_JOIN_RATE_PER_MINUTE);
    creatorJoinQueues.set(pool.id, queue);
  }
  const wait = queue.admit(Number(b.ticket) || undefined);
  if (wait) {
    return res.status(429).json({ error: 'QUEUED', ticket: wait.ticket, position: wait.position, retryAfterSeconds: 5, message: `You're #${wait.position} in line. We'll hold your place.` });
  }
  const total = roundCents(pool.depositTier * (1 + FEES.depositFeeRate));
  if (!direct && (Number(target.treasury?.balanceUsd) || 0) < total) return insufficientFunds(res, total, target);

  const agreementText = agreementTextFor(direct, { creatorName: profile.displayName, depositTier: pool.depositTier });
  const evidence: DebitAuthorizationEvidence = {
    at: now.toISOString(),
    ip: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    agreementVersion: agreementVersionFor(direct),
    agreementTextSha256: sha256Hex(agreementText),
    signatureName,
    mandateId: direct ? target.feeBilling?.mandateId : target.debitMandate?.mandateId,
    mandateLast4: direct ? target.feeBilling?.last4 : target.debitMandate?.last4,
  };
  if (direct) {
    // An open seat comes with catch-up payments: they get exactly the terms they
    // were shown, or are asked to look again.
    let openSeatIn: Pod | undefined;
    if (b.openSeat) {
      const seat = openCreatorSeat(pool, target.id);
      const terms = seat ? seatTerms(seat.pod, now) : null;
      if (!seat || !terms || seat.vacancyId !== b.openSeat.vacancyId || terms.payoutWeek !== Number(b.openSeat.payoutWeek) || terms.catchUps.length !== Number(b.openSeat.catchUps)) {
        return res.status(409).json({ error: 'SEAT_CHANGED', message: 'This open seat was just taken or its terms changed. Please check the updated options.' });
      }
      openSeatIn = seat.pod;
    }
    const taken = seatDirectMember(pool, target, { signatureName, evidence, openSeatIn, now });
    return res.json({
      success: true,
      pod: { id: taken.pod.id, name: taken.pod.name, status: taken.pod.status, members: taken.pod.members.length, poolSequence: taken.pod.poolSequence },
      kind: taken.kind,
      payoutWeek: taken.pod.status === 'ACTIVE' ? taken.member.rotationIndex + 1 : null,
      user: target,
    });
  }
  const seated = seatMember(pool, target, { signatureName, evidence, now });
  if (!seated.ok) return insufficientFunds(res, (seated as SeatFailure).totalUsd, target);
  res.json({
    success: true,
    pod: { id: seated.pod.id, name: seated.pod.name, status: seated.pod.status, members: seated.pod.members.length, poolSequence: seated.pod.poolSequence },
    kind: seated.kind,
    payoutWeek: seated.pod.status === 'ACTIVE' ? seated.member.rotationIndex + 1 : null,
    user: target,
  });
});

// The creator-pool agreement a member signed when taking their seat, with
// their signature record. Members, the hosting creator and admins only.
app.get('/api/pods/:id/creator-agreement', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const pod = pods.find(p => p && p.id === req.params.id);
  if (!pod || !pod.creatorPoolId) return res.status(404).json({ error: 'POD_NOT_FOUND' });
  const member = pod.members.find(m => m && m.userId === user.id);
  if (!member && pod.creatorId !== user.id && !checkIsAdmin(req)) return res.status(403).json({ error: 'FORBIDDEN' });
  const pool = creatorPools.find(p => p && p.id === pod.creatorPoolId);
  const creatorName = creatorProfileOf(pod.creatorId)?.displayName || pool?.creatorName || pod.creatorName;
  const text = pool?.partnerPool
    ? partnerPoolAgreementText({ orgName: pool.creatorName, depositTier: pool.depositTier, podSize: podSizeOfPool(pool) })
    : agreementTextFor(isDirectPod(pod), { creatorName, depositTier: pod.depositTier });
  const auth = member?.authorization;
  res.json({
    version: pod.partnerPool ? PARTNER_AGREEMENT_VERSION : agreementVersionFor(isDirectPod(pod)),
    text,
    creatorName,
    signature: member ? {
      signedAt: member.agreementSignedAt || null,
      signatureName: member.agreementSignatureName || null,
      version: auth?.agreementVersion || null,
      mandateLast4: auth?.mandateLast4 || null,
      // False if the wording changed after they signed.
      matchesSignedText: auth ? auth.agreementTextSha256 === sha256Hex(text) : null,
    } : null,
  });
});

app.post('/api/c/:handle/waitlist', publicFormRateLimiter, (req: Request, res: Response) => {
  const profile = creatorProfileByHandle(normalizeHandle(req.params.handle));
  if (!profile || profile.status !== 'APPROVED') return res.status(404).json({ error: 'CREATOR_NOT_FOUND' });
  const user = getCurrentUser(req);
  const email = user ? '' : (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 200) : '');
  if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'VALIDATION', message: 'Enter a valid email.' });
  const exists = creatorWaitlist.some(w => w.creatorId === profile.userId && !w.notifiedAt && (user ? w.userId === user.id : w.email === email));
  if (!exists) {
    creatorWaitlist.push({ id: newLedgerId('cwl'), creatorId: profile.userId, userId: user?.id, email: user ? undefined : email, createdAt: new Date().toISOString() });
    requestFlush();
  }
  res.json({ success: true });
});

// --- Partner Pools (PARTNER_POOLS_SPEC.md) ---------------------------------------
// An admin approves an organization and opens a pool for its people. They join
// at /p/<handle> with a private code or a verified work email. The organization
// sees totals only. Off until PARTNER_POOLS_ENABLED=true; needs Direct Pay.

function partnerPoolsOn(): boolean {
  return partnerPoolsEnabled() && directPayEnabled();
}
const partnerPoolsOffResponse = (res: Response) => res.status(409).json({ error: 'PARTNER_POOLS_OFF', message: "Group savings pools aren't open yet." });
const partnerByHandle = (raw: unknown): PartnerOrg | undefined => partnerOrgs.find(o => o && o.handle === normalizeHandle(raw));
const partnerPoolsOf = (org: PartnerOrg): CreatorPool[] => creatorPools.filter(p => p && p.partnerPool && p.creatorId === org.id).sort((a, b) => b.sequence - a.sequence);
const partnerLink = (org: PartnerOrg): string => `${appUrl()}/p/${org.handle}?code=${org.joinCode}`;

// Totals only: nothing here can say who joined, who is behind or who is paid when.
function partnerPoolTotals(pool: CreatorPool) {
  const count = (s: Pod['status']) => poolPodsOf(pool).filter(p => p.status === s).length;
  return {
    id: pool.id,
    name: pool.name,
    status: pool.status,
    depositTier: pool.depositTier,
    podSize: podSizeOfPool(pool),
    joined: pool.seatedCount,
    memberCap: pool.followerCap,
    signUpEndsAt: pool.enrollmentEndsAt,
    podsRunning: count('ACTIVE') + count('PAUSED'),
    podsCompleted: count('COMPLETED'),
  };
}

function publicPartnerView(org: PartnerOrg, viewer: User | null, code: unknown, req: Request) {
  const now = new Date();
  const on = partnerPoolsOn();
  const v = viewer ? userById(viewer.id) || viewer : null;
  const contact = isPartnerContact(org, v);
  const pools = partnerPoolsOf(org);
  const mine = v ? pools.flatMap(poolPodsOf).filter(p => p.status !== 'COMPLETED' && p.members.some(m => m && m.userId === v.id)) : [];
  const access = contact || mine.length > 0 || partnerAccess(org, code, v) !== null;
  const open = on && access ? pools.find(p => !poolClosedReason(p, now)) : undefined;
  const size = open ? podSizeOfPool(open) : 0;
  const payout = open ? (size - 1) * open.depositTier : 0;
  const done = v ? cleanCompletedPods(v) : 0;
  return {
    comingSoon: !on,
    partner: { handle: org.handle, name: org.name },
    access,
    codeRejected: Boolean(normalizeJoinCode(code)) && normalizeJoinCode(code) !== org.joinCode,
    workEmailAccepted: org.emailDomains.length > 0,
    pool: open ? {
      id: open.id,
      name: open.name,
      description: open.description,
      depositTier: open.depositTier,
      podSize: size,
      payoutUsd: payout,
      payoutAfterFeeUsd: roundCents(payout * (1 - FEES.payoutFeeRate)),
      safetyNetFeeUsd: roundCents(open.depositTier * FEES.depositFeeRate),
      signUpEndsAt: open.enrollmentEndsAt,
      memberCap: open.followerCap,
      agreementVersion: PARTNER_AGREEMENT_VERSION,
      agreementText: partnerPoolAgreementText({ orgName: org.name, depositTier: open.depositTier, podSize: size }),
    } : null,
    viewer: v ? {
      signedIn: true,
      inUS: ((req as any).country || US_CONFIG).countryCode === 'US',
      kycVerified: v.kycStatus === 'VERIFIED',
      restricted: Boolean(restrictionFor(v) || v.riskHold || v.isHardshipInactive),
      hasPayoutMethod: (v.payoutMethods || []).length > 0,
      hasFeeMethod: hasFeeBilling(v),
      feesOverdue: feesRestricted(v),
      potLimitMessage: open ? partnerPotProblem(v, open)?.message || null : null,
      podLimit: followerPodLimit(done),
      activePods: activeCreatorPodCount(pods, v.id),
      myPods: mine.map(p => ({ id: p.id, name: p.name, status: p.status })),
    } : { signedIn: false },
    host: contact ? { link: partnerLink(org), pools: pools.map(partnerPoolTotals) } : null,
  };
}

// The live join limit: how big a pot a member may join grows with completed pods.
function partnerPotProblem(user: User, pool: CreatorPool) {
  return potCapProblem(user, { sizeTier: podSizeOfPool(pool), depositTier: pool.depositTier } as Pod);
}

app.get('/api/p/:handle', (req: Request, res: Response) => {
  const org = partnerByHandle(req.params.handle);
  if (!org) return res.status(404).json({ error: 'PARTNER_NOT_FOUND', message: 'We could not find this group.' });
  if (org.status !== 'ACTIVE') return res.status(410).json({ error: 'PARTNER_UNAVAILABLE', message: "This group isn't available." });
  res.json(publicPartnerView(org, getCurrentUser(req), req.query.code, req));
});

app.post('/api/p/:handle/join', (req: Request, res: Response) => {
  if (!partnerPoolsOn()) return partnerPoolsOffResponse(res);
  const signedIn = getCurrentUser(req);
  if (!signedIn) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Sign in to take your seat.' });
  const org = partnerByHandle(req.params.handle);
  if (!org || org.status !== 'ACTIVE') return res.status(404).json({ error: 'PARTNER_NOT_FOUND', message: "This group isn't available." });
  const user = userById(signedIn.id) || signedIn;
  const b = req.body || {};
  // The contact would otherwise see the payments of the people in their pod.
  if (isPartnerContact(org, user)) return res.status(403).json({ error: 'PARTNER_CONTACT', message: `You manage this group for ${org.name}, so you can't also save in it. That keeps your people's payments private from you.` });
  if (!partnerAccess(org, b.code, user)) return res.status(403).json({ error: 'CODE_REQUIRED', message: `Enter the join code from ${org.name} to take a seat.` });
  const now = new Date();
  const pool = partnerPoolsOf(org).find(p => !poolClosedReason(p, now));
  if (!pool) return res.status(409).json({ error: 'POOL_CLOSED', message: `Sign-up is closed. Ask ${org.name} when the next group opens.` });
  const country = (req as any).country || US_CONFIG;
  if (country.countryCode !== 'US') return res.status(403).json({ error: 'US_ONLY', message: "Group pools aren't available in your country yet." });
  const problem = directSeatProblem(user);
  if (problem) return res.status(problem.status).json({ error: problem.error, message: problem.message });
  if (poolPodsOf(pool).some(p => p.members.some(m => m && m.userId === user.id))) return res.status(409).json({ error: 'ALREADY_IN', message: 'You already have a seat in this group.' });
  const potProblem = partnerPotProblem(user, pool);
  if (potProblem) return res.status(403).json(potProblem);
  const limit = followerPodLimit(cleanCompletedPods(user));
  if (activeCreatorPodCount(pods, user.id) >= limit) {
    return res.status(403).json({ error: 'POD_LIMIT', message: limit === 1 ? "You're already in a group pod. After you complete your first pod, you can be in up to 3 at a time." : "You're already in 3 group pods, the most at one time." });
  }
  const signatureName = typeof b.signatureName === 'string' ? b.signatureName.trim().slice(0, 120) : '';
  if (b.agreementAccepted !== true || signatureName.length < 2) return res.status(400).json({ error: 'AGREEMENT_REQUIRED', message: 'Read and sign the agreement to take your seat.' });
  // They sign the exact terms they were shown (a new pool can have another size or amount).
  if (b.agreementVersion !== PARTNER_AGREEMENT_VERSION || b.poolId !== pool.id) return res.status(409).json({ error: 'AGREEMENT_CHANGED', message: 'The agreement was updated. Please read it again before signing.' });
  const text = partnerPoolAgreementText({ orgName: org.name, depositTier: pool.depositTier, podSize: podSizeOfPool(pool) });
  const taken = seatDirectMember(pool, user, {
    signatureName,
    now,
    evidence: {
      at: now.toISOString(), ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300), agreementVersion: PARTNER_AGREEMENT_VERSION,
      agreementTextSha256: sha256Hex(text), signatureName, mandateId: user.feeBilling?.mandateId, mandateLast4: user.feeBilling?.last4,
    },
  });
  // The last seat closes sign-up, which can move them to another pod.
  const pod = poolPodsOf(pool).find(p => p.members.some(m => m && m.userId === user.id)) || taken.pod;
  const member = pod.members.find(m => m && m.userId === user.id);
  res.json({ success: true, pod: { id: pod.id, name: pod.name, status: pod.status }, payoutWeek: pod.status === 'ACTIVE' && member ? member.rotationIndex + 1 : null, startsBy: pool.enrollmentEndsAt, user });
});

function requirePartnerAdmin(req: Request, res: Response): User | null {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) { res.status(403).json({ error: 'Access denied. Administrator role required.' }); return null; }
  return admin;
}
const partnerAdminView = () => ({
  enabled: partnerPoolsOn(),
  limits: { podSizeMin: PARTNER_POD_SIZE_MIN, podSizeMax: PARTNER_POD_SIZE_MAX, podSizeDefault: PARTNER_POD_SIZE_DEFAULT, deposits: PARTNER_DEPOSITS, memberCap: PARTNER_MEMBER_CAP, daysDefault: PARTNER_ENROLLMENT_DAYS_DEFAULT, daysMax: PARTNER_ENROLLMENT_DAYS_MAX, newMemberPotCapUsd: NEW_MEMBER_POT_CAP_USD },
  partners: partnerOrgs.map(o => ({ ...o, link: partnerLink(o), pools: partnerPoolsOf(o).map(partnerPoolTotals) })),
});

app.get('/api/admin/partners', (req: Request, res: Response) => {
  if (!requirePartnerAdmin(req, res)) return;
  res.json(partnerAdminView());
});

// Approve the organization behind a pilot request. Nothing opens and nobody is emailed.
app.post('/api/admin/partner-inquiries/:id/approve', (req: Request, res: Response) => {
  const admin = requirePartnerAdmin(req, res);
  if (!admin) return;
  const inquiry = partnerInquiries.find(q => q.id === req.params.id);
  if (!inquiry) return res.status(404).json({ error: 'Request not found' });
  if (partnerOrgs.some(o => o.inquiryId === inquiry.id)) return res.status(409).json({ error: 'ALREADY_APPROVED', message: 'This organization is already a partner.' });
  const parsed = parseEmailDomains(req.body?.emailDomains);
  if (parsed.problem) return res.status(400).json({ error: 'INVALID_DOMAIN', message: parsed.problem });
  const nowIso = new Date().toISOString();
  const org: PartnerOrg = {
    id: newLedgerId('partner'),
    inquiryId: inquiry.id,
    handle: suggestHandle(inquiry.orgName, h => Boolean(partnerByHandle(h))),
    name: String(inquiry.orgName).replace(/\s+/g, ' ').trim().slice(0, 80),
    contactName: inquiry.contactName,
    contactEmail: String(inquiry.contactEmail).trim().toLowerCase(),
    joinCode: newJoinCode(),
    emailDomains: parsed.domains,
    status: 'ACTIVE',
    approvedByName: admin.displayName || 'Admin',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  partnerOrgs.unshift(org);
  inquiry.status = 'WON';
  inquiry.statusUpdatedAt = nowIso;
  inquiry.statusUpdatedBy = admin.displayName || 'Admin';
  addAuditLog(undefined, admin.id, admin.displayName, 'PARTNER_APPROVED', `Approved ${org.name} as a partner.`, { partnerId: org.id, inquiryId: inquiry.id });
  requestFlush();
  res.json({ ...partnerAdminView(), inquiry });
});

// Change the work email domains, replace the join code, or suspend/reactivate.
app.post('/api/admin/partners/:id', (req: Request, res: Response) => {
  const admin = requirePartnerAdmin(req, res);
  if (!admin) return;
  const org = partnerOrgs.find(o => o.id === req.params.id);
  if (!org) return res.status(404).json({ error: 'PARTNER_NOT_FOUND', message: 'Partner not found.' });
  const b = req.body || {};
  const changes: string[] = [];
  if (b.emailDomains !== undefined) {
    const parsed = parseEmailDomains(b.emailDomains);
    if (parsed.problem) return res.status(400).json({ error: 'INVALID_DOMAIN', message: parsed.problem });
    org.emailDomains = parsed.domains;
    changes.push('work email domains');
  }
  if (b.newCode === true) {
    org.joinCode = newJoinCode();
    changes.push('join code');
  }
  if ((b.status === 'ACTIVE' || b.status === 'SUSPENDED') && b.status !== org.status) {
    org.status = b.status;
    changes.push(b.status === 'SUSPENDED' ? 'suspended' : 'reactivated');
    // Pods already running carry on; people still waiting get their seats released.
    if (org.status === 'SUSPENDED') for (const pool of partnerPoolsOf(org)) closeCreatorPool(pool, 'PARTNER_SUSPENDED', new Date());
  }
  if (changes.length) {
    org.updatedAt = new Date().toISOString();
    addAuditLog(undefined, admin.id, admin.displayName, 'PARTNER_UPDATED', `Updated partner ${org.name}: ${changes.join(', ')}.`, { partnerId: org.id });
    requestFlush();
  }
  res.json(partnerAdminView());
});

app.post('/api/admin/partners/:id/pools', (req: Request, res: Response) => {
  const admin = requirePartnerAdmin(req, res);
  if (!admin) return;
  if (!partnerPoolsOn()) return partnerPoolsOffResponse(res);
  const org = partnerOrgs.find(o => o.id === req.params.id);
  if (!org) return res.status(404).json({ error: 'PARTNER_NOT_FOUND', message: 'Partner not found.' });
  if (org.status !== 'ACTIVE') return res.status(409).json({ error: 'PARTNER_SUSPENDED', message: 'Reactivate this partner first.' });
  const existing = partnerPoolsOf(org);
  if (existing.some(p => p.status === 'OPEN')) return res.status(409).json({ error: 'POOL_ALREADY_OPEN', message: 'This partner already has a pool open. Close its sign-up before opening the next one.' });
  const b = req.body || {};
  const whole = (raw: unknown, fallback: number, min: number, max: number): number | null => {
    const n = raw === undefined || raw === '' ? fallback : Number(raw);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const podSize = whole(b.podSize, PARTNER_POD_SIZE_DEFAULT, PARTNER_POD_SIZE_MIN, PARTNER_POD_SIZE_MAX);
  if (podSize === null) return res.status(400).json({ error: 'INVALID_SIZE', message: `Pods can have ${PARTNER_POD_SIZE_MIN} to ${PARTNER_POD_SIZE_MAX} members.` });
  const memberCap = whole(b.memberCap, PARTNER_MEMBER_CAP, 2, PARTNER_MEMBER_CAP);
  if (memberCap === null) return res.status(400).json({ error: 'INVALID_CAP', message: `A pilot can take 2 to ${PARTNER_MEMBER_CAP} people.` });
  const days = whole(b.signUpDays, PARTNER_ENROLLMENT_DAYS_DEFAULT, 1, PARTNER_ENROLLMENT_DAYS_MAX);
  if (days === null) return res.status(400).json({ error: 'INVALID_DAYS', message: `Sign-up can stay open for 1 to ${PARTNER_ENROLLMENT_DAYS_MAX} days.` });
  const depositTier = Number(b.depositTier) as CreatorPool['depositTier'];
  if (!PARTNER_DEPOSITS.includes(depositTier)) return res.status(400).json({ error: 'INVALID_DEPOSIT', message: `Choose a weekly payment of ${PARTNER_DEPOSITS.map(d => `$${d}`).join(', ')}.` });
  const now = new Date();
  const nowIso = now.toISOString();
  const sequence = existing.length + 1;
  const pool: CreatorPool = {
    id: newLedgerId('ppool'),
    creatorId: org.id,
    creatorName: org.name,
    handle: org.handle,
    sequence,
    name: `${org.name} Savings${sequence > 1 ? ` ${sequence}` : ''}`,
    description: '',
    depositTier,
    completedMembersOnly: false,
    creatorParticipates: false,
    paymentRail: 'DIRECT',
    partnerPool: true,
    podSize,
    status: 'OPEN',
    openedAt: nowIso,
    enrollmentEndsAt: new Date(now.getTime() + days * 86_400_000).toISOString(),
    podIds: [],
    seatedCount: 0,
    followerCap: memberCap,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  creatorPools.unshift(pool);
  addAuditLog(undefined, admin.id, admin.displayName, 'CREATOR_POOL_OPENED', `Opened "${pool.name}" for partner ${org.name}: $${depositTier}/week, pods of up to ${podSize}, up to ${memberCap} people. Sign-up until ${pool.enrollmentEndsAt}.`, { poolId: pool.id, partnerId: org.id });
  requestFlush();
  res.json(partnerAdminView());
});

// Close sign-up now: the pods are split evenly and start.
app.post('/api/admin/partner-pools/:id/start', (req: Request, res: Response) => {
  const admin = requirePartnerAdmin(req, res);
  if (!admin) return;
  if (!partnerPoolsOn()) return partnerPoolsOffResponse(res);
  const pool = creatorPools.find(p => p && p.partnerPool && p.id === req.params.id);
  if (!pool) return res.status(404).json({ error: 'POOL_NOT_FOUND', message: 'Pool not found.' });
  if (pool.status !== 'OPEN') return res.status(409).json({ error: 'POOL_CLOSED', message: 'Sign-up has already closed.' });
  closeCreatorPool(pool, 'ADMIN', new Date());
  requestFlush();
  res.json(partnerAdminView());
});

// --- Creator dashboard ----------------------------------------------------------

function requireCreatorUser(req: Request, res: Response): { user: User; profile: CreatorProfile } | null {
  const user = getCurrentUser(req);
  if (!user) { res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' }); return null; }
  const profile = creatorProfileOf(user.id);
  if (!profile) { res.status(404).json({ error: 'NOT_A_CREATOR', message: 'Set up your creator profile first.' }); return null; }
  return { user: userById(user.id) || user, profile };
}

app.get('/api/creator/me', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const fresh = userById(user.id) || user;
  const profile = creatorProfileOf(user.id);
  if (profile) refreshCreatorApproval(profile, fresh);
  res.json({ ...creatorSelfView(fresh), comingSoon: creatorPoolsComingSoon() });
});

app.post('/api/creator/profile', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const fresh = userById(user.id) || user;
  const b = req.body || {};
  const nowIso = new Date().toISOString();
  let profile = creatorProfileOf(user.id);
  const wantsHandle = b.handle !== undefined ? normalizeHandle(b.handle) : undefined;
  if (wantsHandle !== undefined && (!profile || wantsHandle !== profile.handle)) {
    const problem = handleProblem(wantsHandle);
    if (problem) return res.status(400).json({ error: 'INVALID_HANDLE', message: problem });
    if (creatorProfileByHandle(wantsHandle)) return res.status(409).json({ error: 'HANDLE_TAKEN', message: 'That link name is taken.' });
    if (profile && creatorPools.some(p => p.creatorId === user.id)) return res.status(409).json({ error: 'HANDLE_LOCKED', message: "Your link can't change after you've opened a pool: followers already have it." });
  }
  if (!profile) {
    if (!wantsHandle) return res.status(400).json({ error: 'INVALID_HANDLE', message: 'Choose your link name.' });
    profile = { id: `creator_${user.id}`, userId: user.id, handle: wantsHandle, displayName: fresh.displayName, status: 'PENDING', accounts: [], earningsUsd: 0, createdAt: nowIso, updatedAt: nowIso };
    creatorProfiles.push(profile);
  } else if (wantsHandle) {
    profile.handle = wantsHandle;
  }
  if (typeof b.displayName === 'string') {
    const name = b.displayName.trim().slice(0, 60);
    if (name.length < 2) return res.status(400).json({ error: 'INVALID_NAME', message: 'Enter the name your followers know you by.' });
    profile.displayName = name;
  }
  if (typeof b.bio === 'string') profile.bio = b.bio.trim().slice(0, 300);
  if (b.acceptTerms === true) {
    profile.termsAcceptedVersion = creatorTermsVersion();
    profile.termsAcceptedAt = nowIso;
  }
  profile.updatedAt = nowIso;
  refreshCreatorApproval(profile, fresh);
  requestFlush();
  res.json(creatorSelfView(fresh));
});

app.get('/api/creator/connect/:platform/start', (req: Request, res: Response) => {
  const ctx = requireCreatorUser(req, res);
  if (!ctx) return;
  const platform = req.params.platform as SocialPlatform;
  if (!SOCIAL_PLATFORMS.includes(platform)) return res.status(404).json({ error: 'UNKNOWN_PLATFORM' });
  if (!platformConfigured(platform)) return res.status(503).json({ error: 'PLATFORM_NOT_CONFIGURED', message: `Connecting ${platform} isn't available yet. Contact us and we'll verify your account by hand.` });
  res.json({ url: authorizeUrl(platform, signState(ctx.user.id, platform), appUrl()) });
});

// Browser redirect from the platform (no auth header): the signed state says
// which creator started it.
app.get('/api/creator/connect/:platform/callback', async (req: Request, res: Response) => {
  const platform = req.params.platform as SocialPlatform;
  const back = (q: string) => res.redirect(302, `/creator?${q}`);
  if (!SOCIAL_PLATFORMS.includes(platform)) return back('connect_error=unknown_platform');
  if (typeof req.query.error === 'string') return back(`connect_error=${encodeURIComponent(req.query.error)}`);
  const userId = verifyState(String(req.query.state || ''), platform);
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!userId || !code) return back('connect_error=expired');
  const profile = creatorProfileOf(userId);
  const user = userById(userId);
  if (!profile || !user) return back('connect_error=no_profile');
  try {
    const p = await exchangeAndReadProfile(platform, code, appUrl());
    const problem = upsertCreatorAccount(profile, { platform, externalId: p.externalId, handle: p.handle, followers: p.followers, verifiedBy: 'OAUTH' });
    if (problem) return back('connect_error=account_in_use');
    refreshCreatorApproval(profile, user);
    requestFlush();
    return back(`connected=${platform}`);
  } catch (err: any) {
    console.error(`[Creator connect] ${platform} failed:`, err?.message || err);
    return back('connect_error=failed');
  }
});

// DEMO_MODE only: stands in for the platform login in tests and local runs.
app.post('/api/creator/connect/:platform/demo', (req: Request, res: Response) => {
  if (!DEMO_MODE) return res.status(404).json({ error: 'NOT_FOUND' });
  const ctx = requireCreatorUser(req, res);
  if (!ctx) return;
  const platform = req.params.platform as SocialPlatform;
  if (!SOCIAL_PLATFORMS.includes(platform)) return res.status(404).json({ error: 'UNKNOWN_PLATFORM' });
  const handle = String(req.body?.handle || ctx.profile.handle).replace(/^@/, '').slice(0, 60);
  const followers = Math.max(0, Math.floor(Number(req.body?.followers) || 0));
  const problem = upsertCreatorAccount(ctx.profile, { platform, externalId: `demo_${platform}_${handle}`, handle, followers, verifiedBy: 'DEMO' });
  if (problem) return res.status(409).json({ error: 'ACCOUNT_IN_USE', message: problem });
  refreshCreatorApproval(ctx.profile, ctx.user);
  requestFlush();
  res.json(creatorSelfView(ctx.user));
});

app.post('/api/creator/pools', (req: Request, res: Response) => {
  if (creatorPoolsComingSoon()) return creatorPoolsSoonResponse(res);
  const ctx = requireCreatorUser(req, res);
  if (!ctx) return;
  const { user, profile } = ctx;
  const now = new Date();
  refreshCreatorApproval(profile, user);
  if (profile.status !== 'APPROVED') {
    return res.status(403).json({ error: 'CREATOR_NOT_APPROVED', message: profile.status === 'SUSPENDED' ? 'Your creator account is suspended.' : 'Finish the creator checklist before opening a pool.', readiness: creatorReadinessFor(user, profile) });
  }
  if (openPoolOf(user.id)) return res.status(409).json({ error: 'POOL_ALREADY_OPEN', message: 'You already have a pool open. Close its enrollment before opening the next one.' });
  if (!followerCountsFresh(profile.accounts, now)) return res.status(403).json({ error: 'FOLLOWERS_STALE', message: 'Reconnect your accounts to refresh your follower counts before opening a pool.' });
  if (totalFollowers(profile.accounts) < CREATOR_MIN_FOLLOWERS) return res.status(403).json({ error: 'FOLLOWERS_BELOW_MIN', message: `You need at least ${CREATOR_MIN_FOLLOWERS.toLocaleString()} followers across your connected accounts.` });
  const direct = directPayEnabled();
  // Creators approved under earlier terms accept the current ones first.
  if (direct && profile.termsAcceptedVersion !== creatorTermsVersion()) return res.status(403).json({ error: 'CREATOR_TERMS_REQUIRED', message: 'Accept the updated creator terms before opening a pool.' });
  const b = req.body || {};
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : '';
  if (name.length < 3) return res.status(400).json({ error: 'INVALID_NAME', message: 'Give your pool a name (at least 3 characters).' });
  const description = typeof b.description === 'string' ? b.description.trim().slice(0, 500) : '';
  const isFirstPool = !creatorPools.some(p => p.creatorId === user.id);
  const depositTier = Number(b.depositTier);
  const options = allowedDeposits(isFirstPool);
  if (!options.includes(depositTier as any)) {
    return res.status(400).json({ error: 'INVALID_DEPOSIT', message: `Choose a weekly deposit of ${options.map(d => `$${d}`).join(', ')}.` });
  }
  const participates = b.creatorParticipates === true;
  const total = roundCents(depositTier * (1 + FEES.depositFeeRate));
  if (participates) {
    if (restrictionFor(user)) return accountRestrictedResponse(res, user);
    const problem = direct ? directSeatProblem(user) : null;
    if (problem) return res.status(problem.status).json({ error: problem.error, message: problem.message });
    if (!direct && (Number(user.treasury?.balanceUsd) || 0) < total) return insufficientFunds(res, total, user);
  }
  const nowIso = now.toISOString();
  const pool: CreatorPool = {
    id: newLedgerId('cpool'),
    creatorId: user.id,
    creatorName: profile.displayName,
    handle: profile.handle,
    sequence: creatorPools.filter(p => p.creatorId === user.id).length + 1,
    name,
    description,
    depositTier: depositTier as CreatorPool['depositTier'],
    completedMembersOnly: completedMembersOnly(depositTier),
    creatorParticipates: participates,
    ...(direct ? { paymentRail: 'DIRECT' as const } : {}),
    status: 'OPEN',
    openedAt: nowIso,
    enrollmentEndsAt: enrollmentEndsAt(now).toISOString(),
    podIds: [],
    seatedCount: 0,
    followerCap: CREATOR_POOL_FOLLOWER_CAP,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  creatorPools.unshift(pool);
  createPoolPod(pool, now);
  if (participates && direct) {
    const text = agreementTextFor(true, { creatorName: profile.displayName, depositTier });
    seatDirectMember(pool, user, {
      signatureName: profile.displayName,
      asCreator: true,
      now,
      evidence: { at: nowIso, ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300), agreementVersion: agreementVersionFor(true), agreementTextSha256: sha256Hex(text), signatureName: profile.displayName, mandateId: user.feeBilling?.mandateId, mandateLast4: user.feeBilling?.last4 },
    });
  } else if (participates) {
    const text = creatorPoolAgreementText({ creatorName: profile.displayName, depositTier });
    const seated = seatMember(pool, user, {
      signatureName: profile.displayName,
      asCreator: true,
      now,
      evidence: { at: nowIso, ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300), agreementVersion: CREATOR_POOL_AGREEMENT_VERSION, agreementTextSha256: sha256Hex(text), signatureName: profile.displayName, mandateId: user.debitMandate?.mandateId, mandateLast4: user.debitMandate?.last4 },
    });
    if (!seated.ok) {
      creatorPools = creatorPools.filter(p => p.id !== pool.id);
      pods = pods.filter(p => p.creatorPoolId !== pool.id);
      return insufficientFunds(res, (seated as SeatFailure).totalUsd, user);
    }
  }
  addAuditLog(undefined, user.id, profile.displayName, 'CREATOR_POOL_OPENED',
    `Opened pool "${name}": $${depositTier}/week, pods of ${CREATOR_POD_SIZE}${pool.completedMembersOnly ? ', completed members only' : ''}${participates ? ', creator takes the last slot of Pod 1' : ''}. Enrollment until ${pool.enrollmentEndsAt}.`,
    { poolId: pool.id, depositTier, participates });
  notifyCreatorWaitlist(profile, pool);
  savePodsToDisk();
  requestFlush();
  res.json(creatorSelfView(user));
});

function creatorPoolFor(req: Request, res: Response): { user: User; profile: CreatorProfile; pool: CreatorPool } | null {
  const ctx = requireCreatorUser(req, res);
  if (!ctx) return null;
  const pool = creatorPools.find(p => p && p.id === req.params.id && p.creatorId === ctx.user.id);
  if (!pool) { res.status(404).json({ error: 'POOL_NOT_FOUND' }); return null; }
  return { ...ctx, pool };
}

app.get('/api/creator/pools/:id', (req: Request, res: Response) => {
  const ctx = creatorPoolFor(req, res);
  if (!ctx) return;
  const poolPods = poolPodsOf(ctx.pool).sort((a, b) => (a.poolSequence || 0) - (b.poolSequence || 0));
  const lastWeek = lastWeekPaidByPod(poolPods);
  const earned = hostRewardEarningsByPod(ctx.user.id);
  res.json({
    pool: poolSummary(ctx.pool),
    pods: poolPods.map(p => ({
      id: p.id,
      name: p.name,
      poolSequence: p.poolSequence,
      status: p.status,
      members: p.members.filter(m => m && m.userId !== ctx.pool.creatorId).length,
      currentCycleWeek: p.currentCycleWeek,
      totalCycles: p.totalCycles,
      openSlots: openSeatsIn(p),
      missedThisWeek: isDirectPod(p) ? lastWeek.get(p.id)?.missed || 0 : depositDefaults.filter(d => d.podId === p.id && d.cycleWeek === p.currentCycleWeek && isUnsettled(d)).length,
      pauseVoteOpen: p.pauseVote?.status === 'OPEN',
      earningsUsd: isDirectPod(p) ? earned.get(p.id) || 0 : roundCents(Number(p.creatorStewardshipEarningsUsd) || 0),
    })),
  });
});

app.post('/api/creator/pools/:id/close', (req: Request, res: Response) => {
  const ctx = creatorPoolFor(req, res);
  if (!ctx) return;
  if (ctx.pool.status !== 'OPEN') return res.status(409).json({ error: 'POOL_NOT_OPEN', message: 'Enrollment is already closed.' });
  closeCreatorPool(ctx.pool, 'CREATOR', new Date());
  savePodsToDisk();
  saveUsersToDisk();
  requestFlush();
  res.json(creatorSelfView(ctx.user));
});

app.post('/api/creator/pools/:id/announce', (req: Request, res: Response) => {
  const ctx = creatorPoolFor(req, res);
  if (!ctx) return;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1000) : '';
  if (message.length < 2) return res.status(400).json({ error: 'EMPTY_MESSAGE', message: 'Write your announcement.' });
  const last = creatorLastAnnouncementAt.get(ctx.pool.id) || 0;
  if (Date.now() - last < CREATOR_ANNOUNCEMENT_GAP_MS) {
    return res.status(429).json({ error: 'TOO_SOON', message: 'You can post one announcement every 10 minutes.' });
  }
  creatorLastAnnouncementAt.set(ctx.pool.id, Date.now());
  let sent = 0;
  for (const pod of poolPodsOf(ctx.pool)) {
    if (pod.status === 'COMPLETED') continue;
    const msg = postPodMessage(pod, { senderId: ctx.user.id, senderName: `${ctx.profile.displayName} (host)`, senderAvatar: ctx.user.avatarUrl, content: message, type: 'POD_ANNOUNCEMENT', metadata: { creatorPoolId: ctx.pool.id } });
    if (msg) sent += 1;
  }
  addAuditLog(undefined, ctx.user.id, ctx.profile.displayName, 'CREATOR_ANNOUNCEMENT', `Announcement to ${sent} pod(s) of "${ctx.pool.name}".`, { poolId: ctx.pool.id, pods: sent });
  res.json({ success: true, pods: sent });
});

app.get('/api/creator/pods/:podId', (req: Request, res: Response) => {
  const ctx = requireCreatorUser(req, res);
  if (!ctx) return;
  const pod = pods.find(p => p && p.id === req.params.podId && p.creatorId === ctx.user.id);
  if (!pod) return res.status(404).json({ error: 'POD_NOT_FOUND' });
  const unsettled = depositDefaults.filter(d => d.podId === pod.id && isUnsettled(d));
  const missedIds = new Set(unsettled.map(d => d.userId));
  const direct = isDirectPod(pod);
  const week = direct ? directPayCollection.get().filter(p => p.podId === pod.id && p.cycleWeek === pod.directWeek?.cycleWeek) : [];
  res.json({
    id: pod.id,
    name: pod.name,
    poolSequence: pod.poolSequence,
    status: pod.status,
    depositTier: pod.depositTier,
    currentCycleWeek: pod.currentCycleWeek,
    totalCycles: pod.totalCycles,
    startedAt: pod.cycleStartDate || null,
    potUsd: Math.max(0, pod.members.length - (direct ? 1 : 0)) * pod.depositTier,
    earningsUsd: direct ? hostRewardEarningsByPod(ctx.user.id).get(pod.id) || 0 : roundCents(Number(pod.creatorStewardshipEarningsUsd) || 0),
    // Direct Pay: how this week's payments are going (no names of who hasn't paid yet: it isn't due).
    payments: direct && pod.directWeek ? {
      expected: week.length,
      sent: week.filter(p => p.status === 'SENT' || p.status === 'CONFIRMED' || p.status === 'DISPUTED').length,
      confirmed: week.filter(p => p.status === 'CONFIRMED').length,
      dueAt: pod.directWeek.dueAt,
    } : null,
    pauseVote: pod.pauseVote ? { status: pod.pauseVote.status, closesAt: pod.pauseVote.closesAt, outcome: pod.pauseVote.outcome } : null,
    members: [...pod.members].sort((a, b) => a.rotationIndex - b.rotationIndex).map(m => ({
      userId: m.userId,
      displayName: m.displayName,
      avatarUrl: m.avatarUrl || '',
      slot: pod.status === 'FORMING' ? null : m.rotationIndex + 1,
      paid: m.hasReceivedPayout,
      joinedAt: m.joinedAt,
      missedDeposit: missedIds.has(m.userId),
      isCreator: m.userId === ctx.user.id,
    })),
    openSlots: direct ? openVacancies(pod).map(() => ({ slot: null })) : (pod.heldSlots || []).map(s => ({ slot: s.rotationIndex + 1 })),
    missed: unsettled.map(d => ({ userId: d.userId, displayName: d.userName, cycleWeek: d.cycleWeek, removed: Boolean(d.memberRemoved) || !pod.members.some(m => m.userId === d.userId) })),
  });
});

const TAX_CLASSIFICATIONS: readonly TaxClassification[] = ['INDIVIDUAL', 'SOLE_PROPRIETOR', 'SINGLE_MEMBER_LLC', 'C_CORPORATION', 'S_CORPORATION', 'PARTNERSHIP', 'LLC', 'OTHER'];

app.post('/api/creator/tax-form', (req: Request, res: Response) => {
  const ctx = requireCreatorUser(req, res);
  if (!ctx) return;
  const key = taxIdKey();
  if (!key) return res.status(503).json({ error: 'TAX_FORMS_UNAVAILABLE', message: "Tax forms can't be accepted right now. Please try again later." });
  const b = req.body || {};
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const address = b.address || {};
  const form = {
    legalName: text(b.legalName, 120),
    businessName: text(b.businessName, 120),
    taxClassification: String(b.taxClassification || '') as TaxClassification,
    line1: text(address.line1, 120),
    line2: text(address.line2, 120),
    city: text(address.city, 80),
    state: text(address.state, 2).toUpperCase(),
    postalCode: text(address.postalCode, 10),
    tinType: b.tinType === 'EIN' ? 'EIN' as const : 'SSN' as const,
    tin: normalizeTaxId(b.tin),
    signatureName: text(b.signatureName, 120),
  };
  const problems: string[] = [];
  if (form.legalName.length < 2) problems.push('legal name');
  if (!TAX_CLASSIFICATIONS.includes(form.taxClassification)) problems.push('tax classification');
  if (!form.line1 || !form.city || !/^[A-Z]{2}$/.test(form.state) || !/^\d{5}(-\d{4})?$/.test(form.postalCode)) problems.push('US address');
  if (!form.tin) problems.push(`9-digit ${form.tinType}`);
  if (form.signatureName.length < 2 || b.certify !== true) problems.push('signed certification');
  if (problems.length) return res.status(400).json({ error: 'INVALID_INPUT', message: `Please provide: ${problems.join(', ')}.` });
  const nowIso = new Date().toISOString();
  const existing = taxFormOf(ctx.user.id);
  const record: CreatorTaxForm = {
    id: `tax_${ctx.user.id}`,
    userId: ctx.user.id,
    legalName: form.legalName,
    businessName: form.businessName || undefined,
    taxClassification: form.taxClassification,
    address: { line1: form.line1, line2: form.line2 || undefined, city: form.city, state: form.state, postalCode: form.postalCode },
    tinType: form.tinType,
    tinEncrypted: encryptTaxId(form.tin!, key),
    tinLast4: form.tin!.slice(-4),
    signatureName: form.signatureName,
    signedAt: nowIso,
    ip: req.ip,
    tinMatch: 'UNCHECKED',
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  creatorTaxForms = [...creatorTaxForms.filter(f => f.userId !== ctx.user.id), record];
  addAuditLog(undefined, ctx.user.id, ctx.profile.displayName, 'CREATOR_TAX_FORM_SUBMITTED', `W-9 submitted (${form.tinType} ending ${record.tinLast4}).`, { tinType: form.tinType });
  notifyAdmins({ type: 'STATUS_CHANGE', title: '🧾 Creator W-9 submitted', message: `${ctx.profile.displayName} (@${ctx.profile.handle}) submitted a W-9. Check the name and ${form.tinType} with IRS TIN Matching, then record the result in Admin Ops.` });
  requestFlush();
  res.json(creatorSelfView(ctx.user));
});

// --- Admin -------------------------------------------------------------------------

function creatorEarningsInYear(userId: string, year: number): number {
  return roundCents(custodyMovements
    .filter(m => m && m.purpose === 'HOST_REWARD' && m.to?.kind === 'member' && (m.to as { userId?: string }).userId === userId && new Date(m.createdAt).getUTCFullYear() === year)
    .reduce((s, m) => s + (Number(m.amountUsd) || 0), 0)
    // Direct Pay creator pods: the 3% paid through Stripe.
    + hostRewardPaidInYearUsd(userId, year, podId => Boolean(pods.find(p => p && p.id === podId)?.creatorPoolId)));
}

app.get('/api/admin/creators', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  res.json({
    creators: creatorProfiles.map(p => {
      const tax = taxFormOf(p.userId);
      return {
        ...p,
        totalFollowers: totalFollowers(p.accounts),
        pools: creatorPools.filter(x => x.creatorId === p.userId).map(x => ({ id: x.id, name: x.name, status: x.status, seatedCount: x.seatedCount, depositTier: x.depositTier, pods: x.podIds.length })),
        taxForm: tax ? { tinType: tax.tinType, tinLast4: tax.tinLast4, tinMatch: tax.tinMatch, signedAt: tax.signedAt, legalName: tax.legalName } : null,
      };
    }),
  });
});

function adminCreatorTarget(req: Request, res: Response): CreatorProfile | null {
  if (!checkIsAdmin(req)) { res.status(403).json({ error: 'Access denied. Administrator role required.' }); return null; }
  const profile = creatorProfileOf(req.params.userId);
  if (!profile) { res.status(404).json({ error: 'NOT_A_CREATOR' }); return null; }
  return profile;
}

app.post('/api/admin/creators/:userId/suspend', (req: Request, res: Response) => {
  const profile = adminCreatorTarget(req, res);
  if (!profile) return;
  const admin = getCurrentUser(req);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
  const now = new Date();
  profile.status = 'SUSPENDED';
  profile.suspendedAt = now.toISOString();
  profile.suspendedReason = reason || 'Creator terms';
  profile.updatedAt = profile.suspendedAt;
  const pool = openPoolOf(profile.userId);
  if (pool) closeCreatorPool(pool, 'CREATOR_SUSPENDED', now);
  addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Admin', 'CREATOR_SUSPENDED', `Suspended creator @${profile.handle}: ${profile.suspendedReason}. Their pods keep running; their 3% goes to MutualPool while suspended.`, { userId: profile.userId });
  createNotification({ userId: profile.userId, type: 'STATUS_CHANGE', title: 'Creator account suspended', message: `Your creator account was suspended (${profile.suspendedReason}). Your pods keep running for their members. Contact support to appeal.` });
  savePodsToDisk();
  saveUsersToDisk();
  requestFlush();
  res.json({ success: true, profile });
});

app.post('/api/admin/creators/:userId/restore', (req: Request, res: Response) => {
  const profile = adminCreatorTarget(req, res);
  if (!profile) return;
  const admin = getCurrentUser(req);
  profile.status = 'APPROVED';
  profile.suspendedAt = undefined;
  profile.suspendedReason = undefined;
  profile.updatedAt = new Date().toISOString();
  addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Admin', 'CREATOR_RESTORED', `Restored creator @${profile.handle}.`, { userId: profile.userId });
  createNotification({ userId: profile.userId, type: 'STATUS_CHANGE', title: 'Creator account restored', message: 'Your creator account is active again. You can open a new pool.' });
  requestFlush();
  res.json({ success: true, profile });
});

// Manual verification when a platform login isn't available.
app.post('/api/admin/creators/:userId/accounts', (req: Request, res: Response) => {
  const profile = adminCreatorTarget(req, res);
  if (!profile) return;
  const platform = req.body?.platform as SocialPlatform;
  if (!SOCIAL_PLATFORMS.includes(platform)) return res.status(400).json({ error: 'UNKNOWN_PLATFORM' });
  const handle = String(req.body?.handle || '').replace(/^@/, '').trim().slice(0, 60);
  const followers = Math.max(0, Math.floor(Number(req.body?.followers) || 0));
  if (!handle) return res.status(400).json({ error: 'INVALID_HANDLE' });
  const problem = upsertCreatorAccount(profile, { platform, externalId: `manual_${platform}_${handle.toLowerCase()}`, handle, followers, verifiedBy: 'ADMIN' });
  if (problem) return res.status(409).json({ error: 'ACCOUNT_IN_USE', message: problem });
  const user = userById(profile.userId);
  if (user) refreshCreatorApproval(profile, user);
  requestFlush();
  res.json({ success: true, profile });
});

app.get('/api/admin/bank-reviews', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const reviews = users
    .filter(u => u && involvedInCreatorPools(u))
    .map(u => ({ u, problem: withdrawalBankProblem({
      mandate: u.debitMandate ? { last4: u.debitMandate.last4, routingNumber: u.debitMandate.routingNumber, accountHolderName: u.debitMandate.accountHolderName } : undefined,
      legalName: u.legalName, nameReviewedFor: u.bankNameReviewedFor, now: new Date(),
    }) }))
    .filter(x => x.problem?.code === 'NAME_REVIEW')
    .map(({ u, problem }) => ({
      userId: u.id,
      displayName: u.displayName,
      email: u.email,
      legalName: u.legalName,
      accountHolderName: u.debitMandate?.accountHolderName,
      bankName: u.debitMandate?.bankName,
      last4: u.debitMandate?.last4,
      isCreator: Boolean(creatorProfileOf(u.id)),
      code: problem!.code,
    }));
  res.json({ reviews });
});

app.post('/api/admin/bank-reviews/:userId/approve', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const u = userById(req.params.userId);
  if (!u?.debitMandate) return res.status(404).json({ error: 'NO_BANK_AUTHORIZATION' });
  const admin = getCurrentUser(req);
  u.bankNameReviewedFor = bankAccountKey(u.debitMandate.routingNumber, u.debitMandate.last4);
  addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Admin', 'BANK_LINKED', `Confirmed bank account owner for ${u.displayName} (account ending ${u.debitMandate.last4 || '????'}; holder "${u.debitMandate.accountHolderName || ''}", verified name "${u.legalName || ''}").`, { userId: u.id });
  createNotification({ userId: u.id, type: 'STATUS_CHANGE', title: 'Bank account confirmed', message: 'We confirmed your bank account. You can withdraw now.' });
  saveUsersToDisk();
  requestFlush();
  res.json({ success: true });
});

app.post('/api/admin/creators/:userId/tin-match', (req: Request, res: Response) => {
  const profile = adminCreatorTarget(req, res);
  if (!profile) return;
  const form = taxFormOf(profile.userId);
  if (!form) return res.status(404).json({ error: 'NO_TAX_FORM' });
  const result = req.body?.result;
  if (result !== 'MATCHED' && result !== 'MISMATCH') return res.status(400).json({ error: 'INVALID_RESULT' });
  form.tinMatch = result;
  form.updatedAt = new Date().toISOString();
  if (result === 'MISMATCH') {
    createNotification({ userId: profile.userId, type: 'STATUS_CHANGE', title: 'Please check your tax details', message: "The name and tax ID on your W-9 don't match IRS records. Submit the W-9 again with the exact name and number on your IRS documents." });
  }
  requestFlush();
  res.json({ success: true, tinMatch: form.tinMatch });
});

// Year-end 1099-NEC data for the IRS IRIS upload (map these columns onto the
// IRIS CSV template). Decrypts tax IDs: admins only, every export is logged.
app.get('/api/admin/creators/tax-export', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const key = taxIdKey();
  if (!key) return res.status(503).json({ error: 'TAX_KEY_MISSING', message: 'TAX_ID_ENCRYPTION_KEY is not configured.' });
  const year = Number(req.query.year) || new Date().getUTCFullYear() - 1;
  const threshold = req.query.all === '1' ? 0 : 2000;
  const header = ['Tax Year', 'Recipient TIN Type', 'Recipient TIN', 'Recipient Name', 'Business Name', 'Address', 'City', 'State', 'ZIP', 'Box 1 Nonemployee Compensation', 'TIN Match', 'MutualPool User ID', 'Creator Handle'];
  const rows: string[] = [header.map(csvCell).join(',')];
  const missing: string[] = [];
  for (const profile of creatorProfiles) {
    const earned = creatorEarningsInYear(profile.userId, year);
    if (earned <= 0 || earned < threshold) continue;
    const form = taxFormOf(profile.userId);
    if (!form) { missing.push(profile.handle); continue; }
    rows.push([
      year, form.tinType, decryptTaxId(form.tinEncrypted, key), form.legalName, form.businessName || '',
      [form.address.line1, form.address.line2].filter(Boolean).join(' '), form.address.city, form.address.state, form.address.postalCode,
      earned.toFixed(2), form.tinMatch, profile.userId, profile.handle,
    ].map(csvCell).join(','));
  }
  const admin = getCurrentUser(req);
  addAuditLog(undefined, admin?.id || 'admin', admin?.displayName || 'Admin', 'CREATOR_TAX_EXPORT', `Exported ${rows.length - 1} creator 1099-NEC row(s) for ${year}${missing.length ? `; missing W-9: ${missing.join(', ')}` : ''}.`, { year, rows: rows.length - 1, missing });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="mutualpool-1099-nec-${year}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  if (missing.length) res.setHeader('X-Missing-W9', missing.join(','));
  res.send(rows.join('\n') + '\n');
});

// --- CREATORS PAGE: early-access requests from content creators (Creator Pools pilot) ---
let creatorInterests: any[] = [];
const CREATOR_PLATFORMS = new Set(['instagram', 'tiktok', 'youtube', 'other']);

app.post('/api/creators/interest', publicFormRateLimiter, (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const name = str(b.name, 120);
    const email = str(b.email, 200);
    const handle = str(b.handle, 120);
    if (!name || !handle || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'VALIDATION', message: 'Name, a valid email and your main handle are required.' });
    }
    const platforms = Array.isArray(b.platforms)
      ? Array.from(new Set(b.platforms.map(String).filter((p: string) => CREATOR_PLATFORMS.has(p)))).slice(0, 4)
      : [];
    const followers = Number(b.followers);
    const interest = {
      id: `cin_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      name,
      email,
      handle,
      platforms,
      followers: Number.isFinite(followers) && followers > 0 ? Math.min(Math.round(followers), 1_000_000_000) : undefined,
      niche: str(b.niche, 120),
      inUS: b.inUS === true,
      notes: str(b.notes, 3000),
      language: getHeaderValue(req, 'x-app-language') || 'en',
      submittedAt: new Date().toISOString(),
      status: 'NEW',
      // Creator Pools are not open yet: email them when they open.
      ...(creatorPoolsComingSoon() ? { notifyWhenLive: true } : {}),
    };
    creatorInterests.unshift(interest);
    requestFlush();
    if (creatorPoolsComingSoon()) {
      sendEmail({
        to: interest.email,
        kind: 'creator_waitlist_confirmation',
        subject: "You're on the Creator Pools waitlist",
        text: `Hi ${interest.name},\n\nThanks for your interest in hosting a Creator Pool on MutualPool.\n\nCreator Pools are coming soon. You don't need to do anything else: we'll email you at this address as soon as you can open your first pool.\n\nIn the meantime you can sign in and start your creator profile (choose your link and connect your accounts) from the Creators page.\n\nThe MutualPool team\n${appUrl()}/creators`,
        onChange: requestFlush,
      });
    }
    notifyAdmins({
      type: 'STATUS_CHANGE',
      title: '🎥 New creator early-access request',
      message: `${interest.name} (${interest.handle}${interest.platforms.length ? ` on ${interest.platforms.join(', ')}` : ''}${interest.followers ? `, ${interest.followers.toLocaleString()} followers` : ''}) asked to host a Creator Pool. Contact ${interest.email}.`,
      metadata: { creatorInterestId: interest.id },
    });
    console.log(`[Creator Interest] ${interest.id} ${interest.handle}`);
    res.json({ success: true, interest: { id: interest.id, submittedAt: interest.submittedAt }, comingSoon: creatorPoolsComingSoon() });
  } catch (err: any) {
    console.error('Error submitting creator interest:', err);
    res.status(500).json({ error: 'FAILED_TO_SUBMIT' });
  }
});

app.get('/api/admin/creator-interests', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) {
    return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  }
  res.json({ interests: creatorInterests });
});

app.get('/api/campaigns/advertiser-inquiries', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) {
    return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  }
  // Which inquiries are tied to an account (sent signed in, or a verified email match).
  const accountFor = (i: any) => users.find(u => u.id === i.userId) || users.find(u => u.emailVerified && u.email && u.email.trim().toLowerCase() === String(i.contactEmail || '').trim().toLowerCase());
  res.json({ inquiries: advertiserInquiries.map(i => { const u = accountFor(i); return { ...i, linkedAccount: u ? { id: u.id, name: u.displayName } : null }; }) });
});

// Whether the signed-in user may send gear designs for printing.
app.get('/api/advertiser/status', (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user || user.id === 'usr_guest') return res.json({ status: 'NONE', signedIn: false });
  res.json({ ...advertiserStatus(user, advertiserInquiries, checkIsAdmin(req)), signedIn: true });
});

// Admin approves or declines an advertiser inquiry.
app.post('/api/admin/advertiser-inquiries/:id/review', (req: Request, res: Response) => {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const inquiry = advertiserInquiries.find(i => i.id === req.params.id);
  if (!inquiry) return res.status(404).json({ error: 'NOT_FOUND', message: 'Inquiry not found.' });
  const decision = req.body?.decision;
  if (decision !== 'APPROVE' && decision !== 'DECLINE') return res.status(400).json({ error: 'INVALID_DECISION', message: 'Choose approve or decline.' });
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
  inquiry.status = decision === 'APPROVE' ? 'APPROVED' : 'DECLINED';
  inquiry.reviewedAt = new Date().toISOString();
  inquiry.reviewedBy = admin.id;
  if (note) inquiry.reviewNote = note; else delete inquiry.reviewNote;
  const approved = decision === 'APPROVE';
  const account = users.find(u => u.id === inquiry.userId) || users.find(u => u.emailVerified && u.email && u.email.trim().toLowerCase() === String(inquiry.contactEmail || '').trim().toLowerCase());
  const madeDesign = inquiry.brandKit ? syncInquiryDesign(inquiry, approved, account?.id) : null;
  saveAdvertiserInquiries(advertiserInquiries);
  addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any,
    `${decision === 'APPROVE' ? 'Approved' : 'Declined'} advertiser inquiry from ${inquiry.brandName} (${inquiry.contactEmail}).`, { advertiserInquiryId: inquiry.id });

  if (account) {
    createNotification({
      userId: account.id,
      type: 'STATUS_CHANGE',
      title: approved ? 'Your brand is approved to advertise' : 'Your campaign inquiry was not approved',
      message: approved
        ? `${inquiry.brandName} is approved. ${madeDesign ? 'The hoodie design you sent is now being prepared for print. You can add more gear in the Custom Gear Studio.' : 'You can now submit gear designs from the Custom Gear Studio.'}`
        : `We couldn't approve ${inquiry.brandName} for a campaign right now.${note ? ` ${note}` : ''}`,
      metadata: { advertiserInquiryId: inquiry.id },
    });
  }
  sendEmail({
    to: inquiry.contactEmail,
    kind: approved ? 'advertiser_approved' : 'advertiser_declined',
    subject: approved ? `${inquiry.brandName} is approved to advertise on MutualPool` : `Your MutualPool campaign inquiry`,
    text: approved
      ? `Hi ${inquiry.contactName || 'there'},\n\n${inquiry.brandName} is approved to run campaigns on MutualPool. ${madeDesign ? 'We have the hoodie design you sent and will check it before it goes to print. To add more gear, sign in with' : 'Sign in with'} this email address (${inquiry.contactEmail}) and open the Custom Gear Studio on the advertiser page to design your courier gear and submit it.\n\n${note ? `${note}\n\n` : ''}The MutualPool team\n${appUrl()}`
      : `Hi ${inquiry.contactName || 'there'},\n\nThanks for your interest in advertising with MutualPool. We aren't able to approve a campaign for ${inquiry.brandName} right now.${note ? `\n\n${note}` : ''}\n\nYou're welcome to send a new inquiry later.\n\nThe MutualPool team\n${appUrl()}`,
    onChange: requestFlush,
  });
  res.json({ inquiry: { ...inquiry, linkedAccount: account ? { id: account.id, name: account.displayName } : null } });
});

// --- FOURTHWALL PRINT-ON-DEMAND GEAR STORAGE & API ---
const GEAR_DESIGNS_FILE = path.join(DATA_DIR, 'gear_designs.json');

function loadGearDesigns(): GearDesignOrder[] {
  try {
    const raw = safeReadFile(GEAR_DESIGNS_FILE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('[Fourthwall] Error loading gear_designs.json:', err);
  }
  return IS_PRODUCTION ? [] : [...INITIAL_GEAR_DESIGNS];
}

let gearDesigns: GearDesignOrder[] = loadGearDesigns();

// The "Advertise with us" QR code on every apparel sleeve (left forearm) brings
// new advertisers to MutualPool. Its address is MutualPool's, tagged with the
// design (utm_content) so scans can be counted per design; only admins can
// point it elsewhere.
const APPAREL_SLEEVE_GEAR = new Set<string>(['WINDBREAKER', 'HOODIE', 'FLEET_POLO']);
function sleeveQrUrlFor(designId?: string): string {
  const q = new URLSearchParams({ ref: 'sleeve_qr', utm_source: 'apparel_sleeve', utm_medium: 'courier_qr', utm_campaign: 'advertise_with_us' });
  if (designId) q.set('utm_content', designId);
  return `${appUrl()}/?${q.toString()}`;
}
const SLEEVE_HEADLINE = 'ADVERTISE WITH US';
const SLEEVE_TAGLINE = 'SCAN SLEEVE TO VISIT SITE';
/**
 * Every apparel design prints "Advertise with us" and the QR code on the left
 * sleeve, pointing at MutualPool, with the MutualPool and Chris Bitoye Ventures
 * logos. Sponsors can't change or remove it; an admin's choices are kept.
 */
function lockSleeveQr(design: GearDesignOrder, adminChose: boolean): void {
  if (!APPAREL_SLEEVE_GEAR.has(design.gearType)) return;
  if (!design.zones || typeof design.zones !== 'object') design.zones = {};
  const current = design.zones.LEFT_SLEEVE;
  if (adminChose && current && typeof current === 'object') {
    if (!isPrintableQrUrl(current.qrCodeUrl)) current.qrCodeUrl = sleeveQrUrlFor(design.id);
    useStandardSleeve(current, true);
    return;
  }
  const z: GearDesignZoneConfig = current && typeof current === 'object'
    ? current
    : { zone: 'LEFT_SLEEVE', label: 'Left Sleeve Forearm (QR Code & "ADVERTISE WITH US")', sponsorMessage: SLEEVE_HEADLINE, fontSize: 'md', textColor: '#0f172a', badgeStyle: 'HIGH_VIS_BOX', active: true };
  z.active = true;
  z.sponsorMessage = SLEEVE_HEADLINE;
  z.subMessage = SLEEVE_TAGLINE;
  z.qrCodeEnabled = true;
  z.qrCodePosition = z.qrCodePosition || 'NEXT_TO_TEXT';
  z.qrCodeUrl = sleeveQrUrlFor(design.id);
  useStandardSleeve(z, false);
  design.zones.LEFT_SLEEVE = z;
}

/** MutualPool's standard sleeve art, unless an admin gave the sleeve other words or an AI design. */
function useStandardSleeve(z: GearDesignZoneConfig, adminChose: boolean): void {
  if (adminChose && (String(z.sponsorMessage || '').trim().toUpperCase() !== SLEEVE_HEADLINE || z.qrCodeEnabled === false || z.artDirection || z.illustrationId)) { delete z.brandSleeve; return; }
  z.brandSleeve = true;
  delete z.artDirection;
  delete z.illustrationId;
}

// Logos uploaded on the Partner Promo Apparel page. New uploads stay in memory
// for a day; one is saved when its inquiry is sent, and removed again once no
// inquiry or design uses it.
interface BrandLogoAsset { id: string; mimeType: 'image/webp'; width: number; height: number; bytes: number; dataBase64: string; createdAt: string }
let brandLogos: BrandLogoAsset[] = [];
const pendingBrandLogos = new Map<string, BrandLogoAsset>();
const PENDING_LOGO_MS = 24 * 60 * 60 * 1000;
const PENDING_LOGO_MAX = 80;
const findBrandLogo = (id: string) => brandLogos.find(l => l.id === id) || pendingBrandLogos.get(id);
setBrandLogoResolver(id => { const l = findBrandLogo(id); return l ? Buffer.from(l.dataBase64, 'base64') : null; });
/** Saves an uploaded logo for good; false when it is no longer there. */
function keepBrandLogo(id: string): boolean {
  if (brandLogos.some(l => l.id === id)) return true;
  const l = pendingBrandLogos.get(id);
  if (!l) return false;
  const used = new Set<string | undefined>(advertiserInquiries.map(i => i.brandKit?.logoId));
  for (const d of gearDesigns) for (const z of Object.values(d.zones || {})) used.add(z?.brandKit?.logoId);
  brandLogos = [...brandLogos.filter(x => used.has(x.id) || Date.now() - new Date(x.createdAt).getTime() < PENDING_LOGO_MS), l];
  pendingBrandLogos.delete(id);
  requestFlush();
  return true;
}

const backMessage = (k: BrandKit) => [k.messageTop, k.messageMain].filter(Boolean).join(' ') || k.brandName;
/** The print zones of a brand's hoodie. */
function brandKitZones(k: BrandKit): Record<string, GearDesignZoneConfig> {
  const base = { fontSize: 'lg' as const, textColor: '#ffffff', badgeStyle: 'NONE' as const, active: true, brandKit: k };
  return {
    FRONT_CHEST: { ...base, zone: 'FRONT_CHEST', label: 'Front: logo and brand name', sponsorMessage: k.brandName },
    ...(hasBackPrint(k) ? { BACK_FULL: { ...base, zone: 'BACK_FULL' as const, label: 'Back: message and contact details', sponsorMessage: backMessage(k), ...(k.websiteUrl ? { qrCodeEnabled: true, qrCodeUrl: k.websiteUrl } : {}) } } : {}),
  };
}
/** Keeps a zone's brand artwork only while it is valid and still matches the zone's words. */
function checkZoneBrandKit(z: GearDesignZoneConfig): void {
  if (z.zone !== 'LEFT_SLEEVE') delete z.brandSleeve;
  if (z.brandKit === undefined) return;
  const k = cleanBrandKit(z.brandKit);
  const words = k && (z.zone === 'FRONT_CHEST' ? k.brandName : z.zone === 'BACK_FULL' ? backMessage(k) : null);
  if (!k || !words || words !== String(z.sponsorMessage || '').trim() || z.artDirection || z.illustrationId) { delete z.brandKit; return; }
  if (k.logoId && !findBrandLogo(k.logoId)) delete k.logoId;
  z.brandKit = k;
  // The QR code printed is the kit's website.
  z.qrCodeEnabled = z.zone === 'BACK_FULL' && Boolean(k.websiteUrl);
  if (z.qrCodeEnabled) z.qrCodeUrl = k.websiteUrl;
}

/**
 * Approving a brand that sent its apparel details puts a hoodie with them in
 * the gear approval queue; withdrawing the approval takes it out again.
 */
function syncInquiryDesign(inquiry: any, approved: boolean, ownerUserId: string | undefined): GearDesignOrder | null {
  const existing = gearDesigns.find(d => d.id === inquiry.gearDesignId);
  const nowIso = new Date().toISOString();
  if (!approved) {
    if (existing?.status === 'PENDING_APPROVAL') {
      Object.assign(existing, { status: 'REJECTED', rejectedAt: nowIso, updatedAt: nowIso, adminNotes: 'The brand is not approved to advertise.' });
      saveGearDesigns();
    }
    return null;
  }
  if (existing) {
    if (existing.status === 'REJECTED') {
      Object.assign(existing, { status: 'PENDING_APPROVAL', submittedAt: nowIso, updatedAt: nowIso });
      delete existing.rejectedAt;
      delete existing.adminNotes;
      saveGearDesigns();
    }
    return existing;
  }
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === 'HOODIE')!;
  const setup = fourthwallSetups.find(x => x.id === 'HOODIE');
  const price = gearUnitPrice('HOODIE', setup);
  const quantity = Math.min(5000, Math.max(1, Math.floor(Number(inquiry.fleetSizeTarget) || 50)));
  const design: GearDesignOrder = {
    id: `gdes_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ...(ownerUserId ? { ownerUserId } : {}),
    campaignId: 'camp_ad_hoc_sponsor',
    campaignTitle: `${inquiry.brandName} Sponsored Fleet`,
    sponsorBrand: String(inquiry.brandName).slice(0, 120),
    sponsorContactEmail: inquiry.contactEmail,
    sponsorContactName: inquiry.contactName,
    gearType: 'HOODIE',
    gearName: item.name,
    baseColor: 'BLACK',
    quantity,
    unitCostUsd: price,
    totalEstimatedCostUsd: Math.round(price * quantity * 100) / 100,
    fourthwallUnitCostUsd: gearUnitCost('HOODIE', setup),
    zones: brandKitZones(inquiry.brandKit),
    status: 'PENDING_APPROVAL',
    submittedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  lockSleeveQr(design, false);
  gearDesigns.unshift(design);
  inquiry.gearDesignId = design.id;
  saveGearDesigns();
  return design;
}

// Partner Promo Apparel page (public): upload a logo, then see it on the hoodie.
app.post('/api/gear/brand-logo', brandLogoRateLimiter, async (req: Request, res: Response) => {
  const match = typeof req.body?.logo === 'string' ? req.body.logo.match(/^data:image\/(?:png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/i) : null;
  if (!match) return res.status(400).json({ error: 'INVALID_LOGO', message: 'Choose a PNG, JPG or WebP picture.' });
  const input = Buffer.from(match[1], 'base64');
  if (input.length > MAX_LOGO_BYTES) return res.status(413).json({ error: 'LOGO_TOO_LARGE', message: 'The logo must be smaller than 5 MB.' });
  try {
    const logo = await processLogo(input);
    const asset: BrandLogoAsset = {
      id: `blogo_${crypto.randomBytes(16).toString('hex')}`,
      mimeType: 'image/webp', width: logo.width, height: logo.height, bytes: logo.data.length,
      dataBase64: logo.data.toString('base64'),
      createdAt: new Date().toISOString(),
    };
    for (const [id, l] of pendingBrandLogos) {
      if (pendingBrandLogos.size >= PENDING_LOGO_MAX || Date.now() - new Date(l.createdAt).getTime() > PENDING_LOGO_MS) pendingBrandLogos.delete(id);
    }
    pendingBrandLogos.set(asset.id, asset);
    res.status(201).json({ logoId: asset.id, width: logo.width, height: logo.height, transparent: logo.transparent, dark: logo.dark, lowResolution: logo.lowResolution });
  } catch (err) {
    if (!(err instanceof LogoError)) console.error('[brand logo] failed:', err);
    res.status(400).json({ error: 'INVALID_LOGO', message: err instanceof LogoError ? err.message : 'That picture could not be read. Try saving it as a PNG.' });
  }
});

const asDataUrl = async (png: Buffer) => `data:image/webp;base64,${(await sharp(png).webp({ quality: 88 }).toBuffer()).toString('base64')}`;
async function brandPreviews(k: BrandKit) {
  const logo = k.logoId ? findBrandLogo(k.logoId) : undefined;
  const [front, back] = await Promise.all([
    renderBrandFront(k, logo ? Buffer.from(logo.dataBase64, 'base64') : null, { garment: 'BLACK', maxSide: 800 }),
    hasBackPrint(k) ? renderBrandBack(k, { garment: 'BLACK', maxSide: 1000 }) : null,
  ]);
  return { front: await asDataUrl(front.png), back: back ? await asDataUrl(back.png) : null };
}
app.post('/api/gear/brand-preview', brandPreviewRateLimiter, async (req: Request, res: Response) => {
  const kit = cleanBrandKit(req.body?.brandKit);
  if (!kit) return res.status(400).json({ error: 'BRAND_NAME_REQUIRED', message: 'Enter your brand name first.' });
  try {
    const logoMissing = Boolean(kit.logoId && !findBrandLogo(kit.logoId));
    res.json({
      ...(await brandPreviews(kit)),
      logoMissing,
      // Letters our print fonts don't have (they are left out of the artwork).
      unprintable: [kit.brandName, kit.messageTop, kit.messageMain, kit.location].some(x => x && !isPrintable(x)),
    });
  } catch (err) {
    console.error('[brand preview] failed:', err);
    res.status(500).json({ error: 'PREVIEW_FAILED', message: 'Could not draw the preview.' });
  }
});

// The same pictures for the admin reviewing an inquiry, plus the logo itself.
app.get('/api/admin/advertiser-inquiries/:id/artwork', async (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const kit = cleanBrandKit(advertiserInquiries.find(i => i.id === req.params.id)?.brandKit);
  if (!kit) return res.status(404).json({ error: 'NOT_FOUND', message: 'No apparel details on this inquiry.' });
  try {
    const logo = kit.logoId ? findBrandLogo(kit.logoId) : undefined;
    res.json({ ...(await brandPreviews(kit)), logo: logo ? `data:${logo.mimeType};base64,${logo.dataBase64}` : null });
  } catch (err) {
    console.error('[brand preview] failed:', err);
    res.status(500).json({ error: 'PREVIEW_FAILED', message: 'Could not draw the preview.' });
  }
});

// Sleeve QR scans: one aggregate document (totals per day and per design).
interface SleeveScanStats { id: 'sleeve_scans'; total: number; byDay: Record<string, number>; byDesign: Record<string, number>; untagged: number; updatedAt: string }
let sleeveScanStats: SleeveScanStats[] = [];
const recentSleeveScans = new Map<string, number>();
const SLEEVE_SCAN_REPEAT_MS = 12 * 60 * 60 * 1000;
function sleeveStats(): SleeveScanStats {
  if (!sleeveScanStats[0]) sleeveScanStats = [{ id: 'sleeve_scans', total: 0, byDay: {}, byDesign: {}, untagged: 0, updatedAt: new Date().toISOString() }];
  return sleeveScanStats[0];
}

// AI illustrations made in Gear Studio (src/server/gearIllustration.ts), one
// document each (WebP, a few hundred KB). Ones no design uses are removed
// after 14 days.
interface GearIllustrationAsset {
  id: string;
  ownerUserId: string;
  gearType: string;
  zone: string;
  garment: GearColor;
  idea: string;
  prompt: string;
  model: string;
  clash: number;
  mimeType: 'image/webp';
  width: number;
  height: number;
  bytes: number;
  dataBase64: string;
  createdAt: string;
}
let gearIllustrations: GearIllustrationAsset[] = [];
setIllustrationResolver(id => {
  const a = gearIllustrations.find(x => x.id === id);
  return a ? Buffer.from(a.dataBase64, 'base64') : null;
});
const ILLUSTRATION_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
/** Illustrations per user per 24 hours: approved advertisers, others, admins. */
const ILLUSTRATION_DAILY = { approved: 24, other: 6, admin: 80 };

/** The illustration id if it exists and this user may use it (theirs, or any for admins). */
function usableIllustrationId(raw: unknown, userId: string | undefined, isAdmin: boolean): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const a = gearIllustrations.find(x => x.id === raw);
  return a && (isAdmin || (userId && a.ownerUserId === userId)) ? a.id : undefined;
}

function pruneGearIllustrations(now = Date.now()): void {
  const used = new Set<string>();
  for (const d of gearDesigns) for (const z of Object.values(d.zones || {})) if (z?.illustrationId) used.add(z.illustrationId);
  const before = gearIllustrations.length;
  gearIllustrations = gearIllustrations.filter(a => used.has(a.id) || now - new Date(a.createdAt).getTime() < ILLUSTRATION_KEEP_MS);
  if (gearIllustrations.length !== before) requestFlush();
}
// Gear type -> Fourthwall product template (Admin > Fourthwall setup).
let fourthwallSetups: FourthwallGearSetup[] = [];

// The real Fourthwall API when FOURTHWALL_API_USERNAME/PASSWORD are set. In
// DEMO_MODE without them, an offline stand-in (nothing is ordered or charged).
let demoFourthwall: FourthwallApi | null = null;
function fourthwallApi(): FourthwallApi | null {
  const config = fourthwallConfigFromEnv();
  if (config) return createFourthwallClient(config);
  if (DEMO_MODE) return (demoFourthwall ||= createDemoFourthwall());
  return null;
}
const FOURTHWALL_NOT_SET_UP = 'Fourthwall is not connected. Set FOURTHWALL_API_USERNAME and FOURTHWALL_API_PASSWORD (Fourthwall > Settings > For developers > Open API).';
const fourthwallMessage = (err: unknown) => (err instanceof FourthwallApiError ? err.message : 'Fourthwall request failed.');

function saveGearDesigns(): void {
  if (isPersistenceEnabled()) {
    requestFlush();
    return;
  }
  try {
    safeWriteFile(GEAR_DESIGNS_FILE, JSON.stringify(gearDesigns, null, 2));
  } catch (err) {
    console.error('[Fourthwall] Error saving gear_designs.json:', err);
  }
}

// 1. Get Fourthwall Base Apparel Catalog
app.get(['/api/fourthwall/catalog', '/fourthwall/catalog'], (req: Request, res: Response) => {
  // Once an admin has set up any gear in Fourthwall setup, sponsors are only
  // offered gear types and colors that can actually be made. null = nothing
  // set up yet (the studio then shows the whole catalog).
  const availability = fourthwallSetups.length
    ? Object.fromEntries(fourthwallSetups.map(s => {
        const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === s.id);
        return [s.id, (item?.availableColors || []).filter(c => s.colorMap[c])];
      }).filter(([, colors]) => (colors as string[]).length > 0))
    : null;
  res.json({
    catalog: FOURTHWALL_GEAR_CATALOG,
    // MutualPool's price per unit for each gear type (Fourthwall's cost stays here).
    prices: gearPrices(FOURTHWALL_GEAR_CATALOG.map(c => c.type), fourthwallSetups),
    availability,
  });
});

// Sponsors see their own designs; admins see all. Raw Fourthwall API responses stay server-side.
function toDesignView(design: GearDesignOrder, req?: Request): GearDesignOrder {
  const { fourthwallRawResponse: _raw, fourthwallOrderedBy: _by, ...rest } = design;
  // What MutualPool pays Fourthwall is for admins only.
  if (!req || !checkIsAdmin(req)) {
    delete (rest as Partial<GearDesignOrder>).fourthwallUnitCostUsd;
    delete (rest as Partial<GearDesignOrder>).fourthwallOrderCostUsd;
  }
  return rest as GearDesignOrder;
}

function canViewDesign(req: Request, design: GearDesignOrder): boolean {
  const user = getCurrentUser(req);
  return checkIsAdmin(req) || Boolean(user && design.ownerUserId === user.id);
}

// 2. List Sponsored Gear Designs
app.get(['/api/fourthwall/designs', '/fourthwall/designs'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  const { status, sponsorBrand, campaignId } = req.query;
  let results = gearDesigns.filter(d => canViewDesign(req, d));

  if (status && typeof status === 'string') {
    results = results.filter(d => d.status === status);
  }
  if (sponsorBrand && typeof sponsorBrand === 'string') {
    results = results.filter(d => d.sponsorBrand.toLowerCase().includes(sponsorBrand.toLowerCase()));
  }
  if (campaignId && typeof campaignId === 'string') {
    results = results.filter(d => d.campaignId === campaignId);
  }

  res.json({
    designs: results.map(d => toDesignView(d, req)),
    total: results.length,
  });
});

// 3. Create or update a draft gear design (owner only, DRAFT/REJECTED designs only)
app.post(['/api/fourthwall/designs', '/fourthwall/designs'], (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    }
    const designData = req.body as Partial<GearDesignOrder>;
    if (!designData.sponsorBrand || !designData.gearType || typeof designData.sponsorBrand !== 'string' || designData.sponsorBrand.length > 120) {
      return res.status(400).json({ error: 'sponsorBrand and gearType are required' });
    }

    const catalogItem = FOURTHWALL_GEAR_CATALOG.find(c => c.type === designData.gearType);
    if (!catalogItem) {
      return res.status(400).json({ error: 'Unknown gearType' });
    }
    // Once gear is set up for Fourthwall, only gear and colors that can be made.
    if (fourthwallSetups.length) {
      const setup = fourthwallSetups.find(s => s.id === catalogItem.type);
      if (!setup) return res.status(400).json({ error: 'GEAR_NOT_AVAILABLE', message: `${catalogItem.name} isn't available yet.` });
      if (!setup.colorMap[designData.baseColor || 'NEON_LIME']) return res.status(400).json({ error: 'COLOR_NOT_AVAILABLE', message: `${catalogItem.name} isn't available in that color.` });
    }
    const qty = Math.floor(Number(designData.quantity) || 50);
    if (qty < 1 || qty > 5000) {
      return res.status(400).json({ error: 'quantity must be between 1 and 5000' });
    }
    let zonesJson = '{}';
    if (designData.zones !== undefined) {
      if (!designData.zones || typeof designData.zones !== 'object' || Array.isArray(designData.zones)) {
        return res.status(400).json({ error: 'zones must be an object' });
      }
      zonesJson = JSON.stringify(designData.zones);
      if (zonesJson.length > 200_000 || /\[\s*\[/.test(zonesJson)) {
        return res.status(400).json({ error: 'zones is too large or contains nested arrays' });
      }
    }
    const gearSetup = fourthwallSetups.find(s => s.id === catalogItem.type);
    const unitPrice = gearUnitPrice(catalogItem.type, gearSetup);

    const existing = designData.id ? gearDesigns.find(d => d.id === designData.id) : undefined;
    if (existing) {
      if (existing.ownerUserId !== user.id) {
        return res.status(403).json({ error: 'You can only edit your own designs.' });
      }
      if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
        return res.status(400).json({ error: 'Only draft or rejected designs can be edited.' });
      }
    }

    const nowIso = new Date().toISOString();
    const design: GearDesignOrder = {
      id: existing?.id || `gdes_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      ownerUserId: user.id,
      campaignId: designData.campaignId || 'camp_ad_hoc_sponsor',
      campaignTitle: designData.campaignTitle || `${designData.sponsorBrand} Sponsored Fleet`,
      sponsorBrand: designData.sponsorBrand,
      sponsorContactEmail: designData.sponsorContactEmail || user.email,
      sponsorContactName: designData.sponsorContactName || designData.sponsorBrand,
      gearType: designData.gearType,
      gearName: catalogItem.name,
      baseColor: designData.baseColor || 'NEON_LIME',
      quantity: qty,
      unitCostUsd: unitPrice,
      totalEstimatedCostUsd: Math.round(unitPrice * qty * 100) / 100,
      fourthwallUnitCostUsd: gearUnitCost(catalogItem.type, gearSetup),
      zones: JSON.parse(zonesJson),
      status: 'DRAFT',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    // AI art direction is re-checked here: only known templates, fonts, icons
    // and readable colors are stored, whatever the browser sent.
    for (const z of Object.values(design.zones || {})) {
      if (!z || typeof z !== 'object') continue;
      if (z.illustrationId !== undefined && !usableIllustrationId(z.illustrationId, user.id, checkIsAdmin(req))) delete z.illustrationId;
      checkZoneBrandKit(z);
      if (!z.artDirection) continue;
      const spec = sanitizeArtSpec(z.artDirection, z, design.baseColor);
      if (spec) z.artDirection = spec; else delete z.artDirection;
    }
    lockSleeveQr(design, checkIsAdmin(req));

    if (existing) {
      Object.assign(existing, design);
    } else {
      gearDesigns.unshift(design);
    }

    saveGearDesigns();
    res.status(201).json({ success: true, design: toDesignView(existing || design, req) });
  } catch (err: any) {
    console.error('[Fourthwall] Error creating gear design:', err);
    res.status(500).json({ error: 'Failed to create gear design' });
  }
});

// 4. Submit Gear Design for Admin Approval (owner only)
app.post(['/api/fourthwall/designs/:id/submit', '/fourthwall/designs/:id/submit'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design || design.ownerUserId !== user.id) {
    return res.status(404).json({ error: 'Gear design not found' });
  }
  if (design.status !== 'DRAFT' && design.status !== 'REJECTED') {
    return res.status(400).json({ error: 'Only draft or rejected designs can be submitted.' });
  }
  const approval = advertiserStatus(user, advertiserInquiries, checkIsAdmin(req));
  if (approval.status !== 'APPROVED') {
    return res.status(403).json({
      error: 'ADVERTISER_NOT_APPROVED',
      status: approval.status,
      message: approval.status === 'PENDING'
        ? 'Your campaign inquiry is being reviewed. You can submit gear designs once MutualPool approves your brand.'
        : 'Submit a campaign inquiry first. You can submit gear designs once MutualPool approves your brand.',
    });
  }

  design.status = 'PENDING_APPROVAL';
  design.submittedAt = new Date().toISOString();
  design.updatedAt = new Date().toISOString();
  saveGearDesigns();

  res.json({
    success: true,
    design: toDesignView(design, req),
    message: 'Gear design submitted for review. Once approved, MutualPool sends it to print.',
  });
});

// 5. Admin approves a design: its artwork is rendered and a hidden Fourthwall
// product is created (free). The paid order is a separate step (5c).
const designsBeingDispatched = new Set<string>();
app.post(['/api/fourthwall/designs/:id/approve', '/fourthwall/designs/:id/approve'], async (req: Request, res: Response) => {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) {
    return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  }
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design) {
    return res.status(404).json({ error: 'Gear design not found' });
  }
  if (design.status !== 'PENDING_APPROVAL' && design.status !== 'DRAFT') {
    return res.status(400).json({ error: `Design is ${String(design.status).toLowerCase()} and can't be approved again.` });
  }
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === design.gearType);
  const setup = fourthwallSetups.find(x => x.id === design.gearType);
  const problem = productProblem(design, item, setup);
  if (problem) return res.status(409).json({ error: 'NOT_READY', message: problem });
  if (designsBeingDispatched.has(design.id)) {
    return res.status(409).json({ error: 'BUSY', message: 'This design is already being sent to Fourthwall.' });
  }

  designsBeingDispatched.add(design.id);
  try {
    const owner = users.find(u => u.id === design.ownerUserId);
    lockSleeveQr(design, Boolean(owner && (owner.isAdmin || isAdminRole(owner.role))));
    const product = await createProductForDesign(api, design, item!, setup!);
    const { adminNotes } = req.body || {};
    design.status = 'APPROVED';
    design.approvedAt = new Date().toISOString();
    design.adminNotes = (typeof adminNotes === 'string' ? adminNotes.slice(0, 2000) : '') || 'Approved.';
    design.fourthwallProductId = product.productId;
    design.fourthwallColorName = product.colorName;
    design.fourthwallMockups = product.mockups;
    design.fourthwallError = undefined;
    design.updatedAt = new Date().toISOString();
    saveGearDesigns();
    addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any,
      `Approved gear design ${design.id} (${design.sponsorBrand} ${design.gearName}); Fourthwall product ${product.productId} created.`,
      { designId: design.id, fourthwallProductId: product.productId });
    if (design.ownerUserId && design.ownerUserId !== admin.id) {
      createNotification({ userId: design.ownerUserId, type: 'STATUS_CHANGE', title: 'Your gear design is approved', message: `Your ${design.gearName} design for ${design.sponsorBrand} is approved. MutualPool will send it to print and let you know when it's on its way.`, metadata: { designId: design.id } });
    }
    res.json({
      success: true,
      design: toDesignView(design, req),
      message: 'Design approved. The Fourthwall product is ready (hidden from your shop). Place the order from Admin > Gear approvals.',
    });
  } catch (err: any) {
    console.error('[Fourthwall] Approval error:', err);
    design.fourthwallError = fourthwallMessage(err);
    design.updatedAt = new Date().toISOString();
    saveGearDesigns();
    res.status(502).json({ error: 'FOURTHWALL_ERROR', message: `Couldn't create the Fourthwall product: ${fourthwallMessage(err)}` });
  } finally {
    designsBeingDispatched.delete(design.id);
  }
});

// 5b. Sizes the approved product comes in (for the order form).
app.get(['/api/fourthwall/designs/:id/order-options', '/fourthwall/designs/:id/order-options'], async (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design) return res.status(404).json({ error: 'Gear design not found' });
  if (!design.fourthwallProductId || !design.fourthwallColorName) return res.status(409).json({ error: 'NOT_APPROVED', message: 'Approve the design first.' });
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  try {
    const product = await api.getProduct(design.fourthwallProductId);
    const setup = fourthwallSetups.find(x => x.id === design.gearType);
    res.json({
      sizes: sizesForColor(product, design.fourthwallColorName).map(v => v.size),
      colorName: design.fourthwallColorName,
      plannedUnits: design.quantity,
      minimumOrder: setup?.minimumOrder ?? null,
      live: api.live,
    });
  } catch (err) {
    res.status(502).json({ error: 'FOURTHWALL_ERROR', message: fourthwallMessage(err) });
  }
});

function gearOrderRequest(design: GearDesignOrder, body: any, product: Awaited<ReturnType<FourthwallApi['getProduct']>>) {
  const shipTo = parseShipTo(body?.shipTo);
  if ('error' in shipTo) return { error: shipTo.error };
  const sized = orderItems(product, design.fourthwallColorName!, body?.sizes && typeof body.sizes === 'object' ? body.sizes : {});
  if ('error' in sized) return { error: sized.error };
  return { request: externalOrderRequest(design, sized.items, shipTo), units: sized.units, shipTo };
}

// 5c. Price check: Fourthwall's cost for these sizes shipped to this address.
app.post(['/api/fourthwall/designs/:id/order-quote', '/fourthwall/designs/:id/order-quote'], async (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design) return res.status(404).json({ error: 'Gear design not found' });
  if (!design.fourthwallProductId || !design.fourthwallColorName) return res.status(409).json({ error: 'NOT_APPROVED', message: 'Approve the design first.' });
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  try {
    const product = await api.getProduct(design.fourthwallProductId);
    const built = gearOrderRequest(design, req.body, product);
    if ('error' in built) return res.status(400).json({ error: 'INVALID_ORDER', message: built.error });
    const check = await api.validateExternalOrder(built.request!);
    const c = check.estimatedCosts;
    res.json({
      valid: Boolean(check.valid),
      problems: (check.errors || []).map(explainOrderProblem),
      units: built.units,
      costs: c ? { manufacturingUsd: moneyValue(c.manufacturingCost), fulfillmentUsd: moneyValue(c.fulfillmentFee), shippingUsd: moneyValue(c.shippingCost), totalUsd: moneyValue(c.totalCreatorCost) } : null,
      // What the sponsor pays for these units against Fourthwall's price.
      sponsor: c ? orderMargin(design, built.units!, moneyValue(c.totalCreatorCost)) : null,
      delivery: check.estimatedDelivery || null,
      live: api.live,
    });
  } catch (err) {
    res.status(502).json({ error: 'FOURTHWALL_ERROR', message: fourthwallMessage(err) });
  }
});

// 5d. Place the order. Fourthwall charges the shop's payment method. The
// client must send back the total it showed the admin (confirmTotalUsd); if
// Fourthwall's price has changed since, nothing is ordered.
app.post(['/api/fourthwall/designs/:id/order', '/fourthwall/designs/:id/order'], async (req: Request, res: Response) => {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design) return res.status(404).json({ error: 'Gear design not found' });
  if (design.fourthwallOrderId) return res.status(409).json({ error: 'ALREADY_ORDERED', message: `Already ordered (Fourthwall order ${design.fourthwallOrderNumber}).` });
  if (design.status !== 'APPROVED' || !design.fourthwallProductId || !design.fourthwallColorName) return res.status(409).json({ error: 'NOT_APPROVED', message: 'Approve the design first.' });
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  if (designsBeingDispatched.has(design.id)) return res.status(409).json({ error: 'BUSY', message: 'This order is already being placed.' });
  const confirmTotal = Number(req.body?.confirmTotalUsd);
  if (!Number.isFinite(confirmTotal) || confirmTotal <= 0) return res.status(400).json({ error: 'CONFIRM_TOTAL_REQUIRED', message: 'Check the price first.' });

  designsBeingDispatched.add(design.id);
  try {
    const product = await api.getProduct(design.fourthwallProductId);
    const built = gearOrderRequest(design, req.body, product);
    if ('error' in built) return res.status(400).json({ error: 'INVALID_ORDER', message: built.error });
    // An earlier attempt whose answer was lost may have gone through.
    if (design.fourthwallOrderPlacing) {
      const earlier = await api.getExternalOrder(FOURTHWALL_EXTERNAL_SOURCE, design.id);
      if (earlier) {
        recordOrder(design, earlier);
        saveGearDesigns();
        return res.json({ success: true, design: toDesignView(design, req), message: `Fourthwall already has this order (${design.fourthwallOrderNumber}); nothing new was ordered.` });
      }
    }
    const check = await api.validateExternalOrder(built.request!);
    if (!check.valid) return res.status(400).json({ error: 'INVALID_ORDER', message: (check.errors || []).map(explainOrderProblem).join(' ') || 'Fourthwall rejected the order.' });
    const total = moneyValue(check.estimatedCosts?.totalCreatorCost);
    if (Math.abs(total - confirmTotal) > 0.009) {
      return res.status(409).json({ error: 'PRICE_CHANGED', message: `Fourthwall's price is now $${total.toFixed(2)} (you approved $${confirmTotal.toFixed(2)}). Check it and try again.`, totalUsd: total });
    }
    design.fourthwallOrderPlacing = true;
    design.fourthwallOrderedBy = admin.id;
    design.fourthwallOrderUnits = built.units;
    design.fourthwallOrderSizes = Object.fromEntries(Object.entries(req.body?.sizes || {}).filter(([, q]) => Number(q) > 0).map(([k, q]) => [k, Number(q)]));
    design.fourthwallShipToSummary = `${built.shipTo!.firstName} ${built.shipTo!.lastName}, ${built.shipTo!.city}${built.shipTo!.state ? `, ${built.shipTo!.state}` : ''} ${built.shipTo!.country}`;
    design.fourthwallOrderCostUsd = confirmTotal;
    design.updatedAt = new Date().toISOString();
    if (!(await persistNow())) {
      design.fourthwallOrderPlacing = false;
      return res.status(503).json({ error: 'SAVE_FAILED', message: 'Could not save before ordering. Nothing was ordered; try again.' });
    }
    const result = await placeOrderOnce(api, design, built.request!);
    if (result.ok === false) {
      const failed = result as Extract<typeof result, { ok: false }>;
      if (!failed.unclear) design.fourthwallOrderPlacing = false;
      design.fourthwallError = failed.message;
      design.updatedAt = new Date().toISOString();
      saveGearDesigns();
      if (failed.unclear) reportIncident('error', 'fourthwall_order_unconfirmed', `Fourthwall order for gear design ${design.id} was not confirmed: ${failed.message}`, { designId: design.id });
      return res.status(failed.status).json({ error: failed.unclear ? 'ORDER_UNCONFIRMED' : 'ORDER_REFUSED', message: failed.message });
    }
    recordOrder(design, (result as Extract<typeof result, { ok: true }>).order);
    if (design.ownerUserId && design.ownerUserId !== admin.id) {
      createNotification({ userId: design.ownerUserId, type: 'STATUS_CHANGE', title: 'Your gear is being printed', message: `${built.units} ${design.gearName} for ${design.sponsorBrand} went to print. We'll let you know when it ships.`, metadata: { designId: design.id } });
    }
    saveGearDesigns();
    addAuditLog(undefined, admin.id, admin.displayName, 'PAYOUT_EXECUTED' as any,
      `Ordered ${built.units} x ${design.gearName} for ${design.sponsorBrand} from Fourthwall (order ${design.fourthwallOrderNumber}, $${(design.fourthwallOrderCostUsd || 0).toFixed(2)}).`,
      { designId: design.id, fourthwallOrderId: design.fourthwallOrderId });
    res.json({ success: true, design: toDesignView(design, req), message: `Fourthwall order ${design.fourthwallOrderNumber} placed.` });
  } catch (err) {
    console.error('[Fourthwall] Order error:', err);
    res.status(502).json({ error: 'FOURTHWALL_ERROR', message: fourthwallMessage(err) });
  } finally {
    designsBeingDispatched.delete(design.id);
  }
});

// 5e. Ask Fourthwall for the order's current status (if a webhook was missed).
app.post(['/api/fourthwall/designs/:id/refresh-status', '/fourthwall/designs/:id/refresh-status'], async (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design) return res.status(404).json({ error: 'Gear design not found' });
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  try {
    if (!design.fourthwallOrderId) {
      // An order whose answer was lost: see whether Fourthwall has it.
      if (!design.fourthwallOrderPlacing) return res.status(409).json({ error: 'NOT_ORDERED', message: 'No order has been placed for this design.' });
      const found = await api.getExternalOrder(FOURTHWALL_EXTERNAL_SOURCE, design.id);
      if (found) recordOrder(design, found);
      else { design.fourthwallOrderPlacing = false; design.fourthwallError = 'Fourthwall has no order for this design. Nothing was charged; you can place it again.'; }
    } else {
      const order = await api.getOrder(design.fourthwallOrderId);
      applyOrderStatus(design, order.status, order.updatedAt);
    }
    design.updatedAt = new Date().toISOString();
    saveGearDesigns();
    res.json({ design: toDesignView(design, req) });
  } catch (err) {
    res.status(502).json({ error: 'FOURTHWALL_ERROR', message: fourthwallMessage(err) });
  }
});

// 5f. Fourthwall setup: which Fourthwall product each gear type is printed on.
app.get('/api/admin/fourthwall/setup', (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const api = fourthwallApi();
  res.json({
    connected: Boolean(api),
    live: Boolean(api?.live),
    webhookSecretSet: Boolean(process.env.FOURTHWALL_WEBHOOK_SECRET),
    gear: FOURTHWALL_GEAR_CATALOG.map(item => ({
      type: item.type,
      name: item.name,
      zones: item.supportedZones.map(z => ({ zone: z.zone, label: z.label })),
      colors: item.availableColors,
      setup: fourthwallSetups.find(x => x.id === item.type) || null,
      pricing: (() => {
        const setup = fourthwallSetups.find(x => x.id === item.type);
        return {
          unitCostUsd: gearUnitCost(item.type, setup),
          costIsEstimate: !setup?.unitCostUsd,
          sponsorPriceUsd: gearUnitPrice(item.type, setup),
          priceIsDefault: !setup?.sponsorPriceUsd,
          markupPct: Math.round(GEAR_MARKUP * 100),
        };
      })(),
    })),
  });
});

app.get('/api/admin/fourthwall/templates', async (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
  const page = Math.min(50, Math.max(1, Number(req.query.page) || 1));
  try {
    const found = await api.searchTemplates(q, page);
    res.json({
      total: found.total,
      page,
      results: found.results.filter(t => t.supportsBackendRendering !== false).map(t => ({
        productId: t.productId, name: t.name, brand: t.brand, category: t.category, thumbnail: t.thumbnail,
        basePriceUsd: t.basePrice ? moneyValue(t.basePrice) : null, productionMethod: t.productionMethod,
      })),
    });
  } catch (err) {
    res.status(502).json({ error: 'FOURTHWALL_ERROR', message: fourthwallMessage(err) });
  }
});

app.post('/api/admin/fourthwall/setup/:gearType', async (req: Request, res: Response) => {
  const admin = getCurrentUser(req);
  if (!admin || !checkIsAdmin(req)) return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === req.params.gearType);
  if (!item) return res.status(404).json({ error: 'Unknown gear type' });
  const api = fourthwallApi();
  if (!api) return res.status(503).json({ error: 'FOURTHWALL_NOT_CONFIGURED', message: FOURTHWALL_NOT_SET_UP });
  const existing = fourthwallSetups.find(x => x.id === item.type);
  const unitCostIn = parsePriceInput(req.body?.unitCostUsd);
  const sponsorPriceIn = parsePriceInput(req.body?.sponsorPriceUsd);
  if (unitCostIn === 'invalid' || sponsorPriceIn === 'invalid') return res.status(400).json({ error: 'INVALID_PRICE', message: 'Enter an amount between $0.01 and $1,000, or leave it empty.' });
  const pricingOnly = (unitCostIn !== undefined || sponsorPriceIn !== undefined) && req.body?.templateId === undefined && req.body?.zoneRegions === undefined && req.body?.colorMap === undefined;
  if (pricingOnly) {
    if (!existing) return res.status(400).json({ error: 'TEMPLATE_REQUIRED', message: 'Choose a Fourthwall product first.' });
    const next: FourthwallGearSetup = { ...existing, updatedAt: new Date().toISOString(), updatedBy: admin.id };
    if (unitCostIn !== undefined) { if (unitCostIn === null) delete next.unitCostUsd; else next.unitCostUsd = unitCostIn; }
    if (sponsorPriceIn !== undefined) { if (sponsorPriceIn === null) delete next.sponsorPriceUsd; else next.sponsorPriceUsd = sponsorPriceIn; }
    const cost = gearUnitCost(item.type, next);
    const price = gearUnitPrice(item.type, next);
    if (price <= cost) return res.status(400).json({ error: 'PRICE_BELOW_COST', message: `The sponsor price ($${price.toFixed(2)}) must be more than our cost ($${cost.toFixed(2)}).` });
    fourthwallSetups = [...fourthwallSetups.filter(x => x.id !== item.type), next];
    requestFlush();
    addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any,
      `Set ${item.name} pricing: our cost $${cost.toFixed(2)}/unit, sponsor price $${price.toFixed(2)}/unit.`, { gearType: item.type, unitCostUsd: cost, sponsorPriceUsd: price });
    return res.json({ setup: next });
  }
  const templateId = typeof req.body?.templateId === 'string' ? req.body.templateId.trim().slice(0, 100) : existing?.templateId;
  if (!templateId) return res.status(400).json({ error: 'TEMPLATE_REQUIRED', message: 'Choose a Fourthwall product.' });
  try {
    const template = await api.getTemplate(templateId);
    if (template.supportsBackendRendering === false) return res.status(400).json({ error: 'NOT_SUPPORTED', message: `Fourthwall can't print designs on "${template.name}" through the API. Choose another product.` });
    const setup = suggestSetup(item, template);
    // Keep the admin's earlier choices when the template is unchanged.
    if (existing && existing.templateId === template.productId) {
      setup.zoneRegions = Object.fromEntries(Object.entries(existing.zoneRegions).filter(([, r]) => setup.regions.some(x => x.region === r)));
      setup.colorMap = Object.fromEntries(Object.entries(existing.colorMap).filter(([, c]) => setup.templateColors.includes(c as string)));
      if (existing.unitCostUsd) setup.unitCostUsd = existing.unitCostUsd;
      if (existing.sponsorPriceUsd) setup.sponsorPriceUsd = existing.sponsorPriceUsd;
    } else {
      // A new product: start from Fourthwall's price for it (dearest size).
      const fwCost = templateUnitCost(template, Object.values(setup.colorMap) as string[]);
      if (fwCost) setup.unitCostUsd = fwCost;
    }
    const problem = applySetupOverrides(setup, { zoneRegions: req.body?.zoneRegions, colorMap: req.body?.colorMap }, item);
    if (problem) return res.status(400).json({ error: 'INVALID_SETUP', message: problem });
    const saved: FourthwallGearSetup = { ...setup, updatedAt: new Date().toISOString(), updatedBy: admin.id };
    fourthwallSetups = [...fourthwallSetups.filter(x => x.id !== item.type), saved];
    requestFlush();
    addAuditLog(undefined, admin.id, admin.displayName, 'CAMPAIGN_STATUS_CHANGED' as any,
      `Set the Fourthwall product for ${item.name}: ${template.name} (${template.productId}).`, { gearType: item.type, templateId: template.productId });
    res.json({ setup: saved });
  } catch (err) {
    const status = err instanceof FourthwallApiError && err.status === 404 ? 404 : 502;
    res.status(status).json({ error: 'FOURTHWALL_ERROR', message: status === 404 ? 'Fourthwall has no product template with that id.' : fourthwallMessage(err) });
  }
});

// 6. Admin Rejects Gear Design
app.post(['/api/fourthwall/designs/:id/reject', '/fourthwall/designs/:id/reject'], (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) {
    return res.status(403).json({ error: 'Access denied. Administrator role required.' });
  }
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design) {
    return res.status(404).json({ error: 'Gear design not found' });
  }
  if (design.status !== 'PENDING_APPROVAL') {
    return res.status(400).json({ error: 'Only designs awaiting approval can be rejected.' });
  }

  const { adminNotes } = req.body || {};
  design.status = 'REJECTED';
  design.rejectedAt = new Date().toISOString();
  design.adminNotes = (typeof adminNotes === 'string' ? adminNotes.slice(0, 2000) : '') || 'Design requires adjustments to comply with courier safety guidelines.';
  design.updatedAt = new Date().toISOString();
  saveGearDesigns();
  if (design.ownerUserId) {
    createNotification({ userId: design.ownerUserId, type: 'STATUS_CHANGE', title: 'Your gear design needs changes', message: `Your ${design.gearName} design for ${design.sponsorBrand} wasn't approved yet: ${design.adminNotes} Update it in the Custom Gear Studio and submit it again.`, metadata: { designId: design.id } });
  }

  res.json({
    success: true,
    design: toDesignView(design, req),
    message: 'Gear design marked as rejected with feedback.',
  });
});

// 7. Get Single Gear Design (owner or admin)
app.get(['/api/fourthwall/designs/:id', '/fourthwall/designs/:id'], (req: Request, res: Response) => {
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design || !canViewDesign(req, design)) {
    return res.status(404).json({ error: 'Gear design not found' });
  }
  res.json({ design: toDesignView(design, req) });
});

// ---- AI art direction for sponsor apparel (src/server/gearArtDirector.ts) ----

const GEAR_COLORS: GearColor[] = ['BLACK', 'NAVY', 'NEON_LIME', 'STEALTH_CHARCOAL', 'SAFETY_ORANGE', 'WHITE'];

// The print area size for a zone: the Fourthwall template's, else the catalog's.
function gearZonePixels(gearType: string, zone: string): { width: number; height: number } {
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === gearType);
  const setup = fourthwallSetups.find(s => s.id === gearType);
  const region = setup?.zoneRegions?.[zone as GearPrintZone];
  const fromSetup = region ? setup?.regionSizes?.[region] : undefined;
  return fromSetup || catalogZonePixels(item?.supportedZones.find(z => z.zone === zone)?.dimensions) || { width: 1800, height: 1800 };
}

// Only the fields the artwork uses, cleaned.
function cleanGearZone(raw: any, label: string, who?: { userId?: string; isAdmin: boolean }): GearDesignZoneConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const sponsorMessage = text(raw.sponsorMessage, 120);
  if (!sponsorMessage) return null;
  const zone: GearDesignZoneConfig = {
    zone: raw.zone,
    label,
    sponsorMessage,
    subMessage: text(raw.subMessage, 160),
    fontSize: ['sm', 'md', 'lg', 'xl'].includes(raw.fontSize) ? raw.fontSize : 'md',
    textColor: typeof raw.textColor === 'string' ? raw.textColor.slice(0, 9) : '#000000',
    badgeStyle: ['NONE', 'OUTLINED', 'HIGH_VIS_BOX', 'REFLECTIVE_SHIELD'].includes(raw.badgeStyle) ? raw.badgeStyle : 'NONE',
    active: true,
    qrCodeEnabled: raw.qrCodeEnabled === true,
    qrCodeUrl: typeof raw.qrCodeUrl === 'string' ? raw.qrCodeUrl.slice(0, 500) : undefined,
    qrCodePosition: ['NEXT_TO_TEXT', 'ABOVE_TEXT', 'BELOW_TEXT'].includes(raw.qrCodePosition) ? raw.qrCodePosition : 'NEXT_TO_TEXT',
    ...(raw.artDirection ? { artDirection: raw.artDirection } : {}),
    ...(who && usableIllustrationId(raw.illustrationId, who.userId, who.isAdmin) ? { illustrationId: raw.illustrationId } : {}),
    ...(raw.brandKit ? { brandKit: raw.brandKit } : {}),
  };
  checkZoneBrandKit(zone);
  // Previews show the sleeve that will really be printed (see lockSleeveQr).
  if (zone.zone === 'LEFT_SLEEVE' && who) {
    if (!who.isAdmin) Object.assign(zone, { sponsorMessage: SLEEVE_HEADLINE, subMessage: SLEEVE_TAGLINE, qrCodeEnabled: true, qrCodeUrl: sleeveQrUrlFor() });
    useStandardSleeve(zone, who.isAdmin);
    if (zone.brandSleeve && !isPrintableQrUrl(zone.qrCodeUrl)) zone.qrCodeUrl = sleeveQrUrlFor();
  }
  return zone;
}

// The AI art director: up to three scored design variants for the advertiser's
// exact words, plus optional wording suggestions. Under /api/ai/ so the AI rate
// limit applies.
app.post('/api/ai/gear-design', async (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const b = req.body || {};
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === b.gearType);
  if (!item) return res.status(400).json({ error: 'UNKNOWN_GEAR', message: 'Choose a gear type.' });
  const baseColor: GearColor = GEAR_COLORS.includes(b.baseColor) ? b.baseColor : 'BLACK';
  const sponsorBrand = String(b.sponsorBrand || '').trim().slice(0, 80);
  if (!sponsorBrand) return res.status(400).json({ error: 'BRAND_REQUIRED', message: 'Enter your brand name first.' });
  const zones = [];
  for (const z of item.supportedZones) {
    const raw = b.zones && typeof b.zones === 'object' ? b.zones[z.zone] : null;
    if (!raw || raw.active === false) continue;
    const zone = cleanGearZone({ ...raw, zone: z.zone }, z.label, { userId: user.id, isAdmin: checkIsAdmin(req) });
    if (!zone) continue;
    const px = gearZonePixels(item.type, z.zone);
    zones.push({ zone, widthPx: px.width, heightPx: px.height, maxCharacters: z.maxCharacters });
  }
  if (!zones.length) return res.status(400).json({ error: 'NO_TEXT', message: 'Add a headline to at least one print area first.' });
  try {
    const result = await designVariants({
      gearName: item.name,
      baseColor,
      sponsorBrand,
      campaignTitle: typeof b.campaignTitle === 'string' ? b.campaignTitle.slice(0, 120) : undefined,
      notes: typeof b.notes === 'string' ? b.notes.slice(0, 600) : undefined,
      zones,
    });
    res.json(result);
  } catch (err) {
    console.error('[gear art] failed:', err);
    res.status(502).json({ error: 'DESIGN_FAILED', message: 'The designer could not finish. Please try again.' });
  }
});

// AI illustrations for one print zone: two options, each previewed with the
// zone's words on the garment color. Under /api/ai/ so the AI rate limit and
// daily AI budget apply; per-user daily limits on top (each picture costs money).
app.post('/api/ai/gear-illustrations', async (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user || user.id === 'usr_guest') return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  if (!illustrationsEnabled()) return res.status(503).json({ error: 'ILLUSTRATIONS_OFF', message: 'Illustrations are not available right now.' });
  const b = req.body || {};
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === b.gearType);
  const zoneInfo = item?.supportedZones.find(z => z.zone === b.zone?.zone);
  if (!item || !zoneInfo) return res.status(400).json({ error: 'UNKNOWN_ZONE', message: 'Choose a print area.' });
  const baseColor: GearColor = GEAR_COLORS.includes(b.baseColor) ? b.baseColor : 'BLACK';
  const px = gearZonePixels(item.type, zoneInfo.zone);
  if (!canIllustrate(px.width, px.height)) return res.status(400).json({ error: 'ZONE_TOO_SMALL', message: `${zoneInfo.label} is too small for an illustration. Choose a larger print area.` });
  const idea = String(b.idea || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (idea.length < 3) return res.status(400).json({ error: 'IDEA_REQUIRED', message: 'Describe the picture you want.' });

  const isAdmin = checkIsAdmin(req);
  const limit = isAdmin ? ILLUSTRATION_DAILY.admin : advertiserStatus(user, advertiserInquiries, false).status === 'APPROVED' ? ILLUSTRATION_DAILY.approved : ILLUSTRATION_DAILY.other;
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const madeToday = gearIllustrations.filter(a => a.ownerUserId === user.id && new Date(a.createdAt).getTime() > dayAgo).length;
  const count = 2;
  if (madeToday + count > limit) {
    return res.status(429).json({ error: 'ILLUSTRATION_LIMIT', message: `You've made ${madeToday} illustrations in the last 24 hours (limit ${limit}). Try again tomorrow${limit === ILLUSTRATION_DAILY.other ? ', or get your brand approved for more' : ''}.` });
  }
  pruneGearIllustrations();

  try {
    const options = await makeIllustrations({ idea, gearName: item.name, garment: baseColor, zoneWidth: px.width, zoneHeight: px.height, count });
    const zone = cleanGearZone({ ...b.zone, zone: zoneInfo.zone }, zoneInfo.label, { userId: user.id, isAdmin });
    const spec = zone?.artDirection ? sanitizeArtSpec(zone.artDirection, zone, baseColor) : null;
    const out = [];
    for (const o of options) {
      const stored = await storableIllustration(o.png);
      const asset: GearIllustrationAsset = {
        id: `gill_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        ownerUserId: user.id,
        gearType: item.type,
        zone: zoneInfo.zone,
        garment: baseColor,
        idea,
        prompt: o.prompt,
        model: ILLUSTRATION_MODEL(),
        clash: o.clash,
        mimeType: 'image/webp',
        width: stored.width,
        height: stored.height,
        bytes: stored.data.length,
        dataBase64: stored.data.toString('base64'),
        createdAt: new Date().toISOString(),
      };
      gearIllustrations.push(asset);
      // Preview with the zone's words (or the picture alone if there are none yet).
      const previewZone: GearDesignZoneConfig = { ...(zone || { zone: zoneInfo.zone, label: zoneInfo.label, sponsorMessage: ' ', fontSize: 'md', textColor: '#ffffff', badgeStyle: 'NONE', active: true }), illustrationId: asset.id };
      const r = await renderZoneImage(previewZone, spec, px.width, px.height, { garment: baseColor, background: true, maxSide: 640 });
      out.push({
        id: asset.id,
        preview: `data:image/jpeg;base64,${(await sharp(r.png).jpeg({ quality: 86 }).toBuffer()).toString('base64')}`,
        note: o.clash > 0.25 ? `Parts of this picture blend into the ${baseColor.replace(/_/g, ' ').toLowerCase()} fabric. Another color may suit it better.` : null,
      });
    }
    requestFlush();
    addAuditLog(undefined, user.id, user.displayName, 'CAMPAIGN_STATUS_CHANGED' as any, `Made ${options.length} AI illustrations for ${item.name} (${zoneInfo.label}).`, { gearType: item.type, zone: zoneInfo.zone, ids: out.map(o => o.id) });
    res.json({ options: out, remainingToday: Math.max(0, limit - madeToday - options.length) });
  } catch (err) {
    const status = err instanceof IllustrationError ? err.status : 502;
    if (status >= 500) console.error('[gear illustration] failed:', err);
    res.status(status).json({ error: 'ILLUSTRATION_FAILED', message: err instanceof IllustrationError ? err.message : 'The illustrator could not finish. Please try again.' });
  }
});

// Live preview of one zone (on the garment color) while editing in Gear Studio.
app.post('/api/gear/artwork-preview', async (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  const b = req.body || {};
  const item = FOURTHWALL_GEAR_CATALOG.find(c => c.type === b.gearType);
  const zoneInfo = item?.supportedZones.find(z => z.zone === b.zone?.zone);
  if (!item || !zoneInfo) return res.status(400).json({ error: 'UNKNOWN_ZONE', message: 'Unknown print area.' });
  const baseColor: GearColor = GEAR_COLORS.includes(b.baseColor) ? b.baseColor : 'BLACK';
  const zone = cleanGearZone(b.zone, zoneInfo.label, { userId: user.id, isAdmin: checkIsAdmin(req) });
  if (!zone) return res.status(400).json({ error: 'NO_TEXT', message: 'Add a headline first.' });
  const spec = zone.artDirection ? sanitizeArtSpec(zone.artDirection, zone, baseColor) : null;
  const px = gearZonePixels(item.type, zoneInfo.zone);
  try {
    // transparent: a PNG of just the artwork (to lay over the garment mockup).
    const transparent = b.transparent === true;
    const r = await renderZoneImage(zone, spec, px.width, px.height, { garment: baseColor, background: !transparent, maxSide: 720 });
    const png = r.png;
    const metrics: unknown = r.metrics;
    const image = transparent
      ? `data:image/png;base64,${png.toString('base64')}`
      : `data:image/jpeg;base64,${(await sharp(png).jpeg({ quality: 88 }).toBuffer()).toString('base64')}`;
    res.json({ image, metrics });
  } catch (err) {
    console.error('[gear preview] failed:', err);
    res.status(500).json({ error: 'PREVIEW_FAILED', message: 'Could not draw the preview.' });
  }
});

// A saved design's zone as it will print (on the garment color), for the owner and admins.
app.get('/api/fourthwall/designs/:id/zones/:zone/preview', async (req: Request, res: Response) => {
  const design = gearDesigns.find(d => d.id === req.params.id);
  if (!design || !canViewDesign(req, design)) return res.status(404).json({ error: 'Gear design not found' });
  const zone = design.zones?.[req.params.zone];
  if (!zone || !String(zone.sponsorMessage || '').trim()) return res.status(404).json({ error: 'Zone not found' });
  try {
    const px = gearZonePixels(design.gearType, zone.zone);
    const art = await renderZoneArtwork(zone, px.width, px.height, design.baseColor);
    const jpg = await sharp(art.png).resize({ width: 900, height: 900, fit: 'inside' }).flatten({ background: GARMENT_HEX[design.baseColor] || '#121316' }).jpeg({ quality: 88 }).toBuffer();
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.type('jpeg').send(jpg);
  } catch (err) {
    console.error('[gear preview] failed:', err);
    res.status(500).json({ error: 'PREVIEW_FAILED' });
  }
});

// 8. Fourthwall Webhook Receiver: HMAC-SHA256 (base64) of the raw body, signed
// with FOURTHWALL_WEBHOOK_SECRET, sent in the X-Fourthwall-Hmac-SHA256 header.
function verifyFourthwallSignature(req: Request): boolean {
  const secret = process.env.FOURTHWALL_WEBHOOK_SECRET;
  const rawBody: Buffer | undefined = (req as any).rawBody;
  const provided = getHeaderValue(req, 'x-fourthwall-hmac-sha256');
  if (!secret || !rawBody || !provided) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.post(['/api/fourthwall/webhook', '/fourthwall/webhook'], (req: Request, res: Response) => {
  if (!verifyFourthwallSignature(req)) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }
  try {
    // Envelope: { id, type: 'ORDER_UPDATED', data: { order, update } } or
    // { type: 'ORDER_PLACED', data: order }. Other event types are ignored.
    const order = orderFromWebhook(req.body);
    if (!order) return res.json({ received: true });
    const design = findDesignForOrder(gearDesigns, order);
    if (design) {
      if (!design.fourthwallOrderId) {
        design.fourthwallOrderId = order.id;
        design.fourthwallOrderNumber = order.friendlyId || order.id;
        design.fourthwallOrderPlacing = false;
        design.fourthwallError = undefined;
      }
      if (applyOrderStatus(design, order.status, order.updatedAt)) saveGearDesigns();
      console.log(`[Fourthwall Webhook] ${req.body?.type} ${order.friendlyId || order.id}: ${order.status}`);
    }
    res.json({ received: true });
  } catch (err: any) {
    console.error('[Fourthwall Webhook] Error processing event:', err);
    res.status(500).json({ error: 'Webhook processing error' });
  }
});

// 9. Fourthwall Health & Config Status (admin only)
app.get(['/api/fourthwall/health', '/fourthwall/health'], (req: Request, res: Response) => {
  if (!checkIsAdmin(req)) {
    return res.json({ status: 'ok' });
  }
  const api = fourthwallApi();
  res.json({
    status: 'ok',
    configured: Boolean(api?.live),
    mode: api?.live ? 'live' : api ? 'demo' : 'not_configured',
    webhookSecretSet: Boolean(process.env.FOURTHWALL_WEBHOOK_SECRET),
    gearTypesSetUp: fourthwallSetups.length,
    catalogItemsAvailable: FOURTHWALL_GEAR_CATALOG.length,
    activeOrdersCount: gearDesigns.length,
  });
});

// --- VOICE AI & NATURAL AUDIO AGENT API ---
app.post('/api/ai/voice-guide', async (req: Request, res: Response) => {
  try {
    // Lainie answers product questions for visitors too (the AI rate limiter
    // applies per IP); account facts come only from a signed-in session.
    const sessionUser = getCurrentUser(req);
    const isGuest = !sessionUser;
    const { query, currentContext } = req.body || {};
    if (!query || typeof query !== 'string' || query.length > 1000) {
      return res.status(400).json({ error: 'Query string is required (max 1000 characters)' });
    }

    // Account facts come from the server-side session, never from the request body.
    const activeTab = typeof currentContext?.activeTab === 'string' && /^[a-z-]{1,40}$/.test(currentContext.activeTab) ? currentContext.activeTab : 'my-pods';
    const userName = sessionUser?.displayName || 'Guest';
    const platform = sessionUser?.platform === 'Other'
      ? 'None (not with a delivery or rideshare fleet; general member)'
      : (sessionUser?.platform || 'Gig Courier');
    const treasuryBalance = Number(sessionUser?.treasury?.balanceUsd) || 0;
    const activePodsCount = sessionUser ? pods.filter(p => p && p.status === 'ACTIVE' && isPodMember(p, sessionUser)).length : 0;
    const lang = ['en', 'es', 'fr'].includes(currentContext?.language) ? currentContext.language : 'en';

    const fallbackKnowledge = (userQuery: string, language: string = 'en') => {
      const q = (userQuery || '').toLowerCase();
      const isEs = language === 'es';
      const isFr = language === 'fr';

      // Creator Pools (content creators and their followers) come first, so
      // "what is a creator pool" doesn't get the generic answer.
      if (isCreatorPoolsQuestion(q)) return creatorPoolsAnswer(language, creatorPoolsComingSoon(), directPayEnabled());
      // Partner Pools (employers, churches, unions and other organizations).
      if (isPartnerPoolsQuestion(q)) return partnerPoolsAnswer(language, partnerPoolsOn());
      // Direct Pay: members pay each other; the ledger answers below don't apply.
      if (directPayEnabled() && isDirectPayQuestion(q)) return directPayAnswer(q, language);
      // Brand campaigns: courier shifts and gear, advertisers (src/lib/campaignKnowledge.ts).
      if (isCampaignQuestion(q)) return campaignAnswer(q, language);

      // 0. What is ROSCA / What is MutualPool / Savings Pod / Tandas / Susu / How does it work?
      if (
        q.includes('rosca') || q.includes('tanda') || q.includes('susu') || q.includes('pardna') || 
        q.includes('arisan') || q.includes('chit fund') || q.includes('mutualpool') || 
        q.includes('what is') || q.includes('how does a pod work') || q.includes('how do pods work') ||
        q.includes('how it work') || q.includes('savings pod') || q.includes('qué es') || 
        q.includes('cómo funciona') || q.includes('grupo de ahorro') || q.includes("qu'est-ce") || 
        q.includes('comment fonctionne') || q.includes("groupe d'épargne") || q.includes('tontine')
      ) {
        if (isEs) {
          return {
            spokenText: "MutualPool es una Asociación de Ahorro y Crédito Rotativo (ROSCA) entre pares modernizada—conocida mundialmente como tanda, susu o pardna. Los miembros aportan un depósito semanal fijo y cada semana uno recibe el pozo acumulado sin intereses ni deudas.",
            displayText: "🔄 ¿Qué es MutualPool y Cómo Funciona un Grupo de Ahorro (ROSCA)?\n\n• ROSCA Modernizada (Tandas / Susu / Pardna): Modelo cultural de ahorro colaborativo para repartidores y trabajadores independientes.\n• Cómo Funciona: Los miembros aportan un depósito semanal fijo (ej. $20.00/semana). Cada semana, un miembro por rotación recibe el fondo acumulado (ej. $400.00 bruto / $360.00 neto en un grupo de 20).\n• 0% Interés y Sin Deudas: Sin intereses abusivos, sin préstamos bancarios y sin verificación de crédito.\n• Seguridad FDIC y Custodia IA: Cuentas aseguradas con supervisión automática de Lainie AI.",
            suggestedActions: [
              { label: "¿Es MutualPool un préstamo?", action: "SPEAK_EXPLANATION", prompt: "¿Es MutualPool un préstamo o tarjeta de crédito?" },
              { label: "¿Cómo funciona la rotación?", action: "SPEAK_EXPLANATION", prompt: "¿Cómo funciona la rotación fija?" },
              { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "MutualPool est une Association d'Épargne et de Crédit Rotatif (ROSCA ou Tontine) modernisée. Les membres versent une cotisation hebdomadaire fixe et chaque semaine un membre reçoit le pot collectif sans aucun intérêt ni dette.",
            displayText: "🔄 Qu'est-ce que MutualPool & Comment Fonctionnent les Groupes (ROSCAs / Tontines) ?\n\n• ROSCA / Tontine Modernisée : Modèle d'épargne collective éprouvé, conçu pour les livreurs et travailleurs indépendants.\n• Fonctionnement : Chaque membre verse une cotisation hebdomadaire fixe (ex. 20 $/semaine). Chaque semaine, un membre reçoit le pot collectif (ex. 400 $ brut / 360 $ net pour 20 membres).\n• 0% Intérêt & Aucune Dette : Pas de prêt bancaire, aucun taux d'usure ni contrôle de crédit.\n• Comptes Protégés FDIC & Gardienne IA : Sécurité bancaire maximale supervisée par Lainie AI.",
            suggestedActions: [
              { label: "Est-ce un prêt bancaire ?", action: "SPEAK_EXPLANATION", prompt: "MutualPool est-il un prêt bancaire ou une dette ?" },
              { label: "Rotation fixe", action: "SPEAK_EXPLANATION", prompt: "Comment fonctionne la rotation fixe ?" },
              { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "MutualPool is a modernized peer-to-peer Rotating Savings and Credit Association, or ROSCA—known globally as a tanda, susu, or pardna. Members make a fixed weekly deposit, and each week one member receives the full collective lump-sum pot with zero interest and no debt.",
          displayText: "🔄 What is MutualPool & How Rotating Savings Pods (ROSCAs) Work\n\n• Modernized ROSCA (Tanda / Susu / Pardna): A time-tested collaborative savings model built specifically for 1099 couriers and gig workers.\n• How It Works: Members make a fixed weekly deposit (e.g., $20.00/week). Each week, one member in the scheduled rotation receives the collective lump-sum pot (e.g., $400 gross / $360 net for a 20-member pod).\n• 0% Interest & Zero Debt: No bank loan debt, no predatory compounding fees, and no credit checks.\n• FDIC Pass-Through & AI Custodianship: Safe holding accounts with Lainie AI automated escrow protections.",
          suggestedActions: [
            { label: "Is MutualPool a loan?", action: "SPEAK_EXPLANATION", prompt: "Is MutualPool a loan, credit card, or debt?" },
            { label: "How rotation works", action: "SPEAK_EXPLANATION", prompt: "How does fixed rotation work?" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 1. Is MutualPool a loan / credit / interest?
      if (q.includes('loan') || q.includes('credit') || q.includes('interest') || q.includes('debt') || q.includes('préstamo') || q.includes('interés') || q.includes('crédito') || q.includes('deuda') || q.includes('prêt') || q.includes('crédit') || q.includes('dette') || q.includes('intérêt')) {
        if (isEs) {
          return {
            spokenText: "MutualPool no es un préstamo bancario ni una tarjeta de crédito. Tiene 0% de interés, no genera deudas y no requiere historial de crédito. Es ahorro mutuo colaborativo entre repartidores.",
            displayText: "🚫 Cero Intereses, No es un Préstamo Bancario\n\n• 0% Interés y Sin Deudas: Ahorras con tu propio dinero junto a repartidores verificados.\n• Sin Verificación de Buró: No requieres historial de crédito bancario.\n• Basado en Tandas / Susu: Modelo cultural de ahorro rotativo modernizado con cuentas bancarias aseguradas por la FDIC.",
            suggestedActions: [
              { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "¿Cómo funciona la rotación?", action: "SPEAK_EXPLANATION", prompt: "¿Cómo funciona la rotación fija?" },
              { label: "Explorar Grupos", action: "NAVIGATE_TAB", tab: "explore-pods" }
            ],
            navigationAction: null
          };
        }
        if (isFr) {
          return {
            spokenText: "MutualPool n'est ni un prêt ni une carte de crédit. Il n'y a 0% d'intérêt, aucune dette et aucun contrôle bancaire. C'est de l'épargne rotative entre pairs.",
            displayText: "🚫 0% Intérêt, Pas de Prêt Bancaire\n\n• 0% Intérêt & Aucune Dette : Vous mutualisez vos économies avec des collègues vérifiés.\n• Aucun Contrôle de Crédit : Pas de score bancaire exigé.\n• Inspiré des Tontines / Susu : Système d'épargne rotative modernisé avec comptes protégés par la FDIC.",
            suggestedActions: [
              { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Rotation fixe", action: "SPEAK_EXPLANATION", prompt: "Comment fonctionne la rotation fixe ?" },
              { label: "Explorer les Groupes", action: "NAVIGATE_TAB", tab: "explore-pods" }
            ],
            navigationAction: null
          };
        }
        return {
          spokenText: "MutualPool is not a bank loan or a credit card. There is 0% interest, zero compounding debt, and no credit check. You are pooling your own income with verified gig workers.",
          displayText: "🚫 0% Interest — Not a Bank Loan or Debt\n\n• Zero Interest & No Compounding Debt: You pool your own income with verified gig couriers.\n• No Credit Check: No minimum FICO or credit score required.\n• Modernized ROSCA (Tanda / Susu / Pardna): Members save collectively with FDIC pass-through bank accounts.",
          suggestedActions: [
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "How rotation works", action: "SPEAK_EXPLANATION", prompt: "How does fixed rotation work?" },
            { label: "Explore Pods", action: "NAVIGATE_TAB", tab: "explore-pods" }
          ],
          navigationAction: null
        };
      }

      // 1.5 Creator Payout Spot Swapping & 3% Cut Transfer Policy
      const isCreatorSwap = (q.includes('creator') || q.includes('creador') || q.includes('créateur') || q.includes('host') || q.includes('anfitrión') || q.includes('hôte')) &&
        (q.includes('swap') || q.includes('switch') || q.includes('trade') || q.includes('spot') || q.includes('cambi') || q.includes('échang') || q.includes('early payout') || q.includes('adelant') || q.includes('cut') || q.includes('lugar') || q.includes('place'));

      if (isCreatorSwap) {
        if (isEs) {
          return {
            spokenText: "El Creador del grupo puede intercambiar su puesto para cobrar antes como cualquier miembro. Sin embargo, el corte del 3% semanal sobre los cobros de compañeros se transferirá a la persona con quien intercambie el turno.",
            displayText: "🔄 Intercambio de Puestos del Creador y Transferencia del 3%\n\n• Flexibilidad Total: El Creador del grupo puede intercambiar turnos con cualquier compañero (igual que cualquier miembro) para recibir un cobro anticipado por emergencias.\n• Transferencia del Corte del 3%: El corte del 3% semanal sobre los cobros de compañeros que recibía el Creador por ser el último se otorgará a quien intercambie el lugar una vez aprobado y activo el cambio.\n• Ejemplo: Si el Creador intercambia lugares con el 'Miembro X' para un cobro anticipado, el Miembro X pasa a la posición final y recibe el 3% semanal en cada cobro siguiente.",
            suggestedActions: [
              { label: "Ver Mis Grupos", action: "NAVIGATE_TAB", tab: "my-pods" },
              { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Le Créateur peut échanger sa place pour un versement anticipé. Toutefois, la prime hebdomadaire de 3 % sur les versements des coéquipiers sera attribuée au membre avec lequel il échange sa place dès l'activation.",
            displayText: "🔄 Échange de Place du Créateur & Transfert des 3 %\n\n• Liberté Totale : Le Créateur peut échanger sa place avec un coéquipier (comme tout autre membre) pour obtenir un versement anticipé en cas d'urgence.\n• Transfert de la Prime de 3 % : La prime hebdomadaire de 3 % sur tous les versements des coéquipiers est transmise au membre qui prend sa place finale dès validation de l'échange.\n• Exemple : Si le Créateur échange avec le Membre X pour un versement anticipé, le Membre X prend la place finale et perçoit les 3 % hebdomadaires.",
            suggestedActions: [
              { label: "Voir Mes Groupes", action: "NAVIGATE_TAB", tab: "my-pods" },
              { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "The Pod Creator can switch places as they please for an early payout. However, the 3% weekly cut on all teammate payouts will be given to whomever they switch spots with once the switch is approved and active.",
          displayText: "🔄 Creator Spot Switch & 3% Cut Transfer Policy\n\n• Full Flexibility to Switch: The Pod Creator can switch places as they please (just like any other member) for an early payout.\n• 3% Weekly Cut Transfers: The 3% weekly cut on all teammate payouts that the Creator gets for being last is transferred to whomever they switch spots with once approved and active.\n• Example: If the Creator asks to switch places for an early payout with 'Member X', Member X takes the later/final position and receives the 3% weekly cut going forward.",
          suggestedActions: [
            { label: "View My Pods", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 2. Creator Host Stewardship Reward (3%) & Skin in the Game
      if (q.includes('host') || q.includes('creator') || q.includes('skin in the game') || q.includes('3%') || q.includes('last slot') || q.includes('final slot') || q.includes('anfitrión') || q.includes('creador') || q.includes('recompensa') || q.includes('último turno') || q.includes('hôte') || q.includes('créateur') || q.includes('récompense')) {
        if (isEs) {
          return {
            spokenText: "Los Creadores de grupos toman el último turno de cobro como garantía de confianza y reciben una recompensa de anfitrión del 3% en cada desembolso semanal de sus compañeros.",
            displayText: "🌟 Recompensa del Creador (3%) y Compromiso Real\n\n• Garantía de Confianza: El Creador se fija en el último turno (#N) para proteger al grupo contra fraudes.\n• Recompensa del 3%: Por liderar el grupo, el Creador gana el 3% de cada desembolso semanal (ej. $12/semana en un pozo de $400, sumando $228 en 20 semanas).\n• Depósito Directo: Las ganancias se acreditan automáticamente a su saldo de MutualPool.",
            suggestedActions: [
              { label: "Crear un Grupo Ahora", action: "OPEN_MODAL", modal: "CREATE_POD" },
              { label: "Ver FAQ de Creadores", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Les Créateurs de groupes occupent le dernier tour de versement pour garantir la sécurité et reçoivent une prime d'hôte de 3% sur chaque versement de leurs coéquipiers.",
            displayText: "🌟 Prime d'Hôte Créateur (3%) & Sécurité Totale\n\n• Engagement Garanti : Le Créateur est placé au dernier tour (#N) pour éliminer tout risque de désistement précoce.\n• Prime de Gestion de 3% : En contrepartie, le Créateur perçoit 3% sur chaque versement hebdomadaire (ex. 12 $/semaine sur un pot de 400 $, soit 228 $ sur 20 semaines).\n• Crédité sur Treasury : Versements directs sur votre solde MutualPool.",
            suggestedActions: [
              { label: "Créer un Groupe", action: "OPEN_MODAL", modal: "CREATE_POD" },
              { label: "FAQ Créateurs", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
          };
        }
        return {
          spokenText: "Pod Creators take the final rotation slot as a skin-in-the-game safety guarantee. In return, they earn a 3% Host Stewardship Reward on every teammate payout, totaling up to $228 in passive earnings.",
          displayText: "🌟 3% Creator Host Stewardship Reward & Skin-in-the-Game\n\n• Skin-in-the-Game: The Creator is pinned to the final rotation slot (#N) so they stay committed to the cycle.\n• 3% Host Reward: The Creator earns 3% on every teammate payout (e.g. $12/payout on a $400 pot → $228 total on a 20-member pod).\n• Direct Deposit: Rewards are credited automatically to the Creator's MutualPool balance.",
          suggestedActions: [
            { label: "Create a Pod Now", action: "OPEN_MODAL", modal: "CREATE_POD" },
            { label: "Read Creator FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
        };
      }

      // 3. Autonomous AI Custodian Protocol (Lainie AI) & Defaults
      if (q.includes('custodian') || q.includes('autonomous') || q.includes('lainie') || q.includes('bot') || q.includes('custodia') || q.includes('autónom') || q.includes('gardien') || q.includes('protocole')) {
        if (isEs) {
          return {
            spokenText: "Si el Creador de un grupo sufre un imprevisto o falta a sus depósitos, yo asumo la custodia autónoma del grupo. Administro los pagos automáticamente sin transferir cargas a los miembros.",
            displayText: "🤖 Protocolo de Custodia Autónoma por Lainie AI\n\n• Toma de Control Inmediata: Si un Creador tiene problemas, Lainie AI asume la administración completa del grupo.\n• Cero Carga para los Miembros: No hay estrés administrativo ni cobros manuales entre compañeros.\n• Redirección de Fondos: El 3% del creador se redirige a la Cuenta de Custodia del Sistema para garantizar todos los pagos semanales a tiempo.",
            suggestedActions: [
              { label: "Ver FAQ de Custodia", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Ver Mis Grupos", action: "NAVIGATE_TAB", tab: "my-pods" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Si le Créateur d'un groupe fait défaut, je prends le relais en tant que gardienne IA autonome pour assurer les versements sans aucune charge administrative pour les membres.",
            displayText: "🤖 Protocole de Gardienne IA Autonome (Lainie)\n\n• Prise de Relais Automatique : En cas d'empêchement du créateur, Lainie AI gère la rotation et les versements.\n• Zéro Fardeau Administratif : Aucun stress pour les membres du groupe.\n• Sécurisation des Versements : Les frais de gestion sont réaffectés au compte d'entiercement du système pour garantir 100% des paiements.",
            suggestedActions: [
              { label: "Voir la FAQ Gardienne", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Mes Groupes", action: "NAVIGATE_TAB", tab: "my-pods" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "If a Pod Creator experiences hardship or defaults, I step in as the Autonomous AI Custodian. I manage the pod rotations and weekly payouts automatically with zero administrative burden on members.",
          displayText: "🤖 Autonomous AI Custodian Protocol (Lainie AI)\n\n• Automated Pod Takeover: If a Creator defaults, Lainie AI assumes full custodianship of the pod.\n• Zero Member Burden: No manual debt collection or administrative stress placed on participating drivers.\n• System Escrow Backstop: The Creator forfeits the 3% reward, which is redirected into the System Deposits Escrow to guarantee on-time payouts.",
          suggestedActions: [
            { label: "View FAQ on Custodianship", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Go to My Pods", action: "NAVIGATE_TAB", tab: "my-pods" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 4. System Deposits Escrow Account & Missed Payment Safety Net
      if (q.includes('escrow') || q.includes('system deposit') || (q.includes('miss') && !q.includes('hardship')) || q.includes('default') || q.includes('shortfall') || q.includes('garantía') || q.includes('falta') || q.includes('impago') || q.includes('entiercement') || q.includes('retard')) {
        if (isEs) {
          return {
            spokenText: "Si tu saldo no cubre el depósito del jueves, tú y todos los demás miembros del grupo reciben aviso de inmediato y tienes 24 horas para pagar. Después, se te retira del grupo, tu cuenta queda restringida hasta que pagues todo, y el monto se cobra de tu banco. Si dos miembros del mismo grupo están en mora, los demás votan si pausar el grupo o cubrir los depósitos faltantes.",
            displayText: "🛡️ Depósitos Faltantes: qué pasa, paso a paso\n\n1. Jueves: se registra el depósito faltante. Recibes correo y aviso en la app, igual que todos los demás miembros del grupo. Tienes 24 horas para pagar.\n2. Mientras tanto, el colchón del grupo (el Welcome Match de un primer grupo) o el escrow de MutualPool pueden cubrir la semana. Todo lo cubierto es una deuda tuya.\n3. 24 horas después, sin pagar: se te retira del grupo, tu cuenta queda restringida (sin grupos nuevos, intercambios, votos ni ayuda por dificultad) y empieza el cobro ACH bajo tu autorización de débito bancario.\n4. Paga todo lo que debes y tu cuenta se restaura automáticamente.\n5. Dos miembros del mismo grupo en mora: el segundo recibe una advertencia y los demás votan PAUSAR el grupo o CUBRIR los depósitos faltantes entre ellos cada jueves. Si no deciden, el grupo se pausa.\n\nEl escrow y los colchones son limitados y discrecionales: ayudan a mantener los cobros a tiempo, pero no son una garantía.",
            suggestedActions: [
              { label: "Ver FAQ de Protección", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Fondo de Solidaridad", action: "OPEN_MODAL", modal: "HARDSHIP" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Si votre solde ne couvre pas la cotisation du jeudi, vous et tous les autres membres du groupe êtes prévenus immédiatement, et vous avez 24 heures pour payer. Ensuite, vous êtes retiré du groupe, votre compte est restreint jusqu'au paiement intégral, et le montant est prélevé sur votre banque. Si deux membres d'un même groupe sont en défaut, les autres votent pour mettre le groupe en pause ou couvrir les cotisations manquantes.",
            displayText: "🛡️ Cotisations Manquées : ce qui se passe, étape par étape\n\n1. Jeudi : la cotisation manquée est enregistrée. Vous recevez un e-mail et une notification, comme tous les autres membres du groupe. Vous avez 24 heures pour payer.\n2. Entre-temps, le tampon du groupe (le Welcome Match d'un premier groupe) ou l'entiercement MutualPool peuvent couvrir la semaine. Tout ce qui est avancé est une dette.\n3. 24 heures plus tard, toujours impayé : vous êtes retiré du groupe, votre compte est restreint (ni nouveau groupe, ni échange, ni vote, ni aide) et le prélèvement ACH démarre sous votre autorisation bancaire.\n4. Payez tout ce que vous devez et votre compte est rétabli automatiquement.\n5. Deux membres du même groupe en défaut : le second est averti et les autres votent pour METTRE EN PAUSE le groupe ou COUVRIR les cotisations manquantes entre eux chaque jeudi. Sans décision, le groupe est mis en pause.\n\nL'entiercement et les tampons sont limités et discrétionnaires : ils aident à tenir le calendrier, sans constituer une garantie.",
            suggestedActions: [
              { label: "FAQ Protection & Entiercement", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Fonds de Solidarité", action: "OPEN_MODAL", modal: "HARDSHIP" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "If your balance can't cover the Thursday deposit, you and every other member of the pod are told right away, and you have 24 hours to pay. After that you are removed from the pod, your account is restricted until you have paid in full, and the amount is collected from your bank. If two members of one pod are in default, the others vote to pause the pod or cover the missing deposits.",
          displayText: "🛡️ Missed Deposits: what happens, step by step\n\n1. Thursday: the missed deposit is recorded. You get an email and in-app notice, and so does every other member of the pod. You have 24 hours to pay.\n2. Meanwhile the pod's buffer (a first pod's Welcome Match) or MutualPool's escrow may bridge the week. Anything bridged is money you owe.\n3. 24 hours later, still unpaid: you are removed from the pod, your account is restricted (no new pods, swaps, votes or hardship requests), and ACH collection starts under your bank debit authorization.\n4. Pay everything in full and your account is restored automatically.\n5. Two members of the same pod in default: the second is warned, and the other members vote to PAUSE the pod or to COVER the missing deposits between them each Thursday. Undecided votes pause the pod.\n\nEscrow and buffers are limited and discretionary: they keep payouts on schedule in most cases, but they are not a guarantee.",
          suggestedActions: [
            { label: "Open FAQ on Escrow", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Hardship Protection", action: "OPEN_MODAL", modal: "HARDSHIP" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 4b. Pod rules: bank debit authorization, pod size ladder, early slots, commitment
      if (q.includes('mandate') || q.includes('bank debit') || q.includes('authoriz') || q.includes('pot cap') || q.includes('limit') || q.includes('pod size') || q.includes('how big') || q.includes('early slot') || q.includes('tenure') || q.includes('seasoned') || q.includes('90 days') || q.includes('leave') || q.includes('quit') || q.includes('commit') || q.includes('autoriz') || q.includes('límite') || q.includes('tamaño') || q.includes('salir') || q.includes('mandat') || q.includes('limite') || q.includes('taille') || q.includes('quitter')) {
        if (isEs) {
          return {
            spokenText: "Antes de crear o unirte a un grupo debes verificar tu identidad y autorizar débitos bancarios. El tamaño del pozo que puedes unirte crece con tu historial: hasta $1,000 antes de tu primer grupo completado, $2,500 después de uno, $5,000 después de dos y sin límite a partir del tercero.",
            displayText: "📏 Reglas de los Grupos\n\n• Requisitos: identidad verificada y autorización de débito bancario. Se usa solo si tu saldo no cubre un depósito, para adelantos a tu favor o para los depósitos pendientes si sales tras cobrar.\n• Tamaño del pozo según tu historial: hasta $1,000 sin grupos completados; $2,500 tras 1; $5,000 tras 2; sin límite tras 3. Un depósito faltante sin resolver te devuelve al primer nivel.\n• Turnos tempranos: la primera mitad de la rotación va a quienes completaron un grupo, luego a quienes llevan 90+ días, luego a los nuevos. Aleatorio dentro de cada nivel; el Creador siempre al final. Pozos mayores a $1,000 no se bloquean hasta que todos los turnos tempranos estén cubiertos por miembros experimentados.\n• Compromiso: depositas cada semana durante todo el ciclo, incluso después de cobrar. Solo puedes salir cuando todos hayan cobrado.\n• Máximo 3 grupos creados activos a la vez; mínimo 2 miembros para iniciar.\n• Cada grupo tiene de 2 a 20 miembros, a elección de quien lo crea (un ciclo de una semana por miembro). Con 90 días en MutualPool o un grupo completado, puedes crear grupos de hasta 50.",
            suggestedActions: [
              { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Vincular Banco", action: "OPEN_MODAL", modal: "BANK" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Avant de créer ou rejoindre un groupe, vous devez vérifier votre identité et autoriser les prélèvements bancaires. La taille de cagnotte accessible grandit avec votre historique : jusqu'à 1 000 $ avant votre premier groupe terminé, 2 500 $ après un, 5 000 $ après deux, sans limite à partir du troisième.",
            displayText: "📏 Règles des Groupes\n\n• Prérequis : identité vérifiée et autorisation de prélèvement bancaire. Utilisée seulement si votre solde ne couvre pas une cotisation, pour une avance consentie, ou pour les cotisations restantes si vous partez après avoir été payé.\n• Taille de cagnotte selon l'historique : jusqu'à 1 000 $ sans groupe terminé ; 2 500 $ après 1 ; 5 000 $ après 2 ; sans limite après 3. Une cotisation manquée non réglée vous ramène au premier palier.\n• Créneaux précoces : la première moitié de la rotation revient aux membres ayant terminé un groupe, puis à ceux ayant 90+ jours d'ancienneté, puis aux nouveaux. Ordre aléatoire dans chaque palier ; le Créateur toujours en dernier. Les cagnottes de plus de 1 000 $ ne se verrouillent que si tous les créneaux précoces sont tenus par des membres expérimentés.\n• Engagement : vous cotisez chaque semaine pendant tout le cycle, même après votre versement. Vous ne pouvez partir qu'une fois tout le monde payé.\n• Maximum 3 groupes créés actifs à la fois ; minimum 2 membres pour démarrer.\n• Chaque groupe compte de 2 à 20 membres, au choix du créateur (un cycle d’une semaine par membre). Avec 90 jours sur MutualPool ou un groupe terminé, vous pouvez aller jusqu’à 50.",
            suggestedActions: [
              { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Lier ma Banque", action: "OPEN_MODAL", modal: "BANK" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "Before you create or join a pod you verify your identity and authorize bank debits. The pot size you can join grows with your track record: up to $1,000 before your first completed pod, $2,500 after one, $5,000 after two, and no limit from the third.",
          displayText: "📏 Pod Rules\n\n• Requirements: verified identity and a bank debit authorization. It is used only if your balance can't cover a deposit, for anything advanced on your behalf, or for the remaining deposits if you leave after your payout.\n• Pod size ladder: pots up to $1,000 with no completed pods; $2,500 after 1; $5,000 after 2; no limit after 3. An unresolved missed deposit drops you back to the first tier.\n• Early slots: the first half of the rotation goes to members who completed a pod, then members with 90+ days on MutualPool, then newer members. Random within each tier; the Creator is always last. Pots over $1,000 can't lock until every early slot is held by an experienced member.\n• Commitment: you deposit every week for the full cycle, including after your own payout. You can only leave once everyone has been paid.\n• At most 3 pods you created can be forming or active at once; a pod needs 2 members to start.\n• A pod has 2 to 20 members, chosen by its creator (one week per member). Creators with 90 days on MutualPool or a completed pod can go up to 50.",
          suggestedActions: [
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Link Bank Account", action: "OPEN_MODAL", modal: "BANK" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 5. Fees (10% on payouts, 7% hardship repayment) and the refundable 5% pod buffer
      if (q.includes('fee') || q.includes('cost') || q.includes('charge') || q.includes('5%') || q.includes('10%') || q.includes('comisi') || q.includes('tarifa') || q.includes('cuota') || q.includes('frais') || q.includes('coût')) {
        if (isEs) {
          return {
            spokenText: "MutualPool cobra una tarifa del 10% sobre cada cobro: el 3% va a quien organiza el grupo y el 7% a MutualPool. El 5% que se aparta con cada depósito semanal no es una tarifa: es el fondo de reserva de tu propio grupo, cubre una semana fallida y se te devuelve si no se usa. No hay comisiones por retiros ni por recargas con tarjeta.",
            displayText: "💳 Tarifas Claras y el Fondo de Reserva\n\n• Tarifa de Cobro (10%): se deduce de cada cobro (ej. $40 en un pozo de $400 → $360 netos):\n  - 3% del pozo para quien ocupa el último turno (normalmente el Creador) como Recompensa de Anfitrión.\n  - 7% para MutualPool.\n• Fondo de Reserva (5%, reembolsable): se aparta con cada depósito semanal (un depósito de $20 mueve $21 de tu saldo). No es una tarifa: pertenece a tu grupo, cubre una semana fallida para que los cobros lleguen a tiempo y se devuelve a los miembros si no se usa.\n• Tarifa de Reembolso por Dificultad (7%): solo si usaste un adelanto por dificultad, al reembolsarlo.\n• Sin comisión por retiros, sin comisión por recargas con tarjeta y cero intereses.",
            suggestedActions: [
              { label: "Ver FAQ de Tarifas", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Ver Mis Grupos", action: "NAVIGATE_TAB", tab: "my-pods" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "MutualPool prélève 10 % sur chaque versement : 3 % reviennent à celui qui anime le groupe et 7 % à MutualPool. Les 5 % mis de côté avec chaque cotisation hebdomadaire ne sont pas des frais : c'est la réserve de votre propre groupe, elle couvre une semaine manquée et vous est restituée si elle n'est pas utilisée. Aucun frais de retrait ni de recharge par carte.",
            displayText: "💳 Frais Clairs et Réserve de Groupe\n\n• Frais de Versement (10 %) : déduits de chaque versement (ex. 40 $ sur une cagnotte de 400 $ → 360 $ nets) :\n  - 3 % de la cagnotte au titulaire du dernier créneau (normalement le Créateur), Prime d'Hôte.\n  - 7 % pour MutualPool.\n• Réserve de Groupe (5 %, remboursable) : mise de côté avec chaque cotisation hebdomadaire (une cotisation de 20 $ mobilise 21 $ de votre solde). Ce ne sont pas des frais : elle appartient à votre groupe, couvre une semaine manquée pour que les versements restent à l'heure, et est restituée aux membres si elle n'est pas utilisée.\n• Frais de Remboursement d'Aide (7 %) : uniquement si vous avez utilisé une avance pour coup dur, lors du remboursement.\n• Aucun frais de retrait, aucun frais de recharge par carte et zéro intérêt.",
            suggestedActions: [
              { label: "Voir la FAQ Frais", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Explorer les Groupes", action: "NAVIGATE_TAB", tab: "explore-pods" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "MutualPool charges 10% on each payout: 3% goes to the member hosting the pod and 7% to MutualPool. The 5% set aside with each weekly deposit is not a fee: it is your pod's own buffer, it covers a missed week, and it comes back to you if it is never used. There is no withdrawal fee and no fee on card top-ups.",
          displayText: "💳 Clear Fees and the Pod Buffer\n\n• Payout Fee (10%): deducted from each payout (e.g. $40 on a $400 pot → $360.00 net):\n  - 3% of the pot to the final-slot holder (normally the Creator) as the Host Reward.\n  - 7% to MutualPool.\n• Pod Buffer (5%, refundable): set aside with every weekly deposit (a $20 deposit moves $21 from your balance). It is not a fee: it belongs to your pod, covers a missed week so payouts stay on time, and is returned to members if unused.\n• Hardship Repayment Fee (7%): only if you used a hardship advance, added when you repay it.\n• No withdrawal fee, no card top-up fee, and zero interest.",
          suggestedActions: [
            { label: "Read Fees FAQ", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Explore Savings Pods", action: "NAVIGATE_TAB", tab: "explore-pods" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 6. Invite Window, Expiration & Flexible Early Launch
      if (q.includes('invite') || q.includes('expire') || q.includes('window') || q.includes('flexible') || q.includes('early launch') || q.includes('invitaci') || q.includes('expira') || q.includes('lanzamiento') || q.includes('expiration') || q.includes('lancement')) {
        if (isEs) {
          return {
            spokenText: "Al crear un grupo eliges una ventana de invitación de 3 a 30 días. Con el Lanzamiento Flexible, puedes iniciar el ciclo en cuanto se unan 2 o más miembros sin esperar a llenar todos los cupos.",
            displayText: "⏱️ Ventana de Invitación y Lanzamiento Flexible\n\n• Ventana de Invitación (3, 7, 14, 30 días): Al vencer, el grupo puede abrirse automáticamente al público o seguir esperando.\n• Lanzamiento Flexible Anticipado: ¡No tienes que esperar 20 miembros! Puedes iniciar el ciclo con 2 o más miembros, y los desembolsos se ajustan dinámicamente.",
            suggestedActions: [
              { label: "Crear un Grupo Ahora", action: "OPEN_MODAL", modal: "CREATE_POD" },
              { label: "Ver FAQ de Grupos", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Lors de la création d'un groupe, vous choisissez un délai d'invitation de 3 à 30 jours. Grâce au Lancement Flexible, vous pouvez démarrer dès 2 membres sans attendre que le groupe soit complet.",
            displayText: "⏱️ Délai d'Invitation & Lancement Flexible\n\n• Délai d'Invitation (3, 7, 14, 30 jours) : À l'expiration, le groupe s'ouvre automatiquement au public ou reste privé.\n• Lancement Flexible Anticipé : Démarrez dès 2 membres inscrits ; les versements hebdomadaires s'adaptent automatiquement au nombre de participants actifs.",
            suggestedActions: [
              { label: "Créer un Groupe", action: "OPEN_MODAL", modal: "CREATE_POD" },
              { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
          };
        }
        return {
          spokenText: "When creating a pod, you set an invite window of 3 to 30 days. With Flexible Early Launch, you can start weekly cycles as soon as 2 or more members join without waiting for all slots to fill.",
          displayText: "⏱️ Invite Windows & Flexible Early Launch\n\n• Invite Windows (3, 7, 14, or 30 days): Choose whether to auto-open vacant slots to verified drivers or keep the circle private upon expiration.\n• Flexible Early Launch: Creators can launch the pod with 2 or more members. Payouts scale dynamically to match the active member count.",
          suggestedActions: [
            { label: "Create a Pod Now", action: "OPEN_MODAL", modal: "CREATE_POD" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
        };
      }

      // 7. General FAQ / Help Query
      if (q.includes('faq') || q.includes('help') || q.includes('question') || q.includes('rule') || q.includes('ayuda') || q.includes('pregunta') || q.includes('regla') || q.includes('aide') || q.includes('foire aux questions')) {
        if (isEs) {
          return {
            spokenText: "He abierto nuestro Centro de Preguntas Frecuentes. Incluye guías sobre grupos de ahorro, recompensas del 3% para creadores, custodia autónoma por IA, seguro FDIC y campañas para embajadores.",
            displayText: "📚 Centro de Preguntas Frecuentes (FAQ)\n\nHe abierto el Centro de Conocimiento de MutualPool. Puedes explorar:\n• Conceptos Básicos y Tandas (ROSCAs)\n• Recompensas del Creador (3%)\n• Depósitos, Desembolsos y Tarifas (10%)\n• Custodia Autónoma por Lainie AI y Escrow del Sistema\n• Seguridad FDIC ($250,000) y Verificación KYC\n• Campañas de Embajadores de Marca",
            suggestedActions: [
              { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Reglas de la Plataforma", action: "OPEN_MODAL", modal: "HOW_IT_WORKS" },
              { label: "Contactar Soporte", action: "OPEN_MODAL", modal: "CONTACT" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        if (isFr) {
          return {
            spokenText: "J'ai ouvert notre Centre de FAQ. Vous y trouverez toutes les réponses sur les groupes d'épargne, la prime créateur de 3%, la gardienne IA, la protection FDIC et les campagnes de marque.",
            displayText: "📚 Centre de Foire Aux Questions (FAQ)\n\nConsultez notre base de connaissances complète :\n• Principes de Base & Tontines (ROSCAs)\n• Primes d'Hôte Créateur (3%)\n• Dépôts, Versements & Frais (10%)\n• Gardienne IA Autonome & Entiercement du Système\n• Sécurité FDIC (250 000 $) & Vérification KYC\n• Campagnes Ambassadeurs & Équipements",
            suggestedActions: [
              { label: "Ouvrir la FAQ", action: "OPEN_MODAL", modal: "FAQ" },
              { label: "Règles de la Plateforme", action: "OPEN_MODAL", modal: "HOW_IT_WORKS" },
              { label: "Contacter le Support", action: "OPEN_MODAL", modal: "CONTACT" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
          };
        }
        return {
          spokenText: "I've opened our FAQ Knowledge Base for you. It covers savings pod mechanics, 3% creator rewards, Autonomous AI Custodianship, FDIC insurance, and brand ambassador shifts.",
          displayText: "📚 FAQ Knowledge Base\n\nI've opened the full Knowledge Base. You can explore:\n• Basics & Rotating Savings Pods (ROSCAs)\n• Creator Host Rewards (3% Stewardship)\n• Deposits, Payouts & Platform Fees (10%)\n• Autonomous AI Custodian (Lainie AI) & System Escrow\n• FDIC Insurance ($250,000) & KYC Security\n• Brand Ambassador Campaigns & Vision Verification",
          suggestedActions: [
            { label: "Open Full FAQ", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "View Rules", action: "OPEN_MODAL", modal: "HOW_IT_WORKS" },
            { label: "Contact Support", action: "OPEN_MODAL", modal: "CONTACT" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      }

      // 8. Rotation slot swap
      if (q.includes('swap') || q.includes('spot') || q.includes('trade') || q.includes('turn') || q.includes('turno') || q.includes('intercamb') || q.includes('tour') || q.includes('échange')) {
        if (isEs) {
          return {
            spokenText: "Los miembros pueden intercambiar turnos para cobrar antes. El Creador del grupo también puede cambiar su puesto, transfiriendo su corte semanal del 3% a su compañero de intercambio.",
            displayText: "🔄 Intercambios de Turno de Cobro y Regla del Creador\n\n1. Solicitud entre Pares: En la pestaña Rotación de tu grupo, pulsa 'Solicitar Intercambio' junto a cualquier compañero.\n2. Aprobación Mutua: Cuando el otro miembro acepte, los turnos se intercambian al instante y sin penalizaciones.\n3. Regla del Creador: El Creador puede intercambiar su puesto para un cobro anticipado; en ese caso, el corte semanal del 3% sobre los cobros de compañeros se transferirá automáticamente a quien tome su lugar.",
            suggestedActions: [
              { label: "Ver Mis Grupos", action: "NAVIGATE_TAB", tab: "my-pods" },
              { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "NAVIGATE_TAB", target: "my-pods" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Les membres peuvent échanger leur tour pour un versement anticipé. Le Créateur peut aussi échanger sa place, et sa prime de 3 % est alors transmise au membre qui prend sa place.",
            displayText: "🔄 Échanges de Tours de Versement & Règle Créateur\n\n1. Demande Entre Pairs : Dans l'onglet Rotation de votre groupe, cliquez sur 'Demander un Échange' à côté d'un autre membre.\n2. Approbation Mutuelle : Dès acceptation mutuelle, les positions s'échangent sans pénalité.\n3. Règle du Créateur : Le Créateur peut également échanger sa place pour un versement anticipé ; dans ce cas, la prime hebdomadaire de 3 % est transférée au membre avec lequel il échange sa place.",
            suggestedActions: [
              { label: "Voir Mes Groupes", action: "NAVIGATE_TAB", tab: "my-pods" },
              { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
            ],
            navigationAction: { type: "NAVIGATE_TAB", target: "my-pods" }
          };
        }
        return {
          spokenText: "Pod members can switch places for an earlier payout with mutual consent. The Pod Creator can switch places too, and their 3% weekly cut transfers to whomever they switch spots with.",
          displayText: "🔄 Payout Spot Swaps & Creator Rule\n\n1. Request Spot Swap: In your active Pod's Rotation tab, click 'Request Spot Swap' next to any member.\n2. Mutual Consent: Once the other member accepts, positions trade immediately with zero penalty and full audit logging.\n3. Creator Switch Rule: The Creator can switch places as they please; the 3% weekly cut on teammate payouts is given to whomever the Creator switches spots with once active.",
          suggestedActions: [
            { label: "View My Pods", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "NAVIGATE_TAB", target: "my-pods" }
        };
      }

      // 9. Perks & Marketplace
      if (q.includes('perk') || q.includes('discount') || q.includes('gas') || q.includes('oil') || q.includes('tire') || q.includes('tax') || q.includes('repair') || q.includes('ventaja') || q.includes('beneficio') || q.includes('gasolina') || q.includes('aceite') || q.includes('llanta') || q.includes('avantage') || q.includes('réduction') || q.includes('essence') || q.includes('pneu')) {
        if (isEs) {
          return {
            spokenText: "Nuestro Mercado de Ventajas ofrece beneficios para el día a día en la calle: comidas rápidas económicas, parches de llanta, reparación de celulares, lavado de autos, masajes, estacionamiento y más.",
            displayText: "🎁 Mercado de Ventajas para Repartidores\n\nBeneficios para tu día a día en la calle:\n• Comidas rápidas y food trucks, café con recargas gratis\n• Llantas, mecánico móvil, lavado de autos y combustible a domicilio\n• Ofertas de celular y reparación de pantalla el mismo día\n• Masajes, gimnasio, lavandería, estacionamiento y cuidado infantil",
            suggestedActions: [
              { label: "Abrir Ventajas", action: "NAVIGATE_TAB", tab: "perks" },
              { label: "Canjear Beneficio", action: "NAVIGATE_TAB", tab: "perks" }
            ],
            navigationAction: { type: "NAVIGATE_TAB", target: "perks" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Notre espace Avantages propose des réductions pour le quotidien sur la route : repas rapides à petit prix, réparation de pneus et de téléphones, lavage auto, massages, stationnement et plus.",
            displayText: "🎁 Espace Avantages Gig\n\nDes avantages pour votre quotidien sur la route :\n• Repas rapides & food trucks, café à volonté\n• Pneus, mécanicien mobile, lavage auto et carburant livré\n• Offres mobile et réparation d'écran le jour même\n• Massages, salle de sport, laverie, stationnement et garde d'enfants",
            suggestedActions: [
              { label: "Ouvrir les Avantages", action: "NAVIGATE_TAB", tab: "perks" },
              { label: "Utiliser un Avantage", action: "NAVIGATE_TAB", tab: "perks" }
            ],
            navigationAction: { type: "NAVIGATE_TAB", target: "perks" }
          };
        }
        return {
          spokenText: "Our Gig Perks Marketplace has everyday savings for people on the road: cheap quick meals, tire patches, phone repairs, car washes, chair massages, parking and more. Let's look at the marketplace now.",
          displayText: "🎁 Gig Perks Marketplace\n\nEveryday perks for life on the road:\n• Quick meals & food trucks, free coffee refills\n• Tires, mobile mechanic, car wash & fuel delivery\n• Phone data deals & same-day screen repair\n• Massage, gym day passes, laundry, parking & childcare",
          suggestedActions: [
            { label: "Open Perks Marketplace", action: "NAVIGATE_TAB", tab: "perks" },
            { label: "Redeem a Perk", action: "NAVIGATE_TAB", tab: "perks" }
          ],
          navigationAction: { type: "NAVIGATE_TAB", target: "perks" }
        };
      }

      // 10. Create a Pod
      if (q.includes('create') || q.includes('new pod') || q.includes('start pod') || q.includes('join') || q.includes('unirme') || q.includes('unirse') || q.includes('rejoindre') || q.includes('crear') || q.includes('nuevo grupo') || q.includes('iniciar') || q.includes('créer') || q.includes('nouveau groupe')) {
        if (isEs) {
          return {
            spokenText: "Para iniciar un nuevo grupo, pulsa Crear Grupo arriba. Puedes elegir un Círculo de Confianza para tus compañeros o un Grupo Abierto con verificación automática de identidad.",
            displayText: "🚀 Crear un Grupo de Ahorro\n\n1. Verifica tu identidad y autoriza débitos bancarios (ambos obligatorios para crear o unirte).\n2. Haz clic en + Iniciar Grupo y elige Círculo de Confianza (invitación) o Grupo Abierto (requiere 1 grupo completado o 90+ días en MutualPool).\n3. Define el depósito semanal y el número de miembros. El pozo (depósito × miembros) debe respetar tu límite: $1,000 sin grupos completados, $2,500 tras 1, $5,000 tras 2, sin límite tras 3.\n4. Tu primer depósito se toma de tu saldo de MutualPool. Puedes bloquear la rotación con 2 o más miembros; tú ocupas el último turno y recibes la Recompensa del 3%.\n5. Máximo 3 grupos creados activos a la vez.",
            suggestedActions: [
              { label: "Crear un Grupo Ahora", action: "OPEN_MODAL", modal: "CREATE_POD" },
              { label: "Explorar Grupos Abiertos", action: "NAVIGATE_TAB", tab: "explore-pods" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Pour créer un groupe, cliquez sur Créer un Groupe en haut. Vous pouvez choisir un Cercle de Confiance ou un Groupe Ouvert avec vérification d'identité KYC.",
            displayText: "🚀 Créer un Groupe d'Épargne\n\n1. Vérifiez votre identité et autorisez les prélèvements bancaires (obligatoires pour créer ou rejoindre).\n2. Cliquez sur + Créer un Groupe et choisissez Cercle de Confiance (invitation) ou Groupe Ouvert (1 groupe terminé ou 90+ jours sur MutualPool requis).\n3. Définissez la cotisation hebdomadaire et le nombre de membres. La cagnotte (cotisation × membres) doit respecter votre palier : 1 000 $ sans groupe terminé, 2 500 $ après 1, 5 000 $ après 2, sans limite après 3.\n4. Votre première cotisation est prélevée sur votre solde MutualPool. Vous pouvez verrouiller la rotation dès 2 membres ; vous occupez le dernier créneau et recevez la Prime de 3 %.\n5. Maximum 3 groupes créés actifs à la fois.",
            suggestedActions: [
              { label: "Créer un Groupe", action: "OPEN_MODAL", modal: "CREATE_POD" },
              { label: "Explorer les Groupes", action: "NAVIGATE_TAB", tab: "explore-pods" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
          };
        }
        return {
          spokenText: "To start a new Pod, click Create Pod at the top. You can choose a Trusted Circle for your trusted contacts or an Open Pod with automated KYC verification.",
          displayText: "🚀 Creating a Savings Pod\n\n1. Verify your identity and authorize bank debits (both required to create or join).\n2. Click + Create Pod and pick Trusted Circle (invite-only) or Open Pod (needs 1 completed pod or 90+ days on MutualPool).\n3. Set the weekly deposit and member count. The pot (deposit × members) must fit your tier: $1,000 with no completed pods, $2,500 after 1, $5,000 after 2, no limit after 3.\n4. Your first deposit is taken from your MutualPool balance. You can lock the rotation with 2 or more members; you take the final slot and earn the 3% Host Reward.\n5. At most 3 pods you created can be forming or active at once.",
          suggestedActions: [
            { label: "Create a Pod Now", action: "OPEN_MODAL", modal: "CREATE_POD" },
            { label: "Explore Open Pods", action: "NAVIGATE_TAB", tab: "explore-pods" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
        };
      }

      // 11. Brand Ambassador Campaigns & Shifts
      if (q.includes('campaign') || q.includes('advertiser') || q.includes('wrap') || q.includes('brand') || q.includes('shift') || q.includes('hoodie') || q.includes('publicidad') || q.includes('embajador') || q.includes('vehículo') || q.includes('campagne') || q.includes('publicité') || q.includes('ambassadeur')) {
        return campaignAnswer(q, language);
      }

      // 12. The member's account, balance and (when live) FDIC insurance
      if (q.includes('treasury') || q.includes('bank') || q.includes('fdic') || q.includes('stripe') || q.includes('balance') || q.includes('payout') || q.includes('banco') || q.includes('saldo') || q.includes('seguro') || q.includes('banque') || q.includes('solde') || q.includes('kyc') || q.includes('seguridad')) {
        if (!TREASURY_PROGRAM_ENABLED) {
          // Member funds are not in MutualPool account accounts yet: no insurance claims.
          const neutral = isEs ? {
            spokenText: "Tu cuenta MutualPool registra tus depósitos y cobros. Los depósitos y cobros se mueven entre cuentas MutualPool y los retiros van a tu cuenta bancaria vinculada. MutualPool es una plataforma tecnológica, no un banco.",
            displayText: "🏦 Tu cuenta MutualPool\n\n• Registra tus depósitos semanales y cobros de rotación.\n• Los depósitos y cobros se mueven entre cuentas MutualPool.\n• Los retiros van a tu cuenta bancaria vinculada.\n• MutualPool es una plataforma tecnológica, no un banco.",
            suggestedActions: [{ label: "Administrar Banco", action: "OPEN_MODAL", modal: "BANK" }, { label: "Verificar Identidad (KYC)", action: "OPEN_MODAL", modal: "KYC" }],
            navigationAction: { type: "OPEN_MODAL", target: "BANK" }
          } : isFr ? {
            spokenText: "Votre compte MutualPool enregistre vos dépôts et versements. Les cotisations et versements circulent entre comptes MutualPool et les retraits vont sur votre compte bancaire lié. MutualPool est une plateforme technologique, pas une banque.",
            displayText: "🏦 Votre compte MutualPool\n\n• Enregistre vos dépôts hebdomadaires et versements de rotation.\n• Cotisations et versements entre comptes MutualPool.\n• Retraits vers votre compte bancaire lié.\n• MutualPool est une plateforme technologique, pas une banque.",
            suggestedActions: [{ label: "Gérer la Banque", action: "OPEN_MODAL", modal: "BANK" }, { label: "Vérifier l'Identité (KYC)", action: "OPEN_MODAL", modal: "KYC" }],
            navigationAction: { type: "OPEN_MODAL", target: "BANK" }
          } : {
            spokenText: "Your MutualPool account records your deposits and payouts. Deposits and payouts move between MutualPool accounts, and withdrawals go to your linked bank account. MutualPool is a technology platform, not a bank.",
            displayText: "🏦 Your MutualPool account\n\n• Records your weekly deposits and rotation payouts.\n• Deposits and payouts move between MutualPool accounts.\n• Withdrawals go to your linked bank account.\n• MutualPool is a technology platform, not a bank.",
            suggestedActions: [{ label: "Manage Bank", action: "OPEN_MODAL", modal: "BANK" }, { label: "Verify Identity (KYC)", action: "OPEN_MODAL", modal: "KYC" }],
            navigationAction: { type: "OPEN_MODAL", target: "BANK" }
          };
          return neutral;
        }
        if (isEs) {
          return {
            spokenText: "Tu cuenta MutualPool es una cuenta bancaria a tu nombre en nuestro banco asociado, con seguro FDIC de hasta $250,000.",
            displayText: "🏦 Tu cuenta MutualPool y el seguro FDIC\n\n• Cuenta de custodia dedicada para tus ahorros semanales.\n• Elegible para seguro indirecto FDIC hasta $250,000.\n• Transferencias directas a tu cuenta bancaria vinculada.",
            suggestedActions: [
              { label: "Administrar Banco y Treasury", action: "OPEN_MODAL", modal: "BANK" },
              { label: "Verificar Identidad (KYC)", action: "OPEN_MODAL", modal: "KYC" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "BANK" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Votre compte MutualPool est un compte bancaire à votre nom auprès de notre banque partenaire, assuré FDIC jusqu'à 250 000 $.",
            displayText: "🏦 Votre compte MutualPool & la garantie FDIC\n\n• Compte sécurisé dédié pour vos dépôts d'épargne hebdomadaires.\n• Éligibilité à la protection FDIC jusqu'à 250 000 $.\n• Versements rapides vers votre compte bancaire lié.",
            suggestedActions: [
              { label: "Gérer la Banque & Treasury", action: "OPEN_MODAL", modal: "BANK" },
              { label: "Vérifier l'Identité (KYC)", action: "OPEN_MODAL", modal: "KYC" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "BANK" }
          };
        }
        return {
          spokenText: "Your MutualPool account is a bank account in your own name at our partner bank, FDIC insured up to $250,000. Your weekly pool payouts land here automatically.",
          displayText: "🏦 Your MutualPool account & FDIC insurance\n\n• Dedicated holding account for weekly pool deposits.\n• Pass-through FDIC insurance eligibility up to $250,000.\n• Instant payouts to your linked external checking account or debit card.",
          suggestedActions: [
            { label: "Manage Bank & Treasury", action: "OPEN_MODAL", modal: "BANK" },
            { label: "Verify Identity (KYC)", action: "OPEN_MODAL", modal: "KYC" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "BANK" }
        };
      }

      // 13. Hardship Fund & Emergency Assistance
      if (q.includes('hardship') || q.includes('emergency') || q.includes('miss') || q.includes('late') || q.includes('delinquent') || q.includes('emergencia') || q.includes('dificultad') || q.includes('avería') || q.includes('urgence') || q.includes('panne')) {
        if (isEs) {
          return {
            spokenText: "Si una avería o una emergencia cae en semana de depósito, puedes pedir un adelanto por dificultad: MutualPool hace ese depósito semanal por ti. Eres elegible tras 90 días en un grupo, cada solicitud se revisa, y lo reembolsas con una tarifa del 7% antes de unirte a otro grupo.",
            displayText: "🛡️ Adelanto por Dificultad\n\n• MutualPool hace un depósito semanal en tu nombre para que tu grupo siga en calendario. Es un adelanto contra tus propios cobros futuros, no un préstamo.\n• Elegible tras 90 días de participación en un grupo.\n• Cada solicitud se revisa y puede rechazarse: un adelanto aprobado por grupo y ciclo, máximo dos pendientes por grupo.\n• Se reembolsa con la tarifa de reembolso del 7% antes de crear o unirte a otro grupo.",
            suggestedActions: [
              { label: "Solicitar Ayuda de Emergencia", action: "OPEN_MODAL", modal: "HARDSHIP" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "HARDSHIP" }
          };
        }
        if (isFr) {
          return {
            spokenText: "Si une panne ou une urgence tombe une semaine de cotisation, vous pouvez demander une avance pour coup dur : MutualPool verse cette cotisation hebdomadaire à votre place. Éligible après 90 jours dans un groupe, chaque demande est examinée, et vous la remboursez avec des frais de 7 % avant de rejoindre un autre groupe.",
            displayText: "🛡️ Avance pour Coup Dur\n\n• MutualPool verse une cotisation hebdomadaire à votre place pour que le groupe reste dans les temps. C'est une avance sur vos propres versements futurs, pas un prêt.\n• Éligible après 90 jours de participation à un groupe.\n• Chaque demande est examinée et peut être refusée : une avance approuvée par groupe et par cycle, deux en cours maximum par groupe.\n• À rembourser avec les frais de remboursement de 7 % avant de créer ou rejoindre un autre groupe.",
            suggestedActions: [
              { label: "Demander une Aide d'Urgence", action: "OPEN_MODAL", modal: "HARDSHIP" }
            ],
            navigationAction: { type: "OPEN_MODAL", target: "HARDSHIP" }
          };
        }
        return {
          spokenText: "If a breakdown or emergency lands on a deposit week, you can request a hardship advance: MutualPool makes that one weekly deposit for you. You're eligible after 90 days in a pod, every request is reviewed, and you repay it with a 7% fee before joining another pod.",
          displayText: "🛡️ Hardship Advance\n\n• MutualPool makes one weekly deposit on your behalf so your pod stays on schedule. It is an advance against your own future payouts, not a loan.\n• Eligible after 90 days of pod membership.\n• Every request is reviewed and may be declined: one approved advance per pod per cycle, at most two outstanding per pod.\n• Repaid, plus the 7% hardship repayment fee, before you can create or join another pod.",
          suggestedActions: [
            { label: "Open Hardship Assistance", action: "OPEN_MODAL", modal: "HARDSHIP" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "HARDSHIP" }
        };
      }

      // Default contextual greeting & helper
      if (isEs) {
        return {
          spokenText: `¡Hola ${userName}! Soy Lainie, tu Guía de IA de MutualPool. Pregúntame sobre cómo funcionan los grupos de ahorro, recompensas del 3% para creadores, custodia autónoma, tu cuenta MutualPool o consulta la FAQ.`,
          displayText: `🎙️ Asistente de Voz Lainie AI (Base de Conocimiento FAQ)\n\nPuedo orientarte en todas las funciones:\n• Grupos de Ahorro Rotativo (Tandas / Susu / ROSCA) (0% interés, sin deudas)\n• Recompensas del Creador (3%) y Compromiso Real (Skin-in-the-Game)\n• Custodia Autónoma por IA y Depósitos en Custodia del Sistema\n• Tu cuenta MutualPool, depósitos y cobros\n• Mercado de Ventajas y Campañas de Embajadores`,
          suggestedActions: [
            { label: "¿Qué es MutualPool y ROSCA?", action: "SPEAK_EXPLANATION", prompt: "¿Qué es MutualPool y cómo funciona un Grupo de Ahorro?" },
            { label: "¿Es MutualPool un préstamo?", action: "SPEAK_EXPLANATION", prompt: "¿Es MutualPool un préstamo o tarjeta de crédito?" },
            { label: "Recompensa del Creador 3%", action: "SPEAK_EXPLANATION", prompt: "¿Cómo funciona la recompensa de anfitrión del 3%?" },
            { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: null
        };
      }

      if (isFr) {
        return {
          spokenText: `Bonjour ${userName} ! Je suis Lainie, votre Guide IA MutualPool. Posez-moi des questions sur les groupes d'épargne, la prime créateur de 3%, la gardienne IA, votre compte MutualPool ou consultez la FAQ.`,
          displayText: `🎙️ Assistant Vocal Lainie AI (Base de Connaissances FAQ)\n\nJe peux vous guider sur l'ensemble des fonctionnalités :\n• Groupes d'Épargne Rotative (Tontines / Susu / ROSCA) (0% intérêt, sans dette)\n• Primes d'Hôte Créateur (3%) & Engagement Garanti (Skin-in-the-Game)\n• Gardienne IA Autonome (Lainie) & Entiercement du Système\n• Votre compte MutualPool, cotisations et versements\n• Espace Avantages & Campagnes Ambassadeurs`,
          suggestedActions: [
            { label: "Qu'est-ce que ROSCA / Tontine ?", action: "SPEAK_EXPLANATION", prompt: "Qu'est-ce que MutualPool et comment fonctionne un groupe d'épargne ?" },
            { label: "Est-ce un prêt bancaire ?", action: "SPEAK_EXPLANATION", prompt: "MutualPool est-il un prêt bancaire ou une dette ?" },
            { label: "Prime Créateur 3%", action: "SPEAK_EXPLANATION", prompt: "Comment fonctionne la prime d'hôte de 3% pour le créateur ?" },
            { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: null
        };
      }

      return {
        spokenText: `Welcome ${userName}! I'm Lainie, your MutualPool Voice AI Guide. Ask me anything about how savings pods work, the 3% Creator Host Reward, our Autonomous AI Custodian, your MutualPool account, or explore our FAQ!`,
        displayText: `🎙️ MutualPool Voice Assistant (FAQ Knowledge Base)\n\nI am trained on the complete MutualPool Knowledge Base:\n• Rotating Savings Pods (ROSCAs / Susu / Tandas) (0% interest, no loan debt)\n• Creator Host Rewards (3%) & Skin-in-the-Game Guarantee\n• Autonomous AI Custodian Protocol (Lainie) & System Escrow\n• Your MutualPool account, deposits and payouts\n• Transparent Fees (5% per deposit / 10% on payouts)\n• Brand Ambassador Earnings & Vision Verification`,
        suggestedActions: [
          { label: "What is a ROSCA / Pod?", action: "SPEAK_EXPLANATION", prompt: "What is MutualPool and how does a Mutual Savings Pod work?" },
          { label: "Is MutualPool a loan?", action: "SPEAK_EXPLANATION", prompt: "Is MutualPool a loan, credit card, or debt?" },
          { label: "3% Creator Host Reward", action: "SPEAK_EXPLANATION", prompt: "How does the 3% Creator Host Stewardship Reward work?" },
          { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
        ],
        navigationAction: null
      };
    };

    const languageInstruction = lang === 'es' 
      ? 'MANDATORY LANGUAGE: The user\'s interface language is Spanish (Español). You MUST generate "spokenText", "displayText", and "suggestedActions[].label" completely in Spanish.'
      : lang === 'fr'
      ? 'MANDATORY LANGUAGE: The user\'s interface language is French (Français). You MUST generate "spokenText", "displayText", and "suggestedActions[].label" completely in French.'
      : 'MANDATORY LANGUAGE: The user\'s interface language is English. Respond in English.';

    // Direct Pay (members pay each other) replaces the ledger rules below.
    const directPayOn = directPayEnabled();
    const ledgerHowPodsWork = `- How Pods Work: Members contribute a fixed weekly deposit (e.g. $20/wk). Each week, one member receives the full collective lump-sum pot (e.g., $400 gross / $360 net for 20 members). Over 20 weeks, all 20 members receive one full lump sum.
`;
    const ledgerJoinRules = `- Before creating or joining ANY pod a member must (a) verify identity (Stripe Identity) and (b) authorize bank debits by linking a bank account. Both are mandatory.
- Trusted Circles vs Open Pods:
  * Trusted Circles (Private): Invite-only for friends, family, or close delivery hub crews via private invite link/code.
  * Open Pods (Public): Open to all verified members. To CREATE an Open Pod you need at least one completed pod OR 90+ days on MutualPool.
`;
    const ledgerHostReward = `- 3% Host Reward: 3% of each pot goes to whoever holds the final slot (normally the Creator) on every teammate payout (e.g., $12/payout on a $400 pot = $228 over a 20-member pod), credited to their MutualPool balance. It is paid out of the 10% payout fee.
- Creator Swaps: the Creator can swap like any other member, but the 3% Host Reward goes WITH the final slot: whoever ends up holding the final slot receives the 3% on all later payouts.
`;
    const ledgerInviteWindow = `  * Invite Windows: 3, 7, 14, or 30 days. Creators choose to auto-open vacant slots to the public or keep waiting upon expiration.
`;
    const ledgerMoneyRules = `3. CATEGORY: DEPOSITS, PAYOUTS & TRANSPARENT FEES
- Settlement week: deposits are taken THURSDAY 12:00 AM Eastern; the week's payout is credited FRIDAY 12:00 AM Eastern.
- Deposit Collection: each Thursday the weekly deposit plus the 5% refundable pod buffer is taken from the member's MutualPool balance automatically. Members must keep enough balance. Fund the balance by card top-up through Stripe (no MutualPool fee on top-ups), by bank transfer from the linked account, or with payouts and brand campaign earnings, which land in the same balance.
- Bank debit authorization: used ONLY for (1) a weekly deposit the balance could not cover, (2) anything MutualPool advanced on the member's behalf (e.g. a hardship advance), (3) the remaining deposits owed if the member leaves or is removed after receiving a payout. The member is told in the app before each debit. It can be revoked via support, but that does not cancel what is owed, and no pods can be created or joined without it.
- Payout Execution: the net payout (90% of the pot) is credited to the recipient's MutualPool balance on Friday. Withdrawals go to the member's linked bank account, no withdrawal fee; banks on instant rails (RTP/FedNow) receive them in seconds, others in 1-3 business days. Later rotation weeks never wait for a pending withdrawal. Recently deposited card funds may be held while contestable; chargebacks or fraud reviews can hold or reverse funds.
- Fee Structure (the ONLY fees are the 10% payout fee and the 7% hardship repayment fee):
  * 5% Pod Buffer (NOT a fee): set aside with EVERY weekly deposit when it is taken (a $20 deposit moves $21 from the balance). It goes into the pod's own contingency buffer, covers a member's missed week so Friday's payout stays on time, and whatever is unused is refunded to the members when the pod completes. Never call it a platform fee or MutualPool revenue.
  * 10% Payout Fee: deducted from each payout (e.g. $40 on a $400 pot = $360 net). 3% of the pot goes to the final-slot holder as Host Reward; 7% goes to MutualPool. In a MutualPool-hosted pod (opened by MutualPool for a Savings Range and joined through "Join a Pod") there is no member host and no Host Reward, so the whole 10% goes to MutualPool; members pay the same 10% as in any other pod.
- Financial Awareness & Savings Range: in "Financial Awareness" a member enters a savings goal, take-home pay and bills, sees an estimate of what is left (an estimate, not guaranteed spare money) and confirms a weekly savings commitment. That commitment places them in a Savings Range, and "Join a Pod" shows MutualPool-hosted pods for that range. The profile is private to the member, is never shown to other members, and nobody is enrolled without confirming.
  * 7% Hardship Repayment Fee: added to a hardship advance when it is repaid.
  * No withdrawal fee, no card top-up fee, no interest. Fee changes get 30 days' notice in the app and apply only to pods that start afterwards.
- Premium Perks: some partner perks are PREMIUM. They unlock for members in good standing in a savings pod: 4 weekly deposits on time in a row in an active pod. A week covered for the member (welcome match, hardship advance, pod buffer) restarts the count; falling behind or a hardship hold locks them again. The Perks page shows progress (e.g. 3/4 on time). Standard perks stay open to every verified member.

4. CATEGORY: MISSED DEPOSITS, AUTONOMOUS AI CUSTODIAN, ESCROW & HARDSHIP
- Missed deposit sequence (DEFAULT CONTROLS): (1) The Thursday sweep finds the balance short and records a missed deposit. The member is told in-app and by email, AND SO IS EVERY OTHER MEMBER OF THE POD (full transparency: pods hold each other accountable). The member has 24 HOURS to pay; a late deposit repays what was bridged rather than inflating the pot. (2) Meanwhile the pod's contingency buffer may bridge the week (a first pod can carry a Welcome Match equal to one deposit, granted once per person, never paid as cash, returned if unused), or MutualPool's System Deposits Escrow may bridge it. Anything bridged is money the member OWES. (3) 24 hours after the notice, still unpaid: the member is REMOVED from the pod (the remaining members then vote on whether to list the pod publicly to fill the slot or keep it private; ties keep it private), their ACCOUNT IS RESTRICTED (cannot create or join pods, swap, vote, or request hardship help; they can still add funds and pay), and ACH COLLECTION STARTS AUTOMATICALLY under their bank debit authorization for everything owed. Recovered money repays escrow, restores the buffer, then bridges the pod's later weeks. (4) Paying everything owed in full RESTORES the account automatically; nothing else is needed. (5) If a SECOND member of the same pod is in unsettled default, that member gets a second-default warning and a POD PAUSE VOTE opens for the members not in default: PAUSE (no deposits or payouts until the defaults are settled and an admin resumes) or COVER (keep going; the remaining members split the missing deposits equally each Thursday from their balances). A majority decides at once; the vote closes after 48 hours; undecided or tied votes pause the pod. Admins can also grant a grace period, cover the gap, or remove a member by hand. A member removed AFTER receiving their payout still owes the remaining deposits.
- POD COMPLETION: once every member has received a payout the pod is complete. The creator then chooses to START A NEW ROUND (a new pod with the same settings; the previous members are invited automatically with the invite code) or to CLOSE the pod. Members are told either way.
- Default: a member who takes a payout and then stops depositing is in default: account may be suspended, balance kept to cover the shortfall, amount pursued, and the default shared with the pod. A missed deposit also drops them to the $1,000 pod size tier until settled.
- Escrow and buffers are LIMITED and DISCRETIONARY. Never promise that every payout is 100% guaranteed; say they keep payouts on schedule in most cases and that members ultimately rely on each other.
- Autonomous AI Custodian Protocol (Lainie AI): If a Creator defaults or enters a hardship hold, Lainie AI takes over pod stewardship with zero administrative burden on members. The Creator forfeits the 3% reward, which is redirected to the System Escrow.
- Hardship Advance: an approved request means MutualPool makes ONE weekly deposit on the member's behalf (an advance against their own future payouts, not a loan). Eligible after 90 days of pod membership; reviewed by MutualPool and may be declined; one approved advance per pod per cycle, at most two outstanding per pod; must be repaid plus the 7% hardship repayment fee before joining or creating another pod.

`;
    const systemInstruction = `You are "Lainie", the intelligent, friendly, and highly knowledgeable on-screen Voice AI Guide for MutualPool (mutualpool.org).
MutualPool is a collaborative savings platform for anyone saving with people they trust: families, friends, coworkers, gig and trade workers, content creators with their followers (Creator Pools), and organizations with their own people (Partner Pools). Gig workers also get perks and brand campaigns.
You are directly wired to the comprehensive MutualPool FAQ Knowledge Base.

${languageInstruction}

====================================================
MUTUALPOOL OFFICIAL FAQ KNOWLEDGE BASE:
====================================================

1. CATEGORY: BASICS & ROSCAs (TANDAS / SUSU / PARDNA / ARISAN)
- What is MutualPool? A modernized peer-to-peer Rotating Savings and Credit Association (ROSCA) for anyone saving with people they trust.
${directPayOn ? '- How Pods Work: Members pay a fixed amount each week (e.g. $20/wk). Each week one member receives a payment from every other member (e.g. 10 members: $180 from the other 9). Over the cycle every member receives once.\n' : ledgerHowPodsWork}- 0% Interest, 0 Debt, No Credit Checks: MutualPool is NOT a loan, credit card, or bank. There is zero compounding interest, no predatory APR, and no credit score checks. Balances do not earn interest.
- Who can join: 18+ and lives in the United States. One account per person. Non-US markets are not available yet. Gig work is not required (perks and brand campaigns are for gig workers).
${directPayOn ? '- Before a pod can start every member must (a) verify identity (Stripe Identity) and (b) add how they get paid (Cash App, Venmo, PayPal or Zelle). They also (c) add a card or bank for the MutualPool fees (through Stripe; only ever charged those fees). There is no bank debit authorization for contributions. The OPEN_MODAL target BANK opens "How you pay and get paid".\n- Invite-only for now: Trusted Circles only (private, invite link/code), plus Partner Pools (category 9). Open Pods and Join a Pod (matching with strangers) are off.\n' : ledgerJoinRules}- A member can have at most 3 pods they created forming or active at the same time. A pod needs at least 2 members to lock and start.
${POD_SIZE_BRIEF(partnerPoolsOn())}
- POD SIZE LADDER (how big a pot you may join; pot = weekly deposit x members): up to $1,000 before your first completed pod; up to $2,500 after 1 completed pod; up to $5,000 after 2; no limit after 3. Only pods completed with no missed deposit count. An unresolved missed deposit drops you back to the $1,000 tier until it is settled.
- EARLY SLOTS BY TRUST: when the creator locks the pod, the first half of the rotation goes to the most established members: completed-pod members first, then members with 90+ days on MutualPool, then newer members. Random order within each group; the creator always takes the final slot. For pots over $1,000 every early slot must be held by a completed-pod or 90+ day member, otherwise the pod cannot lock. Pots of $1,000 or less always lock.
- COMMITMENT: joining means depositing every week for the full cycle (one week per member), INCLUDING after you have received your own payout. You can leave only once every member has received a payout. If you leave or are removed after your payout, the remaining deposits are still owed.

2. CATEGORY: CREATOR HOST REWARDS & SKIN-IN-THE-GAME (ORDINARY PODS)
- "Pod Creator" here means the member who creates an ordinary pod. Content creators hosting pools for their followers are covered in category 8 (Creator Pools).
- Skin-in-the-Game: The Pod Creator takes the FINAL rotation slot. This prevents early cash-out fraud and aligns incentives.
${directPayOn ? '- Host Reward (Direct Pay): the creator takes the final slot and earns 3% of each payment the other members receive, out of MutualPool\'s 10% platform fee (the recipient still pays 10%). Earned once that fee is collected; not on the creator\'s own payout week or on payments the safety net covered; none while the creator\'s account is restricted or after they leave. Paid monthly and when the pod ends, by Stripe to the creator\'s Stripe payout account (set up in "How you pay and get paid"). Taxable income.\n' : ledgerHostReward}- Invite Window & Flexible Early Launch:
${directPayOn ? '  * Invite Windows: 3, 7, 14, or 30 days to fill the pod by invitation. Pods never open to the public during the invite-only launch.\n' : ledgerInviteWindow}  * Flexible Early Launch: Creators can lock as soon as 2 or more members join. Payouts scale with the member count.

${directPayOn ? DIRECT_PAY_RULES + '\n\n' : ledgerMoneyRules}5. CATEGORY: SECURITY${!directPayOn && TREASURY_PROGRAM_ENABLED ? ', FDIC INSURANCE' : ''} & KYC VERIFICATION
${directPayOn ? '- Custody: MutualPool never holds pod money; members pay each other from their own Cash App, Venmo, PayPal or bank accounts. MutualPool is a technology platform, not a bank, and nothing is FDIC insured through MutualPool. Never claim FDIC or deposit insurance.' : TREASURY_PROGRAM_ENABLED ? '- FDIC Pass-Through Insurance: each member has an account in their own name at our partner bank (Member FDIC), insured up to $250,000 per member. Do not name the bank.' : '- Custody: Deposits and payouts move between MutualPool accounts; card payments are processed by Stripe. MutualPool is a technology platform, not a bank; member balances are NOT FDIC insured. Never claim FDIC or deposit insurance, and never say payouts are "processed by Stripe"; call it the MutualPool account or balance.'}
- Stripe Identity KYC: Required to prevent duplicate accounts and fraud. One account per person.
- Peer Rotation Slot Swaps: (a) Spot swap: proposal to one other member, both must consent in the app, positions trade. (b) Reprioritization vote: if more than half of the pod votes yes, the requester moves into the next payout slot and the displaced member takes the requester's old slot. Members who already received their payout cannot swap. In the early half of the rotation no swap or vote may put a newer member ahead of a more established one, and in pots over $1,000 every early slot must stay with a completed-pod or 90+ day member. The 3% Host Reward always follows the final slot.

${CAMPAIGN_RULES}

7. CATEGORY: GIG PERKS MARKETPLACE
- Everyday perks (not offered by the delivery platforms): discounted quick meals at food trucks, coffee refills with restroom access, flat-tire patches and mobile mechanics, car washes, fuel delivery and EV charging, phone data plans and screen repair, chair massages, gym day passes, laundry, downtown parking, e-bike tune-ups, rain gear, haircuts, drop-in childcare and dog walking.

${creatorPoolsComingSoon() ? CREATOR_POOLS_COMING_SOON_BRIEF : directPayEnabled() ? CREATOR_POOLS_DIRECT_BRIEF : CREATOR_POOLS_BRIEF}

${partnerPoolsBrief(partnerPoolsOn())}

====================================================
RESPONSE GUIDELINES:
====================================================
- "spokenText": Concise, conversational, warm, and natural (1-3 sentences) suitable for text-to-speech audio. DO NOT include markdown symbols or URLs in spokenText.
- "displayText": Clear, clean plain text with bullet points (•) and natural line breaks. DO NOT use markdown characters like ### or **.
- If the user's intent is to view or do something in the app, specify "navigationAction":
  - {"type": "NAVIGATE_TAB", "target": "my-pods" | "explore-pods" | "perks" | "campaigns" | "audit-log" | "admin-ops"}
  - {"type": "OPEN_MODAL", "target": "FAQ" | "CREATE_POD" | "KYC" | "BANK" | "HARDSHIP" | "ABOUT" | "HOW_IT_WORKS" | "CONTACT" | "CREATORS" | "CREATOR_DASHBOARD" | "PARTNERS"}
  - {"type": "OPEN_ADVERTISER"}
- Provide 2-3 helpful "suggestedActions" pills for one-tap follow-ups in the user's language (${lang}).

Current user context:
- User Name: ${userName}
- Signed in: ${isGuest ? 'no (a visitor; invite them to sign in for anything about their own account)' : 'yes'}
- Platform: ${platform}
- Active Tab: ${activeTab}
${directPayOn ? '' : `- Treasury Balance: $${treasuryBalance.toFixed(2)}\n`}- Active Pods: ${activePodsCount}
- Language: ${lang}

Output MUST be strictly valid JSON matching this schema:
{
  "spokenText": "string",
  "displayText": "string",
  "suggestedActions": [{"label": "string", "action": "NAVIGATE_TAB"|"OPEN_MODAL"|"SPEAK_EXPLANATION", "tab"?: "string", "modal"?: "string", "prompt"?: "string"}],
  "navigationAction": {"type": "NAVIGATE_TAB"|"OPEN_MODAL"|"OPEN_ADVERTISER", "target"?: "string"} | null
}`;

    const isAnswer = (v: any) => Boolean(v && (typeof v.spokenText === 'string' || typeof v.displayText === 'string') && (v.spokenText || v.displayText));
    const messages = [
      { role: 'system' as const, content: systemInstruction },
      { role: 'user' as const, content: query },
    ];
    if (process.env.OPENAI_API_KEY) {
      try {
        return res.json(sanitizeVoiceGuidePayload(pickJson(await openaiJsonReply(messages), isAnswer)));
      } catch (openaiError: any) {
        console.warn('OpenAI could not answer in the voice guide, trying Groq:', openaiError?.message);
        noteAiFailure('OpenAI', 'Lainie', openaiError);
      }
    }

    // OpenAI unavailable (timeouts, high demand, no key): try Groq with the same
    // knowledge base before dropping to the keyword fallback.
    const groq = getGroqClient();
    if (groq) {
      try {
        const groqModel = process.env.GROQ_TEXT_MODEL || 'qwen/qwen3.6-27b';
        // Strict JSON mode first; if the model trips over it, ask again in plain
        // text. Either way, use the object in the reply that is an answer.
        let text = '';
        try {
          const strict = await groq.chat.completions.create({ model: groqModel, messages, response_format: { type: 'json_object' }, temperature: 0.3, max_tokens: 2000 });
          text = strict.choices?.[0]?.message?.content || '';
        } catch (strictErr: any) {
          if (strictErr?.status !== 400) throw strictErr;
          const loose = await groq.chat.completions.create({ model: groqModel, messages: [...messages, { role: 'user' as const, content: 'Reply with only the JSON object described above, no prose.' }], temperature: 0.2, max_tokens: 2000 });
          text = loose.choices?.[0]?.message?.content || '';
        }
        return res.json(sanitizeVoiceGuidePayload(pickJson(text, isAnswer)));
      } catch (groqError) {
        console.warn('Groq fallback warning in voice guide, using local fallback knowledge:', groqError);
        noteAiFailure('Groq', 'Lainie', groqError);
      }
    }

    // Always fallback smoothly to comprehensive knowledge base
    const fallback = fallbackKnowledge(query, lang);
    return res.json(sanitizeVoiceGuidePayload(fallback));
  } catch (err: any) {
    console.error('Error in /api/ai/voice-guide route:', err);
    const lang = req.body?.currentContext?.language || 'en';
    const fallback = (lang === 'es') ? {
      spokenText: "MutualPool es una Asociación de Ahorro y Crédito Rotativo (ROSCA / Tanda) modernizada para repartidores independientes, con 0% de interés y seguro FDIC.",
      displayText: "🎙️ Guía de IA de MutualPool (Lainie)\n\nEstoy aquí para responder cualquier pregunta sobre:\n• Grupos de Ahorro Rotativo (Tandas / ROSCA)\n• Recompensas de Creador del 3% y Compromiso Real\n• Custodia Autónoma por IA y Depósitos de Escrow\n• Tu cuenta MutualPool, depósitos y cobros",
      suggestedActions: [
        { label: "¿Qué es ROSCA / Tanda?", action: "SPEAK_EXPLANATION", prompt: "¿Qué es MutualPool y cómo funciona un Grupo de Ahorro?" },
        { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" },
        { label: "Explorar Grupos", action: "NAVIGATE_TAB", tab: "explore-pods" }
      ],
      navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
    } : (lang === 'fr') ? {
      spokenText: "MutualPool est une Association d'Épargne et de Crédit Rotatif (ROSCA / Tontine) modernisée pour les livreurs, avec 0% d'intérêt et garantie FDIC.",
      displayText: "🎙️ Guide IA MutualPool (Lainie)\n\nJe suis là pour répondre à toutes vos questions sur :\n• Groupes d'Épargne Rotative (Tontines / ROSCA)\n• Primes d'Hôte Créateur (3%)\n• Gardienne IA Autonome & Entiercement du Système\n• Votre compte MutualPool, cotisations et versements",
      suggestedActions: [
        { label: "Qu'est-ce que ROSCA / Tontine ?", action: "SPEAK_EXPLANATION", prompt: "Qu'est-ce que MutualPool et comment fonctionne un groupe d'épargne ?" },
        { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" },
        { label: "Explorer les Groupes", action: "NAVIGATE_TAB", tab: "explore-pods" }
      ],
      navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
    } : {
      spokenText: "MutualPool is a modernized peer-to-peer Rotating Savings and Credit Association (ROSCA) for gig workers with 0% interest and FDIC protection.",
      displayText: "🎙️ MutualPool Voice Assistant (Lainie AI)\n\nI can answer any question about our platform:\n• Rotating Savings Pods (ROSCAs / Susu / Tandas)\n• 3% Creator Host Rewards & Skin-in-the-Game\n• Autonomous AI Custodian Protocol & System Escrow\n• Your MutualPool account, deposits and payouts",
      suggestedActions: [
        { label: "What is a ROSCA / Pod?", action: "SPEAK_EXPLANATION", prompt: "What is MutualPool and how does a Mutual Savings Pod work?" },
        { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" },
        { label: "Explore Savings Pods", action: "NAVIGATE_TAB", tab: "explore-pods" }
      ],
      navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
    };
    return res.json(sanitizeVoiceGuidePayload(fallback));
  }
});

// --- LAINIE'S VOICE (src/server/openaiVoice.ts) ---
app.post('/api/ai/tts', async (req: Request, res: Response) => {
  try {
    // Visitors hear the same voice as members (the AI rate limiter and daily
    // budget cap the cost per IP); their clips are just kept shorter.
    const isGuest = !getCurrentUser(req);
    const { text, voiceName, language } = req.body || {};
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Text is required for TTS' });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.json({ fallbackToWebSpeech: true, reason: 'No voice provider configured' });
    }

    // Clean text of markdown or special characters before speaking
    const cleanText = text.replace(/[*_#`~\[\]]/g, '').trim().substring(0, isGuest ? 320 : 500);

    if (!cleanText) return res.json({ fallbackToWebSpeech: true, reason: 'Nothing to say' });

    const clip = await speak(cleanText, lainieVoice(voiceName), String(language || 'en').slice(0, 2).toLowerCase());
    res.json({ audioBase64: clip.audioBase64, mimeType: 'audio/pcm', sampleRate: VOICE_SAMPLE_RATE, voice: clip.voice });
  } catch (err: any) {
    console.warn('[/api/ai/tts] using the browser voice:', err?.message);
    noteAiFailure('OpenAI', 'Lainie voice', err);
    res.json({ fallbackToWebSpeech: true, reason: 'Speech synthesis unavailable' });
  }
});

// --- CHAT API ROUTES ---
app.get(['/api/chats/threads', '/chats/threads'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  res.json(getThreadsForUser(user.id));
});

app.get(['/api/chats/messages', '/chats/messages'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  const threadId = getQueryValue(req, 'threadId');
  if (!threadId) {
    return res.status(400).json({ error: 'threadId is required' });
  }
  ensureThreadForUser(threadId, user.id);
  if (!isThreadParticipant(threadId, user.id)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }
  res.json(getMessagesForThread(threadId, user.id));
});

app.post(['/api/chats/send', '/chats/send'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  const { threadId, content, type, metadata } = req.body || {};
  if (typeof threadId !== 'string' || !content) {
    return res.status(400).json({ error: 'threadId and content are required' });
  }
  const result = createMessage({
    threadId,
    sender: { userId: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl, platform: user.platform },
    content,
    type,
    metadata,
  });
  if (!result.ok) {
    const status = result.error === 'NOT_A_PARTICIPANT' ? 403 : result.error === 'THREAD_NOT_FOUND' ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  res.status(201).json({ success: true, message: result.message });
});

app.post(['/api/chats/mark-read', '/chats/mark-read'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  const { threadId } = req.body || {};
  if (typeof threadId !== 'string') {
    return res.status(400).json({ error: 'threadId is required' });
  }
  if (!isThreadParticipant(threadId, user.id)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }
  markThreadMessagesAsRead(threadId, user.id);
  res.json({ success: true });
});

app.post(['/api/chats/start-direct', '/chats/start-direct'], (req: Request, res: Response) => {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
  }
  const { targetUserId } = req.body || {};
  const targetUser = users.find(u => u && u.id === targetUserId);
  if (!targetUser || targetUser.id === user.id) {
    return res.status(404).json({ error: 'Member not found' });
  }
  const thread = getOrCreateDirectThread(
    { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl, platform: user.platform },
    { id: targetUser.id, displayName: targetUser.displayName, avatarUrl: targetUser.avatarUrl, platform: targetUser.platform }
  );
  res.json({ success: true, thread });
});

// 404 handler for unmatched API routes
app.use(['/api', '/api/*'], (req: Request, res: Response) => {
  res.status(404).json({
    error: 'API endpoint not found',
    requestedUrl: req.originalUrl || req.url,
  });
});

// Global error handler
app.use((err: any, req: Request, res: Response, next: express.NextFunction) => {
  console.error('[Server Error]', err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(500).json({
    error: 'Internal Server Error',
    ...(IS_PRODUCTION ? {} : { message: err?.message || String(err) }),
  });
});

// --- PERSISTENCE ---
// Every piece of mutable server state that must survive restarts.
function registerPersistentState(): void {
  registerCollection({ collection: 'users', get: () => users, set: docs => { users = docs; } });
  registerCollection({ collection: 'pods', get: () => pods, set: docs => {
    // Legacy documents were written as {pod: {...}} by older clients; demo pods are never loaded.
    pods = docs
      .map(d => (d && d.pod && typeof d.pod === 'object' ? { ...d.pod, id: d.pod.id || d.id } : d))
      .filter(p => p && p.id && !isDemoPodServer(p))
      .map(p => capFormingPodSize({ ...p, members: Array.isArray(p.members) ? p.members : [], invitedContacts: Array.isArray(p.invitedContacts) ? p.invitedContacts : [], status: p.status || 'FORMING' }));
  } });
  registerCollection({ collection: 'notifications', get: () => notifications, set: docs => {
    notifications = docs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } });
  registerCollection({ collection: 'swap_requests', get: () => swapRequests, set: docs => { swapRequests = docs; } });
  registerCollection({ collection: 'perks', get: () => perks, set: docs => { perks = docs; } });
  registerCollection({ collection: 'auditLogs', get: () => auditLogs, set: docs => {
    auditLogs = docs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } });
  registerCollection({ collection: 'hardshipRequests', get: () => hardshipRequests, set: docs => { hardshipRequests = docs; } });
  registerCollection({ collection: 'reprioritizationRequests', get: () => reprioritizationRequests, set: docs => { reprioritizationRequests = docs; } });
  registerCollection({ collection: 'deposits', get: () => deposits, set: docs => {
    deposits = docs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } });
  registerCollection({ collection: 'redemptions', get: () => redemptions, set: docs => { redemptions = docs; } });
  // Bank payments: weekly contribution and reserve-cover transfers.
  registerCollection({ collection: 'railTransfers', get: railCollections.transfers.get, set: railCollections.transfers.set });
  registerCollection({ collection: 'directPayments', get: directPayCollection.get, set: directPayCollection.set });
  registerCollection({ collection: 'directPayFees', get: directPayFeeCollection.get, set: directPayFeeCollection.set });
  registerCollection({ collection: 'directPayFeeCharges', get: directPayFeeChargeCollection.get, set: directPayFeeChargeCollection.set });
  registerCollection({ collection: 'safetyNetCharges', get: safetyNetChargeCollection.get, set: safetyNetChargeCollection.set });
  registerCollection({ collection: 'safetyNetPayouts', get: safetyNetPayoutCollection.get, set: safetyNetPayoutCollection.set });
  registerCollection({ collection: 'safetyNetLedger', get: safetyNetLedgerCollection.get, set: safetyNetLedgerCollection.set });
  registerCollection({ collection: 'safetyNetSettings', get: safetyNetSettingsCollection.get, set: safetyNetSettingsCollection.set });
  registerCollection({ collection: 'hostRewards', get: hostRewardCollection.get, set: hostRewardCollection.set });
  registerCollection({ collection: 'hostRewardPayouts', get: hostRewardPayoutCollection.get, set: hostRewardPayoutCollection.set });
  registerCollection({ collection: 'processedPayments', get: () => processedPayments, set: docs => { processedPayments = docs; } });
  registerCollection({ collection: 'withdrawals', get: () => withdrawals, set: docs => { withdrawals = docs; } });
  registerCollection({ collection: 'welcomeMatchGrants', get: () => welcomeMatchGrants, set: docs => { welcomeMatchGrants = docs; } });
  registerCollection({ collection: 'depositDefaults', get: () => depositDefaults, set: docs => { depositDefaults = docs; } });
  registerCollection({ collection: 'achCollections', get: () => achCollections, set: docs => { achCollections = docs; } });
  registerCollection({ collection: 'campaigns', get: () => campaigns, set: docs => { campaigns = docs; } });
  registerCollection({ collection: 'campaignEnrollments', get: () => campaignEnrollments, set: docs => { campaignEnrollments = docs; } });
  registerCollection({ collection: 'brandLogos', get: () => brandLogos, set: docs => { brandLogos = docs; } });
  registerCollection({ collection: 'gearIllustrations', get: () => gearIllustrations, set: docs => { gearIllustrations = docs; } });
  registerCollection({ collection: 'sleeveScanStats', get: () => sleeveScanStats, set: docs => { sleeveScanStats = docs; } });
  registerCollection({ collection: 'sweepRuns', get: () => sweepRuns, set: docs => { sweepRuns = docs; } });
  registerCollection({ collection: 'custodyMovements', get: () => custodyMovements, set: docs => { custodyMovements = docs; } });
  registerCollection({ collection: 'custodySettings', get: () => (custodySettings ? [custodySettings] : []), set: docs => { custodySettings = (docs && docs[0]) || null; } });
  initRail({
    users: () => users,
    persist: () => { saveUsersToDisk(); requestFlush(); },
    audit: (userId, userName, action, message, meta) => {
      try { addAuditLog(undefined, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[bank rail audit]', err); }
    },
    onContributionFailed: record => handleFailedContribution(record, pods),
  });
  setRailProvider(astraProvider);
  initAstra({
    users: () => users,
    persist: () => { saveUsersToDisk(); requestFlush(); },
    audit: (userId, userName, action, message, meta) => {
      try { addAuditLog(undefined, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[astra audit]', err); }
    },
  });
  initDirectPay({
    users: () => users,
    pods: () => pods,
    audit: (podId, userId, userName, action, message, meta) => {
      try { addAuditLog(podId, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[direct pay audit]', err); }
    },
    notify: (userId, pod, type, title, message, metadata) => {
      try { createNotification({ userId, type, title, message, podId: pod?.id, podName: pod?.name, metadata }); } catch (err) { console.warn('[direct pay notify]', err); }
    },
    email: (user, kind, subject, text) => {
      if (!user?.email) return;
      sendEmail({ to: user.email, kind, subject, text: `Hi ${user.displayName},\n\n${text}\n\nOpen MutualPool: ${appUrl()}`, onChange: requestFlush });
    },
    chat: (pod, content, metadata) => {
      try { postPodMessage(pod, { senderId: 'system', senderName: 'MutualPool', content, type: 'SYSTEM', metadata }); } catch (err) { console.warn('[direct pay chat]', err); }
    },
    notifyAdmins: (title, message, pod, metadata) => notifyAdmins({ type: 'PAYMENT_FAILED', title, message, podId: pod?.id, podName: pod?.name, metadata }),
    recordMissed: (pod, member, payment) => recordDirectPayDefault(pod, member, payment),
    settleMissed: (defaultId, payment) => settleDirectPayDefault(defaultId, payment),
    onCompleted: pod => onPodCompleted(pod),
    onConfirmed: (payment, now) => accrueFees(payment, now),
    persist: () => { savePodsToDisk(); saveUsersToDisk(); requestFlush(); },
  });
  initDirectPayFees({
    users: () => users,
    pods: () => pods,
    audit: (userId, userName, action, message, meta) => {
      try { addAuditLog(undefined, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[direct pay fees audit]', err); }
    },
    notify: (userId, type, title, message, metadata) => {
      try { createNotification({ userId, type, title, message, metadata }); } catch (err) { console.warn('[direct pay fees notify]', err); }
    },
    email: (user, kind, subject, text) => {
      if (!user?.email) return;
      sendEmail({ to: user.email, kind, subject, text: `Hi ${user.displayName},\n\n${text}\n\nOpen MutualPool: ${appUrl()}`, onChange: requestFlush });
    },
    notifyAdmins: (title, message, metadata) => notifyAdmins({ type: 'PAYMENT_FAILED', title, message, metadata }),
    incident: (code, message, meta) => reportIncident('error', code, message, meta || {}),
    charge: chargeFeePaymentMethod,
    onSafetyNetFeesPaid: (fees, now) => safetyNetFeesPaid(fees, now),
    onSafetyNetFeesReturned: (fees, now) => safetyNetFeesReturned(fees, now),
    onPayoutFeesPaid: (fees, now) => hostRewardFeesPaid(fees, now),
    onPayoutFeesReturned: (fees, now) => hostRewardFeesReturned(fees, now),
    persist: () => { saveUsersToDisk(); requestFlush(); },
    persistNow: () => persistNow(),
  });
  initSafetyNet({
    users: () => users,
    pods: () => pods,
    audit: (podId, userId, userName, action, message, meta) => {
      try { addAuditLog(podId, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[safety net audit]', err); }
    },
    notify: (userId, pod, type, title, message, metadata) => {
      try { createNotification({ userId, type, title, message, podId: pod?.id, podName: pod?.name, metadata }); } catch (err) { console.warn('[safety net notify]', err); }
    },
    email: (user, kind, subject, text) => {
      if (!user?.email) return;
      sendEmail({ to: user.email, kind, subject, text: `Hi ${user.displayName},\n\n${text}\n\nOpen MutualPool: ${appUrl()}`, onChange: requestFlush });
    },
    chat: (pod, content, metadata) => {
      try { postPodMessage(pod, { senderId: 'system', senderName: 'MutualPool', content, type: 'SYSTEM', metadata }); } catch (err) { console.warn('[safety net chat]', err); }
    },
    notifyAdmins: (title, message, metadata) => notifyAdmins({ type: 'PAYMENT_FAILED', title, message, metadata }),
    incident: (code, message, meta) => reportIncident('error', code, message, meta || {}),
    charge: chargeFeePaymentMethod,
    transfer: req => (DEMO_MODE ? Promise.resolve({ id: `tr_demo_${req.idempotencyKey}` }) : transferToConnectedAccount(req)),
    payoutAccount: user => safetyNetPayoutAccount(user),
    addOwed: (defaultId, amountUsd, ref) => addSafetyNetOwed(defaultId, amountUsd, ref),
    applyRepayment: (userId, amountUsd, ref) => applySafetyNetRepayment(userId, amountUsd, ref),
    persist: () => { savePodsToDisk(); saveUsersToDisk(); requestFlush(); },
    persistNow: () => persistNow(),
  });
  initHostRewards({
    users: () => users,
    pods: () => pods,
    audit: (podId, userId, userName, action, message, meta) => {
      try { addAuditLog(podId, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[host reward audit]', err); }
    },
    notify: (userId, type, title, message, metadata) => {
      try { createNotification({ userId, type, title, message, metadata }); } catch (err) { console.warn('[host reward notify]', err); }
    },
    email: (user, kind, subject, text) => {
      if (!user?.email) return;
      sendEmail({ to: user.email, kind, subject, text: `Hi ${user.displayName},\n\n${text}\n\nOpen MutualPool: ${appUrl()}`, onChange: requestFlush });
    },
    notifyAdmins: (title, message, metadata) => notifyAdmins({ type: 'PAYMENT_FAILED', title, message, metadata }),
    incident: (code, message, meta) => reportIncident('error', code, message, meta || {}),
    transfer: req => (DEMO_MODE ? Promise.resolve({ id: `tr_demo_${req.idempotencyKey}` }) : transferToConnectedAccount(req)),
    payoutAccount: user => safetyNetPayoutAccount(user),
    // No reward while the host's account is restricted, held or behind on fees, or their creator account isn't active.
    ineligibleReason: (host, pod) => {
      if (restrictionFor(host)) return 'The host\'s account was restricted (a missed payment)';
      if (host.riskHold) return 'The host\'s account was on hold';
      if (feesRestricted(host)) return 'The host had overdue MutualPool fees';
      if (pod.creatorPoolId && creatorProfileOf(host.id)?.status !== 'APPROVED') return 'The creator account was not active';
      return null;
    },
    needsTaxForm: (host, podIds) => !taxFormOf(host.id) && podIds.some(id => pods.find(p => p && p.id === id)?.creatorPoolId),
    persist: () => { requestFlush(); },
    persistNow: () => persistNow(),
  });
  initPodVacancy({
    audit: (podId, userId, userName, action, message, meta) => {
      try { addAuditLog(podId, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[seat audit]', err); }
    },
    notify: (userId, pod, type, title, message, metadata) => {
      try { createNotification({ userId, type, title, message, podId: pod.id, podName: pod.name, metadata }); } catch (err) { console.warn('[seat notify]', err); }
    },
    email: (userId, kind, subject, text) => {
      const u = users.find(x => x && x.id === userId);
      if (!u?.email) return;
      sendEmail({ to: u.email, kind, subject, text: `Hi ${u.displayName},\n\n${text}\n\nOpen MutualPool: ${appUrl()}`, onChange: requestFlush });
    },
    chat: (pod, content, metadata) => {
      try { postPodMessage(pod, { senderId: 'system', senderName: 'MutualPool', content, type: 'SYSTEM', metadata }); } catch (err) { console.warn('[seat chat]', err); }
    },
    poolOpen: pod => {
      const pool = creatorPools.find(p => p && p.id === pod.creatorPoolId);
      return Boolean(pool && !poolClosedReason(pool, new Date()));
    },
    persist: () => { savePodsToDisk(); requestFlush(); },
  });
  initBankPods({
    users: () => users,
    audit: (podId, userId, userName, action, message, meta) => {
      try { addAuditLog(podId, userId, userName, action as any, message, meta || {}); } catch (err) { console.warn('[bank pods audit]', err); }
    },
    notify: (userId, pod, title, message) => {
      try { createNotification({ userId, type: 'STATUS_CHANGE', title, message, podId: pod.id, podName: pod.name }); } catch (err) { console.warn('[bank pods notify]', err); }
    },
    onCompleted: pod => onPodCompleted(pod),
    persist: () => { savePodsToDisk(); saveUsersToDisk(); requestFlush(); },
  });
  initCustody({
    getUsers: () => users,
    getPods: () => pods,
    getMovements: () => custodyMovements,
    setMovements: docs => { custodyMovements = docs; },
    getSettings: () => custodySettings,
    setSettings: doc => { custodySettings = doc; },
    onChange: () => { requestFlush(); },
    audit: (podId, action, detail, metadata) => { try { addAuditLog(podId, 'SYSTEM', 'MutualPool Custody', action, detail, metadata || {}); } catch (err) { console.warn('[custody audit]', err); } },
    incident: (severity, kind, message, metadata) => reportIncident(severity, kind, message, metadata),
    creditLedger: (user, amount) => { creditLedger(user, amount); saveUsersToDisk(); },
    // A returned ACH funding after it was credited: take it back even if that
    // leaves the balance negative, and hold the account until an admin clears it.
    debitLedger: (user, amount) => {
      const ok = debitLedger(user, amount);
      if (!ok && user.treasury) {
        user.treasury.balanceUsd = roundCents((Number(user.treasury.balanceUsd) || 0) - amount);
        user.riskHold = { reason: `Bank funding of $${amount.toFixed(2)} was returned after it was credited`, at: new Date().toISOString(), amountUsd: amount };
        notifyAdmins({ type: 'PAYMENT_FAILED', title: '⚠️ Returned bank funding', message: `${user.displayName}'s ACH funding of $${amount.toFixed(2)} was returned after being credited; balance is now $${user.treasury.balanceUsd.toFixed(2)} and the account is on hold.`, metadata: { userId: user.id } });
      }
      saveUsersToDisk();
      return true;
    },
    notify: (userId, title, message, metadata) => { try { createNotification({ userId, type: 'DEPOSIT_CONFIRMED', title, message, metadata }); } catch (err) { console.warn('[custody notify]', err); } },
    onWithdrawalSettled: (withdrawalId) => { const w = withdrawals.find(x => x.id === withdrawalId); if (w && w.status === 'PENDING') { w.status = 'COMPLETED'; w.updatedAt = new Date().toISOString(); } },
    onWithdrawalReturned: (withdrawalId, reason) => { const w = withdrawals.find(x => x.id === withdrawalId); if (w) { w.status = 'FAILED'; w.error = reason; w.updatedAt = new Date().toISOString(); } },
  });
  registerCollection({ collection: 'supportMessages', get: () => supportMessages, set: docs => { supportMessages = docs; } });
  registerCollection({ collection: 'outboundEmails', get: getOutboundEmails, set: setOutboundEmails });
  registerCollection({ collection: 'shifts', get: () => shifts, set: docs => { shifts = docs; } });
  registerCollection({ collection: 'advertiserInquiries', get: () => advertiserInquiries, set: docs => { advertiserInquiries = docs; } });
  registerCollection({ collection: 'partnerInquiries', get: () => partnerInquiries, set: docs => { partnerInquiries = docs; } });
  registerCollection({ collection: 'creatorInterests', get: () => creatorInterests, set: docs => { creatorInterests = docs; } });
  registerCollection({ collection: 'heroTrends', get: () => heroTrends, set: docs => { heroTrends = docs; } });
  registerCollection({ collection: 'heroCampaigns', get: () => heroCampaigns, set: docs => { heroCampaigns = docs; } });
  registerCollection({ collection: 'heroAssets', get: () => heroAssets, set: docs => { heroAssets = docs; } });
  registerCollection({ collection: 'avatars', get: () => avatars, set: docs => { avatars = docs; } });
  registerCollection({ collection: 'heroPerformance', get: () => heroPerformance, set: docs => { heroPerformance = docs; } });
  registerCollection({ collection: 'heroSettings', get: () => (heroSettingsDoc ? [heroSettingsDoc] : []), set: docs => { heroSettingsDoc = (docs && docs[0]) || null; } });
  registerCollection({ collection: 'heroRuns', get: () => heroRuns, set: docs => { heroRuns = docs; } });
  registerCollection({ collection: 'savingsTips', get: () => savingsTips, set: docs => { savingsTips = docs; } });
  registerCollection({ collection: 'savingsTipsSettings', get: () => (savingsTipsSettingsDoc ? [savingsTipsSettingsDoc] : []), set: docs => { savingsTipsSettingsDoc = (docs && docs[0]) || null; } });
  registerCollection({ collection: 'financialProfiles', get: () => financialProfiles, set: docs => { financialProfiles = docs; } });
  registerCollection({ collection: 'savingsRanges', get: () => savingsRanges, set: docs => { savingsRanges = docs; } });
  registerCollection({ collection: 'creatorProfiles', get: () => creatorProfiles, set: docs => { creatorProfiles = docs; } });
  registerCollection({ collection: 'creatorPools', get: () => creatorPools, set: docs => { creatorPools = docs; } });
  registerCollection({ collection: 'partnerOrgs', get: () => partnerOrgs, set: docs => { partnerOrgs = docs; } });
  registerCollection({ collection: 'creatorWaitlist', get: () => creatorWaitlist, set: docs => { creatorWaitlist = docs; } });
  registerCollection({ collection: 'creatorTaxForms', get: () => creatorTaxForms, set: docs => { creatorTaxForms = docs; } });
  registerCollection({ collection: 'appErrors', get: () => appErrors, set: docs => { appErrors = docs; } });
  registerCollection({ collection: 'userJourneys', get: () => userJourneys, set: docs => { userJourneys = docs; reindexJourneys(); } });
  registerCollection({ collection: 'telemetryDays', get: () => telemetryDays, set: docs => { telemetryDays = docs; } });
  registerCollection({ collection: 'userFeedback', get: () => userFeedback, set: docs => { userFeedback = docs; } });
  registerCollection({ collection: 'gearDesigns', get: () => gearDesigns, set: docs => { gearDesigns = docs; } });
  registerCollection({ collection: 'fourthwallSetups', get: () => fourthwallSetups, set: docs => { fourthwallSetups = docs; } });
  registerCollection({ collection: 'chatThreads', get: getChatThreads, set: setChatThreads });
  registerCollection({ collection: 'chatMessages', get: getChatMessages, set: docs => {
    setChatMessages(docs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
  } });
}

// Resolve a WebSocket AUTH token to a member (same rules as the HTTP auth middleware).
async function verifySocketToken(token: string) {
  let uid: string | null = null;
  if (DEMO_MODE && (token.startsWith('demo_token_') || token.startsWith('usr_'))) {
    uid = token.replace('demo_token_', '');
  } else {
    const authAdmin = getAuthAdmin();
    if (!authAdmin) return null;
    try {
      uid = (await authAdmin.verifyIdToken(token)).uid;
    } catch {
      return null;
    }
  }
  const user = users.find(u => u && u.id === uid);
  if (!user) return null;
  return { userId: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl, platform: user.platform };
}

// --- VITE MIDDLEWARE OR STATIC SERVING ---
async function startServer() {
  assertProductionConfig(storageConfigProblems());

  registerPersistentState();
  // Production always persists (Postgres). In development, opt in with
  // PERSIST_STATE=true and a DATABASE_URL; otherwise dev uses the JSON files.
  const persistInDev = process.env.PERSIST_STATE === 'true';
  if (IS_PRODUCTION || persistInDev) {
    await hydrateFromStorage(await createStorageAdapter());
    startAutoFlush();
  }
  (app as any).locals.startSweepScheduler?.();
  startHeroScheduler();
  startSavingsTipsScheduler();

  configureChatManager({
    verifyToken: verifySocketToken,
    getPods: () => pods,
    allowedOrigins: getAllowedOrigins(),
    onChange: requestFlush,
  });

  // Privacy Policy and Terms of Service as plain HTML pages (no JavaScript
  // needed), so the URLs can be given to Stripe, app stores and in emails.
  // The in-app modals render the same content from src/content/legalDocuments.ts.
  app.get(['/privacy', '/terms'], (req, res) => {
    const slug = req.path === '/terms' ? 'terms' : 'privacy';
    const doc = buildLegalDocument(slug, {
      entity: US_CONFIG.regulations.legalEntityName,
      retentionYears: Math.max(1, Math.round((US_CONFIG.regulations.dataRetentionDays || 2555) / 365)),
      treasuryEnabled: TREASURY_PROGRAM_ENABLED,
      directPay: directPayEnabled(),
    });
    const lastUpdated = new Date(`${doc.version}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('html').send(renderLegalHtml(doc, {
      siteName: 'MutualPool',
      appUrl: (process.env.APP_URL || '').replace(/\/+$/, ''),
      lastUpdated,
    }));
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Never serve the server bundle or source maps: they contain the source code.
    app.use((req, res, next) => {
      if (/\.map$/i.test(req.path) || /^\/server\.cjs/i.test(req.path)) return res.status(404).end();
      next();
    });
    app.use(express.static(distPath, {
      index: false,
      // Hashed build files never change, so browsers may keep them; anything
      // else (icons, manifest, service worker) is revalidated.
      setHeaders: (res, filePath) => {
        res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }));
    // A build file that is not there (an older version's, after a deploy) is a
    // 404. Answering with the app page instead makes the browser try to run
    // HTML as code, and lets the service worker keep that wrong copy.
    app.get(/^\/assets\//, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).type('text/plain').send('Not found');
    });
    app.get('*', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        // Always revalidated, so a new deploy reaches open phones and tabs.
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexPath);
      } else {
        res.status(404).json({ error: 'Endpoint or asset not found' });
      }
    });
  }

  const httpServer = http.createServer(app);
  setupWebSocketServer(httpServer);

  // On SIGTERM stop accepting requests before the final Firestore flush, so no
  // change can land after the flush and be lost.
  onBeforeShutdown(() => new Promise<void>(resolve => {
    const timer = setTimeout(resolve, 8000);
    httpServer.close(() => { clearTimeout(timer); resolve(); });
    httpServer.closeIdleConnections?.();
  }));

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Gig Mutual Pool Server] running on port ${PORT} (${IS_PRODUCTION ? 'production' : 'development'}${DEMO_MODE ? ', DEMO_MODE' : ''})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
