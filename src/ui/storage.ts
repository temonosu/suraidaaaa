import type { Rank } from '../sim/scoring/finalScore.ts';
import type { Difficulty } from '../sim/stage/difficulty.ts';

/** ステージごとの自己ベスト（REQ-FLOW-08） */
export interface BestRecord {
  readonly score: number;
  readonly rank: Rank;
  readonly time: number;
}

/** localStorage のうち、使う部分だけ */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY_PREFIX = 'jet-sled:best:';

/** 自己ベストを分けて持つキー（REQ-FLOW-08）。ふつうはステージ ID のまま（これまでの記録をそのまま使う） */
export function bestKey(stageId: string, d: Difficulty): string {
  return d === 'normal' ? stageId : `${stageId}@${d}`;
}

function isRecord(v: unknown): v is BestRecord {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r['score'] === 'number' &&
    typeof r['time'] === 'number' &&
    (r['rank'] === 'S' || r['rank'] === 'A' || r['rank'] === 'B' || r['rank'] === 'C')
  );
}

/** 端末の保存領域。保存できない環境でも例外を投げない */
export class BestStore {
  private readonly store: KeyValueStore | null;
  /** 保存できない環境のために、メモリにも持つ */
  private readonly memory = new Map<string, BestRecord>();

  constructor(store: KeyValueStore | null) {
    this.store = store;
  }

  load(stageId: string): BestRecord | null {
    const mem = this.memory.get(stageId);
    if (mem) return mem;
    try {
      const raw = this.store?.getItem(KEY_PREFIX + stageId);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** 自己ベストを更新したら true */
  submit(stageId: string, record: BestRecord): boolean {
    const best = this.load(stageId);
    if (best && best.score >= record.score) return false;
    this.memory.set(stageId, record);
    try {
      this.store?.setItem(KEY_PREFIX + stageId, JSON.stringify(record));
    } catch {
      // プライベートブラウズや容量超過。メモリの記録だけで続ける
    }
    return true;
  }
}

/** ブラウザの localStorage。参照するだけで例外になる環境もある */
export function browserStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const MUTED_KEY = 'jet-sled:muted';

/** 音のオン・オフの設定（008 REQ-AUDIO-05）。保存できない環境でも例外を投げない */
export class SettingsStore {
  private readonly store: KeyValueStore | null;
  private muted: boolean | null = null;

  constructor(store: KeyValueStore | null) {
    this.store = store;
  }

  loadMuted(): boolean {
    if (this.muted !== null) return this.muted;
    try {
      this.muted = this.store?.getItem(MUTED_KEY) === '1';
    } catch {
      this.muted = false;
    }
    return this.muted;
  }

  saveMuted(muted: boolean): void {
    this.muted = muted;
    try {
      this.store?.setItem(MUTED_KEY, muted ? '1' : '0');
    } catch {
      // プライベートブラウズや容量超過。メモリの値だけで続ける
    }
  }
}
