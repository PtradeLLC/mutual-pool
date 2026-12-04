import React from 'react';
import type { SupportedLanguage } from '../i18n/types';
import type { LocalizedFaqItem } from './faqContent';
import { FEES } from '../lib/legal';

// FAQ answers for Direct Pay (src/server/directPay.ts): members pay each other
// directly and MutualPool bills only its own fees. Shown instead of the
// answers about balances, debits, escrow and the contingency buffer.

/** Ledger-era answers that don't apply when members pay each other directly. */
export const LEDGER_ONLY_FAQ_IDS = new Set([
  'faq_rosca_basics',
  'faq_loan_difference',
  'faq_deposits_collection',
  'faq_bank_debit_mandate',
  'faq_payout_fee_explained',
  'faq_payout_execution',
  'faq_missed_deposit_default',
  'faq_autonomous_custodian',
  'faq_system_escrow',
  'faq_hardship_relief',
  'faq_fdic_insurance',
  'faq_creator_host_reward',
]);

const p5 = `${Math.round(FEES.depositFeeRate * 100)}%`;
const p10 = `${Math.round(FEES.payoutFeeRate * 100)}%`;
const box = 'space-y-2 text-xs text-slate-700 leading-relaxed';
const note = 'p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-900 font-medium';

type Text = { q: string; tags: string[]; a: React.ReactNode };
type Entry = { id: string; category: LocalizedFaqItem['category'] } & Record<SupportedLanguage, Text>;

const ENTRIES: Entry[] = [
  {
    id: 'faq_dp_basics',
    category: 'BASICS',
    en: {
      q: 'What is MutualPool and how does a pod work?',
      tags: ['rosca', 'tanda', 'susu', 'ajo', 'pardna', 'how it works', 'basics', 'loan', 'bank'],
      a: (
        <div className={box}>
          <p><strong>MutualPool</strong> runs savings circles (known as a tanda, susu, ajo, pardna or chit fund) for gig workers. Everyone in a pod pays the same amount each week (e.g. <strong>$20</strong>), and each week one member receives a payment from every other member (e.g. <strong>$180</strong> in a 10-member pod). After one turn each, everyone has received once.</p>
          <p>It isn&apos;t a loan or a bank: no interest, no credit check, and <strong>MutualPool never holds your money</strong>. Members pay each other directly with Cash App, Venmo, PayPal or Zelle, and MutualPool organizes the rotation, sends reminders and keeps the record.</p>
        </div>
      ),
    },
    es: {
      q: '¿Qué es MutualPool y cómo funciona un grupo?',
      tags: ['rosca', 'tanda', 'susu', 'como funciona', 'conceptos', 'prestamo', 'banco'],
      a: (
        <div className={box}>
          <p><strong>MutualPool</strong> organiza círculos de ahorro (tanda, susu, ajo, pardna) para trabajadores independientes. Todos en el grupo pagan la misma cantidad cada semana (ej. <strong>$20</strong>), y cada semana un miembro recibe un pago de cada uno de los demás (ej. <strong>$180</strong> en un grupo de 10). Tras un turno cada uno, todos han cobrado una vez.</p>
          <p>No es un préstamo ni un banco: sin intereses, sin revisión de crédito y <strong>MutualPool nunca retiene tu dinero</strong>. Los miembros se pagan directamente con Cash App, Venmo, PayPal o Zelle; MutualPool organiza la rotación, envía recordatorios y lleva el registro.</p>
        </div>
      ),
    },
    fr: {
      q: "Qu'est-ce que MutualPool et comment fonctionne un groupe ?",
      tags: ['rosca', 'tontine', 'tanda', 'susu', 'fonctionnement', 'bases', 'prêt', 'banque'],
      a: (
        <div className={box}>
          <p><strong>MutualPool</strong> organise des tontines (tanda, susu, ajo, pardna) pour les travailleurs indépendants. Chaque membre paie le même montant chaque semaine (ex. <strong>20 $</strong>), et chaque semaine un membre reçoit un paiement de chacun des autres (ex. <strong>180 $</strong> dans un groupe de 10). Après un tour chacun, tout le monde a reçu une fois.</p>
          <p>Ce n&apos;est ni un prêt ni une banque : pas d&apos;intérêts, pas de vérification de crédit, et <strong>MutualPool ne garde jamais votre argent</strong>. Les membres se paient directement avec Cash App, Venmo, PayPal ou Zelle ; MutualPool organise la rotation, envoie des rappels et tient le registre.</p>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_pay',
    category: 'DEPOSITS_PAYOUTS',
    en: {
      q: 'How do I make my weekly payment?',
      tags: ['pay', 'payment', 'cash app', 'venmo', 'paypal', 'zelle', 'deadline', 'thursday', 'i paid'],
      a: (
        <div className={box}>
          <p>Each week opens on <strong>Friday</strong> and your payment is due by the <strong>end of Thursday (Eastern)</strong>. Open the pod and go to <strong>This week</strong>:</p>
          <ol className="list-decimal list-inside space-y-1 text-[11px] pl-1">
            <li>Tap the recipient&apos;s Cash App, Venmo or PayPal button: the amount and a note with your reference code are filled in. For Zelle, copy their email or phone into your bank app.</li>
            <li>Send it, then come back and tap <strong>I paid</strong> (add the transaction ID if you like).</li>
            <li>The recipient taps <strong>Received</strong> when it arrives. That&apos;s when it counts.</li>
          </ol>
          <div className={note}>Opening an app from MutualPool isn&apos;t proof of payment, and payments are never confirmed automatically.</div>
        </div>
      ),
    },
    es: {
      q: '¿Cómo hago mi pago semanal?',
      tags: ['pagar', 'pago', 'cash app', 'venmo', 'paypal', 'zelle', 'plazo', 'jueves', 'ya pague'],
      a: (
        <div className={box}>
          <p>Cada semana abre el <strong>viernes</strong> y tu pago vence al <strong>final del jueves (hora del Este)</strong>. Abre el grupo y ve a <strong>Esta semana</strong>:</p>
          <ol className="list-decimal list-inside space-y-1 text-[11px] pl-1">
            <li>Toca el botón de Cash App, Venmo o PayPal de quien recibe: el monto y una nota con tu código de referencia ya están puestos. Para Zelle, copia su correo o teléfono en la app de tu banco.</li>
            <li>Envíalo, vuelve y toca <strong>Ya pagué</strong> (puedes añadir el ID de la transacción).</li>
            <li>Quien recibe toca <strong>Recibido</strong> cuando le llega. En ese momento cuenta.</li>
          </ol>
          <div className={note}>Abrir una app desde MutualPool no prueba el pago, y los pagos nunca se confirman automáticamente.</div>
        </div>
      ),
    },
    fr: {
      q: 'Comment faire mon paiement hebdomadaire ?',
      tags: ['payer', 'paiement', 'cash app', 'venmo', 'paypal', 'zelle', 'échéance', 'jeudi', "j'ai payé"],
      a: (
        <div className={box}>
          <p>Chaque semaine s&apos;ouvre le <strong>vendredi</strong> et votre paiement est dû <strong>jeudi avant minuit (heure de l&apos;Est)</strong>. Ouvrez le groupe, onglet <strong>Cette semaine</strong> :</p>
          <ol className="list-decimal list-inside space-y-1 text-[11px] pl-1">
            <li>Touchez le bouton Cash App, Venmo ou PayPal de la personne qui reçoit : le montant et une note avec votre code de référence sont pré-remplis. Pour Zelle, copiez son e-mail ou son téléphone dans votre appli bancaire.</li>
            <li>Envoyez, revenez et touchez <strong>J&apos;ai payé</strong> (ajoutez l&apos;ID de transaction si vous voulez).</li>
            <li>La personne touche <strong>Reçu</strong> à réception. C&apos;est là que le paiement compte.</li>
          </ol>
          <div className={note}>Ouvrir une appli depuis MutualPool ne prouve pas le paiement, et rien n&apos;est jamais confirmé automatiquement.</div>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_get_paid',
    category: 'DEPOSITS_PAYOUTS',
    en: {
      q: 'How do I get paid in my payout week?',
      tags: ['get paid', 'payout', 'receive', 'cashtag', 'venmo', 'zelle', 'received', 'confirm'],
      a: (
        <div className={box}>
          <p>Add how you get paid (Cash App, Venmo, PayPal or Zelle) in <strong>How you pay and get paid</strong>, and confirm the account is yours and shows your name. Your pod sees it only during your payout week.</p>
          <p>In your week each member sends you the weekly amount directly. Check your app and tap <strong>Received</strong> for each one, or <strong>Not received</strong> if something didn&apos;t arrive: MutualPool then reviews it.</p>
        </div>
      ),
    },
    es: {
      q: '¿Cómo cobro en mi semana?',
      tags: ['cobrar', 'cobro', 'recibir', 'cashtag', 'venmo', 'zelle', 'recibido', 'confirmar'],
      a: (
        <div className={box}>
          <p>Añade cómo te pagan (Cash App, Venmo, PayPal o Zelle) en <strong>Cómo pagas y cobras</strong>, y confirma que la cuenta es tuya y muestra tu nombre. Tu grupo solo la ve durante tu semana de cobro.</p>
          <p>En tu semana cada miembro te envía el monto semanal directamente. Revisa tu app y toca <strong>Recibido</strong> por cada pago, o <strong>No recibido</strong> si algo no llegó: MutualPool lo revisa.</p>
        </div>
      ),
    },
    fr: {
      q: 'Comment suis-je payé pendant ma semaine ?',
      tags: ['être payé', 'versement', 'recevoir', 'cashtag', 'venmo', 'zelle', 'reçu', 'confirmer'],
      a: (
        <div className={box}>
          <p>Ajoutez comment être payé (Cash App, Venmo, PayPal ou Zelle) dans <strong>Comment payer et être payé</strong>, et confirmez que le compte est à vous et affiche votre nom. Votre groupe ne le voit que pendant votre semaine.</p>
          <p>Pendant votre semaine, chaque membre vous envoie directement le montant hebdomadaire. Vérifiez votre appli et touchez <strong>Reçu</strong> pour chacun, ou <strong>Pas reçu</strong> si quelque chose manque : MutualPool examine alors le cas.</p>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_fees',
    category: 'DEPOSITS_PAYOUTS',
    en: {
      q: "What are MutualPool's fees, and how are they charged?",
      tags: ['fees', 'cost', 'charge', '5%', '10%', 'card', 'bank', 'stripe', 'billing', 'friday'],
      a: (
        <div className={box}>
          <p>Two fees, and nothing is ever taken out of the money members send each other:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li><strong>{p5}</strong> of each payment you make ($1 on a $20 payment).</li>
            <li><strong>{p10}</strong> of each payment you receive ($18 on a $180 week).</li>
          </ul>
          <p>They&apos;re owed only once a payment is confirmed, and charged through Stripe to a card or bank you add for fees, usually on Fridays. Small card amounts are grouped into one charge. Creating and joining pods is free; no membership fee, no interest.</p>
        </div>
      ),
    },
    es: {
      q: '¿Cuáles son las tarifas de MutualPool y cómo se cobran?',
      tags: ['tarifas', 'costo', 'cobro', '5%', '10%', 'tarjeta', 'banco', 'stripe', 'viernes'],
      a: (
        <div className={box}>
          <p>Dos tarifas, y nunca se toma nada del dinero que los miembros se envían:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li><strong>{p5}</strong> de cada pago que haces ($1 en un pago de $20).</li>
            <li><strong>{p10}</strong> de cada pago que recibes ($18 en una semana de $180).</li>
          </ul>
          <p>Solo se deben cuando el pago está confirmado, y se cobran por Stripe a una tarjeta o banco que añades para las tarifas, normalmente los viernes. Los montos pequeños con tarjeta se agrupan. Crear y unirse a grupos es gratis; sin membresía ni intereses.</p>
        </div>
      ),
    },
    fr: {
      q: 'Quels sont les frais de MutualPool et comment sont-ils facturés ?',
      tags: ['frais', 'coût', 'facturation', '5%', '10%', 'carte', 'banque', 'stripe', 'vendredi'],
      a: (
        <div className={box}>
          <p>Deux frais, et rien n&apos;est jamais prélevé sur l&apos;argent que les membres s&apos;envoient :</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li><strong>{p5}</strong> de chaque paiement que vous faites (1 $ sur 20 $).</li>
            <li><strong>{p10}</strong> de chaque paiement que vous recevez (18 $ sur une semaine de 180 $).</li>
          </ul>
          <p>Ils ne sont dus qu&apos;une fois le paiement confirmé, et facturés via Stripe sur une carte ou un compte que vous ajoutez, en général le vendredi. Les petits montants par carte sont regroupés. Créer et rejoindre un groupe est gratuit ; pas d&apos;abonnement ni d&apos;intérêts.</p>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_missed',
    category: 'AI_CUSTODIAN_ESCROW',
    en: {
      q: "What happens if someone doesn't pay?",
      tags: ['missed', 'late', 'default', 'removed', 'restricted', 'grace', 'not paid', 'hardship'],
      a: (
        <div className={box}>
          <p>If a payment isn&apos;t marked paid by the end of Thursday, it&apos;s <strong>late</strong> and the whole pod is told. If it&apos;s still unpaid <strong>48 hours</strong> later, that member is removed from the pod and their account is restricted until they pay the member they owe and it&apos;s confirmed.</p>
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-medium">MutualPool doesn&apos;t cover missed payments or collect them from anyone&apos;s bank: the recipient receives what members actually send. That&apos;s why pods are invite-only for now: start one with people you trust. Hardship advances are paused; you can still ask a member to swap payout weeks.</div>
        </div>
      ),
    },
    es: {
      q: '¿Qué pasa si alguien no paga?',
      tags: ['no pago', 'tarde', 'atraso', 'retirado', 'restringido', 'gracia', 'dificultad'],
      a: (
        <div className={box}>
          <p>Si un pago no se marca como pagado al final del jueves, está <strong>atrasado</strong> y todo el grupo se entera. Si sigue sin pagarse <strong>48 horas</strong> después, ese miembro sale del grupo y su cuenta queda restringida hasta que pague a quien le debe y se confirme.</p>
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-medium">MutualPool no cubre pagos no realizados ni los cobra del banco de nadie: quien recibe obtiene lo que los miembros envían. Por eso, por ahora los grupos son solo por invitación: crea uno con personas de confianza. Los adelantos por dificultad están pausados; aún puedes pedir intercambiar semanas de cobro.</div>
        </div>
      ),
    },
    fr: {
      q: "Que se passe-t-il si quelqu'un ne paie pas ?",
      tags: ['impayé', 'retard', 'défaut', 'exclu', 'restreint', 'délai', 'difficulté'],
      a: (
        <div className={box}>
          <p>Si un paiement n&apos;est pas marqué payé jeudi soir, il est <strong>en retard</strong> et tout le groupe est prévenu. S&apos;il reste impayé <strong>48 heures</strong> plus tard, le membre est retiré du groupe et son compte est restreint jusqu&apos;à ce qu&apos;il paie la personne concernée et que ce soit confirmé.</p>
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-medium">MutualPool ne couvre pas les impayés et ne les prélève sur le compte de personne : la personne qui reçoit obtient ce que les membres envoient. C&apos;est pourquoi les groupes sont sur invitation pour l&apos;instant : créez-en un avec des personnes de confiance. Les avances pour difficulté sont suspendues ; vous pouvez toujours demander un échange de semaine.</div>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_safety',
    category: 'SECURITY_FDIC',
    en: {
      q: 'Does MutualPool hold my money? Is it insured?',
      tags: ['safe', 'hold', 'custody', 'fdic', 'insured', 'bank', 'privacy'],
      a: (
        <div className={box}>
          <p>No. MutualPool never holds pod money: it goes straight from one member&apos;s app or bank to another&apos;s, so there&apos;s no MutualPool balance to insure. MutualPool is a technology platform, not a bank.</p>
          <p>Every member verifies their identity with Stripe, your payout accounts are shown only to your pod during your payout week, and your fee card or bank is kept by Stripe (MutualPool never sees the full number).</p>
        </div>
      ),
    },
    es: {
      q: '¿MutualPool guarda mi dinero? ¿Está asegurado?',
      tags: ['seguro', 'custodia', 'fdic', 'asegurado', 'banco', 'privacidad'],
      a: (
        <div className={box}>
          <p>No. MutualPool nunca guarda el dinero del grupo: va directo de la app o banco de un miembro al de otro, así que no hay saldo en MutualPool que asegurar. MutualPool es una plataforma tecnológica, no un banco.</p>
          <p>Cada miembro verifica su identidad con Stripe, tus cuentas de cobro solo las ve tu grupo durante tu semana, y tu tarjeta o banco para tarifas lo guarda Stripe (MutualPool nunca ve el número completo).</p>
        </div>
      ),
    },
    fr: {
      q: 'MutualPool garde-t-elle mon argent ? Est-il assuré ?',
      tags: ['sécurité', 'garde', 'fdic', 'assuré', 'banque', 'confidentialité'],
      a: (
        <div className={box}>
          <p>Non. MutualPool ne garde jamais l&apos;argent du groupe : il va directement de l&apos;appli ou de la banque d&apos;un membre à celle d&apos;un autre, il n&apos;y a donc aucun solde MutualPool à assurer. MutualPool est une plateforme technologique, pas une banque.</p>
          <p>Chaque membre vérifie son identité avec Stripe, vos comptes de réception ne sont visibles que par votre groupe pendant votre semaine, et votre carte ou compte pour les frais est conservé par Stripe (MutualPool ne voit jamais le numéro complet).</p>
        </div>
      ),
    },
  },
];

export function directPayFaqItems(lang: SupportedLanguage): LocalizedFaqItem[] {
  return ENTRIES.map(e => {
    const x = e[lang] || e.en;
    return { id: e.id, category: e.category, question: x.q, answer: x.a, tags: x.tags };
  });
}
