# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.24.1] — 2027-01-01

### Fixed

- There is one copy button for a result, not two.
- If LLM Endpoint Manager answers in an unexpected form, the plugin reports that there is no usable endpoint instead of failing.

## [0.24.0] — 2026-12-31

### Changed

- The request history is on from the start and keeps 50 entries, so your requests, the results and the original text are written into your vault. A value you have stored stays; set **Entries to keep** to 0 to turn it off.
- **New** no longer asks when the history holds every round: the rounds are saved first, then the panel is emptied. It still asks when the history is off, keeps fewer entries than there are rounds, or saving fails.
- In the **Request** section there is no separate field for `reasoning_effort` any more where a thinking level exists. A value stored there keeps working and stays visible until you choose another level or reset it.

### Fixed

- A command from the Obsidian CLI reports `failed` if the change could not be saved, instead of reporting success.

## [0.23.0] — 2026-12-30

### Added

- With an LLM Endpoint Manager that has model profiles, the profile of the chosen model applies to requests: sampling values, temperature, thinking level and answer length. Your own values under **Request** come first.
- The list of rounds and the preview name the model that answered.

### Changed

- An API key in the endpoint list belongs to the server it was entered for on this device. If the address of an entry changes to another server (another host or port, or `http` instead of `https`), the key stays back and the row offers **Use it here too**. Endpoints that are already set up keep working after the update.
- The endpoint list says when an entry uses a key that is not stored on this device.
- If the settings file is there but cannot be read, LingoTuner no longer starts with default settings. A notice names the file and offers **Start over with default settings**.

### Fixed

- The text of an answer in the sidebar can be selected and copied.
- **Replace selection**, **Replace note**, the logbook and restoring a version count as done only when the change is saved. If that cannot be confirmed, a message says so.
- Writing into a note that is open no longer lets Obsidian save the old text over the change, and no longer loses text typed meanwhile.
- A note that is not saved as UTF-8 is no longer changed.
- A text cut in the middle of an emoji no longer makes the request fail with HTTP 400.
- Cmd+Enter on the Mac sends the request from the panel.
- In a German interface, the reason of a failed request is a German sentence.
- Settings are less often lost when they change on two devices or cannot be saved; a notice says when a save did not reach the file.

### Security

- Queries and commands of other plugins that come with an answer stay text in your notes, in the logbook and in notes saved from past requests. Those that already stood in your note stay as they are.
- Error messages no longer repeat a server address as typed, and a request with a key is only sent to `http` or `https` addresses.
- While the LLM Endpoint Manager waits for its settings, nothing is sent to another endpoint in its place.

## [0.22.1] — 2026-12-25

### Changed

- On phones and tablets, a request with an API key now only works if the server allows requests from the app (CORS). Servers without an API key are not affected.
- If the plugin is turned off or updated while the panel still holds results you have not written to a note, a notice says how many. Results you only copied count too.
- If you give a note the name of a deleted note, the versions of the deleted one stay in **Versions of this file** and are marked “probably an earlier file of this name”.

### Fixed

- **Versions of this file** keeps its list when you rename or move a note in Obsidian while the plugin is on. Before, the earlier versions stayed under the old name.
- The **System prompt** field shows your saved prompt when you open the **Style** page again. Before, it could show the old text, and the next keystroke replaced your prompt with it.
- A setting you change while settings from another device arrive through sync is no longer set back to the older value.
- With the history on, a run is saved even if the disk refuses the file name made from the text in the **Note** field. The entry then has date and time as its file name.

### Security

- With an API key, the model list and the connection test no longer follow a redirect to another host, port or protocol; enter the final address instead. Before, the key could be sent on to the new address. On phones and tablets, a request with an API key now follows no redirect at all.
- More kinds of credentials are replaced by placeholders before your text goes to the model or into the history: `Authorization: Basic` headers, `api_key` and `client_secret` fields, and passwords after `curl -u` or `--password`. They are recognised by their form, so a short value or one without a digit can still go through.

## [0.22.0] — 2026-12-24

### Added

- "Continue in Koda" button to take the current tuning rounds over to Koda Agent (nothing is sent automatically).
- Request history (off by default): finished runs can be saved in your vault and brought back with **History** or the command **Open history**.

### Changed

- **Replace selection** and **Replace note** first open a **Review changes** dialog where you accept, reject or comment on each change.

### Fixed

- Docs: README and Getting started describe **Review changes**, the request history and **Continue in Koda**, and name a snapshot only for the writes that replace text.

## [0.21.5] — 2026-12-23

### Fixed

- Docs: the README names Obsidian 1.16.2 as the minimum version.

## [0.21.4] — 2026-12-23

### Changed

- Requires Obsidian 1.16.2 or later.

### Fixed

- Docs: "nothing leaves your machine" now applies to local servers only; a hosted provider or Claude receives your text.

## [0.21.3] — 2026-12-22

### Fixed

- "Tune selection" is also offered while the focus is in the side panel.
- LLM Lab records include the sent sampling parameters.

## [0.21.2] — 2026-12-17

### Security

- The endpoint key is only sent over https, to this device, or when the endpoint is allowed in the LLM Endpoint Manager.

## [0.21.1] — 2026-12-13

### Fixed

- Documents rewritten from a model answer keep their non-breaking hyphens and narrow no-break spaces instead of having them silently replaced.
- The description above saved presets is shown; runs from the CLI no longer pop up connection notices; open tracked changes in a note source reach the model in their rejected form, and replacing such a note now says to accept or reject the suggestions first.

## [0.21.0] — 2026-12-11

### Added

- The help row in the settings has a new button “Request a feature”.

### Fixed

- The settings page flags a missing endpoint (or model on Ollama), and presets saved or deleted while it was closed show up on next open.

## [0.20.0] — 2026-12-10

### Added

- Commands **Replace note**, **Replace selection** and **New note** for the current result. Each one does what the button of the same name does and is available while that button can be pressed.

### Fixed

- Calls through the plugin API without an endpoint no longer show a notice.
- A run in the background no longer hides the warning about a broken override file.
- The API key field of an endpoint row is wide enough to show its placeholder in full.

## [0.19.0] — 2026-12-08

### Changed

- The settings page is now an overview with sections (Style, Saved presets, Storage, Appearance, Connection) and a help line on top. Your own presets are a list of rows; each opens in a window for editing. Stored values keep working; no keys change.

### Added

- When a rewrite targets a note, the footer of the panel has the button “Versions of this file”: it shows the versions saved before earlier rewrites and brings one back.
- **Command line** (Obsidian 1.12.2 or newer): `lingotuner:status`, `lingotuner:presets`, `lingotuner:preset-save`, `lingotuner:preset-delete`, `lingotuner:connection-test` and `lingotuner:tune`. A run from the command line returns the rewritten text, changes no note and adds no logbook entry; saving and deleting a preset have a dry run.

### Changed

- LingoTuner’s code moved into the shared library obsidian-kit (app `lingotuner`); the plugin now only wires it up. Behaviour and the provider API (version 1) are unchanged.
- The help link at the top of the settings page is the same shared line as in the other plugins.
- The connection and preset blocks in the settings use the same padding and divider lines as the neighbouring rows (shared library obsidian-kit 0.117.0).
- Vendored from obsidian-kit 0.131.0 and code-kit 0.109.0.

## [0.18.0] — 2026-12-02

### Added

- New command **Start tuning**: opens the panel and starts a run with the current source; without a usable source it only opens the panel, which names the reason.

### Changed

- **LingoTuner now requires Obsidian 1.15.1 or newer.** The settings page is built from Obsidian's setting definitions only (shared libraries obsidian-kit 0.116.0 and code-kit 0.97.0).
- Stored settings that cannot be read are now named in a notice, also for broken endpoint entries: an entry with a field of the wrong type is left out as a whole.

## [0.17.0] — 2026-12-01

### Fixed

- **Two runs that write the first logbook entry of a day at the same moment keep both entries** (shared library obsidian-kit 0.115.0, path reservation since 0.114.0): Obsidian's `vault.create` does not refuse a second create of the same path while the first is still running, so the second entry could silently replace the first. The logbook file is now created once and the second run appends. "New note" and writing example overrides reserve the path the same way.

### Changed

- The panel, the settings, the language and "open the new note" use the shared building blocks (`openSidebarView`, `openPluginSettings`, `initPluginLanguage`, `openNote`); without a sidebar leaf the panel now opens as a tab.
- The model bar shows the reason for its warning as a line below the bar (shared library obsidian-kit 0.115.0); on phones the panel keeps clear of the floating navigation bar also without a home bar.

## [0.16.0] — 2026-11-25

### Added

- **The system prompt can be edited in the settings** („System prompt“, shared library obsidian-kit 0.110.0 `system-prompt-setting`). It replaces the role and rules at the top of the prompt; the dial instructions, example pairs and the note are added as before. Order: the settings field (if not empty), then `system.md` in the override folder, then the shipped text. Leaving it empty keeps the shipped text, which follows later updates; "Edit shipped prompt" fills the empty field without saving, "Reset to the shipped prompt" copies your own text to the clipboard first.

### Changed

- **The panel is built on the shared prompt-window frame** (obsidian-kit 0.109.1 `buildPromptPanel`, `createPromptPanelHost`; UI-STANDARD §8 „Auftrags-Fenster“). Source, presets and the four dials sit where the frame puts a plugin's own controls; the note is the frame's optional instruction field; model line, answer area, rounds list and the write buttons come from the frame.
- **A run survives closing the panel.** Close the panel while it tunes, open it again: the text is still streaming in, and a result that finished meanwhile waits as a round. With the panel closed, the status bar shows "LingoTuner: running" or "result waiting" (new setting „Status bar“, on by default).
- **Closing the panel with unapplied rounds asks** whether to keep or discard them.
- **Writing goes through the frame, with a snapshot first.** "Replace note" keeps the frontmatter, refuses when the note body changed since the run, and stores a snapshot of the whole note in the plugin's folder before it writes (Cmd+Z in the note still undoes it). The confirmation dialog before replacing the note is gone; the snapshot and undo take its place.
- **The streaming answer is plain text; Markdown appears in the result preview** once the run is done. The preview renders the model's text neutralised and under the shared link guard.
- **"Copy" is a copy button on the result preview**, not a fourth button in the row.
- **"Tune again from source" is a button above the rounds** once there is a round; "Tune" on a result refines the active round, as before. Selecting an earlier round and tuning refines that one.
- **Cancelling keeps no partial round.** The partial text stays visible in the answer area; the round list only holds finished results.
- **The frontmatter boundary follows Obsidian's own reading** (obsidian-kit `locateFrontmatter`): an empty frontmatter block counts, and a later `---` divider in the text no longer counts as its closing line. Before, "Replace note" on a note with an empty block could have treated text up to the first divider as frontmatter.
- **"Replace selection" writes through the frame** (obsidian-kit 0.111.0, target `selection`): it takes a snapshot of the whole note first, keeps leading line breaks and trailing whitespace of the selection as before, refuses in reading view, and still finds the selected text when whole lines were added or removed above it during the run. If the text at that place changed, nothing is written and the panel says why. Cmd+Z in the note undoes it when the note is open.
- **"New note" is created by the shared library** (`createNote`): same folder setting and name as before (`<source note> (tuned).md`, pasted text `LingoTuner <date time> (tuned).md`, a taken name gets ` 2`, ` 3` …), opened in a new tab. The name now passes through the filename policy (the Filename Sanitizer plugin, if installed), and the panel stays on its source afterwards.
- **Text typed into the note field during a run is kept** when the run ends (shared library fix B11).
- **Nothing to do is reported, not blocked:** with all dials in the middle and an empty note, Tune stays clickable and the status line says why nothing was sent.
- **The panel is called "Style interpreter"** (German „Stil-Dolmetscher“) instead of the plugin name, and its commands say what they open: **Open style interpreter** and **Open style interpreter with selection** (before: "Open panel", "Open panel with selection"; UI-STANDARD §11). The command ids stay the same, hotkeys keep working.
- **The source is a segmented switch** (obsidian-kit 0.112.0 `buildSegmentedControl`): Selection · Active note · Text field as one radio group with arrow keys, filling the row; in a narrow sidebar the labels wrap instead of pushing the panel wider.
- **Touch targets on the phone are at least 44 px**: the source switch, the preset chips, the save-preset button and the four dials (before: 21.5 px chips, 6 px dial track).
- **Shared libraries obsidian-kit 0.113.0 and code-kit 0.93.0.** On the phone the bar with Replace, New note and Discard only appears once there is a result and takes the drawer's background; on the desktop it keeps clear of the status bar.
- **The selection is captured by the shared library** (obsidian-kit 0.112.0 `captureSelection`, `mainMarkdownView`): it also finds a note in a pop-out window, and with no note open at all the panel says "no note" instead of showing an old selection.
- **"Save as preset" asks for the name in the shared text dialog** (obsidian-kit `promptText`): Enter confirms, an empty name keeps the dialog open, Cancel and Escape close it without saving.
- **Removed 47 interface texts that nothing displayed any more** (left over from the panel before the shared frame); a test now keeps every text in use.
- **README, getting-started guide, troubleshooting and screenshots describe the new panel**: the ways out per source, the copy button on the preview, the snapshot before writing, runs that survive closing the panel, and the system prompt setting.

### Fixed

- **The send button says "Tune" before the first round.** With a selection or the active note as the source, it read "Refine this result" although there was no result yet; it now reads "Tune" before and after the first round (with a round, it tunes the result you are looking at).
- **Clicking a preset moves the dials at once.** Since the panel moved onto the shared frame, the chip and the dials only redrew with the next run; the run itself already used the preset.

## [0.15.3] — 2026-11-24

### Security

- **A secret glued to a word is now redacted before it reaches the lab log and the request** (shared library code-kit 0.87.0): `key_sk-proj-…`, `my_AKIA…` and `x_Bearer …` stayed in clear text before. Ordinary words that end in `sk` (`task-…`) stay untouched.

### Changed

- **The link guard carries the library's current version** (obsidian-kit 0.106.0); the code is unchanged.
- **The panel's run guard and the round chain come from the shared library** (code-kit 0.87.0 `createRunSlot` and `chainOf`) instead of private copies. Behaviour is the same for the plugin's own rounds; a broken round chain (a round pointing at itself or forward) now yields no source instead of looping forever.

## [0.15.2] — 2026-11-19

### Changed

- **The selection command is named for what it does (UI-STANDARD §11).** It only remembers the selection and opens the panel, it does not tune anything; the palette now shows "Open panel with selection" (was "Tune selection"; German: "Panel mit Markierung öffnen", was "Markierung tunen"). The command id stays, so bound hotkeys keep working.

## [0.15.1] — 2026-11-15

### Changed

- **The model row follows the endpoint manager more closely** (shared library obsidian-kit 0.93.0): when the manager is switched off or comes back, the model row notices within about two seconds and redraws, without a restart.
- **A removed `iframe`, `frame`, `object` or `embed` in a model answer stays in the page for another 250 ms as a hidden, empty shell** (link guard of code-kit 0.73.0). The error box "A JavaScript error occurred in the main process" that Obsidian could show for an `iframe` with an `app:`, relative or `file:` target no longer appears.
- **The copy button of the reasoning block has its own style rule** (`COPY_BUTTON_CSS` of the shared library); it looks the same.

## [0.15.0] — 2026-11-14

### Changed

- **The model dropdown in the panel lists the models of all your endpoints, grouped by endpoint** (shared model row of obsidian-kit 0.89.0). The first entry is "Automatic" (with the endpoint and its default model), every endpoint has its own group with "Default (…)" and its models, the last entry "Manage endpoints …" opens the settings of the endpoint manager and selects nothing. A choice fixes endpoint and model for this plugin only, never the model of another plugin; an endpoint that does not answer keeps its group with a disabled note ("not reachable", "no models reported"). If the chosen endpoint was switched off, deleted or lost its key, the row shows "Automatic" with a warning symbol and the reason in its tooltip, and your saved choice stays untouched. The row redraws itself when the endpoint or the choice changes elsewhere, and the open list is never redrawn while you are choosing. Without the endpoint manager the row stays a plain list as before.
- **The model row and the model choice now name and bind the endpoint the endpoint manager really uses** (before: the first switched-on one, even when it was not reachable). A model choice made while the chosen endpoint is switched off or deleted now applies to the automatically chosen endpoint.
- **The thinking level of gpt-oss models that cannot be turned off is "minimal" again** (code-kit 0.65.0; since 0.39.0 it was "low"): the list offers minimal, low, medium, high, a stored "off" is sent as `reasoning_effort: "minimal"`, and the level text "minimal" exists in English and German. Measured only on a gpt-oss behind Open WebUI; LM Studio and direct Ollama are not measured.

## [0.14.1] — 2026-11-14

### Security

- **Links and forms in model answers are now cut harder.** The link guard of the shared library (obsidian-kit 0.88.0, code-kit 0.68.0) removes event-handler attributes (`on*`) from every element of an answer, and `form`, `formaction`, `ping`, `commandfor`/`popovertarget` and `label for` as well; a model answer can no longer submit a form or fire a script-like attribute. Only the four guard modules moved to the new version, the rest of the shared library stays where it was. The GUI smoke has new checks that measure this in the real window.

### Fixed

- **The plugin no longer carries a regular expression that Safari before 16.4 cannot parse.** The e-mail redaction rule (`redact`, code-kit 0.60.0) matches the same addresses without a lookbehind, so the plugin loads on older iPhones and iPads.

## [0.14.0] — 2026-11-03

### Changed

- **The thinking level in the model row is a symbol where the row is narrow** (○ for off, ▄ for medium, next to the brain icon), so the model name keeps its room (in the side panel, 277 to 328 px wide, the row now folds the level at a width below 340 px instead of 260 px, so the model name stays readable; obsidian-kit 0.77.1). The list of levels still shows the full names, and an entry now reads "▄ Medium"; the name of the dropdown for screen readers is unchanged (obsidian-kit 0.76.0).
- **The status line under the run buttons is the shared status component** (a circle while idle, a spinner while the model writes, a check, a cross, a warning when you stopped the run) with the same look as before; the text is still announced as the label (obsidian-kit 0.76.0).
- The shared library moved from obsidian-kit 0.74.0 to 0.77.1. Nothing else of the skipped releases reaches this plugin: 0.75.0 adds a writer for code-block bodies, 0.76.1 a helper for the chat spacing of plugins with a chat window (LingoTuner has none), and the new choice dialog of 0.76.0 is not used here yet. The row "Level picker in chat" in Settings → Request is not shown by the library any more when the plugin has a model row (it is gone here since 0.13.0).

### Fixed

- **After you switch the endpoint in the settings, the thinking-level dropdown of the open panel now appears on its own.** It used to stay missing until something else redrew the panel (for example a click in another note), because the model row read the model family and backend only when it was drawn and the settings did not tell the panel that the resolution had changed. Found with the library update (the dropdown showed up only after a manual refresh); measured at the real change in the settings, with a test that turns red without the fix.

### Documentation

- The README pictures show the thinking level in the model row: the demo model now has a name with a recognised family, so the row behaves like it does with a real model.

## [0.13.0] — 2026-11-01

### Changed

- Vendored `obsidian-kit` 0.74.0 (was 0.70.0) and `code-kit` 0.40.0 (was 0.37.5). You will notice the following.
- **The model row is a single line.** Model, thinking level and "Reload models" sit side by side, without a visible label; a long model name is shortened (at least 6 em) and its full name is the tooltip of the dropdown. In a panel narrower than 260 px the small brain symbol before the thinking level goes away first.
- **The thinking control in the model row is a dropdown with the levels of the chosen model, no longer an on/off button.** A local model offers "off" only where it can be turned off, then low, medium and high. A model without a recognised family offers the generic list on LM Studio and Open WebUI and no control on other servers, because nothing would be sent there. Its accessible name states the level and, where the model has one, the model's own default.
- **Claude models get the levels of their own model**, including "extra high" and "maximum" where the model has them. A stored "off" on Claude now sends the model's default level (more thinking, more time and cost per answer, until you lower the level yourself). Claude behind Open WebUI has no thinking control any more, because its compatibility layer ignores the setting.
- A stored "off" is mapped onto the levels of the model you use: on gpt-oss, which cannot switch thinking off, it is now sent as "low" (it went out as "minimal" before). The stored value itself stays untouched until you choose a level.
- On Claude Opus 4.6, Sonnet 4.6 and Opus 4.5 no `temperature`, `top_p` and `top_k` are sent on any backend (these models are now recognised as the Claude family).
- **"Reload models" is 44 × 44 px on a phone**, up from 30 × 26, so it is easier to hit; the symbol keeps its size.
- A link in a generated text that LingoTuner had to cut (`javascript:`, or `obsidian://` while that is blocked) now looks like plain text: no colour, underline, pointer or arrow. It used to look like a link that does nothing.
- The README images show the new model row.

### Removed

- The setting "Level picker in chat" (German: "Stufenwahl im Chat") is gone: the model row always shows the levels as a dropdown, so the switch decided nothing. The stored value stays in your data and is ignored.

## [0.12.0] — 2026-10-25

### Fixed

- The settings tab rebuilds every time it is opened (last request, deviations from the profile), not only the first time after the plugin was loaded.

### Changed

- Vendored `obsidian-kit` 0.70.0 (was 0.63.0) and `code-kit` 0.37.5 (was 0.31.0). You will notice one thing: an `obsidian://` link in a generated text loses its target and stays as plain text (`file:` and `app:` targets go too); web, mail and note links are unchanged.
- The panel's model row is now the shared model row: the model dropdown, a "Reload models" icon and the thinking toggle sit in one row above the run buttons, and the row wraps instead of cutting off in a narrow panel.
- "— (server picks)" is now "Automatic" (with the endpoint's default model in brackets when it names one) and is always in the list.
- A model you selected that is no longer loaded stays selected and is marked "(saved)". The list keeps the order the endpoint gives it; it used to be sorted alphabetically.
- Reloading the models announces the count to screen readers ("2 models loaded").
- A warning sign next to the dropdown says when the endpoint does not answer or returns no model list. With the LLM Endpoint Manager installed, the last entry "Other endpoint …" opens the manager's settings.
- Switching the model no longer redraws the whole panel, so a text box you are typing in keeps its cursor. The row is locked while a run is in progress.
- A failed model switch is shown in the status line.
- The panel has its own icon, a speaking head (`speech`), in the ribbon and on the tab. It used the sliders icon, which the Settings Assistant also shows, so the two could not be told apart at a glance.

## [0.11.0] — 2026-10-18

### Changed
- Vendored `obsidian-kit` 0.63.0 (was 0.62.0) and `code-kit` 0.31.0 (was 0.28.1). You will notice six things:
- The thinking block in the result area has a copy button next to its title. It copies the thought as plain text and shows a check mark for a moment; clicking it does not open or close the block.
- A long line in the streaming answer (for example JSON without spaces) wraps instead of running out of the panel on the right.
- The thinking button now reads "Thinking: lowest level" when "off" is not possible (Gemma 4 in LM Studio, Claude); the reason is in the tooltip. It used to read "Thinking: off (can't fully turn off)".
- With LM Studio, thinking and image support of a model are now read from the model's own metadata instead of only guessed from its name, so the thinking button can appear for more models.
- Settings, "Request" section: the note "model family detected" has a button "Set family in manager" that opens the settings of the LLM Endpoint Manager; a warning appears when the model you send is not loaded in LM Studio and sending would unload another one; for Claude the field reads "Thinking effort (effort)" instead of "(reasoning_effort)".
- A connection type that the endpoint asks for and this plugin does not provide now gets its own message ("The endpoint needs a connection type this plugin does not support (…)") instead of the Apple Intelligence shortcut error.
- Nothing else is visible: the other kit changes concern other plugins (path and folder helpers, slash menu, error texts for image and audio providers).

## [0.10.0] — 2026-10-16

### Added

- **Claude (Anthropic API) works through the LLM Endpoint Manager.** If the manager offers a Claude endpoint, it now appears in the endpoint dropdown and LingoTuner tunes with it: the answer streams, the thinking shows in the thinking block, and a failure in the middle of the answer shows the message from the API while the part that arrived stays in the preview. Your text goes straight from Obsidian to Anthropic with your own key, so choose it on purpose. Thinking cannot be turned fully off on Claude (the button offers the lowest effort), and LingoTuner sends no sampling values (temperature and the like) because these models refuse them. See `docs/use-claude.md`.

### Changed
- Vendored `obsidian-kit` 0.61.0 (was 0.60.1) and `code-kit` 0.28.0 (was 0.27.1). You will notice four things:
- Gemma 4 in LM Studio no longer shows its thinking as the result. LM Studio ignores "thinking off" for this model and writes the thought into the answer text; the result area now takes that text back as soon as the answer starts, so the result is only the answer and the thought sits in the collapsible thinking block.
- With "thinking off" on Gemma 4 in LM Studio the plugin now sends the lowest thinking level, because LM Studio ignores "none" there. The model still thinks a little (a few more tokens and a bit more time). The thinking button says so ("cannot be fully turned off here"), and the "Request" section shows the same note.
- If the LLM Endpoint Manager is switched on only after LingoTuner, the plugin now picks it up in the same session instead of staying on the local endpoint list until you reload.
- A backend or model family that this version does not know yet no longer makes a request fail; the "Request" section names it and sends only the standard fields.
- Nothing else is visible: the other kit changes concern other plugins (Claude profile, tool-argument check, index guard).

## [0.9.3] — 2026-10-14

### Changed
- Vendored `obsidian-kit` 0.60.1 (was 0.59.1) and `code-kit` 0.27.1 (was 0.24.0). You will notice two things:
- When a run finds no endpoint, the message now names the actual reason: an endpoint you chose in the LLM Endpoint Manager that is switched off, that has been removed, that has no API key stored yet, or that cannot be reached. Each text says where to fix it. Before, only the missing-key case had its own text, and it was never shown, because the connection reported "no endpoint" instead. Without the Manager, the old message "No reachable endpoint" stays.
- The thinking button in the panel has a visible gap between its icon and its label (the style now comes from the kit).
- Nothing else is visible: timestamps for the log book and for new notes, and the id of your own presets, come out exactly as before (the preset id is part of the public API and keeps no umlaut transliteration).


## [0.9.2] — 2026-10-12

### Changed
- Vendored `obsidian-kit` 0.59.1 (was 0.57.0). You will notice three things:
- Settings, endpoint list: the "move up" and "remove endpoint" buttons stay together, and the address and the model ID stay fully visible at normal width; in a narrow window the block of model and buttons moves as a whole into a second line, right-aligned.
- Result area: the result now follows the stream to the end even when a large block (a table, a code block, a long paragraph) arrives in one piece, as long as you are at the bottom. If you scroll up, it still does not pull you back down.
- Settings, "Request" section: for a model whose family is not known yet it now reads "not detected yet" plus a hint that this is normal for a freshly added endpoint and that the LLM Endpoint Manager keeps family and backend; the sampling fields read "not sent yet — waiting for the model family". Nothing changes in what is sent.
- Nothing else is visible: kit 0.58.0 only adds a test helper.

### Fixed
- The right-hand label of a tuning slider (for example "diplomatisch" on the Directness slider in German) no longer runs into the right edge of a narrow sidebar: the labels keep their width and the slider itself gives way.

## [0.9.1] — 2026-10-12

### Changed
- Vendored `obsidian-kit` 0.57.0 (was 0.56.0) and `code-kit` 0.24.0 (was 0.23.0). Nothing changes for you: the shortcut-failure classification (Apple Intelligence shortcut errors) now comes from the kit and behaves identically.

### Fixed
- The panel's model dropdown no longer cuts off its first entry. "Server picks the model" was clipped to "Server picks the r" in a narrow sidebar (German: "Server wählt das Mode" at standard width); the entry now reads "— (server picks)" / "— (Server wählt)", the same wording as the endpoint rows in the settings.

## [0.9.0] — 2026-10-12

### Changed

- **The connection now comes from obsidian-kit 0.56.0 and code-kit 0.23.0.** Visible effects:
  - **Context length per endpoint row.** Below a reachable row with a model the settings show "Context: loaded N · max M tokens" (only "max M" while the model is not loaded; nothing when the server names no number). It is read from LM Studio (`/api/v0/models`) or Ollama (`/api/show`), each attempt with a 5-second limit.
  - **The model dropdown of a row offers "— (Server picks)" again.** Choosing it removes the row's model, so the server decides (an endpoint that rejects an empty model name, such as a hosted provider, then answers with its own error).
  - **Long streamed answers render faster and leak less.** The guard that keeps model output from loading remote content now works incrementally: far less work for long answers, and fewer cases that still load something (for example `video poster`, SVG `feImage`).
  - **Closing the panel while an answer is still rendering no longer cuts off the last guard pass** (the writer waits for the running block before it detaches).
  - **The `<think>` stripping that checks every answer is linear.** A degenerate answer with tens of thousands of `<think>` tags used to freeze for seconds.
  - The wording of the status icons and input hints in the endpoint list is now the kit's (English and German).
- **The round history comes from code-kit `rounds`** (the same building block as the other plugins). Nothing changes for you; selecting a round outside the list or by a non-integer index is ignored, and nothing is cut off when you step back and tune again.
- **`loadRequestSettings` comes from code-kit.** The old *suppress thinking* switch still migrates once into the request profile (a stored level wins; `true` becomes "off", `false` the on-level); only the old field name and mode stay in the plugin.

### Fixed

- The GUI smoke no longer picks the first model of the server's list for the run section; it takes `--model <id>` (without it that section is reported as skipped, not failed).

## [0.8.0] — 2026-10-11

### Changed

- **The global *Model* setting is gone; each endpoint row carries its own model.** An existing value moves once into the rows that had none. The model dropdown in the panel now writes into the active row (with the LLM Endpoint Manager: into the choice), and "let the server pick" empties it. With the Manager, the panel now shows the model that is actually used, including the Manager's default, instead of only an explicit choice.
- **The *Model* row in the settings and its *Load models* button are removed** (the endpoint row has its own model field). The model list is still loaded for the panel dropdown.
- The connection now comes from obsidian-kit 0.53.0 and code-kit 0.21.1. A fenced Mermaid diagram in a model answer that could load remote content is shown as plain text.
- The connection now masks `Bearer` tokens more broadly (code-kit 0.21.x: from 8 characters, case-insensitive, `=` allowed in the token). Prose such as "Bearer authentication" is sent to the model as `Bearer [redacted-token]` and comes back that way in the answer.

## [0.7.0] — 2026-10-09

### Changed

- **The connection now comes from obsidian-kit 0.51.2** (`createLlmConnection`, with code-kit 0.15.0) instead of a local resolver, chat client and backend probe. Endpoint source, endpoint list, model list, request section and the thinking/sampling profile run through one kit building block. Visible effects:
  - **The "Timeout (seconds)" setting is gone.** The waits are fixed: up to 600 seconds for the first token (a model that loads on first use can take minutes; the default was 60 seconds), and 120 seconds of silence once an answer has started. The error text no longer suggests raising a setting. An old `timeoutSec` in your data file is dropped on the next save.
  - **API keys move into Obsidian's keychain.** Keys already stored in the endpoint list are migrated the first time the connection is resolved; afterwards `data.json` no longer carries them. This needs **Obsidian 1.11.4** (the minimum was 1.8.7).
  - **Secrets are redacted before they are sent.** Tokens, API keys, `Bearer …` values and PEM blocks in your text are replaced by placeholders on the wire and put back into the answer you see. The Lab recording shows what was sent (placeholders), not the originals.
  - **Model output is rendered defanged.** In the panel, the result preview and the stream area show images as text, escape `<`, and no longer apply code-block formatting (so a model cannot trigger a code-block plugin or load an image with your data in its address). The text that **Replace**, **Copy** and **New note** write is the original.
  - **A stored endpoint-manager choice only applies while the manager is installed.** Without it, the local model setting always wins; before, an old manager choice could override it.
  - The endpoint list, the status icons and the deviation notice now use the kit's wording (for example "Test connection", "Try this endpoint first", "Timed out"); the deviation notice ends on "Request" in English quotes.
  - The copied kit styles gained `.okit-request-status.is-error` (a failed save in the request section turns red).

## [0.6.1] — 2026-10-03

### Changed

- The changelog is now written entirely in English.

## [0.6.0] — 2026-09-30

### Added

- The GitHub release now also carries a ready-to-unpack `lingotuner.zip` (the plugin folder with `main.js`, `manifest.json` and `styles.css`) and a `checksums.sha256` file. For a manual install, download the zip and unpack it into `.obsidian/plugins/` instead of creating the folder and saving three files by hand.
- **Apple Intelligence (on-device) as an endpoint.** With the LLM Endpoint Manager 0.4.0 the endpoint dropdown also offers "Apple Intelligence (on-device)"; a tune then runs through an Apple Shortcut instead of HTTP. Limits: the answer arrives all at once (no stream), is capped at about 4096 tokens, Shortcuts briefly comes to the front, and only one request runs at a time. The Model field stays empty. Failures of the shortcut (timeout, busy, cancelled, error) show their own message instead of an HTTP error. See the new guide "Use the Apple Intelligence endpoint".

### Changed

- obsidian-kit 0.46.0 and code-kit 0.9.0 (was 0.43.0 and 0.7.0, chat client 0.44.0). Brings the shortcut bridge and transport choice; the endpoint dropdown, model picker and other kit parts are updated with it. A source that uses the Shortcuts transport no longer probes a backend.

## [0.5.0] — 2026-09-26

### Changed
- **Chat client from obsidian-kit 0.43.0** (`createChatClient`), replacing the local XHR client. Visible effects:
  - After the first token, a stall of **120 seconds without data** now ends the run with "No answer within 120 seconds". Before, only the wait for the first token was limited (setting *Timeout*), and a stream that went silent later hung forever.
  - A server that **refuses the XHR stream** (origin / CORS check) is retried once without streaming through Obsidian's `requestUrl`; the answer then appears all at once. The "stream blocked (CORS)" message only shows when that request fails as well.
  - HTTP errors carry the server's message on one line, also for `200` answers that hold an error body, and a context overflow is reported as an HTTP error.
  - The Lab recording measures `ttftMs` from the first byte of the answer (also reasoning) as before, now taken from the client's timing.
- **Lab recording through `logToLab`** (kit `lab-client`): a Lab that returns a promise instead of an id no longer slips through, and a Lab with another `apiVersion` is named once per session in the console instead of looking like "no Lab".
- Kit vendoring raised to 0.43.0; the copied styles for the endpoint list (`>` child selectors, so a nested setting keeps its label) and the streaming area (empty status and reasoning slots take no space) follow the kit.

## [0.4.0] — 2026-09-26

### Added
- Help row at the top of the settings with links to the documentation and the issue tracker (English and German).

## [0.3.3] — 2026-09-26

### Added
- **User documentation.** `docs/README.md` as an index, plus *Getting started* and *Troubleshooting* (the messages verbatim from the plugin, each with cause and remedy). The README links them in the "Documentation" section.
- **README images** (hero, rounds, settings, dials), reproducible via `npm run shots`; recording contract in `docs/images/README.md`.

### Fixed
- **The row of the active round was cut off on the left at the default sidebar width.** A button keeps its text on one line and centres the overflow; the row now wraps. The GUI smoke measures this with the new check R1 (at ~300 px, counter-test red on the old state).

### Changed
- `docs/LAB.md` and `docs/SMOKE.md` now live under `docs/internal/` (maintenance material, not user documentation).

## [0.3.2] — 2026-09-25

### Fixed
- **The recording in `llm-lab` was silently off.** The Lab client checked for `apiVersion 3`, but `llm-lab` has delivered version 4 since 2026-09-03 — `readLabApi` therefore returned `null`, and no tune was recorded (without an error message). The client now speaks version 4.

### Added
- Every tune run carries a `turnId` in the Lab recording (one tune = one user action), so that the Lab can bracket related calls.

## [0.3.1] — 2026-09-24

### Changed
- `authorUrl` in the manifest points to the GitHub profile again (return to the Community Store); no functional change.

## [0.3.0] — 2026-09-23

### Changed

- **Sampling values, thinking level and token budget now come from the request profile (`code-kit` `sampling-profiles`) instead of a hard-coded temperature.** LingoTuner sends in the mode `transform`; the former fixed temperature `0.3` becomes the mode default `0.2` — **behaviour change**, visible in the golden request. The old switch "Skip thinking step" is migrated once to a thinking level per mode (`suppressThinking: true` → off, `false` → low); the old field is no longer stored afterwards.
- New, collapsible "Request" section in the settings (below the endpoint section): shows model family and backend, which fields are sent and why, allows own values per family, shows the last request sent and deviations of the running session.
- The thinking button in the panel now recognises the model family via the endpoint (LLM Endpoint Manager or name guess) instead of a plain name heuristic, and offers four levels (off/low/medium/high) where needed instead of only on/off.
- No more `chat_template_kwargs`/`reasoning_budget` in the request body; gpt-oss never gets `reasoning_effort: "none"` (the model demonstrably thinks *more* than with `"low"`).

### Fixed

- **Thinking toggle now shows its state without relying on color alone** (UI-STANDARD §8, state-button contract) — `aria-pressed` was missing entirely. Fixed: `aria-pressed` follows the state on every render, icon switches `brain` ↔ `brain-cog` for on/off instead of always showing `brain`. Native `disabled` and the tooltip via `think.hint` were already correct.
- Endpoint list: style for additional and key fields brought up to date (kit 0.37.0).
- An API run (`quiet: true`) no longer shows a `Notice` when a logbook entry fails, but, like the override error, writes only to `console.warn` next to it — a foreign caller should not push an unrequested message into the user's window.
- The status indicator is now also updated on a pure patch (`patchPanel`, without a full draw) — until now it stayed put until the next full draw arrived (harmless today, because every caller triggers a full draw anyway, but not a property of the function itself).

## [0.2.0] — 2026-09-15

### Added

- Fetches endpoints from the LLM Endpoint Manager when installed (kit `endpoint-source` 0.37.0); the local list remains as a fallback. New settings field `choice` (choice versus the manager, empty = automatic).

## [0.1.2] — 2026-09-11

### Changed

- The streaming answer area now comes from obsidian-kit 0.34.0 (`buildStreamArea`, `createStableWriter`) instead of being built here; LingoTuner is its first consumer. Same behaviour, one shared building block.
- The panel is one single scrolling area. Nothing inside it shrinks or gets cut off any more — with a long result the output buttons sit below the answer and take a scroll to reach.

### Fixed

- On a short panel the dials, the text field and the output buttons all stay reachable: instead of dividing a fixed height between the controls and the preview, the whole panel scrolls.

## [0.1.1] — 2026-09-07

### Added

- A "Reset" button in the run row clears session, preview, reasoning, note and text field and cancels a running stream. It appears as soon as there is something to reset, and asks before discarding a session that already has rounds. The dials stay as they are.

### Fixed

- Typing survives the end of a run: the final redraw puts focus and cursor back into the field they were in, instead of dropping them on `<body>` while you wait for the result.
- The output buttons stay reachable on a short panel: the preview floor yields (`min(14em, 40%)`) instead of pushing them out of a panel that clips its overflow.
- Streaming no longer yanks the view back to the bottom while you are reading further up; it follows only when you are already at the end.
- The text field can be typed into again: a caret move inside the panel no longer redraws it, so the field under the cursor survives (it was rebuilt on every `selectionchange`, which took the focus away immediately).
- Long output stays inside its own scrolling preview box instead of running on top of the four output buttons; the action bar now sits below it and keeps its place.
- The run row (tune, refine, reset, model) stays put instead of scrolling out of reach once a result fills the panel.
- Model reasoning is streamed into an open block as it arrives, above the answer, instead of appearing only once the run has finished.
- The run timeout is now cleared by the first token of any kind, so a reasoning model that thinks for a while before answering is no longer cut off.
- A new note made from a text-field run is named with a date stamp instead of whatever note happened to be selected; a run from a note keeps that note's name through every refine round.
- The active endpoint is resolved once at load, so the settings list marks the active row before the first run instead of after it.
- An unreadable override file is reported only when the set of problems changes, and never as a notice for runs started through the plugin API.
- The root of a refine chain is found by a tested pure function instead of a private view method.
- A stream started with an already-aborted signal now rejects instead of hanging forever.
- The status indicator is neutral before the first run instead of showing a green success state, and a cancelled round is marked as cancelled in the round list.
- Disabled chips, model picker and history rows are visibly disabled; the truncation warning uses the warning colour instead of the error colour.
- The model list arriving mid-stream no longer redraws the panel and tears down the preview.
- The logbook dial line is localized only — the English duplicate behind it is gone.
- README and `docs/LAB.md` state what the lab run actually measured.

## [0.1.0] — 2026-09-07

### Added

- Four style dials, a note field, streaming preview, presets, round history, four outputs, provider API, llm-lab logging, logbook.
