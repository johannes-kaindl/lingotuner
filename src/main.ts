// LingoTuner — Einstieg. Das Plugin trägt nur Manifest, diese Verdrahtung und `styles.css`; alles andere ist die App `lingotuner` im obsidian-kit (`src/apps/lingotuner`), hier vendort nach `src/vendor/kit-app/lingotuner/`.
import { Plugin } from "obsidian";
import { mountLingotuner } from "./vendor/kit-app/lingotuner";

export default class LingoTunerPlugin extends Plugin {
  async onload(): Promise<void> {
    await mountLingotuner(this);
  }
}
