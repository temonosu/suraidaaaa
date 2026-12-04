import type { Object3D } from 'three';
import manifest from 'virtual:model-manifest';
import { ASSET_IDS } from './config/assets.ts';
import { tuning } from './config/tuning.ts';
import { installBrowserGuards } from './core/browserGuards.ts';
import { startLoop } from './core/loop.ts';
import { isWebGL2Supported } from './core/webglSupport.ts';
import { createModelFactory } from './render/models/ModelFactory.ts';
import { createRenderer } from './render/scene/createRenderer.ts';
import { DemoScene } from './render/scene/DemoScene.ts';
import { markReady, showUnsupported } from './ui/screens.ts';

/** glTF は必要なときだけ読み込む（manifest が空なら GLTFLoader をダウンロードしない） */
async function loadGltf(url: string): Promise<Object3D> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
}

async function boot(): Promise<void> {
  const app = document.getElementById('app');
  if (!app) throw new Error('#app が見つかりません');

  const factory = createModelFactory({
    manifest,
    loadGltf,
    warn: (m) => console.warn(m),
  });
  await factory.preload(ASSET_IDS);

  const demo = new DemoScene(factory, tuning);
  const view = createRenderer(app, tuning.render);
  view.onResize((size) => demo.setAspect(size.aspect));

  let debug: { frame(): void } | null = null;
  if (import.meta.env.DEV) {
    const { installDebug } = await import('./debug/index.ts');
    debug = installDebug({
      renderer: view.renderer,
      tuning,
      onRenderTuningChange: () => view.refresh(),
      onSceneTuningChange: () => demo.applyTuning(),
    });
  }

  startLoop({
    step: 1 / 60,
    update: (dt) => demo.update(dt),
    render: (alpha) => {
      demo.prepareRender(alpha);
      view.renderer.render(demo.scene, demo.camera);
      debug?.frame();
      markReady();
    },
  });
}

installBrowserGuards();
if (isWebGL2Supported()) {
  boot().catch((e: unknown) => {
    console.error(e);
  });
} else {
  showUnsupported();
}
