import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  FloatType,
  type IUniform,
  LinearFilter,
  MeshLambertMaterial,
  Mesh,
  NearestFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
} from 'three';
import type { SnowTuning } from '../../config/tuning.ts';
import type { CoursePath, PathSample } from '../../sim/stage/course.ts';
import type { SnowUniforms } from './snowCover.ts';
import { applySnowSurface } from './snowSurface.ts';
import type { RoadReliefSampler } from './relief.ts';
import type { PlacedImprint } from './imprint.ts';
import { SnowField, type SnowTrackInput } from './snowField.ts';

/**
 * 近くの路面（REQ-SNOW-06）とソリの跡（REQ-SNOW-03）。012 design「近くの路面の形」「ソリの跡：動的なハイトマップ」。
 * ソリの後ろから前方までの道路を細かい格子で覆い、頂点シェーダーで雪の高さだけ動かす。
 * 頂点の属性は変えず、行ごとの中心・向き・勾配をテクスチャで渡す。
 * ソリの跡は SnowField（動的圧雪の R・G）に毎フレーム描き込み、8bit の RGBA テクスチャの書き換えた行だけを送る。
 */
export class NearSnow {
  readonly object: Mesh;
  private readonly t: SnowTuning;
  private readonly snow: SnowUniforms;
  private readonly roadHalfWidth: number;
  private field: SnowField;
  private fieldTex: DataTexture;
  private fieldBytes = new Uint8Array(4);
  private readonly sample: PathSample = { x: 0, y: 0, z: 0, heading: 0, grade: 0 };
  private readonly uniforms: Record<string, IUniform>;
  private rows = 0;
  private rowStep = 0;
  private data = new Float32Array(4);
  private texture: DataTexture;
  private start = Number.NaN;
  private path: CoursePath | null = null;
  private relief: RoadReliefSampler | null = null;
  private gridKey = '';
  private fieldKey = '';
  /** 雪に埋もれた物の跡（タイトル。007 REQ-FLOW-01）と、最後に描き込んだ動的圧雪 */
  private imprints: readonly PlacedImprint[] | null = null;
  private stampedField: SnowField | null = null;
  private stampedGeneration = -1;

  constructor(snow: SnowUniforms, t: SnowTuning, roadHalfWidth: number) {
    this.snow = snow;
    this.t = t;
    this.roadHalfWidth = roadHalfWidth;
    snow.uNearHalf.value = roadHalfWidth;
    this.field = new SnowField(roadHalfWidth, t);
    this.texture = new DataTexture(this.data, 1, 1);
    this.fieldTex = new DataTexture(this.fieldBytes, 1, 1);
    this.uniforms = {
      uNearRows: { value: this.texture },
      uNearStep: { value: 0 },
      uNearRowCount: { value: 1 },
      uNearFade: { value: 0 },
      uRoadHalf: { value: roadHalfWidth },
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

  /** 動的圧雪と、そのテクスチャ（8bit の RGBA、線形補間、縦は繰り返し。WebGL1 でも使える形式）を作る */
  private buildField(key: string): void {
    this.fieldKey = key;
    const f = new SnowField(this.roadHalfWidth, this.t);
    this.field = f;
    this.fieldTex.dispose();
    this.fieldBytes = new Uint8Array(f.cols * f.rows * 4);
    const tex = new DataTexture(this.fieldBytes, f.cols, f.rows, RGBAFormat, UnsignedByteType);
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = RepeatWrapping;
    tex.generateMipmaps = false;
    this.fieldTex = tex;
    this.snow.uSnowField.value = tex;
    this.snow.uFieldInfo.value.set(this.roadHalfWidth, f.rows * f.cellS, f.cellX, f.cellS);
    this.uploadField();
  }

  /** 動的圧雪の書き換えた行を 8bit に直し、行ごとの部分更新で送る（全部のときは全体を送る） */
  private uploadField(): void {
    const f = this.field;
    const tex = this.fieldTex;
    const rowBytes = f.cols * 4;
    if (f.allDirty) {
      for (let ring = 0; ring < f.rows; ring++) f.writeRowBytes(ring, this.fieldBytes);
      tex.clearUpdateRanges();
      tex.needsUpdate = true;
    } else {
      const rows = f.dirtyRows();
      if (rows.length === 0) return;
      for (const ring of rows) {
        f.writeRowBytes(ring, this.fieldBytes);
        tex.addUpdateRange(ring * rowBytes, rowBytes);
      }
      tex.needsUpdate = true;
    }
    f.markClean();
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
    (this.uniforms.uNearRowCount as IUniform<number>).value = this.rows;
    this.start = Number.NaN;
  }

  /**
   * 雪に埋もれた物の跡（タイトルの 4 人とソリ。007 REQ-FLOW-01）。null で描かない。
   * 同じ配列のままなら描き直さない（動的圧雪が消されたときだけ描き直す）
   */
  setImprints(list: readonly PlacedImprint[] | null): void {
    if (list === this.imprints) return;
    this.imprints = list;
    this.stampedField = null;
  }

  /** 新しいプレイで、ソリの跡を消す */
  clear(): void {
    this.field.clear();
    this.uploadField();
  }

  /**
   * 毎フレーム呼ぶ。s と x はソリの道に沿った距離と横位置（道の中心から）。dt は実時間（回復の速さ）。
   * 道の分岐では、まだ通っていない所の近くの路面を uFork・uNearSide の広がりだけずらす（liveShift）。
   * 通った所は、通ったときのずらし量に固定する（SnowField の行ごとの値。011 REQ-COURSE-12）
   */
  update(
    path: CoursePath,
    s: number,
    x: number,
    grounded: boolean,
    dt: number,
    relief: RoadReliefSampler | null = null,
    extras?: readonly SnowTrackInput[],
  ): void {
    // 行は道に沿った距離 k × rowStep に揃える（頂点が雪の模様の上を滑らないように）
    const start = Math.floor((s - this.t.nearBack) / this.rowStep);
    if (start !== this.start || path !== this.path || relief !== this.relief) {
      this.start = start;
      this.path = path;
      this.relief = relief;
      const rows = this.rows;
      const p = this.sample;
      for (let r = 0; r < rows; r++) {
        const rs = (start + r) * this.rowStep;
        path.sample(rs, p);
        const o = r * 4;
        this.data[o] = p.x;
        // 道路の雪のうねりと横の傾き（REQ-SNOW-09）
        this.data[o + 1] = p.y + (relief ? relief.base(rs) : 0);
        this.data[o + 2] = p.z;
        this.data[o + 3] = p.heading;
        this.data[(rows + r) * 4] = p.grade;
        this.data[(rows + r) * 4 + 1] = relief ? relief.tilt(rs) : 0;
      }
      this.texture.needsUpdate = true;
      this.snow.uNearFrom.value = start * this.rowStep;
      this.snow.uNearTo.value = (start + rows - 1) * this.rowStep;
    }

    // ソリの跡：動的圧雪に描き込んで送る（プレイヤー＋近傍の敵 NPC）
    this.field.update(dt, s, x, grounded, extras, this.liveShift);
    const f = this.field;
    if (this.imprints && (this.stampedField !== f || this.stampedGeneration !== f.generation)) {
      for (const p of this.imprints) {
        f.pressImprint(p.imprint, p.s, p.x, p.yaw, this.t.snowDepth, this.t.rimStrength);
      }
      this.stampedField = f;
      this.stampedGeneration = f.generation;
    }
    this.uploadField();
    const win = this.field.window();
    this.snow.uFieldWindow.value.set(win ? win.from : 1, win ? win.to : 0);
    const fixedTo = f.fixedTo();
    this.snow.uFieldFixedTo.value = Number.isFinite(fixedTo) ? fixedTo : -1e9;
    (this.uniforms.uSledPos as IUniform<Vector2>).value.set(s, x);
  }

  /** ソリの下の沈み込みの深さ（m。x は道の中心からの横位置）。ソリを押し固めた雪に沈めて描くのに使う（REQ-SNOW-03） */
  depthUnder(s: number, x: number): number {
    return this.field.depthAt(x, s) * this.t.snowDepth;
  }

  /**
   * まだ通っていない所の、近くの路面の横のずらし量（m）。シェーダーの nearShift と同じ式
   * （uFork の分岐で、uNearSide の側の道の中心。011 REQ-COURSE-12）
   */
  readonly liveShift = (s: number): number => {
    const [from, to, approach, max] = this.snow.uFork.value.toArray();
    if (max <= 0) return 0;
    const sm = (u: number): number => {
      const v = Math.min(Math.max(u, 0), 1);
      return v * v * (3 - 2 * v);
    };
    return (
      this.snow.uNearSide.value *
      max *
      (sm((s - from) / approach) - sm((s - (to - approach)) / approach))
    );
  };

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as MeshLambertMaterial).dispose();
    this.texture.dispose();
    this.fieldTex.dispose();
  }
}
