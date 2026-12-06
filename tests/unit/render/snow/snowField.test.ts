import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { decodeShift, encodeShift, SnowField } from '../../../../src/render/snow/snowField.ts';

const t = { ...tuning.snow };
const HALF = 3.5;
const DT = 1 / 60;
const OFF = t.runnerOffset;
const HW = t.hullWidth;

/** ソリを s0 から s1 まで、横位置 x で走らせる */
function run(f: SnowField, s0: number, s1: number, x: number, grounded = true): number {
  let s = s0;
  while (s < s1) {
    f.update(DT, s, x, grounded);
    s += 0.3;
  }
  return s;
}

/** 行 s の横の盛り上がりの最大値（範囲 [x0, x1]） */
function maxRim(f: SnowField, s: number, x0: number, x1: number): number {
  let m = 0;
  for (let x = x0; x <= x1; x += 0.005) m = Math.max(m, f.rimAt(x, s));
  return m;
}

describe('動的圧雪 SnowField', () => {
  it('[REQ-SNOW-03] テクスチャは 512 × 2048 で、道幅いっぱいと遠方ライバル範囲に対応する', () => {
    const f = new SnowField(HALF, t);
    expect(f.cols).toBe(512);
    expect(f.rows).toBe(2048);
    expect(f.cols * f.cellX).toBeCloseTo(HALF * 2, 6);
  });

  it('[REQ-SNOW-03] ソリの幅いっぱいが押し固められ、2本の滑走部の所はさらに深く、幅の外は未踏のまま', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 6, 0);
    const s = 3;
    expect(f.depthAt(-OFF, s)).toBeGreaterThan(0.95);
    expect(f.depthAt(OFF, s)).toBeGreaterThan(0.95);
    expect(f.depthAt(0, s)).toBeCloseTo(t.hullPress, 2);
    expect(f.depthAt(HW - 0.1, s)).toBeGreaterThan(t.hullPress * 0.9);
    expect(f.depthAt(-(HW - 0.1), s)).toBeGreaterThan(t.hullPress * 0.9);
    expect(f.depthAt(HW + 0.2, s)).toBeLessThan(0.01);
    expect(f.depthAt(2, s)).toBe(0);
  });

  it('[REQ-SNOW-03] ソリの前の端から押すので、ソリの下（中心より前も）はもう押し固められている', () => {
    const f = new SnowField(HALF, t);
    const end = run(f, 0, 3, 0) - 0.3;
    expect(t.stampOffset).toBeGreaterThan(0);
    for (const ds of [-0.8, 0, 0.4, t.stampOffset - 0.1]) {
      expect(f.depthAt(0, end + ds)).toBeGreaterThan(t.hullPress * 0.9);
    }
    expect(f.depthAt(0, end + t.stampOffset + 0.2)).toBe(0);
  });

  it('[REQ-SNOW-03] ソリの幅の外側に G（盛り上がり）が付き、押し固めた所には付かない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 6, 0);
    const s = 3;
    const outer = HW + t.rimRadius;
    expect(f.rimAt(outer, s)).toBeGreaterThan(0.5);
    expect(f.rimAt(-outer, s)).toBeGreaterThan(0.5);
    expect(f.rimAt(OFF, s)).toBeLessThan(0.05);
    expect(f.rimAt(0, s)).toBeLessThan(0.05);
    expect(f.rimAt(2, s)).toBe(0);
  });

  it('[REQ-SNOW-03] 横に滑ると、曲がる外側（動く向きの反対）の盛り上がりが強い', () => {
    const f = new SnowField(HALF, t);
    // 右へ動きながら進む（外側は左）
    let s = 0;
    let x = -1;
    while (s < 6) {
      f.update(DT, s, x, true);
      s += 0.3;
      x += 0.1;
    }
    const at = 4;
    const xs = -1 + ((at - t.stampOffset) / 0.3) * 0.1;
    const left = maxRim(f, at, xs - HW - 0.5, xs - HW);
    const right = maxRim(f, at, xs + HW, xs + HW + 0.5);
    expect(left).toBeGreaterThan(right);
  });

  it('[REQ-SNOW-03] 空中にいる間は跡を残さない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 2, 0);
    run(f, 2, 6, 0, false);
    expect(f.depthAt(OFF, 4)).toBe(0);
    expect(f.rimAt(HW + t.rimRadius, 4)).toBe(0);
  });

  it('[REQ-SNOW-03] 着地すると、ソリの大きさの凹みと周りの盛り上がりが付く', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 2, 0, false);
    f.update(DT, 4, 1, true);
    expect(f.depthAt(1, 4)).toBeCloseTo(t.landPress, 2);
    expect(f.rimAt(1 + 0.6 * 1.15, 4)).toBeGreaterThan(0.5);
  });

  it('[REQ-SNOW-03] recover が 0 なら跡は浅くならず、正なら時間とともに浅くなる', () => {
    const keep = new SnowField(HALF, t);
    const fade = new SnowField(HALF, { ...t, recover: 1 });
    for (const f of [keep, fade]) {
      run(f, 0, 4, 0);
      // その場で 3 秒待つ（地面にいても同じ行に止まっている）
      for (let i = 0; i < 180; i++) f.update(DT, 4, 0, false);
    }
    expect(keep.depthAt(OFF, 2)).toBeGreaterThan(0.95);
    const d = fade.depthAt(OFF, 2);
    expect(d).toBeGreaterThan(0.01);
    expect(d).toBeLessThan(0.2);
  });

  it('[REQ-SNOW-03] 前に進むと新しい行は 0 から始まり、輪の古い跡は残らない', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 5, 0);
    // 輪を一周以上（約 20m）進んでから、空中で同じ行の位置に来る
    run(f, 5, 5 + f.rows * f.cellS + 5, 0, false);
    const s = 5 + f.rows * f.cellS + 3;
    expect(f.depthAt(OFF, s)).toBe(0);
    expect(f.rimAt(HW + t.rimRadius, s)).toBe(0);
  });

  it('[REQ-SNOW-03] window().to の直前で線形補間しても、輪を一周した古い跡を拾わない', () => {
    const f = new SnowField(HALF, t);
    // 輪を一周以上（約 30m）地面を走り、リングバッファの先に古い跡がある状態にする
    run(f, 0, f.rows * f.cellS + 10, 0, true);
    const win = f.window();
    expect(win).not.toBeNull();
    // window().to の直前（補間に使われる2行: floor(to/cellS - 0.5) とその次の行）がどちらも 0 であること
    const lastAbs = Math.floor((win!.to - 1e-6) / f.cellS);
    const nextAbs = lastAbs + 1;
    const c = Math.floor((OFF + HALF) / f.cellX);
    expect(f.r[f.ringRow(lastAbs) * f.cols + c]).toBe(0);
    expect(f.g[f.ringRow(lastAbs) * f.cols + c]).toBe(0);
    expect(f.r[f.ringRow(nextAbs) * f.cols + c]).toBe(0);
    expect(f.g[f.ringRow(nextAbs) * f.cols + c]).toBe(0);
  });

  it('[REQ-SNOW-03] 距離が戻ったら（新しいプレイ）全部消える', () => {
    const f = new SnowField(HALF, t);
    run(f, 100, 106, 0);
    expect(f.depthAt(OFF, 103)).toBeGreaterThan(0.9);
    f.update(DT, 0, 0, false);
    expect(f.depthAt(OFF, 103)).toBe(0);
    expect(f.allDirty).toBe(true);
  });

  it('[REQ-SNOW-03] 書き換えた行だけを記録し、8bit の RGBA（R、G、行の横のずらし量の 16bit）に変換する', () => {
    const f = new SnowField(HALF, t);
    run(f, 0, 1, 0);
    f.markClean();
    f.update(DT, 1.2, 0, true);
    const rows = f.dirtyRows();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(40);
    const out = new Uint8Array(f.cols * f.rows * 4);
    const ring = f.ringRow(Math.floor((1.2 + t.stampOffset) / f.cellS));
    f.writeRowBytes(ring, out);
    const c = Math.floor((OFF + HALF) / f.cellX);
    const p = (ring * f.cols + c) * 4;
    expect(out[p]).toBe(Math.round((f.r[ring * f.cols + c] as number) * 255));
    expect(out[p]).toBeGreaterThan(200);
    // 分岐の外なので、ずらし量は 0（16bit の真ん中）
    expect(decodeShift(out[p + 2] as number, out[p + 3] as number)).toBeCloseTo(0, 3);
  });

  it('[REQ-RIVAL-07] 遠く前方を走る敵 NPC のソリの跡も刻まれ、プレイヤー後方の跡も画面外まで消えずに両立する', () => {
    const f = new SnowField(HALF, t);
    let ps = 20;
    for (let i = 0; i < 60; i++) {
      // プレイヤーは x = 0、敵 0 は 70m 前方の x = -1.6、敵 1 は空中で x = 1.6
      f.update(DT, ps, 0, true, [
        { id: 0, s: ps + 70, x: -1.6, grounded: true },
        { id: 1, s: ps + 30, x: 1.6, grounded: false },
      ]);
      ps += 0.3;
    }
    // プレイヤーの後方 14m の跡も消えずに残っている
    expect(f.depthAt(OFF, ps - 14)).toBeGreaterThan(0.95);
    // 70m 先を走る敵 0 の跡（ps + 64 付近）がくっきり刻まれている
    expect(f.depthAt(-1.6 + OFF, ps + 64)).toBeGreaterThan(0.95);
    expect(f.rimAt(-1.6 + HW + t.rimRadius, ps + 64)).toBeGreaterThan(0.5);
    // 空中にいる敵 1 は跡を残さない
    expect(f.depthAt(1.6 + OFF, ps + 24)).toBe(0);
  });

  describe('道の分岐と合流（011 REQ-COURSE-12）', () => {
    it('[REQ-COURSE-12] 行の横のずらし量は 16bit に入れて戻せる（±16m、1mm 未満の誤差）', () => {
      for (const v of [-9.5, -2.05, 0, 0.0004, 3.5, 9.5]) {
        const [hi, lo] = encodeShift(v);
        expect(hi).toBeGreaterThanOrEqual(0);
        expect(hi).toBeLessThanOrEqual(255);
        expect(Math.abs(decodeShift(hi, lo) - v)).toBeLessThan(0.001);
      }
    });

    it('[REQ-COURSE-12] 合流で道の中央をまたいでソリのいる側が変わっても、通った所の跡は動かない', () => {
      const f = new SnowField(HALF, t);
      // 右の道（ずらし量 +2）を x = 2 で走る
      let live = (_s: number): number => 2;
      let s = 0;
      while (s < 10) {
        f.update(DT, s, 2, true, undefined, (q) => live(q));
        s += 0.3;
      }
      const before = f.depthAt(2 + OFF, 5);
      expect(before).toBeGreaterThan(0.5);
      // 中央をまたいで左の道（ずらし量 −2）へ。後ろの行のずらし量は通ったときの +2 のまま
      live = () => -2;
      while (s < 14) {
        f.update(DT, s, -1, true, undefined, (q) => live(q));
        s += 0.3;
      }
      expect(f.depthAt(2 + OFF, 5)).toBeCloseTo(before, 6);
      expect(f.depthAt(-2 + OFF, 5)).toBe(0);
      expect(f.shiftOf(Math.floor(5 / f.cellS))).toBeCloseTo(2, 6);
      expect(f.fixedTo()).toBeGreaterThan(13);
      // 新しい跡は新しい位置に、まだ通っていない前方は今のずらし量
      expect(f.depthAt(-1 + OFF, 12.5)).toBeGreaterThan(0.5);
      expect(f.shiftOf(Math.floor(30 / f.cellS))).toBe(-2);
    });

    it('[REQ-COURSE-12] 敵 NPC の跡は NPC の所のずらし量で描き、反対側の道の NPC は描かない', () => {
      const f = new SnowField(HALF, t);
      // 道が前へ行くほど右へずれる（広がりが変わる所）
      const live = (q: number): number => 0.05 * q;
      let ps = 0;
      for (let i = 0; i < 40; i++) {
        f.update(
          DT,
          ps,
          0,
          true,
          [
            { id: 0, s: ps + 40, x: live(ps + 40) + 0.5, grounded: true },
            { id: 1, s: ps + 30, x: live(ps + 30) - 6, grounded: true },
          ],
          live,
        );
        ps += 0.3;
      }
      const sr = 40 + 6;
      expect(f.depthAt(live(sr) + 0.5 + OFF, sr)).toBeGreaterThan(0.5);
      // プレイヤーの所のずらし量（0 付近）で描くと、ここに跡が出てしまう
      expect(f.depthAt(0.5 + OFF, sr)).toBe(0);
      // 反対側の道（ずらし量から −6m）の NPC は描かない（その NPC だけが通った距離 36m の行は空）
      for (let x = -HALF - 7; x <= HALF + 3; x += 0.05) expect(f.depthAt(x, 36)).toBe(0);
    });
  });
});
