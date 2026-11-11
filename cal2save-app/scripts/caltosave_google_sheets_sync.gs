/**
 * ============================================================================
 * CalToSave V3 — Google Sheets Webhook Bridge & Analytics Dashboard
 * Version: 2.0 (November 2026)
 * 
 * כולל כלי ניתוח מלאים וחיים:
 * 1. תרשים עוגה אינטראקטיבי של הוצאות לפי קטגוריה
 * 2. השוואת 3 חודשים אחרונים לפי קטגוריה + תרשים עמודות משווה
 * 3. ניתוח מלא לפי אמצעי תשלום (סכומים, אחוזים ומספר עסקאות) + תרשים
 * 4. פירוט חי של כל עסקאות החודש (מוזן מנוסחת FILTER דינמית וממוין מהחדש לישן)
 * 5. כרטיסיות KPI חודשיות (הכנסות, הוצאות, חיסכון נטו, % חיסכון)
 * 6. תפריט מותאם אישית ב-Google Sheets: "⚡ Cal2Save"
 * ============================================================================
 */

var DATA_HEADERS = [
  'transaction_id', 'date', 'type', 'variability', 'category_id',
  'payment_method_id', 'description', 'amount', 'currency', 'notes',
  'hourly_rate', 'hours', 'source', 'external_id', 'created_at', 'updated_at'
];

var BUDGETS_HEADERS = [
  'budget_id', 'month', 'category_id', 'budget_amount', 'created_at', 'updated_at'
];

var GOALS_HEADERS = [
  'goal_id', 'goal_icon', 'goal_name', 'target_amount', 'saved_amount',
  'target_date', 'status', 'is_primary', 'created_at', 'updated_at'
];

// מילון קטגוריות הוצאה (שם בעברית + מזהה קוד)
var CATEGORIES_REGISTRY = [
  { label: 'סופר או מכולת', id: 'food' },
  { label: 'מסעדות ובילויים', id: 'restaurant' },
  { label: 'דלק / תחבורה', id: 'fuel' },
  { label: 'תחבורה ציבורית', id: 'transport' },
  { label: 'טיפול לרכב / טסט', id: 'vehicle' },
  { label: 'קניות וביגוד', id: 'shopping' },
  { label: 'בילויים ופנאי', id: 'leisure' },
  { label: 'פארם ותרופות', id: 'health' },
  { label: 'משכנתא / שכירות', id: 'housing' },
  { label: 'חשבונות (חשמל/מים/ארנונה/גז)', id: 'bills' },
  { label: 'מנויים ותקשורת', id: 'subscriptions' },
  { label: 'חינוך וחוגים', id: 'education' },
  { label: 'מתנות ואירועים', id: 'gifts' },
  { label: 'חופשות וטיסות', id: 'vacation' },
  { label: 'טיפוח ומספרה', id: 'clothing_care' },
  { label: 'הוצאות עבודה / משרד', id: 'work' },
  { label: 'ביטוחים ועמלות', id: 'fees_insurance' },
  { label: 'אחר / ללא קטגוריה', id: 'other_expense' }
];

// מילון אמצעי תשלום (שם בעברית + מזהה קוד)
var PAYMENT_METHODS_REGISTRY = [
  { label: 'כרטיס אשראי', id: 'credit_card' },
  { label: 'Google Pay', id: 'google_pay' },
  { label: 'Apple Pay', id: 'apple_pay' },
  { label: 'ביט (Bit)', id: 'bit' },
  { label: 'פייבוקס (Paybox)', id: 'paybox' },
  { label: 'מזומן', id: 'cash' },
  { label: 'העברה בנקאית', id: 'bank_transfer' },
  { label: 'הוראת קבע', id: 'standing_order' },
  { label: 'אחר', id: 'other' }
];

/**
 * מופעל אוטומטית בפתיחת קובץ ה-Google Sheets: מוסיף תפריט עליון
 */
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    ui.createMenu('⚡ Cal2Save')
      .addItem('📊 צור / עדכן כלי ניתוח קטגוריות ותשלומים', 'buildAnalyticsDashboard')
      .addItem('🔄 סנכרן תמונת חודש מלאה', 'refreshMonthlyView')
      .addSeparator()
      .addItem('ℹ️ בדיקת סטטוס חיבור', 'testBridgeStatus')
      .addToUi();
  } catch (e) {
    // הרצה ברקע ללא ממשק משתמש
  }
}

function testBridgeStatus() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var dataSheet = ss.getSheetByName('DATA');
  var count = dataSheet ? Math.max(0, dataSheet.getLastRow() - 1) : 0;
  ui.alert('סטטוס Cal2Save', 'החיבור תקין!\nסה"כ עסקאות שמורות ב-DATA: ' + count, ui.ButtonSet.OK);
}

function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: 'ok',
    version: '2.0',
    app: 'CalToSave V3 Integration & Analytics Bridge',
    time: new Date().toISOString()
  })).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);

    var rawPostData = e.postData ? e.postData.contents : '';
    if (!rawPostData) {
      return jsonError(400, 'EMPTY_PAYLOAD', 'No payload received');
    }

    var payload = JSON.parse(rawPostData);
    var action = payload.action || 'sync_all';
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'test_connection') {
      return jsonSuccess({ message: 'חיבור ל-Google Sheets תקין ומאומת בהצלחה!' });
    }

    if (action === 'sync_all' || action === 'sync_transactions') {
      var result = handleSyncAll(ss, payload);
      // עדכון אוטומטי של דשבורד הניתוח
      try {
        buildAnalyticsDashboard();
      } catch (errDash) {
        console.warn('Dashboard build warning:', errDash);
      }
      return jsonSuccess(result);
    }

    if (action === 'upsert_transaction') {
      var resTx = handleUpsertTransaction(ss, payload.transaction);
      return jsonSuccess(resTx);
    }

    if (action === 'delete_transaction') {
      var resDel = handleDeleteTransaction(ss, payload.transaction_id);
      return jsonSuccess(resDel);
    }

    if (action === 'build_dashboard') {
      buildAnalyticsDashboard();
      return jsonSuccess({ message: 'לוח ניתוח קטגוריות ותשלומים נוצר בהצלחה!' });
    }

    return jsonError(400, 'INVALID_ACTION', 'Action not recognized: ' + action);

  } catch (err) {
    return jsonError(500, 'INTERNAL_ERROR', err.toString());
  } finally {
    lock.releaseLock();
  }
}

/**
 * סנכרון מלא של כל הנתונים (עסקאות, תקציבים, יעדים)
 */
function handleSyncAll(ss, payload) {
  var dataSheet = getOrCreateSheet(ss, 'DATA', DATA_HEADERS);
  var budgetsSheet = getOrCreateSheet(ss, 'Budgets', BUDGETS_HEADERS);
  var goalsSheet = getOrCreateSheet(ss, 'Goals', GOALS_HEADERS);

  var txResults = { inserted: 0, updated: 0 };
  var budgetResults = { inserted: 0, updated: 0 };
  var goalResults = { inserted: 0, updated: 0 };

  if (payload.transactions && Array.isArray(payload.transactions)) {
    txResults = syncTransactionsToSheet(dataSheet, payload.transactions);
  }

  if (payload.budgets && Array.isArray(payload.budgets)) {
    budgetResults = syncBudgetsToSheet(budgetsSheet, payload.budgets);
  }

  if (payload.goals && Array.isArray(payload.goals)) {
    goalResults = syncGoalsToSheet(goalsSheet, payload.goals);
  }

  return {
    message: 'הסנכרון הושלם בהצלחה!',
    transactions: txResults,
    budgets: budgetResults,
    goals: goalResults,
    syncedAt: new Date().toISOString()
  };
}

/**
 * סנכרון אידמפוטנטי ל-DATA לפי transaction_id
 */
function syncTransactionsToSheet(sheet, transactions) {
  var lastRow = sheet.getLastRow();
  var existingIds = {};

  if (lastRow > 1) {
    var idRange = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idRange.length; i++) {
      var id = String(idRange[i][0]).trim();
      if (id) {
        existingIds[id] = i + 2;
      }
    }
  }

  var insertedCount = 0;
  var updatedCount = 0;
  var rowsToAppend = [];

  for (var k = 0; k < transactions.length; k++) {
    var row = transactions[k];
    var txArray = Array.isArray(row) ? row.slice() : txObjectToArray(row);
    var txId = String(txArray[0]).trim();
    if (!txId) continue;

    // המרת תאריך לאובייקט Date תקני
    txArray[1] = parseDateValue(txArray[1]);

    if (existingIds[txId]) {
      var targetRow = existingIds[txId];
      sheet.getRange(targetRow, 1, 1, 16).setValues([txArray]);
      updatedCount++;
    } else {
      rowsToAppend.push(txArray);
      insertedCount++;
    }
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, 16).setValues(rowsToAppend);
  }

  // עיצוב עמודת תאריכים וסכומים
  var totalRows = sheet.getLastRow();
  if (totalRows > 1) {
    sheet.getRange(2, 2, totalRows - 1, 1).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(2, 8, totalRows - 1, 1).setNumberFormat('₪#,##0.00');
  }

  return { inserted: insertedCount, updated: updatedCount };
}

function syncBudgetsToSheet(sheet, budgets) {
  var lastRow = sheet.getLastRow();
  var existingIds = {};
  if (lastRow > 1) {
    var idRange = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idRange.length; i++) {
      var id = String(idRange[i][0]).trim();
      if (id) existingIds[id] = i + 2;
    }
  }

  var inserted = 0, updated = 0;
  var rowsToAppend = [];
  for (var k = 0; k < budgets.length; k++) {
    var bArray = Array.isArray(budgets[k]) ? budgets[k] : budgetObjectToArray(budgets[k]);
    var bId = String(bArray[0]).trim();
    if (!bId) continue;

    if (existingIds[bId]) {
      sheet.getRange(existingIds[bId], 1, 1, 6).setValues([bArray]);
      updated++;
    } else {
      rowsToAppend.push(bArray);
      inserted++;
    }
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, 6).setValues(rowsToAppend);
  }
  return { inserted: inserted, updated: updated };
}

function syncGoalsToSheet(sheet, goals) {
  var lastRow = sheet.getLastRow();
  var existingIds = {};
  if (lastRow > 1) {
    var idRange = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idRange.length; i++) {
      var id = String(idRange[i][0]).trim();
      if (id) existingIds[id] = i + 2;
    }
  }

  var inserted = 0, updated = 0;
  var rowsToAppend = [];
  for (var k = 0; k < goals.length; k++) {
    var gArray = Array.isArray(goals[k]) ? goals[k] : goalObjectToArray(goals[k]);
    var gId = String(gArray[0]).trim();
    if (!gId) continue;

    if (existingIds[gId]) {
      sheet.getRange(existingIds[gId], 1, 1, 10).setValues([gArray]);
      updated++;
    } else {
      rowsToAppend.push(gArray);
      inserted++;
    }
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, 10).setValues(rowsToAppend);
  }
  return { inserted: inserted, updated: updated };
}

function handleUpsertTransaction(ss, tx) {
  var sheet = getOrCreateSheet(ss, 'DATA', DATA_HEADERS);
  var txArray = Array.isArray(tx) ? tx.slice() : txObjectToArray(tx);
  var txId = String(txArray[0]).trim();
  if (!txId) throw new Error('Missing transaction_id');

  txArray[1] = parseDateValue(txArray[1]);

  var lastRow = sheet.getLastRow();
  var targetRow = -1;
  if (lastRow > 1) {
    var idRange = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idRange.length; i++) {
      if (String(idRange[i][0]).trim() === txId) {
        targetRow = i + 2;
        break;
      }
    }
  }

  if (targetRow !== -1) {
    sheet.getRange(targetRow, 1, 1, 16).setValues([txArray]);
    return { success: true, action: 'updated', transaction_id: txId };
  } else {
    sheet.appendRow(txArray);
    var newRow = sheet.getLastRow();
    sheet.getRange(newRow, 2).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(newRow, 8).setNumberFormat('₪#,##0.00');
    return { success: true, action: 'inserted', transaction_id: txId };
  }
}

function handleDeleteTransaction(ss, txId) {
  var sheet = ss.getSheetByName('DATA');
  if (!sheet) return { success: true, deleted: false };
  var cleanId = String(txId).trim();
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return { success: true, deleted: false };

  var idRange = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < idRange.length; i++) {
    if (String(idRange[i][0]).trim() === cleanId) {
      sheet.deleteRow(i + 2);
      return { success: true, deleted: true, transaction_id: cleanId };
    }
  }
  return { success: true, deleted: false, message: 'Transaction not found' };
}

// ============================================================================
// 📊 בניית לוח הניתוח המלא ב-Google Sheets
// ============================================================================

/**
 * יוצר או מעדכן את גיליון "📊 ניתוח קטגוריות ותשלומים"
 * עם כל הכלים: תרשים עוגה, השוואת 3 חודשים, ניתוח אמצעי תשלום, ופירוט עסקאות
 */
function buildAnalyticsDashboard() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetName = '📊 ניתוח קטגוריות ותשלומים';
  var sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  sheet.setRightToLeft(true);

  // מחיקת תרשימים קודמים בגיליון זה כדי למנוע כפילויות
  var existingCharts = sheet.getCharts();
  for (var c = 0; c < existingCharts.length; c++) {
    sheet.removeChart(existingCharts[c]);
  }

  // 1. כותרת ראשית מעוצבת
  sheet.getRange('A1:X1').merge();
  sheet.getRange('A1')
    .setValue('📊 Cal2Save — לוח ניתוח קטגוריות, השוואת חודשים ואמצעי תשלום')
    .setFontWeight('bold')
    .setFontSize(15)
    .setFontColor('#ffffff')
    .setBackground('#0f172a')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 45);

  // 2. שורת בחירת חודש פעיל וכרטיסיות KPI ראשיות
  sheet.setRowHeight(3, 40);

  // בחירת חודש
  sheet.getRange('A3').setValue('חודש פעיל לניתוח:').setFontWeight('bold').setFontSize(11).setFontColor('#0f172a');
  var b3Cell = sheet.getRange('B3');
  if (!b3Cell.getValue()) {
    b3Cell.setFormula('=TEXT(TODAY(), "YYYY-MM")');
  }
  b3Cell.setFontWeight('bold').setFontSize(12).setBackground('#fef08a').setHorizontalAlignment('center');

  // KPI 1: סה"כ הכנסות החודש
  sheet.getRange('D3').setValue('סה"כ הכנסות:').setFontWeight('bold').setFontSize(10).setFontColor('#065f46');
  sheet.getRange('E3')
    .setFormula('=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Income", DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0)')
    .setFontWeight('bold').setFontSize(12).setNumberFormat('₪#,##0.00').setFontColor('#047857');

  // KPI 2: סה"כ הוצאות החודש
  sheet.getRange('G3').setValue('סה"כ הוצאות:').setFontWeight('bold').setFontSize(10).setFontColor('#991b1b');
  sheet.getRange('H3')
    .setFormula('=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0)')
    .setFontWeight('bold').setFontSize(12).setNumberFormat('₪#,##0.00').setFontColor('#dc2626');

  // KPI 3: חיסכון נטו
  sheet.getRange('J3').setValue('חיסכון נטו:').setFontWeight('bold').setFontSize(10).setFontColor('#1e40af');
  sheet.getRange('K3')
    .setFormula('=E3-H3')
    .setFontWeight('bold').setFontSize(12).setNumberFormat('₪#,##0.00')
    .setFontColor('#2563eb');

  // KPI 4: שיעור חיסכון
  sheet.getRange('M3').setValue('% חיסכון:').setFontWeight('bold').setFontSize(10).setFontColor('#475569');
  sheet.getRange('N3')
    .setFormula('=IF(E3>0, K3/E3, 0)')
    .setFontWeight('bold').setFontSize(12).setNumberFormat('0.0%')
    .setFontColor('#0f172a');

  // עיצוב תאי KPI
  sheet.getRange('C3:N3').setBackground('#f8fafc').setBorder(true, true, true, true, true, true, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);

  // ==========================================================================
  // חלק א': טבלת ניתוח קטגוריות החודש (עמודות A עד E)
  // ==========================================================================
  sheet.getRange('A5:E5').merge();
  sheet.getRange('A5')
    .setValue('🥧 פילוח הוצאות לפי קטגוריה (חודש נבחר)')
    .setFontWeight('bold').setFontSize(11).setBackground('#1e293b').setFontColor('#ffffff');

  var catHeaders = ['קטגוריה', 'מזהה', 'סה"כ הוצאות', '% מההוצאות', 'עסקאות'];
  sheet.getRange('A6:E6').setValues([catHeaders])
    .setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff').setHorizontalAlignment('center');

  var numCats = CATEGORIES_REGISTRY.length;
  for (var i = 0; i < numCats; i++) {
    var r = 7 + i;
    var cat = CATEGORIES_REGISTRY[i];
    sheet.getRange('A' + r).setValue(cat.label);
    sheet.getRange('B' + r).setValue(cat.id); // מזהה קוד

    // סה"כ הוצאות לקטגוריה: תומך גם במזהה וגם בשם העברי
    sheet.getRange('C' + r).setFormula(
      '=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, A' + r + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0) + ' +
      'IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, B' + r + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0)'
    ).setNumberFormat('₪#,##0.00');

    // אחוז מסך ההוצאות
    sheet.getRange('D' + r).setFormula('=IF($H$3>0, C' + r + '/$H$3, 0)').setNumberFormat('0.0%');

    // מספר עסקאות
    sheet.getRange('E' + r).setFormula(
      '=IFERROR(COUNTIFS(DATA!$C:$C, "Expense", DATA!$E:$E, A' + r + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0) + ' +
      'IFERROR(COUNTIFS(DATA!$C:$C, "Expense", DATA!$E:$E, B' + r + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0)'
    ).setNumberFormat('#,##0');

    // צבע שורות מתחלף
    var rowBg = (i % 2 === 0) ? '#ffffff' : '#f8fafc';
    sheet.getRange('A' + r + ':E' + r).setBackground(rowBg);
  }

  // שורת סיכום קטגוריות
  var catTotalRow = 7 + numCats;
  sheet.getRange('A' + catTotalRow).setValue('סה"כ').setFontWeight('bold');
  sheet.getRange('B' + catTotalRow).setValue('');
  sheet.getRange('C' + catTotalRow).setFormula('=SUM(C7:C' + (catTotalRow - 1) + ')').setFontWeight('bold').setNumberFormat('₪#,##0.00');
  sheet.getRange('D' + catTotalRow).setFormula('=SUM(D7:D' + (catTotalRow - 1) + ')').setFontWeight('bold').setNumberFormat('0.0%');
  sheet.getRange('E' + catTotalRow).setFormula('=SUM(E7:E' + (catTotalRow - 1) + ')').setFontWeight('bold').setNumberFormat('#,##0');
  sheet.getRange('A' + catTotalRow + ':E' + catTotalRow).setBackground('#e2e8f0');

  // הסתרת עמודה B (מזהה טכני) לתצוגה נקייה
  sheet.hideColumns(2);

  // ==========================================================================
  // תרשים עוגה אינטראקטיבי לקטגוריות (עמודות G עד L)
  // ==========================================================================
  try {
    var pieChart = sheet.newChart()
      .asPieChart()
      .setChartType(SpreadsheetApp.ChartType.PIE)
      .addRange(sheet.getRange('A6:A' + (catTotalRow - 1)))
      .addRange(sheet.getRange('C6:C' + (catTotalRow - 1)))
      .setPosition(5, 7, 5, 5)
      .setOption('title', 'התפלגות הוצאות לפי קטגוריה (חודש פעיל)')
      .setOption('is3D', true)
      .setOption('width', 460)
      .setOption('height', 360)
      .setOption('legend', { position: 'right' })
      .build();
    sheet.insertChart(pieChart);
  } catch (eChart1) {
    console.warn('Error inserting Pie Chart:', eChart1);
  }

  // ==========================================================================
  // חלק ב': ניתוח לפי אמצעי תשלום (עמודות N עד R)
  // ==========================================================================
  sheet.getRange('N5:R5').merge();
  sheet.getRange('N5')
    .setValue('💳 ניתוח הוצאות לפי אמצעי תשלום')
    .setFontWeight('bold').setFontSize(11).setBackground('#1e293b').setFontColor('#ffffff');

  var payHeaders = ['אמצעי תשלום', 'מזהה', 'סה"כ הוצאות', '% מההוצאות', 'עסקאות'];
  sheet.getRange('N6:R6').setValues([payHeaders])
    .setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff').setHorizontalAlignment('center');

  var numPay = PAYMENT_METHODS_REGISTRY.length;
  for (var j = 0; j < numPay; j++) {
    var pr = 7 + j;
    var pm = PAYMENT_METHODS_REGISTRY[j];
    sheet.getRange('N' + pr).setValue(pm.label);
    sheet.getRange('O' + pr).setValue(pm.id);

    sheet.getRange('P' + pr).setFormula(
      '=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$F:$F, N' + pr + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0) + ' +
      'IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$F:$F, O' + pr + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0)'
    ).setNumberFormat('₪#,##0.00');

    sheet.getRange('Q' + pr).setFormula('=IF($H$3>0, P' + pr + '/$H$3, 0)').setNumberFormat('0.0%');

    sheet.getRange('R' + pr).setFormula(
      '=IFERROR(COUNTIFS(DATA!$C:$C, "Expense", DATA!$F:$F, N' + pr + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0) + ' +
      'IFERROR(COUNTIFS(DATA!$C:$C, "Expense", DATA!$F:$F, O' + pr + ', DATA!$B:$B, ">="&DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 0)'
    ).setNumberFormat('#,##0');

    var pBg = (j % 2 === 0) ? '#ffffff' : '#f8fafc';
    sheet.getRange('N' + pr + ':R' + pr).setBackground(pBg);
  }

  var payTotalRow = 7 + numPay;
  sheet.getRange('N' + payTotalRow).setValue('סה"כ').setFontWeight('bold');
  sheet.getRange('O' + payTotalRow).setValue('');
  sheet.getRange('P' + payTotalRow).setFormula('=SUM(P7:P' + (payTotalRow - 1) + ')').setFontWeight('bold').setNumberFormat('₪#,##0.00');
  sheet.getRange('Q' + payTotalRow).setFormula('=SUM(Q7:Q' + (payTotalRow - 1) + ')').setFontWeight('bold').setNumberFormat('0.0%');
  sheet.getRange('R' + payTotalRow).setFormula('=SUM(R7:R' + (payTotalRow - 1) + ')').setFontWeight('bold').setNumberFormat('#,##0');
  sheet.getRange('N' + payTotalRow + ':R' + payTotalRow).setBackground('#e2e8f0');

  sheet.hideColumns(15); // הסתרת עמודה O (מזהה טכני)

  // תרשים דונאט לאמצעי תשלום (עמודות T עד Y)
  try {
    var payChart = sheet.newChart()
      .asPieChart()
      .setChartType(SpreadsheetApp.ChartType.PIE)
      .addRange(sheet.getRange('N6:N' + (payTotalRow - 1)))
      .addRange(sheet.getRange('P6:P' + (payTotalRow - 1)))
      .setPosition(5, 20, 5, 5)
      .setOption('title', 'התפלגות לפי אמצעי תשלום')
      .setOption('pieHole', 0.4)
      .setOption('width', 440)
      .setOption('height', 360)
      .build();
    sheet.insertChart(payChart);
  } catch (eChart2) {
    console.warn('Error inserting Payment Chart:', eChart2);
  }

  // ==========================================================================
  // חלק ג': השוואת שלושה חודשים אחרונים לפי קטגוריה (שורה 28 ומטה)
  // ==========================================================================
  var compStartRow = Math.max(catTotalRow, payTotalRow) + 3;

  sheet.getRange('A' + compStartRow + ':F' + compStartRow).merge();
  sheet.getRange('A' + compStartRow)
    .setValue('📈 השוואת שלושה חודשים אחרונים לפי קטגוריה')
    .setFontWeight('bold').setFontSize(11).setBackground('#1e293b').setFontColor('#ffffff');

  var compHeaderRow = compStartRow + 1;
  sheet.getRange('A' + compHeaderRow).setValue('קטגוריה').setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
  // חודשים דינמיים לפי החודש הנבחר ב-B3
  sheet.getRange('B' + compHeaderRow).setFormula('=TEXT(EDATE(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), -2), "YYYY-MM")').setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
  sheet.getRange('C' + compHeaderRow).setFormula('=TEXT(EDATE(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), -1), "YYYY-MM")').setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
  sheet.getRange('D' + compHeaderRow).setFormula('=$B$3').setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
  sheet.getRange('E' + compHeaderRow).setValue('שינוי מול חודש קודם (₪)').setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');
  sheet.getRange('F' + compHeaderRow).setValue('מגמה (%)').setFontWeight('bold').setBackground('#334155').setFontColor('#ffffff');

  for (var k = 0; k < numCats; k++) {
    var cr = compHeaderRow + 1 + k;
    var cObj = CATEGORIES_REGISTRY[k];
    sheet.getRange('A' + cr).setValue(cObj.label);

    // לפני חודשיים
    sheet.getRange('B' + cr).setFormula(
      '=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, A' + cr + ', DATA!$B:$B, ">="&DATE(LEFT(B$' + compHeaderRow + ',4), RIGHT(B$' + compHeaderRow + ',2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT(B$' + compHeaderRow + ',4), RIGHT(B$' + compHeaderRow + ',2), 1), 0)), 0) + ' +
      'IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, "' + cObj.id + '", DATA!$B:$B, ">="&DATE(LEFT(B$' + compHeaderRow + ',4), RIGHT(B$' + compHeaderRow + ',2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT(B$' + compHeaderRow + ',4), RIGHT(B$' + compHeaderRow + ',2), 1), 0)), 0)'
    ).setNumberFormat('₪#,##0.00');

    // חודש קודם
    sheet.getRange('C' + cr).setFormula(
      '=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, A' + cr + ', DATA!$B:$B, ">="&DATE(LEFT(C$' + compHeaderRow + ',4), RIGHT(C$' + compHeaderRow + ',2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT(C$' + compHeaderRow + ',4), RIGHT(C$' + compHeaderRow + ',2), 1), 0)), 0) + ' +
      'IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, "' + cObj.id + '", DATA!$B:$B, ">="&DATE(LEFT(C$' + compHeaderRow + ',4), RIGHT(C$' + compHeaderRow + ',2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT(C$' + compHeaderRow + ',4), RIGHT(C$' + compHeaderRow + ',2), 1), 0)), 0)'
    ).setNumberFormat('₪#,##0.00');

    // חודש נוכחי
    sheet.getRange('D' + cr).setFormula(
      '=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, A' + cr + ', DATA!$B:$B, ">="&DATE(LEFT(D$' + compHeaderRow + ',4), RIGHT(D$' + compHeaderRow + ',2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT(D$' + compHeaderRow + ',4), RIGHT(D$' + compHeaderRow + ',2), 1), 0)), 0) + ' +
      'IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$E:$E, "' + cObj.id + '", DATA!$B:$B, ">="&DATE(LEFT(D$' + compHeaderRow + ',4), RIGHT(D$' + compHeaderRow + ',2), 1), DATA!$B:$B, "<="&EOMONTH(DATE(LEFT(D$' + compHeaderRow + ',4), RIGHT(D$' + compHeaderRow + ',2), 1), 0)), 0)'
    ).setNumberFormat('₪#,##0.00');

    // שינוי בש"ח
    sheet.getRange('E' + cr).setFormula('=D' + cr + '-C' + cr).setNumberFormat('₪#,##0.00');

    // מגמה %
    sheet.getRange('F' + cr).setFormula('=IF(C' + cr + '>0, (D' + cr + '-C' + cr + ')/C' + cr + ', IF(D' + cr + '>0, 1, 0))').setNumberFormat('0.0%');

    var cBg = (k % 2 === 0) ? '#ffffff' : '#f8fafc';
    sheet.getRange('A' + cr + ':F' + cr).setBackground(cBg);
  }

  // תרשים עמודות משווה ל-3 החודשים
  try {
    var compChart = sheet.newChart()
      .asColumnChart()
      .setChartType(SpreadsheetApp.ChartType.COLUMN)
      .addRange(sheet.getRange('A' + compHeaderRow + ':D' + (compHeaderRow + 10))) // 10 קטגוריות מובילות
      .setPosition(compStartRow, 8, 5, 5)
      .setOption('title', 'השוואת הוצאות לפי קטגוריה (3 חודשים אחרונים)')
      .setOption('width', 650)
      .setOption('height', 380)
      .setOption('legend', { position: 'top' })
      .build();
    sheet.insertChart(compChart);
  } catch (eChart3) {
    console.warn('Error inserting Comparison Chart:', eChart3);
  }

  // ==========================================================================
  // חלק ד': פירוט כל העסקאות לחודש הנבחר (נוסחת FILTER דינמית)
  // ==========================================================================
  var txStartRow = compHeaderRow + numCats + 3;

  sheet.getRange('A' + txStartRow + ':H' + txStartRow).merge();
  sheet.getRange('A' + txStartRow)
    .setValue('📋 פירוט כל העסקאות לחודש הנבחר (מתעדכן אוטומטית מ-DATA)')
    .setFontWeight('bold').setFontSize(12).setBackground('#0f172a').setFontColor('#ffffff');

  var txHeaderRow = txStartRow + 1;
  var txHeaders = ['תאריך', 'סוג תנועה', 'קביעות', 'קטגוריה', 'בית עסק / תיאור', 'אמצעי תשלום', 'סכום (₪)', 'הערות'];
  sheet.getRange('A' + txHeaderRow + ':H' + txHeaderRow).setValues([txHeaders])
    .setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff').setHorizontalAlignment('center');

  // נוסחת FILTER + SORT דינמית המחזירה את כל עסקאות החודש שנבחר ב-B3
  var txFormulaRow = txHeaderRow + 1;
  sheet.getRange('A' + txFormulaRow).setFormula(
    '=IFERROR(SORT(FILTER({DATA!B2:B, DATA!C2:C, DATA!D2:D, DATA!E2:E, DATA!G2:G, DATA!F2:F, DATA!H2:H, DATA!J2:J}, ' +
    'DATA!B2:B >= DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), ' +
    'DATA!B2:B <= EOMONTH(DATE(LEFT($B$3,4), RIGHT($B$3,2), 1), 0)), 1, FALSE), ' +
    '"אין עדיין עסקאות עבור חודש זה")'
  );

  // עיצוב עמודות התאריך והסכום של הטבלה הדינמית
  sheet.getRange('A' + txFormulaRow + ':A' + (txFormulaRow + 150)).setNumberFormat('yyyy-mm-dd');
  sheet.getRange('G' + txFormulaRow + ':G' + (txFormulaRow + 150)).setNumberFormat('₪#,##0.00');

  // התאמת רוחב עמודות לקריאות מושלמת
  sheet.setColumnWidth(1, 160); // קטגוריה / תאריך
  sheet.setColumnWidth(2, 80);  // מזהה
  sheet.setColumnWidth(3, 110); // סה"כ
  sheet.setColumnWidth(4, 90);  // %
  sheet.setColumnWidth(5, 80);  // עסקאות
  sheet.setColumnWidth(6, 120); // אמצעי תשלום
  sheet.setColumnWidth(7, 110); // סכום
  sheet.setColumnWidth(8, 200); // הערות

  SpreadsheetApp.flush();
  return { success: true, message: 'לוח הניתוח נוצר בהצלחה!' };
}

/**
 * רענון של תמונת חודש המקורית (Monthly View)
 */
function refreshMonthlyView() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var mv = ss.getSheetByName('Monthly View');
  if (!mv) return;

  // הפיכת התאים המרכזיים ב-Monthly View לנוסחאות חיות במקום ערכים מוקפאים
  try {
    mv.getRange('D7').setFormula('=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Income", DATA!$B:$B, ">="&DATE(YEAR(A3), MONTH(A3), 1), DATA!$B:$B, "<="&EOMONTH(A3, 0)), 0)');
    mv.getRange('J7').setFormula('=IFERROR(SUMIFS(DATA!$H:$H, DATA!$C:$C, "Expense", DATA!$B:$B, ">="&DATE(YEAR(A3), MONTH(A3), 1), DATA!$B:$B, "<="&EOMONTH(A3, 0)), 0)');
    mv.getRange('O7').setFormula('=D7-J7');
    mv.getRange('T7').setFormula('=IF(D7>0, O7/D7, 0)');
  } catch (e) {
    console.warn('refreshMonthlyView error:', e);
  }
}

// ============================================================================
// פונקציות עזר (Helpers)
// ============================================================================

function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#f1f5f9');
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#f1f5f9');
  }
  return sheet;
}

function parseDateValue(val) {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val === 'number') {
    // Excel serial date to JS Date
    return new Date(Math.round((val - 25569) * 86400 * 1000));
  }
  if (typeof val === 'string') {
    var clean = val.split('T')[0];
    var parts = clean.split('-');
    if (parts.length === 3) {
      return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }
  }
  return new Date(val);
}

function txObjectToArray(obj) {
  return [
    obj.transaction_id || '',
    parseDateValue(obj.date),
    obj.type || 'Expense',
    obj.variability || 'Variable',
    obj.category_id || 'other_expense',
    obj.payment_method_id || 'credit_card',
    obj.description || '',
    obj.amount || 0,
    obj.currency || 'ILS',
    obj.notes || '',
    obj.hourly_rate !== undefined ? obj.hourly_rate : null,
    obj.hours !== undefined ? obj.hours : null,
    obj.source || 'app',
    obj.external_id || '',
    obj.created_at || new Date().toISOString(),
    obj.updated_at || new Date().toISOString()
  ];
}

function budgetObjectToArray(obj) {
  return [
    obj.budget_id || '',
    obj.month || '',
    obj.category_id || '',
    obj.budget_amount || 0,
    obj.created_at || new Date().toISOString(),
    obj.updated_at || new Date().toISOString()
  ];
}

function goalObjectToArray(obj) {
  return [
    obj.goal_id || '',
    obj.goal_icon || '',
    obj.goal_name || '',
    obj.target_amount || 0,
    obj.saved_amount || 0,
    obj.target_date || '',
    obj.status || 'Active',
    obj.is_primary ? 'TRUE' : 'FALSE',
    obj.created_at || new Date().toISOString(),
    obj.updated_at || new Date().toISOString()
  ];
}

function jsonSuccess(data) {
  return ContentService.createTextOutput(JSON.stringify(Object.assign({ success: true }, data)))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonError(code, errorCode, message) {
  return ContentService.createTextOutput(JSON.stringify({
    success: false,
    httpStatus: code,
    code: errorCode,
    message: message
  })).setMimeType(ContentService.MimeType.JSON);
}
