import type { Object3D } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import type { RivalState } from '../../sim/rival/rival.ts';
import { bankAt, type CoursePath } from '../../sim/stage/course.ts';
import { flameThrust } from '../fx/intensity.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import type { NearSnow } from '../snow/NearSnow.ts';
import type { RoadReliefSampler } from '../snow/relief.ts';
import { SledView } from './SledView.ts';

/** プレイヤーからの可視範囲（m）。範囲外の敵は非表示にして描画負荷を抑える */
const VISIBLE_BEHIND = -25;
const VISIBLE_AHEAD = 260;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 敵 NPC 全台分の 3D 表示（013 REQ-RIVAL-07） */
export class RivalView {
  readonly objects: Object3D[] = [];
  private readonly views: SledView[] = [];
  private readonly tuning: Tuning;
  private readonly world = { x: 0, y: 0, z: 0 };
  private readonly ground = { x: 0, y: 0, z: 0 };

  constructor(factory: ModelFactory, rivals: readonly RivalState[], tuning: Tuning) {
    this.tuning = tuning;
    for (const r of rivals) {
      const view = new SledView(factory, tuning, r.color);
      this.views.push(view);
      this.objects.push(...view.objects);
    }
  }

  reset(): void {
    for (const v of this.views) v.rider.reset();
  }

  update(
    rivals: readonly RivalState[],
    playerDistance: number,
    alpha: number,
    frameDt: number,
    path: CoursePath,
    relief: RoadReliefSampler | null,
    near: NearSnow | null = null,
    nearShift = 0,
  ): void {
    for (let i = 0; i < this.views.length; i++) {
      const view = this.views[i] as SledView;
      const r = rivals[i];
      if (!r) {
        view.setVisible(false);
        continue;
      }
      const d = lerp(r.prevDistance, r.distance, alpha);
      const rel = d - playerDistance;
      if (rel < VISIBLE_BEHIND || rel > VISIBLE_AHEAD) {
        view.setVisible(false);
        continue;
      }
      view.setVisible(true);

      const x = lerp(r.prevX, r.x, alpha);
      const y = lerp(r.prevY, r.y, alpha);
      const spin = lerp(r.prevSpin, r.spin, alpha);
      const here = path.sample(d);
      const rRelief = relief ? relief.at(d, x) : 0;
      const sink = near && y <= 0.05 ? near.depthUnder(d, x, nearShift) : 0;
      const tilt = bankAt(path.course, d, this.tuning.course);

      path.toWorld(d, x, y + rRelief - sink, this.world);
      path.toWorld(d, x, rRelief - sink, this.ground);

      const boosting = r.boostTimer > 0;
      view.update({
        world: this.world,
        ground: this.ground,
        heading: here.heading,
        grade: here.grade,
        y,
        vx: r.vx,
        spin,
        tilt,
        drift: r.sharpDir * this.tuning.rival.sharpDrift,
      });
      view.flame.update(flameThrust(r.speed), boosting, frameDt);
      view.rider.update(
        {
          vx: r.vx,
          maxVx: this.tuning.rival.lateralSpeed,
          sharp: r.sharpDir,
          boosting,
          airborne: y > 0.05,
          finished: r.finished,
          speedRatio: r.speed / Math.max(this.tuning.sled.cruiseSpeed, 1),
        },
        frameDt,
      );
    }
  }
}
