import {
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  type Object3D,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { RiderView } from '../../../../src/render/game/RiderView.ts';
import { TitleRiders } from '../../../../src/render/game/TitleRiders.ts';
import { CoursePath } from '../../../../src/sim/stage/course.ts';
import {
  LIMBS,
  SIT,
  LEAN_RIGHT,
  DODGE_RIGHT,
  CRAWL,
  CRAWL_PITCH,
  applyPose,
  blendPose,
  composePose,
  createPoseState,
  createRiderMotion,
  createRiderRig,
  fixFaceWeights,
  kickRider,
  landStrength,
  poseInto,
  poseTargets,
  stepRiderMotion,
  type PoseWeights,
  type RiderInput,
} from '../../../../src/render/game/riderPose.ts';

const t = tuning.rider;

/** player.rider.glb と同じ名前と親子の骨格（元の向きはわざとばらばらにする） */
function fakeRider(): { root: Group; bones: Record<string, Bone> } {
  const root = new Group();
  const rig = new Group();
  rig.name = 'Tonakai_Rig';
  rig.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  root.add(rig);
  const bones: Record<string, Bone> = {};
  const make = (
    name: string,
    parent: Object3D,
    pos: [number, number, number],
    rot?: Quaternion,
  ): Bone => {
    const b = new Bone();
    b.name = name;
    b.position.set(...pos);
    if (rot) b.quaternion.copy(rot);
    parent.add(b);
    bones[name.replace('.', '')] = b;
    return b;
  };
  const q = (x: number, y: number, z: number, a: number): Quaternion =>
    new Quaternion().setFromAxisAngle(new Vector3(x, y, z).normalize(), a);
  const hips = make('Hips', rig, [0, 0.4, 0]);
  const spine = make('Spine', hips, [0, 0.1, 0]);
  const chest = make('Chest', spine, [0, 0.12, 0]);
  const neck = make('Neck', chest, [0, 0.12, 0]);
  make('Head', neck, [0, 0.06, 0]);
  for (const [s, k] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    const sh = make(`Shoulder.${s}`, chest, [0.04 * k, 0.09, 0], q(1, k, 1, (2 * Math.PI) / 3));
    const ua = make(`UpperArm.${s}`, sh, [0, 0.09, 0], q(0, 1, 0, 0.3));
    const la = make(`LowerArm.${s}`, ua, [0, 0.13, 0], q(1, 0, 0, 0.2));
    make(`Hand.${s}`, la, [0, 0.12, 0]);
    const ul = make(`UpperLeg.${s}`, hips, [0.078 * k, -0.02, 0], q(1, 0, 0.03 * k, Math.PI));
    const ll = make(`LowerLeg.${s}`, ul, [0, 0.17, 0], q(0.5, 0.5, 0, 0.1));
    make(`Foot.${s}`, ll, [0, 0.15, 0], q(1, 0, 0, -1.25));
  }
  // 骨格付きのメッシュ（全頂点を Hips に結ぶ）
  const geo = new BoxGeometry(0.3, 1, 0.2);
  const n = geo.attributes.position?.count ?? 0;
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(new Array<number>(n * 4).fill(0), 4));
  geo.setAttribute(
    'skinWeight',
    new Float32BufferAttribute(
      Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
      4,
    ),
  );
  const mesh = new SkinnedMesh(geo, new MeshBasicMaterial());
  mesh.name = 'Tonakai_Mesh';
  rig.add(mesh);
  mesh.bind(new Skeleton(Object.values(bones)));
  return { root, bones };
}

function staticGltf(): Group {
  const g = new Group();
  g.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
  return g;
}

/** 骨の +Y の向き（root の空間） */
function boneDir(root: Object3D, bone: Object3D): Vector3 {
  root.updateMatrixWorld(true);
  const inv = root.getWorldQuaternion(new Quaternion()).invert();
  const w = inv.multiply(bone.getWorldQuaternion(new Quaternion()));
  return new Vector3(0, 1, 0).applyQuaternion(w);
}

const BASE: RiderInput = {
  vx: 0,
  maxVx: 7.5,
  sharp: 0,
  boosting: false,
  airborne: false,
  finished: false,
  speedRatio: 0.5,
};

describe('乗り手の読み込み（REQ-SLED-23）', () => {
  it('[REQ-SLED-23] 骨格付きの glTF なら createSkinned が骨ごと複製を返し、骨がない・glTF がないなら null', async () => {
    const skinned = fakeRider().root;
    const f = createModelFactory({
      manifest: { 'player.rider': '/r.glb', 'player.sled': '/s.glb' },
      loadGltf: (url) => Promise.resolve(url === '/r.glb' ? skinned : staticGltf()),
      warn: vi.fn(),
    });
    await f.preload(['player.rider', 'player.sled', 'obs.car']);
    const a = f.createSkinned('player.rider');
    const b = f.createSkinned('player.rider');
    expect(a).not.toBeNull();
    expect(a).not.toBe(skinned);
    const boneOf = (o: Object3D | null): Object3D | undefined =>
      o?.getObjectByName('Hips') ?? undefined;
    expect(boneOf(a)).toBeDefined();
    expect(boneOf(a)).not.toBe(boneOf(b));
    expect(f.createSkinned('player.sled')).toBeNull();
    expect(f.createSkinned('obs.car')).toBeNull();
  });

  it('[REQ-SLED-23] RiderView は骨格があれば骨で座らせ、なければ仮アセットを置く', async () => {
    const withRig = createModelFactory({
      manifest: { 'player.rider': '/r.glb' },
      loadGltf: () => Promise.resolve(fakeRider().root),
      warn: vi.fn(),
    });
    await withRig.preload(['player.rider']);
    const a = new RiderView(withRig, tuning);
    expect(a.skinned).toBe(true);

    const none = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    await none.preload(['player.rider']);
    const b = new RiderView(none, tuning);
    expect(b.skinned).toBe(false);
    expect(b.object.children.length).toBe(1);
    // 仮アセットでも、傾きは体全体で表す
    for (let i = 0; i < 60; i++) b.update({ ...BASE, vx: 7.5 }, 1 / 60);
    expect(b.object.children[0]?.rotation.z).toBeLessThan(-0.1);
  });

  it('[REQ-SLED-23] 骨が足りない骨格では姿勢をとらない（null）', () => {
    const { root, bones } = fakeRider();
    bones.FootR?.removeFromParent();
    expect(createRiderRig(root)).toBeNull();
  });

  it('[REQ-SLED-23] 腕と脚の骨は姿勢の向きを向き、腰は指定の分だけ下がる', () => {
    const { root, bones } = fakeRider();
    const rig = createRiderRig(root);
    expect(rig).not.toBeNull();
    if (!rig) return;
    const hips0 = bones.Hips?.getWorldPosition(new Vector3()) ?? new Vector3();
    const p = blendPose(
      { lean: 0, sharp: 0, tuck: 0, air: 0, cheer: 0, dodge: 0 },
      createPoseState(),
    );
    p.bend = 0;
    p.roll = 0;
    p.twist = 0;
    p.pelvis = 0;
    applyPose(rig, p);
    for (const l of LIMBS) {
      const bone = bones[l];
      expect(bone).toBeDefined();
      if (!bone) continue;
      const d = boneDir(root, bone);
      expect(d.dot(p.dirs[l])).toBeGreaterThan(0.999);
    }
    const hips = bones.Hips?.getWorldPosition(new Vector3()) ?? new Vector3();
    expect(hips0.y - hips.y).toBeCloseTo(p.drop, 5);
  });

  it('[REQ-SLED-24] 上体を右へ傾けると、胸は右へ傾き、腕も胸についていく', () => {
    const { root, bones } = fakeRider();
    const rig = createRiderRig(root);
    if (!rig || !bones.Chest || !bones.UpperArmL) throw new Error('rig');
    const p = blendPose(
      { lean: 0, sharp: 0, tuck: 0, air: 0, cheer: 0, dodge: 0 },
      createPoseState(),
    );
    p.bend = 0;
    p.pelvis = 0;
    p.twist = 0;
    p.roll = 0.4;
    applyPose(rig, p);
    const chestUp = boneDir(root, bones.Chest);
    // 右（+X）へ傾く
    expect(chestUp.x).toBeGreaterThan(0.2);
    // 腕は姿勢の向きを、胸の傾きの分だけ回した向きになる（そのままの向きではない）
    const arm = boneDir(root, bones.UpperArmL);
    expect(arm.dot(p.dirs.UpperArmL)).toBeLessThan(0.99);
  });
});

describe('乗り手の姿勢（REQ-SLED-24〜27）', () => {
  const w = (o: Partial<PoseWeights>): PoseWeights => ({
    lean: 0,
    sharp: 0,
    tuck: 0,
    air: 0,
    cheer: 0,
    dodge: 0,
    ...o,
  });

  it('[REQ-SLED-24] [REQ-SLED-25] [REQ-SLED-26] 状態から姿勢の重みの目標が決まる', () => {
    const out = w({});
    expect(poseTargets({ ...BASE, vx: 3.75 }, out).lean).toBeCloseTo(0.5);
    expect(poseTargets({ ...BASE, vx: -30 }, out).lean).toBe(-1);
    expect(poseTargets({ ...BASE, sharp: 1 }, out).sharp).toBe(1);
    // 浮いている間は急旋回の姿勢にしない
    expect(poseTargets({ ...BASE, sharp: 1, airborne: true }, out).sharp).toBe(0);
    expect(poseTargets({ ...BASE, airborne: true }, out).air).toBe(1);
    expect(poseTargets({ ...BASE, boosting: true }, out).tuck).toBe(1);
    expect(poseTargets({ ...BASE, finished: true }, out).cheer).toBe(1);
  });

  it('[REQ-SLED-27] 姿勢の重みは時定数で近づき、フレームの刻みによらない', () => {
    const a = createRiderMotion();
    const b = createRiderMotion();
    const input = { ...BASE, boosting: true };
    for (let i = 0; i < 6; i++) stepRiderMotion(a, input, 1 / 60, t);
    for (let i = 0; i < 12; i++) stepRiderMotion(b, input, 1 / 120, t);
    const expected = 1 - Math.exp(-0.1 / t.blendTime);
    expect(a.weights.tuck).toBeCloseTo(expected, 6);
    expect(b.weights.tuck).toBeCloseTo(expected, 6);
    // 急には切り替わらない
    const c = createRiderMotion();
    stepRiderMotion(c, input, 1 / 60, t);
    expect(c.weights.tuck).toBeLessThan(0.3);
  });

  it('[REQ-SLED-27] 混ぜた姿勢は、基本の姿勢と混ぜる先の姿勢の間にある', () => {
    const p0 = blendPose(w({}), createPoseState());
    const p1 = blendPose(w({ lean: 1 }), createPoseState());
    const ph = blendPose(w({ lean: 0.5 }), createPoseState());
    expect(p0.drop).toBeCloseTo(SIT.drop);
    for (const l of LIMBS) {
      const s = new Vector3(...SIT.dirs[l]).normalize();
      const r = new Vector3(...LEAN_RIGHT.dirs[l]).normalize();
      expect(p0.dirs[l].dot(s)).toBeCloseTo(1, 6);
      expect(p1.dirs[l].dot(r)).toBeCloseTo(1, 6);
      expect(ph.dirs[l].dot(s)).toBeGreaterThanOrEqual(Math.min(1, s.dot(r)) - 1e-6);
      expect(ph.dirs[l].dot(r)).toBeGreaterThanOrEqual(Math.min(1, s.dot(r)) - 1e-6);
    }
    // 左右は対称
    const pl = blendPose(w({ lean: -1 }), createPoseState());
    expect(pl.dirs.UpperArmR.x).toBeCloseTo(-p1.dirs.UpperArmL.x, 6);
    expect(pl.dirs.UpperArmR.y).toBeCloseTo(p1.dirs.UpperArmL.y, 6);
  });

  it('[REQ-SLED-24] 右へ動くと上体は右（内側）へ傾き、急旋回ではさらに傾いてひねる', () => {
    const lean = createRiderMotion();
    const sharp = createRiderMotion();
    for (let i = 0; i < 120; i++) {
      stepRiderMotion(lean, { ...BASE, vx: 7.5, speedRatio: 0 }, 1 / 60, t);
      stepRiderMotion(sharp, { ...BASE, vx: 7.5, sharp: 1, speedRatio: 0 }, 1 / 60, t);
    }
    const a = composePose(lean, t, 0, createPoseState());
    const b = composePose(sharp, t, 0, createPoseState());
    expect(a.roll).toBeCloseTo(t.leanRoll, 2);
    expect(b.roll).toBeGreaterThan(a.roll + t.sharpRoll * 0.9);
    expect(b.twist).toBeGreaterThan(a.twist + t.sharpTwist * 0.9);
    // 空中では操作の傾きを弱める
    const air = createRiderMotion();
    for (let i = 0; i < 120; i++)
      stepRiderMotion(air, { ...BASE, vx: 7.5, airborne: true }, 1 / 60, t);
    expect(composePose(air, t, 0, createPoseState()).roll).toBeLessThan(0.05);
  });

  it('[REQ-SLED-24] 横に急に動き出すと、上体は慣性で外へ振られてから戻る', () => {
    const m = createRiderMotion();
    stepRiderMotion(m, BASE, 1 / 60, t);
    // 右へ 20 m/s² で加速
    let vx = 0;
    let min = 0;
    for (let i = 0; i < 20; i++) {
      vx += 20 / 60;
      stepRiderMotion(m, { ...BASE, vx }, 1 / 60, t);
      min = Math.min(min, m.sway.value);
    }
    expect(min).toBeLessThan(-0.1);
    // 一定の速さになると戻り、少し行き過ぎる
    let max = -1;
    for (let i = 0; i < 60; i++) {
      stepRiderMotion(m, { ...BASE, vx }, 1 / 60, t);
      max = Math.max(max, m.sway.value);
    }
    expect(max).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) stepRiderMotion(m, { ...BASE, vx }, 1 / 60, t);
    expect(Math.abs(m.sway.value)).toBeLessThan(0.01);
  });

  it('[REQ-SLED-25] 衝突で前へつんのめり、ニアミスで障害物と反対へすくみ、どちらも元に戻る', () => {
    const m = createRiderMotion();
    kickRider(m, { kind: 'crash' }, t);
    kickRider(m, { kind: 'nearMiss', side: 1.5 }, t);
    let pitch = 0;
    let flinch = 0;
    for (let i = 0; i < 15; i++) {
      stepRiderMotion(m, BASE, 1 / 60, t);
      pitch = Math.max(pitch, m.pitch.value);
      flinch = Math.min(flinch, m.flinch.value);
    }
    expect(pitch).toBeGreaterThan(0.4);
    expect(flinch).toBeLessThan(-0.1);
    for (let i = 0; i < 120; i++) stepRiderMotion(m, BASE, 1 / 60, t);
    expect(Math.abs(m.pitch.value)).toBeLessThan(0.01);
    expect(Math.abs(m.flinch.value)).toBeLessThan(0.01);
  });

  it('[REQ-SLED-28] ニアミスで障害物と反対へ避ける姿勢に素早く入り、保ってから、なめらかに戻る', () => {
    const m = createRiderMotion();
    // 障害物は右（side > 0）→ 左へ避ける（dodge は負）
    kickRider(m, { kind: 'nearMiss', side: 1 }, t);
    for (let i = 0; i < 6; i++) stepRiderMotion(m, BASE, 1 / 60, t);
    // 0.1 秒で、ほぼ回避の姿勢になる
    expect(m.weights.dodge).toBeLessThan(-0.85);
    const p = composePose(m, t, 0, createPoseState());
    // 上体は避ける側（左）へ倒れ、障害物の側（右）の腕は高く上がる
    expect(p.roll).toBeLessThan(-0.3);
    expect(p.dirs.UpperArmR.y).toBeGreaterThan(0.5);
    // 保つ時間の間は姿勢のまま
    const hold = Math.floor((t.dodgeHold - 0.1) * 60) - 1;
    for (let i = 0; i < hold; i++) stepRiderMotion(m, BASE, 1 / 60, t);
    expect(m.weights.dodge).toBeLessThan(-0.95);
    // 保つ時間が過ぎたら、なめらかに戻る（いきなり 0 にならない）
    for (let i = 0; i < 4; i++) stepRiderMotion(m, BASE, 1 / 60, t);
    expect(m.weights.dodge).toBeLessThan(-0.5);
    for (let i = 0; i < 120; i++) stepRiderMotion(m, BASE, 1 / 60, t);
    expect(Math.abs(m.weights.dodge)).toBeLessThan(0.01);
  });

  it('[REQ-SLED-28] 回避の姿勢は左右で鏡写しになり、浮いている間とゴールの後はとらない', () => {
    // 右へ避ける姿勢：左腕を高く掲げ、右手は縁をつかむ
    expect(DODGE_RIGHT.dirs.UpperArmL[1]).toBeGreaterThan(0.5);
    expect(DODGE_RIGHT.dirs.UpperArmR[1]).toBeLessThan(-0.5);
    const right = blendPose(w({ dodge: 1 }), createPoseState());
    const left = blendPose(w({ dodge: -1 }), createPoseState());
    expect(right.dirs.UpperArmL.y).toBeCloseTo(left.dirs.UpperArmR.y, 5);
    expect(right.dirs.UpperArmL.x).toBeCloseTo(-left.dirs.UpperArmR.x, 5);
    expect(right.twist).toBeCloseTo(-left.twist, 5);

    const air = createRiderMotion();
    kickRider(air, { kind: 'nearMiss', side: 1 }, t);
    for (let i = 0; i < 10; i++) stepRiderMotion(air, { ...BASE, airborne: true }, 1 / 60, t);
    expect(Math.abs(air.weights.dodge)).toBeLessThan(0.01);
    const goal = createRiderMotion();
    kickRider(goal, { kind: 'nearMiss', side: -1 }, t);
    for (let i = 0; i < 10; i++) stepRiderMotion(goal, { ...BASE, finished: true }, 1 / 60, t);
    expect(Math.abs(goal.weights.dodge)).toBeLessThan(0.01);
  });

  it('[REQ-SLED-25] 着地の沈み込みは、浮いていた時間が長いほど大きい', () => {
    expect(landStrength(0.1)).toBe(0.25);
    expect(landStrength(0.45)).toBeCloseTo(0.5);
    expect(landStrength(3)).toBe(1);
    const dip = (air: number): number => {
      const m = createRiderMotion();
      for (let i = 0; i < Math.round(air * 60); i++)
        stepRiderMotion(m, { ...BASE, airborne: true }, 1 / 60, t);
      stepRiderMotion(m, BASE, 1 / 60, t);
      kickRider(m, { kind: 'land' }, t);
      return m.pitch.velocity;
    };
    expect(dip(1)).toBeGreaterThan(dip(0.3) * 2);
  });
});

describe('タイトルの四つん這い（007 REQ-FLOW-01）', () => {
  /** 体を前へ CRAWL_PITCH 倒したときのワールドの向き */
  const world = (l: (typeof LIMBS)[number]): Vector3 =>
    new Vector3(...CRAWL.dirs[l]).normalize().applyAxisAngle(new Vector3(1, 0, 0), -CRAWL_PITCH);

  it('[REQ-FLOW-01] 体を前へ倒すと、太ももと腕は真下（ひざと手を着く）、すねは後ろへ寝る', () => {
    for (const l of ['UpperLegL', 'UpperLegR', 'UpperArmL', 'UpperArmR', 'LowerArmL'] as const) {
      expect(world(l).y).toBeLessThan(-0.95);
    }
    for (const l of ['LowerLegL', 'LowerLegR'] as const) {
      expect(world(l).z).toBeGreaterThan(0.95);
      expect(Math.abs(world(l).y)).toBeLessThan(0.1);
    }
    // 頭を上げて前を見る
    expect(CRAWL.headPitch).toBeLessThan(-0.8);
  });

  it('[REQ-FLOW-01] poseInto は 1 つの姿勢をそのまま写し、向きを正規化する', () => {
    const p = poseInto(CRAWL, createPoseState());
    expect(p.headPitch).toBe(CRAWL.headPitch);
    expect(p.dirs.UpperArmL.length()).toBeCloseTo(1);
    expect(p.dirs.UpperLegR.dot(new Vector3(...CRAWL.dirs.UpperLegR).normalize())).toBeCloseTo(1);
  });
});

describe('乗り手の顔の骨の重み（REQ-SLED-23）', () => {
  it('[REQ-SLED-23] 後頭部の頂点だけを Head に重み 1 で付け直し、2 回目は何もしない', () => {
    const { root, bones } = fakeRider();
    let mesh: SkinnedMesh | null = null;
    root.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh;
    });
    if (!mesh) throw new Error('メッシュがない');
    const m: SkinnedMesh = mesh;
    const neck = m.skeleton.bones.indexOf(bones['Neck'] as Bone);
    const head = m.skeleton.bones.indexOf(bones['Head'] as Bone);
    // 乗り手の空間：頭の後ろ（頭の関節より上、後ろ +Z）、顔の前、胸の後ろ。
    // fakeRider の Tonakai_Rig は Y 軸まわりに π 回っているので、メッシュの空間では x と z が反転する
    const inRider: [number, number, number][] = [
      [0.02, 0.9, 0.08],
      [0.02, 0.9, -0.08],
      [0.02, 0.6, 0.08],
    ];
    m.geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        inRider.flatMap(([x, y, z]) => [-x, y, -z]),
        3,
      ),
    );
    m.geometry.setAttribute(
      'skinIndex',
      new Uint16BufferAttribute([neck, head, 0, 0, neck, head, 0, 0, neck, 0, 0, 0], 4),
    );
    m.geometry.setAttribute(
      'skinWeight',
      new Float32BufferAttribute([0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0], 4),
    );
    expect(fixFaceWeights(root)).toBe(1);
    const idx = m.geometry.getAttribute('skinIndex');
    const w = m.geometry.getAttribute('skinWeight');
    expect([idx.getX(0), w.getX(0), w.getY(0)]).toEqual([head, 1, 0]);
    expect([idx.getX(1), w.getX(1)]).toEqual([neck, 0.5]);
    expect([idx.getX(2), w.getX(2)]).toEqual([neck, 1]);
    expect(fixFaceWeights(root)).toBe(0);
  });
});

describe('タイトルの乗り手とソリ（007 REQ-FLOW-01）', () => {
  const build = async (riderSink: number, snow = false): Promise<TitleRiders> => {
    const f = createModelFactory({
      manifest: { 'player.rider': '/r.glb', 'player.sled': '/s.glb' },
      loadGltf: (url) => Promise.resolve(url === '/r.glb' ? fakeRider().root : staticGltf()),
      warn: vi.fn(),
    });
    await f.preload(['player.rider', 'player.sled']);
    const t = snow
      ? new TitleRiders(f, { ...tuning.title, riderSink }, tuning.snow)
      : new TitleRiders(f, { ...tuning.title, riderSink });
    t.setVisible(true);
    t.update(new CoursePath({ curves: [], slopes: [] }, -100, 300, 1), 0, () => 0.3, 0);
    return t;
  };

  it('[REQ-FLOW-01] 四つん這いの乗り手は riderSink だけ雪に沈む', async () => {
    const flat = await build(0);
    const sunk = await build(tuning.title.riderSink);
    expect(sunk.count).toBe(4);
    expect(tuning.title.riderSink).toBeGreaterThan(0);
    sunk.crawlerObjects.forEach((o, i) => {
      const y0 = flat.crawlerObjects[i]?.position.y ?? NaN;
      expect(o.position.y).toBeCloseTo(y0 - tuning.title.riderSink, 6);
    });
  });

  it('[REQ-FLOW-01] 置いたソリには乗り手を乗せない', async () => {
    const t = await build(tuning.title.riderSink);
    for (const o of t.sledObjects) {
      let skinned = 0;
      o.traverse((c) => {
        if (c instanceof SkinnedMesh) skinned++;
      });
      expect(skinned).toBe(0);
    }
  });

  it('[REQ-FLOW-01] 4 人とソリの、雪に埋もれた所の跡を道の上に置く（同じ置き場所なら同じ配列）', async () => {
    // テスト用の乗り手は箱 1 つ（手足に肉がない）なので、深く沈めて箱を雪に届かせる
    const t = await build(0.5, true);
    const placed = t.placedImprints(0);
    expect(placed).toHaveLength(tuning.title.sleds.length + 4);
    for (const p of placed) {
      expect(p.imprint.depth.some((d) => d > 0)).toBe(true);
      expect(p.imprint.rim.some((g) => g > 0)).toBe(true);
    }
    // ソリは sledSink 沈めているので、深さは sledSink まで（ぼかすので浅くなる所もある）
    const sledMax = Math.max(...placed[0]!.imprint.depth);
    expect(sledMax).toBeGreaterThan(0);
    expect(sledMax).toBeLessThanOrEqual(tuning.title.sledSink + 1e-3);
    expect(placed[0]).toMatchObject({
      s: tuning.title.sleds[0]!.ahead,
      x: tuning.title.sleds[0]!.x,
    });
    expect(t.placedImprints(0)).toBe(placed);
    expect(t.placedImprints(5)).not.toBe(placed);
    // 雪の値を渡さなければ跡は作らない
    expect((await build(tuning.title.riderSink)).placedImprints(0)).toHaveLength(0);
  });
});
