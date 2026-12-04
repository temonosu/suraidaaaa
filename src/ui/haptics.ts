/** 対応する端末だけ振動させる（REQ-FEEL-10。iOS Safari には vibrate がない） */
export function vibrate(ms: number, nav: Partial<Pick<Navigator, 'vibrate'>> = navigator): void {
  if (ms <= 0 || typeof nav.vibrate !== 'function') return;
  try {
    nav.vibrate(ms);
  } catch {
    // 振動できなくても遊べる
  }
}
