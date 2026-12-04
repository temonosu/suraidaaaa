import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  MeshLambertMaterial,
  Mesh,
  NearestFilter,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  Vector2,
  Vector4,
} from 'three';
import type { SnowTuning } from '../../config/tuning.ts';
import type { CoursePath, PathSample } from '../../sim/stage/course.ts';
import type { SnowUniforms } from './snowCover.ts';
import { applySnowSurface } from './snowSurface.ts';
import { SnowField } from './snowField.ts';

/**
 * 近くの路面（REQ-SNOW-06）とソリの跡（REQ-SNOW-03）。012 design「近くの路面の形」「ソリの跡：動的なハイトマップ」。
 * ソリの後ろから前方までの道路を細かい格子で覆い、頂点シェーダーで雪の高さだけ動かす。
 * 頂点の属性は変えず、行ごとの中心・向き・勾配をテクスチャで渡す。
 * ソリの跡は SnowField（動的なハイトマップ）に毎フレーム書き込み、半精度のテクスチャで渡す。
 */
export class NearSnow {
  readonly object: Mesh;
  private readonly t: SnowTuning;
  private readonly snow: SnowUniforms;
  private readonly roadHalfWidth: number;
  private field: SnowField;
  private fieldTex: DataTexture;
  private fieldHalf = new Uint16Array(4);
  private readonly sample: PathSample = { x: 0, y: 0, z: 0, heading: 0, grade: 0 };
  private readonly uniforms: Record<string, IUniform>;
  private rows = 0;
  private rowStep = 0;
  private data = new Float32Array(4);
  private texture: DataTexture;
  private start = Number.NaN;
  private path: CoursePath | null = null;
  private gridKey = '';
  private fieldKey = '';

  constructor(snow: SnowUniforms, t: SnowTuning, roadHalfWidth: number) {
    this.snow = snow;
    this.t = t;
    this.roadHalfWidth = roadHalfWidth;
    this.field = new SnowField(roadHalfWidth, t);
    this.texture = new DataTexture(this.data, 1, 1);
    this.fieldTex = new DataTexture(this.fieldHalf, 1, 1);
    this.uniforms = {
      uNearRows: { value: this.texture },
      uNearStep: { value: 0 },
      uNearFade: { value: 0 },
      uRoadHalf: { value: roadHalfWidth },
      uSnowField: { value: this.fieldTex },
      uFieldInfo: { value: new Vector4() },
      uFieldWindow: { value: new Vector2(1, 0) },
      uSledPos: { value: new Vector2(-1e9, 0) },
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
    const key = [t.nearBack, t.nearAhead, t.nearRowStep, t.nearColStep].join();
    if (key !== this.gridKey) this.build(key);
    const fieldKey = [t.fieldCols, t.fieldRows, t.fieldCellS].join();
    if (fieldKey !== this.fieldKey) this.buildField(fieldKey);
  }

  /** ハイトマップと、そのテクスチャ（R16F、線形補間、縦は繰り返し）を作る */
  private buildField(key: string): void {
    this.fieldKey = key;
    const f = new SnowField(this.roadHalfWidth, this.t);
    this.field = f;
    this.fieldTex.dispose();
    this.fieldHalf = new Uint16Array(f.cols * f.rows);
    const tex = new DataTexture(this.fieldHalf, f.cols, f.rows, RedFormat, HalfFloatType);
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = RepeatWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.fieldTex = tex;
    (this.uniforms.uSnowField as IUniform<DataTexture>).value = tex;
    (this.uniforms.uFieldInfo as IUniform<Vector4>).value.set(
      this.roadHalfWidth,
      f.rows * f.cellS,
      f.cellX,
      f.cellS,
    );
  }

  /** ハイトマップの書き換えた行を半精度に直して送る */
  private uploadField(): void {
    const f = this.field;
    if (f.dirtyFrom > f.dirtyTo) return;
    const all =
      !Number.isFinite(f.dirtyFrom) ||
      !Number.isFinite(f.dirtyTo) ||
      f.dirtyTo - f.dirtyFrom + 1 >= f.rows;
    const from = all ? 0 : f.dirtyFrom;
    const to = all ? f.rows - 1 : f.dirtyTo;
    for (let abs = from; abs <= to; abs++) {
      const o = (all ? abs : f.ringRow(abs)) * f.cols;
      for (let c = 0; c < f.cols; c++) {
        this.fieldHalf[o + c] = DataUtils.toHalfFloat(f.data[o + c] as number);
      }
    }
    f.markClean();
    this.fieldTex.needsUpdate = true;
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

  /** 新しいプレイで、ソリの跡を消す */
  clear(): void {
    this.field.clear();
    this.uploadField();
  }

  /** 毎フレーム呼ぶ。s と x はソリの道に沿った距離と横位置。dt は実時間（崩れの速さ） */
  update(path: CoursePath, s: number, x: number, grounded: boolean, dt: number): void {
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

    // ソリの跡：ハイトマップに書き込んで送る
    this.field.update(dt, s, x, grounded);
    this.uploadField();
    const win = this.field.window();
    (this.uniforms.uFieldWindow as IUniform<Vector2>).value.set(
      win ? win.from : 1,
      win ? win.to : 0,
    );
    (this.uniforms.uSledPos as IUniform<Vector2>).value.set(s, x);
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as MeshLambertMaterial).dispose();
    this.texture.dispose();
    this.fieldTex.dispose();
  }
}
