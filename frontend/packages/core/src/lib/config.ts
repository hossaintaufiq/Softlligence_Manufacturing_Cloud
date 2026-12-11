import { SINGLE_DEPLOYMENT } from './nav';

export type Product = 'steel' | 'garments' | 'retail';
export type AppName = Product | 'sso' | 'admin';

const PORTS: Record<AppName, number> = { sso: 3000, steel: 3001, garments: 3002, retail: 3003, admin: 3004 };

// Next inlines NEXT_PUBLIC_* only when referenced literally.
const CONFIGURED: Record<AppName, string | undefined> = {
  sso: process.env.NEXT_PUBLIC_SSO_URL,
  steel: process.env.NEXT_PUBLIC_STEEL_URL,
  garments: process.env.NEXT_PUBLIC_GARMENTS_URL,
  retail: process.env.NEXT_PUBLIC_RETAIL_URL,
  admin: process.env.NEXT_PUBLIC_ADMIN_URL,
};

/** Address of another app. In development it follows the current host, so phones on the LAN work. */
export function appUrl(app: AppName): string {
  if (SINGLE_DEPLOYMENT && typeof window !== 'undefined') {
    return app === 'sso' ? window.location.origin : `${window.location.origin}/${app}`;
  }
  if (CONFIGURED[app]) return CONFIGURED[app]!.replace(/\/$/, '');
  const { protocol, hostname } = typeof window === 'undefined' ? { protocol: 'http:', hostname: 'localhost' } : window.location;
  return `${protocol}//${hostname}:${PORTS[app]}`;
}

export const PRODUCT_NAMES: Record<Product, string> = { steel: 'Steel', garments: 'Garments', retail: 'Retail' };
