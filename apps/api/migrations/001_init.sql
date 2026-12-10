-- Stakehouse schema. Money is always BIGINT kobo; odds are INT thousandths (1.833 = 1833).
-- A player's balance is the sum of their ledger rows: no stored balance to drift.

CREATE TABLE users (
  id                  BIGSERIAL PRIMARY KEY,
  name                TEXT        NOT NULL,
  email               TEXT        NOT NULL UNIQUE,
  date_of_birth       DATE        NOT NULL,
  password_hash       TEXT        NOT NULL,
  daily_deposit_limit BIGINT      CHECK (daily_deposit_limit > 0),
  excluded_until      TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token      TEXT        PRIMARY KEY,
  user_id    BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE fixtures (
  id         BIGSERIAL   PRIMARY KEY,
  home       TEXT        NOT NULL,
  away       TEXT        NOT NULL,
  kickoff    TIMESTAMPTZ NOT NULL,
  status     TEXT        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
  result     TEXT        CHECK (result IN ('home', 'draw', 'away')),
  settled_at TIMESTAMPTZ
);

CREATE TABLE selections (
  id         BIGSERIAL PRIMARY KEY,
  fixture_id BIGINT    NOT NULL REFERENCES fixtures (id),
  outcome    TEXT      NOT NULL CHECK (outcome IN ('home', 'draw', 'away')),
  odds_milli INT       NOT NULL CHECK (odds_milli > 1000),
  UNIQUE (fixture_id, outcome)
);

CREATE TABLE bets (
  id               BIGSERIAL   PRIMARY KEY,
  user_id          BIGINT      NOT NULL REFERENCES users (id),
  stake            BIGINT      NOT NULL,
  combined_odds    INT         NOT NULL,
  potential_payout BIGINT      NOT NULL,
  status           TEXT        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'lost')),
  idempotency_key  TEXT,
  placed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  settled_at       TIMESTAMPTZ,
  settlement_date  DATE
);

-- Replaying the same Idempotency-Key returns the original bet instead of placing another.
CREATE UNIQUE INDEX bets_idempotency ON bets (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE bet_legs (
  bet_id       BIGINT NOT NULL REFERENCES bets (id),
  selection_id BIGINT NOT NULL REFERENCES selections (id),
  fixture_id   BIGINT NOT NULL REFERENCES fixtures (id),
  odds_milli   INT    NOT NULL,
  result       TEXT   NOT NULL DEFAULT 'pending' CHECK (result IN ('pending', 'won', 'lost')),
  PRIMARY KEY (bet_id, selection_id)
);

CREATE TABLE deposits (
  id              BIGSERIAL   PRIMARY KEY,
  user_id         BIGINT      NOT NULL REFERENCES users (id),
  amount          BIGINT      NOT NULL CHECK (amount > 0),
  status          TEXT        NOT NULL DEFAULT 'pending'
                              CHECK (status IN ('pending', 'succeeded', 'failed')),
  idempotency_key TEXT        NOT NULL,
  business_date   DATE        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ,
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE ledger (
  id            BIGSERIAL   PRIMARY KEY,
  user_id       BIGINT      NOT NULL REFERENCES users (id),
  type          TEXT        NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'stake', 'payout')),
  amount        BIGINT      NOT NULL, -- signed: credits positive, debits negative
  reference     TEXT        NOT NULL,
  business_date DATE        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ledger_user ON ledger (user_id, id);
CREATE INDEX bet_legs_fixture ON bet_legs (fixture_id);
