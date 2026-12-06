# -*- coding: utf-8 -*-
"""Download all remote artifacts referenced by a gen3d result JSON."""
import json
import os
import re
import sys
import urllib.request

BASE = r"D:\AI工作区\badian-game-slot-hero-effects\artifacts\collab\wild-hunt-heathcliff"
MODE = sys.argv[1] if len(sys.argv) > 1 else "image"
src = os.path.join(BASE, "evidence", f"gen3d-{MODE}-result.json")
dst = os.path.join(BASE, "reference", f"ai-{MODE}")
os.makedirs(dst, exist_ok=True)

data = json.load(open(src, encoding="utf-8"))


def find_urls(obj):
    found = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str) and v.startswith("http") and any(
                kw in v.lower() or kw in k.lower()
                for kw in ("glb", "obj", "fbx", "stl", "png", "jpg", "jpeg", "zip", "model", "texture", "preview")
            ):
                found.append((k, v))
            else:
                found.extend(find_urls(v))
    elif isinstance(obj, list):
        for v in obj:
            found.extend(find_urls(v))
    return found


urls = find_urls(data)
print("URLs found:", len(urls))
seen = set()
manifest = []
for key, url in urls:
    if url in seen:
        continue
    seen.add(url)
    ext = os.path.splitext(url.split("?")[0])[1].lower() or ".bin"
    if ext not in (".glb", ".obj", ".fbx", ".stl", ".png", ".jpg", ".jpeg", ".zip", ".mtl"):
        ext = ".bin"
    name = f"{key.lower()}{ext}"
    path = os.path.join(dst, name)
    try:
        urllib.request.urlretrieve(url, path)
        size = os.path.getsize(path)
        manifest.append({"key": key, "file": name, "url": url, "bytes": size})
        print(f"  {key}: {name} {size} bytes")
    except Exception as e:
        print(f"  FAILED {key}: {e}")

json.dump({"source": src, "files": manifest}, open(os.path.join(dst, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("manifest written")
