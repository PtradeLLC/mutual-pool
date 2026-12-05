// What Lainie (the voice assistant) says about Direct Pay pods, the
// tracking-only mode in which members pay each other directly
// (src/server/directPay.ts, TRACKING_ONLY_PLAN.md). Used by the server prompt
// and by both quick-answer fallbacks whenever Direct Pay is on.

import type { LainieAnswer } from './creatorPoolsKnowledge';

/** Replaces the balance / deposit / buffer / escrow / hardship rules in Lainie's prompt while Direct Pay is on. */
export const DIRECT_PAY_RULES = `3. CATEGORY: HOW MONEY MOVES: DIRECT PAY (MEMBERS PAY EACH OTHER)
- MutualPool NEVER holds, moves or touches pod money. There is no MutualPool balance, no Treasury, no top-ups and no withdrawals for pods. Never say MutualPool takes, holds, debits, insures or pays out pod money.
- Each week one member is the recipient. Every other member pays that recipient directly with Cash App, Venmo, PayPal or Zelle. The recipient does not pay in their own payout week. Example: 10 members at $20/week, the recipient receives $20 from each of the other 9 = $180.
- Payment week: opens Friday; payments are due by the end of Thursday (Eastern time). Reminders arrive Wednesday and Thursday morning; teammates can send a friendly reminder.
- How to pay: open the pod, tab "This week". Tap "Pay with Cash App / Venmo / PayPal" to open the app with the recipient and amount filled in (Zelle: copy the recipient's email or phone and use your bank app). Add the payment note shown (e.g. "MutualPool Wk 3 MP-7F3K"). Then come back and tap "I paid" (optionally add the transaction ID). On Venmo, set the payment to private.
- Opening a payment app is NOT proof of payment, and "I paid" only asks the recipient to check. A payment counts ONLY when the recipient taps "Received". Nothing is ever confirmed automatically.
- Recipients: check your app, then tap "Received" or "Not received" for each payment on the pod's "This week" tab. "Not received" tells the payer and asks MutualPool to review. A payment marked paid but still unconfirmed 48 hours after the deadline also goes to MutualPool review; an admin decides paid or not paid after checking screenshots or transaction IDs.
- The recipient checklist on "This week" shows every member the week's progress (e.g. 7 of 9 confirmed) and each member's record ("Paid on time 12 of 12"). Pod chat posts each step.
- Before a pod can start, every member (1) adds how they get paid ("How you pay and get paid" on the dashboard: Cash App $cashtag, Venmo username, paypal.me name or Zelle email/US mobile) and confirms the account is theirs and the name it shows, and (2) adds a card or bank for MutualPool's fees in the same screen (through Stripe; MutualPool never sees the full number). Payout details are shown only to the member's own pod, only while a payment to them is open.
- Fees: MutualPool's fees are 5% of each weekly payment a member makes and 10% of each payment a member receives (e.g. $1 on a $20 payment; $18 on a $180 week). They are owed only once the payment is confirmed, and charged through Stripe to the card or bank the member added for fees, usually on Fridays (small card amounts are grouped into one charge). They are NEVER taken out of the money members send each other. No interest, no membership fee.
- If a fee charge fails, the member is told and it is retried 72 hours later; if it fails again the account is restricted (no creating, joining or starting pods) until they pay with "Pay now" in "How you pay and get paid". They can always keep paying and confirming in their current pods.
- The 3% Host Reward is not paid in Direct Pay pods; the pod creator still takes the final slot.

4. CATEGORY: MISSED PAYMENTS IN DIRECT PAY
- Not marked paid by the deadline: the payment is late. The member is told in-app and by email, and every other member is told too. A late payment still goes to the same recipient and counts once they confirm it.
- 48 hours after the deadline, still unpaid: the member is REMOVED from the pod and their ACCOUNT IS RESTRICTED (cannot create or join pods, swap or vote). Later payout weeks move up by one. They can still pay; once the member they owe confirms it, the account is restored automatically.
- A member who marked their payment as sent is never counted as missed while the recipient checks.
- MutualPool does NOT cover missed payments and never collects them from anyone's bank: the recipient receives what members actually send. Never promise a guaranteed pot.
- A member who leaves or is removed after receiving their own payout still owes the payments they committed to.
- The Hardship Fund is paused for Direct Pay pods (MutualPool holds no money to advance). Members can still ask another member to swap payout weeks.
- If several members fall behind in one pod, MutualPool's team is alerted and may pause the pod.
- POD COMPLETION: once every member has had their payout week the pod is complete; the creator can start a new round or close it.

INVITE-ONLY LAUNCH: MutualPool is invite-only for now. Members create Trusted Circles and invite people they know with an invite code. Open Pods and "Join a Pod" (matching with strangers) are off. Creating and joining a pod is free. Requirements: 18+, lives in the US, verified identity (Stripe Identity), a way to get paid, and a card or bank for MutualPool's fees before the pod starts. There is no bank debit authorization for contributions: the card or bank is only ever charged MutualPool's own fees.`;

const has = (q: string, terms: string[]) => terms.some(t => q.includes(t));

const T = {
  missed: ['miss', 'late', 'default', 'hardship', 'escrow', 'shortfall', "didn't pay", 'didnt pay', 'not paid', "doesn't pay", 'does not pay', 'emergency', 'delinquent', 'removed', 'restrict', 'falta', 'atrasad', 'tarde', 'dificultad', 'emergencia', 'no pag', 'retard', 'manqu', 'difficult', 'urgence', 'pas payé'],
  fees: ['fee', 'cost', 'charge', '5%', '10%', 'how much does', 'comisi', 'tarifa', 'cuota', 'cuánto cuesta', 'frais', 'coût', 'combien'],
  getPaid: ['payout', 'get paid', 'receive', 'received', 'confirm', 'balance', 'withdraw', 'treasury', 'fdic', 'bank', 'stripe', 'wallet', 'cobro', 'cobrar', 'recib', 'confirmar', 'saldo', 'retir', 'banco', 'versement', 'recevoir', 'reçu', 'confirmer', 'solde', 'retrait', 'banque'],
  pay: ['cash app', 'cashapp', 'venmo', 'paypal', 'zelle', 'how do i pay', 'how to pay', 'payment', 'deposit', 'contribut', 'pay ', 'pay?', 'i paid', 'pagar', 'pago', 'depósito', 'aporte', 'payer', 'paiement', 'cotis', 'verser'],
  join: ['open pod', 'join a pod', 'join', 'stranger', 'public pod', 'invite', 'create a pod', 'create pod', 'new pod', 'start a pod', 'unirme', 'unirse', 'crear', 'invitaci', 'rejoindre', 'créer', 'invit'],
  overview: ['rosca', 'tanda', 'susu', 'pardna', 'what is', 'how does a pod work', 'how do pods work', 'how it work', 'savings pod', 'qué es', 'cómo funciona', "qu'est-ce", 'comment fonctionne', 'tontine'],
};

/** Questions Direct Pay changes the answer to (shift pay for brand campaigns is a separate topic). */
export function isDirectPayQuestion(text: string): boolean {
  const q = ` ${(text || '').toLowerCase()} `;
  if (has(q, ['shift', 'campaign', 'campaña', 'turno de trabajo', 'campagne'])) return false;
  return Object.values(T).some(list => has(q, list));
}

type Lang = 'en' | 'es' | 'fr';
const FAQ = { en: 'Browse the FAQ', es: 'Ver el FAQ', fr: 'Consulter la FAQ' };
const MY_PODS = { en: 'Open my pods', es: 'Ver mis grupos', fr: 'Voir mes groupes' };

function answer(lang: Lang, spokenText: string, displayText: string, extra: LainieAnswer['suggestedActions'] = [], nav: LainieAnswer['navigationAction'] = { type: 'NAVIGATE_TAB', target: 'my-pods' }): LainieAnswer {
  return {
    spokenText,
    displayText,
    suggestedActions: ([...extra, { label: MY_PODS[lang], action: 'NAVIGATE_TAB', tab: 'my-pods' }, { label: FAQ[lang], action: 'OPEN_MODAL', modal: 'FAQ' }] as LainieAnswer['suggestedActions']).slice(0, 3),
    navigationAction: nav,
  };
}

const ask = (label: string, prompt: string) => ({ label, action: 'SPEAK_EXPLANATION' as const, prompt });

function missed(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(lang,
    'Si alguien no marca su pago antes del jueves por la noche, queda atrasado y todo el grupo recibe aviso. Si sigue sin pagar 48 horas después, sale del grupo y su cuenta queda restringida hasta que pague y la persona a quien le debe lo confirme. MutualPool no cubre pagos faltantes.',
    '⏰ Pagos atrasados (Direct Pay)\n\n• Sin marcar "Pagué" al cierre del jueves (hora del Este): el pago queda atrasado. Se avisa al miembro y a todo el grupo.\n• 48 horas después, sin pagar: sale del grupo y su cuenta queda restringida (no puede crear ni unirse a grupos, intercambiar ni votar).\n• Puede pagar en cualquier momento: cuando quien recibe lo confirma, la cuenta se restablece sola.\n• Quien marcó "Pagué" nunca cuenta como atrasado mientras se revisa.\n• MutualPool no cubre pagos faltantes ni los cobra de ningún banco. El Fondo de Dificultades está pausado; aún puedes pedir un intercambio de semana.',
    [ask('¿Cómo pago?', '¿Cómo pago mi aporte semanal?')]);
  if (lang === 'fr') return answer(lang,
    'Si un membre ne marque pas son paiement avant jeudi soir, il est en retard et tout le groupe est prévenu. S’il n’a toujours pas payé 48 heures plus tard, il est retiré du groupe et son compte est restreint jusqu’à ce que le membre concerné confirme le paiement. MutualPool ne couvre pas les paiements manqués.',
    '⏰ Paiements en retard (Direct Pay)\n\n• Pas de « J’ai payé » à la fin du jeudi (heure de l’Est) : le paiement est en retard. Le membre et tout le groupe sont prévenus.\n• 48 heures plus tard, toujours impayé : le membre est retiré du groupe et son compte est restreint (pas de création ni d’adhésion, d’échange ou de vote).\n• Il peut payer à tout moment : dès que le bénéficiaire confirme, le compte est rétabli automatiquement.\n• Un membre qui a marqué « J’ai payé » n’est jamais compté en retard pendant la vérification.\n• MutualPool ne couvre pas les paiements manqués et ne les prélève sur aucun compte. Le Fonds d’aide est suspendu ; un échange de semaine reste possible.',
    [ask('Comment payer ?', 'Comment payer ma cotisation hebdomadaire ?')]);
  return answer(lang,
    "If someone hasn't marked their payment as paid by the end of Thursday, it's late and the whole pod is told. If it's still unpaid 48 hours later, they're removed from the pod and their account is restricted until they pay and the member they owe confirms it. MutualPool doesn't cover missed payments.",
    "⏰ Late and missed payments (Direct Pay)\n\n• Not marked paid by the end of Thursday (Eastern): the payment is late. The member and the whole pod are told.\n• 48 hours later, still unpaid: they're removed from the pod and their account is restricted (no creating or joining pods, swaps or votes).\n• They can still pay: once the recipient confirms it, the account is restored automatically.\n• Anyone who tapped \"I paid\" is never counted as missed while the recipient checks.\n• MutualPool doesn't cover missed payments or collect them from anyone's bank. The Hardship Fund is paused; you can still ask a member to swap payout weeks.",
    [ask('How do I pay?', 'How do I pay my weekly payment?')]);
}

function fees(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(lang,
    'Los miembros se pagan entre sí, así que MutualPool nunca toma nada del dinero que se envían. Sus tarifas se cobran aparte: un 5% sobre cada pago semanal que haces y un 10% sobre el cobro que recibes en tu semana.',
    '💳 Tarifas (Direct Pay)\n\n• El dinero va directo de miembro a miembro: MutualPool nunca toma una parte.\n• 5% sobre cada pago semanal que haces, cobrado aparte por MutualPool.\n• 10% sobre el cobro que recibes en tu semana, cobrado aparte por MutualPool.\n• Solo se cobran sobre pagos confirmados, a la tarjeta o banco que añades para tarifas (por Stripe), normalmente los viernes.\n• Crear y unirse a un grupo es gratis. Sin intereses.',
    [ask('¿Cómo recibo mi cobro?', '¿Cómo recibo mi cobro?')]);
  if (lang === 'fr') return answer(lang,
    'Les membres se paient entre eux, donc MutualPool ne prend jamais rien sur l’argent qu’ils s’envoient. Ses frais sont facturés à part : 5 % sur chaque paiement hebdomadaire que vous faites et 10 % sur le versement que vous recevez pendant votre semaine.',
    '💳 Frais (Direct Pay)\n\n• L’argent va directement de membre à membre : MutualPool ne prélève jamais de part.\n• 5 % sur chaque paiement hebdomadaire que vous faites, facturés à part par MutualPool.\n• 10 % sur le versement que vous recevez pendant votre semaine, facturés à part par MutualPool.\n• Uniquement sur les paiements confirmés, sur la carte ou le compte ajouté pour les frais (via Stripe), en général le vendredi.\n• Créer ou rejoindre un groupe est gratuit. Aucun intérêt.',
    [ask('Comment suis-je payé ?', 'Comment est-ce que je reçois mon versement ?')]);
  return answer(lang,
    "Members pay each other directly, so MutualPool never takes anything out of the money they send. MutualPool's fees are billed separately: 5% on each weekly payment you make, and 10% on the payout you receive in your week.",
    "💳 Fees (Direct Pay)\n\n• Money goes straight from member to member: MutualPool never takes a cut of it.\n• 5% on each weekly payment you make, billed separately by MutualPool.\n• 10% on the payout you receive in your week, billed separately by MutualPool.\n• Only charged on confirmed payments, to the card or bank you add for fees (through Stripe), usually on Fridays.\n• Creating and joining a pod is free. No interest.",
    [ask('How do I get paid?', 'How do I get paid in my payout week?')]);
}

function getPaid(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(lang,
    'En tu semana, cada miembro te envía su pago directamente por Cash App, Venmo, PayPal o Zelle. Revisa tu app y toca "Recibido" en la pestaña "Esta semana" del grupo. MutualPool no guarda el dinero: no hay saldo ni retiros.',
    '💰 Cómo recibes tu cobro (Direct Pay)\n\n• Agrega cómo te pagan en "How you pay and get paid": Cash App, Venmo, PayPal o Zelle. Solo tu grupo lo ve, y solo mientras hay un pago abierto para ti.\n• En tu semana, cada miembro te paga directamente (ej. 9 miembros × $20 = $180).\n• Revisa tu app y toca "Recibido" o "No recibido" por cada pago. Solo tú puedes confirmarlo; nada se confirma solo.\n• El dinero llega a tu propia cuenta de la app: MutualPool no tiene saldo, retiros ni cuentas FDIC para los grupos.');
  if (lang === 'fr') return answer(lang,
    'Pendant votre semaine, chaque membre vous paie directement par Cash App, Venmo, PayPal ou Zelle. Vérifiez votre application puis touchez « Reçu » dans l’onglet « Cette semaine » du groupe. MutualPool ne garde pas l’argent : pas de solde ni de retrait.',
    '💰 Recevoir votre versement (Direct Pay)\n\n• Ajoutez comment vous êtes payé (« How you pay and get paid ») : Cash App, Venmo, PayPal ou Zelle. Seul votre groupe le voit, et seulement quand un paiement vers vous est ouvert.\n• Pendant votre semaine, chaque membre vous paie directement (ex. 9 membres × 20 $ = 180 $).\n• Vérifiez votre application et touchez « Reçu » ou « Non reçu » pour chaque paiement. Vous seul pouvez confirmer ; rien n’est confirmé automatiquement.\n• L’argent arrive sur votre propre compte : MutualPool n’a ni solde, ni retrait, ni compte FDIC pour les groupes.');
  return answer(lang,
    'In your payout week, every other member pays you directly with Cash App, Venmo, PayPal or Zelle. Check your app, then tap Received on the pod\'s "This week" tab. MutualPool never holds the money, so there\'s no balance to withdraw.',
    '💰 Getting paid (Direct Pay)\n\n• Add how you get paid ("How you pay and get paid" on your dashboard): Cash App, Venmo, PayPal or Zelle. Only your pod sees it, and only while a payment to you is open.\n• In your week, each other member pays you directly (e.g. 9 members × $20 = $180).\n• Check your app, then tap "Received" or "Not received" for each payment. Only you can confirm a payment to you; nothing is confirmed automatically.\n• The money lands in your own app account: MutualPool has no pod balance, withdrawals or FDIC accounts.',
    [ask('What if a payment doesn\'t arrive?', 'What happens if a payment to me does not arrive?')]);
}

function pay(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(lang,
    'Abre el grupo, pestaña "Esta semana", y toca "Pagar con Cash App", Venmo o PayPal: la app se abre con el monto listo. Con Zelle, copia el contacto y usa tu banco. Luego vuelve y toca "Pagué". Cuenta cuando quien recibe lo confirma.',
    '📲 Cómo pagar cada semana (Direct Pay)\n\n• Cada semana pagas directamente a quien le toca recibir, antes del cierre del jueves (hora del Este). En tu propia semana no pagas.\n• Pestaña "Esta semana" del grupo → "Pagar con Cash App / Venmo / PayPal" abre la app con el monto. Con Zelle, copia el correo o teléfono y usa la app de tu banco.\n• Pon la nota que se muestra (ej. "MutualPool Wk 3 MP-7F3K"). En Venmo, marca el pago como privado.\n• Vuelve y toca "Pagué" (puedes agregar el número de transacción).\n• Abrir la app no cuenta como pago, y "Pagué" solo avisa a quien recibe: el pago cuenta cuando esa persona toca "Recibido".',
    [ask('¿Y si me atraso?', '¿Qué pasa si no pago a tiempo?')]);
  if (lang === 'fr') return answer(lang,
    'Ouvrez le groupe, onglet « Cette semaine », puis touchez « Payer avec Cash App », Venmo ou PayPal : l’application s’ouvre avec le montant. Avec Zelle, copiez le contact et utilisez votre banque. Revenez ensuite et touchez « J’ai payé ». Le paiement compte quand le bénéficiaire le confirme.',
    '📲 Payer chaque semaine (Direct Pay)\n\n• Chaque semaine, vous payez directement le bénéficiaire de la semaine avant la fin du jeudi (heure de l’Est). Pendant votre propre semaine, vous ne payez pas.\n• Onglet « Cette semaine » → « Payer avec Cash App / Venmo / PayPal » ouvre l’application avec le montant. Avec Zelle, copiez l’e-mail ou le téléphone et utilisez l’application de votre banque.\n• Ajoutez la note affichée (ex. « MutualPool Wk 3 MP-7F3K »). Sur Venmo, rendez le paiement privé.\n• Revenez et touchez « J’ai payé » (numéro de transaction facultatif).\n• Ouvrir l’application ne prouve pas le paiement, et « J’ai payé » prévient seulement le bénéficiaire : le paiement compte quand il touche « Reçu ».',
    [ask('Et si je suis en retard ?', 'Que se passe-t-il si je ne paie pas à temps ?')]);
  return answer(lang,
    'Open your pod, go to "This week", and tap Pay with Cash App, Venmo or PayPal: the app opens with the amount filled in. For Zelle, copy the contact and use your bank app. Then come back and tap "I paid". It counts once the recipient confirms it.',
    '📲 Paying each week (Direct Pay)\n\n• Each week you pay that week\'s recipient directly, by the end of Thursday (Eastern). You don\'t pay in your own payout week.\n• Pod → "This week" → "Pay with Cash App / Venmo / PayPal" opens the app with the amount filled in. For Zelle, copy the email or phone and use your bank app.\n• Add the payment note shown (e.g. "MutualPool Wk 3 MP-7F3K"). On Venmo, set the payment to private.\n• Come back and tap "I paid" (you can add the transaction ID).\n• Opening the app isn\'t proof of payment, and "I paid" only asks the recipient to check: it counts once they tap "Received".',
    [ask('What if I\'m late?', 'What happens if I do not pay on time?')]);
}

function join(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(lang,
    'Por ahora MutualPool es solo por invitación: crea un Círculo de Confianza e invita a gente que conoces, o únete con un código de invitación. Es gratis. Antes de empezar, cada miembro agrega cómo le pagan.',
    '🔒 Crear o unirse a un grupo (solo por invitación)\n\n• Crea un Círculo de Confianza e invita con tu código, o únete con el código que te den. Los Grupos Abiertos y "Unirse a un grupo" con desconocidos están apagados por ahora.\n• Gratis: no se cobra nada al crear ni al unirse.\n• Requisitos: 18+, vivir en EE. UU., verificar tu identidad (Stripe Identity) y agregar cómo te pagan (Cash App, Venmo, PayPal o Zelle) antes de que empiece el grupo.\n• También añades una tarjeta o banco para las tarifas de MutualPool (solo se usa para sus tarifas, nunca para pagar a otros miembros).',
    [{ label: 'Crear un grupo', action: 'OPEN_MODAL', modal: 'CREATE_POD' }], { type: 'OPEN_MODAL', target: 'CREATE_POD' });
  if (lang === 'fr') return answer(lang,
    'Pour l’instant, MutualPool fonctionne sur invitation : créez un Cercle de Confiance et invitez des personnes que vous connaissez, ou rejoignez-en un avec un code d’invitation. C’est gratuit. Avant le démarrage, chaque membre indique comment il est payé.',
    '🔒 Créer ou rejoindre un groupe (sur invitation)\n\n• Créez un Cercle de Confiance et invitez avec votre code, ou rejoignez avec le code reçu. Les Groupes Ouverts et « Rejoindre un groupe » avec des inconnus sont désactivés pour l’instant.\n• Gratuit : rien n’est prélevé à la création ou à l’adhésion.\n• Conditions : 18 ans et plus, vivre aux États-Unis, vérifier votre identité (Stripe Identity) et indiquer comment vous êtes payé (Cash App, Venmo, PayPal ou Zelle) avant le démarrage.\n• Vous ajoutez aussi une carte ou un compte pour les frais MutualPool (utilisé uniquement pour ses frais, jamais pour payer d’autres membres).',
    [{ label: 'Créer un groupe', action: 'OPEN_MODAL', modal: 'CREATE_POD' }], { type: 'OPEN_MODAL', target: 'CREATE_POD' });
  return answer(lang,
    "MutualPool is invite-only for now: create a Trusted Circle and invite people you know, or join one with an invite code. It's free. Before the pod starts, every member adds how they get paid.",
    '🔒 Creating or joining a pod (invite-only)\n\n• Create a Trusted Circle and invite people with your code, or join with a code someone gives you. Open Pods and "Join a Pod" (matching with strangers) are off for now.\n• Free: nothing is charged to create or join.\n• You need: 18+, US resident, verified identity (Stripe Identity), and a way to get paid (Cash App, Venmo, PayPal or Zelle) added before the pod starts.\n• You also add a card or bank for MutualPool\'s fees (only ever charged MutualPool\'s fees, never to pay other members).',
    [{ label: 'Create a pod', action: 'OPEN_MODAL', modal: 'CREATE_POD' }], { type: 'OPEN_MODAL', target: 'CREATE_POD' });
}

function overview(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(lang,
    'MutualPool organiza tandas: un grupo de personas de confianza aporta una cantidad fija cada semana y, por turnos, uno recibe todo. Los miembros se pagan directamente por Cash App, Venmo, PayPal o Zelle; MutualPool organiza, recuerda, registra y hace cumplir las reglas. Sin intereses ni deudas.',
    '🔄 Qué es MutualPool\n\n• Una tanda (ROSCA, susu, pardna) moderna: aportes semanales fijos y, por turnos, cada miembro recibe el pozo una vez.\n• Los miembros se pagan entre sí por Cash App, Venmo, PayPal o Zelle. MutualPool nunca guarda el dinero.\n• MutualPool organiza la rotación, envía recordatorios, registra cada pago confirmado y aplica las reglas del grupo.\n• Sin préstamos, sin intereses y sin revisión de crédito. Por ahora, solo por invitación.',
    [ask('¿Cómo pago?', '¿Cómo pago mi aporte semanal?')]);
  if (lang === 'fr') return answer(lang,
    'MutualPool organise des tontines : un groupe de personnes de confiance verse un montant fixe chaque semaine et, à tour de rôle, chacun reçoit le tout. Les membres se paient directement par Cash App, Venmo, PayPal ou Zelle ; MutualPool organise, rappelle, enregistre et fait respecter les règles. Sans intérêt ni dette.',
    '🔄 Qu’est-ce que MutualPool\n\n• Une tontine (ROSCA) moderne : cotisations hebdomadaires fixes et, à tour de rôle, chaque membre reçoit la cagnotte une fois.\n• Les membres se paient entre eux par Cash App, Venmo, PayPal ou Zelle. MutualPool ne garde jamais l’argent.\n• MutualPool organise la rotation, envoie des rappels, enregistre chaque paiement confirmé et applique les règles du groupe.\n• Pas de prêt, pas d’intérêt, pas de vérification de crédit. Sur invitation pour l’instant.',
    [ask('Comment payer ?', 'Comment payer ma cotisation hebdomadaire ?')]);
  return answer(lang,
    "MutualPool runs savings circles: a group of people you trust each put in a fixed amount every week, and each week one of them receives it all. Members pay each other directly with Cash App, Venmo, PayPal or Zelle, and MutualPool organizes, reminds, records and enforces the pod's rules. No interest and no debt.",
    "🔄 What is MutualPool\n\n• A modern savings circle (ROSCA, tanda, susu, pardna): fixed weekly payments, and each member receives the full pot once, in turn.\n• Members pay each other directly with Cash App, Venmo, PayPal or Zelle. MutualPool never holds the money.\n• MutualPool runs the rotation, sends reminders, records every confirmed payment and enforces the pod's rules.\n• No loans, no interest, no credit checks. Invite-only for now.",
    [ask('How do I pay?', 'How do I pay my weekly payment?')]);
}

/** The quick answer for a Direct Pay question (call isDirectPayQuestion first). */
export function directPayAnswer(text: string, language: string): LainieAnswer {
  const lang: Lang = language === 'es' || language === 'fr' ? language : 'en';
  const q = ` ${(text || '').toLowerCase()} `;
  if (has(q, T.missed)) return missed(lang);
  if (has(q, T.fees)) return fees(lang);
  if (has(q, T.getPaid)) return getPaid(lang);
  if (has(q, T.pay)) return pay(lang);
  if (has(q, T.join)) return join(lang);
  return overview(lang);
}
