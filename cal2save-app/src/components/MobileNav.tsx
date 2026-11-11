'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, PieChart, Plus, Wallet, Menu } from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useApp } from '@/context/TransactionContext';
import { triggerHaptic } from '@/lib/haptics';

export default function MobileNav() {
  const pathname = usePathname();
  const { toggle } = useSidebar();
  const { isAddModalOpen, openAddModal } = useApp();

  if (pathname === '/auth' || pathname === '/verify-email' || isAddModalOpen) return null;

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
      className="mobile-bottom-nav md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.12)] z-40"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex items-end justify-around h-16 px-1">
        {leftItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => triggerHaptic('selection')}
              className={`flex flex-col items-center justify-center flex-1 h-full gap-1 transition-colors ${
                active ? 'text-blue-600' : 'text-slate-400'
              }`}
            >
              <Icon size={20} className={active ? 'fill-blue-50' : ''} />
              <span className={`text-[10px] font-bold ${active ? 'text-blue-600' : 'text-slate-500'}`}>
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
            className="absolute -top-6 w-16 h-16 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xl shadow-blue-500/40 active:scale-90 active:rotate-45 transition-all duration-200 border-4 border-white cursor-pointer"
            aria-label="הוסף תנועה"
          >
            <Plus size={32} strokeWidth={2.8} />
          </button>
        </div>

        {rightItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => triggerHaptic('selection')}
              className={`flex flex-col items-center justify-center flex-1 h-full gap-1 transition-colors ${
                active ? 'text-blue-600' : 'text-slate-400'
              }`}
            >
              <Icon size={20} className={active ? 'fill-blue-50' : ''} />
              <span className={`text-[10px] font-bold ${active ? 'text-blue-600' : 'text-slate-500'}`}>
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
          className="flex flex-col items-center justify-center flex-1 h-full gap-1 transition-colors text-slate-400 active:text-blue-600"
        >
          <Menu size={20} />
          <span className="text-[10px] font-bold text-slate-500">תפריט</span>
        </button>
      </div>
    </nav>
  );
}
