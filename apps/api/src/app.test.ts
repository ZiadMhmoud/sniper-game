import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

describe('api', () => {
  it('answers /health with the protocol version', async () => {
    const app = await buildApp(loadConfig({ NODE_ENV: 'test' }));
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, protocol: 1 });
  });

  it('refuses the default ticket secret in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/TICKET_SECRET/);
  });
});
