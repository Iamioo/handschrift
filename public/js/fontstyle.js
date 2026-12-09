// Schriftstil aus einem Foto (Early Access): Eine KI misst Abstände, Neigung und Rhythmus
// deiner normalen Handschrift. Spickr setzt deine Buchstaben dann mit diesen Werten.
import { extractJson } from './lernen.js';

export const STYLE_PROMPT = `Du arbeitest für die App „Spickr“. Spickr setzt Texte aus einzeln geschriebenen Buchstaben einer Person zusammen. Damit das Ergebnis wie ihre echte Handschrift aussieht, brauche ich die Maße ihres Schriftbilds. Deine Aufgabe: Du misst die Handschrift auf dem Foto und antwortest mit einer JSON-Datei.

ABLAUF
1. Hängt an dieser Nachricht kein Foto, antworte nur: „Schick mir ein Foto von ein paar Zeilen deiner Handschrift.“
2. Schau dir alle Zeilen genau an. Miss nicht nur ein Wort, such das Muster über den ganzen Text: Wie eng stehen die Buchstaben, wie groß sind die Wortlücken, wie stark ist die Neigung, wie gleichmäßig ist die Größe, bleibt die Schrift auf der Linie oder wandert sie?
3. Antworte mit zwei, drei Sätzen, was dir an der Schrift auffällt, und danach mit genau einem Codeblock \`\`\`json … \`\`\`. Kannst du Dateien erzeugen, erzeuge zusätzlich die Datei „schriftstil.json“ mit demselben Inhalt.

SO MISST DU
Alle Längen sind relativ zur Höhe eines Großbuchstabens (1 = Höhe von „H“ in dieser Schrift).
- "buchstabenabstand": Lücke zwischen zwei Buchstaben im selben Wort, zusätzlich zum normalen Abstand. 0 = normal, negativ = Buchstaben berühren sich oder überlappen, positiv = luftig. Bereich -0.15 bis 0.4.
- "wortabstand": Breite einer Lücke zwischen zwei Wörtern. Typisch 0.4 bis 0.8, Bereich 0.2 bis 1.4.
- "zeilenabstand": Abstand von Grundlinie zu Grundlinie geteilt durch die Großbuchstabenhöhe. Typisch 1.8 bis 2.8, Bereich 1.4 bis 4.2. Bei liniertem Papier: Abstand der Linien, auf denen geschrieben wird.
- "neigung": Neigung der Buchstaben in Grad. 0 = senkrecht, positiv = nach rechts geneigt, negativ = nach links. Bereich -25 bis 25.
- "breite": Wie breit die Buchstaben im Verhältnis zur Höhe sind. 1 = normal, kleiner = schmal und hoch, größer = breit. Bereich 0.8 bis 1.25.
- "unregelmaessigkeit": Wie stark Größe und Form von Buchstabe zu Buchstabe schwanken. 0 = sehr gleichmäßig, 1 = sehr unruhig.
- "wellige_grundlinie": Wie stark die Buchstaben um die Grundlinie hüpfen. 0 = wie auf einer Linie, 1 = stark auf und ab.
- "zeilenneigung": Ob ganze Zeilen nach oben oder unten wandern, in Grad. Positiv = Zeile steigt nach rechts an. Bereich -3 bis 3.
- "beschreibung": Ein kurzer Satz über die Schrift, z. B. „Eng, leicht nach rechts geneigt, große Wortlücken“.

FORMAT
Genau so (Beispiel, Werte ersetzen):
{
  "typ": "schriftstil",
  "version": 1,
  "buchstabenabstand": 0.02,
  "wortabstand": 0.55,
  "zeilenabstand": 2.2,
  "neigung": 8,
  "breite": 0.95,
  "unregelmaessigkeit": 0.5,
  "wellige_grundlinie": 0.4,
  "zeilenneigung": 0.5,
  "beschreibung": "Eng, leicht nach rechts geneigt, gleichmäßige Größe"
}

Nur gültiges JSON: doppelte Anführungszeichen, keine Kommentare, kein Komma nach dem letzten Eintrag. Schätze lieber einen Wert, als ihn wegzulassen.`;

const LIMITS = {
  buchstabenabstand: [-0.15, 0.4, 0],
  wortabstand: [0.2, 1.4, 0.53],
  zeilenabstand: [1.4, 4.2, 2],
  neigung: [-25, 25, 0],
  breite: [0.8, 1.25, 1],
  unregelmaessigkeit: [0, 1, 0.6],
  wellige_grundlinie: [0, 1, 0.5],
  zeilenneigung: [-3, 3, 0],
};

// KI-Antwort lesen und jeden Wert in seinen Bereich zwingen.
export function parseStyle(raw) {
  const data = extractJson(raw);
  if (!data || typeof data !== 'object') throw new Error('In der Antwort steht keine JSON-Datei.');
  if (data.typ && data.typ !== 'schriftstil') throw new Error(`Das ist eine Datei vom Typ „${data.typ}“, kein Schriftstil.`);
  const werte = {};
  let found = 0;
  for (const [k, [min, max, def]] of Object.entries(LIMITS)) {
    const n = Number(String(data[k] ?? '').replace(',', '.'));
    if (data[k] !== undefined && Number.isFinite(n)) found++;
    werte[k] = Number.isFinite(n) && data[k] !== '' && data[k] != null ? Math.min(max, Math.max(min, n)) : def;
  }
  if (found < 3) throw new Error('In der Datei fehlen fast alle Werte. Schick der KI den Prompt noch einmal.');
  werte.beschreibung = String(data.beschreibung || '').slice(0, 160);
  return werte;
}

// Werte des Schriftstils als Optionen für das Setzen. Ohne aktiven Stil bleiben die Einstellungen, wie sie sind.
export function styledOptions(font, settings) {
  const st = font?.stil;
  if (!st?.an || !st.werte) return settings;
  const w = st.werte;
  const CAP = 0.72; // Höhe eines Großbuchstabens in Schriftgrößen (EM.cap)
  return {
    ...settings,
    letterSpacing: w.buchstabenabstand * CAP,
    wordSpacing: w.wortabstand * CAP,
    // Auf liniertem oder kariertem Papier bestimmen die Linien den Abstand.
    lineHeight: settings.paper === 'blank' ? w.zeilenabstand * CAP : settings.lineHeight,
    variation: w.unregelmaessigkeit,
    slant: w.neigung,
    widthScale: w.breite,
    wobble: 0.4 + w.wellige_grundlinie * 1.6,
    drift: w.zeilenneigung,
  };
}

const fmtNum = (n, d = 2) => String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');

export function styleSummary(w) {
  const n = w.neigung;
  return [
    ['Neigung', n === 0 ? 'senkrecht' : `${fmtNum(Math.abs(n), 0)}° nach ${n > 0 ? 'rechts' : 'links'}`],
    ['Buchstabenabstand', w.buchstabenabstand < -0.02 ? 'eng' : w.buchstabenabstand > 0.06 ? 'luftig' : 'normal'],
    ['Wortabstand', fmtNum(w.wortabstand)],
    ['Zeilenabstand', fmtNum(w.zeilenabstand)],
    ['Breite', w.breite < 0.95 ? 'schmal' : w.breite > 1.05 ? 'breit' : 'normal'],
    ['Unregelmäßigkeit', `${Math.round(w.unregelmaessigkeit * 100)} %`],
  ];
}

/* ---------- Fenster ---------- */

let dlg = null;
let ctx = null; // { font, onSave }
let photo = null;

function el(id) { return dlg.querySelector('#' + id); }

function build() {
  dlg = document.createElement('dialog');
  dlg.className = 'style-dialog';
  dlg.innerHTML = `
    <div class="style-head">
      <h3>Erweiterte Einstellungen</h3>
      <button type="button" class="fs-close" aria-label="Schließen">×</button>
    </div>
    <p class="muted small" id="fs-font"></p>
    <div class="fs-card">
      <div class="fs-title"><b>Schriftstil aus Foto</b><span class="ea-badge">Early Access</span></div>
      <p class="muted small">Eine KI schaut sich ein Foto deiner normalen Handschrift an und misst Abstände, Neigung und Rhythmus. Spickr setzt deine Buchstaben dann so, wie du wirklich schreibst. Die Funktion ist neu und kann noch danebenliegen. Du kannst sie jederzeit aus- und wieder einschalten.</p>
      <div class="fs-switch-row">
        <label class="switch"><input type="checkbox" id="fs-on"><span class="track"></span> <span id="fs-on-text">Schriftstil verwenden</span></label>
        <button type="button" class="linkish fs-del" id="fs-reset">Stil löschen</button>
      </div>
      <dl class="fs-values" id="fs-values"></dl>
    </div>
    <ol class="fs-steps">
      <li>
        <b>Foto deiner Schrift</b>
        <span class="muted small">Ein paar ganze Zeilen, so wie du normal schreibst, zum Beispiel ein Hefteintrag oder ein Screenshot aus GoodNotes.</span>
        <div class="row tight">
          <label class="button small-btn">Foto aufnehmen<input type="file" accept="image/*" capture="environment" id="fs-cam" hidden></label>
          <label class="button small-btn">Bild wählen<input type="file" accept="image/*" id="fs-file" hidden></label>
          <span class="muted small" id="fs-photo"></span>
        </div>
      </li>
      <li>
        <b>An eine KI schicken</b>
        <span class="muted small">ChatGPT, Claude oder Gemini. Mit Foto öffnet „An KI-App senden“ das Teilen-Menü.</span>
        <div class="row tight">
          <button type="button" class="primary" id="fs-send" hidden>An KI-App senden</button>
          <button type="button" id="fs-copy">Prompt kopieren</button>
        </div>
      </li>
      <li>
        <b>Antwort einfügen</b>
        <textarea id="fs-answer" rows="4" placeholder="Die ganze Antwort der KI hier einfügen"></textarea>
        <div class="row tight">
          <button type="button" class="paste-btn" id="fs-paste">Einfügen</button>
        </div>
      </li>
      <li>
        <b>Übernehmen</b>
        <span class="muted small">Spickr liest die Werte aus der Antwort und schaltet den Stil für diese Schrift ein.</span>
        <p class="fs-status small" id="fs-status" role="status"></p>
        <button type="button" class="primary fs-done" id="fs-apply">Übernehmen und schließen</button>
      </li>
    </ol>`;
  document.body.append(dlg);

  const status = (t, err) => { el('fs-status').textContent = t; el('fs-status').classList.toggle('err', !!err); };

  dlg.querySelector('.fs-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const pick = (inp) => inp.addEventListener('change', () => {
    photo = inp.files[0] || null;
    inp.value = '';
    el('fs-photo').textContent = photo ? 'Foto ausgewählt' : '';
    el('fs-send').hidden = !photo;
  });
  pick(el('fs-cam'));
  pick(el('fs-file'));

  el('fs-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(STYLE_PROMPT);
      status(photo ? 'Prompt kopiert. Füg ihn in einen neuen KI-Chat ein und häng dein Foto an.' : 'Prompt kopiert. Füg ihn in einen neuen KI-Chat ein und häng ein Foto deiner Schrift an.');
    } catch {
      status('Kopieren hat nicht geklappt. Erlaube den Zugriff auf die Zwischenablage oder versuch es noch mal.', true);
    }
  });

  el('fs-send').addEventListener('click', async () => {
    const files = [new File([photo], 'handschrift.' + (photo.type === 'image/png' ? 'png' : 'jpg'), { type: photo.type || 'image/jpeg' })];
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ text: STYLE_PROMPT, files }); status('Geschickt. Kopier danach die Antwort der KI hierher.'); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(STYLE_PROMPT); } catch { /* egal */ }
    status('Dieser Browser kann keine Fotos an Apps schicken. Der Prompt ist kopiert, häng das Foto im KI-Chat selbst an.');
  });

  el('fs-paste').addEventListener('click', async () => {
    try {
      el('fs-answer').value = await navigator.clipboard.readText();
      syncDone();
      status('Eingefügt. Jetzt unten auf „Übernehmen und schließen“ tippen.');
    } catch {
      status('Kein Zugriff auf die Zwischenablage. Füge den Text mit langem Tippen ins Feld ein.', true);
    }
  });

  // Schritt 4: Antwort übernehmen und das Fenster schließen. Ohne neue Antwort schließt der Knopf nur.
  el('fs-apply').addEventListener('click', () => {
    const raw = el('fs-answer').value.trim();
    if (!raw) {
      if (ctx.font.stil) { dlg.close(); return; }
      status('Füg zuerst in Schritt 3 die Antwort der KI ein.', true);
      el('fs-answer').focus();
      return;
    }
    try {
      const werte = parseStyle(raw);
      ctx.font.stil = { an: true, werte, datum: new Date().toISOString() };
      el('fs-answer').value = '';
      ctx.onSave();
      dlg.close();
    } catch (err) {
      status(err.message || String(err), true);
    }
  });
  el('fs-answer').addEventListener('input', () => syncDone());

  el('fs-reset').addEventListener('click', () => {
    if (!ctx.font.stil) return;
    if (!confirm('Den gemessenen Schriftstil dieser Schrift löschen?')) return;
    delete ctx.font.stil;
    ctx.onSave();
    fill();
    status('Gelöscht. Spickr nutzt wieder die Feinheiten unter „Text & Export“.');
  });

  el('fs-on').addEventListener('change', (e) => {
    if (!ctx.font.stil) return;
    ctx.font.stil.an = e.target.checked;
    ctx.onSave();
    fill();
  });
}

function fill() {
  const st = ctx.font.stil;
  el('fs-font').textContent = `Schrift: ${ctx.font.name}`;
  el('fs-on').checked = !!st?.an;
  el('fs-on').disabled = !st;
  el('fs-on-text').textContent = !st ? 'Noch kein Stil gemessen' : st.an ? 'Schriftstil an' : 'Schriftstil aus';
  el('fs-reset').hidden = !st;
  syncDone();
  const dl = el('fs-values');
  dl.innerHTML = '';
  dl.hidden = !st;
  if (!st) return;
  if (st.werte.beschreibung) {
    const p = document.createElement('p');
    p.className = 'fs-desc small';
    p.textContent = `„${st.werte.beschreibung}“`;
    dl.append(p);
  }
  for (const [k, v] of styleSummary(st.werte)) {
    const d = document.createElement('div');
    d.innerHTML = '<dt></dt><dd></dd>';
    d.querySelector('dt').textContent = k;
    d.querySelector('dd').textContent = v;
    dl.append(d);
  }
}

function syncDone() {
  el('fs-apply').textContent = !el('fs-answer').value.trim() && ctx.font.stil ? 'Fertig' : 'Übernehmen und schließen';
}

export function openFontStyle(font, onSave) {
  if (!dlg) build();
  ctx = { font, onSave };
  photo = null;
  el('fs-photo').textContent = '';
  el('fs-send').hidden = true;
  el('fs-status').textContent = '';
  fill();
  dlg.showModal();
}
