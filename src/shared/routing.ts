export type AppRoute = 'store' | 'product' | 'checkout' | 'account' | 'admin';

export interface ParsedRoute {
  route: AppRoute;
  productId: string | null;
}

export function parseAppHash(rawHash: string): ParsedRoute {
  const cleaned = rawHash.replace(/^#/, '').trim();
  if (cleaned === 'admin' || cleaned === 'checkout' || cleaned === 'account') {
    return { route: cleaned, productId: null };
  }
  if (cleaned.startsWith('product/')) {
    const idPart = cleaned.slice('product/'.length).trim();
    if (idPart) {
      try {
        const decoded = decodeURIComponent(idPart).trim();
        if (decoded) {
          return { route: 'product', productId: decoded };
        }
      } catch {
        // Malformed percent-encoding falls back safely to store home
      }
    }
  }
  return { route: 'store', productId: null };
}

export function buildAppHash(route: AppRoute, productId?: string | null): string {
  if (route === 'product' && productId) {
    return `#product/${encodeURIComponent(productId)}`;
  }
  if (route === 'admin' || route === 'checkout' || route === 'account') {
    return `#${route}`;
  }
  return '';
}
