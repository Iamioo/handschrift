// Admin-Seite: Nutzer suchen, Versuche vergeben, Rollen ändern, verwarnen und sperren.
// Der Server prüft jede Aktion selbst. Diese Seite blendet nur aus, was ein Moderator nicht darf.

const $ = (id) => document.getElementById(id);
const ROLE_NAMES = { user: 'Nutzer', moderator: 'Moderator', admin: 'Admin' };

let me = null;
let page = 0;
let query = '';
let selected = null;

async function api(path, body) {
  const res = await fetch(path, body === undefined
    ? { credentials: 'same-origin' }
    : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Fehler ' + res.status);
    err.status = res.status;
    throw err;
  }
  return data;
}

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function displayName(u) {
  return u.username || u.email || u.id;
}

function formatUnix(s) {
  return new Date(s * 1000).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
}

// D1 speichert Zeiten als "JJJJ-MM-TT HH:MM:SS" in UTC.
function formatSql(s) {
  if (!s) return '';
  return new Date(s.replace(' ', 'T') + 'Z').toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
}

function usesText(u) {
  if (u.unlimited) return 'Unbegrenzt';
  return u.bonus > 0 ? `${u.freeLeft}/3 + ${u.bonus}` : `${u.freeLeft}/3`;
}

function statusText(u) {
  if (u.deleteAt) return `Löschung am ${formatUnix(u.deleteAt)}`;
  if (u.banned) return u.bannedUntil ? `Gesperrt bis ${formatUnix(u.bannedUntil)}` : 'Dauerhaft gesperrt';
  if (u.warningCount) return `${u.warningCount} Verwarnung${u.warningCount === 1 ? '' : 'en'}`;
  return 'Aktiv';
}

/* ---------- Liste ---------- */

async function loadUsers() {
  const data = await api(`/api/admin/users?q=${encodeURIComponent(query)}&page=${page}`);
  const tbody = $('adm-users');
  tbody.replaceChildren();
  for (const u of data.users) {
    const tr = document.createElement('tr');
    tr.append(
      el('td', displayName(u)),
      el('td', u.email || ''),
      el('td', ROLE_NAMES[u.role] || u.role),
      el('td', usesText(u)),
      el('td', statusText(u), u.banned ? 'warn' : ''),
    );
    tr.addEventListener('click', () => openUser(u.id));
    if (selected && selected.id === u.id) tr.classList.add('selected');
    tbody.append(tr);
  }
  if (!data.users.length) {
    const tr = document.createElement('tr');
    const td = el('td', 'Keine Nutzer gefunden.', 'muted');
    td.colSpan = 5;
    tr.append(td);
    tbody.append(tr);
  }
  $('adm-count').textContent = `${data.total} Nutzer insgesamt` + (query ? `, Suche nach „${query}“` : '');
  $('adm-prev').disabled = page === 0;
  $('adm-next').disabled = !data.more;
}

/* ---------- Details ---------- */

async function openUser(id) {
  const data = await api(`/api/admin/user?id=${encodeURIComponent(id)}`);
  selected = data.user;
  renderDetail(data);
  $('adm-detail').hidden = false;
  $('adm-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderDetail(data) {
  const u = data.user;
  $('ud-title').textContent = displayName(u);
  $('ud-meta').textContent = `${u.email || 'ohne E-Mail'} · ${ROLE_NAMES[u.role] || u.role} · angemeldet über ${u.provider} seit ${formatSql(u.createdAt)}`;
  const status = $('ud-status');
  status.className = u.banned ? 'warn' : '';
  status.textContent = u.banned
    ? `${statusText(u)}. Grund: ${u.banReason || 'keiner angegeben'}`
    : `Versuche heute: ${u.unlimited ? 'unbegrenzt' : `${u.freeLeft} von 3 frei, ${u.bonus} Bonus`}`;
  if (u.deleteAt) status.textContent += `. Der Nutzer hat die Löschung beantragt, sie erfolgt am ${formatUnix(u.deleteAt)}.`;
  $('ud-unlimited').textContent = u.unlimitedFlag ? 'Unbegrenzt ausschalten' : 'Unbegrenzt einschalten';
  $('ud-role').value = u.role;

  const isAdmin = me.role === 'admin';
  const self = u.id === me.id;
  document.querySelectorAll('[data-admin-only]').forEach((b) => { b.hidden = !isAdmin; });
  $('ud-role-go').disabled = self;
  $('ud-role').disabled = self;
  const protectedTarget = self || u.role === 'admin' || (!isAdmin && u.role !== 'user');
  for (const id of ['ud-warn', 'ud-ban', 'ud-warn-reason', 'ud-ban-reason', 'ud-ban-days']) $(id).disabled = protectedTarget;
  $('ud-unban').disabled = !u.banned;

  const wl = $('ud-warnings');
  wl.replaceChildren(...(data.warnings.length ? data.warnings.map((w) => {
    const li = el('li',
      `${formatSql(w.created_at)}: ${w.reason} (von ${w.by_name || w.by_email || 'unbekannt'}${w.seen_at ? ', gelesen' : ', noch nicht gelesen'}) `);
    if (isAdmin) {
      const x = el('button', 'Entfernen', 'small-btn');
      x.addEventListener('click', () => act({ action: 'delete_warning', warningId: w.id }, 'Verwarnung entfernt.'));
      li.append(x);
    }
    return li;
  }) : [el('li', 'Keine Verwarnungen.', 'muted')]));
  $('ud-clear-warnings').disabled = !data.warnings.length;
  $('ud-clear-history').disabled = !data.log.length;
  $('ud-delete').disabled = self || u.role === 'admin';

  const ll = $('ud-log');
  ll.replaceChildren(...(data.log.length ? data.log.map((l) => el('li',
    `${formatSql(l.created_at)}: ${l.detail || l.action} (von ${l.by_name || l.by_email || 'unbekannt'})`))
    : [el('li', 'Noch keine Aktionen.', 'muted')]));
}

async function act(payload, okText) {
  const msg = $('ud-msg');
  msg.className = 'small';
  msg.textContent = '';
  try {
    const res = await api('/api/admin/action', { id: selected.id, ...payload });
    if (!res.user) {
      // Konto gelöscht
      selected = null;
      $('adm-detail').hidden = true;
      await Promise.all([loadUsers(), loadLog()]);
      $('adm-count').textContent += `. ${okText}`;
      return;
    }
    await Promise.all([openUser(selected.id), loadUsers(), loadLog()]);
    msg.className = 'small muted';
    msg.textContent = okText;
  } catch (err) {
    msg.className = 'small warn';
    msg.textContent = err.message;
  }
}

/* ---------- Protokoll ---------- */

async function loadLog() {
  const { log } = await api('/api/admin/log');
  $('adm-log').replaceChildren(...(log.length ? log.map((l) => el('li',
    `${formatSql(l.created_at)}: ${l.by_name || l.by_email || 'unbekannt'}${l.target_id ? ` bei ${l.target_name || l.target_email || l.target_id}` : ''}: ${l.detail || l.action}`))
    : [el('li', 'Noch keine Aktionen.', 'muted')]));
}

/* ---------- Bedienung ---------- */

$('adm-search').addEventListener('click', () => { query = $('adm-q').value.trim(); page = 0; loadUsers(); });
$('adm-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('adm-search').click(); });
$('adm-prev').addEventListener('click', () => { page = Math.max(0, page - 1); loadUsers(); });
$('adm-next').addEventListener('click', () => { page += 1; loadUsers(); });

$('ud-bonus-go').addEventListener('click', () => {
  const amount = Number($('ud-bonus').value);
  act({ action: 'bonus', amount }, amount > 0 ? `${amount} Bonus-Versuche hinzugefügt.` : 'Bonus-Versuche abgezogen.');
});
$('ud-reset').addEventListener('click', () => act({ action: 'reset_today' }, 'Heutige Versuche zurückgesetzt.'));
$('ud-unlimited').addEventListener('click', () => {
  const value = !selected.unlimitedFlag;
  act({ action: 'unlimited', value }, value ? 'Unbegrenzte Versuche eingeschaltet.' : 'Unbegrenzte Versuche ausgeschaltet.');
});
$('ud-role-go').addEventListener('click', () => act({ action: 'role', role: $('ud-role').value }, 'Rolle gespeichert.'));
$('ud-warn').addEventListener('click', () => {
  const reason = $('ud-warn-reason').value.trim();
  act({ action: 'warn', reason }, 'Verwarnung gespeichert.').then(() => { $('ud-warn-reason').value = ''; });
});
$('ud-ban').addEventListener('click', () => {
  const reason = $('ud-ban-reason').value.trim();
  const daysValue = $('ud-ban-days').value;
  const days = daysValue === '' ? null : Number(daysValue);
  if (!confirm(`${displayName(selected)} wirklich ${days == null ? 'dauerhaft' : `für ${days} Tag${days === 1 ? '' : 'e'}`} sperren?`)) return;
  act({ action: 'ban', reason, days }, 'Nutzer gesperrt.').then(() => { $('ud-ban-reason').value = ''; });
});
$('ud-unban').addEventListener('click', () => act({ action: 'unban' }, 'Nutzer entsperrt.'));
$('ud-clear-warnings').addEventListener('click', () => {
  if (confirm(`Alle Verwarnungen von ${displayName(selected)} entfernen?`)) act({ action: 'clear_warnings' }, 'Alle Verwarnungen entfernt.');
});
$('ud-clear-history').addEventListener('click', () => {
  if (confirm(`Den Verlauf von ${displayName(selected)} löschen?`)) act({ action: 'clear_history' }, 'Verlauf gelöscht.');
});
$('ud-delete').addEventListener('click', () => {
  if (!confirm(`Das Konto von ${displayName(selected)} sofort und endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return;
  act({ action: 'delete_account' }, `Konto von ${displayName(selected)} gelöscht.`);
});

async function start() {
  try {
    const data = await api('/api/me');
    if (!data.loggedIn) throw Object.assign(new Error('Bitte melde dich zuerst in der App mit Google an.'), { status: 401 });
    me = data;
    if (me.role !== 'admin' && me.role !== 'moderator') throw new Error('Dieser Bereich ist nur für Admins und Moderatoren.');
  } catch (err) {
    $('adm-denied').textContent = err.message;
    $('adm-denied').hidden = false;
    return;
  }
  $('adm-app').hidden = false;
  await Promise.all([loadUsers(), loadLog()]);
}

start();
