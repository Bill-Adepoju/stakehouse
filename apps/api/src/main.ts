import { setBugs } from '@stakehouse/core';
import { buildApp } from './app.ts';
import { config } from './config.ts';
import { migrate } from './migrate.ts';
import { seed } from './seed.ts';

setBugs(config.bugs);
await migrate();
await seed();

const app = await buildApp();
await app.listen({ host: '0.0.0.0', port: config.port });
app.log.info(`Stakehouse API on :${String(config.port)} (BUGS=${config.bugs ? 'on' : 'off'})`);
