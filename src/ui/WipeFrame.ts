/** ワイプを描く範囲（キャンバスの左上からの CSS px） */
export interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * ワイプの枠（007 REQ-FLOW-11）。位置と大きさは CSS（`.wipe`）で決め、描画には内側の範囲を渡す。
 * 隠している間も位置を測れるよう、visibility で切り替える。タッチは受けない
 */
export class WipeFrame {
  readonly root: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'wipe';
    this.root.dataset['testid'] = 'wipe';
    this.root.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.root);
    this.setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('wipe--show', visible);
  }

  get visible(): boolean {
    return this.root.classList.contains('wipe--show');
  }

  /** 枠の内側の範囲（origin の左上から）。大きさがなければ null */
  rect(origin: HTMLElement): FrameRect | null {
    const o = origin.getBoundingClientRect();
    const b = this.root.getBoundingClientRect();
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    if (width <= 0 || height <= 0) return null;
    return {
      x: b.left - o.left + this.root.clientLeft,
      y: b.top - o.top + this.root.clientTop,
      width,
      height,
    };
  }
}
