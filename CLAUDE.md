# Handschrift

Statische Web-App ohne Build-Schritt (ES-Module). Die Seitendateien liegen in `public/`.
Ein Cloudflare Worker (`src/worker.js`, Konfiguration in `wrangler.jsonc`) liefert sie aus und stellt die API unter `/api/` bereit.
Login und Sitzungen liegen in Cloudflare D1 (Schema in `migrations/`). Login-Anbieter stehen in `src/providers/`.
Jeder Push auf `main` geht über die Git-Integration von Cloudflare Workers sofort live.

Nur die Seite lokal starten: `python -m http.server 8765 -d public` (ohne API, der Login-Bereich bleibt dann leer).
Mit API: `npm install` und `npx wrangler dev`.

Bei jeder Änderung an JS- oder CSS-Dateien `HS_VERSION` und die Version am Stylesheet in `public/index.html` erhöhen.
Neue JS-Dateien in die Liste `files` dort eintragen. Sonst lädt Safari alte Skripte aus dem Cache.

Ziel ist später eine native iPadOS-16-App. Die Web-App ist der Prototyp dafür.

## Texte

Für alle Texte (README, Oberfläche, Commit-Nachrichten, Doku) den Skill `deslop` in `.claude/skills/deslop` verwenden:
keine Gedankenstriche (em dash), keine fett beginnenden Aufzählungen, keine Füllphrasen, aktiv formulieren.
Oberflächentexte sind Deutsch.
