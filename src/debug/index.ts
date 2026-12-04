import GUI from 'lil-gui';
import type { WebGLRenderer } from 'three';
import type { Tuning } from '../config/tuning.ts';

export interface DebugHooks {
  /** 毎フレーム、描画のあとに呼ぶ */
  frame(): void;
}

export interface DebugOptions {
  readonly renderer: WebGLRenderer;
  readonly tuning: Tuning;
  /** 描画関連の調整値（ピクセル比など）が変わったとき */
  readonly onRenderTuningChange: () => void;
  /** シーン関連の調整値（フォグ、カメラ）が変わったとき */
  readonly onSceneTuningChange: () => void;
  /** 画面効果だけを出す（006 REQ-FEEL-11〜13 の見た目の確認用） */
  /** 雪の表現の調整値が変わったとき（012） */
  readonly onSnowTuningChange?: () => void;
  readonly previewScreenFx?: (kind: 'nearMiss' | 'crash' | 'scrape', side: -1 | 1) => void;
}

/**
 * 開発ビルドだけで使うデバッグ表示（REQ-SETUP-18）。
 * main.ts から import.meta.env.DEV の分岐の中で動的 import するので、本番のバンドルには入らない。
 */
export function installDebug(opts: DebugOptions): DebugHooks {
  const { renderer, tuning } = opts;

  // FPS とドローコール数
  const stats = document.createElement('div');
  stats.style.cssText = [
    'position:fixed',
    'left:calc(env(safe-area-inset-left) + 4px)',
    'top:calc(env(safe-area-inset-top) + 4px)',
    'z-index:50',
    'padding:2px 6px',
    'font:12px/1.4 ui-monospace,monospace',
    'color:#0f0',
    'background:rgba(0,0,0,.55)',
    'pointer-events:none',
    'white-space:pre',
  ].join(';');
  document.body.append(stats);

  let frames = 0;
  let windowStart = performance.now();

  // 調整用パネル
  const gui = new GUI({ title: 'tuning' });
  gui.close();
  const r = gui.addFolder('render');
  r.add(tuning.render, 'maxPixelRatio', 0.5, 3, 0.25).onChange(opts.onRenderTuningChange);
  r.add(tuning.render, 'fov', 30, 100, 1).onChange(opts.onSceneTuningChange);
  const v = gui.addFolder('vfx');
  v.add(tuning.vfx, 'nearMissDuration', 0.1, 1.5, 0.05);
  v.add(tuning.vfx, 'flashDuration', 0.1, 1.5, 0.05);
  v.add(tuning.vfx, 'crashDuration', 0.1, 1.5, 0.05);
  v.add(tuning.vfx, 'crashStrength', 0, 1, 0.05);
  v.add(tuning.vfx, 'centerStrength', 0, 1, 0.05);
  v.add(tuning.vfx, 'edgeInner', 0, 1.4, 0.05);
  v.add(tuning.vfx, 'edgeOuter', 0, 1.4, 0.05);
  v.add(tuning.vfx, 'moshBlock', 4, 64, 1);
  v.add(tuning.vfx, 'moshFlow', 0, 0.2, 0.005);
  v.add(tuning.vfx, 'flashStrength', 0, 2, 0.05);
  v.add(tuning.vfx, 'risoDot', 2, 16, 0.5);
  v.add(tuning.vfx, 'risoShift', 0, 12, 0.5);
  v.add(tuning.vfx, 'sortLength', 0, 0.5, 0.01);
  v.add(tuning.vfx, 'sortThreshold', 0, 1, 0.01);
  v.add(tuning.vfx, 'sparkCount', 0, 96, 1);
  const preview = opts.previewScreenFx;
  if (preview) {
    const actions = {
      nearMissLeft: () => preview('nearMiss', -1),
      nearMissRight: () => preview('nearMiss', 1),
      crash: () => preview('crash', 1),
      scrapeLeft: () => preview('scrape', -1),
      scrapeRight: () => preview('scrape', 1),
    };
    for (const key of Object.keys(actions) as Array<keyof typeof actions>) v.add(actions, key);
  }
  const sn = gui.addFolder('snow');
  const onSnow = (): void => opts.onSnowTuningChange?.();
  sn.add(tuning.snow, 'cover', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'coverEdge0', -1, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'coverEdge1', -1, 1, 0.05).onChange(onSnow);
  const pal = sn.addFolder('palette');
  for (let i = 0; i < tuning.snow.palette.length; i++) {
    pal
      .addColor(tuning.snow.palette as unknown as Record<string, number>, String(i))
      .name(`${i * 25}%`)
      .onChange(onSnow);
  }
  sn.add(tuning.snow, 'roadTone', 0, 1, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'fieldTone', 0, 1, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'coverTone', 0, 1, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'coverRamp', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'shadeRange', 0, 1, 0.01).onChange(onSnow);
  sn.add(tuning.snow, 'cavityTone', 0, 1, 0.01).onChange(onSnow);
  sn.add(tuning.snow, 'cavityDepth', 0.01, 0.3, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'band', 0, 0.2, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'bandSoft', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'bandStrength', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'contourLine', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'grain', 0, 1.5, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'grainRange', 0, 40, 1).onChange(onSnow);
  sn.add(tuning.snow, 'sheen', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'roadMottle', 0, 0.3, 0.01).onChange(onSnow);
  sn.add(tuning.snow, 'sparkle', 0, 4, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'sparkleRange', 0, 60, 1).onChange(onSnow);
  sn.add(tuning.snow, 'lumpHeight', 0, 0.08, 0.002).onChange(onSnow);
  sn.add(tuning.snow, 'bumpRange', 0, 100, 1).onChange(onSnow);
  sn.add(tuning.snow, 'grooveDepth', 0, 0.3, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'grooveWidth', 0.02, 0.4, 0.01).onChange(onSnow);
  sn.add(tuning.snow, 'hullDepth', 0, 0.2, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'pushRatio', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'slump', 0, 20, 0.5).onChange(onSnow);
  sn.add(tuning.snow, 'landDepth', 0, 0.4, 0.01).onChange(onSnow);
  sn.add(tuning.snow, 'nearAhead', 4, 60, 1).onChange(onSnow);
  sn.add(tuning.snow, 'nearFade', 0.5, 20, 0.5).onChange(onSnow);
  sn.add(tuning.snow, 'nearRowStep', 0.05, 0.5, 0.01).onChange(onSnow);
  sn.add(tuning.snow, 'nearColStep', 0.05, 0.5, 0.005).onChange(onSnow);
  sn.add(tuning.snow, 'bankHeight', 0, 1.5, 0.02).onChange(onSnow);
  sn.add(tuning.snow, 'bankCrest', 0.05, 2, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'bankWidth', 0.1, 5, 0.1).onChange(onSnow);
  sn.add(tuning.snow, 'fieldHeight', 0, 1, 0.02).onChange(onSnow);
  sn.add(tuning.snow, 'bankJitter', 0, 1, 0.05).onChange(onSnow);
  sn.add(tuning.snow, 'carveMinRatio', 0, 1, 0.05);
  sn.add(tuning.snow, 'carveMaxRate', 0, 600, 10);
  const d = gui.addFolder('demo');
  d.add(tuning.demo, 'scrollSpeed', 0, 80, 1);
  d.add(tuning.demo, 'fogNear', 0, 150, 1).onChange(opts.onSceneTuningChange);
  d.add(tuning.demo, 'fogFar', 10, 300, 1).onChange(opts.onSceneTuningChange);
  const cam = d.addFolder('camera');
  const axes = [
    ['0', 'x'],
    ['1', 'y'],
    ['2', 'z'],
  ] as const;
  for (const [key, axis] of axes) {
    cam
      .add(tuning.demo.cameraOffset, key, -20, 20, 0.1)
      .name(`offset.${axis}`)
      .onChange(opts.onSceneTuningChange);
    cam
      .add(tuning.demo.lookAt, key, -50, 50, 0.5)
      .name(`lookAt.${axis}`)
      .onChange(opts.onSceneTuningChange);
  }

  return {
    frame() {
      frames++;
      const now = performance.now();
      const elapsed = now - windowStart;
      if (elapsed >= 500) {
        const fps = (frames * 1000) / elapsed;
        const info = renderer.info.render;
        stats.textContent = `FPS ${fps.toFixed(0)}\ncalls ${info.calls}  tris ${info.triangles}`;
        frames = 0;
        windowStart = now;
      }
    },
  };
}
