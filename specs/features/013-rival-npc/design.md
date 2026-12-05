---
id: 013-rival-npc
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-06
---

# 013 敵 NPC（ライバルソリ） — 設計

## 概要
敵 NPC のシミュレーションは `src/sim/rival/rival.ts` に純粋ロジックとして実装し（`three`・DOM 非依存）、`GameSim` に統合する。
描画は `SledView` にカラーティント対応を追加したうえで `src/render/game/RivalView.ts` が 3 台分を管理し、`GameView` に組み込む。順位は `Hud` と `GameScreens` に表示する。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-RIVAL-01 | `sim/rival/rival.ts` の `createRivals`、`GameSim.rivals` |
| REQ-RIVAL-02 | `sim/rival/rival.ts` の `rivalTargetSpeed`、`stepRival` |
| REQ-RIVAL-03 | `sim/rival/rival.ts` の `chooseSafeTargetX`、`stepRival` |
| REQ-RIVAL-04 | `GameSim.collideRivals`、`events.ts`（`rivalBump`, `rivalSmash`）、`eventFeedback.ts`、`cues.ts` |
| REQ-RIVAL-05 | `GameSim.collideRivals`（`rival.threatened` → `nearMiss` イベント） |
| REQ-RIVAL-06 | `sim/rival/rival.ts` の `computePlace`、`GameSim.place()`、`GameSim.finishPlace` |
| REQ-RIVAL-07 | `render/game/SledView.ts`（`tint` オプション）、`render/game/RivalView.ts`、`GameView.ts` |
| REQ-RIVAL-08 | `ui/Hud.ts`、`ui/GameScreens.ts`、`core/App.ts`、`styles.css` |
| REQ-RIVAL-09 | `sim/rival/rival.ts`（`RivalPersonality`・調整値 `rival.profiles`・`chooseSafeTargetX`・ギミック連動・追い抜き抵抗ブースト）、`RivalView.ts`（`boosting`・`sharpDir` 反映） |

## データ構造（`src/sim/rival/rival.ts`）
```ts
export interface RivalState {
  readonly id: number;
  /** 表示用の識別色（0xRRGGBB） */
  readonly color: number;
  /** 個別の基本ペース係数オフセット（例: +0.03, 0, -0.025） */
  readonly paceOffset: number;
  /** リズム変動の位相（rad） */
  readonly wavePhase: number;
  x: number;
  prevX: number;
  vx: number;
  targetX: number;
  distance: number;
  prevDistance: number;
  speed: number;
  /** 吹き飛び演出用の高さ・縦速度・回転（ブースト衝突時） */
  y: number;
  prevY: number;
  vy: number;
  spin: number;
  prevSpin: number;
  /** プレイヤーとの連続接触を防ぐ残り時間（s） */
  bumpCooldown: number;
  /** ブーストで弾き飛ばされた後の減速残り時間（s） */
  stunTimer: number;
  /** 直前（nearMissDodgeTime 以内）にプレイヤーと横幅が重なっていた */
  threatened: boolean;
  /** 追い抜き時のニアミス判定済みフラグ（再び後方に戻ると解除） */
  nearMissed: boolean;
  finished: boolean;
  finishTime: number;
}
```

## ラバーバンド速度調整（`rivalTargetSpeed`）
プレイヤーとの距離差 `gap = rival.distance - playerDistance`（敵が前にいれば正、後ろなら負）から目標速度を決める：
- `cruise = cruiseSpeedAt(stage, rival.distance)`（プレイヤーと同じ区間巡航速度）
- 追従補正 `adjust`：
  - `gap < 0`（敵が後方）：`min(-gap * catchUpGain, catchUpMax)` だけ加算（追い上げ）
  - `gap > 0`（敵が前方）：`−min(gap * holdBackGain, holdBackMax)` だけ減算（ペースを少し緩めて競り合い維持）
- 個性と波：`personal = cruise * (rival.paceOffset + waveAmp * sin(time * waveFreq + rival.wavePhase))`
- 目標速度 = `clamp(cruise + adjust + personal, cruise * minSpeedFactor, cruise * maxSpeedFactor)`
- `stunTimer > 0` の間は目標速度を `cruise * 0.55` まで落とし、吹き飛び減速を表現する。
- 実速度は時定数 `rival.speedTau` で目標速度へ指数追従する。

## 障害物回避（`chooseSafeTargetX`）
- 現在距離 `rival.distance` から前方 `rival.avoidLookAhead` m までの未破壊 `obstacle` を走査する。
- 通行可能範囲は `roadHalfWidth - halfWidth`（分岐区間では中央分離帯を避けた左右レーン内）。
- 候補横位置（現在位置および道幅内の等間隔サンプル点）を評価し、各障害物との横距離が `halfW + fp.halfW + avoidMargin` 未満になる候補に大きなペナルティ、現在位置からの移動量に小さなコストを付けて最小コストの横位置を `targetX` とする。
- `vx` は `targetX` へ向かって `rival.lateralSpeed` の上限・加減速でなめらかに追従する。

## プレイヤーとの接触・ニアミス（`GameSim.collideRivals`）
- プレイヤーの `sled` と各 `rival` について、`sweptOverlaps`（幅 `halfW + halfW`、長さ `halfD + halfD`）および高さ差 `|this.y - rival.y| < 1.0` で接触を判定する。
- **接触時（`rival.bumpCooldown <= 0`）**：
  - `rival.bumpCooldown = tuning.rival.bumpCooldown`
  - `rival.threatened = false`
  - ブースト中：
    - プレイヤーは減速しない
    - `rival.stunTimer = tuning.rival.smashStunTime`、`rival.vy = 7`、`rival.vx = side * 12`（横＋上へ弾き飛ばす）
    - `addComboScore(this.score, score.smash, score)`、`this.score.smashes += 1`
    - `rivalSmash` イベントを出す
  - 非ブースト時：
    - プレイヤー：`sled.speed = Math.max(sled.speed * tuning.rival.bumpSpeedRetention, tuning.sled.minSpeed)`、横方向へ押し出し（`sled.vx += pushDir * bumpPushVx`、`sled.targetX` も道幅内で少し押し出す）。コンボは維持。
    - 敵：反対側へ軽く押し出し（`rival.vx -= pushDir * bumpPushVx`）。
    - `rivalBump` イベントを出す（軽い揺れ 0.25、短い振動 25ms、文字表示はなし）。
- **直前回避ニアミス（REQ-RIVAL-05）**：
  - プレイヤーの前端から敵の後端までの距離 `frontGap = (rival.distance - halfD) - (sled.distance + halfD)`
  - 地上で `0 <= frontGap <= sled.speed * feel.nearMissDodgeTime` かつ `|sled.x - rival.x| < halfW * 2` のとき `rival.threatened = true`
  - プレイヤーの後端が敵の前端を越えた（`sled.distance - halfD > rival.distance + halfD`）とき、`!rival.nearMissed && rival.threatened && !this.airborne` なら `rival.nearMissed = true` にして通常の `nearMiss` 処理（得点・ゲージ・スロー・ひと伸び・イベント）を発動する。`nearMiss` イベントには `side` を任意フィールドで持たせ、敵相手（`entityId: -1`）でも左右の画面効果・音パンが正しく出るようにする。
  - プレイヤーが再び敵の後方へ下がったら（`sled.distance + halfD < rival.distance - halfD`）`rival.nearMissed = false`・`rival.threatened = false` に戻す。

## 順位計算（`computePlace`）
- プレイヤーより上位にいる敵の人数 `ahead` を数え、`ahead + 1` を返す：
  - プレイヤーが未ゴール：ゴール済みの敵、または `rival.distance > playerDistance` の敵をカウント
  - プレイヤーがゴール済み：ゴール済みかつ `rival.finishTime < playerFinishTime` の敵をカウント

## 調整値（tuning の `rival` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `rival.count` | 3 | 台 | 敵 NPC の台数 |
| `rival.startDistanceStep` | 8 | m | スタート時の敵ごとの前方距離間隔（8m, 16m, 24m） |
| `rival.catchUpGain` | 0.28 | 1/s | 敵がプレイヤーより後ろにいるときの加速ゲイン（距離差 1m あたりの上乗せ速度） |
| `rival.catchUpMax` | 12 | m/s | 後方からの追い上げ速度の上限 |
| `rival.holdBackGain` | 0.16 | 1/s | 敵がプレイヤーより前にいるときの減速ゲイン |
| `rival.holdBackMax` | 7 | m/s | 前方でのペース調整（減速）の上限 |
| `rival.minSpeedFactor` | 0.72 | 倍 | 巡航速度に対する最低速度の倍率 |
| `rival.maxSpeedFactor` | 1.32 | 倍 | 巡航速度に対する最高速度の倍率 |
| `rival.speedTau` | 0.65 | s | 目標速度へ追従する時定数 |
| `rival.paceSpread` | 0.035 | 倍 | 3 台の基本ペース差の広がり |
| `rival.waveAmp` | 0.025 | 倍 | 時間による緩やかなペース変動の振幅 |
| `rival.waveFreq` | 0.45 | rad/s | ペース変動の角周波数 |
| `rival.avoidLookAhead` | 26 | m | 障害物を先読みして回避を始める距離 |
| `rival.avoidMargin` | 0.45 | m | 障害物を避けるときの横の余裕 |
| `rival.lateralSpeed` | 7.5 | m/s | 敵 NPC の横移動の最高速 |
| `rival.lateralAccel` | 28 | m/s² | 敵 NPC の横移動の加速度 |
| `rival.bumpSpeedRetention` | 0.88 | 倍 | 敵との通常接触時に残るプレイヤー速度の割合 |
| `rival.bumpPushVx` | 5.5 | m/s | 敵との通常接触時の横弾き初速 |
| `rival.bumpCooldown` | 0.6 | s | 同じ敵と連続接触しない間隔 |
| `rival.smashStunTime` | 1.1 | s | ブーストで弾き飛ばされた敵の減速時間 |
| `rival.boostSpeedBonus` | 0.18 | 倍 | ブースト中に上乗せする速度（巡航速度に対する倍率） |
| `rival.boostMaxSpeedBonus` | 0.14 | 倍 | ブースト中に最高速度の倍率へ足す分 |
| `rival.latePaceStart` | 0.35 | 進行率 | 後半のペースアップを始めるステージ進行率 |
| `rival.gimmickLookAhead` | 24 | m | ジャンプ台・加速パネルを探す最小の先読み距離 |
| `rival.blockGapMin` | 2 | m | ブロックする、背後のプレイヤーとの前後距離の下限 |
| `rival.blockGapMax` | 24 | m | ブロックする、背後のプレイヤーとの前後距離の上限 |
| `rival.blockLateral` | 2.8 | m | ブロックする、プレイヤーとの横のずれの上限 |
| `rival.blockWeight` | 1.4 | — | ブロックの重み（横位置の差 1m あたりのコスト） |
| `rival.resistGap` | 10 | m | 追い抜き抵抗ブーストを出す、すぐ後ろのプレイヤーとの距離 |
| `rival.resistBoostTime` | 1.4 | s | 追い抜き抵抗ブーストの長さ |
| `rival.resistCooldown` | 6.5 | s | 追い抜き抵抗ブーストの再発動までの間隔 |
| `rival.resistKick` | 6 | m/s | 追い抜き抵抗ブーストの発動時に足す速度 |
| `rival.padBoostScale` | 0.75 | 倍 | 加速パネルを踏んだときの加速（`feel.padBoost` に対する倍率） |
| `rival.padBoostTime` | 1.0 | s | 加速パネルを踏んだときのブーストの長さ |
| `rival.sharpThreshold` | 0.78 | 割合 | 急旋回の姿勢にする横速度（`lateralSpeed` に対する割合） |
| `rival.sharpDrift` | 0.45 | — | 急旋回の見た目の振り出し量（`SledView` の `drift`） |

### AI 個性（`rival.profiles`。REQ-RIVAL-09）
| 個性 | 色 | lookAheadScale | marginScale | lateralSpeedScale | lateralAccelScale | gimmickDesire | blockStrength | latePaceBonus |
|---|---|---|---|---|---|---|---|---|
| `daredevil`（キワ攻め・アクロバット型） | シアン | 0.62 | 0.45 | 1.38 | 1.75 | 14 | 0 | 0 |
| `cruiser`（安全ライン・後半伸び型） | ライム | 1.45 | 1.35 | 0.88 | 0.8 | 3 | 0 | 0.055 |
| `blocker`（アグレッシブ・ブロック型） | マゼンタ | 0.95 | 0.85 | 1.12 | 1.25 | 5 | 1.0 | 0.015 |

- `lookAheadScale`・`marginScale`：`avoidLookAhead`・`avoidMargin` に掛ける倍率
- `lateralSpeedScale`・`lateralAccelScale`：`lateralSpeed`・`lateralAccel` に掛ける倍率
- `gimmickDesire`：ジャンプ台・加速パネルの上を通る横位置のコストから引く量
- `blockStrength`：ブロックの強さ（0 ならしない）。0 より大きい個性だけが追い抜き抵抗ブーストも使う
- `latePaceBonus`：進行率 `latePaceStart` 以降、ゴールに向けて巡航速度に上乗せするペースの最大値

## 描画（`SledView` / `RivalView`）
- テーマカラー：`[0x2ec4f1, 0x6be044, 0xe8489c]`（シアン、ライム、マゼンタ — 赤いプレイヤーソリと明確に区別）
- `SledView` に `tint?: number` を追加。指定時はソリメッシュのマテリアルを複製してベースカラーにティント＋わずかな emissive を乗せる。
- `RivalView` は 3 台分の `SledView` を保持し、`GameView.render` で `lerp(prev, cur, alpha)` による補間位置をコースに投影して更新する。プレイヤーとの距離が `-25m .. +260m` の範囲外なら `visible = false`。
- 雪の跡：`SnowField` を複数トレイル（プレイヤー＋敵 NPC）対応に拡張し、`snow.fieldRows` を `2048`、`snow.fieldCellS` を `0.06`（輪の長さ約 123m）にする。また `uSnowField`・`uFieldInfo`・`uFieldWindow` を `SnowUniforms` で共有して遠くの道路（`road` シェーダー）でも圧雪の跡と陰影を描くことで、プレイヤー後方 18m（画面下端の外）から前方約 104m 先のライバルまで途切れずに跡が残るようにする。`GameView.render` は有効範囲内にいる敵 NPC を `NearSnow.update` に渡し、近傍の敵の描画高さも `NearSnow.depthUnder` で沈み込みを反映する。

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-RIVAL-01 | unit | 3 台が初期配置され、同じ入力列で位置・順位が決定的に一致する |
| REQ-RIVAL-02 | unit | 敵がプレイヤーより後方なら巡航速度より速く追い上げ、前方なら速度を落として競り合う。上下限を守る |
| REQ-RIVAL-03 | unit | 前方に障害物があると安全な横位置へ避け、道幅の端を超えない |
| REQ-RIVAL-04 | unit | 通常接触で軽い減速・横弾き・コンボ維持・`rivalBump`。ブースト接触で減速なし・敵吹き飛び・`rivalSmash`・クールダウン |
| REQ-RIVAL-05 | unit | 敵の直前から横へ避けて追い抜くと `nearMiss` イベントと得点・ゲージが入る |
| REQ-RIVAL-06 | unit | 距離差・ゴール時刻に応じた順位計算と、ゴール時の最終順位確定 |
| REQ-RIVAL-07 | unit / manual | 複数ソリの動的圧雪書き込みと、前方ライバルの跡を残しつつプレイヤーの跡も維持すること。3 台の色違いソリ・乗り手・炎・影・雪の跡が滑らかに描かれること |
| REQ-RIVAL-08 | unit / manual | HUD の順位表示とリザルトの最終順位表示 |
| REQ-RIVAL-09 | unit / manual | 3 種の AI 個性（シアン＝直前急回避・ギミック狙い、ライム＝早期安全回避・後半ペースアップ、マゼンタ＝背後プレイヤーへのブロック寄せ・追い抜き抵抗ブースト）と、ジャンプ台・加速パネル連動 |
