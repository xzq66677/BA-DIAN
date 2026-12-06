# -*- coding: utf-8 -*-
"""Submit a 3D generation job by importing the skill module directly (no shell arg limit)."""
import base64
import importlib.util
import json
import os
import sys

SKILL = r"C:\Users\38686\.workbuddy\plugins\cache\workbuddy-builtin\skill-buddy-multimodal-generation\5.11.3-wb.43806934.gecace0f7.ha395516167d4\scripts\buddy-multimodal-generation.py"
IMG = r"C:\Users\38686\.workbuddy\clipboard-images\clipboard-2026-11-26T12-19-30-876Z-4befe93a.png"
TOKEN = "ck_t_g5gqggj50cg0.H-0KkhI4q5eoNkau19neOA"
MODE = sys.argv[1] if len(sys.argv) > 1 else "image"
BASE = r"D:\AI工作区\badian-game-slot-hero-effects\artifacts\collab\wild-hunt-heathcliff\evidence"

spec = importlib.util.spec_from_file_location("mmgen", SKILL)
mm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mm)

if MODE == "image":
    b64 = base64.b64encode(open(IMG, "rb").read()).decode("ascii")
    body = mm._build_3d_body(
        model="3.1", image_base64=b64,
        enable_pbr=True, face_count=400000, generate_type="Normal",
    )
    out = os.path.join(BASE, "gen3d-image-result.json")
else:
    prompt = (
        "A macabre undead spectral huntsman, gaunt pale face with ONE glowing crimson "
        "red eye and the other eye hidden behind long messy black hair, wearing tattered "
        "dark charcoal trench coat wrapped in dense black thorny bramble vines, cracked "
        "red glass shards embedded in armor, riding a skeletal headless ghost horse with "
        "black tar-like mane and ember-red hooves, dark ash and smoke dissipating from the "
        "body, twisted bone protrusions, hyper detailed dark fantasy game boss character, "
        "PBR textures, cinematic moody lighting, full body, isolated on neutral background"
    )
    body = mm._build_3d_body(
        prompt=prompt, model="3.1", enable_pbr=True,
        face_count=400000, generate_type="Normal",
    )
    out = os.path.join(BASE, "gen3d-text-result.json")

cfg = mm._PROVIDER_MAP["3d"]
submit = mm._call_api(mm._DEFAULT_ENDPOINT, cfg["provider"], cfg["service"], cfg["version"], cfg["submit_action"], body, TOKEN)
print(f"[{MODE}] SUBMIT:", json.dumps({"job_id": submit.get("JobId")}, ensure_ascii=False), flush=True)
job_id = submit.get("JobId")
if not job_id:
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"error": "NO_JOB_ID", "raw": submit}, f, ensure_ascii=False, indent=2)
    sys.exit(1)
result = mm._poll_job(mm._DEFAULT_ENDPOINT, cfg["provider"], cfg["service"], cfg["version"], cfg["query_action"], job_id, TOKEN, 5, 600)
with open(out, "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
print(f"[{MODE}] RESULT:", json.dumps(result, ensure_ascii=False)[:2500], flush=True)
