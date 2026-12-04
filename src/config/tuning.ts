/**
 * 調整値。操作感・見た目・難易度に関わる数値はここにだけ置く。
 * 値を変えたら、各機能の design.md の「調整値」表も同時に更新すること（AGENTS.md）。
 * 開発ビルドでは lil-gui からこのオブジェクトを直接書き換える。
 */

export type Vec3Tuple = [number, number, number];

export interface SledTuning {
  startSpeed: number;
  cruiseSpeed: number;
  accelTau: number;
  crashSpeedFactor: number;
  minSpeed: number;
  roadHalfWidth: number;
  halfWidth: number;
  steerGain: number;
  followTime: number;
  maxLateralSpeed: number;
  lateralAccel: number;
  dashDistance: number;
  dashDuration: number;
  dashMaxLateralSpeed: number;
}

export interface CameraTuning {
  offsetY: number;
  offsetZ: number;
  lookAhead: number;
  lookHeight: number;
  followRatio: number;
  lookRatio: number;
  lateralTau: number;
  heightFollow: number;
  fovMin: number;
  fovMax: number;
  fovSpeedLow: number;
  fovSpeedHigh: number;
  fovTau: number;
  rollPerSpeed: number;
  maxRoll: number;
  rollTau: number;
  traumaDecay: number;
  maxShake: number;
}

export interface FeelTuning {
  nearMissGap: number;
  nearMissGauge: number;
  fuelGauge: number;
  slowScale: number;
  slowDuration: number;
  slowCooldown: number;
  boostDuration: number;
  boostCruiseMultiplier: number;
  boostKick: number;
  jumpVelocity: number;
  gravity: number;
  spinSpeed: number;
  padBoost: number;
  scrapeMinPush: number;
  scrapeEdgeZone: number;
  scrapeInterval: number;
}

export interface VfxTuning {
  nearMissDuration: number;
  flashDuration: number;
  crashDuration: number;
  crashStrength: number;
  centerStrength: number;
  edgeInner: number;
  edgeOuter: number;
  moshBlock: number;
  moshFlow: number;
  flashStrength: number;
  risoDot: number;
  risoShift: number;
  sortLength: number;
  sortThreshold: number;
  sparkCount: number;
}

export interface ScoreTuning {
  coin: number;
  nearMiss: number;
  smash: number;
  trickBase: number;
  comboTimeout: number;
  comboStep: number;
  comboMaxSteps: number;
  comboStepBonus: number;
  clearBonus: number;
  timeBonusPerSecond: number;
}

export interface FlowTuning {
  countdown: number;
  goalDuration: number;
  goalTimeScale: number;
}

export interface CourseTuning {
  slopeAccel: number;
  slopeCruiseGain: number;
  minCruiseFactor: number;
  maxCruiseFactor: number;
  maxGrade: number;
  minRadius: number;
  pathStep: number;
  roadStep: number;
  groundHalfWidth: number;
  scenerySplit: number;
}

export interface SnowTuning {
  cover: number;
  coverEdge0: number;
  coverEdge1: number;
  snowColor: number;
  /** 雪の配色（REQ-SNOW-07。0%、25%、50%、75%、100% の位置の sRGB の色） */
  palette: number[];
  roadTone: number;
  fieldTone: number;
  coverTone: number;
  coverRamp: number;
  shadeRange: number;
  cavityTone: number;
  cavityDepth: number;
  band: number;
  bandSoft: number;
  bandStrength: number;
  contourLine: number;
  grain: number;
  grainRange: number;
  sheen: number;
  roadMottle: number;
  sparkle: number;
  sparkleRange: number;
  lumpHeight: number;
  bumpRange: number;
  nearBack: number;
  nearAhead: number;
  nearRowStep: number;
  nearColStep: number;
  nearFade: number;
  grooveDepth: number;
  grooveWidth: number;
  hullDepth: number;
  hullWidth: number;
  pushRatio: number;
  slump: number;
  landDepth: number;
  stampOffset: number;
  fieldCols: number;
  fieldRows: number;
  fieldCellS: number;
  bankHeight: number;
  bankCrest: number;
  bankWidth: number;
  fieldHeight: number;
  bankJitter: number;
  runnerOffset: number;
  carveMinRatio: number;
  carveMaxRate: number;
}

export interface FlickTuning {
  flickWindowMs: number;
  flickMinSpeed: number;
  swipeMinDistance: number;
}

export interface Tuning {
  /** 001 design: 描画 */
  render: {
    maxPixelRatio: number;
    antialias: boolean;
    fov: number;
    near: number;
    far: number;
  };
  /** 001 design: 画面レイアウト */
  layout: {
    desktopAspect: number;
  };
  /** 002 design: ソリの運動 */
  sled: SledTuning;
  /** 002 design: 入力 */
  input: FlickTuning;
  /** 002 design: ソリの見た目の傾き */
  sledView: {
    rollPerSpeed: number;
    maxRoll: number;
    yawPerSpeed: number;
  };
  /** 003 design: 追従カメラ */
  camera: CameraTuning;
  /** 004 design: ステージ生成 */
  stage: {
    startClear: number;
    goalClear: number;
    gapMargin: number;
    reachFactor: number;
    coinSpacing: number;
  };
  /** 004 design: 背景の街並みと見通し */
  scenery: {
    tileLength: number;
    behind: number;
    fogNear: number;
    fogFar: number;
  };
  /** 005 design: 当たり判定 */
  collision: {
    sledHalfLength: number;
    lookAhead: number;
    knockDuration: number;
    knockUpSpeed: number;
    coinSpin: number;
  };
  /** 011 design: コースの起伏とカーブ */
  course: CourseTuning;
  /** 006 design: 爽快演出 */
  feel: FeelTuning;
  /** 006 design: 画面効果（後処理、火花） */
  vfx: VfxTuning;
  /** 012 design: 雪の表現 */
  snow: SnowTuning;
  /** 006 / 007 design: 得点 */
  score: ScoreTuning;
  /** 007 design: 画面の流れ */
  flow: FlowTuning;
  /** 001 design: デモシーン（ゲーム画面では使わない） */
  demo: {
    scrollSpeed: number;
    tileLength: number;
    roadWidth: number;
    cameraOffset: Vec3Tuple;
    lookAt: Vec3Tuple;
    fogNear: number;
    fogFar: number;
  };
}

export const tuning: Tuning = {
  render: {
    maxPixelRatio: 2,
    antialias: true,
    fov: 60,
    near: 0.1,
    far: 150,
  },
  layout: {
    // CSS（styles.css の 18/39）と同じ値。変えるときは両方を直す
    desktopAspect: 9 / 19.5,
  },
  sled: {
    startSpeed: 20,
    cruiseSpeed: 45,
    accelTau: 6,
    crashSpeedFactor: 0.55,
    minSpeed: 12,
    roadHalfWidth: 3.5,
    halfWidth: 0.4,
    steerGain: 9,
    followTime: 0.08,
    maxLateralSpeed: 16,
    lateralAccel: 160,
    dashDistance: 2.6,
    dashDuration: 0.18,
    dashMaxLateralSpeed: 30,
  },
  input: {
    flickWindowMs: 80,
    flickMinSpeed: 2.2,
    swipeMinDistance: 0.08,
  },
  sledView: {
    rollPerSpeed: 0.025,
    maxRoll: 0.35,
    yawPerSpeed: 0.012,
  },
  camera: {
    offsetY: 3.2,
    offsetZ: 7.0,
    lookAhead: 12,
    lookHeight: 0.8,
    followRatio: 0.75,
    lookRatio: 0.6,
    lateralTau: 0.18,
    heightFollow: 0.6,
    fovMin: 62,
    fovMax: 80,
    fovSpeedLow: 20,
    fovSpeedHigh: 65,
    fovTau: 0.35,
    rollPerSpeed: 0.006,
    maxRoll: 0.08,
    rollTau: 0.15,
    traumaDecay: 1.6,
    maxShake: 0.35,
  },
  stage: {
    startClear: 120,
    goalClear: 80,
    gapMargin: 0.5,
    reachFactor: 0.5,
    coinSpacing: 4,
  },
  scenery: {
    tileLength: 60,
    behind: 20,
    fogNear: 35,
    fogFar: 120,
  },
  collision: {
    sledHalfLength: 0.9,
    lookAhead: 10,
    knockDuration: 1.2,
    knockUpSpeed: 7,
    coinSpin: 4,
  },
  course: {
    slopeAccel: 8,
    slopeCruiseGain: 2.5,
    minCruiseFactor: 0.75,
    maxCruiseFactor: 1.35,
    maxGrade: 0.12,
    minRadius: 100,
    pathStep: 1,
    roadStep: 2,
    groundHalfWidth: 80,
    scenerySplit: 10,
  },
  feel: {
    nearMissGap: 0.6,
    nearMissGauge: 0.2,
    fuelGauge: 0.35,
    slowScale: 0.45,
    slowDuration: 0.12,
    slowCooldown: 1.0,
    boostDuration: 3.0,
    boostCruiseMultiplier: 1.35,
    boostKick: 10,
    jumpVelocity: 10,
    gravity: 22,
    spinSpeed: 8,
    padBoost: 12,
    scrapeMinPush: 0.3,
    scrapeEdgeZone: 0.25,
    scrapeInterval: 0.3,
  },
  vfx: {
    nearMissDuration: 0.4,
    flashDuration: 0.45,
    crashDuration: 0.3,
    crashStrength: 0.5,
    centerStrength: 0.1,
    edgeInner: 0.25,
    edgeOuter: 0.95,
    moshBlock: 24,
    moshFlow: 0.06,
    flashStrength: 0.9,
    risoDot: 5,
    risoShift: 2,
    sortLength: 0.1,
    sortThreshold: 0.62,
    sparkCount: 28,
  },
  snow: {
    cover: 0.95,
    coverEdge0: 0.45,
    coverEdge1: 0.75,
    snowColor: 0xf4eae2,
    // Fuji morning（ADR 0005）
    palette: [0xf4eae2, 0xecc8b8, 0xc0b7be, 0x7989a7, 0x3e5079],
    roadTone: 0.05,
    fieldTone: 0.02,
    coverTone: 0.02,
    coverRamp: 0.9,
    shadeRange: 0.5,
    cavityTone: 0.22,
    cavityDepth: 0.08,
    band: 0.055,
    bandSoft: 0.3,
    bandStrength: 0.75,
    contourLine: 0.35,
    grain: 0.35,
    grainRange: 10,
    sheen: 0.25,
    roadMottle: 0.05,
    sparkle: 1.2,
    sparkleRange: 22,
    lumpHeight: 0.03,
    bumpRange: 30,
    nearBack: 8,
    nearAhead: 26,
    nearRowStep: 0.15,
    nearColStep: 0.1,
    nearFade: 6,
    grooveDepth: 0.09,
    grooveWidth: 0.13,
    hullDepth: 0.025,
    hullWidth: 0.35,
    pushRatio: 0.85,
    slump: 2,
    landDepth: 0.1,
    stampOffset: -0.5,
    fieldCols: 96,
    fieldRows: 128,
    fieldCellS: 0.08,
    bankHeight: 0.4,
    bankCrest: 0.35,
    bankWidth: 1.5,
    fieldHeight: 0.12,
    bankJitter: 0.35,
    runnerOffset: 0.3,
    carveMinRatio: 0.25,
    carveMaxRate: 260,
  },
  score: {
    coin: 50,
    nearMiss: 200,
    smash: 100,
    trickBase: 500,
    comboTimeout: 2.5,
    comboStep: 5,
    comboMaxSteps: 4,
    comboStepBonus: 0.5,
    clearBonus: 1000,
    timeBonusPerSecond: 100,
  },
  flow: {
    countdown: 3,
    goalDuration: 1.6,
    goalTimeScale: 0.35,
  },
  demo: {
    scrollSpeed: 20,
    tileLength: 60,
    roadWidth: 6,
    cameraOffset: [0, 3.5, 7],
    lookAt: [0, 1, -10],
    fogNear: 30,
    fogFar: 110,
  },
};
