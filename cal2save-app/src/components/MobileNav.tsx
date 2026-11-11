'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, PieChart, Plus, Wallet, Menu } from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useApp } from '@/context/TransactionContext';
import { triggerHaptic } from '@/lib/haptics';

export default function MobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { toggle } = useSidebar();
  const { isAddModalOpen, openAddModal } = useApp();

  if (pathname === '/auth' || pathname === '/verify-email' || isAddModalOpen) return null;

  const handleNav = (e: React.MouseEvent, href: string) => {
    e.preventDefault();
    triggerHaptic('selection');
    const prevPath = typeof window !== 'undefined' ? window.location.pathname : '';
    router.push(href);
    setTimeout(() => {
      if (typeof window !== 'undefined' && window.location.pathname === prevPath && prevPath !== href) {
        window.location.href = href;
      }
    }, 280);
  };

  const isActive = (href: string) =>
    href === '/'
      ? pathname === '/' || pathname === '/index.html'
      : pathname === href || pathname.startsWith(href + '/');

  const leftItems = [
    { name: 'דאשבורד', href: '/', icon: LayoutDashboard },
    { name: 'ניתוח', href: '/analytics', icon: PieChart },
  ];
  const rightItems = [
    { name: 'קבועות', href: '/budget', icon: Wallet },
  ];

  return (
    <nav
      className="mobile-bottom-nav md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_24px_-8px_rgba(15,23,42,0.10)] z-40 pb-safe"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="flex items-center justify-around h-16 px-1">
        {leftItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onClick={(e) => handleNav(e, item.href)}
              className={`c2s-btn-tap flex flex-col items-center justify-center flex-1 h-full min-h-[48px] py-1 gap-1 transition-colors ${
                active ? 'text-blue-600 font-extrabold' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <div className={`p-1 rounded-xl transition-all ${active ? 'bg-blue-50 text-blue-600 shadow-2xs' : ''}`}>
                <Icon size={20} className={active ? 'fill-blue-50/60' : ''} />
              </div>
              <span className={`text-[10px] font-bold tracking-tight ${active ? 'text-blue-600' : 'text-slate-500'}`}>
                {item.name}
              </span>
            </Link>
          );
        })}

        {/* Center FAB */}
        <div className="flex items-center justify-center flex-1 h-full relative">
          <button
            onClick={() => {
              triggerHaptic('medium');
              openAddModal();
            }}
            className="c2s-btn-tap absolute -top-5 w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/35 border-4 border-white cursor-pointer active:scale-95 transition-all outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            aria-label="הוסף תנועה"
          >
            <Plus size={28} strokeWidth={2.8} />
          </button>
        </div>

        {rightItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onClick={(e) => handleNav(e, item.href)}
              className={`c2s-btn-tap flex flex-col items-center justify-center flex-1 h-full min-h-[48px] py-1 gap-1 transition-colors ${
                active ? 'text-blue-600 font-extrabold' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <div className={`p-1 rounded-xl transition-all ${active ? 'bg-blue-50 text-blue-600 shadow-2xs' : ''}`}>
                <Icon size={20} className={active ? 'fill-blue-50/60' : ''} />
              </div>
              <span className={`text-[10px] font-bold tracking-tight ${active ? 'text-blue-600' : 'text-slate-500'}`}>
                {item.name}
              </span>
            </Link>
          );
        })}

        {/* Menu button */}
        <button
          onClick={() => {
            triggerHaptic('light');
            toggle();
          }}
          className="c2s-btn-tap flex flex-col items-center justify-center flex-1 h-full min-h-[48px] py-1 gap-1 transition-colors text-slate-400 hover:text-slate-600 active:text-blue-600 cursor-pointer outline-none"
          aria-label="תפריט ניווט מלא"
        >
          <div className="p-1 rounded-xl text-slate-500">
            <Menu size={20} />
          </div>
          <span className="text-[10px] font-bold text-slate-500">תפריט</span>
        </button>
      </div>
    </nav>
  );
}
