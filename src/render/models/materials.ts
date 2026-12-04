import { Color, DataTexture, MeshToonMaterial, NearestFilter, RedFormat } from 'three';

/** トゥーン調の3段階の陰影（D2） */
function createGradientMap(): DataTexture {
  const tones = new Uint8Array([90, 170, 255]);
  const texture = new DataTexture(tones, tones.length, 1, RedFormat);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 色と発光の組み合わせごとにマテリアルを1つだけ作って共有する。
 * 同じマテリアルを使うメッシュはまとめやすく、シェーダーの切り替えも減る。
 */
export class MaterialCache {
  private readonly cache = new Map<string, MeshToonMaterial>();
  private gradientMap: DataTexture | null = null;

  get(color: number, emissive = false): MeshToonMaterial {
    const key = `${color.toString(16)}:${emissive ? 'e' : ''}`;
    let material = this.cache.get(key);
    if (!material) {
      this.gradientMap ??= createGradientMap();
      material = new MeshToonMaterial({ color, gradientMap: this.gradientMap });
      if (emissive) {
        material.emissive = new Color(color);
        material.emissiveIntensity = 0.6;
      }
      material.name = `toon-${key}`;
      this.cache.set(key, material);
    }
    return material;
  }

  dispose(): void {
    for (const m of this.cache.values()) m.dispose();
    this.cache.clear();
    this.gradientMap?.dispose();
    this.gradientMap = null;
  }
}
