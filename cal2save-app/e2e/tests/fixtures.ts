import { test as base, expect, Page, Locator } from '@playwright/test';

/** Hosts the app talks to in production. Every request to them is aborted. */
const BLOCKED = /(googleapis\.com|firebaseio\.com|firebaseapp\.com|gstatic\.com\/firebasejs|google-analytics|googletagmanager|cloudfunctions\.net|workers\.dev|appleid\.apple\.com)/i;

export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    await page.route(BLOCKED, (route) => route.abort());
    // Skip the 3s splash animation and first-run onboarding so they don't sit on top.
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem('cal2save_splash_shown_v1', '1');
      } catch {}
    });
    await use(page);
  },
});

export { expect };

/** Open an app page and wait until the splash overlay is gone. */
export async function gotoApp(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  // Hide the Next.js dev-tools badge: it only exists in `next dev` and would sit on the nav.
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  // The splash is a z-[99999] overlay; click through / wait it out if present.
  const splash = page.locator('.c2s-splash-overlay');
  if (await splash.count()) {
    await splash.first().click({ force: true }).catch(() => {});
    await splash.first().waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
  }
}

/**
 * True when a real tap on the element's centre would land on it, i.e. nothing
 * (bottom nav, another overlay, the keyboard-sized viewport edge) covers it.
 */
export async function isTappable(el: Locator): Promise<{ ok: boolean; reason: string }> {
  await el.scrollIntoViewIfNeeded();
  return el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (r.width === 0 || r.height === 0) return { ok: false, reason: 'zero size' };
    if (cy < 0 || cy > vh || cx < 0 || cx > vw) {
      return { ok: false, reason: `centre (${Math.round(cx)},${Math.round(cy)}) outside viewport ${vw}x${vh} after scrolling` };
    }
    const hit = document.elementFromPoint(cx, cy);
    if (!hit) return { ok: false, reason: 'no element at centre' };
    if (hit === node || node.contains(hit)) return { ok: true, reason: '' };
    const desc = (hit as HTMLElement).className?.toString().slice(0, 80) || hit.tagName;
    return { ok: false, reason: `covered by <${hit.tagName.toLowerCase()} class="${desc}">` };
  });
}

/** Bounding boxes of the given locators must not overlap each other (1px tolerance). */
export async function overlaps(page: Page, selector: string, scope?: Locator) {
  const root = scope ?? page.locator('body');
  return root.evaluate((rootEl, sel) => {
    const els = Array.from(rootEl.querySelectorAll(sel)) as HTMLElement[];
    const boxes = els
      .filter((e) => e.offsetParent !== null)
      .map((e) => ({ e, r: e.getBoundingClientRect() }));
    const bad: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r, b = boxes[j].r;
        const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ix > 1 && iy > 1) bad.push(`#${i} overlaps #${j} by ${Math.round(ix)}x${Math.round(iy)}px`);
      }
    }
    return bad;
  }, selector);
}

/**
 * Simulates the iOS on-screen keyboard the way iOS Safari / WKWebView really behaves:
 * the layout viewport (and 100dvh) stay full height, only window.visualViewport shrinks,
 * and the keyboard paints over the bottom of the screen.
 */
export async function simulateKeyboard(page: Page, keyboardHeight = 260) {
  await page.evaluate((kb) => {
    const fullH = window.innerHeight;
    const target = new EventTarget();
    const fake = Object.assign(target, {
      width: window.innerWidth,
      height: fullH - kb,
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
      onresize: null,
      onscroll: null,
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    const kbEl = document.createElement('div');
    kbEl.id = 'qa-fake-keyboard';
    kbEl.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${kb}px;background:#d1d5db;z-index:2147483647;`;
    document.body.appendChild(kbEl);
    target.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
  }, keyboardHeight);
  await page.waitForTimeout(150);
}
