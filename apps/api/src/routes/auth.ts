import { businessDate, isAdult, isIsoDate } from '@stakehouse/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  hashPassword,
  requireUser,
  SESSION_COOKIE,
  sessionToken,
  startSession,
  verifyPassword,
} from '../auth.ts';
import { balanceOf, pool } from '../db.ts';
import { ApiError, parse } from '../http.ts';

const SignUp = z.object({
  name: z.string().trim().min(1).max(80),
  email: z
    .email()
    .max(200)
    .transform((e) => e.toLowerCase()),
  dateOfBirth: z.string().refine(isIsoDate, 'Use a real date in YYYY-MM-DD form'),
  password: z.string().min(8).max(200),
});

const LogIn = z.object({
  email: z.string().transform((e) => e.trim().toLowerCase()),
  password: z.string(),
});

interface UserRow {
  id: number;
  name: string;
  email: string;
  date_of_birth: string;
  daily_deposit_limit: number | null;
  excluded_until: Date | null;
}

/** The player's profile as the web app needs it, including today's limit usage. */
export async function profile(userId: number) {
  const { rows } = await pool.query<UserRow>(
    'SELECT id, name, email, date_of_birth, daily_deposit_limit, excluded_until FROM users WHERE id = $1',
    [userId],
  );
  const user = rows[0];
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'No such user');
  const { rows: today } = await pool.query<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0)::BIGINT AS total FROM deposits
      WHERE user_id = $1 AND business_date = $2 AND status IN ('pending', 'succeeded')`,
    [userId, businessDate(new Date())],
  );
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    dateOfBirth: user.date_of_birth,
    balance: await balanceOf(pool, userId),
    dailyDepositLimit: user.daily_deposit_limit,
    depositedToday: today[0]?.total ?? 0,
    excludedUntil: user.excluded_until?.toISOString() ?? null,
  };
}

export function authRoutes(app: FastifyInstance): void {
  app.post('/api/auth/signup', async (request, reply) => {
    const input = parse(SignUp, request.body);
    if (!isAdult(input.dateOfBirth)) {
      throw new ApiError(422, 'UNDERAGE', 'You must be 18 or older to sign up');
    }
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO users (name, email, date_of_birth, password_hash) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [input.name, input.email, input.dateOfBirth, await hashPassword(input.password)],
    );
    const id = rows[0]?.id;
    if (id === undefined)
      throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already registered');
    const token = await startSession(reply, id);
    return reply.status(201).send({ user: await profile(id), token });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const input = parse(LogIn, request.body);
    const { rows } = await pool.query<{ id: number; password_hash: string }>(
      'SELECT id, password_hash FROM users WHERE email = $1',
      [input.email],
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(input.password, user.password_hash))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is wrong');
    }
    const token = await startSession(reply, user.id);
    return { user: await profile(user.id), token };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = sessionToken(request);
    if (token) await pool.query('DELETE FROM sessions WHERE token = $1', [token]);
    void reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });

  app.get('/api/me', { preHandler: requireUser }, (request) => profile(request.userId));
}
