/** 表示用の書式（DOM に依存しない） */

/** 秒 → `00:42.31` */
export function formatTime(seconds: number): string {
  const cs = Math.max(0, Math.floor(seconds * 100));
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/** m/s → km/h（整数） */
export function toKmh(speed: number): number {
  return Math.round(speed * 3.6);
}

/** 3桁区切り */
export function formatScore(points: number): string {
  return Math.round(points).toLocaleString('en-US');
}

/** カウントダウンの表示（経過時間 → 3 / 2 / 1 / GO!） */
export function countdownLabel(elapsed: number, total: number): string {
  const left = total - elapsed;
  if (left > 2) return '3';
  if (left > 1) return '2';
  if (left > 0.35) return '1';
  return 'GO!';
}
