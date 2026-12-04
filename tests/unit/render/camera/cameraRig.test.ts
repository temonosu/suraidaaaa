import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  addTrauma,
  cameraPose,
  createCameraRig,
  kickFov,
  shakeOffset,
  stepCameraRig,
  type CameraTarget,
} from '../../../../src/render/camera/cameraRig.ts';

const T = tuning.camera;
const target = (o: Partial<CameraTarget> = {}): CameraTarget => ({
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  speed: 40,
  ...o,
});

function run(seconds: number, tgt: CameraTarget, dt = 1 / 60, rig = createCameraRig(T)) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) stepCameraRig(rig, tgt, dt, T);
  return rig;
}

describe('追従カメラ', () => {
  it('[REQ-CAM-01] ソリの z が変わるとカメラも同じだけ動き、注視点はソリより前', () => {
    const rig = createCameraRig(T);
    const a = cameraPose(rig, target({ z: -100 }), T);
    const b = cameraPose(rig, target({ z: -150 }), T);
    expect(a.position[2] - b.position[2]).toBeCloseTo(50);
    expect(a.position[2]).toBeCloseTo(-100 + T.offsetZ);
    expect(a.lookAt[2]).toBeLessThan(-100);
    expect(a.position[1]).toBeGreaterThan(0);
  });

  it('[REQ-CAM-02] 横は遅れて追従し、収束する。端でもずれは上限以内', () => {
    const edge = target({ x: 3.1 });
    const short = run(0.05, edge);
    expect(short.camX).toBeGreaterThan(0);
    expect(short.camX).toBeLessThan(3.1 * T.followRatio * 0.5);
    const long = run(3, edge);
    expect(long.camX).toBeCloseTo(3.1 * T.followRatio, 3);
    expect(Math.abs(3.1 - long.camX)).toBeLessThanOrEqual(0.8);
  });

  it('[REQ-CAM-03] 速度が上がると視野角が増え、範囲内に収まる', () => {
    const slow = run(3, target({ speed: 20 }));
    const fast = run(3, target({ speed: 60 }));
    const over = run(3, target({ speed: 200 }));
    expect(fast.fov).toBeGreaterThan(slow.fov);
    expect(slow.fov).toBeGreaterThanOrEqual(T.fovMin - 1e-6);
    expect(over.fov).toBeLessThanOrEqual(T.fovMax + 1e-6);
  });

  it('[REQ-CAM-03] kickFov で視野角がその場で一気に広がり、その後なめらかに目標へ戻る', () => {
    const rig = run(3, target({ speed: 40 }));
    const settled = rig.fov;
    kickFov(rig, 8);
    expect(rig.fov).toBeCloseTo(settled + 8, 6);
    stepCameraRig(rig, target({ speed: 40 }), 1 / 60, T);
    // 1フレームでは戻りきらない（なめらか）
    expect(rig.fov).toBeGreaterThan(settled + 6);
    run(3, target({ speed: 40 }), 1 / 60, rig);
    expect(rig.fov).toBeCloseTo(settled, 2);
  });

  it('[REQ-CAM-04] 右へ動くとロールは負で、上限以内', () => {
    const right = run(1, target({ vx: 16 }));
    expect(right.roll).toBeLessThan(0);
    const extreme = run(1, target({ vx: 1000 }));
    expect(Math.abs(extreme.roll)).toBeLessThanOrEqual(T.maxRoll + 1e-9);
  });

  it('[REQ-CAM-05] 揺れを足すと揺れ、時間で 0 に戻る', () => {
    const rig = createCameraRig(T);
    addTrauma(rig, 0.7);
    addTrauma(rig, 0.7);
    expect(rig.trauma).toBe(1);
    const offsets = Array.from({ length: 10 }, () => {
      stepCameraRig(rig, target(), 1 / 60, T);
      return Math.hypot(...shakeOffset(rig, T));
    });
    expect(Math.max(...offsets)).toBeGreaterThan(0.05);
    run(1 / T.traumaDecay + 0.1, target(), 1 / 60, rig);
    expect(rig.trauma).toBe(0);
    expect(Math.hypot(...shakeOffset(rig, T))).toBe(0);
  });

  it('[REQ-CAM-06] 1/60 と 1/120 の刻みで同じ時間進めると、ほぼ同じ結果になる', () => {
    const tgt = target({ x: 2.5, vx: 10, speed: 55 });
    const a = run(0.5, tgt, 1 / 60);
    const b = run(0.5, tgt, 1 / 120);
    expect(a.camX).toBeCloseTo(b.camX, 6);
    expect(a.fov).toBeCloseTo(b.fov, 6);
    expect(a.roll).toBeCloseTo(b.roll, 6);
  });
});
