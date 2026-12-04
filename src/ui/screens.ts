/** WebGL2 非対応のメッセージを表示する（REQ-SETUP-13） */
export function showUnsupported(doc: Document = document): void {
  const message = doc.getElementById('unsupported');
  if (message) message.hidden = false;
  const app = doc.getElementById('app');
  if (app) app.hidden = true;
}

/** 最初のフレームを描画したことを示す目印。E2E テストはこれを待つ */
export function markReady(doc: Document = document): void {
  if (doc.body.dataset['ready'] !== 'true') doc.body.dataset['ready'] = 'true';
}
