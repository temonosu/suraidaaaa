import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';
import type { VfxTuning } from '../../config/tuning.ts';
import type { ScreenFxLevels } from './screenFxState.ts';
import { digicamFragment } from './digicamLook.ts';
import { compositeFragment, fullscreenVertex, screenFxFragment } from './screenFxShader.ts';

/** 後処理に渡す、効果の強さ以外の値 */
export interface ScreenFxFrame {
  readonly levels: ScreenFxLevels;
  readonly side: -1 | 1;
  /** 消失点（uv、左下が 0,0） */
  readonly center: { readonly x: number; readonly y: number };
  readonly time: number;
}

/**
 * 画面効果の後処理（REQ-FEEL-11, 12、NFR-FEEL-02。006 design「全体の流れ」）。
 * 効果が出ていないフレームは、シーンを画面へ直接描く。
 */
export class ScreenFx {
  private readonly tuning: VfxTuning;
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly history: [WebGLRenderTarget, WebGLRenderTarget];
  private readonly fxMaterial: ShaderMaterial;
  private readonly compositeMaterial: ShaderMaterial;
  /** 通常フレーム用の軽量 1 パス（平成デジカメのハイライト滲み＆クリアな仕上げ） */
  private readonly digicamMaterial: ShaderMaterial;
  private readonly quad: Mesh;
  private readonly quadScene = new Scene();
  private readonly quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new Vector2();
  private read: 0 | 1 = 0;
  private fresh = true;

  constructor(tuning: VfxTuning, samples = 4) {
    this.tuning = tuning;
    this.sceneTarget = new WebGLRenderTarget(1, 1, { samples, colorSpace: SRGBColorSpace });
    this.history = [new WebGLRenderTarget(1, 1), new WebGLRenderTarget(1, 1)];
    this.fxMaterial = new ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: screenFxFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        uExposure: { value: 1 },
        tPrev: { value: this.history[0].texture },
        uRes: { value: new Vector2(1, 1) },
        uPixelRatio: { value: 1 },
        uTime: { value: 0 },
        uCenter: { value: new Vector2(0.5, 0.6) },
        uFresh: { value: 1 },
        uMosh: { value: 0 },
        uRiso: { value: 0 },
        uSort: { value: 0 },
        uMoshBlock: { value: tuning.moshBlock },
        uMoshFlow: { value: tuning.moshFlow },
        uRisoDot: { value: tuning.risoDot },
        uRisoShift: { value: tuning.risoShift },
        uSortLength: { value: tuning.sortLength },
        uSortThreshold: { value: tuning.sortThreshold },
        uCenterStrength: { value: tuning.centerStrength },
        uEdgeInner: { value: tuning.edgeInner },
        uEdgeOuter: { value: tuning.edgeOuter },
      },
    });
    this.compositeMaterial = new ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: compositeFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tMap: { value: this.history[0].texture },
        uRes: { value: new Vector2(1, 1) },
        uTime: { value: 0 },
        uCenter: { value: new Vector2(0.5, 0.6) },
        uFlash: { value: 0 },
        uSide: { value: 1 },
        uFlashStrength: { value: tuning.flashStrength },
      },
    });
    this.digicamMaterial = new ShaderMaterial({
      vertexShader: fullscreenVertex,
      fragmentShader: digicamFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        uExposure: { value: 1 },
        uRes: { value: new Vector2(1, 1) },
        uPixelRatio: { value: 1 },
        uTime: { value: 0 },
      },
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.fxMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  private resize(renderer: WebGLRenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(this.size.x, 1);
    const h = Math.max(this.size.y, 1);
    if (this.sceneTarget.width === w && this.sceneTarget.height === h) return;
    this.sceneTarget.setSize(w, h);
    this.history[0].setSize(w, h);
    this.history[1].setSize(w, h);
    this.fresh = true;
  }

  /** シーンを描くレンダーターゲット（効果が出ている間の描き先。シーンの準備に使う） */
  get target(): WebGLRenderTarget {
    return this.sceneTarget;
  }

  /** 起動時に、シェーダーのコンパイルとターゲットの確保を済ませる（NFR-FEEL-02） */
  warmUp(renderer: WebGLRenderer): void {
    this.resize(renderer);
    const prev = renderer.getRenderTarget();
    for (const target of [this.sceneTarget, ...this.history]) {
      renderer.setRenderTarget(target);
      renderer.clear();
    }
    renderer.setRenderTarget(prev);
    // 効果は履歴のターゲットへ、写すのは画面へ描くので、それぞれの描き先で実際に1回描いて仕上げる
    // （tPrev は history[0] なので、自分自身を読みながら書かないよう history[1] へ描く）
    this.quad.material = this.fxMaterial;
    (this.fxMaterial.uniforms['tPrev'] as { value: unknown }).value = this.history[0].texture;
    renderer.setRenderTarget(this.history[1]);
    renderer.render(this.quadScene, this.quadCamera);
    this.quad.material = this.compositeMaterial;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
    this.quad.material = this.digicamMaterial;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
    renderer.setRenderTarget(prev);
    // 履歴は準備で汚れたので、次の効果の最初のフレームでは使わない
    this.fresh = true;
  }

  /** シーンを描く。通常フレームは軽量 1 パスの平成デジカメ仕上げ、イベント時は画面効果を通す */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, frame: ScreenFxFrame): void {
    const { levels } = frame;
    this.resize(renderer);
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene, camera);

    if (!levels.active) {
      this.fresh = true;
      const d = this.digicamMaterial.uniforms as Record<string, { value: unknown }>;
      (d['uExposure'] as { value: unknown }).value = renderer.toneMappingExposure;
      (d['uRes']?.value as Vector2).copy(this.size);
      (d['uPixelRatio'] as { value: unknown }).value = renderer.getPixelRatio();
      (d['uTime'] as { value: unknown }).value = frame.time;
      this.quad.material = this.digicamMaterial;
      renderer.setRenderTarget(null);
      renderer.render(this.quadScene, this.quadCamera);
      return;
    }

    const write: 0 | 1 = this.read === 0 ? 1 : 0;
    const t = this.tuning;
    const u = this.fxMaterial.uniforms as Record<string, { value: unknown }>;
    const set = (name: string, value: unknown): void => {
      (u[name] as { value: unknown }).value = value;
    };
    set('tPrev', this.history[this.read].texture);
    set('uExposure', renderer.toneMappingExposure);
    (u['uRes']?.value as Vector2).copy(this.size);
    set('uPixelRatio', renderer.getPixelRatio());
    set('uTime', frame.time);
    (u['uCenter']?.value as Vector2).set(frame.center.x, frame.center.y);
    set('uFresh', this.fresh ? 1 : 0);
    set('uMosh', levels.mosh);
    set('uRiso', levels.riso);
    set('uSort', levels.sort);
    set('uMoshBlock', t.moshBlock);
    set('uMoshFlow', t.moshFlow);
    set('uRisoDot', t.risoDot);
    set('uRisoShift', t.risoShift);
    set('uSortLength', t.sortLength);
    set('uSortThreshold', t.sortThreshold);
    set('uCenterStrength', t.centerStrength);
    set('uEdgeInner', t.edgeInner);
    set('uEdgeOuter', t.edgeOuter);

    this.quad.material = this.fxMaterial;
    renderer.setRenderTarget(this.history[write]);
    renderer.render(this.quadScene, this.quadCamera);

    const c = this.compositeMaterial.uniforms as Record<string, { value: unknown }>;
    (c['tMap'] as { value: unknown }).value = this.history[write].texture;
    (c['uRes']?.value as Vector2).copy(this.size);
    (c['uTime'] as { value: unknown }).value = frame.time;
    (c['uCenter']?.value as Vector2).set(frame.center.x, frame.center.y);
    (c['uFlash'] as { value: unknown }).value = levels.flash;
    (c['uSide'] as { value: unknown }).value = frame.side;
    (c['uFlashStrength'] as { value: unknown }).value = t.flashStrength;
    this.quad.material = this.compositeMaterial;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);

    this.read = write;
    this.fresh = false;
  }

  dispose(): void {
    this.sceneTarget.dispose();
    for (const h of this.history) h.dispose();
    this.fxMaterial.dispose();
    this.compositeMaterial.dispose();
    this.digicamMaterial.dispose();
    this.quad.geometry.dispose();
  }
}
