import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three';
import { flameLength } from './intensity.ts';

/**
 * ジェットの噴射口の位置（player.sled.glb の左右のエンジンの後端。ソリの原点から。+Z が後ろ）
 */
export const NOZZLES: readonly (readonly [number, number, number])[] = [
  [-0.331, 0.4, 0.5],
  [0.331, 0.4, 0.5],
];

/** 炎の長さの基準（m）。flameLength を掛ける */
const BASE_LENGTH = 1.25;
/** 層ごとの根元の半径（m）と長さの比。0：芯（衝撃波の菱形）、1：乱流の噴煙、2：にじみ */
const LAYERS: readonly { radius: number; length: number }[] = [
  { radius: 0.042, length: 0.7 },
  { radius: 0.06, length: 1.0 },
  { radius: 0.1, length: 0.85 },
];
const RADIAL = 14;
const RINGS = 20;
/** 火花の筋の数（噴射口ごと） */
const SPARKS = 18;
/** ブーストの色と長さへの切り替えの速さ（1/秒） */
const BOOST_RATE = 6;
/** 下の景色をどれだけ覆うか（0 で加算合成、1 で通常の半透明）。明るい雪景色で白飛びしないよう中間にする */
const COVER = 0.45;

/** 芯・噴煙・にじみの色（線形。赤＝通常、青＝ブースト） */
const PALETTE = /* glsl */ `
const vec3 TAIL_R = vec3(0.82, 0.06, 0.01);
const vec3 MID_R = vec3(1.85, 0.48, 0.03);
const vec3 CORE_R = vec3(2.65, 2.05, 0.75);
const vec3 TAIL_B = vec3(0.24, 0.06, 0.92);
const vec3 MID_B = vec3(0.06, 0.56, 2.05);
const vec3 CORE_B = vec3(1.25, 2.35, 2.85);
`;

const FLAME_VERTEX = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aRing;
attribute float aLayer;
uniform float uTime;
uniform float uThrust;
uniform float uBoost;
uniform float uLength;
varying float vAx;
varying float vLayer;
varying vec2 vRing;
varying float vFacing;

void main() {
  float ax = aRing.z;
  float layerLen = aLayer < 0.5 ? ${LAYERS[0]?.length.toFixed(3)} : (aLayer < 1.5 ? ${LAYERS[1]?.length.toFixed(3)} : ${LAYERS[2]?.length.toFixed(3)});
  float r0 = aLayer < 0.5 ? ${LAYERS[0]?.radius.toFixed(3)} : (aLayer < 1.5 ? ${LAYERS[1]?.radius.toFixed(3)} : ${LAYERS[2]?.radius.toFixed(3)});
  // 先へ行くほど細くする。ブースト中はより鋭く
  float taper = mix(1.0, mix(0.28, 0.14, uBoost), pow(ax, 1.15));
  // 根元から流れる圧力の波
  float mach = sin(ax * mix(22.0, 32.0, uBoost) - uTime * 28.0) * 0.035 * (1.0 - ax);
  float r = r0 * (taper + mach) * (0.85 + 0.3 * uThrust);
  // 先へ行くほど大きく震える
  float shake = 0.014 * ax * ax * (0.5 + uThrust + 0.5 * uBoost);
  vec2 vib = vec2(sin(uTime * 61.0 + ax * 7.0 + aLayer * 2.1), cos(uTime * 53.0 + ax * 5.0 + aLayer)) * shake;
  vec3 p = aCenter + vec3(aRing.xy * r + vib, ax * uLength * layerLen);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 n = normalize(normalMatrix * vec3(aRing.xy, 0.0));
  vFacing = abs(dot(n, normalize(-mv.xyz)));
  vAx = ax;
  vLayer = aLayer;
  vRing = aRing.xy;
  gl_Position = projectionMatrix * mv;
}
`;

const FLAME_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uThrust;
uniform float uBoost;
uniform float uCover;
varying float vAx;
varying float vLayer;
varying vec2 vRing;
varying float vFacing;
${PALETTE}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// 3 オクターブ（ループを使わずに展開する）
float fbm(vec2 p) {
  float v = 0.5 * noise(p);
  p = p * 2.03 + vec2(1.7, 9.2);
  v += 0.25 * noise(p);
  p = p * 2.01 + vec2(8.3, 2.8);
  v += 0.125 * noise(p);
  return v / 0.875;
}

void main() {
  float ax = vAx;
  vec3 tail = mix(TAIL_R, TAIL_B, uBoost);
  vec3 mid = mix(MID_R, MID_B, uBoost);
  vec3 core = mix(CORE_R, CORE_B, uBoost);
  float flow = uTime * (3.0 + uThrust * 4.0 + uBoost * 3.0);
  vec3 col;
  float alpha;
  float rim;
  if (vLayer < 0.5) {
    // 芯：衝撃波の菱形（明るい節が並ぶ）
    float freq = mix(5.0, 7.0, uBoost);
    float wave = pow(abs(sin(ax * freq * 3.14159)), 5.0);
    float env = exp(-ax * 3.2);
    float k = clamp(env * (0.6 + 0.8 * wave), 0.0, 1.0);
    col = mix(mid, core, k);
    alpha = (0.55 + 0.45 * wave * env) * (1.0 - smoothstep(0.5, 1.0, ax));
    rim = smoothstep(0.0, 0.45, vFacing);
  } else if (vLayer < 1.5) {
    // 噴煙：ゆがませた雑音で、流れる乱れを作る
    vec2 q = vec2(vRing.x * 1.7 + vRing.y * 0.6, ax * 5.0 - flow);
    vec2 w = vec2(fbm(q + vec2(1.7, 9.2)), fbm(q + vec2(8.3, 2.8)));
    float n = fbm(q + w * 1.6);
    float endFade = 1.0 - smoothstep(0.35 + 0.4 * n, 1.0, ax);
    col = mix(mid, tail, smoothstep(0.05, 0.85, ax + 0.3 * (n - 0.5)));
    alpha = (0.3 + 0.7 * n) * endFade * (1.0 - 0.4 * ax);
    rim = mix(0.35, 1.0, smoothstep(0.02, 0.5, vFacing));
  } else {
    // にじみ：根元で広く淡く光る
    col = mix(mid, tail, smoothstep(0.0, 0.7, ax));
    alpha = 0.32 * exp(-ax * 2.1);
    rim = smoothstep(0.0, 0.8, vFacing);
  }
  float flicker = 0.92 + 0.08 * sin(uTime * 42.0 + ax * 10.0);
  float power = (0.6 + 0.4 * uThrust) * (1.0 + 0.3 * uBoost);
  // 根元の継ぎ目をなじませる
  float base = smoothstep(0.0, 0.03, ax);
  gl_FragColor = vec4(col * flicker * power, clamp(alpha * rim * base, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // 乗算済みの色にし、下の景色を uCover の割合だけ覆う（加算と半透明の中間）
  gl_FragColor = vec4(gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * uCover);
}
`;

const SPARK_VERTEX = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aSeed;
attribute float aEnd;
uniform float uTime;
uniform float uThrust;
uniform float uBoost;
uniform float uLength;
varying float vLife;

void main() {
  // aSeed：x は位相、y は向き（角度）、z は速さ
  float spd = 1.6 + aSeed.z * 1.8 + uBoost * 1.2;
  float life = fract(aSeed.x + uTime * spd);
  float ang = aSeed.y * 6.2832;
  vec2 dir = vec2(cos(ang), sin(ang)) * (0.05 + 0.12 * aSeed.z);
  float reach = uLength * (0.25 + 1.05 * life);
  float streak = (0.08 + 0.18 * uThrust + 0.15 * uBoost) * (1.0 - 0.5 * life);
  float z = max(reach - aEnd * streak, 0.0);
  vec3 p = aCenter + vec3(dir * z, z);
  vLife = life;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const SPARK_FRAGMENT = /* glsl */ `
uniform float uThrust;
uniform float uBoost;
uniform float uCover;
varying float vLife;
${PALETTE}

void main() {
  vec3 col = mix(mix(CORE_R, CORE_B, uBoost), mix(MID_R, MID_B, uBoost), vLife);
  float alpha = (1.0 - vLife) * (0.25 + 0.75 * uThrust) * (0.7 + 0.3 * uBoost);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * uCover);
}
`;

/** 炎の層（芯・噴煙・にじみ）を、両方の噴射口の分まで1つの形にまとめる */
function buildFlameGeometry(): BufferGeometry {
  const perRing = RADIAL + 1;
  const perTube = perRing * (RINGS + 1);
  const tubes = LAYERS.length * NOZZLES.length;
  const center = new Float32Array(perTube * tubes * 3);
  const ring = new Float32Array(perTube * tubes * 3);
  const layer = new Float32Array(perTube * tubes);
  const index: number[] = [];
  let v = 0;
  for (let l = 0; l < LAYERS.length; l++) {
    for (const [cx, cy, cz] of NOZZLES) {
      const start = v;
      for (let j = 0; j <= RINGS; j++) {
        for (let i = 0; i <= RADIAL; i++) {
          const a = (i / RADIAL) * Math.PI * 2;
          center.set([cx, cy, cz], v * 3);
          ring.set([Math.cos(a), Math.sin(a), j / RINGS], v * 3);
          layer[v] = l;
          v++;
        }
      }
      for (let j = 0; j < RINGS; j++) {
        for (let i = 0; i < RADIAL; i++) {
          const a = start + j * perRing + i;
          const b = a + perRing;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  const g = new BufferGeometry();
  // 位置は頂点シェーダーで作る（position は three が求めるので、空のまま置く）
  g.setAttribute('position', new BufferAttribute(new Float32Array(perTube * tubes * 3), 3));
  g.setAttribute('aCenter', new BufferAttribute(center, 3));
  g.setAttribute('aRing', new BufferAttribute(ring, 3));
  g.setAttribute('aLayer', new BufferAttribute(layer, 1));
  g.setIndex(index);
  return g;
}

/** 火花の筋（線分）。頂点の組ごとに同じ種、根元側（aEnd=1）と先端側（aEnd=0） */
function buildSparkGeometry(): BufferGeometry {
  const n = SPARKS * NOZZLES.length * 2;
  const center = new Float32Array(n * 3);
  const seed = new Float32Array(n * 3);
  const end = new Float32Array(n);
  // 決まった並びの擬似乱数（見た目だけなので sim の乱数は使わない）
  let s = 0.137;
  const rnd = (): number => (s = (s * 9301 + 0.49297) % 1);
  let v = 0;
  for (const [cx, cy, cz] of NOZZLES) {
    for (let i = 0; i < SPARKS; i++) {
      const sd = [rnd(), rnd(), rnd()];
      for (const e of [0, 1]) {
        center.set([cx, cy, cz], v * 3);
        seed.set(sd, v * 3);
        end[v] = e;
        v++;
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aCenter', new BufferAttribute(center, 3));
  g.setAttribute('aSeed', new BufferAttribute(seed, 3));
  g.setAttribute('aEnd', new BufferAttribute(end, 1));
  return g;
}

/** 視錐台の判定用の範囲（噴射口から後ろへ、最も長いときの炎まで）。位置は頂点シェーダーで作るので手で決める */
function setFlameBounds(g: BufferGeometry): void {
  const len = BASE_LENGTH * flameLength(1, 1);
  const nz = NOZZLES[0] as readonly [number, number, number];
  g.boundingSphere = new Sphere(
    new Vector3(0, nz[1], nz[2] + len / 2),
    len / 2 + Math.abs(nz[0]) + 0.3,
  );
}

/**
 * ジェット炎（REQ-FEEL-09）。芯（衝撃波の菱形）・乱流の噴煙・にじみの3層と、火花の筋。
 * 左右の噴射口の分をまとめ、描画は炎と火花の2回。通常は赤〜橙、ブースト中は青
 */
export class JetFlame {
  readonly object = new Group();
  private readonly uniforms = {
    uTime: { value: 0 },
    uThrust: { value: 0.5 },
    uBoost: { value: 0 },
    uLength: { value: BASE_LENGTH },
    uCover: { value: COVER },
  };

  constructor() {
    const common = {
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: NormalBlending,
    };
    const flameGeometry = buildFlameGeometry();
    setFlameBounds(flameGeometry);
    const flame = new Mesh(
      flameGeometry,
      new ShaderMaterial({
        ...common,
        vertexShader: FLAME_VERTEX,
        fragmentShader: FLAME_FRAGMENT,
        side: DoubleSide,
      }),
    );
    const sparkGeometry = buildSparkGeometry();
    setFlameBounds(sparkGeometry);
    const sparks = new LineSegments(
      sparkGeometry,
      new ShaderMaterial({
        ...common,
        vertexShader: SPARK_VERTEX,
        fragmentShader: SPARK_FRAGMENT,
      }),
    );
    // 火花は炎の上に重ねる
    sparks.renderOrder = 1;
    this.object.add(flame, sparks);
  }

  /**
   * thrust は 0..1（intensity.ts の flameThrust）。boosting の切り替えは色と長さをなめらかに移す。dt は秒
   */
  update(thrust: number, boosting: boolean, dt: number): void {
    const u = this.uniforms;
    const target = boosting ? 1 : 0;
    u.uBoost.value += (target - u.uBoost.value) * Math.min(1, dt * BOOST_RATE);
    u.uThrust.value = thrust;
    u.uTime.value = (u.uTime.value + dt) % 1000;
    u.uLength.value = BASE_LENGTH * flameLength(thrust, u.uBoost.value);
  }
}
