'use client';

import React, { useState, useEffect } from 'react';
import TransactionModal from '@/components/TransactionModal';
import BankStatementScannerModal from '@/components/BankStatementScannerModal';
import { useApp } from '@/context/TransactionContext';

/**
 * GlobalTransactionModal - renders the single global TransactionModal instance
 * and the global BankStatementScannerModal so it can be opened from ANY page in the app
 * (Dashboard, Analytics, Hourly, Loans, Savings, Travel, Wishlist, etc.).
 */
export default function GlobalTransactionModal() {
  const { 
    isAddModalOpen, 
    openAddModal, 
    closeAddModal, 
    modalEditingTransaction, 
    modalInitialData,
    isBankScannerOpen,
    openBankScanner,
    closeBankScanner
  } = useApp();

  useEffect(() => {
    const handleAddTx = (e: any) => {
      openAddModal(e.detail);
    };
    const handleOpenScanner = () => {
      openBankScanner();
    };

    window.addEventListener('c2s_add_transaction', handleAddTx);
    window.addEventListener('c2s_open_bank_scanner', handleOpenScanner);

    return () => {
      window.removeEventListener('c2s_add_transaction', handleAddTx);
      window.removeEventListener('c2s_open_bank_scanner', handleOpenScanner);
    };
  }, [openAddModal, openBankScanner]);

  return (
    <>
      {isAddModalOpen && (
        <TransactionModal
          isOpen={isAddModalOpen}
          onClose={closeAddModal}
          editingTransaction={modalEditingTransaction}
          initialData={modalInitialData}
        />
      )}
      {isBankScannerOpen && (
        <BankStatementScannerModal
          isOpen={isBankScannerOpen}
          onClose={closeBankScanner}
        />
      )}
    </>
  );
}
