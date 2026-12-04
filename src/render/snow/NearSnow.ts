import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  type IUniform,
  MeshLambertMaterial,
  Mesh,
  NearestFilter,
  RGBAFormat,
  Vector2,
} from 'three';
import type { SnowTuning } from '../../config/tuning.ts';
import type { CoursePath, PathSample } from '../../sim/stage/course.ts';
import type { SnowUniforms } from './snowCover.ts';
import { applySnowSurface } from './snowSurface.ts';
import { sampleTrail, TRAIL_SAMPLES, TrailPoints } from './trail.ts';

/**
 * 近くの路面（REQ-SNOW-06）とソリの溝（REQ-SNOW-03）。012 design「近くの路面の形」「ソリの跡」。
 * ソリの後ろから前方までの道路を細かい格子で覆い、頂点シェーダーで雪の高さだけ動かす。
 * 頂点の属性は変えず、行ごとの中心・向き・勾配をテクスチャで渡す。
 */
export class NearSnow {
  readonly object: Mesh;
  private readonly t: SnowTuning;
  private readonly snow: SnowUniforms;
  private readonly roadHalfWidth: number;
  private readonly trail: TrailPoints;
  private readonly trailBuf = new Float32Array(TRAIL_SAMPLES * 2);
  private readonly sample: PathSample = { x: 0, y: 0, z: 0, heading: 0, grade: 0 };
  private readonly uniforms: Record<string, IUniform>;
  private rows = 0;
  private rowStep = 0;
  private data = new Float32Array(4);
  private texture: DataTexture;
  private start = Number.NaN;
  private path: CoursePath | null = null;
  private gridKey = '';

  constructor(snow: SnowUniforms, t: SnowTuning, roadHalfWidth: number) {
    this.snow = snow;
    this.t = t;
    this.roadHalfWidth = roadHalfWidth;
    this.trail = new TrailPoints(t.trailSpacing, t.trailLength);
    this.texture = new DataTexture(this.data, 1, 1);
    this.uniforms = {
      uNearRows: { value: this.texture },
      uNearStep: { value: 0 },
      uNearFade: { value: 0 },
      uRoadHalf: { value: roadHalfWidth },
      uTrail: { value: this.trailBuf },
      uTrailFrom: { value: -1e9 },
      uTrailStep: { value: 1 },
      uSledPos: { value: new Vector2(-1e9, 0) },
      uGrooveDepth: { value: 0 },
      uGrooveWidth: { value: 0 },
      uGrooveRidge: { value: 0 },
      uRunnerOffset: { value: 0 },
    };
    const material = applySnowSurface(new MeshLambertMaterial(), 'near', snow, this.uniforms);
    this.object = new Mesh(new BufferGeometry(), material);
    this.object.frustumCulled = false;
    this.object.matrixAutoUpdate = false;
    this.sync();
  }

  /** 調整値を反映する。格子の大きさが変わったら作り直す */
  sync(): void {
    const t = this.t;
    const u = this.uniforms;
    (u.uNearFade as IUniform<number>).value = t.nearFade;
    (u.uGrooveDepth as IUniform<number>).value = t.grooveDepth;
    (u.uGrooveWidth as IUniform<number>).value = t.grooveWidth;
    (u.uGrooveRidge as IUniform<number>).value = t.grooveRidge;
    (u.uRunnerOffset as IUniform<number>).value = t.runnerOffset;
    const key = [t.nearBack, t.nearAhead, t.nearRowStep, t.nearColStep].join();
    if (key !== this.gridKey) this.build(key);
  }

  private build(key: string): void {
    const t = this.t;
    this.gridKey = key;
    const half = this.roadHalfWidth;
    const cols = Math.max(2, Math.round((half * 2) / t.nearColStep) + 1);
    const colStep = (half * 2) / (cols - 1);
    this.rowStep = t.nearRowStep;
    this.rows = Math.max(2, Math.ceil((t.nearBack + t.nearAhead) / t.nearRowStep) + 1);
    const n = this.rows * cols;
    const cell = new Float32Array(n * 2);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = r * cols + c;
        cell[v * 2] = -half + c * colStep;
        cell[v * 2 + 1] = r;
      }
    }
    const index: number[] = [];
    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        // 上から見て反時計回り（道に沿って進む向きが -z のとき、右が +x）
        index.push(a, b, d, b, e, d);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('nearCell', new BufferAttribute(cell, 2));
    g.setIndex(index);
    this.object.geometry.dispose();
    this.object.geometry = g;

    this.texture.dispose();
    this.data = new Float32Array(this.rows * 2 * 4);
    this.texture = new DataTexture(this.data, this.rows, 2, RGBAFormat, FloatType);
    this.texture.minFilter = NearestFilter;
    this.texture.magFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    (this.uniforms.uNearRows as IUniform<DataTexture>).value = this.texture;
    (this.uniforms.uNearStep as IUniform<number>).value = this.rowStep;
    this.start = Number.NaN;
  }

  /** 新しいプレイで、ソリの溝を消す */
  clear(): void {
    this.trail.clear();
  }

  /** 毎フレーム呼ぶ。s と x はソリの道に沿った距離と横位置 */
  update(path: CoursePath, s: number, x: number, grounded: boolean): void {
    // 行は道に沿った距離 k × rowStep に揃える（頂点が雪の模様の上を滑らないように）
    const start = Math.floor((s - this.t.nearBack) / this.rowStep);
    if (start !== this.start || path !== this.path) {
      this.start = start;
      this.path = path;
      const rows = this.rows;
      const p = this.sample;
      for (let r = 0; r < rows; r++) {
        path.sample((start + r) * this.rowStep, p);
        const o = r * 4;
        this.data[o] = p.x;
        this.data[o + 1] = p.y;
        this.data[o + 2] = p.z;
        this.data[o + 3] = p.heading;
        this.data[(rows + r) * 4] = p.grade;
      }
      this.texture.needsUpdate = true;
      this.snow.uNearFrom.value = start * this.rowStep;
      this.snow.uNearTo.value = (start + rows - 1) * this.rowStep;
    }

    // ソリの溝の表
    const len = this.t.trailLength;
    this.trail.update(s, x, grounded);
    const step = len / (TRAIL_SAMPLES - 1);
    sampleTrail(this.trail, s, x, grounded, s - len, step, this.trailBuf);
    (this.uniforms.uTrailFrom as IUniform<number>).value = s - len;
    (this.uniforms.uTrailStep as IUniform<number>).value = step;
    (this.uniforms.uSledPos as IUniform<Vector2>).value.set(s, x);
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as MeshLambertMaterial).dispose();
    this.texture.dispose();
  }
}
