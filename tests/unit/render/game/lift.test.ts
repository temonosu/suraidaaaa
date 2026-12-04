import type { BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  buildBankedGround,
  buildLiftStructures,
  CourseGround,
  crossingAt,
  edgeGroundShift,
} from '../../../../src/render/game/CourseGround.ts';
import { blockStreetsIn, streetRange, tileKind } from '../../../../src/render/game/town.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import {
  CourseDefError,
  CoursePath,
  curvatureAt,
  gradeAt,
  heightAt,
  liftAt,
  parseCourse,
  type CourseDef,
} from '../../../../src/sim/stage/course.ts';
import { parseStageDef } from '../../../../src/sim/stage/stageDef.ts';

const L = tuning.course;
const half = tuning.sled.roadHalfWidth;
const snow = tuning.snow;
/** 200〜400m が高さ 6m の陸橋、600〜800m が深さ 6m の立体交差 */
const LIFTED: CourseDef = {
  curves: [],
  slopes: [],
  lifts: [
    { from: 200, to: 400, height: 6, approach: 70 },
    { from: 600, to: 800, height: -6, approach: 70 },
  ],
};

describe('陸橋と立体交差（コース）', () => {
  it('[REQ-COURSE-11] lifts を読み、不正な指定はエラー', () => {
    const ok = parseCourse({ lifts: [{ from: 100, to: 300, height: 5, approach: 60 }] }, 1000, L);
    expect(ok.lifts).toEqual([{ from: 100, to: 300, height: 5, approach: 60 }]);
    expect(parseCourse({ lifts: [] }, 1000, L).lifts).toBeUndefined();
    const bad = [
      [{ from: 900, to: 1100, height: 5, approach: 60 }], // 範囲外
      [{ from: 100, to: 200, height: 5, approach: 60 }], // approach が長すぎる
      [{ from: 100, to: 300, height: 0, approach: 60 }], // 高さ 0
      [{ from: 100, to: 300, height: 9, approach: 40 }], // 前後の坂が急すぎる
      [
        { from: 100, to: 300, height: 5, approach: 60 },
        { from: 250, to: 450, height: 5, approach: 60 },
      ], // 重なり
      [{ from: 100, to: 300, height: '5', approach: 60 }],
    ];
    for (const lifts of bad) {
      expect(() => parseCourse({ lifts }, 1000, L)).toThrow(CourseDefError);
    }
  });

  it('[REQ-COURSE-11] 区間の中ほどで持ち上げ・掘り下げ、前後は坂でなめらかにつなぐ', () => {
    expect(liftAt(LIFTED, 150)).toBe(0);
    expect(liftAt(LIFTED, 300)).toBeCloseTo(6, 9);
    expect(liftAt(LIFTED, 700)).toBeCloseTo(-6, 9);
    expect(liftAt(LIFTED, 900)).toBe(0);
    expect(heightAt(LIFTED, 300)).toBeCloseTo(6, 9);
    const h = 0.01;
    for (const s of [200.5, 230, 269.9, 270.1, 340, 380, 630, 760]) {
      // 勾配と曲がり具合は、高さの数値微分と一致する（坂として速さに効く。REQ-COURSE-03）
      const g = (heightAt(LIFTED, s + h) - heightAt(LIFTED, s - h)) / (2 * h);
      expect(gradeAt(LIFTED, s)).toBeCloseTo(g, 5);
      const k = (gradeAt(LIFTED, s + h) - gradeAt(LIFTED, s - h)) / (2 * h);
      expect(curvatureAt(LIFTED, s)).toBeCloseTo(k, 4);
    }
    // 前後の坂は最大勾配を超えない
    for (let s = 190; s < 820; s += 0.5) {
      expect(Math.abs(gradeAt(LIFTED, s))).toBeLessThanOrEqual(L.maxGrade + 1e-9);
    }
  });

  it('[REQ-COURSE-11] ステージ1に陸橋と立体交差が1つ以上ある', () => {
    const lifts = parseStageDef(stage1Raw).course.lifts ?? [];
    expect(lifts.some((k) => k.height > 0)).toBe(true);
    expect(lifts.some((k) => k.height < 0)).toBe(true);
  });
});

describe('陸橋と立体交差（描画）', () => {
  const path = new CoursePath(LIFTED, -50, 1000, 2);
  const lift = (s: number) => liftAt(LIFTED, s);

  /** 地面の、距離 s・横位置 x の頂点の、走る道からの高さ */
  function groundAt(g: BufferGeometry, s: number, x: number): number {
    const pos = g.getAttribute('position');
    const track = g.getAttribute('track');
    const road = path.toWorld(s, 0, 0, { x: 0, y: 0, z: 0 }).y;
    for (let v = 0; v < pos.count; v++) {
      if (Math.abs(track.getY(v) - s) < 1e-6 && Math.abs(track.getX(v) - x) < 1e-6) {
        return pos.getY(v) - road;
      }
    }
    throw new Error(`頂点がありません: ${s}, ${x}`);
  }

  it('[REQ-COURSE-11] 土手より外の地面と家並みは、周りの地面の高さ（道 − 持ち上げ）', () => {
    const g = buildBankedGround(path, 280, 320, 2, half, 80, snow, undefined, undefined, lift);
    const far = 80; // 地面のいちばん外の列（groundHalfWidth）
    for (const x of [-far, far]) {
      expect(groundAt(g, 300, x)).toBeLessThan(-6 + 0.6);
      expect(groundAt(g, 300, x)).toBeGreaterThan(-6 - 0.6);
    }
    // 土手（道の端から bankWidth まで）は走る道の高さ
    expect(Math.abs(groundAt(g, 300, half + snow.bankWidth))).toBeLessThan(0.6);
    // 背景：道の外は −lift、土手の上はそのまま
    expect(edgeGroundShift(300, far, half, snow, undefined, lift)).toBeCloseTo(-6, 9);
    expect(edgeGroundShift(700, -far, half, snow, undefined, lift)).toBeCloseTo(6, 9);
    expect(Math.abs(edgeGroundShift(300, half + 0.5, half, snow, undefined, lift))).toBeLessThan(1);
    // 持ち上げのない所は変わらない
    expect(Math.abs(edgeGroundShift(100, far, half, snow, undefined, lift))).toBe(0);
  });

  it('[REQ-COURSE-11] 擁壁と欄干は高い方より上まで立ち、陸橋にだけくぐる道の入口を描く', () => {
    const { concrete, portal } = buildLiftStructures(path, LIFTED, half, snow.bankWidth);
    const top = (g: BufferGeometry, from: number, to: number): number => {
      const pos = g.getAttribute('position');
      let y = -Infinity;
      for (let v = 0; v < pos.count; v++) {
        const z = -pos.getZ(v); // 直線のコースでは z = −s
        if (z >= from && z <= to) y = Math.max(y, pos.getY(v));
      }
      return y;
    };
    // 陸橋：走る道より上まで。立体交差：周りの地面（道 + 6）より上まで（高さはワールド座標）
    expect(top(concrete, 280, 320)).toBeGreaterThan(heightAt(LIFTED, 300) + 0.5);
    expect(top(concrete, 680, 720)).toBeGreaterThan(heightAt(LIFTED, 700) + 6 + 0.5);
    // 入口は陸橋の横切る道の所だけ
    expect(portal.getAttribute('position').count).toBeGreaterThan(0);
    expect(top(portal, 600, 800)).toBe(-Infinity);
    expect(
      top(portal, crossingAt(LIFTED.lifts![0]!) - 5, crossingAt(LIFTED.lifts![0]!) + 5),
    ).toBeGreaterThan(-Infinity);
    // 立体交差の上を横切る橋は、周りの地面の高さ（道 + 6）にある
    expect(top(concrete, 695, 705)).toBeGreaterThan(heightAt(LIFTED, 700) + 6);
  });

  it('[REQ-COURSE-11] 陸橋・立体交差の区間のタイルには横道を作らない', () => {
    const town = tuning.scenery;
    const blocked = blockStreetsIn(LIFTED.lifts!, town);
    let tiles = 0;
    for (let n = 0; n * town.tileLength < 1000; n++) {
      const r = streetRange(n, town);
      const inside = (LIFTED.lifts ?? []).some((k) => r.to > k.from && r.from < k.to);
      if (!inside) continue;
      tiles++;
      expect(blocked(n)).toBe(true);
      const k = tileKind(n, town, blocked);
      expect(k.left.street || k.right.street).toBe(false);
    }
    expect(tiles).toBeGreaterThan(0);
  });

  it('[REQ-COURSE-11] CourseGround が構造物と横切る道を加える', () => {
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const opts = { roadHalfWidth: half, groundHalfWidth: 80, step: 2, bank: snow };
    const plain = new CourseGround(
      factory,
      new CoursePath({ curves: [], slopes: [] }, -50, 1000, 2),
      opts,
    );
    const lifted = new CourseGround(factory, path, opts);
    // 横切る道の路面と、擁壁など・入口の3つ
    expect(lifted.objects.length).toBe(plain.objects.length + 3);
    plain.dispose();
    lifted.dispose();
  });
});
