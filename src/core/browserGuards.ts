/**
 * ブラウザ標準のジェスチャーを抑止する（REQ-SETUP-10）。
 * CSS（touch-action など）で止められないものを JS で補う。
 */
export function installBrowserGuards(target: Document = document): () => void {
  const prevent = (e: Event): void => {
    if (e.cancelable) e.preventDefault();
  };
  const passiveFalse: AddEventListenerOptions = { passive: false };
  // iOS Safari は user-scalable=no を無視するため、ピンチを gesture* イベントで止める
  const events: ReadonlyArray<[string, AddEventListenerOptions | undefined]> = [
    ['gesturestart', passiveFalse],
    ['gesturechange', passiveFalse],
    ['gestureend', passiveFalse],
    ['touchmove', passiveFalse],
    ['dblclick', undefined],
    ['contextmenu', undefined],
    ['selectstart', undefined],
  ];
  for (const [type, opts] of events) target.addEventListener(type, prevent, opts);
  return () => {
    for (const [type, opts] of events) target.removeEventListener(type, prevent, opts);
  };
}
