import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Static gate (no browser): every full-screen overlay in src/ must use the iOS-safe
 * modal primitives from globals.css and be announced as a modal dialog.
 * Catches new modals that copy the old `fixed inset-0 … max-h-[92vh]` pattern.
 */
const SRC = join(__dirname, '..', '..', 'src');
// Full-screen layers that are not dialogs.
const ALLOW = [
  'app/layout.tsx',                 // decorative background orbs
  'components/Sidebar.tsx',         // drawer backdrop
  'components/SplashScreen.tsx',    // splash / celebration
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) ? [p] : [];
  });
}

type Overlay = { file: string; line: number; snippet: string };
function overlays(): Overlay[] {
  const out: Overlay[] = [];
  for (const f of walk(SRC)) {
    const lines = readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((l, i) => {
      if (/className=.*\bfixed inset-0\b/.test(l)) {
        out.push({ file: relative(SRC, f).split(String.fromCharCode(92)).join('/'), line: i + 1, snippet: lines.slice(Math.max(0, i - 4), i + 11).join('\n') });
      }
    });
  }
  return out;
}

const isAllowed = (o: Overlay) => ALLOW.includes(o.file);

test('every modal overlay uses c2s-modal-overlay', () => {
  const bad = overlays().filter((o) => !isAllowed(o) && !o.snippet.includes('c2s-modal-overlay'));
  expect(bad.map((o) => `${o.file}:${o.line}`)).toEqual([]);
});

test('every modal overlay has a c2s-modal-card or c2s-modal-panel child', () => {
  const bad = overlays().filter((o) => !isAllowed(o) && !/c2s-modal-(card|panel)/.test(o.snippet));
  expect(bad.map((o) => `${o.file}:${o.line}`)).toEqual([]);
});

test('every modal overlay is announced as role="dialog" aria-modal="true"', () => {
  const bad = overlays().filter((o) => !isAllowed(o) && !(o.snippet.includes('role="dialog"') && o.snippet.includes('aria-modal="true"')));
  expect(bad.map((o) => `${o.file}:${o.line}`)).toEqual([]);
});
