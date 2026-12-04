/** ソリの跡の点（道に沿った座標）。brk は「この点から新しい線」（直前が空中だった） */
export interface TrailPoint {
  s: number;
  x: number;
  brk: boolean;
}

/**
 * ソリの跡の点を記録するリングバッファ（REQ-SNOW-03。012 design「ソリの跡」）。
 * three・DOM に依存しない。古い順に `at(0)`〜`at(count - 1)`。
 */
export class TrailPoints {
  private readonly points: TrailPoint[];
  private start = 0;
  private size = 0;
  private broken = true;
  private readonly spacing: number;
  private readonly length: number;

  constructor(spacing: number, length: number) {
    this.spacing = spacing;
    this.length = length;
    const capacity = Math.ceil(length / spacing) + 2;
    this.points = Array.from({ length: capacity }, () => ({ s: 0, x: 0, brk: true }));
  }

  get capacity(): number {
    return this.points.length;
  }

  get count(): number {
    return this.size;
  }

  at(i: number): TrailPoint {
    return this.points[(this.start + i) % this.points.length] as TrailPoint;
  }

  clear(): void {
    this.start = 0;
    this.size = 0;
    this.broken = true;
  }

  /** ソリの位置を渡す。地面にいて、前の点から間隔以上進んだら点を足す */
  update(s: number, x: number, grounded: boolean): void {
    if (!grounded) {
      this.broken = true;
    } else {
      const last = this.size > 0 ? this.at(this.size - 1) : null;
      if (this.broken || !last || s - last.s >= this.spacing || s < last.s) {
        if (last && s < last.s) this.clear(); // 距離が戻った（作り直し）
        if (this.size === this.points.length) {
          this.start = (this.start + 1) % this.points.length;
          this.size -= 1;
        }
        const p = this.at(this.size);
        p.s = s;
        p.x = x;
        p.brk = this.broken;
        this.size += 1;
        this.broken = false;
      }
    }
    // 長さより後ろの点を捨てる
    while (this.size > 0 && this.at(0).s < s - this.length) {
      this.start = (this.start + 1) % this.points.length;
      this.size -= 1;
    }
  }
}

/** sampleTrail が作る表の大きさ（シェーダーの uniform の数と同じ） */
export const TRAIL_SAMPLES = 48;

/**
 * 跡の点を、等間隔の表（横位置、重み）に並べ直す（REQ-SNOW-03。012 design「ソリの跡」）。
 * i 番目は道に沿った距離 `from + i × step`。out[2i] が横位置、out[2i+1] が重み（0..1）。
 * 最新の点から今の位置 (nowS, nowX) までもつなぐ（地面にいるとき）。
 * 途切れの区間と記録のない所は重み 0。後ろの端の 25% は重みを 0 へ下げる。
 */
export function sampleTrail(
  points: TrailPoints,
  nowS: number,
  nowX: number,
  grounded: boolean,
  from: number,
  step: number,
  out: Float32Array,
): void {
  const n = out.length / 2;
  const count = points.count;
  const taper = Math.max(step * (n - 1) * 0.25, 1e-6);
  let seg = 0; // 調べ始める区間（点 seg と seg+1。seg = count - 1 は今の位置へのつなぎ）
  for (let i = 0; i < n; i++) {
    const s = from + i * step;
    let x = 0;
    let w = 0;
    while (seg < count) {
      const a = points.at(seg);
      const last = seg === count - 1;
      const bs = last ? nowS : points.at(seg + 1).s;
      if (s > bs) {
        seg += 1;
        continue;
      }
      if (s >= a.s) {
        const connected = last ? grounded && nowS > a.s : !points.at(seg + 1).brk;
        if (connected) {
          const bx = last ? nowX : points.at(seg + 1).x;
          const k = bs > a.s ? (s - a.s) / (bs - a.s) : 0;
          x = a.x + (bx - a.x) * k;
          w = Math.min(1, (s - from) / taper);
        }
      }
      break;
    }
    out[i * 2] = x;
    out[i * 2 + 1] = w;
  }
}
