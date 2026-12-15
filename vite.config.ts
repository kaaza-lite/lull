import { defineConfig, type Plugin } from 'vite';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|opus|wav|flac|webm)$/i;
const VIRTUAL_ID = 'virtual:sound-manifest';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/**
 * Looks inside public/sounds/<element>/ when the app is built and tells the
 * audio engine which real files exist. This means adding a sound is just
 * dropping a file in the right folder: no code to edit, and the app never asks
 * the network for a file that isn't there.
 */
function soundManifest(): Plugin {
  const root = join(process.cwd(), 'public', 'sounds');
  const scan = (): Record<string, string[]> => {
    if (!existsSync(root)) return {};
    const manifest: Record<string, string[]> = {};
    for (const element of readdirSync(root)) {
      const dir = join(root, element);
      if (!statSync(dir).isDirectory()) continue;
      const files = readdirSync(dir).filter((f) => AUDIO_FILE.test(f));
      if (files.length) manifest[element] = files;
    }
    return manifest;
  };
  return {
    name: 'sound-manifest',
    resolveId: (id) => (id === VIRTUAL_ID ? RESOLVED_ID : undefined),
    load: (id) =>
      id === RESOLVED_ID ? `export default ${JSON.stringify(scan())};` : undefined,
  };
}

export default defineConfig({
  plugins: [soundManifest()],
  build: { target: 'es2020' },
});
