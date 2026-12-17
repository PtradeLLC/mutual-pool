// Links that open the iOS and Android apps instead of the website.
//
// - Apple (universal links) reads /.well-known/apple-app-site-association and
//   Google (app links) reads /.well-known/assetlinks.json to confirm the app
//   belongs to this site. Each is served once its env vars are set:
//     APPLE_TEAM_ID                     (Apple Developer > Membership)
//     ANDROID_CERT_SHA256               (Play Console > App signing; comma-separated)
//   Both apps use the id in NATIVE_APP_ID (capacitor.config.ts appId).
// - /app-return is where Stripe's hosted pages send members who started in
//   the app: it reopens the app (mutualpool://return?...) with the same query.

export const NATIVE_APP_ID = 'com.themutualpool.app';
export const APP_URL_SCHEME = 'mutualpool';

/**
 * Site paths that open in the app when tapped: pod invites (/?podId=...),
 * creator pages, the sleeve QR "Advertise with us" link, the savings tip
 * emails' button, partner pages and Stripe returns. Everything else (legal pages, account deletion, admin
 * links) stays on the website.
 */
const APP_PATHS: { path: string; query?: Record<string, string> }[] = [
  { path: '/', query: { podId: '*' } },
  { path: '/', query: { inviteCode: '*' } },
  { path: '/', query: { ref: 'sleeve_qr' } },
  // "Start or manage a pod" in the savings tip emails.
  { path: '/', query: { ref: 'savings_tip' } },
  { path: '/c/*' },
  { path: '/creators' },
  { path: '/creator' },
  { path: '/partners' },
  { path: '/advertise' },
  { path: '/app-return' },
  { path: '/app-return/*' },
];

export function appleAppSiteAssociation(env: NodeJS.ProcessEnv = process.env): object | null {
  const team = (env.APPLE_TEAM_ID || '').trim();
  if (!/^[A-Z0-9]{10}$/.test(team)) return null;
  const appId = `${team}.${NATIVE_APP_ID}`;
  return {
    applinks: {
      details: [{
        appIDs: [appId],
        components: APP_PATHS.map(p => ({ '/': p.path, ...(p.query ? { '?': p.query } : {}) })),
      }],
    },
    // Saved passwords for themutualpool.com fill in the app's sign-in too.
    webcredentials: { apps: [appId] },
  };
}

export function androidAssetLinks(env: NodeJS.ProcessEnv = process.env): object[] | null {
  const fingerprints = (env.ANDROID_CERT_SHA256 || '')
    .split(',')
    .map(f => f.trim().toUpperCase())
    .filter(f => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  if (!fingerprints.length) return null;
  return [{
    relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
    target: { namespace: 'android_app', package_name: NATIVE_APP_ID, sha256_cert_fingerprints: fingerprints },
  }];
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * The page Stripe returns app members to. It hands the same query back to the
 * app; if the app doesn't open (e.g. on a computer), the button goes to the
 * website instead.
 */
export function appReturnPage(rawQuery: string, siteUrl: string): string {
  // Only plain query text goes into the links (no scheme, no markup).
  const query = rawQuery.replace(/^\?/, '').replace(/[^A-Za-z0-9_\-.=&%{}]/g, '');
  const appLink = `${APP_URL_SCHEME}://return${query ? `?${query}` : ''}`;
  const webLink = `${siteUrl.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Back to MutualPool</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #F8FAFC; color: #0F172A; margin: 0; display: flex; min-height: 100vh; align-items: center; justify-content: center; text-align: center; }
  main { padding: 32px 24px; max-width: 360px; }
  h1 { font-size: 22px; margin: 0 0 8px; }
  p { color: #475569; margin: 0 0 24px; line-height: 1.5; }
  a.button { display: inline-block; background: #005FB8; color: #fff; text-decoration: none; font-weight: 600; padding: 14px 24px; border-radius: 12px; }
  a.small { display: block; margin-top: 16px; color: #475569; font-size: 14px; }
</style>
</head>
<body>
<main>
  <h1>All done</h1>
  <p>Head back to the MutualPool app to carry on.</p>
  <a class="button" href="${escapeHtml(appLink)}">Return to the app</a>
  <a class="small" href="${escapeHtml(webLink)}">Continue on the website instead</a>
</main>
<script>setTimeout(function () { window.location.href = ${JSON.stringify(appLink)}; }, 300);</script>
</body>
</html>`;
}
