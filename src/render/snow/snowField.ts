import type { SnowTuning } from '../../config/tuning.ts';

/**
 * 雪の高さの変化の地図（動的なハイトマップ。REQ-SNOW-03。012 design「ソリの跡：動的なハイトマップ」）。
 * three・DOM に依存しない。値は m で、0 が手つかずの雪、負が押し固めた所、正が押しのけた雪。
 * 横は道幅いっぱい、縦は道に沿った距離を輪のように使う（行 = floor(s / cellS) mod rows）。
 */
export type SnowFieldTuning = Pick<
  SnowTuning,
  | 'fieldCols'
  | 'fieldRows'
  | 'fieldCellS'
  | 'grooveDepth'
  | 'grooveWidth'
  | 'runnerOffset'
  | 'hullDepth'
  | 'hullWidth'
  | 'pushRatio'
  | 'slump'
  | 'landDepth'
  | 'stampOffset'
>;

/** 前方に先に確保しておく長さ（m） */
const AHEAD = 1.0;
/** 輪のうち、古いものとして使わない行の数 */
const STALE_ROWS = 4;
/** 崩れを掛ける、書き込み位置より後ろの長さ（m） */
const SLUMP_BACK = 3;
/** 1フレームでつなぐ最大の距離（m）。これより飛んだら、つながず今の位置だけ押す */
const MAX_JUMP = 10;
/** 着地の凹みの大きさ（m。横の半径、前後の半径） */
const LAND_RX = 0.6;
const LAND_RS = 1.0;

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

/** マスごとの決まった乱数（0..1） */
function cellHash(row: number, col: number): number {
  const x = Math.sin(row * 127.1 + col * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class SnowField {
  readonly cols: number;
  readonly rows: number;
  readonly cellS: number;
  readonly cellX: number;
  readonly halfWidth: number;
  readonly data: Float32Array;
  /** このフレームで書き換えた行（道に沿った絶対の行番号）。描画側が送ったら markClean() */
  dirtyFrom = Number.POSITIVE_INFINITY;
  dirtyTo = Number.NEGATIVE_INFINITY;
  private readonly t: SnowFieldTuning;
  private head: number | null = null;
  private lastS = 0;
  private lastX = 0;
  private hasLast = false;
  private wasGrounded = true;
  private readonly target: Float32Array;
  private readonly scratch: Float32Array;

  constructor(halfWidth: number, t: SnowFieldTuning) {
    this.t = t;
    this.halfWidth = halfWidth;
    this.cols = Math.max(4, Math.round(t.fieldCols));
    this.rows = Math.max(8, Math.round(t.fieldRows));
    this.cellS = t.fieldCellS;
    this.cellX = (halfWidth * 2) / this.cols;
    this.data = new Float32Array(this.cols * this.rows);
    this.target = new Float32Array(this.cols);
    this.scratch = new Float32Array(this.cols);
  }

  /** 輪の中の行（0..rows-1） */
  ringRow(abs: number): number {
    return ((abs % this.rows) + this.rows) % this.rows;
  }

  /** マスの中心の横位置（m） */
  colX(c: number): number {
    return -this.halfWidth + (c + 0.5) * this.cellX;
  }

  /** 値を描いてよい、道に沿った距離の範囲（m）。まだ何もなければ null */
  window(): { from: number; to: number } | null {
    if (this.head === null) return null;
    return {
      from: (this.head - this.rows + 1 + STALE_ROWS) * this.cellS,
      to: (this.head + 1) * this.cellS,
    };
  }

  /** 横位置 x、距離 s のマスの値（範囲外は 0） */
  heightAt(x: number, s: number): number {
    const abs = Math.floor(s / this.cellS);
    if (this.head === null || abs > this.head || abs <= this.head - this.rows + STALE_ROWS)
      return 0;
    const c = Math.floor((x + this.halfWidth) / this.cellX);
    if (c < 0 || c >= this.cols) return 0;
    return this.data[this.ringRow(abs) * this.cols + c] as number;
  }

  /** 体積の和（m × マス。テスト用） */
  total(): number {
    let sum = 0;
    for (const v of this.data) sum += v;
    return sum;
  }

  clear(): void {
    this.data.fill(0);
    this.head = null;
    this.hasLast = false;
    this.wasGrounded = true;
    this.markDirty(Number.NEGATIVE_INFINITY);
    this.markDirty(Number.POSITIVE_INFINITY);
  }

  markClean(): void {
    this.dirtyFrom = Number.POSITIVE_INFINITY;
    this.dirtyTo = Number.NEGATIVE_INFINITY;
  }

  private markDirty(abs: number): void {
    if (abs < this.dirtyFrom) this.dirtyFrom = abs;
    if (abs > this.dirtyTo) this.dirtyTo = abs;
  }

  /** 前方の新しい行を 0 に戻して確保する。距離が戻ったら全部消す */
  private ensure(s: number): void {
    const ahead = Math.floor((s + AHEAD) / this.cellS);
    if (this.head === null || ahead < this.head - 2) {
      if (this.head !== null) this.clear();
      this.head = ahead;
      return;
    }
    if (ahead - this.head >= this.rows) {
      this.data.fill(0);
      this.markDirty(ahead - this.rows);
    } else {
      for (let r = this.head + 1; r <= ahead; r++) {
        this.data.fill(0, this.ringRow(r) * this.cols, (this.ringRow(r) + 1) * this.cols);
      }
    }
    if (ahead > this.head) {
      this.markDirty(this.head + 1);
      this.markDirty(ahead);
      this.head = ahead;
    }
  }

  /**
   * 毎フレーム呼ぶ。s と x はソリの中心の道に沿った距離と横位置。
   * 地面にいれば、前のフレームから通った行を押し固める。着地したら凹みを付ける。崩れを進める。
   */
  update(dt: number, s: number, x: number, grounded: boolean): void {
    const t = this.t;
    const ps = s + t.stampOffset;
    this.ensure(Math.max(s, ps));
    const row = Math.floor(ps / this.cellS);
    if (grounded) {
      if (!this.wasGrounded) this.land(ps, x);
      if (this.hasLast && ps >= this.lastS && ps - this.lastS <= MAX_JUMP) {
        const from = Math.floor(this.lastS / this.cellS) + 1;
        for (let r = from; r <= row; r++) {
          const rs = (r + 0.5) * this.cellS;
          const k =
            ps > this.lastS ? Math.min(Math.max((rs - this.lastS) / (ps - this.lastS), 0), 1) : 1;
          this.pressRunners(r, this.lastX + (x - this.lastX) * k);
        }
      } else {
        this.pressRunners(row, x);
      }
      this.lastS = ps;
      this.lastX = x;
      this.hasLast = true;
    } else {
      this.hasLast = false;
    }
    this.wasGrounded = grounded;
    this.slumpRows(dt, row - Math.round(SLUMP_BACK / this.cellS), row);
  }

  /** ソリの底と2本の滑走部で、行 abs を押し固める */
  private pressRunners(abs: number, xs: number): void {
    const t = this.t;
    const w = Math.max(t.grooveWidth, 1e-3);
    for (let c = 0; c < this.cols; c++) {
      const d = this.colX(c) - xs;
      const hull = t.hullDepth * smoothstep(t.hullWidth + 0.08, t.hullWidth - 0.08, Math.abs(d));
      const gl = t.grooveDepth * Math.exp(-(((d + t.runnerOffset) / w) ** 2));
      const gr = t.grooveDepth * Math.exp(-(((d - t.runnerOffset) / w) ** 2));
      this.target[c] = -Math.max(hull, gl, gr);
    }
    const ridge = t.runnerOffset + 1.7 * w;
    this.press(abs, xs, xs - ridge, xs + ridge, 0.8 * w);
  }

  /** 着地の凹み（楕円） */
  private land(s: number, x: number): void {
    const t = this.t;
    const r0 = Math.floor((s - LAND_RS) / this.cellS);
    const r1 = Math.floor((s + LAND_RS) / this.cellS);
    for (let r = r0; r <= r1; r++) {
      if (this.head === null || r > this.head || r <= this.head - this.rows) continue;
      const ds = ((r + 0.5) * this.cellS - s) / LAND_RS;
      for (let c = 0; c < this.cols; c++) {
        const dx = (this.colX(c) - x) / LAND_RX;
        const q = 1 - dx * dx - ds * ds;
        this.target[c] = q > 0 ? -t.landDepth * smoothstep(0, 0.6, q) : 0;
      }
      this.press(r, x, x - LAND_RX - 0.15, x + LAND_RX + 0.15, 0.12);
    }
  }

  /**
   * 行 abs の target より高いマスを target まで下げ、下げた体積の pushRatio を、
   * 中心 xs より左は ridgeL、右は ridgeR の所にガウス形で積む（マスごとに 0.6〜1.4 倍の塊）
   */
  private press(abs: number, xs: number, ridgeL: number, ridgeR: number, sigma: number): void {
    const o = this.ringRow(abs) * this.cols;
    let left = 0;
    let right = 0;
    for (let c = 0; c < this.cols; c++) {
      const tg = this.target[c] as number;
      const h = this.data[o + c] as number;
      if (tg < 0 && h > tg) {
        if (this.colX(c) < xs) left += h - tg;
        else right += h - tg;
        this.data[o + c] = tg;
      }
    }
    const ratio = this.t.pushRatio;
    if (left > 0) this.deposit(abs, o, ridgeL, sigma, left * ratio);
    if (right > 0) this.deposit(abs, o, ridgeR, sigma, right * ratio);
    this.markDirty(abs);
  }

  private deposit(abs: number, o: number, center: number, sigma: number, volume: number): void {
    const w = this.scratch;
    let sum = 0;
    for (let c = 0; c < this.cols; c++) {
      const d = (this.colX(c) - center) / sigma;
      const g = d * d < 9 ? Math.exp(-d * d) * (0.6 + 0.8 * cellHash(abs, c)) : 0;
      w[c] = g;
      sum += g;
    }
    if (sum <= 0) {
      // 積む所が道幅の外：いちばん端のマスに積む
      const c = center < 0 ? 0 : this.cols - 1;
      this.data[o + c] = (this.data[o + c] as number) + volume;
      return;
    }
    for (let c = 0; c < this.cols; c++) {
      const g = w[c] as number;
      if (g > 0) this.data[o + c] = (this.data[o + c] as number) + (volume * g) / sum;
    }
  }

  /** 積もった雪を横方向にならす（体積は変わらない） */
  private slumpRows(dt: number, from: number, to: number): void {
    const k = Math.min(this.t.slump * dt, 0.25);
    if (k <= 0 || this.head === null) return;
    const lo = Math.max(from, this.head - this.rows + 1);
    const hi = Math.min(to, this.head);
    const tmp = this.scratch;
    for (let r = lo; r <= hi; r++) {
      const o = this.ringRow(r) * this.cols;
      // 崩れるのは押しのけて積もった雪（正の分）だけ。押し固めた所（負）は崩れない
      for (let c = 0; c < this.cols; c++) tmp[c] = Math.max(this.data[o + c] as number, 0);
      for (let c = 0; c < this.cols; c++) {
        const p = tmp[c] as number;
        const l = c > 0 ? (tmp[c - 1] as number) : p;
        const rr = c < this.cols - 1 ? (tmp[c + 1] as number) : p;
        const h = this.data[o + c] as number;
        this.data[o + c] = Math.min(h, 0) + p + k * (l + rr - 2 * p);
      }
    }
    if (hi >= lo) {
      this.markDirty(lo);
      this.markDirty(hi);
    }
  }
}
