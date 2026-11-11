'use client';

import React, { useState, useEffect } from 'react';
import { triggerHaptic } from '@/lib/haptics';

export interface SplashScreenProps {
  onDismiss?: () => void;
  celebrationTitle?: string;
  celebrationSubtitle?: string;
  celebrationGoalName?: string;
  autoDismissMs?: number;
}

/* ─────────────────────────────────────────────────────────────────────────────
   CAL2SAVE SPLASH SCREEN ANIMATION
   ─────────────────────────────────────────────────────────────────────────────
   0   –  500 ms  : Piggy bank appears with smooth bounce scale
   500 – 1 800 ms : Piggy shakes intensely
   1 800 – 2 300 ms : Pig shatters into pieces, gold coins fly out
   2 300 – 3 500 ms : "Cal2Save" typography revealed with glow + tagline
   3 500 – 4 200 ms : Entire splash screen fades out seamlessly
   ───────────────────────────────────────────────────────────────────────────── */

// ── Shard definitions (splits the piggy image into animated fragments) ────────
const SHARDS = [
  { id: 0, clip: 'polygon(0% 0%, 50% 0%, 35% 52%, 0% 42%)',           tx: -140, ty: -110, rot: -45 },
  { id: 1, clip: 'polygon(50% 0%, 100% 0%, 100% 36%, 46% 46%)',       tx:  150, ty:  -95, rot:  40 },
  { id: 2, clip: 'polygon(0% 42%, 35% 52%, 25% 100%, 0% 100%)',       tx: -155, ty:  115, rot: -60 },
  { id: 3, clip: 'polygon(46% 46%, 100% 36%, 100% 100%, 55% 100%)',   tx:  165, ty:  120, rot:  55 },
  { id: 4, clip: 'polygon(28% 50%, 52% 46%, 60% 100%, 22% 100%)',     tx:   15, ty:  170, rot:  12 },
  { id: 5, clip: 'polygon(28% 10%, 70% 10%, 48% 48%, 28% 50%)',       tx:    0, ty: -170, rot:  -5 },
];

// ── Coin burst definitions ───────────────────────────────────────────────────
const COINS = [
  { id: 0,  angle:  -85, dist: 175, delay: 0.00, color: '#FFD700' },
  { id: 1,  angle:  -52, dist: 215, delay: 0.04, color: '#FFC107' },
  { id: 2,  angle:  -18, dist: 195, delay: 0.08, color: '#FFD700' },
  { id: 3,  angle:   12, dist: 225, delay: 0.02, color: '#F9A825' },
  { id: 4,  angle:   47, dist: 188, delay: 0.06, color: '#FFD700' },
  { id: 5,  angle:   82, dist: 208, delay: 0.03, color: '#FFC107' },
  { id: 6,  angle:  114, dist: 178, delay: 0.07, color: '#FFD700' },
  { id: 7,  angle:  143, dist: 218, delay: 0.01, color: '#F9A825' },
  { id: 8,  angle:  172, dist: 198, delay: 0.05, color: '#FFD700' },
  { id: 9,  angle: -113, dist: 183, delay: 0.09, color: '#FFC107' },
  { id: 10, angle: -143, dist: 212, delay: 0.02, color: '#FFD700' },
  { id: 11, angle: -168, dist: 202, delay: 0.06, color: '#F9A825' },
];

type Phase = 'appear' | 'shake' | 'shatter' | 'reveal' | 'fadeout';

const SPLASH_SESSION_KEY = 'cal2save_splash_shown_v1';
let startupSplashShownInMemory = false;

export default function SplashScreen({
  onDismiss,
  celebrationTitle,
  celebrationSubtitle,
  celebrationGoalName,
  autoDismissMs = celebrationTitle ? 6500 : 4250,
}: SplashScreenProps = {}) {
  const isCelebration = Boolean(celebrationTitle);
  const [shouldRender, setShouldRender] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [phase, setPhase] = useState<Phase>('appear');

  const dismiss = () => {
    setDismissed(true);
    onDismiss?.();
  };

  useEffect(() => {
    if (!isCelebration) {
      if (startupSplashShownInMemory) {
        return;
      }
      try {
        if (window.sessionStorage.getItem(SPLASH_SESSION_KEY) === '1') {
          startupSplashShownInMemory = true;
          return;
        }
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
      } catch {
        // Ignore sessionStorage errors in restricted webviews
      }
      startupSplashShownInMemory = true;
    }

    setShouldRender(true);
    setDismissed(false);
    setPhase('appear');

    const schedule: Array<{ name: Phase; after: number; haptic?: 'medium' | 'success' }> = [
      { name: 'shake',   after:  450, haptic: 'medium' },
      { name: 'shatter', after: 1700, haptic: 'success' },
      { name: 'reveal',  after: 2200 },
    ];

    if (autoDismissMs > 0) {
      schedule.push({ name: 'fadeout', after: autoDismissMs - 750 });
    }

    const timers = schedule.map(({ name, after, haptic }) =>
      setTimeout(() => {
        setPhase(name);
        if (haptic) triggerHaptic(haptic);
      }, after),
    );

    let dismissTimer: NodeJS.Timeout | undefined;
    if (autoDismissMs > 0) {
      dismissTimer = setTimeout(() => {
        setDismissed(true);
        onDismiss?.();
      }, autoDismissMs);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        setDismissed(true);
        onDismiss?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      timers.forEach(clearTimeout);
      if (dismissTimer) clearTimeout(dismissTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [autoDismissMs, isCelebration, celebrationTitle]);

  if (!shouldRender || dismissed) return null;

  const isShaking   = phase === 'shake';
  const isShattered = phase === 'shatter' || phase === 'reveal' || phase === 'fadeout';
  const showText    = phase === 'reveal'  || phase === 'fadeout';
  const isFadeOut   = phase === 'fadeout';

  return (
    <div
      onClick={dismiss}
      className="fixed inset-0 z-[99999] flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer"
      style={{
        background: 'linear-gradient(160deg, #fff7ee 0%, #f0f9ff 50%, #f5fff8 100%)',
        animation: isFadeOut
          ? 'splashFadeOut 0.75s cubic-bezier(0.4,0,1,1) forwards'
          : undefined,
      }}
    >
      {/* Ambient background glow */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center" aria-hidden="true">
        <div
          className="w-[480px] h-[480px] rounded-full blur-3xl opacity-30"
          style={{ background: 'radial-gradient(circle, rgba(255,200,215,0.7) 0%, rgba(21,101,192,0.12) 60%, transparent 75%)' }}
        />
      </div>

      {/* ── Central Scene ─────────────────────────────────────────────── */}
      <div
        className="relative flex items-center justify-center"
        style={{ width: 340, height: 300 }}
      >
        {/* Whole Piggy Bank (visible before shatter) */}
        {!isShattered && (
          <div
            className="absolute flex items-center justify-center pointer-events-none"
            style={{
              width: 250,
              height: 195,
              animation: isShaking
                ? 'pigShake 0.11s linear infinite'
                : 'pigAppear 0.5s cubic-bezier(0.34,1.56,0.64,1) forwards',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/piggy.png"
              alt="חזיר חסכון"
              className="w-full h-full object-contain pointer-events-none select-none drop-shadow-md"
              draggable={false}
            />
          </div>
        )}

        {/* Shattered Shards (fly out on shatter) */}
        {isShattered && SHARDS.map(({ id, clip, tx, ty, rot }) => (
          <div
            key={id}
            aria-hidden="true"
            className="absolute pointer-events-none"
            style={{
              width: 250,
              height: 195,
              clipPath: clip,
              animation: `shardFly 0.65s cubic-bezier(0.25,0.46,0.45,0.94) ${id * 0.03}s forwards`,
              '--tx': `${tx}px`,
              '--ty': `${ty}px`,
              '--rot': `${rot}deg`,
            } as React.CSSProperties}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/piggy.png"
              alt=""
              className="w-full h-full object-contain pointer-events-none select-none"
              draggable={false}
            />
          </div>
        ))}

        {/* Bursting Coins */}
        {isShattered && COINS.map(({ id, angle, dist, delay, color }) => {
          const rad = (angle * Math.PI) / 180;
          const tx = Math.cos(rad) * dist;
          const ty = Math.sin(rad) * dist;
          return (
            <div
              key={id}
              aria-hidden="true"
              className="absolute rounded-full border-2"
              style={{
                width: 24,
                height: 24,
                background: `radial-gradient(circle at 35% 35%, ${color}, #a0720a)`,
                borderColor: '#a0720a',
                boxShadow: '0 2px 6px rgba(0,0,0,0.28)',
                animation: `coinFly 0.75s cubic-bezier(0.25,0.46,0.45,0.94) ${delay}s forwards`,
                '--tx': `${tx}px`,
                '--ty': `${ty}px`,
              } as React.CSSProperties}
            />
          );
        })}

        {/* Cal2Save Full Brand Typography (revealed with smooth bloom for regular splash) */}
        {showText && !celebrationTitle && (
          <div
            className="absolute flex items-center justify-center font-bold tracking-tight"
            style={{
              fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
              fontSize: 66,
              animation: 'c2sReveal 0.65s cubic-bezier(0.16,1,0.3,1) forwards',
            }}
            dir="ltr"
          >
            <span style={{ color: '#2E8B57', textShadow: '0 0 28px rgba(46,139,87,0.45)' }}>Cal</span>
            <span style={{ color: '#111111', margin: '0 3px' }}>2</span>
            <span style={{ color: '#1565C0', textShadow: '0 0 28px rgba(21,101,192,0.45)' }}>Save</span>
          </div>
        )}

        {/* Goal Reached Celebration Scene */}
        {showText && celebrationTitle && (
          <div 
            className="absolute flex flex-col items-center justify-center text-center px-4 z-20 w-80 sm:w-96"
            style={{ animation: 'c2sReveal 0.65s cubic-bezier(0.16,1,0.3,1) forwards' }}
            dir="rtl"
          >
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-3xl bg-gradient-to-tr from-amber-400 to-yellow-300 text-white flex items-center justify-center text-2xl sm:text-3xl shadow-xl shadow-amber-400/40 mb-3 animate-bounce">
              🏆
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-tight mb-2">
              {celebrationTitle}
            </h1>
            {celebrationGoalName && (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs sm:text-sm font-black mb-2 shadow-xs">
                <span>🎯</span>
                <span>{celebrationGoalName}</span>
              </div>
            )}
            {celebrationSubtitle && (
              <p className="text-xs sm:text-sm text-slate-600 font-semibold mb-4">
                {celebrationSubtitle}
              </p>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
              className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 via-teal-600 to-blue-600 hover:from-emerald-700 hover:to-blue-700 active:scale-95 text-white font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-emerald-500/25 transition-all cursor-pointer"
            >
              איזה כיף! 🎉
            </button>
          </div>
        )}
      </div>

      {/* Brand Tagline (only shown in regular splash) */}
      {showText && !celebrationTitle && (
        <div
          className="mt-3 flex items-center gap-2 text-sm font-medium text-slate-500 bg-white/90 px-5 py-2 rounded-full border border-slate-200/80 shadow-sm"
          style={{ animation: 'splashTaglineIn 0.5s 0.2s cubic-bezier(0.16,1,0.3,1) both' }}
        >
          <span style={{ color: '#2E8B57' }} className="font-bold">חכם</span>
          <span className="text-slate-300">•</span>
          <span style={{ color: '#111111' }} className="font-bold">מהיר</span>
          <span className="text-slate-300">•</span>
          <span style={{ color: '#1565C0' }} className="font-bold">חסכוני</span>
        </div>
      )}

      {/* Keyframe Styles */}
      <style>{`
        @keyframes pigAppear {
          from { transform: scale(0.2) rotate(-8deg); opacity: 0; }
          to   { transform: scale(1)   rotate(0deg);  opacity: 1; }
        }

        @keyframes pigShake {
          0%   { transform: translate(0,    0)    rotate(0deg);  }
          12%  { transform: translate(-7px, -4px) rotate(-5deg); }
          25%  { transform: translate( 8px,  3px) rotate( 6deg); }
          37%  { transform: translate(-9px,  5px) rotate(-7deg); }
          50%  { transform: translate(10px, -4px) rotate( 8deg); }
          62%  { transform: translate(-11px, 6px) rotate(-9deg); }
          75%  { transform: translate(12px, -5px) rotate(10deg); }
          87%  { transform: translate(-8px,  4px) rotate(-6deg); }
          100% { transform: translate(0,    0)    rotate(0deg);  }
        }

        @keyframes shardFly {
          from { transform: translate(0, 0) rotate(0deg); opacity: 1; }
          to   { transform: translate(var(--tx), var(--ty)) rotate(var(--rot)); opacity: 0; }
        }

        @keyframes coinFly {
          0%   { transform: translate(0, 0) scale(0.4) rotate(0deg);                             opacity: 1; }
          55%  { transform: translate(calc(var(--tx)*0.65), calc(var(--ty)*0.65)) scale(1.3) rotate(200deg); opacity: 1; }
          100% { transform: translate(var(--tx), var(--ty)) scale(0.6) rotate(380deg);            opacity: 0; }
        }

        @keyframes c2sReveal {
          from { transform: scale(0.55); opacity: 0; filter: blur(10px); }
          to   { transform: scale(1);    opacity: 1; filter: blur(0px);  }
        }

        @keyframes splashTaglineIn {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0);    }
        }

        @keyframes splashFadeOut {
          from { opacity: 1; }
          to   { opacity: 0; pointer-events: none; }
        }
      `}</style>
    </div>
  );
}
