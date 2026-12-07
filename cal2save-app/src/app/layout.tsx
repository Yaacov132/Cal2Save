import type { Metadata, Viewport } from 'next';
import { Heebo } from 'next/font/google';
import './globals.css';
import Sidebar from '@/components/Sidebar';
import MobileNav from '@/components/MobileNav';
import { AuthProvider } from '@/context/AuthContext';
import { SubscriptionProvider } from '@/context/SubscriptionContext';
import { AppProvider } from '@/context/TransactionContext';
import { SidebarProvider } from '@/context/SidebarContext';
import { ThemeProvider } from '@/context/ThemeContext';

import ClientProgressBar from '@/components/ClientProgressBar';
import SplashScreen from '@/components/SplashScreen';
import AuthGuard from '@/components/AuthGuard';
import GlobalTransactionModal from '@/components/GlobalTransactionModal';
import GlobalConfirmDeleteModal from '@/components/GlobalConfirmDeleteModal';
import GlobalAutoSyncWatcher from '@/components/GlobalAutoSyncWatcher';
import ExpenseReminderWatcher from '@/components/ExpenseReminderWatcher';
import CustomerProfileOnboarding from '@/components/CustomerProfileOnboarding';
import ViewportInsetWatcher from '@/components/ViewportInsetWatcher';

const heebo = Heebo({ 
  subsets: ['hebrew'], 
  weight: ['300', '400', '500', '700'],
  variable: '--font-heebo',
  display: 'swap'
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Cal2Save - חכם, מהיר, חסכוני',
  description: 'אפליקציה חכמה לניהול תקציב, חיסכון וזוגיות פיננסית',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon-32x32.png?v=4', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png?v=4', sizes: '16x16', type: 'image/png' },
      { url: '/icon-192.png?v=4', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=4', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png?v=4', sizes: '180x180', type: 'image/png' },
      { url: '/apple-touch-icon-180x180.png?v=4', sizes: '180x180', type: 'image/png' },
      { url: '/apple-touch-icon-152x152.png?v=4', sizes: '152x152', type: 'image/png' },
      { url: '/apple-touch-icon-120x120.png?v=4', sizes: '120x120', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Cal2Save',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl" suppressHydrationWarning className="w-full max-w-full overflow-x-hidden">
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('color-scheme');
                  var meta = document.querySelector('meta[name="color-scheme"]');
                  if (meta) {
                    meta.content = (stored === 'dark' || stored === 'light') ? stored : 'light dark';
                  }
                  var isDark = stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches);
                  if (isDark) {
                    document.documentElement.classList.add('dark');
                    document.documentElement.setAttribute('data-theme', 'dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                    document.documentElement.setAttribute('data-theme', 'light');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
        <link rel="icon" type="image/x-icon" href="/favicon.ico?v=4" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=4" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=4" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
        <link rel="apple-touch-icon" sizes="152x152" href="/apple-touch-icon-152x152.png?v=4" />
        <link rel="apple-touch-icon" sizes="120x120" href="/apple-touch-icon-120x120.png?v=4" />
        <link rel="manifest" href="/manifest.json?v=4" />
        <meta name="theme-color" content="#2563eb" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Cal2Save" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js?v=7', { scope: '/' }).then(function(reg) {
                    reg.update();
                  }).catch(function() {});
                });
              }
            `,
          }}
        />
      </head>
      <body className={`${heebo.className} ${heebo.variable} app-futuristic-bg text-slate-900 antialiased flex h-[100dvh] w-full max-w-full overflow-hidden relative`}>
        {/* Futuristic Ambient Glow Background Orbs */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none">
          {/* Top-Right Green Glow (Cal #2E8B57) */}
          <div className="absolute -top-32 -right-32 w-[30rem] h-[30rem] rounded-full ambient-glow-green blur-3xl opacity-80" />
          {/* Top-Left Blue Glow (Save #1565C0) */}
          <div className="absolute top-1/4 -left-32 w-[28rem] h-[28rem] rounded-full ambient-glow-blue blur-3xl opacity-80" />
          {/* Bottom-Right Soft Blue Glow */}
          <div className="absolute -bottom-32 right-1/4 w-[34rem] h-[34rem] rounded-full ambient-glow-blue blur-3xl opacity-70" />
          {/* Bottom-Left Soft Green Glow */}
          <div className="absolute -bottom-24 -left-24 w-[28rem] h-[28rem] rounded-full ambient-glow-green blur-3xl opacity-70" />
        </div>

        <ThemeProvider>
          <AuthProvider>
            <SubscriptionProvider>
              <AppProvider>
                <SidebarProvider>
                  <ViewportInsetWatcher />
                  <SplashScreen />
                  <ClientProgressBar />
                  <Sidebar />
                  <div 
                    className="c2s-main-scroll flex-1 flex flex-col min-h-0 w-full max-w-full overflow-y-auto overflow-x-hidden pb-16 md:pb-0 relative"
                    style={{ paddingTop: 'env(safe-area-inset-top)' }}
                  >
                    <AuthGuard>
                      {children}
                    </AuthGuard>
                  </div>
                  <MobileNav />
                  <GlobalTransactionModal />
                  <GlobalConfirmDeleteModal />
                  <GlobalAutoSyncWatcher />
                  <ExpenseReminderWatcher />
                  <CustomerProfileOnboarding />
                </SidebarProvider>
              </AppProvider>
            </SubscriptionProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
