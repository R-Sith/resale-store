import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastContainer } from './components/common/UI';
import { AuthModal } from './components/auth/AuthModal';
import { StoreHeader } from './components/storefront/StoreHeader';
import { StorefrontHome } from './components/storefront/StorefrontHome';
import { ProductDetailPage } from './components/storefront/ProductDetailPage';
import { CartDrawer } from './components/storefront/CartDrawer';
import { CheckoutView } from './components/storefront/CheckoutView';
import { AccountView } from './components/storefront/AccountView';
import { StoreFooter } from './components/storefront/StoreFooter';
import { AdminLayout } from './components/admin/AdminLayout';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F2F4F7] text-[#101828] p-6">
          <div className="max-w-md w-full bg-white border border-[#E4E7EC] rounded-lg p-6 text-center space-y-4">
            <h1 className="text-lg font-semibold">Something went wrong</h1>
            <p className="text-sm text-[#475467]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.hash = '';
                window.location.reload();
              }}
              className="px-5 py-2.5 rounded-md bg-[#0066CC] hover:bg-[#0052A3] text-white text-sm font-medium cursor-pointer"
            >
              Reload Store
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppShell() {
  const { route, activeProductId, openProduct } = useApp();
  const [activeCollection, setActiveCollection] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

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
      <StoreHeader
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        onSelectCollection={setActiveCollection}
      />

      <div className="flex-1">
        {route === 'store' && (
          <StorefrontHome
            activeCollection={activeCollection}
            onChangeCollection={setActiveCollection}
            selectedCategory={selectedCategory}
            onChangeCategory={setSelectedCategory}
            searchQuery={searchQuery}
            onChangeSearch={setSearchQuery}
            onSelectProduct={(product) => openProduct(product.id)}
          />
        )}
        {route === 'product' && (
          <ProductDetailPage
            productId={activeProductId}
            onSelectCategory={setSelectedCategory}
          />
        )}
        {route === 'checkout' && <CheckoutView />}
        {route === 'account' && <AccountView />}
      </div>

      <StoreFooter />

      <CartDrawer />
      <AuthModal />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </AppErrorBoundary>
  );
}
