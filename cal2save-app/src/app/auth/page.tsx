'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Lock, 
  Mail, 
  User as UserIcon, 
  ArrowRight, 
  ArrowLeft,
  Eye, 
  EyeOff, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles,
  LogOut,
  ChevronLeft,
  KeyRound,
  AtSign,
  RefreshCw,
  BadgeCheck,
  Check,
  Edit2,
  Loader2,
  XCircle,
  UserPlus,
  Briefcase
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/TransactionContext';
import Logo from '@/components/Logo';

export default function AuthPage() {
  const router = useRouter();
  const { flushSyncToCloud } = useApp();
  const { 
    user, 
    firebaseUser, 
    login, 
    register, 
    checkUsernameAvailable,
    resetPassword, 
    sendVerificationEmail, 
    reloadUser, 
    logout, 
    authError, 
    setAuthError, 
    loginWithGoogle,
    loginWithApple,
    loading 
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('register');
  
  // Registration multi-step state:
  // Step 1: Username
  // Step 2: First Name & Last Name (Full Name)
  // Step 3: Mandatory Email
  // Step 4: Password & Confirm Password
  // Step 5: Summary & Review before final submission
  const [step, setStep] = useState<number>(1);
  const [stepDirection, setStepDirection] = useState<'next' | 'prev'>('next');

  // Fields
  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Live username availability state
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'invalid' | 'checking' | 'available' | 'taken'>('idle');
  const [usernameStatusMsg, setUsernameStatusMsg] = useState<string>('');

  // Login identifier
  const [identifier, setIdentifier] = useState('');

  // Advisor registration fields
  const [isAdvisor, setIsAdvisor] = useState(false);
  const [advisorFirm, setAdvisorFirm] = useState('');
  const [advisorCode, setAdvisorCode] = useState('');
  const [advisorPhone, setAdvisorPhone] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  // Live username checking effect (debounced 350ms)
  useEffect(() => {
    const clean = username.trim().toLowerCase().replace(/\s+/g, '_');
    if (!clean) {
      setUsernameStatus('idle');
      setUsernameStatusMsg('');
      setCheckingUsername(false);
      return;
    }

    if (clean.length < 2) {
      setUsernameStatus('invalid');
      setUsernameStatusMsg('שם המשתמש קצר מדי (נדרשים לפחות 2 תווים)');
      setCheckingUsername(false);
      return;
    }

    if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
      setUsernameStatus('invalid');
      setUsernameStatusMsg('אותיות באנגלית (A-Z), מספרים או קו תחתון בלבד');
      setCheckingUsername(false);
      return;
    }

    setUsernameStatus('checking');
    setUsernameStatusMsg('בודק זמינות...');
    setCheckingUsername(true);

    const timer = setTimeout(async () => {
      try {
        const isFree = await checkUsernameAvailable(clean);
        if (isFree) {
          setUsernameStatus('available');
          setUsernameStatusMsg('שם המשתמש פנוי לשימוש! ✓');
        } else {
          setUsernameStatus('taken');
          setUsernameStatusMsg('שם המשתמש כבר תפוס במערכת, אנא בחר שם אחר');
        }
      } catch {
        setUsernameStatus('available');
        setUsernameStatusMsg('שם משתמש תקין');
      } finally {
        setCheckingUsername(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [username, checkUsernameAvailable]);

  // Clear errors on mode toggle
  useEffect(() => {
    setAuthError(null);
    setSuccessMessage(null);
    setVerificationNotice(null);
    if (mode === 'register') {
      setStep(1);
    }
  }, [mode, setAuthError]);

  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

  // Navigation handlers for multi-step
  const goToNextStep = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAuthError(null);

    if (step === 1) {
      const cleanUser = username.trim();
      if (!cleanUser) {
        setAuthError('נא לבחור שם משתמש');
        return;
      }
      if (cleanUser.length < 2) {
        setAuthError('שם המשתמש חייב להכיל לפחות 2 תווים');
        return;
      }
      if (!/^[a-zA-Z0-9_]+$/.test(cleanUser)) {
        setAuthError('שם המשתמש יכול להכיל אותיות באנגלית, מספרים וקו תחתון בלבד');
        return;
      }
      if (usernameStatus === 'taken') {
        setAuthError('שם המשתמש כבר תפוס במערכת. אנא בחר שם אחר.');
        return;
      }
      if (checkingUsername) {
        setAuthError('בודק זמינות שם המשתמש, אנא המתן רגע...');
        return;
      }
    }

    if (step === 2) {
      if (!firstName.trim()) {
        setAuthError('נא להזין שם פרטי');
        return;
      }
      if (!lastName.trim()) {
        setAuthError('נא להזין שם משפחה');
        return;
      }
    }

    if (step === 3) {
      const cleanEmail = email.trim();
      if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
        setAuthError('נא להזין כתובת אימייל תקינה (שדה חובה לאימות)');
        return;
      }
    }

    if (step === 4) {
      if (!password || password.length < 6) {
        setAuthError('הסיסמה חייבת להיות באורך של 6 תווים לפחות');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('הסיסמאות אינן תואמות, אנא ודא הקלדה זהה');
        return;
      }
    }

    setStepDirection('next');
    setStep((prev) => Math.min(prev + 1, 5));
  };

  const goToPrevStep = () => {
    setAuthError(null);
    setStepDirection('prev');
    setStep((prev) => Math.max(prev - 1, 1));
  };

  // Submit final registration or login
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    setSuccessMessage(null);
    setVerificationNotice(null);

    if (mode === 'forgot') {
      const idToReset = identifier.trim() || email.trim();
      if (!idToReset) {
        setAuthError('נא להזין שם משתמש או כתובת אימייל');
        setSubmitting(false);
        return;
      }
      const res = await resetPassword(idToReset);
      setSubmitting(false);
      if (res.success) {
        setSuccessMessage('קישור מאובטח לאיפוס הסיסמה נשלח בהצלחה לכתובת האימייל המשויכת לחשבונך! אנא בדוק את תיבת הדואר הנכנס (והספאם).');
      }
      return;
    }

    if (mode === 'register') {
      const cleanUser = username.trim().toLowerCase().replace(/\s+/g, '_');
      if (!cleanUser || cleanUser.length < 2) {
        setAuthError('נא להזין שם משתמש (לפחות 2 תווים באנגלית/מספרים)');
        setSubmitting(false);
        return;
      }
      if (!/^[a-zA-Z0-9_]+$/.test(cleanUser)) {
        setAuthError('שם המשתמש יכול להכיל אותיות באנגלית, מספרים וקו תחתון בלבד');
        setSubmitting(false);
        return;
      }
      if (usernameStatus === 'taken') {
        setAuthError('שם המשתמש כבר תפוס במערכת. אנא בחר שם אחר.');
        setSubmitting(false);
        return;
      }
      if (!firstName.trim()) {
        setAuthError('נא להזין שם פרטי');
        setSubmitting(false);
        return;
      }
      if (!lastName.trim()) {
        setAuthError('נא להזין שם משפחה');
        setSubmitting(false);
        return;
      }
      const cleanEmail = email.trim();
      if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
        setAuthError('נא להזין כתובת אימייל תקינה');
        setSubmitting(false);
        return;
      }
      if (!password || password.length < 6) {
        setAuthError('הסיסמה חייבת להכיל 6 תווים לפחות');
        setSubmitting(false);
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('הסיסמאות אינן תואמות');
        setSubmitting(false);
        return;
      }

      const res = await register(cleanUser, password, cleanEmail, fullName || cleanUser, {
        isAdvisor,
        advisorFirm: advisorFirm.trim() || undefined,
        advisorCode: advisorCode.trim().toUpperCase() || (isAdvisor ? `ADV-${cleanUser.toUpperCase()}` : undefined),
        advisorPhone: advisorPhone.trim() || undefined
      });
      setSubmitting(false);
      if (res.success) {
        setSuccessMessage(isAdvisor 
          ? `נרשמת בהצלחה כיועץ פיננסי! מעביר אותך למרחב ניהול לקוחות...` 
          : `נרשמת בהצלחה! ברוך הבא ל-Cal2Save, מעביר אותך לדאשבורד...`
        );
        setTimeout(() => {
          router.replace(isAdvisor ? '/advisor' : '/');
        }, 1000);
      }
    } else {
      // Login mode
      const idToLogin = identifier.trim() || email.trim();
      if (!idToLogin) {
        setAuthError('נא להזין שם משתמש או כתובת אימייל');
        setSubmitting(false);
        return;
      }
      const res = await login(idToLogin, password);
      setSubmitting(false);
      if (res.success) {
        setSuccessMessage('התחברת בהצלחה! מעביר אותך...');
        setTimeout(() => {
          router.replace('/');
        }, 800);
      }
    }
  };

  return (
    <div className="w-full min-h-full flex flex-col justify-start sm:justify-center items-center px-3.5 sm:px-4 py-3 sm:py-6 pb-20 sm:pb-8 relative z-10 shrink-0" dir="rtl">
      {/* Back to dashboard button only if logged in */}
      {user && (
        <div className="w-full max-w-md flex justify-start items-center mb-2.5">
          <button
            onClick={() => router.push('/')}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white/90 border border-slate-200 px-3 py-1.5 rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} />
            חזרה לדאשבורד
          </button>
        </div>
      )}

      {/* Main Container Card */}
      <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-3xl shadow-xl backdrop-blur-md shrink-0 my-auto overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-b from-slate-50 to-white border-b border-slate-100 text-center relative rounded-t-3xl">
          <div className="flex justify-center mb-1.5">
            <Logo size="md" />
          </div>
          <h1 className="text-base sm:text-lg font-black text-slate-800">
            {user ? 'פרופיל משתמש אישי' : (mode === 'forgot' ? 'שחזור סיסמה' : mode === 'register' ? 'יצירת חשבון חדש' : 'התחברות לחשבון')}
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            {user 
              ? 'הנתונים שלך מסונכרנים ומבודדים לענן Firebase' 
              : mode === 'forgot'
                ? 'נשלח קישור מאובטח לאיפוס הסיסמה לכתובת האימייל שלך'
                : 'סנכרון מלא, גיבוי ענן והפרדה מוחלטת בין משתמשים'}
          </p>
        </div>

        {/* If user is already logged in */}
        {user ? (
          <div className="p-6 space-y-6">
            <div className="p-4 bg-blue-50/70 border border-blue-100 rounded-2xl flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white font-black text-xl flex items-center justify-center shadow-md">
                {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-slate-800 text-base truncate">{user.displayName}</h3>
                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    מחובר ומסונכרן
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate" dir="ltr">
                  {user.username ? `@${user.username} • ` : ''}{user.email}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">
                  מזהה משתמש מאובטח: <span className="font-mono">{user.uid.slice(0, 10)}...</span>
                </p>
              </div>
            </div>

            {/* Email Verification Status & Action */}
            {user.email && !user.email.endsWith('@cal2save.me') ? (
              (firebaseUser?.emailVerified || user.emailVerified) ? (
                <div className="p-3 bg-emerald-50/80 border border-emerald-200/80 rounded-2xl flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold">
                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                    <span>כתובת אימייל מאומתת</span>
                  </div>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-0.5 rounded-full border border-emerald-200">
                    מאומת ✓
                  </span>
                </div>
              ) : (
                <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl space-y-2.5 text-xs">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-bold text-amber-900">כתובת האימייל טרם אומתה</p>
                      <p className="text-[11px] text-amber-700 mt-0.5 leading-relaxed">
                        נשלח קישור אימות לכתובת <span className="font-mono font-bold" dir="ltr">{user.email}</span>. לחץ עליו בתיבת המייל שלך (או בתיקיית הספאם) לאימות החשבון.
                      </p>
                    </div>
                  </div>

                  {verificationNotice && (
                    <div className="p-2 rounded-xl bg-white/90 border border-amber-200 text-amber-900 text-[11px] font-bold flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                      <span>{verificationNotice}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={sendingVerification}
                      onClick={async () => {
                        setSendingVerification(true);
                        setVerificationNotice(null);
                        const res = await sendVerificationEmail();
                        setSendingVerification(false);
                        if (res.success) {
                          setVerificationNotice('מייל אימות חדש נשלח בהצלחה! אנא בדוק את תיבת הדואר שלך.');
                        }
                      }}
                      className="flex-1 py-2 px-3 bg-amber-600 hover:bg-amber-700 active:scale-98 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    >
                      <Mail size={14} />
                      {sendingVerification ? 'שולח...' : 'שלח שוב מייל אימות'}
                    </button>
                    <button
                      type="button"
                      disabled={refreshingStatus}
                      onClick={async () => {
                        setRefreshingStatus(true);
                        setVerificationNotice(null);
                        await reloadUser();
                        setRefreshingStatus(false);
                        if (firebaseUser?.emailVerified || user?.emailVerified) {
                          setVerificationNotice('מעולה! כתובת האימייל אומתה בהצלחה ✓');
                        } else {
                          setVerificationNotice('טרם זוהה אימות. אם לחצת על הקישור במייל, המתן מספר שניות ונסה שוב.');
                        }
                      }}
                      className="py-2 px-3 bg-white hover:bg-amber-100/60 active:scale-98 disabled:opacity-50 text-amber-800 font-bold rounded-xl border border-amber-300 text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                      title="בדוק האם האימייל כבר אומת"
                    >
                      <RefreshCw size={14} className={refreshingStatus ? 'animate-spin' : ''} />
                      רענן סטטוס
                    </button>
                  </div>
                </div>
              )
            ) : null}

            <div className="space-y-3">
              <button
                onClick={() => router.push('/')}
                className="c2s-btn-tap active:scale-[0.98] w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl shadow-md transition-all text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[48px]"
              >
                מעבר לדאשבורד והנתונים שלי
                <ArrowRight size={18} />
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await Promise.race([
                      flushSyncToCloud(),
                      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1200))
                    ]);
                  } catch (e) {
                    console.warn(e);
                  }
                  await logout();
                  if (typeof window !== 'undefined') {
                    localStorage.removeItem('c2s_active_user_session');
                    window.location.href = '/auth';
                  }
                }}
                className="c2s-btn-tap active:scale-[0.98] w-full py-3 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-600 font-bold rounded-2xl border border-slate-200 transition-all text-xs flex items-center justify-center gap-2 cursor-pointer shadow-2xs min-h-[44px]"
              >
                <LogOut size={16} />
                התנתק מהחשבון הנוכחי
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 text-[11px] text-slate-500 flex items-start gap-2">
              <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />
              <span>
                סשן ההתחברות שלך שמור במכשיר זה לצמיתות. בכל פעם שתיכנס לאפליקציה תיכנס ישירות לחשבון שלך.
              </span>
            </div>
          </div>
        ) : (
          /* Login & Registration Form */
          <div className="p-4 sm:p-5">
            {/* Top Tabs */}
            {mode === 'forgot' ? (
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <KeyRound size={16} className="text-blue-600 shrink-0" />
                  <span>איפוס סיסמה לחשבון</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer py-1 px-2"
                >
                  חזרה להתחברות
                  <ChevronLeft size={14} />
                </button>
              </div>
            ) : (
              <div className="flex bg-slate-100 p-1 rounded-2xl mb-4" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => setMode('register')}
                  className={`c2s-btn-tap active:scale-[0.98] flex-1 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 min-h-[40px] ${
                    mode === 'register'
                      ? 'bg-white text-blue-600 shadow-sm font-black'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <UserPlus size={14} className={mode === 'register' ? 'text-blue-600 shrink-0' : 'text-slate-400 shrink-0'} />
                  הרשמה לחשבון
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => setMode('login')}
                  className={`c2s-btn-tap active:scale-[0.98] flex-1 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 min-h-[40px] ${
                    mode === 'login'
                      ? 'bg-white text-blue-600 shadow-sm font-black'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  התחברות לחשבון
                </button>
              </div>
            )}

            {/* PROMINENT SOCIAL LOGIN BUTTONS (APPLE & GOOGLE) */}
            {mode !== 'forgot' && (
              <div className="mb-4 space-y-2.5">
                {/* OFFICIAL APPLE SIGN IN BUTTON (APPLE GUIDELINE 4.8 COMPLIANT) */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    setAuthError(null);
                    setSuccessMessage(null);
                    const res = await loginWithApple();
                    setSubmitting(false);
                    if (res.success) {
                      router.replace('/');
                    }
                  }}
                  className="c2s-btn-tap active:scale-[0.99] w-full relative group overflow-hidden py-3 px-4 bg-black hover:bg-neutral-900 border-2 border-black text-white font-extrabold rounded-2xl shadow-sm hover:shadow-md transition-all text-xs sm:text-sm flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 min-h-[52px]"
                >
                  <div className="w-8 h-8 rounded-xl bg-neutral-900 flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 fill-white" viewBox="0 0 170 170">
                      <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.69-3.04-7.67-7.81-11.96-14.34-5.77-8.71-10.27-18.9-13.51-30.58-3.23-11.68-4.86-22.75-4.86-33.2 0-14.54 3.73-26.65 11.2-36.33 7.46-9.69 16.94-14.65 28.43-14.87 4.58 0 9.77 1.25 15.58 3.76 5.8 2.5 9.87 3.82 12.21 3.93 2.12-.22 6.5-1.63 13.13-4.24 6.64-2.61 12.25-3.7 16.85-3.26 12.5.87 22.42 5.54 29.74 14.02-10.88 6.63-16.21 15.77-16.01 27.4.22 9.03 3.65 16.75 10.28 23.16 6.63 6.42 14.54 10.12 23.72 11.1-2.17 6.42-4.89 12.94-8.15 19.57zM119.22 31.84c0-7.18 2.61-13.92 7.84-20.23 5.22-6.31 11.64-10.44 19.26-12.4 1.09 7.07-.98 13.92-6.2 20.55-5.22 6.63-11.85 10.66-19.89 12.08-.22-.65-.5-1.32-1.01-2z" />
                    </svg>
                  </div>
                  <div className="flex flex-col items-start text-right">
                    <span className="text-white text-xs sm:text-sm font-black">
                      {mode === 'register' ? 'הרשמה מהירה באמצעות Apple' : 'המשך באמצעות Apple'}
                    </span>
                    <span className="text-[10.5px] text-neutral-300 font-medium">כניסה מאובטחת באמצעות Face ID / Apple ID</span>
                  </div>
                </button>

                {/* GOOGLE SIGN IN BUTTON */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    setAuthError(null);
                    setSuccessMessage(null);
                    const res = await loginWithGoogle();
                    setSubmitting(false);
                    if (res.success) {
                      router.replace('/');
                    }
                  }}
                  className="c2s-btn-tap active:scale-[0.99] w-full relative group overflow-hidden py-3 px-4 bg-white hover:bg-slate-50 border-2 border-slate-200 text-slate-800 font-extrabold rounded-2xl shadow-xs hover:shadow-sm transition-all text-xs sm:text-sm flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 min-h-[52px]"
                >
                  <div className="w-8 h-8 rounded-xl bg-white shadow-xs flex items-center justify-center shrink-0 border border-slate-100">
                    <svg className="w-4.5 h-4.5" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                  </div>
                  <div className="flex flex-col items-start text-right">
                    <span className="text-slate-800 text-xs sm:text-sm font-black">
                      {mode === 'register' ? 'הרשמה מהירה באמצעות Google' : 'המשך באמצעות Google'}
                    </span>
                    <span className="text-[10.5px] text-slate-500 font-medium">ללא צורך בזכירת סיסמה או אימות ידני</span>
                  </div>
                </button>

                {/* Divider */}
                <div className="relative my-3.5 flex items-center justify-center">
                  <div className="border-t border-slate-200 w-full" />
                  <span className="bg-white px-3 text-[11px] text-slate-400 font-bold whitespace-nowrap absolute">
                    {mode === 'register' ? 'או הרשמה עם שם משתמש וסיסמה' : 'או התחברות עם שם משתמש וסיסמה'}
                  </span>
                </div>
              </div>
            )}

            {/* Error Message */}
            {authError && (
              <div className="mb-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2 animate-fadeIn">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{authError}</span>
              </div>
            )}

            {/* Success Message */}
            {successMessage && (
              <div className="mb-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2 animate-fadeIn">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                <span className="leading-relaxed">{successMessage}</span>
              </div>
            )}

            {/* Forgot mode explainer text */}
            {mode === 'forgot' && (
              <div className="mb-3 p-2.5 bg-blue-50/60 border border-blue-100 rounded-xl text-xs text-slate-600 leading-relaxed">
                הזן את שם המשתמש או כתובת האימייל שלך. נשלח אליך קישור אישי ומאובטח להגדרת סיסמה חדשה.
              </div>
            )}

            {/* ----------------- REGISTER SINGLE-PAGE FORM ----------------- */}
            {mode === 'register' && (
              <form onSubmit={handleSubmit} className="space-y-3">
                {/* Username */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    שם משתמש
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      dir="ltr"
                      placeholder="שם משתמש"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-9 py-2.5 text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                    />
                    <AtSign size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <div className="absolute left-3 top-1/2 -translate-y-1/2">
                      {checkingUsername ? (
                        <span className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin block"></span>
                      ) : usernameStatus === 'available' ? (
                        <CheckCircle2 size={16} className="text-emerald-600" />
                      ) : usernameStatus === 'taken' ? (
                        <XCircle size={16} className="text-rose-600" />
                      ) : null}
                    </div>
                  </div>
                  {usernameStatusMsg && (
                    <p className={`text-[10.5px] mt-1 font-bold ${
                      usernameStatus === 'available' ? 'text-emerald-700' :
                      usernameStatus === 'taken' ? 'text-rose-600' : 'text-slate-500'
                    }`}>
                      {usernameStatusMsg}
                    </p>
                  )}
                </div>

                {/* First Name & Last Name in one row */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      שם פרטי
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="שם פרטי"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      שם משפחה
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="שם משפחה"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                    />
                  </div>
                </div>

                {/* Email */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    כתובת אימייל
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      required
                      dir="ltr"
                      placeholder="כתובת אימייל"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-4 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                    />
                    <Mail size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>

                {/* Password & Confirm Password */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      סיסמה
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        dir="ltr"
                        placeholder="סיסמה"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-8 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                      />
                      <Lock size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      אימות סיסמה
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        dir="ltr"
                        placeholder="אימות סיסמה"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-4 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                      />
                      <Lock size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Are you a financial advisor? Checkbox */}
                <div className="bg-gradient-to-br from-blue-50/80 to-indigo-50/60 border border-blue-200/90 rounded-2xl p-3.5 space-y-2.5 transition-all">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isAdvisor}
                      onChange={(e) => setIsAdvisor(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                    />
                    <div className="flex-1 text-right">
                      <span className="font-black text-xs text-blue-950 flex items-center gap-1.5">
                        <Briefcase size={14} className="text-blue-600 shrink-0" />
                        האם הינך יועץ כלכלי / יועץ לכלכלת המשפחה?
                      </span>
                      <span className="text-[10.5px] text-blue-700 block mt-0.5 leading-snug">
                        סמן לפתיחת מרחב ליווי לקוחות, דאשבורד מרוכז ויצירת קוד יועץ אישי
                      </span>
                    </div>
                  </label>

                  {isAdvisor && (
                    <div className="pt-2 border-t border-blue-200/70 space-y-2.5 animate-in fade-in slide-in-from-top-1 duration-200">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          שם העסק / משרד ייעוץ (אופציונלי)
                        </label>
                        <input
                          type="text"
                          value={advisorFirm}
                          onChange={(e) => setAdvisorFirm(e.target.value)}
                          placeholder="לדוגמה: ליווי וצמיחה פיננסית"
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            קוד יועץ אישי ללקוחות (באנגלית)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={advisorCode}
                            onChange={(e) => setAdvisorCode(e.target.value.toUpperCase())}
                            placeholder="למשל COACH-VIP או DAVID"
                            className="w-full text-xs font-mono font-bold uppercase bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 text-left"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            טלפון / וואטסאפ לקבלת דוחות
                          </label>
                          <input
                            type="tel"
                            dir="ltr"
                            value={advisorPhone}
                            onChange={(e) => setAdvisorPhone(e.target.value)}
                            placeholder="050-1234567"
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 text-left"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Submit Register Button */}
                <button
                  type="submit"
                  disabled={submitting || checkingUsername || usernameStatus === 'taken'}
                  className="c2s-btn-tap active:scale-[0.98] w-full py-3.5 mt-1 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black rounded-xl shadow-md hover:shadow-lg transition-all text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer min-h-[48px]"
                >
                  {submitting ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      יוצר חשבון...
                    </span>
                  ) : (
                    <>
                      <UserPlus size={17} />
                      <span>צור חשבון</span>
                    </>
                  )}
                </button>
              </form>
            )}

            {/* ----------------- LOGIN / FORGOT FORM ----------------- */}
            {mode !== 'register' && (
              <form onSubmit={handleSubmit} className="space-y-3">
                {/* Identifier */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    שם משתמש או אימייל
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      placeholder="הזן שם משתמש או כתובת אימייל"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-4 py-2.5 text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                    />
                    <UserIcon size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>

                {/* Password (only in login) */}
                {mode === 'login' && (
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        סיסמה
                      </label>
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline transition-colors cursor-pointer py-0.5 px-1"
                      >
                        שכחת סיסמה?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        dir="ltr"
                        placeholder="הזן את סיסמתך"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-10 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
                      />
                      <Lock size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                )}

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="c2s-btn-tap active:scale-[0.98] w-full py-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black rounded-xl shadow-md hover:shadow-lg transition-all text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer mt-1 min-h-[48px]"
                >
                  {submitting ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      מעבד בקשה...
                    </span>
                  ) : mode === 'forgot' ? (
                    'שלח קישור לאיפוס סיסמה'
                  ) : (
                    'התחבר לחשבון שלי'
                  )}
                </button>

                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="w-full text-center text-xs text-slate-600 hover:text-slate-900 font-bold pt-1 cursor-pointer transition-colors"
                  >
                    נזכרת בסיסמה? חזרה להתחברות
                  </button>
                )}
              </form>
            )}

            {/* Bottom Security Assurance */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-center gap-1.5 text-slate-400 text-[11px] font-medium text-center">
              <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
              <span>סנכרון ענן מאובטח • הפרדת נתונים מוחלטת ב-Firebase</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
