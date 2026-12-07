'use client';

import { useEffect } from 'react';

/**
 * iOS Safari / WKWebView keep the layout viewport (and 100dvh) at full height when the
 * on-screen keyboard opens; only window.visualViewport shrinks. Anything pinned to the
 * bottom of a `position: fixed` modal therefore ends up under the keyboard.
 *
 * This watcher publishes the hidden height as the CSS variable `--c2s-kb` on <html>,
 * which `.c2s-modal-overlay` / `.c2s-modal-card` in globals.css use to stay above it.
 * It also scrolls a focused field inside a modal back into view once the keyboard opens.
 */
export default function ViewportInsetWatcher() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;

    const update = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      const hidden = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      // Ignore tiny differences (URL bar collapsing etc.).
      root.style.setProperty('--c2s-kb', hidden > 80 ? `${hidden}px` : '0px');

      const active = document.activeElement as HTMLElement | null;
      if (hidden > 80 && active && active.closest('.c2s-modal-overlay')) {
        requestAnimationFrame(() => active.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      }
    };

    // Read visualViewport lazily on each event so a replaced object (tests) is honoured.
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    update();

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return null;
}
