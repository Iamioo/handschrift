// Worker für spickr.net: liefert die statische Seite aus public/ und die API unter /api/.

import { providers } from './providers/index.js';

const COOKIE = '__Host-spickr_session';
const SESSION_DAYS = 30;
// Kostenlose Versuche pro Nutzer. Der Zähler selbst kommt später.
const FREE_ATTEMPTS = 3;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        console.error(err);
        return json({ error: 'Serverfehler' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

async function handleApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;

  if (pathname === '/api/me' && method === 'GET') return me(request, env);
  if (pathname === '/api/logout' && method === 'POST') return logout(request, env);

  const login = pathname.match(/^\/api\/login\/([a-z]+)$/);
  if (login && method === 'POST') return loginWith(login[1], request, env);

  return json({ error: 'Nicht gefunden' }, 404);
}

// POST /api/login/<anbieter>
async function loginWith(providerId, request, env) {
  const provider = providers[providerId];
  if (!provider) return json({ error: 'Unbekannter Anbieter' }, 404);

  const bad = checkPost(request);
  if (bad) return bad;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Ungültige Anfrage' }, 400);
  }

  let identity;
  try {
    identity = await provider.verify(body, env);
  } catch (err) {
    console.warn('Login abgelehnt', providerId, err && err.message);
    return json({ error: 'Anmeldung fehlgeschlagen' }, 401);
  }

  const userId = `${provider.id}:${identity.sub}`;
  await env.DB.prepare(
    `INSERT INTO users (id, provider, email) VALUES (?1, ?2, ?3)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email`
  ).bind(userId, provider.id, identity.email).run();

  const token = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const expires = now + SESSION_DAYS * 24 * 60 * 60;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND expires_at < ?2').bind(userId, now),
    env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)')
      .bind(await hash(token), userId, expires),
  ]);

  const user = await loadUser(env, userId);
  return json(publicUser(user), 200, {
    'Set-Cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  });
}

// GET /api/me
async function me(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ loggedIn: false });
  return json(publicUser(user));
}

// POST /api/logout
async function logout(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  const token = readCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?1').bind(await hash(token)).run();
  return json({ loggedIn: false }, 200, {
    'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  });
}

// Nutzer zur Session im Cookie, oder null.
export async function currentUser(request, env) {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  const now = Math.floor(Date.now() / 1000);
  return env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ?1 AND s.expires_at > ?2`
  ).bind(await hash(token), now).first();
}

function loadUser(env, id) {
  return env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(id).first();
}

function publicUser(user) {
  return {
    loggedIn: true,
    email: user.email,
    provider: user.provider,
    role: user.role,
    remaining: Math.max(0, FREE_ATTEMPTS + user.bonus - user.free_used),
  };
}

// Schutz gegen Anfragen von fremden Seiten: nur JSON und nur vom eigenen Origin.
function checkPost(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!type.startsWith('application/json')) return json({ error: 'JSON erwartet' }, 415);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Fremder Ursprung' }, 403);
  return null;
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// In D1 steht nur der Hash des Tokens. Wer die Datenbank liest, kann damit keine Session übernehmen.
async function hash(token) {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}
