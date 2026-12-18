import cors from '@fastify/cors';
import Fastify from 'fastify';
import { PROTOCOL_VERSION } from '@sniper/protocol';
import type { Config } from './config.js';

export async function buildApp(config: Config) {
  const app = Fastify({ logger: config.NODE_ENV !== 'test' });
  await app.register(cors, { origin: config.CORS_ORIGIN });

  // liveness for the load balancer; the database and Redis checks join it in step 2
  app.get('/health', async () => ({ ok: true, protocol: PROTOCOL_VERSION }));

  return app;
}
