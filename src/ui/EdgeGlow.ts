/** 道の端に押し込んだときの、画面の縁の光（REQ-FEEL-13）。CSS アニメーションで消す */
export class EdgeGlow {
  private readonly left: HTMLElement;
  private readonly right: HTMLElement;

  constructor(root: HTMLElement) {
    this.left = document.createElement('div');
    this.left.className = 'edge-glow edge-glow--left';
    this.right = document.createElement('div');
    this.right.className = 'edge-glow edge-glow--right';
    root.append(this.left, this.right);
  }

  flash(side: -1 | 1): void {
    const el = side < 0 ? this.left : this.right;
    el.classList.remove('edge-glow--show');
    // アニメーションを最初からやり直す
    void el.offsetWidth;
    el.classList.add('edge-glow--show');
  }

  clear(): void {
    this.left.classList.remove('edge-glow--show');
    this.right.classList.remove('edge-glow--show');
  }
}
