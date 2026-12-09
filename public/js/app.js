import { loadFonts, saveFonts, loadSettings, saveSettings, newFont, fontToFile, fontFromFile, safeFileName } from './store.js';
import { LETTERS, EXTRA, PEN_EM, Pad, normalizeGlyph, denormalizeGlyph, drawGlyphThumb, drawSample } from './glyphs.js';
import { layout, paperLines, drawPage, PAGE, PAGE_FORMATS, DEFAULT_OPTS, setPageFormat, setPaperStyle, setPageSize } from './render.js';
import { buildPdf } from './pdf.js';
import { buildGoodnotes } from './formats/goodnotes.js';
import { buildNotabilityFile, notePackageName } from './formats/notability.js';
import { canvasBlob } from './formats/zip.js';
import { makeTestFont, makePrintFont } from './testfont.js';
import { buildTemplatePdf, importFilledTemplate } from './template.js';
import { layoutScene, parseSceneText, sceneInfo, layoutWorksheet, parseWorksheetText } from './scene.js';
import { KI_BLATT_PROMPT, KI_BLATT_EXAMPLE } from './kiblatt.js';
import { KI_AUFGABEN_PROMPT, KI_AUFGABEN_EXAMPLE } from './kiaufgaben.js';
import { loadWorksheetFiles, saveWorksheet, restoreWorksheet, thumbURL, makeDemoSheet } from './worksheet.js';
import { KI_PROMPT } from './kiprompt.js';
import { KI_EXAMPLE } from './kiexample.js';

const DEFAULT_CHARS = LETTERS.concat(EXTRA).join('');
import { Editor } from './editor.js';
import { PACKS, packChars } from './charsets.js';
import { useAttempt, previewLock, hasUnlimited } from './auth.js';
import { openExams, openCards } from './lernen.js';
import { openHome } from './home.js';
import { openFontStyle, styledOptions } from './fontstyle.js';
import { openPaperStyle, paperSize, customPaperLines, customPaperOptions } from './paperstyle.js';
import './feedback.js';

const $ = (id) => document.getElementById(id);

const DEFAULT_TEXT = 'Victor jagt zwölf Boxkämpfer quer über den großen Sylter Deich.\n\nDas hier ist meine eigene Handschrift, erzeugt aus dem Alphabet, das ich mit dem Apple Pencil geschrieben habe.';

let fonts = loadFonts();
const settings = loadSettings({
  ...DEFAULT_OPTS,
  activeId: null,
  chars: DEFAULT_CHARS,
  tplCopies: 1,
  auto: false,
  text: DEFAULT_TEXT,
  view: 'home',
  hsView: 'fonts',
  boardMode: null,
  source: 'text',
  kiJson: '',
  orientation: 'hoch',
  packs: [],
  blattJson: '',
  aufgabenJson: '',
  tplMissing: false,
});

if (!fonts.length) {
  const f = newFont('Meine Schrift');
  fonts.push(f);
  settings.activeId = f.id;
  saveFonts(fonts);
}
if (!fonts.find((f) => f.id === settings.activeId)) settings.activeId = fonts[0]?.id || null;

// Zeichenliste aus den Einstellungen, ohne Leerraum und doppelte Zeichen.
const charsFrom = (s) => [...new Set([...(s || '')].filter((c) => c.trim()))];
const baseChars = () => {
  const c = charsFrom(settings.chars);
  return c.length ? c : charsFrom(DEFAULT_CHARS);
};
// Grundzeichen plus angehakte Pakete (Mathe, Griechisch, …), ohne doppelte Zeichen.
const charset = () => [...new Set(baseChars().concat(packChars(settings.packs || [])))];

const activeFont = () => fonts.find((f) => f.id === settings.activeId) || null;
const persist = () => { saveFonts(fonts); saveSettings(settings); };

/* ---------- Ansichten ---------- */

const HS_VIEWS = ['fonts', 'capture', 'board', 'sheet', 'text'];
const AREA = { home: 'home', exam: 'exam', cards: 'cards' };

function show(view) {
  // „Aufgaben“ war früher ein eigener Reiter und steckt jetzt in „Tafel & Aufgaben“.
  if (view === 'homework') { settings.boardMode = 'aufgabe'; view = 'board'; }
  settings.view = view;
  if (HS_VIEWS.includes(view)) settings.hsView = view;
  saveSettings(settings);
  const area = AREA[view] || 'hs';
  document.body.dataset.area = area;
  document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + view));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  document.querySelectorAll('.navlink').forEach((t) => t.classList.toggle('active', t.dataset.go === area));
  if (view === 'fonts') renderFontList();
  if (view === 'capture') startCapture();
  if (view === 'text') openText();
  if (view === 'board') openBoard();
  if (view === 'sheet') openSheet();
  if (view === 'home') openHome();
  if (view === 'exam') openExams();
  if (view === 'cards') openCards();
  const hash = area === 'hs' ? 'handschrift' : view === 'home' ? '' : view === 'exam' ? 'probeklausuren' : 'karteikarten';
  if (location.hash.slice(1) !== hash) history.replaceState(null, '', hash ? '#' + hash : location.pathname + location.search);
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { show(t.dataset.view); scrollTo({ top: 0 }); }));
document.querySelectorAll('[data-view-go]').forEach((t) => t.addEventListener('click', () => show(t.dataset.viewGo)));
// Hauptnavigation und Karten auf der Startseite.
document.querySelectorAll('[data-go]').forEach((t) => t.addEventListener('click', () => {
  const go = t.dataset.go;
  show(go === 'hs' ? (HS_VIEWS.includes(settings.hsView) ? settings.hsView : 'fonts') : go);
  scrollTo({ top: 0, behavior: 'instant' });
}));

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// Auf dem iPad öffnet sich das Teilen-Menü (z.B. "In GoodNotes öffnen"), sonst ein normaler Download.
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

/* ---------- Schriften ---------- */

function fontStats(f) {
  const letters = LETTERS.filter((c) => f.glyphs[c]?.length).length;
  const variants = Object.values(f.glyphs).reduce((s, v) => s + v.length, 0);
  return `${f.passes} Durchgänge · ${letters}/${LETTERS.length} Buchstaben · ${variants} Varianten`;
}

function renderFontList() {
  const ul = $('font-list');
  ul.innerHTML = '';
  for (const f of fonts) {
    const li = document.createElement('li');
    li.className = 'font-item' + (f.id === settings.activeId ? ' active' : '');
    li.innerHTML = `
      <canvas></canvas>
      <div class="meta"><div class="name"></div><div class="muted small"></div></div>
      <div class="row">
        <button data-a="use">${f.id === settings.activeId ? 'Aktiv' : 'Verwenden'}</button>
        <button data-a="write">Weiter schreiben</button>
        <button data-a="style">Erweitert${f.stil?.an ? ' · Stil an' : ''}</button>
        <button data-a="rename">Umbenennen</button>
        <button data-a="download">Herunterladen</button>
        <button data-a="delete" class="danger">Löschen</button>
      </div>`;
    li.querySelector('.name').textContent = f.name;
    li.querySelector('.muted').textContent = fontStats(f);
    ul.appendChild(li);
    requestAnimationFrame(() => drawSample(li.querySelector('canvas'), f, 'Hallo Welt'));
    li.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => fontAction(f, b.dataset.a)));
  }
  renderTemplateTarget();
}

function fontAction(f, a) {
  if (a === 'use') { settings.activeId = f.id; persist(); renderFontList(); }
  if (a === 'write') { settings.activeId = f.id; persist(); show('capture'); }
  if (a === 'style') openFontStyle(f, () => { persist(); renderFontList(); });
  if (a === 'rename') {
    const name = prompt('Neuer Name', f.name);
    if (name) { f.name = name.trim(); persist(); renderFontList(); }
  }
  if (a === 'download') download(fontToFile(f), `${safeFileName(f.name)}.handschrift.json`);
  if (a === 'delete') {
    if (!confirm(`„${f.name}“ wirklich löschen? Lade sie vorher herunter, wenn du sie behalten willst.`)) return;
    fonts = fonts.filter((x) => x !== f);
    if (settings.activeId === f.id) settings.activeId = fonts[0]?.id || null;
    persist(); renderFontList();
  }
}

$('btn-new-font').addEventListener('click', () => {
  const name = prompt('Name der neuen Schrift', `Schrift ${fonts.length + 1}`);
  if (!name) return;
  const f = newFont(name.trim());
  fonts.push(f);
  settings.activeId = f.id;
  persist();
  show('capture');
});

$('btn-test-font').addEventListener('click', () => {
  const f = makeTestFont();
  fonts.push(f);
  settings.activeId = f.id;
  persist();
  show('text');
});

/* ---------- Vorlage zum Nachschreiben ---------- */

$('tpl-chars').value = baseChars().join(' ');
$('tpl-chars').addEventListener('input', () => { settings.chars = $('tpl-chars').value; saveSettings(settings); });
$('tpl-reset').addEventListener('click', () => {
  settings.chars = DEFAULT_CHARS;
  $('tpl-chars').value = baseChars().join(' ');
  saveSettings(settings);
});
$('tpl-copies').value = String(settings.tplCopies);
$('tpl-copies').addEventListener('change', () => { settings.tplCopies = Number($('tpl-copies').value); saveSettings(settings); });

function renderPacks() {
  const box = $('tpl-packs');
  box.innerHTML = '';
  for (const p of PACKS) {
    const on = settings.packs.includes(p.id);
    const l = document.createElement('label');
    l.className = 'pack' + (on ? ' on' : '');
    l.innerHTML = '<span><input type="checkbox"><b></b></span><span class="chars"></span>';
    l.querySelector('input').checked = on;
    l.querySelector('b').textContent = p.label;
    l.querySelector('.chars').textContent = [...p.chars].join(' ');
    l.querySelector('input').addEventListener('change', (e) => {
      settings.packs = e.target.checked ? [...new Set([...settings.packs, p.id])] : settings.packs.filter((x) => x !== p.id);
      saveSettings(settings);
      renderPacks();
    });
    box.appendChild(l);
  }
}
renderPacks();
$('tpl-missing').checked = settings.tplMissing;
$('tpl-missing').addEventListener('change', () => { settings.tplMissing = $('tpl-missing').checked; saveSettings(settings); });

$('tpl-download').addEventListener('click', async () => {
  let chars = charset();
  const f = fonts.find((x) => x.id === $('tpl-target').value);
  if (settings.tplMissing && f) {
    chars = chars.filter((c) => !f.glyphs[c]?.length);
    if (!chars.length) {
      $('tpl-status').textContent = `„${f.name}“ hat schon alle ausgewählten Zeichen. Hak weitere Pakete an oder schalte „Nur fehlende Zeichen“ aus.`;
      return;
    }
  }
  const { bytes, layout: L } = buildTemplatePdf(chars, settings.tplCopies);
  $('tpl-status').textContent = `Vorlage mit ${chars.length} Zeichen, ${settings.tplCopies} Durchgang/Durchgänge, ${L.pages} Seiten.`;
  const name = settings.tplMissing && f ? `Spickr-Vorlage-${safeFileName(f.name)}-Ergänzung.pdf` : 'Spickr-Vorlage.pdf';
  await deliver(new Blob([bytes], { type: 'application/pdf' }), name);
});

function renderTemplateTarget() {
  const sel = $('tpl-target');
  const keep = sel.value;
  sel.innerHTML = '';
  for (const f of fonts) {
    const o = document.createElement('option');
    o.value = f.id;
    o.textContent = f.name;
    sel.appendChild(o);
  }
  const o = document.createElement('option');
  o.value = '__new';
  o.textContent = 'Neue Schrift anlegen';
  sel.appendChild(o);
  sel.value = [...sel.options].some((x) => x.value === keep) ? keep : (settings.activeId || '__new');
}

$('tpl-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let f = fonts.find((x) => x.id === $('tpl-target').value);
  if (!f) {
    f = newFont(file.name.replace(/\.[^.]+$/, '') || 'Meine Schrift');
    fonts.push(f);
  }
  $('tpl-status').textContent = 'Lese Datei …';
  try {
    const { added, chars } = await importFilledTemplate(new Uint8Array(await file.arrayBuffer()), f);
    if (!added) throw new Error('Auf der Vorlage wurden keine Striche in den Kästchen gefunden.');
    settings.activeId = f.id;
    persist();
    renderFontList();
    $('tpl-status').textContent = `${added} Varianten für ${chars} Zeichen in „${f.name}“ übernommen.`;
  } catch (err) {
    console.error(err);
    if (!Object.keys(f.glyphs).length) { fonts = fonts.filter((x) => x !== f); }
    $('tpl-status').textContent = 'Import fehlgeschlagen: ' + (err.message || err);
  }
});

$('inp-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const f = fontFromFile(await file.text());
    fonts.push(f);
    settings.activeId = f.id;
    persist(); renderFontList();
  } catch (err) {
    alert(err.message || 'Die Datei konnte nicht gelesen werden.');
  }
});

/* ---------- Alphabet schreiben ---------- */

const cap = { mode: 'pass', single: null };
let autoTimer = 0;
const pad = new Pad($('pad'), {
  onChange: () => clearTimeout(autoTimer),
  onLift: () => {
    if (!settings.auto) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => next(), 1300);
  },
});


function startCapture() {
  const f = activeFont();
  if (!f) { show('fonts'); return; }
  $('cap-auto').checked = settings.auto;
  $('cap-guide').checked = settings.guide !== false;
  if (!f.pass) f.pass = { idx: 0, added: {} };
  f.pass.idx = Math.min(f.pass.idx, charset().length - 1);
  cap.mode = 'pass';
  showChar();
  renderGrid();
}

function currentChar() {
  const f = activeFont();
  return cap.mode === 'single' ? cap.single : charset()[Math.min(f.pass.idx, charset().length - 1)];
}

function showChar() {
  const f = activeFont();
  const set = charset();
  const ch = currentChar();
  $('cap-target').textContent = ch;
  pad.setHint(settings.guide === false ? '' : ch);
  if (cap.mode === 'single') {
    $('cap-title').textContent = `Neue Variante für „${ch}“`;
    $('cap-sub').textContent = `Schrift: ${f.name}`;
    pad.set([]);
  } else {
    $('cap-title').textContent = `Durchgang ${f.passes + 1}`;
    $('cap-sub').textContent = `Schrift: ${f.name} · Zeichen ${f.pass.idx + 1} von ${set.length}`;
    const vi = f.pass.added[ch];
    pad.set(vi != null && f.glyphs[ch]?.[vi] ? denormalizeGlyph(f.glyphs[ch][vi]) : []);
  }
  $('cap-progress').style.width = cap.mode === 'single' ? '100%' : `${(f.pass.idx / set.length) * 100}%`;
  $('cap-back').disabled = cap.mode === 'pass' && f.pass.idx === 0;
}

function removeVariant(f, ch, i) {
  f.glyphs[ch].splice(i, 1);
  if (!f.glyphs[ch].length) delete f.glyphs[ch];
  const added = f.pass?.added;
  if (added && added[ch] != null) {
    if (added[ch] === i) delete added[ch];
    else if (added[ch] > i) added[ch]--;
  }
}

function commit() {
  const f = activeFont();
  const ch = currentChar();
  const g = pad.isEmpty() ? null : normalizeGlyph(pad.strokes);
  if (cap.mode === 'single') {
    if (g) (f.glyphs[ch] ||= []).push(g);
  } else {
    const vi = f.pass.added[ch];
    if (vi != null && f.glyphs[ch]?.[vi]) {
      if (g) f.glyphs[ch][vi] = g; else removeVariant(f, ch, vi);
    } else if (g) {
      (f.glyphs[ch] ||= []).push(g);
      f.pass.added[ch] = f.glyphs[ch].length - 1;
    }
  }
  persist();
}

function next() {
  clearTimeout(autoTimer);
  const f = activeFont();
  if (!f) return;
  commit();
  if (cap.mode === 'single') {
    cap.mode = 'pass';
    showChar(); renderGrid();
    return;
  }
  f.pass.idx++;
  if (f.pass.idx >= charset().length) {
    f.passes++;
    f.pass = null;
    persist();
    renderGrid();
    if (confirm(`Durchgang ${f.passes} ist fertig. Willst du das Alphabet noch einmal schreiben? Jeder Durchgang bringt eine weitere Variante pro Buchstabe.`)) {
      f.pass = { idx: 0, added: {} };
      persist();
      showChar();
    } else {
      show('text');
    }
    return;
  }
  persist();
  showChar(); renderGrid();
}

function back() {
  clearTimeout(autoTimer);
  const f = activeFont();
  commit();
  if (cap.mode === 'single') { cap.mode = 'pass'; showChar(); return; }
  f.pass.idx = Math.max(0, f.pass.idx - 1);
  persist();
  showChar(); renderGrid();
}

$('cap-next').addEventListener('click', next);
$('cap-back').addEventListener('click', back);
$('cap-undo').addEventListener('click', () => pad.undo());
$('cap-clear').addEventListener('click', () => pad.clear());
$('cap-auto').addEventListener('change', (e) => { settings.auto = e.target.checked; saveSettings(settings); });
$('cap-guide').addEventListener('change', (e) => { settings.guide = e.target.checked; saveSettings(settings); pad.setHint(settings.guide ? currentChar() : ''); });
document.addEventListener('keydown', (e) => {
  if (settings.view !== 'capture' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); next(); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); pad.undo(); }
});

function renderGrid() {
  const f = activeFont();
  const grid = $('glyph-grid');
  grid.innerHTML = '';
  for (const ch of charset()) {
    const vars = f.glyphs[ch] || [];
    const b = document.createElement('button');
    b.className = 'glyph-cell' + (vars.length ? '' : ' empty');
    b.innerHTML = '<canvas></canvas><span class="lbl"></span><span class="cnt"></span>';
    b.querySelector('.lbl').textContent = ch;
    b.querySelector('.cnt').textContent = vars.length ? '×' + vars.length : '';
    grid.appendChild(b);
    if (vars.length) requestAnimationFrame(() => drawGlyphThumb(b.querySelector('canvas'), vars[0]));
    b.addEventListener('click', () => openGlyphDialog(ch));
  }
}

let dialogChar = null;
function openGlyphDialog(ch) {
  dialogChar = ch;
  $('gd-char').textContent = `„${ch}“`;
  renderDialog();
  $('glyph-dialog').showModal();
}

function renderDialog() {
  const f = activeFont();
  const list = $('gd-list');
  list.innerHTML = '';
  const vars = f.glyphs[dialogChar] || [];
  if (!vars.length) list.innerHTML = '<p class="muted">Noch keine Variante.</p>';
  vars.forEach((v, i) => {
    const d = document.createElement('div');
    d.className = 'variant';
    d.innerHTML = `<canvas></canvas><button type="button" class="danger">Löschen</button>`;
    list.appendChild(d);
    requestAnimationFrame(() => drawGlyphThumb(d.querySelector('canvas'), v));
    d.querySelector('button').addEventListener('click', () => {
      removeVariant(f, dialogChar, i);
      persist(); renderDialog(); renderGrid(); showChar();
    });
  });
}

$('gd-add').addEventListener('click', () => {
  $('glyph-dialog').close();
  commit();
  cap.mode = 'single';
  cap.single = dialogChar;
  showChar();
  $('pad').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

/* ---------- Tafelbild per KI ---------- */

const PAPER_NAMES = { liniert: 'lined', kariert: 'grid', blanko: 'blank', lined: 'lined', grid: 'grid', blank: 'blank' };

$('ki-prompt').textContent = KI_PROMPT;

// Tafelbild und Aufgaben teilen sich einen Reiter. Vorher fragt die Seite, was auf dem Foto ist.
const MODE_LABELS = { tafel: 'Tafelbild', aufgabe: 'Aufgabe lösen' };
function setBoardMode(mode) {
  settings.boardMode = MODE_LABELS[mode] ? mode : null;
  saveSettings(settings);
  const m = settings.boardMode;
  $('board-choose').hidden = !!m;
  $('mode-head').hidden = !m;
  $('mode-tafel').hidden = m !== 'tafel';
  $('mode-aufgabe').hidden = m !== 'aufgabe';
  if (m) $('mode-label').textContent = MODE_LABELS[m];
}
document.querySelectorAll('.choice[data-mode]').forEach((b) => b.addEventListener('click', () => setBoardMode(b.dataset.mode)));
$('mode-change').addEventListener('click', () => setBoardMode(null));

function openBoard() {
  if (!$('ki-json').value) $('ki-json').value = settings.kiJson || '';
  if (!$('hw-json').value) $('hw-json').value = settings.aufgabenJson || '';
  setBoardMode(settings.boardMode);
}

$('ki-json').addEventListener('input', () => { $('ki-status').textContent = ''; });

$('ki-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(KI_PROMPT);
    $('ki-status').textContent = 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein und schick danach die Bilder.';
  } catch {
    $('ki-prompt').closest('details').open = true;
    const r = document.createRange();
    r.selectNodeContents($('ki-prompt'));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    $('ki-status').textContent = 'Kopieren ging nicht automatisch. Der Prompt ist markiert, kopiere ihn von Hand.';
  }
});

$('ki-share').addEventListener('click', () => deliver(new Blob([KI_PROMPT], { type: 'text/plain' }), 'Spickr-KI-Prompt.txt'));

$('ki-paste').addEventListener('click', async () => {
  try {
    $('ki-json').value = await navigator.clipboard.readText();
    $('ki-status').textContent = '';
  } catch {
    $('ki-status').textContent = 'Kein Zugriff auf die Zwischenablage. Füge den Text mit langem Tippen ins Feld ein.';
  }
});

$('ki-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) $('ki-json').value = await file.text();
});

$('ki-example').addEventListener('click', () => {
  $('ki-json').value = JSON.stringify(KI_EXAMPLE, null, 2);
  $('ki-status').textContent = 'Beispiel geladen. Tippe auf „Seiten erzeugen“.';
});

$('ki-go').addEventListener('click', () => {
  let doc;
  try {
    doc = parseSceneText($('ki-json').value);
  } catch (err) {
    $('ki-status').textContent = 'Das klappt so nicht: ' + err.message + ' Kopiere die ganze Antwort der KI oder bitte sie, nur gültiges JSON zu schicken.';
    return;
  }
  if (dirty && !confirm('Deine Änderungen auf den Seiten gehen verloren. Fortfahren?')) return;
  settings.kiJson = $('ki-json').value;
  settings.source = 'ki';
  if (doc.ausrichtung === 'quer' || doc.ausrichtung === 'hoch') settings.orientation = doc.ausrichtung;
  if (PAPER_NAMES[doc.papier]) settings.paper = PAPER_NAMES[doc.papier];
  dirty = false;
  saveSettings(settings);
  syncTextControls();
  const { pages } = sceneInfo(doc);
  $('ki-status').textContent = `${pages} ${pages === 1 ? 'Seite' : 'Seiten'} aus der KI-Datei.`;
  show('text');
});

/* ---------- Arbeitsblatt per KI ---------- */

let sheet = [];          // geladene Seiten des Arbeitsblatts (Hintergründe)
let sheetReady = false;  // erst nach dem Wiederherstellen aus IndexedDB

$('ws-prompt').textContent = KI_BLATT_PROMPT;
document.querySelectorAll('.app-version').forEach((el) => { el.textContent = window.HS_VERSION || '?'; });

function openSheet() {
  if (!$('ws-json').value) $('ws-json').value = settings.blattJson || '';
}

function renderSheetThumbs() {
  const box = $('ws-thumbs');
  box.querySelectorAll('img').forEach((im) => URL.revokeObjectURL(im.src));
  box.innerHTML = '';
  sheet.forEach((p, i) => {
    const fig = document.createElement('figure');
    const im = document.createElement('img');
    im.src = thumbURL(p);
    fig.append(im, `Seite ${i + 1}`);
    box.appendChild(fig);
  });
  $('ws-load-status').textContent = sheet.length ? `${sheet.length} ${sheet.length === 1 ? 'Seite' : 'Seiten'} geladen. Schick der KI dieselben Dateien in derselben Reihenfolge.` : 'Noch kein Arbeitsblatt geladen.';
}

async function setSheet(pages) {
  sheet = pages;
  renderSheetThumbs();
  await saveWorksheet(pages);
}

restoreWorksheet().then((pages) => {
  sheet = pages;
  sheetReady = true;
  renderSheetThumbs();
  if (settings.source === 'blatt' && settings.view === 'text') generate(false);
});

$('ws-files').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  try {
    const pages = await loadWorksheetFiles(files, (msg) => { $('ws-load-status').textContent = msg; });
    // Weitere Dateien ergänzen das Blatt, wenn eine PDF nur teilweise geladen wurde.
    const add = sheet.partial ? sheet.concat(pages) : pages;
    add.partial = !!pages.warning;
    await setSheet(add);
    if (pages.warning) $('ws-load-status').textContent = pages.warning;
  } catch (err) {
    console.error(err);
    $('ws-load-status').textContent = 'Laden fehlgeschlagen: ' + (err.message || err);
  }
});

$('ws-clear').addEventListener('click', async () => {
  await setSheet([]);
  if (settings.source === 'blatt') { settings.source = 'text'; saveSettings(settings); syncTextControls(); }
});

$('ws-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(KI_BLATT_PROMPT);
    $('ws-status').textContent = 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein und schick danach das Arbeitsblatt.';
  } catch {
    $('ws-prompt').closest('details').open = true;
    const r = document.createRange();
    r.selectNodeContents($('ws-prompt'));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    $('ws-status').textContent = 'Kopieren ging nicht automatisch. Der Prompt ist markiert, kopiere ihn von Hand.';
  }
});
$('ws-share').addEventListener('click', () => deliver(new Blob([KI_BLATT_PROMPT], { type: 'text/plain' }), 'Spickr-Arbeitsblatt-Prompt.txt'));

$('ws-paste').addEventListener('click', async () => {
  try { $('ws-json').value = await navigator.clipboard.readText(); $('ws-status').textContent = ''; } catch {
    $('ws-status').textContent = 'Kein Zugriff auf die Zwischenablage. Füge den Text mit langem Tippen ins Feld ein.';
  }
});
$('ws-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) $('ws-json').value = await file.text();
});
$('ws-example').addEventListener('click', async () => {
  await setSheet([await makeDemoSheet()]);
  $('ws-json').value = JSON.stringify(KI_BLATT_EXAMPLE, null, 2);
  $('ws-status').textContent = 'Beispielblatt und Beispielantwort geladen. Tippe auf „Blatt ausfüllen“.';
});

$('ws-go').addEventListener('click', () => {
  let doc;
  try {
    doc = parseWorksheetText($('ws-json').value);
  } catch (err) {
    $('ws-status').textContent = 'Das klappt so nicht: ' + err.message + ' Kopiere die ganze Antwort der KI oder bitte sie, nur gültiges JSON zu schicken.';
    return;
  }
  if (!sheet.length) {
    $('ws-status').textContent = 'Lade zuerst das Arbeitsblatt (Schritt 1).';
    return;
  }
  if (dirty && !confirm('Deine Änderungen auf den Seiten gehen verloren. Fortfahren?')) return;
  settings.blattJson = $('ws-json').value;
  settings.source = 'blatt';
  dirty = false;
  saveSettings(settings);
  syncTextControls();
  const n = doc.seiten.reduce((a, s) => a + s.eintraege.length, 0);
  $('ws-status').textContent = `${n} Einträge auf ${sheet.length} ${sheet.length === 1 ? 'Seite' : 'Seiten'}.`;
  show('text');
});

/* ---------- Aufgaben per KI ---------- */

$('hw-prompt').textContent = KI_AUFGABEN_PROMPT;
$('hw-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(KI_AUFGABEN_PROMPT);
    $('hw-status').textContent = 'Prompt kopiert. Füge ihn in einen neuen KI-Chat ein und schick danach die Aufgaben.';
  } catch {
    $('hw-prompt').closest('details').open = true;
    const r = document.createRange();
    r.selectNodeContents($('hw-prompt'));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    $('hw-status').textContent = 'Kopieren ging nicht automatisch. Der Prompt ist markiert, kopiere ihn von Hand.';
  }
});
$('hw-share').addEventListener('click', () => deliver(new Blob([KI_AUFGABEN_PROMPT], { type: 'text/plain' }), 'Spickr-Aufgaben-Prompt.txt'));
$('hw-paste').addEventListener('click', async () => {
  try { $('hw-json').value = await navigator.clipboard.readText(); $('hw-status').textContent = ''; } catch {
    $('hw-status').textContent = 'Kein Zugriff auf die Zwischenablage. Füge den Text mit langem Tippen ins Feld ein.';
  }
});
$('hw-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) $('hw-json').value = await file.text();
});
$('hw-example').addEventListener('click', () => {
  $('hw-json').value = JSON.stringify(KI_AUFGABEN_EXAMPLE, null, 2);
  $('hw-status').textContent = 'Beispiel geladen. Tippe auf „Lösung schreiben“.';
});
$('hw-go').addEventListener('click', () => {
  let doc;
  try {
    doc = parseSceneText($('hw-json').value);
  } catch (err) {
    $('hw-status').textContent = 'Das klappt so nicht: ' + err.message + ' Kopiere die ganze Antwort der KI oder bitte sie, nur gültiges JSON zu schicken.';
    return;
  }
  if (dirty && !confirm('Deine Änderungen auf den Seiten gehen verloren. Fortfahren?')) return;
  settings.aufgabenJson = $('hw-json').value;
  settings.source = 'aufgabe';
  if (doc.ausrichtung === 'quer' || doc.ausrichtung === 'hoch') settings.orientation = doc.ausrichtung;
  if (PAPER_NAMES[doc.papier]) settings.paper = PAPER_NAMES[doc.papier];
  dirty = false;
  saveSettings(settings);
  syncTextControls();
  $('hw-status').textContent = '';
  show('text');
});

/* ---------- Text & Export ---------- */

let dirty = false;      // true, sobald jemand im Ergebnis radiert oder schreibt
let current = null;     // { pages, lines, locked }
// Ohne Anmeldung oder ohne Versuche zeigt die Vorschau nur eine Druckschrift, unscharf.
const printFont = makePrintFont();
const editor = new Editor($('pages'), {
  getPen: () => ({ w: PEN_EM * settings.penScale * settings.size, c: settings.color }),
  onEdit: () => { dirty = true; },
});

const controls = [
  ['t-size', 'size', (v) => `${v} pt`],
  ['t-lh', 'lineHeight', (v) => Number(v).toFixed(2)],
  ['t-ls', 'letterSpacing', (v) => Number(v).toFixed(2)],
  ['t-ws', 'wordSpacing', (v) => Number(v).toFixed(2)],
  ['t-var', 'variation', (v) => `${Math.round(v * 100)} %`],
  ['t-pen', 'penScale', (v) => `${Math.round(v * 100)} %`],
  ['t-linew', 'lineWidth', (v) => `${Number(v).toFixed(2)} pt`],
  ['t-grid', 'gridSize', (v) => `${Number(v).toFixed(1)} mm`],
];
const labelIds = { size: 'v-size', lineHeight: 'v-lh', letterSpacing: 'v-ls', wordSpacing: 'v-ws', variation: 'v-var', penScale: 'v-pen', lineWidth: 'v-linew', gridSize: 'v-grid' };

for (const [id, key, fmt] of controls) {
  const el = $(id);
  el.value = settings[key];
  $(labelIds[key]).textContent = fmt(settings[key]);
  el.addEventListener('input', () => {
    settings[key] = Number(el.value);
    $(labelIds[key]).textContent = fmt(settings[key]);
    changed();
  });
}
/* ---------- Tipp-Knöpfe: Schriftgröße, Linienzahl, Linienstärke ---------- */

const MM_PT = 72 / 25.4;
const STRENGTHS = [[0.25, 'hauchdünn'], [0.35, 'dünn'], [0.5, 'normal'], [0.75, 'kräftig'], [1, 'dick'], [1.5, 'sehr dick']];

// Setzt einen Wert, hält den Regler unter „Feinheiten“ gleich und erzeugt neu.
function setValue(key, v) {
  settings[key] = v;
  const c = controls.find((x) => x[1] === key);
  if (c) { $(c[0]).value = v; $(labelIds[key]).textContent = c[2](v); }
  changed();
}

// Wie viele Linien auf eine Seite passen (liniertes Papier, wie paperLines rechnet).
function pageHeight() {
  const f = PAGE_FORMATS[settings.pageFormat] || PAGE_FORMATS.goodnotes;
  return settings.orientation === 'quer' ? f.w : f.h;
}
function usableHeight() { return pageHeight() - 2 * settings.margin - settings.size; }
function lineCount() { return Math.floor(usableHeight() / (settings.size * settings.lineHeight) + 1e-6) + 1; }
function nearestStrength() {
  let best = 0;
  STRENGTHS.forEach(([v], i) => { if (Math.abs(v - settings.lineWidth) < Math.abs(STRENGTHS[best][0] - settings.lineWidth)) best = i; });
  return best;
}

function syncSteppers() {
  const custom = !!(settings.customOn && settings.customPaper);
  const grid = settings.paper === 'grid';
  $('t-lines-row').hidden = custom || settings.paper === 'blank';
  $('st-size').querySelector('b').textContent = `${settings.size} pt`;
  $('st-lines').querySelector('small').textContent = grid ? 'Kästchen' : 'Linien';
  $('st-lines').querySelector('b').textContent = grid ? `${String(settings.gridSize).replace('.', ',')} mm` : String(lineCount());
  $('st-linew').querySelector('b').textContent = STRENGTHS[nearestStrength()][1];
  const [minus, plus] = $('st-lines').querySelectorAll('button');
  minus.setAttribute('aria-label', grid ? 'Kleinere Kästchen' : 'Weniger Linien');
  plus.setAttribute('aria-label', grid ? 'Größere Kästchen' : 'Mehr Linien');
}

function stepper(id, fn) {
  $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { fn(Number(b.dataset.d)); syncSteppers(); }));
}
stepper('st-size', (d) => {
  const lines = settings.paper === 'lined' ? lineCount() : 0;
  const size = Math.min(72, Math.max(10, settings.size + d));
  if (size === settings.size) return;
  settings.size = size;
  // Bei liniertem Papier bleibt die Zahl der Linien gleich, nur die Schrift wird größer oder kleiner.
  if (lines > 1) settings.lineHeight = Math.min(3, Math.max(1.1, usableHeight() / (lines - 1) / size));
  setValue('lineHeight', Math.floor(settings.lineHeight * 1000) / 1000);
  setValue('size', size);
});
stepper('st-lines', (d) => {
  if (settings.paper === 'grid') {
    setValue('gridSize', Math.min(15, Math.max(3, settings.gridSize + d * 0.5)));
    return;
  }
  // Mehr Linien heißt kleinerer Abstand. Passt die Schrift nicht mehr dazwischen, wird sie kleiner.
  const n = Math.max(2, lineCount() + d);
  let lh = usableHeight() / (n - 1) / settings.size;
  if (lh < 1.1) {
    // Größte Schrift, bei der n Linien mit mindestens 1,1-fachem Abstand auf die Seite passen.
    const size = Math.max(10, Math.floor((pageHeight() - 2 * settings.margin) / (1 + (n - 1) * 1.1)));
    if (size >= settings.size) return;
    settings.size = size;
    lh = usableHeight() / (n - 1) / size;
    setValue('size', size);
  }
  if (lh > 3) return;
  setValue('lineHeight', Math.floor(Math.max(1.1, lh) * 1000) / 1000);
});
stepper('st-linew', (d) => {
  const i = Math.min(STRENGTHS.length - 1, Math.max(0, nearestStrength() + d));
  setValue('lineWidth', STRENGTHS[i][0]);
});

function syncTextControls() {
  const ki = settings.source !== 'text';
  const blatt = settings.source === 'blatt';
  $('t-source').value = settings.source;
  $('t-text-wrap').hidden = ki;
  $('t-ki-info').hidden = !ki;
  // Beim Arbeitsblatt bestimmt das Blatt Format und Papier.
  for (const id of ['t-format-wrap', 't-orient-wrap', 't-paper-wrap']) $(id).hidden = blatt;
  $('t-orient').value = settings.orientation;
  $('t-paper').value = settings.paper;
  if (typeof syncSegments === 'function') syncSegments();
}
$('t-source').addEventListener('change', () => {
  settings.source = $('t-source').value;
  if (settings.source === 'ki' && !settings.kiJson) {
    settings.source = 'text';
    alert('Es gibt noch keine KI-Datei. Füge sie zuerst unter „Tafel & Aufgaben“ ein.');
    settings.boardMode = 'tafel';
    show('board');
    return;
  }
  if (settings.source === 'aufgabe' && !settings.aufgabenJson) {
    settings.source = 'text';
    alert('Es gibt noch keine Lösung. Füge die Antwort der KI zuerst unter „Tafel & Aufgaben“ ein.');
    show('homework');
    return;
  }
  if (settings.source === 'blatt' && (!settings.blattJson || !sheet.length)) {
    settings.source = 'text';
    alert('Lade zuerst unter „Arbeitsblatt“ ein Blatt und die Antwort der KI.');
    show('sheet');
    return;
  }
  syncTextControls();
  changed();
});
$('t-orient').addEventListener('change', () => { settings.orientation = $('t-orient').value; changed(); });
$('t-text').value = settings.text;
$('t-text').addEventListener('input', () => { settings.text = $('t-text').value; changed(); });
$('t-color').value = settings.color;
$('t-color').addEventListener('input', () => { settings.color = $('t-color').value; changed(); });
$('t-format').value = settings.pageFormat;
$('t-format').addEventListener('change', () => { settings.pageFormat = $('t-format').value; changed(); });
$('t-paper').value = settings.paper;
$('t-paper').addEventListener('change', () => { settings.paper = $('t-paper').value; changed(); });
$('t-linecolor').value = settings.lineColor;
$('t-linecolor').addEventListener('change', () => { settings.lineColor = $('t-linecolor').value; changed(); });

// Blatt-Vorlagen: so sieht das Standardpapier in der jeweiligen App aus.
const PRESETS = {
  notability: { pageFormat: 'letter', lineColor: 'blue' },
  goodnotes: { pageFormat: 'goodnotes', lineColor: 'gray' },
};
function syncSegments() {
  const custom = !!(settings.customOn && settings.customPaper);
  document.querySelectorAll('#t-preset [data-preset]').forEach((b) => {
    const p = PRESETS[b.dataset.preset];
    b.classList.toggle('on', b.dataset.preset === 'custom' ? custom : !custom && p.pageFormat === settings.pageFormat && p.lineColor === settings.lineColor);
  });
  document.querySelectorAll('#t-paper-seg [data-paper]').forEach((b) => b.classList.toggle('on', b.dataset.paper === settings.paper));
  $('t-custom-row').hidden = !custom;
  $('t-paper-row').hidden = custom;
  if (custom) {
    const arten = { blank: 'blanko', lined: 'liniert', grid: 'kariert', dots: 'Punkte' };
    const cp = settings.customPaper;
    $('t-custom-desc').textContent = `${cp.app !== 'andere' ? cp.app + ', ' : ''}${arten[cp.art]}`;
  }
}
const editCustomPaper = () => openPaperStyle(() => settings.customPaper || null, (p) => {
  settings.customPaper = p;
  settings.customOn = !!p;
  syncSegments();
  changed();
});
$('t-custom-edit').addEventListener('click', editCustomPaper);
document.querySelectorAll('#t-preset [data-preset]').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.preset === 'custom') {
    if (!settings.customPaper) { editCustomPaper(); return; }
    settings.customOn = true;
    syncSegments();
    changed();
    return;
  }
  settings.customOn = false;
  Object.assign(settings, PRESETS[b.dataset.preset]);
  $('t-format').value = settings.pageFormat;
  $('t-linecolor').value = settings.lineColor;
  syncSegments();
  changed();
}));
document.querySelectorAll('#t-paper-seg [data-paper]').forEach((b) => b.addEventListener('click', () => {
  settings.paper = b.dataset.paper;
  $('t-paper').value = settings.paper;
  syncSegments();
  changed();
}));
['t-format', 't-linecolor'].forEach((id) => $(id).addEventListener('change', syncSegments));
syncSegments();
syncSteppers();
$('t-font').addEventListener('change', () => { settings.activeId = $('t-font').value; changed(); });
$('t-shuffle').addEventListener('click', () => { settings.seed = Math.floor(Math.random() * 1e9); generate(true); });
$('t-generate').addEventListener('click', () => generate(true));

let changeTimer = 0;
function changed() {
  if (typeof syncSteppers === 'function') syncSteppers();
  saveSettings(settings);
  if (dirty) {
    $('t-generate').textContent = 'Neu erzeugen';
    return;
  }
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => generate(false), 250);
}

function openText() {
  const sel = $('t-font');
  sel.innerHTML = '';
  for (const f of fonts) {
    const o = document.createElement('option');
    o.value = f.id;
    o.textContent = f.name;
    sel.appendChild(o);
  }
  sel.value = settings.activeId;
  syncTextControls();
  selectTool('hand');
  if (!current || !dirty) generate(false);
  else editor.resizeAll();
}

// Sperrt oder entsperrt die Vorschau. Gibt die Schrift zurück, mit der gesetzt wird.
function applyLock(lock) {
  const sel = $('t-font');
  sel.disabled = !!lock;
  if (lock) {
    if (![...sel.options].some((o) => o.value === printFont.id)) {
      const o = document.createElement('option');
      o.value = printFont.id;
      o.textContent = 'Druckschrift';
      sel.appendChild(o);
    }
    sel.value = printFont.id;
  } else {
    sel.querySelector(`option[value="${printFont.id}"]`)?.remove();
    sel.value = settings.activeId;
  }
  $('t-lock').hidden = !lock;
  $('t-lock').textContent = lock || '';
  $('pages').classList.toggle('locked', !!lock);
  document.querySelectorAll('.tool:not([data-tool="hand"]), #ed-undo, #ed-delete').forEach((b) => { b.disabled = !!lock; });
  if (lock) selectTool('hand');
  return lock ? printFont : activeFont();
}

// Anmeldung oder Versuche haben sich geändert.
// Dokumente, für die schon ein Versuch bezahlt ist. Weitere Formate desselben Dokuments sind frei.
const paidDocs = new WeakSet();

// Wasserzeichen, bis das Dokument exportiert ist (dann ist der Versuch bezahlt). Unbegrenzte Konten sehen keins.
function updateWatermark() {
  editor.setWatermark(!hasUnlimited() && !(current && paidDocs.has(current)));
}

document.addEventListener('spickr-auth', () => {
  updateWatermark();
  if (settings.view !== 'text') return;
  const lock = previewLock();
  // Ein schon bezahltes Dokument bleibt sichtbar, bis etwas Neues erzeugt wird.
  if (current && paidDocs.has(current) && !current.locked) { if (!lock) applyLock(null); return; }
  if (!!lock === !!current?.locked && !(lock && dirty)) { applyLock(lock); return; }
  dirty = false;
  generate(false);
});

function generate(byUser) {
  const lock = previewLock();
  const f = applyLock(lock);
  if (dirty && byUser && !confirm('Deine Änderungen auf den Seiten gehen beim Neu-Erzeugen verloren. Fortfahren?')) return;
  dirty = false;
  setPageFormat(settings.pageFormat, settings.orientation);
  setPaperStyle(settings.lineColor, settings.lineWidth);
  // Eigenes Blatt (paperstyle.js): Seitengröße, Linien und Farben aus der Messung der KI.
  const cp = settings.customOn && settings.customPaper && settings.source !== 'blatt' ? settings.customPaper : null;
  let opts = styledOptions(f, settings);
  if (cp) {
    const sz = paperSize(cp);
    const quer = settings.orientation === 'quer';
    setPageSize(quer ? sz.h : sz.w, quer ? sz.w : sz.h);
    setPaperStyle(cp.linienfarbe, cp.staerke, cp.papierfarbe);
    opts = customPaperOptions(cp, opts, PAGE.w, PAGE.h);
  }
  $('t-generate').textContent = 'Erzeugen';
  const warn = $('t-warn');
  if (!f || !Object.keys(f.glyphs).length) {
    current = { pages: [], lines: [] };
    editor.setDoc([], []);
    warn.hidden = false;
    warn.textContent = 'Diese Schrift hat noch keine Buchstaben. Schreib zuerst das Alphabet.';
    return;
  }
  let result;
  current = null;
  if (settings.source === 'blatt') {
    if (!sheetReady) return; // wird nach dem Wiederherstellen erneut aufgerufen
    if (!sheet.length) {
      editor.setDoc([], []);
      warn.hidden = false;
      warn.textContent = 'Das Arbeitsblatt fehlt. Lade es unter „Arbeitsblatt“ neu.';
      return;
    }
    try {
      const doc = parseWorksheetText(settings.blattJson);
      const r0 = Math.min(2, Math.max(0.5, sheet[0].ph / sheet[0].pw));
      setPageSize(595.28, Math.round(595.28 * r0 * 100) / 100);
      result = layoutWorksheet(doc, f, styledOptions(f, settings), sheet);
      result.title = doc.titel || 'Arbeitsblatt';
      result.noPaper = true;
      $('t-ki-info').textContent = `Arbeitsblatt „${result.title}“: ${result.pages.length} ${result.pages.length === 1 ? 'Seite' : 'Seiten'}. Ändern kannst du alles unter „Arbeitsblatt“.`;
    } catch (err) {
      console.error(err);
      editor.setDoc([], []);
      warn.hidden = false;
      warn.textContent = 'KI-Datei fehlerhaft: ' + (err.message || err);
      return;
    }
  } else if (settings.source === 'ki' || settings.source === 'aufgabe') {
    try {
      const hw = settings.source === 'aufgabe';
      const doc = parseSceneText(hw ? settings.aufgabenJson : settings.kiJson);
      result = layoutScene(doc, f, opts);
      $('t-ki-info').textContent = `„${doc.titel || (hw ? 'Aufgaben' : 'Tafelbild')}“: ${result.pages.length} ${result.pages.length === 1 ? 'Seite' : 'Seiten'}. Ändern kannst du die Datei unter „Tafel & Aufgaben“.`;
      result.title = doc.titel;
    } catch (err) {
      console.error(err);
      editor.setDoc([], []);
      warn.hidden = false;
      warn.textContent = 'KI-Datei fehlerhaft: ' + (err.message || err);
      return;
    }
  } else {
    result = layout(settings.text, f, opts);
  }
  const { pages, missing } = result;
  const lines = result.noPaper ? [] : cp ? customPaperLines(cp, PAGE.w, PAGE.h) : paperLines(settings.paper, opts);
  current = { pages, lines, title: result.title, locked: !!lock };
  updateWatermark();
  editor.setDoc(pages, lines);
  warn.hidden = !missing.length;
  warn.textContent = missing.length ? `Fehlende Zeichen (bleiben leer): ${missing.join(' ')}` : '';
}

function selectTool(tool) {
  document.querySelectorAll('.tool').forEach((x) => x.classList.toggle('active', x.dataset.tool === tool));
  editor.setTool(tool);
}
document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool)));
selectTool('hand');
$('ed-undo').addEventListener('click', () => editor.undo());
$('ed-delete').addEventListener('click', () => editor.deleteSelection());

function exportTitle() {
  if (settings.source !== 'text' && current?.title) return String(current.title).trim().slice(0, 40);
  return (settings.text.split('\n').find((l) => l.trim()) || 'Spickr').trim().slice(0, 40);
}

// Erste Seite als Vorschaubild für GoodNotes und Notability.
async function thumbnail(type) {
  const c = document.createElement('canvas');
  const scale = 640 / PAGE.w;
  c.width = Math.round(PAGE.w * scale);
  c.height = Math.round(PAGE.h * scale);
  drawPage(c.getContext('2d'), current.pages[0], current.lines, scale);
  const blob = await canvasBlob(c, type, 0.85);
  return new Uint8Array(await blob.arrayBuffer());
}

// GoodNotes zeigt PDF-Punkte 11/6-fach (132 ppi / 72). Abgelesen an der Papier-PDF aus GoodNotes (455,04 pt für 834,24).
const GOODNOTES_PDF_SCALE = 6 / 11;


async function exportAs(kind) {
  if (!current?.pages.length) { alert('Es gibt noch nichts zu exportieren.'); return; }
  const lock = previewLock();
  if (lock) { alert(lock); return; }
  if (current.locked) { generate(false); return; } // Sperre gerade aufgehoben: erst in deiner Schrift neu setzen
  const doc = current;
  if (!paidDocs.has(doc)) {
    // Vorher eintragen: useAttempt meldet den neuen Stand sofort, und das letzte Dokument soll dabei sichtbar bleiben.
    paidDocs.add(doc);
    if (!(await useAttempt())) { paidDocs.delete(doc); generate(false); return; }
    updateWatermark();
  }
  const title = exportTitle();
  const base = safeFileName(title);
  try {
    if (kind === 'goodnotes') {
      // Mit Hintergrund (Arbeitsblatt) braucht jede Seite ihr eigenes Papier.
      const paperPdf = current.pages.some((p) => p.bg)
        ? current.pages.map((p) => buildPdf([{ strokes: [], bg: p.bg }], current.lines, { title: 'Papier', scale: GOODNOTES_PDF_SCALE }))
        : buildPdf([{ strokes: [] }], current.lines, { title: 'Papier', scale: GOODNOTES_PDF_SCALE });
      const bytes = buildGoodnotes(current.pages, {
        title,
        paperPdf,
        paperName: `Spickr_${settings.paper}`,
        thumbnailJpg: await thumbnail('image/jpeg'),
      });
      await deliver(new Blob([bytes], { type: 'application/octet-stream' }), `${base}.goodnotes`);
    } else if (kind === 'notability') {
      const pdfBytes = buildPdf(current.pages.map((p) => ({ strokes: [], bg: p.bg })), current.lines, { title: 'Papier' });
      const bytes = await buildNotabilityFile(current.pages, { name: title, thumbnailPng: await thumbnail('image/png'), pdfBytes });
      await deliver(new Blob([bytes], { type: 'application/octet-stream' }), `${notePackageName(title)}.note`);
    } else {
      const bytes = buildPdf(current.pages, current.lines, { editable: kind === 'ink', title });
      await deliver(new Blob([bytes], { type: 'application/pdf' }), `${base}${kind === 'ink' ? '-striche' : ''}.pdf`);
    }
    selectTool('hand');
  } catch (err) {
    console.error(err);
    alert('Export fehlgeschlagen: ' + (err.message || err));
  }
}
$('ex-goodnotes').addEventListener('click', () => exportAs('goodnotes'));
$('ex-notability').addEventListener('click', () => exportAs('notability'));
$('ex-pdf-ink').addEventListener('click', () => exportAs('ink'));
$('ex-pdf').addEventListener('click', () => exportAs('flat'));

/* ---------- Start ---------- */

const fromHash = { handschrift: settings.hsView || 'fonts', probeklausuren: 'exam', karteikarten: 'cards' }[location.hash.slice(1)];
show(fromHash || (HS_VIEWS.concat(['home', 'exam', 'cards', 'homework']).includes(settings.view) ? settings.view : 'home'));
