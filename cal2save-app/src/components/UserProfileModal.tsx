'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { X, User, Mail, ShieldCheck, LogOut, Edit2, Check, ExternalLink, Trash2, AlertTriangle, Loader2, Briefcase, Sparkles } from 'lucide-react';
import { openCustomerProfileSheet } from '@/lib/customerProfile';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/TransactionContext';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function UserProfileModal({ isOpen, onClose }: UserProfileModalProps) {
  const router = useRouter();
  const { user, logout, updateDisplayName, updateAdvisorProfile, deleteAccount } = useAuth();
  const { flushSyncToCloud, clearAllUserData } = useApp();
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(user?.displayName || '');
  const [saving, setSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isActivatingAdvisor, setIsActivatingAdvisor] = useState(false);

  // Account deletion states (Apple Guideline 5.1.1(v) compliance)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSaveName = async () => {
    if (!newName.trim()) return;
    setSaving(true);
    await updateDisplayName(newName.trim());
    setSaving(false);
    setEditingName(false);
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    try {
      // 1. Fast best-effort sync with strict 1.2s timeout so slow network NEVER freezes logout
      try {
        await Promise.race([
          flushSyncToCloud(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1200))
        ]);
      } catch (syncErr) {
        console.warn('Sync before logout skipped or timed out:', syncErr);
      }

      // 2. Perform Firebase Auth signOut & storage cleanup
      await logout();

      // 3. Clear session storage & active user flags
      if (typeof window !== 'undefined') {
        localStorage.removeItem('c2s_active_user_session');
        try {
          sessionStorage.clear();
        } catch {}
      }

      // 4. Close modal
      onClose();

      // 5. Force hard browser redirect to /auth for 100% clean memory and guaranteed fresh login state
      if (typeof window !== 'undefined') {
        window.location.href = '/auth';
      }
    } catch (err) {
      console.error('Logout error:', err);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('c2s_active_user_session');
        window.location.href = '/auth';
      }
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    setDeleteError(null);

    try {
      // 1. Wipe local user data
      await clearAllUserData();

      // 2. Perform account deletion in Firebase Auth & Firestore
      const result = await deleteAccount(deletePassword.trim() || undefined);

      if (!result.success) {
        if (result.error === 'auth/requires-recent-login') {
          setDeleteError('מטעמי אבטחה, נדרש לאמת את הסיסמה שלך לצורך מחיקת החשבון. אנא הזן את סיסמתך.');
        } else {
          setDeleteError(result.error || 'שגיאה במחיקת החשבון. אנא נסה שוב.');
        }
        setIsDeleting(false);
        return;
      }

      // Success
      setIsDeleting(false);
      setShowDeleteConfirm(false);
      onClose();
      router.push('/auth?deleted=true');
    } catch (e: any) {
      setIsDeleting(false);
      setDeleteError(e?.message || 'אירעה שגיאה בלתי צפויה במחיקת החשבון');
    }
  };

  return (
    <div 
      className="c2s-modal-overlay fixed inset-0 z-[100] flex items-center justify-center p-3.5 sm:p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto" 
      dir="rtl"
      role="dialog"
      aria-modal="true"
      data-modal="true"
    >
      <div 
        className="c2s-modal-card w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-y-auto max-h-[92dvh] my-auto shrink-0 animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User size={18} className="text-blue-600" />
            <h3 className="font-bold text-slate-800 text-sm">פרופיל משתמש ומסד נתונים</h3>
          </div>
          <button 
            type="button"
            onClick={onClose}
            aria-label="סגור"
            className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white text-slate-400 hover:text-slate-600 transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-5">
          {user ? (
            <>
              {/* User Avatar & Name */}
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-xl flex items-center justify-center shadow-sm shrink-0">
                  {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                </div>
                <div className="min-w-0 flex-1">
                  {editingName ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="min-h-[36px] text-xs font-bold border border-blue-300 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 w-full"
                        autoFocus
                      />
                      <button 
                        type="button"
                        onClick={handleSaveName}
                        disabled={saving}
                        aria-label="שמור שם"
                        className="w-9 h-9 flex items-center justify-center rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 shrink-0 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                      >
                        <Check size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <h4 className="font-black text-slate-800 text-base truncate">{user.displayName}</h4>
                      <button 
                        type="button"
                        onClick={() => {
                          setNewName(user.displayName);
                          setEditingName(true);
                        }}
                        className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        title="ערוך שם"
                        aria-label="ערוך שם"
                      >
                        <Edit2 size={13} />
                      </button>
                    </div>
                  )}
                  <p className="text-xs text-slate-500 truncate" dir="ltr">{user.email}</p>
                </div>
              </div>

              {/* Status Badge & Isolation Guarantee */}
              <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl space-y-1.5">
                <div className="flex items-center gap-1.5 text-emerald-800 text-xs font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>מסד נתונים מבודד ומסונכרן לענן (Firebase)</span>
                </div>
                <p className="text-[10px] text-emerald-700 leading-relaxed">
                  כל הנתונים שלך (עסקאות, משמרות, יעדים, מניות והלוואות) שמורים תחת החשבון האישי שלך בלבד.
                </p>
              </div>

              {/* Security info */}
              <div className="text-[11px] text-slate-400 space-y-1 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <p className="flex justify-between">
                  <span>סשן קבוע:</span>
                  <span className="font-bold text-slate-600">פעיל (נשאר מחובר)</span>
                </p>
                <p className="flex justify-between">
                  <span>מזהה משתמש:</span>
                  <span dir="ltr" className="font-mono text-[10px] text-slate-500">{user.uid.slice(0, 14)}...</span>
                </p>
              </div>

              {/* "Get to know you" personal details (optional) */}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openCustomerProfileSheet();
                }}
                className="w-full min-h-[44px] flex items-center justify-between gap-2 p-3 bg-white border border-slate-200 hover:border-blue-300 rounded-2xl text-right cursor-pointer c2s-btn-tap active:scale-[0.98] transition-colors"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <Sparkles size={15} className="text-blue-600" />
                  פרטים אישיים להתאמת תובנות
                </span>
                <span className="text-[11px] font-bold text-blue-600">עריכה</span>
              </button>

              {/* Advisor Status & Studio Access */}
              <div className="p-3 bg-gradient-to-br from-blue-50/80 to-indigo-50/70 border border-blue-200/90 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-blue-900 text-xs font-bold">
                    <Briefcase size={15} className="text-blue-600" />
                    <span>סטטוס יועץ כלכלי</span>
                  </div>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    user.isAdvisor ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {user.isAdvisor ? 'יועץ פעיל ✅' : 'משתמש פרטי'}
                  </span>
                </div>
                
                {user.isAdvisor ? (
                  <div className="text-[11px] text-blue-800 space-y-1.5 pt-1.5 border-t border-blue-200/60">
                    {user.advisorFirm && <p className="truncate"><strong>עסק / משרד:</strong> {user.advisorFirm}</p>}
                    <p className="flex items-center justify-between">
                      <span><strong>קוד יועץ אישי:</strong></span>
                      <code dir="ltr" className="bg-white px-2 py-0.5 rounded border border-blue-200 font-mono font-black text-blue-900 tabular-nums">
                        {user.advisorCode || 'נוצר...'}
                      </code>
                    </p>
                    <Link 
                      href="/advisor" 
                      prefetch={false}
                      onClick={(e) => {
                        e.preventDefault();
                        onClose();
                        router.push('/advisor');
                        setTimeout(() => {
                          if (typeof window !== 'undefined' && window.location.pathname !== '/advisor') {
                            window.location.assign('/advisor');
                          }
                        }, 450);
                      }}
                      className="mt-2 w-full min-h-[42px] py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all text-center shadow-xs cursor-pointer c2s-btn-tap active:scale-[0.98]"
                    >
                      <Briefcase size={14} />
                      <span>כניסה למרחב יועץ פיננסי ←</span>
                    </Link>
                  </div>
                ) : (
                  <div className="pt-1.5 border-t border-blue-200/60 space-y-1.5">
                    <p className="text-[10.5px] text-blue-700 leading-snug">
                      הינך יועץ פיננסי ומלווה משפחות? הפוך את החשבון לחשבון יועץ כדי לפתוח דאשבורד לקוחות וקוד אישי.
                    </p>
                    <button
                      type="button"
                      disabled={isActivatingAdvisor}
                      onClick={async () => {
                        if (isActivatingAdvisor) return;
                        setIsActivatingAdvisor(true);
                        try {
                          await updateAdvisorProfile({ isAdvisor: true });
                          onClose();
                          router.push('/advisor');
                        } catch (err) {
                          console.error('Error activating advisor space:', err);
                        } finally {
                          setIsActivatingAdvisor(false);
                        }
                      }}
                      className="w-full min-h-[42px] py-2.5 bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-2xs disabled:opacity-60 c2s-btn-tap active:scale-[0.98]"
                    >
                      {isActivatingAdvisor ? (
                        <>
                          <Loader2 size={14} className="animate-spin text-blue-600" />
                          <span>מפעיל מרחב יועץ...</span>
                        </>
                      ) : (
                        <span>הפעל מרחב יועץ פיננסי לחשבון זה ✨</span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Account Actions: Logout & Permanent Deletion (Apple Guideline 5.1.1(v) Compliant) */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="w-full min-h-[44px] py-2.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-700 font-bold rounded-2xl border border-slate-200 transition-all text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-2xs c2s-btn-tap active:scale-[0.98]"
                >
                  {isLoggingOut ? (
                    <>
                      <Loader2 size={15} className="animate-spin text-rose-600" />
                      <span>מתנתק מהחשבון...</span>
                    </>
                  ) : (
                    <>
                      <LogOut size={15} />
                      <span>התנתק מהחשבון</span>
                    </>
                  )}
                </button>

                {!showDeleteConfirm ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteConfirm(true);
                      setDeleteError(null);
                    }}
                    className="w-full min-h-[38px] py-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 font-medium rounded-xl transition-colors text-[11px] flex items-center justify-center gap-1.5 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                  >
                    <Trash2 size={13} />
                    מחיקת החשבון וכל הנתונים לצמיתות
                  </button>
                ) : (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl space-y-3 animate-fadeIn">
                    <div className="flex items-start gap-2 text-rose-800">
                      <AlertTriangle size={18} className="shrink-0 mt-0.5 text-rose-600" />
                      <div className="space-y-1">
                        <p className="text-xs font-bold">אזהרה: מחיקת חשבון הינה פעולה בלתי הפיכה!</p>
                        <p className="text-[11px] text-rose-700 leading-relaxed">
                          כל הנתונים שלך (עסקאות, משמרות, יעדים, טיולים וכרטיסים) יימחקו לצמיתות משרתי Cal2Save ללא אפשרות שחזור, בהתאם לכללי הגנת המידע והפרטיות של Apple ו-Google.
                        </p>
                      </div>
                    </div>

                    {/* Optional Password confirmation for email/password users */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-600 block">
                        הזן סיסמה לאימות המחיקה (אופציונלי):
                      </label>
                      <input
                        type="password"
                        placeholder="סיסמת החשבון הנוכחית"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        className="w-full min-h-[40px] text-xs px-3 py-1.5 border border-rose-200 rounded-xl bg-white focus:outline-none focus:ring-1 focus:ring-rose-500 text-slate-800"
                      />
                    </div>

                    {deleteError && (
                      <p className="text-[11px] text-rose-600 font-bold bg-white p-2 rounded-xl border border-rose-200">
                        {deleteError}
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleDeleteAccount}
                        disabled={isDeleting}
                        className="flex-1 min-h-[40px] py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-50 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                      >
                        {isDeleting ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            מוחק חשבון...
                          </>
                        ) : (
                          <>
                            <Trash2 size={13} />
                            אני מאשר, מחק עכשיו
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDeleteConfirm(false);
                          setDeletePassword('');
                          setDeleteError(null);
                        }}
                        disabled={isDeleting}
                        className="min-h-[40px] py-2 px-3 bg-white hover:bg-slate-100 text-slate-600 font-bold rounded-xl border border-slate-200 text-xs transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                      >
                        בטל
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Not logged in */
            <div className="text-center py-4 space-y-4">
              <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <ShieldCheck size={24} />
              </div>
              <div>
                <h4 className="font-bold text-slate-800 text-sm">אינך מחובר לחשבון</h4>
                <p className="text-xs text-slate-400 mt-1">
                  התחבר או צור חשבון כדי שכל הנתונים יישמרו במסד הנתונים האישי שלך בענן.
                </p>
              </div>
              <Link
                href="/auth"
                onClick={onClose}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-xs shadow-md transition-all c2s-btn-tap active:scale-[0.98]"
              >
                מעבר להתחברות / הרשמה
                <ExternalLink size={14} />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
