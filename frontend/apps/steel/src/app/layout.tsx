import type { Metadata, Viewport } from 'next';
import '@smc/core/styles.css';
import { WorkspaceRoot } from '@smc/core';

export const metadata: Metadata = { title: 'Softlligence Steel', description: 'Run the mill from scrap yard to cash.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-product="steel">
      <body>
        <WorkspaceRoot product="steel">{children}</WorkspaceRoot>
      </body>
    </html>
  );
}
