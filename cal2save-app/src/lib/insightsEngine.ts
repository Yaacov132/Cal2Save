import { Transaction } from '../services/googleSheetsAPI';

export interface Insight {
  id: string;
  type: 'warning' | 'info' | 'success' | 'alert';
  title: string;
  description: string;
}

/**
 * מזהה כפל תשלומים על שירותים זהים באותו חודש
 * (למשל: פעמיים חשבון אינטרנט, כפל ביטוחים, וכו')
 */
export function detectDuplicateBills(transactions: Transaction[]): Insight[] {
  const insights: Insight[] = [];
  
  // נסנן רק הוצאות מהחודש הנוכחי (במערכת אמיתית נסנן לפי תאריך)
  const currentMonthExpenses = transactions.filter(t => t.type === 'expense');

  // קטגוריות שבהן נחפש כפילויות
  const targetCategories = ['אינטרנט', 'סלולר', 'חשמל', 'מים', 'ארנונה', 'ביטוח', 'מנויים'];

  // מיפוי הוצאות לפי קטגוריה
  const categoryCount: Record<string, Transaction[]> = {};

  currentMonthExpenses.forEach(t => {
    const nonBillCats = ['סופר או מכולת', 'מסעדות ובילויים', 'ביגוד והנעלה', 'טיפוח ומספרה', 'פארם ותרופות'];
    if (nonBillCats.includes(t.category)) return;
    // נחפש אם שם הקטגוריה או ההערה מכילים מילות מפתח של שירותים
    const isTarget = targetCategories.some(cat => 
      t.category.includes(cat) || (t.notes && t.notes.includes(cat))
    );

    if (isTarget) {
      if (!categoryCount[t.category]) {
        categoryCount[t.category] = [];
      }
      categoryCount[t.category].push(t);
    }
  });

  // יצירת תובנות על בסיס כפילויות
  Object.entries(categoryCount).forEach(([category, transList]) => {
    if (transList.length > 1) {
      const totalAmount = transList.reduce((sum, t) => sum + t.amount, 0);
      insights.push({
        id: `dup-${category}-${Date.now()}`,
        type: 'alert',
        title: 'זיהוי כפל תשלומים!',
        description: `זיהינו ${transList.length} חיובים בקטגוריית "${category}" החודש, בסך כולל של ₪${totalAmount}. האם זה תקין?`,
      });
    }
  });

  return insights;
}

// פונקציה לדוגמה שמחזירה תובנות חכמות כלליות
export function generateSmartInsights(transactions: Transaction[]): Insight[] {
  const insights: Insight[] = [];
  
  // בדיקת כפילויות
  const duplicateInsights = detectDuplicateBills(transactions);
  insights.push(...duplicateInsights);

  return insights;
}
