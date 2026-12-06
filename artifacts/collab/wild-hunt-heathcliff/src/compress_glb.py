# -*- coding: utf-8 -*-
"""Compress embedded 4K PNG textures in an AI-generated GLB to 1K JPEG.
Rebuilds the BIN chunk with 4-byte alignment and updates all bufferView offsets.
Geometry (POSITION/NORMAL/UV/indices) is preserved byte-for-byte.
"""
import io
import json
import struct
import sys

from PIL import Image

src = sys.argv[1]
dst = sys.argv[2]
tex_size = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
quality = int(sys.argv[4]) if len(sys.argv) > 4 else 82

with open(src, "rb") as f:
    magic, version, total = struct.unpack("<4sII", f.read(12))
    assert magic == b"glTF", "not a GLB"
    jlen, jtype = struct.unpack("<I4s", f.read(8))
    gltf = json.loads(f.read(jlen).decode("utf-8"))
    blen, btype = struct.unpack("<I4s", f.read(8))
    bin_data = f.read(blen)

# Map bufferView index -> image mime hint based on how it is referenced.
image_views = {}
for img in gltf.get("images", []):
    if "bufferView" in img:
        image_views[img["bufferView"]] = img.get("mimeType", "image/png")

print(f"source bytes={total} bufferViews={len(gltf['bufferViews'])} images={len(image_views)}")

new_bin = bytearray()
view_ranges = []
for i, bv in enumerate(gltf["bufferViews"]):
    start = bv.get("byteOffset", 0)
    length = bv["byteLength"]
    payload = bin_data[start:start + length]
    if i in image_views:
        im = Image.open(io.BytesIO(payload))
        im = im.convert("RGB")
        if im.width > tex_size or im.height > tex_size:
            im.thumbnail((tex_size, tex_size), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, format="JPEG", quality=quality, optimize=True)
        payload = out.getvalue()
        gltf["images"][[k for k, x in enumerate(gltf["images"]) if x.get("bufferView") == i][0]]["mimeType"] = "image/jpeg"
        print(f"  view{i}: {length} -> {len(payload)} bytes {im.size}")
    while len(new_bin) % 4:
        new_bin.append(0)
    offset = len(new_bin)
    new_bin.extend(payload)
    bv["byteOffset"] = offset
    bv["byteLength"] = len(payload)

while len(new_bin) % 4:
    new_bin.append(0)
if gltf.get("buffers"):
    gltf["buffers"][0]["byteLength"] = len(new_bin)

json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
bin_bytes = bytes(new_bin)
bin_bytes += b"\x00" * ((4 - len(bin_bytes) % 4) % 4)

out_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
with open(dst, "wb") as f:
    f.write(struct.pack("<4sII", b"glTF", 2, out_len))
    f.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
    f.write(json_bytes)
    f.write(struct.pack("<I4s", len(bin_bytes), b"BIN\x00"))
    f.write(bin_bytes)

import os
print(f"output bytes={os.path.getsize(dst)} -> {dst}")
