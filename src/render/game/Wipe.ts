import { PerspectiveCamera, Vector3, type Object3D, type Scene, type WebGLRenderer } from 'three';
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

/**
 * ワイプのカメラの位置と見る点（純粋）。ソリの原点から、道の向き（heading）の前方 distance、
 * 高さ height に置き、ソリの lookHeight の高さを見る。ソリの傾きはカメラに入れない
 */
export function wipeCameraPose(
  sled: Point,
  heading: number,
  t: WipeTuning,
  pos: Vector3,
  look: Vector3,
): void {
  // ソリの正面（−Z）を道の向きで回した向き（SledView のヨー −heading と同じ）
  const fx = Math.sin(heading);
  const fz = -Math.cos(heading);
  pos.set(sled.x + fx * t.distance, sled.y + t.height, sled.z + fz * t.distance);
  look.set(sled.x, sled.y + t.lookHeight, sled.z);
}

/**
 * 乗り手とソリを前から映す小窓（007 REQ-FLOW-11）。
 * 同じ renderer で、画面を描いたあとに枠の内側だけへ描く。ワイプのカメラはレイヤー WIPE_LAYER だけを見る
 */
export class Wipe {
  readonly camera: PerspectiveCamera;
  private readonly t: WipeTuning;
  private rect: WipeRect | null = null;
  private readonly pos = new Vector3();
  private readonly look = new Vector3();
  private readonly toPos = new Vector3();
  private readonly toLook = new Vector3();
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

  /** 描画フレームごとに呼ぶ。sled はソリの原点（ワールド）、dt は実時間（s） */
  update(sled: Point, heading: number, dt: number): void {
    wipeCameraPose(sled, heading, this.t, this.toPos, this.toLook);
    if (!this.placed || !(dt > 0)) {
      this.pos.copy(this.toPos);
      this.look.copy(this.toLook);
      this.placed = true;
    } else {
      const k = 1 - Math.exp(-dt / Math.max(this.t.follow, 1e-3));
      this.pos.lerp(this.toPos, k);
      this.look.lerp(this.toLook, k);
    }
    const cam = this.camera;
    cam.position.copy(this.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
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
