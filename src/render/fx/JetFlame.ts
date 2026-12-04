import { ConeGeometry, Group, Mesh, MeshBasicMaterial } from 'three';

/** ジェットの噴射口の位置（player.jet の2基。ソリの原点から） */
const NOZZLES: readonly [number, number, number][] = [
  [-0.25, 0.35, 1.5],
  [0.25, 0.35, 1.5],
];
const LENGTH = 0.9;

/** ジェット炎（REQ-FEEL-09）。発光する円錐を2つ、マテリアル1つ */
export class JetFlame {
  readonly object = new Group();
  private readonly cones: Mesh[] = [];
  private readonly material: MeshBasicMaterial;

  constructor() {
    this.material = new MeshBasicMaterial({
      color: 0xff7a1a,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      fog: false,
    });
    // 先端を後ろ（+Z）へ向け、根元を噴射口に合わせる
    const geometry = new ConeGeometry(0.16, LENGTH, 10, 1, true)
      .translate(0, -LENGTH / 2, 0)
      .rotateX(-Math.PI / 2);
    for (const [x, y, z] of NOZZLES) {
      const cone = new Mesh(geometry, this.material);
      cone.position.set(x, y, z);
      this.cones.push(cone);
      this.object.add(cone);
    }
  }

  update(scale: number, boosting: boolean): void {
    this.material.color.setHex(boosting ? 0x22b8ff : 0xff7a1a);
    for (const cone of this.cones) cone.scale.set(1, 1, scale);
  }
}
