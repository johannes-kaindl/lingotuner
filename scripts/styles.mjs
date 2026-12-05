// styles.css ist die Kopie der Kit-Konstanten LINGOTUNER_CSS, SETTING_BODY_HOST_CSS und der Bausteine, die das Auftrags-Fenster seit 0.131.0 mitbringt (CHANGE_REVIEW_CSS, REDLINE_CSS, REVIEW_LIST_CSS, SNAPSHOT_BROWSER_CSS); das Kit injiziert kein CSS. Nach jedem Neu-Vendoring: `npm run styles`; der Verdrahtungstest wird rot, wenn die Kopie driftet.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const kit = JSON.parse(readFileSync("src/vendor/kit-app/VENDOR.json", "utf8"));
const out = await build({
  stdin: { contents: 'export { LINGOTUNER_CSS } from "./src/vendor/kit-app/lingotuner/css"; export { SETTING_BODY_HOST_CSS } from "./src/vendor/kit-obsidian/setting-body-host"; export { CHANGE_REVIEW_CSS } from "./src/vendor/kit-obsidian/change-review"; export { REDLINE_CSS } from "./src/vendor/kit-obsidian/redline"; export { REVIEW_LIST_CSS } from "./src/vendor/kit-obsidian/review-list"; export { SNAPSHOT_BROWSER_CSS } from "./src/vendor/kit-obsidian/snapshot-browser";', resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "error",
  // Die Kit-Module importieren `obsidian`; für das Lesen einer Konstante reicht ein Stumpf.
  plugins: [{ name: "obsidian-stub", setup(b) {
    b.onResolve({ filter: /^obsidian$/ }, () => ({ path: "obsidian", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = new Proxy({}, { get: (_t, k) => k === '__esModule' ? false : class {} });", loader: "js" }));
  } }],
});
const mod = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const names = ["LINGOTUNER_CSS", "SETTING_BODY_HOST_CSS", "CHANGE_REVIEW_CSS", "REDLINE_CSS", "REVIEW_LIST_CSS", "SNAPSHOT_BROWSER_CSS"];
const body = names.map((n) => mod[n]).join("");
const head = `/* LingoTuner — styles. Kopie der Kit-Konstanten ${names.join(", ")} (obsidian-kit ${kit.version}, src/apps/lingotuner/css.ts und die Bausteine unter src/obsidian/); nicht hier ändern, sondern im Kit, dann \`npm run styles\`. */\n`;
writeFileSync("styles.css", head + body);
console.log(`styles.css: ${body.length} Zeichen aus obsidian-kit ${kit.version}`);
