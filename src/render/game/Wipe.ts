import {
  Euler,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { WipeTuning } from '../../config/tuning.ts';

/** ワイプに描く物を入れる three のレイヤー（007 REQ-FLOW-11） */
export const WIPE_LAYER = 1;

/** ワイプを描く範囲（キャンバスの左上からの CSS px） */
export interface WipeRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** three の setViewport / setScissor の値（左下からの CSS px） */
export function wipeViewport(
  rect: WipeRect,
  canvasHeight: number,
): { x: number; y: number; width: number; height: number } {
  return {
    x: rect.x,
    y: canvasHeight - rect.y - rect.height,
    width: rect.width,
    height: rect.height,
  };
}

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** ソリの「坂の向き」（操作による傾き・振り出し・トリックの回転は含まない） */
export interface WipeSlope {
  /** 道の向き（rad。011） */
  readonly heading: number;
  /** 前後の傾き（rad。SledView と同じ atan(勾配)。下り坂で負） */
  readonly pitch: number;
  /** 横の傾き（rad。SledView と同じ atan(バンク)） */
  readonly bank: number;
}

const euler = new Euler();

/** 坂の向きの回転（SledView の回転から、操作の傾きを除いたもの） */
export function slopeQuaternion(s: WipeSlope, out: Quaternion): Quaternion {
  return out.setFromEuler(euler.set(s.pitch, -s.heading, s.bank, 'YXZ'));
}

const q = new Quaternion();
const off = new Vector3();

/**
 * ワイプのカメラの位置・見る点・上の向き（純粋）。坂の向きの空間で、ソリの原点の前方 distance、
 * 高さ height に置き、乗り手の頭（顔の中心）を見る。頭が分からなければ lookHeight の高さを見る
 */
export function wipeCameraPose(
  sled: Point,
  slope: WipeSlope,
  head: Point | null,
  t: WipeTuning,
  pos: Vector3,
  look: Vector3,
  up: Vector3,
): void {
  slopeQuaternion(slope, q);
  // ソリの正面は −Z
  off.set(0, t.height, -t.distance).applyQuaternion(q);
  pos.set(sled.x + off.x, sled.y + off.y, sled.z + off.z);
  up.set(0, 1, 0).applyQuaternion(q);
  if (head) {
    look.set(head.x, head.y, head.z).addScaledVector(up, t.faceLift);
  } else {
    look.set(sled.x, sled.y, sled.z).addScaledVector(up, t.lookHeight);
  }
}

/**
 * 乗り手とソリを前から映す小窓（007 REQ-FLOW-11）。
 * 同じ renderer で、画面を描いたあとに枠の内側だけへ描く。ワイプのカメラはレイヤー WIPE_LAYER だけを見る
 */
export class Wipe {
  readonly camera: PerspectiveCamera;
  private readonly t: WipeTuning;
  private rect: WipeRect | null = null;
  /** ソリの原点からの位置・見る点（ソリに対して滑らかにする。ワールドで追うと速いときに置いていかれる） */
  private readonly pos = new Vector3();
  private readonly look = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly toPos = new Vector3();
  private readonly toLook = new Vector3();
  private readonly toUp = new Vector3();
  private placed = false;

  constructor(t: WipeTuning) {
    this.t = t;
    this.camera = new PerspectiveCamera(t.fov, 0.8, 0.05, 300);
    this.camera.layers.set(WIPE_LAYER);
  }

  /** 物（と子）をワイプにも描くようにする */
  static include(...objects: Object3D[]): void {
    for (const o of objects) o.traverse((n) => n.layers.enable(WIPE_LAYER));
  }

  /** 描く範囲。null なら描かない */
  setRect(rect: WipeRect | null): void {
    this.rect = rect && rect.width > 0 && rect.height > 0 ? rect : null;
  }

  get visible(): boolean {
    return this.rect !== null;
  }

  /** 次の update でカメラをすぐ目標に置く（ステージのやり直し） */
  reset(): void {
    this.placed = false;
  }

  /**
   * 描画フレームごとに呼ぶ。sled はソリの原点（ワールド）、slope は坂の向き、
   * head は乗り手の頭の骨の位置（ワールド。分からなければ null）、dt は実時間（s）
   */
  update(sled: Point, slope: WipeSlope, head: Point | null, dt: number): void {
    wipeCameraPose(sled, slope, head, this.t, this.toPos, this.toLook, this.toUp);
    this.toPos.set(this.toPos.x - sled.x, this.toPos.y - sled.y, this.toPos.z - sled.z);
    this.toLook.set(this.toLook.x - sled.x, this.toLook.y - sled.y, this.toLook.z - sled.z);
    if (!this.placed || !(dt > 0)) {
      this.pos.copy(this.toPos);
      this.look.copy(this.toLook);
      this.up.copy(this.toUp);
      this.placed = true;
    } else {
      const k = 1 - Math.exp(-dt / Math.max(this.t.follow, 1e-3));
      this.pos.lerp(this.toPos, k);
      this.look.lerp(this.toLook, k);
      this.up.lerp(this.toUp, k).normalize();
    }
    const cam = this.camera;
    cam.position.set(sled.x + this.pos.x, sled.y + this.pos.y, sled.z + this.pos.z);
    cam.up.copy(this.up);
    this.toLook.set(sled.x + this.look.x, sled.y + this.look.y, sled.z + this.look.z);
    cam.lookAt(this.toLook);
    if (cam.fov !== this.t.fov) {
      cam.fov = this.t.fov;
      cam.updateProjectionMatrix();
    }
  }

  /** 画面（null の描き先）の枠の内側へ描く。描き先・ビューポート・シザーは元に戻す */
  draw(renderer: WebGLRenderer, scene: Scene, canvasWidth: number, canvasHeight: number): void {
    const r = this.rect;
    if (!r) return;
    const cam = this.camera;
    const aspect = r.width / r.height;
    if (cam.aspect !== aspect) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
    const v = wipeViewport(r, canvasHeight);
    renderer.setRenderTarget(null);
    renderer.setViewport(v.x, v.y, v.width, v.height);
    renderer.setScissor(v.x, v.y, v.width, v.height);
    renderer.setScissorTest(true);
    try {
      renderer.render(scene, cam);
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, canvasWidth, canvasHeight);
    }
  }
}
