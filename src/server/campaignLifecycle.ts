// Brand-campaign lifecycle, driven by the advertiser who owns the campaign:
//
//   pending --(MutualPool approves)--> recruiting --launch--> active
//   active <--pause/resume--> paused
//   recruiting | active | paused --end--> completed   (final)
//
// A campaign runs for durationWeeks of live time, counted from launch; time
// spent paused is added to the end. When the time is up the campaign ends by
// itself (campaignLifecycleTick). However it ends, the advertiser gets one
// email with the results and an invitation to run another campaign.
import type { AdCampaign } from '../types';
import type { CampaignAction } from '../lib/campaignLifecycle';

export type { CampaignAction };

export type CampaignEndReason = 'ADVERTISER' | 'ADMIN' | 'SCHEDULE';

/** The lifecycle fields (launchedAt, endsAt, pausedAt, completedAt, ...) are on AdCampaign. */
export type LifecycleCampaign = AdCampaign;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Maps the old status values the app sends to an action, given where the campaign is. */
export function actionForStatus(current: AdCampaign['status'], status: unknown): CampaignAction | null {
  if (status === 'paused') return 'pause';
  if (status === 'completed') return 'end';
  if (status === 'active') return current === 'paused' ? 'resume' : 'launch';
  return null;
}

/** Applies an advertiser's action. Returns a message if it isn't allowed now. */
export function applyCampaignAction(c: LifecycleCampaign, action: CampaignAction, now: Date): string | null {
  const iso = now.toISOString();
  switch (action) {
    case 'launch':
      if (c.status !== 'recruiting') return c.status === 'pending' ? 'MutualPool has not approved this campaign yet.' : `A ${c.status} campaign can't be launched.`;
      c.status = 'active';
      c.launchedAt = iso;
      c.endsAt = new Date(now.getTime() + Math.max(1, c.durationWeeks || 1) * WEEK_MS).toISOString();
      delete c.pausedAt;
      return null;
    case 'pause':
      if (c.status !== 'active' && c.status !== 'recruiting') return `A ${c.status} campaign can't be paused.`;
      c.status = 'paused';
      c.pausedAt = iso;
      return null;
    case 'resume': {
      if (c.status !== 'paused') return 'Only a paused campaign can be resumed.';
      // Paused before it was ever launched: resuming launches it.
      if (!c.launchedAt) {
        c.status = 'recruiting';
        return applyCampaignAction(c, 'launch', now);
      }
      const pausedMs = c.pausedAt ? Math.max(0, now.getTime() - new Date(c.pausedAt).getTime()) : 0;
      if (c.endsAt) c.endsAt = new Date(new Date(c.endsAt).getTime() + pausedMs).toISOString();
      c.status = 'active';
      delete c.pausedAt;
      return null;
    }
    case 'end':
      if (c.status !== 'active' && c.status !== 'recruiting' && c.status !== 'paused') return `A ${c.status} campaign can't be ended.`;
      return null; // the caller ends it with endCampaign (so the email goes out)
    default:
      return 'Unknown action.';
  }
}

export function endCampaign(c: LifecycleCampaign, reason: CampaignEndReason, now: Date): void {
  c.status = 'completed';
  c.completedAt = now.toISOString();
  c.endedReason = reason;
  delete c.pausedAt;
}

/** Live campaigns whose time is up. */
export function campaignsDueToEnd(campaigns: LifecycleCampaign[], now: Date): LifecycleCampaign[] {
  return campaigns.filter(c => c.status === 'active' && c.endsAt && new Date(c.endsAt).getTime() <= now.getTime());
}

export interface CampaignResults {
  shifts: number;
  couriers: number;
  shiftPayUsd: number;
  estimatedImpressions: number;
}

/** ~1,450 impressions per verified courier shift (the figure used on the advertiser page). */
export const IMPRESSIONS_PER_SHIFT = 1450;

export function campaignResults(campaignId: string, shifts: Array<{ campaign: { id: string }; status: string; payoutEligible?: boolean; courierId: string; payoutAmountUsd?: number }>): CampaignResults {
  const done = shifts.filter(s => s.campaign.id === campaignId && s.status === 'COMPLETED' && s.payoutEligible);
  return {
    shifts: done.length,
    couriers: new Set(done.map(s => s.courierId)).size,
    shiftPayUsd: Math.round(done.reduce((a, s) => a + (Number(s.payoutAmountUsd) || 0), 0) * 100) / 100,
    estimatedImpressions: done.length * IMPRESSIONS_PER_SHIFT,
  };
}

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) : '');

export function campaignEndedEmail(c: LifecycleCampaign, r: CampaignResults, opts: { name: string; appUrl: string }): { subject: string; text: string } {
  const how = c.endedReason === 'SCHEDULE' ? `It reached the end of its ${c.durationWeeks}-week run` : c.endedReason === 'ADMIN' ? 'MutualPool ended it' : 'You ended it';
  const ran = c.launchedAt ? `It ran from ${day(c.launchedAt)} to ${day(c.completedAt)}.` : `It ended on ${day(c.completedAt)} before it was launched.`;
  const results = r.shifts
    ? [
        `- Verified courier shifts: ${r.shifts.toLocaleString('en-US')}`,
        `- Couriers who wore your gear: ${r.couriers.toLocaleString('en-US')}`,
        `- Estimated street impressions: about ${r.estimatedImpressions.toLocaleString('en-US')}`,
        `- Shift pay to couriers: $${r.shiftPayUsd.toFixed(2)}`,
      ].join('\n')
    : '- No verified courier shifts were completed.';
  return {
    subject: `Your campaign "${c.title}" has ended`,
    text: [
      `Hi ${opts.name},`,
      '',
      `Your MutualPool campaign "${c.title}" for ${c.brandName} has ended. ${how}. ${ran}`,
      '',
      'Results:',
      results,
      '',
      'Would you like to run another campaign? You can set up a new one in a few minutes, with new dates, gear or neighbourhoods:',
      `${opts.appUrl}/advertise`,
      '',
      'Questions about the results or your budget? Contact us from the Help Center at the bottom of any page.',
      '',
      'The MutualPool team',
    ].join('\n'),
  };
}
