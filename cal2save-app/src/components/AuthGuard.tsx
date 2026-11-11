'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isAuthPage = pathname === '/auth' || pathname?.startsWith('/auth');

  useEffect(() => {
    if (!loading) {
      if (!user) {
        // Not logged in -> redirect to /auth
        if (!isAuthPage) {
          router.replace('/auth');
        }
      } else {
        // User is logged in -> if on /auth, redirect to dashboard
        if (isAuthPage) {
          router.replace('/');
        }
      }
    }
  }, [user, loading, isAuthPage, router]);

  // While resolving auth state or redirecting, hold silently
  if (loading) {
    return null;
  }

  // Not logged in and not on /auth
  if (!user && !isAuthPage) {
    return null;
  }

  // Logged in, but still on auth page
  if (user && isAuthPage) {
    return null;
  }

  return <>{children}</>;
}

