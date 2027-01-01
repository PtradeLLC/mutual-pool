/** The invite code a member typed, or the one inside an invite link they pasted. */
export function inviteCodeFrom(input: string): string {
  const inLink = input.match(/[?&]inviteCode=([A-Za-z0-9]+)/i);
  return (inLink ? inLink[1] : input).trim().toUpperCase();
}
