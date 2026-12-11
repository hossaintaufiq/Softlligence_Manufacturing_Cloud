import type { Metadata, Viewport } from 'next';
import '@smc/core/styles.css';
import { WorkspaceRoot } from '@smc/core';

export const metadata: Metadata = { title: 'Softlligence Retail', description: 'Run the shop from supplier to doorstep.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-product="retail">
      <body>
        <WorkspaceRoot product="retail">{children}</WorkspaceRoot>
      </body>
    </html>
  );
}
