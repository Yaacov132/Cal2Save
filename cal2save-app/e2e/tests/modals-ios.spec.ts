import { test, expect, gotoApp, isTappable, overlaps, simulateKeyboard } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * The same iPhone checks for the modals people hit most. Each case opens a modal
 * from a real page and checks: confirm button tappable (with and without keyboard),
 * bottom nav hidden, date fields inside their column and not overlapping neighbours.
 */
type Case = {
  name: string;
  path: string;
  open: (p: Page) => Promise<void>;
  confirm: RegExp;
  focus: (p: Page) => Promise<void>;
};

const cases: Case[] = [
  {
    name: 'travel: new trip (טיסה / יעד טיול חדש)',
    path: '/travel',
    open: async (p) => { await p.getByRole('button', { name: /פתח תקציב טיול ראשון/ }).click(); },
    confirm: /פתיחת ארנק טיול/,
    focus: async (p) => { await p.getByPlaceholder(/יפן/).click(); },
  },
  {
    name: 'add transaction sheet (+)',
    path: '/',
    open: async (p) => { await p.getByRole('button', { name: 'הוסף תנועה', exact: true }).click(); },
    confirm: /שמור (הוצאה|הכנסה)/,
    focus: async (p) => { await p.getByRole('dialog').locator('input').first().click(); },
  },
  {
    name: 'savings: new goal',
    path: '/savings',
    open: async (p) => { await p.getByRole('button', { name: /הוסף יעד חיסכון/ }).first().click(); },
    confirm: /שמור יעד/,
    focus: async (p) => { await p.getByPlaceholder(/תיק השקעות/).click(); },
  },
];

for (const c of cases) {
  test.describe(c.name, () => {
    test.beforeEach(async ({ app }) => {
      await gotoApp(app, c.path);
      await c.open(app);
      await expect(app.getByRole('dialog').last()).toBeVisible();
    });

    test('confirm button is tappable', async ({ app }) => {
      const res = await isTappable(app.getByRole('button', { name: c.confirm }).last());
      expect(res.reason).toBe('');
    });

    test('confirm button is tappable with the keyboard open', async ({ app }) => {
      await c.focus(app);
      await simulateKeyboard(app, 260);
      const res = await isTappable(app.getByRole('button', { name: c.confirm }).last());
      expect(res.reason).toBe('');
    });

    test('bottom nav is hidden and the page behind does not scroll', async ({ app }) => {
      await expect(app.locator('.mobile-bottom-nav')).toBeHidden();
      const overflowY = await app.locator('.c2s-main-scroll').evaluate((e) => getComputedStyle(e).overflowY);
      expect(overflowY).toBe('hidden');
    });

    test('date fields stay inside their column and do not overlap', async ({ app }) => {
      const dialog = app.getByRole('dialog').last();
      const dates = dialog.locator('input[type="date"], input[type="month"], input[type="time"], input[type="datetime-local"]');
      const n = await dates.count();
      for (let i = 0; i < n; i++) {
        const box = await dates.nth(i).evaluate((el) => {
          const r = el.getBoundingClientRect();
          const p = el.parentElement!.getBoundingClientRect();
          return { l: r.left, r: r.right, pl: p.left, pr: p.right, mw: getComputedStyle(el).minWidth };
        });
        expect(box.l, `date #${i} left edge`).toBeGreaterThanOrEqual(box.pl - 1);
        expect(box.r, `date #${i} right edge`).toBeLessThanOrEqual(box.pr + 1);
        expect(box.mw, `date #${i} min-width (iOS intrinsic width reset)`).toBe('0px');
      }
      expect(await overlaps(app, 'input:not([type="file"]):not(.sr-only):not(.hidden), select, textarea', dialog)).toEqual([]);
    });
  });
}
