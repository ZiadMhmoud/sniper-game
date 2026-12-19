// حسابات اللاعبين: @colyseus/auth بيعمل التسجيل والدخول وتشفير كلمة السر، وهنا بس بنقول له تتحفظ فين (PostgreSQL)
import crypto from 'node:crypto';
import pg from 'pg';
import { auth, JWT, loginEndpoint, registerEndpoint } from '@colyseus/auth';

const taken = code => new Error(code);

export async function postgresStore(url) {
  const pool = new pg.Pool({ connectionString: url });
  pool.on('error', e => console.error('database:', e.message));     // an idle connection dropping must not kill the server
  await pool.query(`create table if not exists players (
    email text primary key, name text not null, name_key text not null unique, password text not null,
    created_at timestamptz not null default now())`);
  return {
    async findByEmail(email) {
      const { rows } = await pool.query('select email, name, password from players where email = $1', [email.toLowerCase()]);
      return rows[0];
    },
    async create(email, name, password) {
      try {
        await pool.query('insert into players (email, name, name_key, password) values ($1, $2, $3, $4)', [email.toLowerCase(), name, name.toLowerCase(), password]);
      } catch (e) {
        if (e.code !== '23505') throw e;                              // unique violation
        throw taken(e.constraint === 'players_name_key_key' ? 'name_taken' : 'email_already_in_use');
      }
    },
    end: () => pool.end(),
  };
}

// for the tests: same shape, no database
export function memoryStore() {
  const players = new Map();
  return {
    findByEmail: async email => players.has(email.toLowerCase()) ? { ...players.get(email.toLowerCase()) } : undefined,
    async create(email, name, password) {
      if (players.has(email.toLowerCase())) throw taken('email_already_in_use');
      if ([...players.values()].some(p => p.name.toLowerCase() === name.toLowerCase())) throw taken('name_taken');
      players.set(email.toLowerCase(), { email: email.toLowerCase(), name, password });
    },
  };
}

export function useStore(store) {
  Object.assign(auth.settings, {
    onFindUserByEmail: email => store.findByEmail(email),
    onRegisterWithEmailAndPassword: (email, password, { name }) => store.create(email, name, password),
  });
  const register = registerEndpoint(), login = loginEndpoint();
  return {
    register: (email, password, name) => register({ body: { email, password, options: { name } } }),
    login: (email, password) => login({ body: { email, password } }),
  };
}

// session tokens (signed with JWT_SECRET): who, until when, and an id so logout can cancel exactly this one
export const signSession = (name, ttlMs) => JWT.sign({ name, jti: crypto.randomUUID(), exp: Math.floor((Date.now() + ttlMs) / 1000) });
export const readSession = async token => { try { return await JWT.verify(token); } catch { return null; } };
