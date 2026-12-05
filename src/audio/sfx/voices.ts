import type { Cue } from './cues.ts';

/**
 * 一度だけ鳴る音のノードの組み立て（008 design「一度だけ鳴る音」）。
 * ノードは鳴らすたびに作り、鳴り終わったら Web Audio が片付ける。
 */

/** 合成に使う素材（AudioOut の有効化のときに一度だけ作る） */
export interface SfxBuffers {
  readonly white: AudioBuffer;
  readonly pink: AudioBuffer;
  readonly brown: AudioBuffer;
  /** 押し固める音・粗 */
  readonly coarse: AudioBuffer;
  /** 押し固める音・細 */
  readonly fine: AudioBuffer;
}

/** 音の組み立てに使う道具 */
class Kit {
  readonly ctx: AudioContext;
  readonly bufs: SfxBuffers;
  readonly t0: number;
  /** 最後に鳴り終わる時刻 */
  end: number;
  private readonly out: AudioNode;

  constructor(ctx: AudioContext, bufs: SfxBuffers, dest: AudioNode, pan: number, when: number) {
    this.ctx = ctx;
    this.bufs = bufs;
    this.t0 = when;
    this.end = when;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(dest);
      this.out = p;
    } else {
      this.out = dest;
    }
  }

  /** 立ち上げて、指数で消える音量の包絡。at は鳴り始めの t0 からの時間 */
  env(peak: number, attack: number, decay: number, at = 0): GainNode {
    const g = this.ctx.createGain();
    const s = this.t0 + at;
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(peak, s + attack);
    g.gain.setTargetAtTime(0, s + attack, decay / 4);
    g.connect(this.out);
    this.end = Math.max(this.end, s + attack + decay * 1.2);
    return g;
  }

  /** ノイズのバッファを、ランダムな位置から鳴らす */
  noise(buf: AudioBuffer, dur: number, rate = 1, at = 0): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    const s = this.t0 + at;
    src.start(s, Math.random() * buf.duration);
    src.stop(s + dur);
    this.end = Math.max(this.end, s + dur);
    return src;
  }

  /** 発振器。f1 があれば glide 秒で f0 から f1 へ指数で動かす */
  osc(
    type: OscillatorType,
    f0: number,
    dur: number,
    f1?: number,
    glide = dur,
    at = 0,
  ): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    const s = this.t0 + at;
    o.frequency.setValueAtTime(f0, s);
    if (f1 !== undefined) o.frequency.exponentialRampToValueAtTime(f1, s + glide);
    o.start(s);
    o.stop(s + dur);
    this.end = Math.max(this.end, s + dur);
    return o;
  }

  filter(type: BiquadFilterType, freq: number, q = 0.707): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** 鈴の音（三角波、指数で消える） */
  bell(freq: number, peak: number, decay: number, at = 0, type: OscillatorType = 'triangle'): void {
    this.osc(type, freq, decay * 1.3, undefined, 0, at).connect(this.env(peak, 0.004, decay, at));
  }

  /** 風を切る音：ピンクノイズのバンドパスを f0 → f1 と動かす */
  whoosh(peak: number, dur: number, f0: number, f1: number, at = 0): void {
    const bp = this.filter('bandpass', f0, 1.4);
    const s = this.t0 + at;
    bp.frequency.setValueAtTime(f0, s);
    bp.frequency.exponentialRampToValueAtTime(f1, s + dur * 0.8);
    this.noise(this.bufs.pink, dur * 1.3, 1, at)
      .connect(bp)
      .connect(this.env(peak, dur * 0.3, dur * 0.7, at));
  }
}

const PENTA = [1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093] as const;

/**
 * キューの音を鳴らす。鳴り終わる時刻（AudioContext の時刻）を返す。
 * gain は cue.gain（強さ）。全体の音量は dest（cueVolume の Gain）が掛ける
 */
export function playCue(
  ctx: AudioContext,
  bufs: SfxBuffers,
  dest: AudioNode,
  cue: Cue,
  when: number,
): number {
  const k = new Kit(ctx, bufs, dest, cue.pan, when);
  const g = cue.gain;
  switch (cue.kind) {
    case 'land': {
      // 雪に落ちる「ドスッ」：下がる低音と、こもったノイズ。強いほど長く重い
      k.osc('sine', 95, 0.5, 48, 0.18).connect(k.env(0.9 * g, 0.004, 0.28 + 0.15 * g));
      k.noise(bufs.brown, 0.4)
        .connect(k.filter('lowpass', 260 + 140 * g))
        .connect(k.env(0.8 * g, 0.003, 0.22));
      // 雪がつぶれる音
      k.noise(bufs.fine, 0.45, 0.85)
        .connect(k.filter('bandpass', 1800, 0.7))
        .connect(k.env(0.85 * g, 0.004, 0.3));
      k.noise(bufs.coarse, 0.35, 0.7)
        .connect(k.filter('bandpass', 1100, 0.9))
        .connect(k.env(0.5 * g, 0.006, 0.25));
      // 雪の舞う音
      k.noise(bufs.white, 0.9)
        .connect(k.filter('highpass', 3000))
        .connect(k.env(0.18 * g, 0.03, 0.6));
      break;
    }
    case 'crash': {
      k.osc('sine', 70, 0.5, 35, 0.3).connect(k.env(1.0 * g, 0.003, 0.35));
      k.noise(bufs.brown, 0.5)
        .connect(k.filter('lowpass', 1200))
        .connect(k.env(0.8 * g, 0.002, 0.35));
      k.noise(bufs.coarse, 0.4, 1.1)
        .connect(k.filter('bandpass', 1200, 0.8))
        .connect(k.env(0.5 * g, 0.003, 0.3));
      // 物に当たった硬い響き（倍音がずれた正弦波）
      k.osc('sine', 340, 0.4).connect(k.env(0.22 * g, 0.002, 0.25));
      k.osc('sine', 870, 0.35).connect(k.env(0.13 * g, 0.002, 0.2));
      k.osc('sine', 1430, 0.3).connect(k.env(0.08 * g, 0.002, 0.15));
      break;
    }
    case 'smash': {
      // 砕けて飛び散る破片
      k.noise(bufs.coarse, 0.7, 1.6)
        .connect(k.filter('bandpass', 2500, 0.5))
        .connect(k.env(0.9 * g, 0.003, 0.5));
      k.osc('sine', 110, 0.3, 50, 0.15).connect(k.env(0.6 * g, 0.003, 0.18));
      k.noise(bufs.white, 0.5)
        .connect(k.filter('highpass', 4000))
        .connect(k.env(0.25 * g, 0.005, 0.35));
      break;
    }
    case 'scrape': {
      // 雪の土手を削る
      k.noise(bufs.fine, 0.4, 1.1)
        .connect(k.filter('bandpass', 1200, 0.8))
        .connect(k.env(0.7 * g, 0.01, 0.25));
      k.noise(bufs.white, 0.45)
        .connect(k.filter('bandpass', 4500, 0.7))
        .connect(k.env(0.3 * g, 0.02, 0.3));
      break;
    }
    case 'jump': {
      // 踏み切りのクリックと低い音、浮き上がる風
      k.noise(bufs.white, 0.05)
        .connect(k.filter('bandpass', 1200, 2))
        .connect(k.env(0.6 * g, 0.001, 0.02));
      k.osc('sine', 180, 0.2, 90, 0.1).connect(k.env(0.5 * g, 0.003, 0.12));
      k.whoosh(0.4 * g, 0.45, 400, 2000);
      break;
    }
    case 'hop': {
      k.whoosh(0.7 * g, 0.35, 500, 1800);
      break;
    }
    case 'boost': {
      // 点火：ローパスを開くノイズと低い音
      const lp = k.filter('lowpass', 200, 4);
      lp.frequency.setValueAtTime(200, k.t0);
      lp.frequency.exponentialRampToValueAtTime(3000, k.t0 + 0.4);
      k.noise(bufs.pink, 0.7)
        .connect(lp)
        .connect(k.env(0.8 * g, 0.08, 0.45));
      k.osc('sine', 60, 0.45, 40, 0.3).connect(k.env(0.5 * g, 0.01, 0.3));
      break;
    }
    case 'boostEnd': {
      const lp = k.filter('lowpass', 2500, 1);
      lp.frequency.setValueAtTime(2500, k.t0);
      lp.frequency.exponentialRampToValueAtTime(300, k.t0 + 0.4);
      k.noise(bufs.pink, 0.6)
        .connect(lp)
        .connect(k.env(0.8 * g, 0.02, 0.4));
      break;
    }
    case 'carve': {
      // 急旋回で雪を削る「ザザッ」
      k.noise(bufs.fine, 0.45, 1.3)
        .connect(k.filter('bandpass', 1500, 0.7))
        .connect(k.env(0.75 * g, 0.015, 0.35));
      k.noise(bufs.white, 0.5)
        .connect(k.filter('bandpass', 4000, 0.8))
        .connect(k.env(0.3 * g, 0.03, 0.4));
      break;
    }
    case 'zip': {
      k.osc('sawtooth', 300, 0.35, 1200, 0.25)
        .connect(k.filter('lowpass', 2500))
        .connect(k.env(0.25 * g, 0.01, 0.25));
      k.whoosh(0.3 * g, 0.35, 800, 3000);
      break;
    }
    case 'coin': {
      const p = cue.pitch;
      k.bell(1318.51 * p, 0.28, 0.22);
      k.bell(1975.53 * p, 0.28, 0.3, 0.05);
      k.bell(3951.07 * p, 0.05, 0.2, 0.05, 'sine');
      break;
    }
    case 'fuel': {
      k.osc('sine', 400, 0.3, 1200, 0.18).connect(k.env(0.35, 0.005, 0.25));
      k.bell(1567.98, 0.2, 0.3, 0.12);
      break;
    }
    case 'nearMiss': {
      // すれ違った側から風を切る音（上がって下がる）
      const bp = k.filter('bandpass', 600, 1.2);
      bp.frequency.setValueAtTime(600, k.t0);
      bp.frequency.exponentialRampToValueAtTime(3000, k.t0 + 0.15);
      bp.frequency.exponentialRampToValueAtTime(800, k.t0 + 0.35);
      k.noise(bufs.pink, 0.5)
        .connect(bp)
        .connect(k.env(0.6, 0.12, 0.25));
      k.bell(2349.32, 0.15, 0.3, 0.05, 'sine');
      break;
    }
    case 'trick': {
      const n = Math.min(cue.n + 1, PENTA.length);
      for (let i = 0; i < n; i++) {
        const last = i === n - 1;
        k.bell(PENTA[i] ?? 1046.5, 0.22, last ? 0.5 : 0.3, i * 0.07);
      }
      break;
    }
    case 'count': {
      k.osc('sine', 880, 0.2).connect(k.env(0.35, 0.005, 0.15));
      break;
    }
    case 'go': {
      k.osc('sine', 1760, 0.5).connect(k.env(0.35, 0.005, 0.4));
      k.osc('sine', 880, 0.5).connect(k.env(0.15, 0.005, 0.4));
      break;
    }
    case 'goal': {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const last = i === notes.length - 1;
        k.bell(f, 0.25, last ? 1.0 : 0.35, i * 0.09);
        if (last) k.bell(f * 2, 0.08, 0.8, i * 0.09, 'sine');
      });
      break;
    }
    case 'rank': {
      const at = 0.25;
      if (cue.n >= 3) {
        [1046.5, 1318.51, 1567.98, 2093].forEach((f, i) => k.bell(f, 0.22, 0.5, at + i * 0.08));
        k.bell(2637.02, 0.08, 0.8, at + 0.36, 'sine');
        k.bell(3135.96, 0.06, 0.8, at + 0.42, 'sine');
      } else if (cue.n === 2) {
        for (const f of [523.25, 659.25, 783.99]) k.bell(f, 0.18, 1.0, at);
      } else if (cue.n === 1) {
        k.bell(783.99, 0.2, 0.3, at);
        k.bell(1046.5, 0.2, 0.6, at + 0.12);
      } else {
        k.bell(440, 0.2, 0.6, at, 'sine');
      }
      break;
    }
  }
  return k.end;
}
