import { test, expect, gotoApp, isTappable } from './fixtures';

// Overlapping layers: the periodic-reminder banner (appears 2.5s after load) vs. the bottom nav and its "+" button.
test('reminder banner does not cover the bottom nav or the + button', async ({ app }) => {
  await gotoApp(app, '/savings');
  const banner = app.getByText('תזכורת דו-יומית');
  await expect(banner).toBeVisible({ timeout: 20_000 });
  await app.waitForTimeout(600); // slide-in animation

  const fab = app.getByRole('button', { name: 'הוסף תנועה', exact: true });
  expect((await isTappable(fab)).reason).toBe('');

  const gap = await app.evaluate(() => {
    const t = Array.from(document.querySelectorAll('body div.fixed')).find((e) => e.textContent?.includes('תזכורת דו-יומית'))!;
    const f = document.querySelector('.mobile-bottom-nav button[aria-label="הוסף תנועה"]')!;
    return f.getBoundingClientRect().top - t.getBoundingClientRect().bottom;
  });
  expect(gap, 'px between banner bottom and + button top').toBeGreaterThanOrEqual(0);
});

// Playwright cannot emulate the home-indicator inset, so check the source: anything floating
// above the bottom nav must offset itself by the safe area, not by a fixed number only.
test('floating bars above the nav account for the iPhone safe area', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  for (const f of ['ExpenseReminderWatcher.tsx', 'WidgetSystem.tsx']) {
    const src = readFileSync(join(__dirname, '..', '..', 'src', 'components', f), 'utf8');
    expect(src, f).not.toMatch(/fixed bottom-(20|24) /);
    expect(src, f).toContain('c2s-above-nav');
  }
});
