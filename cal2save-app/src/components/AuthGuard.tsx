'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, pendingInitialVerification } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isAuthPage = pathname === '/auth' || pathname?.startsWith('/auth');
  const isVerifyEmailPage = pathname === '/verify-email' || pathname?.startsWith('/verify-email');

  // QA-only: lets the isolated Playwright UI checks (cal2save-app/e2e) render pages
  // without a real account. Both conditions are inlined at build time, so in a
  // production build (NODE_ENV=production) this is always false and is stripped.
  const qaBypass =
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_QA_BYPASS_AUTH === '1';

  useEffect(() => {
    if (qaBypass) return;
    if (!loading) {
      if (!user) {
        // Not logged in -> redirect to /auth
        if (!isAuthPage) {
          router.replace('/auth');
        }
      } else {
        // User is logged in -> if on /auth and NOT completing initial registration verification, redirect to dashboard
        if (isAuthPage && !pendingInitialVerification) {
          const target = user.isAdvisor ? '/advisor' : '/';
          router.replace(target);
          const fallbackTimer = setTimeout(() => {
            if (typeof window !== 'undefined' && window.location.pathname.startsWith('/auth')) {
              window.location.replace(target);
            }
          }, 1200);
          return () => clearTimeout(fallbackTimer);
        }
      }
    }
  }, [user, loading, isAuthPage, isVerifyEmailPage, pendingInitialVerification, router, qaBypass]);

  if (qaBypass) return <>{children}</>;

  // While resolving auth state or redirecting, show a lightweight loader instead of a blank white screen
  if (loading || (!user && !isAuthPage) || (user && isAuthPage && !pendingInitialVerification)) {
    return (
      <div className="w-full min-h-full flex items-center justify-center p-6" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-bold">טוען...</span>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

