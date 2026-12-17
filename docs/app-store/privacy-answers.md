# App Store privacy label and Google Play Data safety: answers

Draft answers for **App Store Connect → App Privacy** and **Play Console → App content → Data safety**, based on what the MutualPool code collects as of 2026-12-15 (web app and the planned iOS/Android apps, which use the same code). Have the lawyer review them alongside the Privacy Policy before submitting. Items marked **Judgment call** are where the store definitions are ambiguous; each one takes the more cautious answer.

## Ground rules that drive the answers

- **No tracking.** There are no advertising SDKs, ad networks or third-party analytics. Usage data is first-party, and members can turn it off in Edit Profile.
- **No data is sold or used for advertising.**
- **Service providers process data for us** (not "sharing" under either store's rules):
  - Stripe: payments, identity verification and payouts
  - Firebase: sign-in
  - Resend: email
  - Google Gemini, Groq and OpenAI: AI features
  - Fourthwall: printing and shipping gear
  - Fly.io: hosting
- **Encrypted in transit:** yes (HTTPS only).
- **Deletion:** members delete their account themselves in Edit Profile → Delete account. Public page: https://themutualpool.com/account-deletion.html. Financial records are kept 7 years, as the Privacy Policy says.
- **Audience:** 18+, US only.

---

## Apple: App Privacy

**Do you or your third-party partners collect data from this app?** Yes.
**Is any data used to track users?** No (for every data type below).
**Linked to the user's identity?** Yes, for every type collected below (everything is tied to the member's account).

| Apple data type | Collected? | Purposes to tick | Notes |
|---|---|---|---|
| **Contact Info: Name** | Yes | App Functionality | Display name and legal name (for identity and payouts). |
| **Contact Info: Email Address** | Yes | App Functionality, Developer's Advertising or Marketing | Sign-in and account emails; Monday and Friday savings-tip emails (members can unsubscribe). **Judgment call:** the tips are educational, not promotions, but they're regular emails from MutualPool that members didn't ask for one by one, so declaring them is the cautious answer. |
| **Contact Info: Phone Number** | Yes | App Functionality | Only if the member signs in with a phone number (held by Firebase). |
| **Contact Info: Physical Address** | Yes | App Functionality | Shipping address for courier campaign gear. |
| **Contact Info: Other User Contact Info** | No | | |
| **Health & Fitness** | No | | |
| **Financial Info: Payment Info** | Yes | App Functionality | Card or bank added for MutualPool's fees, entered through Stripe. We store only brand and last 4. **Judgment call:** declared because the entry form is inside the app. |
| **Financial Info: Credit Info** | No | | No credit checks. |
| **Financial Info: Other Financial Info** | Yes | App Functionality | Cash App, Venmo, PayPal or Zelle handles; payment amounts and history; fees; payouts; Host Rewards; bank details for payouts (through Stripe). |
| **Location: Precise Location** | No | | No GPS is collected. |
| **Location: Coarse Location** | Yes | App Functionality | City on the profile and the neighbourhood chosen for courier shifts. **Judgment call:** these are typed or picked, not detected. |
| **Sensitive Info** | Yes | App Functionality | Identity verification by Stripe Identity: a photo ID and a selfie face check (biometric) to prevent duplicate accounts and fraud. **Judgment call:** collected by Stripe, but it happens inside our sign-up. |
| **Contacts** | Yes | App Functionality | Names and emails or phone numbers of people a member invites to a pod. **Judgment call:** typed in rather than read from the address book. |
| **User Content: Emails or Text Messages** | No | | In-app chat is listed under Other User Content. |
| **User Content: Photos or Videos** | Yes | App Functionality | Profile photo; courier gear selfies for shift checks. |
| **User Content: Audio Data** | No | | Voice questions to Lainie are turned into text on the device; only the text is sent. |
| **User Content: Gameplay Content** | No | | |
| **User Content: Customer Support** | Yes | App Functionality | Messages to support and Help Center requests. |
| **User Content: Other User Content** | Yes | App Functionality | Pod chat and direct messages; questions to Lainie (sent to the AI provider to answer); advertiser gear designs and campaign details. |
| **Browsing History** | No | | |
| **Search History** | No | | |
| **Identifiers: User ID** | Yes | App Functionality, Analytics | MutualPool account ID. |
| **Identifiers: Device ID** | Yes | App Functionality | Push notification token for each phone the member signs in on (Firebase Cloud Messaging), used only to deliver MutualPool's own notifications. Removed on sign-out and account deletion. No advertising ID. **Judgment call:** Apple's definition targets device-level IDs; a push token is narrower, but declaring it is the cautious answer. |
| **Purchases: Purchase History** | Yes | App Functionality | Fee payments; advertisers' gear orders. |
| **Usage Data: Product Interaction** | Yes | Analytics, App Functionality | Screens opened and key steps reached (first-party; members can turn it off). |
| **Usage Data: Advertising Data** | No | | |
| **Usage Data: Other Usage Data** | No | | |
| **Diagnostics: Crash Data** | Yes | App Functionality | Errors members run into. |
| **Diagnostics: Performance Data** | No | | |
| **Diagnostics: Other Diagnostic Data** | Yes | App Functionality | Browser and device type and app version, sent with error reports. |
| **Other Data** | Yes | App Functionality | Gig platforms the member works on; Terms acceptance records. |

**Privacy Policy URL:** https://themutualpool.com/privacy

---

## Google Play: Data safety

**Does your app collect or share any of the required user data types?** Yes.
**Is all of the user data collected by your app encrypted in transit?** Yes.
**Do you provide a way for users to request that their data is deleted?** Yes. In-app, plus https://themutualpool.com/account-deletion.html.
**Shared with third parties?** No for every type: our service providers process data on our behalf, which Google doesn't count as sharing.

For each type: **Collected = Yes, Shared = No, Processed ephemerally = No** unless noted.

| Google category: type | Required or optional | Purposes |
|---|---|---|
| **Personal info: Name** | Required | App functionality, Account management, Fraud prevention / security / compliance |
| **Personal info: Email address** | Required | App functionality, Account management, Developer communications |
| **Personal info: User IDs** | Required | App functionality, Account management, Analytics |
| **Personal info: Address** | Optional (couriers in campaigns) | App functionality |
| **Personal info: Phone number** | Optional (phone sign-in) | Account management |
| **Personal info: Other info** | Optional | App functionality (gig platforms) |
| **Financial info: User payment info** | Required (to create or join a pod) | App functionality |
| **Financial info: Purchase history** | Required | App functionality |
| **Financial info: Other financial info** | Required | App functionality, Fraud prevention / security / compliance |
| **Location: Approximate location** | Optional | App functionality (city, shift neighbourhood) |
| **Photos and videos: Photos** | Optional | App functionality (profile photo, gear selfies) |
| **Messages: Other in-app messages** | Optional | App functionality (pod chat, Lainie) |
| **Contacts** | Optional | App functionality (pod invitations) |
| **App activity: App interactions** | Optional (can be turned off) | Analytics |
| **App info and performance: Crash logs** | Optional (can be turned off) | Analytics, App functionality |
| **App info and performance: Diagnostics** | Optional (can be turned off) | Analytics, App functionality |
| **Device or other IDs** | Optional | App functionality (push notification token, only if the member allows notifications) |
| **Health and fitness, Web browsing, Calendar, Files and docs, Audio** | Not collected | |

**Identity verification** (government ID and selfie, by Stripe Identity): under Personal info and Photos, for Fraud prevention / security / compliance. Required to create or join a pod.

---

## Google Play: Financial features declaration

Play Console → App content → **Financial features**. Suggested answers:
- **What it does:** savings circles (ROSCAs). Members pay each week's recipient directly through their own Cash App, Venmo, PayPal or Zelle. **MutualPool never holds or moves pod money.** MutualPool charges fees through Stripe and runs a safety net that pays a recipient if a member misses a payment.
- **Not a loan:** no lending, credit or interest. Check that none of the "personal loan" options apply.
- **Licensing:** have the lawyer confirm which category fits (likely "Other"), and whether any money-transmission disclosure is needed, given the safety net and Host Reward payouts.

## Apple: App Review notes (draft)

> MutualPool runs savings circles (ROSCAs) for people who save together. Members pay each week's recipient directly with their own Cash App, Venmo, PayPal or Zelle; MutualPool never holds or moves that money. MutualPool's own fees are billed by Stripe. Payments for real-world financial services are outside In-App Purchase (guideline 3.1.3(e)).
>
> Review account: [email] / [password]. Identity is already verified and it is never charged. It has two sample pods with fictional members: in "Sample circle: your payout week" you can confirm payments sent to you; in "Sample circle: your turn to pay" you can tap "I paid" and the recipient confirms a few seconds later. Account deletion: Edit Profile → Delete account. The app uses push notifications for payment reminders and confirmations, the camera to scan the QR codes printed on courier gear, and opens MutualPool invite links directly in the app.

*The guideline reference is an assumption to confirm against Apple's current Review Guidelines when you submit.*
