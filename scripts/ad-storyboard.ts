/**
 * Storyboard for the MutualPool ad that plays in the "Watch Video" modal.
 *
 * Scene types
 *  - avatar : the spokesperson talks straight to camera (Runway avatar video, lip-synced to the narration)
 *  - i2v    : b-roll animated from the main character photo (Runway image-to-video)
 *  - t2v    : b-roll generated from a text prompt with the character photos as references
 *
 * Keep every line true to how the app works now (Direct Pay rules: src/lib/directPayKnowledge.ts;
 * campaigns: src/lib/campaignKnowledge.ts). Last checked 2026-12-25.
 *
 * Chapters drive the buttons in WatchVideoModal. Narration is the text spoken in that scene.
 */

export type SceneType = 'avatar' | 'i2v' | 't2v';
export type AdLanguage = 'en' | 'es' | 'fr';
export const AD_LANGUAGES: AdLanguage[] = ['en', 'es', 'fr'];

export interface Scene {
  id: string;
  type: SceneType;
  chapter: number;
  /** Spoken line per language. Spanish and French were drafted in-house; have a native speaker review before a public launch. */
  narration: Record<AdLanguage, string>;
  /** Visual direction for i2v / t2v scenes. Ignored for avatar scenes. */
  prompt?: string;
  /** Which reference photos to send for t2v scenes. Defaults to ['main']. */
  references?: Array<'main' | 'crew'>;
}

export interface Chapter {
  id: number;
  /** English title, used in build logs only. The modal reads chapter copy from the i18n files (watchVideo.chapterN.*). */
  title: string;
}

export const CHAPTERS: Chapter[] = [
  { id: 1, title: 'The Problem & The Idea' },
  { id: 2, title: 'How a Pod Works' },
  { id: 3, title: 'Money, Fees & Rules' },
  { id: 4, title: 'Perks, Campaigns & Getting Started' },
];

const MAIN = 'the young Black man in the black MutualPool hoodie with the yellow ADVERTISE WITH US sleeve print';
const CREW = 'the bearded Black man in the black zip-up hoodie with a camouflage backpack';
const STYLE = 'Photorealistic, cinematic 35mm look, natural light, shallow depth of field, steady handheld camera, no on-screen text, no captions.';

export const SCENES: Scene[] = [
  {
    id: 's01',
    type: 'i2v',
    chapter: 1,
    narration: {
      en: "Every week, you work hard for your money. And every week, it seems to disappear before you can save any of it.",
      es: 'Cada semana trabajas duro por tu dinero. Y cada semana, parece que desaparece antes de que puedas ahorrar algo.',
      fr: 'Chaque semaine, tu travailles dur pour ton argent. Et chaque semaine, il semble disparaître avant que tu puisses en mettre de côté.',
    },
    prompt:
      `${MAIN} walks toward the camera along a busy city sidewalk at golden hour carrying a small cardboard package. His smile fades into a tired, thoughtful look as he glances at his phone. A yellow taxi passes behind him. ${STYLE}`,
  },
  {
    id: 's02',
    type: 'avatar',
    chapter: 1,
    narration: {
      en: "MutualPool changes that. It's a savings pod for gig and trade workers, built on an idea communities have trusted for generations. You may know it as a tanda, a susu, a chama, or a chit fund.",
      es: 'MutualPool cambia eso. Es un grupo de ahorro para trabajadores independientes y de oficios, basado en una idea en la que las comunidades han confiado por generaciones. Quizás la conoces como tanda, susu, chama o fondo rotativo.',
      fr: 'MutualPool change ça. C\'est un pod d\'épargne pour les travailleurs indépendants et les artisans, fondé sur une idée à laquelle les communautés font confiance depuis des générations. Tu la connais peut-être sous le nom de tontine, de susu, de chama ou de chit fund.',
    },
  },
  {
    id: 's03',
    type: 't2v',
    chapter: 2,
    references: ['main', 'crew'],
    narration: {
      en: 'Here\'s how it works. Your pod agrees on a weekly amount. Twenty dollars, fifty, whatever works for everyone.',
      es: 'Así funciona. Tu grupo acuerda una cantidad semanal. Veinte dólares, cincuenta, lo que funcione para todos.',
      fr: 'Voilà comment ça marche. Ton pod se met d\'accord sur un montant par semaine. Vingt dollars, cinquante, ce qui convient à tous.',
    },
    prompt:
      `Five gig workers in delivery jackets and work hoodies, including ${MAIN} and ${CREW}, gathered around a small cafe table. Each one places a folded twenty dollar bill into the center of the table, laughing together. Warm afternoon light through the window. ${STYLE}`,
  },
  {
    id: 's04',
    type: 'avatar',
    chapter: 2,
    narration: {
      en: 'Each week it\'s one member\'s turn, and everyone else pays that person directly. The order is set when the pod locks, so you know exactly when your turn is coming.',
      es: 'Cada semana le toca a un miembro, y todos los demás le pagan directamente a esa persona. El orden se fija cuando el grupo se cierra, así que sabes exactamente cuándo llega tu turno.',
      fr: 'Chaque semaine, c\'est le tour d\'un membre, et tous les autres le paient directement. L\'ordre est fixé quand le pod se verrouille, donc tu sais exactement quand vient ton tour.',
    },
  },
  {
    id: 's05',
    type: 'avatar',
    chapter: 2,
    narration: {
      en: 'No interest. No credit check. No loan. It\'s your own money, saved with people you trust, and paid straight to you when it\'s your turn.',
      es: 'Sin intereses. Sin revisión de crédito. Sin préstamos. Es tu propio dinero, ahorrado con gente en la que confías, y te llega directamente cuando es tu turno.',
      fr: 'Pas d\'intérêts. Pas de vérification de crédit. Pas de prêt. C\'est ton propre argent, épargné avec des gens de confiance, et versé directement à toi quand c\'est ton tour.',
    },
  },
  {
    id: 's06',
    type: 't2v',
    chapter: 2,
    references: ['main', 'crew'],
    narration: {
      en: 'Start a Trusted Circle and invite friends, family or your delivery crew with a code. It\'s invite only, and everyone\'s identity is verified, so you always know who you\'re saving with.',
      es: 'Crea un Círculo de Confianza e invita con un código a amigos, familia o tu equipo de reparto. Es solo por invitación y todos verifican su identidad, así que siempre sabes con quién ahorras.',
      fr: 'Crée un Cercle de Confiance et invite tes amis, ta famille ou ton équipe avec un code. C\'est sur invitation, et chacun fait vérifier son identité : tu sais toujours avec qui tu épargnes.',
    },
    prompt:
      `${MAIN} and ${CREW} fist-bump beside two parked electric delivery bikes on a bright city street, then one of them holds up his phone showing a clean mobile app screen with a large green verified check mark badge. Bright daylight, upbeat mood. ${STYLE}`,
  },
  {
    id: 's07',
    type: 't2v',
    chapter: 3,
    references: ['main'],
    narration: {
      en: 'You pay from your own phone, with Cash App, Venmo, PayPal or Zelle, between Friday and Thursday night. Then you tap I paid, and they tap Received when the money lands.',
      es: 'Pagas desde tu propio teléfono, con Cash App, Venmo, PayPal o Zelle, entre el viernes y el jueves por la noche. Luego tocas que ya pagaste, y esa persona confirma cuando recibe el dinero.',
      fr: 'Tu paies depuis ton propre téléphone, avec Cash App, Venmo, PayPal ou Zelle, entre le vendredi et le jeudi soir. Puis tu indiques que tu as payé, et la personne confirme quand elle reçoit l\'argent.',
    },
    prompt:
      `Close-up of ${MAIN} sitting in the driver's seat of a parked car at dusk, glancing down at his phone and breaking into a relieved smile as a payment notification arrives. Soft evening light through the windshield, city bokeh in the background. ${STYLE}`,
  },
  {
    id: 's07b',
    type: 'avatar',
    chapter: 3,
    narration: {
      en: 'MutualPool never holds your pod\'s money. There\'s no balance to top up. We keep the record, and send the reminders.',
      es: 'MutualPool nunca guarda el dinero de tu grupo. No hay ningún saldo que recargar. Nosotros llevamos el registro y enviamos los recordatorios.',
      fr: 'MutualPool ne détient jamais l\'argent de ton pod. Il n\'y a aucun solde à alimenter. Nous tenons le registre et envoyons les rappels.',
    },
  },
  {
    id: 's08',
    type: 'avatar',
    chapter: 3,
    narration: {
      en: 'There are two fees, and they\'re never billed in advance. Five percent of each payment you make goes to the safety net. And ten percent of your payout is the platform fee, with three of that going to the member who started the pod.',
      es: 'Hay dos comisiones, y nunca se cobran por adelantado. El cinco por ciento de cada pago que haces va a la red de seguridad. Y el diez por ciento de tu cobro es la comisión de la plataforma; tres de esos van al miembro que creó el grupo.',
      fr: 'Il y a deux frais, et ils ne sont jamais prélevés d\'avance. Cinq pour cent de chaque paiement que tu fais vont au filet de sécurité. Et dix pour cent de ton versement sont les frais de plateforme, dont trois reviennent au membre qui a créé le pod.',
    },
  },
  {
    id: 's09',
    type: 't2v',
    chapter: 3,
    references: ['main', 'crew'],
    narration: {
      en: 'If someone misses a payment, the safety net steps in and pays you what they owed, less the ten percent fee. The member who missed is removed from the pod, and pays it back.',
      es: 'Si alguien no paga, la red de seguridad te paga lo que te debía, menos la comisión del diez por ciento. El miembro que faltó sale del grupo y tiene que devolverlo.',
      fr: 'Si quelqu\'un manque un paiement, le filet de sécurité te verse ce qu\'il te devait, moins les dix pour cent de frais. Ce membre est retiré du pod, et doit rembourser.',
    },
    prompt:
      `A small group of gig workers including ${MAIN} and ${CREW} stand together under a storefront awning at dusk, looking at their phones and nodding to each other as they make a group decision. Serious but supportive mood, soft neon reflections on the wet pavement. ${STYLE}`,
  },
  {
    id: 's10',
    type: 't2v',
    chapter: 4,
    references: ['main'],
    narration: {
      en: 'And it\'s more than saving. We\'re signing up local businesses for everyday perks: food trucks, massages, tire repairs, phone deals, and more. The kind of benefits most employers don\'t offer.',
      es: 'Y es más que ahorrar. Estamos sumando negocios locales para darte beneficios de todos los días: food trucks, masajes, reparación de llantas, ofertas de teléfono y más. Beneficios que la mayoría de los empleadores no ofrece.',
      fr: 'Et c\'est plus que de l\'épargne. Nous recrutons des commerces locaux pour des avantages du quotidien : food trucks, massages, réparation de pneus, offres téléphone et plus encore. Des avantages que la plupart des employeurs n\'offrent pas.',
    },
    prompt:
      `${MAIN} grabs a hot meal from a food truck window and nods thanks, then a mechanic at a small tire shop hands him a freshly repaired tire, then he picks up a phone from a repair counter and checks the screen with a grin. Bright, upbeat, quick cuts. ${STYLE}`,
  },
  {
    id: 's11',
    type: 'i2v',
    chapter: 4,
    narration: {
      en: 'And when a brand runs a campaign in your area, you can earn from the miles you already drive. Wear their hoodie or shirt on your shift, and get paid that campaign\'s daily rate for each verified shift.',
      es: 'Y cuando una marca lanza una campaña en tu zona, puedes ganar con las millas que ya recorres. Usa su sudadera o camiseta en tu turno y cobra la tarifa diaria de la campaña por cada turno verificado.',
      fr: 'Et quand une marque lance une campagne dans ta zone, tu peux gagner de l\'argent sur les kilomètres que tu fais déjà. Porte son sweat ou son t-shirt pendant ton service, et touche le tarif journalier pour chaque service vérifié.',
    },
    prompt:
      `${MAIN} walks confidently toward the camera on a busy city sidewalk carrying a package, turns slightly to show the yellow sleeve print on his hoodie, and grins. Slow push-in, golden hour, pedestrians and a yellow taxi softly blurred behind him. ${STYLE}`,
  },
  {
    id: 's12',
    type: 'avatar',
    chapter: 4,
    narration: {
      en: 'Getting started is easy. The setup guide walks you through every step, and Lainie, your built-in guide, answers questions any time.',
      es: 'Empezar es fácil. La guía de configuración te lleva paso a paso, y Lainie, tu asistente integrada, responde tus preguntas en cualquier momento.',
      fr: 'C\'est facile de commencer. Le guide de démarrage t\'accompagne à chaque étape, et Lainie, ton assistante intégrée, répond à tes questions à tout moment.',
    },
  },
  {
    id: 's13',
    type: 'avatar',
    chapter: 4,
    narration: {
      en: "Pool together. Grow together. Deliver together. That's MutualPool.",
      es: 'Ahorramos juntos. Crecemos juntos. Entregamos juntos. Eso es MutualPool.',
      fr: 'On épargne ensemble. On grandit ensemble. On livre ensemble. C\'est ça, MutualPool.',
    },
  },
];

/**
 * System prompt for the Runway avatar. Only used if the avatar is ever put in a live session;
 * the ad clips are lip-synced to pre-generated narration. Runway moderates this text, so keep it
 * short and plain (the full character brief lives in the storyboard comments above).
 */
export const AVATAR_PERSONALITY =
  'A friendly, upbeat gig worker who hosts MutualPool savings pods. He explains how pods work in plain, honest language, keeps his word, and believes people get further when they support each other.';
