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
  // ニアミスの回避判定時間・スローと、その後のひと伸び（REQ-FEEL-01, REQ-FEEL-02, REQ-FEEL-14）
  v.add(tuning.feel, 'nearMissDodgeTime', 0.05, 1.0, 0.05);
  v.add(tuning.feel, 'slowDuration', 0, 0.6, 0.01);
  v.add(tuning.feel, 'surgeSpeed', 0, 30, 0.5);
  v.add(tuning.feel, 'surgeHold', 0, 2, 0.05);
  v.add(tuning.feel, 'surgeTau', 0.05, 2, 0.05);
  v.add(tuning.feel, 'surgeFovKick', 0, 30, 1);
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
  // 速度に応じたドリーズーム（003 REQ-CAM-03）。毎フレーム読むので、変えるとすぐ効く
  const ca = gui.addFolder('camera');
  ca.add(tuning.camera, 'fov', 40, 90, 1);
  ca.add(tuning.camera, 'dollyPull', 0, 1, 0.05);
  ca.add(tuning.camera, 'dollySpeedLow', 0, 80, 1);
  ca.add(tuning.camera, 'dollySpeedHigh', 1, 100, 1);
  ca.add(tuning.camera, 'dollyTau', 0.05, 2, 0.05);
  // ソリの重みと急旋回（002 REQ-SLED-06, REQ-SLED-20〜22）。毎ステップ読むので、変えるとすぐ効く
  const sl = gui.addFolder('sled');
  sl.add(tuning.sled, 'steerGain', 3, 20, 0.5);
  sl.add(tuning.sled, 'maxLateralSpeed', 3, 20, 0.5);
  sl.add(tuning.sled, 'lateralAccel', 5, 100, 1);
  sl.add(tuning.sled, 'lateralBrake', 5, 100, 1);
  sl.add(tuning.sled, 'dashMaxLateralSpeed', 10, 60, 1);
  sl.add(tuning.sled, 'sharpAccel', 20, 300, 5);
  sl.add(tuning.sled, 'sharpBrake', 20, 300, 5);
  sl.add(tuning.sled, 'sharpHold', 0.05, 0.5, 0.01);
  sl.add(tuning.sled, 'sharpSpeedLoss', 0, 40, 1);
  sl.add(tuning.input, 'sharpMinSpeed', 0.5, 6, 0.1);
  sl.add(tuning.sledView, 'driftYaw', 0, 1.2, 0.05);
  sl.add(tuning.sledView, 'driftRoll', 0, 0.6, 0.05);
  sl.add(tuning.sledView, 'driftFreq', 2, 30, 0.5);
  sl.add(tuning.sledView, 'driftDamping', 0.1, 1.5, 0.05);
  // 乗り手の姿勢と反動（002 REQ-SLED-24〜27）。毎フレーム読む
  const rd = gui.addFolder('rider');
  const rt = tuning.rider;
  rd.add(rt, 'blendTime', 0.02, 0.5, 0.01);
  rd.add(rt, 'leanRoll', 0, 0.8, 0.01);
  rd.add(rt, 'sharpRoll', 0, 0.8, 0.01);
  rd.add(rt, 'sharpTwist', 0, 1, 0.01);
  rd.add(rt, 'tuck', 0, 1, 0.01);
  rd.add(rt, 'swayPerAccel', 0, 0.05, 0.001);
  rd.add(rt, 'springFreq', 4, 30, 0.5);
  rd.add(rt, 'springDamping', 0.1, 1, 0.05);
  rd.add(rt, 'crashPitch', 0, 25, 0.5);
  rd.add(rt, 'landDip', 0, 15, 0.5);
  rd.add(rt, 'flinchRoll', 0, 15, 0.5);
  rd.add(rt, 'shake', 0, 0.1, 0.005);
  rd.close();
  // ワイプのカメラ（007 REQ-FLOW-11）。毎フレーム読む
  const wp = gui.addFolder('wipe');
  wp.add(tuning.wipe, 'fov', 20, 70, 1);
  wp.add(tuning.wipe, 'distance', 1, 6, 0.05);
  wp.add(tuning.wipe, 'height', 0, 3, 0.05);
  wp.add(tuning.wipe, 'lookHeight', 0, 1.5, 0.05);
  wp.add(tuning.wipe, 'faceLift', -0.2, 0.3, 0.01);
  wp.add(tuning.wipe, 'follow', 0.01, 0.5, 0.01);
  wp.close();
  const sn = gui.addFolder('snow');
  const onSnow = (): void => opts.onSnowTuningChange?.();
  const st = tuning.snow;
  sn.add(st, 'cover', 0, 1, 0.05).onChange(onSnow);
  sn.add(st, 'coverEdge0', -1, 1, 0.05).onChange(onSnow);
  sn.add(st, 'coverEdge1', -1, 1, 0.05).onChange(onSnow);
  const look = sn.addFolder('shading');
  for (const key of ['snowColor', 'snowPale', 'shadowColor', 'packedColor', 'rimColor'] as const) {
    look.addColor(st, key).onChange(onSnow);
  }
  look.add(st, 'roadPale', 0, 1, 0.01).onChange(onSnow);
  look.add(st, 'fieldPale', 0, 1, 0.01).onChange(onSnow);
  look.add(st, 'roadMottle', 0, 1, 0.01).onChange(onSnow);
  look.add(st, 'wrap', 0, 1, 0.01).onChange(onSnow);
  look.add(st, 'rim', 0, 2, 0.01).onChange(onSnow);
  look.add(st, 'rimPower', 1, 8, 0.1).onChange(onSnow);
  look.add(st, 'packedTint', 0, 1, 0.01).onChange(onSnow);
  look.add(st, 'grain', 0, 1.5, 0.05).onChange(onSnow);
  look.add(st, 'grainRange', 0, 40, 1).onChange(onSnow);
  look.add(st, 'sparkle', 0, 4, 0.05).onChange(onSnow);
  look.add(st, 'sparkleRange', 0, 60, 1).onChange(onSnow);
  look.add(st, 'lumpHeight', 0, 0.08, 0.002).onChange(onSnow);
  look.add(st, 'bumpRange', 0, 100, 1).onChange(onSnow);
  // 路肩、氷の光沢、簡易 AO、2 層のきらめき、足元の接地 AO（REQ-SNOW-01/02/07）
  const detail = sn.addFolder('detail');
  const ranges: Partial<Record<keyof typeof st, [number, number, number]>> = {
    edgeLift: [0, 1.5, 0.05],
    edgeLiftWidth: [0.1, 3, 0.05],
    edgeShade: [0, 0.6, 0.01],
    edgeShadeWidth: [0.1, 3, 0.05],
    sheen: [0, 2, 0.05],
    pushedBright: [0, 1, 0.05],
    pushedRim: [0, 2, 0.05],
    sunBoost: [0, 0.6, 0.01],
    shadeStart: [0, 0.9, 0.01],
    aoPacked: [0, 0.6, 0.01],
    aoEdge: [0, 0.6, 0.01],
    aoMin: [0, 1, 0.01],
    sparklePackedFade: [0, 1, 0.05],
    shimmer: [0, 1, 0.01],
    shimmerRange: [1, 3, 0.05],
    groundAo: [0, 1, 0.01],
    groundAoHeight: [0.1, 3, 0.05],
    wallGrime: [0, 0.3, 0.01],
    dampEdge: [0, 0.4, 0.01],
  };
  for (const [key, r] of Object.entries(ranges) as [keyof typeof st, [number, number, number]][]) {
    const [min, max, step] = r;
    detail.add(st, key, min, max, step).onChange(onSnow);
  }
  detail.close();
  const press = sn.addFolder('press');
  press.add(st, 'snowDepth', 0, 0.3, 0.005).onChange(onSnow);
  press.add(st, 'rimHeight', 0, 0.2, 0.005).onChange(onSnow);
  press.add(st, 'grooveWidth', 0.02, 0.4, 0.01).onChange(onSnow);
  press.add(st, 'hullWidth', 0, 0.8, 0.01).onChange(onSnow);
  press.add(st, 'hullPress', 0, 1, 0.05).onChange(onSnow);
  press.add(st, 'hullEdge', 0.01, 0.3, 0.01).onChange(onSnow);
  press.add(st, 'stampOffset', -1, 1.5, 0.05).onChange(onSnow);
  press.add(st, 'rimRadius', 0, 0.6, 0.01).onChange(onSnow);
  press.add(st, 'rimWidth', 0.01, 0.3, 0.005).onChange(onSnow);
  press.add(st, 'rimStrength', 0, 1, 0.05).onChange(onSnow);
  press.add(st, 'turnRim', 0, 3, 0.1).onChange(onSnow);
  press.add(st, 'turnSlip', 0.05, 2, 0.05).onChange(onSnow);
  press.add(st, 'landPress', 0, 1, 0.05).onChange(onSnow);
  press.add(st, 'recover', 0, 2, 0.01).onChange(onSnow);
  sn.add(st, 'nearAhead', 4, 60, 1).onChange(onSnow);
  sn.add(st, 'nearFade', 0.5, 20, 0.5).onChange(onSnow);
  sn.add(st, 'nearRowStep', 0.05, 0.5, 0.01).onChange(onSnow);
  sn.add(st, 'nearColStep', 0.05, 0.5, 0.005).onChange(onSnow);
  sn.add(st, 'bankHeight', 0, 1.5, 0.02).onChange(onSnow);
  sn.add(st, 'bankCrest', 0.05, 2, 0.05).onChange(onSnow);
  sn.add(st, 'bankWidth', 0.1, 5, 0.1).onChange(onSnow);
  sn.add(st, 'fieldHeight', 0, 1, 0.02).onChange(onSnow);
  sn.add(st, 'bankJitter', 0, 1, 0.05).onChange(onSnow);
  const rel = sn.addFolder('relief');
  rel.add(st, 'roadRelief', 0, 0.5, 0.01).onChange(onSnow);
  rel.add(st, 'roadReliefTilt', 0, 0.1, 0.005).onChange(onSnow);
  rel.add(st, 'reliefLength', 2, 60, 1).onChange(onSnow);
  rel.add(st, 'fieldRelief', 0, 1.5, 0.05).onChange(onSnow);
  rel.add(st, 'fieldReliefLength', 1, 40, 1).onChange(onSnow);
  sn.add(st, 'carveMinRatio', 0, 1, 0.05);
  sn.add(st, 'carveMaxRate', 0, 600, 10);
  const li = gui.addFolder('light');
  li.add(tuning.light, 'exposure', 0.3, 2, 0.01);
  li.add(tuning.light, 'sunElevation', 2, 90, 1).onChange(onSnow);
  li.add(tuning.light, 'sunAzimuth', -180, 180, 1).onChange(onSnow);
  li.add(tuning.light, 'sunIntensity', 0, 5, 0.05).onChange(onSnow);
  li.add(tuning.light, 'hemiIntensity', 0, 5, 0.05).onChange(onSnow);
  // 晴れた雪山の朝（012 REQ-SNOW-10〜13）
  const colors = [
    'sunColor',
    'skyLight',
    'groundLight',
    'skyZenith',
    'skyHorizon',
    'sunTint',
    'mountainSnow',
  ] as const;
  for (const key of colors) li.addColor(tuning.light, key).onChange(onSnow);
  li.add(tuning.light, 'shadowHeight', 0, 3, 0.05);
  li.add(tuning.light, 'dustCount', 0, 600, 10).onChange(onSnow);
  li.add(tuning.light, 'dustSize', 0.005, 0.15, 0.005).onChange(onSnow);
  li.add(tuning.light, 'leak', 0, 2, 0.05).onChange(onSnow);
  li.add(tuning.light, 'vignette', 0, 1, 0.02).onChange(onSnow);
  // 音（008 REQ-AUDIO-04, REQ-AUDIO-12）。毎フレーム読むので、変えるとすぐ効く（BGM の音量は次の画面から）
  const au = gui.addFolder('audio');
  au.add(tuning.audio, 'bgmVolume', 0, 1, 0.05);
  au.add(tuning.audio, 'sfxVolume', 0, 1.5, 0.05);
  au.add(tuning.audio, 'snowVolume', 0, 1.5, 0.05);
  au.add(tuning.audio, 'jetVolume', 0, 1.5, 0.05);
  au.add(tuning.audio, 'windVolume', 0, 1.5, 0.05);
  au.add(tuning.audio, 'cueVolume', 0, 1.5, 0.05);
  au.add(tuning.audio, 'sfxSpeedLow', 0, 60, 1);
  au.add(tuning.audio, 'sfxSpeedHigh', 10, 100, 1);
  au.add(tuning.audio, 'landAirMax', 0.1, 3, 0.05);
  au.add(tuning.audio, 'landDecay', 0.05, 2, 0.05);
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
