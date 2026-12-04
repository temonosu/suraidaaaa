import { Euler, type BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { FollowCamera } from '../../../../src/render/camera/FollowCamera.ts';
import {
  CourseGround,
  edgeGroundShift,
  roadEdgeRelief,
} from '../../../../src/render/game/CourseGround.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { RoadReliefSampler } from '../../../../src/render/snow/relief.ts';
import {
  bankAt,
  CoursePath,
  headingAt,
  turnRateAt,
  type CourseDef,
} from '../../../../src/sim/stage/course.ts';

/** 100〜300m で右へ 35 度曲がる */
const RIGHT: CourseDef = { curves: [{ from: 100, to: 300, turn: 35 }], slopes: [] };
const t = tuning.course;
const half = tuning.sled.roadHalfWidth;

describe('カーブのバンク', () => {
  it('[REQ-COURSE-10] 曲がる速さは向きの傾きで、バンクは曲がる速さに比例し、内側が下がる', () => {
    for (const s of [101, 150, 200, 299]) {
      const h = 0.01;
      const numeric = (headingAt(RIGHT, s + h) - headingAt(RIGHT, s - h)) / (2 * h);
      expect(turnRateAt(RIGHT, s)).toBeCloseTo(numeric, 8);
    }
    // 右カーブでは右（x > 0）が低い：横の傾きは負
    expect(bankAt(RIGHT, 200, t)).toBeLessThan(0);
    const left: CourseDef = { curves: [{ from: 100, to: 300, turn: -35 }], slopes: [] };
    expect(bankAt(left, 200, t)).toBeCloseTo(-bankAt(RIGHT, 200, t));
    // まっすぐな所と、カーブの入口・出口では 0。なめらかに変わる
    expect(Math.abs(bankAt(RIGHT, 50, t))).toBe(0);
    expect(Math.abs(bankAt(RIGHT, 100.5, t))).toBeLessThan(0.002);
    expect(Math.abs(bankAt(RIGHT, 299.5, t))).toBeLessThan(0.002);
    let prev = 0;
    for (let s = 100; s <= 300; s += 1) {
      const b = bankAt(RIGHT, s, t);
      expect(Math.abs(b - prev)).toBeLessThan(0.01);
      prev = b;
    }
    // 上限を超えない
    const sharp: CourseDef = { curves: [{ from: 0, to: 120, turn: 60 }], slopes: [] };
    for (let s = 0; s <= 120; s += 5) {
      expect(Math.abs(bankAt(sharp, s, t))).toBeLessThanOrEqual(Math.tan(t.maxBank) + 1e-12);
    }
  });

  it('[REQ-COURSE-10] 道路のメッシュと近くの路面・ソリ・配置物の起伏は、バンクで内側が下がる', () => {
    const path = new CoursePath(RIGHT, -100, 500, 1);
    const roll = (s: number) => bankAt(RIGHT, s, t);
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const flat = { ...tuning.snow, roadRelief: 0, roadReliefTilt: 0 };
    const ground = new CourseGround(factory, path, {
      roadHalfWidth: half,
      groundHalfWidth: 80,
      step: 2,
      bank: flat,
      roll,
    });
    const road = ground.objects[1] as unknown as { geometry: BufferGeometry };
    const pos = road.geometry.getAttribute('position');
    const track = road.geometry.getAttribute('track');
    let checked = 0;
    for (let v = 0; v < pos.count; v += 2) {
      if (Math.abs(track.getY(v) - 200) > 0.5) continue;
      // v は左の端、v + 1 は右の端
      const dy = pos.getY(v + 1) - pos.getY(v);
      expect(dy).toBeCloseTo(roll(200) * half * 2, 4);
      expect(dy).toBeLessThan(-0.5);
      checked++;
    }
    expect(checked).toBe(1);
    // 近くの路面・ソリ・配置物が使う起伏も同じ傾き
    const sampler = new RoadReliefSampler(flat, path.from, 2, roll);
    expect(sampler.tilt(200)).toBeCloseTo(roll(200), 6);
    expect(sampler.at(200, half) - sampler.at(200, -half)).toBeCloseTo(dy200(roll), 4);
  });

  it('[REQ-COURSE-10] 道の端の背景は、道の外の地面の高さに合わせ、離れた所は動かさない', () => {
    const roll = (s: number) => bankAt(RIGHT, s, t);
    const flat = { ...tuning.snow, roadRelief: 0, roadReliefTilt: 0 };
    // 右の道の端（内側）は下がり、左（外側）は上がる
    expect(edgeGroundShift(200, half + 0.25, half, flat, roll)).toBeLessThan(-0.3);
    expect(edgeGroundShift(200, -(half + 0.25), half, flat, roll)).toBeGreaterThan(0.3);
    expect(edgeGroundShift(200, half + 0.25, half, flat, roll)).toBeCloseTo(
      roadEdgeRelief(200, 1, 0.25, half, flat, roll),
    );
    expect(edgeGroundShift(200, half + flat.bankWidth + 1, half, flat, roll)).toBe(0);
    expect(edgeGroundShift(200, 1, half, flat, roll)).toBe(0);
  });

  it('[REQ-COURSE-10] カメラはバンクの向きに傾く', () => {
    const angle = (bank: number) => {
      const cam = new FollowCamera(tuning);
      cam.setPath(new CoursePath({ curves: [], slopes: [] }, -100, 500, 1));
      const target = { x: 0, y: 0, z: -100, vx: 0, speed: 40, bank };
      cam.reset(target);
      cam.update(target, 1 / 60);
      return new Euler().setFromQuaternion(cam.camera.quaternion, 'YXZ').z;
    };
    expect(angle(0.1) - angle(0)).toBeCloseTo(0.1, 3);
  });
});

function dy200(roll: (s: number) => number): number {
  return roll(200) * half * 2;
}
