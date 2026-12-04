import { WebGLRenderer } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import { computeRenderSize, type RenderSize } from './renderSize.ts';

export interface RendererView {
  readonly renderer: WebGLRenderer;
  /** 大きさが変わったときに呼ばれる。登録した時点でも1回呼ばれる */
  onResize(listener: (size: RenderSize) => void): void;
  /** 調整値の変更などで、サイズを計算し直す */
  refresh(): void;
  dispose(): void;
}

/**
 * WebGLRenderer を作り、container の大きさに追従させる（REQ-SETUP-09）。
 */
export function createRenderer(container: HTMLElement, render: Tuning['render']): RendererView {
  const renderer = new WebGLRenderer({
    antialias: render.antialias,
    powerPreference: 'high-performance',
  });
  container.prepend(renderer.domElement);

  const listeners: Array<(size: RenderSize) => void> = [];
  let current = measure();

  function measure(): RenderSize {
    return computeRenderSize(
      container.clientWidth,
      container.clientHeight,
      window.devicePixelRatio,
      render.maxPixelRatio,
    );
  }

  function apply(size: RenderSize): void {
    renderer.setPixelRatio(size.pixelRatio);
    // canvas の CSS サイズは styles.css で 100% にしているので、style は書き換えない
    renderer.setSize(size.width, size.height, false);
    for (const l of listeners) l(size);
  }

  const refresh = (): void => {
    current = measure();
    apply(current);
  };

  const observer = new ResizeObserver(refresh);
  observer.observe(container);
  // 拡大率（devicePixelRatio）だけが変わった場合にも追従する
  window.addEventListener('resize', refresh);
  apply(current);

  return {
    renderer,
    onResize(listener) {
      listeners.push(listener);
      listener(current);
    },
    refresh,
    dispose() {
      observer.disconnect();
      window.removeEventListener('resize', refresh);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
