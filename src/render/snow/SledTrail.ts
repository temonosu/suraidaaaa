import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import type { SnowTuning } from '../../config/tuning.ts';
import type { CoursePath } from '../../sim/stage/course.ts';
import { TrailPoints } from './trail.ts';

/** 跡を道路から浮かせる高さ（m） */
const LIFT = 0.015;
/** 途切れの継ぎ目に使う行の上限 */
const MAX_BREAK_ROWS = 8;
/** 跡の溝の色（雪の影の青み） */
const GROOVE = [0.62, 0.7, 0.82] as const;

/**
 * ソリの跡（REQ-SNOW-03）。Mesh 1つに、2本の滑走部の帯を描く。
 * 頂点とインデックスは最大数で先に確保し、drawRange で描く数を変える。
 */
export class SledTrail {
  readonly object: Object3D;
  private readonly mesh: Mesh;
  private readonly points: TrailPoints;
  private readonly t: SnowTuning;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly maxRows: number;
  private readonly p = { x: 0, y: 0, z: 0 };

  constructor(t: SnowTuning) {
    this.t = t;
    this.points = new TrailPoints(t.trailSpacing, t.trailLength);
    // 記録した点 + 今のソリの位置 + 途切れの継ぎ目（途切れ1つで1行。跡の長さの中のジャンプは数回まで）
    this.maxRows = this.points.capacity + 1 + MAX_BREAK_ROWS;
    // 1行 = 滑走部2本 × 左右2頂点
    this.pos = new Float32Array(this.maxRows * 4 * 3);
    this.col = new Float32Array(this.maxRows * 4 * 4);
    const index: number[] = [];
    for (let r = 0; r < this.maxRows - 1; r++) {
      for (let k = 0; k < 2; k++) {
        const a = r * 4 + k * 2;
        const b = a + 1;
        const c = a + 4;
        const d = a + 5;
        index.push(a, b, c, b, d, c);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 4));
    g.setIndex(index);
    g.setDrawRange(0, 0);
    this.mesh = new Mesh(
      g,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.object = this.mesh;
  }

  clear(): void {
    this.points.clear();
    this.mesh.geometry.setDrawRange(0, 0);
  }

  /**
   * @param s ソリの道に沿った距離、x 横位置、grounded 地面にいるか
   */
  update(path: CoursePath, s: number, x: number, grounded: boolean): void {
    const { points, t } = this;
    points.update(s, x, grounded);
    let row = 0;
    const write = (ps: number, px: number, alpha: number): void => {
      if (row >= this.maxRows) return;
      for (let k = 0; k < 2; k++) {
        const runner = px + (k === 0 ? -1 : 1) * t.runnerOffset;
        for (let e = 0; e < 2; e++) {
          const v = row * 4 + k * 2 + e;
          path.toWorld(ps, runner + (e === 0 ? -1 : 1) * t.trailWidth * 0.5, LIFT, this.p);
          this.pos[v * 3] = this.p.x;
          this.pos[v * 3 + 1] = this.p.y;
          this.pos[v * 3 + 2] = this.p.z;
          this.col[v * 4] = GROOVE[0];
          this.col[v * 4 + 1] = GROOVE[1];
          this.col[v * 4 + 2] = GROOVE[2];
          this.col[v * 4 + 3] = alpha;
        }
      }
      row += 1;
    };
    for (let i = 0; i < points.count; i++) {
      const pt = points.at(i);
      const age = Math.min(Math.max((s - pt.s) / t.trailLength, 0), 1);
      if (pt.brk && i > 0) {
        // 途切れ：前の線の終わりに透明な行を足し、着地点まで透明な面でつなぐ（見えない）
        const prev = points.at(i - 1);
        write(prev.s, prev.x, 0);
      }
      write(pt.s, pt.x, pt.brk ? 0 : t.trailOpacity * (1 - age));
    }
    if (grounded && points.count > 0) write(s, x, t.trailOpacity);
    const g = this.mesh.geometry;
    g.setDrawRange(0, Math.max(row - 1, 0) * 12);
    (g.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as BufferAttribute).needsUpdate = true;
  }
}
