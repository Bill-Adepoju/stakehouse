'use client';

import { formatNaira, parseNaira } from '@stakehouse/core';
import { useCallback, useEffect, useState } from 'react';
import type { SubmitEvent } from 'react';
import { LoginPrompt } from '../../components/Header';
import { useSession } from '../../components/Providers';
import { api, errorMessage, formText } from '../../lib/api';
import type { Deposit, LedgerEntry } from '../../lib/api';

const TYPE_LABEL: Record<LedgerEntry['type'], string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  stake: 'Bet placed',
  payout: 'Winnings',
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function WalletPage() {
  const { user, loading, refresh } = useSession();
  const [history, setHistory] = useState<LedgerEntry[]>([]);
  const [message, setMessage] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistory(await api<LedgerEntry[]>('/api/wallet/transactions'));
  }, []);

  useEffect(() => {
    if (user) void loadHistory();
  }, [user, loadHistory]);

  /** Starts a deposit, then waits for the payment provider's webhook to confirm it. */
  async function deposit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const amount = parseNaira(formText(formEl, 'amount'));
    if (amount === null || amount <= 0) {
      setMessage({ kind: 'error', text: 'Enter an amount, e.g. 5000' });
      return;
    }
    setBusy(true);
    setMessage({ kind: 'info', text: 'Waiting for the payment provider…' });
    try {
      let d = await api<Deposit>('/api/wallet/deposits', {
        method: 'POST',
        body: { amount },
        idempotencyKey: crypto.randomUUID(),
      });
      for (let i = 0; i < 40 && d.status === 'pending'; i++) {
        await sleep(250);
        d = await api<Deposit>(`/api/wallet/deposits/${String(d.id)}`);
      }
      // Refresh first, so the balance is already updated when the message appears.
      formEl.reset();
      await Promise.all([refresh(), loadHistory()]);
      setMessage(
        d.status === 'succeeded'
          ? { kind: 'success', text: `${formatNaira(d.amount)} added to your wallet.` }
          : d.status === 'failed'
            ? { kind: 'error', text: 'Your bank declined this payment.' }
            : { kind: 'info', text: 'Still processing. Check back shortly.' },
      );
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const amount = parseNaira(formText(formEl, 'amount'));
    if (amount === null || amount <= 0) {
      setMessage({ kind: 'error', text: 'Enter an amount, e.g. 2000' });
      return;
    }
    setBusy(true);
    try {
      await api('/api/wallet/withdrawals', { method: 'POST', body: { amount } });
      formEl.reset();
      await Promise.all([refresh(), loadHistory()]);
      setMessage({ kind: 'success', text: `${formatNaira(amount)} is on its way to your bank.` });
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return null;
  if (!user) return <LoginPrompt />;

  return (
    <div className="stack">
      <section className="card">
        <h1>Wallet</h1>
        <p className="big" data-testid="wallet-balance">
          {formatNaira(user.balance)}
        </p>
        {message ? (
          <p
            className={`notice ${message.kind}`}
            role={message.kind === 'error' ? 'alert' : 'status'}
            data-testid="wallet-message"
          >
            {message.text}
          </p>
        ) : null}
        <div className="two-col">
          <form onSubmit={(e) => void deposit(e)} data-testid="deposit-form">
            <div className="field">
              <label htmlFor="deposit-amount">Deposit amount (₦)</label>
              <input
                id="deposit-amount"
                name="amount"
                inputMode="decimal"
                data-testid="deposit-amount"
              />
            </div>
            <button type="submit" className="button" disabled={busy} data-testid="deposit-submit">
              Deposit
            </button>
          </form>
          <form onSubmit={(e) => void withdraw(e)} data-testid="withdraw-form">
            <div className="field">
              <label htmlFor="withdraw-amount">Withdraw amount (₦)</label>
              <input
                id="withdraw-amount"
                name="amount"
                inputMode="decimal"
                data-testid="withdraw-amount"
              />
            </div>
            <button
              type="submit"
              className="button secondary"
              disabled={busy}
              data-testid="withdraw-submit"
            >
              Withdraw
            </button>
          </form>
        </div>
      </section>

      <section className="card">
        <h2>Transaction history</h2>
        {history.length === 0 ? (
          <p className="muted">No transactions yet.</p>
        ) : (
          <table className="table" data-testid="transactions">
            <thead>
              <tr>
                <th scope="col">Date (WAT)</th>
                <th scope="col">Type</th>
                <th scope="col" className="num">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {history.map((t) => (
                <tr key={t.id} data-testid={`tx-${t.type}`}>
                  <td>{t.businessDate}</td>
                  <td>{TYPE_LABEL[t.type]}</td>
                  <td className={t.amount < 0 ? 'num debit' : 'num credit'}>
                    {formatNaira(t.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
