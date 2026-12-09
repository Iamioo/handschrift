// Anmeldung oben rechts. Läuft getrennt von app.js: Fehlt die API (z. B. beim lokalen
// Python-Server) oder ist keine Client-ID eingetragen, bleibt der Bereich einfach leer.

// OAuth-Client-ID aus der Google Cloud Console hier eintragen. Sie ist nicht geheim.
export const GOOGLE_CLIENT_ID = '361344395322-op1irc0kat6jo28cjsok1ijlgne6ngk6.apps.googleusercontent.com';

const box = document.getElementById('auth');

async function api(path, body) {
  const res = await fetch(path, body === undefined
    ? { credentials: 'same-origin' }
    : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Fehler ' + res.status);
  return data;
}

function showUser(me) {
  box.replaceChildren();
  const info = document.createElement('span');
  info.className = 'auth-email';
  info.textContent = me.email || 'Angemeldet';
  info.title = `Noch ${me.remaining} kostenlose Versuche`;
  const out = document.createElement('button');
  out.textContent = 'Abmelden';
  out.addEventListener('click', async () => {
    out.disabled = true;
    try {
      await api('/api/logout', {});
      if (window.google) google.accounts.id.disableAutoSelect();
      showLogin();
    } catch {
      out.disabled = false;
    }
  });
  box.append(info, out);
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
  box.replaceChildren();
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

async function start() {
  if (!box) return;
  let me;
  try {
    me = await api('/api/me');
  } catch {
    return; // keine API erreichbar, Seite läuft ohne Anmeldung weiter
  }
  if (me.loggedIn) showUser(me); else showLogin();
}

start();
