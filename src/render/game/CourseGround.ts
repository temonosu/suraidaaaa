import { BufferAttribute, BufferGeometry, Mesh, type Material, type Object3D } from 'three';
import type { CoursePath } from '../../sim/stage/course.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';

/**
 * 中心線に沿った帯状のジオメトリ（REQ-COURSE-05）。
 * 横幅は [-halfWidth, halfWidth]、`step` ごとに頂点を置く。法線は上向き。
 */
export function buildStripGeometry(
  path: CoursePath,
  from: number,
  to: number,
  step: number,
  halfWidth: number,
  yOffset: number,
): BufferGeometry {
  const rows = Math.ceil((to - from) / step) + 1;
  const pos = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  // 道に沿った座標（横位置 m、距離 m）。雪の路面のシェーダーが使う（012）
  const track = new Float32Array(rows * 2 * 2);
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < rows; i++) {
    const s = Math.min(from + i * step, to);
    for (const [k, lateral] of [
      [0, -halfWidth],
      [1, halfWidth],
    ] as const) {
      path.toWorld(s, lateral, yOffset, p);
      const o = (i * 2 + k) * 3;
      pos[o] = p.x;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z;
      uv[(i * 2 + k) * 2] = k;
      uv[(i * 2 + k) * 2 + 1] = s;
      track[(i * 2 + k) * 2] = lateral;
      track[(i * 2 + k) * 2 + 1] = s;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    const l0 = i * 2;
    const r0 = l0 + 1;
    const l1 = l0 + 2;
    const r1 = l0 + 3;
    // 上から見て反時計回り（法線が上向き）
    index.push(l0, r0, l1, r0, r1, l1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('track', new BufferAttribute(track, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function materialOf(factory: ModelFactory, id: string): Material {
  let found: Material | null = null;
  factory.create(id).traverse((n) => {
    if (!found && n instanceof Mesh) found = n.material as Material;
  });
  if (!found) throw new Error(`${id} のマテリアルが見つかりません`);
  return found;
}

/** 道路と地面（それぞれメッシュ1つ。NFR-COURSE-01） */
export class CourseGround {
  readonly objects: Object3D[];
  private readonly meshes: Mesh[];

  constructor(
    factory: ModelFactory,
    path: CoursePath,
    opts: { roadHalfWidth: number; groundHalfWidth: number; step: number },
    /** 雪の路面などに差し替えるマテリアル（012）。省略時は仮アセットのマテリアル */
    materials?: { readonly road: Material; readonly ground: Material },
  ) {
    const road = new Mesh(
      buildStripGeometry(path, path.from, path.to, opts.step, opts.roadHalfWidth, 0),
      materials?.road ?? materialOf(factory, 'env.road'),
    );
    const ground = new Mesh(
      buildStripGeometry(path, path.from, path.to, opts.step, opts.groundHalfWidth, -0.02),
      materials?.ground ?? materialOf(factory, 'env.snow-ground'),
    );
    this.meshes = [ground, road];
    this.objects = this.meshes;
  }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose();
  }
}
