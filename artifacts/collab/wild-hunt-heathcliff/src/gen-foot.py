# -*- coding: utf-8 -*-
"""Generate a foot (dismounted) variant of the undead huntsman via text-to-3D."""
import importlib.util
import json
import os
import sys

SKILL = r"C:\Users\38686\.workbuddy\plugins\cache\workbuddy-builtin\skill-buddy-multimodal-generation\5.11.3-wb.43806934.gecace0f7.ha395516167d4\scripts\buddy-multimodal-generation.py"
TOKEN = "ck_t_g5gqggj50cg0.H-0KkhI4q5eoNkau19neOA"
BASE = r"D:\AI工作区\badian-game-slot-hero-effects\artifacts\collab\wild-hunt-heathcliff\evidence"

spec = importlib.util.spec_from_file_location("mmgen", SKILL)
mm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mm)

prompt = (
    "A standalone undead spectral huntsman standing on foot, NO horse, full body. "
    "Gaunt pale face with ONE glowing crimson red eye, the other eye hidden behind "
    "long messy black hair. Wearing tattered dark charcoal trench coat wrapped in "
    "dense black thorny bramble vines, cracked red glass shards embedded in armor, "
    "holding a long sword with a runic glass blade in the right hand. Dark ash and "
    "smoke dissipating from the body, ember-red glow at the feet, macabre undead "
    "atmosphere, hyper detailed dark fantasy game boss character, PBR textures, "
    "cinematic moody lighting, isolated on neutral background, standing upright"
)
body = mm._build_3d_body(
    prompt=prompt, model="3.1", enable_pbr=True,
    face_count=400000, generate_type="Normal",
)
cfg = mm._PROVIDER_MAP["3d"]
submit = mm._call_api(mm._DEFAULT_ENDPOINT, cfg["provider"], cfg["service"], cfg["version"], cfg["submit_action"], body, TOKEN)
job_id = submit.get("JobId")
print("[foot] SUBMIT:", json.dumps({"job_id": job_id}), flush=True)
if not job_id:
    with open(os.path.join(BASE, "gen3d-foot-result.json"), "w", encoding="utf-8") as f:
        json.dump({"error": "NO_JOB_ID", "raw": submit}, f, ensure_ascii=False, indent=2)
    sys.exit(1)
result = mm._poll_job(mm._DEFAULT_ENDPOINT, cfg["provider"], cfg["service"], cfg["version"], cfg["query_action"], job_id, TOKEN, 5, 600)
with open(os.path.join(BASE, "gen3d-foot-result.json"), "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
print("[foot] RESULT:", json.dumps(result, ensure_ascii=False)[:2500], flush=True)
