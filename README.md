# Handschrift

Du schreibst das deutsche Alphabet ein-, zwei- oder dreimal mit dem Apple Pencil. Die App setzt danach jeden eingetippten Text in deiner Handschrift und gibt ihn als PDF aus. Jeder Durchgang liefert pro Buchstabe eine weitere Variante. Die App wechselt zwischen diesen Varianten, damit zwei „e“ im selben Wort nicht identisch aussehen.

Das hier ist der erste Prototyp als Web-App. Später soll daraus eine native App für iPadOS 16 werden.

Live-Version: https://iamioo.github.io/handschrift/

## Was der Prototyp kann

1. Alphabet schreiben: A bis Z, Ä, Ö, Ü, a bis z, ä, ö, ü und ß. Zahlen und Satzzeichen lassen sich zuschalten. Ein Schreibfeld mit Grund-, Mittel- und Oberlinie zeigt, wo der Buchstabe hingehört. Stiftdruck fließt in die Strichbreite ein, und sobald der Pencil einmal benutzt wurde, ignoriert das Feld den Handballen.
2. Mehrere Durchgänge: Jeder Durchgang ergänzt eine Variante pro Zeichen. In der Übersicht kannst du einzelne Varianten löschen oder gezielt neue schreiben.
3. Testschrift: Unter „Schriften“ legt „Testschrift hinzufügen“ eine fertige Schrift mit drei Varianten pro Zeichen an. Damit kannst du Textsatz und Export ausprobieren, ohne vorher selbst zu schreiben.
4. Vorlage zum Nachschreiben: Die App erzeugt eine PDF mit Kästchen, in denen jedes Zeichen hellgrau vorgedruckt ist. Du öffnest sie in GoodNotes oder Notability, schreibst alles mit schwarzem Stift nach, exportierst die Notiz (.goodnotes oder .note) und importierst sie wieder. Jedes Kästchen wird eine Variante, und die App übernimmt die Strichdicke deines Stifts. Welche Zeichen in der Vorlage stehen, legst du unter „Schriften“ fest. Zusätzlich hakst du Pakete an: Mathe, Griechisch, Chemie, Physik sowie Pfeile und Zeichen. Zeichen, die die PDF-Schrift nicht kennt (griechische Buchstaben, Pfeile), zeichnet die Vorlage grau vor. Mit „Nur Zeichen, die dieser Schrift noch fehlen“ erweiterst du eine fertige Schrift: Die Vorlage enthält dann nur die neuen Zeichen, und du importierst sie in dieselbe Schrift.
5. Tafelbilder per KI: Unter „Tafelbild“ kopierst du einen fertigen Prompt in einen Chat mit ChatGPT, Claude oder Gemini und schickst danach Fotos oder Screenshots von Tafel, Whiteboard oder Beamer. Die KI antwortet mit einer JSON-Datei, die du in der App einfügst. Die App schreibt daraus Seiten in deiner Handschrift, samt Unterstreichungen, Textmarker, Kästen, eingekreisten Wörtern, Tabellen und Spalten. Skizzen zeichnet sie mit Pfeilen (auch gebogen), Kreisen, Rechtecken, Rauten, geschweiften Klammern, Wellenlinien, Zahlenstrahlen, Balken- und Kreisdiagrammen. Für Graphen gibt die KI nur die Funktion an (etwa „0,5x² − 1“), und die App rechnet die Kurve im Koordinatensystem selbst aus. Die KI legt selbst fest, ob es eine Seite, eine Doppelseite oder mehr wird, und wählt bei breiten Tafeln das Querformat. Symbole wie →, ≈, ², ₂, π oder ∑ zeichnet die App selbst, falls sie in deiner Schrift fehlen.
6. Arbeitsblätter per KI: Unter „Arbeitsblatt“ lädst du Fotos, Screenshots oder eine PDF eines Arbeitsblatts. Du kopierst den Prompt in einen KI-Chat und schickst dieselben Seiten hinterher. Die KI löst die Aufgaben und antwortet mit einer JSON-Datei, die sagt, was wohin kommt: Text auf Linien und in Lücken, Kreuze in Kästchen, Kreise um Antworten, Verbindungslinien, Unterstreichungen, Markierungen und Skizzen bis hin zu Graphen. Die App legt das Blatt als Hintergrund unter die Seite und schreibt alles in deiner Handschrift darauf. Das Blatt landet in allen Exporten. PDFs liest die App mit pdf.js (liegt in `js/vendor/pdfjs`, Apache-2.0-Lizenz).
7. Aufgaben per KI: Unter „Aufgaben“ gibt es einen Prompt für Textaufgaben, Buchaufgaben und alles, was kein Arbeitsblatt ist. Die KI löst die Aufgaben und schreibt sie wie im Schulheft auf, mit Überschrift, Rechenweg, Antwortsatz und Skizzen. Die App setzt das auf liniertes oder kariertes Papier.
8. Mathe im Text: Brüche schreibt die App mit Zähler, Bruchstrich und Nenner (`\\frac{3}{4}`, auch ½ oder ¾). Wurzeln mit Strich (`\\sqrt{x}`), Hochzahlen (`x^{n+1}`) und Indizes (`x_{1}`) gehen ebenfalls. Gängige LaTeX-Befehle wie `\\cdot`, `\\le` oder `\\pi` wandelt sie in Zeichen um. Eine Zeile mit Bruch belegt zwei Heftzeilen.
10. Probeklausuren per KI: Fach, Klasse, Dauer, Schwierigkeit und Thema eintragen, Prompt kopieren und in einen KI-Chat einfügen. Die KI antwortet mit einer Klausur als JSON (offene Aufgaben, Auswahl, Mehrfachauswahl, wahr oder falsch, Teilaufgaben). Spickr zeigt sie zum Lösen mit Timer an, bewertet Auswahlaufgaben selbst und zeigt bei offenen Aufgaben Musterlösung und Erwartungshorizont zum Selbstbewerten. Am Ende steht eine Note.
11. Karteikarten per KI: Der Prompt liefert einen Stapel als JSON. Spickr zeigt die Karten zum Umdrehen, „Gewusst“ schiebt eine Karte ein Fach weiter, „Nochmal“ legt sie ans Ende der Runde. Stapel lassen sich bearbeiten und als `.karteikarten.json` herunterladen. Klausuren und Stapel liegen im Browser-Speicher des Geräts.
12. Material für die KI: Bei Probeklausuren fotografierst oder scannst du alte Klassenarbeiten derselben Lehrkraft, den Lehrplan und Hefteinträge. Lehrplan und Hinweise der Lehrkraft gehen auch als Text. Der Prompt sagt der KI, welcher Anhang was ist, und lässt sie den Stil der Lehrkraft übernehmen. Bei Karteikarten gibt es einen Modus „Vokabeln“: Fotos von Vokabelseiten werden zu je einer Karte pro Vokabel. Auf dem iPad schickt „An KI-App senden“ Prompt und Fotos über das Teilen-Menü direkt an ChatGPT, Claude oder Gemini.
13. Aktion in der Testphase: In `src/lib.js` legt `PROMO` fest, wie viele kostenlose Versuche es pro Tag gibt (gerade 5 statt 3) und bis wann (`until`, z. B. "2027-01-31", oder `null` für offen). Solange die Aktion läuft, zeigt die Seite einmal am Tag ein Pop-up dazu.
14. Feedback: Der Knopf „Feedback“ oben, in der FAQ und in der Fußzeile öffnet ein Formular für Fehler, Ideen und Lob. Der Worker schickt die Nachricht an einen Discord-Kanal. Die Webhook-Adresse liegt als Secret `DISCORD_WEBHOOK` im Worker und nie im Code, weil das Repo öffentlich ist. Einrichten: Cloudflare-Dashboard, Worker, Settings, Variables and Secrets, Typ „Secret“. Lokal steht sie in `.dev.vars`.
15. Vorlage beim Alphabet-Schreiben: Im Schreibfeld steht jedes Zeichen blass in der richtigen Größe. Großbuchstaben und Ziffern reichen bis zur oberen Linie, Kleinbuchstaben bis zur Mittellinie. Abschalten über „Vorlage anzeigen“.
16. Schriftstil aus Foto (Early Access): Unter „Schriften“ öffnet „Erweitert“ die erweiterten Einstellungen einer Schrift. Eine KI misst auf einem Foto der normalen Handschrift Buchstaben- und Wortabstand, Zeilenabstand, Neigung, Breite und Unregelmäßigkeit (`public/js/fontstyle.js`). Spickr setzt die Buchstaben dann mit diesen Werten, solange der Schalter an ist. Der Stil gehört zur Schrift und reist beim Herunterladen mit.
17. Eigenes Blatt (Early Access): Unter „Text & Export“ wählt „Blatt: Eigenes“ ein vermessenes Papier. Eine KI liest eine leere Seite (PDF oder Foto) aus Notability, GoodNotes oder einem Heft und liefert Format, Art (blanko, liniert, kariert, Punkte), Linienabstand, Ränder, Randlinie und Farben (`public/js/paperstyle.js`). Vorschau und alle Exporte zeichnen dieses Papier, die Schrift sitzt auf seinen Linien.
9. Mehrere Schriften: Du kannst beliebig viele Schriften anlegen, umbenennen, als `.handschrift.json` herunterladen und wieder importieren.
4. Text setzen: Schriftgröße, Zeilen-, Buchstaben- und Wortabstand, Stärke der Variation, Stiftdicke, Farbe und Papier (blanko, liniert, kariert) sind einstellbar. „Neu würfeln“ mischt die Varianten neu.
5. Nachbearbeiten: Auf den erzeugten Seiten kannst du radieren, mit dem Stift ergänzen und Wörter mit der Auswahl verschieben.
6. Export: Die App schreibt echte GoodNotes-6-Notizbücher (`.goodnotes`) und Notability-Notizen (`.note`) mit Stiftstrichen, die du dort radieren und verschieben kannst. Dazu kommen ein PDF mit Freihand-Anmerkungen und ein flaches PDF. Auf dem iPad öffnet sich das Teilen-Menü, über das du die Datei direkt an die App schickst.

Fehlt ein Umlaut in der Schrift, setzt die App zwei Punkte über den Grundbuchstaben. Fehlt das ß, schreibt sie „ss“.

## Offene Punkte

Die Formate `.goodnotes` und `.note` sind nicht offiziell dokumentiert. Wir haben sie aus Beispieldateien nachgebaut (siehe `docs/dateiformate.md`). Der Import auf dem iPad ist noch nicht getestet. GoodNotes 5 nutzt ein anderes Format und wird noch nicht unterstützt.

Notability legt die Seiten untereinander auf ein Blatt im Format „Letter“. Die App verkleinert die A4-Seiten deshalb etwas und nutzt das linierte Papier von Notability.

Die Daten liegen im Browser-Speicher (localStorage) des Geräts. Wer den Safari-Verlauf samt Website-Daten löscht, verliert die Schriften. Lade sie deshalb als Datei herunter.

## Lokal starten

Die App braucht keinen Build-Schritt. Ein beliebiger statischer Webserver reicht:

```
python -m http.server 8765 -d public
```

Danach `http://localhost:8765` öffnen. Auf dem iPad im selben WLAN geht das über die IP-Adresse des Rechners.

## Aufbau

Die Seitendateien liegen in `public/`, Pfade mit `js/` in der Tabelle liegen dort. Der Worker in `src/` liefert die Seite aus und stellt die API bereit.

| Datei | Inhalt |
|-------|--------|
| `src/worker.js` | Cloudflare Worker: statische Seite, Login, Profil, Versuche (`/api/login/<anbieter>`, `/api/me`, `/api/use`, `/api/profile`) |
| `src/admin.js` | Admin-API unter `/api/admin/`: Nutzer suchen, Versuche vergeben, Rollen, Verwarnen, Sperren |
| `src/lib.js` | Gemeinsame Hilfen für Worker und Admin-API |
| `admin.html`, `js/admin.js` | Admin-Bereich unter spickr.net/admin |
| `src/providers/` | Login-Anbieter (bisher Google), je eine Datei mit `verify` |
| `migrations/` | Schema der D1-Datenbank |
| `js/auth.js` | Anmeldung oben rechts |
| `js/glyphs.js` | Zeichensatz, Schreibfeld, Normalisierung der Buchstaben |
| `js/render.js` | Textsatz mit Variantenwahl und Zufallsabweichungen |
| `js/scene.js` | Seiten aus der KI-Datei: Text mit Auszeichnung, Listen, Tabellen, Spalten, Zeichnungen |
| `js/kiprompt.js`, `js/kiexample.js` | Prompt für die KI mit Formatbeschreibung und Beispiel |
| `js/formula.js` | Liest Funktionsterme für Graphen, ohne `eval` |
| `js/worksheet.js` | Arbeitsblätter laden (Fotos, PDF über pdf.js) und in IndexedDB speichern |
| `js/kiaufgaben.js` | Prompt und Beispiel für Hausaufgaben im Heft |
| `js/kiblatt.js` | Prompt und Beispiel für Arbeitsblätter |
| `js/charsets.js` | Zeichenpakete zum Anhaken (Mathe, Griechisch, Chemie, Physik, Pfeile) |
| `js/symbols.js` | Eingebaute Symbole (Pfeile, Rechenzeichen, Klammern) und hoch- oder tiefgestellte Ziffern |
| `js/editor.js` | Seitenansicht mit Stift, Radierer und Auswahl |
| `js/pdf.js` | PDF-Schreiber ohne Abhängigkeiten (flach oder mit Ink-Anmerkungen) |
| `js/formats/goodnotes.js` | Export als GoodNotes-6-Notizbuch |
| `js/formats/notability.js` | Export als Notability-Notiz |
| `js/formats/zip.js`, `js/formats/bplist.js` | ZIP- und Binär-Plist-Schreiber |
| `js/template.js` | Vorlage-PDF erzeugen, beschriebene Vorlage zurücklesen |
| `js/formats/readers.js` | ZIP-, Plist-, Protobuf- und LZ4-Leser für den Import |
| `js/testfont.js` | Eingebaute Testschrift |
| `js/store.js` | Speichern, Import und Export der Schriften |
| `js/app.js` | Oberfläche und Ablauf |
| `js/home.js` | Startseite: Einblenden beim Scrollen, „Jetzt lernen“ |
| `js/lernen.js` | Probeklausuren und Karteikarten: Prompts, JSON einlesen, Lösen, Bewerten, Lernen, lokal speichern |
| `fonts/` | Archivo, Figtree und Caveat als lokale Dateien (SIL Open Font License) |

Buchstaben werden als Vektorstriche in em-Einheiten gespeichert (Grundlinie bei y = 0). Dadurch bleibt die Schrift in jeder Größe scharf.

## Lizenz

MIT, siehe `LICENSE`.
