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
    this.rig.camX = target.x * this.tuning.camera.followRatio;
    this.apply(target);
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
    stepCameraRig(this.rig, target, dt, this.tuning.camera);
    this.apply(target);
  }

  private apply(target: CameraTarget): void {
    const pose = cameraPose(this.rig, target, this.tuning.camera);
    const cam = this.camera;
    // cameraRig は道に沿った座標（z = −距離、高さはその地点の地面から）で計算する。コースに乗せる（REQ-COURSE-06）
    const [px, py, pz] = pose.position;
    const pos = this.path.toWorld(-pz, px, py, this.p);
    cam.position.set(pos.x, pos.y, pos.z);
    cam.up.set(0, 1, 0);
    const [lx, ly, lz] = pose.lookAt;
    const look = this.path.toWorld(-lz, lx, ly, this.p);
    cam.lookAt(look.x, look.y, look.z);
    cam.rotateZ(pose.roll + (target.bank ?? 0));
    if (Math.abs(cam.fov - pose.fov) > 0.01) {
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
  }
}
