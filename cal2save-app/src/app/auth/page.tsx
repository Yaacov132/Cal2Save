'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Lock,
  Mail,
  User as UserIcon,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ChevronLeft,
  KeyRound,
  AtSign,
  RefreshCw,
  Check,
  Edit2,
  XCircle,
  UserPlus,
  Briefcase,
  Smartphone,
  MessageSquare
} from 'lucide-react';
import { useAuth, normalizeIsraeliPhone } from '@/context/AuthContext';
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
    pendingInitialVerification,
    completeInitialVerification,
    sendRegistrationSmsOtp,
    verifyRegistrationSmsOtp
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('register');

  // Registration & Login fields
  const [username, setUsername] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Post-interaction validation tracking (validate after blur/submit)
  const [touched, setTouched] = useState({
    username: false,
    firstName: false,
    lastName: false,
    email: false,
    phone: false,
    password: false,
    confirmPassword: false
  });
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Live username availability state (async result only; sync format validation derived during render)
  const [asyncUsernameCheck, setAsyncUsernameCheck] = useState<{
    username: string;
    status: 'available' | 'taken';
  } | null>(null);

  // Login / Forgot identifier
  const [identifier, setIdentifier] = useState('');

  // Advisor registration fields
  const [isAdvisor, setIsAdvisor] = useState(false);
  const [advisorFirm, setAdvisorFirm] = useState('');
  const [advisorPhone, setAdvisorPhone] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  // Initial registration verification hub state (SMS + Email)
  const [otpCode, setOtpCode] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [smsCooldown, setSmsCooldown] = useState(0);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [smsNotice, setSmsNotice] = useState<{ type: 'success' | 'error' | 'info' | 'warning'; text: string } | null>(null);
  const [smsProviderUnavailable, setSmsProviderUnavailable] = useState(false);
  const [editingSmsPhone, setEditingSmsPhone] = useState(false);
  const [editablePhone, setEditablePhone] = useState('');

  const smsAutoSentRef = useRef(false);
  const otpFormRef = useRef<HTMLFormElement | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const otpAbortControllerRef = useRef<AbortController | null>(null);

  const isEmailVerified = Boolean(firebaseUser?.emailVerified || user?.emailVerified);
  const isPhoneVerified = Boolean(firebaseUser?.phoneNumber || user?.phoneVerified);

  const cleanUsernameInput = username.trim().toLowerCase().replace(/\s+/g, '_');
  let usernameStatus: 'idle' | 'invalid' | 'checking' | 'available' | 'taken' = 'idle';
  let usernameStatusMsg = '';
  let checkingUsername = false;

  if (cleanUsernameInput) {
    if (cleanUsernameInput.length < 2) {
      usernameStatus = 'invalid';
      usernameStatusMsg = 'שם המשתמש קצר מדי (נדרשים לפחות 2 תווים)';
    } else if (!/^[a-zA-Z0-9_]+$/.test(cleanUsernameInput)) {
      usernameStatus = 'invalid';
      usernameStatusMsg = 'אותיות באנגלית (A-Z), מספרים או קו תחתון בלבד';
    } else if (asyncUsernameCheck?.username === cleanUsernameInput) {
      usernameStatus = asyncUsernameCheck.status;
      usernameStatusMsg =
        asyncUsernameCheck.status === 'available'
          ? 'שם המשתמש פנוי לשימוש! ✓'
          : 'שם המשתמש כבר תפוס במערכת, אנא בחר שם אחר';
    } else {
      usernameStatus = 'checking';
      usernameStatusMsg = 'בודק זמינות...';
      checkingUsername = true;
    }
  }

  // Live username checking effect (debounced 350ms, updates state only inside async callback)
  useEffect(() => {
    if (!cleanUsernameInput || cleanUsernameInput.length < 2 || !/^[a-zA-Z0-9_]+$/.test(cleanUsernameInput)) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const isFree = await checkUsernameAvailable(cleanUsernameInput);
        if (!cancelled) {
          setAsyncUsernameCheck({
            username: cleanUsernameInput,
            status: isFree ? 'available' : 'taken'
          });
        }
      } catch {
        if (!cancelled) {
          setAsyncUsernameCheck({
            username: cleanUsernameInput,
            status: 'available'
          });
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cleanUsernameInput, checkUsernameAvailable]);

  // Explicit mode switcher so state resets occur cleanly in event handlers rather than an effect
  const switchMode = useCallback(
    (nextMode: 'login' | 'register' | 'forgot') => {
      setMode(nextMode);
      setAuthError(null);
      setSuccessMessage(null);
      setVerificationNotice(null);
      setSubmitAttempted(false);
      setTouched({
        username: false,
        firstName: false,
        lastName: false,
        email: false,
        phone: false,
        password: false,
        confirmPassword: false
      });
    },
    [setAuthError]
  );

  // Handle ?verified=true redirect back from email verification link
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('verified') === 'true') {
      reloadUser().then(() => {
        setVerificationNotice('כתובת האימייל שלך אומתה בהצלחה! ✓');
      }).catch(() => {});
    }
  }, [reloadUser]);

  // Cooldown timers for SMS & Email resends
  useEffect(() => {
    if (smsCooldown <= 0) return;
    const timer = setInterval(() => {
      setSmsCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [smsCooldown]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [emailCooldown]);

  // WebOTP lifecycle management (OTPCredential + AbortController)
  const stopSmsOtpListener = useCallback(() => {
    if (otpAbortControllerRef.current) {
      otpAbortControllerRef.current.abort();
      otpAbortControllerRef.current = null;
    }
  }, []);

  const startSmsOtpListener = useCallback(async () => {
    if (
      typeof window === 'undefined' ||
      !('OTPCredential' in window) ||
      isPhoneVerified ||
      smsProviderUnavailable
    ) {
      return;
    }

    stopSmsOtpListener();
    const ac = new AbortController();
    otpAbortControllerRef.current = ac;

    try {
      type WebOtpCredential = Credential & { code?: string };
      type WebOtpCredentialsContainer = CredentialsContainer & {
        get(options?: CredentialRequestOptions & { otp?: { transport: string[] } }): Promise<WebOtpCredential | null>;
      };
      const credentialsContainer = navigator.credentials as WebOtpCredentialsContainer;
      const credential = await credentialsContainer.get({
        otp: { transport: ['sms'] },
        signal: ac.signal
      });
      if (!credential?.code) return;
      const cleanCode = String(credential.code).replace(/\D/g, '').slice(0, 6);
      if (!cleanCode) return;

      setOtpCode(cleanCode);
      if (otpInputRef.current) {
        otpInputRef.current.value = cleanCode;
      }
      if (otpFormRef.current && cleanCode.length === 6) {
        otpFormRef.current.requestSubmit();
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.warn('WebOTP listener notice:', err);
    }
  }, [isPhoneVerified, smsProviderUnavailable, stopSmsOtpListener]);

  useEffect(() => {
    if (!user || !pendingInitialVerification || isPhoneVerified) {
      stopSmsOtpListener();
    }
    return () => {
      stopSmsOtpListener();
    };
  }, [user, pendingInitialVerification, isPhoneVerified, stopSmsOtpListener]);

  // Send SMS OTP helper
  const triggerSmsOtpSend = useCallback(
    async (targetPhoneInput: string) => {
      if (sendingSms) return;
      setSendingSms(true);
      setSmsNotice(null);
      setSmsProviderUnavailable(false);

      const res = await sendRegistrationSmsOtp(targetPhoneInput, 'c2s-recaptcha-container');
      setSendingSms(false);

      if (res.success) {
        setSmsCooldown(45);
        setEditingSmsPhone(false);
        setSmsNotice({
          type: 'info',
          text: 'קוד אימות בן 6 ספרות נשלח אליך ב-SMS.'
        });
        startSmsOtpListener();
      } else {
        if (res.providerNotEnabled) {
          setSmsProviderUnavailable(true);
        }
        setSmsNotice({
          type: res.providerNotEnabled ? 'warning' : 'error',
          text: res.error || 'לא ניתן היה לשלוח קוד SMS כעת.'
        });
      }
    },
    [sendingSms, sendRegistrationSmsOtp, startSmsOtpListener]
  );

  // Auto-send initial SMS OTP once upon entering the Initial Registration Verification Hub
  useEffect(() => {
    if (!user || !pendingInitialVerification) {
      smsAutoSentRef.current = false;
      return;
    }

    if (isPhoneVerified || smsAutoSentRef.current) return;
    const targetPhone = user.phone || phone;
    if (!targetPhone) return;

    smsAutoSentRef.current = true;
    const timer = setTimeout(() => {
      triggerSmsOtpSend(targetPhone);
    }, 250);

    return () => clearTimeout(timer);
  }, [user, pendingInitialVerification, isPhoneVerified, phone, triggerSmsOtpSend]);

  // Auto-poll email verification while in Initial Registration Verification Hub
  useEffect(() => {
    if (!user || !pendingInitialVerification || isEmailVerified) return;

    const pollInterval = setInterval(() => {
      reloadUser();
    }, 3500);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        reloadUser();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [user, pendingInitialVerification, isEmailVerified, reloadUser]);

  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

  // Derived post-interaction validation states (never shown before blur/submit)
  const emailTrimmed = email.trim();
  const isEmailFormatValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed);
  const showEmailError = (touched.email || submitAttempted) && !isEmailFormatValid;

  const normalizedPhone = normalizeIsraeliPhone(phone);
  const showPhoneError = (touched.phone || submitAttempted) && !normalizedPhone;

  const hasMinPassLen = password.length >= 6;
  const hasLettersAndDigits = /[a-zA-Z]/.test(password) && /\d/.test(password);
  const doPasswordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const showPasswordError = (touched.password || submitAttempted) && !hasMinPassLen;
  const showConfirmError = (touched.confirmPassword || submitAttempted) && confirmPassword.length > 0 && !doPasswordsMatch;

  // Submit registration, login, or password reset
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitAttempted(true);
    setSubmitting(true);
    setAuthError(null);
    setSuccessMessage(null);
    setVerificationNotice(null);

    try {
      if (mode === 'forgot') {
        const idToReset = identifier.trim() || email.trim();
        if (!idToReset) {
          setAuthError('נא להזין שם משתמש או כתובת אימייל');
          return;
        }
        const res = await resetPassword(idToReset);
        if (res.success) {
          setSuccessMessage('קישור מאובטח לאיפוס הסיסמה נשלח בהצלחה לכתובת האימייל המשויכת לחשבונך! אנא בדוק את תיבת הדואר הנכנס (והספאם).');
        }
        return;
      }

      if (mode === 'register') {
        const cleanUser = username.trim().toLowerCase().replace(/\s+/g, '_');
        const focusFirstInvalid = (selector: string) => {
          if (typeof document !== 'undefined') {
            requestAnimationFrame(() => {
              document.querySelector<HTMLElement>(selector)?.focus();
            });
          }
        };

        if (!cleanUser || cleanUser.length < 2) {
          setAuthError('נא להזין שם משתמש (לפחות 2 תווים באנגלית/מספרים)');
          focusFirstInvalid('#reg-username');
          return;
        }
        if (!/^[a-zA-Z0-9_]+$/.test(cleanUser)) {
          setAuthError('שם המשתמש יכול להכיל אותיות באנגלית, מספרים וקו תחתון בלבד');
          focusFirstInvalid('#reg-username');
          return;
        }
        if (usernameStatus === 'taken') {
          setAuthError('שם המשתמש כבר תפוס במערכת. אנא בחר שם אחר.');
          focusFirstInvalid('#reg-username');
          return;
        }
        if (!firstName.trim()) {
          setAuthError('נא להזין שם פרטי');
          focusFirstInvalid('#reg-first-name');
          return;
        }
        if (!lastName.trim()) {
          setAuthError('נא להזין שם משפחה');
          focusFirstInvalid('#reg-last-name');
          return;
        }
        if (!isEmailFormatValid) {
          setAuthError('נא להזין כתובת אימייל תקינה');
          focusFirstInvalid('#reg-email');
          return;
        }
        if (!normalizedPhone) {
          setAuthError('נא להזין מספר טלפון נייד ישראלי תקין לצורך אימות SMS ראשוני (לדוגמה: 050-1234567)');
          focusFirstInvalid('#reg-phone');
          return;
        }
        if (!hasMinPassLen) {
          setAuthError('הסיסמה חייבת להכיל 6 תווים לפחות');
          focusFirstInvalid('#reg-password');
          return;
        }
        if (password !== confirmPassword) {
          setAuthError('הסיסמאות אינן תואמות');
          focusFirstInvalid('#reg-confirm-password');
          return;
        }

        const res = await register(cleanUser, password, emailTrimmed, fullName || cleanUser, {
          isAdvisor,
          advisorFirm: advisorFirm.trim() || undefined,
          advisorPhone: advisorPhone.trim() || normalizedPhone,
          phone: normalizedPhone
        });

        if (res.success) {
          setEmailCooldown(45);
          setSuccessMessage('החשבון נוצר בהצלחה! עוברים כעת לאימות ראשוני מהיר (SMS + אימייל).');
        }
        return;
      }

      // Login mode (existing users -> zero SMS/email verification interruptions)
      const idToLogin = identifier.trim() || email.trim();
      if (!idToLogin) {
        setAuthError('נא להזין שם משתמש או כתובת אימייל');
        return;
      }
      const res = await login(idToLogin, password);
      if (res.success) {
        setSuccessMessage('התחברת בהצלחה! מעביר אותך...');
        setTimeout(() => {
          router.replace('/');
        }, 650);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Verify SMS OTP handler
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    stopSmsOtpListener();
    if (verifyingOtp) return;

    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setSmsNotice({ type: 'error', text: 'נא להזין קוד בן 6 ספרות שנשלח אליך ב-SMS.' });
      return;
    }

    setVerifyingOtp(true);
    setSmsNotice(null);
    const res = await verifyRegistrationSmsOtp(cleanCode);
    setVerifyingOtp(false);

    if (res.success) {
      setSmsNotice({ type: 'success', text: 'מספר הטלפון אומת בהצלחה! ✓' });
    } else {
      setSmsNotice({ type: 'error', text: res.error || 'קוד האימות שגוי. אנא נסה שוב.' });
    }
  };

  const handleFinishInitialVerification = () => {
    stopSmsOtpListener();
    const targetRoute = user?.isAdvisor ? '/advisor' : '/';
    completeInitialVerification();
    router.replace(targetRoute);
  };

  const handleSaveEditedPhoneAndSend = async () => {
    const clean = normalizeIsraeliPhone(editablePhone);
    if (!clean) {
      setSmsNotice({ type: 'error', text: 'נא להזין מספר נייד ישראלי תקין (לדוגמה: 050-1234567).' });
      return;
    }
    setOtpCode('');
    await triggerSmsOtpSend(clean);
  };

  const handleSwitchAccountOrLogout = async () => {
    stopSmsOtpListener();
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
  };

  const bothVerified = isEmailVerified && isPhoneVerified;
  const canCompleteCleanly = isEmailVerified && (isPhoneVerified || smsProviderUnavailable);

  return (
    <div className="w-full min-h-full flex flex-col justify-start sm:justify-center items-center px-3.5 sm:px-4 py-3 sm:py-6 pb-20 sm:pb-8 relative z-10 shrink-0" dir="rtl">
      {/* Back to dashboard button only if logged in and NOT in initial registration hub */}
      {user && !pendingInitialVerification && (
        <div className="w-full max-w-md flex justify-start items-center mb-2.5">
          <button
            type="button"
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

          {user && pendingInitialVerification ? (
            <h1 className="text-base sm:text-lg font-black text-slate-800">
              אימות חשבון
            </h1>
          ) : (
            <h1 className="text-base sm:text-lg font-black text-slate-800">
              {user ? 'הפרופיל שלי' : mode === 'forgot' ? 'איפוס סיסמה' : mode === 'register' ? 'הרשמה' : 'התחברות'}
            </h1>
          )}
        </div>

        {/* ===================================================================
            CASE A: INITIAL REGISTRATION VERIFICATION HUB (NEW USERS ONLY)
            =================================================================== */}
        {user && pendingInitialVerification ? (
          <div className="p-4 sm:p-5 space-y-4 auth-step-next">
            {/* Hidden reCAPTCHA mount point for Firebase Phone Link */}
            <div id="c2s-recaptcha-container" aria-hidden="true" />

            {/* Dual Verification Status Progress Pills */}
            <div className="grid grid-cols-2 gap-2">
              <div
                className={`p-2.5 rounded-2xl border flex items-center justify-between text-xs font-bold transition-colors ${
                  isPhoneVerified
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Smartphone size={14} className={isPhoneVerified ? 'text-emerald-600' : 'text-blue-600'} />
                  אימות SMS
                </span>
                {isPhoneVerified ? (
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">ממתין</span>
                )}
              </div>

              <div
                className={`p-2.5 rounded-2xl border flex items-center justify-between text-xs font-bold transition-colors ${
                  isEmailVerified
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Mail size={14} className={isEmailVerified ? 'text-emerald-600' : 'text-indigo-600'} />
                  אימות מייל
                </span>
                {isEmailVerified ? (
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">ממתין</span>
                )}
              </div>
            </div>

            {/* ---------------- STEP 1: SMS OTP CARD ---------------- */}
            <section
              aria-label="אימות טלפון נייד ב-SMS"
              className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
                isPhoneVerified
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-slate-50/70 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isPhoneVerified ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                    }`}
                  >
                    {isPhoneVerified ? <CheckCircle2 size={17} /> : <MessageSquare size={16} />}
                  </div>
                  <div>
                    <h2 className="text-xs font-black text-slate-800">
                      1. אימות טלפון נייד ב-SMS
                    </h2>
                    <p className="text-[11px] text-slate-500 font-medium tabular-nums" dir="ltr">
                      {user.phone || phone || 'לא הוזן מספר'}
                    </p>
                  </div>
                </div>

                {!isPhoneVerified && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditablePhone(user.phone || phone || '');
                      setEditingSmsPhone((prev) => !prev);
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer"
                  >
                    <Edit2 size={12} />
                    <span>{editingSmsPhone ? 'ביטול' : 'ערוך מספר'}</span>
                  </button>
                )}
              </div>

              {isPhoneVerified ? (
                <div className="flex items-center justify-between text-xs text-emerald-800 font-bold bg-white/80 border border-emerald-200 rounded-xl px-3 py-2">
                  <span>מספר הנייד אומת בהצלחה בהרשמה ✓</span>
                </div>
              ) : (
                <>
                  {editingSmsPhone && (
                    <div className="p-2.5 bg-white border border-blue-200 rounded-xl space-y-2">
                      <label htmlFor="edit-sms-phone" className="block text-[11px] font-bold text-slate-700">
                        עדכן מספר נייד ושלח קוד מחדש:
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="edit-sms-phone"
                          type="tel"
                          dir="ltr"
                          inputMode="tel"
                          autoComplete="tel"
                          value={editablePhone}
                          onChange={(e) => setEditablePhone(e.target.value)}
                          placeholder="050-1234567"
                          className="flex-1 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[40px]"
                        />
                        <button
                          type="button"
                          disabled={sendingSms}
                          onClick={handleSaveEditedPhoneAndSend}
                          className="c2s-btn-tap px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl min-h-[40px] disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {sendingSms ? 'שולח...' : 'שמור ושלח'}
                        </button>
                      </div>
                    </div>
                  )}

                  {smsNotice && (
                    <div
                      className={`p-2.5 rounded-xl text-[11px] flex items-start gap-2 leading-relaxed ${
                        smsNotice.type === 'success'
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold'
                          : smsNotice.type === 'error'
                          ? 'bg-rose-50 border border-rose-200 text-rose-700 font-medium'
                          : smsNotice.type === 'warning'
                          ? 'bg-amber-50 border border-amber-200 text-amber-800 font-medium'
                          : 'bg-blue-50 border border-blue-200 text-blue-800 font-medium'
                      }`}
                    >
                      {smsNotice.type === 'success' ? (
                        <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      )}
                      <span>{smsNotice.text}</span>
                    </div>
                  )}

                  {!smsProviderUnavailable && (
                    <form ref={otpFormRef} onSubmit={handleVerifyOtp} method="POST" className="space-y-2.5">
                      <div>
                        <label htmlFor="otp-input" className="block text-xs font-bold text-slate-700 mb-0.5">
                          קוד אימות (SMS)
                        </label>
                        {/* Instructional hint placed ABOVE input so mobile autofill & keyboards never obscure it */}
                        <p id="otp-format-hint" className="text-[11px] text-slate-500 mb-1.5">
                          קוד בן 6 ספרות
                        </p>
                        <input
                          ref={otpInputRef}
                          id="otp-input"
                          name="otp"
                          type="text"
                          dir="ltr"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="\d{6}"
                          maxLength={6}
                          aria-describedby="otp-format-hint"
                          enterKeyHint="done"
                          required
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="••••••"
                          className="w-full text-center font-mono text-[1.25rem] tracking-[0.35em] font-black bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[48px] tabular-nums"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={verifyingOtp || otpCode.length !== 6}
                          className="c2s-btn-tap flex-1 py-2.5 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer min-h-[42px]"
                        >
                          {verifyingOtp ? (
                            <>
                              <RefreshCw size={14} className="animate-spin" />
                              <span>מאמת קוד...</span>
                            </>
                          ) : (
                            <>
                              <Check size={15} />
                              <span>אמת קוד SMS</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={sendingSms || smsCooldown > 0}
                          onClick={() => triggerSmsOtpSend(editablePhone || user.phone || phone)}
                          className="c2s-btn-tap py-2.5 px-3 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 font-bold rounded-xl border border-slate-200 text-xs flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] tabular-nums shrink-0"
                        >
                          <RefreshCw size={13} className={sendingSms ? 'animate-spin' : ''} />
                          <span>
                            {sendingSms
                              ? 'שולח...'
                              : smsCooldown > 0
                              ? `שלח שוב (${smsCooldown}s)`
                              : 'שלח קוד שוב'}
                          </span>
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </section>

            {/* ---------------- STEP 2: EMAIL VERIFICATION CARD ---------------- */}
            <section
              aria-label="אימות כתובת אימייל"
              className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                isEmailVerified
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-slate-50/70 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isEmailVerified ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {isEmailVerified ? <CheckCircle2 size={17} /> : <Mail size={16} />}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs font-black text-slate-800">
                      2. אימות כתובת אימייל
                    </h2>
                    <p className="text-[11px] text-slate-500 font-mono truncate" dir="ltr">
                      {user.email}
                    </p>
                  </div>
                </div>
                {!isEmailVerified && (
                  <span className="text-[10px] text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full font-bold shrink-0">
                    בדיקה אוטומטית ברקע
                  </span>
                )}
              </div>

              {isEmailVerified ? (
                <div className="flex items-center justify-between text-xs text-emerald-800 font-bold bg-white/80 border border-emerald-200 rounded-xl px-3 py-2">
                  <span>כתובת האימייל אומתה בהצלחה ✓</span>
                </div>
              ) : (
                <>
                  <p className="text-[11px] text-slate-600">
                    שלחנו קישור אימות למייל שלך (בדוק גם בספאם).
                  </p>

                  {verificationNotice && (
                    <div className="p-2 rounded-xl bg-white border border-blue-200 text-blue-900 text-[11px] font-bold flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                      <span>{verificationNotice}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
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
                      className="c2s-btn-tap flex-1 py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer min-h-[42px]"
                    >
                      <RefreshCw size={14} className={refreshingStatus ? 'animate-spin' : ''} />
                      <span>{refreshingStatus ? 'בודק...' : 'בדקתי ואימתתי / רענן'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={sendingVerification || emailCooldown > 0}
                      onClick={async () => {
                        setSendingVerification(true);
                        setVerificationNotice(null);
                        const res = await sendVerificationEmail();
                        setSendingVerification(false);
                        if (res.success) {
                          setEmailCooldown(45);
                          setVerificationNotice('מייל אימות חדש נשלח בהצלחה!');
                        } else if (res.error) {
                          setVerificationNotice(res.error);
                        }
                      }}
                      className="c2s-btn-tap py-2.5 px-3 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 font-bold rounded-xl border border-slate-200 text-xs flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px] tabular-nums shrink-0"
                    >
                      <Mail size={13} />
                      <span>
                        {sendingVerification
                          ? 'שולח...'
                          : emailCooldown > 0
                          ? `שלח שוב (${emailCooldown}s)`
                          : 'שלח מייל שוב'}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </section>

            {/* ---------------- COMPLETION ACTIONS ---------------- */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleFinishInitialVerification}
                className={`c2s-btn-tap active:scale-[0.98] w-full py-3.5 text-white font-black rounded-2xl shadow-md transition-all text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[48px] ${
                  bothVerified || canCompleteCleanly
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700'
                    : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700'
                }`}
              >
                <span>
                  {bothVerified
                    ? 'כניסה לאפליקציה'
                    : canCompleteCleanly
                    ? 'המשך לאפליקציה'
                    : 'דלג והמשך לאפליקציה'}
                </span>
                <ArrowRight size={17} />
              </button>

              <button
                type="button"
                onClick={handleSwitchAccountOrLogout}
                className="c2s-btn-tap w-full py-2 text-slate-400 hover:text-rose-600 text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-h-[38px]"
              >
                <LogOut size={13} />
                <span>החלף חשבון</span>
              </button>
            </div>
          </div>
        ) : user ? (
          /* ===================================================================
             CASE B: ALREADY LOGGED IN USER PROFILE FALLBACK
             =================================================================== */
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

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => router.push('/')}
                className="c2s-btn-tap active:scale-[0.98] w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl shadow-md transition-all text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[48px]"
              >
                מעבר לדאשבורד והנתונים שלי
                <ArrowRight size={18} />
              </button>

              <button
                type="button"
                onClick={handleSwitchAccountOrLogout}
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
          /* ===================================================================
             CASE C: LOGIN / REGISTRATION / FORGOT PASSWORD FORMS
             =================================================================== */
          <div className="p-4 sm:p-5">
            {/* Top Mode Tabs */}
            {mode === 'forgot' ? (
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <KeyRound size={16} className="text-blue-600 shrink-0" />
                  <span>איפוס סיסמה</span>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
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
                  onClick={() => switchMode('register')}
                  className={`c2s-btn-tap active:scale-[0.98] flex-1 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 min-h-[40px] ${
                    mode === 'register'
                      ? 'bg-white text-blue-600 shadow-sm font-black'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <UserPlus size={14} className={mode === 'register' ? 'text-blue-600 shrink-0' : 'text-slate-400 shrink-0'} />
                  הרשמה
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={`c2s-btn-tap active:scale-[0.98] flex-1 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 min-h-[40px] ${
                    mode === 'login'
                      ? 'bg-white text-blue-600 shadow-sm font-black'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  התחברות
                </button>
              </div>
            )}

            {/* GOOGLE SIGN IN */}
            {mode !== 'forgot' && (
              <div className="mb-4 space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    if (submitting) return;
                    setSubmitting(true);
                    setAuthError(null);
                    setSuccessMessage(null);
                    try {
                      const res = await loginWithGoogle();
                      if (res.success) {
                        router.replace('/');
                      }
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="c2s-btn-tap active:scale-[0.99] w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold rounded-2xl shadow-xs hover:shadow-sm transition-all text-xs sm:text-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[46px]"
                >
                  <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
                  <span>{mode === 'register' ? 'הרשמה עם Google' : 'המשך עם Google'}</span>
                </button>

                {/* SIGN IN WITH APPLE (website: popup, iOS app: native Apple sheet) */}
                <button
                  type="button"
                  disabled={submitting}
                  aria-label="המשך באמצעות Apple"
                  data-testid="apple-sign-in-button"
                  onClick={async () => {
                    if (submitting) return;
                    setSubmitting(true);
                    setAuthError(null);
                    setSuccessMessage(null);
                    try {
                      const res = await loginWithApple();
                      if (res.success) {
                        router.replace('/');
                      }
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="c2s-btn-tap active:scale-[0.99] w-full py-2.5 px-4 bg-black hover:bg-slate-900 text-white font-bold rounded-2xl shadow-xs hover:shadow-sm transition-all text-xs sm:text-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 min-h-[46px]"
                >
                  <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M16.365 1.43c0 1.14-.42 2.2-1.13 2.99-.77.86-2.02 1.52-3.04 1.44-.13-1.11.42-2.27 1.1-3 .76-.83 2.08-1.46 3.07-1.43zM20.5 17.2c-.56 1.29-.83 1.86-1.55 3-1 1.58-2.42 3.55-4.17 3.56-1.56.02-1.96-1.01-4.08-1-2.12.01-2.56 1.02-4.12 1.01-1.75-.02-3.09-1.8-4.1-3.38C-.33 16-.63 10.86 1.13 8.13 2.38 6.19 4.36 5.06 6.22 5.06c1.89 0 3.08 1.04 4.65 1.04 1.52 0 2.45-1.04 4.64-1.04 1.65 0 3.41.9 4.66 2.46-4.1 2.25-3.43 8.1.33 9.68z" />
                  </svg>
                  <span>המשך באמצעות Apple</span>
                </button>

                {/* Divider */}
                <div className="relative my-3 flex items-center justify-center">
                  <div className="border-t border-slate-200 w-full" />
                  <span className="bg-white px-3 text-[11px] text-slate-400 font-bold whitespace-nowrap absolute">
                    או
                  </span>
                </div>
              </div>
            )}

            {/* Global Error Banner */}
            {authError && (
              <div
                role="alert"
                className="mb-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2 animate-fadeIn"
              >
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600" />
                <span>{authError}</span>
              </div>
            )}

            {/* Global Success Banner */}
            {successMessage && (
              <div className="mb-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2 animate-fadeIn">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                <span className="leading-relaxed">{successMessage}</span>
              </div>
            )}

            {/* Verification notice on ?verified=true */}
            {verificationNotice && (
              <div className="mb-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                <span>{verificationNotice}</span>
              </div>
            )}

            {/* Forgot mode explainer text */}
            {mode === 'forgot' && (
              <div className="mb-3 p-2.5 bg-blue-50/60 border border-blue-100 rounded-xl text-xs text-slate-600">
                הזן מייל או שם משתמש לשליחת קישור איפוס.
              </div>
            )}

            {/* ----------------- REGISTER FORM ----------------- */}
            {mode === 'register' && (
              <form onSubmit={handleSubmit} className="space-y-3" noValidate>
                {/* Username */}
                <div>
                  <label htmlFor="reg-username" className="block text-xs font-bold text-slate-700 mb-1">
                    שם משתמש
                  </label>
                  <div className="relative">
                    <input
                      id="reg-username"
                      name="username"
                      type="text"
                      required
                      dir="ltr"
                      autoComplete="username"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="none"
                      enterKeyHint="next"
                      placeholder="username_123"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                      onBlur={() => setTouched((prev) => ({ ...prev, username: true }))}
                      aria-invalid={usernameStatus === 'taken' || ((touched.username || submitAttempted) && usernameStatus === 'invalid')}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-9 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all min-h-[44px]"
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
                    <p
                      className={`text-[10.5px] mt-1 font-bold ${
                        usernameStatus === 'available'
                          ? 'text-emerald-700'
                          : usernameStatus === 'taken' || ((touched.username || submitAttempted) && usernameStatus === 'invalid')
                          ? 'text-rose-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {usernameStatusMsg}
                    </p>
                  )}
                </div>

                {/* First Name & Last Name in one row */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="reg-first-name" className="block text-xs font-bold text-slate-700 mb-1">
                      שם פרטי
                    </label>
                    <input
                      id="reg-first-name"
                      name="given-name"
                      type="text"
                      required
                      autoComplete="given-name"
                      enterKeyHint="next"
                      placeholder="שם פרטי"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      onBlur={() => setTouched((prev) => ({ ...prev, firstName: true }))}
                      aria-invalid={(touched.firstName || submitAttempted) && !firstName.trim()}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 user-invalid:border-rose-400 transition-all min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-last-name" className="block text-xs font-bold text-slate-700 mb-1">
                      שם משפחה
                    </label>
                    <input
                      id="reg-last-name"
                      name="family-name"
                      type="text"
                      required
                      autoComplete="family-name"
                      enterKeyHint="next"
                      placeholder="שם משפחה"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      onBlur={() => setTouched((prev) => ({ ...prev, lastName: true }))}
                      aria-invalid={(touched.lastName || submitAttempted) && !lastName.trim()}
                      className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-800 font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 user-invalid:border-rose-400 transition-all min-h-[44px]"
                    />
                  </div>
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-bold text-slate-700 mb-1">
                    אימייל
                  </label>
                  <div className="relative">
                    <input
                      id="reg-email"
                      name="email"
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      spellCheck={false}
                      enterKeyHint="next"
                      aria-describedby={showEmailError ? 'reg-email-error' : undefined}
                      aria-invalid={showEmailError}
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                      className={`w-full text-xs sm:text-sm bg-slate-50 border rounded-xl pr-9 pl-4 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 transition-all min-h-[44px] ${
                        showEmailError
                          ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/40'
                          : 'border-slate-200 focus:ring-blue-500 user-valid:border-emerald-400'
                      }`}
                    />
                    <Mail size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                  {showEmailError && (
                    <p id="reg-email-error" className="text-[10.5px] text-rose-600 font-bold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>אימייל לא תקין</span>
                    </p>
                  )}
                </div>

                {/* Mobile Phone for Initial SMS Verification */}
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-bold text-slate-700 mb-1">
                    טלפון נייד (SMS)
                  </label>
                  <div className="relative">
                    <input
                      id="reg-phone"
                      name="phone"
                      type="tel"
                      required
                      dir="ltr"
                      inputMode="tel"
                      autoComplete="tel"
                      enterKeyHint="next"
                      aria-describedby={showPhoneError ? 'reg-phone-error' : undefined}
                      aria-invalid={showPhoneError}
                      placeholder="050-1234567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
                      className={`w-full text-xs sm:text-sm bg-slate-50 border rounded-xl pr-9 pl-4 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 transition-all min-h-[44px] tabular-nums ${
                        showPhoneError
                          ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/40'
                          : 'border-slate-200 focus:ring-blue-500'
                      }`}
                    />
                    <Smartphone size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                  {showPhoneError && (
                    <p id="reg-phone-error" className="text-[10.5px] text-rose-600 font-bold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>מספר טלפון לא תקין</span>
                    </p>
                  )}
                </div>

                {/* Password & Confirm Password */}
                <div>
                  {/* Rules placed above password inputs so mobile keyboards do not obscure them */}
                  <div id="reg-password-rules" className="flex flex-wrap items-center gap-1.5 mb-2 text-[10.5px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-bold ${
                        hasMinPassLen
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : showPasswordError
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      {hasMinPassLen ? <Check size={11} /> : null}
                      6+ תווים
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-bold ${
                        hasLettersAndDigits
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      {hasLettersAndDigits ? <Check size={11} /> : null}
                      אותיות + מספרים (מומלץ)
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-bold ${
                        doPasswordsMatch
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : showConfirmError
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      {doPasswordsMatch ? <Check size={11} /> : null}
                      הסיסמאות תואמות
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="reg-password" className="block text-xs font-bold text-slate-700 mb-1">
                        סיסמה
                      </label>
                      <div className="relative">
                        <input
                          id="reg-password"
                          name="new-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          dir="ltr"
                          autoComplete="new-password"
                          enterKeyHint="next"
                          aria-describedby={showPasswordError ? 'reg-password-rules reg-password-error' : 'reg-password-rules'}
                          aria-invalid={showPasswordError}
                          placeholder="לפחות 6 תווים"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                          className={`w-full text-xs sm:text-sm bg-slate-50 border rounded-xl pr-9 pl-8 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 transition-all min-h-[44px] ${
                            showPasswordError
                              ? 'border-rose-400 focus:ring-rose-500'
                              : 'border-slate-200 focus:ring-blue-500'
                          }`}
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
                      <label htmlFor="reg-confirm-password" className="block text-xs font-bold text-slate-700 mb-1">
                        אימות סיסמה
                      </label>
                      <div className="relative">
                        <input
                          id="reg-confirm-password"
                          name="confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          dir="ltr"
                          autoComplete="new-password"
                          enterKeyHint="done"
                          aria-describedby={showConfirmError ? 'reg-confirm-error' : undefined}
                          aria-invalid={showConfirmError}
                          placeholder="הקלד שוב"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          onBlur={() => setTouched((prev) => ({ ...prev, confirmPassword: true }))}
                          className={`w-full text-xs sm:text-sm bg-slate-50 border rounded-xl pr-9 pl-4 py-2.5 text-slate-800 font-bold text-left focus:bg-white focus:outline-none focus:ring-2 transition-all min-h-[44px] ${
                            showConfirmError
                              ? 'border-rose-400 focus:ring-rose-500'
                              : 'border-slate-200 focus:ring-blue-500'
                          }`}
                        />
                        <Lock size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {showPasswordError && (
                    <p id="reg-password-error" className="text-[10.5px] text-rose-600 font-bold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>הסיסמה חייבת להכיל לפחות 6 תווים</span>
                    </p>
                  )}
                  {showConfirmError && (
                    <p id="reg-confirm-error" className="text-[10.5px] text-rose-600 font-bold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>הסיסמאות שהוזנו אינן תואמות</span>
                    </p>
                  )}
                </div>

                {/* Financial Advisor Toggle */}
                <div className="bg-blue-50/60 border border-blue-200/80 rounded-2xl p-3 space-y-2 transition-all">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isAdvisor}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsAdvisor(checked);
                        if (checked && !advisorPhone.trim() && phone.trim()) {
                          setAdvisorPhone(phone.trim());
                        }
                      }}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                    />
                    <span className="font-bold text-xs text-blue-950 flex items-center gap-1.5">
                      <Briefcase size={14} className="text-blue-600 shrink-0" />
                      הרשמה כיועץ כלכלי
                    </span>
                  </label>

                  {isAdvisor && (
                    <div className="pt-2 border-t border-blue-200/70 space-y-2.5 animate-in fade-in slide-in-from-top-1 duration-200">
                      <div>
                        <label htmlFor="reg-advisor-firm" className="block text-[11px] font-bold text-slate-700 mb-1">
                          שם העסק / משרד ייעוץ (אופציונלי)
                        </label>
                        <input
                          id="reg-advisor-firm"
                          name="organization"
                          type="text"
                          autoComplete="organization"
                          value={advisorFirm}
                          onChange={(e) => setAdvisorFirm(e.target.value)}
                          placeholder="לדוגמה: ליווי וצמיחה פיננסית"
                          className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="text-[11px] text-blue-900 bg-white/70 border border-blue-200 rounded-xl px-3 py-2 leading-relaxed">
                        קוד יועץ אישי ייחודי ייווצר עבורך אוטומטית בסיום ההרשמה. תמצא אותו בלוח היועץ, עם כפתור העתקה לשליחה ללקוחות.
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        <div>
                          <label htmlFor="reg-advisor-phone" className="block text-[11px] font-bold text-slate-700 mb-1">
                            טלפון / וואטסאפ לקבלת דוחות
                          </label>
                          <input
                            id="reg-advisor-phone"
                            name="advisorPhone"
                            type="tel"
                            dir="ltr"
                            autoComplete="tel"
                            value={advisorPhone}
                            onChange={(e) => setAdvisorPhone(e.target.value)}
                            placeholder="050-1234567"
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 text-left tabular-nums"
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
                      נרשם...
                    </span>
                  ) : (
                    <>
                      <UserPlus size={17} />
                      <span>הרשמה</span>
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
                  <label htmlFor="login-identifier" className="block text-xs font-bold text-slate-700 mb-1">
                    מייל או שם משתמש
                  </label>
                  <div className="relative">
                    <input
                      id="login-identifier"
                      name="username"
                      type="text"
                      required
                      dir="auto"
                      autoComplete="username"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="none"
                      enterKeyHint={mode === 'forgot' ? 'done' : 'next'}
                      placeholder="הכנס מייל או שם משתמש"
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
                      <label htmlFor="login-password" className="block text-xs font-bold text-slate-700">
                        סיסמה
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:underline transition-colors cursor-pointer py-0.5 px-1"
                      >
                        שכחת סיסמה?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        dir="ltr"
                        autoComplete="current-password"
                        enterKeyHint="done"
                        placeholder="הכנס סיסמה"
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
                      מתחבר...
                    </span>
                  ) : mode === 'forgot' ? (
                    'שלח קישור לאיפוס'
                  ) : (
                    'התחבר'
                  )}
                </button>

                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full text-center text-xs text-slate-600 hover:text-slate-900 font-bold pt-1 cursor-pointer transition-colors"
                  >
                    חזרה להתחברות
                  </button>
                )}
              </form>
            )}

            {/* Minimal Security Footer */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-center gap-1.5 text-slate-400 text-[11px] font-medium">
              <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
              <span>מאובטח ב-Firebase</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
