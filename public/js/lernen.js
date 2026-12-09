// Probeklausuren und Karteikarten. Wie beim Tafelbild: Prompt kopieren, die KI antwortet mit JSON,
// die Seite liest das JSON ein. Alles bleibt im Browser (localStorage) und lässt sich als Datei sichern.
// Die Schrift ist hier eine normale Bildschirmschrift, nicht die eigene Handschrift.

const $ = (id) => document.getElementById(id);
const EXAMS_KEY = 'sp.exams.v1';
const DECKS_KEY = 'sp.decks.v1';
const PREFS_KEY = 'sp.lernen.v1';

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch {
    alert('Der Browser-Speicher ist voll. Lade ältere Klausuren oder Stapel herunter und lösche sie hier.');
    return false;
  }
}
const prefs = load(PREFS_KEY, { fach: '', klasse: '9', dauer: '45', level: 'mittel', thema: '', cFach: '', cThema: '', anzahl: '20', examJson: '', cardsJson: '' });
const savePrefs = () => save(PREFS_KEY, prefs);

/* ---------- Hilfen ---------- */

// Holt das JSON aus der Antwort der KI, auch mit Begleittext oder ```json-Block.
export function extractJson(raw) {
  let t = String(raw || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('In der Antwort steht kein JSON-Objekt.');
  t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch (e) {
    const fixed = t.replace(/,\s*([}\]])/g, '$1').replace(/[“”„]/g, '"');
    try { return JSON.parse(fixed); } catch { throw new Error('Das JSON ist fehlerhaft (' + e.message + ').'); }
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEX = {
  cdot: '·', times: '×', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', pm: '±',
  pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', lambda: 'λ', mu: 'μ', omega: 'ω', Omega: 'Ω', sigma: 'σ', phi: 'φ', varphi: 'φ', rho: 'ρ', theta: 'θ',
  infty: '∞', to: '→', rightarrow: '→', Rightarrow: '⇒', leftrightarrow: '↔', Leftrightarrow: '⇔', degree: '°', circ: '°', in: '∈', notin: '∉',
  mathbb: '', left: '', right: '', quad: ' ', qquad: '  ', ',': ' ',
};

// Text der KI als HTML: escaped, mit Brüchen, Wurzeln, Hoch- und Tiefstellung und **fett**.
export function fmt(s) {
  let h = esc(s).replace(/\$/g, '');
  for (let i = 0; i < 4; i++) {
    h = h.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '<span class="frac"><span>$1</span><span>$2</span></span>')
      .replace(/\\sqrt\{([^{}]*)\}/g, '√<span class="ov">$1</span>');
  }
  h = h.replace(/\\(text|mathrm)\{([^{}]*)\}/g, '$2')
    .replace(/\\([A-Za-z]+|,)/g, (m, w) => (w in TEX ? TEX[w] : m))
    .replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>').replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>')
    .replace(/\^(-?[\w.]+)/g, '<sup>$1</sup>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/\n/g, '<br>');
  return h;
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function deliver(blob, name) {
  const isTablet = navigator.maxTouchPoints > 1 && /Mac|iPad|iPhone/.test(navigator.userAgent);
  if (isTablet && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
  }
  download(blob, name);
}
const fileName = (s) => (String(s || 'Spickr').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Spickr');

async function copyPrompt(text, pre, status, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = okMsg;
  } catch {
    pre.closest('details').open = true;
    const r = document.createRange();
    r.selectNodeContents(pre);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    status.textContent = 'Kopieren ging nicht automatisch. Der Prompt ist markiert, kopiere ihn von Hand.';
  }
}
function wireInput(prefix, status) {
  $(prefix + '-paste').addEventListener('click', async () => {
    try { $(prefix + '-json').value = await navigator.clipboard.readText(); status.textContent = ''; } catch {
      status.textContent = 'Kein Zugriff auf die Zwischenablage. Füge den Text mit langem Tippen ins Feld ein.';
    }
  });
  $(prefix + '-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) $(prefix + '-json').value = await file.text();
  });
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }); } catch { return ''; } };

/* ---------- Material: Fotos, Scans und Text für die KI ---------- */

// Fotos verkleinern (lange Seite höchstens 2000 px), damit sie schnell an die KI-App gehen. PDFs bleiben unverändert.
async function shrinkImage(file) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1.5e6 && /jpe?g/.test(file.type)) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'bild.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file; // Format, das der Browser nicht lesen kann: so schicken, wie es ist
  }
}

// groups: [{ key, label, short, hint, images: true, text: 'Platzhalter' }]
class Material {
  constructor(box, tool, groups, onChange) {
    this.box = box; this.tool = tool; this.groups = groups; this.onChange = onChange;
    this.files = {};
    for (const g of groups) this.files[g.key] = [];
    this.render();
  }

  textKey(g) { return `mat_${this.tool}_${g.key}`; }
  text(key) { const g = this.groups.find((x) => x.key === key); return g ? String(prefs[this.textKey(g)] || '').trim() : ''; }
  count() { return Object.values(this.files).reduce((n, l) => n + l.length, 0); }
  visibleGroups() { return this.groups.filter((g) => !g.when || g.when()); }

  render() {
    this.box.innerHTML = '';
    for (const g of this.visibleGroups()) {
      const el = document.createElement('div');
      el.className = 'mat-group';
      el.innerHTML = `<div class="mat-title"><b></b><span class="muted small"></span></div>`;
      el.querySelector('b').textContent = g.label;
      el.querySelector('.muted').textContent = g.hint || '';
      if (g.images !== false) {
        const thumbs = document.createElement('div');
        thumbs.className = 'mat-thumbs';
        this.files[g.key].forEach((f, i) => {
          const t = document.createElement('figure');
          t.className = 'mat-thumb';
          if (f.type.startsWith('image/')) {
            const im = document.createElement('img');
            im.src = f.url ||= URL.createObjectURL(f);
            im.alt = '';
            t.append(im);
          } else t.innerHTML = '<span class="mat-pdf">PDF</span>';
          const x = document.createElement('button');
          x.type = 'button'; x.className = 'mat-x'; x.title = 'Entfernen'; x.textContent = '×';
          x.addEventListener('click', () => {
            if (f.url) URL.revokeObjectURL(f.url);
            this.files[g.key].splice(i, 1);
            this.render(); this.onChange();
          });
          t.append(x);
          thumbs.append(t);
        });
        el.append(thumbs);
        const row = document.createElement('div');
        row.className = 'row tight';
        row.innerHTML = `<label class="button small-btn">Foto aufnehmen<input type="file" accept="image/*" capture="environment" hidden></label>
          <label class="button small-btn">Bilder oder Scan (PDF)<input type="file" accept="image/*,application/pdf,.pdf" multiple hidden></label>`;
        row.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', async () => {
          const list = [...inp.files];
          inp.value = '';
          for (const f of list) this.files[g.key].push(await shrinkImage(f));
          this.render(); this.onChange();
        }));
        el.append(row);
      }
      if (g.text) {
        const ta = document.createElement('textarea');
        ta.rows = 2;
        ta.placeholder = g.text;
        ta.value = prefs[this.textKey(g)] || '';
        ta.addEventListener('input', () => { prefs[this.textKey(g)] = ta.value; savePrefs(); this.onChange(); });
        el.append(ta);
      }
      this.box.append(el);
    }
  }

  // Anhänge in fester Reihenfolge, mit Nummer im Dateinamen, damit die KI sie zuordnen kann.
  attachments() {
    const out = [];
    for (const g of this.visibleGroups()) {
      for (const f of this.files[g.key]) {
        const n = out.length + 1;
        const ext = f.type === 'application/pdf' ? 'pdf' : f.type === 'image/png' ? 'png' : 'jpg';
        out.push(new File([f], `${String(n).padStart(2, '0')}-${g.short}.${ext}`, { type: f.type || 'application/octet-stream' }));
      }
    }
    return out;
  }

  // Zeilen für den Prompt: welcher Anhang was ist.
  describe() {
    const lines = [];
    let n = 0;
    for (const g of this.visibleGroups()) {
      const k = this.files[g.key].length;
      if (!k) continue;
      const a = n + 1, b = n + k;
      n = b;
      lines.push(`- ${a === b ? `Anhang ${a}` : `Anhang ${a} bis ${b}`}: ${g.label}`);
    }
    return lines;
  }
}

// Knöpfe „An KI-App senden“ und „Anhänge speichern“.
function wireSend(prefix, mat, promptFn, status) {
  const update = () => {
    const n = mat.count();
    $(prefix + '-send').hidden = !n;
    $(prefix + '-save').hidden = !n;
    $(prefix + '-copy').classList.toggle('primary', !n);
    $(prefix + '-send-hint').textContent = n
      ? `${plural(n, 'Anhang', 'Anhänge')} dabei. „An KI-App senden“ öffnet das Teilen-Menü: Wähl dort ChatGPT, Claude oder Gemini. Kommt der Text dort nicht mit, tippe danach auf „Prompt kopieren“ und füg ihn ein. Am Computer: Prompt kopieren und die Anhänge in den Chat ziehen.`
      : 'Ohne Anhänge: Prompt kopieren und in einen KI-Chat einfügen. Fotos kannst du dort auch selbst anhängen.';
  };
  update();
  $(prefix + '-send').addEventListener('click', async () => {
    const files = mat.attachments();
    const text = promptFn();
    if (navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({ text, files });
        status.textContent = 'Geschickt. Kopier danach die Antwort der KI hierher.';
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    try { await navigator.clipboard.writeText(text); } catch { /* egal */ }
    status.textContent = 'Dieser Browser kann keine Dateien an Apps schicken. Der Prompt ist kopiert. Tippe auf „Anhänge speichern“ und häng die Dateien im KI-Chat selbst an.';
  });
  $(prefix + '-save').addEventListener('click', async () => {
    const files = mat.attachments();
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    files.forEach((f, i) => setTimeout(() => download(f, f.name), i * 300));
  });
  return update;
}

/* ---------- Prompts ---------- */

const EXAM_SCHEMA = `{
  "typ": "probeklausur",
  "version": 1,
  "titel": "Lineare Funktionen",
  "fach": "Mathe",
  "klasse": "8",
  "dauer": 45,
  "hinweise": "Taschenrechner erlaubt. Rechenwege angeben.",
  "aufgaben": [
    {
      "nr": "1",
      "art": "auswahl",
      "text": "Welche Steigung hat f(x) = -2x + 5?",
      "optionen": ["5", "-2", "2", "-5"],
      "richtig": 1,
      "punkte": 1,
      "loesung": "Die Steigung ist der Faktor vor x: m = -2."
    },
    {
      "nr": "2",
      "text": "Gegeben ist f(x) = \\\\frac{1}{2}x - 3.",
      "teile": [
        {
          "nr": "a)",
          "art": "offen",
          "text": "Berechne die Nullstelle.",
          "punkte": 2,
          "loesung": "0 = \\\\frac{1}{2}x - 3  →  x = 6",
          "erwartung": ["Ansatz f(x) = 0 (1 P.)", "x = 6 (1 P.)"]
        }
      ]
    },
    {
      "nr": "3",
      "art": "wahrfalsch",
      "text": "Jede lineare Funktion hat genau eine Nullstelle.",
      "richtig": false,
      "punkte": 1,
      "loesung": "Falsch. f(x) = 3 hat keine Nullstelle."
    }
  ]
}`;

function examMaterial(o) {
  const m = o.mat;
  if (!m) return '';
  const files = m.describe();
  const plan = m.text('plan'), hinweis = m.text('hinweis');
  if (!files.length && !plan && !hinweis) return '';
  let t = '\nMATERIAL\n';
  if (files.length) t += `An diese Nachricht hänge ich ${m.count() === 1 ? 'eine Datei' : m.count() + ' Dateien'} an, nummeriert im Dateinamen:\n${files.join('\n')}\nLies jede Datei vollständig, auch Fotos, die schief oder unscharf sind.\n`;
  if (plan) t += `Lehrplan, Themen und Buchseiten, die drankommen:\n${plan}\n`;
  if (hinweis) t += `Das hat die Lehrkraft zur Klausur gesagt:\n${hinweis}\n`;
  if (m.files.alt?.length) {
    t += `
STIL DER LEHRKRAFT
Die alten Klassenarbeiten stammen von derselben Lehrkraft. Analysiere sie genau, bevor du schreibst, und übernimm ihren Stil:
- Aufbau: Kopf mit Hinweisen und Hilfsmitteln, Reihenfolge der Aufgabentypen, Anzahl der Aufgaben und Teilaufgaben.
- Formulierungen: dieselben Operatoren (nenne, beschreibe, erkläre, berechne, begründe, beurteile …), dieselbe Satzlänge, dieselbe Anrede.
- Punkte: ähnliche Gesamtpunktzahl und Verteilung, gleiche Gewichtung von Wissen, Anwenden und Transfer.
- Inhalte: typische Kontexte, Zahlenwerte und Fallen, die diese Lehrkraft gern nutzt. Materialien (Texte, Tabellen, Abbildungen) beschreibst du so, wie sie dort vorkommen.
Die neue Klausur soll so aussehen, als hätte dieselbe Lehrkraft sie zum neuen Thema gestellt. Kopier keine Aufgabe wörtlich. Steht im Lehrplan etwas, das in den alten Arbeiten fehlt, nimm es trotzdem auf.
`;
  }
  if (plan || m.files.plan?.length) t += 'Frag nur Inhalte ab, die im Lehrplan oder in der Themenliste stehen.\n';
  if (m.files.heft?.length) t += 'Nutze die Begriffe, Schreibweisen und Beispiele aus den Hefteinträgen und Buchseiten.\n';
  return t;
}

export function examPrompt(o) {
  const thema = (o.thema || '').trim();
  return `Du arbeitest für die App „Spickr“. Spickr zeigt Probeklausuren an, die Schülerinnen und Schüler am Handy oder iPad lösen. Danach vergleicht die App ihre Antworten mit deiner Musterlösung und berechnet eine Note. Deine Aufgabe: Du erstellst eine realistische Probeklausur und antwortest mit einer JSON-Datei.

DIE KLAUSUR
Fach: ${o.fach || '(frag nach)'}
Klasse: ${o.klasse}
Dauer: ${o.dauer} Minuten
Schwierigkeit: ${o.level}
Thema: ${thema || (o.mat && o.mat.count() ? '(aus dem Material ablesen)' : '(frag nach)')}
${examMaterial(o)}
ABLAUF
1. Hängen an dieser Nachricht Fotos von Hefteinträgen, Buchseiten, Arbeitsblättern oder alten Klausuren, richte dich genau nach ihnen: dieselben Inhalte, Schreibweisen und Aufgabentypen. Sonst nimm den üblichen Lehrplan dieser Klassenstufe in Deutschland.
2. Fehlen Fach oder Thema, frag einmal kurz nach und warte.
3. Antworte mit einem Satz zur Klausur und danach mit genau einem Codeblock \`\`\`json … \`\`\`. Kannst du Dateien erzeugen, erzeuge zusätzlich die Datei „probeklausur.json“ mit demselben Inhalt.

SO SIEHT EINE GUTE PROBEKLAUSUR AUS
- Umfang passend zur Dauer: Eine gute Schülerin schafft alles in der Zeit. Als Richtwert etwa 1 Punkt pro Minute.
- Wie eine echte Klausur aufgebaut: zuerst Wissen wiedergeben, dann anwenden, zum Schluss begründen, beurteilen oder übertragen. Die Schwierigkeit steigt.
- Schwierigkeit „leicht“: vor allem Grundaufgaben. „mittel“: wie eine normale Klassenarbeit. „schwer“: mehr Transfer und knifflige Fälle.
- Aufgabenarten mischen. Die meisten sind "offen". Für kurze Wissensfragen nimmst du "auswahl" (eine richtige Antwort), "mehrfach" (mehrere richtige) oder "wahrfalsch". In Deutsch, Geschichte, Politik und ähnlichen Fächern sind fast alle Aufgaben offen.
- Teilaufgaben a), b), c) stehen in "teile". Die Oberaufgabe hat dann nur "nr" und "text" (die gemeinsame Angabe) und keine eigenen Punkte.
- Jede Aufgabe bekommt eine vollständige Musterlösung in "loesung", bei Rechnungen mit Rechenweg. Offene Aufgaben bekommen zusätzlich einen Erwartungshorizont in "erwartung": eine Liste, wofür es wie viele Punkte gibt. Diese Punkte ergeben zusammen "punkte".
- Prüf jede Lösung, bevor du sie hinschreibst. Eine falsche Musterlösung ist schlimmer als keine.
- Schreib Formeln möglichst mit Unicode: x², x³, √, π, ·, ≤, ≥, ≈, →, Indizes wie x₁. Brüche als \\\\frac{Zähler}{Nenner}. Kein anderes LaTeX, keine $-Zeichen.
- Kein Bild nötig: Beschreib Graphen oder Abbildungen in Worten oder gib Wertetabellen an.

FORMAT
Genau so (Beispiel, Inhalt ersetzen):
${EXAM_SCHEMA}

Regeln für das JSON:
- "art" ist "offen", "auswahl", "mehrfach" oder "wahrfalsch". Fehlt "art", gilt "offen".
- "optionen" nur bei "auswahl" und "mehrfach".
- "richtig": bei "auswahl" die Nummer der richtigen Option (ab 0 gezählt), bei "mehrfach" eine Liste solcher Nummern, bei "wahrfalsch" true oder false.
- Nur gültiges JSON: doppelte Anführungszeichen, keine Kommentare, kein Komma nach dem letzten Eintrag, jeder Backslash doppelt (\\\\frac).`;
}

const CARDS_SCHEMA = `{
  "typ": "karteikarten",
  "version": 1,
  "titel": "Zellorganellen",
  "fach": "Biologie",
  "karten": [
    { "vorne": "Welche Aufgabe haben die Mitochondrien?", "hinten": "Zellatmung: Sie gewinnen Energie (ATP) aus Glucose." },
    { "vorne": "Was ist das Ribosom?", "hinten": "Der Ort der Proteinbiosynthese." }
  ]
}`;

function vocabPrompt(o) {
  const thema = (o.thema || '').trim();
  const files = o.mat ? o.mat.describe() : [];
  const dir = o.dir === 'deutsch'
    ? 'Vorne steht die deutsche Bedeutung, hinten das Wort in der Fremdsprache.'
    : 'Vorne steht das Wort in der Fremdsprache, hinten die deutsche Bedeutung.';
  return `Du arbeitest für die App „Spickr“. Spickr zeigt Karteikarten zum Lernen an: vorne eine Frage, hinten die Antwort. Deine Aufgabe: Du machst aus Vokabelseiten einen Stapel Karteikarten und antwortest mit einer JSON-Datei.

DIE VOKABELN
${files.length ? `An diese Nachricht hänge ich ${o.mat.count() === 1 ? 'eine Datei' : o.mat.count() + ' Dateien'} an:\n${files.join('\n')}` : 'Ich schicke dir gleich Fotos oder Scans von Vokabelseiten aus dem Buch oder Heft.'}
${thema ? `Welche Vokabeln: ${thema}` : 'Nimm alle Vokabeln auf den Seiten.'}

ABLAUF
1. Hängen an dieser Nachricht keine Bilder, antworte nur: „Schick mir die Vokabelseiten.“
2. Lies jede Seite vollständig, auch schiefe oder unscharfe Fotos. Mach aus jeder Vokabel genau eine Karte, in der Reihenfolge der Seiten. Lass keine aus und erfinde keine dazu.
3. Antworte mit einem Satz (Sprache, Anzahl der Vokabeln) und danach mit genau einem Codeblock \`\`\`json … \`\`\`. Kannst du Dateien erzeugen, erzeuge zusätzlich die Datei „karteikarten.json“ mit demselben Inhalt. Sind es mehr als 150 Vokabeln, frag zuerst, ob du sie in mehreren Teilen schicken sollst.

SO SIEHT EINE VOKABELKARTE AUS
- ${dir}
- Substantive mit Artikel oder Geschlecht (z. B. „la maison“, „der Tisch“), Verben im Infinitiv. Steht im Buch eine unregelmäßige Form oder eine Besonderheit, schreib sie mit dazu (z. B. „go, went, gone“).
- Mehrere Bedeutungen trennst du mit Komma. Steht auf der Seite ein Beispielsatz oder eine Wendung, schreib sie in eine neue Zeile (\\n) unter die Bedeutung.
- Übernimm die Schreibweise aus dem Buch genau, mit allen Akzenten und Sonderzeichen.
- "titel" ist die Lektion oder Seite (z. B. „Unit 3 · S. 210 bis 212“), "fach" die Sprache.

FORMAT
Genau so (Beispiel, Inhalt ersetzen):
{
  "typ": "karteikarten",
  "version": 1,
  "titel": "Unité 2 · S. 184",
  "fach": "Französisch",
  "karten": [
    { "vorne": "la maison", "hinten": "das Haus\\nJ’habite dans une petite maison." },
    { "vorne": "aller", "hinten": "gehen (unregelmäßig: je vais, tu vas, il va)" }
  ]
}

Nur gültiges JSON: doppelte Anführungszeichen, keine Kommentare, kein Komma nach dem letzten Eintrag.`;
}

export function cardsPrompt(o) {
  if (o.mode === 'vokabeln') return vocabPrompt(o);
  const thema = (o.thema || '').trim();
  const files = o.mat ? o.mat.describe() : [];
  return `Du arbeitest für die App „Spickr“. Spickr zeigt Karteikarten zum Lernen an: vorne eine Frage, hinten die Antwort. Deine Aufgabe: Du erstellst einen Stapel Karteikarten und antwortest mit einer JSON-Datei.

DER STAPEL
Fach: ${o.fach || '(aus dem Material ablesen oder nachfragen)'}
Thema: ${thema || '(aus dem Material ablesen oder nachfragen)'}
Anzahl: etwa ${o.anzahl} Karten
${files.length ? `\nMATERIAL\nAn diese Nachricht hänge ich ${o.mat.count() === 1 ? 'eine Datei' : o.mat.count() + ' Dateien'} an:\n${files.join('\n')}\n` : ''}
ABLAUF
1. Hängen an dieser Nachricht Fotos von Hefteinträgen, Buchseiten oder Arbeitsblättern, mach die Karten genau daraus: dieselben Begriffe, Definitionen und Beispiele. Sonst nimm den üblichen Schulstoff zum Thema.
2. Fehlt sowohl ein Thema als auch Material, frag einmal kurz nach und warte.
3. Antworte mit einem Satz zum Stapel und danach mit genau einem Codeblock \`\`\`json … \`\`\`. Kannst du Dateien erzeugen, erzeuge zusätzlich die Datei „karteikarten.json“ mit demselben Inhalt.

SO SIEHT EINE GUTE KARTE AUS
- Eine Sache pro Karte. Lieber zwei kleine Karten als eine große.
- Vorne eine klare Frage oder ein Begriff. Hinten die Antwort in höchstens zwei bis drei kurzen Sätzen oder Stichpunkten.
- Mischung aus Begriffen, Zusammenhängen („Warum …?“, „Was passiert, wenn …?“) und Beispielen.
- Bei Vokabeln steht vorne das Wort in der Fremdsprache, hinten die deutsche Bedeutung, bei Bedarf mit Beispielsatz.
- Formeln mit Unicode: x², √, π, ·, →. Brüche als \\\\frac{a}{b}. Kein anderes LaTeX, keine $-Zeichen.
- Zeilenumbrüche in einer Antwort schreibst du als \\n.
- Prüf jede Antwort auf Richtigkeit.

FORMAT
Genau so (Beispiel, Inhalt ersetzen):
${CARDS_SCHEMA}

Nur gültiges JSON: doppelte Anführungszeichen, keine Kommentare, kein Komma nach dem letzten Eintrag.`;
}

/* ---------- Beispiele ---------- */

const EXAM_EXAMPLE = {
  typ: 'probeklausur', version: 1, titel: 'Lineare Funktionen', fach: 'Mathe', klasse: '8', dauer: 20,
  hinweise: 'Taschenrechner erlaubt. Rechenwege angeben.',
  aufgaben: [
    { nr: '1', art: 'auswahl', text: 'Welche Steigung hat f(x) = -2x + 5?', optionen: ['5', '-2', '2', '-5'], richtig: 1, punkte: 1, loesung: 'Die Steigung ist der Faktor vor x: m = -2.' },
    { nr: '2', art: 'mehrfach', text: 'Welche Punkte liegen auf dem Graphen von g(x) = 3x - 1?', optionen: ['(0 | -1)', '(1 | 2)', '(2 | 6)', '(-1 | -4)'], richtig: [0, 1, 3], punkte: 2, loesung: 'g(0) = -1, g(1) = 2, g(-1) = -4. Aber g(2) = 5, nicht 6.' },
    { nr: '3', art: 'wahrfalsch', text: 'Jede lineare Funktion hat genau eine Nullstelle.', richtig: false, punkte: 1, loesung: 'Falsch. f(x) = 3 ist eine Parallele zur x-Achse und hat keine Nullstelle.' },
    {
      nr: '4', text: 'Gegeben ist f(x) = \\frac{1}{2}x - 3.',
      teile: [
        { nr: 'a)', art: 'offen', text: 'Berechne die Nullstelle von f.', punkte: 2, loesung: '0 = \\frac{1}{2}x - 3  →  3 = \\frac{1}{2}x  →  x = 6', erwartung: ['Ansatz f(x) = 0 (1 P.)', 'x = 6 (1 P.)'] },
        { nr: 'b)', art: 'offen', text: 'Bestimme den Schnittpunkt mit der y-Achse.', punkte: 1, loesung: 'f(0) = -3, also S_{y}(0 | -3).', erwartung: ['S_{y}(0 | -3) (1 P.)'] },
        { nr: 'c)', art: 'offen', text: 'Eine Gerade h ist parallel zu f und geht durch P(2 | 4). Gib die Funktionsgleichung von h an und begründe.', punkte: 3, loesung: 'Parallel heißt gleiche Steigung: m = \\frac{1}{2}. 4 = \\frac{1}{2} · 2 + b  →  b = 3. Also h(x) = \\frac{1}{2}x + 3.', erwartung: ['gleiche Steigung erkannt (1 P.)', 'Punktprobe mit P (1 P.)', 'h(x) = \\frac{1}{2}x + 3 (1 P.)'] },
      ],
    },
  ],
};

const CARDS_EXAMPLE = {
  typ: 'karteikarten', version: 1, titel: 'Zellorganellen', fach: 'Biologie',
  karten: [
    { vorne: 'Welche Aufgabe haben die Mitochondrien?', hinten: 'Zellatmung: Sie gewinnen Energie (ATP) aus Glucose und Sauerstoff.' },
    { vorne: 'Was passiert in den Chloroplasten?', hinten: 'Fotosynthese: Aus CO₂ und H₂O entstehen mit Lichtenergie Glucose und O₂.' },
    { vorne: 'Wozu dient der Zellkern?', hinten: 'Er enthält die Erbinformation (DNA) und steuert die Zelle.' },
    { vorne: 'Was ist die Aufgabe der Ribosomen?', hinten: 'Sie bauen Proteine zusammen (Proteinbiosynthese).' },
    { vorne: 'Welche Organellen haben nur Pflanzenzellen?', hinten: 'Chloroplasten, Zellwand und eine große Vakuole.' },
    { vorne: 'Was ist die Zellmembran?', hinten: 'Eine dünne Hülle, die steuert, welche Stoffe in die Zelle hinein- und hinausgehen.' },
  ],
};

/* ---------- Probeklausuren ---------- */

let exams = load(EXAMS_KEY, []);
const saveExams = () => save(EXAMS_KEY, exams);

const ART = new Set(['offen', 'auswahl', 'mehrfach', 'wahrfalsch']);
const pts = (v) => Math.max(0, Number(String(v ?? '').replace(',', '.')) || 0);

function normTask(t, i, prefix) {
  if (typeof t === 'string') t = { text: t };
  const nr = String(t.nr ?? t.nummer ?? (prefix ? String.fromCharCode(97 + i) + ')' : i + 1));
  const key = prefix ? prefix + '.' + i : String(i);
  const teile = (t.teile || t.teilaufgaben || []).map((x, j) => normTask(x, j, key));
  let art = String(t.art || t.typ || '').toLowerCase().replace(/[^a-z]/g, '');
  if (art === 'multiplechoice' || art === 'mc') art = Array.isArray(t.richtig) ? 'mehrfach' : 'auswahl';
  if (!ART.has(art)) art = t.optionen ? (Array.isArray(t.richtig) ? 'mehrfach' : 'auswahl') : 'offen';
  let richtig = t.richtig ?? t.loesungsindex;
  const optionen = Array.isArray(t.optionen || t.antworten) ? (t.optionen || t.antworten).map(String) : [];
  if (art === 'auswahl' && typeof richtig === 'string') { const k = optionen.indexOf(richtig); richtig = k >= 0 ? k : Number(richtig); }
  if (art === 'mehrfach') richtig = [].concat(richtig ?? []).map((r) => (typeof r === 'string' && optionen.includes(r) ? optionen.indexOf(r) : Number(r)));
  if (art === 'wahrfalsch' && typeof richtig === 'string') richtig = /^(w|wahr|true|richtig|ja)/i.test(richtig);
  const punkte = teile.length ? teile.reduce((s, x) => s + x.punkte, 0) : pts(t.punkte ?? t.be ?? 1);
  return {
    key, nr, text: String(t.text ?? t.frage ?? t.aufgabe ?? ''), titel: t.titel ? String(t.titel) : '', art, optionen, richtig, punkte,
    loesung: String(t.loesung ?? t.musterloesung ?? ''), erwartung: [].concat(t.erwartung ?? t.erwartungshorizont ?? []).map(String), teile,
  };
}

function normExam(d) {
  if (!d || typeof d !== 'object') throw new Error('Unbekanntes Format.');
  const list = d.aufgaben || d.tasks || d.fragen;
  if (!Array.isArray(list) || !list.length) throw new Error('Die Klausur enthält keine Aufgaben ("aufgaben" fehlt).');
  const aufgaben = list.map((t, i) => normTask(t, i, ''));
  return {
    id: uid(), titel: String(d.titel || 'Probeklausur'), fach: String(d.fach || ''), klasse: String(d.klasse ?? ''),
    dauer: Math.max(5, Math.round(Number(d.dauer) || 45)), hinweise: String(d.hinweise || ''), aufgaben,
    created: new Date().toISOString(), state: { answers: {}, self: {}, submitted: false }, result: null,
  };
}

// Alle Aufgaben, die selbst bewertet werden (Blätter des Baums).
const leaves = (tasks) => tasks.flatMap((t) => (t.teile.length ? leaves(t.teile) : [t]));
const totalPoints = (ex) => leaves(ex.aufgaben).reduce((s, t) => s + t.punkte, 0);

function autoScore(t, ans) {
  if (t.art === 'auswahl') return ans === undefined ? 0 : (Number(ans) === Number(t.richtig) ? t.punkte : 0);
  if (t.art === 'wahrfalsch') return ans === undefined ? 0 : ((ans === 'w') === !!t.richtig ? t.punkte : 0);
  if (t.art === 'mehrfach') {
    const sel = new Set(ans || []);
    const right = new Set(t.richtig);
    if (!right.size) return 0;
    let hit = 0, wrong = 0;
    sel.forEach((s) => (right.has(s) ? hit++ : wrong++));
    return Math.round(Math.max(0, (hit - wrong) / right.size) * t.punkte * 2) / 2;
  }
  return null;
}

// Notenschlüssel, wie ihn viele Schulen nutzen.
function grade(pct) {
  const steps = [[92, '1'], [81, '2'], [67, '3'], [50, '4'], [30, '5']];
  for (const [min, n] of steps) if (pct >= min) return n;
  return '6';
}

let currentExam = null;
let timer = { left: 0, run: false, id: 0 };

function renderExamList() {
  const box = $('exam-list');
  box.innerHTML = '';
  if (!exams.length) {
    box.innerHTML = '<p class="muted empty">Noch keine Probeklausur. Kopier oben den Prompt oder lade das Beispiel.</p>';
    return;
  }
  for (const ex of exams) {
    const el = document.createElement('div');
    el.className = 'item-card';
    const res = ex.result ? `<span class="tag tag-green">Note ${esc(ex.result.note)} · ${ex.result.pct} %</span>` : '<span class="tag">Offen</span>';
    el.innerHTML = `
      <div class="item-top"><span class="item-sub">${esc([ex.fach, ex.klasse && 'Klasse ' + ex.klasse].filter(Boolean).join(' · ') || 'Probeklausur')}</span>${res}</div>
      <h3>${esc(ex.titel)}</h3>
      <p class="muted small">${plural(leaves(ex.aufgaben).length, 'Aufgabe', 'Aufgaben')} · ${totalPoints(ex)} Punkte · ${ex.dauer} Min. · ${fmtDate(ex.created)}</p>
      <div class="row tight">
        <button class="primary small-btn" data-a="open">${ex.state.submitted ? 'Ansehen' : 'Lösen'}</button>
        <button class="small-btn" data-a="dl">Herunterladen</button>
        <button class="small-btn danger" data-a="del">Löschen</button>
      </div>`;
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => examAction(ex, b.dataset.a)));
    box.appendChild(el);
  }
}

function examFile(ex) {
  const strip = (t) => ({ nr: t.nr, titel: t.titel || undefined, art: t.teile.length ? undefined : t.art, text: t.text, optionen: t.optionen.length ? t.optionen : undefined, richtig: t.art === 'offen' || t.teile.length ? undefined : t.richtig, punkte: t.teile.length ? undefined : t.punkte, loesung: t.loesung || undefined, erwartung: t.erwartung.length ? t.erwartung : undefined, teile: t.teile.length ? t.teile.map(strip) : undefined });
  return { typ: 'probeklausur', version: 1, titel: ex.titel, fach: ex.fach, klasse: ex.klasse, dauer: ex.dauer, hinweise: ex.hinweise, aufgaben: ex.aufgaben.map(strip) };
}

function examAction(ex, a) {
  if (a === 'open') openExam(ex);
  if (a === 'dl') deliver(new Blob([JSON.stringify(examFile(ex), null, 2)], { type: 'application/json' }), `${fileName(ex.titel)}.probeklausur.json`);
  if (a === 'del') {
    if (!confirm(`„${ex.titel}“ löschen? Lade sie vorher herunter, wenn du sie behalten willst.`)) return;
    exams = exams.filter((x) => x !== ex);
    saveExams();
    renderExamList();
  }
}

function addExam(doc, status) {
  const ex = normExam(doc);
  exams.unshift(ex);
  if (!saveExams()) { exams.shift(); return null; }
  renderExamList();
  if (status) status.textContent = `„${ex.titel}“ gespeichert: ${plural(leaves(ex.aufgaben).length, 'Aufgabe', 'Aufgaben')}, ${totalPoints(ex)} Punkte.`;
  return ex;
}

function stopTimer() { clearInterval(timer.id); timer.run = false; $('exr-timer-btn').textContent = timer.left > 0 ? 'Zeit starten' : 'Zeit um'; }
function drawTimer() {
  const m = Math.floor(Math.max(0, timer.left) / 60), s = Math.max(0, timer.left) % 60;
  $('exr-timer').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  $('exr-timer').classList.toggle('low', timer.left <= 300);
  $('exr-timer').classList.toggle('over', timer.left <= 0);
}

function openExam(ex) {
  currentExam = ex;
  stopTimer();
  timer.left = ex.dauer * 60;
  drawTimer();
  $('exr-timer-btn').textContent = 'Zeit starten';
  $('exam-setup').hidden = true;
  $('exam-run').hidden = false;
  renderExam();
  scrollTo({ top: 0 });
}

function renderExam() {
  const ex = currentExam;
  const st = ex.state;
  const done = st.submitted;
  $('exr-meta').textContent = [ex.fach, ex.klasse && 'Klasse ' + ex.klasse, ex.dauer + ' Minuten', totalPoints(ex) + ' Punkte'].filter(Boolean).join(' · ');
  $('exr-title').textContent = ex.titel;
  $('exr-hint').textContent = ex.hinweise;
  $('exr-hint').hidden = !ex.hinweise;
  $('exr-submit').textContent = done ? 'Neu versuchen' : 'Abgeben';
  $('exr-timer-btn').hidden = done;
  $('exr-timer').hidden = done;
  const box = $('exr-tasks');
  box.innerHTML = '';
  for (const t of ex.aufgaben) box.appendChild(taskEl(t, done, false));
  renderScore();
}

function taskEl(t, done, sub) {
  const ex = currentExam, st = ex.state;
  const el = document.createElement('section');
  el.className = sub ? 'task sub' : 'task';
  const head = document.createElement('div');
  head.className = 'task-head';
  head.innerHTML = `<span class="task-nr">${esc(sub ? t.nr : 'Aufgabe ' + t.nr)}</span>${t.titel ? `<span class="task-title">${esc(t.titel)}</span>` : ''}<span class="task-pts">${t.punkte} P.</span>`;
  el.appendChild(head);
  if (t.text) {
    const p = document.createElement('div');
    p.className = 'task-text';
    p.innerHTML = fmt(t.text);
    el.appendChild(p);
  }
  if (t.teile.length) {
    for (const x of t.teile) el.appendChild(taskEl(x, done, true));
    return el;
  }
  const ans = st.answers[t.key];
  const set = (v) => { st.answers[t.key] = v; saveExams(); };

  if (t.art === 'offen') {
    const ta = document.createElement('textarea');
    ta.className = 'answer';
    ta.rows = 4;
    ta.placeholder = 'Deine Antwort';
    ta.value = ans || '';
    ta.disabled = done;
    ta.addEventListener('input', () => set(ta.value));
    el.appendChild(ta);
  } else {
    const opts = t.art === 'wahrfalsch' ? [['w', 'Wahr'], ['f', 'Falsch']] : t.optionen.map((o, i) => [i, o]);
    const list = document.createElement('div');
    list.className = 'options';
    const multi = t.art === 'mehrfach';
    for (const [val, label] of opts) {
      const lab = document.createElement('label');
      lab.className = 'option';
      const inp = document.createElement('input');
      inp.type = multi ? 'checkbox' : 'radio';
      inp.name = 'q' + t.key;
      inp.disabled = done;
      inp.checked = multi ? (ans || []).includes(val) : ans === val;
      inp.addEventListener('change', () => {
        if (multi) {
          const cur = new Set(st.answers[t.key] || []);
          if (inp.checked) cur.add(val); else cur.delete(val);
          set([...cur].sort());
        } else set(val);
      });
      const span = document.createElement('span');
      span.innerHTML = fmt(label);
      lab.append(inp, span);
      if (done) {
        const right = t.art === 'wahrfalsch' ? (val === 'w') === !!t.richtig : multi ? t.richtig.includes(val) : Number(val) === Number(t.richtig);
        if (right) lab.classList.add('right');
        else if (inp.checked) lab.classList.add('wrong');
      }
      list.appendChild(lab);
    }
    if (multi && !done) {
      const n = document.createElement('p');
      n.className = 'muted small';
      n.textContent = 'Mehrere Antworten können richtig sein.';
      el.appendChild(n);
    }
    el.appendChild(list);
  }

  if (done) {
    const sol = document.createElement('div');
    sol.className = 'solution';
    const auto = autoScore(t, ans);
    let html = '<p class="sol-label">Musterlösung</p>';
    html += t.loesung ? `<div>${fmt(t.loesung)}</div>` : '<div class="muted">Keine Musterlösung angegeben.</div>';
    if (t.erwartung.length) html += `<p class="sol-label">Dafür gibt es Punkte</p><ul>${t.erwartung.map((e) => `<li>${fmt(e)}</li>`).join('')}</ul>`;
    sol.innerHTML = html;
    const row = document.createElement('div');
    row.className = 'self-row';
    if (auto === null) {
      row.innerHTML = '<span>Deine Punkte:</span>';
      const inp = document.createElement('input');
      inp.type = 'number'; inp.min = 0; inp.max = t.punkte; inp.step = 0.5; inp.inputMode = 'decimal';
      inp.value = st.self[t.key] ?? '';
      inp.placeholder = '0';
      inp.addEventListener('input', () => {
        const v = inp.value === '' ? undefined : Math.min(t.punkte, pts(inp.value));
        if (v === undefined) delete st.self[t.key]; else st.self[t.key] = v;
        saveExams(); renderScore();
      });
      const of = document.createElement('span');
      of.textContent = `von ${t.punkte}`;
      row.append(inp, of);
      const tip = document.createElement('span');
      tip.className = 'muted small';
      tip.textContent = 'Vergleich deine Antwort mit der Lösung und gib dir ehrlich Punkte.';
      row.appendChild(tip);
    } else {
      row.innerHTML = `<span class="tag ${auto >= t.punkte ? 'tag-green' : auto > 0 ? 'tag-amber' : 'tag-red'}">${auto} von ${t.punkte} Punkten</span>`;
    }
    sol.appendChild(row);
    el.appendChild(sol);
  }
  return el;
}

function renderScore() {
  const ex = currentExam;
  const box = $('exr-score');
  if (!ex.state.submitted) { box.hidden = true; return; }
  const ls = leaves(ex.aufgaben);
  let got = 0, open = 0;
  for (const t of ls) {
    const a = autoScore(t, ex.state.answers[t.key]);
    if (a === null) { if (ex.state.self[t.key] === undefined) open++; else got += ex.state.self[t.key]; } else got += a;
  }
  const total = totalPoints(ex) || 1;
  const pct = Math.round((got / total) * 100);
  const note = grade(pct);
  ex.result = { got, pct, note, open };
  saveExams();
  box.hidden = false;
  box.innerHTML = `<span class="score-note">${note}</span><span class="score-text">${got} / ${totalPoints(ex)} P.<br>${pct} %</span>`;
  box.title = open ? `Noch ${open} offene Aufgaben ohne Punkte` : '';
  box.classList.toggle('pending', open > 0);
}

/* ---------- Karteikarten ---------- */

let decks = load(DECKS_KEY, []);
const saveDecks = () => save(DECKS_KEY, decks);

function normDeck(d) {
  if (Array.isArray(d)) d = { karten: d };
  if (!d || typeof d !== 'object') throw new Error('Unbekanntes Format.');
  const list = d.karten || d.cards || d.karteikarten;
  if (!Array.isArray(list) || !list.length) throw new Error('Der Stapel enthält keine Karten ("karten" fehlt).');
  const karten = list.map((k) => (Array.isArray(k) ? { vorne: k[0], hinten: k[1] } : k))
    .map((k) => ({ id: uid(), vorne: String(k.vorne ?? k.frage ?? k.front ?? '').trim(), hinten: String(k.hinten ?? k.antwort ?? k.back ?? '').trim(), box: Math.max(0, Math.min(4, Number(k.box) || 0)) }))
    .filter((k) => k.vorne || k.hinten);
  if (!karten.length) throw new Error('Alle Karten sind leer.');
  return { id: uid(), titel: String(d.titel || 'Karteikarten'), fach: String(d.fach || ''), karten, created: new Date().toISOString() };
}

function deckFile(dk) {
  return { typ: 'karteikarten', version: 1, titel: dk.titel, fach: dk.fach, karten: dk.karten.map((k) => ({ vorne: k.vorne, hinten: k.hinten, box: k.box || undefined })) };
}

function renderDeckList() {
  const box = $('deck-list');
  box.innerHTML = '';
  if (!decks.length) {
    box.innerHTML = '<p class="muted empty">Noch kein Stapel. Kopier oben den Prompt oder lade das Beispiel.</p>';
    return;
  }
  for (const dk of decks) {
    const n = dk.karten.length;
    const known = dk.karten.filter((k) => k.box > 0).length;
    const pct = n ? Math.round((known / n) * 100) : 0;
    const el = document.createElement('div');
    el.className = 'item-card';
    el.innerHTML = `
      <div class="item-top"><span class="item-sub">${esc(dk.fach || 'Karteikarten')}</span><span class="tag ${pct === 100 ? 'tag-green' : ''}">${pct} %</span></div>
      <h3>${esc(dk.titel)}</h3>
      <div class="mini-bar"><div style="width:${pct}%"></div></div>
      <p class="muted small">${plural(n, 'Karte', 'Karten')} · ${known} gewusst</p>
      <div class="row tight">
        <button class="primary small-btn" data-a="learn" ${n ? '' : 'disabled'}>Lernen</button>
        <button class="small-btn" data-a="edit">Bearbeiten</button>
        <button class="small-btn" data-a="dl">Herunterladen</button>
        <button class="small-btn danger" data-a="del">Löschen</button>
      </div>`;
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => deckAction(dk, b.dataset.a)));
    box.appendChild(el);
  }
}

function deckAction(dk, a) {
  if (a === 'learn') startLearn(dk);
  if (a === 'edit') startEdit(dk);
  if (a === 'dl') deliver(new Blob([JSON.stringify(deckFile(dk), null, 2)], { type: 'application/json' }), `${fileName(dk.titel)}.karteikarten.json`);
  if (a === 'del') {
    if (!confirm(`„${dk.titel}“ löschen? Lade den Stapel vorher herunter, wenn du ihn behalten willst.`)) return;
    decks = decks.filter((x) => x !== dk);
    saveDecks();
    renderDeckList();
  }
}

function addDeck(doc, status) {
  const dk = normDeck(doc);
  decks.unshift(dk);
  if (!saveDecks()) { decks.shift(); return null; }
  renderDeckList();
  if (status) status.textContent = `„${dk.titel}“ gespeichert: ${plural(dk.karten.length, 'Karte', 'Karten')}.`;
  return dk;
}

function cardsPane(which) {
  $('cards-setup').hidden = which !== 'setup';
  $('cards-learn').hidden = which !== 'learn';
  $('cards-edit').hidden = which !== 'edit';
  scrollTo({ top: 0 });
}

// Lernen: Karten mit niedrigem Fach zuerst. „Nochmal“ legt die Karte ans Ende der Runde.
const learn = { deck: null, queue: [], done: 0, total: 0, flipped: false, wrong: new Set() };

function startLearn(dk, onlyIds) {
  learn.deck = dk;
  const pool = onlyIds ? dk.karten.filter((k) => onlyIds.has(k.id)) : dk.karten.slice();
  learn.queue = pool.map((k) => ({ k, r: Math.random() })).sort((a, b) => (a.k.box - b.k.box) || (a.r - b.r)).map((x) => x.k);
  learn.total = learn.queue.length;
  learn.done = 0;
  learn.wrong = new Set();
  $('cl-title').textContent = dk.titel;
  cardsPane('learn');
  showCard();
}

function showCard() {
  const k = learn.queue[0];
  $('cl-bar').style.width = `${learn.total ? (learn.done / learn.total) * 100 : 0}%`;
  $('cl-count').textContent = `${learn.done} von ${learn.total}`;
  const finished = !k;
  $('cl-done').hidden = !finished;
  document.querySelector('.flip-wrap').hidden = finished;
  document.querySelector('.learn-actions').hidden = finished;
  $('cards-learn').querySelector('p.center').hidden = finished;
  if (finished) {
    const w = learn.wrong.size;
    $('cl-done-text').textContent = w ? `Du hast alle ${learn.total} Karten durch. ${plural(w, 'Karte musstest', 'Karten musstest')} du wiederholen.` : `Alle ${learn.total} Karten beim ersten Mal gewusst. Stark!`;
    $('cl-wrong').hidden = !w;
    return;
  }
  learn.flipped = false;
  const card = $('cl-card');
  card.classList.remove('flipped');
  card.classList.remove('enter');
  void card.offsetWidth;
  card.classList.add('enter');
  $('cl-front').innerHTML = fmt(k.vorne);
  $('cl-back-text').innerHTML = fmt(k.hinten);
  setActions(false);
}

function setActions(on) {
  $('cl-again').disabled = !on;
  $('cl-know').disabled = !on;
}

function flip() {
  if (!learn.queue.length) return;
  learn.flipped = !learn.flipped;
  $('cl-card').classList.toggle('flipped', learn.flipped);
  if (learn.flipped) setActions(true);
}

function answer(knew) {
  const k = learn.queue.shift();
  if (!k) return;
  if (knew) {
    k.box = Math.min(4, (k.box || 0) + 1);
    learn.done++;
  } else {
    k.box = 0;
    learn.wrong.add(k.id);
    learn.queue.push(k);
  }
  saveDecks();
  showCard();
}

// Bearbeiten
let editDeck = null;
function startEdit(dk) {
  editDeck = dk;
  $('ce-title').value = dk.titel;
  renderEdit();
  cardsPane('edit');
}
function renderEdit() {
  const box = $('ce-list');
  box.innerHTML = '';
  editDeck.karten.forEach((k, i) => {
    const row = document.createElement('div');
    row.className = 'edit-row';
    row.innerHTML = `<span class="edit-n">${i + 1}</span><label>Vorne<textarea rows="2"></textarea></label><label>Hinten<textarea rows="2"></textarea></label><button class="small-btn danger" title="Karte löschen">Löschen</button>`;
    const [f, b] = row.querySelectorAll('textarea');
    f.value = k.vorne; b.value = k.hinten;
    f.addEventListener('input', () => { k.vorne = f.value; });
    b.addEventListener('input', () => { k.hinten = b.value; });
    row.querySelector('button').addEventListener('click', () => { editDeck.karten.splice(i, 1); renderEdit(); });
    box.appendChild(row);
  });
  if (!editDeck.karten.length) box.innerHTML = '<p class="muted center">Noch keine Karten. Tippe auf „Karte hinzufügen“.</p>';
}
function finishEdit() {
  editDeck.titel = $('ce-title').value.trim() || 'Karteikarten';
  editDeck.karten = editDeck.karten.filter((k) => k.vorne.trim() || k.hinten.trim());
  saveDecks();
  renderDeckList();
  cardsPane('setup');
}

/* ---------- Verdrahten ---------- */

let wired = false;
function wire() {
  if (wired) return;
  wired = true;

  // Probeklausur: Formular
  const kl = $('ex-klasse');
  for (let k = 5; k <= 13; k++) kl.add(new Option(`Klasse ${k}`, String(k)));
  kl.add(new Option('Uni / Ausbildung', 'Uni/Ausbildung'));
  const exFields = [['ex-fach', 'fach'], ['ex-klasse', 'klasse'], ['ex-dauer', 'dauer'], ['ex-level', 'level'], ['ex-thema', 'thema']];
  let exMat = null;
  const exOpts = () => ({ fach: prefs.fach, klasse: prefs.klasse, dauer: prefs.dauer, level: prefs.level, thema: prefs.thema, mat: exMat });
  let updExSend = () => {};
  const updExPrompt = () => { $('ex-prompt').textContent = examPrompt(exOpts()); updExSend(); };
  exMat = new Material($('ex-material'), 'ex', [
    { key: 'alt', short: 'alte-klassenarbeit', label: 'Alte Klassenarbeiten dieser Lehrkraft', hint: 'Fotos oder Scans, gern mehrere. Daran erkennt die KI Stil, Aufbau und Punkte.' },
    { key: 'plan', short: 'lehrplan', label: 'Lehrplan oder Themenliste', hint: 'Foto, Scan oder als Text.', text: 'oder als Text: Themen, Buchseiten, was drankommt und was nicht' },
    { key: 'heft', short: 'heft', label: 'Hefteinträge und Buchseiten', hint: 'Damit die Klausur eure Begriffe und Beispiele nutzt.' },
    { key: 'hinweis', short: 'hinweis', label: 'Was hat die Lehrkraft gesagt?', images: false, text: 'z. B. „Schwerpunkt Textaufgaben, kein Taschenrechner, Aufgabe 1 wie im Test“' },
  ], updExPrompt);
  for (const [id, key] of exFields) {
    $(id).value = prefs[key];
    $(id).addEventListener('input', () => { prefs[key] = $(id).value; savePrefs(); updExPrompt(); });
  }
  updExPrompt();
  const exStatus = $('ex-status');
  updExSend = wireSend('ex', exMat, () => examPrompt(exOpts()), exStatus);
  $('ex-copy').addEventListener('click', () => copyPrompt(examPrompt(exOpts()), $('ex-prompt'), exStatus, exMat.count() ? 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein und häng die Anhänge in derselben Reihenfolge an.' : 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein, häng bei Bedarf Fotos an und kopier die Antwort hierher.'));
  $('ex-share').addEventListener('click', () => deliver(new Blob([examPrompt(exOpts())], { type: 'text/plain' }), 'Spickr-Probeklausur-Prompt.txt'));
  wireInput('ex', exStatus);
  $('ex-json').value = prefs.examJson || '';
  $('ex-json').addEventListener('input', () => { prefs.examJson = $('ex-json').value; savePrefs(); exStatus.textContent = ''; });
  $('ex-example').addEventListener('click', () => {
    $('ex-json').value = JSON.stringify(EXAM_EXAMPLE, null, 2);
    exStatus.textContent = 'Beispiel geladen. Tippe auf „Klausur starten“.';
  });
  $('ex-go').addEventListener('click', () => {
    try {
      const ex = addExam(extractJson($('ex-json').value), exStatus);
      if (!ex) return;
      $('ex-json').value = ''; prefs.examJson = ''; savePrefs();
      openExam(ex);
    } catch (err) {
      exStatus.textContent = 'Das klappt so nicht: ' + err.message + ' Kopiere die ganze Antwort der KI oder bitte sie, nur gültiges JSON zu schicken.';
    }
  });
  $('ex-import').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) {
      try { addExam(extractJson(await f.text()), exStatus); } catch (err) { alert(`${f.name}: ${err.message}`); }
    }
  });

  // Probeklausur: Lösen
  $('exr-back').addEventListener('click', () => { stopTimer(); $('exam-run').hidden = true; $('exam-setup').hidden = false; renderExamList(); });
  $('exr-timer-btn').addEventListener('click', () => {
    if (timer.run) { stopTimer(); return; }
    if (timer.left <= 0) return;
    timer.run = true;
    $('exr-timer-btn').textContent = 'Pause';
    timer.id = setInterval(() => {
      timer.left--;
      drawTimer();
      if (timer.left <= 0) { stopTimer(); alert('Die Zeit ist um. Du kannst noch fertig schreiben und dann abgeben.'); }
    }, 1000);
  });
  $('exr-print').addEventListener('click', () => print());
  $('exr-submit').addEventListener('click', () => {
    const ex = currentExam;
    if (ex.state.submitted) {
      if (!confirm('Deine Antworten und Punkte werden gelöscht. Neu anfangen?')) return;
      ex.state = { answers: {}, self: {}, submitted: false };
      ex.result = null;
      saveExams();
      openExam(ex);
      return;
    }
    const empty = leaves(ex.aufgaben).filter((t) => {
      const a = ex.state.answers[t.key];
      return a === undefined || a === '' || (Array.isArray(a) && !a.length);
    }).length;
    if (empty && !confirm(`${plural(empty, 'Aufgabe ist', 'Aufgaben sind')} noch leer. Trotzdem abgeben?`)) return;
    stopTimer();
    ex.state.submitted = true;
    saveExams();
    renderExam();
    scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Karteikarten: Formular
  const cdFields = [['cd-fach', 'cFach'], ['cd-thema', 'cThema'], ['cd-anzahl', 'anzahl']];
  let cdMat = null;
  prefs.cMode ||= 'stoff';
  prefs.cDir ||= 'fremd';
  const cdOpts = () => ({ fach: prefs.cFach, thema: prefs.cThema, anzahl: prefs.anzahl, mode: prefs.cMode, dir: prefs.cDir, mat: cdMat });
  let updCdSend = () => {};
  const updCdPrompt = () => { $('cd-prompt').textContent = cardsPrompt(cdOpts()); updCdSend(); };
  cdMat = new Material($('cd-material'), 'cd', [
    { key: 'seiten', short: 'seite', label: 'Seiten aus Buch oder Heft', hint: 'Fotografier eine oder mehrere Seiten. Die KI macht daraus die Karten.' },
  ], updCdPrompt);
  const syncMode = () => {
    const vok = prefs.cMode === 'vokabeln';
    document.querySelectorAll('#cd-mode [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === prefs.cMode));
    document.querySelectorAll('#cd-dir-wrap [data-dir]').forEach((b) => b.classList.toggle('on', b.dataset.dir === prefs.cDir));
    $('cd-dir-wrap').hidden = !vok;
    $('cd-anzahl-wrap').hidden = vok;
    cdMat.groups[0].label = vok ? 'Vokabelseiten' : 'Seiten aus Buch oder Heft';
    cdMat.groups[0].hint = vok ? 'Fotografier oder scanne jede Seite. Jede Vokabel wird eine Karte.' : 'Fotografier eine oder mehrere Seiten. Die KI macht daraus die Karten.';
    cdMat.render();
    updCdPrompt();
  };
  document.querySelectorAll('#cd-mode [data-mode]').forEach((b) => b.addEventListener('click', () => { prefs.cMode = b.dataset.mode; savePrefs(); syncMode(); }));
  document.querySelectorAll('#cd-dir-wrap [data-dir]').forEach((b) => b.addEventListener('click', () => { prefs.cDir = b.dataset.dir; savePrefs(); syncMode(); }));
  for (const [id, key] of cdFields) {
    $(id).value = prefs[key];
    $(id).addEventListener('input', () => { prefs[key] = $(id).value; savePrefs(); updCdPrompt(); });
  }
  const cdStatus = $('cd-status');
  updCdSend = wireSend('cd', cdMat, () => cardsPrompt(cdOpts()), cdStatus);
  syncMode();
  $('cd-copy').addEventListener('click', () => copyPrompt(cardsPrompt(cdOpts()), $('cd-prompt'), cdStatus, cdMat.count() ? 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein und häng die Fotos an.' : 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein, häng bei Bedarf Fotos an und kopier die Antwort hierher.'));
  $('cd-share').addEventListener('click', () => deliver(new Blob([cardsPrompt(cdOpts())], { type: 'text/plain' }), 'Spickr-Karteikarten-Prompt.txt'));
  wireInput('cd', cdStatus);
  $('cd-json').value = prefs.cardsJson || '';
  $('cd-json').addEventListener('input', () => { prefs.cardsJson = $('cd-json').value; savePrefs(); cdStatus.textContent = ''; });
  $('cd-example').addEventListener('click', () => {
    $('cd-json').value = JSON.stringify(CARDS_EXAMPLE, null, 2);
    cdStatus.textContent = 'Beispiel geladen. Tippe auf „Stapel speichern“.';
  });
  $('cd-go').addEventListener('click', () => {
    try {
      if (!addDeck(extractJson($('cd-json').value), cdStatus)) return;
      $('cd-json').value = ''; prefs.cardsJson = ''; savePrefs();
    } catch (err) {
      cdStatus.textContent = 'Das klappt so nicht: ' + err.message + ' Kopiere die ganze Antwort der KI oder bitte sie, nur gültiges JSON zu schicken.';
    }
  });
  $('cd-import').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) {
      try { addDeck(extractJson(await f.text()), cdStatus); } catch (err) { alert(`${f.name}: ${err.message}`); }
    }
  });
  $('cd-new').addEventListener('click', () => {
    const dk = { id: uid(), titel: 'Neuer Stapel', fach: prefs.cFach || '', karten: [], created: new Date().toISOString() };
    decks.unshift(dk);
    saveDecks();
    startEdit(dk);
    addEditCard();
  });

  // Karteikarten: Lernen
  $('cl-back').addEventListener('click', () => { cardsPane('setup'); renderDeckList(); });
  $('cl-card').addEventListener('click', flip);
  $('cl-again').addEventListener('click', () => answer(false));
  $('cl-know').addEventListener('click', () => answer(true));
  $('cl-restart').addEventListener('click', () => startLearn(learn.deck));
  $('cl-wrong').addEventListener('click', () => startLearn(learn.deck, new Set(learn.wrong)));
  document.addEventListener('keydown', (e) => {
    if ($('cards-learn').hidden || !document.getElementById('view-cards').classList.contains('active')) return;
    if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
    if (learn.flipped && (e.key === 'ArrowRight' || e.key === '2')) answer(true);
    if (learn.flipped && (e.key === 'ArrowLeft' || e.key === '1')) answer(false);
  });

  // Karteikarten: Bearbeiten
  function addEditCard() {
    editDeck.karten.push({ id: uid(), vorne: '', hinten: '', box: 0 });
    renderEdit();
    const tas = $('ce-list').querySelectorAll('textarea');
    tas[tas.length - 2]?.focus();
  }
  $('ce-add').addEventListener('click', addEditCard);
  $('ce-save').addEventListener('click', finishEdit);
  $('ce-back').addEventListener('click', finishEdit);
}

export function openExams() {
  wire();
  if ($('exam-run').hidden) renderExamList();
}

export function openCards() {
  wire();
  if (!$('cards-setup').hidden) renderDeckList();
}
