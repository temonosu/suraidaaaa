import { createRng, type Rng } from '../../sim/random.ts';

/**
 * 効果音の合成に使う素材（008 design「効果音」、NFR-AUDIO-02）。
 * どれも Float32Array に書くだけの純粋な関数で、乱数の種が同じなら同じ音になる。
 * ループして鳴らすので、終わりと頭がつながるように作る。
 */

/** ホワイトノイズ（−1..1） */
export function fillWhite(out: Float32Array, seed: number): void {
  const rng = createRng(seed);
  for (let i = 0; i < out.length; i++) out[i] = rng.next() * 2 - 1;
  normalize(out, 0.9);
}

/** ピンクノイズ（高い音ほど弱い。Paul Kellet の近似） */
export function fillPink(out: Float32Array, seed: number): void {
  const rng = createRng(seed);
  const fade = loopFade(out.length);
  const work = new Float32Array(out.length + fade);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  // 最初の部分を捨てて、フィルターを落ち着かせてから書く（頭と終わりの音色をそろえる）
  for (let i = -2048; i < work.length; i++) {
    const w = rng.next() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    if (i >= 0) work[i] = v;
  }
  foldLoop(work, out);
  removeDc(out);
  normalize(out, 0.9);
}

/** ブラウンノイズ（低い音が中心。ゆるく 0 へ戻す積分） */
export function fillBrown(out: Float32Array, seed: number): void {
  const rng = createRng(seed);
  const work = new Float32Array(out.length + loopFade(out.length));
  let v = 0;
  for (let i = -2048; i < work.length; i++) {
    v = (v + 0.02 * (rng.next() * 2 - 1)) * 0.996;
    if (i >= 0) work[i] = v;
  }
  foldLoop(work, out);
  removeDc(out);
  normalize(out, 0.9);
}

/** 押し固める音の素材の作り方（design「押し固める音の素材」） */
export interface CrunchOptions {
  /** 1 秒あたりのグレインの数 */
  readonly grainsPerSecond: number;
  /** 固まりの割れ（後に小さいグレインを続ける）の割合 */
  readonly clusterRatio: number;
  /** 雪鳴き（短い「キュッ」）の 1 秒あたりの数 */
  readonly squeaksPerSecond: number;
}

/** 粗い押し固める音（遅いときの「ザクッ、ギュッ」） */
export const CRUNCH_COARSE: CrunchOptions = {
  grainsPerSecond: 70,
  clusterRatio: 0.18,
  squeaksPerSecond: 2.2,
};
/** 細かい押し固める音（速いときの密な「ザーッ」） */
export const CRUNCH_FINE: CrunchOptions = {
  grainsPerSecond: 420,
  clusterRatio: 0,
  squeaksPerSecond: 0,
};

/**
 * 雪の粒がつぶれる細かい音（グレイン）を、ランダムな間隔で並べる（REQ-AUDIO-06）。
 * グレインはバッファの終わりで頭へ折り返して書くので、継ぎ目のないループになる。
 * 戻り値は書いたグレインの数（テスト用）
 */
export function fillCrunch(
  out: Float32Array,
  sampleRate: number,
  opts: CrunchOptions,
  seed: number,
): number {
  out.fill(0);
  const n = out.length;
  if (n === 0) return 0;
  const rng = createRng(seed);
  const duration = n / sampleRate;
  let count = 0;
  let t = rng.next() / opts.grainsPerSecond;
  while (t < duration) {
    const amp = 0.15 + 0.85 * rng.next() ** 3;
    grain(out, sampleRate, Math.floor(t * sampleRate), amp, rng);
    count++;
    if (amp >= 0.6) thump(out, sampleRate, Math.floor(t * sampleRate), amp * 0.25, rng);
    if (rng.next() < opts.clusterRatio) {
      // 雪の表面が割れる「ザクッ」：小さいグレインを続ける
      const k = 2 + Math.floor(rng.next() * 4);
      let tc = t;
      for (let j = 0; j < k; j++) {
        tc += rng.range(0.004, 0.018);
        grain(out, sampleRate, Math.floor(tc * sampleRate), amp * (0.7 - j * 0.1), rng);
        count++;
      }
    }
    // 指数分布の間隔
    t += -Math.log(1 - rng.next()) / opts.grainsPerSecond;
  }
  if (opts.squeaksPerSecond > 0) {
    let ts = rng.next() / opts.squeaksPerSecond;
    while (ts < duration) {
      squeak(out, sampleRate, Math.floor(ts * sampleRate), rng);
      ts += -Math.log(1 - rng.next()) / opts.squeaksPerSecond;
    }
  }
  removeDc(out);
  normalize(out, 0.9);
  return count;
}

/** 1 つのグレイン：ノイズを 2 次の共振フィルターに通し、すぐ立ち上げて指数で減衰させる */
function grain(out: Float32Array, sr: number, start: number, amp: number, rng: Rng): void {
  const n = out.length;
  const len = Math.max(4, Math.floor(rng.range(0.0015, 0.007) * sr));
  // 中心の高さは対数で一様（900〜4800 Hz）
  const f = 900 * Math.pow(4800 / 900, rng.next());
  const q = rng.range(2, 7);
  const w0 = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w0)) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const attack = Math.max(1, Math.floor(0.0003 * sr));
  const decay = len / 4.5;
  // 共振の余韻のぶん少し長く書く
  const total = len + Math.floor(len * 0.5);
  for (let i = 0; i < total; i++) {
    const env = i < attack ? i / attack : Math.exp(-(i - attack) / decay);
    const x = i < len ? (rng.next() * 2 - 1) * env : 0;
    const y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    const idx = (start + i) % n;
    out[idx] = (out[idx] ?? 0) + y * amp * 3;
  }
}

/** 大きい粒の沈み込み（120〜220 Hz の短い半波）。「ギュッ」の重さ */
function thump(out: Float32Array, sr: number, start: number, amp: number, rng: Rng): void {
  const n = out.length;
  const len = Math.floor(rng.range(0.008, 0.015) * sr);
  const f = rng.range(120, 220);
  for (let i = 0; i < len; i++) {
    const env = Math.sin((Math.PI * i) / len);
    const idx = (start + i) % n;
    out[idx] = (out[idx] ?? 0) + Math.sin((2 * Math.PI * f * i) / sr) * env * amp;
  }
}

/** 冷えた雪の「キュッ」（短い、わずかに上がる、2 倍音入り） */
function squeak(out: Float32Array, sr: number, start: number, rng: Rng): void {
  const n = out.length;
  const len = Math.floor(rng.range(0.025, 0.06) * sr);
  const f0 = rng.range(700, 1300);
  const rise = rng.range(1.05, 1.2);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(Math.PI * u) ** 2;
    phase += (2 * Math.PI * f0 * (1 + (rise - 1) * u)) / sr;
    const v = Math.sin(phase) + 0.45 * Math.sin(2 * phase + 0.3);
    const idx = (start + i) % n;
    out[idx] = (out[idx] ?? 0) + v * env * 0.1;
  }
}

/** 平均を引く */
export function removeDc(out: Float32Array): void {
  if (out.length === 0) return;
  let sum = 0;
  for (const v of out) sum += v;
  const mean = sum / out.length;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) - mean;
}

/** ピークを peak にそろえる（無音ならそのまま） */
export function normalize(out: Float32Array, peak: number): void {
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  if (max <= 0) return;
  const k = peak / max;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) * k;
}

/** ループのつなぎに使う長さ（サンプル） */
function loopFade(n: number): number {
  return Math.min(2048, n >> 3);
}

/**
 * out より fade だけ長く作った work を、継ぎ目のないループにして out に書く。
 * 頭の fade サンプルに、終わりの続き（work の out.length 以降）を重ねるので、
 * out の終わりから頭へは、work の中で隣り合っていた値どうしでつながる
 */
export function foldLoop(work: Float32Array, out: Float32Array): void {
  const n = out.length;
  const fade = work.length - n;
  for (let i = 0; i < n; i++) {
    const v = work[i] ?? 0;
    if (i < fade) {
      const k = i / fade;
      out[i] = v * k + (work[n + i] ?? 0) * (1 - k);
    } else {
      out[i] = v;
    }
  }
}
