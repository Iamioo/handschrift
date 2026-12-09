// Anmeldung und Profil oben rechts. Fehlt die API (z. B. beim lokalen Python-Server)
// oder ist keine Client-ID eingetragen, bleibt der Bereich leer und Exporte sind frei.

// OAuth-Client-ID aus der Google Cloud Console. Sie ist nicht geheim.
export const GOOGLE_CLIENT_ID = '361344395322-op1irc0kat6jo28cjsok1ijlgne6ngk6.apps.googleusercontent.com';

const box = document.getElementById('auth');
let me = null;          // Antwort von /api/me, solange angemeldet
let apiOnline = false;  // false: keine API erreichbar, dann gibt es keine Grenze
let checked = false;    // true, sobald /api/me geantwortet hat oder feststeht, dass es keine API gibt
let limit = 3;          // kostenlose Versuche pro Tag, kommt vom Worker
let promo = null;       // laufende Aktion vom Worker, oder null

// Meldet der App, dass sich Anmeldung oder Versuche geändert haben.
function changed() {
  document.dispatchEvent(new Event('spickr-auth'));
}

// Grund, warum die Vorschau gesperrt ist, oder null, wenn sie frei ist.
export function previewLock() {
  if (!checked) return 'Anmeldung wird geprüft …';
  if (!apiOnline) return null;
  if (!me) return `Melde dich oben rechts mit Google an, um das Blatt in deiner Schrift zu sehen. Angemeldet hast du jeden Tag ${limit} kostenlose Versuche.`;
  if (me.banned) return banText(me);
  if (me.unlimited || me.remaining > 0) return null;
  return `Deine Versuche für heute sind aufgebraucht. Morgen hast du wieder ${limit}.`;
}

// Wer unbegrenzt exportieren darf, sieht die Vorschau ohne Wasserzeichen.
export function hasUnlimited() {
  return !!me?.unlimited;
}

async function api(path, body) {
  const res = await fetch(path, body === undefined
    ? { credentials: 'same-origin' }
    : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Fehler ' + res.status);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function usesText(u) {
  if (u.banned) return 'Gesperrt';
  if (u.unlimited) return 'Unbegrenzt';
  return u.bonus > 0 ? `${u.freeLeft} + ${u.bonus} Bonus` : `${u.freeLeft} von ${u.freePerDay}`;
}

/* ---------- Kopfzeile ---------- */

function showUser(u) {
  me = u;
  setLimits(u);
  box.replaceChildren();
  const btn = document.createElement('button');
  btn.className = 'auth-profile';
  const name = document.createElement('span');
  name.className = 'auth-name';
  name.textContent = u.username || u.email || 'Profil';
  const uses = document.createElement('span');
  uses.className = 'auth-uses';
  uses.textContent = usesText(u);
  uses.title = 'Verbleibende Versuche heute';
  btn.append(name, uses);
  if (u.banned) uses.classList.add('banned');
  btn.addEventListener('click', openProfile);
  box.append(btn);
  if (dialog && dialog.open) fillProfile();
  if (u.warnings && u.warnings.length) showWarnings(u.warnings);
  changed();
  greet();
}

// Einmal pro Seitenaufruf: Ohne Benutzernamen (neues Konto) oder mit beantragter Löschung öffnet sich das Profil.
let greeted = false;
function greet() {
  if (greeted || !me) return;
  greeted = true;
  if (me.deleteAt) openProfile();
  else if (!me.username) openProfile('Willkommen bei Spickr! Wähle jetzt deinen Benutzernamen. Du kannst ihn später jederzeit ändern.');
}

function formatDateTime(unixSeconds) {
  return new Date(unixSeconds * 1000).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function formatDate(unixSeconds) {
  return new Date(unixSeconds * 1000).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
}

function banText(u) {
  const until = u.bannedUntil ? `bis ${formatDate(u.bannedUntil)}` : 'dauerhaft';
  return `Dein Konto ist ${until} gesperrt.` + (u.banReason ? ` Grund: ${u.banReason}` : '');
}

/* ---------- Verwarnungen ---------- */

let warnDialog = null;

function showWarnings(list) {
  if (!warnDialog) {
    warnDialog = document.createElement('dialog');
    warnDialog.className = 'profile-dialog';
    warnDialog.innerHTML = `
      <form method="dialog" class="dlg">
        <h3>Verwarnung</h3>
        <p class="small">Ein Admin oder Moderator hat dich verwarnt. Bei weiteren Verstößen kann dein Konto gesperrt werden.</p>
        <ul id="wn-list" class="warn-list"></ul>
        <div class="row"><button value="ok" class="primary">Verstanden</button></div>
      </form>`;
    document.body.append(warnDialog);
    warnDialog.addEventListener('close', () => { api('/api/warnings/seen', {}).catch(() => {}); });
  }
  const ul = warnDialog.querySelector('#wn-list');
  ul.replaceChildren(...list.map((w) => {
    const li = document.createElement('li');
    li.textContent = w.reason;
    return li;
  }));
  if (!warnDialog.open) warnDialog.showModal();
}

function loadGis() {
  if (window.google && google.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Google-Anmeldung konnte nicht geladen werden'));
    document.head.append(s);
  });
}

async function showLogin(message) {
  me = null;
  box.replaceChildren();
  changed();
  if (!GOOGLE_CLIENT_ID) return;
  try {
    await loadGis();
  } catch (err) {
    showError(err.message);
    return;
  }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleCredential });
  const slot = document.createElement('div');
  box.replaceChildren(slot);
  google.accounts.id.renderButton(slot, {
    type: 'standard', theme: 'outline', size: 'medium', text: 'signin_with', shape: 'pill', locale: 'de',
  });
  if (message) showError(message, true);
}

function showError(text, keep) {
  const p = document.createElement('span');
  p.className = 'auth-error';
  p.textContent = text;
  if (keep) box.append(p); else box.replaceChildren(p);
}

async function onGoogleCredential(response) {
  try {
    showUser(await api('/api/login/google', { credential: response.credential }));
  } catch {
    showLogin('Anmeldung fehlgeschlagen. Bitte noch einmal versuchen.');
  }
}

/* ---------- Profil ---------- */

let dialog = null;

function buildDialog() {
  dialog = document.createElement('dialog');
  dialog.className = 'profile-dialog';
  dialog.innerHTML = `
    <form method="dialog" class="dlg">
      <h3>Dein Profil</h3>
      <p class="muted small" id="pf-email"></p>
      <label class="field">Benutzername
        <input id="pf-name" type="text" maxlength="20" autocomplete="nickname" spellcheck="false" placeholder="z. B. lena_m">
      </label>
      <div class="row">
        <button type="button" id="pf-save" class="primary">Namen speichern</button>
      </div>
      <p id="pf-msg" class="small"></p>
      <p id="pf-ban" class="small warn" hidden></p>
      <h3>Versuche</h3>
      <p id="pf-uses"></p>
      <p class="muted small">Ein Versuch heißt: ein erzeugtes Dokument exportieren. Exportierst du dasselbe Dokument in weiteren Formaten, kostet das nichts extra. Um Mitternacht gibt es neue Versuche.</p>
      <p id="pf-admin" hidden><a href="/admin" class="button">Admin-Bereich öffnen</a></p>
      <h3>Konto</h3>
      <p id="pf-delete-note" class="small warn" hidden></p>
      <div class="row">
        <button type="button" id="pf-restore" class="primary" hidden>Löschen abbrechen</button>
        <button type="button" id="pf-delete" class="danger">Konto löschen</button>
      </div>
      <div class="row">
        <button type="button" id="pf-logout">Abmelden</button>
        <button value="close">Schließen</button>
      </div>
    </form>`;
  document.body.append(dialog);

  dialog.querySelector('#pf-save').addEventListener('click', async () => {
    const btn = dialog.querySelector('#pf-save');
    const msg = dialog.querySelector('#pf-msg');
    btn.disabled = true;
    msg.className = 'small';
    msg.textContent = '';
    try {
      showUser(await api('/api/profile', { username: dialog.querySelector('#pf-name').value }));
      msg.className = 'small muted';
      msg.textContent = 'Gespeichert.';
    } catch (err) {
      msg.className = 'small warn';
      msg.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  dialog.querySelector('#pf-delete').addEventListener('click', async () => {
    if (!confirm('Konto wirklich löschen? Du wirst abgemeldet. Nach 24 Stunden sind dein Benutzername, deine Versuche und alles andere zu deinem Konto gelöscht. Bis dahin kannst du dich wieder anmelden und die Löschung abbrechen.')) return;
    let res;
    try {
      res = await api('/api/account/delete', {});
    } catch (err) {
      alert('Das hat nicht geklappt: ' + err.message);
      return;
    }
    dialog.close();
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    showLogin();
    alert(`Dein Konto wird am ${formatDateTime(res.deleteAt)} gelöscht. Danach kannst du dich mit derselben E-Mail neu registrieren.`);
  });

  dialog.querySelector('#pf-restore').addEventListener('click', async () => {
    try {
      showUser(await api('/api/account/restore', {}));
      const msg = dialog.querySelector('#pf-msg');
      msg.className = 'small muted';
      msg.textContent = 'Die Löschung ist abgebrochen. Dein Konto bleibt bestehen.';
    } catch (err) {
      alert('Das hat nicht geklappt: ' + err.message);
    }
  });

  dialog.querySelector('#pf-logout').addEventListener('click', async () => {
    try {
      await api('/api/logout', {});
    } catch {
      return;
    }
    dialog.close();
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    showLogin();
  });
}

function fillProfile() {
  dialog.querySelector('#pf-email').textContent = `Angemeldet mit Google als ${me.email || 'unbekannt'}`;
  dialog.querySelector('#pf-name').value = me.username || '';
  let text;
  if (me.unlimited) text = 'Du hast unbegrenzt viele Versuche.';
  else {
    text = `Heute noch ${me.freeLeft} von ${me.freePerDay} kostenlosen Versuchen.`;
    if (me.bonus > 0) text += ` Dazu kommen ${me.bonus} Bonus-Versuche.`;
  }
  dialog.querySelector('#pf-uses').textContent = text;
  const ban = dialog.querySelector('#pf-ban');
  ban.hidden = !me.banned;
  if (me.banned) ban.textContent = banText(me);
  dialog.querySelector('#pf-admin').hidden = !(me.role === 'admin' || me.role === 'moderator');
  const note = dialog.querySelector('#pf-delete-note');
  note.hidden = !me.deleteAt;
  note.textContent = me.deleteAt ? `Du hast die Löschung beantragt. Dein Konto wird am ${formatDateTime(me.deleteAt)} gelöscht.` : '';
  dialog.querySelector('#pf-restore').hidden = !me.deleteAt;
  dialog.querySelector('#pf-delete').hidden = !!me.deleteAt;
}

function openProfile(message) {
  if (!dialog) buildDialog();
  const msg = dialog.querySelector('#pf-msg');
  msg.className = 'small';
  msg.textContent = typeof message === 'string' ? message : '';
  fillProfile();
  if (!dialog.open) dialog.showModal();
  if (typeof message === 'string') dialog.querySelector('#pf-name').focus();
}

/* ---------- Versuche ---------- */

// Vor einem Export aufrufen. Gibt true zurück, wenn der Export stattfinden darf.
export async function useAttempt() {
  if (!apiOnline) return true;
  if (!me) {
    alert(`Zum Exportieren melde dich bitte oben rechts mit Google an. Angemeldet hast du jeden Tag ${limit} kostenlose Versuche.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return false;
  }
  if (me.banned) {
    alert(banText(me));
    return false;
  }
  try {
    showUser(await api('/api/use', {}));
    return true;
  } catch (err) {
    if (err.status === 403 && err.data && err.data.banned) {
      showUser(err.data);
      alert(banText(err.data));
    } else if (err.status === 429) {
      if (err.data && err.data.loggedIn) showUser(err.data);
      alert(`Deine kostenlosen Versuche für heute sind aufgebraucht. Morgen hast du wieder ${limit}.`);
    } else if (err.status === 401) {
      showLogin();
      alert('Deine Anmeldung ist abgelaufen. Bitte melde dich oben rechts neu an.');
    } else {
      alert('Der Versuch konnte nicht gezählt werden. Bitte später noch einmal versuchen.');
    }
    return false;
  }
}

async function start() {
  if (!box) { checked = true; return; }
  let data;
  try {
    data = await api('/api/me');
  } catch {
    checked = true; // keine API erreichbar, Seite läuft ohne Anmeldung weiter
    changed();
    return;
  }
  apiOnline = true;
  checked = true;
  setLimits(data);
  if (data.loggedIn) showUser(data); else showLogin();
  showPromo();
}

/* ---------- Aktion ---------- */

function setLimits(d) {
  if (d && d.freePerDay) limit = d.freePerDay;
  if (d && 'promo' in d) promo = d.promo || null;
  document.querySelectorAll('[data-free-per-day]').forEach((el) => { el.textContent = String(limit); });
}

function promoUntilText(p) {
  if (!p.until) return 'Solange die Testphase läuft,';
  const d = new Date(p.until + 'T12:00:00');
  return 'Bis ' + d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
}

// Einmal am Tag, solange die Aktion läuft.
function showPromo() {
  if (!promo) return;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
  try { if (localStorage.getItem('sp.promo.seen') === day) return; } catch { /* egal */ }
  const dlg = document.createElement('dialog');
  dlg.className = 'promo-dialog';
  dlg.innerHTML = `
    <form method="dialog">
      <div class="promo-top"><span class="promo-big"></span><span class="promo-small">Versuche pro Tag</span></div>
      <div class="promo-body">
        <p class="eyebrow">Aktion zur Testphase</p>
        <h3></h3>
        <p class="promo-text"></p>
        <button value="ok" class="primary promo-ok">Los geht’s</button>
      </div>
    </form>`;
  dlg.querySelector('.promo-big').textContent = String(promo.freePerDay);
  dlg.querySelector('h3').textContent = `${promo.freePerDay} statt ${promo.normal} kostenlose Versuche`;
  dlg.querySelector('.promo-text').textContent = `Spickr ist gerade in der Testphase. ${promoUntilText(promo)} bekommst du jeden Tag ${promo.freePerDay} kostenlose Exporte in deiner Handschrift statt ${promo.normal}. Probeklausuren und Karteikarten sind sowieso kostenlos.`;
  dlg.addEventListener('close', () => {
    try { localStorage.setItem('sp.promo.seen', day); } catch { /* egal */ }
    dlg.remove();
  });
  document.body.append(dlg);
  dlg.showModal();
}

start();
