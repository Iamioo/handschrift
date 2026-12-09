// Gemeinsame Hilfsfunktionen für Worker und Admin-API.

export const COOKIE = '__Host-spickr_session';
export const SESSION_DAYS = 30;
// Kostenlose Versuche pro Nutzer und Tag. Ein Versuch = ein erzeugtes Dokument exportieren.
export const FREE_PER_DAY = 3;
// Aktion: mehr kostenlose Versuche pro Tag, solange Spickr in der Testphase ist.
// until: letzter Tag der Aktion als "JJJJ-MM-TT", oder null, solange das Ende noch offen ist.
// Zum sofortigen Beenden freePerDay auf 0 setzen.
export const PROMO = { freePerDay: 5, until: null };

export function promoActive() {
  return PROMO.freePerDay > FREE_PER_DAY && (!PROMO.until || today() <= PROMO.until);
}

// Kostenlose Versuche pro Tag, die heute gelten.
export function freePerDay() {
  return promoActive() ? PROMO.freePerDay : FREE_PER_DAY;
}

// Was die Seite über die Aktion anzeigt, oder null.
export function promoInfo() {
  return promoActive() ? { freePerDay: PROMO.freePerDay, normal: FREE_PER_DAY, until: PROMO.until } : null;
}
// Diese Rollen haben keine Tagesgrenze.
export const UNLIMITED_ROLES = ['admin', 'moderator'];
export const ROLES = ['user', 'moderator', 'admin'];
// So lange nach dem Antrag bleibt ein Konto bestehen, bevor es gelöscht wird.
export const DELETE_DELAY = 24 * 60 * 60;

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

// Schutz gegen Anfragen von fremden Seiten: nur JSON und nur vom eigenen Origin.
export function checkPost(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!type.startsWith('application/json')) return json({ error: 'JSON erwartet' }, 415);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Fremder Ursprung' }, 403);
  return null;
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// In D1 steht nur der Hash des Tokens. Wer die Datenbank liest, kann damit keine Session übernehmen.
export async function hash(token) {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function now() {
  return Math.floor(Date.now() / 1000);
}

// Heutiges Datum in deutscher Zeit, z. B. "2026-12-09". Um Mitternacht gibt es neue Versuche.
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
}

// Nutzer zur Session im Cookie, oder null.
export async function currentUser(request, env) {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ?1 AND s.expires_at > ?2`
  ).bind(await hash(token), now()).first();
}

export function loadUser(env, id) {
  return env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(id).first();
}

// Anweisungen, die ein Konto mit allem entfernen, was daran hängt.
// Einträge im Admin-Protokoll, die der Nutzer selbst als Admin geschrieben hat, bleiben stehen.
export function deleteUserStatements(env, id) {
  return [
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM warnings WHERE user_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM admin_log WHERE target_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(id),
  ];
}

// Löscht alle Konten, deren Frist abgelaufen ist. Läuft stündlich (Cron) und vor jeder Anmeldung.
export async function purgeDueAccounts(env) {
  const { results } = await env.DB.prepare('SELECT id FROM users WHERE delete_at IS NOT NULL AND delete_at <= ?1')
    .bind(now()).all();
  for (const { id } of results) await env.DB.batch(deleteUserStatements(env, id));
  return results.length;
}

export function isBanned(user) {
  return !!user.banned && (user.banned_until == null || user.banned_until > now());
}

export function isUnlimited(user) {
  return UNLIMITED_ROLES.includes(user.role) || !!user.unlimited;
}

export function freeLeft(user) {
  const usedToday = user.free_day === today() ? user.free_used : 0;
  return Math.max(0, freePerDay() - usedToday);
}

// Was der Nutzer über sich selbst sieht.
export function publicUser(user, warnings = []) {
  const left = freeLeft(user);
  const banned = isBanned(user);
  return {
    loggedIn: true,
    id: user.id,
    email: user.email,
    username: user.username || null,
    provider: user.provider,
    role: user.role,
    unlimited: isUnlimited(user),
    freePerDay: freePerDay(),
    promo: promoInfo(),
    freeLeft: left,
    bonus: user.bonus,
    remaining: left + user.bonus,
    banned,
    banReason: banned ? user.ban_reason || null : null,
    bannedUntil: banned ? user.banned_until ?? null : null,
    deleteAt: user.delete_at ?? null,
    warnings,
  };
}
