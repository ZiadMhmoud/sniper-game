// the accounts table on the real database from .env, leaving nothing behind: node tests/db-check.mjs
import assert from 'assert/strict';
import pg from 'pg';
import { postgresStore } from '../server/accounts.js';

process.loadEnvFile('.env');
const store = await postgresStore(process.env.DATABASE_URL), tag = Date.now().toString(36);
const email = `check-${tag}@db.test`, name = `Chk${tag}`;
try {
  await store.create(email.toUpperCase(), name, 'not-a-real-hash');
  assert.equal((await store.findByEmail(email)).name, name, 'stored, found whatever the case');
  await assert.rejects(store.create(email, name + 'x', 'h'), /email_already_in_use/);
  await assert.rejects(store.create('x' + email, name.toLowerCase(), 'h'), /name_taken/);
  console.log('db ok');
} finally {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect(); await db.query('delete from players where email = $1', [email]); await db.end();
  await store.end();
}
