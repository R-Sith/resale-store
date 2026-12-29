import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import type { Product } from './shared/types';
import { ToastContainer } from './components/common/UI';
import { AuthModal } from './components/auth/AuthModal';
import { StoreHeader } from './components/storefront/StoreHeader';
import { StorefrontHome } from './components/storefront/StorefrontHome';
import { ProductDetailModal } from './components/storefront/ProductDetailModal';
import { CartDrawer } from './components/storefront/CartDrawer';
import { CheckoutView } from './components/storefront/CheckoutView';
import { AccountView } from './components/storefront/AccountView';
import { StoreFooter } from './components/storefront/StoreFooter';
import { AdminLayout } from './components/admin/AdminLayout';

function AppShell() {
  const { route } = useApp();
  const [activeCollection, setActiveCollection] = useState('all');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  if (route === 'admin') {
    return (
      <>
        <AdminLayout />
        <AuthModal />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="storefront-shell min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      <StoreHeader onSelectCollection={setActiveCollection} />

      <div className="flex-1">
        {route === 'store' && (
          <StorefrontHome
            activeCollection={activeCollection}
            onChangeCollection={setActiveCollection}
            onSelectProduct={setSelectedProduct}
          />
        )}
        {route === 'checkout' && <CheckoutView />}
        {route === 'account' && <AccountView />}
      </div>

      <StoreFooter />

      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onSelectProduct={setSelectedProduct}
      />
      <CartDrawer />
      <AuthModal />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
