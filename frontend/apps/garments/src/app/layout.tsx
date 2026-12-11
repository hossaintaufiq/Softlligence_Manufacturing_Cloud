import type { Metadata, Viewport } from 'next';
import '@smc/core/styles.css';
import { WorkspaceRoot } from '@smc/core';

export const metadata: Metadata = { title: 'Softlligence Garments', description: 'Run the factory from buyer order to shipment.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-product="garments">
      <body>
        <WorkspaceRoot product="garments">{children}</WorkspaceRoot>
      </body>
    </html>
  );
}
