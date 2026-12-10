import pg from 'pg';
import { config } from './config.ts';

// BIGINT (int8) columns hold kobo. Parse them as numbers: every amount in this app is far
// below Number.MAX_SAFE_INTEGER (about ₦90 trillion).
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));
// DATE columns stay as 'YYYY-MM-DD' strings so no time zone conversion can shift them.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

export type Db = pg.Pool | pg.PoolClient;

/** Runs `work` in a transaction, committing on success and rolling back on any error. */
export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Locks the player's row for the rest of the transaction. Every money movement takes this
 * lock first, so two requests for the same player can't both spend the same balance.
 */
export async function lockUser(client: pg.PoolClient, userId: number): Promise<void> {
  await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
}

export async function balanceOf(db: Db, userId: number): Promise<number> {
  const { rows } = await db.query<{ balance: number }>(
    'SELECT COALESCE(SUM(amount), 0)::BIGINT AS balance FROM ledger WHERE user_id = $1',
    [userId],
  );
  return rows[0]?.balance ?? 0;
}
