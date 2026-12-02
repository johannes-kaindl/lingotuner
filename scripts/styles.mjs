// styles.css ist die Kopie der Kit-Konstanten LINGOTUNER_CSS und SETTING_BODY_HOST_CSS (das Kit injiziert kein CSS; die zweite fehlt in LINGOTUNER_CSS von 0.117.0, Task im Kit-Cockpit). Nach jedem Neu-Vendoring: `npm run styles`; der Verdrahtungstest wird rot, wenn die Kopie driftet.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const kit = JSON.parse(readFileSync("src/vendor/kit-app/VENDOR.json", "utf8"));
const out = await build({
  stdin: { contents: 'export { LINGOTUNER_CSS } from "./src/vendor/kit-app/lingotuner/css"; export { SETTING_BODY_HOST_CSS } from "./src/vendor/kit-obsidian/setting-body-host";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "error",
  // Die Kit-Module importieren `obsidian`; für das Lesen einer Konstante reicht ein Stumpf.
  plugins: [{ name: "obsidian-stub", setup(b) {
    b.onResolve({ filter: /^obsidian$/ }, () => ({ path: "obsidian", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = new Proxy({}, { get: (_t, k) => k === '__esModule' ? false : class {} });", loader: "js" }));
  } }],
});
const { LINGOTUNER_CSS, SETTING_BODY_HOST_CSS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const head = `/* LingoTuner — styles. Kopie der Kit-Konstanten LINGOTUNER_CSS und SETTING_BODY_HOST_CSS (obsidian-kit ${kit.version}, src/apps/lingotuner/css.ts, src/obsidian/setting-body-host.ts); nicht hier ändern, sondern im Kit, dann \`npm run styles\`. */\n`;
writeFileSync("styles.css", head + LINGOTUNER_CSS + SETTING_BODY_HOST_CSS);
console.log(`styles.css: ${LINGOTUNER_CSS.length + SETTING_BODY_HOST_CSS.length} Zeichen aus obsidian-kit ${kit.version}`);
