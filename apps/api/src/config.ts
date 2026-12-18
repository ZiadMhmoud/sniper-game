import { z } from 'zod';

// Every setting comes from the environment and is checked once at start-up: a missing secret stops the server instead of failing later.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(2568),
  DATABASE_URL: z.string().url().default('postgres://sniper:sniper@localhost:5432/sniper'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  // shared with the Rust game server: it verifies the join tickets this API signs
  TICKET_SECRET: z.string().min(32).default('dev-only-ticket-secret-change-me-0000'),
  CORS_ORIGIN: z.string().default('http://localhost:5317'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error('bad environment: ' + JSON.stringify(parsed.error.flatten().fieldErrors));
  if (parsed.data.NODE_ENV === 'production' && parsed.data.TICKET_SECRET.startsWith('dev-only')) throw new Error('TICKET_SECRET must be set in production');
  return parsed.data;
}
