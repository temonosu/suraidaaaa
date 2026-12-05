import type { Object3D } from 'three';
import manifest from 'virtual:model-manifest';
import { ASSET_IDS } from './config/assets.ts';
import { tuning } from './config/tuning.ts';
import { App } from './core/App.ts';
import { installBrowserGuards } from './core/browserGuards.ts';
import { startLoop } from './core/loop.ts';
import { isWebGL2Supported } from './core/webglSupport.ts';
import stage1 from './data/stages/stage1.json';
import testStage from './data/stages/test.json';
import { createModelFactory } from './render/models/ModelFactory.ts';
import { createRenderer } from './render/scene/createRenderer.ts';
import { snowCoverDecorator, SnowUniforms } from './render/snow/snowCover.ts';
import { parseStageDef } from './sim/stage/stageDef.ts';
import { markReady, showUnsupported } from './ui/screens.ts';
import { BestStore, browserStore, SettingsStore } from './ui/storage.ts';
import { Sound } from './audio/Sound.ts';

/** glTF は必要なときだけ読み込む（manifest が空なら GLTFLoader をダウンロードしない） */
async function loadGltf(url: string): Promise<Object3D> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
}

/** `?stage=test` で短いテスト用ステージを使う（007 design。E2E 用） */
function selectStage(search: string): unknown {
  return new URLSearchParams(search).get('stage') === 'test' ? testStage : stage1;
}

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  const ui = document.getElementById('ui');
  if (!root || !ui) throw new Error('#app または #ui が見つかりません');

  // 雪の表現（012）。積もった雪と路面で uniform を共有する
  const snow = new SnowUniforms(tuning.snow);
  const factory = createModelFactory({
    manifest,
    loadGltf,
    warn: (m) => console.warn(m),
    decorate: snowCoverDecorator(snow),
  });
  await factory.preload(ASSET_IDS);

  // BGM と効果音（008）。BGM はゲームの開始を待たせず、後から読み込んで流す（NFR-AUDIO-01）。
  // 効果音は最初の操作のときに合成の素材を作る（NFR-AUDIO-02）
  const settings = new SettingsStore(browserStore());
  const sound = new Sound({
    bgmUrl: `${import.meta.env.BASE_URL}assets/audio/bgm-stage.mp3`,
    tuning,
    muted: settings.loadMuted(),
  });
  const app = new App({
    root,
    ui,
    factory,
    tuning,
    stage: parseStageDef(selectStage(location.search)),
    best: new BestStore(browserStore()),
    snow,
    sound,
    settings,
  });
  const view = createRenderer(root, tuning.render);
  view.onResize((size) => app.view.setAspect(size.aspect));
  // 画面効果とシーンのシェーダーは、最初の描画の前に GameView が準備する（NFR-FEEL-02）

  let debug: { frame(): void } | null = null;
  if (import.meta.env.DEV) {
    const { installDebug } = await import('./debug/index.ts');
    debug = installDebug({
      renderer: view.renderer,
      tuning,
      onRenderTuningChange: () => view.refresh(),
      onSceneTuningChange: () => app.applyTuning(),
      previewScreenFx: (kind, side) => app.previewScreenFx(kind, side),
      onSnowTuningChange: () => app.applyTuning(),
    });
    // 見た目の確認用（開発ビルドだけ）。例：__app.previewScreenFx('crash', 1)
    (window as unknown as { __app: App }).__app = app;
  }

  startLoop({
    step: 1 / 60,
    update: (dt) => app.update(dt),
    render: (alpha) => {
      app.render(alpha);
      app.view.draw(view.renderer);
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
