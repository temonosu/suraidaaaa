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
