# LingoTuner

> [🇬🇧 English](https://github.com/johannes-kaindl/lingotuner/blob/main/README.md) · 🇩🇪 Deutsch

**Den Kommunikationsstil eines Textes an vier Reglern nachstellen, mit einem lokalen LLM — direkt oder diplomatisch, explizit oder implizit, sachlich oder sozial, wörtlich oder bildhaft. Mit einem lokalen Server bleibt dein Text auf deinem Rechner.**

[![Lizenz: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/lingotuner/blob/main/LICENSE) [![Doku: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/lingotuner/blob/main/LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/lingotuner?label=release)](https://github.com/johannes-kaindl/lingotuner/releases) ![Plattform](https://img.shields.io/badge/platform-Obsidian%201.16.2%2B%20·%20Desktop%20%26%20Mobil-7c3aed)

Neurodivergente und neurotypische Kommunikationsstile unterscheiden sich entlang einiger gut beschriebener Dimensionen: wie direkt eine Bitte ausgesprochen wird, wie viel Kontext ausformuliert ist, wie viel soziale Rahmung den Inhalt umgibt und wie wörtlich die Sprache ist. LingoTuner dolmetscht zwischen diesen Stilen. Text markieren, vier Regler stellen, bei Bedarf eine Anmerkung dazuschreiben — ein lokales Modell schreibt den Text um: dieselbe Information, anderer Stil. Ein Panel in der Seitenleiste trägt die Quelle, die vier Regler, das Anmerkungsfeld, die Modellzeile, die streamende Antwort, die Runden und die Wege, das Ergebnis zurückzuschreiben.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/lingotuner/main/docs/images/hero-clip.webp" width="800" alt="Die Notiz Draft reply to Sam neben dem LingoTuner-Panel (Oberfläche englisch aufgenommen): Das Preset Maximum clarity wird gewählt, Tune gedrückt, und aus einer langen, vorsichtigen Bitte um einen Bericht wird: Sam, please send the report by Friday."></p>

<p align="center">Eine Vorlage wählen, „Tune“ drücken, und der umgeschriebene Text steht neben dem Original. Die Antwort kommt von einem lokalen Modell (qwen4-35b-a3b); die 0,9 Sekunden nach „Tune“ sind echt, die übrigen Pausen sind zum Lesen geschnitten.</p>

## Was es tut

- **Vier Regler mit je fünf Stufen.** Direktheit, Kontext, soziale Rahmung und Semantik, jeweils von −2 bis +2. Die Mitte heißt „diese Dimension nicht anfassen“; angewiesen wird nur, was bewegt wurde, und jede Stufe bringt ihr eigenes Vorher/Nachher-Beispiel für das Modell mit. Das Modell sieht nie eine Zahl, sondern den Namen der Stufe.
- **Eine Anmerkung mit Vorrang.** „Vornamen benutzen“, „zweiten Absatz kürzen“ — Freitext, der *nach* den Reglern in den Prompt geht und ihnen ausdrücklich vorgeht. Eine Anmerkung allein genügt für einen Lauf, ohne einen einzigen Regler zu bewegen.
- **Drei Quellen, drei Wege hinaus.** Quelle ist die Markierung, der Rumpf der aktiven Notiz oder Text im Panel. Das Ergebnis geht dorthin zurück, woher es kam — **Markierung ersetzen** bei einer Markierung, **Notiz ersetzen** bei einer Notiz — oder in eine **Neue Notiz**; ein Kopierknopf sitzt am Ergebnis. Bevor eines der beiden Ersetzen schreibt, prüfst du die Änderungen (ab Werk) und das Plugin legt einen Schnappschuss der ganzen Notiz in seinem Ordner ab; Cmd+Z in der Notiz macht die Änderung rückgängig. **Neue Notiz** überschreibt nichts und hat deshalb weder Prüfung noch Schnappschuss. Beim Ersetzen einer Notiz bleibt ihr Frontmatter unangetastet.
- **Streamende Antwort, gerendertes Ergebnis, Runden-Verlauf.** Die Antwort streamt als reiner Text herein, statt nach blindem Warten zu erscheinen; ist der Lauf fertig, steht das Ergebnis als gerendertes Markdown in der Vorschau. Jeder fertige Lauf bleibt als Runde erhalten: zu einer früheren zurück, dort weiter tunen oder neu von der Quelle beginnen — die späteren Runden bleiben stehen. Ein abgebrochener Lauf ergibt keine Runde; der Teiltext bleibt bis zum nächsten Lauf sichtbar.
- **Auftrags-Verlauf, wenn du ihn willst.** Standardmäßig aus. Eingeschaltet liegen die gelungenen Läufe des Panels in deinem Vault; der Knopf **Verlauf** oder der Befehl **Verlauf öffnen** holt Anmerkung oder Ergebnis später zurück.
- **In Koda weiterreden.** Ist das Plugin Koda installiert, trägt **In Koda weiterreden** die Runden in einen Chat dort.
- **Ein Lauf überlebt das Schließen des Panels.** Panel während des Tunens schließen und wieder öffnen: der Text streamt weiter, und ein inzwischen fertiges Ergebnis wartet als Runde. Solange das Panel zu ist, zeigt die Statusleiste „LingoTuner: läuft“ oder dass ein Ergebnis wartet.
- **Presets.** Vier sind ausgeliefert (Neutral, Maximale Klarheit, Kollegial, Extrem höflich); jede Reglerstellung lässt sich unter eigenem Namen sichern. Eine Stellung, die zu keinem Preset passt, steht als „(angepasst)“ da.
- **Prompts, die überschreibbar sind.** Der Systemprompt — Rolle und Regeln am Anfang des Prompts — hat ein eigenes Feld in den Einstellungen. Es gilt: das Feld in den Einstellungen, wenn es nicht leer ist, sonst `system.md` aus einem optionalen Override-Ordner, sonst der ausgelieferte Text. Die Beispielpaare bleiben Dateien in diesem Ordner (`<dimension>_<stufe>.md`). Leer heißt immer Auslieferungsstand — Verbesserungen erreichen einen also weiterhin. Ein Knopf schreibt die ausgelieferten Texte als Vorlage in den Ordner; vorhandene Dateien werden nie überschrieben.
- **Lokal von Bauart.** Jeder OpenAI-kompatible Server: LM Studio, Ollama, MLX. Mehrere Endpunkte lassen sich listen und werden der Reihe nach versucht. Ein gehosteter Anbieter ist möglich, aber nur, wenn Adresse und Schlüssel selbst eingetragen werden — und eine Zeile mit Schlüssel sagt das dazu.
- **Modellagnostisch.** Kein Modellname ist hartkodiert. Die Liste wird live aus `GET /v1/models` des Endpunkts gelesen; bleibt das Feld leer, nimmt der Server das geladene Modell. Denkende Modelle sind mitgedacht: `<think>`-Ausgaben werden vom Ergebnis getrennt, und wo der Server es unterstützt, wird das Denken unterdrückt.
- **Für andere Plugins.** `app.plugins.plugins["lingotuner"].api.tune(text, "clarity")` geht denselben Weg wie das Panel und liefert `{ ok: true, text, truncated }` oder einen benannten Grund. Jeder Aufruf wird zusätzlich an LLM Lab gemeldet, falls dieses Plugin installiert ist.
- **Zweisprachige Oberfläche.** Englisch ist kanonisch; Oberfläche und Beispielbank folgen der Anzeigesprache von Obsidian und bringen eine vollständige deutsche Fassung mit.

## Voraussetzungen

- **Obsidian 1.16.2+** (Desktop oder Mobil).
- **Ein OpenAI-kompatibler lokaler Server** mit geladenem Chat-Modell — [LM Studio](https://lmstudio.ai), [Ollama](https://ollama.com) oder MLX. Neu bei lokalen LLMs? Die **[Anleitung für lokale LLMs](https://jkaindl.de/uplink/llm-setup/)** führt durch Server, Modell und Mobilzugriff.
- **CORS, falls der Verbindungstest grün ist und der Stream trotzdem blockiert.** Das Ergebnis wird per XHR aus dem Ursprung `app://obsidian.md` gestreamt, und ein Server, der eine einfache Anfrage beantwortet, kann genau das ablehnen. In LM Studio CORS in den Server-Einstellungen einschalten (`lms server start --bind 0.0.0.0 --cors` setzt beides zusammen — ein fehlendes Flag wird auf den Default zurückgesetzt); für Ollama `OLLAMA_ORIGINS=app://obsidian.md` setzen. Lehnt der Server den Stream ab, wiederholt das Plugin die Anfrage einmal ohne Stream, das Ergebnis kommt dann auf einmal statt Token für Token. Auf Handy und Tablet muss ein Server, der einen API-Schlüssel braucht, CORS erlauben; sonst scheitern dort Verbindungstest und Anfrage. Erst wenn auch das scheitert, benennt es den Fall, statt einen allgemeinen Netzwerkfehler zu melden.
- **Ein mittelgroßes Modell, wenn das Ergebnis zählen soll.** Das Umschreiben muss jede Information halten und dabei den Stil ändern; gemessen gegen ein lokales LM Studio erfand ein 35B-Mixture-of-Experts-Modell über alle 16 Reglerstufen in beiden Sprachen keine Information, wechselte nie die Sprache und gab den Text nie unverändert zurück. Zwei Stufen (`context:-2`, `social:2`) trafen den Ton, aber nicht die Konkretheit des erwarteten Textes. Ein sehr kleines Modell kürzt eher, als dass es umformuliert.

## Installation

### Katalog (empfohlen)

**Über den [AnySource Sideloader](https://github.com/johannes-kaindl/anysource-sideloader)**, der Plugins von jeder Git-Forge installiert und aktualisiert. Den Katalog „Traces“ einmal unter **Einstellungen → AnySource Sideloader → Kataloge → Hinzufügen** eintragen:

```
https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json
```

LingoTuner erscheint dann in der Plugin-Liste des Sideloaders und aktualisiert sich wie jedes andere Plugin; jeder Download wird per Prüfsumme verifiziert. Wer nur dieses eine Plugin ohne Katalog will, trägt stattdessen die Repository-URL als Quelle ein: `https://github.com/johannes-kaindl/lingotuner`.

### Manuell

`main.js`, `manifest.json` und `styles.css` aus dem [letzten Release](https://github.com/johannes-kaindl/lingotuner/releases) (oder das Bündel `lingotuner.zip`, das genau diese drei Dateien enthält) nach `<vault>/.obsidian/plugins/lingotuner/` legen und das Plugin unter **Einstellungen → Community-Plugins** aktivieren.

### Aus dem Quellcode

```bash
git clone https://github.com/johannes-kaindl/lingotuner
cd lingotuner
npm install
npm run build   # erzeugt main.js
```

Danach `main.js`, `manifest.json` und `styles.css` nach `<vault>/.obsidian/plugins/lingotuner/` kopieren.

## Verwendung

1. Panel öffnen — Ribbon-Icon (sprechender Kopf) oder der Befehl **Stil-Dolmetscher öffnen** (so heißt das Panel). Bei markiertem Text öffnet **Stil-Dolmetscher mit Markierung öffnen** das Panel und nimmt die Markierung mit. **Tunen starten** öffnet das Panel und startet gleich einen Lauf mit der geltenden Quelle.
2. Quelle wählen: **Markierung**, **Aktive Notiz** oder **Textfeld**. Die Statuszeile sagt, was aufgenommen wurde („Markierung: 412 Zeichen in Mail an X“) oder warum nichts läuft („Markiere zuerst Text in einer Notiz“, „Die Notiz ist im Lesemodus“).
3. Regler stellen oder ein Preset wählen, bei Bedarf eine Anmerkung dazuschreiben.
4. **Tunen** drücken. Die Antwort streamt als reiner Text herein und wird, sobald sie fertig ist, zu einer gerenderten Vorschau mit Kopierknopf. **Abbrechen** hält den Lauf an: der Teiltext bleibt sichtbar, eine Runde entsteht nicht. Stehen alle Regler in der Mitte und ist die Anmerkung leer, schickt Tunen nichts los, und die Statuszeile sagt, dass nichts zu ändern ist.
5. Noch nicht passend? Eine Anmerkung schreiben und wieder **Tunen** drücken: getunt wird das Ergebnis, das gerade zu sehen ist. **Neu aus der Quelle tunen** über den Bedienteilen beginnt wieder beim Originaltext. Ab der zweiten Runde listet das Panel die Runden, ein Klick führt zu jeder zurück.
6. Ergebnis hinausbringen: **Markierung ersetzen** (war die Quelle eine Markierung) oder **Notiz ersetzen** (war sie die Notiz; das Frontmatter bleibt), **Neue Notiz** oder der Kopierknopf an der Vorschau. **Verwerfen** räumt die Runden nach einer Rückfrage weg. **Markierung ersetzen**, **Notiz ersetzen** und **Neue Notiz** gibt es auch als Befehle (Befehlspalette oder eigener Hotkey); jeder ist verfügbar, solange das Panel offen und der zugehörige Knopf drückbar ist.

**Markierung ersetzen** und **Notiz ersetzen** öffnen zuerst den Dialog **Änderungen prüfen**: jede Änderung annehmen, ablehnen oder kommentieren, dann **Alles übernehmen** (oder nur das Angenommene). **Nicht schreiben, nachschärfen** schreibt nichts und setzt Ablehnungen und Kommentare für den nächsten Lauf ins Anmerkungsfeld; **Abbrechen** schreibt nichts. Unter **Änderungen prüfen** in den Einstellungen schreibt **In der Notiz** die Änderungen stattdessen als Markierungen in die Notiz, und du entscheidest dort; wo das nicht geht (etwa in einem Codeblock), öffnet sich der Dialog. Wird geschrieben, legt LingoTuner vorher einen Schnappschuss der ganzen Notiz im Ordner des Plugins ab (`.obsidian/plugins/lingotuner/snapshots/`), und Cmd+Z in der Notiz macht die Änderung rückgängig. Haben sich der markierte Text oder der Rumpf der Notiz seit dem Lauf geändert, wird nichts geschrieben, und das Panel sagt, warum. **Neue Notiz** und Kopieren überschreiben nichts, deshalb gibt es dort weder Prüfung noch Schnappschuss, und sie gehen immer.

Ist der Verlauf eingeschaltet (**Einträge aufbewahren** über 0), sitzt oben im Panel der Knopf **Verlauf**, auch als Befehl **Verlauf öffnen**. Er listet frühere Aufträge: den Auftrag wieder ins Anmerkungsfeld setzen, das Ergebnis als Ausgangslage einer neuen Runde nehmen, als Notiz speichern oder löschen. Läufe über Kommandozeile und Plugin-API werden nicht aufgezeichnet.

Sobald es eine Runde gibt, erscheint **In Koda weiterreden**, wenn das Plugin Koda installiert ist und ein Gespräch übernehmen kann. Übergeben werden dein Ausgangstext, die Anmerkungen und Ergebnisse der Runden, die zur aktuellen führen, und der Pfad der Quellnotiz.

Das Panel darf während eines Laufs zugehen: der Lauf läuft weiter, die Statusleiste zeigt „LingoTuner: läuft“, und beim nächsten Öffnen wartet das Ergebnis als Runde. Wer das Panel mit nicht übernommenen Runden schließt, wird gefragt, ob sie bleiben oder verworfen werden.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/lingotuner/main/docs/images/rounds.png" width="820" alt="Das Panel nach zwei Runden, ans Ende gerollt (Oberfläche englisch aufgenommen): die Vorschau von Runde 2 mit dem nachgeschärften Ergebnis und die Liste der Runden mit Runde 1 ohne Anmerkung aus der Quelle und Runde 2 mit der Anmerkung Keep the offer of another day, nachgeschärft aus Runde 1"></p>

<p align="center"><a href="https://raw.githubusercontent.com/johannes-kaindl/lingotuner/main/docs/images/dials.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/lingotuner/main/docs/images/thumbs/dials.png" width="380" alt="Das Panel vor dem ersten Lauf mit dem Preset Collegial (Oberfläche englisch aufgenommen): vier Regler auf verschiedenen Stufen mit ihren Stufennamen, leeres Anmerkungsfeld und der Knopf Tune"></a></p>

<p align="center"><sub>Vorschau anklicken für die volle Größe — die vier Regler mit ihren Stufennamen</sub></p>

## Kommandozeile

Das Plugin ergänzt Befehle an Obsidians Kommandozeile (sie muss in Obsidians allgemeinen Einstellungen eingeschaltet sein; es gibt sie seit Obsidian 1.12.2, und dieses Plugin braucht ohnehin 1.16.2). Aufruf `obsidian <befehl>`, gegen die laufende Desktop-App; die Antworten sind englisch. Ein Plugin-Befehl in einem Vault, der nicht der Standard-Vault ist, braucht `vault=<Name>` **vor** dem Befehl, sonst kommt `Error: Command … not found`. Der Exit-Code der Kommandozeile ist auch bei Fehlern 0: Ein Fehler ist eine Zeile `Error: …` auf der Standardausgabe, mit `format=json` (für Skripte) ist es `"ok": false`.

| Befehl | Parameter | Wirkung |
|---|---|---|
| `lingotuner:status` | | Nennt die Befehle, die Regler wie sie stehen, Zähler und Schalter und ob die letzte Suche nach einem Endpunkt einen fand. Fragt keinen Server |
| `lingotuner:presets` | `limit=` (Vorgabe 50) | Liest: eingebaute und eigene Presets mit ihren vier Reglern |
| `lingotuner:preset-save` | `name=`; `directness=`, `context=`, `social=`, `semantics=` (-2 bis 2; weggelassen: der Regler des Panels); `dry-run` | Speichert ein eigenes Preset oder ersetzt das gleichen Namens |
| `lingotuner:preset-delete` | `id=` (Name oder Id); `dry-run` | Löscht ein eigenes Preset, ohne Rückfrage, wie der Knopf in den Einstellungen |
| `lingotuner:connection-test` | | Fragt den Endpunkt, ob er antwortet, wie viele Modelle er nennt und welches genommen würde |
| `lingotuner:tune` | genau eines von `input=`, `path=`, `file=`; `preset=` **oder** `directness=`, `context=`, `social=`, `semantics=` (weggelassen: 0, die Regler des Panels werden nicht gelesen); `note=` | Schreibt den Text oder den Rumpf der Notiz über das Modell um und antwortet mit dem Ergebnis. Keine Notiz wird geändert |

`path=` ist ein genauer Pfad ab der Vault-Wurzel, `file=` wird wie ein Wikilink aufgelöst; die Eigenschaften einer Notiz werden nicht mitgeschickt. Der freie Text heißt `input=`, nicht `text=`: Ohne `format=` liest Obsidians Kommandozeile einen Parameter namens `text` als Kurzform von `format=text` und verwirft seinen Wert. Ein Lauf braucht etwas zu tun (einen Regler ungleich 0 oder eine Anmerkung).

```text
$ obsidian lingotuner:presets
4 built-in presets and 1 own preset.
neutral (built-in, Neutral): directness 0, context 0, social 0, semantics 0
clarity (built-in, Maximum clarity): directness -2, context -2, social -2, semantics -2
collegial (built-in, Collegial): directness -1, context 0, social 1, semantics 0
polite (built-in, Extremely polite): directness 2, context 1, social 2, semantics 1
user-proof-memo (own, Proof Memo): directness 1, context 0, social 2, semantics 0
```

Ein Lauf als Text und als Umschlag (die Antworten stammen von einem Platzhalter-Dienst des Tests, nicht von einem Modell):

```text
$ obsidian lingotuner:tune input="Send me the documents." preset=clarity
Tuned the given text with preset clarity, model stand-in-writer: 62 characters; no note was changed. The logbook is on, but a run at the command line adds no entry.
Rewritten by the stand-in.
properties-seen:no
remark-seen:no

$ obsidian lingotuner:tune path=notes/Request.md social=1 note="invented remark" format=json
{"contract":1,"ok":true,"command":"lingotuner:tune","effect":"none","paths":[],"data":{"source":"note","path":"notes/Request.md","dials":{"directness":0,"context":0,"social":1,"semantics":0},"with_note":true,"model":"stand-in-writer","truncated":false,"logbook_written":false,"text":"Rewritten by the stand-in.\n\nproperties-seen:no\n\nremark-seen:yes"}}
```

Die Textform lässt die Leerzeilen zwischen Absätzen weg; `data.text` bei `format=json` ist das Ergebnis im Wortlaut.

```text
$ obsidian lingotuner:preset-save name="Proof Short" social=-2 dry-run format=json
{"contract":1,"ok":true,"command":"lingotuner:preset-save","effect":"none","paths":[],"dry_run":true,"planned":{"effect":"changed","paths":[]},"state_only":true,"data":{"id":"user-proof-short","name":"Proof Short","dials":{"directness":1,"context":-1,"social":-2,"semantics":0},"replaced":false}}

$ obsidian lingotuner:preset-delete id=clarity format=json
{"contract":1,"ok":false,"command":"lingotuner:preset-delete","error":{"code":"refused","message":"clarity is a built-in preset and cannot be deleted"}}

$ obsidian lingotuner:connection-test format=json
{"contract":1,"ok":true,"command":"lingotuner:connection-test","effect":"none","paths":[],"data":{"reachable":true,"source":"own-list","models":2,"model":"stand-in-writer"}}

$ obsidian lingotuner:tune input=probe-fail preset=clarity format=json
{"contract":1,"ok":false,"command":"lingotuner:tune","error":{"code":"failed","message":"the endpoint answered with HTTP status 500","hint":"lingotuner:connection-test checks the endpoint."}}
```

- **Warten:** `tune` wartet bis zu 240 Sekunden auf das Modell und `connection-test` bis zu 60 Sekunden; dann gibt der Befehl auf und antwortet mit einem Fehler. Wie lange ein Lauf mit einem echten Modell dauert, ist an der Kommandozeile nicht gemessen.
- **Was den Vault verlässt oder sich außerhalb von `paths` ändert:** `tune` schickt den Text an den Endpunkt des Plugins, wie ein Lauf im Panel, und meldet den Aufruf an LLM Lab, falls das Plugin installiert ist. Ein Logbuch-Eintrag entsteht nicht, auch bei eingeschaltetem Logbuch. Ist der Endpunkt ein Apple-Kurzbefehl, öffnet der Lauf diesen Kurzbefehl. `preset-save` und `preset-delete` ändern nur die Einstellungen des Plugins.
- **Bleibt in der App:** ein Ergebnis in eine Notiz übernehmen (Markierung oder Notiz ersetzen, neue Notiz), weil das Panel es erst zeigt; Endpunkte und Schlüssel; die Auslieferungstexte in einen Ordner schreiben.

## Konfiguration

**Einstellungen → Community-Plugins → LingoTuner**, gegliedert in Verbindung, Stil und Ausgabe:

| Einstellung | Wirkung |
|---|---|
| Endpunkte | Geordnete Liste OpenAI-kompatibler Server, je mit optionalem API-Schlüssel und eigenem Modell (leer heißt: der Server nimmt das geladene Modell; die Modellwahl im Panel schreibt in die aktive Zeile). Der erste erreichbare wird genommen; jede Zeile zeigt ihren eigenen Erreichbarkeitsstatus. API-Schlüssel liegen im Schlüsselbund von Obsidian, nicht in der Datendatei des Plugins. Ein Schlüssel gehört zu dem Server, für den er auf diesem Gerät eingegeben wurde: Ändert sich die Adresse einer Zeile auf einen anderen Server, etwa durch Sync, sagt die Zeile das, und der Schlüssel geht erst dorthin, wenn Sie **Hier auch verwenden** wählen oder ihn neu eingeben. Ein Schlüssel wird über https und an dieses Gerät gesendet. Soll er über unverschlüsseltes http an ein anderes Gerät gehen, etwa an einen Server im Heimnetz, schalten Sie an dieser Zeile **Unverschlüsselt im Heimnetz erlauben** ein; dann kann ihn jeder auf dem Weg durchs Netz mitlesen. Ist der LLM Endpoint Manager installiert, erlauben Sie es dort. |
| Anfrage | Zeigt Sampling-Werte, Denkstufe und Tokenbudget, die für die aktuelle Modellfamilie und das Backend tatsächlich gesendet werden, mit Überschreibung je Familie, der letzten Anfrage und Abweichungen der laufenden Sitzung. Die Denk-Steuerung im Panel schaltet zwischen aus und der bevorzugten Stufe des Modells; ein Schalter in diesem Abschnitt macht daraus ein Dropdown mit vier Stufen. Mit einem LLM Endpoint Manager, der Modellprofile hat, gilt das Profil des gewählten Modells unterhalb deiner eigenen Werte. |
| Systemprompt | Rolle und Regeln am Anfang des Prompts. Leer heißt: `system.md` aus dem Override-Ordner, falls vorhanden, sonst der mitgelieferte Prompt, der späteren Updates folgt. **Mitgelieferten Prompt bearbeiten** lädt ihn ins leere Feld; **Auf den mitgelieferten Prompt zurücksetzen** legt den eigenen Text vorher in die Zwischenablage. |
| Override-Ordner | Optionaler Vault-Ordner mit `system.md` (gilt nur, solange das Feld „Systemprompt“ leer ist) und Beispielpaaren `<dimension>_<stufe>.md`, die ausgelieferten Prompt-Text ersetzen. Leer heißt Auslieferungsstand. |
| Änderungen prüfen | **Vor dem Schreiben** (ab Werk): jede Änderung annehmen, ablehnen oder kommentieren, bevor **Markierung ersetzen** oder **Notiz ersetzen** schreibt. **In der Notiz**: die Änderungen gehen als Markierungen in die Notiz, und du entscheidest dort. |
| Gespeicherte Presets | Eigene Reglerstellungen, aus dem Panel gesichert. |
| Logbuch | Standardmäßig aus. Eingeschaltet hängt es jeden Lauf an eine Monatsnotiz an (Zeit, Modell, Reglerwerte, Anmerkung, Original, Ergebnis). |
| Verlauf | Standardmäßig aus (**Einträge aufbewahren** = 0). Eingeschaltet legt er jeden gelungenen Lauf des Panels als `.json`-Datei im **Ordner für den Verlauf** ab (leer heißt `LingoTuner/History`): Anmerkung, Regler, Ergebnis und Ausgangstext. Bekannte Schlüsselformate werden vor dem Ablegen ersetzt, andere Geheimnisse bleiben, wie getippt. Verworfene Runden oder eine gelöschte Notiz löschen diese Einträge nicht. |
| Ordner für neue Notizen | Wohin **Neue Notiz** den getunten Text legt. Leer heißt Vault-Wurzel. |
| Statusleiste | Standardmäßig an. Zeigt bei geschlossenem Panel, dass ein Lauf läuft oder ein Ergebnis wartet. |

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/lingotuner/main/docs/images/settings.png" width="820" alt="Der Einstellungen-Tab von LingoTuner (Oberfläche englisch aufgenommen), Gruppe Connection: ein erreichbarer, als aktiv markierter Endpunkt mit Modell, das Feld für einen weiteren Endpunkt, die Knöpfe LM Studio, Ollama und Test connection und der zugeklappte Abschnitt Request"></p>

## Funktionsweise

Der Prompt wird gebaut, nicht aus einer Vorlage gefüllt. Ein Systemteil nennt die Invarianten — Sprache des Textes beibehalten, nichts hinzufügen, nichts weglassen, Markdown-Struktur erhalten, nur den umgeschriebenen Text ausgeben. Jeder Regler, der *nicht* in der Mitte steht, ergänzt einen Anweisungsblock mit dem Namen seiner Stufe und genau ein Vorher/Nachher-Paar dieser Stufe; ein Regler in der Mitte ergänzt gar nichts — deshalb wird „alle Regler mittig und keine Anmerkung“ als „nichts zu tun“ gemeldet und nicht an ein Modell geschickt. Die Anmerkung, falls vorhanden, kommt zuletzt und ausdrücklich mit Vorrang vor allem darüber.

Die Antwort wird per XHR (Server-Sent Events) gestreamt, Denk-Ausgaben werden vor der Anzeige vom Ergebnis getrennt, und ein am Token-Limit abgeschnittener Stream wird mit Warnung gezeigt, statt still als vollständig zu gelten. Der ganze Weg — Prompt-Bau, Regler-Modell, Runden-Verlauf, Quellen-Guards — liegt in der App `lingotuner` der gemeinsamen Bibliothek obsidian-kit (vendort nach `src/vendor/kit-app/lingotuner/`), ihr `core/` ohne `obsidian`-Import, festgehalten von einem Gate; genau deshalb ist er in reinem Node testbar.

## Dokumentation

- [Dokumentations-Index](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/README.md) — alle Anleitungen an einem Ort (englisch).
- [Getting started](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/getting-started.md) — von der Installation bis zum ersten getunten Text (englisch).
- [Use the Apple Intelligence endpoint](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/use-apple-intelligence.md) — auf dem Gerät über einen Apple-Kurzbefehl tunen, samt Grenzen (englisch).
- [Use Claude (Anthropic API)](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/use-claude.md) — mit Claude über den LLM Endpoint Manager tunen; der Text geht an Anthropic (englisch).
- [Troubleshooting](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/troubleshooting.md) — die genaue Meldung, ihre Ursache und die Abhilfe (englisch).

## Mitwirken

- [`AGENTS.md`](https://github.com/johannes-kaindl/lingotuner/blob/main/AGENTS.md) — Architektur, Konventionen und Fallstricke für Mitwirkende und KI-Agenten.
- [`docs/internal/SMOKE.md`](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/internal/SMOKE.md) — der GUI-Smoke: was gegen ein laufendes Obsidian geprüft wird und wie der Lauf zu wiederholen ist.
- [`docs/internal/LAB.md`](https://github.com/johannes-kaindl/lingotuner/blob/main/docs/internal/LAB.md) — der gemessene Lauf aller 16 Beispielpaare gegen ein lokales Modell, mit den Befunden, die den ausgelieferten Prompt-Text geformt haben.
- [`CHANGELOG.md`](https://github.com/johannes-kaindl/lingotuner/blob/main/CHANGELOG.md) — was sich je Release geändert hat.

## Lizenz

Code AGPL-3.0-or-later ([`LICENSE`](LICENSE)), Dokumentation CC BY-SA 4.0 ([`LICENSE-DOCS`](LICENSE-DOCS)).
