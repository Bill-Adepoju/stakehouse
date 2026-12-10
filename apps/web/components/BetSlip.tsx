'use client';

import {
  bug,
  combinedOdds,
  formatNaira,
  formatOdds,
  MAX_STAKE,
  MIN_STAKE,
  parseNaira,
  potentialPayout,
} from '@stakehouse/core';
import { useRef, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import type { Bet, Fixture, Outcome } from '../lib/api';
import { useSession } from './Providers';

export interface SlipLeg {
  fixture: Fixture;
  selectionId: number;
  outcome: Outcome;
  odds: number;
}

const outcomeLabel = (leg: SlipLeg): string =>
  leg.outcome === 'draw' ? 'Draw' : leg.outcome === 'home' ? leg.fixture.home : leg.fixture.away;

/** UI stake validation. The API checks again; the UI just gives faster, clearer feedback. */
function stakeProblem(stake: number | null): string | null {
  if (stake === null) return 'Enter a stake, e.g. 500 or 1,250.50';
  if (stake < MIN_STAKE) return `The minimum stake is ${formatNaira(MIN_STAKE)}`;
  if (stake > MAX_STAKE) return `The maximum stake is ${formatNaira(MAX_STAKE)}`;
  return null;
}

export function BetSlip({
  legs,
  onRemove,
  onPlaced,
}: {
  legs: SlipLeg[];
  onRemove: (fixtureId: number) => void;
  onPlaced: () => void;
}) {
  const { user, refresh } = useSession();
  const [stakeText, setStakeText] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Bet | null>(null);
  // One key per bet the player intends to place: a retry or double-click reuses it,
  // so the API places the bet once.
  const idempotencyKey = useRef<string | null>(null);

  const stake = parseNaira(stakeText);
  const problem = stakeProblem(stake);
  const odds = legs.map((l) => l.odds);
  const payout =
    stake !== null && !problem && legs.length > 0 ? potentialPayout(stake, odds) : null;

  async function place() {
    setTouched(true);
    if (problem || stake === null || legs.length === 0) return;
    idempotencyKey.current ??= crypto.randomUUID();
    setSubmitting(true);
    setError(null);
    try {
      const bet = await api<Bet>('/api/bets', {
        method: 'POST',
        idempotencyKey: idempotencyKey.current,
        body: { stake, selectionIds: legs.map((l) => l.selectionId) },
      });
      setPlaced(bet);
      setStakeText('');
      setTouched(false);
      idempotencyKey.current = null;
      onPlaced();
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  const stakeInput = (
    <input
      id="stake"
      name="stake"
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      value={stakeText}
      data-testid="stake-input"
      aria-invalid={touched && problem !== null}
      aria-describedby={touched && problem ? 'stake-error' : undefined}
      onChange={(e) => {
        setStakeText(e.target.value);
        setPlaced(null);
      }}
      onBlur={() => {
        setTouched(true);
      }}
    />
  );

  return (
    <aside className="card slip" aria-labelledby="slip-title" data-testid="bet-slip">
      <h2 id="slip-title">Bet slip</h2>

      {placed ? (
        <p className="notice success" role="status" data-testid="bet-placed">
          Bet #{placed.id} placed: {formatNaira(placed.stake)} to return{' '}
          {formatNaira(placed.potentialPayout)}.
        </p>
      ) : null}

      {legs.length === 0 ? (
        <p className="muted" data-testid="slip-empty">
          Tap a price to add it to your slip.
        </p>
      ) : (
        <>
          <p className="slip-type" data-testid="slip-type">
            {legs.length === 1 ? 'Single' : `Accumulator · ${String(legs.length)} legs`}
          </p>
          <ul className="legs">
            {legs.map((leg) => (
              <li key={leg.fixture.id} data-testid={`slip-leg-${String(leg.selectionId)}`}>
                <div>
                  <strong>{outcomeLabel(leg)}</strong>
                  <span className="muted">
                    {leg.fixture.home} v {leg.fixture.away}
                  </span>
                </div>
                <span className="odds">{formatOdds(leg.odds)}</span>
                <button
                  type="button"
                  className="remove"
                  aria-label={`Remove ${outcomeLabel(leg)} from slip`}
                  onClick={() => {
                    onRemove(leg.fixture.id);
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>

          <p className="row">
            <span>Total odds</span>
            <strong data-testid="slip-odds">{formatOdds(combinedOdds(odds))}</strong>
          </p>

          <div className="field">
            {/* Bug "stake-input-label": the stake field loses its accessible name. */}
            {bug('stake-input-label') ? null : <label htmlFor="stake">Stake (₦)</label>}
            {stakeInput}
            {touched && problem ? (
              <p id="stake-error" className="field-error" data-testid="stake-error">
                {problem}
              </p>
            ) : null}
          </div>

          <p className="row">
            <span>Potential return</span>
            <strong data-testid="slip-payout">{payout === null ? '—' : formatNaira(payout)}</strong>
          </p>

          {error ? (
            <p className="notice error" role="alert" data-testid="slip-error">
              {error}
            </p>
          ) : null}

          {user ? (
            <button
              type="button"
              className="button wide"
              data-testid="place-bet"
              disabled={submitting}
              onClick={() => void place()}
            >
              {submitting ? 'Placing…' : 'Place bet'}
            </button>
          ) : (
            <p className="muted">Log in to place a bet.</p>
          )}
        </>
      )}
    </aside>
  );
}
