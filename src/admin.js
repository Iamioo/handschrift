// Admin-API unter /api/admin/.
// Admins dürfen alles. Moderatoren dürfen Nutzer ansehen, verwarnen und sperren, aber keine Versuche
// oder Rollen vergeben. Niemand kann sich selbst sperren oder die eigene Rolle ändern, und Admins
// lassen sich nicht sperren oder verwarnen.

import {
  ROLES, json, checkPost, readJson, now, today, currentUser, loadUser, isBanned, isUnlimited, freeLeft,
  deleteUserStatements,
} from './lib.js';

const PAGE_SIZE = 50;
const MAX_REASON = 500;

export async function handleAdmin(request, env, url) {
  const actor = await currentUser(request, env);
  if (!actor) return json({ error: 'Nicht angemeldet' }, 401);
  if (actor.role !== 'admin' && actor.role !== 'moderator') return json({ error: 'Kein Zugriff' }, 403);
  if (isBanned(actor)) return json({ error: 'Dein Konto ist gesperrt.' }, 403);

  const { pathname } = url;
  const method = request.method;
  if (pathname === '/api/admin/users' && method === 'GET') return listUsers(env, url);
  if (pathname === '/api/admin/user' && method === 'GET') return userDetail(env, url);
  if (pathname === '/api/admin/log' && method === 'GET') return adminLog(env);
  if (pathname === '/api/admin/action' && method === 'POST') return action(request, env, actor);
  return json({ error: 'Nicht gefunden' }, 404);
}

function adminView(u) {
  const banned = isBanned(u);
  return {
    id: u.id,
    email: u.email,
    username: u.username || null,
    provider: u.provider,
    role: u.role,
    createdAt: u.created_at,
    unlimitedFlag: !!u.unlimited,
    unlimited: isUnlimited(u),
    freeLeft: freeLeft(u),
    bonus: u.bonus,
    banned,
    banReason: banned ? u.ban_reason || null : null,
    bannedUntil: banned ? u.banned_until ?? null : null,
    warningCount: u.warning_count ?? undefined,
    deleteAt: u.delete_at ?? null,
  };
}

// GET /api/admin/users?q=...&page=0
async function listUsers(env, url) {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(0, parseInt(url.searchParams.get('page') || '0', 10) || 0);
  const like = `%${q.replace(/[!%_]/g, (c) => '!' + c)}%`;
  const { results } = await env.DB.prepare(
    `SELECT u.*, (SELECT COUNT(*) FROM warnings w WHERE w.user_id = u.id) AS warning_count
     FROM users u
     WHERE ?1 = '' OR lower(u.email) LIKE ?2 ESCAPE '!' OR lower(u.username) LIKE ?2 ESCAPE '!' OR u.id = ?1
     ORDER BY u.created_at DESC
     LIMIT ?3 OFFSET ?4`
  ).bind(q, like, PAGE_SIZE + 1, page * PAGE_SIZE).all();
  const more = results.length > PAGE_SIZE;
  const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first('n');
  return json({ users: results.slice(0, PAGE_SIZE).map(adminView), more, page, total });
}

// GET /api/admin/user?id=...
async function userDetail(env, url) {
  const id = url.searchParams.get('id') || '';
  const user = await loadUser(env, id);
  if (!user) return json({ error: 'Nutzer nicht gefunden' }, 404);
  const [warnings, log] = await Promise.all([
    env.DB.prepare(
      `SELECT w.id, w.reason, w.created_at, w.seen_at, a.username AS by_name, a.email AS by_email
       FROM warnings w LEFT JOIN users a ON a.id = w.by_user
       WHERE w.user_id = ?1 ORDER BY w.id DESC`
    ).bind(id).all(),
    env.DB.prepare(
      `SELECT l.id, l.action, l.detail, l.created_at, a.username AS by_name, a.email AS by_email
       FROM admin_log l LEFT JOIN users a ON a.id = l.admin_id
       WHERE l.target_id = ?1 ORDER BY l.id DESC LIMIT 50`
    ).bind(id).all(),
  ]);
  return json({ user: adminView(user), warnings: warnings.results, log: log.results });
}

// GET /api/admin/log: die letzten 100 Admin-Aktionen.
async function adminLog(env) {
  const { results } = await env.DB.prepare(
    `SELECT l.id, l.action, l.detail, l.created_at, l.target_id,
            a.username AS by_name, a.email AS by_email, t.username AS target_name, t.email AS target_email
     FROM admin_log l
     LEFT JOIN users a ON a.id = l.admin_id
     LEFT JOIN users t ON t.id = l.target_id
     ORDER BY l.id DESC LIMIT 100`
  ).all();
  return json({ log: results });
}

// POST /api/admin/action { id, action, ... }
async function action(request, env, actor) {
  const bad = checkPost(request);
  if (bad) return bad;
  const body = await readJson(request);
  if (!body || typeof body.id !== 'string' || typeof body.action !== 'string') {
    return json({ error: 'Ungültige Anfrage' }, 400);
  }
  const target = await loadUser(env, body.id);
  if (!target) return json({ error: 'Nutzer nicht gefunden' }, 404);

  const isAdmin = actor.role === 'admin';
  const self = target.id === actor.id;
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, MAX_REASON) : '';
  const deny = (msg) => json({ error: msg }, 403);
  const stmts = [];
  let detail = '';

  switch (body.action) {
    case 'bonus': {
      if (!isAdmin) return deny('Nur Admins können Versuche vergeben.');
      const amount = Math.trunc(Number(body.amount));
      if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) {
        return json({ error: 'Bitte eine Zahl ungleich 0 angeben.' }, 400);
      }
      stmts.push(env.DB.prepare('UPDATE users SET bonus = MAX(0, bonus + ?2) WHERE id = ?1').bind(target.id, amount));
      detail = amount > 0 ? `+${amount} Bonus-Versuche` : `${amount} Bonus-Versuche`;
      break;
    }
    case 'unlimited': {
      if (!isAdmin) return deny('Nur Admins können unbegrenzte Versuche vergeben.');
      const value = body.value ? 1 : 0;
      stmts.push(env.DB.prepare('UPDATE users SET unlimited = ?2 WHERE id = ?1').bind(target.id, value));
      detail = value ? 'Unbegrenzt an' : 'Unbegrenzt aus';
      break;
    }
    case 'reset_today': {
      if (!isAdmin) return deny('Nur Admins können Versuche zurücksetzen.');
      stmts.push(env.DB.prepare('UPDATE users SET free_used = 0, free_day = ?2 WHERE id = ?1').bind(target.id, today()));
      detail = 'Heutige Versuche zurückgesetzt';
      break;
    }
    case 'role': {
      if (!isAdmin) return deny('Nur Admins können Rollen ändern.');
      if (self) return deny('Deine eigene Rolle kannst du nicht ändern.');
      if (!ROLES.includes(body.role)) return json({ error: 'Unbekannte Rolle' }, 400);
      stmts.push(env.DB.prepare('UPDATE users SET role = ?2 WHERE id = ?1').bind(target.id, body.role));
      detail = `Rolle: ${target.role} → ${body.role}`;
      break;
    }
    case 'warn': {
      if (self) return deny('Du kannst dich nicht selbst verwarnen.');
      if (target.role === 'admin') return deny('Admins lassen sich nicht verwarnen.');
      if (!isAdmin && target.role !== 'user') return deny('Moderatoren können nur normale Nutzer verwarnen.');
      if (!reason) return json({ error: 'Bitte einen Grund angeben.' }, 400);
      stmts.push(env.DB.prepare('INSERT INTO warnings (user_id, reason, by_user) VALUES (?1, ?2, ?3)')
        .bind(target.id, reason, actor.id));
      detail = `Verwarnt: ${reason}`;
      break;
    }
    case 'ban': {
      if (self) return deny('Du kannst dich nicht selbst sperren.');
      if (target.role === 'admin') return deny('Admins lassen sich nicht sperren.');
      if (!isAdmin && target.role !== 'user') return deny('Moderatoren können nur normale Nutzer sperren.');
      if (!reason) return json({ error: 'Bitte einen Grund angeben.' }, 400);
      const days = body.days == null ? null : Math.trunc(Number(body.days));
      if (days != null && (!Number.isFinite(days) || days < 1 || days > 3650)) {
        return json({ error: 'Ungültige Dauer' }, 400);
      }
      const until = days == null ? null : now() + days * 24 * 60 * 60;
      stmts.push(env.DB.prepare('UPDATE users SET banned = 1, banned_until = ?2, ban_reason = ?3 WHERE id = ?1')
        .bind(target.id, until, reason));
      detail = `Gesperrt (${days == null ? 'dauerhaft' : days + ' Tage'}): ${reason}`;
      break;
    }
    case 'unban': {
      if (!isAdmin && target.role !== 'user') return deny('Moderatoren können nur normale Nutzer entsperren.');
      stmts.push(env.DB.prepare('UPDATE users SET banned = 0, banned_until = NULL, ban_reason = NULL WHERE id = ?1')
        .bind(target.id));
      detail = 'Entsperrt';
      break;
    }
    case 'delete_warning': {
      if (!isAdmin) return deny('Nur Admins können Verwarnungen entfernen.');
      const wid = Math.trunc(Number(body.warningId));
      const w = await env.DB.prepare('SELECT reason FROM warnings WHERE id = ?1 AND user_id = ?2').bind(wid, target.id).first();
      if (!w) return json({ error: 'Verwarnung nicht gefunden' }, 404);
      stmts.push(env.DB.prepare('DELETE FROM warnings WHERE id = ?1').bind(wid));
      detail = `Verwarnung entfernt: ${w.reason}`;
      break;
    }
    case 'clear_warnings': {
      if (!isAdmin) return deny('Nur Admins können Verwarnungen entfernen.');
      stmts.push(env.DB.prepare('DELETE FROM warnings WHERE user_id = ?1').bind(target.id));
      detail = 'Alle Verwarnungen entfernt';
      break;
    }
    case 'clear_history': {
      if (!isAdmin) return deny('Nur Admins können den Verlauf löschen.');
      stmts.push(env.DB.prepare('DELETE FROM admin_log WHERE target_id = ?1').bind(target.id));
      detail = 'Verlauf gelöscht';
      break;
    }
    case 'delete_account': {
      if (!isAdmin) return deny('Nur Admins können Konten löschen.');
      if (self) return deny('Dein eigenes Konto löschst du im Profil.');
      if (target.role === 'admin') return deny('Admin-Konten lassen sich hier nicht löschen. Ändere zuerst die Rolle.');
      stmts.push(...deleteUserStatements(env, target.id));
      // Kein Bezug mehr zum alten Konto: Wer sich neu anmeldet, startet ohne Verlauf.
      detail = `Konto gelöscht: ${target.username || 'ohne Namen'}`;
      break;
    }
    default:
      return json({ error: 'Unbekannte Aktion' }, 400);
  }

  stmts.push(env.DB.prepare('INSERT INTO admin_log (admin_id, target_id, action, detail) VALUES (?1, ?2, ?3, ?4)')
    .bind(actor.id, body.action === 'delete_account' ? null : target.id, body.action, detail));
  await env.DB.batch(stmts);
  const after = await loadUser(env, target.id);
  return json({ ok: true, user: after ? adminView(after) : null });
}
