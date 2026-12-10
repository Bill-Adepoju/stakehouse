import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.ts';
import { pool } from './db.ts';
import { ApiError } from './http.ts';

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

export const SESSION_COOKIE = 'sh_session';
const SESSION_DAYS = 7;

declare module 'fastify' {
  interface FastifyRequest {
    userId: number;
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, saltHex = '', keyHex = ''] = stored.split('$');
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return expected.length > 0 && timingSafeEqual(expected, actual);
}

/** Starts a session: an opaque random token, stored server-side, sent as an httpOnly cookie. */
export async function startSession(reply: FastifyReply, userId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await pool.query('INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)', [
    token,
    userId,
    expiresAt,
  ]);
  void reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires: expiresAt,
  });
  return token;
}

/** The session token from the cookie (browser) or a Bearer header (API clients, k6). */
export function sessionToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length);
  return request.cookies[SESSION_COOKIE];
}

/** preHandler: rejects the request unless it carries a live session. */
export async function requireUser(request: FastifyRequest): Promise<void> {
  const token = sessionToken(request);
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Log in first');
  const { rows } = await pool.query<{ user_id: number }>(
    'SELECT user_id FROM sessions WHERE token = $1 AND expires_at > now()',
    [token],
  );
  const session = rows[0];
  if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has expired');
  request.userId = session.user_id;
}

/** preHandler for settlement and fixture admin: a shared admin token, standing in for an oracle. */
export function requireAdmin(request: FastifyRequest): Promise<void> {
  const token = request.headers['x-admin-token'];
  const expected = Buffer.from(config.adminToken);
  const given = Buffer.from(typeof token === 'string' ? token : '');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Promise.reject(new ApiError(403, 'FORBIDDEN', 'Admin token required'));
  }
  return Promise.resolve();
}
