import { PerspectiveCamera } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import { CoursePath, FLAT_COURSE } from '../../sim/stage/course.ts';
import {
  addTrauma,
  kickFov,
  cameraPose,
  createCameraRig,
  stepCameraRig,
  type CameraRig,
  type CameraTarget,
} from './cameraRig.ts';

/** cameraRig の計算を PerspectiveCamera に反映する（003 design） */
export class FollowCamera {
  readonly camera: PerspectiveCamera;
  readonly rig: CameraRig;
  private readonly tuning: Tuning;
  private path = new CoursePath(FLAT_COURSE, -100, 100, 1);
  private readonly p = { x: 0, y: 0, z: 0 };

  constructor(tuning: Tuning) {
    this.tuning = tuning;
    const { render } = tuning;
    this.camera = new PerspectiveCamera(tuning.camera.fovMin, 1, render.near, render.far);
    this.rig = createCameraRig(tuning.camera);
  }

  /** コースを切り替える（011） */
  setPath(path: CoursePath): void {
    this.path = path;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** プレイの開始時に、カメラをソリの真後ろに戻す */
  reset(target: CameraTarget): void {
    const fresh = createCameraRig(this.tuning.camera);
    Object.assign(this.rig, fresh);
    const local = localTarget(target);
    this.rig.camX = local.x * this.tuning.camera.followRatio;
    this.apply(local, target.shift ?? 0);
  }

  /** 視野角を一気に広げる（006 REQ-FEEL-14） */
  kickFov(degrees: number): void {
    kickFov(this.rig, degrees);
  }

  shake(amount: number): void {
    addTrauma(this.rig, amount);
  }

  /** 描画フレームごとに呼ぶ */
  update(target: CameraTarget, dt: number): void {
    const local = localTarget(target);
    stepCameraRig(this.rig, local, dt, this.tuning.camera);
    this.apply(local, target.shift ?? 0);
  }

  private apply(target: CameraTarget, shift: number): void {
    const pose = cameraPose(this.rig, target, this.tuning.camera);
    const cam = this.camera;
    // cameraRig は道に沿った座標（z = −距離、高さはその地点の地面から）で計算する。コースに乗せる（REQ-COURSE-06）
    const [px, py, pz] = pose.position;
    const pos = this.path.toWorld(-pz, px + shift, py, this.p);
    cam.position.set(pos.x, pos.y, pos.z);
    cam.up.set(0, 1, 0);
    const [lx, ly, lz] = pose.lookAt;
    const look = this.path.toWorld(-lz, lx + shift, ly, this.p);
    cam.lookAt(look.x, look.y, look.z);
    cam.rotateZ(pose.roll + (target.bank ?? 0));
    if (Math.abs(cam.fov - pose.fov) > 0.01) {
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
  }
}

/** 道の分岐で道が広がって動いた分（shift）を除いた、追う先（011 REQ-COURSE-12） */
function localTarget(target: CameraTarget): CameraTarget {
  const shift = target.shift ?? 0;
  return shift === 0 ? target : { ...target, x: target.x - shift };
}
