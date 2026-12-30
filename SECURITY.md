# Security Policy

## Supported Versions

Security updates are provided for the most recently released version of LingoTuner. Older versions do not receive backported fixes; please update to the latest release.

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public issues. Report them privately by email to **code@jkaindl.de** (PGP-encrypted mail is welcome). You will receive a prompt acknowledgement and updates as the fix progresses.

## Data Handling / Scope

LingoTuner sends the text you tune to the endpoint you choose. It has no account and no telemetry:

- **What is sent, and when:** the selected text or the note, your note to the model and the instructions of the plugin, when you press **Tune** or when the command line or another plugin starts a run. At start and when the endpoints change, the plugin checks which endpoint answers and which models it has.
- **Where it goes:** to the endpoint you chose. If that endpoint is switched off, deleted or has no key, nothing is sent and no other endpoint steps in. On "automatic" the first available endpoint is used. With the LLM Endpoint Manager plugin this can be a Claude (Anthropic API) entry; choose an endpoint if that matters to you.
- **An Apple Shortcut can be the endpoint.** Then the text goes to the Shortcuts app, and the Shortcut you installed decides what happens to it.
- **Keys.** An API key you enter in the plugin's own endpoint list is kept in the Obsidian keychain, not in `data.json`. A key belongs to the server it was entered for on this device: if the address of an entry changes to another server, the key is not sent there until you choose **Use it here too** or enter a new one. A key is sent only over `https` or to your own machine; plain `http` to another device needs a switch on that endpoint.
- **Copies of your text on disk.** Before a note is overwritten, its previous text is saved in the `snapshots` folder of the plugin. The history and the logbook write into your vault and are off by default. If the LLM Lab plugin is installed, each run is handed to it, with recognised secrets replaced; what it records is set there.
- **A model answer is treated as untrusted.** In the preview, remote images do not load and links that would trigger an action are disabled. The text you take into a note is the unchanged answer, so check it before you accept it.
- **Other installed plugins can start a run** through the plugin API. The text goes to the endpoint chosen here.

If you have questions about the plugin's data handling beyond what is described here, the same private contact applies.
