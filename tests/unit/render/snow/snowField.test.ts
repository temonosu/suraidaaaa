import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { SnowField } from '../../../../src/render/snow/snowField.ts';

const t = { ...tuning.snow };
const HALF = 3.5;
const DT = 1 / 60;
const OFF = t.runnerOffset;

/** ソリを s0 から s1 まで、横位置 x で走らせる */
function run(f: SnowField, s0: number, s1: number, x: number, grounded = true): number {
  let s = s0;
  while (s < s1) {
    f.update(DT, s, x, grounded);
    s += 0.3;
  }
  return s;
}

/** 行 s の横の盛り上がりの最大値（範囲 [x0, x1]） */
function maxRim(f: SnowField, s: number, x0: number, x1: number): number {
  let m = 0;
  for (let x = x0; x <= x1; x += 0.005) m = Math.max(m, f.rimAt(x, s));
  return m;
}

describe('動的圧雪 SnowField', () => {
  it('[REQ-SNOW-03] テクスチャは 512 × 512 で、道幅いっぱいに対応する', () => {
    const f = new SnowField(HALF, t);
    expect(f.cols).toBe(512);
    expect(f.rows).toBe(512);
    expect(f.cols * f.cellX).toBeCloseTo(HALF * 2, 6);
  });

  it('[REQ-SNOW-03] 2本の滑走部の所の R が 1 近くになり、中央と遠くは未踏のまま', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 6, 0);
    const s = 3;
    expect(f.depthAt(-OFF, s)).toBeGreaterThan(0.95);
    expect(f.depthAt(OFF, s)).toBeGreaterThan(0.95);
    expect(f.depthAt(0, s)).toBeLessThan(0.05);
    expect(f.depthAt(2, s)).toBe(0);
  });

  it('[REQ-SNOW-03] 溝の外周に G（盛り上がり）が付き、溝の底には付かない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 6, 0);
    const s = 3;
    const outer = OFF + t.rimRadius;
    expect(f.rimAt(outer, s)).toBeGreaterThan(0.5);
    expect(f.rimAt(-outer, s)).toBeGreaterThan(0.5);
    expect(f.rimAt(OFF, s)).toBeLessThan(0.05);
    expect(f.rimAt(2, s)).toBe(0);
  });

  it('[REQ-SNOW-03] 横に滑ると、曲がる外側（動く向きの反対）の盛り上がりが強い', () => {
    const f = new SnowField(HALF, t);
    // 右へ動きながら進む（外側は左）
    let s = 0;
    let x = -1;
    while (s < 6) {
      f.update(DT, s, x, true);
      s += 0.3;
      x += 0.1;
    }
    const at = 4;
    const xs = -1 + ((at - t.stampOffset) / 0.3) * 0.1;
    const left = maxRim(f, at, xs - OFF - 0.5, xs - OFF);
    const right = maxRim(f, at, xs + OFF, xs + OFF + 0.5);
    expect(left).toBeGreaterThan(right);
  });

  it('[REQ-SNOW-03] 空中にいる間は跡を残さない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 2, 0);
    run(f, 2, 6, 0, false);
    expect(f.depthAt(OFF, 4)).toBe(0);
    expect(f.rimAt(OFF + t.rimRadius, 4)).toBe(0);
  });

  it('[REQ-SNOW-03] 着地すると、ソリの大きさの凹みと周りの盛り上がりが付く', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 2, 0, false);
    f.update(DT, 4 - t.stampOffset, 1, true);
    expect(f.depthAt(1, 4)).toBeCloseTo(t.landPress, 2);
    expect(f.rimAt(1 + 0.6 * 1.15, 4)).toBeGreaterThan(0.5);
  });

  it('[REQ-SNOW-03] recover が 0 なら跡は浅くならず、正なら時間とともに浅くなる', () => {
    const keep = new SnowField(HALF, t);
    const fade = new SnowField(HALF, { ...t, recover: 1 });
    for (const f of [keep, fade]) {
      run(f, 0, 4, 0);
      // その場で 3 秒待つ（地面にいても同じ行に止まっている）
      for (let i = 0; i < 180; i++) f.update(DT, 4, 0, false);
    }
    expect(keep.depthAt(OFF, 2)).toBeGreaterThan(0.95);
    const d = fade.depthAt(OFF, 2);
    expect(d).toBeGreaterThan(0.01);
    expect(d).toBeLessThan(0.2);
  });

  it('[REQ-SNOW-03] 前に進むと新しい行は 0 から始まり、輪の古い跡は残らない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 5, 0);
    // 輪を一周以上（約 20m）進んでから、空中で同じ行の位置に来る
    run(f, 5, 5 + f.rows * f.cellS + 5, 0, false);
    const s = 5 + f.rows * f.cellS + 3;
    expect(f.depthAt(OFF, s)).toBe(0);
    expect(f.rimAt(OFF + t.rimRadius, s)).toBe(0);
  });

  it('[REQ-SNOW-03] 距離が戻ったら（新しいプレイ）全部消える', () => {
    const f = new SnowField(HALF, t);
    run(f, 100, 106, 0);
    expect(f.depthAt(OFF, 103)).toBeGreaterThan(0.9);
    f.update(DT, 0, 0, false);
    expect(f.depthAt(OFF, 103)).toBe(0);
    expect(f.allDirty).toBe(true);
  });

  it('[REQ-SNOW-03] 書き換えた行だけを記録し、8bit の RGBA（R、G、0、255）に変換する', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 1, 0);
    f.markClean();
    f.update(DT, 1.2, 0, true);
    const rows = f.dirtyRows();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(40);
    const out = new Uint8Array(f.cols * f.rows * 4);
    const ring = f.ringRow(Math.floor((1.2 + t.stampOffset) / f.cellS));
    f.writeRowBytes(ring, out);
    const c = Math.floor((OFF + HALF) / f.cellX);
    const p = (ring * f.cols + c) * 4;
    expect(out[p]).toBe(Math.round((f.r[ring * f.cols + c] as number) * 255));
    expect(out[p]).toBeGreaterThan(200);
    expect(out[p + 3]).toBe(255);
  });
});
