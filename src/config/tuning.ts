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
  /** 横速度の上限（m/s。ソリの重み。REQ-SLED-06） */
  maxLateralSpeed: number;
  /** 横に速くするときの加速度の上限（m/s²） */
  lateralAccel: number;
  /** 横に遅くするときの減速度の上限（m/s²） */
  lateralBrake: number;
  dashDistance: number;
  /** 横ダッシュ（フリック）の急旋回の時間（s） */
  dashDuration: number;
  /** 急旋回中の横速度の上限（m/s） */
  dashMaxLateralSpeed: number;
  /** 急旋回中の横の加速度・減速度の上限（m/s²。REQ-SLED-20） */
  sharpAccel: number;
  sharpBrake: number;
  /** 指の速さがしきい値を下回ってから、急旋回を続ける時間（s） */
  sharpHold: number;
  /** 急旋回中に前進速度を落とす量（m/s²。横の速さが上限のとき。REQ-SLED-21） */
  sharpSpeedLoss: number;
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
  /** 止まっているときの縦の視野角（度）。ドリーズームで狭める前の値 */
  fov: number;
  /** 最高速でカメラを遠ざける割合（0.3 なら 1.3 倍の距離） */
  dollyPull: number;
  dollySpeedLow: number;
  dollySpeedHigh: number;
  dollyTau: number;
  /** kickFov で広げた角度が戻る速さ（s） */
  fovTau: number;
  rollPerSpeed: number;
  maxRoll: number;
  rollTau: number;
  traumaDecay: number;
  maxShake: number;
}

/** 004 design: 背景の街並みと見通し、交差点と横道（REQ-STAGE-08〜10） */
export interface SceneryTuning {
  tileLength: number;
  behind: number;
  fogNear: number;
  fogFar: number;
  /** タイルの片側に横道がある確率（左右それぞれ） */
  streetRate: number;
  /** 横道の幅（m） */
  streetWidth: number;
  /** 横道の路面と家並みの長さ（m。走る道の端から） */
  streetLength: number;
  /** 区画が月極駐車場になる確率 */
  parkingRate: number;
  /** 区画が小さな公園になる確率 */
  parkRate: number;
  /** 区画が商店（コンビニと昔ながらの店）になる確率（REQ-STAGE-11） */
  shopsRate: number;
}

export interface FeelTuning {
  /** 障害物の前端に到達する何秒前以内で衝突進路にいたかをニアミス対象とするか（s。REQ-FEEL-01） */
  nearMissDodgeTime: number;
  nearMissGauge: number;
  fuelGauge: number;
  slowScale: number;
  slowDuration: number;
  slowCooldown: number;
  /** スローの入り（1 → slowScale）にかける割合（スローの長さに対して） */
  slowRampIn: number;
  /** スローの抜け（slowScale → 1）を始める進行度（0..1） */
  slowRampOutStart: number;
  boostDuration: number;
  boostCruiseMultiplier: number;
  boostKick: number;
  jumpVelocity: number;
  gravity: number;
  spinSpeed: number;
  padBoost: number;
  /** ニアミスの後のひと伸びで上乗せする速度（m/s。REQ-FEEL-14） */
  surgeSpeed: number;
  /** ひと伸びの上乗せを保つ時間（実時間、s） */
  surgeHold: number;
  /** 保った後、上乗せが戻る時定数（s） */
  surgeTau: number;
  /** ひと伸びの瞬間に一気に広げる視野角（度） */
  surgeFovKick: number;
  scrapeMinPush: number;
  scrapeEdgeZone: number;
  scrapeInterval: number;
}

export interface VfxTuning {
  nearMissDuration: number;
  flashDuration: number;
  /** 強い効果が薄れたあと、ひと伸びが終わるまで保つ弱めの効果の強さ（REQ-FEEL-11） */
  surgeFxLevel: number;
  /** 弱めの効果が目標へ近づく時定数（s） */
  surgeFxFade: number;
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
  /** ニアミスの 3D 残像を置く間隔（実時間、s） */
  afterimageInterval: number;
  /** 残像1体が消えるまでの時間（実時間、s） */
  afterimageLife: number;
  /** 残像の最初の不透明度 */
  afterimageOpacity: number;
  /** 残像の色 */
  afterimageColor: number;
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

/** 007 design: 難易度（REQ-FLOW-12）。むずかしいで区間の値に掛ける倍率 */
export interface DifficultyTuning {
  hard: {
    obstacleChanceScale: number;
    maxObstaclesAdd: number;
    rowSpacingScale: number;
    cruiseSpeedScale: number;
  };
}

/** ゴール演出の、順位ごとの値（007 design「ゴール演出」） */
export interface GoalMoodTuning {
  /** 回り込んだ後のカメラ。angle は rad（0 が真正面、右が正）、radius・height・lookY は m、fov は度 */
  angle: number;
  radius: number;
  height: number;
  lookY: number;
  fov: number;
  /** ゴールの瞬間に噴き上げる紙吹雪の粒数 */
  burst: number;
  /** 噴き上げる上向きの速さ（m/s。最小と、乱数で足す幅） */
  burstUp: [number, number];
  /** ゴール後に上から降らせ続ける時間（s）と、1 秒あたりの粒数 */
  showerTime: number;
  showerRate: number;
  /** 紙吹雪の色（RGB 0..1） */
  colors: Vec3Tuple[];
}

/** 007 design: ゴール演出（REQ-FLOW-04） */
export interface GoalTuning {
  /** 1 位・2 位から最下位の手前まで・最下位 */
  win: GoalMoodTuning;
  good: GoalMoodTuning;
  defeat: GoalMoodTuning;
  camera: {
    /** 真後ろから回り込み終わるまで（s） */
    swingTime: number;
    /** 回り込む前のカメラ（m。ソリからの距離、高さ、前を見る距離、見る高さ） */
    startRadius: number;
    startHeight: number;
    startLookAhead: number;
    startLookY: number;
    /** 回り込んだ後に見る、ソリの原点から前方の距離（m） */
    lookAhead: number;
    /** 回り込んだ後の左右の揺れ（始めるまで s、角速度 rad/s、振れ幅 rad、強まるまで s） */
    swayDelay: number;
    swaySpeed: number;
    swayAmp: number;
    swayRamp: number;
  };
  /** 1 位のときの、日の光の強さの倍率 */
  winSunScale: number;
  confetti: {
    /** 同時に出せる粒の数（リングバッファの大きさ） */
    max: number;
    /** 粒の大きさ（m）、不透明度 */
    size: number;
    opacity: number;
    /** 重力（m/s²）、落ちる速さの上限（m/s）、空気抵抗（1/s） */
    gravity: number;
    maxFall: number;
    drag: number;
    /** ひらひら揺れる速さ（rad/s）と、揺れの速さ（m/s） */
    flutterSpeed: number;
    flutterAmp: number;
    /** 粒の寿命（s。最小と、乱数で足す幅） */
    life: [number, number];
    /** 噴き上げる粒の出る範囲（m。横幅、前後の幅、前後の中心のずれ、高さの最小、高さの幅） */
    burstArea: [number, number, number, number, number];
    /** 噴き上げる粒の横・前後の速さの幅（m/s） */
    burstSpread: [number, number];
    /** 降らせる粒の出る範囲（m。並びは burstArea と同じ） */
    showerArea: [number, number, number, number, number];
    /** 降らせる粒の横・前後の速さの幅と、落ちる初速（m/s） */
    showerSpread: [number, number];
    showerFall: number;
  };
}

/** 007 design: タイトルの四つん這いの乗り手 4 人（REQ-FLOW-01） */
export interface TitleTuning {
  /** ソリの原点から前方への距離（m。奥・左から順に 4 人分） */
  ahead: number[];
  /** 横の位置（m。道の中心から、右が正） */
  x: number[];
  /** 向き（rad。道の前方からの回転。π でカメラの方を向く） */
  yaw: number;
  /** 体の上下の揺れ（m、Hz） */
  bobAmp: number;
  bobFreq: number;
  /** タイトルのカメラワーク（順に切り替える） */
  shots: TitleShotTuning[];
  /** 4 人の後ろに乱雑に置くソリ（乗り手は乗せない） */
  sleds: TitleSledTuning[];
  /** 置いたソリを雪に沈める深さ（m） */
  sledSink: number;
  /** 四つん這いの乗り手を雪に沈める深さ（m。ひざと手が少し埋もれる） */
  riderSink: number;
}

/** タイトルに置くソリ 1 台（007 design）。位置はソリの原点から（m）、角度は rad */
export interface TitleSledTuning {
  /** 'player'（元の色）か、ライバルの色の番号（013 の RIVAL_COLORS） */
  color: 'player' | number;
  ahead: number;
  x: number;
  /** 向き（道の前方からの回転）、横の傾き（±π/2 で横倒し、π で逆さま）、前後の傾き */
  yaw: number;
  roll: number;
  pitch: number;
}

/** タイトルのカメラの撮り方 1 つ（007 design）。位置は [ソリの原点からの前方 m, 横 m, 道からの高さ m] */
export interface TitleShotTuning {
  name: string;
  /** この撮り方を使う時間（s） */
  duration: number;
  /** 縦の視野角（度） */
  fov: number;
  eye: Vec3Tuple;
  eyeEnd: Vec3Tuple;
  look: Vec3Tuple;
  lookEnd: Vec3Tuple;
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
  /** 坂の頂上で浮くのに要る、遠心力が重力を超える分（m/s²。REQ-COURSE-09） */
  hopMinAccel: number;
  /** 道の分岐で、道が横へ広がる速さの上限（m/m。REQ-COURSE-12） */
  maxForkDrift: number;
  /** カーブのバンクの角度 = bankGain × 曲がる速さ（rad/m）（REQ-COURSE-10） */
  bankGain: number;
  /** バンクの角度の上限（rad） */
  maxBank: number;
  /** カメラをバンクに合わせて傾ける割合 */
  cameraBankRatio: number;
}

export interface SnowTuning {
  cover: number;
  coverEdge0: number;
  coverEdge1: number;
  /** 日向の雪の色（ソフトアイボリー。REQ-SNOW-07） */
  snowColor: number;
  snowPale: number;
  shadowColor: number;
  packedColor: number;
  rimColor: number;
  roadPale: number;
  fieldPale: number;
  roadMottle: number;
  wrap: number;
  rim: number;
  rimPower: number;
  packedTint: number;
  grain: number;
  grainRange: number;
  sparkle: number;
  sparkleRange: number;
  lumpHeight: number;
  bumpRange: number;
  nearBack: number;
  nearAhead: number;
  nearRowStep: number;
  nearColStep: number;
  nearFade: number;
  /** 動的圧雪（REQ-SNOW-03） */
  snowDepth: number;
  rimHeight: number;
  grooveWidth: number;
  /** ソリの底で押す幅（m。中心から片側） */
  hullWidth: number;
  /** ソリの底で押す R（0..1） */
  hullPress: number;
  /** ソリの底の筆の縁のなだらかさ（m） */
  hullEdge: number;
  rimRadius: number;
  rimWidth: number;
  rimStrength: number;
  turnRim: number;
  turnSlip: number;
  landPress: number;
  recover: number;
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
  /** 雪の起伏（REQ-SNOW-09） */
  roadRelief: number;
  roadReliefTilt: number;
  reliefLength: number;
  fieldRelief: number;
  fieldReliefLength: number;
  carveMinRatio: number;
  carveMaxRate: number;
  /** 路肩（土手の根元）：除雪の雪の盛り上がり（でこぼこの振れ幅に対する倍）と幅、ペールブルーを減らす量と幅（REQ-SNOW-02） */
  edgeLift: number;
  edgeLiftWidth: number;
  edgeShade: number;
  edgeShadeWidth: number;
  /** 押し固めた所の氷の光沢、押し出した雪の縁の明るさとリム光、日向の斜面の明るさ、陰の始まり（REQ-SNOW-07） */
  sheen: number;
  pushedBright: number;
  pushedRim: number;
  sunBoost: number;
  shadeStart: number;
  /** 溝・路肩の根元の簡易 AO（REQ-SNOW-07） */
  aoPacked: number;
  aoEdge: number;
  aoMin: number;
  /** きらめき：押し固めた所で弱める割合、中距離の柔らかい層の明るさと届く距離（sparkleRange に対する倍） */
  sparklePackedFade: number;
  shimmer: number;
  shimmerRange: number;
  /** 雪を載せる物の足元の接地 AO（足元の明るさの倍と高さ m）、壁のムラ、雪の縁の湿り（REQ-SNOW-01） */
  groundAo: number;
  groundAoHeight: number;
  wallGrime: number;
  dampEdge: number;
}

/** 012 design: 色と光（REQ-SNOW-08。ADR 0006） */
export interface LightTuning {
  exposure: number;
  sunElevation: number;
  sunAzimuth: number;
  sunIntensity: number;
  hemiIntensity: number;
  /** 晴れた雪山の朝（012 REQ-SNOW-10〜13、ADR 0008）。色は 16 進（sRGB） */
  sunColor: number;
  skyLight: number;
  groundLight: number;
  skyZenith: number;
  /** 地平線の霞の色。背景とフォグの色にも使う */
  skyHorizon: number;
  sunTint: number;
  mountainSnow: number;
  shadowHeight: number;
  dustCount: number;
  dustSize: number;
  leak: number;
  vignette: number;
  /** 写真のような色の仕上げ（REQ-SNOW-08）。起動時に決める（シェーダーに埋め込む） */
  gradeContrast: number;
  gradeSaturation: number;
  gradeGlow: number;
  gradeGlowStart: number;
}

/** 008 design: サウンド */
export interface AudioTuning {
  bgmVolume: number;
  resultRatio: number;
  fadeIn: number;
  fadeOut: number;
  duckTime: number;
  pauseFade: number;
  /** 効果音全体の音量（コンプレッサーの後。REQ-AUDIO-12） */
  sfxVolume: number;
  /** 雪を押し固めて進む音（REQ-AUDIO-06） */
  snowVolume: number;
  /** ジェット音（REQ-AUDIO-08） */
  jetVolume: number;
  /** 風の音 */
  windVolume: number;
  /** 一度だけ鳴る音 */
  cueVolume: number;
  /** 速さの割合 v が 0 になる速さ（m/s） */
  sfxSpeedLow: number;
  /** 速さの割合 v が 1 になる速さ（m/s） */
  sfxSpeedHigh: number;
  /** 浮いたときに雪の音を消す時定数（s） */
  airFade: number;
  /** この時間浮いていたら、着地の強さが最大（s） */
  landAirMax: number;
  /** 着地の沈み込みが消える時定数（s） */
  landDecay: number;
  /** コンボでコインの音を上げる上限（半音） */
  coinStepMax: number;
  /** 同時に鳴る一度だけの音の数 */
  voiceLimit: number;
}

export interface FlickTuning {
  flickWindowMs: number;
  flickMinSpeed: number;
  /** ドラッグ中に急旋回とみなす指の横速度（画面幅/s。REQ-SLED-20） */
  sharpMinSpeed: number;
  swipeMinDistance: number;
}

/** 002 design「乗り手」: 乗り手の姿勢と反動 */
export interface RiderTuning {
  /** 姿勢の重みが目標に近づく時定数（s。REQ-SLED-27） */
  blendTime: number;
  /** 横の速さが上限のときの上体の傾き（rad） */
  leanRoll: number;
  /** 急旋回で足す傾き（rad）と、曲がる向きへのひねり（rad） */
  sharpRoll: number;
  sharpTwist: number;
  /** ブースト中の前かがみ（rad） */
  tuck: number;
  /** 横の加速度による上体の揺れ（rad/(m/s²)） */
  swayPerAccel: number;
  /** 反動のばねの固有角振動数（rad/s）と減衰比 */
  springFreq: number;
  springDamping: number;
  /** 衝突でつんのめる速さ、着地で沈み込む速さ、ニアミスで身をすくめる速さ（rad/s） */
  crashPitch: number;
  landDip: number;
  flinchRoll: number;
  /** 最高速での細かい揺れの大きさ（rad） */
  shake: number;
  /** ニアミスの回避の姿勢を保つ時間（実時間、s。REQ-SLED-28） */
  dodgeHold: number;
  /** 回避の姿勢へ入る時定数と、戻る時定数（s） */
  dodgeIn: number;
  dodgeOut: number;
  /** 回避の姿勢で上体を倒す量（rad） */
  dodgeRoll: number;
}

/** 007 design「ワイプ」: 乗り手とソリを前から映す小窓のカメラ */
export interface WipeTuning {
  /** 縦の視野角（度） */
  fov: number;
  /** ソリの原点からカメラまでの前方の距離（m）と高さ（m） */
  distance: number;
  height: number;
  /** 骨格がないときの見る点の高さ（m。ソリの原点から） */
  lookHeight: number;
  /** 頭の骨から顔の中心までの高さ（m） */
  faceLift: number;
  /** カメラが位置を追う時定数（s） */
  follow: number;
}

export interface RivalTuning {
  /** 敵 NPC の台数 */
  count: number;
  /** スタート時の敵ごとの前方距離間隔（m） */
  startDistanceStep: number;
  /** 敵がプレイヤーより後ろにいるときの加速ゲイン（1/s） */
  catchUpGain: number;
  /** 後方からの追い上げ速度の上限（m/s） */
  catchUpMax: number;
  /** 敵がプレイヤーより前にいるときの減速ゲイン（1/s） */
  holdBackGain: number;
  /** 前方でのペース調整（減速）の上限（m/s） */
  holdBackMax: number;
  /** 巡航速度に対する最低速度の倍率 */
  minSpeedFactor: number;
  /** 巡航速度に対する最高速度の倍率 */
  maxSpeedFactor: number;
  /** 目標速度へ追従する時定数（s） */
  speedTau: number;
  /** 3 台の基本ペース差の広がり（倍率） */
  paceSpread: number;
  /** 時間による緩やかなペース変動の振幅（倍率） */
  waveAmp: number;
  /** ペース変動の角周波数（rad/s） */
  waveFreq: number;
  /** 障害物を先読みして回避を始める距離（m） */
  avoidLookAhead: number;
  /** 障害物を避けるときの横の余裕（m） */
  avoidMargin: number;
  /** 敵 NPC の横移動の最高速（m/s） */
  lateralSpeed: number;
  /** 敵 NPC の横移動の加速度（m/s²） */
  lateralAccel: number;
  /** 敵との通常接触時に残るプレイヤー速度の割合 */
  bumpSpeedRetention: number;
  /** 敵との通常接触時の横弾き初速（m/s） */
  bumpPushVx: number;
  /** 同じ敵と連続接触しない間隔（s） */
  bumpCooldown: number;
  /** ブーストで弾き飛ばされた敵の減速時間（s） */
  smashStunTime: number;
  /** AI 個性ごとの走り方（REQ-RIVAL-09） */
  profiles: Record<'daredevil' | 'cruiser' | 'blocker', RivalProfileTuning>;
  /** ブースト中に上乗せする速度（巡航速度に対する倍率） */
  boostSpeedBonus: number;
  /** ブースト中に最高速度の倍率へ足す分 */
  boostMaxSpeedBonus: number;
  /** 後半のペースアップを始めるステージ進行率（0..1） */
  latePaceStart: number;
  /** ジャンプ台・加速パネルを探す最小の先読み距離（m） */
  gimmickLookAhead: number;
  /** ブロックする、背後のプレイヤーとの前後距離の下限（m） */
  blockGapMin: number;
  /** ブロックする、背後のプレイヤーとの前後距離の上限（m） */
  blockGapMax: number;
  /** ブロックする、プレイヤーとの横のずれの上限（m） */
  blockLateral: number;
  /** ブロックの重み（横位置の差 1m あたりのコスト） */
  blockWeight: number;
  /** 追い抜き抵抗ブーストを出す、すぐ後ろのプレイヤーとの距離（m） */
  resistGap: number;
  /** 追い抜き抵抗ブーストの長さ（s） */
  resistBoostTime: number;
  /** 追い抜き抵抗ブーストの再発動までの間隔（s） */
  resistCooldown: number;
  /** 追い抜き抵抗ブーストの発動時に足す速度（m/s） */
  resistKick: number;
  /** 加速パネルを踏んだときの加速（プレイヤーの padBoost に対する倍率） */
  padBoostScale: number;
  /** 加速パネルを踏んだときのブーストの長さ（s） */
  padBoostTime: number;
  /** 急旋回の姿勢にする横速度（lateralSpeed に対する割合） */
  sharpThreshold: number;
  /** 急旋回の見た目の振り出し量（SledView の drift に渡す値） */
  sharpDrift: number;
}

/** 敵 NPC の AI 個性 1 種の走り方（013 REQ-RIVAL-09） */
export interface RivalProfileTuning {
  /** 回避の先読み距離の倍率 */
  lookAheadScale: number;
  /** 回避の余裕の倍率 */
  marginScale: number;
  /** 横移動の最高速の倍率 */
  lateralSpeedScale: number;
  /** 横移動の加速度の倍率 */
  lateralAccelScale: number;
  /** ジャンプ台・加速パネルを狙う強さ（コストから引く量） */
  gimmickDesire: number;
  /** 背後から迫るプレイヤーをブロックする強さ（0 ならしない） */
  blockStrength: number;
  /** ステージ後半に上乗せするペース（巡航速度に対する倍率） */
  latePaceBonus: number;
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
    /** 急旋回の振り出しのヨーとロール（rad。REQ-SLED-22） */
    driftYaw: number;
    driftRoll: number;
    /** 振り出しのばねの固有角速度（rad/s）と減衰比（小さいほどゆり戻しが大きい） */
    driftFreq: number;
    driftDamping: number;
  };
  /** 002 design: 乗り手の姿勢（REQ-SLED-24〜27） */
  rider: RiderTuning;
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
  scenery: SceneryTuning;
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
  /** 012 design: 色と光（ADR 0006） */
  light: LightTuning;
  /** 006 / 007 design: 得点 */
  score: ScoreTuning;
  /** 008 design: サウンド */
  audio: AudioTuning;
  /** 007 design: 画面の流れ */
  flow: FlowTuning;
  /** 007 design: ワイプ（REQ-FLOW-11） */
  wipe: WipeTuning;
  /** 007 design: 難易度（REQ-FLOW-12） */
  difficulty: DifficultyTuning;
  /** 007 design: タイトルの乗り手（REQ-FLOW-01） */
  title: TitleTuning;
  /** 007 design: ゴール演出（REQ-FLOW-04） */
  goal: GoalTuning;
  /** 013 design: 敵 NPC（ライバルソリ） */
  rival: RivalTuning;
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
    maxLateralSpeed: 7.5,
    lateralAccel: 22,
    lateralBrake: 30,
    dashDistance: 2.6,
    dashDuration: 0.25,
    dashMaxLateralSpeed: 22,
    sharpAccel: 80,
    sharpBrake: 90,
    sharpHold: 0.15,
    sharpSpeedLoss: 10,
  },
  input: {
    flickWindowMs: 80,
    flickMinSpeed: 2.2,
    sharpMinSpeed: 1.8,
    swipeMinDistance: 0.08,
  },
  sledView: {
    rollPerSpeed: 0.04,
    maxRoll: 0.5,
    yawPerSpeed: 0.02,
    driftYaw: 0.75,
    driftRoll: 0.2,
    driftFreq: 13,
    driftDamping: 0.45,
  },
  rider: {
    blendTime: 0.12,
    leanRoll: 0.35,
    sharpRoll: 0.3,
    sharpTwist: 0.45,
    tuck: 0.55,
    swayPerAccel: 0.012,
    springFreq: 11,
    springDamping: 0.4,
    crashPitch: 14,
    landDip: 5,
    flinchRoll: 5,
    shake: 0.025,
    dodgeHold: 0.6,
    dodgeIn: 0.04,
    dodgeOut: 0.25,
    dodgeRoll: 0.45,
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
    fov: 62,
    dollyPull: 0.5,
    dollySpeedLow: 20,
    dollySpeedHigh: 65,
    dollyTau: 0.35,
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
    streetRate: 0.55,
    streetWidth: 5,
    streetLength: 48,
    parkingRate: 0.15,
    parkRate: 0.12,
    shopsRate: 0.14,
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
    maxGrade: 0.16,
    minRadius: 100,
    pathStep: 1,
    roadStep: 2,
    groundHalfWidth: 80,
    scenerySplit: 10,
    hopMinAccel: 3,
    maxForkDrift: 0.14,
    bankGain: 30,
    maxBank: 0.17,
    cameraBankRatio: 0.6,
  },
  feel: {
    nearMissDodgeTime: 0.35,
    nearMissGauge: 0.2,
    fuelGauge: 0.35,
    slowScale: 0.45,
    slowDuration: 0.486,
    slowCooldown: 1.0,
    slowRampIn: 0.22,
    slowRampOutStart: 0.55,
    boostDuration: 3.0,
    boostCruiseMultiplier: 1.35,
    boostKick: 10,
    jumpVelocity: 10,
    gravity: 22,
    spinSpeed: 8,
    padBoost: 12,
    surgeSpeed: 10,
    surgeHold: 0.35,
    surgeTau: 0.25,
    surgeFovKick: 8,
    scrapeMinPush: 0.3,
    scrapeEdgeZone: 0.25,
    scrapeInterval: 0.3,
  },
  vfx: {
    nearMissDuration: 1.62,
    flashDuration: 1.8225,
    surgeFxLevel: 0.35,
    surgeFxFade: 0.15,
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
    afterimageInterval: 0.09,
    afterimageLife: 0.32,
    afterimageOpacity: 0.45,
    afterimageColor: 0x22c8ff,
  },
  snow: {
    cover: 0.95,
    coverEdge0: 0.45,
    coverEdge1: 0.75,
    snowColor: 0xf6eee1,
    snowPale: 0xe0e9f4,
    shadowColor: 0x9bb2d6,
    packedColor: 0x8ea2c2,
    rimColor: 0xdce8ff,
    roadPale: 0.35,
    fieldPale: 0.08,
    roadMottle: 0.2,
    wrap: 0.45,
    rim: 0.35,
    rimPower: 4,
    packedTint: 0.5,
    grain: 0.35,
    grainRange: 10,
    sparkle: 1.2,
    sparkleRange: 22,
    lumpHeight: 0.03,
    bumpRange: 30,
    nearBack: 8,
    nearAhead: 26,
    nearRowStep: 0.15,
    nearColStep: 0.1,
    nearFade: 6,
    snowDepth: 0.18,
    rimHeight: 0.06,
    grooveWidth: 0.12,
    hullWidth: 0.4,
    hullPress: 0.8,
    hullEdge: 0.06,
    rimRadius: 0.1,
    rimWidth: 0.07,
    rimStrength: 0.7,
    turnRim: 1.0,
    turnSlip: 0.4,
    landPress: 0.7,
    recover: 0,
    stampOffset: 0.5,
    fieldCols: 512,
    fieldRows: 2048,
    fieldCellS: 0.06,
    bankHeight: 0.4,
    bankCrest: 0.35,
    bankWidth: 1.5,
    fieldHeight: 0.12,
    bankJitter: 0.35,
    runnerOffset: 0.25,
    roadRelief: 0.15,
    roadReliefTilt: 0.02,
    reliefLength: 14,
    fieldRelief: 0.4,
    fieldReliefLength: 9,
    carveMinRatio: 0.25,
    carveMaxRate: 260,
    edgeLift: 0.55,
    edgeLiftWidth: 1.1,
    edgeShade: 0.18,
    edgeShadeWidth: 0.95,
    sheen: 0.55,
    pushedBright: 0.55,
    pushedRim: 0.45,
    sunBoost: 0.16,
    shadeStart: 0.18,
    aoPacked: 0.24,
    aoEdge: 0.14,
    aoMin: 0.65,
    sparklePackedFade: 0.65,
    shimmer: 0.28,
    shimmerRange: 1.65,
    groundAo: 0.72,
    groundAoHeight: 0.95,
    wallGrime: 0.07,
    dampEdge: 0.1,
  },
  light: {
    exposure: 0.88,
    sunElevation: 22,
    sunAzimuth: 60,
    sunIntensity: 1.9,
    hemiIntensity: 2.0,
    sunColor: 0xffd3a8,
    skyLight: 0xa8c3ee,
    groundLight: 0xf3e3d3,
    skyZenith: 0x6f9bd8,
    skyHorizon: 0xdde3ee,
    sunTint: 0xffc79a,
    mountainSnow: 0xf4f6fb,
    shadowHeight: 0.9,
    dustCount: 240,
    dustSize: 0.035,
    leak: 0.45,
    vignette: 0.22,
    gradeContrast: 0.14,
    gradeSaturation: 1.09,
    gradeGlow: 0.26,
    gradeGlowStart: 0.66,
  },

  audio: {
    bgmVolume: 0.6,
    resultRatio: 0.45,
    fadeIn: 0.3,
    fadeOut: 1.0,
    duckTime: 0.8,
    pauseFade: 0.2,
    sfxVolume: 0.9,
    snowVolume: 0.35,
    jetVolume: 0.17,
    windVolume: 0.25,
    cueVolume: 0.8,
    sfxSpeedLow: 10,
    sfxSpeedHigh: 65,
    airFade: 0.03,
    landAirMax: 0.9,
    landDecay: 0.35,
    coinStepMax: 7,
    voiceLimit: 12,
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
  wipe: {
    fov: 14,
    distance: 2.0,
    height: 1.0,
    lookHeight: 0.8,
    faceLift: -0.02,
    follow: 0.06,
  },
  difficulty: {
    hard: {
      obstacleChanceScale: 1.3,
      maxObstaclesAdd: 1,
      rowSpacingScale: 0.85,
      cruiseSpeedScale: 1.08,
    },
  },
  title: {
    ahead: [6.6, 5.4, 4.2, 3.0],
    x: [-0.95, -0.32, 0.32, 0.95],
    yaw: 2.75,
    bobAmp: 0.02,
    bobFreq: 0.8,
    sleds: [
      // 普通に置く
      { color: 'player', ahead: 9.0, x: -1.7, yaw: 0.5, roll: 0, pitch: 0 },
      // 横倒し
      { color: 0, ahead: 8.3, x: 1.1, yaw: -0.9, roll: Math.PI / 2, pitch: 0 },
      // 逆さま
      { color: 1, ahead: 10.8, x: 0.1, yaw: 2.2, roll: Math.PI, pitch: 0 },
      // 普通に置く（斜め）
      { color: 2, ahead: 11.8, x: 2.0, yaw: -2.6, roll: 0, pitch: 0 },
    ],
    sledSink: 0.15,
    riderSink: 0.06,
    shots: [
      // 全体：後ろの少し高い所から 4 人を斜めに見下ろし、少し寄る
      {
        name: '全体',
        duration: 4.5,
        fov: 62,
        eye: [-2, 0, 2.0],
        eyeEnd: [-1.2, 0, 1.8],
        look: [5, 0, 0.2],
        lookEnd: [5, 0, 0.2],
      },
      // ドアップ：手前の 1 人の顔の正面、低い所から大写しにして、ゆっくり寄る
      {
        name: 'ドアップ',
        duration: 3.5,
        fov: 30,
        eye: [1.3, 0.25, 0.42],
        eyeEnd: [1.6, 0.36, 0.4],
        look: [2.3, 0.66, 0.44],
        lookEnd: [2.3, 0.66, 0.44],
      },
      // 望遠風：正面のずっと先の低い所から、狭い画角で列を圧縮して見せる。見る点を横へ流す
      {
        name: '望遠風',
        duration: 4.5,
        fov: 10,
        eye: [-22, -1.2, 0.5],
        eyeEnd: [-22, 1.2, 0.5],
        look: [4.8, -0.5, 0.25],
        lookEnd: [4.8, 0.5, 0.25],
      },
      // 上から：真上近くから見下ろし、ゆっくり上がる
      {
        name: '上から',
        duration: 4,
        fov: 45,
        eye: [4.0, 0, 10],
        eyeEnd: [4.0, 0, 12],
        look: [4.5, 0, 0],
        lookEnd: [4.5, 0, 0],
      },
    ],
  },
  goal: {
    win: {
      angle: 0.52,
      radius: 3.8,
      height: 1.12,
      lookY: 0.88,
      fov: 44,
      burst: 140,
      burstUp: [5.5, 5.0],
      showerTime: 8,
      showerRate: 28,
      colors: [
        [1.0, 0.84, 0.22],
        [0.24, 0.91, 1.0],
        [1.0, 0.37, 0.66],
        [1.0, 1.0, 1.0],
      ],
    },
    good: {
      angle: 0.56,
      radius: 4.3,
      height: 1.52,
      lookY: 0.82,
      fov: 50,
      burst: 95,
      burstUp: [4.0, 3.5],
      showerTime: 4,
      showerRate: 14,
      colors: [
        [0.24, 0.91, 1.0],
        [0.48, 0.94, 0.34],
        [1.0, 1.0, 1.0],
      ],
    },
    defeat: {
      angle: 0.62,
      radius: 5.2,
      height: 2.25,
      lookY: 0.65,
      fov: 55,
      burst: 22,
      burstUp: [1.8, 1.5],
      showerTime: 0,
      showerRate: 0,
      colors: [
        [0.66, 0.73, 0.84],
        [0.85, 0.9, 0.96],
      ],
    },
    camera: {
      swingTime: 1.35,
      startRadius: 5.5,
      startHeight: 2.3,
      startLookAhead: 8.0,
      startLookY: 0.9,
      lookAhead: 0.15,
      swayDelay: 1.2,
      swaySpeed: 0.85,
      swayAmp: 0.16,
      swayRamp: 0.8,
    },
    winSunScale: 1.28,
    confetti: {
      max: 180,
      size: 0.24,
      opacity: 0.95,
      gravity: 5.5,
      maxFall: 2.4,
      drag: 1.4,
      flutterSpeed: 5.5,
      flutterAmp: 0.9,
      life: [2.0, 1.8],
      burstArea: [7.0, 6.0, 1.5, 0.6, 1.8],
      burstSpread: [5.5, 4.5],
      showerArea: [8.5, 8.0, 1.6, 4.2, 2.5],
      showerSpread: [1.6, 1.4],
      showerFall: 0.4,
    },
  },
  rival: {
    count: 3,
    startDistanceStep: 8,
    catchUpGain: 0.28,
    catchUpMax: 12,
    holdBackGain: 0.16,
    holdBackMax: 7,
    minSpeedFactor: 0.72,
    maxSpeedFactor: 1.32,
    speedTau: 0.65,
    paceSpread: 0.035,
    waveAmp: 0.025,
    waveFreq: 0.45,
    avoidLookAhead: 26,
    avoidMargin: 0.45,
    lateralSpeed: 7.5,
    lateralAccel: 28,
    bumpSpeedRetention: 0.88,
    bumpPushVx: 5.5,
    bumpCooldown: 0.6,
    smashStunTime: 1.1,
    profiles: {
      // シアン：キワ攻め・アクロバット型
      daredevil: {
        lookAheadScale: 0.62,
        marginScale: 0.45,
        lateralSpeedScale: 1.38,
        lateralAccelScale: 1.75,
        gimmickDesire: 14,
        blockStrength: 0,
        latePaceBonus: 0,
      },
      // ライム：安全ライン・後半伸び型
      cruiser: {
        lookAheadScale: 1.45,
        marginScale: 1.35,
        lateralSpeedScale: 0.88,
        lateralAccelScale: 0.8,
        gimmickDesire: 3,
        blockStrength: 0,
        latePaceBonus: 0.055,
      },
      // マゼンタ：アグレッシブ・ブロック型
      blocker: {
        lookAheadScale: 0.95,
        marginScale: 0.85,
        lateralSpeedScale: 1.12,
        lateralAccelScale: 1.25,
        gimmickDesire: 5,
        blockStrength: 1.0,
        latePaceBonus: 0.015,
      },
    },
    boostSpeedBonus: 0.18,
    boostMaxSpeedBonus: 0.14,
    latePaceStart: 0.35,
    gimmickLookAhead: 24,
    blockGapMin: 2,
    blockGapMax: 24,
    blockLateral: 2.8,
    blockWeight: 1.4,
    resistGap: 10,
    resistBoostTime: 1.4,
    resistCooldown: 6.5,
    resistKick: 6,
    padBoostScale: 0.75,
    padBoostTime: 1.0,
    sharpThreshold: 0.78,
    sharpDrift: 0.45,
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
