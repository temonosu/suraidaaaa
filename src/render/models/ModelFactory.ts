import type { BufferGeometry, Object3D } from 'three';
import {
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
  /** setTransform / setTint の変更を GPU に送る */
  commit(): void;
}

export interface ModelFactory {
  /** glTF の読み込みを済ませる。失敗した ID は仮アセットに戻る（例外は投げない） */
  preload(ids: readonly AssetId[]): Promise<void>;
  /** 1つ分のモデル。ジオメトリとマテリアルは共有する */
  create(id: string, opts?: CreateOptions): Object3D;
  createInstanced(id: string, count: number): InstancedModel;
  /** その ID が glTF で表示されるか（テストとデバッグ用） */
  isGltf(id: AssetId): boolean;
}

export interface ModelFactoryDeps {
  /** アセットID → glb の URL（virtual:model-manifest） */
  readonly manifest: Readonly<Partial<Record<string, string>>>;
  readonly loadGltf: (url: string) => Promise<Object3D>;
  readonly warn: (message: string) => void;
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
 * アセットID から 3D モデルを作る（REQ-SETUP-15, REQ-SETUP-16）。
 * manifest に glb があればそれを使い、なければ（または読み込みに失敗したら）仮アセットを使う。
 */
export function createModelFactory(deps: ModelFactoryDeps): ModelFactory {
  const materials = new MaterialCache();
  const placeholderCache = new Map<string, RenderPart[]>();
  const gltfCache = new Map<AssetId, RenderPart[]>();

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

  function partsOf(id: string): RenderPart[] {
    return (isAssetId(id) ? gltfCache.get(id) : undefined) ?? placeholderParts(id);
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
            gltfCache.set(id, parts);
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

    isGltf(id) {
      return gltfCache.has(id);
    },
  };
}
