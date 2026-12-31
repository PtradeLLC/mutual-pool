import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Mic, MicOff, Volume2, VolumeX, Sparkles, X, ChevronDown, 
  Send, RefreshCw, Compass, ArrowRight, Play, Square,
  Sliders
} from 'lucide-react';
import { 
  getAnalyser, 
  base64PcmToAudioBuffer, 
  playVoiceBuffer, 
  speakWithBrowserSpeech, 
  stopCurrentAudio 
} from '../utils/audioPlayer';
import { User } from '../types';
import { useTranslation } from '../i18n';
import { useToast } from '../context/ToastContext';
import { TREASURY_PROGRAM_ENABLED, stripTreasuryClaims } from '../lib/treasuryClaims';
import { isCreatorPoolsQuestion, creatorPoolsAnswer } from '../lib/creatorPoolsKnowledge';
import { isPartnerPoolsQuestion, partnerPoolsAnswer } from '../lib/partnerPoolsKnowledge';
import { isDirectPayQuestion, directPayAnswer } from '../lib/directPayKnowledge';
import { isCampaignQuestion, campaignAnswer } from '../lib/campaignKnowledge';

export interface VoiceAgentProps {
  currentUser: User | null;
  activeTab: string;
  onNavigateTab: (tab: 'my-pods' | 'explore-pods' | 'perks' | 'campaigns' | 'audit-log' | 'admin-ops') => void;
  onOpenCreatePod: () => void;
  onOpenKyc: () => void;
  onOpenBank: () => void;
  onOpenHardship: () => void;
  onOpenAbout: () => void;
  onOpenHowItWorks: () => void;
  onOpenContact: () => void;
  onOpenAdvertiser: () => void;
  onOpenFaq?: (category?: string) => void;
  onOpenCreators?: () => void;
  onOpenPartners?: () => void;
  onOpenCreatorDashboard?: () => void;
  // Direct Pay is on: members pay each other (src/lib/directPayKnowledge.ts).
  directPay?: boolean;
}

interface Message {
  id: string;
  sender: 'user' | 'agent';
  spokenText: string;
  displayText: string;
  timestamp: string;
  suggestedActions?: Array<{
    label: string;
    action: 'NAVIGATE_TAB' | 'OPEN_MODAL' | 'SPEAK_EXPLANATION' | 'OPEN_ADVERTISER';
    tab?: string;
    modal?: string;
    prompt?: string;
  }>;
  navigationAction?: {
    type: string;
    target?: string;
  } | null;
}

// OpenAI voices; ids must match LAINIE_VOICES in src/server/openaiVoice.ts.
const VOICE_OPTIONS = [
  { id: 'marin', name: 'Marin', description: 'Warm & friendly' },
  { id: 'coral', name: 'Coral', description: 'Upbeat & bright' },
  { id: 'sage', name: 'Sage', description: 'Calm & reassuring' },
];

// Helper to remove markdown syntax marks (###, **, *, __, _) and format as cleanplaintext
const cleanVoiceAgentText = (rawText: string): string => {
  if (!TREASURY_PROGRAM_ENABLED) rawText = stripTreasuryClaims(rawText || '');
  if (!rawText) return '';
  return rawText
    .replace(/^#{1,6}\s*/gm, '') // Strip ### and ## headers
    .replace(/\*\*([^*]+)\*\*/g, '$1') // Strip **bold**
    .replace(/__([^_]+)__/g, '$1') // Strip __bold__
    .replace(/\*([^*]+)\*/g, '$1') // Strip *italic*
    .replace(/_([^_]+)_/g, '$1') // Strip _italic_
    .replace(/^-\s+/gm, '• ') // Clean bullet points
    .replace(/`([^`]+)`/g, '$1') // Strip code ticks
    .trim();
};

export const VoiceAgent: React.FC<VoiceAgentProps> = ({
  currentUser,
  activeTab,
  onNavigateTab,
  onOpenCreatePod,
  onOpenKyc,
  onOpenBank,
  onOpenHardship,
  onOpenAbout,
  onOpenHowItWorks,
  onOpenContact,
  onOpenAdvertiser,
  onOpenFaq,
  onOpenCreators,
  onOpenPartners,
  onOpenCreatorDashboard,
  directPay = false,
}) => {
  const { t, language } = useTranslation();
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [inputText, setInputText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState('marin');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [showSettings, setShowSettings] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome_1',
      sender: 'agent',
      spokenText: t('voiceAgent.welcomeSpoken'),
      displayText: t('voiceAgent.welcomeDisplay'),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedActions: [
        { label: t('voiceAgent.q1Label'), action: 'SPEAK_EXPLANATION', prompt: t('voiceAgent.q1Query') },
        { label: t('voiceAgent.q7Label') || '3% Host Rewards', action: 'SPEAK_EXPLANATION', prompt: t('voiceAgent.q7Query') || 'How does the 3% Creator Host Stewardship Reward work?' },
        { label: t('voiceAgent.browseFaq') || 'Browse Full FAQ', action: 'OPEN_MODAL', modal: 'FAQ' },
      ],
    },
  ]);

  // Update initial welcome message when language changes ifno interaction hasoccurred.
  useEffect(() => {
    setMessages(prev => {
      if (prev.length === 1 && prev[0].id === 'welcome_1') {
        return [
          {
            id: 'welcome_1',
            sender: 'agent',
            spokenText: t('voiceAgent.welcomeSpoken'),
            displayText: t('voiceAgent.welcomeDisplay'),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            suggestedActions: [
              { label: t('voiceAgent.q1Label'), action: 'SPEAK_EXPLANATION', prompt: t('voiceAgent.q1Query') },
              { label: t('voiceAgent.q7Label') || '3% Host Rewards', action: 'SPEAK_EXPLANATION', prompt: t('voiceAgent.q7Query') || 'How does the 3% Creator Host Stewardship Reward work?' },
              { label: t('voiceAgent.browseFaq') || 'Browse Full FAQ', action: 'OPEN_MODAL', modal: 'FAQ' },
            ],
          },
        ];
      }
      return prev;
    });
  }, [language, t]);

  const guidedQuestions = [
    { label: t('voiceAgent.q1Label'), query: t('voiceAgent.q1Query') },
    { label: t('voiceAgent.q7Label'), query: t('voiceAgent.q7Query') },
    { label: t('voiceAgent.q8Label'), query: t('voiceAgent.q8Query') },
    { label: t('voiceAgent.q9Label'), query: t('voiceAgent.q9Query') },
    { label: t('voiceAgent.q10Label'), query: t('voiceAgent.q10Query') },
    { label: t('voiceAgent.q11Label'), query: t('voiceAgent.q11Query') },
    { label: t('voiceAgent.q6Label'), query: t('voiceAgent.q6Query') },
    { label: t('voiceAgent.q2Label'), query: t('voiceAgent.q2Query') },
    { label: t('voiceAgent.q3Label'), query: t('voiceAgent.q3Query') },
    { label: t('voiceAgent.q4Label'), query: t('voiceAgent.q4Query') },
    { label: t('voiceAgent.q5Label'), query: t('voiceAgent.q5Query') },
  ];

  const recognitionRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll messages
  useEffect(() => {
    if (isOpen && !isMinimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isMinimized]);

  // Global event listener to open Voice Agent from other components (like FAQ modal)
  useEffect(() => {
    const handleOpenVoice = (e: any) => {
      setIsOpen(true);
      setIsMinimized(false);
      if (e?.detail?.prompt) {
        handleSendQuery(e.detail.prompt);
      }
    };
    window.addEventListener('open-voice-agent', handleOpenVoice);
    return () => window.removeEventListener('open-voice-agent', handleOpenVoice);
  }, []);

  // Audio Visualizer Loop
  const renderVisualizer = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    let analyser: AnalyserNode | null = null;
    try {
      analyser = getAnalyser();
    } catch {}

    const bufferLength = analyser ? analyser.frequencyBinCount : 32;
    const dataArray = new Uint8Array(bufferLength);
    if (analyser && (isSpeaking || isListening)) {
      analyser.getByteFrequencyData(dataArray);
    }

    const barCount = 24;
    const barWidth = (width / barCount) - 3;
    const centerY = height / 2;

    for (let i = 0; i < barCount; i++) {
      let value = 0;
      if (isSpeaking) {
        // Frequency data or synthetic gentle wave
        const freqVal = dataArray[i % bufferLength] || 0;
        value = Math.max(12, (freqVal / 255) * (height * 0.85));
      } else if (isListening) {
        // Listening pulse
        const time = Date.now() / 200;
        const wave = Math.sin(time + i * 0.4);
        value = 8 + Math.abs(wave) * 22;
      } else if (isThinking) {
        // Thinking shimmer
        const time = Date.now() / 150;
        const wave = Math.sin(time + i * 0.3);
        value = 6 + Math.abs(wave) * 14;
      } else {
        // Idle gentle breathing
        const time = Date.now() / 600;
        value = 4 + Math.sin(time + i * 0.2) * 3;
      }

      const x = i * (barWidth + 3) + 2;
      const barHeight = Math.max(4, value);
      const y = centerY - barHeight / 2;

      // Color gradients based on state
      let fillStyle = '#94A3B8';
      if (isSpeaking) {
        fillStyle = '#005FB8'; // Brand primary blue
      } else if (isListening) {
        fillStyle = '#10B981'; // Emerald recording
      } else if (isThinking) {
        fillStyle = '#8B5CF6'; // Purple thinking
      }

      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 3);
      ctx.fill();
    }

    animationFrameRef.current = requestAnimationFrame(renderVisualizer);
  }, [isSpeaking, isListening, isThinking]);

  useEffect(() => {
    if (isOpen) {
      renderVisualizer();
    } else {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    }
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isOpen, renderVisualizer]);

  // Execute in-app navigation requested by AI
  const executeNavigation = useCallback((action: { type: string; target?: string }) => {
    if (!action) return;
    if (action.type === 'NAVIGATE_TAB' && action.target) {
      onNavigateTab(action.target as any);
    } else if (action.type === 'OPEN_MODAL' && action.target) {
      if (action.target === 'CREATE_POD') onOpenCreatePod();
      else if (action.target === 'KYC') onOpenKyc();
      else if (action.target === 'BANK') onOpenBank();
      else if (action.target === 'HARDSHIP') onOpenHardship();
      else if (action.target === 'ABOUT') onOpenAbout();
      else if (action.target === 'HOW_IT_WORKS') onOpenHowItWorks();
      else if (action.target === 'CONTACT') onOpenContact();
      else if (action.target === 'FAQ') onOpenFaq?.();
      else if (action.target === 'CREATORS') onOpenCreators?.();
      else if (action.target === 'PARTNERS') onOpenPartners?.();
      else if (action.target === 'CREATOR_DASHBOARD') onOpenCreatorDashboard?.();
    } else if (action.type === 'OPEN_ADVERTISER') {
      onOpenAdvertiser();
    }
  }, [onNavigateTab, onOpenCreatePod, onOpenKyc, onOpenBank, onOpenHardship, onOpenAbout, onOpenHowItWorks, onOpenContact, onOpenAdvertiser, onOpenFaq, onOpenCreators, onOpenPartners, onOpenCreatorDashboard]);

  // Natural TTS audio playback
  const playResponseAudio = useCallback(async (spokenText: string) => {
    if (!TREASURY_PROGRAM_ENABLED) spokenText = stripTreasuryClaims(spokenText || '');
    if (!autoSpeak || !spokenText) return;
    setIsSpeaking(true);

    try {
      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: spokenText,
          voiceName: selectedVoice,
          language,
        }),
      });

      const data = await res.json().catch(() => null);

      if (data && data.audioBase64) {
        const audioBuffer = base64PcmToAudioBuffer(data.audioBase64, data.sampleRate || 24000);
        playVoiceBuffer(audioBuffer, () => {
          setIsSpeaking(false);
        });
      } else {
        // Fallback to Web Speech Synthesis
        speakWithBrowserSpeech(spokenText, language, () => {
          setIsSpeaking(false);
        });
      }
    } catch {
      speakWithBrowserSpeech(spokenText, language, () => {
        setIsSpeaking(false);
      });
    }
  }, [autoSpeak, selectedVoice, language]);

  // Send query to Voice Guide backend
  const handleSendQuery = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;

    // Stop ongoing audio
    stopCurrentAudio();
    setIsSpeaking(false);
    if (isListening) {
      stopListening();
    }

    const userMsg: Message = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      spokenText: trimmed,
      displayText: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsThinking(true);

    let data: any = null;

    try {
      const res = await fetch('/api/ai/voice-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          currentContext: {
            activeTab,
            isUserLoggedIn: !!currentUser,
            userName: currentUser?.displayName || 'Member',
            platform: currentUser?.platform || 'DoorDash',
            treasuryBalance: currentUser?.treasury?.balanceUsd ?? 0,
            activePodsCount: currentUser?.completedPodsCount ?? 0,
            language,
          },
        }),
      });

      if (res.ok) {
        data = await res.json().catch(() => null);
      }
    } catch (fetchErr) {
      console.warn('Network fetch to /api/ai/voice-guide failed, using intelligent client fallback:', fetchErr);
    }

    // If backend did not return valid data, resolve using client-side knowledge
    if (!data || (!data.spokenText && !data.displayText)) {
      const q = trimmed.toLowerCase();
      const isEs = language === 'es';
      const isFr = language === 'fr';
      const userName = currentUser?.displayName || 'Member';

      if (isCreatorPoolsQuestion(q)) {
        data = creatorPoolsAnswer(language, directPay); // off while Direct Pay is on: coming soon
      } else if (isPartnerPoolsQuestion(q)) {
        // Only reached when the server can't be; the server knows if the switch is off.
        data = partnerPoolsAnswer(language, true);
      } else if (directPay && isDirectPayQuestion(q)) {
        data = directPayAnswer(q, language);
      } else if (isCampaignQuestion(q)) {
        data = campaignAnswer(q, language);
      } else if (
        q.includes('rosca') || q.includes('tanda') || q.includes('susu') || q.includes('pardna') || 
        q.includes('arisan') || q.includes('chit fund') || q.includes('mutualpool') || 
        q.includes('what is') || q.includes('how does a pod work') || q.includes('how do pods work') ||
        q.includes('how it work') || q.includes('savings pod') || q.includes('qué es') || 
        q.includes('cómo funciona') || q.includes('grupo de ahorro') || q.includes("qu'est-ce") || 
        q.includes('comment fonctionne') || q.includes("groupe d'épargne") || q.includes('tontine')
      ) {
        data = isEs ? {
          spokenText: "MutualPool es una Asociación de Ahorro y Crédito Rotativo (ROSCA) entre pares modernizada—conocida mundialmente como tanda o susu. Los miembros aportan un depósito semanal fijo y cada semana uno recibe el pozo acumulado sin intereses ni deudas.",
          displayText: "🔄 ¿Qué es MutualPool y Cómo Funciona un Grupo de Ahorro (ROSCA)?\n\n• ROSCA Modernizada (Tandas / Susu / Pardna): Modelo cultural de ahorro colaborativo para repartidores y trabajadores independientes.\n• Cómo Funciona: Los miembros aportan un depósito semanal fijo (ej. $20.00/semana). Cada semana, un miembro por rotación recibe el fondo acumulado (ej. $400.00 bruto / $360.00 neto en un grupo de 20).\n• 0% Interés y Sin Deudas: Sin intereses abusivos, sin préstamos bancarios y sin verificación de crédito.\n• Seguridad FDIC y Custodia IA: Cuentas aseguradas con supervisión automática de Lainie AI.",
          suggestedActions: [
            { label: "¿Es MutualPool un préstamo?", action: "SPEAK_EXPLANATION", prompt: "¿Es MutualPool un préstamo o tarjeta de crédito?" },
            { label: "¿Cómo funciona la rotación?", action: "SPEAK_EXPLANATION", prompt: "¿Cómo funciona la rotación fija?" },
            { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        } : isFr ? {
          spokenText: "MutualPool est une Association d'Épargne et de Crédit Rotatif (ROSCA ou Tontine) modernisée. Les membres versent une cotisation hebdomadaire fixe et chaque semaine un membre reçoit le pot collectif sans aucun intérêt ni dette.",
          displayText: "🔄 Qu'est-ce que MutualPool & Comment Fonctionnent les Groupes (ROSCAs / Tontines) ?\n\n• ROSCA / Tontine Modernisée : Modèle d'épargne collective éprouvé, conçu pour les livreurs et travailleurs indépendants.\n• Fonctionnement : Chaque membre verse une cotisation hebdomadaire fixe (ex. 20 $/semaine). Chaque semaine, un membre reçoit le pot collectif (ex. 400 $ brut / 360 $ net pour 20 membres).\n• 0% Intérêt & Aucune Dette : Pas de prêt bancaire, aucun taux d'usure ni contrôle de crédit.\n• Comptes Protégés FDIC & Gardienne IA : Sécurité bancaire maximale supervisée par Lainie AI.",
          suggestedActions: [
            { label: "Est-ce un prêt bancaire ?", action: "SPEAK_EXPLANATION", prompt: "MutualPool est-il un prêt bancaire ou une dette ?" },
            { label: "Rotation fixe", action: "SPEAK_EXPLANATION", prompt: "Comment fonctionne la rotation fixe ?" },
            { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        } : {
          spokenText: "MutualPool is a modernized peer-to-peer Rotating Savings and Credit Association, or ROSCA—known globally as a tanda, susu, or pardna. Members make a fixed weekly deposit, and each week one member receives the full collective lump-sum pot with zero interest and no debt.",
          displayText: "🔄 What is MutualPool & How Rotating Savings Pods (ROSCAs) Work\n\n• Modernized ROSCA (Tanda / Susu / Pardna): A time-tested collaborative savings model built specifically for 1099 couriers and gig workers.\n• How It Works: Members make a fixed weekly deposit (e.g., $20.00/week). Each week, one member in the scheduled rotation receives the collective lump-sum pot (e.g., $400 gross / $360 net for a 20-member pod).\n• 0% Interest & Zero Debt: No bank loan debt, no predatory compounding fees, and no credit checks.\n• FDIC Pass-Through & AI Custodianship: Safe holding accounts with Lainie AI automated escrow protections.",
          suggestedActions: [
            { label: "Is MutualPool a loan?", action: "SPEAK_EXPLANATION", prompt: "Is MutualPool a loan, credit card, or debt?" },
            { label: "How rotation works", action: "SPEAK_EXPLANATION", prompt: "How does fixed rotation work?" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      } else if (q.includes('loan') || q.includes('credit') || q.includes('interest') || q.includes('debt') || q.includes('préstamo') || q.includes('interés') || q.includes('crédito') || q.includes('deuda') || q.includes('prêt') || q.includes('crédit') || q.includes('dette') || q.includes('intérêt')) {
        data = isEs ? {
          spokenText: "MutualPool no es un préstamo bancario ni una tarjeta de crédito. Tiene 0% de interés, no genera deudas y no requiere historial de crédito.",
          displayText: "🚫 Cero Intereses, No es un Préstamo Bancario\n\n• 0% Interés y Sin Deudas: Ahorras con tu propio dinero junto a repartidores verificados.\n• Sin Verificación de Buró: No requieres historial de crédito bancario.\n• Basado en Tandas / Susu: Modelo cultural de ahorro rotativo modernizado con cuentas bancarias aseguradas por la FDIC.",
          suggestedActions: [
            { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Explorar Grupos", action: "NAVIGATE_TAB", tab: "explore-pods" }
          ],
          navigationAction: null
        } : isFr ? {
          spokenText: "MutualPool n'est ni un prêt ni une carte de crédit. Il n'y a 0% d'intérêt, aucune dette et aucun contrôle bancaire.",
          displayText: "🚫 0% Intérêt, Pas de Prêt Bancaire\n\n• 0% Intérêt & Aucune Dette : Vous mutualisez vos économies avec des collègues vérifiés.\n• Aucun Contrôle de Crédit : Pas de score bancaire exigé.\n• Inspiré des Tontines / Susu : Système d'épargne rotative modernisé avec comptes protégés par la FDIC.",
          suggestedActions: [
            { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Explorer les Groupes", action: "NAVIGATE_TAB", tab: "explore-pods" }
          ],
          navigationAction: null
        } : {
          spokenText: "MutualPool is not a bank loan or a credit card. There is 0% interest, zero compounding debt, and no credit check.",
          displayText: "🚫 0% Interest — Not a Bank Loan or Debt\n\n• Zero Interest & No Compounding Debt: You pool your own income with verified gig couriers.\n• No Credit Check: No minimum FICO or credit score required.\n• Modernized ROSCA (Tanda / Susu / Pardna): Members save collectively with FDIC pass-through bank accounts.",
          suggestedActions: [
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" },
            { label: "Explore Pods", action: "NAVIGATE_TAB", tab: "explore-pods" }
          ],
          navigationAction: null
        };
      } else if (
        (q.includes('creator') || q.includes('creador') || q.includes('créateur') || q.includes('host') || q.includes('anfitrión') || q.includes('hôte')) &&
        (q.includes('swap') || q.includes('switch') || q.includes('trade') || q.includes('spot') || q.includes('cambi') || q.includes('échang') || q.includes('early payout') || q.includes('adelant') || q.includes('cut') || q.includes('lugar') || q.includes('place'))
      ) {
        data = isEs ? {
          spokenText: "El Creador puede intercambiar su puesto para cobrar antes como cualquier miembro. Sin embargo, el corte semanal del 3% en los cobros de compañeros se transferirá a la persona con quien intercambie el turno.",
          displayText: "🔄 Intercambio de Puestos del Creador y Transferencia del 3%\n\n• Flexibilidad Total: El Creador puede intercambiar turnos con cualquier compañero para recibir un cobro anticipado por emergencias.\n• Transferencia del 3% Semanal: El corte del 3% semanal sobre los cobros de compañeros que recibía el Creador por ser el último se otorgará a quien intercambie el lugar una vez aprobado y activo el cambio.\n• Ejemplo: Si el Creador adelanta su cobro intercambiando con el Miembro X, el Miembro X pasa al último puesto y recibe el 3% semanal en cada cobro posterior.",
          suggestedActions: [
            { label: "Ver Mis Grupos", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        } : isFr ? {
          spokenText: "Le Créateur peut échanger sa place pour un versement anticipé. Toutefois, la prime hebdomadaire de 3 % sur les versements des coéquipiers sera transmise au membre qui prend sa place finale.",
          displayText: "🔄 Échange de Place du Créateur & Transfert des 3 %\n\n• Liberté d'Échange : Le Créateur peut échanger sa place avec un coéquipier pour obtenir un versement anticipé en cas d'urgence.\n• Transfert de la Prime de 3 % : La prime de 3 % sur tous les versements des coéquipiers est transmise au membre qui prend sa place finale dès validation de l'échange.\n• Exemple : Si le Créateur échange avec le Membre X, ce dernier prend la place finale et perçoit les 3 % hebdomadaires.",
          suggestedActions: [
            { label: "Voir Mes Groupes", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        } : {
          spokenText: "The Pod Creator can switch places as they please for an early payout. However, the 3% weekly cut on all teammate payouts will be given to whomever they switch spots with once the switch is approved and active.",
          displayText: "🔄 Creator Spot Switch & 3% Cut Transfer Policy\n\n• Full Flexibility to Switch: The Pod Creator can switch places with any member as they please (just like any other participant) for an early payout.\n• 3% Weekly Cut Transfers: The 3% weekly cut on all teammate payouts that the Creator gets for being last is transferred to whomever they switch spots with once approved and active.\n• Example: If the Creator asks to switch places for an early payout with 'Member X', Member X takes the later/final position and receives the 3% weekly cut going forward.",
          suggestedActions: [
            { label: "View My Pods", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "FAQ" }
        };
      } else if (q.includes('swap') || q.includes('spot') || q.includes('trade') || q.includes('turno') || q.includes('intercamb') || q.includes('tour') || q.includes('échange')) {
        data = isEs ? {
          spokenText: "Los miembros pueden intercambiar turnos para cobrar antes. El Creador del grupo también puede cambiar su puesto, transfiriendo su corte semanal del 3% a su compañero de intercambio.",
          displayText: "🔄 Intercambios de Turno de Cobro y Regla del Creador\n\n1. Solicitud entre Pares: En la pestaña Rotación de tu grupo, pulsa 'Solicitar Intercambio' junto a cualquier compañero.\n2. Aprobación Mutua: Cuando el otro miembro acepte, los turnos se intercambian al instante y sin penalizaciones.\n3. Regla del Creador: El Creador puede intercambiar su puesto para un cobro anticipado; en ese caso, el corte semanal del 3% sobre los cobros de compañeros se transferirá automáticamente a quien tome su lugar.",
          suggestedActions: [
            { label: "Ver Mis Grupos", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "NAVIGATE_TAB", target: "my-pods" }
        } : isFr ? {
          spokenText: "Les membres peuvent échanger leur tour pour un versement anticipé. Le Créateur peut aussi échanger sa place, et sa prime de 3 % est alors transmise au membre qui prend sa place.",
          displayText: "🔄 Échanges de Tours de Versement & Règle Créateur\n\n1. Demande Entre Pairs : Dans l'onglet Rotation de votre groupe, cliquez sur 'Demander un Échange' à côté d'un autre membre.\n2. Approbation Mutuelle : Dès acceptation mutuelle, les positions s'échangent sans pénalité.\n3. Règle du Créateur : Le Créateur peut également échanger sa place pour un versement anticipé ; dans ce cas, la prime hebdomadaire de 3 % est transférée au membre avec lequel il échange sa place.",
          suggestedActions: [
            { label: "Voir Mes Groupes", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "NAVIGATE_TAB", target: "my-pods" }
        } : {
          spokenText: "Pod members can switch places for an earlier payout with mutual consent. The Pod Creator can switch places too, and their 3% weekly cut transfers to whomever they switch spots with.",
          displayText: "🔄 Payout Spot Swaps & Creator Rule\n\n1. Request Spot Swap: In your active Pod's Rotation tab, click 'Request Spot Swap' next to any member.\n2. Mutual Consent: Once the other member accepts, positions trade immediately with zero penalty and full audit logging.\n3. Creator Switch Rule: The Creator can switch places as they please; the 3% weekly cut on teammate payouts is given to whomever the Creator switches spots with once active.",
          suggestedActions: [
            { label: "View My Pods", action: "NAVIGATE_TAB", tab: "my-pods" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "NAVIGATE_TAB", target: "my-pods" }
        };
      } else if (q.includes('host') || q.includes('creator') || q.includes('skin in the game') || q.includes('3%') || q.includes('last slot') || q.includes('anfitrión') || q.includes('creador') || q.includes('recompensa') || q.includes('hôte') || q.includes('créateur') || q.includes('prime')) {
        data = isEs ? {
          spokenText: "Los Creadores de grupos toman el último turno de cobro como garantía de confianza y reciben una recompensa de anfitrión del 3% en cada desembolso semanal de sus compañeros.",
          displayText: "🌟 Recompensa del Creador (3%) y Compromiso Real\n\n• Garantía de Confianza: El Creador se fija en el último turno (#N) para proteger al grupo contra fraudes.\n• Recompensa del 3%: Por liderar el grupo, el Creador gana el 3% de cada desembolso semanal (ej. $12/semana en un pozo de $400, sumando $228 en 20 semanas).\n• Depósito Directo: Las ganancias se acreditan automáticamente a su saldo de MutualPool.",
          suggestedActions: [
            { label: "Crear un Grupo Ahora", action: "OPEN_MODAL", modal: "CREATE_POD" },
            { label: "Ver FAQ de Creadores", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
        } : isFr ? {
          spokenText: "Les Créateurs de groupes occupent le dernier tour de versement pour garantir la sécurité et reçoivent une prime d'hôte de 3% sur chaque versement de leurs coéquipiers.",
          displayText: "🌟 Prime d'Hôte Créateur (3%) & Sécurité Totale\n\n• Engagement Garanti : Le Créateur est placé au dernier tour (#N) pour éliminer tout risque de désistement précoce.\n• Prime de Gestion de 3% : En contrepartie, le Créateur perçoit 3% sur chaque versement hebdomadaire (ex. 12 $/semaine sur un pot de 400 $, soit 228 $ sur 20 semaines).\n• Crédité sur Treasury : Versements directs sur votre solde MutualPool.",
          suggestedActions: [
            { label: "Créer un Groupe", action: "OPEN_MODAL", modal: "CREATE_POD" },
            { label: "FAQ Créateurs", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
        } : {
          spokenText: "Pod Creators take the final rotation slot as a skin-in-the-game safety guarantee. In return, they earn a 3% Host Stewardship Reward on every teammate payout, totaling up to $228 in passive earnings.",
          displayText: "🌟 3% Creator Host Stewardship Reward & Skin-in-the-Game\n\n• Skin-in-the-Game: The Creator is pinned to the final rotation slot (#N) so they stay committed to the cycle.\n• 3% Host Reward: The Creator earns 3% on every teammate payout (e.g. $12/payout on a $400 pot → $228 total on a 20-member pod).\n• Direct Deposit: Rewards are credited automatically to the Creator's MutualPool balance.",
          suggestedActions: [
            { label: "Create a Pod Now", action: "OPEN_MODAL", modal: "CREATE_POD" },
            { label: "Read Creator FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: { type: "OPEN_MODAL", target: "CREATE_POD" }
        };
      } else {
        data = isEs ? {
          spokenText: `¡Hola ${userName}! Soy Lainie, tu Guía de IA de MutualPool. Pregúntame sobre cómo funcionan los grupos de ahorro, recompensas del 3% para creadores, custodia autónoma, tu cuenta MutualPool o consulta la FAQ.`,
          displayText: `🎙️ Asistente de Voz Lainie AI (Base de Conocimiento FAQ)\n\nPuedo orientarte en todas las funciones:\n• Grupos de Ahorro Rotativo (Tandas / Susu / ROSCA) (0% interés, sin deudas)\n• Recompensas del Creador (3%) y Compromiso Real (Skin-in-the-Game)\n• Custodia Autónoma por IA y Depósitos en Custodia del Sistema\n• Tu cuenta MutualPool, depósitos y cobros\n• Mercado de Ventajas y Campañas de Embajadores`,
          suggestedActions: [
            { label: "¿Qué es MutualPool y ROSCA?", action: "SPEAK_EXPLANATION", prompt: "¿Qué es MutualPool y cómo funciona un Grupo de Ahorro?" },
            { label: "¿Es MutualPool un préstamo?", action: "SPEAK_EXPLANATION", prompt: "¿Es MutualPool un préstamo o tarjeta de crédito?" },
            { label: "Recompensa del Creador 3%", action: "SPEAK_EXPLANATION", prompt: "¿Cómo funciona la recompensa de anfitrión del 3%?" },
            { label: "Ver FAQ Completo", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: null
        } : isFr ? {
          spokenText: `Bonjour ${userName} ! Je suis Lainie, votre Guide IA MutualPool. Posez-moi des questions sur les groupes d'épargne, la prime créateur de 3%, la gardienne IA, votre compte MutualPool ou consultez la FAQ.`,
          displayText: `🎙️ Assistant Vocal Lainie AI (Base de Connaissances FAQ)\n\nJe peux vous guider sur l'ensemble des fonctionnalités :\n• Groupes d'Épargne Rotative (Tontines / Susu / ROSCA) (0% intérêt, sans dette)\n• Primes d'Hôte Créateur (3%) & Engagement Garanti (Skin-in-the-Game)\n• Gardienne IA Autonome (Lainie) & Entiercement du Système\n• Votre compte MutualPool, cotisations et versements\n• Espace Avantages & Campagnes Ambassadeurs`,
          suggestedActions: [
            { label: "Qu'est-ce que ROSCA / Tontine ?", action: "SPEAK_EXPLANATION", prompt: "Qu'est-ce que MutualPool et comment fonctionne un groupe d'épargne ?" },
            { label: "Est-ce un prêt bancaire ?", action: "SPEAK_EXPLANATION", prompt: "MutualPool est-il un prêt bancaire ou une dette ?" },
            { label: "Consulter la FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: null
        } : {
          spokenText: `Welcome ${userName}! I'm Lainie, your MutualPool Voice AI Guide. Ask me anything about how savings pods work, the 3% Creator Host Reward, our Autonomous AI Custodian, your MutualPool account, or explore our FAQ!`,
          displayText: `🎙️ MutualPool Voice Assistant (FAQ Knowledge Base)\n\nI am trained on the complete MutualPool Knowledge Base:\n• Rotating Savings Pods (ROSCAs / Susu / Tandas) (0% interest, no loan debt)\n• Creator Host Rewards (3%) & Skin-in-the-Game Guarantee\n• Autonomous AI Custodian Protocol (Lainie) & System Escrow\n• Your MutualPool account, deposits and payouts\n• Transparent Fees (10% on payouts, refundable 5% pod buffer)\n• Brand Ambassador Earnings & Vision Verification`,
          suggestedActions: [
            { label: "What is a ROSCA / Pod?", action: "SPEAK_EXPLANATION", prompt: "What is MutualPool and how does a Mutual Savings Pod work?" },
            { label: "Is MutualPool a loan?", action: "SPEAK_EXPLANATION", prompt: "Is MutualPool a loan, credit card, or debt?" },
            { label: "3% Creator Host Reward", action: "SPEAK_EXPLANATION", prompt: "How does the 3% Creator Host Stewardship Reward work?" },
            { label: "Browse Full FAQ", action: "OPEN_MODAL", modal: "FAQ" }
          ],
          navigationAction: null
        };
      }
    }

    setIsThinking(false);

    const agentMsg: Message = {
      id: `agent_${Date.now()}`,
      sender: 'agent',
      spokenText: data.spokenText || data.displayText || 'Here is what I found.',
      displayText: data.displayText || data.spokenText || 'Here is the guide.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedActions: data.suggestedActions,
      navigationAction: data.navigationAction,
    };

    setMessages(prev => [...prev, agentMsg]);

    // Play natural voice safely
    if (data.spokenText) {
      try {
        playResponseAudio(data.spokenText);
      } catch (audioErr) {
        console.warn('Audio playback error:', audioErr);
      }
    }

    // Auto-trigger navigation if explicitly directed
    if (data.navigationAction) {
      try {
        executeNavigation(data.navigationAction);
      } catch (navErr) {
        console.warn('Navigation action error:', navErr);
      }
    }
  };

  // Speech Recognition Handling
  const startListening = () => {
    stopCurrentAudio();
    setIsSpeaking(false);

    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) {
      toast.warning(t('voiceAgent.speechNotSupported'), {
        title: 'Speech Recognition',
      });
      return;
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = language === 'es' ? 'es-US' : language === 'fr' ? 'fr-FR' : 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInputText(transcript);
        if (event.results[0].isFinal) {
          handleSendQuery(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition error:', event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Could not start recognition:', err);
      setIsListening(false);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    setIsListening(false);
  };

  const handleToggleListening = () => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  const handleStopSpeaking = () => {
    stopCurrentAudio();
    setIsSpeaking(false);
  };

  return (
    <>
      {/* Floating Trigger Button in bottom-right */}
      {!isOpen && (
        <div id="voice-agent-trigger-container" className="fixed bottom-6 right-6 z-50 flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-lg border border-slate-200 text-xs font-semibold text-slate-700 animate-pulse">
            <Sparkles className="w-3.5 h-3.5 text-[#005FB8]" />
            <span>{t('voiceAgent.triggerOnline')}</span>
          </div>

          <button
            id="voice-agent-open-btn"
            onClick={() => {
              setIsOpen(true);
              setIsMinimized(false);
            }}
            aria-label={t('voiceAgent.triggerAria')}
            className="group relative flex items-center justify-center w-14 h-14 rounded-full bg-gradient-to-tr from-[#005FB8] to-[#2563EB] text-white shadow-xl hover:shadow-2xl hover:scale-105 transition-all duration-300 ring-4 ring-[#005FB8]/20 focus:outline-none"
          >
            <div className="absolute inset-0 rounded-full bg-white/20 animate-ping pointer-events-none opacity-40 group-hover:opacity-60" />
            <Mic className="w-6 h-6 group-hover:rotate-12 transition-transform duration-300" />
          </button>
        </div>
      )}

      {/* Expanded Voice Agent Assistant Panel */}
      {isOpen && (
        <div 
          id="voice-agent-panel" 
          className={`fixed z-50 transition-all duration-300 ${
            isMinimized 
              ? 'bottom-6 right-6 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4' 
              : 'bottom-4 right-4 sm:bottom-6 sm:right-6 w-[calc(100vw-2rem)] sm:w-[440px] max-h-[85vh] h-[640px] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden'
          }`}
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-[#005FB8] text-white p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white">
                  <Sparkles className="w-5 h-5 text-sky-300" />
                </div>
                <span className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-slate-900 ${
                  isSpeaking ? 'bg-[#005FB8] animate-ping' : isListening ? 'bg-emerald-400 animate-pulse' : 'bg-emerald-400'
                }`} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-white tracking-wide">{t('voiceAgent.assistantName')}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-sky-200 font-medium">
                    {isSpeaking ? t('voiceAgent.statusSpeaking') : isListening ? t('voiceAgent.statusListening') : isThinking ? t('voiceAgent.statusThinking') : t('voiceAgent.statusReady')}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">{t('voiceAgent.guideSubtitle')}</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                id="voice-agent-settings-btn"
                onClick={() => setShowSettings(!showSettings)}
                title={t('voiceAgent.settingsTitle')}
                className={`p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors ${showSettings ? 'bg-white/20 text-white' : ''}`}
              >
                <Sliders className="w-4 h-4" />
              </button>

              <button
                id="voice-agent-toggle-mute-btn"
                onClick={() => {
                  if (isSpeaking) handleStopSpeaking();
                  setAutoSpeak(!autoSpeak);
                }}
                title={autoSpeak ? t('voiceAgent.muteBtn') : t('voiceAgent.replayAudio')}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                {autoSpeak ? <Volume2 className="w-4 h-4 text-emerald-300" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              </button>

              <button
                id="voice-agent-minimize-btn"
                onClick={() => setIsMinimized(!isMinimized)}
                title={isMinimized ? 'Expand' : 'Minimize'}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isMinimized ? 'rotate-180' : ''}`} />
              </button>

              <button
                id="voice-agent-close-btn"
                onClick={() => {
                  stopCurrentAudio();
                  stopListening();
                  setIsOpen(false);
                }}
                title="Close"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Minimized View Body */}
          {isMinimized ? (
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <canvas ref={canvasRef} width={120} height={28} className="rounded-md" />
                <span>{isSpeaking ? t('voiceAgent.statusSpeaking') : isListening ? t('voiceAgent.statusListening') : t('voiceAgent.minimizedActive')}</span>
              </div>
              <button
                onClick={handleToggleListening}
                className={`p-2 rounded-full ${isListening ? 'bg-rose-500 text-white animate-pulse' : 'bg-slate-100 text-slate-900 border border-slate-300 hover:bg-slate-200'}`}
              >
                {isListening ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
          ) : (
            <>
              {/* Settings Dropdown Drawer */}
              {showSettings && (
                <div className="bg-slate-50 border-b border-slate-200 p-3.5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">{t('voiceAgent.settingsTitle')}</span>
                    <span className="text-slate-500 text-[11px]">{t('voiceAgent.settingsEngine')}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {VOICE_OPTIONS.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setSelectedVoice(v.id)}
                        className={`p-2 rounded-lg text-left border transition-all ${
                          selectedVoice === v.id
                            ? 'bg-slate-200 ring-1 ring-inset ring-slate-300 text-slate-900 border-slate-300 font-semibold shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-semibold">{v.name}</div>
                        <div className={`text-[10px] truncate ${selectedVoice === v.id ? 'text-slate-700' : 'text-slate-500'}`}>
                          {v.description}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                      <input
                        type="checkbox"
                        checked={autoSpeak}
                        onChange={(e) => setAutoSpeak(e.target.checked)}
                        className="rounded text-[#005FB8] focus:ring-[#005FB8]"
                      />
                      <span>{t('voiceAgent.autoSpeakLabel')}</span>
                    </label>

                    {isSpeaking && (
                      <button
                        onClick={handleStopSpeaking}
                        className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                      >
                        <Square className="w-3 h-3" />
                        <span>{t('voiceAgent.stopVoiceBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Real-time Waveform Canvas & Status bar */}
              <div className="bg-slate-900 px-4 py-2.5 flex items-center justify-between border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <canvas ref={canvasRef} width={180} height={28} className="rounded" />
                  <span className="text-[11px] font-medium text-slate-300">
                    {isSpeaking ? t('voiceAgent.statusStreamingAudio') : isListening ? t('voiceAgent.statusListeningMic') : isThinking ? t('voiceAgent.statusAnalyzing') : t('voiceAgent.statusReadyQuestion')}
                  </span>
                </div>

                {isSpeaking && (
                  <button
                    onClick={handleStopSpeaking}
                    className="text-[11px] px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 flex items-center gap-1"
                  >
                    <Square className="w-3 h-3" />
                    <span>{t('voiceAgent.muteBtn')}</span>
                  </button>
                )}
              </div>

              {/* Chat & Transcript Area */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl p-3.5 shadow-sm text-xs sm:text-sm leading-relaxed ${
                        msg.sender === 'user'
                          ? 'bg-[#005FB8] text-white rounded-br-none'
                          : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                      }`}
                    >
                      <div className={`whitespace-pre-line text-xs sm:text-sm leading-relaxed font-sans ${msg.sender === 'user' ? 'text-white' : 'text-slate-800'}`}>
                        {cleanVoiceAgentText(msg.displayText)}
                      </div>

                      {msg.sender === 'agent' && msg.spokenText && (
                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-[10px] text-slate-400">{msg.timestamp}</span>
                          <button
                            onClick={() => playResponseAudio(msg.spokenText)}
                            className="flex items-center gap-1 text-[11px] font-medium text-[#005FB8] hover:text-[#004A94] bg-sky-50 px-2 py-0.5 rounded-full"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>{t('voiceAgent.replayAudio')}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Suggested Action Chips */}
                    {msg.sender === 'agent' && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2 max-w-[95%]">
                        {msg.suggestedActions.map((action, idx) => (
                          <button
                            key={idx}
                            onClick={() => {
                              if (action.action === 'NAVIGATE_TAB' && action.tab) {
                                onNavigateTab(action.tab as any);
                              } else if (action.action === 'OPEN_MODAL') {
                                executeNavigation({ type: 'OPEN_MODAL', target: action.modal });
                              } else if (action.action === 'OPEN_ADVERTISER') {
                                onOpenAdvertiser();
                              } else if (action.prompt) {
                                handleSendQuery(action.prompt);
                              }
                            }}
                            className="text-[11px] font-medium px-3 py-1 rounded-full bg-white border border-slate-200 hover:border-[#005FB8] hover:text-[#005FB8] hover:bg-sky-50 text-slate-700 shadow-2xs transition-all flex items-center gap-1"
                          >
                            <span>{action.label}</span>
                            <ArrowRight className="w-2.5 h-2.5 opacity-60" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {isThinking && (
                  <div className="flex items-center gap-2 p-3 bg-white rounded-2xl border border-slate-200 text-slate-500 text-xs w-44">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#005FB8]" />
                    <span>{t('voiceAgent.thinkingName')}</span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Quick Guided Topics Accordion/Chips */}
              <div className="bg-white border-t border-slate-200 px-3 py-2">
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                  <Compass className="w-3 h-3 text-[#005FB8]" />
                  <span>{t('voiceAgent.popularGuides')}</span>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {guidedQuestions.map((gq, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendQuery(gq.query)}
                      className="text-[10px] whitespace-nowrap px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors"
                    >
                      {gq.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Footer Input Controls */}
              <div className="p-3 bg-white border-t border-slate-200">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendQuery(inputText);
                  }}
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    id="voice-agent-mic-btn"
                    onClick={handleToggleListening}
                    title={isListening ? t('voiceAgent.stopVoiceBtn') : t('voiceAgent.triggerAria')}
                    className={`relative p-3 rounded-2xl font-semibold flex items-center justify-center transition-all shadow-md ${
                      isListening
                        ? 'bg-rose-500 text-white ring-4 ring-rose-200 animate-pulse'
                        : 'bg-slate-100 border border-slate-300 text-slate-900 hover:bg-slate-200'
                    }`}
                  >
                    {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>

                  <div className="flex-1 relative">
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder={isListening ? t('voiceAgent.listeningPlaceholder') : t('voiceAgent.inputPlaceholder')}
                      className="w-full pl-3.5 pr-10 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005FB8] focus:bg-white transition-all"
                    />
                    {inputText.trim() && (
                      <button
                        type="submit"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#005FB8] hover:bg-sky-50 rounded-lg transition-colors"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};
