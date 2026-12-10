'use client';

import { formatNaira, formatOdds } from '@stakehouse/core';
import { useEffect, useState } from 'react';
import { LoginPrompt } from '../../components/Header';
import { useSession } from '../../components/Providers';
import { api } from '../../lib/api';
import type { Bet } from '../../lib/api';

const RESULT_MARK = { pending: '○', won: '✓', lost: '✗' } as const;

export default function BetsPage() {
  const { user, loading } = useSession();
  const [bets, setBets] = useState<Bet[] | null>(null);

  useEffect(() => {
    if (user) void api<Bet[]>('/api/bets').then(setBets);
  }, [user]);

  if (loading) return null;
  if (!user) return <LoginPrompt />;

  return (
    <section className="card">
      <h1>My bets</h1>
      {bets?.length === 0 ? <p className="muted">No bets yet.</p> : null}
      <ul className="bets" data-testid="bets">
        {bets?.map((b) => (
          <li key={b.id} className={`bet ${b.status}`} data-testid={`bet-${String(b.id)}`}>
            <div className="row">
              <strong>
                #{b.id} ·{' '}
                {b.legs.length === 1 ? 'Single' : `Accumulator (${String(b.legs.length)})`}
              </strong>
              <span className={`status ${b.status}`} data-testid="bet-status">
                {b.status}
              </span>
            </div>
            <ul className="legs">
              {b.legs.map((l) => (
                <li key={l.selectionId}>
                  <span aria-label={l.result}>{RESULT_MARK[l.result]}</span> {l.home} v {l.away}:{' '}
                  {l.outcome} @ {formatOdds(l.odds)}
                </li>
              ))}
            </ul>
            <p className="row muted">
              <span>
                Stake {formatNaira(b.stake)} · odds {formatOdds(b.combinedOdds)}
              </span>
              <span data-testid="bet-return">
                {b.status === 'lost' ? 'No return' : `Returns ${formatNaira(b.potentialPayout)}`}
                {b.settlementDate ? ` · settled ${b.settlementDate}` : ''}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
