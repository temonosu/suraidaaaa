import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  WIPE_LAYER,
  Wipe,
  wipeCameraPose,
  wipeViewport,
} from '../../../../src/render/game/Wipe.ts';

const t = tuning.wipe;

describe('ワイプ（REQ-FLOW-11）', () => {
  const flat = { heading: 0, pitch: 0, bank: 0 };

  it('[REQ-FLOW-11] カメラはソリの前方（道の向き）の上に置き、ソリを見る', () => {
    const pos = new Vector3();
    const look = new Vector3();
    const up = new Vector3();
    const sled = { x: 1, y: 2, z: -50 };
    // 道の向き 0：正面は −Z
    wipeCameraPose(sled, flat, null, t, pos, look, up);
    expect(pos.x).toBeCloseTo(1);
    expect(pos.y).toBeCloseTo(2 + t.height);
    expect(pos.z).toBeCloseTo(-50 - t.distance);
    expect(look.x).toBeCloseTo(1);
    expect(look.y).toBeCloseTo(2 + t.lookHeight);
    expect(look.z).toBeCloseTo(-50);
    expect(up.y).toBeCloseTo(1);
    // 道が右へ曲がった向き（heading = π/2）では、正面は +X（SledView のヨー −heading と同じ）
    wipeCameraPose(sled, { ...flat, heading: Math.PI / 2 }, null, t, pos, look, up);
    expect(pos.x).toBeCloseTo(1 + t.distance);
    expect(pos.z).toBeCloseTo(-50);
  });

  it('[REQ-FLOW-11] 上り坂ではカメラも坂に沿って上がって傾き、雪にめり込まない。下り坂では下がる', () => {
    const pos = new Vector3();
    const look = new Vector3();
    const up = new Vector3();
    const sled = { x: 0, y: 0, z: 0 };
    const grade = 0.35;
    wipeCameraPose(sled, { ...flat, pitch: Math.atan(grade) }, null, t, pos, look, up);
    // 前方の地面（坂の高さ）より十分上にある
    const groundAhead = grade * -pos.z;
    expect(pos.y - groundAhead).toBeGreaterThan(t.height * 0.8);
    // カメラの上の向きも坂に合わせて後ろへ傾く
    expect(up.z).toBeGreaterThan(0.2);
    wipeCameraPose(sled, { ...flat, pitch: Math.atan(-grade) }, null, t, pos, look, up);
    expect(pos.y).toBeLessThan(t.height);
    // バンクでは横に傾く
    wipeCameraPose(sled, { ...flat, bank: 0.2 }, null, t, pos, look, up);
    expect(Math.abs(up.x)).toBeGreaterThan(0.1);
  });

  it('[REQ-FLOW-11] 乗り手の頭が分かれば、顔の中心を見る', () => {
    const pos = new Vector3();
    const look = new Vector3();
    const up = new Vector3();
    const head = { x: 0.2, y: 0.9, z: 0.1 };
    wipeCameraPose({ x: 0, y: 0, z: 0 }, flat, head, t, pos, look, up);
    expect(look.x).toBeCloseTo(0.2);
    expect(look.y).toBeCloseTo(0.9 + t.faceLift);
    expect(look.z).toBeCloseTo(0.1);
  });

  it('[REQ-FLOW-11] 枠の範囲（左上から）を、three のビューポート（左下から）に変える', () => {
    expect(wipeViewport({ x: 12, y: 86, width: 117, height: 146 }, 844)).toEqual({
      x: 12,
      y: 844 - 86 - 146,
      width: 117,
      height: 146,
    });
  });

  it('[REQ-FLOW-11] ワイプのカメラは、ワイプに入れた物だけを見る', () => {
    const w = new Wipe(t);
    const a = new Object3D();
    const child = new Object3D();
    a.add(child);
    const b = new Object3D();
    Wipe.include(a);
    expect(w.camera.layers.test(child.layers)).toBe(true);
    expect(w.camera.layers.test(b.layers)).toBe(false);
    expect(child.layers.isEnabled(0)).toBe(true);
    expect(child.layers.isEnabled(WIPE_LAYER)).toBe(true);
  });

  it('[REQ-FLOW-11] 範囲がないときは描かない', () => {
    const w = new Wipe(t);
    w.setRect({ x: 0, y: 0, width: 0, height: 10 });
    expect(w.visible).toBe(false);
    w.setRect({ x: 0, y: 0, width: 100, height: 125 });
    expect(w.visible).toBe(true);
  });

  it('[REQ-FLOW-11] 速く滑ってもカメラは置いていかれず、ソリの前の同じ位置にいる', () => {
    const w = new Wipe(t);
    const dt = 1 / 60;
    let z = 0;
    for (let i = 0; i < 120; i++) {
      z -= 40 * dt; // 40 m/s で前（−Z）へ
      w.update({ x: 0, y: 0, z }, flat, null, dt);
    }
    expect(w.camera.position.z).toBeCloseTo(z - t.distance, 5);
    expect(w.camera.position.y).toBeCloseTo(t.height, 5);
  });

  it('[REQ-FLOW-11] 坂の向きが変わると、カメラは少し遅れてなめらかに回り込む', () => {
    const w = new Wipe(t);
    const sled = { x: 0, y: 0, z: 0 };
    w.update(sled, flat, null, 1 / 60);
    const y0 = w.camera.position.y;
    const up = { ...flat, pitch: 0.4 };
    w.update(sled, up, null, 1 / 60);
    const y1 = w.camera.position.y;
    expect(y1).toBeGreaterThan(y0);
    for (let i = 0; i < 60; i++) w.update(sled, up, null, 1 / 60);
    expect(w.camera.position.y).toBeGreaterThan(y1);
    const pos = new Vector3();
    wipeCameraPose(sled, up, null, t, pos, new Vector3(), new Vector3());
    expect(w.camera.position.y).toBeCloseTo(pos.y, 3);
  });
});
