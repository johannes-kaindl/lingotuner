---
plugin: lingotuner
bereich: how-to
summary: "Each entry starts with what you see — the wording is the plugin's own English text — then the cause and what to do."
---

# Troubleshooting

Each entry starts with what you see — the wording is the plugin's own English text — then the cause and what to do. If yours is not here, see [Getting help](#getting-help).

## No reachable endpoint

> No reachable endpoint. Check the connection in the settings.

**Cause:** none of the addresses under **Endpoints** answered. In the settings each row shows its own status; the wording says why:

| Row status | Meaning |
|---|---|
| Connection refused — server not running or wrong port. | The server is off, or the port in the address is wrong. |
| Unknown host — typo in the address? | The host name does not resolve. |
| Timed out — network unreachable. | The machine is not reachable from here. |
| Answers, but is not an OpenAI-compatible endpoint. | Something answers, but it is not a chat-completions server. |
| Access denied — API key missing or invalid. | The server wants an API key. Enter it on that row. |
| Not reachable — the key is not sent unencrypted to this address | The row has an API key and its address is plain `http` to another device, for example a server in your home network. The key is not sent, so the row is skipped. |

**Fix:** start the server and load a model, then press **Test connection** in the settings. Local servers usually need a port, for example `http://127.0.0.1:1234`.

**Key belongs to another server** (below the row): the address now points to another server than the one the key was entered for on this device, for example after a sync. Choose **Use it here too**, or enter a new key.

**Key missing on this device** (below the row): the row uses an API key that is not stored on this device, for example on a new one. Enter it in that row.

**Key over http to another device:** use an `https` address, or switch on **Allow unencrypted in the home network** below the row. The key then travels unencrypted and anyone on the network path can read it. If the LLM Endpoint Manager is installed, the endpoint and this permission are set there. An address on this device (`127.0.0.1`, `localhost`) needs no permission.

## Stream blocked (CORS)

> The server is reachable, but the stream was blocked by the browser (CORS). In LM Studio enable CORS in the server settings; for Ollama set OLLAMA_ORIGINS=app://obsidian.md.

**Cause:** the result is streamed from the origin `app://obsidian.md`, and a server can answer a plain request while refusing that origin. The connection test passes, the stream does not. The plugin then retries once without streaming, and you only see this message when that request fails as well. On a phone or tablet with an API key there is no way around CORS: the connection test and both attempts fail.

**Fix:** in LM Studio switch on CORS in the server settings, or start it with `lms server start --bind 0.0.0.0 --cors`. For Ollama set `OLLAMA_ORIGINS=app://obsidian.md` and restart it.

## The model only reasoned

> The model only reasoned and returned no text. Turn thinking off or raise the token limit.

**Cause:** a reasoning model used its whole token budget on thinking.

**Fix:** lower the thinking level in the model row of the panel (pick “off” where the model offers it), or raise the token budget under **Settings → LingoTuner → Request**.

## The answer was cut off

> The answer was cut off by the token limit — the result may be incomplete.

**Cause:** the model hit the token budget mid-answer. The partial text is kept, with this warning.

**Fix:** raise the token budget under **Request**, or tune a shorter text.

## No answer in time

> No answer within {N} seconds. Check the server.

**Cause:** no first token arrived within 600 seconds (a model that loads on first use can take minutes), or an answer that had started went silent for 120 seconds.

**Fix:** check that the server is running and the model is loaded, or load the model in the server before you press **Tune**. The waits are fixed and not a setting.

## The server rejected the request

> The server rejected the request ({status}): {message}

**Cause:** the server answered with an error, for instance because no model is loaded or the model of the endpoint row does not exist there.

**Fix:** load a model in the server, or choose "Automatic" in the panel's model row, or pick another model from the list.

## Tune does nothing

> All dials are in the middle and the note is empty — nothing to change.

**Cause:** with every dial in the middle and no note there is no instruction to give, so nothing is sent.

**Fix:** move a dial, pick a preset, or write a note. A note alone is enough.

## The panel says it cannot use the text

| Status line | What to do |
|---|---|
| Select some text in a note first. | Select text in the editor, or switch the source to **Active note** or **Text field**. |
| Open a note in the main area first. | Open a note in the main editor area. |
| The note is in reading mode — switch to editing mode to use it. | Switch the note to editing mode. |
| Paste or type the text to tune. | The **Text field** source is empty. |

## Replace selection or Replace note writes nothing

> The selection or note changed since this result was made — select the original text again or tune anew. The selected text has changed since the run started; nothing was written. Select it again and repeat. The note is in reading view; nothing was written. Switch it to editing.

**Cause:** **Replace selection** and **Replace note** write only into the text the run started from. If the selected text or the note body changed in the meantime, or the note is in reading view, the plugin writes nothing rather than overwrite something you edited.

**Fix:** switch the note to editing, select the original text again, or press **Tune again from source**. **New note** and the copy button always work.

> Could not confirm that the change was saved in “…”. Check the note before you try again.

**Cause:** saving the note failed or took too long, for example on a full disk or a network drive that is gone. The text may be in the open editor only.

**Fix:** look at the note and make sure it is saved before you apply the result again.

A note that is not saved as UTF-8 is not changed. Convert it to UTF-8 first.

## LingoTuner does not start

> LingoTuner has not started, because its settings file cannot be read (…).

**Cause:** the plugin's `data.json` is damaged, only half synced or held by another program. Until it can be read, the panel, the commands and the settings tab are missing. The file stays as it is. If you closed the notice, **LingoTuner: Check settings file** in the command palette shows it again.

**Fix:** if a sync is still running or another program is using the file, let it finish. Otherwise restore the file from a backup or from the version history of Obsidian Sync. LingoTuner then starts by itself.

If there is no good version, press **Start over with default settings** in the notice. Your saved presets are stored in the same file and are gone after that. Choose your endpoint again before you send a text: otherwise the first available one is used. Your synced devices get the new settings too. The damaged file stays in the plugin folder as `data-unreadable-….json`. It can contain passwords or tokens, so delete it when you no longer need it.

> LingoTuner: The damaged settings file could not be renamed, so nothing was changed (…).

**Fix:** check whether the file is write-protected or in use by another program, then run **LingoTuner: Check settings file** and try again.

## The endpoint list is managed elsewhere

If the LLM Endpoint Manager plugin is installed, the settings show "Endpoints come from the LLM Endpoint Manager". Then the endpoint and model are chosen there, and the local list in this plugin is only a fallback. To change the address or the model, press **Open manager settings**.

> The endpoint chosen in the LLM Endpoint Manager needs an API key that isn't stored yet. Check it there, not in this plugin's local list.

**Fix:** open the manager and store the key for that endpoint.

## The Apple Intelligence shortcut fails

The endpoint **Apple Intelligence (on-device)** answers through an Apple Shortcut. See [Use the Apple Intelligence endpoint](use-apple-intelligence.md) for how it works.

> The Apple Intelligence shortcut did not answer in time. Check that the shortcut exists and is named exactly as set in the LLM Endpoint Manager.

**Cause:** the shortcut did not report back within its timeout. A shortcut that was deleted or renamed never answers.

**Fix:** check the name of the shortcut in the LLM Endpoint Manager against the Shortcuts app, run it once by hand, and raise its timeout there if the model is slow.

> Another Apple Intelligence request is still running. Wait for it, then try again.

**Cause:** only one request runs at a time.

**Fix:** wait for the running request to end.

> The Apple Intelligence shortcut failed: {message}

**Cause:** the shortcut reported an error, the message is the one it gave.

**Fix:** open the shortcut in the Shortcuts app and run it with some text.

> The Apple Intelligence shortcut was cancelled.

**Cause:** the shortcut was cancelled on the device.

**Fix:** tune again and let it finish.

## Your override file is ignored

> Override file could not be read, shipped text used: {file}

**Cause:** a file in your **Override folder** could not be read. The shipped text is used for that part instead, so nothing breaks.

**Fix:** check that the file is named `system.md` or `<dimension>_<level>.md` (for example `directness_-2.md`; only the levels −2, −1, 1 and 2 have files) and lives directly in the folder. An example file needs a `## before` and a `## after` heading, each followed by text. **Write shipped texts into the folder** creates all of them as a starting point.

## Getting help

Open an issue at <https://github.com/johannes-kaindl/lingotuner/issues>. Say which model and server you use, what you did, and the exact text of any message.
