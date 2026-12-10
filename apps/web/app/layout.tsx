import { bugsFromEnv, setBugs } from '@stakehouse/core';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Header } from '../components/Header';
import { Providers } from '../components/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stakehouse',
  description: 'A small sportsbook for testing practice. Not a real betting site.',
};

// BUGS is read when each request is served, so one built image can run either way.
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  const bugs = bugsFromEnv(process.env.BUGS);
  setBugs(bugs);

  return (
    <html lang="en-NG">
      <body>
        <Providers bugs={bugs}>
          <Header />
          <main className="page">{children}</main>
          <footer className="footer">
            Stakehouse is a demo app for testing practice. No real money. 18+ only.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
