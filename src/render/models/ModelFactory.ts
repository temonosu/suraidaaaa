import type { BufferGeometry, Object3D } from 'three';
import {
  Box3,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
  type Vector3Like,
} from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS, isAssetId, type AssetId } from '../../config/assets.ts';
import { buildPlaceholderParts } from './buildPlaceholder.ts';
import { MaterialCache } from './materials.ts';
import { FALLBACK_SPEC, PLACEHOLDER_SPECS } from './placeholderSpecs.ts';

/** アセット1つ分の、描画に使うジオメトリとマテリアルの組 */
interface RenderPart {
  readonly geometry: BufferGeometry;
  readonly material: Material;
}

export interface CreateOptions {
  /** variableLength のアセットの Z 方向の長さ（m） */
  readonly length?: number;
}

/** 同じモデルを大量に置くためのインスタンス群 */
export interface InstancedModel {
  readonly object: Group;
  readonly count: number;
  setTransform(index: number, position: Vector3Like, rotationY?: number, scaleZ?: number): void;
  /** 回転や拡大を自由に指定する（跳ね飛ばしの演出など） */
  setMatrix(index: number, matrix: Matrix4): void;
  /** インスタンスの色合い（マテリアルの色に掛け合わせる） */
  setTint(index: number, color: number): void;
  /** 描くインスタンスの数（先頭から n 個。上限は作ったときの数） */
  setCount(n: number): void;
  /** setTransform / setTint の変更を GPU に送る */
  commit(): void;
}

export interface ModelFactory {
  /** glTF の読み込みを済ませる。失敗した ID は仮アセットに戻る（例外は投げない） */
  preload(ids: readonly AssetId[]): Promise<void>;
  /** 1つ分のモデル。ジオメトリとマテリアルは共有する */
  create(id: string, opts?: CreateOptions): Object3D;
  createInstanced(id: string, count: number): InstancedModel;
  /**
   * 骨格付きの glTF（SkinnedMesh を含む）の複製（002 REQ-SLED-23）。骨を動かせる。
   * glTF がない、骨格がない、読み込みに失敗したときは null
   */
  createSkinned(id: AssetId): Object3D | null;
  /** その ID が glTF で表示されるか（テストとデバッグ用） */
  isGltf(id: AssetId): boolean;
  /**
   * 長さ可変のアセットの、部品1つの長さ（m）。glTF は長さ 1 に揃えてあるので、
   * Z の拡大率 = 置く長さ。仮アセットと、長さ可変でないアセットは 1
   */
  moduleLength(id: AssetId): number;
}

export interface ModelFactoryDeps {
  /** アセットID → glb の URL（virtual:model-manifest） */
  readonly manifest: Readonly<Partial<Record<string, string>>>;
  readonly loadGltf: (url: string) => Promise<Object3D>;
  readonly warn: (message: string) => void;
  /**
   * マテリアルの差し替え（012 の積もった雪など）。applies が true の ID だけ、apply の結果を使う。
   * 元のマテリアルはほかの ID と共有されているので、apply は複製を返すこと。
   * apply は元のマテリアルごとに1回だけ呼ぶ
   */
  readonly decorate?: {
    applies(id: AssetId): boolean;
    apply(material: Material): Material;
  };
}

/** glTF のシーンから、ワールド変換を焼き込んだジオメトリとマテリアルの組を取り出す */
function extractGltfParts(root: Object3D): RenderPart[] {
  root.updateWorldMatrix(true, true);
  const parts: RenderPart[] = [];
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const geometry = (node.geometry as BufferGeometry).clone().applyMatrix4(node.matrixWorld);
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const material = materials[0] as Material | undefined;
    if (material) parts.push({ geometry, material });
  });
  return parts;
}

/**
 * 長さ可変のアセットの glTF を、長さ方向 Z・長さ 1・Z の中心 0 に揃える（001 design）。
 * 長さ方向が X で作られていれば（X の大きさ > Z の大きさ）、Y 軸まわりに 90 度回す。
 * @returns 揃える前の部品の長さ（m）
 */
export function normalizeLengthParts(geometries: readonly BufferGeometry[]): number {
  const box = new Box3();
  const each = new Box3();
  const measure = (): void => {
    box.makeEmpty();
    for (const g of geometries) {
      g.computeBoundingBox();
      if (g.boundingBox) box.union(each.copy(g.boundingBox));
    }
  };
  measure();
  if (box.isEmpty()) return 1;
  if (box.max.x - box.min.x > box.max.z - box.min.z) {
    for (const g of geometries) g.rotateY(Math.PI / 2);
    measure();
  }
  const length = box.max.z - box.min.z;
  if (!(length > 0)) return 1;
  const center = (box.max.z + box.min.z) / 2;
  for (const g of geometries) {
    g.translate(0, 0, -center);
    g.scale(1, 1, 1 / length);
    g.computeBoundingBox();
  }
  return length;
}

/**
 * アセットID から 3D モデルを作る（REQ-SETUP-15, REQ-SETUP-16）。
 * manifest に glb があればそれを使い、なければ（または読み込みに失敗したら）仮アセットを使う。
 */
export function createModelFactory(deps: ModelFactoryDeps): ModelFactory {
  const materials = new MaterialCache();
  const placeholderCache = new Map<string, RenderPart[]>();
  const gltfCache = new Map<AssetId, RenderPart[]>();
  const modules = new Map<AssetId, number>();
  /** 骨格付きの glTF の元のシーン（createSkinned で複製する） */
  const skinned = new Map<AssetId, Object3D>();

  function placeholderParts(id: string): RenderPart[] {
    let parts = placeholderCache.get(id);
    if (!parts) {
      let spec = isAssetId(id) ? PLACEHOLDER_SPECS[id] : undefined;
      if (!spec) {
        if (import.meta.env.DEV) deps.warn(`[ModelFactory] 未定義のアセットIDです: ${id}`);
        spec = FALLBACK_SPEC;
      }
      parts = buildPlaceholderParts(spec, materials);
      placeholderCache.set(id, parts);
    }
    return parts;
  }

  const decorated = new Map<Material, Material>();
  const decoratedParts = new Map<string, RenderPart[]>();

  function partsOf(id: string): RenderPart[] {
    const base = (isAssetId(id) ? gltfCache.get(id) : undefined) ?? placeholderParts(id);
    const { decorate } = deps;
    if (!decorate || !isAssetId(id) || !decorate.applies(id)) return base;
    const cached = decoratedParts.get(id);
    if (cached && cached.every((p, i) => p.geometry === base[i]?.geometry)) return cached;
    const parts = base.map((p) => {
      let material = decorated.get(p.material);
      if (!material) {
        material = decorate.apply(p.material);
        decorated.set(p.material, material);
      }
      return { geometry: p.geometry, material };
    });
    decoratedParts.set(id, parts);
    return parts;
  }

  function lengthScale(id: string, length: number | undefined): number {
    return isAssetId(id) && ASSETS[id].variableLength && length !== undefined ? length : 1;
  }

  return {
    async preload(ids) {
      await Promise.all(
        ids.map(async (id) => {
          const url = deps.manifest[id];
          if (!url || gltfCache.has(id)) return;
          try {
            const root = await deps.loadGltf(url);
            const parts = extractGltfParts(root);
            if (parts.length === 0) throw new Error('メッシュが含まれていません');
            if (ASSETS[id].variableLength) {
              modules.set(id, normalizeLengthParts(parts.map((p) => p.geometry)));
            }
            gltfCache.set(id, parts);
            let hasSkin = false;
            root.traverse((o) => {
              if ((o as { isSkinnedMesh?: boolean }).isSkinnedMesh) hasSkin = true;
            });
            if (hasSkin) skinned.set(id, root);
          } catch (e) {
            deps.warn(
              `[ModelFactory] ${id} の glTF を読み込めないため、仮アセットを使います: ${String(e)}`,
            );
          }
        }),
      );
    },

    create(id, opts) {
      const group = new Group();
      group.name = id;
      for (const p of partsOf(id)) group.add(new Mesh(p.geometry, p.material));
      group.scale.z = lengthScale(id, opts?.length);
      return group;
    },

    createInstanced(id, count) {
      const group = new Group();
      group.name = `${id}[instanced]`;
      const meshes = partsOf(id).map((p) => {
        const mesh = new InstancedMesh(p.geometry, p.material, count);
        // インスタンスは広い範囲に散らばり、毎フレーム動くので、視錐台カリングはしない
        mesh.frustumCulled = false;
        group.add(mesh);
        return mesh;
      });
      const matrix = new Matrix4();
      const quat = new Quaternion();
      const pos = new Vector3();
      const scale = new Vector3();
      const up = new Vector3(0, 1, 0);
      const color = new Color();
      let tintInitialized = false;
      return {
        object: group,
        count,
        setTransform(index, position, rotationY = 0, scaleZ = 1) {
          matrix.compose(
            pos.set(position.x, position.y, position.z),
            quat.setFromAxisAngle(up, rotationY),
            scale.set(1, 1, scaleZ),
          );
          for (const m of meshes) m.setMatrixAt(index, matrix);
        },
        setMatrix(index, m4) {
          for (const m of meshes) m.setMatrixAt(index, m4);
        },
        setCount(n) {
          const c = Math.min(Math.max(Math.floor(n), 0), count);
          for (const m of meshes) m.count = c;
        },
        setTint(index, tint) {
          if (!tintInitialized) {
            // instanceColor は最初の setColorAt で 0（黒）で作られるため、全体を白で初期化する
            color.setHex(0xffffff);
            for (const m of meshes) for (let i = 0; i < count; i++) m.setColorAt(i, color);
            tintInitialized = true;
          }
          color.setHex(tint);
          for (const m of meshes) m.setColorAt(index, color);
        },
        commit() {
          for (const m of meshes) {
            m.instanceMatrix.needsUpdate = true;
            if (m.instanceColor) m.instanceColor.needsUpdate = true;
          }
        },
      };
    },

    createSkinned(id) {
      const root = skinned.get(id);
      return root ? cloneSkinned(root) : null;
    },

    isGltf(id) {
      return gltfCache.has(id);
    },

    moduleLength(id) {
      return gltfCache.has(id) ? (modules.get(id) ?? 1) : 1;
    },
  };
}
