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
  it('[REQ-FLOW-11] カメラはソリの前方（道の向き）の上に置き、ソリを見る', () => {
    const pos = new Vector3();
    const look = new Vector3();
    const sled = { x: 1, y: 2, z: -50 };
    // 道の向き 0：正面は −Z
    wipeCameraPose(sled, 0, t, pos, look);
    expect(pos.x).toBeCloseTo(1);
    expect(pos.y).toBeCloseTo(2 + t.height);
    expect(pos.z).toBeCloseTo(-50 - t.distance);
    expect(look.toArray()).toEqual([1, 2 + t.lookHeight, -50]);
    // 道が右へ曲がった向き（heading = π/2）では、正面は +X（SledView のヨー −heading と同じ）
    wipeCameraPose(sled, Math.PI / 2, t, pos, look);
    expect(pos.x).toBeCloseTo(1 + t.distance);
    expect(pos.z).toBeCloseTo(-50);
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

  it('[REQ-FLOW-11] 範囲がないときは描かず、カメラは位置をなめらかに追う', () => {
    const w = new Wipe(t);
    w.setRect({ x: 0, y: 0, width: 0, height: 10 });
    expect(w.visible).toBe(false);
    w.setRect({ x: 0, y: 0, width: 100, height: 125 });
    expect(w.visible).toBe(true);
    w.update({ x: 0, y: 0, z: 0 }, 0, 1 / 60);
    const y0 = w.camera.position.y;
    // 跳ぶと少し遅れて上がる
    w.update({ x: 0, y: 1, z: 0 }, 0, 1 / 60);
    expect(w.camera.position.y).toBeGreaterThan(y0);
    expect(w.camera.position.y).toBeLessThan(y0 + 1);
    for (let i = 0; i < 60; i++) w.update({ x: 0, y: 1, z: 0 }, 0, 1 / 60);
    expect(w.camera.position.y).toBeCloseTo(1 + t.height, 3);
  });
});
