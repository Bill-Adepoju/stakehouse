'use client';

import { formatOdds } from '@stakehouse/core';
import { useEffect, useState } from 'react';
import { BetSlip } from '../components/BetSlip';
import type { SlipLeg } from '../components/BetSlip';
import { api, errorMessage } from '../lib/api';
import type { Fixture } from '../lib/api';

const kickoffFormat = new Intl.DateTimeFormat('en-NG', {
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Lagos',
});

export default function OddsPage() {
  const [fixtures, setFixtures] = useState<Fixture[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slip, setSlip] = useState<SlipLeg[]>([]);

  useEffect(() => {
    api<Fixture[]>('/api/fixtures')
      .then(setFixtures)
      .catch((e: unknown) => {
        setError(errorMessage(e));
      });
  }, []);

  /** One selection per match: picking another outcome replaces it, picking it again removes it. */
  function toggle(fixture: Fixture, selectionId: number) {
    setSlip((legs) => {
      const existing = legs.find((l) => l.fixture.id === fixture.id);
      const others = legs.filter((l) => l.fixture.id !== fixture.id);
      if (existing?.selectionId === selectionId) return others;
      const selection = fixture.selections.find((s) => s.id === selectionId);
      if (!selection) return legs;
      return [
        ...others,
        { fixture, selectionId, outcome: selection.outcome, odds: selection.odds },
      ];
    });
  }

  return (
    <div className="odds-layout">
      <section aria-labelledby="odds-title">
        <h1 id="odds-title">Football · Today and tomorrow</h1>
        {error ? <p className="notice error">{error}</p> : null}
        {fixtures === null && !error ? <p className="muted">Loading odds…</p> : null}
        <ul className="fixtures" data-testid="fixtures">
          {fixtures?.map((f) => (
            <li key={f.id} className="fixture" data-testid={`fixture-${String(f.id)}`}>
              <div className="teams">
                <strong>{f.home}</strong> <span className="muted">v</span> <strong>{f.away}</strong>
                <span className="kickoff muted">{kickoffFormat.format(new Date(f.kickoff))}</span>
              </div>
              <div className="prices" role="group" aria-label={`${f.home} v ${f.away} prices`}>
                {f.selections.map((s) => {
                  const picked = slip.some((l) => l.selectionId === s.id);
                  const label =
                    s.outcome === 'draw' ? 'Draw' : s.outcome === 'home' ? f.home : f.away;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={picked ? 'price picked' : 'price'}
                      aria-pressed={picked}
                      data-testid={`price-${String(s.id)}`}
                      onClick={() => {
                        toggle(f, s.id);
                      }}
                    >
                      {/* The visible "1 / X / 2" and odds stay part of the accessible name
                          (WCAG 2.5.3); the outcome is added for screen readers. */}
                      <span className="outcome">
                        {s.outcome === 'draw' ? 'X' : s.outcome === 'home' ? '1' : '2'}
                      </span>{' '}
                      {formatOdds(s.odds)}
                      <span className="visually-hidden">, {label}</span>
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <BetSlip
        legs={slip}
        onRemove={(fixtureId) => {
          setSlip((legs) => legs.filter((l) => l.fixture.id !== fixtureId));
        }}
        onPlaced={() => {
          setSlip([]);
        }}
      />
    </div>
  );
}
