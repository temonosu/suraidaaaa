import { PerspectiveCamera } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import {
  addTrauma,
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

  constructor(tuning: Tuning) {
    this.tuning = tuning;
    const { render } = tuning;
    this.camera = new PerspectiveCamera(tuning.camera.fovMin, 1, render.near, render.far);
    this.rig = createCameraRig(tuning.camera);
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
    cam.position.set(...pose.position);
    cam.up.set(0, 1, 0);
    cam.lookAt(...pose.lookAt);
    cam.rotateZ(pose.roll);
    if (Math.abs(cam.fov - pose.fov) > 0.01) {
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
  }
}
