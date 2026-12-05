"""焼き込み済みの glb のテクスチャを縮め、効いていない画像を外す（Blender 不要。Python と Pillow で動く）。

使い方:
    python3 blender/shrink_textures.py public/assets/models

やること（assets.md「テクスチャ」）:
  - 色・発光：1024² → 512²、512² → 256²（元の半分）
  - 粗さ（metallicRoughness）：色のさらに半分。金属は使わないので metallicFactor を 0 にする
  - 法線：外す（焼き込みの凹凸はほぼ平らで、見た目にほとんど効いていない）
  - 発光：光る部分が 0.5% 未満のものは外す（窓明かりのない家など）
対象外：player.*（乗り手とソリ）。処理済みのファイルは asset.extras.texturesShrunk で見分けて飛ばす。
"""

import io
import json
import os
import struct
import sys

from PIL import Image

SKIP_PREFIXES = ("player.",)
EMISSION_MIN_COVERAGE = 0.005  # 光る画素（明るさ > 16）の割合がこれ未満なら発光を外す
MARKER = "texturesShrunk"


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF" and version == 2, path
    offset = 12
    doc, binary = None, b""
    while offset < len(data):
        length, kind = struct.unpack("<I4s", data[offset : offset + 8])
        chunk = data[offset + 8 : offset + 8 + length]
        if kind == b"JSON":
            doc = json.loads(chunk)
        elif kind == b"BIN\x00":
            binary = chunk
        offset += 8 + length
    return doc, binary


def write_glb(path, doc, binary):
    js = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    js += b" " * (-len(js) % 4)
    binary += b"\x00" * (-len(binary) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js), b"JSON") + js)
        f.write(struct.pack("<I4s", len(binary), b"BIN\x00") + binary)


def view_bytes(doc, binary, index):
    view = doc["bufferViews"][index]
    start = view.get("byteOffset", 0)
    return binary[start : start + view["byteLength"]]


def image_of(doc, binary, texture_index):
    image = doc["images"][doc["textures"][texture_index]["source"]]
    return Image.open(io.BytesIO(view_bytes(doc, binary, image["bufferView"])))


def glow_coverage(img):
    hist = img.convert("L").histogram()
    return sum(hist[17:]) / sum(hist)


def encode_png(img):
    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


def shrink(img, size):
    if img.width <= size and img.height <= size:
        return img
    return img.resize((size, size), Image.LANCZOS)


def process(path):
    doc, binary = read_glb(path)
    extras = doc.setdefault("asset", {}).setdefault("extras", {})
    if extras.get(MARKER):
        return None
    before = os.path.getsize(path)
    new_images = {}  # texture index -> PNG bytes

    for material in doc.get("materials", []):
        pbr = material.setdefault("pbrMetallicRoughness", {})
        base = pbr.get("baseColorTexture")
        base_size = 512
        if base is not None:
            img = image_of(doc, binary, base["index"])
            base_size = max(img.width, img.height) // 2
            new_images[base["index"]] = encode_png(shrink(img, base_size))

        pbr["metallicFactor"] = 0.0
        mr = pbr.get("metallicRoughnessTexture")
        if mr is not None:
            img = image_of(doc, binary, mr["index"]).convert("RGB")
            new_images[mr["index"]] = encode_png(shrink(img, max(64, base_size // 2)))

        material.pop("normalTexture", None)

        emission = material.get("emissiveTexture")
        if emission is not None:
            img = image_of(doc, binary, emission["index"])
            if glow_coverage(img) < EMISSION_MIN_COVERAGE:
                material.pop("emissiveTexture")
                material["emissiveFactor"] = [0.0, 0.0, 0.0]
            else:
                new_images[emission["index"]] = encode_png(shrink(img.convert("RGB"), base_size))

    # 使われているテクスチャだけを残して番号を振り直す
    used = []

    def remap(ref):
        if ref is None:
            return
        old = ref["index"]
        if old not in used:
            used.append(old)
        ref["index"] = used.index(old)

    for material in doc.get("materials", []):
        pbr = material["pbrMetallicRoughness"]
        remap(pbr.get("baseColorTexture"))
        remap(pbr.get("metallicRoughnessTexture"))
        remap(material.get("emissiveTexture"))
        remap(material.get("occlusionTexture"))

    old_textures = doc.get("textures", [])
    old_images = doc.get("images", [])
    textures, images, image_data = [], [], []
    for old in used:
        tex = dict(old_textures[old])
        src = old_images[tex["source"]]
        data = new_images.get(old)
        if data is None:
            data = view_bytes(doc, binary, src["bufferView"])
        img = {k: v for k, v in src.items() if k not in ("bufferView", "uri")}
        img["mimeType"] = "image/png"
        tex["source"] = len(images)
        textures.append(tex)
        images.append(img)
        image_data.append(data)

    # 形のデータ（画像以外の bufferView）はそのまま詰め直し、画像は後ろに付ける
    image_views = {im["bufferView"] for im in old_images if "bufferView" in im}
    views, out = [], bytearray()
    view_map = {}
    for i, view in enumerate(doc.get("bufferViews", [])):
        if i in image_views:
            continue
        out += b"\x00" * (-len(out) % 4)
        chunk = view_bytes(doc, binary, i)
        nv = dict(view)
        nv["byteOffset"] = len(out)
        view_map[i] = len(views)
        views.append(nv)
        out += chunk
    for img, data in zip(images, image_data):
        out += b"\x00" * (-len(out) % 4)
        img["bufferView"] = len(views)
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(data)})
        out += data
    for accessor in doc.get("accessors", []):
        if "bufferView" in accessor:
            accessor["bufferView"] = view_map[accessor["bufferView"]]
        sparse = accessor.get("sparse")
        if sparse:
            sparse["indices"]["bufferView"] = view_map[sparse["indices"]["bufferView"]]
            sparse["values"]["bufferView"] = view_map[sparse["values"]["bufferView"]]

    doc["bufferViews"] = views
    doc["textures"] = textures
    doc["images"] = images
    if not textures:
        doc.pop("textures")
        doc.pop("images")
    used_samplers = {t["sampler"] for t in textures if "sampler" in t}
    if "samplers" in doc and not used_samplers:
        doc.pop("samplers")
    doc["buffers"] = [{"byteLength": len(out)}]
    extras[MARKER] = True
    write_glb(path, doc, bytes(out))
    return before, os.path.getsize(path), len(old_images), len(images)


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else "public/assets/models"
    total_before = total_after = 0
    for name in sorted(os.listdir(folder)):
        if not name.endswith(".glb") or name.startswith(SKIP_PREFIXES):
            continue
        result = process(os.path.join(folder, name))
        if result is None:
            print(f"skip（処理済み） {name}")
            continue
        before, after, n_before, n_after = result
        total_before += before
        total_after += after
        print(f"{name:34s} {before / 1e6:5.2f}MB → {after / 1e6:5.2f}MB  画像 {n_before}→{n_after}")
    if total_before:
        print(f"合計 {total_before / 1e6:.1f}MB → {total_after / 1e6:.1f}MB")


if __name__ == "__main__":
    main()
