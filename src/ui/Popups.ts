const POOL = 6;

/** イベントの文字表示（REQ-FEEL-10）。要素を使い回し、CSS アニメーションで消す */
export class Popups {
  private readonly items: HTMLElement[] = [];
  private next = 0;

  constructor(root: HTMLElement) {
    const box = document.createElement('div');
    box.className = 'popups';
    for (let i = 0; i < POOL; i++) {
      const el = document.createElement('div');
      el.className = 'popup';
      box.appendChild(el);
      this.items.push(el);
    }
    root.appendChild(box);
  }

  show(text: string, className: string): void {
    const el = this.items[this.next] as HTMLElement;
    this.next = (this.next + 1) % POOL;
    el.textContent = text;
    el.className = 'popup';
    // アニメーションを最初からやり直す
    void el.offsetWidth;
    el.className = `popup popup--show ${className}`;
    el.style.top = `${18 + ((this.next * 7) % 21)}%`;
  }

  clear(): void {
    for (const el of this.items) el.className = 'popup';
  }
}
