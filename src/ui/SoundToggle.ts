/** スピーカーの絵（消したときは斜線を重ねる） */
const ICON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>
  <path class="sound-toggle__waves" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <path class="sound-toggle__slash" d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
</svg>`;

/**
 * 音のオン・オフのボタン（008 REQ-AUDIO-05）。#ui の中に置き、どの画面でも出す。
 * 押した操作はスワイプの入力（#app）に届けない
 */
export class SoundToggle {
  readonly button: HTMLButtonElement;
  private muted: boolean;

  constructor(parent: HTMLElement, muted: boolean, onChange: (muted: boolean) => void) {
    this.muted = muted;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sound-toggle';
    b.innerHTML = ICON;
    for (const type of [
      'pointerdown',
      'pointerup',
      'mousedown',
      'mouseup',
      'touchstart',
      'touchend',
    ]) {
      b.addEventListener(type, (e) => e.stopPropagation());
    }
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.muted = !this.muted;
      this.render();
      onChange(this.muted);
      b.blur();
    });
    parent.appendChild(b);
    this.button = b;
    this.render();
  }

  private render(): void {
    this.button.setAttribute('aria-pressed', this.muted ? 'true' : 'false');
    this.button.setAttribute('aria-label', this.muted ? '音を出す' : '音を消す');
    this.button.classList.toggle('sound-toggle--muted', this.muted);
  }
}
