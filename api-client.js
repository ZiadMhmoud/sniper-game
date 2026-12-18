// The menu's and the game's way to the accounts API (api.js). The token lives in the saved session.
const base = () => `http://${location.hostname}:2568`;   // same machine as the game server
export const token = () => { try { return JSON.parse(localStorage.getItem('sniper.session'))?.token ?? null; } catch { return null; } };

const reads = new Map();   // GET path -> { at, data }: the friends, requests and top lists are asked for again and again as tabs switch
const FRESH_MS = 10_000;

export async function api(method, path, body, tok = token()) {
  if (method === 'GET') { const hit = reads.get(path); if (hit && Date.now() - hit.at < FRESH_MS) return hit.data; } else reads.clear();
  let res;
  try {
    res = await fetch(base() + path, { method, body: body && JSON.stringify(body), headers: tok ? { authorization: 'Bearer ' + tok } : {} });
  } catch { throw new Error('السيرفر مش شغال (pnpm server)'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'حصل خطأ'), { status: res.status });
  if (method === 'GET') reads.set(path, { at: Date.now(), data });
  return data;
}
