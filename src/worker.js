// Worker für spickr.net: liefert die statische Seite aus public/ und die API unter /api/.

import { providers } from './providers/index.js';

const COOKIE = '__Host-spickr_session';
const SESSION_DAYS = 30;
// Kostenlose Versuche pro Nutzer und Tag. Ein Versuch = ein erzeugtes Dokument exportieren.
const FREE_PER_DAY = 3;
// Diese Rollen haben keine Tagesgrenze.
const UNLIMITED_ROLES = ['admin', 'moderator'];
// Benutzername: 3 bis 20 Zeichen, Buchstaben (auch Umlaute), Ziffern, Punkt, Unterstrich, Bindestrich.
const USERNAME = /^[A-Za-z0-9ÄÖÜäöüß._-]{3,20}$/;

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
  if (pathname === '/api/use' && method === 'POST') return useAttempt(request, env);
  if (pathname === '/api/profile' && method === 'POST') return saveProfile(request, env);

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

// POST /api/use: zieht einen Versuch ab. Erst die kostenlosen des Tages, dann den Bonus.
async function useAttempt(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Nicht angemeldet' }, 401);

  if (!UNLIMITED_ROLES.includes(user.role)) {
    const day = today();
    const free = await env.DB.prepare(
      `UPDATE users SET free_used = CASE WHEN free_day = ?2 THEN free_used + 1 ELSE 1 END, free_day = ?2
       WHERE id = ?1 AND (free_day IS NOT ?2 OR free_used < ?3)`
    ).bind(user.id, day, FREE_PER_DAY).run();
    if (!free.meta.changes) {
      const bonus = await env.DB.prepare('UPDATE users SET bonus = bonus - 1 WHERE id = ?1 AND bonus > 0')
        .bind(user.id).run();
      if (!bonus.meta.changes) {
        return json({ error: 'Keine Versuche mehr', ...publicUser(user) }, 429);
      }
    }
  }
  return json(publicUser(await loadUser(env, user.id)));
}

// POST /api/profile: Benutzername setzen oder mit "" entfernen.
async function saveProfile(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Nicht angemeldet' }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Ungültige Anfrage' }, 400);
  }
  const name = typeof body.username === 'string' ? body.username.trim() : '';
  if (name && !USERNAME.test(name)) {
    return json({ error: 'Der Name muss 3 bis 20 Zeichen lang sein: Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich.' }, 400);
  }
  try {
    await env.DB.prepare('UPDATE users SET username = ?2 WHERE id = ?1').bind(user.id, name || null).run();
  } catch (err) {
    if (String(err && err.message).includes('UNIQUE')) return json({ error: 'Dieser Name ist schon vergeben.' }, 409);
    throw err;
  }
  return json(publicUser(await loadUser(env, user.id)));
}

// Heutiges Datum in deutscher Zeit, z. B. "2026-12-09". Um Mitternacht gibt es neue Versuche.
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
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
  const usedToday = user.free_day === today() ? user.free_used : 0;
  const freeLeft = Math.max(0, FREE_PER_DAY - usedToday);
  return {
    loggedIn: true,
    email: user.email,
    username: user.username || null,
    provider: user.provider,
    role: user.role,
    unlimited: UNLIMITED_ROLES.includes(user.role),
    freePerDay: FREE_PER_DAY,
    freeLeft,
    bonus: user.bonus,
    remaining: freeLeft + user.bonus,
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
