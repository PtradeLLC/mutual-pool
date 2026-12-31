// iOS/Android app support that doesn't need a server: push token bookkeeping
// and sending (src/server/push.ts), app-link files and the Stripe return page
// (src/server/appLinks.ts), link routing in the app (src/lib/native.ts) and
// the update check's version comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addPushToken, removePushToken, sendPush, isValidPushToken, MAX_PUSH_TOKENS, getPushOutbox } from '../src/server/push';
import { appleAppSiteAssociation, androidAssetLinks, appReturnPage, NATIVE_APP_ID } from '../src/server/appLinks';
import { inAppPathFor } from '../src/lib/native';
import { compareVersions } from '../src/components/AppUpdateGate';

const tok = (n: number) => `fcm_token_${String(n).padStart(4, '0')}_abcdefghijklmnop`;

test('push tokens: a phone belongs to whoever signed in on it last; at most five per member', () => {
  const a: any = { id: 'a' };
  const b: any = { id: 'b' };
  addPushToken(a, tok(1), 'ios', [a, b]);
  addPushToken(a, tok(1), 'ios', [a, b]);
  assert.equal(a.pushTokens.length, 1, 'same phone twice is one entry');
  addPushToken(b, tok(1), 'android', [a, b]);
  assert.equal(a.pushTokens.length, 0, 'moved to the member who signed in last');
  assert.equal(b.pushTokens[0].platform, 'android');
  for (let i = 2; i < 10; i++) addPushToken(b, tok(i), 'ios', [a, b]);
  assert.equal(b.pushTokens.length, MAX_PUSH_TOKENS);
  assert.equal(b.pushTokens.at(-1).token, tok(9), 'newest kept');
  assert.ok(!b.pushTokens.some((t: any) => t.token === tok(1)), 'oldest dropped');
  assert.equal(removePushToken(b, tok(9)), true);
  assert.equal(removePushToken(b, tok(9)), false);
});

test('push tokens: only plausible FCM tokens are accepted', () => {
  assert.equal(isValidPushToken(tok(1)), true);
  assert.equal(isValidPushToken('short'), false);
  assert.equal(isValidPushToken('x'.repeat(30) + ' <script>'), false);
  assert.equal(isValidPushToken(42), false);
});

test('sendPush: skipped without Firebase; sends to every phone, drops dead tokens, only in-app links', async () => {
  const user: any = { id: 'u1' };
  addPushToken(user, tok(1), 'ios', [user]);
  addPushToken(user, tok(2), 'android', [user]);

  const skipped = await sendPush(user, { title: 'Hi', body: 'There' }, null);
  assert.equal(skipped.status, 'skipped');
  assert.equal(getPushOutbox().at(-1), skipped);

  let sent: any = null;
  const fakeMessaging: any = {
    sendEachForMulticast: async (msg: any) => {
      sent = msg;
      return {
        successCount: 1,
        failureCount: 1,
        responses: [{ success: true }, { success: false, error: { code: 'messaging/registration-token-not-registered' } }],
      };
    },
  };
  const r = await sendPush(user, { title: 'Payment due', body: 'Pay Ana $25', url: '/?podId=p1', notificationId: 'n1' }, fakeMessaging);
  assert.deepEqual(sent.tokens, [tok(1), tok(2)]);
  assert.equal(sent.notification.title, 'Payment due');
  assert.deepEqual(sent.data, { url: '/?podId=p1', notificationId: 'n1' });
  assert.equal(r.status, 'sent');
  assert.equal(r.delivered, 1);
  assert.equal(r.removedTokens, 1);
  assert.deepEqual(user.pushTokens.map((t: any) => t.token), [tok(1)], 'the uninstalled phone is forgotten');

  await sendPush(user, { title: 'Shipped', body: 'x', url: 'https://tracking.example.test/1' }, fakeMessaging);
  assert.equal(sent.data.url, undefined, 'outside links are not opened from a push');
  await sendPush(user, { title: 'x', body: 'x', url: '//evil.example.test' }, fakeMessaging);
  assert.equal(sent.data.url, undefined);
});

test('Apple and Google app-link files: only when configured, for the app id', () => {
  assert.equal(appleAppSiteAssociation({}), null);
  assert.equal(appleAppSiteAssociation({ APPLE_TEAM_ID: 'not-a-team' }), null);
  const aasa: any = appleAppSiteAssociation({ APPLE_TEAM_ID: 'ABCDE12345' });
  assert.deepEqual(aasa.applinks.details[0].appIDs, [`ABCDE12345.${NATIVE_APP_ID}`]);
  const comps = aasa.applinks.details[0].components;
  assert.ok(comps.some((c: any) => c['/'] === '/c/*'));
  assert.ok(comps.some((c: any) => c['/'] === '/p/*'));
  assert.ok(comps.some((c: any) => c['/'] === '/' && c['?']?.podId === '*'));
  assert.ok(comps.some((c: any) => c['/'] === '/' && c['?']?.ref === 'savings_tip'), 'savings tip button opens the app');
  assert.ok(!comps.some((c: any) => c['/'] === '/*'), 'the whole site does not open in the app');

  assert.equal(androidAssetLinks({}), null);
  assert.equal(androidAssetLinks({ ANDROID_CERT_SHA256: 'AB:CD' }), null);
  const fp = Array.from({ length: 32 }, () => 'ab').join(':');
  const links: any = androidAssetLinks({ ANDROID_CERT_SHA256: ` ${fp} ` });
  assert.equal(links[0].target.package_name, NATIVE_APP_ID);
  assert.deepEqual(links[0].target.sha256_cert_fingerprints, [fp.toUpperCase()]);
});

test('Stripe return page reopens the app with the same query, and nothing else gets in', () => {
  const html = appReturnPage('?fees=success&session_id=cs_test_123', 'https://themutualpool.com/');
  assert.match(html, /mutualpool:\/\/return\?fees=success&amp;session_id=cs_test_123/);
  assert.match(html, /"mutualpool:\/\/return\?fees=success&session_id=cs_test_123"/);
  assert.match(html, /https:\/\/themutualpool\.com\/\?fees=success/);

  const evil = appReturnPage('?x="><script>alert(1)</script>&y=\'+alert(2)+\'', 'https://themutualpool.com');
  assert.ok(!evil.includes('<script>alert'), 'no markup from the query');
  assert.ok(!evil.includes("'+alert"), 'no quotes from the query');
  const scripted = evil.match(/window\.location\.href = "([^"]*)"/)?.[1] || '';
  assert.match(scripted, /^mutualpool:\/\/return\?[A-Za-z0-9_\-.=&%{}]*$/, 'app link stays plain');
});

test('links into the app: site links and returns open the matching screen; others do not', () => {
  assert.equal(inAppPathFor('https://themutualpool.com/c/ana?x=1'), '/c/ana?x=1');
  assert.equal(inAppPathFor('https://www.themutualpool.com/?podId=p1&inviteCode=AB12'), '/?podId=p1&inviteCode=AB12');
  assert.equal(inAppPathFor('https://themutualpool.com/app-return?fees=success'), '/?fees=success');
  assert.equal(inAppPathFor('https://themutualpool.com/app-return/?topup=success'), '/?topup=success');
  assert.equal(inAppPathFor('mutualpool://return?stripe_success=true'), '/?stripe_success=true');
  assert.equal(inAppPathFor('https://evil.example.test/c/ana'), null);
  assert.equal(inAppPathFor('https://themutualpool.com.evil.example.test/'), null);
  assert.equal(inAppPathFor('not a url'), null);
});

test('update check compares versions numerically', () => {
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.9.2', '1.10.0'), -1);
  assert.equal(compareVersions('2.0.0', '1.99.99'), 1);
});
