import { Box3, Euler, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { TitleRiders } from '../../../../src/render/game/TitleRiders.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { CoursePath } from '../../../../src/sim/stage/course.ts';

const path = new CoursePath({ curves: [], slopes: [] }, -100, 300, 1);

describe('タイトルに置くソリ', () => {
  it('[REQ-FLOW-01] 4 人の後ろに 4 台置き、普通に置いたものと倒れたもの（左右への横倒し）があり、逆さまはない', () => {
    const sleds = tuning.title.sleds;
    expect(sleds).toHaveLength(4);
    const behind = Math.max(...tuning.title.ahead);
    for (const s of sleds) expect(s.ahead).toBeGreaterThan(behind);
    const fallen = sleds.filter((s) => Math.abs(s.roll) > 1 || Math.abs(s.pitch) > 1);
    expect(fallen.length).toBeGreaterThanOrEqual(2);
    expect(sleds.some((s) => Math.abs(s.roll - Math.PI / 2) < 0.1)).toBe(true);
    expect(sleds.some((s) => Math.abs(s.roll + Math.PI / 2) < 0.1)).toBe(true);
    // 乗り手を座らせるので逆さまにはしない（乗り手の頭が雪に刺さり、ソリが浮いて見える）
    for (const s of sleds) expect(Math.cos(s.roll) * Math.cos(s.pitch)).toBeGreaterThan(-0.1);
    expect(sleds.filter((s) => s.roll === 0 && s.pitch === 0).length).toBeGreaterThanOrEqual(2);
    // 色はプレイヤーとライバル 3 色
    expect(new Set(sleds.map((s) => s.color)).size).toBe(4);
  });

  it('[REQ-FLOW-01] 倒れたソリも、一番低い所が雪の高さから sledSink だけ沈む（少し雪に埋もれる）', () => {
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const riders = new TitleRiders(factory, tuning.title);
    riders.setVisible(true);
    const ground = 0.3;
    riders.update(path, 0, () => ground, 0.016);
    riders.object.updateMatrixWorld(true);
    expect(riders.sledObjects).toHaveLength(tuning.title.sleds.length);
    riders.sledObjects.forEach((o, i) => {
      const box = new Box3().setFromObject(o, true);
      expect(box.min.y).toBeCloseTo(ground - tuning.title.sledSink, 3);
      expect(tuning.title.sledSink).toBeGreaterThan(0);
      // 置いた所（前方 ahead、横 x）の近く
      const def = tuning.title.sleds[i];
      if (!def) return;
      const at = path.toWorld(def.ahead, def.x, 0, { x: 0, y: 0, z: 0 });
      expect(new Vector3(o.position.x - at.x, 0, o.position.z - at.z).length()).toBeLessThan(0.01);
      // 向きは道の前方から yaw だけ回す
      expect(new Euler().setFromQuaternion(o.quaternion, 'YXZ').y).toBeCloseTo(
        Math.atan2(Math.sin(def.yaw), Math.cos(def.yaw)),
      );
    });
  });
});
