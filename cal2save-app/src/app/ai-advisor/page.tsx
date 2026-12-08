'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Heart,
  Lock,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import UnifiedHeader from '@/components/UnifiedHeader';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/TransactionContext';
import { triggerHaptic } from '@/lib/haptics';
import {
  ADVISOR_PERSONAS,
  ADVISOR_PERSONA_LIST,
  SUGGESTED_ADVISOR_NAMES,
  buildInitialWelcomeMessage,
  buildSanitizedFinancialSnapshot,
  sanitizeAgentName,
  sendAdvisorChatMessage,
  type AdvisorAction,
  type AdvisorPersonaConfig,
  type AdvisorPersonaId,
  type AdvisorProfileConfig,
  type ChatMessage,
} from '@/lib/aiAdvisorService';
import { AdvisorActionCard, AdvisorMemoryPanel, WeeklySummaryCard } from '@/components/AdvisorExtras';
import { buildWeeklySummary } from '@/lib/weeklySummary';
import { useSaveConfirmation } from '@/hooks/useSaveConfirmation';

const QUICK_PROMPTS = [
  'איפה הכסף שלי הלך החודש?',
  'איך אסיים את החודש בקצב הזה?',
  'יש לי מנויים או חיובים כפולים?',
  'מה חריג לעומת החודש הקודם?',
  'האם חרגתי מהתקציב שלי?',
  'תן לי תוכנית חיסכון של ₪1,000 החודש',
];

const emptySubscribe = () => () => {};

let messageSequence = 0;
function createChatMessage(
  role: 'user' | 'assistant',
  content: string,
  personaId?: AdvisorPersonaId,
  source?: 'cloud_ai' | 'local_engine'
): ChatMessage {
  messageSequence += 1;
  return {
    id: `msg-${Date.now()}-${messageSequence}-${role}`,
    role,
    content,
    createdAt: new Date().toISOString(),
    personaId,
    source,
  };
}

const CONSENT_VERSION = 2;

function readStoredAdvisorProfile(storageKey: string): AdvisorProfileConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.agentName === 'string' &&
      parsed.agentName.trim().length >= 2 &&
      parsed.personaId &&
      ADVISOR_PERSONAS[parsed.personaId as AdvisorPersonaId]
    ) {
      return {
        agentName: sanitizeAgentName(parsed.agentName),
        personaId: parsed.personaId as AdvisorPersonaId,
        // Version 2 added individual transactions: an older approval must be given again.
        consentAccepted: Boolean(parsed.consentAccepted) && parsed.consentVersion === CONSENT_VERSION,
        consentAcceptedAt: typeof parsed.consentAcceptedAt === 'string' ? parsed.consentAcceptedAt : null,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function readStoredChatMessages(storageKey: string): ChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-60) : [];
  } catch {
    return [];
  }
}

function PersonaIcon({
  personaId,
  size = 20,
  className = '',
}: {
  personaId: AdvisorPersonaId;
  size?: number;
  className?: string;
}) {
  switch (personaId) {
    case 'warm':
      return <Heart size={size} className={className} />;
    case 'direct':
      return <Target size={size} className={className} />;
    case 'humor':
      return <Smile size={size} className={className} />;
    case 'tough':
      return <Flame size={size} className={className} />;
  }
}

function getPersonaBadgeClasses(accent: AdvisorPersonaConfig['accentColor']): string {
  switch (accent) {
    case 'emerald':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    case 'indigo':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200/80';
    case 'amber':
      return 'bg-amber-50 text-amber-800 border-amber-200/80';
    case 'rose':
      return 'bg-rose-50 text-rose-700 border-rose-200/80';
  }
}

function getPersonaAvatarClasses(accent: AdvisorPersonaConfig['accentColor']): string {
  switch (accent) {
    case 'emerald':
      return 'bg-emerald-600 text-white';
    case 'indigo':
      return 'bg-indigo-600 text-white';
    case 'amber':
      return 'bg-amber-500 text-white';
    case 'rose':
      return 'bg-rose-600 text-white';
  }
}

function getPersonaCardRingClasses(
  accent: AdvisorPersonaConfig['accentColor'],
  isSelected: boolean
): string {
  if (!isSelected) {
    return 'bg-white border-slate-200/90 hover:border-slate-300';
  }
  switch (accent) {
    case 'emerald':
      return 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20';
    case 'indigo':
      return 'bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-500/20';
    case 'amber':
      return 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-500/20';
    case 'rose':
      return 'bg-rose-50/70 border-rose-500 ring-2 ring-rose-500/20';
  }
}

function formatMessageTime(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function AiAdvisorWorkspace({ scopeKey }: { scopeKey: string }) {
  const {
    transactions,
    totalIncome,
    totalExpenses,
    netSavings,
    sharedBudgets,
    goals,
    currentMonth,
    setSharedBudgets,
    addGoal,
  } = useApp();
  const { confirmSave, saveOverlay } = useSaveConfirmation();

  const profileStorageKey = `c2s_ai_advisor_profile_${scopeKey}`;
  const chatStorageKey = `c2s_ai_advisor_chat_${scopeKey}`;

  const [profile, setProfile] = useState<AdvisorProfileConfig | null>(() =>
    readStoredAdvisorProfile(profileStorageKey)
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    readStoredChatMessages(chatStorageKey)
  );
  const [isEditingSetup, setIsEditingSetup] = useState<boolean>(() => {
    const initialProfile = readStoredAdvisorProfile(profileStorageKey);
    return !initialProfile || !initialProfile.consentAccepted;
  });
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);

  // Setup / Customization Draft State
  const [draftName, setDraftName] = useState<string>(() => {
    const initialProfile = readStoredAdvisorProfile(profileStorageKey);
    return initialProfile?.agentName || 'נועם';
  });
  const [draftPersona, setDraftPersona] = useState<AdvisorPersonaId>(() => {
    const initialProfile = readStoredAdvisorProfile(profileStorageKey);
    return initialProfile?.personaId || 'warm';
  });
  const [draftConsent, setDraftConsent] = useState<boolean>(() => {
    const initialProfile = readStoredAdvisorProfile(profileStorageKey);
    return Boolean(initialProfile?.consentAccepted);
  });
  const [setupError, setSetupError] = useState<string | null>(null);

  // Chat Input & Request State
  // A dashboard insight opens the chat with its question ready to send (never sent automatically).
  const [inputText, setInputText] = useState(() =>
    typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('q') || '').slice(0, 200)
  );
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [pendingAction, setPendingAction] = useState<AdvisorAction | null>(null);

  const memoryStorageKey = `c2s_ai_advisor_memory_${scopeKey}`;
  const [memory, setMemory] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(memoryStorageKey) || '[]');
      return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'string') : [];
    } catch {
      return [];
    }
  });
  const updateMemory = (next: string[]) => {
    setMemory(next);
    try {
      localStorage.setItem(memoryStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  };
  const weekly = useMemo(() => buildWeeklySummary(transactions), [transactions]);

  const approveAction = () => {
    if (!pendingAction) return;
    triggerHaptic('medium');
    if (pendingAction.type === 'set_budget') {
      const { category, limit } = pendingAction;
      setSharedBudgets((prev) =>
        prev.some((b) => b.category === category)
          ? prev.map((b) => (b.category === category ? { ...b, limit } : b))
          : [...prev, { category, limit }]
      );
      confirmSave({ title: 'מגבלת התקציב נשמרה!', summary: `${category} • ₪${limit.toLocaleString('he-IL')}` });
    } else {
      const target = new Date();
      target.setFullYear(target.getFullYear() + 1);
      addGoal({
        title: pendingAction.title,
        currency: 'ILS',
        targetAmount: pendingAction.target,
        currentAmount: 0,
        targetDate: target.toISOString().slice(0, 7),
        monthsLeft: 12,
        image: '',
      });
      confirmSave({ title: 'יעד החיסכון נוסף!', summary: `${pendingAction.title} • ₪${pendingAction.target.toLocaleString('he-IL')}` });
    }
    setPendingAction(null);
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const snapshot = useMemo(
    () =>
      buildSanitizedFinancialSnapshot({
        transactions,
        totalIncome,
        totalExpenses,
        netSavings,
        sharedBudgets,
        goals,
        currentMonth,
      }),
    [transactions, totalIncome, totalExpenses, netSavings, sharedBudgets, goals, currentMonth]
  );

  // Persist chat history whenever messages update
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(messages.slice(-60)));
    } catch {
      // Ignore storage quota issues
    }
  }, [messages, chatStorageKey]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (!isEditingSetup && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, isSending, isEditingSetup, streamingText]);

  const handleSaveSetup = (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);

    const cleanName = sanitizeAgentName(draftName);
    if (cleanName.length < 2) {
      setSetupError('אנא בחר שם ליועץ שלך (לפחות 2 תווים) כדי להתחיל.');
      return;
    }

    if (!draftConsent) {
      setSetupError('כדי להמשיך, יש לקרוא ולאשר את אזהרת האבטחה להעברת נתונים לכלי בינה מלאכותית חיצוני.');
      return;
    }

    triggerHaptic('medium');

    const now = new Date().toISOString();
    const isChangedIdentity =
      !profile ||
      profile.agentName !== cleanName ||
      profile.personaId !== draftPersona;

    const nextProfile: AdvisorProfileConfig = {
      agentName: cleanName,
      personaId: draftPersona,
      consentAccepted: true,
      consentVersion: CONSENT_VERSION,
      consentAcceptedAt: profile?.consentAcceptedAt || now,
      updatedAt: now,
    };

    setProfile(nextProfile);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(profileStorageKey, JSON.stringify(nextProfile));
      } catch {
        // Ignore storage errors
      }
    }

    if (messages.length === 0 || isChangedIdentity) {
      const welcomeText = buildInitialWelcomeMessage(cleanName, draftPersona, snapshot);
      const greetingMsg = createChatMessage('assistant', welcomeText, draftPersona);
      setMessages((prev) => (prev.length === 0 ? [greetingMsg] : [...prev, greetingMsg]));
    }

    setIsEditingSetup(false);
    setChatError(null);
  };

  const handleRevokeConsent = () => {
    if (!profile) return;
    triggerHaptic('light');
    const updated: AdvisorProfileConfig = {
      ...profile,
      consentAccepted: false,
      consentAcceptedAt: null,
      updatedAt: new Date().toISOString(),
    };
    setProfile(updated);
    setDraftConsent(false);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(profileStorageKey, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
    }
    setIsSecurityModalOpen(false);
    setIsEditingSetup(true);
  };

  const handleResetChat = () => {
    if (!profile) return;
    triggerHaptic('light');
    const freshGreeting = createChatMessage(
      'assistant',
      buildInitialWelcomeMessage(profile.agentName, profile.personaId, snapshot),
      profile.personaId
    );
    setMessages([freshGreeting]);
    setChatError(null);
  };

  const handleSendMessage = async (overrideText?: string) => {
    if (isSending || !profile || !profile.consentAccepted) return;

    const textToSend = (overrideText ?? inputText).trim();
    if (!textToSend) return;

    triggerHaptic('selection');
    setChatError(null);
    if (!overrideText) {
      setInputText('');
    }

    const userMsg = createChatMessage('user', textToSend.slice(0, 2000));
    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);
    setPendingAction(null);

    try {
      const result = await sendAdvisorChatMessage({
        agentName: profile.agentName,
        personaId: profile.personaId,
        consentAccepted: profile.consentAccepted,
        userMessage: textToSend,
        history: messages,
        snapshot,
        memory,
        onText: setStreamingText,
      });
      setPendingAction(result.action || null);

      const assistantMsg = createChatMessage(
        'assistant',
        result.reply,
        profile.personaId,
        result.source
      );
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'אירעה שגיאה בעיבוד ההודעה. אנא נסה שוב.';
      setChatError(errMsg);
    } finally {
      setStreamingText('');
      setIsSending(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const activePersona = profile
    ? ADVISOR_PERSONAS[profile.personaId] || ADVISOR_PERSONAS.warm
    : ADVISOR_PERSONAS[draftPersona];

  const draftPersonaConfig = ADVISOR_PERSONAS[draftPersona];
  const cleanDraftName = sanitizeAgentName(draftName);
  const canStartChat = cleanDraftName.length >= 2 && draftConsent;

  return (
    <div
      className="w-full max-w-5xl mx-auto p-4 md:p-8 space-y-4 sm:space-y-5 pb-28 md:pb-10"
      dir="rtl"
    >
      <UnifiedHeader
        title="הסוכן החכם שלי (AI)"
        subtitle={
          profile && profile.consentAccepted && !isEditingSetup
            ? `משוחח עם ${profile.agentName} • ${activePersona.title}`
            : 'התאמה אישית של שם, אופי ואישור אבטחת מידע'
        }
        icon={<Bot size={20} className="text-indigo-600" />}
        showProfilePill={!profile || isEditingSetup}
        action={
          profile && profile.consentAccepted && !isEditingSetup ? (
            <button
              type="button"
              onClick={() => {
                setDraftName(profile.agentName);
                setDraftPersona(profile.personaId);
                setDraftConsent(profile.consentAccepted);
                setSetupError(null);
                setIsEditingSetup(true);
              }}
              className="c2s-btn-tap min-h-[42px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-bold border border-slate-200/80 transition-all cursor-pointer"
            >
              <SlidersHorizontal size={15} className="text-indigo-600 shrink-0" />
              <span>עריכת יועץ</span>
            </button>
          ) : undefined
        }
      />

      {/* VIEW 1: Setup / Onboarding & Personality Customization */}
      {isEditingSetup || !profile || !profile.consentAccepted ? (
        <form onSubmit={handleSaveSetup} className="space-y-4 sm:space-y-5">
          {/* Hero Intro */}
          <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[var(--c2s-shadow-sm)] space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Sparkles size={22} />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                    בנה את היועץ הפיננסי האישי שלך
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
                    תן ליועץ שם כדי ליצור חיבור אישי, בחר את הסגנון שמתאים לך ואשר את אזהרת הפרטיות.
                  </p>
                </div>
              </div>
              {profile && profile.consentAccepted && (
                <button
                  type="button"
                  onClick={() => setIsEditingSetup(false)}
                  className="c2s-btn-tap min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  ביטול וחזרה לצ׳אט
                </button>
              )}
            </div>
          </div>

          {/* Step 1: Advisor Name */}
          <section className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[var(--c2s-shadow-xs)] space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-black inline-flex items-center justify-center tabular-nums">
                  1
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    איך תרצה לקרוא ליועץ שלך?
                  </h3>
                  <p className="text-xs text-slate-500">
                    בחירת שם אישי עוזרת לייצר שיחה טבעית, אישית ומחוברת יותר.
                  </p>
                </div>
              </div>
              {cleanDraftName && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-200/80 text-indigo-800 text-xs font-bold">
                  <span>&quot;שלום! אני {cleanDraftName}&quot;</span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="advisor-name-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  שם היועץ (עד 30 תווים)
                </label>
                <div className="relative">
                  <input
                    id="advisor-name-input"
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={30}
                    placeholder="למשל: נועם, מאיה, גיא..."
                    className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200/90 text-slate-900 font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 transition-all"
                  />
                  <span
                    dir="ltr"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 tabular-nums"
                  >
                    {cleanDraftName.length}/30
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-500 ml-1">הצעות מהירות:</span>
                {SUGGESTED_ADVISOR_NAMES.map((suggested) => {
                  const active = cleanDraftName === suggested;
                  return (
                    <button
                      key={suggested}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setDraftName(suggested);
                      }}
                      className={`c2s-btn-tap min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-slate-100'
                      }`}
                    >
                      {suggested}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Step 2: Advisor Personality Selection */}
          <section className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[var(--c2s-shadow-xs)] space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-black inline-flex items-center justify-center tabular-nums">
                2
              </span>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  בחר את האופי והסגנון של {cleanDraftName || 'היועץ'}
                </h3>
                <p className="text-xs text-slate-500">
                  תוכל להחליף את אופי היועץ בכל רגע גם תוך כדי שיחה.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ADVISOR_PERSONA_LIST.map((persona) => {
                const isSelected = draftPersona === persona.id;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setDraftPersona(persona.id);
                    }}
                    aria-pressed={isSelected}
                    className={`c2s-btn-tap text-right rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer flex flex-col justify-between gap-3 ${getPersonaCardRingClasses(
                      persona.accentColor,
                      isSelected
                    )}`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${getPersonaAvatarClasses(
                              persona.accentColor
                            )}`}
                          >
                            <PersonaIcon personaId={persona.id} size={20} />
                          </div>
                          <div>
                            <h4 className="text-sm sm:text-base font-black text-slate-900">
                              {persona.title}
                            </h4>
                            <p className="text-xs font-bold text-slate-600">{persona.subtitle}</p>
                          </div>
                        </div>

                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                            isSelected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-slate-50 border-slate-300 text-transparent'
                          }`}
                        >
                          <Check size={14} strokeWidth={3} />
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {persona.description}
                      </p>
                    </div>

                    <div className="bg-slate-50/90 border border-slate-200/80 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
                      <span className="font-bold text-slate-900">דוגמה לסגנון: </span>
                      &quot;{persona.sampleQuote}&quot;
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 3: Security Warning & Explicit Consent */}
          <section className="bg-amber-50/90 border border-amber-200/90 rounded-3xl p-5 sm:p-6 shadow-[var(--c2s-shadow-xs)] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 border border-amber-300/80 flex items-center justify-center shrink-0">
                <ShieldAlert size={20} />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300/70 tabular-nums">
                    שלב 3 • חובה לאשר
                  </span>
                  <h3 className="text-base font-black text-slate-900">
                    אזהרת אבטחת מידע ופרטיות — העברה לכלי AI חיצוני
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  כדי ש-{cleanDraftName || 'הסוכן החכם'} יוכל להעניק לך תשובות מותאמות אישית במצב{' '}
                  <strong>{draftPersonaConfig.title}</strong>, הודעות הצ&apos;אט שלך ונתונים
                  פיננסיים מסוכמים מהאפליקציה (סכומי הכנסות, הוצאות, חלוקה לקטגוריות, תקרות
                  תקציב ויעדי חיסכון) וגם רשימת התנועות שלך מ-3 החודשים האחרונים (תאריך, בית עסק,
                  סכום וקטגוריה), פרטי הלוואה ותיק השקעות אם הזנת, ומה שביקשת שהיועץ יזכור, מועברים בחיבור מוצפן לכלי בינה מלאכותית חיצוני (Google Gemini
                  AI).
                </p>
              </div>
            </div>

            <div className="bg-white/95 border border-amber-200/80 rounded-2xl p-3.5 sm:p-4 space-y-2 text-xs text-slate-700">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Lock size={14} className="text-emerald-600 shrink-0" />
                <span>מה לא נשלח אף פעם החוצה?</span>
              </div>
              <ul className="list-disc list-inside space-y-1 pr-1 leading-relaxed text-slate-600">
                <li>
                  איננו שולחים סיסמאות, מזהי משתמש פנימיים, כתובת דוא&quot;ל, מספרי טלפון, מספרי
                  כרטיסי אשראי או אסימוני סנכרון.
                </li>
                <li>
                  מענה הסוכן הוא למטרות הכוונה וניהול תקציב אישי בלבד ואינו מהווה ייעוץ השקעות
                  רשמי או תחליף ליועץ מוסמך.
                </li>
                <li>תוכל לבטל אישור זה בכל עת מתוך חלון &quot;אבטחה ופרטיות&quot; שבצ&apos;אט.</li>
              </ul>
              <div className="pt-1">
                <Link
                  href="/privacy"
                  className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <span>קרא את מדיניות הפרטיות המלאה</span>
                  <ExternalLink size={12} />
                </Link>
              </div>
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-white border border-amber-300/80 cursor-pointer hover:border-amber-400 transition-colors select-none">
              <input
                type="checkbox"
                checked={draftConsent}
                onChange={(e) => {
                  setDraftConsent(e.target.checked);
                  if (e.target.checked) setSetupError(null);
                }}
                className="mt-0.5 w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0 cursor-pointer"
              />
              <span className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                אני מאשר/ת שקראתי את אזהרת האבטחה ומסכים/ה להעברת הודעות הצ&apos;אט, נתונים
                פיננסיים מסוכמים, רשימת התנועות, ההלוואות וההשקעות שלי לכלי בינה מלאכותית חיצוני לצורך קבלת ליווי פיננסי מותאם אישית.
              </span>
            </label>
          </section>

          {setupError && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5"
            >
              <AlertTriangle size={18} className="text-rose-600 shrink-0" />
              <span>{setupError}</span>
            </div>
          )}

          {/* Primary CTA */}
          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={!canStartChat}
              className="c2s-btn-tap w-full sm:w-auto min-h-[50px] px-7 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-black text-sm sm:text-base shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none inline-flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-blue-500/40 outline-none"
            >
              <Sparkles size={18} />
              <span>
                {profile && profile.consentAccepted
                  ? `שמור שינויים והמשך עם ${cleanDraftName || 'היועץ'}`
                  : `התחל שיחה עם ${cleanDraftName || 'היועץ שלך'}`}
              </span>
            </button>
          </div>
        </form>
      ) : (
        /* VIEW 2: Active AI Advisor Chat */
        <div className="space-y-3.5 sm:space-y-4">
          {/* Advisor Status & Controls Bar */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-[var(--c2s-shadow-xs)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${getPersonaAvatarClasses(
                  activePersona.accentColor
                )}`}
              >
                <PersonaIcon personaId={activePersona.id} size={22} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-slate-900 truncate">
                    {profile.agentName}
                  </h2>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getPersonaBadgeClasses(
                      activePersona.accentColor
                    )}`}
                  >
                    {activePersona.title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-bold mt-0.5">
                  <ShieldCheck size={13} className="shrink-0" />
                  <span>חיבור מוצפן • אושר שיתוף עם כלי AI חיצוני</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDraftName(profile.agentName);
                  setDraftPersona(profile.personaId);
                  setDraftConsent(profile.consentAccepted);
                  setSetupError(null);
                  setIsEditingSetup(true);
                }}
                className="c2s-btn-tap min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-bold border border-slate-200/80 transition-colors cursor-pointer"
              >
                <SlidersHorizontal size={14} className="text-indigo-600" />
                <span>החלף שם / אופי</span>
              </button>

              <button
                type="button"
                onClick={() => setIsSecurityModalOpen(true)}
                className="c2s-btn-tap min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold border border-amber-200/90 transition-colors cursor-pointer"
              >
                <Lock size={14} />
                <span>אבטחה ופרטיות</span>
              </button>

              <button
                type="button"
                onClick={handleResetChat}
                className="c2s-btn-tap min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200/90 transition-colors cursor-pointer"
                title="התחל שיחה חדשה"
              >
                <RotateCcw size={14} />
                <span>שיחה חדשה</span>
              </button>
            </div>
          </div>

          {/* Live Financial Context Strip */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:px-4 shadow-[var(--c2s-shadow-xs)] grid grid-cols-3 divide-x divide-x-reverse divide-slate-100">
            <div className="px-2 sm:px-4 first:pr-0">
              <span className="text-[11px] font-bold text-slate-500 block truncate">
                הכנסות ({snapshot.monthLabel})
              </span>
              <span
                dir="ltr"
                className="text-sm sm:text-base font-black text-emerald-600 tabular-nums inline-block mt-0.5"
              >
                ₪{snapshot.totalIncome.toLocaleString('he-IL')}
              </span>
            </div>
            <div className="px-2 sm:px-4">
              <span className="text-[11px] font-bold text-slate-500 block truncate">
                הוצאות ({snapshot.monthLabel})
              </span>
              <span
                dir="ltr"
                className="text-sm sm:text-base font-black text-slate-900 tabular-nums inline-block mt-0.5"
              >
                ₪{snapshot.totalExpenses.toLocaleString('he-IL')}
              </span>
            </div>
            <div className="px-2 sm:px-4 last:pl-0">
              <span className="text-[11px] font-bold text-slate-500 block truncate">
                יתרה נטו
              </span>
              <span
                dir="ltr"
                className={`text-sm sm:text-base font-black tabular-nums inline-block mt-0.5 ${
                  snapshot.netSavings < 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {snapshot.netSavings < 0 ? '-' : ''}₪
                {Math.abs(snapshot.netSavings).toLocaleString('he-IL')}
              </span>
            </div>
          </div>

          {weekly && <WeeklySummaryCard summary={weekly} />}
          <AdvisorMemoryPanel notes={memory} onChange={updateMemory} />
          {saveOverlay}

          {/* Chat Container */}
          <div className="bg-white border border-slate-200/90 rounded-3xl shadow-[var(--c2s-shadow-sm)] flex flex-col overflow-hidden">
            {/* Messages Feed */}
            <div className="flex-1 min-h-[360px] max-h-[55dvh] overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/60">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const msgPersona =
                  msg.personaId && ADVISOR_PERSONAS[msg.personaId]
                    ? ADVISOR_PERSONAS[msg.personaId]
                    : activePersona;
                const paragraphs = msg.content
                  .split('\n')
                  .map((line) => line.trimEnd())
                  .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0));

                return (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2.5 ${isUser ? 'justify-start flex-row-reverse' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${getPersonaAvatarClasses(
                          msgPersona.accentColor
                        )}`}
                      >
                        <PersonaIcon personaId={msgPersona.id} size={16} />
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-2xs ${
                        isUser
                          ? 'bg-blue-600 text-white rounded-bl-md'
                          : 'bg-white border border-slate-200/90 text-slate-800 rounded-br-md'
                      }`}
                    >
                      {!isUser && (
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-xs font-black text-slate-900">
                            {profile.agentName}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getPersonaBadgeClasses(
                              msgPersona.accentColor
                            )}`}
                          >
                            {msgPersona.title}
                          </span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {paragraphs.map((p, idx) => (
                          <p
                            key={idx}
                            className={`text-xs sm:text-sm leading-relaxed break-words ${
                              isUser ? 'text-white' : 'text-slate-700'
                            }`}
                          >
                            {p}
                          </p>
                        ))}
                      </div>

                      <div
                        dir="ltr"
                        className={`text-[10px] mt-1.5 tabular-nums ${
                          isUser ? 'text-blue-100 text-left' : 'text-slate-400 text-right'
                        }`}
                      >
                        {formatMessageTime(msg.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex items-end gap-2.5 justify-start">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${getPersonaAvatarClasses(
                      activePersona.accentColor
                    )}`}
                  >
                    <PersonaIcon personaId={activePersona.id} size={16} />
                  </div>
                  <div className="bg-white border border-slate-200/90 rounded-2xl rounded-br-md px-4 py-3 shadow-2xs space-y-2 min-w-[200px]">
                    {streamingText ? (
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-700 whitespace-pre-wrap break-words">
                        {streamingText}
                      </p>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                          <span>{profile.agentName} מנתח את הנתונים...</span>
                        </div>
                        <div className="space-y-1.5 animate-pulse">
                          <div className="h-2.5 bg-slate-200 rounded-full w-40" />
                          <div className="h-2.5 bg-slate-100 rounded-full w-28" />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {pendingAction && (
              <AdvisorActionCard
                action={pendingAction}
                onApprove={approveAction}
                onDismiss={() => setPendingAction(null)}
              />
            )}

            {/* Quick Prompt Chips */}
            <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex items-center gap-2 overflow-x-auto">
              {QUICK_PROMPTS.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  disabled={isSending}
                  onClick={() => handleSendMessage(promptText)}
                  className="c2s-btn-tap shrink-0 min-h-[36px] px-3 py-1.5 rounded-full bg-slate-100 hover:bg-blue-50 hover:text-blue-700 border border-slate-200/80 hover:border-blue-200 text-xs font-bold text-slate-700 transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                >
                  {promptText}
                </button>
              ))}
            </div>

            {chatError && (
              <div
                role="alert"
                className="mx-4 mb-2 bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                  <span>{chatError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                  aria-label="סגור שגיאה"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Message Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="p-3 sm:p-4 border-t border-slate-200/80 bg-white flex items-end gap-2.5"
            >
              <div className="flex-1 relative">
                <textarea
                  ref={inputRef}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  maxLength={2000}
                  rows={1}
                  placeholder={`שאל את ${profile.agentName} כל שאלה על התקציב שלך...`}
                  className="w-full min-h-[46px] max-h-32 px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200/90 text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 resize-none transition-all"
                />
                {inputText.length > 1500 && (
                  <span
                    dir="ltr"
                    className="absolute left-3 bottom-1.5 text-[10px] font-bold text-slate-400 tabular-nums"
                  >
                    {inputText.length}/2000
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={isSending || !inputText.trim()}
                aria-label="שלח הודעה"
                className="c2s-btn-tap min-w-[48px] min-h-[46px] px-4 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-1.5 shrink-0 focus-visible:ring-2 focus-visible:ring-blue-500/40 outline-none"
              >
                <Send size={17} />
                <span className="hidden sm:inline">שלח</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Security & External AI Consent Modal */}
      {isSecurityModalOpen && profile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-security-modal-title"
          className="c2s-modal-overlay c2s-modal-sheet fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/55 backdrop-blur-xs c2s-modal-backdrop-in"
        >
          <div className="c2s-modal-card bg-white border border-slate-200/90 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 c2s-modal-sheet-in">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/80 flex items-center justify-center shrink-0">
                  <ShieldAlert size={20} />
                </div>
                <div>
                  <h3
                    id="ai-security-modal-title"
                    className="text-base font-black text-slate-900"
                  >
                    אבטחת מידע ושיתוף AI חיצוני
                  </h3>
                  <p className="text-xs text-slate-500">שליטה מלאה בהסכמת הפרטיות שלך</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSecurityModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 flex items-center justify-center cursor-pointer"
                aria-label="סגור חלון"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200/80 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">אישור פעיל להעברת מידע מוצפנת</p>
                {profile.consentAcceptedAt && (
                  <p className="text-[11px] text-emerald-700 tabular-nums">
                    אושר בתאריך:{' '}
                    <span dir="ltr">
                      {new Date(profile.consentAcceptedAt).toLocaleDateString('he-IL')}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p className="font-bold text-slate-900">סיכום הנתונים שנשלחים לצורך תשובה:</p>
              <ul className="list-disc list-inside space-y-1 pr-1 text-slate-600">
                <li>הודעות השיחה שלך עם {profile.agentName}.</li>
                <li>
                  סיכום מספרי לחודש {snapshot.monthLabel}: הכנסות (₪
                  {snapshot.totalIncome.toLocaleString('he-IL')}), הוצאות (₪
                  {snapshot.totalExpenses.toLocaleString('he-IL')}), קטגוריות מובילות ויעדים.
                </li>
                <li>
                  רשימת התנועות מ-3 החודשים האחרונים: תאריך, בית עסק, סכום וקטגוריה.
                </li>
                <li>
                  הלוואה ותיק השקעות אם הזנת, והדברים שביקשת שאזכור.
                </li>
                <li>
                  <strong>ללא מידע מזהה רגיש:</strong> ללא אימייל, סיסמה, טלפון או פרטי אשראי.
                </li>
              </ul>
              <Link
                href="/privacy"
                onClick={() => setIsSecurityModalOpen(false)}
                className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline pt-1"
              >
                <span>לצפייה במדיניות הפרטיות המלאה</span>
                <ExternalLink size={12} />
              </Link>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleRevokeConsent}
                className="c2s-btn-tap w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-bold transition-colors cursor-pointer"
              >
                בטל אישור והפסק שיתוף AI
              </button>
              <button
                type="button"
                onClick={() => setIsSecurityModalOpen(false)}
                className="c2s-btn-tap w-full sm:flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                הבנתי, סגור
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AiAdvisorPage() {
  const { user } = useAuth();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!isClient) {
    return (
      <div className="w-full max-w-5xl mx-auto p-4 md:p-8 space-y-5 pb-28 md:pb-10" dir="rtl">
        <div className="h-16 bg-white rounded-2xl border border-slate-200/80 animate-pulse" />
        <div className="h-64 bg-white rounded-3xl border border-slate-200/80 animate-pulse" />
      </div>
    );
  }

  const scopeKey = user?.uid || 'guest';
  return <AiAdvisorWorkspace key={scopeKey} scopeKey={scopeKey} />;
}
