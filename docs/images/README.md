# Aufnahme-Vertrag — README-Bilder

Skill `readme-shots` (global). Treiber `scripts/shots.ts`, Brücke importiert aus `../../tools/obsidian-cdp/` (Dach, nicht vendored). Fixture unter `docs/images/fixture/` (englisch, generisch, nur LingoTuner aktiv). Es ist **nicht** das Fixture des GUI-Smokes (`fixtures/vault/`): beide bauen ihren Vault nach `$STAGING_VAULTS_DIR`, der Aufnahme-Vault heißt `lingotuner-shots`, damit sie einander nicht überschreiben.

## Vorbedingungen, die dieser Vertrag NICHT selbst herstellt

1. **Aufnahme in einer Zweitinstanz** (eigenes `--user-data-dir`, eigener Port, Lock für diesen Port) — Freigabe Johannes, Welle 9. Die reguläre Instanz auf Port 9222 wird nicht angefasst. Profil: die aktuelle `.asar` aus dem regulären Profil hineinkopieren, Vault in `obsidian.json` eintragen.
2. **Obsidians Oberfläche läuft auf Englisch:** `language` in `obsidian.json` und `localStorage["language"]` auf `en`, danach Neustart. Der Treiber prüft das vor dem ersten Bild und bricht sonst mit Klartext ab.
3. **Der aktuelle Build ist im Aufnahme-Vault:** `npm run build && npm run shots -- --setup` legt ihn dort ab; der Treiber schaltet das Plugin bei Bedarf frei (Restricted Mode).
4. **Ein Motiv pro Lauf** (`--only <name>`). Ein Mehrmotiv-Lauf hat einmal eine leere Notiz „Untitled" im Vault angelegt (vermutlich ein Klick, der nach einer Layout-Änderung neben das Ziel fiel); der Treiber räumt sie inzwischen weg, die Einzelläufe sind trotzdem der belegte Weg.

## Das Modell ist eine Attrappe

Der Treiber startet auf Port 1236 den zentralen LLM-Stub (`tools/obsidian-cdp/llm-stub.ts`), der einen festen, redaktionell gewählten Text streamt (Modellname `qwen3.8-27b`, ein Name mit erkannter Familie, damit die Modellzeile die Denkstufe zeigt wie bei einem echten Modell). Die Bilder (nicht der Clip) zeigen dadurch immer dasselbe Ergebnis, unabhängig davon, was auf dem Rechner geladen ist; der echte LM-Studio-Port 1234 bleibt unberührt. Endpunkt und Modell setzt der Treiber selbst und stellt sie am Ende zurück (`http://127.0.0.1:1234`, Modell leer, Regler neutral).

## Bildvertrag

| Datei | Klasse | referenziert von | muss zeigen |
|---|---|---|---|
| `hero-clip.webp` | hero-video | README.md, README.de.md (Kopf, Unterschrift darunter) | Der README-Clip aus clipwerk (`plugins/lingotuner`, gebaut mit `bin/plugin-stueck lingotuner`) aus der Aufnahme `klartext/` (§ Store listing; aufgenommen bei Commit `efb11b9`, LingoTuner 0.22.1, Obsidian 1.16.2): Preset „Maximum clarity“ wählen, „Tune“ drücken, der umgeschriebene Text steht neben dem Original. Jede Handlung wird vorher angesagt, der Rest des Fensters ist abgedunkelt. Echtes Modell, keine Attrappe. 11,5 s, 1280 px breit, animiertes WebP, eingebettet mit `width="800"`. Entsteht nicht mit `npm run shots`, wird von Hand kopiert |
| `rounds.png` | feature | README.md, README.de.md (Usage) | Dasselbe Fenster nach zwei Runden, das Panel ans Ende gerollt (es ist höher als das Fenster, und die feste Fußzeile deckte sonst die Liste ab): Regler, „Tune“, „Done“, „Preview of round 2“ mit dem nachgeschärften Ergebnis und die Liste „Rounds" mit „Round 1 · no note“ (from source) und der aktiven „Round 2 · Keep the …“ (refined from round 1), darunter die Wege. Aufgenommen in der Standardbreite der Seitenleiste (300 px) |
| `settings.png` | feature | README.md, README.de.md (Configuration) | Die Gruppe „Connection“ der Einstellungsseite, von der Überschrift bis zum Ende der Gruppe: Endpunkt-Zeile mit grünem Haken, Modell und „active — this one is used“, das Feld für einen weiteren Endpunkt, die Knöpfe „LM Studio“, „Ollama“, „Test connection“, darunter „Request“ (zugeklappt, eingerückt). Keine Warnzeile |
| `dials.png` | detail | README.md, README.de.md (Usage) | Nur das Panel vom Ziel bis zum Knopf „Tune“, vor dem ersten Lauf: Preset „Collegial" aktiv, die vier Regler auf verschiedenen Stufen mit ihren Stufennamen („somewhat more direct", „unchanged“, „somewhat warmer", „unchanged“), leere Anmerkung, die Modellzeile mit Modellname und Denkstufe „○“ |

Bewegt ist nur der Clip am Kopf (seit 2026-12-25, vorher `hero.png`); die übrigen Bilder bleiben Standbilder.

## Beispieldaten

Alles generisch und englisch: ein Mail-Entwurf an „Sam" (`docs/images/fixture/notes/Draft reply to Sam.md`) und zwei Nebennotizen für den Datei-Explorer. Keine echten Personen, Firmen oder Adressen.

## Reproduktionsrezept

```bash
python3 ~/.claude/hooks/obsidian-cdp-lock.py acquire --label lingotuner --intent "shots.ts --only rounds" --exclusive focus --port <port> --ttl 300
npm run build && npm run shots -- --setup           # Vault lingotuner-shots aus dem Fixture
# Zweitinstanz mit Vault + englischer Oberfläche auf <port> starten, dann je Motiv:
npm run shots -- --port <port> --only rounds        # rounds | dials | settings
python3 ~/.claude/hooks/obsidian-cdp-lock.py release
npm run shots:check                                 # readme_lint, muss „keine Befunde" melden
```

## Store listing

The pictures for the Obsidian store and the README clip are composed in clipwerk from recordings of this repo, made by `scripts/listing.ts` (`npm run listing`). It does not touch the images above; the finished clip is copied to `hero-clip.webp` by hand. The output (`out/listing/`) is not tracked; next to each picture lies a JSON file with its size, the font size of the main spot, commit, versions and date.

State: default theme in dark. Desktop with three image pixels per CSS pixel; phone in Obsidian's mobile emulation, 320 × 693 (an iPhone with display zoom; narrow, so a sentence wraps inside the readable crop), four image pixels per CSS pixel. The emulation is not the device.

The answers are real, there is no stub: `qwen/qwen4-35b-a3b` in LM Studio. The address comes only from `LISTING_LLM_ZIEL`. The driver forwards it through two loopback ports (CORS proxy, then a plain TCP forwarder), checks before every picture that the name of the model machine is nowhere in the window, and aborts if the model is not loaded. It never loads or unloads a model. The example note is `fixture/listing/notes/Draft reply to Sam.md`; the staging vault is rebuilt at the end.

| Recording | Must show |
|---|---|
| `ergebnis` | Note and panel after a run with **Maximum clarity**: preview and **Replace selection**. |
| `nachher` | The note alone after **Replace selection** and **Apply all**; the file on disk holds the new text. |
| `vorher` | The same note alone before the run. |
| `regler` | Preset **Collegial** with the four dials. |
| `ergebnis-mobil`, `text-mobil` | Phone, source **Text field**: the answer, and the pasted text. No file is written. |
| `regler-mobil` | The dials on the phone. |
| `klartext/` | Sequence: request selected, click **Maximum clarity**, scroll, click **Tune**, stream, result. `sequenz.json` records the measured wait in `herkunft.wartezeit_ms`. |

A run counts only if the answer is shorter than the request, still names Sam, the report and Friday, and is not cut off; for `ergebnis-mobil` it must also say "please" and put the salutation on its own line. Otherwise the driver tries again (up to three times, `ergebnis-mobil` up to ten) and then fails without a picture.

```bash
npm run build && npm run shots -- --setup
export LISTING_LLM_ZIEL=http://<machine>:<port>
npm run listing -- --probe                          # the same request three times, answer and duration; without Obsidian
npm run listing -- --port <port>                    # everything; --only klartext,regler for a selection
```

## Status

Settings neu aufgenommen am 2026-12-11 (Welle 46, Obsidian 1.15.1, Zweitinstanz über `messlauf.sh`), angesehen. Das Rezept öffnet die Einstellungen über den Dach-Baustein `oeffnePluginEinstellungen` und bricht ab, wenn ein Bild unter 15 000 Byte bleibt (das alte Rezept lieferte seit der Kit-Übersicht ein schwarzes Bild und meldete Erfolg).

Hero, Rounds und Dials neu aufgenommen am 2026-11-25 abends (Welle 38, obsidian-kit 0.113.0 / code-kit 0.93.0: Quelle als Segment-Schalter, Titel „Style interpreter“), alle vier Motive in einem Lauf über `messlauf.sh` auf Port 9783, jedes Bild selbst angesehen; Settings blieb bytegleich. Vorher: alle vier Bilder neu aufgenommen am 2026-11-25 (Nachlauf Welle 37, Kit-Rahmen, obsidian-kit 0.111.0), Zweitinstanz auf Port 9820 über `messlauf.sh` (`RUNNER=shots`, `VAULT=lingotuner-shots`, `SETUP_BEFEHL="npm run shots -- --setup"`, je Motiv ein Lauf mit eigenem Lock), Obsidian 1.15.1, jedes Bild selbst angesehen. Das Fenster bekommt auf diesem Bildschirm 1200 × 949 statt 1200 × 1000.

- Erster Hero zeigte das `aria-label` „Note“ als Tooltip über dem Panel (der Zeiger ruhte nach dem Klick auf „Tune“): `mausWeg` nimmt den Zeiger vor jeder Aufnahme aus dem Bild.
- Prüfbilder (kein README-Bild): `npm run shots -- --port <p> --only pruef --bilder <ordner>` nimmt das Panel hell und dunkel bei 300 und 366 px auf, vor dem ersten Lauf und nach zwei Runden, oben und ans Ende gerollt. Sie fanden den Knopftext „Refine this result“ vor der ersten Runde und den Preset-Klick ohne Neuzeichnen (beides behoben, Smoke B5b und B6b). Derselbe Lauf schreibt `tastaturweg.txt`: echte Tab-Taste vom Knopf „New“ bis aus dem Panel heraus; am 2026-11-25 folgten die 28 Schritte den Stationen, mit zwei leeren, namenlosen Fokus-Stopps in der Fußzeile (Rahmen-CSS, Task im Cockpit obsidian-kit).

- Die Zeile der aktiven Runde lief bei 300 px einmal links über (2026-09-26); seither bricht sie um (Smoke R1), im Kit-Rahmen kürzt sie mit Auslassungspunkten.
- Der Fake-Server-Port 1236 muss frei sein; der Treiber meldet es, wenn nicht.
- Im Mehrmotiv-Lauf fing der Rückfrage-Dialog beim Schließen mit offener Runde (Smoke P2) den Preset-Klick des zweiten Motivs ab; `panelZustand` verwirft die Sitzung seit Welle 38 vor dem Schließen, und `waehlePreset` prüft, dass der Chip aktiv ist und die Regler sich bewegt haben.
