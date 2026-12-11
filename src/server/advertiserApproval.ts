// Advertiser approval. A brand becomes an approved advertiser when an admin
// approves its campaign inquiry ("Launch Your Partner Campaign" on the
// advertiser page). Only approved advertisers (and admins) can send a gear
// design to MutualPool for approval and printing.
//
// An inquiry belongs to a user when it was sent while signed in (userId), or
// when its contact email is the user's verified email.

export type AdvertiserStatus = 'APPROVED' | 'PENDING' | 'DECLINED' | 'NONE';
export type InquiryStatus = 'NEW' | 'APPROVED' | 'DECLINED';

export interface AdvertiserInquiryLike {
  id: string;
  userId?: string;
  brandName: string;
  contactEmail: string;
  status: InquiryStatus | string;
  submittedAt: string;
  reviewedAt?: string;
  reviewNote?: string;
}

interface UserLike { id: string; email?: string; emailVerified?: boolean }

const norm = (e?: string) => String(e || '').trim().toLowerCase();

export function inquiriesOf<T extends AdvertiserInquiryLike>(user: UserLike | null | undefined, inquiries: T[]): T[] {
  if (!user?.id || user.id === 'usr_guest') return [];
  const email = user.emailVerified ? norm(user.email) : '';
  return inquiries.filter(i => i && (i.userId === user.id || (email && norm(i.contactEmail) === email)));
}

/** Approved beats pending beats declined; the newest inquiry of that kind names the brand. */
export function advertiserStatus(user: UserLike | null | undefined, inquiries: AdvertiserInquiryLike[], isAdmin = false): { status: AdvertiserStatus; brandName?: string; inquiryId?: string; note?: string } {
  if (isAdmin) return { status: 'APPROVED' };
  const mine = inquiriesOf(user, inquiries).sort((a, b) => String(b.reviewedAt || b.submittedAt).localeCompare(String(a.reviewedAt || a.submittedAt)));
  const pick = (s: InquiryStatus) => mine.find(i => i.status === s);
  const approved = pick('APPROVED');
  if (approved) return { status: 'APPROVED', brandName: approved.brandName, inquiryId: approved.id };
  const pending = pick('NEW');
  if (pending) return { status: 'PENDING', brandName: pending.brandName, inquiryId: pending.id };
  const declined = pick('DECLINED');
  if (declined) return { status: 'DECLINED', brandName: declined.brandName, inquiryId: declined.id, ...(declined.reviewNote ? { note: declined.reviewNote } : {}) };
  return { status: 'NONE' };
}
