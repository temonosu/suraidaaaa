import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { buildBankedGround } from '../../../../src/render/game/CourseGround.ts';
import { bankHeight, bankJitter, bankOffsets } from '../../../../src/render/snow/bank.ts';
import { CoursePath, type CourseDef } from '../../../../src/sim/stage/course.ts';

const t = tuning.snow;

describe('雪の厚み（土手）', () => {
  it('[REQ-SNOW-05] 道の端で道路と同じ高さ、頂上でいちばん高く、遠くは道の外の雪の高さ', () => {
    expect(bankHeight(0, 1, t)).toBe(0);
    expect(bankHeight(t.bankCrest, 1, t)).toBeCloseTo(t.bankHeight);
    expect(bankHeight(t.bankWidth, 1, t)).toBeCloseTo(t.fieldHeight);
    expect(bankHeight(50, 1, t)).toBeCloseTo(t.fieldHeight);
    // 頂上までは上がり続け、そのあとは下がり続ける
    let prev = 0;
    for (let d = 0.02; d <= t.bankCrest; d += 0.02) {
      const h = bankHeight(d, 1, t);
      expect(h).toBeGreaterThanOrEqual(prev);
      prev = h;
    }
    for (let d = t.bankCrest + 0.05; d <= t.bankWidth; d += 0.05) {
      const h = bankHeight(d, 1, t);
      expect(h).toBeLessThanOrEqual(prev + 1e-9);
      prev = h;
    }
    // 倍率で土手の高さが変わる
    expect(bankHeight(t.bankCrest, 1.3, t)).toBeCloseTo(t.bankHeight * 1.3);
  });

  it('[REQ-SNOW-05] 土手の高さの不揃いは範囲内で、同じ場所なら同じ値、左右で別の値', () => {
    const values: number[] = [];
    for (let s = 0; s < 500; s += 1.7) {
      const j = bankJitter(s, -1, t.bankJitter);
      expect(j).toBeGreaterThanOrEqual(1 - t.bankJitter - 1e-9);
      expect(j).toBeLessThanOrEqual(1 + t.bankJitter + 1e-9);
      expect(bankJitter(s, -1, t.bankJitter)).toBe(j);
      values.push(j);
    }
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(t.bankJitter * 0.5);
    expect(bankJitter(123, -1, t.bankJitter)).not.toBe(bankJitter(123, 1, t.bankJitter));
    expect(bankJitter(10, 1, 0)).toBe(1);
  });

  it('[REQ-SNOW-05] 地面は道幅の外側だけにあり、道の端の頂点は道路と同じ高さ', () => {
    const course: CourseDef = { curves: [{ from: 20, to: 80, turn: 30 }], slopes: [] };
    const path = new CoursePath(course, 0, 100, 1);
    const half = 3.5;
    // 起伏（REQ-SNOW-09）は別のテストで確かめる
    const flat = { ...t, roadRelief: 0, roadReliefTilt: 0, fieldRelief: 0 };
    const g = buildBankedGround(path, 0, 100, 2, half, 80, flat);
    const track = g.getAttribute('track');
    const pos = g.getAttribute('position');
    const cols = bankOffsets(flat, half, 80).length * 2;
    expect(track.count).toBe(51 * cols);
    let maxY = 0;
    for (let i = 0; i < track.count; i++) {
      const lateral = Math.abs(track.getX(i));
      expect(lateral).toBeGreaterThanOrEqual(half - 1e-6);
      if (Math.abs(lateral - half) < 1e-6) expect(pos.getY(i)).toBeCloseTo(0, 6);
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(maxY).toBeGreaterThan(t.fieldHeight);
    expect(maxY).toBeLessThanOrEqual(t.bankHeight * (1 + t.bankJitter) + 1e-6);
    // 道幅の内側をまたぐ三角形がない
    const index = g.getIndex();
    if (!index) throw new Error('no index');
    for (let i = 0; i < index.count; i += 3) {
      const xs = [0, 1, 2].map((k) => track.getX(index.getX(i + k)));
      expect(Math.min(...xs) * Math.max(...xs)).toBeGreaterThan(0);
    }
  });
});
