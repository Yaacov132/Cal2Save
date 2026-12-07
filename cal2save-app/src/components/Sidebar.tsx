'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, PieChart, Users, Target, Clock, Plane, CreditCard, Settings, X, Calculator, Wallet, ShoppingBag, Sliders, TrendingUp, LogIn, ShieldCheck, Sparkles, Briefcase, ChevronLeft, UserCheck, Bot } from 'lucide-react';
import { useSidebar } from '@/context/SidebarContext';
import { useAuth } from '@/context/AuthContext';
import Logo from '@/components/Logo';
import UserProfileModal from '@/components/UserProfileModal';
import ThemeToggleButton from '@/components/ThemeToggleButton';
import { useAdvisorUnread } from '@/hooks/useAdvisorUnread';

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { isOpen, close } = useSidebar();
  const { user } = useAuth();
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const advisorUnread = useAdvisorUnread();

  const handleNav = (e: React.MouseEvent, href: string) => {
    close();
  };

  if (pathname === '/auth' || pathname === '/verify-email') return null;

  const menuGroups = [
    {
      title: 'סקירה כללית',
      items: [
        { name: 'דאשבורד', href: '/', icon: LayoutDashboard },
        { name: 'ניתוח', href: '/analytics', icon: PieChart },
        { name: 'מעקב תיק מניות והשקעות', href: '/net-worth', icon: TrendingUp },
      ]
    },
    {
      title: 'תכנון וניהול',
      items: [
        { name: 'הוספת הכנסות והוצאות', href: '/budget', icon: Users },
        { name: 'תכנון והגבלות תקציב', href: '/budget-limits', icon: Sliders },
        { name: 'יעדי חיסכון', href: '/savings', icon: Target },
        { name: 'תקציב חו"ל', href: '/travel', icon: Plane },
        { name: 'משכנתא והלוואות', href: '/loans', icon: CreditCard },
        { name: 'רשימת השהיה (Wishlist)', href: '/wishlist', icon: ShoppingBag },
      ]
    },
    {
      title: 'ליווי ויועצים',
      items: [
        { name: 'יועץ בינה מלאכותית (AI)', href: '/ai-advisor', icon: Bot },
        ...(user?.isAdvisor ? [{ name: 'מרחב יועץ פיננסי', href: '/advisor', icon: Briefcase }] : []),
        { name: 'השתייכות ליועץ', href: '/advisor-link', icon: UserCheck },
      ]
    },
    {
      title: 'כלים והגדרות',
      items: [
        { name: 'עבודה שעתית', href: '/hourly', icon: Clock },
        { name: 'מחשבונים פיננסיים', href: '/calculators', icon: Calculator },
        { name: 'המנוי שלי ותשלומים', href: '/subscription', icon: Sparkles },

      ]
    }
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-slate-900/50 z-[60] transition-opacity backdrop-blur-sm"
          onClick={close}
        />
      )}

      {/* Sidebar - Overlay on mobile, push content on desktop */}
      <aside
        className={`flex flex-col bg-white/95 backdrop-blur-md border-l border-slate-200/80 h-[100dvh] overflow-hidden transition-all duration-300 ease-in-out shrink-0 
          fixed md:relative top-0 right-0 z-[70] md:z-auto
          ${isOpen ? 'w-64 translate-x-0' : 'w-64 translate-x-full md:translate-x-0 md:w-0'}
        `}
      >
        {/* Inner wrapper keeps content at fixed 256px so it doesn't squish during animation */}
      <div className="w-64 flex flex-col h-full">

        {/* Top Logo & Close Area */}
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center justify-between min-h-[58px]">
          <Logo size="lg" />
          <button 
            onClick={close} 
            className="c2s-btn-tap min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 active:scale-95 transition-all shrink-0 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer outline-none" 
            aria-label="סגור תפריט"
          >
            <X size={19} />
          </button>
        </div>

        {/* High-Impact Prominent Profile Card */}
        {user ? (
          <div className="px-3 pt-3 pb-2 border-b border-slate-100 bg-gradient-to-b from-blue-50/60 via-slate-50/30 to-transparent">
            <div 
              onClick={() => setProfileModalOpen(true)}
              className="bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-900 text-white rounded-2xl p-3.5 shadow-md hover:shadow-lg border border-slate-700/80 hover:border-blue-400/60 transition-all cursor-pointer group relative overflow-hidden select-none"
            >
              {/* Subtle ambient lighting */}
              <div className="absolute top-0 left-0 w-28 h-28 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />

              <div className="relative z-10 space-y-2.5">
                {/* Avatar + Identity */}
                <div className="flex items-center gap-3">
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center text-white font-black text-sm shadow-md ring-2 ring-white/20 group-hover:ring-blue-400/60 transition-all">
                      {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                    </div>
                    <span 
                      className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-slate-900 animate-pulse" 
                      title="מחובר ומסונכרן לענן" 
                    />
                  </div>

                  <div className="min-w-0 flex-1 text-right">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-black text-white text-xs truncate group-hover:text-blue-200 transition-colors">
                        {user.displayName}
                      </p>
                      {user.isAdvisor && (
                        <span className="bg-blue-500/30 text-blue-300 border border-blue-400/50 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                          יועץ 👔
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-300 truncate font-mono mt-0.5 dir-ltr text-right opacity-80">
                      {user.email}
                    </p>
                  </div>
                </div>

                {/* Prominent Action Bar */}
                <div className="flex items-center justify-between pt-1.5 border-t border-white/15 text-[11px] font-bold">
                  <span className="flex items-center gap-1 text-blue-200 group-hover:text-white transition-colors">
                    <Settings size={13} className="text-blue-400 group-hover:rotate-45 transition-transform" />
                    <span>הגדרות פרופיל וחשבון</span>
                  </span>
                  <span className="w-5 h-5 rounded-lg bg-white/10 group-hover:bg-white/20 flex items-center justify-center text-white transition-colors">
                    <ChevronLeft size={13} />
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 border-b border-slate-100">
            <div className="bg-gradient-to-br from-blue-50 to-indigo-50/80 border border-blue-200/90 rounded-2xl p-3 space-y-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-blue-600 text-white rounded-xl shadow-xs">
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <h4 className="font-black text-blue-950 text-xs">מצב אורח מקומי</h4>
                  <p className="text-[10px] text-blue-700">התחבר לשמירת נתונים בענן</p>
                </div>
              </div>
              <Link
                href="/auth"
                onClick={close}
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-all"
              >
                <LogIn size={13} />
                <span>התחברות / הרשמה חינם</span>
              </Link>
            </div>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {menuGroups.map((group, groupIdx) => (
            <div key={groupIdx}>
              <h3 className="text-[11px] font-bold text-slate-400 mb-1.5 px-3 uppercase tracking-wider">{group.title}</h3>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = item.href === '/' 
                    ? pathname === '/' || pathname === '/index.html' 
                    : pathname === item.href || pathname.startsWith(item.href + '/');
                  const Icon = item.icon;
                  // If item is already in bottom navigation bar on mobile, hide it in sidebar on mobile (keep on desktop)
                  const inBottomNav = item.href === '/' || item.href === '/analytics' || item.href === '/budget';

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      onClick={(e) => handleNav(e, item.href)}
                      className={`c2s-btn-tap ${inBottomNav ? 'hidden md:flex' : 'flex'} items-center px-3.5 py-2.5 min-h-[44px] rounded-xl transition-all text-sm font-semibold border ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 shadow-2xs border-blue-200/80 font-bold'
                          : 'border-transparent text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 active:scale-[0.99]'
                      }`}
                    >
                      <Icon size={18} className={`ml-2.5 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{item.name}</span>
                      {item.href === '/advisor-link' && advisorUnread && !isActive && (
                        <span
                          className="mr-auto shrink-0 bg-rose-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none"
                          aria-label="יש עדכון חדש מהיועץ"
                        >
                          חדש
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom pinned settings & Theme Selector */}
        <div className="p-3 border-t border-slate-100 bg-white/90 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold text-slate-500">ערכת נושא לתצוגה</span>
          </div>
          <ThemeToggleButton variant="segmented" className="w-full" />
          <Link 
            href="/settings" 
            prefetch={false}
            onClick={(e) => handleNav(e, '/settings')} 
            className={`c2s-btn-tap flex items-center px-3.5 py-2.5 min-h-[44px] w-full rounded-xl transition-all font-bold text-xs border ${
              pathname === '/settings'
                ? 'bg-blue-50 text-blue-700 shadow-2xs border-blue-200/80'
                : 'border-transparent text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 active:scale-[0.99]'
            }`}
          >
            <Settings size={17} className={`ml-2.5 shrink-0 ${pathname === '/settings' ? 'text-blue-600' : 'text-slate-400'}`} />
            <span>הגדרות מתקדמות</span>
          </Link>
        </div>

      </div>
    </aside>

    {/* Profile Modal */}
    <UserProfileModal 
      isOpen={profileModalOpen} 
      onClose={() => setProfileModalOpen(false)} 
    />
    </>
  );
}
