import { bugsFromEnv } from '@stakehouse/core';

const env = process.env;

/** All runtime settings in one place, read once from the environment. */
export const config = {
  port: Number(env.PORT ?? 4000),
  databaseUrl: env.DATABASE_URL ?? 'postgres://stakehouse:stakehouse@localhost:5432/stakehouse',
  bugs: bugsFromEnv(env.BUGS),
  webOrigin: env.WEB_ORIGIN ?? 'http://localhost:3000',
  adminToken: env.ADMIN_TOKEN ?? 'dev-admin-token',
  paymentsUrl: env.PAYMENTS_URL ?? 'http://localhost:4100',
  /** Where the payment provider should send its webhook (the API as the provider sees it). */
  webhookUrl: env.WEBHOOK_URL ?? 'http://localhost:4000/api/webhooks/payments',
  webhookSecret: env.WEBHOOK_SECRET ?? 'dev-webhook-secret',
  cookieSecure: env.COOKIE_SECURE === 'true',
  /** The server's own time zone: the one the settlement-timezone bug wrongly uses. */
  serverTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
} as const;
