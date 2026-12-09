// Eigenes Blatt: Eine KI vermisst eine Seite (PDF oder Foto) aus Notability, GoodNotes oder einem Heft.
// Spickr zeichnet danach genau dieses Papier und setzt die Schrift auf seine Linien.
import { extractJson } from './lernen.js';
import { PAGE_FORMATS } from './render.js';

export const PAPER_PROMPT = `Du arbeitest für die App „Spickr“. Spickr schreibt Texte in der Handschrift einer Person auf ein Blatt und exportiert es nach Notability, GoodNotes oder als PDF. Das Blatt soll genau so aussehen wie das Papier, das die Person sonst benutzt. Deine Aufgabe: Du vermisst das Papier in der angehängten Datei und antwortest mit einer JSON-Datei.

ABLAUF
1. Hängt an dieser Nachricht keine Datei, antworte nur: „Schick mir eine leere Seite als PDF oder Foto.“
2. Schau dir die Seite genau an. Ist es eine PDF aus Notability oder GoodNotes, lies die Seitengröße und die Lage der Linien so genau wie möglich aus. Bei einem Foto rechne schräge Perspektive heraus und miss an mehreren Stellen.
3. Steht schon Schrift auf der Seite, ignoriere sie und vermiss nur das Papier.
4. Antworte mit zwei, drei Sätzen, was für ein Papier es ist, und danach mit genau einem Codeblock \`\`\`json … \`\`\`. Kannst du Dateien erzeugen, erzeuge zusätzlich die Datei „papier.json“ mit demselben Inhalt.

SO MISST DU
Alle Lagen und Abstände gibst du als Anteil der Seitenbreite an (0 = linker Rand, 1 = rechter Rand). Beispiel: Linien im Abstand von 3,4 % der Seitenbreite → 0.034.
- "app": "Notability", "GoodNotes" oder "andere".
- "format": "letter" (US Letter, Notability-Standard), "goodnotes" (GoodNotes-Standard), "a4" oder "andere".
- "seitenverhaeltnis": Höhe geteilt durch Breite, z. B. 1.294 für US Letter, 1.414 für A4, 1.293 für GoodNotes.
- "art": "blanko", "liniert", "kariert" oder "punkte".
- "abstand": Abstand zwischen zwei Linien, Kästchen oder Punkten.
- "erste_linie": Abstand der ersten Linie vom oberen Seitenrand. Bei Karo und Punkten die erste Reihe.
- "unterer_rand": Abstand der letzten Linie vom unteren Seitenrand.
- "linien_links" und "linien_rechts": Wo die Linien links anfangen und rechts aufhören (0 und 1, wenn sie über die ganze Breite gehen).
- "randlinie": Senkrechte Randlinie, falls es eine gibt: { "x": Lage, "farbe": "#rrggbb" }. Sonst null.
- "linienfarbe": Farbe der Linien als "#rrggbb".
- "linienstaerke": "fein", "normal" oder "kraeftig".
- "papierfarbe": Farbe des Papiers als "#rrggbb" (weiß = "#ffffff", gelbliches Papier z. B. "#fdf8e4").
- "beschreibung": Ein kurzer Satz, z. B. „Notability, liniert, blaue Linien, mittlerer Abstand“.

FORMAT
Genau so (Beispiel, Werte ersetzen):
{
  "typ": "papier",
  "version": 1,
  "app": "Notability",
  "format": "letter",
  "seitenverhaeltnis": 1.294,
  "art": "liniert",
  "abstand": 0.034,
  "erste_linie": 0.13,
  "unterer_rand": 0.05,
  "linien_links": 0,
  "linien_rechts": 1,
  "randlinie": null,
  "linienfarbe": "#a3b7d3",
  "linienstaerke": "fein",
  "papierfarbe": "#ffffff",
  "beschreibung": "Notability, liniert, blaue Linien, mittlerer Abstand"
}

Nur gültiges JSON: doppelte Anführungszeichen, keine Kommentare, kein Komma nach dem letzten Eintrag. Schätze lieber einen Wert, als ihn wegzulassen.`;

const ARTEN = { blanko: 'blank', liniert: 'lined', kariert: 'grid', punkte: 'dots', blank: 'blank', lined: 'lined', grid: 'grid', dots: 'dots' };
const STAERKE = { fein: 0.4, normal: 0.6, kraeftig: 1, kräftig: 1 };
const hex = (v, def) => (/^#?[0-9a-f]{6}$/i.test(String(v || '').trim()) ? '#' + String(v).trim().replace('#', '').toLowerCase() : def);
const num = (v, min, max, def) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && v !== '' && v != null ? Math.min(max, Math.max(min, n)) : def;
};

// KI-Antwort lesen und auf sinnvolle Werte begrenzen.
export function parsePaper(raw) {
  const d = extractJson(raw);
  if (!d || typeof d !== 'object') throw new Error('In der Antwort steht keine JSON-Datei.');
  if (d.typ && d.typ !== 'papier') throw new Error(`Das ist eine Datei vom Typ „${d.typ}“, kein Papier.`);
  const art = ARTEN[String(d.art || '').toLowerCase()];
  if (!art) throw new Error('In der Datei fehlt die Art des Papiers (blanko, liniert, kariert oder punkte).');
  const format = PAGE_FORMATS[d.format] ? d.format : 'andere';
  const ratio = num(d.seitenverhaeltnis, 0.5, 2.2, format !== 'andere' ? PAGE_FORMATS[format].h / PAGE_FORMATS[format].w : 1.294);
  const p = {
    app: String(d.app || 'andere').slice(0, 20),
    format,
    ratio,
    art,
    abstand: num(d.abstand, 0.008, 0.12, 0.034),
    erste: num(d.erste_linie, 0, 0.5 * ratio, 0.1),
    unten: num(d.unterer_rand, 0, 0.5 * ratio, 0.05),
    links: num(d.linien_links, 0, 0.5, 0),
    rechts: num(d.linien_rechts, 0.5, 1, 1),
    randlinie: d.randlinie && typeof d.randlinie === 'object' && d.randlinie.x != null
      ? { x: num(d.randlinie.x, 0.02, 0.5, 0.12), farbe: hex(d.randlinie.farbe, '#e8a0a0') }
      : null,
    linienfarbe: hex(d.linienfarbe, '#a3b7d3'),
    staerke: STAERKE[String(d.linienstaerke || '').toLowerCase()] || 0.5,
    papierfarbe: hex(d.papierfarbe, '#ffffff'),
    beschreibung: String(d.beschreibung || '').slice(0, 160),
  };
  return p;
}

// Seitengröße in Punkten: bekannte Formate genau, sonst Breite wie A4 und Höhe aus dem Seitenverhältnis.
export function paperSize(p) {
  if (PAGE_FORMATS[p.format]) return { w: PAGE_FORMATS[p.format].w, h: PAGE_FORMATS[p.format].h };
  const w = PAGE_FORMATS.a4.w;
  return { w, h: Math.round(w * p.ratio * 100) / 100 };
}

// Linien des eigenen Blatts in Punkten, im Format von paperLines (mit Stil für Randlinie und Punkte).
export function customPaperLines(p, W, H) {
  const lines = [];
  const step = p.abstand * W;
  const x1 = p.links * W, x2 = p.rechts * W;
  const top = p.erste * W, bottom = H - p.unten * W;
  if (p.art === 'lined') {
    for (let y = top; y <= bottom + 0.1; y += step) lines.push([x1, y, x2, y]);
  } else if (p.art === 'grid') {
    for (let y = top; y <= bottom + 0.1; y += step) lines.push([x1, y, x2, y]);
    const x0 = x1 + ((x2 - x1) % step) / 2;
    for (let x = x0; x <= x2 + 0.1; x += step) lines.push([x, top, x, Math.min(bottom, H)]);
  } else if (p.art === 'dots') {
    const dot = { c: p.linienfarbe, w: Math.max(1.2, p.staerke * 2.6), dot: true };
    const x0 = x1 + ((x2 - x1) % step) / 2;
    for (let y = top; y <= bottom + 0.1; y += step) {
      for (let x = x0; x <= x2 + 0.1; x += step) lines.push([x, y, x + 0.01, y, dot]);
    }
  }
  if (p.randlinie) {
    const x = p.randlinie.x * W;
    lines.push([x, 0, x, H, { c: p.randlinie.farbe, w: Math.max(0.6, p.staerke) }]);
  }
  return lines;
}

// Optionen fürs Setzen: Bei liniertem Papier sitzt jede Zeile auf einer Linie.
export function customPaperOptions(p, o, W, H) {
  const step = p.abstand * W;
  const out = { ...o };
  const left = p.randlinie ? p.randlinie.x * W + step * 0.5 : Math.max(p.links * W, 0) + o.margin * 0.6;
  out.marginLeft = Math.min(W * 0.4, left);
  out.marginRight = Math.max(W * (1 - p.rechts), 0) + o.margin * 0.5;
  out.marginBottom = p.unten * W;
  if (p.art === 'lined') {
    // Schriftgröße so wählen, dass sie zwischen die Linien passt.
    const size = Math.min(o.size, step / 1.15);
    out.size = Math.max(6, Math.min(size, step / 1.05));
    out.lineHeight = step / out.size;
    out.marginTop = p.erste * W + step - out.size; // erste Zeile sitzt auf der zweiten Linie, wie man es im Heft macht
  } else if (p.art === 'grid' || p.art === 'dots') {
    // Auf Karo zwei Kästchen pro Zeile, die Grundlinie liegt auf einer Linie.
    const rows = Math.max(1, Math.round((o.size * o.lineHeight) / step));
    out.lineHeight = (rows * step) / o.size;
    out.marginTop = p.erste * W + rows * step - o.size;
  } else {
    out.marginTop = Math.max(o.margin, p.erste * W);
  }
  return out;
}

export function paperSummary(p) {
  const arten = { blank: 'blanko', lined: 'liniert', grid: 'kariert', dots: 'Punkte' };
  const W = paperSize(p).w;
  return [
    ['Papier', arten[p.art]],
    ['Format', p.format === 'letter' ? 'US Letter' : p.format === 'goodnotes' ? 'GoodNotes' : p.format === 'a4' ? 'A4' : `Verhältnis ${String(Math.round(p.ratio * 1000) / 1000).replace('.', ',')}`],
    ['Abstand', p.art === 'blank' ? 'keiner' : `${String(Math.round((p.abstand * W) / (72 / 25.4) * 10) / 10).replace('.', ',')} mm`],
    ['Randlinie', p.randlinie ? 'ja' : 'nein'],
  ];
}

/* ---------- Fenster ---------- */

let dlg = null;
let ctx = null; // { get, onSave }
let file = null;

const el = (id) => dlg.querySelector('#' + id);

function build() {
  dlg = document.createElement('dialog');
  dlg.className = 'style-dialog';
  dlg.innerHTML = `
    <div class="style-head">
      <h3>Eigenes Blatt</h3>
      <button type="button" class="fs-close" aria-label="Schließen">×</button>
    </div>
    <div class="fs-card">
      <div class="fs-title"><b>Papier aus deiner App</b><span class="ea-badge">Early Access</span></div>
      <p class="muted small">Schick eine leere Seite aus Notability oder GoodNotes, egal ob liniert, kariert oder mit Punkten. Eine KI vermisst Linienabstand, Ränder und Farben, und Spickr schreibt danach auf genau dieses Papier. Die Funktion ist neu und kann noch danebenliegen.</p>
      <div class="pp-preview"><canvas id="pp-canvas" width="150" height="194"></canvas><dl class="fs-values" id="pp-values"></dl></div>
      <p class="muted small" id="pp-empty">Noch kein eigenes Blatt.</p>
      <button type="button" class="linkish fs-del" id="pp-delete">Blatt löschen</button>
    </div>
    <ol class="fs-steps">
      <li>
        <b>Leere Seite als PDF oder Foto</b>
        <span class="muted small">In Notability oder GoodNotes eine leere Seite als PDF exportieren. Eine PDF ist genauer als ein Foto.</span>
        <div class="row tight">
          <label class="button small-btn">PDF oder Bild wählen<input type="file" accept="application/pdf,.pdf,image/*" id="pp-file" hidden></label>
          <label class="button small-btn">Foto aufnehmen<input type="file" accept="image/*" capture="environment" id="pp-cam" hidden></label>
          <span class="muted small" id="pp-name"></span>
        </div>
      </li>
      <li>
        <b>An eine KI schicken</b>
        <span class="muted small">ChatGPT, Claude oder Gemini. Mit Datei öffnet „An KI-App senden“ das Teilen-Menü.</span>
        <div class="row tight">
          <button type="button" class="primary" id="pp-send" hidden>An KI-App senden</button>
          <button type="button" id="pp-copy">Prompt kopieren</button>
        </div>
      </li>
      <li>
        <b>Antwort einfügen</b>
        <textarea id="pp-answer" rows="4" placeholder="Die ganze Antwort der KI hier einfügen"></textarea>
        <div class="row tight">
          <button type="button" class="paste-btn" id="pp-paste">Einfügen</button>
        </div>
      </li>
      <li>
        <b>Übernehmen</b>
        <span class="muted small">Spickr liest die Maße aus der Antwort und wählt unter „Blatt“ dein eigenes Papier.</span>
        <p class="fs-status small" id="pp-status" role="status"></p>
        <button type="button" class="primary fs-done" id="pp-apply">Übernehmen und schließen</button>
      </li>
    </ol>`;
  document.body.append(dlg);

  const status = (t, err) => { el('pp-status').textContent = t; el('pp-status').classList.toggle('err', !!err); };
  dlg.querySelector('.fs-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const pick = (inp) => inp.addEventListener('change', () => {
    file = inp.files[0] || null;
    inp.value = '';
    el('pp-name').textContent = file ? (file.type === 'application/pdf' ? 'PDF ausgewählt' : 'Bild ausgewählt') : '';
    el('pp-send').hidden = !file;
  });
  pick(el('pp-file'));
  pick(el('pp-cam'));

  el('pp-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(PAPER_PROMPT);
      status('Prompt kopiert. Füg ihn in einen neuen KI-Chat ein und häng die leere Seite an.');
    } catch {
      status('Kopieren hat nicht geklappt. Erlaube den Zugriff auf die Zwischenablage oder versuch es noch mal.', true);
    }
  });

  el('pp-send').addEventListener('click', async () => {
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const files = [new File([file], pdf ? 'papier.pdf' : 'papier.jpg', { type: pdf ? 'application/pdf' : (file.type || 'image/jpeg') })];
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ text: PAPER_PROMPT, files }); status('Geschickt. Kopier danach die Antwort der KI hierher.'); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(PAPER_PROMPT); } catch { /* egal */ }
    status('Dieser Browser kann keine Dateien an Apps schicken. Der Prompt ist kopiert, häng die Seite im KI-Chat selbst an.');
  });

  el('pp-paste').addEventListener('click', async () => {
    try {
      el('pp-answer').value = await navigator.clipboard.readText();
      syncDone();
      status('Eingefügt. Jetzt unten auf „Übernehmen und schließen“ tippen.');
    } catch {
      status('Kein Zugriff auf die Zwischenablage. Füge den Text mit langem Tippen ins Feld ein.', true);
    }
  });

  // Schritt 4: Antwort übernehmen und das Fenster schließen. Ohne neue Antwort schließt der Knopf nur.
  el('pp-apply').addEventListener('click', () => {
    const raw = el('pp-answer').value.trim();
    if (!raw) {
      if (ctx.get()) { dlg.close(); return; }
      status('Füg zuerst in Schritt 3 die Antwort der KI ein.', true);
      el('pp-answer').focus();
      return;
    }
    try {
      const p = parsePaper(raw);
      el('pp-answer').value = '';
      ctx.onSave(p);
      dlg.close();
    } catch (err) {
      status(err.message || String(err), true);
    }
  });
  el('pp-answer').addEventListener('input', () => syncDone());

  el('pp-delete').addEventListener('click', () => {
    if (!ctx.get()) return;
    if (!confirm('Dein eigenes Blatt löschen?')) return;
    ctx.onSave(null);
    fill();
    status('Gelöscht. Spickr nutzt wieder das Standardpapier.');
  });
}

function drawPreview(p) {
  const c = el('pp-canvas');
  const { w, h } = paperSize(p);
  c.height = Math.round(c.width * (h / w));
  const g = c.getContext('2d');
  const k = c.width / w;
  g.fillStyle = p.papierfarbe;
  g.fillRect(0, 0, c.width, c.height);
  for (const l of customPaperLines(p, w, h)) {
    const st = l[4];
    g.strokeStyle = st?.c || p.linienfarbe;
    g.lineWidth = st?.dot ? 1.6 : 0.7;
    g.lineCap = st?.dot ? 'round' : 'butt';
    g.beginPath();
    g.moveTo(l[0] * k, l[1] * k);
    g.lineTo(l[2] * k + (st?.dot ? 0.3 : 0), l[3] * k);
    g.stroke();
  }
}

function fill() {
  const p = ctx.get();
  el('pp-empty').hidden = !!p;
  dlg.querySelector('.pp-preview').hidden = !p;
  el('pp-delete').hidden = !p;
  syncDone();
  if (!p) return;
  drawPreview(p);
  const dl = el('pp-values');
  dl.innerHTML = '';
  if (p.beschreibung) {
    const d = document.createElement('p');
    d.className = 'fs-desc small';
    d.textContent = `„${p.beschreibung}“`;
    dl.append(d);
  }
  for (const [k, v] of paperSummary(p)) {
    const d = document.createElement('div');
    d.innerHTML = '<dt></dt><dd></dd>';
    d.querySelector('dt').textContent = k;
    d.querySelector('dd').textContent = v;
    dl.append(d);
  }
}

function syncDone() {
  el('pp-apply').textContent = !el('pp-answer').value.trim() && ctx.get() ? 'Fertig' : 'Übernehmen und schließen';
}

// get: () => gespeichertes Blatt oder null. onSave(blatt oder null).
export function openPaperStyle(get, onSave) {
  if (!dlg) build();
  ctx = { get, onSave };
  file = null;
  el('pp-name').textContent = '';
  el('pp-send').hidden = true;
  el('pp-status').textContent = '';
  fill();
  dlg.showModal();
}
