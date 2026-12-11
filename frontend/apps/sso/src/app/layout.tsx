import type { Metadata, Viewport } from 'next';
import '@smc/core/styles.css';


export const metadata: Metadata = { title: 'Sign in | Softlligence', description: 'One sign-in for Steel, Garments and Retail.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-product="sso">
      <body>
        {children}
      </body>
    </html>
  );
}
