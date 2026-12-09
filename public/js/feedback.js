// Feedback-Fenster: Fehler, Ideen und Lob gehen über /api/feedback an einen Discord-Kanal.

const AREAS = { home: 'Startseite', hs: 'Handschrift', exam: 'Probeklausuren', cards: 'Karteikarten' };
let dlg = null;

function build() {
  dlg = document.createElement('dialog');
  dlg.className = 'feedback-dialog';
  dlg.innerHTML = `
    <form class="fb-form" novalidate>
      <h3>Feedback an Spickr</h3>
      <p class="muted small">Spickr ist in der Testphase, da können noch viele Fehler auftreten. Schreib uns, was nicht klappt oder was du dir wünschst. Wir lesen alles.</p>
      <div class="seg fb-kind" role="group" aria-label="Art">
        <button type="button" data-kind="fehler" class="on">Fehler</button>
        <button type="button" data-kind="idee">Idee</button>
        <button type="button" data-kind="lob">Lob</button>
      </div>
      <label>Was ist passiert?
        <textarea name="text" rows="5" maxlength="3500" required></textarea>
      </label>
      <label>Kontakt (freiwillig)
        <input type="text" name="contact" maxlength="200" placeholder="Discord-Name oder E-Mail, falls wir nachfragen dürfen">
      </label>
      <input type="text" name="website" class="fb-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="muted small">Mit dem Text schicken wir den Bereich, die App-Version und deinen Browser mit. So finden wir Fehler schneller.</p>
      <p class="fb-status small" role="status"></p>
      <div class="row">
        <button type="button" class="fb-cancel">Abbrechen</button>
        <button type="submit" class="primary fb-send">Abschicken</button>
      </div>
    </form>`;
  document.body.append(dlg);

  const form = dlg.querySelector('form');
  const status = dlg.querySelector('.fb-status');
  const text = form.elements.text;
  let kind = 'fehler';
  const placeholders = {
    fehler: 'Was hast du gemacht, und was ist dann passiert? Zum Beispiel: „Beim Export als GoodNotes-Datei kommt eine leere Seite.“',
    idee: 'Was soll Spickr noch können?',
    lob: 'Was gefällt dir?',
  };
  const setKind = (k) => {
    kind = k;
    dlg.querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
    text.placeholder = placeholders[k];
  };
  setKind('fehler');
  dlg.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
  dlg.querySelector('.fb-cancel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.classList.remove('err');
    if (text.value.trim().length < 3) { status.classList.add('err'); status.textContent = 'Schreib bitte etwas mehr.'; text.focus(); return; }
    const send = dlg.querySelector('.fb-send');
    send.disabled = true;
    status.textContent = 'Wird gesendet …';
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          text: text.value,
          contact: form.elements.contact.value,
          website: form.elements.website.value,
          area: AREAS[document.body.dataset.area] || document.body.dataset.area || '',
          version: window.HS_VERSION || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Senden hat nicht geklappt. Versuch es später noch mal.');
      form.reset();
      setKind('fehler');
      status.textContent = 'Danke! Deine Nachricht ist angekommen.';
      setTimeout(() => { if (dlg.open) dlg.close(); status.textContent = ''; }, 1600);
    } catch (err) {
      status.classList.add('err');
      status.textContent = err.message === 'Failed to fetch' ? 'Keine Verbindung. Versuch es später noch mal.' : err.message;
    } finally {
      send.disabled = false;
    }
  });
}

export function openFeedback(kind) {
  if (!dlg) build();
  if (kind) dlg.querySelector(`[data-kind="${kind}"]`)?.click();
  dlg.querySelector('.fb-status').textContent = '';
  dlg.showModal();
  dlg.querySelector('textarea').focus();
}

// Jeder Knopf mit data-feedback öffnet das Fenster.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-feedback]');
  if (!b) return;
  e.preventDefault();
  openFeedback(b.dataset.feedback || undefined);
});
