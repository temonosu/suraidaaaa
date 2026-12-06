import { Matrix4, Vector3, type Mesh, type Object3D } from 'three';

/** 配列の値（範囲外は 0） */
const at = (a: Float32Array, i: number): number => a[i] ?? 0;

/**
 * 雪に埋もれた物の跡（imprint.ts）を作るための三角形。
 * root の中の見えるメッシュの三角形を、frame の空間で集める（骨格付きのモデルは今の姿勢で変形した形）。
 * 呼ぶ前に root の行列を更新しておく
 */
export function collectTriangles(root: Object3D, frame: Object3D): Float32Array {
  const toFrame = new Matrix4().copy(frame.matrixWorld).invert();
  const m = new Matrix4();
  const v = new Vector3();
  const parts: Float32Array[] = [];
  root.traverseVisible((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    m.multiplyMatrices(toFrame, mesh.matrixWorld);
    const verts = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(m);
      verts[i * 3] = v.x;
      verts[i * 3 + 1] = v.y;
      verts[i * 3 + 2] = v.z;
    }
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : pos.count;
    const tris = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const vi = index ? index.getX(k) : k;
      tris[k * 3] = at(verts, vi * 3);
      tris[k * 3 + 1] = at(verts, vi * 3 + 1);
      tris[k * 3 + 2] = at(verts, vi * 3 + 2);
    }
    parts.push(tris);
  });
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
