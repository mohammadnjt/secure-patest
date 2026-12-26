import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SecScan',
  description: 'Self-hosted penetration testing workbench with a consent gate, real checks and an audit trail.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
