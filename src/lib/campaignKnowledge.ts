// What Lainie (the voice assistant) says about brand campaigns: courier
// shifts and gear, and advertisers (approval, Gear Studio, launching, pausing
// and ending campaigns). Used by the server prompt and by both quick-answer
// fallbacks. Spanish and French answers quote the app's English button labels.
//
// Sources: src/server/campaignLifecycle.ts, src/server/campaignGear.ts,
// src/server/advertiserApproval.ts, src/server/gearPricing.ts.

import type { LainieAnswer } from './creatorPoolsKnowledge';

/** Lainie's prompt section on brand campaigns. */
export const CAMPAIGN_RULES = `6. CATEGORY: BRAND AMBASSADOR CAMPAIGNS (COURIERS AND ADVERTISERS)
FOR COURIERS
- Earnings: couriers earn the campaign's daily rate (typically $55-$75) for each verified shift; one paid shift per campaign per day. Pay is not guaranteed: a shift that fails its gear checks isn't paid, and a campaign pays only while its advertiser-funded budget lasts.
- Paid to the courier's bank: once a shift is verified, MutualPool sends the pay to the bank account the courier set up with Stripe (identity and bank setup is required before starting a shift). It usually arrives within 2 business days. It is NOT credited to the MutualPool balance.
- AI gear checks: a start selfie, random selfie checks during the shift (5 minutes to answer each) and a final gear photo. MutualPool does not track the courier's location. If a courier thinks a check was wrong, they can contact support and a person will review it.
- Enrolling: Campaigns tab > choose a campaign > agree to the terms > enter a US shipping address (with a 5-digit ZIP) and hoodie and shirt sizes > confirm. The campaign gear (e.g. a hoodie or polo shirt, depending on the campaign) is free.
- Gear shipping: MutualPool ships the gear. The courier's campaign card under Campaigns shows "Preparing your gear", then "Shipped" with the carrier and a tracking link, then "Delivered". The courier is told in the app and by email when it ships (with the tracking number) and when it's delivered. There is no tracking number until it actually ships. To change the address, enroll again before the gear ships; after it ships, contact support. Addresses are only seen by the courier and MutualPool staff who ship gear.
- Paused campaign: couriers can't start new shifts until the advertiser resumes it. A shift already started can still be finished.
- When a campaign ends: couriers who enrolled or worked shifts on it are told in the app and by email. No new shifts can be started for it; pay for verified shifts is still sent as usual. Couriers can keep the gear unless the campaign said otherwise. New campaigns are listed under Campaigns.
FOR ADVERTISERS (BRANDS)
- Getting approved: send a campaign inquiry from the "Launch Your Partner Campaign" form on the advertiser page (themutualpool.com/advertise). MutualPool reviews it and emails the result. Approval applies to the account that sent the inquiry while signed in, or to whoever signs in with the inquiry's email address once it's verified.
- Custom Gear Studio ("Open Custom Gear Studio" on the advertiser page): design courier gear with the AI designer and see the price per unit. Garments are charged separately from the campaign rate, one per courier, at the price per unit shown. A campaign runs for at least 6 active days (1 week). The apparel offered is hoodies and polo shirts; jackets, bags and caps aren't offered because they can't be printed with the required sleeve. Every garment carries "Advertise with us", a QR code and the MutualPool and Chris Bitoye Ventures logos on the left sleeve; advertisers can't remove it. Brand details (name, logo, message, website, phone, location) are entered in the Partner Promo Apparel section of the advertiser page and sent with the campaign inquiry. Only approved advertisers can submit a design. Until then the button reads "Submit Campaign Inquiry" (it scrolls to the inquiry form); while the inquiry is reviewed it reads "Campaign Inquiry Under Review"; once approved it reads "Submit Gear Design for Approval". Advertisers can keep designing while they wait. Prices are per unit and confirmed by MutualPool before printing. Never name the company that prints the gear; say "MutualPool's print partner" if asked.
- Campaign lifecycle: an advertiser creates a campaign; MutualPool reviews and approves it. Then, from Campaigns or the advertiser dashboard: "Launch" starts it, and it runs for its chosen number of weeks from launch. "Pause" stops new shifts; the paused time is added to the end date, so no weeks are lost. "Resume" restarts it. "End" (or "End campaign") ends it now after a confirmation; ending is final and can't be undone. A campaign also ends by itself when its weeks are up. The card shows "Runs until <date>".
- When a campaign ends, the advertiser is emailed the results (verified shifts, couriers who wore the gear, estimated street impressions, shift pay) and invited to run another campaign at themutualpool.com/advertise.`;

const has = (q: string, terms: string[]) => terms.some(t => q.includes(t));

const T = {
  campaign: ['campaign', 'advertis', 'sponsor', 'brand', 'shifts', 'my shift', 'a shift', 'the shift', 'shift pay', 'shift check', 'gear', 'hoodie', 'ambassador', 'apparel', 'wrap', 'campaña', 'anunciante', 'patrocin', ' marca ', 'de marca', 'turno de trabajo', 'turnos de campaña', 'embajador', 'campagne', 'annonceur', 'publicité', ' marque ', 'de marque', 'tournée', 'ambassadeur', 'équipement'],
  shipping: ['shipped', 'shipping', 'ship my', 'ship the', ' ships', 'tracking', 'track my', 'my gear', 'gear arrive', 'gear come', 'when will i get', 'address', 'size', 'envío del equipo', 'enviaron', 'rastre', 'llega mi equipo', 'mi equipo', 'dirección', 'talla', 'expédi', 'livré', 'suivi', 'mon équipement', 'adresse', 'taille'],
  advertiser: ['advertiser', 'gear studio', 'design', 'inquiry', 'get approved', 'approval', 'my brand', 'print', 'anunciante', 'diseñ', 'solicitud', 'aprob', 'mi marca', 'annonceur', 'concevoir', 'conception', 'demande', 'approuv', 'ma marque'],
  lifecycle: ['launch', 'pause', 'resume', ' end ', 'end my', 'end the', 'end a ', 'stop my', 'stop the', 'stop a ', 'results', 'lanzar', 'lanzo', 'pausar', 'pauso', 'pausa', 'reanudar', 'reanudo', 'terminar', 'termino ', 'detener', 'detengo', 'resultados', 'lancer', 'je lance', 'mettre en pause', 'reprendre', 'arrêter', 'terminer', 'termine ', 'résultats'],
  ended: ['ended', 'is over', 'campaign over', 'finished', 'terminó', 'terminada', 'se acabó', 'terminée', 'est finie'],
};

/** Questions about brand campaigns (shifts, gear, advertisers). */
export function isCampaignQuestion(text: string): boolean {
  return has(` ${(text || '').toLowerCase()} `, T.campaign);
}

type Lang = 'en' | 'es' | 'fr';
const CAMPAIGNS = { en: 'View campaigns', es: 'Ver campañas', fr: 'Voir les campagnes' };
const ADVERTISER = { en: 'Advertiser page', es: 'Página de anunciantes', fr: 'Page annonceurs' };

function answer(spokenText: string, displayText: string, actions: LainieAnswer['suggestedActions'], nav: LainieAnswer['navigationAction']): LainieAnswer {
  return { spokenText, displayText, suggestedActions: actions.slice(0, 3), navigationAction: nav };
}
const toCampaigns = (lang: Lang) => ({ label: CAMPAIGNS[lang], action: 'NAVIGATE_TAB' as const, tab: 'campaigns' });
const toAdvertiser = (lang: Lang) => ({ label: ADVERTISER[lang], action: 'OPEN_ADVERTISER' as const });
const ask = (label: string, prompt: string) => ({ label, action: 'SPEAK_EXPLANATION' as const, prompt });
const NAV_CAMPAIGNS = { type: 'NAVIGATE_TAB', target: 'campaigns' };
const NAV_ADVERTISER = { type: 'OPEN_ADVERTISER' };

function shipping(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(
    'MutualPool te envía el equipo de la campaña a la dirección que diste al inscribirte. En tu tarjeta de campaña verás "Preparing your gear", luego "Shipped" con el número de seguimiento, y "Delivered". Te avisamos en la app y por correo cuando se envía.',
    '📦 Tu equipo de campaña\n\n• Al inscribirte das una dirección en EE. UU. (con código postal de 5 dígitos) y tus tallas de sudadera y camiseta. El equipo es gratis.\n• MutualPool lo envía. Tu tarjeta en Campañas muestra el estado (en inglés): "Preparing your gear" (preparando), "Shipped" (enviado, con la transportista y un enlace de seguimiento) y "Delivered" (entregado).\n• Te avisamos en la app y por correo cuando se envía, con el número de seguimiento, y cuando se entrega. No hay número de seguimiento hasta que se envía.\n• ¿Cambiar la dirección? Vuelve a inscribirte antes de que se envíe; después, contacta a soporte.\n• Solo tú y el personal de MutualPool que envía el equipo ven tu dirección.',
    [toCampaigns(lang), ask('¿Qué pasa al terminar?', '¿Qué pasa cuando termina una campaña?')], NAV_CAMPAIGNS);
  if (lang === 'fr') return answer(
    'MutualPool vous envoie l’équipement de la campagne à l’adresse donnée à l’inscription. Votre carte de campagne affiche « Preparing your gear », puis « Shipped » avec le numéro de suivi, puis « Delivered ». Vous êtes prévenu dans l’appli et par e-mail à l’envoi.',
    '📦 Votre équipement de campagne\n\n• À l’inscription, vous donnez une adresse aux États-Unis (code postal à 5 chiffres) et vos tailles de sweat et de t-shirt. L’équipement est gratuit.\n• MutualPool l’expédie. Votre carte dans Campagnes affiche l’état (en anglais) : « Preparing your gear » (en préparation), « Shipped » (expédié, avec le transporteur et un lien de suivi) et « Delivered » (livré).\n• Vous êtes prévenu dans l’appli et par e-mail à l’expédition, avec le numéro de suivi, et à la livraison. Il n’y a pas de numéro de suivi avant l’expédition.\n• Changer d’adresse ? Réinscrivez-vous avant l’expédition ; ensuite, contactez le support.\n• Seuls vous et l’équipe MutualPool qui expédie l’équipement voient votre adresse.',
    [toCampaigns(lang), ask('Et à la fin ?', 'Que se passe-t-il quand une campagne se termine ?')], NAV_CAMPAIGNS);
  return answer(
    "MutualPool ships your campaign gear to the address you gave when you enrolled. Your campaign card shows \"Preparing your gear\", then \"Shipped\" with a tracking link, then \"Delivered\". We tell you in the app and by email when it ships.",
    "📦 Your campaign gear\n\n• When you enroll you give a US shipping address (with a 5-digit ZIP) and your hoodie and shirt sizes. The gear is free.\n• MutualPool ships it. Your card under Campaigns shows \"Preparing your gear\", then \"Shipped\" (with the carrier and a tracking link), then \"Delivered\".\n• You're told in the app and by email when it ships, with the tracking number, and when it's delivered. There's no tracking number until it actually ships.\n• Need to change the address? Enroll again before it ships; after that, contact support.\n• Only you and the MutualPool staff who ship gear can see your address.",
    [toCampaigns(lang), ask('What happens when it ends?', 'What happens when a campaign ends?')], NAV_CAMPAIGNS);
}

function ended(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(
    'Cuando una campaña termina, te avisamos en la app y por correo. Ya no se pueden iniciar turnos para ella, pero el pago de tus turnos verificados se envía como siempre. Puedes quedarte con el equipo, salvo que la campaña diga lo contrario.',
    '🏁 Cuando una campaña termina\n\n• Repartidores: si te inscribiste o trabajaste turnos, te avisamos en la app y por correo. No se pueden iniciar más turnos; el pago de los turnos verificados se envía como siempre. Puedes quedarte con el equipo salvo que la campaña diga lo contrario. Busca nuevas campañas en Campañas.\n• Anunciantes: te enviamos por correo los resultados (turnos verificados, repartidores, impresiones estimadas y pago de turnos) y una invitación para lanzar otra campaña en themutualpool.com/advertise.\n• Una campaña termina cuando el anunciante toca "End", cuando MutualPool la cierra, o sola cuando se cumplen sus semanas.',
    [toCampaigns(lang), toAdvertiser(lang)], NAV_CAMPAIGNS);
  if (lang === 'fr') return answer(
    'Quand une campagne se termine, vous êtes prévenu dans l’appli et par e-mail. Plus aucune tournée ne peut commencer, mais la paie de vos tournées validées est versée comme d’habitude. Vous pouvez garder l’équipement, sauf mention contraire de la campagne.',
    '🏁 Quand une campagne se termine\n\n• Coursiers : si vous étiez inscrit ou avez fait des tournées, vous êtes prévenu dans l’appli et par e-mail. Plus aucune tournée ne peut commencer ; la paie des tournées validées est versée comme d’habitude. Vous gardez l’équipement sauf mention contraire de la campagne. Les nouvelles campagnes sont dans Campagnes.\n• Annonceurs : vous recevez par e-mail les résultats (tournées validées, coursiers, impressions estimées, paie des tournées) et une invitation à lancer une autre campagne sur themutualpool.com/advertise.\n• Une campagne se termine quand l’annonceur appuie sur « End », quand MutualPool la clôt, ou d’elle-même à la fin de ses semaines.',
    [toCampaigns(lang), toAdvertiser(lang)], NAV_CAMPAIGNS);
  return answer(
    "When a campaign ends, you're told in the app and by email. No new shifts can be started for it, but pay for your verified shifts is still sent as usual. You can keep the gear unless the campaign said otherwise.",
    "🏁 When a campaign ends\n\n• Couriers: if you enrolled or worked shifts on it, you're told in the app and by email. No new shifts can be started; pay for verified shifts is still sent as usual. You can keep the gear unless the campaign said otherwise. New campaigns are listed under Campaigns.\n• Advertisers: you're emailed the results (verified shifts, couriers who wore your gear, estimated street impressions, shift pay) and invited to run another campaign at themutualpool.com/advertise.\n• A campaign ends when the advertiser taps \"End\", when MutualPool ends it, or by itself when its weeks are up.",
    [toCampaigns(lang), toAdvertiser(lang)], NAV_CAMPAIGNS);
}

function lifecycle(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(
    'Cuando MutualPool aprueba tu campaña, tú la controlas desde Campañas: "Launch" la inicia y dura las semanas que elegiste. "Pause" detiene los turnos nuevos sin perder semanas, "Resume" la reanuda y "End" la termina para siempre. Al terminar te enviamos los resultados por correo.',
    '🎛️ Lanzar, pausar y terminar tu campaña\n\n• Creas la campaña y MutualPool la revisa y aprueba.\n• En Campañas o en tu panel de anunciante, con botones en inglés:\n  - "Launch": la inicia. Dura el número de semanas que elegiste, contando desde el lanzamiento.\n  - "Pause": los repartidores no pueden iniciar turnos nuevos. El tiempo en pausa se suma al final, así que no pierdes semanas.\n  - "Resume": la reanuda.\n  - "End" / "End campaign": la termina ahora, tras confirmar. No se puede deshacer.\n• También termina sola cuando se cumplen sus semanas. La tarjeta muestra "Runs until" (hasta) y la fecha.\n• Al terminar te enviamos por correo los resultados y una invitación para lanzar otra.',
    [toCampaigns(lang), toAdvertiser(lang)], NAV_CAMPAIGNS);
  if (lang === 'fr') return answer(
    'Une fois votre campagne approuvée par MutualPool, vous la pilotez depuis Campagnes : « Launch » la démarre pour le nombre de semaines choisi. « Pause » arrête les nouvelles tournées sans perdre de semaines, « Resume » la relance et « End » la termine définitivement. Les résultats vous sont envoyés par e-mail.',
    '🎛️ Lancer, mettre en pause et terminer votre campagne\n\n• Vous créez la campagne ; MutualPool l’examine et l’approuve.\n• Dans Campagnes ou votre tableau de bord annonceur, avec des boutons en anglais :\n  - « Launch » : la démarre. Elle dure le nombre de semaines choisi, à partir du lancement.\n  - « Pause » : les coursiers ne peuvent plus commencer de tournées. Le temps en pause s’ajoute à la fin : aucune semaine perdue.\n  - « Resume » : la relance.\n  - « End » / « End campaign » : la termine maintenant, après confirmation. C’est définitif.\n• Elle se termine aussi d’elle-même à la fin de ses semaines. La carte affiche « Runs until » (jusqu’au) et la date.\n• À la fin, vous recevez les résultats par e-mail et une invitation à en lancer une autre.',
    [toCampaigns(lang), toAdvertiser(lang)], NAV_CAMPAIGNS);
  return answer(
    "Once MutualPool approves your campaign, you run it from Campaigns: \"Launch\" starts it for the number of weeks you chose. \"Pause\" stops new shifts without losing weeks, \"Resume\" restarts it, and \"End\" ends it for good. When it ends we email you the results.",
    "🎛️ Launching, pausing and ending your campaign\n\n• You create the campaign; MutualPool reviews and approves it.\n• From Campaigns or your advertiser dashboard:\n  - \"Launch\" starts it. It runs for the number of weeks you chose, counted from launch.\n  - \"Pause\" stops couriers starting new shifts. Paused time is added to the end date, so you don't lose weeks.\n  - \"Resume\" restarts it.\n  - \"End\" / \"End campaign\" ends it now, after you confirm. It can't be undone.\n• It also ends by itself when its weeks are up. The card shows \"Runs until\" and the date.\n• When it ends, we email you the results and an invitation to run another.",
    [toCampaigns(lang), toAdvertiser(lang)], NAV_CAMPAIGNS);
}

function advertiser(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(
    'Para anunciar en MutualPool, envía una solicitud de campaña desde el formulario "Launch Your Partner Campaign" en la página de anunciantes. MutualPool la revisa y te escribe. Una vez aprobada tu marca, puedes enviar diseños de equipo desde el Custom Gear Studio.',
    '📣 Anunciantes: aprobación y diseño de equipo\n\n• Envía una solicitud desde el formulario "Launch Your Partner Campaign" de la página de anunciantes (themutualpool.com/advertise). MutualPool la revisa y te envía el resultado por correo.\n• La aprobación aplica a la cuenta con la que enviaste la solicitud (con sesión iniciada), o a quien inicie sesión con ese correo una vez verificado.\n• Custom Gear Studio ("Open Custom Gear Studio"): diseña el equipo con el diseñador de IA y ve el precio por unidad. El botón (en inglés) cambia según tu estado: "Submit Campaign Inquiry" (enviar solicitud) antes de la aprobación, "Campaign Inquiry Under Review" mientras se revisa, y "Submit Gear Design for Approval" (enviar diseño) cuando estás aprobado. Puedes seguir diseñando mientras esperas.\n• Las prendas se cobran aparte de la tarifa de campaña, una por repartidor. Los precios son por unidad y MutualPool los confirma antes de imprimir.\n• Las campañas duran al menos 6 días activos (1 semana).',
    [toAdvertiser(lang), ask('¿Cómo lanzo mi campaña?', '¿Cómo lanzo, pauso o termino mi campaña?')], NAV_ADVERTISER);
  if (lang === 'fr') return answer(
    'Pour faire de la publicité sur MutualPool, envoyez une demande de campagne depuis le formulaire « Launch Your Partner Campaign » de la page annonceurs. MutualPool l’examine et vous écrit. Une fois votre marque approuvée, vous pouvez soumettre des designs d’équipement depuis le Custom Gear Studio.',
    '📣 Annonceurs : approbation et design d’équipement\n\n• Envoyez une demande depuis le formulaire « Launch Your Partner Campaign » de la page annonceurs (themutualpool.com/advertise). MutualPool l’examine et vous envoie la réponse par e-mail.\n• L’approbation s’applique au compte connecté qui a envoyé la demande, ou à quiconque se connecte avec cette adresse e-mail une fois vérifiée.\n• Custom Gear Studio (« Open Custom Gear Studio ») : concevez l’équipement avec le designer IA et voyez le prix à l’unité. Le bouton (en anglais) change selon votre statut : « Submit Campaign Inquiry » (envoyer une demande) avant l’approbation, « Campaign Inquiry Under Review » pendant l’examen, et « Submit Gear Design for Approval » (soumettre le design) une fois approuvé. Vous pouvez continuer à concevoir en attendant.\n• Les vêtements sont facturés en plus du tarif de campagne, un par livreur. Les prix sont à l’unité et confirmés par MutualPool avant l’impression.\n• Une campagne dure au moins 6 jours actifs (1 semaine).',
    [toAdvertiser(lang), ask('Comment lancer ma campagne ?', 'Comment lancer, mettre en pause ou terminer ma campagne ?')], NAV_ADVERTISER);
  return answer(
    "To advertise on MutualPool, send a campaign inquiry from the \"Launch Your Partner Campaign\" form on the advertiser page. MutualPool reviews it and emails you. Once your brand is approved, you can submit gear designs from the Custom Gear Studio.",
    "📣 Advertisers: approval and gear design\n\n• Send an inquiry from the \"Launch Your Partner Campaign\" form on the advertiser page (themutualpool.com/advertise). MutualPool reviews it and emails you the result.\n• Approval applies to the account that sent the inquiry while signed in, or to whoever signs in with that email address once it's verified.\n• Custom Gear Studio (\"Open Custom Gear Studio\"): design your courier gear with the AI designer and see the price per unit. The button shows where you are: \"Submit Campaign Inquiry\" before approval, \"Campaign Inquiry Under Review\" while we review, and \"Submit Gear Design for Approval\" once you're approved. You can keep designing while you wait.\n• Garments are charged separately from the campaign rate, one per courier. Prices are per unit and confirmed by MutualPool before printing.\n• Campaigns run for at least 6 active days (1 week).",
    [toAdvertiser(lang), ask('How do I launch my campaign?', 'How do I launch, pause or end my campaign?')], NAV_ADVERTISER);
}

function overview(lang: Lang): LainieAnswer {
  if (lang === 'es') return answer(
    'Con el programa de Embajadores de Marca, los repartidores cobran una tarifa diaria (normalmente de $55 a $75) por cada turno de campaña verificado, enviada directo a su cuenta bancaria a través de Stripe. Te inscribes en Campañas y te enviamos el equipo gratis.',
    '🚗 Campañas de marca para repartidores\n\n• Tarifa diaria (normalmente de $55 a $75) por cada turno verificado. Un turno pagado por campaña al día. El pago no está garantizado: un turno que no pasa las verificaciones no se paga, y la campaña paga mientras dure su presupuesto.\n• Inscríbete en Campañas: aceptas los términos y das tu dirección y tallas. MutualPool te envía el equipo gratis y te avisa cuando se envía.\n• El pago va directo a tu cuenta bancaria a través de Stripe, normalmente en 2 días hábiles.\n• Verificación con IA: selfie inicial, verificaciones aleatorias (5 minutos para responder) y foto final. No rastreamos tu ubicación.\n• Si la campaña se pausa, no puedes iniciar turnos nuevos; cuando termina, te avisamos.',
    [toCampaigns(lang), ask('¿Cuándo llega mi equipo?', '¿Cuándo llega mi equipo de campaña?'), toAdvertiser(lang)], NAV_CAMPAIGNS);
  if (lang === 'fr') return answer(
    'Avec le programme Ambassadeur de Marque, les coursiers reçoivent un tarif journalier (généralement de 55 $ à 75 $) pour chaque tournée de campagne validée, versé directement sur leur compte bancaire via Stripe. Inscrivez-vous dans Campagnes et nous vous envoyons l’équipement gratuitement.',
    '🚗 Campagnes de marque pour les coursiers\n\n• Tarif journalier (généralement de 55 $ à 75 $) pour chaque tournée validée. Une tournée payée par campagne et par jour. La paie n’est pas garantie : une tournée qui échoue aux vérifications n’est pas payée, et une campagne paie tant que son budget dure.\n• Inscrivez-vous dans Campagnes : acceptez les conditions et donnez votre adresse et vos tailles. MutualPool vous envoie l’équipement gratuitement et vous prévient à l’expédition.\n• La paie est versée sur votre compte bancaire via Stripe, généralement sous 2 jours ouvrés.\n• Vérification par IA : selfie de départ, contrôles aléatoires (5 minutes pour répondre) et photo finale. Nous ne suivons pas votre position.\n• Si la campagne est en pause, vous ne pouvez pas commencer de tournée ; quand elle se termine, vous êtes prévenu.',
    [toCampaigns(lang), ask('Quand arrive mon équipement ?', 'Quand arrive mon équipement de campagne ?'), toAdvertiser(lang)], NAV_CAMPAIGNS);
  return answer(
    'Through our Brand Ambassador program, couriers earn a daily rate, typically $55 to $75, for each verified campaign shift, paid straight to their bank account through Stripe. Enroll under Campaigns and we ship you the gear for free.',
    "🚗 Brand campaigns for couriers\n\n• Earn the campaign's daily rate (typically $55-$75) for each verified shift. One paid shift per campaign per day. Pay isn't guaranteed: a shift that fails its gear checks isn't paid, and a campaign pays only while its budget lasts.\n• Enroll under Campaigns: agree to the terms and give your shipping address and sizes. MutualPool ships the gear for free and tells you when it ships.\n• Pay goes straight to your bank account through Stripe, usually within 2 business days.\n• Verified by AI: a start selfie, random selfie checks (5 minutes to answer) and a final photo. We don't track your location.\n• If a campaign is paused you can't start new shifts; when it ends, you're told.",
    [toCampaigns(lang), ask('When will my gear arrive?', 'When will my campaign gear arrive?'), toAdvertiser(lang)], NAV_CAMPAIGNS);
}

/** The quick answer for a brand-campaign question (call isCampaignQuestion first). */
export function campaignAnswer(text: string, language: string): LainieAnswer {
  const lang: Lang = language === 'es' || language === 'fr' ? language : 'en';
  const q = ` ${(text || '').toLowerCase()} `;
  if (has(q, T.ended)) return ended(lang);
  if (has(q, T.shipping)) return shipping(lang);
  if (has(q, T.lifecycle)) return lifecycle(lang);
  if (has(q, T.advertiser)) return advertiser(lang);
  return overview(lang);
}
