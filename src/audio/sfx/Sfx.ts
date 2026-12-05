import type { AudioTuning } from '../../config/tuning.ts';
import type { AudioOut } from '../AudioOut.ts';
import {
  CRUNCH_COARSE,
  CRUNCH_FINE,
  fillBrown,
  fillCrunch,
  fillPink,
  fillWhite,
} from '../synth/buffers.ts';
import { PRIORITY_CUES, type Cue } from './cues.ts';
import { createJetMix, createSnowMix, jetMix, snowMix, type MixInput } from './mix.ts';
import { playCue, type SfxBuffers } from './voices.ts';

/** 素材のサンプリング周波数（AudioContext と違ってもよい。再生時に変換される） */
const SOURCE_RATE = 48000;

/** 素材の作り方。長さを互いに割り切れない値にし、組み合わせの繰り返しを耳につきにくくする */
const SOURCES: ReadonlyArray<readonly [keyof SfxBuffers, number, (d: Float32Array) => void]> = [
  ['white', 1.9, (d) => fillWhite(d, 11)],
  ['pink', 2.7, (d) => fillPink(d, 23)],
  ['brown', 3.7, (d) => fillBrown(d, 37)],
  ['coarse', 3.1, (d) => fillCrunch(d, SOURCE_RATE, CRUNCH_COARSE, 41)],
  ['fine', 2.3, (d) => fillCrunch(d, SOURCE_RATE, CRUNCH_FINE, 53)],
];

/** 値を追う時定数（s） */
const TAU = 0.05;
/** 優先のキューが上限を超えてよい数 */
const PRIORITY_EXTRA = 4;

/** 鳴り続ける音の層：ループする素材 → フィルター → 音量 */
interface Layer {
  readonly src: AudioBufferSourceNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
}

/**
 * 効果音（008 design「効果音」）。鳴り続ける音（雪の 5 層、ジェット、風）のノードは一度だけ作り、
 * 毎フレームは音量・高さなどの値を変えるだけにする（NFR-AUDIO-02）。
 * AudioContext がない環境では何もしない。
 */
export class Sfx {
  private readonly out: AudioOut;
  private readonly t: AudioTuning;
  private bufs: SfxBuffers | null = null;
  private cueBus: GainNode | null = null;
  private snowLayers: {
    hush: Layer;
    coarse: Layer;
    fine: Layer;
    rumble: Layer;
    spray: Layer;
    sprayPan: StereoPannerNode | null;
  } | null = null;
  private jetLayers: {
    roar: Layer;
    whineA: OscillatorNode;
    whineB: OscillatorNode;
    whineFilter: BiquadFilterNode;
    whineGain: GainNode;
    burner: Layer;
    wind: Layer;
  } | null = null;
  private readonly snow = createSnowMix();
  private readonly jet = createJetMix();
  /** 鳴っているキューが鳴り終わる時刻（固定の長さの輪で持つ） */
  private readonly voiceEnds: number[];

  /** 作り終えた素材のデータ */
  private readonly data = new Map<keyof SfxBuffers, Float32Array<ArrayBuffer>>();

  constructor(out: AudioOut, tuning: AudioTuning) {
    this.out = out;
    this.t = tuning;
    this.voiceEnds = new Array<number>(32).fill(0);
  }

  /**
   * 素材のデータを、1 つずつ間を空けて作る（NFR-AUDIO-02）。起動後のタイトル画面の間に呼ぶ。
   * 最初の操作のときにまとめて作ると、その操作への反応が遅れるため
   */
  prepare(): void {
    let i = 0;
    const next = (): void => {
      const src = SOURCES[i++];
      if (!src) {
        this.ensure();
        return;
      }
      const [key, seconds, fill] = src;
      const d = new Float32Array(Math.floor(seconds * SOURCE_RATE));
      fill(d);
      this.data.set(key, d);
      setTimeout(next, 0);
    };
    setTimeout(next, 0);
  }

  /** 素材のデータを作り終え、AudioOut を有効にしたあとなら、ノードを一度だけ作る。何度呼んでもよい */
  ensure(): void {
    const { ctx, sfxBus } = this.out;
    if (!ctx || !sfxBus || this.bufs || this.data.size < SOURCES.length) return;
    try {
      this.build(ctx, sfxBus);
    } catch {
      // 作れなかったら効果音は鳴らさない（REQ-AUDIO-01）
      this.bufs = null;
      this.snowLayers = null;
      this.jetLayers = null;
    }
  }

  get ready(): boolean {
    return this.bufs !== null;
  }

  private build(ctx: AudioContext, sfxBus: GainNode): void {
    const make = (key: keyof SfxBuffers): AudioBuffer => {
      const data = this.data.get(key) ?? new Float32Array(SOURCE_RATE);
      const buf = ctx.createBuffer(1, data.length, SOURCE_RATE);
      buf.copyToChannel(data, 0);
      return buf;
    };
    const bufs: SfxBuffers = {
      white: make('white'),
      pink: make('pink'),
      brown: make('brown'),
      coarse: make('coarse'),
      fine: make('fine'),
    };
    this.data.clear();

    const now = ctx.currentTime;
    const layer = (
      buf: AudioBuffer,
      type: BiquadFilterType,
      freq: number,
      q: number,
      dest: AudioNode,
    ): Layer => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(dest);
      // 頭をずらして鳴らし始める（層どうしが同じ位置にそろわない）
      src.start(now, Math.random() * buf.duration);
      return { src, filter, gain };
    };

    // 雪を押し固めて進む音（REQ-AUDIO-06）
    const snowBus = ctx.createGain();
    snowBus.connect(sfxBus);
    const sprayPan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    sprayPan?.connect(snowBus);
    // 粗と細は同じバンドパスに通すと、片方の中心の変更がもう片方に及ぶので、別々のフィルターにする
    this.snowLayers = {
      hush: layer(bufs.pink, 'lowpass', 700, 0.5, snowBus),
      coarse: layer(bufs.coarse, 'bandpass', 1600, 0.7, snowBus),
      fine: layer(bufs.fine, 'bandpass', 1600, 0.7, snowBus),
      rumble: layer(bufs.brown, 'lowpass', 140, 0.7, snowBus),
      spray: layer(bufs.white, 'bandpass', 3500, 0.9, sprayPan ?? snowBus),
      sprayPan,
    };

    // ジェット音と風（REQ-AUDIO-08）
    const jetBus = ctx.createGain();
    jetBus.connect(sfxBus);
    const roar = layer(bufs.brown, 'lowpass', 450, 0.6, jetBus);
    const burner = layer(bufs.coarse, 'lowpass', 1500, 0.7, jetBus);
    burner.src.playbackRate.value = 0.35;
    const wind = layer(bufs.white, 'bandpass', 500, 1.5, jetBus);
    // タービン：三角波 2 つをわずかにずらして、うなりを出す
    const whineFilter = ctx.createBiquadFilter();
    whineFilter.type = 'bandpass';
    whineFilter.frequency.value = 1200;
    whineFilter.Q.value = 0.8;
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0;
    whineFilter.connect(whineGain).connect(jetBus);
    const whineA = ctx.createOscillator();
    const whineB = ctx.createOscillator();
    whineA.type = 'triangle';
    whineB.type = 'triangle';
    whineA.frequency.value = 520;
    whineB.frequency.value = 520 * 1.007;
    whineA.connect(whineFilter);
    whineB.connect(whineFilter);
    whineA.start(now);
    whineB.start(now);
    this.jetLayers = {
      roar,
      whineA,
      whineB,
      whineFilter,
      whineGain,
      burner,
      wind,
    };

    // 一度だけ鳴る音
    const cueBus = ctx.createGain();
    cueBus.gain.value = this.t.cueVolume;
    cueBus.connect(sfxBus);
    this.cueBus = cueBus;
    this.bufs = bufs;
  }

  /** 描画フレームごとに呼ぶ。状態から値を決め、なめらかに追わせる */
  update(input: MixInput): void {
    const ctx = this.out.ctx;
    const s = this.snowLayers;
    const j = this.jetLayers;
    if (!ctx || !s || !j || !this.cueBus) return;
    const now = ctx.currentTime;
    const t = this.t;
    const snow = snowMix(input, t, this.snow);
    const jet = jetMix(input, t, this.jet);
    // 浮いたときは雪の音を素早く消す。止まる画面ではフェードアウト
    const snowTau = input.airborne ? t.airFade : snow.hush === 0 ? t.pauseFade / 3 : TAU;
    const set = (p: AudioParam, v: number, tau = TAU): void => {
      p.setTargetAtTime(v, now, tau);
    };

    set(s.hush.gain.gain, snow.hush, snowTau);
    set(s.hush.filter.frequency, snow.hushCutoff);
    set(s.coarse.gain.gain, snow.coarse, snowTau);
    set(s.fine.gain.gain, snow.fine, snowTau);
    set(s.coarse.src.playbackRate, snow.crunchRate);
    set(s.fine.src.playbackRate, snow.crunchRate);
    set(s.coarse.filter.frequency, snow.crunchCenter);
    set(s.fine.filter.frequency, snow.crunchCenter * 1.15);
    set(s.rumble.gain.gain, snow.rumble, snowTau);
    set(s.rumble.filter.frequency, snow.rumbleCutoff);
    set(s.spray.gain.gain, snow.spray, snowTau);
    set(s.spray.filter.frequency, snow.sprayCenter);
    if (s.sprayPan) set(s.sprayPan.pan, snow.sprayPan, 0.08);

    const jetTau = jet.roar === 0 ? t.pauseFade / 3 : TAU;
    set(j.roar.gain.gain, jet.roar, jetTau);
    set(j.roar.filter.frequency, jet.roarCutoff, 0.12);
    set(j.whineGain.gain, jet.whine, jetTau);
    set(j.whineA.frequency, jet.whineFreq, 0.12);
    set(j.whineB.frequency, jet.whineFreq * 1.007, 0.12);
    set(j.whineFilter.frequency, jet.whineFreq * 1.6, 0.12);
    set(j.burner.gain.gain, jet.burner, 0.08);
    set(j.wind.gain.gain, jet.wind, jet.wind === 0 ? t.pauseFade / 3 : 0.1);
    set(j.wind.filter.frequency, jet.windCenter, 0.1);

    this.cueBus.gain.value = t.cueVolume;
  }

  /** キューを鳴らす。同時に鳴る数が上限なら鳴らさない（優先のキューは少し超えてよい） */
  play(cue: Cue | null, delay = 0): void {
    const ctx = this.out.ctx;
    const bufs = this.bufs;
    const bus = this.cueBus;
    if (!cue || !ctx || !bufs || !bus) return;
    const now = ctx.currentTime;
    let active = 0;
    let slot = -1;
    for (let i = 0; i < this.voiceEnds.length; i++) {
      if ((this.voiceEnds[i] ?? 0) > now) active++;
      else if (slot < 0) slot = i;
    }
    const limit = this.t.voiceLimit + (PRIORITY_CUES.has(cue.kind) ? PRIORITY_EXTRA : 0);
    if (active >= limit || slot < 0) return;
    try {
      this.voiceEnds[slot] = playCue(ctx, bufs, bus, cue, now + delay);
    } catch {
      // 鳴らせなくてもゲームは続ける
    }
  }
}
