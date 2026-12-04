import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MeshToonMaterial, BufferGeometry } from 'three';
import type { MaterialCache } from './materials.ts';
import type { PartShape, PartSpec } from './placeholderSpecs.ts';

/** 1つのアセットを構成する、マテリアルごとにまとめたジオメトリ */
export interface ModelPart {
  readonly geometry: BufferGeometry;
  readonly material: MeshToonMaterial;
}

/** 円柱・円錐の分割数。4 の倍数にして、バウンディングボックスが半径どおりになるようにする */
const RADIAL_SEGMENTS = 12;

function extrudeTriangle(points: readonly [number, number][], depth: number): BufferGeometry {
  const shape = new Shape();
  const [first, ...rest] = points;
  if (!first) throw new Error('三角形の頂点がありません');
  shape.moveTo(first[0], first[1]);
  for (const [x, y] of rest) shape.lineTo(x, y);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
}

/**
 * 形からジオメトリを作る。返すジオメトリは「底面の中心が原点」になるよう平行移動済み。
 */
export function createShapeGeometry(shape: PartShape): BufferGeometry {
  switch (shape.kind) {
    case 'box': {
      const [w, h, d] = shape.size;
      return new BoxGeometry(w, h, d).translate(0, h / 2, 0);
    }
    case 'cylinder': {
      const g = new CylinderGeometry(shape.radius, shape.radius, shape.height, RADIAL_SEGMENTS);
      const axis = shape.axis ?? 'y';
      if (axis === 'y') return g.translate(0, shape.height / 2, 0);
      // 横向きの円柱は、底面（円の下端）を y=0 にする
      if (axis === 'z') g.rotateX(Math.PI / 2);
      else g.rotateZ(Math.PI / 2);
      return g.translate(0, shape.radius, 0);
    }
    case 'cone':
      return new ConeGeometry(shape.radius, shape.height, RADIAL_SEGMENTS).translate(
        0,
        shape.height / 2,
        0,
      );
    case 'capsule': {
      const straight = Math.max(shape.length - shape.radius * 2, 0);
      return new CapsuleGeometry(shape.radius, straight, 4, RADIAL_SEGMENTS).translate(
        0,
        shape.length / 2,
        0,
      );
    }
    case 'sphere':
      return new SphereGeometry(shape.radius, RADIAL_SEGMENTS, 8).translate(0, shape.radius, 0);
    case 'plane':
      // PlaneGeometry は XY 平面なので、寝かせて XZ 平面にする（表は +Y）
      return new PlaneGeometry(shape.width, shape.depth).rotateX(-Math.PI / 2);
    case 'wedge': {
      const [w, h, d] = shape.size;
      // 断面（形の x = −Z、y = Y）を X 方向に押し出す。rotateY(+90°) で (x, y, z) → (z, y, −x)
      const g = extrudeTriangle(
        [
          [-d / 2, 0],
          [d / 2, 0],
          [d / 2, h],
        ],
        w,
      );
      return g.rotateY(Math.PI / 2).translate(-w / 2, 0, 0);
    }
    case 'prism': {
      const [w, h, d] = shape.size;
      const g = extrudeTriangle(
        [
          [-w / 2, 0],
          [w / 2, 0],
          [0, h],
        ],
        d,
      );
      return g.translate(0, 0, -d / 2);
    }
  }
}

const tmpEuler = new Euler();
const tmpQuat = new Quaternion();
const tmpPos = new Vector3();
const UNIT = new Vector3(1, 1, 1);

/** パーツの位置と回転を適用したジオメトリを作る */
export function createPartGeometry(part: PartSpec): BufferGeometry {
  const geometry = createShapeGeometry(part.shape);
  const [rx, ry, rz] = part.rotation ?? [0, 0, 0];
  const [px, py, pz] = part.position ?? [0, 0, 0];
  const matrix = new Matrix4().compose(
    tmpPos.set(px, py, pz),
    tmpQuat.setFromEuler(tmpEuler.set(rx, ry, rz)),
    UNIT,
  );
  geometry.applyMatrix4(matrix);
  // 種類の違うジオメトリをまとめられるよう、インデックスなしに揃え、グループも消す
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.clearGroups();
  return flat;
}

/**
 * パーツ一覧から、マテリアル（色）ごとに1つにまとめたジオメトリを作る（REQ-SETUP-15）。
 * アセット1つあたりのドローコールは、使っている色の数だけになる。
 */
export function buildPlaceholderParts(
  parts: readonly PartSpec[],
  materials: MaterialCache,
): ModelPart[] {
  const groups = new Map<MeshToonMaterial, BufferGeometry[]>();
  for (const part of parts) {
    const material = materials.get(part.color, part.emissive ?? false);
    const list = groups.get(material) ?? [];
    list.push(createPartGeometry(part));
    groups.set(material, list);
  }
  const result: ModelPart[] = [];
  for (const [material, geometries] of groups) {
    const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    if (!merged) throw new Error(`ジオメトリをまとめられませんでした: ${material.name}`);
    if (geometries.length > 1) for (const g of geometries) g.dispose();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    result.push({ geometry: merged, material });
  }
  return result;
}
