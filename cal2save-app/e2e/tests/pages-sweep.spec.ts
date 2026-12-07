import { test, expect, gotoApp } from './fixtures';

/**
 * Every main screen on iPhone: no sideways scrolling, and floating layers
 * (bottom nav, toasts, banners, floating buttons, edit docks) don't sit on top of each other.
 */
const ROUTES = ['/', '/analytics', '/budget', '/budget-limits', '/savings', '/travel', '/hourly',
  '/loans', '/net-worth', '/calculators', '/wishlist', '/settings', '/subscription', '/ai-advisor'];

for (const route of ROUTES) {
  test.describe(`screen ${route}`, () => {
    test.beforeEach(async ({ app }) => {
      await gotoApp(app, route);
      await app.waitForTimeout(1500);
    });

    test('no horizontal overflow', async ({ app }) => {
      const res = await app.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const offenders = Array.from(document.querySelectorAll('body *'))
          .filter((e) => {
            const r = (e as HTMLElement).getBoundingClientRect();
            if (!r.width || !r.height) return false;
            // the closed drawer is deliberately parked fully off-screen (not a bug)
            const drawer = e.closest('aside');
            if (drawer && drawer.getBoundingClientRect().left >= vw - 1) return false;
            // ignore things clipped by an overflow-hidden ancestor
            let p = e.parentElement;
            while (p && p !== document.body) {
              const cs = getComputedStyle(p);
              if (cs.overflowX !== 'visible') return false;
              p = p.parentElement;
            }
            return r.right > vw + 1 || r.left < -1;
          })
          .slice(0, 5)
          .map((e) => `<${e.tagName.toLowerCase()} class="${(e as HTMLElement).className?.toString().slice(0, 70)}">`);
        return { scroll: document.documentElement.scrollWidth - vw, offenders };
      });
      expect(res.scroll, res.offenders.join('\n')).toBeLessThanOrEqual(0);
      expect(res.offenders).toEqual([]);
    });

    test('floating layers do not overlap each other', async ({ app }) => {
      const bad = await app.evaluate(() => {
        const vw = innerWidth, vh = innerHeight;
        const layers = Array.from(document.querySelectorAll('body *')).filter((e) => {
          const cs = getComputedStyle(e);
          if (cs.position !== 'fixed' && cs.position !== 'sticky') return false;
          if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
          if (cs.pointerEvents === 'none') return false;
          if ((e as HTMLElement).closest('nextjs-portal')) return false;
          const r = e.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return false;
          if (r.width >= vw - 2 && r.height >= vh - 2) return false; // full-screen layers
          return true;
        });
        // keep outermost only
        const top = layers.filter((e) => !layers.some((o) => o !== e && o.contains(e)));
        const name = (e: Element) => `<${e.tagName.toLowerCase()} class="${(e as HTMLElement).className?.toString().slice(0, 60)}">`;
        const out: string[] = [];
        for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
          const a = top[i].getBoundingClientRect(), b = top[j].getBoundingClientRect();
          const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ix > 4 && iy > 4) out.push(`${name(top[i])} × ${name(top[j])} (${Math.round(ix)}x${Math.round(iy)})`);
        }
        return out;
      });
      expect(bad).toEqual([]);
    });
  });
}
