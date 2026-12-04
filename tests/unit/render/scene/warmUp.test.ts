import { Mesh, PerspectiveCamera, Scene, WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { type WarmUpRenderer, warmUpScene } from '../../../../src/render/scene/warmUp.ts';

interface Call {
  readonly kind: 'compile' | 'render';
  readonly target: WebGLRenderTarget | null;
  readonly hiddenVisible: boolean;
  readonly culled: boolean;
}

/** 呼ばれた順に、そのときの描き先と、隠れた見た目の状態を記録する偽の renderer */
function fakeRenderer(
  initial: WebGLRenderTarget | null,
  probe: Mesh,
): WarmUpRenderer & {
  readonly calls: Call[];
  current: WebGLRenderTarget | null;
  info: { programs: unknown[] };
} {
  const record = (r: { calls: Call[]; current: WebGLRenderTarget | null }, kind: Call['kind']) =>
    r.calls.push({
      kind,
      target: r.current,
      hiddenVisible: probe.visible,
      culled: probe.frustumCulled,
    });
  return {
    calls: [],
    current: initial,
    info: { programs: [] },
    getRenderTarget() {
      return this.current;
    },
    setRenderTarget(t) {
      this.current = t;
    },
    // 描き先ごとに新しいシェーダーを1つ作ったことにする
    compile() {
      record(this, 'compile');
      this.info.programs.push({});
    },
    render() {
      record(this, 'render');
    },
  };
}

describe('シェーダーの準備', () => {
  it('[NFR-FEEL-02] 画面効果のターゲットと画面の両方の描き先で、準備して実際に1回描き、描き先を元に戻す', () => {
    const scene = new Scene();
    const hidden = new Mesh();
    hidden.visible = false;
    scene.add(hidden);
    const fx = new WebGLRenderTarget(4, 4);
    const before = new WebGLRenderTarget(2, 2);
    const r = fakeRenderer(before, hidden);
    warmUpScene(r, scene, new PerspectiveCamera(), [fx, null]);
    expect(r.calls.map((c) => [c.kind, c.target])).toEqual([
      ['compile', fx],
      ['compile', null],
      ['render', fx],
      ['render', null],
    ]);
    expect(r.current).toBe(before);
  });

  it('[NFR-FEEL-02] 隠れている見た目と視錐台の外の見た目も描き、終わったら元に戻す', () => {
    const scene = new Scene();
    const hidden = new Mesh();
    hidden.visible = false;
    const shown = new Mesh();
    scene.add(hidden, shown);
    const r = fakeRenderer(null, hidden);
    warmUpScene(r, scene, new PerspectiveCamera(), [null]);
    for (const c of r.calls) {
      expect(c.hiddenVisible).toBe(true);
      expect(c.culled).toBe(false);
    }
    expect(hidden.visible).toBe(false);
    expect(hidden.frustumCulled).toBe(true);
    expect(shown.visible).toBe(true);
    expect(shown.frustumCulled).toBe(true);
  });

  it('[NFR-FEEL-02] 新しいシェーダーができなかったら（同じ材質で作り直しただけなら）描かない', () => {
    const scene = new Scene();
    const hidden = new Mesh();
    scene.add(hidden);
    const r = fakeRenderer(null, hidden);
    r.compile = () => {};
    warmUpScene(r, scene, new PerspectiveCamera(), [new WebGLRenderTarget(4, 4), null]);
    expect(r.calls.filter((c) => c.kind === 'render')).toEqual([]);
  });

  it('[NFR-FEEL-02] 準備に失敗しても描き先と見た目の設定を元に戻す', () => {
    const scene = new Scene();
    const hidden = new Mesh();
    hidden.visible = false;
    scene.add(hidden);
    const r = fakeRenderer(null, hidden);
    r.render = () => {
      throw new Error('render failed');
    };
    const fx = new WebGLRenderTarget(4, 4);
    expect(() => warmUpScene(r, scene, new PerspectiveCamera(), [fx])).toThrow();
    expect(r.current).toBeNull();
    expect(hidden.visible).toBe(false);
    expect(hidden.frustumCulled).toBe(true);
  });
});
