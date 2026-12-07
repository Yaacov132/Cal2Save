// Cal2Save Advanced Offline-First & Push Service Worker
const CACHE_NAME = 'cal2save-offline-v12';

// Core shell assets to precache immediately for instant offline opening
const PRECACHE_URLS = [
  '/manifest.json',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/piggy.png',
  '/c2s-logo.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((err) => {
        console.warn('Notice: ServiceWorker precache partial notice:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Helper: Fetch with timeout
function fetchWithTimeout(request, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Network timeout'));
    }, timeoutMs);

    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

// ── Offline-First & Fast-Fallback Request Handling ───────────────────────────
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Only handle GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 1. Bypass Firebase, Google APIs, Firebase Auth handlers (/__/), and external live endpoints
  if (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit') ||
    url.hostname.includes('securetoken') ||
    url.hostname.includes('googleapis.com') ||
    url.pathname.startsWith('/__/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('sockjs')
  ) {
    return;
  }

  // 2. Next.js Immutable Static Chunks & Public Assets (_next/static, images, icons):
  // STRATEGY: Cache-First! (Instant 0-5ms response from phone memory)
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.woff2')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;

        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        }).catch(() => {
          // If offline and not in cache, fallback gracefully
          return new Response('', { status: 408, statusText: 'Offline' });
        });
      })
    );
    return;
  }

  // 3. Page Navigation (HTML documents) & Next.js RSC Payloads (.txt / _rsc=):
  // STRATEGY: Strictly Network-First (4.5s timeout) so deployed builds never mismatch with stale HTML/RSC!
  const isRscRequest = url.pathname.endsWith('.txt') || url.search.includes('_rsc=');
  if (request.mode === 'navigate' || request.destination === 'document' || isRscRequest) {
    event.respondWith(
      fetchWithTimeout(request, 4500)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(async () => {
          // Offline fallback -> serve from cache
          const cachedPage = await caches.match(request);
          if (cachedPage) return cachedPage;

          if (!isRscRequest) {
            const rootPage = await caches.match('/');
            if (rootPage) return rootPage;
          }

          return new Response(
            '<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>Cal2Save</title></head><body style="font-family:sans-serif;text-align:center;padding:40px;"><h2>Cal2Save פועל במצב לא מקוון</h2><p>אנא פתח את האפליקציה שוב כשחיבור האינטרנט ישוב.</p></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // 4. Default: Stale-While-Revalidate for other same-origin assets
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        }).catch(() => cachedResponse);

        return cachedResponse || fetchPromise;
      })
    );
  }
});

// ── Notifications ─────────────────────────────────────────────────────────────
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('push', (event) => {
  let data = {
    title: 'Cal2Save - תזכורת לבדיקת הוצאות',
    body: 'עברו יומיים מהבדיקה הקודמת. זה הזמן להיכנס ולוודא שהתקציב שלך מעודכן!',
    icon: '/icon-192.png',
    badge: '/favicon-32x32.png',
    data: { url: '/' }
  };

  if (event.data) {
    try {
      data = { ...data, ...event.data.json() };
    } catch (e) {
      data.body = event.data.text() || data.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon || '/icon-192.png',
      badge: data.badge || '/favicon-32x32.png',
      vibrate: [200, 100, 200],
      tag: 'c2s-expense-reminder',
      renotify: true,
      data: data.data || { url: '/' }
    })
  );
});
