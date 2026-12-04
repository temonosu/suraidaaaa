import { vi, describe, expect, it } from 'vitest';
import type { AssetId } from '../../../../src/config/assets.ts';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  buildBankedGround,
  buildSideStreets,
  CourseGround,
} from '../../../../src/render/game/CourseGround.ts';
import {
  buildSideLayout,
  isTurned,
  placementHalfX,
  ROAD_MARKINGS,
  SCENERY_FOOTPRINT,
  type Placement,
} from '../../../../src/render/game/sceneryLayout.ts';
import {
  HOUSE_VARIANTS,
  houseVariant,
  streetCut,
  streetRange,
  tileKind,
  tileKindKey,
  type SideKind,
} from '../../../../src/render/game/town.ts';
import { Scenery, splitLongPlacements, visibleTiles } from '../../../../src/render/game/Scenery.ts';
import type { InstancedMesh } from 'three';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { CoursePath, FLAT_COURSE } from '../../../../src/sim/stage/course.ts';

const town = tuning.scenery;
const half = tuning.sled.roadHalfWidth;
const street = { width: town.streetWidth, length: town.streetLength };
const TILES = Array.from({ length: 300 }, (_, n) => n);
const FLAT = new CoursePath(FLAT_COURSE, -100, 2000, 1);

const sideOf = (n: number, side: -1 | 1): SideKind => {
  const k = tileKind(n, town);
  return side < 0 ? k.left : k.right;
};
const layoutOf = (n: number, side: -1 | 1): Placement[] =>
  buildSideLayout(town.tileLength, half * 2, side, sideOf(n, side), street);

/** 上から見た四角（タイルの手前の端からの距離 s と、横位置 x） */
function boxOf(p: Placement, shift = 0) {
  const [w, d] = SCENERY_FOOTPRINT[p.id] ?? [0, 0];
  const [hx, hz] = isTurned(p) ? [d, w] : [w, d];
  const s = -p.z + shift;
  return { x0: p.x - hx, x1: p.x + hx, s0: s - hz, s1: s + hz, id: p.id };
}

/** 重なってはいけない、建物や車などの大きな背景 */
const SOLID = new Set<AssetId>([
  'env.house',
  'env.apartment',
  'env.convenience-store',
  'env.shop-retro',
  'env.tree',
  'obs.car',
  'obs.kei-truck',
  'obs.vending-machine',
]);

describe('交差点と横道、区画の変化', () => {
  it('[REQ-STAGE-09][REQ-STAGE-10] タイルの種類は番号だけで決まり、十字路・T字路・横道なしと、すべての区画が出る', () => {
    expect(TILES.map((n) => tileKindKey(tileKind(n, town)))).toEqual(
      TILES.map((n) => tileKindKey(tileKind(n, town))),
    );
    const kinds = TILES.map((n) => tileKind(n, town));
    const streets = kinds.map((k) => Number(k.left.street) + Number(k.right.street));
    expect(streets).toContain(0);
    expect(streets).toContain(1);
    expect(streets).toContain(2);
    const lots = new Set(kinds.flatMap((k) => [k.left.lot, k.right.lot]));
    expect([...lots].sort()).toEqual(['houses', 'park', 'parking', 'shops']);
    // アパートと自販機の位置も場所によって変わる
    expect(new Set(kinds.map((k) => k.left.apartment)).size).toBeGreaterThan(2);
    expect(new Set(kinds.map((k) => k.right.vending)).size).toBeGreaterThan(2);
    // 毎回ちがう並びにならない（隣どうしが全部同じではない）
    expect(new Set(kinds.map(tileKindKey)).size).toBeGreaterThan(20);
  });

  it('[REQ-STAGE-09][REQ-STAGE-10][REQ-STAGE-11] どの種類でも、背景は道幅の外側にある（路面標示を除く）', () => {
    for (const n of TILES) {
      for (const side of [-1, 1] as const) {
        for (const p of layoutOf(n, side)) {
          expect(Math.sign(p.x), p.id).toBe(side);
          if (ROAD_MARKINGS.has(p.id)) continue;
          expect(SCENERY_FOOTPRINT[p.id], p.id).toBeDefined();
          expect(Math.abs(p.x) - placementHalfX(p), `${n} ${p.id}`).toBeGreaterThanOrEqual(half);
          expect(-p.z, p.id).toBeGreaterThanOrEqual(-1e-9);
        }
      }
    }
  });

  it('[REQ-STAGE-09] 横道のある側にだけ、カーブミラー・止まれ・横道沿いの家並みと塀がある', () => {
    for (const n of TILES.slice(0, 60)) {
      for (const side of [-1, 1] as const) {
        const ps = layoutOf(n, side);
        const has = (id: AssetId) => ps.some((p) => p.id === id);
        // 横道の家並みは横道を向く（回していない、または 180 度）。走る道沿いの家は道路を向く（90 度）
        const streetHouses = ps.filter((p) => p.id === 'env.house' && !isTurned(p)).length;
        const turnedWalls = ps.filter((p) => p.id === 'env.block-wall' && isTurned(p)).length;
        if (sideOf(n, side).street) {
          expect(has('env.curve-mirror')).toBe(true);
          expect(has('env.road-mark-stop')).toBe(true);
          expect(streetHouses).toBeGreaterThanOrEqual(6);
          expect(turnedWalls).toBe(2);
          // 止まれは横道の中に置く
          const stop = ps.find((p) => p.id === 'env.road-mark-stop');
          const r = streetRange(0, town);
          expect(-(stop?.z ?? 0)).toBeGreaterThan(r.from);
          expect(-(stop?.z ?? 0)).toBeLessThan(r.to);
        } else {
          expect(has('env.curve-mirror')).toBe(false);
          expect(has('env.road-mark-stop')).toBe(false);
          expect(streetHouses).toBe(0);
          expect(turnedWalls).toBe(0);
        }
      }
    }
  });

  it('[REQ-STAGE-10][REQ-STAGE-11] 駐車場には車、公園には木、家並みには家、商店にはコンビニと店がある', () => {
    const seen = new Set<string>();
    for (const n of TILES) {
      for (const side of [-1, 1] as const) {
        const k = sideOf(n, side);
        const ids = new Set(layoutOf(n, side).map((p) => p.id));
        if (k.lot === 'parking') expect(ids.has('obs.car') && ids.has('obs.kei-truck')).toBe(true);
        if (k.lot === 'park') expect(ids.has('env.tree')).toBe(true);
        if (k.lot !== 'park') expect(ids.has('env.tree')).toBe(false);
        if (k.lot === 'houses') expect(ids.has('env.house')).toBe(true);
        if (k.lot === 'shops') {
          expect(ids.has('env.convenience-store') && ids.has('env.shop-retro')).toBe(true);
        } else {
          expect(ids.has('env.convenience-store') || ids.has('env.shop-retro')).toBe(false);
        }
        if (k.apartment >= 0 && k.lot === 'houses') seen.add('apartment');
        seen.add(k.lot);
      }
    }
    expect([...seen].sort()).toEqual(['apartment', 'houses', 'park', 'parking', 'shops']);
  });

  it('[REQ-STAGE-09][REQ-STAGE-10][REQ-STAGE-11] 家・店・木・車は、前のタイルの横道の家並みとも重ならない', () => {
    const overlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
      Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 &&
      Math.min(a.s1, b.s1) - Math.max(a.s0, b.s0) > 0.01;
    for (const n of TILES.slice(1, 150)) {
      for (const side of [-1, 1] as const) {
        const boxes = [
          ...layoutOf(n, side).map((p) => boxOf(p)),
          // 前のタイル（このタイルの手前）の配置
          ...layoutOf(n - 1, side).map((p) => boxOf(p, -town.tileLength)),
        ].filter((b) => SOLID.has(b.id) && b.s1 > 0);
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            if (!a || !b) continue;
            expect(overlap(a, b), `${n} ${side} ${a.id}@${a.s0} ${b.id}@${b.s0}`).toBe(false);
          }
        }
      }
    }
  });

  it('[REQ-STAGE-09][REQ-SNOW-05] streetCut は横道の中で 1、横道から離れた所と横道のない側で 0', () => {
    let checked = 0;
    for (const n of TILES.slice(0, 80)) {
      const r = streetRange(n, town);
      const mid = (r.from + r.to) / 2;
      for (const side of [-1, 1] as const) {
        const expected = sideOf(n, side).street ? 1 : 0;
        // 隣のタイルの横道の切れ目は、このタイルの横道の中には届かない
        expect(streetCut(mid, side, town)).toBeCloseTo(expected);
        expect(streetCut(r.from, side, town)).toBeCloseTo(expected);
        expect(streetCut(r.to, side, town)).toBeCloseTo(expected);
        // タイルの真ん中は、どの横道からも離れている
        expect(streetCut(n * town.tileLength + town.tileLength / 2, side, town)).toBe(0);
        checked++;
      }
    }
    expect(checked).toBe(160);
  });

  it('[REQ-STAGE-09][REQ-SNOW-05] 横道の所では、土手と道の外の雪が道路の高さに下がる', () => {
    const snow = tuning.snow;
    const g = buildBankedGround(FLAT, 0, 40, 2, half, 80, snow, (_s, side) => (side < 0 ? 1 : 0));
    const pos = g.getAttribute('position');
    const track = g.getAttribute('track');
    let left = 0;
    let right = 0;
    for (let v = 0; v < pos.count; v++) {
      const lateral = track.getX(v);
      if (Math.abs(lateral) < half + snow.bankWidth) continue;
      if (lateral < 0) {
        expect(Math.abs(pos.getY(v))).toBeLessThan(1e-6);
        left++;
      } else {
        expect(pos.getY(v)).toBeGreaterThan(snow.fieldHeight * 0.9);
        right++;
      }
    }
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);
  });

  it('[REQ-STAGE-09] 横道の路面は、横道ごとに走る道の端から外へ延びる上向きの帯', () => {
    const from = 0;
    const to = 600;
    const g = buildSideStreets(FLAT, from, to, half, town.streetLength, town, tuning.snow);
    let sides = 0;
    for (let n = 0; n * town.tileLength <= to; n++) {
      const r = streetRange(n, town);
      if (r.from < from || r.to > to) continue;
      const k = tileKind(n, town);
      sides += Number(k.left.street) + Number(k.right.street);
    }
    expect(sides).toBeGreaterThan(3);
    const cols = Math.ceil(town.streetLength / 2);
    const pos = g.getAttribute('position');
    expect(pos.count).toBe(sides * (cols + 1) * 2);
    const normal = g.getAttribute('normal');
    for (let v = 0; v < normal.count; v++) expect(normal.getY(v)).toBeGreaterThan(0.9);
    const track = g.getAttribute('track');
    for (let v = 0; v < track.count; v++) {
      const lateral = Math.abs(track.getX(v));
      expect(lateral).toBeGreaterThanOrEqual(half - 1e-6);
      expect(lateral).toBeLessThanOrEqual(half + town.streetLength + 1e-6);
    }
    // CourseGround に town を渡すと、横道の路面のメッシュが増える
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const ground = new CourseGround(factory, FLAT, {
      roadHalfWidth: half,
      groundHalfWidth: 80,
      step: 2,
      bank: tuning.snow,
      town,
    });
    expect(ground.objects).toHaveLength(3);
  });

  it('[REQ-STAGE-11] 一軒家の種類は場所で決まり、すべての種類が出て、同じ種類が続かない', () => {
    const seen = new Set<number>();
    for (const n of TILES) {
      for (const side of [-1, 1] as const) {
        let prev = -1;
        for (let i = 0; i < 12; i++) {
          const v = houseVariant(n, side, i, prev);
          expect(v).toBe(houseVariant(n, side, i, prev));
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(HOUSE_VARIANTS.length);
          expect(v).not.toBe(prev);
          seen.add(v);
          prev = v;
        }
      }
    }
    expect(seen.size).toBe(HOUSE_VARIANTS.length);
  });

  it('[REQ-STAGE-11] 家・店・アパート・自販機の正面（−Z）は、走る道か横道を向く', () => {
    const FRONT = new Set<AssetId>([
      'env.house',
      'env.apartment',
      'env.convenience-store',
      'env.shop-retro',
      'obs.vending-machine',
    ]);
    for (const n of TILES.slice(0, 80)) {
      for (const side of [-1, 1] as const) {
        for (const p of layoutOf(n, side)) {
          if (!FRONT.has(p.id)) continue;
          const r = p.rotationY ?? 0;
          // 正面の向き（タイルの座標）：(−sin r, −cos r)
          const fx = -Math.sin(r);
          const fz = -Math.cos(r);
          if (isTurned(p)) {
            // 走る道沿い：道路（x = 0）の方を向く
            expect(fx * side, `${n} ${p.id}`).toBeLessThan(-0.99);
          } else {
            // 横道沿い：横道（z = −横道の中ほど）の方を向く
            const r0 = streetRange(0, town);
            const toStreet = -(r0.from + r0.to) / 2 - p.z;
            expect(fz * toStreet, `${n} ${p.id}`).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('[REQ-STAGE-11] 背景は使う数のインスタンスだけを描き、一軒家は種類ごとに分かれる', () => {
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const scenery = new Scenery(factory, tuning);
    const { tileLength, behind, fogFar } = tuning.scenery;
    const count = Math.ceil((fogFar + behind) / tileLength) + 1;
    const { first } = visibleTiles(0, tileLength, behind, count);
    const expected = new Map<string, number>();
    let houses = 0;
    for (let n = first; n < first + count; n++) {
      for (const side of [-1, 1] as const) {
        for (const p of splitLongPlacements(layoutOf(n, side), tuning.course.scenerySplit, (id) =>
          factory.moduleLength(id),
        )) {
          if (p.id === 'env.house') houses++;
          else expected.set(p.id, (expected.get(p.id) ?? 0) + 1);
        }
      }
    }
    const drawn = new Map<string, number>();
    for (const o of scenery.objects) {
      const mesh = o.children[0] as InstancedMesh;
      drawn.set(o.name.replace('[instanced]', ''), mesh.count);
    }
    for (const [id, n] of expected) expect(drawn.get(id), id).toBe(n);
    const variants = HOUSE_VARIANTS.map((id) => drawn.get(id) ?? 0);
    expect(variants.reduce((a, b) => a + b, 0)).toBe(houses);
    expect(variants.filter((n) => n > 0).length).toBeGreaterThan(2);
  });
});
