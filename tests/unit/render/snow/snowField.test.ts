import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { SnowField } from '../../../../src/render/snow/snowField.ts';

const t = { ...tuning.snow, slump: 0 };
const HALF = 3.5;
const DT = 1 / 60;

/** ソリを s0 から s1 まで、横位置 x で走らせる */
function run(f: SnowField, s0: number, s1: number, x: number, grounded = true): number {
  let s = s0;
  while (s < s1) {
    f.update(DT, s, x, grounded);
    s += 0.3;
  }
  return s;
}

describe('動的なハイトマップ', () => {
  it('[REQ-SNOW-03] 通った所の滑走部が溝になり、ソリの底も浅く凹む', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 6, 0);
    const s = 3; // 押す位置（stampOffset）より後ろ
    // マスの中心は滑走部の真ん中から少しずれるので、深さの 85% 以上
    expect(f.heightAt(t.runnerOffset, s)).toBeLessThan(-t.grooveDepth * 0.85);
    expect(f.heightAt(-t.runnerOffset, s)).toBeLessThan(-t.grooveDepth * 0.85);
    expect(f.heightAt(0, s)).toBeLessThanOrEqual(-t.hullDepth * 0.9);
    // 遠くの手つかずの雪は 0
    expect(f.heightAt(-3, s)).toBe(0);
    // まだ通っていない前方は 0
    expect(f.heightAt(t.runnerOffset, 5.9)).toBe(0);
  });

  it('[REQ-SNOW-03] 押しのけた雪は溝の両側に積もり、体積は押し固めた分 × pushRatio だけ減る', () => {
    const f = new SnowField(HALF, t);
    f.update(DT, 1, 0, true);
    const pressed = -f.total(); // 1行分
    expect(pressed).toBeGreaterThan(0);
    const g = new SnowField(HALF, { ...t, pushRatio: 0 });
    g.update(DT, 1, 0, true);
    const removed = -g.total();
    expect(pressed).toBeCloseTo(removed * (1 - t.pushRatio), 5);
    // 縁の盛り上がり（外側）
    const s = 1 + t.stampOffset;
    const ridge = t.runnerOffset + 1.7 * t.grooveWidth;
    expect(f.heightAt(ridge, s)).toBeGreaterThan(0);
    expect(f.heightAt(-ridge, s)).toBeGreaterThan(0);
  });

  it('[REQ-SNOW-03] 同じ所を2度通っても、さらには凹まない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 6, 0);
    const once = f.heightAt(t.runnerOffset, 3);
    f.clear();
    run(f, 0, 6, 0);
    expect(f.heightAt(t.runnerOffset, 3)).toBeCloseTo(once, 6);
  });

  it('[REQ-SNOW-03] 崩れで縁がなだらかになり、体積は変わらない', () => {
    const f = new SnowField(HALF, { ...t, slump: 4 });
    f.update(DT, 1, 0, true);
    const before = f.total();
    const s = 1 + t.stampOffset;
    const ridge = t.runnerOffset + 1.7 * t.grooveWidth;
    let peak = 0;
    for (let x = ridge - 0.2; x <= ridge + 0.2; x += 0.02) peak = Math.max(peak, f.heightAt(x, s));
    for (let i = 0; i < 60; i++) f.update(DT, 1, 0, false);
    let after = 0;
    for (let x = ridge - 0.2; x <= ridge + 0.2; x += 0.02)
      after = Math.max(after, f.heightAt(x, s));
    expect(after).toBeLessThan(peak);
    expect(f.total()).toBeCloseTo(before, 6);
  });

  it('[REQ-SNOW-03] 空中では跡を残さず、着地でソリの大きさの凹みを付ける', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 2, 0);
    const s = run(f, 2, 6, 0, false);
    expect(f.heightAt(t.runnerOffset, 4)).toBe(0);
    f.update(DT, s, 0.5, true);
    const at = s + t.stampOffset;
    expect(f.heightAt(0.5, at)).toBeLessThan(-t.landDepth * 0.8);
    expect(f.heightAt(0.5, at + 0.8)).toBeLessThan(0);
  });

  it('[REQ-SNOW-03] 進むと古い行は描かず、前の行は 0 から始まる。距離が戻ったら全部消える', () => {
    const f = new SnowField(HALF, t);
    const ring = f.rows * f.cellS;
    run(f, 0, 4, 0);
    expect(f.heightAt(t.runnerOffset, 2)).toBeLessThan(0);
    // 輪を1周以上進む（その間は空中）
    run(f, 4, 4 + ring + 2, 0, false);
    expect(f.heightAt(t.runnerOffset, 2)).toBe(0);
    expect(f.heightAt(t.runnerOffset, 2 + ring)).toBe(0);
    const win = f.window();
    expect(win).not.toBeNull();
    expect(win!.to - win!.from).toBeLessThan(ring);
    // 新しいプレイ（距離が戻る）
    run(f, 0, 3, 0);
    f.update(DT, 0, 0, true);
    expect(f.heightAt(t.runnerOffset, 2)).toBe(0);
  });
});
