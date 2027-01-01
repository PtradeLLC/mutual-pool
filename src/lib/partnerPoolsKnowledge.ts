// What Lainie (the voice assistant) says about Partner Pools. Shared by the
// server's quick answers, the app's offline fallback and the AI brief, so all
// stay in step with PARTNER_POOLS_SPEC.md.
import type { LainieAnswer } from './creatorPoolsKnowledge';

// An organization asking about its people, or a person with a partner's link.
// Whole words only: "reunion" and "credit union" are not a union asking.
const PARTNER_TERMS = new RegExp([
  "partner(?:s'?|'s)? (?:pools?|pods?|page|pilots?|programs?|groups?|links?)", '(?:propose|start|request|run) a pilot', 'pilot (?:program|request)',
  'employers?', '(?:my|our) (?:employees|workers|staff|company|workplace|church|congregation|parish|union|organi[sz]ation|drivers)',
  'churches', 'congregations?', '(?:labor|trade) unions?', '(?:pods?|groups?) of (?:up to )?50', '50[ -](?:member|people|person)s?',
  'pools? (?:para|de) socios', 'socios', 'empleador(?:es)?', '(?:mis|nuestros) (?:empleados|trabajadores)', '(?:mi|nuestra) (?:empresa|iglesia|organización)', 'iglesias?', 'sindicatos?', '50 (?:miembros|personas)',
  'pools? partenaires?', 'partenaires?', 'employeurs?', '(?:mes|nos) (?:employés|salariés|travailleurs)', '(?:mon|notre) (?:entreprise|église|organisation|syndicat)', 'églises?', 'syndicats?', '50 (?:membres|personnes)',
].map(t => `(?:^|[^\\p{L}\\p{N}])(?:${t})(?=$|[^\\p{L}\\p{N}])`).join('|'), 'iu');

export function isPartnerPoolsQuestion(text: string): boolean {
  const q = (text || '').replace(/’/g, "'");
  // Brand partners and perk offers have their own answers.
  if (/advertis|campaign|campaña|campagne|\bperks?\b|beneficio|avantage|descuento|remise|discount|brand partner/i.test(q)) return false;
  return PARTNER_TERMS.test(q);
}

const TEXT = {
  en: {
    open: {
      spokenText: "Employers, churches, unions and other organizations can offer savings pods to their people at no cost. People join with a private link, everyone starts together, and the organization only sees totals, never who joined or who is behind.",
      displayText: "🤝 Partner Pools: saving with your organization\n\n• For organizations: send a pilot request from the Partners page. Once we approve it, we open the pool with you and give you a private link. It costs you nothing.\n• Joining: people use the private link or join code, or a verified work email if their organization has set that up. Joining is always voluntary, and taking a seat is free.\n• Size: pods of up to 50, chosen for each pool (pods that members create themselves hold up to 20, or up to 50 once the creator has 90 days on MutualPool or a completed pod). A pod lasts one week per member: 20 people at $50 a week receive $950 before fees over 20 weeks; 50 people at $20 a week receive $980 over 50 weeks.\n• Start: all pods start together when sign-up closes, with people split evenly. The payout order is drawn then.\n• Privacy: the organization sees only how many people joined and how many pods are running or finished. The other members of your pod can see whether you've paid.\n• Fees are paid by members: 5% on each payment for the safety net and 10% of the payout. Organizations earn nothing from the pods. US only.",
    },
    soon: {
      spokenText: "Savings pods for employers, churches, unions and other organizations are coming soon. An organization can already send us a pilot request from the Partners page.",
      displayText: "🤝 Partner Pools: coming soon\n\n• Organizations will be able to offer savings pods to their people at no cost, with a private link.\n• They aren't open yet. Pods that members create themselves hold up to 20, or up to 50 once the creator has 90 days on MutualPool or a completed pod. You can send a pilot request from the Partners page and we'll reply within two business days.",
    },
    page: 'See the Partners page',
  },
  es: {
    open: {
      spokenText: 'Empleadores, iglesias, sindicatos y otras organizaciones pueden ofrecer grupos de ahorro a su gente sin costo. Las personas se unen con un enlace privado, todos empiezan juntos y la organización solo ve totales, nunca quién se unió ni quién está atrasado.',
      displayText: '🤝 Partner Pools: ahorro con tu organización\n\n• Para organizaciones: envía una solicitud de piloto desde la página de Socios. Cuando la aprobemos, abrimos el grupo contigo y te damos un enlace privado. No te cuesta nada.\n• Unirse: con el enlace privado o el código, o con un correo de trabajo verificado si la organización lo activó. Siempre es voluntario, y ocupar un lugar es gratis.\n• Tamaño: pods de hasta 50, elegido para cada grupo (los pods que crean los propios miembros tienen hasta 20, o hasta 50 si quien lo crea lleva 90 días en MutualPool o completó un pod). Un pod dura una semana por miembro: 20 personas a $50 por semana reciben $950 antes de comisiones en 20 semanas; 50 personas a $20 por semana reciben $980 en 50 semanas.\n• Inicio: todos los pods empiezan juntos cuando cierran las inscripciones, con las personas repartidas por igual. En ese momento se sortea el orden de cobro.\n• Privacidad: la organización solo ve cuántas personas se unieron y cuántos pods están en marcha o terminados. Los demás miembros de tu pod pueden ver si has pagado.\n• Las comisiones las pagan los miembros: 5% de cada pago para la red de seguridad y 10% del cobro. Las organizaciones no ganan nada con los pods. Solo en EE. UU.',
    },
    soon: {
      spokenText: 'Los grupos de ahorro para empleadores, iglesias, sindicatos y otras organizaciones llegan pronto. Una organización ya puede enviarnos una solicitud de piloto desde la página de Socios.',
      displayText: '🤝 Partner Pools: muy pronto\n\n• Las organizaciones podrán ofrecer grupos de ahorro a su gente sin costo, con un enlace privado.\n• Todavía no están abiertos. Los pods que crean los propios miembros tienen hasta 20, o hasta 50 si quien lo crea lleva 90 días en MutualPool o completó un pod. Puedes enviar una solicitud de piloto desde la página de Socios y responderemos en dos días hábiles.',
    },
    page: 'Ver la página de Socios',
  },
  fr: {
    open: {
      spokenText: 'Les employeurs, églises, syndicats et autres organisations peuvent proposer des groupes d’épargne à leurs membres sans frais. Chacun rejoint avec un lien privé, tout le monde démarre ensemble et l’organisation ne voit que des totaux, jamais qui a rejoint ni qui est en retard.',
      displayText: '🤝 Partner Pools : épargner avec votre organisation\n\n• Pour les organisations : envoyez une demande de pilote depuis la page Partenaires. Une fois la demande approuvée, nous ouvrons le groupe avec vous et vous donnons un lien privé. Cela ne vous coûte rien.\n• Rejoindre : avec le lien privé ou le code, ou une adresse professionnelle vérifiée si l’organisation l’a activée. C’est toujours volontaire, et prendre une place est gratuit.\n• Taille : des pods de 50 membres au maximum, choisie pour chaque groupe (les pods créés par les membres eux-mêmes en comptent 20 au plus, ou 50 si le créateur a 90 jours sur MutualPool ou un pod terminé). Un pod dure une semaine par membre : 20 personnes à 50 $ par semaine reçoivent 950 $ avant frais sur 20 semaines ; 50 personnes à 20 $ par semaine reçoivent 980 $ sur 50 semaines.\n• Démarrage : tous les pods démarrent ensemble à la clôture des inscriptions, avec une répartition égale. L’ordre des versements est alors tiré au sort.\n• Confidentialité : l’organisation voit seulement combien de personnes ont rejoint et combien de pods sont en cours ou terminés. Les autres membres de votre pod peuvent voir si vous avez payé.\n• Les frais sont payés par les membres : 5 % de chaque paiement pour le filet de sécurité et 10 % du versement. Les organisations ne gagnent rien sur les pods. États-Unis uniquement.',
    },
    soon: {
      spokenText: 'Les groupes d’épargne pour employeurs, églises, syndicats et autres organisations arrivent bientôt. Une organisation peut déjà nous envoyer une demande de pilote depuis la page Partenaires.',
      displayText: '🤝 Partner Pools : bientôt disponibles\n\n• Les organisations pourront proposer des groupes d’épargne à leurs membres sans frais, avec un lien privé.\n• Ils ne sont pas encore ouverts. Les pods créés par les membres eux-mêmes en comptent 20 au plus, ou 50 si le créateur a 90 jours sur MutualPool ou un pod terminé. Vous pouvez envoyer une demande de pilote depuis la page Partenaires ; nous répondons sous deux jours ouvrés.',
    },
    page: 'Voir la page Partenaires',
  },
};

export function partnerPoolsAnswer(language: string, open: boolean): LainieAnswer {
  const t = TEXT[language === 'es' || language === 'fr' ? language : 'en'];
  return {
    ...(open ? t.open : t.soon),
    suggestedActions: [{ label: t.page, action: 'OPEN_MODAL', modal: 'PARTNERS' }],
    navigationAction: { type: 'OPEN_MODAL', target: 'PARTNERS' },
  };
}

/** Lainie's pod size rule. */
export const POD_SIZE_BRIEF = (partnersOpen: boolean): string =>
  "- A pod a member creates has 2 to 20 members (the creator chooses), and a full cycle lasts one week per member. Once the creator has 90 days on MutualPool or one completed pod, the same point where the $50 and $100 weekly tiers unlock, they can choose up to 50 members. A bigger pod runs longer, so the last members wait longer, and the pot limits below still decide who may join. 50 is the most any pod can have."
  + (partnersOpen ? ' Partner Pools (category 9) can also have up to 50.' : '');

/** The Partner Pools section of Lainie's AI knowledge brief. */
export function partnerPoolsBrief(open: boolean): string {
  if (!open) {
    return `9. CATEGORY: PARTNER POOLS (EMPLOYERS, CHURCHES, UNIONS AND OTHER ORGANIZATIONS): COMING SOON
- Private savings pods an organization offers its own people. NOT open yet: never explain how to join one and never give a launch date.
- An organization can send a pilot request from the Partners page (/partners); we reply within two business days.
- Navigation: {"type":"OPEN_MODAL","target":"PARTNERS"}.`;
  }
  return `9. CATEGORY: PARTNER POOLS (EMPLOYERS, CHURCHES, UNIONS AND OTHER ORGANIZATIONS)
- Private savings pods an organization offers its own people. Different from Creator Pools (content creators and followers) and from ordinary pods.
- For an organization: send a pilot request from the Partners page (/partners); we reply within two business days. After approval MutualPool opens the pool with them and gives them a private link. Organizations can't open a pool themselves. It costs them nothing and they earn nothing: there is NO 3% host reward in a partner pod. A pool takes up to 100 people during the pilot.
- Who can join: people with the organization's private link or join code, or a verified email at its work domain if set up. Someone without a code should ask their organization; you can't look up or give out a code, and you can't say whether a particular organization is a partner.
- Joining is voluntary and is never a condition of a job or membership. Taking a seat is free; a person can leave before the start. They need to be in the US, verify identity, add how they get paid, add a card or bank for fees, and sign the partner pool agreement.
- A POOL is the organization's whole group (up to 100 people during the pilot). It is split into one or more PODS. The limit of 50 is per POD, never per pool: in every language, never say a pool is limited to 50.
- Pod size: set by MutualPool with the organization, up to 50 people in each pod (usually 20). A pod lasts one week per member. Examples before the 10% fee: 20 people at $50 a week receive $950 over 20 weeks; 50 people at $20 a week receive $980 over 50 weeks. A bigger pod doesn't give anyone more money overall: it means a bigger payout or a smaller weekly payment, over a longer time, and the last person waits until the final week. The usual pot limit applies ($1,000 before a first completed pod), so new members can join a pod of 50 at up to $20 a week.
- Start: pods fill one after another, then ALL start together when sign-up closes (on its date, usually two weeks, or when the group is full). People are split evenly (45 people in pods of 20 become 15, 15 and 15), so a person's pod, payout and length can be smaller than the maximum. The payout order is drawn then: completed-pod members first, then 90+ days on MutualPool, then everyone else, at random within each group.
- Payments, fees and missed payments follow the live rules in category 3. A removed member's seat is not refilled. Nothing is taken from pay, and the organization guarantees nothing.
- Privacy: the organization sees ONLY totals (people joined, pods running, pods finished). MutualPool never tells it who joined, who is behind or when anyone is paid, and its contact can't take a seat. Members of the same pod, coworkers and managers included, do see each other's name and payment status. Never promise more privacy than this.
- One group or creator pod at a time until a person completes a pod, then up to 3.
- Navigation: send organizations to the Partners page with {"type":"OPEN_MODAL","target":"PARTNERS"}.`;
}
