"""
仮アセットのまま残っている 6 種類の 3D モデルを本アセット（ベイク済み GLB）として生成するスクリプト。

対象:
  1. obs.car        (1.7 x 1.5 x 4.4 m) 日本の住宅街の乗用車（コンパクトセダン）
  2. obs.bicycle    (0.6 x 1.0 x 1.7 m) 駐輪自転車（前カゴ付きママチャリ）
  3. pickup.coin    (r=0.35, t=0.08 m)  立体ゴールドコイン（縦向き・発光）
  4. pickup.fuel    (0.4 x 0.6 x 0.3 m) ジェット燃料キャニスター（水色発光コア付き）
  5. env.hedge      (0.6 x 1.2 x 4.0 m) 生け垣モジュール（Z 方向長さ可変）
  6. env.tree       (r=1.4, h=4.8 m)    公園・中央分離帯の常緑樹

実行例:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python blender/build_remaining_assets.py
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from asset_pipeline import (  # noqa: E402
    add_box,
    add_cyl,
    add_uv_sphere,
    bake_and_finalize_asset,
    clear_scene,
    create_mesh_object,
    make_brick_or_tile_mat,
    make_emissive_mat,
    make_glass_mat,
    make_painted_metal_mat,
    make_snow_mat,
    make_stucco_mat,
    setup_scene_and_cycles,
)


def make_foliage_mat(name, color_a, color_b, scale=14.0, roughness=0.82, bump_strength=0.35):
    return make_stucco_mat(
        name,
        color_a,
        color_b,
        scale=scale,
        roughness=roughness,
        bump_strength=bump_strength,
    )


def make_rubber_mat(name):
    return make_stucco_mat(
        name,
        (0.045, 0.048, 0.052),
        (0.085, 0.088, 0.095),
        scale=30.0,
        roughness=0.88,
        bump_strength=0.14,
    )


def add_tapered_box(bm, center, size_bottom, size_top, height, mat_index=0, shift_top_y=0.0):
    """底面と上面で幅・奥行が異なる台形ボックス（車のキャビン・ボンネットなど）"""
    cx, cy, cz = center
    bx, by = size_bottom[0] * 0.5, size_bottom[1] * 0.5
    tx, ty = size_top[0] * 0.5, size_top[1] * 0.5
    z0 = cz - height * 0.5
    z1 = cz + height * 0.5
    tyc = cy + shift_top_y

    v0 = bm.verts.new((cx - bx, cy - by, z0))
    v1 = bm.verts.new((cx + bx, cy - by, z0))
    v2 = bm.verts.new((cx + bx, cy + by, z0))
    v3 = bm.verts.new((cx - bx, cy + by, z0))

    v4 = bm.verts.new((cx - tx, tyc - ty, z1))
    v5 = bm.verts.new((cx + tx, tyc - ty, z1))
    v6 = bm.verts.new((cx + tx, tyc + ty, z1))
    v7 = bm.verts.new((cx - tx, tyc + ty, z1))

    faces = [
        (v0, v3, v2, v1),
        (v4, v5, v6, v7),
        (v0, v1, v5, v4),
        (v1, v2, v6, v5),
        (v2, v3, v7, v6),
        (v3, v0, v4, v7),
    ]
    for fverts in faces:
        f = bm.faces.new(fverts)
        f.material_index = mat_index


def add_tube(bm, p0, p1, radius, segments=8, mat_index=0):
    """2点 p0 -> p1 を結ぶ円柱（自転車のフレームやスポーク用）"""
    v0 = Vector(p0)
    v1 = Vector(p1)
    delta = v1 - v0
    length = delta.length
    if length < 1e-5:
        return
    mid = (v0 + v1) * 0.5
    rot = delta.normalized().to_track_quat('Z', 'Y').to_euler()
    add_cyl(bm, mid, radius, radius, length, segments=segments, mat_index=mat_index, rot_euler=rot)


def add_torus_wheel(bm, center, major_r, minor_r, major_seg=18, minor_seg=8, mat_index=0):
    """X 軸を回転軸とするトーラス（自転車のタイヤ・リム用）"""
    cx, cy, cz = center
    rings = []
    for i in range(major_seg):
        theta = 2.0 * math.pi * i / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = 2.0 * math.pi * j / minor_seg
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            x = cx + minor_r * sp
            y = cy + r * ct
            z = cz + r * st
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(major_seg):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_seg]
        for j in range(minor_seg):
            jn = (j + 1) % minor_seg
            f = bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
            f.material_index = mat_index


# =============================================================================
# 1. obs.car (1.7 x 1.5 x 4.4 m, 前方 +Y -> glTF -Z)
# =============================================================================
def build_obs_car():
    bm = bmesh.new()
    # 住宅街になじみつつ視認性も高い落ち着いた銀青〜白系ボディ
    mat_body = make_painted_metal_mat(
        "CarBody", (0.74, 0.78, 0.84), (0.88, 0.91, 0.95), metallic=0.45, roughness=0.24
    )
    mat_bumper = make_stucco_mat(
        "CarBumper", (0.12, 0.13, 0.15), (0.18, 0.19, 0.22), scale=20.0, roughness=0.65, bump_strength=0.05
    )
    mat_glass = make_glass_mat("CarGlass", tint=(0.12, 0.20, 0.28), roughness=0.07, metallic=0.25)
    mat_tire = make_rubber_mat("CarTire")
    mat_rim = make_painted_metal_mat(
        "CarRim", (0.68, 0.71, 0.75), (0.85, 0.88, 0.91), metallic=0.82, roughness=0.22
    )
    mat_head = make_emissive_mat("CarHeadlight", (1.0, 0.96, 0.84), strength=1.2)
    mat_tail = make_emissive_mat("CarTaillight", (0.92, 0.12, 0.08), strength=1.0)
    mat_plate = make_stucco_mat(
        "CarPlate", (0.94, 0.95, 0.94), (0.98, 0.99, 0.98), scale=12.0, roughness=0.4, bump_strength=0.02
    )
    mat_chrome = make_painted_metal_mat(
        "CarChrome", (0.78, 0.80, 0.84), (0.92, 0.94, 0.96), metallic=0.9, roughness=0.15
    )
    mats = [
        mat_body,    # 0
        mat_bumper,  # 1
        mat_glass,   # 2
        mat_tire,    # 3
        mat_rim,     # 4
        mat_head,    # 5
        mat_tail,    # 6
        mat_plate,   # 7
        mat_chrome,  # 8
    ]

    # 下部シャーシ・スカート
    add_box(bm, (0.0, 0.0, 0.34), (1.62, 4.18, 0.26), mat_index=1)
    # メインボディ（前後 4.30m, 幅 1.68m, z=0.42..0.94）
    add_tapered_box(bm, (0.0, 0.0, 0.68), (1.68, 4.30, 0.0), (1.62, 4.10, 0.0), 0.52, mat_index=0)
    # ボンネットのわずかな盛り上がり（前方 +Y）
    add_tapered_box(bm, (0.0, 1.48, 0.94), (1.56, 1.15, 0.0), (1.42, 0.98, 0.0), 0.08, mat_index=0, shift_top_y=-0.06)
    # トランク（後方 -Y）
    add_tapered_box(bm, (0.0, -1.62, 0.95), (1.56, 0.86, 0.0), (1.44, 0.72, 0.0), 0.09, mat_index=0, shift_top_y=0.05)

    # キャビン（ルーフまで z=0.92..1.48）
    add_tapered_box(bm, (0.0, -0.14, 1.20), (1.54, 2.38, 0.0), (1.30, 1.62, 0.0), 0.56, mat_index=0, shift_top_y=-0.08)

    # フロントガラス・リアガラス・サイドウィンドウ
    add_tapered_box(bm, (0.0, 0.68, 1.19), (1.42, 0.56, 0.0), (1.22, 0.06, 0.0), 0.44, mat_index=2, shift_top_y=-0.22)
    add_tapered_box(bm, (0.0, -1.04, 1.20), (1.40, 0.52, 0.0), (1.20, 0.06, 0.0), 0.42, mat_index=2, shift_top_y=0.20)
    # サイドガラス（左右に少し張り出す）
    add_tapered_box(bm, (0.0, -0.16, 1.19), (1.55, 1.72, 0.0), (1.33, 1.42, 0.0), 0.39, mat_index=2, shift_top_y=-0.05)
    # Bピラー（中央の柱）
    add_box(bm, (0.0, -0.12, 1.19), (1.565, 0.12, 0.42), mat_index=1)

    # 前後バンパー（全長 4.40m にぴったり収める）
    add_box(bm, (0.0, 2.13, 0.46), (1.66, 0.14, 0.28), mat_index=1)
    add_box(bm, (0.0, -2.13, 0.48), (1.66, 0.14, 0.30), mat_index=1)
    # フロントグリル＋メッキバー
    add_box(bm, (0.0, 2.16, 0.68), (0.86, 0.06, 0.18), mat_index=1)
    add_box(bm, (0.0, 2.19, 0.70), (0.78, 0.03, 0.04), mat_index=8)

    # ヘッドライト（前 +Y）
    for sx in (-0.58, 0.58):
        add_box(bm, (sx, 2.14, 0.74), (0.34, 0.10, 0.14), mat_index=5)
        # フォグランプ
        add_box(bm, (sx * 1.05, 2.18, 0.46), (0.18, 0.06, 0.09), mat_index=8)

    # テールライト（後 -Y）
    for sx in (-0.58, 0.58):
        add_box(bm, (sx, -2.14, 0.78), (0.36, 0.09, 0.15), mat_index=6)

    # 前後ナンバープレート
    add_box(bm, (0.0, 2.20, 0.46), (0.34, 0.02, 0.17), mat_index=7)
    add_box(bm, (0.0, -2.20, 0.62), (0.34, 0.02, 0.17), mat_index=7)

    # サイドミラー（左右）
    for sx in (-1.0, 1.0):
        add_box(bm, (sx * 0.80, 0.64, 0.98), (0.14, 0.12, 0.10), mat_index=0)
        # ドアハンドル
        add_box(bm, (sx * 0.84, 0.15, 0.82), (0.04, 0.15, 0.04), mat_index=8)
        add_box(bm, (sx * 0.84, -0.62, 0.82), (0.04, 0.15, 0.04), mat_index=8)

    # タイヤ＆ホイール（4輪：底面 z=0、半径 0.32m）
    wheel_rot = Euler((0.0, math.radians(90), 0.0), 'XYZ')
    for wy in (1.32, -1.32):
        for sx in (-1.0, 1.0):
            wx = sx * 0.75
            # タイヤ
            add_cyl(bm, (wx, wy, 0.32), 0.32, 0.32, 0.22, segments=16, mat_index=3, rot_euler=wheel_rot)
            # ホイールリム
            add_cyl(bm, (wx + sx * 0.02, wy, 0.32), 0.20, 0.20, 0.20, segments=12, mat_index=4, rot_euler=wheel_rot)
            # センターキャップ
            add_cyl(bm, (wx + sx * 0.05, wy, 0.32), 0.07, 0.07, 0.16, segments=8, mat_index=8, rot_euler=wheel_rot)

    obj = create_mesh_object("obs.car", bm, mats)
    return bake_and_finalize_asset(
        # ゲームは環境マップを使わないので、金属の面は真っ黒になる。金属感は焼かず metallic 0 で書き出す
        obj, "obs.car", tex_size=1024, bake_metallic=False, bake_emission=True, ao_strength=0.22
    )


# =============================================================================
# 2. obs.bicycle (0.6 x 1.0 x 1.7 m, 前方 +Y -> glTF -Z)
# =============================================================================
def build_obs_bicycle():
    bm = bmesh.new()
    # 日本の住宅街の定番ママチャリ（落ち着いたターコイズ／ブルーグレー系）
    mat_frame = make_painted_metal_mat(
        "BikeFrame", (0.16, 0.42, 0.56), (0.24, 0.54, 0.68), metallic=0.55, roughness=0.26
    )
    mat_tire = make_rubber_mat("BikeTire")
    mat_chrome = make_painted_metal_mat(
        "BikeChrome", (0.76, 0.78, 0.82), (0.90, 0.92, 0.95), metallic=0.88, roughness=0.18
    )
    mat_leather = make_stucco_mat(
        "BikeLeather", (0.24, 0.14, 0.08), (0.34, 0.21, 0.12), scale=22.0, roughness=0.68, bump_strength=0.08
    )
    mat_basket = make_painted_metal_mat(
        "BikeBasket", (0.20, 0.22, 0.25), (0.30, 0.32, 0.36), metallic=0.5, roughness=0.45
    )
    mat_lamp = make_emissive_mat("BikeLamp", (1.0, 0.96, 0.85), strength=0.8)
    mat_reflector = make_emissive_mat("BikeReflector", (0.92, 0.12, 0.08), strength=0.6)
    mats = [
        mat_frame,      # 0
        mat_tire,       # 1
        mat_chrome,     # 2
        mat_leather,    # 3
        mat_basket,     # 4
        mat_lamp,       # 5
        mat_reflector,  # 6
    ]

    # 前後ホイール（半径 0.33m, 底面 z=0, 前 y=+0.50, 後 y=-0.50）
    wheel_r = 0.30
    tire_r = 0.032
    for wy in (0.50, -0.50):
        add_torus_wheel(bm, (0.0, wy, 0.332), wheel_r, tire_r, major_seg=18, minor_seg=8, mat_index=1)
        add_torus_wheel(bm, (0.0, wy, 0.332), wheel_r - 0.025, 0.015, major_seg=16, minor_seg=6, mat_index=2)
        # ハブ
        add_cyl(
            bm, (0.0, wy, 0.332), 0.028, 0.028, 0.11, segments=10, mat_index=2,
            rot_euler=Euler((0.0, math.radians(90), 0.0), 'XYZ'),
        )
        # スポーク（6本）
        for k in range(6):
            ang = math.pi * k / 6.0
            dy = math.cos(ang) * (wheel_r - 0.02)
            dz = math.sin(ang) * (wheel_r - 0.02)
            add_tube(bm, (0.0, wy - dy, 0.332 - dz), (0.0, wy + dy, 0.332 + dz), 0.006, segments=4, mat_index=2)

    # 泥除け（フェンダー：上半分を簡易アーチで）
    for wy in (0.50, -0.50):
        for k in range(7):
            a0 = math.radians(25 + k * 19)
            a1 = math.radians(25 + (k + 1) * 19)
            p0 = (0.0, wy + math.cos(a0) * 0.355, 0.332 + math.sin(a0) * 0.355)
            p1 = (0.0, wy + math.cos(a1) * 0.355, 0.332 + math.sin(a1) * 0.355)
            add_tube(bm, p0, p1, 0.024, segments=6, mat_index=0)

    # フレーム（ステップスルー・ママチャリ構造）
    bb = (0.0, -0.05, 0.28)        # ボトムブラケット
    seat_top = (0.0, -0.18, 0.72)  # シートチューブ上端
    head_bot = (0.0, 0.36, 0.62)   # ヘッドチューブ下
    head_top = (0.0, 0.32, 0.80)   # ヘッドチューブ上
    front_hub = (0.0, 0.50, 0.332)
    rear_hub = (0.0, -0.50, 0.332)

    add_tube(bm, bb, seat_top, 0.020, segments=8, mat_index=0)
    add_tube(bm, head_bot, head_top, 0.022, segments=8, mat_index=0)
    # ダウンチューブ＆ステップスルー補強
    add_tube(bm, bb, head_bot, 0.020, segments=8, mat_index=0)
    add_tube(bm, (0.0, -0.11, 0.48), (0.0, 0.34, 0.72), 0.016, segments=8, mat_index=0)
    # チェーンステー＆シートステー（左右）
    for sx in (-0.055, 0.055):
        add_tube(bm, (sx * 0.5, bb[1], bb[2]), (sx, rear_hub[1], rear_hub[2]), 0.013, segments=6, mat_index=0)
        add_tube(bm, (sx * 0.5, seat_top[1], seat_top[2] - 0.04), (sx, rear_hub[1], rear_hub[2]), 0.012, segments=6, mat_index=0)
        # フロントフォーク
        add_tube(bm, (sx * 0.6, head_bot[1], head_bot[2]), (sx, front_hub[1], front_hub[2]), 0.014, segments=6, mat_index=0)

    # チェーンカバー＆ペダル
    add_box(bm, (0.055, -0.26, 0.30), (0.03, 0.48, 0.14), mat_index=0)
    add_cyl(
        bm, (0.0, bb[1], bb[2]), 0.06, 0.06, 0.12, segments=10, mat_index=2,
        rot_euler=Euler((0.0, math.radians(90), 0.0), 'XYZ'),
    )
    add_box(bm, (-0.12, bb[1], bb[2] - 0.08), (0.09, 0.07, 0.025), mat_index=1)
    add_box(bm, (0.12, bb[1], bb[2] + 0.08), (0.09, 0.07, 0.025), mat_index=1)

    # サドル
    add_tube(bm, seat_top, (0.0, -0.21, 0.82), 0.014, segments=8, mat_index=2)
    add_tapered_box(bm, (0.0, -0.21, 0.85), (0.16, 0.24, 0.0), (0.13, 0.21, 0.0), 0.07, mat_index=3)

    # ハンドルステム＆カモメハンドル＆グリップ
    stem_top = (0.0, 0.29, 0.94)
    add_tube(bm, head_top, stem_top, 0.015, segments=8, mat_index=2)
    for sx in (-1.0, 1.0):
        mid_h = (sx * 0.18, 0.30, 0.96)
        end_h = (sx * 0.28, 0.20, 0.95)
        add_tube(bm, stem_top, mid_h, 0.012, segments=6, mat_index=2)
        add_tube(bm, mid_h, end_h, 0.017, segments=8, mat_index=3)

    # 前カゴ（ママチャリらしさの象徴）
    add_tapered_box(bm, (0.0, 0.54, 0.72), (0.30, 0.22, 0.0), (0.36, 0.28, 0.0), 0.22, mat_index=4)
    # カゴの縁の枠
    add_box(bm, (0.0, 0.54, 0.83), (0.37, 0.29, 0.02), mat_index=2)
    # ヘッドライト
    add_cyl(
        bm, (0.0, 0.55, 0.57), 0.032, 0.032, 0.06, segments=10, mat_index=5,
        rot_euler=Euler((math.radians(90), 0.0, 0.0), 'XYZ'),
    )

    # リアキャリア（荷台）＆反射板＆スタンド
    add_box(bm, (0.0, -0.52, 0.72), (0.18, 0.42, 0.025), mat_index=2)
    for sx in (-0.08, 0.08):
        add_tube(bm, (sx, -0.66, 0.71), (sx * 0.8, rear_hub[1], rear_hub[2]), 0.010, segments=6, mat_index=2)
        # 両立スタンド（接地 z=0）
        add_tube(bm, (sx, rear_hub[1], rear_hub[2]), (sx * 1.4, -0.56, 0.01), 0.010, segments=6, mat_index=2)
    add_box(bm, (0.0, -0.73, 0.72), (0.07, 0.02, 0.04), mat_index=6)

    obj = create_mesh_object("obs.bicycle", bm, mats)
    return bake_and_finalize_asset(
        # ゲームは環境マップを使わないので、金属の面は真っ黒になる。金属感は焼かず metallic 0 で書き出す
        obj, "obs.bicycle", tex_size=512, bake_metallic=False, bake_emission=True, ao_strength=0.18
    )


# =============================================================================
# 3. pickup.coin (r=0.35, t=0.08 m, 縦向き・底面 z=0)
# =============================================================================
def build_pickup_coin():
    bm = bmesh.new()
    mat_gold = make_painted_metal_mat(
        "CoinGold", (0.98, 0.76, 0.14), (1.0, 0.90, 0.35), metallic=0.88, roughness=0.18, scale=10.0, bump_strength=0.03
    )
    mat_rim = make_painted_metal_mat(
        "CoinRim", (0.86, 0.58, 0.08), (0.98, 0.78, 0.22), metallic=0.92, roughness=0.22, scale=14.0, bump_strength=0.05
    )
    mat_glow = make_emissive_mat("CoinGlow", (1.0, 0.86, 0.28), strength=1.35)
    mats = [mat_gold, mat_rim, mat_glow]

    cz = 0.35
    rot_y = Euler((math.radians(90), 0.0, 0.0), 'XYZ')

    # 外周リング（厚み 0.08m, 半径 0.35m）
    add_cyl(bm, (0.0, 0.0, cz), 0.35, 0.35, 0.076, segments=24, mat_index=1, rot_euler=rot_y)
    # 少し凹んだ内側の面（表裏）
    add_cyl(bm, (0.0, 0.0, cz), 0.29, 0.29, 0.084, segments=24, mat_index=0, rot_euler=rot_y)
    # 内周の発光アクセントリング
    add_cyl(bm, (0.0, 0.0, cz), 0.25, 0.25, 0.088, segments=24, mat_index=2, rot_euler=rot_y)
    add_cyl(bm, (0.0, 0.0, cz), 0.21, 0.21, 0.090, segments=24, mat_index=0, rot_euler=rot_y)

    # 中央の立体ダイヤ／星エンブレム（表裏で視認性アップ）
    for sy in (-0.046, 0.046):
        add_box(
            bm, (0.0, sy, cz), (0.14, 0.018, 0.14), mat_index=2,
            rot_euler=Euler((0.0, math.radians(45), 0.0), 'XYZ'),
        )
        add_box(bm, (0.0, sy, cz), (0.14, 0.018, 0.14), mat_index=2)

    obj = create_mesh_object("pickup.coin", bm, mats)
    return bake_and_finalize_asset(
        # ゲームは環境マップを使わないので、金属の面は真っ黒になる。金属感は焼かず metallic 0 で書き出す
        obj, "pickup.coin", tex_size=512, bake_metallic=False, bake_emission=True, ao_strength=0.10
    )


# =============================================================================
# 4. pickup.fuel (0.4 x 0.6 x 0.3 m, 底面 z=0)
# =============================================================================
def build_pickup_fuel():
    bm = bmesh.new()
    mat_body = make_painted_metal_mat(
        "FuelBody", (0.12, 0.45, 0.68), (0.20, 0.64, 0.85), metallic=0.68, roughness=0.25
    )
    mat_cap = make_painted_metal_mat(
        "FuelCap", (0.76, 0.80, 0.86), (0.90, 0.93, 0.96), metallic=0.88, roughness=0.20
    )
    mat_band = make_stucco_mat(
        "FuelBand", (0.14, 0.16, 0.20), (0.20, 0.23, 0.28), scale=16.0, roughness=0.55, bump_strength=0.06
    )
    mat_core = make_emissive_mat("FuelCore", (0.25, 0.88, 1.0), strength=1.8)
    mats = [mat_body, mat_cap, mat_band, mat_core]

    # ベース保護フット（底面 z=0）
    add_box(bm, (0.0, 0.0, 0.035), (0.38, 0.28, 0.07), mat_index=2)
    # メインの燃料タンク本体（面取り風の段付き）
    add_box(bm, (0.0, 0.0, 0.27), (0.36, 0.26, 0.40), mat_index=0)
    # 側面の丸み円柱（左右の角を柔らかく見せる）
    for sx in (-0.15, 0.15):
        add_cyl(bm, (sx, 0.0, 0.27), 0.13, 0.13, 0.40, segments=12, mat_index=0)

    # 上下の補強バンド
    add_box(bm, (0.0, 0.0, 0.12), (0.40, 0.29, 0.045), mat_index=2)
    add_box(bm, (0.0, 0.0, 0.42), (0.40, 0.29, 0.045), mat_index=2)

    # 前後の水色発光エネルギーゲージウィンドウ
    add_box(bm, (0.0, 0.0, 0.27), (0.18, 0.285, 0.22), mat_index=3)
    # 左右のスリット発光
    add_box(bm, (0.0, 0.0, 0.27), (0.405, 0.09, 0.18), mat_index=3)

    # 上部ショルダー＋ノズルキャップ＋キャリーハンドル（全高 0.60m）
    add_tapered_box(bm, (0.0, 0.0, 0.505), (0.34, 0.24, 0.0), (0.26, 0.18, 0.0), 0.07, mat_index=1)
    # 注ぎ口キャップ（右側）
    add_cyl(bm, (0.08, 0.0, 0.565), 0.045, 0.042, 0.07, segments=12, mat_index=1)
    add_cyl(bm, (0.08, 0.0, 0.59), 0.048, 0.048, 0.02, segments=12, mat_index=3)
    # キャリーハンドル（左側）
    add_box(bm, (-0.07, 0.0, 0.58), (0.14, 0.04, 0.03), mat_index=2)
    add_box(bm, (-0.13, 0.0, 0.55), (0.03, 0.04, 0.06), mat_index=2)
    add_box(bm, (-0.01, 0.0, 0.55), (0.03, 0.04, 0.06), mat_index=2)

    obj = create_mesh_object("pickup.fuel", bm, mats)
    return bake_and_finalize_asset(
        # ゲームは環境マップを使わないので、金属の面は真っ黒になる。金属感は焼かず metallic 0 で書き出す
        obj, "pickup.fuel", tex_size=512, bake_metallic=False, bake_emission=True, ao_strength=0.14
    )


# =============================================================================
# 5. env.hedge (0.6 x 1.2 x 4.0 m, 長さ方向 Y -> glTF Z)
# =============================================================================
def build_env_hedge():
    rng = random.Random(4201)
    bm = bmesh.new()
    mat_base = make_brick_or_tile_mat(
        "HedgeCurb",
        (0.50, 0.51, 0.50),
        (0.58, 0.59, 0.58),
        (0.36, 0.37, 0.36),
        scale=6.0,
        brick_w=0.6,
        row_h=0.22,
        roughness=0.84,
        bump_strength=0.25,
    )
    mat_leaf_dark = make_foliage_mat(
        "HedgeDark", (0.11, 0.24, 0.11), (0.18, 0.34, 0.15), scale=18.0, roughness=0.85, bump_strength=0.38
    )
    mat_leaf_mid = make_foliage_mat(
        "HedgeMid", (0.16, 0.32, 0.14), (0.26, 0.44, 0.20), scale=16.0, roughness=0.82, bump_strength=0.35
    )
    mat_snow = make_snow_mat("HedgeSnow")
    mats = [mat_base, mat_leaf_dark, mat_leaf_mid, mat_snow]

    length = 4.0
    # コンクリート基礎縁石（底面 z=0..0.16, 長さぴったり 4.0m）
    add_box(bm, (0.0, 0.0, 0.08), (0.52, length, 0.16), mat_index=0)
    # 芯となる刈り込み生け垣の本体（継ぎ目に隙間ができないよう全長 4.0m）
    add_tapered_box(bm, (0.0, 0.0, 0.64), (0.54, length, 0.0), (0.46, length, 0.0), 0.96, mat_index=1)

    # 自然な葉の茂みクラスター（両端 0.18m はみ出さない範囲に配置してモジュール長 4.0m を維持）
    steps = 10
    for i in range(steps):
        y = -length * 0.5 + 0.22 + (length - 0.44) * (i / (steps - 1))
        for layer_z, rx, ry, rz, m_idx in (
            (0.46, 0.29, 0.24, 0.25, 1),
            (0.82, 0.28, 0.25, 0.26, 2),
            (1.06, 0.24, 0.22, 0.16, 2),
        ):
            ox = rng.uniform(-0.04, 0.04)
            oy = rng.uniform(-0.04, 0.04)
            oz = rng.uniform(-0.03, 0.03)
            add_uv_sphere(
                bm, (ox, y + oy, layer_z + oz), 1.0,
                u_seg=8, v_seg=5,
                scale=(rx, ry, rz),
                mat_index=m_idx,
            )

    # 上部にうっすら積もった雪のキャップ（数か所）
    for i in range(6):
        y = -length * 0.5 + 0.35 + (length - 0.70) * (i / 5.0)
        add_uv_sphere(
            bm,
            (rng.uniform(-0.03, 0.03), y, 1.15),
            1.0,
            u_seg=8,
            v_seg=4,
            scale=(0.22, rng.uniform(0.24, 0.34), 0.065),
            mat_index=3,
        )

    obj = create_mesh_object("env.hedge", bm, mats)
    return bake_and_finalize_asset(
        obj, "env.hedge", tex_size=512, bake_metallic=False, bake_emission=False, ao_strength=0.24
    )


# =============================================================================
# 6. env.tree (直径 ~2.8m, 高さ 4.8m, 底面 z=0)
# =============================================================================
def build_env_tree():
    rng = random.Random(4202)
    bm = bmesh.new()
    mat_bark = make_stucco_mat(
        "TreeBark", (0.20, 0.13, 0.08), (0.31, 0.21, 0.13), scale=20.0, roughness=0.90, bump_strength=0.40
    )
    mat_needle_dark = make_foliage_mat(
        "TreeNeedleDark", (0.08, 0.20, 0.11), (0.14, 0.30, 0.15), scale=16.0, roughness=0.86, bump_strength=0.36
    )
    mat_needle_mid = make_foliage_mat(
        "TreeNeedleMid", (0.12, 0.27, 0.14), (0.20, 0.38, 0.19), scale=14.0, roughness=0.83, bump_strength=0.34
    )
    mat_snow = make_snow_mat("TreeSnow")
    mats = [mat_bark, mat_needle_dark, mat_needle_mid, mat_snow]

    # 根元〜幹（底面 z=0..2.4m）
    add_cyl(bm, (0.0, 0.0, 0.20), 0.25, 0.18, 0.40, segments=10, mat_index=0)
    add_cyl(bm, (0.0, 0.0, 1.25), 0.18, 0.11, 1.75, segments=10, mat_index=0)

    # 4段の常緑樹クラウン（下段ほど広く、星型に少し揺らした多角錐＋枝クラスター）
    tiers = [
        # (z_bottom, height, r_bottom, r_top, mat_idx, snow_r)
        (1.05, 1.35, 1.38, 0.42, 1, 1.18),
        (1.95, 1.25, 1.15, 0.32, 2, 0.98),
        (2.80, 1.15, 0.88, 0.20, 1, 0.72),
        (3.60, 1.20, 0.56, 0.02, 2, 0.44),
    ]
    for idx, (zb, h, rb, rt, m_idx, sr) in enumerate(tiers):
        # メインの円錐段
        add_cyl(bm, (0.0, 0.0, zb + h * 0.5), rb, rt, h, segments=11, mat_index=m_idx)
        # 枝先のボリュームクラスター（下段・中段）
        if idx < 3:
            boughs = 6 - idx
            for k in range(boughs):
                ang = (2.0 * math.pi * k / boughs) + idx * 0.55
                dist = rb * 0.62
                bx = math.cos(ang) * dist
                by = math.sin(ang) * dist
                bz = zb + h * 0.24 + rng.uniform(-0.05, 0.05)
                add_uv_sphere(
                    bm,
                    (bx, by, bz),
                    1.0,
                    u_seg=7,
                    v_seg=5,
                    scale=(rb * 0.38, rb * 0.38, h * 0.26),
                    mat_index=m_idx,
                )
        # 各段の上面にうっすら雪の層
        add_cyl(bm, (0.0, 0.0, zb + h * 0.62), sr, max(0.02, rt * 0.85), h * 0.48, segments=11, mat_index=3)

    obj = create_mesh_object("env.tree", bm, mats)
    return bake_and_finalize_asset(
        obj, "env.tree", tex_size=512, bake_metallic=False, bake_emission=False, ao_strength=0.22
    )


def main():
    clear_scene()
    setup_scene_and_cycles()

    builders = [
        ("obs.car", build_obs_car),
        ("obs.bicycle", build_obs_bicycle),
        ("pickup.coin", build_pickup_coin),
        ("pickup.fuel", build_pickup_fuel),
        ("env.hedge", build_env_hedge),
        ("env.tree", build_env_tree),
    ]

    results = []
    for asset_id, fn in builders:
        clear_scene()
        setup_scene_and_cycles()
        print(f"=== Building {asset_id} ===")
        res = fn()
        results.append(res)

    print("\n=== SUMMARY ===")
    for r in results:
        print(r)


if __name__ == "__main__":
    main()
