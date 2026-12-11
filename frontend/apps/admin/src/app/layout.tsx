import type { Metadata, Viewport } from 'next';
import '@smc/core/styles.css';
import { AdminRoot } from '@smc/core';

export const metadata: Metadata = { title: 'Softlligence Super Admin', description: 'Platform administration.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-product="admin">
      <body>
        <AdminRoot>{children}</AdminRoot>
      </body>
    </html>
  );
}
