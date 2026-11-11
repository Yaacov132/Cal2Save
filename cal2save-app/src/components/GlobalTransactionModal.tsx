'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useApp } from '@/context/TransactionContext';

// Dynamically load heavy modals on demand to preserve RAM and keep initial page load blazing fast!
const TransactionModal = dynamic(() => import('@/components/TransactionModal'), {
  ssr: false
});
const BankStatementScannerModal = dynamic(() => import('@/components/BankStatementScannerModal'), {
  ssr: false
});

/**
 * GlobalTransactionModal - renders the single global TransactionModal instance
 * and the global BankStatementScannerModal so it can be opened from ANY page in the app
 * (Dashboard, Analytics, Hourly, Loans, Savings, Travel, Wishlist, etc.).
 */
export default function GlobalTransactionModal() {
  const { isAddModalOpen, openAddModal, closeAddModal, modalEditingTransaction, modalInitialData } = useApp();
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  useEffect(() => {
    const handleAddTx = (e: any) => {
      openAddModal(e.detail);
    };
    const handleOpenScanner = () => {
      setIsScannerOpen(true);
    };

    window.addEventListener('c2s_add_transaction', handleAddTx);
    window.addEventListener('c2s_open_bank_scanner', handleOpenScanner);

    return () => {
      window.removeEventListener('c2s_add_transaction', handleAddTx);
      window.removeEventListener('c2s_open_bank_scanner', handleOpenScanner);
    };
  }, [openAddModal]);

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
      {isScannerOpen && (
        <BankStatementScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
        />
      )}
    </>
  );
}
