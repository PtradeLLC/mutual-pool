// Client side of the brand-campaign lifecycle (server: src/server/campaignLifecycle.ts).
import type { AdCampaign } from '../types';

export type CampaignAction = 'launch' | 'pause' | 'resume' | 'end';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** "Runs until Jan 5, 2027" for a live campaign; paused/ended details otherwise. */
export function campaignScheduleLabel(c: AdCampaign): string {
  if (c.status === 'active' && c.endsAt) return `Runs until ${day(c.endsAt)}`;
  if (c.status === 'paused') return c.launchedAt ? 'Paused: the end date moves out while paused' : 'Paused before launch';
  if (c.status === 'recruiting') return `Approved: runs ${c.durationWeeks} week${c.durationWeeks === 1 ? '' : 's'} from launch`;
  if (c.status === 'completed' && c.completedAt) return `Ended ${day(c.completedAt)}`;
  return '';
}

export function campaignActionMessage(c: AdCampaign, action: CampaignAction): string {
  switch (action) {
    case 'launch': return `"${c.title}" is live${c.endsAt ? ` until ${day(c.endsAt)}` : ''}.`;
    case 'pause': return `"${c.title}" is paused. Couriers can't start new shifts until you resume it.`;
    case 'resume': return `"${c.title}" is live again${c.endsAt ? ` until ${day(c.endsAt)}` : ''}.`;
    case 'end': return `"${c.title}" has ended. We've emailed you the results.`;
    default: return `"${c.title}" is now ${c.status}.`;
  }
}
