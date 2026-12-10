'use client';

import { formatNaira } from '@stakehouse/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from './Providers';

export function Header() {
  const { user, loading, logout } = useSession();
  const router = useRouter();

  return (
    <header className="header">
      <Link href="/" className="brand" data-testid="brand">
        Stakehouse
      </Link>
      <nav aria-label="Main">
        <Link href="/">Odds</Link>
        <Link href="/bets">My bets</Link>
        <Link href="/wallet">Wallet</Link>
        <Link href="/account">Safer gambling</Link>
      </nav>
      <div className="session">
        {loading ? null : user ? (
          <>
            <span className="balance" data-testid="balance">
              {formatNaira(user.balance)}
            </span>
            <span className="who" data-testid="user-name">
              {user.name}
            </span>
            <button
              type="button"
              className="link-button"
              data-testid="logout"
              onClick={() => {
                void logout().then(() => {
                  router.push('/login');
                });
              }}
            >
              Log out
            </button>
          </>
        ) : (
          <>
            <Link href="/login" data-testid="nav-login">
              Log in
            </Link>
            <Link href="/signup" className="button small" data-testid="nav-signup">
              Sign up
            </Link>
          </>
        )}
      </div>
    </header>
  );
}

/** Shown on pages that need a logged-in player. */
export function LoginPrompt() {
  return (
    <section className="card" data-testid="login-prompt">
      <h1>Log in to continue</h1>
      <p>
        <Link href="/login">Log in</Link> or <Link href="/signup">create an account</Link>.
      </p>
    </section>
  );
}
