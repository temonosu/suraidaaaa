import type { Camera, Object3D, WebGLRenderTarget } from 'three';

/** warmUpScene が使う renderer の機能（テストで差し替えられるよう最小限にする） */
export interface WarmUpRenderer {
  getRenderTarget(): WebGLRenderTarget | null;
  setRenderTarget(target: WebGLRenderTarget | null): void;
  compile(scene: Object3D, camera: Camera): unknown;
  render(scene: Object3D, camera: Camera): void;
  /** 作ったシェーダー（プログラム）の一覧。数が増えたときだけ実際に描く */
  readonly info: { readonly programs: readonly unknown[] | null };
}

/**
 * シーンのシェーダーを、描き先ごとに準備する（NFR-FEEL-02。006 design「画面効果」）。
 * three のシェーダーは描き先で変わる（画面ならトーンマッピングと sRGB の出力、
 * レンダーターゲットならどちらもなし）ので、使う描き先それぞれで準備する。
 * compile だけではドライバーが最初に描くときまで仕上げを遅らせることがあるので、
 * 隠れている見た目も含めて（視錐台の外も省かず）実際に1回描く。null は画面。
 * 新しいシェーダーができなかったとき（作り直しても同じ材質だけのとき）は描かない。
 * 終わったら、見た目の表示と省略の設定、描き先を元に戻す。
 * 画面へ描いた分は、同じフレームの本来の描画で上書きされる。
 */
export function warmUpScene(
  renderer: WarmUpRenderer,
  scene: Object3D,
  camera: Camera,
  targets: readonly (WebGLRenderTarget | null)[],
): void {
  const hidden: Object3D[] = [];
  const culled: Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) {
      hidden.push(o);
      o.visible = true;
    }
    if (o.frustumCulled) {
      culled.push(o);
      o.frustumCulled = false;
    }
  });
  const prev = renderer.getRenderTarget();
  const count = (): number => renderer.info.programs?.length ?? 0;
  try {
    const before = count();
    for (const target of targets) {
      renderer.setRenderTarget(target);
      renderer.compile(scene, camera);
    }
    if (count() !== before) {
      for (const target of targets) {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      }
    }
  } finally {
    renderer.setRenderTarget(prev);
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  }
}
