'use client';

/**
 * Full-screen chat with the AI advisor. One scroll area (the messages); the header and the
 * composer stay put. Rendered into <body> so no page wrapper can shift or scroll it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { AlertTriangle, ArrowUp, ChevronRight, Info, Lock, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { AdvisorActionCard, AdvisorMemoryPanel, WeeklySummaryCard } from '@/components/AdvisorExtras';
import type { AdvisorAction, ChatMessage, SanitizedFinancialSnapshot } from '@/lib/aiAdvisorService';
import type { WeeklySummary } from '@/lib/weeklySummary';

interface Props {
  agentName: string;
  personaTitle: string;
  avatar: React.ReactNode;
  messages: ChatMessage[];
  quickPrompts: string[];
  snapshot: SanitizedFinancialSnapshot;
  weekly: WeeklySummary | null;
  memory: string[];
  onMemoryChange: (next: string[]) => void;
  pendingAction: AdvisorAction | null;
  onApproveAction: () => void;
  onDismissAction: () => void;
  isSending: boolean;
  streamingText: string;
  error: string | null;
  onClearError: () => void;
  inputText: string;
  onInputChange: (value: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onSend: (text?: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onReset: () => void;
  onEdit: () => void;
  onSecurity: () => void;
}

const iconButton =
  'c2s-btn-tap w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer';

const money = (n: number) => `${n < 0 ? '-' : ''}₪${Math.abs(n).toLocaleString('he-IL')}`;

export default function AdvisorChatScreen(props: Props) {
  const { messages, streamingText, isSending, inputText, inputRef } = props;
  const [showInfo, setShowInfo] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const hasUserMessage = messages.some((m) => m.role === 'user');

  // The page behind must not scroll
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Follow new text only while the user is at the bottom, so reading back is not interrupted
  useEffect(() => {
    if (messages[messages.length - 1]?.role === 'user') stickToBottom.current = true;
    const feed = feedRef.current;
    if (feed && stickToBottom.current) feed.scrollTop = feed.scrollHeight;
  }, [messages, streamingText, isSending, props.pendingAction]);

  // Composer grows with the text
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [inputText, inputRef]);

  return createPortal(
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex flex-col bg-white pt-[env(safe-area-inset-top)]"
      style={{ bottom: 'var(--c2s-kb, 0px)' }}
    >
      <header className="shrink-0 border-b border-slate-100">
        <div className="w-full max-w-3xl mx-auto flex items-center gap-1 px-2 py-1.5">
          <Link href="/" aria-label="חזרה לדאשבורד" className={iconButton}>
            <ChevronRight size={22} />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-black text-slate-900 truncate">{props.agentName}</h1>
            <p className="text-[11px] text-slate-500 truncate">{props.personaTitle} • יועץ AI</p>
          </div>
          <button type="button" aria-label="שיחה חדשה" title="שיחה חדשה" onClick={props.onReset} className={iconButton}>
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            aria-label="פרטים והגדרות"
            title="פרטים והגדרות"
            aria-expanded={showInfo}
            onClick={() => setShowInfo((v) => !v)}
            className={iconButton}
          >
            {showInfo ? <X size={19} /> : <Info size={19} />}
          </button>
        </div>
      </header>

      {showInfo && (
        <div className="shrink-0 max-h-[55%] overflow-y-auto border-b border-slate-100 bg-slate-50">
          <div className="w-full max-w-3xl mx-auto p-3 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['הכנסות', props.snapshot.totalIncome],
                ['הוצאות', props.snapshot.totalExpenses],
                ['יתרה נטו', props.snapshot.netSavings],
              ].map(([label, value]) => (
                <div key={label as string} className="bg-white border border-slate-200/90 rounded-2xl py-2">
                  <span className="block text-[11px] font-bold text-slate-500">{label}</span>
                  <span dir="ltr" className="text-sm font-black text-slate-900 tabular-nums">
                    {money(value as number)}
                  </span>
                </div>
              ))}
            </div>
            {props.weekly && <WeeklySummaryCard summary={props.weekly} />}
            <AdvisorMemoryPanel notes={props.memory} onChange={props.onMemoryChange} />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={props.onEdit}
                className="c2s-btn-tap flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <SlidersHorizontal size={14} /> שם ואופי
              </button>
              <button
                type="button"
                onClick={props.onSecurity}
                className="c2s-btn-tap flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Lock size={14} /> אבטחה ופרטיות
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        ref={feedRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
      >
        <div className="w-full max-w-3xl mx-auto px-4 py-5 space-y-5">
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-3xl bg-slate-100 px-4 py-2.5 text-[15px] leading-relaxed text-slate-900 whitespace-pre-wrap break-words">
                  {msg.content}
                </p>
              </div>
            ) : (
              <div key={msg.id} className="flex items-start gap-3">
                {props.avatar}
                <p className="flex-1 min-w-0 pt-1 text-[15px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                  {msg.content}
                </p>
              </div>
            )
          )}

          {isSending && (
            <div className="flex items-start gap-3">
              {props.avatar}
              {streamingText ? (
                <p className="flex-1 min-w-0 pt-1 text-[15px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                  {streamingText}
                </p>
              ) : (
                <span className="pt-3 flex gap-1" role="status" aria-label={`${props.agentName} כותב`}>
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      className="w-2 h-2 rounded-full bg-slate-400 animate-pulse"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </span>
              )}
            </div>
          )}

          {props.pendingAction && (
            <AdvisorActionCard
              action={props.pendingAction}
              onApprove={props.onApproveAction}
              onDismiss={props.onDismissAction}
            />
          )}
        </div>
      </div>

      <div className="shrink-0 w-full max-w-3xl mx-auto px-3 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-2">
        {!hasUserMessage && !isSending && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {props.quickPrompts.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => props.onSend(text)}
                className="c2s-btn-tap shrink-0 min-h-[40px] px-3.5 rounded-full border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {text}
              </button>
            ))}
          </div>
        )}

        {props.error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800">
            <AlertTriangle size={15} className="shrink-0" />
            <span className="flex-1">{props.error}</span>
            <button type="button" onClick={props.onClearError} aria-label="סגור שגיאה" className="p-1 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            props.onSend();
          }}
          className="flex items-end gap-2 rounded-[28px] border border-slate-200 bg-slate-50 p-1.5 focus-within:border-blue-400"
        >
          <textarea
            ref={inputRef}
            value={inputText}
            onChange={(e) => props.onInputChange(e.target.value)}
            onKeyDown={props.onKeyDown}
            maxLength={2000}
            rows={1}
            placeholder={`שאל את ${props.agentName}...`}
            className="flex-1 min-w-0 resize-none !bg-transparent !border-0 !shadow-none px-3 py-2.5 text-base text-slate-900 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || !inputText.trim()}
            aria-label="שלח הודעה"
            className="c2s-btn-tap w-11 h-11 shrink-0 flex items-center justify-center rounded-full bg-blue-600 text-white cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
          >
            <ArrowUp size={20} />
          </button>
        </form>
        <p className="text-center text-[10px] text-slate-400">היועץ הוא AI ועלול לטעות. אין זה ייעוץ השקעות.</p>
      </div>
    </div>,
    document.body
  );
}
