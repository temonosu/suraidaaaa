import type { SnowTuning } from '../../config/tuning.ts';
import { sampleImprint, type Imprint } from './imprint.ts';

/**
 * 動的圧雪の地図（REQ-SNOW-03。012 design「ソリの跡：動的圧雪」）。three・DOM に依存しない。
 * R は雪の沈み込み（0 が未踏、1 が最大の押し固め）、G は押し出された雪の盛り上がり（0..1）。
 * 横は道幅いっぱい、縦は道に沿った距離を輪のように使う（行 = floor(s / cellS) mod rows）。
 * 道の分岐では、近くの路面を行ごとの「横のずらし量」だけずらして置き、跡はそこからの横位置で持つ
 * （011 REQ-COURSE-12。011 design「道の分岐と合流」）。ずらし量は、プレイヤーが通った行では通ったときの値に固定し、
 * まだ通っていない行では、そのときの値（live）を使う。横位置の引数・戻り値は、道の中心からの横位置（ずらす前）。
 */
export type SnowFieldTuning = Pick<
  SnowTuning,
  | 'fieldCols'
  | 'fieldRows'
  | 'fieldCellS'
  | 'grooveWidth'
  | 'runnerOffset'
  | 'hullWidth'
  | 'hullPress'
  | 'hullEdge'
  | 'rimRadius'
  | 'rimWidth'
  | 'rimStrength'
  | 'turnRim'
  | 'turnSlip'
  | 'landPress'
  | 'recover'
  | 'stampOffset'
>;

/** 前方に先に確保しておく長さ（m） */
const AHEAD = 1.0;
/** 輪のうち、古いものとして使わない行の数 */
const STALE_ROWS = 4;
/** 1フレームでつなぐ最大の距離（m）。これより飛んだら、つながず今の位置だけ置く */
const MAX_JUMP = 10;
/** 着地の凹みの大きさ（m。横の半径、前後の半径） */
const LAND_RX = 0.6;
const LAND_RS = 1.0;
/** 回復を1フレームに掛ける行の数 */
const RECOVER_SLICE = 16;
/** 行のずらし量を 16bit にするときの範囲（±m） */
export const SHIFT_RANGE = 16;
/** 初めて通るとき、後ろにさかのぼってずらし量を固定する長さ（m） */
const FIX_BACK = 20;

/** 行のずらし量（m）を 16bit（上位、下位の 8bit）にする */
export function encodeShift(shift: number): [number, number] {
  const u =
    (Math.min(Math.max(shift, -SHIFT_RANGE), SHIFT_RANGE) + SHIFT_RANGE) / (2 * SHIFT_RANGE);
  const v = Math.round(u * 65535);
  return [v >> 8, v & 255];
}

/** encodeShift の逆 */
export function decodeShift(hi: number, lo: number): number {
  return ((hi * 256 + lo) / 65535) * 2 * SHIFT_RANGE - SHIFT_RANGE;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);

/** 追加で雪の跡を刻むソリ（敵 NPC など。013 REQ-RIVAL-07） */
export interface SnowTrackInput {
  readonly id: number;
  readonly s: number;
  readonly x: number;
  readonly grounded: boolean;
}

interface TrailState {
  lastS: number;
  lastX: number;
  hasLast: boolean;
  wasGrounded: boolean;
}

const makeTrail = (): TrailState => ({ lastS: 0, lastX: 0, hasLast: false, wasGrounded: true });

export class SnowField {
  readonly cols: number;
  readonly rows: number;
  readonly cellS: number;
  readonly cellX: number;
  readonly halfWidth: number;
  /** 沈み込み（行 × 横） */
  readonly r: Float32Array;
  /** 盛り上がり（行 × 横） */
  readonly g: Float32Array;
  /** すべての行を送り直すとき true */
  allDirty = true;
  /** 全部を消すたびに増える（描き込んだ跡を描き直すかの判定に使う） */
  generation = 0;
  /** 行ごとの横のずらし量（m。プレイヤーが通った行だけ有効） */
  readonly rowShift: Float32Array;
  /** プレイヤーが通った一番前の行（ここまでの行のずらし量は固定）。まだなければ null */
  private front: number | null = null;
  /** まだ通っていない所の横のずらし量（道に沿った距離 → m） */
  private live: (s: number) => number = () => 0;
  private readonly t: SnowFieldTuning;
  private head: number | null = null;
  private readonly playerTrail: TrailState = makeTrail();
  private readonly extraTrails = new Map<number, TrailState>();
  /** このフレームで書き換えた輪の行 */
  private readonly dirtyFlag: Uint8Array;
  private readonly dirtyList: number[] = [];
  /** 行ごとに最後に回復を掛けた時刻（秒） */
  private readonly rowTime: Float64Array;
  private clock = 0;
  private recoverCursor = 0;

  constructor(halfWidth: number, t: SnowFieldTuning) {
    this.t = t;
    this.halfWidth = halfWidth;
    this.cols = Math.max(4, Math.round(t.fieldCols));
    this.rows = Math.max(8, Math.round(t.fieldRows));
    this.cellS = t.fieldCellS;
    this.cellX = (halfWidth * 2) / this.cols;
    this.r = new Float32Array(this.cols * this.rows);
    this.g = new Float32Array(this.cols * this.rows);
    this.dirtyFlag = new Uint8Array(this.rows);
    this.rowShift = new Float32Array(this.rows);
    this.rowTime = new Float64Array(this.rows);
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
      // head の次の行はリング上で一周前の古い跡が隣り合っている。
      // LinearFilter が古い行と補間してソリ前方に線を出さないよう、head 行の手前（0 クリア済みの帯）で止める
      to: this.head * this.cellS,
    };
  }

  /** ずらし量を固定した所の前の端（道に沿った距離 m）。これより後ろは行の値を使う */
  fixedTo(): number {
    return this.front === null ? -Infinity : (this.front + 1) * this.cellS;
  }

  /** 行 abs の横のずらし量（m） */
  shiftOf(abs: number): number {
    if (this.front !== null && abs <= this.front && this.isLive(abs)) {
      return this.rowShift[this.ringRow(abs)] as number;
    }
    return this.live((abs + 0.5) * this.cellS);
  }

  private index(x: number, s: number): number {
    const abs = Math.floor(s / this.cellS);
    if (this.head === null || abs > this.head || abs <= this.head - this.rows + STALE_ROWS) {
      return -1;
    }
    const c = Math.floor((x - this.shiftOf(abs) + this.halfWidth) / this.cellX);
    if (c < 0 || c >= this.cols) return -1;
    return this.ringRow(abs) * this.cols + c;
  }

  /** 横位置 x、距離 s の沈み込み（範囲外は 0） */
  depthAt(x: number, s: number): number {
    const i = this.index(x, s);
    return i < 0 ? 0 : (this.r[i] as number);
  }

  /** 横位置 x、距離 s の盛り上がり（範囲外は 0） */
  rimAt(x: number, s: number): number {
    const i = this.index(x, s);
    return i < 0 ? 0 : (this.g[i] as number);
  }

  /** このフレームで書き換えた輪の行（allDirty のときは使わない） */
  dirtyRows(): readonly number[] {
    return this.dirtyList;
  }

  markClean(): void {
    for (const row of this.dirtyList) this.dirtyFlag[row] = 0;
    this.dirtyList.length = 0;
    this.allDirty = false;
  }

  private markDirty(ring: number): void {
    if (this.dirtyFlag[ring]) return;
    this.dirtyFlag[ring] = 1;
    this.dirtyList.push(ring);
  }

  clear(): void {
    this.generation += 1;
    this.r.fill(0);
    this.g.fill(0);
    this.rowTime.fill(this.clock);
    this.rowShift.fill(0);
    this.head = null;
    this.front = null;
    this.playerTrail.hasLast = false;
    this.playerTrail.wasGrounded = true;
    this.extraTrails.clear();
    this.allDirty = true;
  }

  /** 輪の行 ring を 8bit の RGBA（R = 沈み込み、G = 盛り上がり、B・A = 行の横のずらし量）にして out の行の位置に書く */
  writeRowBytes(ring: number, out: Uint8Array): void {
    const o = ring * this.cols;
    // B・A は行の横のずらし量（16bit）。行のどの列も同じ値
    const [hi, lo] = encodeShift(this.rowShift[ring] as number);
    for (let c = 0; c < this.cols; c++) {
      const p = (o + c) * 4;
      out[p] = Math.round(clamp01(this.r[o + c] as number) * 255);
      out[p + 1] = Math.round(clamp01(this.g[o + c] as number) * 255);
      out[p + 2] = hi;
      out[p + 3] = lo;
    }
  }

  private clearRow(abs: number): void {
    const ring = this.ringRow(abs);
    this.r.fill(0, ring * this.cols, (ring + 1) * this.cols);
    this.g.fill(0, ring * this.cols, (ring + 1) * this.cols);
    this.rowShift[ring] = 0;
    this.rowTime[ring] = this.clock;
    this.markDirty(ring);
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
      this.generation += 1;
      this.r.fill(0);
      this.g.fill(0);
      this.rowShift.fill(0);
      this.front = null;
      this.rowTime.fill(this.clock);
      this.allDirty = true;
    } else {
      for (let abs = this.head + 1; abs <= ahead; abs++) this.clearRow(abs);
    }
    if (ahead > this.head) this.head = ahead;
  }

  /**
   * 毎フレーム呼ぶ。s と x はプレイヤーソリの中心の道に沿った距離と横位置。
   * extras を渡すと、同じ道上を走る敵 NPC などのソリの跡も同じ動的圧雪へ刻む（013 REQ-RIVAL-07）。
   * live は、まだ通っていない所の横のずらし量（道の分岐。011 REQ-COURSE-12）。省略時は 0。
   * 地面にいれば、ソリの前の端が前のフレームから通った行にソリの底の筆を置く。着地したら凹みを付ける。回復を進める。
   */
  update(
    dt: number,
    s: number,
    x: number,
    grounded: boolean,
    extras?: readonly SnowTrackInput[],
    live?: (s: number) => number,
  ): void {
    const t = this.t;
    this.live = live ?? (() => 0);
    this.clock += Math.max(dt, 0);
    const ps = s + t.stampOffset;
    let maxS = Math.max(s, ps);
    if (extras && extras.length > 0) {
      // プレイヤーの後方（画面下端の外、約 18m）を押し出さない上限まで前方を確保する
      const maxAhead = Math.max(0, (this.rows - STALE_ROWS) * this.cellS - 18);
      const cap = s + maxAhead;
      for (const ex of extras) {
        if (!ex.grounded) continue;
        const eps = ex.s + t.stampOffset;
        if (eps <= cap && eps > maxS) maxS = eps;
      }
    }
    this.ensure(maxS);
    this.advanceFront(Math.floor(ps / this.cellS));
    this.stampTrail(this.playerTrail, s, x, grounded);
    if (extras && extras.length > 0) {
      const xLimit = this.halfWidth + Math.max(t.hullWidth, 0) + 0.3;
      for (const ex of extras) {
        let trail = this.extraTrails.get(ex.id);
        if (!trail) {
          trail = makeTrail();
          this.extraTrails.set(ex.id, trail);
        }
        // その NPC の所の行のずらし量からの横位置で見る（反対側の道なら描かない）
        const exRow = Math.floor((ex.s + t.stampOffset) / this.cellS);
        if (Math.abs(ex.x - this.shiftOf(exRow)) > xLimit) {
          trail.hasLast = false;
          trail.wasGrounded = ex.grounded;
          continue;
        }
        this.stampTrail(trail, ex.s, ex.x, ex.grounded);
      }
    }
    this.recoverSlice();
  }

  /**
   * 雪に埋もれた物の跡を描き込む（007 REQ-FLOW-01。design「埋もれた所の圧雪」）。
   * 物の原点を道に沿った距離 s・横位置 x に置き、道の向きから yaw だけ回す（道の曲がりは無視する）。
   * R は 深さ ÷ snowDepth、G は rimStrength × 跡の盛り上がり。update の後に呼ぶ
   */
  pressImprint(
    imp: Imprint,
    s: number,
    x: number,
    yaw: number,
    snowDepth: number,
    rimStrength: number,
  ): void {
    // 跡の先の端まで行を確保する（前へだけ進める）
    const front = s + imp.reach;
    if (this.head === null || Math.floor((front + AHEAD) / this.cellS) > this.head) {
      this.ensure(front);
    }
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const inv = 1 / Math.max(snowDepth, 1e-3);
    const sample = { depth: 0, rim: 0 };
    const r0 = Math.floor((s - imp.reach) / this.cellS);
    const r1 = Math.floor((s + imp.reach) / this.cellS);
    for (let abs = r0; abs <= r1; abs++) {
      if (!this.isLive(abs)) continue;
      const xs = x - this.shiftOf(abs);
      const c0 = Math.max(0, Math.floor((xs - imp.reach + this.halfWidth) / this.cellX));
      const c1 = Math.min(this.cols - 1, Math.ceil((xs + imp.reach + this.halfWidth) / this.cellX));
      const ring = this.ringRow(abs);
      this.recoverRow(ring);
      const o = ring * this.cols;
      const ds = (abs + 0.5) * this.cellS - s;
      let touched = false;
      for (let c = c0; c <= c1; c++) {
        const dx = this.colX(c) - xs;
        // 道の空間（x 右、前が −z）から物の空間へ戻す（y まわりに −yaw）
        sampleImprint(imp, dx * cos + ds * sin, dx * sin - ds * cos, sample);
        if (sample.depth <= 0 && sample.rim <= 0) continue;
        this.brush(o + c, clamp01(sample.depth * inv), rimStrength * sample.rim);
        touched = true;
      }
      if (touched) this.markDirty(ring);
    }
  }

  /**
   * プレイヤーが通った行のずらし量を、今の値（live）で固定する。
   * 初めてのときは FIX_BACK だけ後ろから固定する。後ろへ戻ったときは何もしない
   */
  private advanceFront(row: number): void {
    const from = this.front === null ? row - Math.ceil(FIX_BACK / this.cellS) : this.front + 1;
    if (this.front !== null && row <= this.front) return;
    // 輪の長さを超えて飛んだときは、輪に収まる分だけ
    const start = Math.max(from, row - this.rows + STALE_ROWS + 1);
    for (let abs = start; abs <= row; abs++) {
      const ring = this.ringRow(abs);
      this.rowShift[ring] = this.live((abs + 0.5) * this.cellS);
      this.markDirty(ring);
    }
    this.front = row;
  }

  private stampTrail(trail: TrailState, s: number, x: number, grounded: boolean): void {
    const t = this.t;
    const ps = s + t.stampOffset;
    const row = Math.floor(ps / this.cellS);
    if (grounded) {
      if (!trail.wasGrounded) this.land(s, x);
      if (trail.hasLast && ps >= trail.lastS && ps - trail.lastS <= MAX_JUMP) {
        const ds = ps - trail.lastS;
        const dx = x - trail.lastX;
        const slip = ds > 1e-6 ? Math.abs(dx / ds) : 0;
        // 曲がる外側 = 横に動く向きの反対側（CarveSpray と同じ）
        const out = dx > 0 ? -1 : 1;
        const from = Math.floor(trail.lastS / this.cellS) + 1;
        for (let r = from; r <= row; r++) {
          const rs = (r + 0.5) * this.cellS;
          const k = ds > 0 ? Math.min(Math.max((rs - trail.lastS) / ds, 0), 1) : 1;
          this.stampRunners(r, trail.lastX + dx * k, slip, out);
        }
      } else {
        this.stampRunners(row, x, 0, 1);
      }
      trail.lastS = ps;
      trail.lastX = x;
      trail.hasLast = true;
    } else {
      trail.hasLast = false;
    }
    trail.wasGrounded = grounded;
  }

  /** 書き込める行か（輪の中で、古くない） */
  private isLive(abs: number): boolean {
    return this.head !== null && abs <= this.head && abs > this.head - this.rows + STALE_ROWS;
  }

  /** ソリの底の筆（底全体と2本の滑走部が R、ソリの幅の外側の輪が G）を行 abs に置く。x は道の中心からの横位置 */
  private stampRunners(abs: number, x: number, slip: number, out: number): void {
    if (!this.isLive(abs)) return;
    const t = this.t;
    const xs = x - this.shiftOf(abs);
    const ring = this.ringRow(abs);
    this.recoverRow(ring);
    const o = ring * this.cols;
    const w = Math.max(t.grooveWidth, 1e-3);
    const rw = Math.max(t.rimWidth, 1e-3);
    const k = t.turnSlip > 0 ? Math.min(slip / t.turnSlip, 1) : 0;
    const outer = 1 + t.turnRim * k;
    const hw = Math.max(t.hullWidth, 0);
    const edge = Math.max(t.hullEdge, 1e-3);
    // 筆が届く横の範囲だけを回す
    const reach = Math.max(hw + edge, hw + t.rimRadius + 3 * rw, t.runnerOffset + 3 * w);
    const c0 = Math.max(0, Math.floor((xs - reach + this.halfWidth) / this.cellX));
    const c1 = Math.min(this.cols - 1, Math.ceil((xs + reach + this.halfWidth) / this.cellX));
    for (let c = c0; c <= c1; c++) {
      const d = this.colX(c) - xs;
      const dl = d + t.runnerOffset;
      const dr = d - t.runnerOffset;
      const ad = Math.abs(d);
      const hull = t.hullPress * (1 - smoothstep(hw - edge, hw + edge, ad));
      const runner = Math.max(Math.exp(-((dl / w) ** 2)), Math.exp(-((dr / w) ** 2)));
      const b = Math.max(hull, runner);
      // 盛り上がりはソリの幅の端から外側
      const e = ad - hw;
      const ring = e > 0 ? Math.exp(-(((e - t.rimRadius) / rw) ** 2)) : 0;
      const side = Math.sign(d) === out ? outer : 1;
      this.brush(o + c, b, t.rimStrength * ring * side);
    }
    this.markDirty(ring);
  }

  /** マス i に、沈み込み b と盛り上がり rim の筆を重ねる */
  private brush(i: number, b: number, rim: number): void {
    const r = Math.max(this.r[i] as number, b);
    this.r[i] = r;
    this.g[i] = clamp01(Math.max((this.g[i] as number) * (1 - b), rim * (1 - r)));
  }

  /** 着地の凹み（楕円）と、その周りの盛り上がり */
  private land(s: number, x: number): void {
    const t = this.t;
    const r0 = Math.floor((s - LAND_RS * 1.4) / this.cellS);
    const r1 = Math.floor((s + LAND_RS * 1.4) / this.cellS);
    for (let abs = r0; abs <= r1; abs++) {
      if (!this.isLive(abs)) continue;
      const ring = this.ringRow(abs);
      this.recoverRow(ring);
      const o = ring * this.cols;
      const ds = ((abs + 0.5) * this.cellS - s) / LAND_RS;
      const xs = x - this.shiftOf(abs);
      for (let c = 0; c < this.cols; c++) {
        const dx = (this.colX(c) - xs) / LAND_RX;
        const e = Math.sqrt(dx * dx + ds * ds);
        if (e > 1.6) continue;
        const b = t.landPress * (1 - smoothstep(0.6, 1, e));
        const rim = t.rimStrength * Math.exp(-(((e - 1.15) / 0.15) ** 2));
        this.brush(o + c, b, rim);
      }
      this.markDirty(ring);
    }
  }

  /** 輪の行 ring に、前に掛けてから今までの回復を掛ける */
  private recoverRow(ring: number): void {
    const rate = this.t.recover;
    const elapsed = this.clock - (this.rowTime[ring] as number);
    this.rowTime[ring] = this.clock;
    if (rate <= 0 || elapsed <= 0) return;
    const f = Math.exp(-rate * elapsed);
    const o = ring * this.cols;
    let any = false;
    for (let c = 0; c < this.cols; c++) {
      const r = this.r[o + c] as number;
      const g = this.g[o + c] as number;
      if (r === 0 && g === 0) continue;
      this.r[o + c] = r < 1e-3 ? 0 : r * f;
      this.g[o + c] = g < 1e-3 ? 0 : g * f;
      any = true;
    }
    if (any) this.markDirty(ring);
  }

  /** 回復を、毎フレーム RECOVER_SLICE 行ずつ順に掛ける */
  private recoverSlice(): void {
    if (this.t.recover <= 0) return;
    for (let i = 0; i < RECOVER_SLICE; i++) {
      this.recoverRow(this.recoverCursor);
      this.recoverCursor = (this.recoverCursor + 1) % this.rows;
    }
  }
}
