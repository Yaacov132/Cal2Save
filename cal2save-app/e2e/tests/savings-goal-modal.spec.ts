import { test, expect, gotoApp, isTappable, overlaps, simulateKeyboard } from './fixtures';

// Bug report: "flight savings-goal modal can't scroll down to the confirm button" (iPhone).
test.describe('Savings goal modal (יעד חיסכון)', () => {
  test.beforeEach(async ({ app }) => {
    await gotoApp(app, '/savings');
    await app.getByRole('button', { name: /הוסף יעד חיסכון/ }).first().click();
    await expect(app.getByText('יעד חיסכון חדש')).toBeVisible();
  });

  test('is announced as a modal dialog', async ({ app }) => {
    const dialog = app.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  test('save button can be reached and tapped', async ({ app }) => {
    const save = app.getByRole('button', { name: 'שמור יעד' });
    const res = await isTappable(save);
    expect(res.reason).toBe('');
  });

  test('save button can be reached while the keyboard is open', async ({ app }) => {
    await app.getByPlaceholder(/תיק השקעות/).click();
    await simulateKeyboard(app, 260);
    const save = app.getByRole('button', { name: 'שמור יעד' });
    const res = await isTappable(save);
    expect(res.reason).toBe('');
  });

  test('bottom navigation is hidden while the modal is open', async ({ app }) => {
    const nav = app.locator('.mobile-bottom-nav');
    await expect(nav).toBeHidden();
  });

  test('month picker stays inside the form and does not overlap other fields', async ({ app }) => {
    const dialog = app.getByRole('dialog');
    const month = dialog.locator('input[type="month"]');
    const card = await app.locator('input[type="month"]').evaluate((el) => {
      const r = el.getBoundingClientRect();
      const p = el.parentElement!.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { left: r.left, right: r.right, pl: p.left, pr: p.right, minWidth: cs.minWidth };
    });
    expect(card.left).toBeGreaterThanOrEqual(card.pl - 1);
    expect(card.right).toBeLessThanOrEqual(card.pr + 1);
    // iOS gives native date/month inputs an intrinsic min-width; it must be reset.
    expect(card.minWidth).toBe('0px');
    expect(await overlaps(app, 'input, button, label', dialog)).toEqual([]);
    await expect(month).toBeVisible();
  });

  test('page behind the modal does not scroll horizontally', async ({ app }) => {
    const overflow = await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
