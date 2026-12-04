/// <reference types="vite/client" />

declare module 'virtual:model-manifest' {
  /** アセットID → glb の URL（vite.config.ts の model-manifest プラグインが生成する） */
  const manifest: Readonly<Partial<Record<string, string>>>;
  export default manifest;
}
