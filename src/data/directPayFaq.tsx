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
const p3 = `${Math.round(FEES.hostRewardRate * 100)}%`;
const p7 = `${Math.round((FEES.payoutFeeRate - FEES.hostRewardRate) * 100)}%`;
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
      tags: ['fees', 'cost', 'charge', '5%', '10%', 'safety net', 'platform fee', 'card', 'bank', 'stripe', 'billing'],
      a: (
        <div className={box}>
          <p>Two fees, billed through Stripe to the card or bank you add for fees in <strong>How you pay and get paid</strong>, on MutualPool&apos;s Friday fee bill:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li><strong>{p5} safety-net fee</strong> on each payment you make, billed on the Friday right after that week&apos;s Thursday deadline, so you&apos;re only billed for a week you were covered, never in advance. It&apos;s billed every week you make a payment, before and after your payout week alike. If you miss a payment, you still owe that week&apos;s {p5}. It funds the safety net that pays the recipient when a member misses a payment. Nothing is charged to create or join a pod. It&apos;s non-refundable.</li>
            <li><strong>{p10} platform fee</strong> on the payments you confirm in your payout week, billed the Friday after.</li>
          </ul>
          <p>Example: 6 members, $10 a week, and you&apos;re paid in week 3. Every week you make a $10 payment (weeks 1, 2, 4, 5 and 6), you&apos;re billed a $0.50 safety-net fee the following Friday: five payments, $2.50 in total. In week 3 you pick up $50, and the Friday after your payout week you&apos;re billed the $5 platform fee. Every member pays $2.50 in safety-net fees in total, whatever their turn.</p>
          <p>Card amounts under $10 may be combined for up to 4 weeks. No membership fee, no interest.</p>
        </div>
      ),
    },
    es: {
      q: '¿Cuáles son las tarifas de MutualPool y cómo se cobran?',
      tags: ['tarifas', 'costo', 'cobro', '5%', '10%', 'red de seguridad', 'tarifa de plataforma', 'tarjeta', 'banco', 'stripe'],
      a: (
        <div className={box}>
          <p>Dos tarifas, cobradas por Stripe a la tarjeta o banco que añades para las tarifas en <strong>Cómo pagas y cobras</strong>, en la factura de tarifas de MutualPool de los viernes:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li><strong>Tarifa de red de seguridad del {p5}</strong> sobre cada pago que haces, cobrada el viernes justo después del plazo del jueves de esa semana, así que solo se te cobra por una semana en la que estuviste cubierto, nunca por adelantado. Se cobra cada semana en que haces un pago, antes y después de tu semana de cobro por igual. Si no haces un pago, igual debes el {p5} de esa semana. Financia la red de seguridad que le paga a quien recibe cuando un miembro no paga. No se cobra nada por crear un grupo o unirte a uno. No es reembolsable.</li>
            <li><strong>Tarifa de plataforma del {p10}</strong> sobre los pagos que confirmas en tu semana de cobro, cobrada el viernes siguiente.</li>
          </ul>
          <p>Ejemplo: 6 miembros, $10 a la semana, y cobras en la semana 3. Cada semana en que haces un pago de $10 (semanas 1, 2, 4, 5 y 6), se te cobra $0.50 de tarifa de red de seguridad el viernes siguiente: cinco pagos, $2.50 en total. En la semana 3 recibes $50, y el viernes después de tu semana de cobro se te cobra la tarifa de plataforma de $5. Cada miembro paga $2.50 en total de tarifa de red de seguridad, sin importar su turno.</p>
          <p>Los montos con tarjeta menores de $10 pueden juntarse hasta por 4 semanas. Sin membresía ni intereses.</p>
        </div>
      ),
    },
    fr: {
      q: 'Quels sont les frais de MutualPool et comment sont-ils facturés ?',
      tags: ['frais', 'coût', 'facturation', '5%', '10%', 'filet de sécurité', 'frais de plateforme', 'carte', 'banque', 'stripe'],
      a: (
        <div className={box}>
          <p>Deux frais, facturés via Stripe sur la carte ou le compte que vous ajoutez pour les frais dans <strong>Comment payer et être payé</strong>, sur la facture de frais MutualPool du vendredi :</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li><strong>Frais de filet de sécurité de {p5}</strong> sur chaque paiement que vous faites, facturés le vendredi juste après l&apos;échéance du jeudi de cette semaine-là : vous n&apos;êtes facturé que pour une semaine où vous étiez couvert, jamais à l&apos;avance. Ils sont facturés chaque semaine où vous faites un paiement, avant comme après votre semaine de versement. Si vous manquez un paiement, vous devez quand même les {p5} de cette semaine-là. Ils financent le filet de sécurité qui paie la personne qui reçoit quand un membre ne paie pas. Rien n&apos;est facturé pour créer ou rejoindre un groupe. Ils ne sont pas remboursables.</li>
            <li><strong>Frais de plateforme de {p10}</strong> sur les paiements que vous confirmez pendant votre semaine de versement, facturés le vendredi suivant.</li>
          </ul>
          <p>Exemple : 6 membres, 10 $ par semaine, et vous êtes payé la semaine 3. Chaque semaine où vous faites un paiement de 10 $ (semaines 1, 2, 4, 5 et 6), 0,50 $ de frais de filet de sécurité vous sont facturés le vendredi suivant : cinq paiements, 2,50 $ au total. La semaine 3, vous recevez 50 $, et le vendredi après votre semaine de versement, les 5 $ de frais de plateforme vous sont facturés. Chaque membre paie 2,50 $ de frais de filet de sécurité au total, quel que soit son tour.</p>
          <p>Avec une carte, les montants de moins de 10 $ peuvent être regroupés sur 4 semaines maximum. Pas d&apos;abonnement ni d&apos;intérêts.</p>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_host_reward',
    category: 'CREATOR_REWARDS',
    en: {
      q: 'Do pod creators earn anything?',
      tags: ['host reward', 'creator', 'earn', 'reward', '3%', 'last turn', 'last payout', 'monthly', 'tax', '1099'],
      a: (
        <div className={box}>
          <p>Yes. The creator always takes the last payout week and earns a <strong>Host Reward</strong>: <strong>{p3}</strong> of the payments each other recipient confirms in their payout week. It comes out of that recipient&apos;s {p10} platform fee (the recipient still pays {p10}, and MutualPool keeps {p7}), so members pay nothing extra.</p>
          <p>Example: 10 members at $100 a week. Each payout week the recipient receives $900 and pays a $90 platform fee: $27 goes to the creator and $63 to MutualPool. Over the pod the creator earns 9 × $27 = <strong>$243</strong> (nothing on their own payout week).</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li>A reward is earned only once that platform fee is collected. If the fee charge fails or is later returned, there&apos;s no reward for it (or it&apos;s taken back from your next reward payment).</li>
            <li>No reward on payments the safety net covered, while your account is restricted (for example after a missed payment), or after you leave or are removed from the pod.</li>
            <li>Rewards are paid monthly (early each month for the month before, and when the pod ends) by Stripe to your Stripe payout account. You&apos;re asked to set it up when your first reward is due and reminded every 3 days; there&apos;s no deadline, and it&apos;s paid automatically once the account is ready. See your rewards in <strong>How you pay and get paid</strong>.</li>
          </ul>
          <div className={note}>Rewards are taxable income. MutualPool may ask for your tax information and send you a tax form (1099) when required. Pods MutualPool hosts itself (Join a Pod) have no Host Reward.</div>
        </div>
      ),
    },
    es: {
      q: '¿Los creadores de grupos ganan algo?',
      tags: ['recompensa de anfitrión', 'creador', 'ganar', 'recompensa', '3%', 'último turno', 'mensual', 'impuestos', '1099'],
      a: (
        <div className={box}>
          <p>Sí. El creador siempre toma la última semana de cobro y gana una <strong>Recompensa de Anfitrión</strong>: el <strong>{p3}</strong> de los pagos que cada uno de los demás confirma en su semana de cobro. Sale de la tarifa de plataforma del {p10} de quien recibe (quien recibe sigue pagando el {p10} y MutualPool se queda con el {p7}), así que los miembros no pagan nada extra.</p>
          <p>Ejemplo: 10 miembros a $100 por semana. Cada semana de cobro, quien recibe junta $900 y paga $90 de tarifa de plataforma: $27 van al creador y $63 a MutualPool. En todo el grupo el creador gana 9 × $27 = <strong>$243</strong> (nada en su propia semana de cobro).</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li>La recompensa se gana solo cuando se cobra esa tarifa de plataforma. Si el cobro falla o se devuelve después, no hay recompensa por esa tarifa (o se descuenta de tu siguiente pago de recompensas).</li>
            <li>No hay recompensa por pagos que cubrió la red de seguridad, mientras tu cuenta esté restringida (por ejemplo, tras un pago no realizado), ni después de que salgas del grupo o te retiren.</li>
            <li>Las recompensas se pagan cada mes (a principios de mes por el mes anterior, y cuando termina el grupo) por Stripe a tu cuenta de cobro en Stripe. Se te pide crearla cuando se te debe tu primera recompensa y se te recuerda cada 3 días; no hay plazo y se paga automáticamente cuando la cuenta está lista. Ve tus recompensas en <strong>Cómo pagas y cobras</strong>.</li>
          </ul>
          <div className={note}>Las recompensas son ingresos sujetos a impuestos. MutualPool puede pedirte tus datos fiscales y enviarte un formulario de impuestos (1099) cuando sea necesario. Los grupos que organiza MutualPool (Unirme a un grupo) no tienen Recompensa de Anfitrión.</div>
        </div>
      ),
    },
    fr: {
      q: 'Les créateurs de groupe gagnent-ils quelque chose ?',
      tags: ['récompense d’hôte', 'créateur', 'gagner', 'récompense', '3%', 'dernier tour', 'mensuel', 'impôts', '1099'],
      a: (
        <div className={box}>
          <p>Oui. Le créateur prend toujours la dernière semaine de versement et gagne une <strong>Récompense d&apos;Hôte</strong> : <strong>{p3}</strong> des paiements que chaque autre bénéficiaire confirme pendant sa semaine de versement. Elle est prise sur les frais de plateforme de {p10} de ce bénéficiaire (il paie toujours {p10}, et MutualPool garde {p7}) : les membres ne paient rien de plus.</p>
          <p>Exemple : 10 membres à 100 $ par semaine. À chaque semaine de versement, le bénéficiaire reçoit 900 $ et paie 90 $ de frais de plateforme : 27 $ vont au créateur et 63 $ à MutualPool. Sur tout le groupe, le créateur gagne 9 × 27 $ = <strong>243 $</strong> (rien sur sa propre semaine de versement).</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li>Une récompense n&apos;est gagnée qu&apos;une fois ces frais de plateforme encaissés. Si le prélèvement échoue ou est retourné plus tard, il n&apos;y a pas de récompense pour ces frais (ou elle est reprise sur votre prochain versement de récompenses).</li>
            <li>Pas de récompense sur les paiements couverts par le filet de sécurité, tant que votre compte est restreint (par exemple après un paiement manqué), ni après avoir quitté le groupe ou en avoir été retiré.</li>
            <li>Les récompenses sont versées chaque mois (en début de mois pour le mois précédent, et à la fin du groupe) par Stripe sur votre compte de versement Stripe. On vous demande de le créer quand votre première récompense est due, avec un rappel tous les 3 jours ; il n&apos;y a pas de délai, et le versement se fait automatiquement dès que le compte est prêt. Vos récompenses apparaissent dans <strong>Comment payer et être payé</strong>.</li>
          </ul>
          <div className={note}>Les récompenses sont des revenus imposables. MutualPool peut vous demander vos informations fiscales et vous envoyer un formulaire fiscal (1099) si nécessaire. Les groupes organisés par MutualPool (Rejoindre un groupe) n&apos;ont pas de Récompense d&apos;Hôte.</div>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_missed',
    category: 'AI_CUSTODIAN_ESCROW',
    en: {
      q: "What happens if someone doesn't pay?",
      tags: ['missed', 'late', 'default', 'removed', 'restricted', 'grace', 'not paid', 'hardship', 'safety net', 'shortfall'],
      a: (
        <div className={box}>
          <p>If a payment isn&apos;t marked paid by the end of Thursday, it&apos;s <strong>late</strong> and the whole pod is told. If it&apos;s still unpaid <strong>48 hours</strong> later, it&apos;s <strong>missed</strong> and that member is removed from the pod.</p>
          <div className={note}><strong>The safety net pays the recipient.</strong> MutualPool automatically pays the recipient the missed amount (less the {p10} platform fee). The first time, the recipient is asked to set up a Stripe payout account to receive it. If the member who missed had already been paid, the safety net also covers the payments they would have made to later recipients.</div>
          <p>The member who missed owes it all to MutualPool, not to the recipient, and their account stays restricted until they repay. If they hadn&apos;t been paid yet, their seat may be filled by a new member (see the next question). Hardship advances are paused; you can still ask a member to swap payout weeks.</p>
        </div>
      ),
    },
    es: {
      q: '¿Qué pasa si alguien no paga?',
      tags: ['no pago', 'tarde', 'atraso', 'retirado', 'restringido', 'gracia', 'dificultad', 'red de seguridad'],
      a: (
        <div className={box}>
          <p>Si un pago no se marca como pagado al final del jueves, está <strong>atrasado</strong> y todo el grupo se entera. Si sigue sin pagarse <strong>48 horas</strong> después, es un <strong>pago no realizado</strong> y ese miembro sale del grupo.</p>
          <div className={note}><strong>La red de seguridad le paga a quien recibe.</strong> MutualPool le paga automáticamente el monto que faltó (menos la tarifa de plataforma del {p10}). La primera vez, se le pide crear una cuenta de cobro en Stripe para recibirlo. Si el miembro que no pagó ya había cobrado, la red de seguridad también cubre los pagos que debía hacer a quienes reciben después.</div>
          <p>El miembro que no pagó le debe todo a MutualPool, no a quien recibe, y su cuenta queda restringida hasta que lo pague. Si aún no había cobrado, su lugar puede ocuparlo un nuevo miembro (mira la siguiente pregunta). Los adelantos por dificultad están pausados; aún puedes pedir intercambiar semanas de cobro.</p>
        </div>
      ),
    },
    fr: {
      q: "Que se passe-t-il si quelqu'un ne paie pas ?",
      tags: ['impayé', 'retard', 'défaut', 'exclu', 'restreint', 'délai', 'difficulté', 'filet de sécurité'],
      a: (
        <div className={box}>
          <p>Si un paiement n&apos;est pas marqué payé jeudi soir, il est <strong>en retard</strong> et tout le groupe est prévenu. S&apos;il reste impayé <strong>48 heures</strong> plus tard, il est <strong>manqué</strong> et le membre est retiré du groupe.</p>
          <div className={note}><strong>Le filet de sécurité paie la personne qui reçoit.</strong> MutualPool lui verse automatiquement le montant manquant (moins les frais de plateforme de {p10}). La première fois, elle doit créer un compte de versement Stripe pour le recevoir. Si le membre défaillant avait déjà été payé, le filet de sécurité couvre aussi les paiements qu&apos;il devait aux bénéficiaires suivants.</div>
          <p>Le membre défaillant doit le tout à MutualPool, pas à la personne qui reçoit, et son compte reste restreint jusqu&apos;au remboursement. S&apos;il n&apos;avait pas encore été payé, sa place peut être reprise par un nouveau membre (voir la question suivante). Les avances pour difficulté sont suspendues ; vous pouvez toujours demander un échange de semaine.</p>
        </div>
      ),
    },
  },
  {
    id: 'faq_dp_seat',
    category: 'AI_CUSTODIAN_ESCROW',
    en: {
      q: "What happens to a removed member's seat?",
      tags: ['seat', 'replacement', 'removed', 'open seat', 'vacancy', 'new member', 'catch-up', 'payout week', 'near the end', 'missed'],
      a: (
        <div className={box}>
          <p>If a member is removed for a missed payment <strong>before they were paid out</strong>, and at least 2 weeks are left after the current one, their seat can be filled. The creator is told first and decides to:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li>invite a replacement,</li>
            <li>list the pod publicly, so any verified MutualPool member can take the seat, or</li>
            <li>continue with one member fewer.</li>
          </ul>
          <p>If the creator doesn&apos;t decide within 48 hours, the seat is listed publicly automatically. If the creator is no longer in the pod, any member can decide.</p>
          <div className={note}>The new member gets the <strong>payout week just before the creator&apos;s</strong>, and the creator&apos;s payout week moves back one week, so the creator is still paid last. If the creator is no longer in the pod, the new member gets the last payout week. The new member signs the Pod Agreement. They make a <strong>catch-up payment</strong> to each recipient who was short a payment since the removal (due at least 72 hours after joining), then pay every week like everyone else.</div>
          <p>A member removed after their payout leaves no seat: the safety net covers their remaining weeks.</p>
        </div>
      ),
    },
    es: {
      q: '¿Qué pasa con el lugar de un miembro que sale del grupo?',
      tags: ['lugar', 'reemplazo', 'retirado', 'lugar libre', 'nuevo miembro', 'pago de recuperación', 'semana de cobro', 'no pago'],
      a: (
        <div className={box}>
          <p>Si un miembro sale del grupo por un pago no realizado <strong>antes de haber cobrado</strong>, y quedan al menos 2 semanas después de la actual, su lugar se puede ocupar. Primero se le avisa al creador, que decide:</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li>invitar a un reemplazo,</li>
            <li>publicar el grupo, para que cualquier miembro verificado de MutualPool pueda tomar el lugar, o</li>
            <li>seguir con un miembro menos.</li>
          </ul>
          <p>Si el creador no decide en 48 horas, el lugar se publica automáticamente. Si el creador ya no está en el grupo, cualquier miembro puede decidir.</p>
          <div className={note}>El nuevo miembro toma la <strong>semana de cobro justo antes de la del creador</strong>, y la semana del creador se corre una semana, así que el creador sigue cobrando al final. Si el creador ya no está en el grupo, el nuevo miembro toma la última semana de cobro. El nuevo miembro firma el Acuerdo del Grupo. Hace un <strong>pago de recuperación</strong> a cada persona que recibió un pago de menos desde la salida (con plazo de al menos 72 horas después de unirse) y luego paga cada semana como todos.</div>
          <p>Un miembro que sale después de cobrar no deja lugar libre: la red de seguridad cubre sus semanas restantes.</p>
        </div>
      ),
    },
    fr: {
      q: "Que devient la place d'un membre retiré du groupe ?",
      tags: ['place', 'remplaçant', 'retiré', 'place libre', 'nouveau membre', 'rattrapage', 'semaine de versement', 'impayé'],
      a: (
        <div className={box}>
          <p>Si un membre est retiré pour un paiement manqué <strong>avant d&apos;avoir été payé</strong>, et qu&apos;il reste au moins 2 semaines après la semaine en cours, sa place peut être reprise. Le créateur est prévenu en premier et choisit de :</p>
          <ul className="list-disc list-inside space-y-1 text-[11px] pl-1">
            <li>inviter un remplaçant,</li>
            <li>publier le groupe, pour que tout membre MutualPool vérifié puisse prendre la place, ou</li>
            <li>continuer avec un membre de moins.</li>
          </ul>
          <p>Si le créateur ne décide pas sous 48 heures, la place est publiée automatiquement. Si le créateur n&apos;est plus dans le groupe, n&apos;importe quel membre peut décider.</p>
          <div className={note}>Le nouveau membre prend la <strong>semaine de versement juste avant celle du créateur</strong>, et celle du créateur recule d&apos;une semaine : le créateur reste payé en dernier. Si le créateur n&apos;est plus dans le groupe, le nouveau membre prend la dernière semaine de versement. Le nouveau membre signe l&apos;Accord du groupe. Il fait un <strong>paiement de rattrapage</strong> à chaque personne qui a reçu un paiement de moins depuis le retrait (dû au moins 72 heures après son arrivée), puis paie chaque semaine comme tout le monde.</div>
          <p>Un membre retiré après son versement ne laisse pas de place : le filet de sécurité couvre ses semaines restantes.</p>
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
