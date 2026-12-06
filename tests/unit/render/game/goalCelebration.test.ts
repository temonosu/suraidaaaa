import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { goalCameraPose } from '../../../../src/render/camera/goalCamera.ts';
import { GoalFx } from '../../../../src/render/fx/GoalFx.ts';
import {
  composePose,
  createPoseState,
  createRiderMotion,
  goalMoodFor,
  poseTargets,
  stepRiderMotion,
} from '../../../../src/render/game/riderPose.ts';

describe('ゴール演出（専用カメラ・順位モーション・背景演出）', () => {
  it('[REQ-FLOW-04] ゴール専用カメラは後方から斜め前へ回り込み、順位に応じた画角になる', () => {
    const start = goalCameraPose(0, 1, 4, 60, tuning.goal);
    expect(start.eye[0]).toBeLessThan(0); // 最初は後方
    expect(start.fov).toBeCloseTo(60, 5);

    const win = goalCameraPose(1.5, 1, 4, 60, tuning.goal);
    const good = goalCameraPose(1.5, 2, 4, 60, tuning.goal);
    const defeat = goalCameraPose(1.5, 4, 4, 60, tuning.goal);

    // すべてソリの前方斜めへ回り込んでいる
    expect(win.eye[0]).toBeGreaterThan(2);
    expect(win.eye[1]).toBeGreaterThan(1);
    expect(good.eye[0]).toBeGreaterThan(2);
    expect(defeat.eye[0]).toBeGreaterThan(2);

    // 1位はローアングル＆ズームイン、最下位は高めの引きアングル
    expect(win.eye[2]).toBeLessThan(good.eye[2]);
    expect(good.eye[2]).toBeLessThan(defeat.eye[2]);
    expect(win.fov).toBeLessThan(defeat.fov);
  });

  it('[REQ-FLOW-04] 最終順位に応じて乗り手モーションが優勝・健闘・うなだれへ切り替わる', () => {
    expect(goalMoodFor(1, 4)).toBe('win');
    expect(goalMoodFor(2, 4)).toBe('good');
    expect(goalMoodFor(3, 4)).toBe('good');
    expect(goalMoodFor(4, 4)).toBe('defeat');

    const w = { lean: 0, sharp: 0, tuck: 0, air: 0, cheer: 0, good: 0, defeat: 0, dodge: 0 };
    const base = {
      vx: 0,
      maxVx: 7.5,
      sharp: 0 as const,
      boosting: false,
      airborne: false,
      finished: true,
      speedRatio: 0.5,
    };

    poseTargets({ ...base, finishPlace: 1, totalRacers: 4 }, w);
    expect(w.cheer).toBe(1);
    expect(w.good).toBe(0);
    expect(w.defeat).toBe(0);

    poseTargets({ ...base, finishPlace: 2, totalRacers: 4 }, w);
    expect(w.cheer).toBe(0);
    expect(w.good).toBe(1);
    expect(w.defeat).toBe(0);

    poseTargets({ ...base, finishPlace: 4, totalRacers: 4 }, w);
    expect(w.cheer).toBe(0);
    expect(w.good).toBe(0);
    expect(w.defeat).toBe(1);

    // 最下位で数フレーム進めると前かがみ・うなだれ姿勢になる
    const motion = createRiderMotion();
    const pose = createPoseState();
    for (let i = 0; i < 60; i++) {
      stepRiderMotion(motion, { ...base, finishPlace: 4, totalRacers: 4 }, 1 / 60, tuning.rider);
    }
    composePose(motion, tuning.rider, 0.3, pose);
    expect(pose.bend).toBeGreaterThan(0.35);
    expect(pose.headPitch).toBeGreaterThan(0.35);
  });

  it('[REQ-FLOW-04] ゴール背景演出の紙吹雪は順位に応じた量が発生し、時間経過と clear で消える', () => {
    const fxWin = new GoalFx(tuning.goal);
    const fxDefeat = new GoalFx(tuning.goal);
    const origin = { x: 0, y: 0, z: -100 };

    fxWin.trigger('win', origin, 0);
    fxDefeat.trigger('defeat', origin, 0);
    expect(fxWin.object.visible).toBe(true);
    expect(fxWin.activeCount()).toBeGreaterThan(100);
    expect(fxWin.activeCount()).toBeGreaterThan(fxDefeat.activeCount() * 3);

    fxWin.update(0.1, origin, 0);
    expect(fxWin.activeCount()).toBeGreaterThan(0);

    fxWin.clear();
    expect(fxWin.activeCount()).toBe(0);
    expect(fxWin.object.visible).toBe(false);
  });
});
