/**
 * 雪に埋もれた物の跡（007 REQ-FLOW-01。design「埋もれた所の圧雪」）。
 * 物の空間（x 右、z 後ろ、y 上）で、雪の面より下に出た部分を上から見た形を、マスごとの深さにする。
 * 跡の周りは、押し出された雪の盛り上がり（0..1）。three・DOM に依存しない
 */
export interface Imprint {
  /** マスの大きさ（m） */
  readonly cell: number;
  /** 最初のマスの中心（物の空間の x, z。m） */
  readonly x0: number;
  readonly z0: number;
  /** x 方向・z 方向のマスの数 */
  readonly cols: number;
  readonly rows: number;
  /** 雪の面からの深さ（m。0 は雪に触れていない。行 = z、列 = x） */
  readonly depth: Float32Array;
  /** 盛り上がりの強さ（0..1） */
  readonly rim: Float32Array;
  /** 物の原点から一番遠いマスまでの距離（m。描き込む範囲） */
  readonly reach: number;
}

/** 道の上に置いた跡（道に沿った距離 s、横位置 x、道の向きからの回転 yaw） */
export interface PlacedImprint {
  readonly imprint: Imprint;
  readonly s: number;
  readonly x: number;
  readonly yaw: number;
}

export interface ImprintOptions {
  /** マスの大きさ（m） */
  readonly cell: number;
  /** 盛り上がりの山の、跡の縁からの距離と幅（m） */
  readonly rimRadius: number;
  readonly rimWidth: number;
  /** この深さ以上沈む所の周りで、盛り上がりが最大になる（m） */
  readonly fullRimDepth: number;
  /** 深さをなだらかにぼかす半径（m。近くの雪の網目より細かい形で、くぼみの角が立たないように） */
  readonly blur: number;
}

/** 配列の値（範囲外は 0） */
const at = (a: Float32Array, i: number): number => a[i] ?? 0;

/**
 * 三角形（9 個ずつの x, y, z。物の空間）のうち、雪の面 groundY より下に出た部分を、上から見て塗る。
 * マスの中心の高さは三角形の中で補間し、雪の面からの深さの一番深いものを残す。
 * 何も雪の面より下に出ていなければ null
 */
export function rasterizeImprint(
  tris: Float32Array,
  groundY: number,
  o: ImprintOptions,
): Imprint | null {
  const n = Math.floor(tris.length / 9);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let t = 0; t < n; t++) {
    const b = t * 9;
    if (Math.min(at(tris, b + 1), at(tris, b + 4), at(tris, b + 7)) >= groundY) continue;
    for (let k = 0; k < 3; k++) {
      const x = at(tris, b + k * 3);
      const z = at(tris, b + k * 3 + 2);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const cell = o.cell;
  const margin = o.rimRadius + 3 * o.rimWidth + o.blur + cell;
  const x0 = minX - margin;
  const z0 = minZ - margin;
  const cols = Math.ceil((maxX - minX + 2 * margin) / cell) + 1;
  const rows = Math.ceil((maxZ - minZ + 2 * margin) / cell) + 1;
  const depth = new Float32Array(cols * rows);
  for (let t = 0; t < n; t++) {
    const b = t * 9;
    const ax = at(tris, b);
    const ay = at(tris, b + 1);
    const az = at(tris, b + 2);
    const bx = at(tris, b + 3);
    const by = at(tris, b + 4);
    const bz = at(tris, b + 5);
    const cx = at(tris, b + 6);
    const cy = at(tris, b + 7);
    const cz = at(tris, b + 8);
    if (Math.min(ay, by, cy) >= groundY) continue;
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    // 上から見て線になる（立った）三角形は、隣の三角形が塗る
    if (Math.abs(area) < 1e-9) continue;
    const c0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / cell));
    const c1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
    const r0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / cell));
    const r1 = Math.min(rows - 1, Math.floor((Math.max(az, bz, cz) - z0) / cell));
    for (let r = r0; r <= r1; r++) {
      const pz = z0 + r * cell;
      for (let c = c0; c <= c1; c++) {
        const px = x0 + c * cell;
        const w1 = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) / area;
        const w2 = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / area;
        const w0 = 1 - w1 - w2;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const d = groundY - (w0 * ay + w1 * by + w2 * cy);
        const i = r * cols + c;
        if (d > at(depth, i)) depth[i] = d;
      }
    }
  }
  const rim = rimAround(depth, cols, rows, cell, o);
  const k = Math.round(o.blur / cell);
  // 箱型のぼかしを 2 回（ガウスに近い）
  for (let pass = 0; pass < 2 && k > 0; pass++) {
    boxBlur(depth, cols, rows, k, 1, cols);
    boxBlur(depth, rows, cols, k, cols, 1);
  }
  let reach = 0;
  for (const x of [x0, x0 + (cols - 1) * cell]) {
    for (const z of [z0, z0 + (rows - 1) * cell]) reach = Math.max(reach, Math.hypot(x, z));
  }
  return { cell, x0, z0, cols, rows, depth, rim, reach };
}

/**
 * 跡の縁からの距離（2 回なめる距離変換）と、一番近い跡のマスの深さから、盛り上がりを求める。
 * 跡の中は 0
 */
function rimAround(
  depth: Float32Array,
  cols: number,
  rows: number,
  cell: number,
  o: ImprintOptions,
): Float32Array {
  const dist = new Float32Array(cols * rows).fill(Infinity);
  const near = new Float32Array(cols * rows);
  for (let i = 0; i < depth.length; i++) {
    if (at(depth, i) > 0) {
      dist[i] = 0;
      near[i] = at(depth, i);
    }
  }
  const diag = Math.SQRT2 * cell;
  const relax = (i: number, j: number, step: number): void => {
    const d = at(dist, j) + step;
    if (d < at(dist, i)) {
      dist[i] = d;
      near[i] = at(near, j);
    }
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c > 0) relax(i, i - 1, cell);
      if (r > 0) {
        relax(i, i - cols, cell);
        if (c > 0) relax(i, i - cols - 1, diag);
        if (c < cols - 1) relax(i, i - cols + 1, diag);
      }
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      if (c < cols - 1) relax(i, i + 1, cell);
      if (r < rows - 1) {
        relax(i, i + cols, cell);
        if (c < cols - 1) relax(i, i + cols + 1, diag);
        if (c > 0) relax(i, i + cols - 1, diag);
      }
    }
  }
  const rim = new Float32Array(cols * rows);
  const w = Math.max(o.rimWidth, 1e-3);
  const full = Math.max(o.fullRimDepth, 1e-3);
  for (let i = 0; i < rim.length; i++) {
    const e = at(dist, i);
    if (e <= 0 || !Number.isFinite(e)) continue;
    rim[i] = Math.exp(-(((e - o.rimRadius) / w) ** 2)) * Math.min(at(near, i) / full, 1);
  }
  return rim;
}

/**
 * a の、長さ len の並び（要素の間隔 step）を count 本（並びの始まりの間隔 lineStep）、半径 k の箱でぼかす
 */
function boxBlur(
  a: Float32Array,
  len: number,
  count: number,
  k: number,
  step: number,
  lineStep: number,
): void {
  const line = new Float32Array(len);
  for (let l = 0; l < count; l++) {
    const o = l * lineStep;
    for (let i = 0; i < len; i++) line[i] = at(a, o + i * step);
    let sum = 0;
    for (let i = -k; i <= k; i++) sum += at(line, i);
    for (let i = 0; i < len; i++) {
      a[o + i * step] = sum / (2 * k + 1);
      sum += at(line, i + k + 1) - at(line, i - k);
    }
  }
}

/** 跡の、物の空間の点 (x, z) の深さと盛り上がり（双線形。範囲外は 0） */
export function sampleImprint(
  imp: Imprint,
  x: number,
  z: number,
  out: { depth: number; rim: number },
): void {
  const fx = (x - imp.x0) / imp.cell;
  const fz = (z - imp.z0) / imp.cell;
  out.depth = 0;
  out.rim = 0;
  if (fx < 0 || fz < 0 || fx > imp.cols - 1 || fz > imp.rows - 1) return;
  const c = Math.min(Math.floor(fx), imp.cols - 2);
  const r = Math.min(Math.floor(fz), imp.rows - 2);
  const u = fx - c;
  const v = fz - r;
  const i = r * imp.cols + c;
  const j = i + imp.cols;
  const mix = (a: Float32Array): number =>
    (at(a, i) * (1 - u) + at(a, i + 1) * u) * (1 - v) + (at(a, j) * (1 - u) + at(a, j + 1) * u) * v;
  out.depth = mix(imp.depth);
  out.rim = mix(imp.rim);
}
