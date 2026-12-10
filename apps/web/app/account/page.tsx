'use client';

import { formatNaira, parseNaira } from '@stakehouse/core';
import { useState } from 'react';
import type { SubmitEvent } from 'react';
import { LoginPrompt } from '../../components/Header';
import { useSession } from '../../components/Providers';
import { api, errorMessage, formText } from '../../lib/api';

export default function AccountPage() {
  const { user, loading, refresh } = useSession();
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  async function saveLimit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = formText(event.currentTarget, 'limit').trim();
    const dailyLimit = raw === '' ? null : parseNaira(raw);
    if (raw !== '' && (dailyLimit === null || dailyLimit <= 0)) {
      setMessage({
        kind: 'error',
        text: 'Enter a limit like 10000, or leave it empty for no limit.',
      });
      return;
    }
    try {
      await api('/api/account/deposit-limit', { method: 'PUT', body: { dailyLimit } });
      setMessage({
        kind: 'success',
        text:
          dailyLimit === null
            ? 'Daily deposit limit removed.'
            : `Daily deposit limit set to ${formatNaira(dailyLimit)}.`,
      });
      await refresh();
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    }
  }

  async function selfExclude(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const days = Number(new FormData(event.currentTarget).get('days'));
    try {
      await api('/api/account/self-exclusion', { method: 'POST', body: { days } });
      setMessage({ kind: 'success', text: `You are self-excluded for ${String(days)} days.` });
      await refresh();
    } catch (e) {
      setMessage({ kind: 'error', text: errorMessage(e) });
    }
  }

  if (loading) return null;
  if (!user) return <LoginPrompt />;

  const limit = user.dailyDepositLimit;
  const excluded = user.excludedUntil && new Date(user.excludedUntil) > new Date();

  return (
    <div className="stack">
      <section className="card">
        <h1>Safer gambling</h1>
        <p className="muted">Set limits that suit you. Limits apply per day, Lagos time.</p>
        {message ? (
          <p
            className={`notice ${message.kind}`}
            role={message.kind === 'error' ? 'alert' : 'status'}
            data-testid="account-message"
          >
            {message.text}
          </p>
        ) : null}
      </section>

      <section className="card" aria-labelledby="limit-title">
        <h2 id="limit-title">Daily deposit limit</h2>
        <p data-testid="limit-summary">
          {limit === null
            ? 'No limit set.'
            : `${formatNaira(user.depositedToday)} of ${formatNaira(limit)} used today.`}
        </p>
        <form onSubmit={(e) => void saveLimit(e)} data-testid="limit-form">
          <div className="field">
            <label htmlFor="limit">Limit per day (₦), empty for none</label>
            <input id="limit" name="limit" inputMode="decimal" data-testid="limit-input" />
          </div>
          <button type="submit" className="button" data-testid="limit-submit">
            Save limit
          </button>
        </form>
      </section>

      <section className="card" aria-labelledby="exclusion-title">
        <h2 id="exclusion-title">Take a break</h2>
        {excluded ? (
          <p className="notice info" data-testid="excluded-until">
            You are self-excluded until{' '}
            {new Date(user.excludedUntil ?? '').toLocaleString('en-NG', {
              timeZone: 'Africa/Lagos',
            })}
            . Betting and deposits are blocked; you can still withdraw.
          </p>
        ) : (
          <form onSubmit={(e) => void selfExclude(e)} data-testid="exclusion-form">
            <div className="field">
              <label htmlFor="days">Exclude me for</label>
              <select id="days" name="days" defaultValue="7" data-testid="exclusion-days">
                <option value="1">1 day</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="180">6 months</option>
              </select>
            </div>
            <button type="submit" className="button danger" data-testid="exclusion-submit">
              Start self-exclusion
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
