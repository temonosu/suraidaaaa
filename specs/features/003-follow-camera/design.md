---
id: 003-follow-camera
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 003 追従カメラ — 設計

## 概要
カメラの姿勢計算を、three に依存しない純粋な関数 `stepCameraRig` と、それを PerspectiveCamera に反映する `FollowCamera` に分ける。
描画層（render）にあるが、計算部分は node 環境で単体テストできる。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-CAM-01 | `stepCameraRig`：`z = sledZ + offset.z`（遅れなし） |
| REQ-CAM-02 | `camX` を `sledX * followRatio` へ指数平滑 |
| REQ-CAM-03 | `dolly`（距離の倍率）を速度から線形補間し、指数平滑。`fov` は `dolly` から求める（ドリーズーム）。`kickFov` の分は `fovKick` に上乗せし、0 へ指数平滑 |
| REQ-CAM-04 | `roll = clamp(-vx * rollPerSpeed)` を指数平滑 |
| REQ-CAM-05 | `trauma`（0..1）を足し、時間で減衰。揺れ幅は `trauma²` に比例、決定的な疑似ノイズ |
| REQ-CAM-06 | 平滑化係数を `1 - exp(-dt / tau)` で計算 |

## モジュール構成
| ファイル | 層 | 責務 |
|---|---|---|
| `src/render/camera/cameraRig.ts` | render | `CameraRig` 状態と `stepCameraRig`（純粋） |
| `src/render/camera/FollowCamera.ts` | render | rig を PerspectiveCamera に反映する |

## インターフェース
```ts
export interface CameraTarget { x: number; y: number; z: number; vx: number; speed: number }
export interface CameraRig { camX: number; dolly: number; fovKick: number; fov: number; roll: number; trauma: number; time: number }
export function targetDolly(speed: number, t: CameraTuning): number;       // 1 .. 1 + dollyPull
export function dollyFov(dolly: number, t: CameraTuning): number;          // 2·atan(tan(fov/2) / dolly)
export function createCameraRig(t: CameraTuning): CameraRig;
export function stepCameraRig(rig: CameraRig, target: CameraTarget, dt: number, t: CameraTuning): void;
export function addTrauma(rig: CameraRig, amount: number): void;          // 0..1 に丸める
export function kickFov(rig: CameraRig, degrees: number): void;           // 視野角を一気に広げる（006 REQ-FEEL-14）。その後は fovTau でなめらかに戻る
export function cameraPose(rig: CameraRig, target: CameraTarget, t: CameraTuning):
  { position: [number, number, number]; lookAt: [number, number, number]; fov: number; roll: number };
```

## アルゴリズム
```
k(tau)  = 1 - exp(-dt / tau)
camX   += (target.x * followRatio - camX) * k(lateralTau)
dollyGoal = 1 + dollyPull * clamp01((speed - dollySpeedLow) / (dollySpeedHigh - dollySpeedLow))
dolly  += (dollyGoal - dolly) * k(dollyTau)
fovKick -= fovKick * k(fovTau)                         // kickFov で足した分が戻る
fov     = 2·atan(tan(camera.fov / 2) / dolly) + fovKick
roll   += (clamp(-vx * rollPerSpeed, ±maxRoll) - roll) * k(rollTau)
trauma  = max(0, trauma - traumaDecay * dt)
base     = (camX, target.y * heightFollow + offsetY, target.z + offsetZ)
lookAt   = (camX * lookRatio + target.x * (1 - lookRatio), lookHeight + target.y * heightFollow, target.z - lookAhead)
v        = normalize(lookAt - base)                    // 視線の向き
depth    = dot(sled - base, v)                         // ソリまでの奥行き
position = base - v * depth * (dolly - 1) + (shakeX, shakeY, 0)
shake    = maxShake * trauma² * (sin(time*f1) + sin(time*f2 + 1.7)) / 2   // x と y で周波数を変える
```
- 画面内に収まる条件（REQ-CAM-02）：縦画面（縦横比 9:19.5、縦の視野角 60°）で、ソリが道の端（|x| = 3.1m）にいても、ソリから 7m 後方のカメラの横の視野（片側 約 1.9m）の内側に入るよう、`followRatio` を 0.75 にする（カメラとソリの横のずれは最大 0.8m）。
- 揺れは描画のフレームごとに計算する（sim の決定性には影響しない）。
- ドリーズーム（REQ-CAM-03）：カメラを視線の向きのまま後ろへ下げ、ソリまでの奥行きを `dolly` 倍にする。視野角の `tan(fov/2)` を `1/dolly` 倍にするので、ソリを含む視線に垂直な面の写り方（ソリの大きさと画面上の位置）は変わらない。それより奥の背景は大きく、手前は小さく写り、奥行きが詰まって見える。注視点は変えない。
  - 初期値では最高速で距離 1.5 倍（約 7.3m → 11.0m）、視野角 62° → 約 44°。
  - 横の追従のずれも、奥行きと視野角が同じ割合で変わるので画面上の位置はほぼ保たれる（REQ-CAM-02 の条件はそのまま）。

## 調整値（tuning の `camera` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `camera.offsetY` | 3.2 | m | ソリからの高さ |
| `camera.offsetZ` | 7.0 | m | ソリからの後方距離 |
| `camera.lookAhead` | 12 | m | 注視点の前方距離 |
| `camera.lookHeight` | 0.8 | m | 注視点の高さ |
| `camera.followRatio` | 0.75 | 倍 | ソリの横位置に対するカメラの横位置の割合 |
| `camera.lookRatio` | 0.6 | 倍 | 注視点の横位置をカメラ寄りにする割合 |
| `camera.lateralTau` | 0.18 | s | 横の追従の遅れ |
| `camera.heightFollow` | 0.6 | 倍 | ジャンプ時にソリの高さへ追従する割合 |
| `camera.fov` | 62 | 度 | 縦の視野角（ドリーズームで狭める前。止まっているとき） |
| `camera.dollyPull` | 0.5 | 倍 | 最高速でカメラを引く割合（ソリまでの奥行きが 1 + この値 倍になる） |
| `camera.dollySpeedLow` / `camera.dollySpeedHigh` | 20 / 65 | m/s | ドリーズームを変える速度の範囲 |
| `camera.dollyTau` | 0.35 | s | ドリーズームの変化の速さ |
| `camera.fovTau` | 0.35 | s | `kickFov` で広げた視野角が戻る速さ |
| `camera.rollPerSpeed` | 0.006 | rad/(m/s) | 横速度あたりのロール |
| `camera.maxRoll` | 0.08 | rad | ロールの上限 |
| `camera.rollTau` | 0.15 | s | ロールの追従の速さ |
| `camera.traumaDecay` | 1.6 | /s | 揺れの減衰 |
| `camera.maxShake` | 0.35 | m | 揺れ幅の上限 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-CAM-01 | unit | ソリの z が変わるとカメラの z も同じだけ変わる。注視点がソリより前 |
| REQ-CAM-02 | unit | 横の追従が遅れて収束する。端でもソリとカメラのずれが上限以内 |
| REQ-CAM-03 | unit | 速度が上がるとカメラが引き（dolly が増え）、fov が狭まり、範囲内に収まる |
| REQ-CAM-03 | unit | ドリーズームで、画面上のソリの大きさと縦の位置が速度によらず同じ |
| REQ-CAM-04 | unit | 右へ動くとロールが負、上限以内 |
| REQ-CAM-05 | unit | trauma を足すと揺れ、時間で 0 に戻る |
| REQ-CAM-03 | unit | kickFov で視野角がその場で広がり、その後なめらかに目標へ戻る |
| REQ-CAM-06 | unit | 1/60 と 1/120 の刻みで同じ時間進めると、ほぼ同じ結果 |
| NFR-CAM-01 | manual | 実機 |
