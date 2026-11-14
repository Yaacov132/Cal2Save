'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextType {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  toggleTheme: () => void;
  setThemePreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  preference: 'system',
  resolvedTheme: 'light',
  toggleTheme: () => {},
  setThemePreference: () => {},
});

const STORAGE_KEY = 'color-scheme';

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyThemeToDOM(pref: ThemePreference, resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null;

  if (meta) {
    meta.content = pref === 'system' ? 'light dark' : pref;
  }

  if (resolved === 'dark') {
    root.classList.add('dark');
    root.setAttribute('data-theme', 'dark');
  } else {
    root.classList.remove('dark');
    root.setAttribute('data-theme', 'light');
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  if (themeColorMeta) {
    themeColorMeta.content = resolved === 'dark' ? '#0f172a' : '#2563eb';
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light');

  // Read initial state from localStorage / system preference
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'dark' || stored === 'light') {
        setPreference(stored);
        setResolvedTheme(stored);
        applyThemeToDOM(stored, stored);
      } else {
        const sys = getSystemTheme();
        setPreference('system');
        setResolvedTheme(sys);
        applyThemeToDOM('system', sys);
      }
    } catch {
      const sys = getSystemTheme();
      applyThemeToDOM('system', sys);
    }
  }, []);

  // Listen to OS color-scheme changes AND cross-tab storage events
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleMediaChange = (e: MediaQueryListEvent) => {
      setPreference((currentPref) => {
        // Only follow OS changes when not explicitly overridden in localStorage
        if (currentPref === 'system') {
          const nextResolved: ResolvedTheme = e.matches ? 'dark' : 'light';
          setResolvedTheme(nextResolved);
          applyThemeToDOM('system', nextResolved);
        }
        return currentPref;
      });
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const newVal = e.newValue;
      if (newVal === 'dark' || newVal === 'light') {
        setPreference(newVal);
        setResolvedTheme(newVal);
        applyThemeToDOM(newVal, newVal);
      } else {
        const sys = getSystemTheme();
        setPreference('system');
        setResolvedTheme(sys);
        applyThemeToDOM('system', sys);
      }
    };

    mediaQuery.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      mediaQuery.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    const nextResolved: ResolvedTheme = pref === 'system' ? getSystemTheme() : pref;
    setPreference(pref);
    setResolvedTheme(nextResolved);
    applyThemeToDOM(pref, nextResolved);

    try {
      if (pref === 'system') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, pref);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  // Two-state toggle following modern-web-guidance (dark-mode-toggle):
  // 1. Target scheme = opposite of the currently rendered scheme.
  // 2. If target differs from current system preference, store it literally.
  // 3. If target matches current system preference, remove the stored value and set meta to "light dark".
  const toggleTheme = useCallback(() => {
    const target: ResolvedTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    const sys = getSystemTheme();

    setResolvedTheme(target);

    try {
      if (target === sys) {
        setPreference('system');
        localStorage.removeItem(STORAGE_KEY);
        applyThemeToDOM('system', target);
      } else {
        setPreference(target);
        localStorage.setItem(STORAGE_KEY, target);
        applyThemeToDOM(target, target);
      }
    } catch {
      setPreference(target);
      applyThemeToDOM(target, target);
    }
  }, [resolvedTheme]);

  return (
    <ThemeContext.Provider value={{ preference, resolvedTheme, toggleTheme, setThemePreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
