// Worker für spickr.net: liefert die statische Seite aus public/ und die API unter /api/.

import { providers } from './providers/index.js';
import { handleAdmin } from './admin.js';
import {
  COOKIE, SESSION_DAYS, freePerDay, promoInfo, json, checkPost, readJson, readCookie, hash, now, today,
  currentUser, loadUser, isBanned, isUnlimited, publicUser, DELETE_DELAY, purgeDueAccounts,
} from './lib.js';

// Benutzername: 3 bis 20 Zeichen, Buchstaben (auch Umlaute), Ziffern, Punkt, Unterstrich, Bindestrich.
// Jeder Name kommt nur einmal vor, Groß- und Kleinschreibung zählen dabei nicht (Index in migrations/0002).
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

  // Cron (siehe wrangler.jsonc): Konten löschen, deren 24 Stunden abgelaufen sind.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(purgeDueAccounts(env).then((n) => { if (n) console.log(`${n} Konten gelöscht`); }));
  },
};

async function handleApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;

  if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, url);
  if (pathname === '/api/me' && method === 'GET') return me(request, env);
  if (pathname === '/api/logout' && method === 'POST') return logout(request, env);
  if (pathname === '/api/use' && method === 'POST') return useAttempt(request, env);
  if (pathname === '/api/profile' && method === 'POST') return saveProfile(request, env);
  if (pathname === '/api/warnings/seen' && method === 'POST') return warningsSeen(request, env);
  if (pathname === '/api/account/delete' && method === 'POST') return requestDelete(request, env);
  if (pathname === '/api/account/restore' && method === 'POST') return cancelDelete(request, env);
  if (pathname === '/api/feedback' && method === 'POST') return sendFeedback(request, env);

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
  const body = await readJson(request);
  if (!body) return json({ error: 'Ungültige Anfrage' }, 400);

  let identity;
  try {
    identity = await provider.verify(body, env);
  } catch (err) {
    console.warn('Login abgelehnt', providerId, err && err.message);
    return json({ error: 'Anmeldung fehlgeschlagen' }, 401);
  }

  const userId = `${provider.id}:${identity.sub}`;
  // Ist die Frist eines gelöschten Kontos abgelaufen, entsteht hier ein ganz neues Konto.
  await purgeDueAccounts(env);
  await env.DB.prepare(
    `INSERT INTO users (id, provider, email) VALUES (?1, ?2, ?3)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email`
  ).bind(userId, provider.id, identity.email).run();

  const token = crypto.randomUUID();
  const t = now();
  const expires = t + SESSION_DAYS * 24 * 60 * 60;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND expires_at < ?2').bind(userId, t),
    env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)')
      .bind(await hash(token), userId, expires),
  ]);

  const user = await loadUser(env, userId);
  return json(publicUser(user, await unseenWarnings(env, userId)), 200, {
    'Set-Cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  });
}

// GET /api/me
async function me(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ loggedIn: false, freePerDay: freePerDay(), promo: promoInfo() });
  return json(publicUser(user, await unseenWarnings(env, user.id)));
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
  if (isBanned(user)) return json({ error: 'Konto gesperrt', ...publicUser(user) }, 403);

  if (!isUnlimited(user)) {
    const day = today();
    const free = await env.DB.prepare(
      `UPDATE users SET free_used = CASE WHEN free_day = ?2 THEN free_used + 1 ELSE 1 END, free_day = ?2
       WHERE id = ?1 AND (free_day IS NOT ?2 OR free_used < ?3)`
    ).bind(user.id, day, freePerDay()).run();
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
  if (isBanned(user)) return json({ error: 'Dein Konto ist gesperrt.' }, 403);

  const body = await readJson(request);
  if (!body) return json({ error: 'Ungültige Anfrage' }, 400);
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

// POST /api/warnings/seen: alle offenen Verwarnungen als gelesen markieren.
async function warningsSeen(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Nicht angemeldet' }, 401);
  await env.DB.prepare("UPDATE warnings SET seen_at = datetime('now') WHERE user_id = ?1 AND seen_at IS NULL")
    .bind(user.id).run();
  return json({ ok: true });
}

// POST /api/account/delete: Löschung beantragen. Nach 24 Stunden ist das Konto weg.
// Bis dahin meldet die Anmeldung den Termin, und der Nutzer kann die Löschung abbrechen.
async function requestDelete(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Nicht angemeldet' }, 401);
  const deleteAt = user.delete_at ?? now() + DELETE_DELAY;
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET delete_at = ?2 WHERE id = ?1').bind(user.id, deleteAt),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(user.id),
  ]);
  return json({ loggedIn: false, deleteAt }, 200, {
    'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  });
}

// POST /api/account/restore: beantragte Löschung abbrechen.
async function cancelDelete(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Nicht angemeldet' }, 401);
  await env.DB.prepare('UPDATE users SET delete_at = NULL WHERE id = ?1').bind(user.id).run();
  return json(publicUser(await loadUser(env, user.id), await unseenWarnings(env, user.id)));
}

async function unseenWarnings(env, userId) {
  const { results } = await env.DB.prepare(
    'SELECT id, reason, created_at FROM warnings WHERE user_id = ?1 AND seen_at IS NULL ORDER BY id'
  ).bind(userId).all();
  return results.map((w) => ({ id: w.id, reason: w.reason, createdAt: w.created_at }));
}

// POST /api/feedback: Fehler, Ideen und Lob gehen an einen Discord-Kanal.
// Die Webhook-Adresse liegt als Secret DISCORD_WEBHOOK im Worker, nie im Code (das Repo ist öffentlich).
const FEEDBACK_KINDS = { fehler: ['Fehler', 0xff6b6b], idee: ['Idee', 0x7c6cf0], lob: ['Lob', 0x2ecc9a] };
const feedbackLog = new Map(); // IP -> Zeitpunkte der letzten Nachrichten (pro Worker-Instanz)

async function sendFeedback(request, env) {
  const bad = checkPost(request);
  if (bad) return bad;
  if (!env.DISCORD_WEBHOOK) return json({ error: 'Feedback ist gerade nicht eingerichtet.' }, 503);

  const body = await readJson(request);
  const text = String(body?.text || '').trim();
  if (body?.website) return json({ ok: true }); // Honigtopf-Feld: nur Bots füllen es aus
  if (text.length < 3) return json({ error: 'Schreib bitte etwas mehr.' }, 400);

  const ip = request.headers.get('CF-Connecting-IP') || 'unbekannt';
  const t = Date.now();
  const recent = (feedbackLog.get(ip) || []).filter((x) => t - x < 10 * 60 * 1000);
  if (recent.length >= 5) return json({ error: 'Du hast gerade viel geschickt. Versuch es in ein paar Minuten noch mal.' }, 429);
  recent.push(t);
  feedbackLog.set(ip, recent);
  if (feedbackLog.size > 5000) feedbackLog.clear();

  const [label, color] = FEEDBACK_KINDS[body.kind] || FEEDBACK_KINDS.idee;
  const user = await currentUser(request, env).catch(() => null);
  // @everyone und @here fliegen raus, damit sie gar nicht erst im Kanal stehen.
  const cut = (v, n) => String(v || '').replace(/@+\s*(everyone|here)/gi, '$1').slice(0, n);
  const fields = [
    { name: 'Bereich', value: cut(body.area, 60) || 'unbekannt', inline: true },
    { name: 'Konto', value: user ? cut(user.username || `#${user.id}`, 60) : 'nicht angemeldet', inline: true },
  ];
  const contact = cut(body.contact, 200).trim();
  if (contact) fields.push({ name: 'Kontakt', value: contact, inline: false });
  fields.push({ name: 'Gerät', value: cut(request.headers.get('User-Agent'), 300) || 'unbekannt', inline: false });

  const res = await fetch(env.DISCORD_WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'Spickr Feedback',
      allowed_mentions: { parse: [] }, // niemand kann über das Formular @everyone auslösen
      embeds: [{
        title: label,
        description: cut(text, 3500),
        color,
        fields,
        footer: { text: `Version ${cut(body.version, 30) || '?'}` },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
  if (!res.ok) {
    console.error('Discord', res.status, await res.text().catch(() => ''));
    return json({ error: 'Senden hat nicht geklappt. Versuch es später noch mal.' }, 502);
  }
  return json({ ok: true });
}
