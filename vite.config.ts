import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin, type ViteDevServer } from 'vite';
import { ASSET_IDS } from './src/config/assets.ts';

const MODELS_DIR = resolve(import.meta.dirname, 'public/assets/models');
const VIRTUAL_ID = 'virtual:model-manifest';
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;

/** public/assets/models/<asset-id>.glb を列挙し、アセットID → URL の一覧を作る（REQ-SETUP-16） */
export function scanModelManifest(files: readonly string[]): Record<string, string> {
  const known = new Set<string>(ASSET_IDS);
  const manifest: Record<string, string> = {};
  for (const file of files) {
    if (!file.endsWith('.glb')) continue;
    const id = file.slice(0, -'.glb'.length);
    if (known.has(id)) manifest[id] = `/assets/models/${file}`;
    else console.warn(`[model-manifest] 未知のアセットIDのため無視します: ${file}`);
  }
  return manifest;
}

function listModelFiles(): string[] {
  try {
    return readdirSync(MODELS_DIR);
  } catch {
    return [];
  }
}

function modelManifestPlugin(): Plugin {
  return {
    name: 'model-manifest',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_VIRTUAL_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return undefined;
      return `export default ${JSON.stringify(scanModelManifest(listModelFiles()))};`;
    },
    configureServer(server: ViteDevServer) {
      const onChange = (file: string): void => {
        if (!file.startsWith(MODELS_DIR)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}

export default defineConfig({
  plugins: [modelManifestPlugin()],
  server: {
    host: true, // LAN 内の実機から開けるようにする（REQ-SETUP-01）
  },
  preview: {
    host: true,
  },
  build: {
    // three 本体だけで 600kB 前後になるため、警告の基準を上げる（gzip 後は 160kB 程度）
    chunkSizeWarningLimit: 800,
  },
});
