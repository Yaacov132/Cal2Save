'use client';

import React, { useState, useEffect } from 'react';
import {
  Database,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Download,
  Copy,
  Check,
  X,
  FileSpreadsheet,
  Link2,
  Sparkles,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Send,
  UserCheck
} from 'lucide-react';
import AdvisorExcelModal from './AdvisorExcelModal';
import { getActiveAdvisorCode, findAdvisorByCode } from '@/services/advisorExcelService';
import { useApp } from '@/context/TransactionContext';
import {
  getGSheetSettings,
  saveGSheetSettings,
  testWebhookConnection,
  syncAllToGoogleSheets,
  exportToGoogleSheetsCSV,
  exportFullWorkbookExcel,
  requestBuildAnalyticsDashboard,
  GSheetSettings
} from '@/services/googleSheetsSyncService';
import { CALTOSAVE_V3_APPS_SCRIPT_CODE } from '@/services/appsScriptCode';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function GoogleSheetsSyncModal({ isOpen, onClose }: Props) {
  const { transactions, allTransactions, sharedBudgets, goals, shifts, customCategories, currentMonth } = useApp();

  const [settings, setSettings] = useState<GSheetSettings>({
    webhookUrl: '',
    autoSync: false,
    lastSyncTime: null,
    lastStatus: null,
    isConnected: false
  });

  const [inputUrl, setInputUrl] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [isAdvisorModalOpen, setIsAdvisorModalOpen] = useState(false);
  const [advisorName, setAdvisorName] = useState('ברירת מחדל');

  useEffect(() => {
    if (isOpen) {
      const s = getGSheetSettings();
      setSettings(s);
      setInputUrl(s.webhookUrl || '');
      setFeedback(null);
      const adv = findAdvisorByCode(getActiveAdvisorCode());
      setAdvisorName(adv?.name || 'תבנית מאסטר');
    }
  }, [isOpen, isAdvisorModalOpen]);

  if (!isOpen) return null;

  const handleSaveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = inputUrl.trim();
    if (!cleanUrl) {
      saveGSheetSettings({ webhookUrl: '', isConnected: false });
      setSettings(getGSheetSettings());
      setFeedback({ type: 'info', message: 'כתובת ה-Webhook נמחקה.' });
      return;
    }

    setIsTesting(true);
    setFeedback(null);
    const res = await testWebhookConnection(cleanUrl);
    setIsTesting(false);

    if (res.success) {
      saveGSheetSettings({ webhookUrl: cleanUrl, isConnected: true });
      setSettings(getGSheetSettings());
      setFeedback({ type: 'success', message: res.message });
    } else {
      setFeedback({ type: 'error', message: res.message });
    }
  };

  const handleToggleAutoSync = (enabled: boolean) => {
    saveGSheetSettings({ autoSync: enabled });
    setSettings(prev => ({ ...prev, autoSync: enabled }));
  };

  const handleManualSyncNow = async () => {
    if (!settings.webhookUrl) {
      setFeedback({ type: 'error', message: 'נא להזין ולחבר תחילה קישור Webhook של Google Sheets.' });
      return;
    }

    setIsSyncing(true);
    setFeedback(null);

    const res = await syncAllToGoogleSheets(
      transactions,
      sharedBudgets,
      goals,
      shifts,
      settings.webhookUrl
    );

    setIsSyncing(false);
    setSettings(getGSheetSettings());

    if (res.success) {
      setFeedback({ type: 'success', message: res.message });
    } else {
      setFeedback({ type: 'error', message: res.message });
    }
  };

  const handleExportFullExcel = async () => {
    try {
      setIsExportingExcel(true);
      setFeedback(null);
      const txsToExport = allTransactions && allTransactions.length > 0 ? allTransactions : transactions;
      await exportFullWorkbookExcel(
        txsToExport,
        sharedBudgets,
        goals,
        shifts,
        currentMonth,
        customCategories
      );
      setFeedback({
        type: 'success',
        message: 'דוח CalToSave V3 Master נוצר והורד בהצלחה! הקובץ כולל את כל הגרפים, הנוסחאות ועיצוב הדשבורד.'
      });
    } catch (err: any) {
      console.error('Export error:', err);
      setFeedback({
        type: 'error',
        message: 'שגיאה ביצירת קובץ ה-Excel: ' + (err?.message || 'אנא נסה שוב')
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const [isBuildingDashboard, setIsBuildingDashboard] = useState(false);

  const handleCopyScript = () => {
    navigator.clipboard.writeText(CALTOSAVE_V3_APPS_SCRIPT_CODE);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 3000);
  };

  const handleBuildDashboard = async () => {
    if (!settings.webhookUrl) {
      setFeedback({ type: 'error', message: 'נא להזין ולחבר תחילה קישור Webhook של Google Sheets.' });
      return;
    }

    setIsBuildingDashboard(true);
    setFeedback(null);
    const res = await requestBuildAnalyticsDashboard(settings.webhookUrl);
    setIsBuildingDashboard(false);

    if (res.success) {
      setFeedback({
        type: 'success',
        message: 'לוח הניתוח נוצר בהצלחה ב-Google Sheets! בדוק את הגיליון "📊 ניתוח קטגוריות ותשלומים".'
      });
    } else {
      setFeedback({ type: 'error', message: res.message });
    }
  };

  return (
    <div
      className="c2s-modal-overlay fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
      role="dialog"
      aria-modal="true"
      data-modal="true"
      dir="rtl"
    >
      <div className="c2s-modal-panel bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-2xl">
              <Database size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900">סנכרון נתונים (Google Sheets V3)</h3>
                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums">
                  חוזה 16 עמודות
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                סנכרון אוטומטי ומאובטח לדשבורד CalToSave V3
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
            aria-label="סגור"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-right text-slate-800">

          {/* Status & Feedback Banner */}
          {feedback && (
            <div
              className={`p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm font-bold shadow-xs animate-in fade-in ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : feedback.type === 'error'
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-blue-50 text-blue-800 border border-blue-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={18} className="shrink-0 text-rose-600" />
                )}
                <span>{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="סגור הודעה"
                className="p-1 hover:bg-black/5 rounded-lg transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Connection Status Card */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">סטטוס חיבור:</span>
                {settings.isConnected ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    מחובר ל-Google Sheets
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full">
                    טרם הוגדר קישור Webhook
                  </span>
                )}
              </div>
              {settings.lastSyncTime && (
                <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  סנכרון אחרון: {settings.lastSyncTime} {settings.lastStatus ? `(${settings.lastStatus})` : ''}
                </p>
              )}
            </div>

            {settings.isConnected && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleManualSyncNow}
                  disabled={isSyncing}
                  className="min-h-[38px] flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs py-2 px-3.5 rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
                  <span>{isSyncing ? 'מסנכרן...' : 'סנכרן נתונים כעת'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleBuildDashboard}
                  disabled={isBuildingDashboard}
                  className="min-h-[38px] flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs py-2 px-3.5 rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  <Database size={14} className={isBuildingDashboard ? 'animate-spin' : ''} />
                  <span>{isBuildingDashboard ? 'יוצר לוח...' : '📊 צור / רענן כלי ניתוח ב-Sheets'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Webhook Configuration Form */}
          <form onSubmit={handleSaveUrl} className="space-y-3 bg-white border border-slate-200 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <Link2 size={16} className="text-blue-600" />
                <span>כתובת Webhook של Google Apps Script:</span>
              </label>
              <button
                type="button"
                onClick={() => setShowScriptGuide(!showScriptGuide)}
                className="text-[11px] text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1 cursor-pointer"
              >
                <HelpCircle size={13} />
                <span>איך מקבלים את הקישור?</span>
                {showScriptGuide ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                dir="ltr"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="flex-1 min-h-[42px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-left dir-ltr focus:bg-white focus:border-blue-500 outline-none transition-all placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={isTesting}
                className="min-h-[42px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                <Send size={13} />
                <span>{isTesting ? 'בודק...' : 'שמור ואמת'}</span>
              </button>
            </div>

            {/* Auto-sync Toggle */}
            {settings.isConnected && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-800">סנכרון אוטומטי בזמן אמת</span>
                  <p className="text-[11px] text-slate-500">כל תנועה שתתווסף, תעודכן או תיקלט מ-Wallet תסונכרן מיידית לשיטס</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoSync}
                    onChange={(e) => handleToggleAutoSync(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            )}
          </form>

          {/* Guide Accordion */}
          {showScriptGuide && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 space-y-3 text-xs leading-relaxed animate-in fade-in">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-black text-blue-900 text-sm">הגדרת חיבור ודשבורד ב-Google Sheets:</h4>
                  <span className="text-[11px] text-blue-700 font-bold">כולל כלי ניתוח קטגוריות, תרשים עוגה, אמצעי תשלום והשוואת חודשים (v2.0)</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyScript}
                  className="min-h-[34px] flex items-center gap-1.5 bg-white border border-blue-300 hover:bg-blue-100 text-blue-800 font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
                >
                  {copiedScript ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedScript ? 'הקוד הועתק!' : 'העתק קוד סקריפט'}</span>
                </button>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-700 font-medium">
                <li>פתח את קובץ ה-<strong>Google Sheets</strong> שלך.</li>
                <li>בתפריט העליון לחץ על <strong>תוספים (Extensions)</strong> {'->'} <strong>Apps Script</strong>.</li>
                <li>מחק את כל הקוד הקיים שם, הדבק את הקוד החדש (לחץ "העתק קוד סקריפט"), ושמור (Ctrl+S).</li>
                <li>לחץ על <strong>Deploy (פריסה)</strong> בפינה למעלה {'->'} <strong>Manage deployments (ניהול פריסות)</strong> (או New deployment) {'->'} לחץ על סמל העיפרון ובחר <strong>New version (גרסה חדשה)</strong>, או צור פריסה חדשה כ-<strong>Web app</strong>.</li>
                <li>ודא שמוגדר: <em>Execute as: Me</em> ו-<em>Who has access: Anyone</em>. לחץ <strong>Deploy</strong> ואשר הרשאות.</li>
                <li>העתק את כתובת ה-Web app והדבק אותה בשדה כאן למעלה, או פתח את השיטס ולחץ בתפריט העליון על <strong>⚡ Cal2Save {'->'} 📊 צור / עדכן כלי ניתוח קטגוריות ותשלומים</strong>!</li>
              </ol>
            </div>
          )}

          {/* Export Files Section (CSV DATA & Full Excel) */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-emerald-600" />
              <h4 className="font-black text-slate-900 text-sm">ייצוא קבצים תואם CalToSave V3 (ללא Webhook)</h4>
            </div>
            <p className="text-xs text-slate-500">
              רוצה לייבא ישירות או לגבות את הנתונים במבנה המדויק של הדשבורד? ניתן להוריד קובץ מוכן בקליק:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => exportToGoogleSheetsCSV(allTransactions && allTransactions.length > 0 ? allTransactions : transactions, shifts)}
                className="min-h-[42px] flex items-center justify-center gap-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-bold text-xs py-2.5 px-3 rounded-xl shadow-2xs transition-all cursor-pointer c2s-btn-tap active:scale-[0.98]"
              >
                <Download size={14} className="text-emerald-600" />
                <span>הורד טבלת DATA (CSV 16 עמודות)</span>
              </button>

              <button
                type="button"
                onClick={handleExportFullExcel}
                disabled={isExportingExcel}
                className="min-h-[42px] flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs py-2.5 px-3 rounded-xl shadow-2xs transition-all cursor-pointer disabled:opacity-50 c2s-btn-tap active:scale-[0.98]"
              >
                {isExportingExcel ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={14} />
                )}
                <span>{isExportingExcel ? 'מייצר דוח V3 Master...' : 'הורד Excel מלא (תבנית V3 Master)'}</span>
              </button>
            </div>

            {/* Custom Advisor Excel Banner */}
            <div className="pt-2 border-t border-slate-200/80 mt-2">
              <button
                type="button"
                onClick={() => setIsAdvisorModalOpen(true)}
                className="w-full flex items-center justify-between p-3 bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200 rounded-xl transition-all cursor-pointer text-right c2s-btn-tap active:scale-[0.99]"
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-blue-600 text-white rounded-lg shrink-0">
                    <UserCheck size={16} />
                  </div>
                  <div>
                    <span className="font-black text-xs text-blue-950 block">
                      הורדת אקסל מותאם ליועץ פיננסי אישי
                    </span>
                    <span className="text-[11px] text-blue-700 block">
                      תבנית נוכחית: {advisorName} (קוד יועץ, קטגוריות מותאמות או העלאת תבנית)
                    </span>
                  </div>
                </div>
                <span className="text-xs font-bold text-blue-600 bg-white border border-blue-200 px-2.5 py-1 rounded-lg shrink-0 shadow-2xs">
                  פתח הגדרות יועץ ←
                </span>
              </button>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-500 tabular-nums">
            {(allTransactions && allTransactions.length > 0 ? allTransactions.length : transactions.length)} עסקאות | {sharedBudgets.length} תקציבים | {goals.length} יעדים
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer c2s-btn-tap active:scale-[0.98]"
          >
            סגור
          </button>
        </div>
      </div>

      {/* Advisor Custom Excel Modal */}
      {isAdvisorModalOpen && (
        <AdvisorExcelModal
          isOpen={isAdvisorModalOpen}
          onClose={() => setIsAdvisorModalOpen(false)}
        />
      )}
    </div>
  );
}
