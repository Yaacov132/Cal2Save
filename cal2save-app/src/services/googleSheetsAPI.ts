export interface Transaction {
  id: string;
  amount: number;
  type: 'income' | 'expense';
  isFixed: boolean;
  category: string;
  date: string;
  paymentMethod: string;
  notes?: string;
}

export interface GoogleSheetsAPIContract {
  spreadsheetId: string;
  sheetName: string;
}

/**
 * googleSheetsAPI
 * 
 * This service handles the direct connection to Google Sheets based on the API Contract.
 * It formats transactions into a JSON payload ready to be pushed to the designated Sheet.
 */
export const googleSheetsAPI = {
  config: {
    spreadsheetId: process.env.NEXT_PUBLIC_GOOGLE_SHEETS_ID || '',
    sheetName: 'Transactions',
  } as GoogleSheetsAPIContract,

  /**
   * Formats a transaction into the required array format for Google Sheets.
   */
  formatPayload(transaction: Transaction): (string | number | boolean)[] {
    return [
      transaction.id,
      transaction.date,
      transaction.type,
      transaction.amount,
      transaction.category,
      transaction.isFixed ? 'Yes' : 'No',
      transaction.paymentMethod,
      transaction.notes || '',
      new Date().toISOString(), // Timestamp of entry
    ];
  },

  /**
   * Pushes a new transaction to the Google Sheet.
   * Note: In a real environment, this would call a secure backend endpoint
   * or use an authenticated Google APIs client library.
   */
  async addTransaction(transaction: Transaction): Promise<boolean> {
    try {
      const payload = this.formatPayload(transaction);
      
      console.log('Sending payload to Google Sheets...', {
        spreadsheetId: this.config.spreadsheetId,
        sheetName: this.config.sheetName,
        data: payload
      });

      // TODO: Replace with actual Google Sheets API call or internal backend call
      // e.g., 
      // await fetch('/api/sheets/append', {
      //   method: 'POST',
      //   body: JSON.stringify({ data: payload })
      // });

      return true;
    } catch (error) {
      console.error('Failed to sync with Google Sheets', error);
      return false;
    }
  }
};
