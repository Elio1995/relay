import type { Metadata } from 'next';

import './globals.css';

export const metadata: Metadata = {
  title: 'Relay — Order Coordinator',
  description: 'Admin console for the Relay marketplace order coordinator.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground antialiased">{children}</body>
    </html>
  );
}
