# -*- coding: utf-8 -*-
"""Build a fully self-contained HTML viewer: inline model-viewer JS + GLB as data URI.
Works under file:// with no network and no local-file fetch (CORS-safe).
"""
import base64
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
vendor = BASE / ".vendor" / "model-viewer.min.js"
glb = BASE / "model" / "wild-hunt-heathcliff-ai.glb"
out = BASE / "model" / "wild-hunt-heathcliff-ai-viewer.html"

js = vendor.read_text(encoding="utf-8")
b64 = base64.b64encode(glb.read_bytes()).decode("ascii")
data_uri = "data:model/gltf-binary;base64," + b64

html = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>希斯克利夫·狂猎 · AI 高精度 GLB（离线单文件）</title>
<style>
  body { margin:0; background:radial-gradient(circle at 50% 32%, #2a1016 0, #08080a 68%); color:#efe6dd;
         font-family:Inter,"Microsoft YaHei",sans-serif; min-height:100vh; }
  .wrap { max-width:960px; margin:0 auto; padding:22px 18px 44px; }
  h1 { font:500 28px Georgia,serif; margin:0 0 6px; }
  .sub { color:#a9908a; font-size:12px; margin-bottom:14px; line-height:1.6; }
  model-viewer { width:100%; height:64vh; min-height:420px; background:transparent;
                 --poster-color:transparent; --progress-bar-color:#c8452f; }
  .bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:14px; }
  .bar label { color:#a9908a; font-size:12px; }
  select,button { background:#1e1417; color:#ffbcae; border:1px solid #4a2a2a; border-radius:6px;
                  padding:6px 10px; font-size:13px; cursor:pointer; }
  select:focus,button:focus { outline:1px solid #c8452f; }
  button:hover { background:#301a1d; }
  .tips { margin-top:12px; color:#9c827d; font-size:12px; line-height:1.8; }
  code { color:#ff9d8e; background:#1e1417; padding:1px 5px; border-radius:4px; }
  #status { color:#8f7a74; font-size:11px; margin-left:auto; }
</style>
</head>
<body>
<main class="wrap">
  <h1>希斯克利夫 · 狂猎 — AI 高精度版</h1>
  <div class="sub">完全离线单文件 · 图生 3D 高精度 PBR（徒步态 + 骑乘态）· 10 段动画 · 位移写在 <code>ChargeOffset.position.z</code></div>
  <model-viewer id="mv"
    camera-controls touch-action="pan-y" camera-orbit="8deg 82deg auto"
    shadow-intensity="1.2" exposure="0.95" environment-image="neutral"
    loading="eager" reveal="auto">
  </model-viewer>
  <div class="bar">
    <label for="clip">动画：</label>
    <select id="clip"></select>
    <button id="play">播放 / 暂停</button>
    <button id="reset">回到 idle</button>
    <span id="status">模型载入中…</span>
  </div>
  <div class="tips">
    徒步态与骑乘态通过缩放轨道切换（glTF 无可见性轨道）；上马攻击的位移读取独立节点 <code>ChargeOffset</code>，不烘入根运动。<br />
    拖拽旋转 · 滚轮缩放 · 右键平移。若浏览器禁用 WebGL，将只显示文字说明。
  </div>
</main>
<script type="module">
__MVJS__
</script>
<script>
(function () {
  var SRC = "__SRC__";
  var mv = document.getElementById('mv');
  var sel = document.getElementById('clip');
  var statusEl = document.getElementById('status');
  var FALLBACK = ['idle','walk','mount','dismount','mountedAttack','attackSwing','flinch','dead','reviveRise','cheer'];
  var CN = {mount:'上马', dismount:'下马', mountedAttack:'上马攻击（带位移）', attackSwing:'挥剑', flinch:'受击', dead:'死亡', reviveRise:'复活起身', cheer:'欢呼', idle:'待机', walk:'行走'};

  function fillSelect(names) {
    sel.innerHTML = '';
    names.forEach(function (n) {
      var o = document.createElement('option');
      o.value = n; o.textContent = (CN[n] ? CN[n] + ' · ' : '') + n;
      sel.appendChild(o);
    });
    if (names.indexOf('idle') >= 0) sel.value = 'idle';
  }
  fillSelect(FALLBACK);

  mv.src = SRC;
  mv.addEventListener('load', function () {
    statusEl.textContent = '模型已载入';
    var names = [];
    try {
      names = (mv.availableAnimations || []).map(function (a) {
        return (typeof a === 'string') ? a : (a && a.name);
      }).filter(Boolean);
    } catch (e) {}
    if (!names || !names.length) names = FALLBACK;
    fillSelect(names);
    if (names.indexOf('idle') >= 0) { mv.animationName = 'idle'; }
  });
  mv.addEventListener('error', function (e) {
    statusEl.textContent = '载入失败：' + ((e && e.detail) ? e.detail : '未知错误');
  });

  var baseOrbit = null;
  function applyFraming(name) {
    // Stop auto-rotate so the face/pose stays readable while inspecting a clip.
    try { mv.autoRotate = false; } catch (e) {}
    try {
      if (!baseOrbit) baseOrbit = mv.getCameraOrbit();
      var needsRoom = (name === 'mountedAttack' || name === 'mount' || name === 'dismount');
      var r = baseOrbit.radius * (needsRoom ? 1.75 : 1);
      mv.cameraOrbit = baseOrbit.theta + ' ' + baseOrbit.phi + ' ' + r + 'm';
    } catch (e) {}
  }
  function selectClip(name) {
    sel.value = name;
    mv.animationName = name;
    applyFraming(name);
    try { mv.play(); } catch (e) {}
  }
  sel.addEventListener('change', function () { selectClip(sel.value); });
  document.getElementById('play').addEventListener('click', function () {
    try { mv.paused ? mv.play() : mv.pause(); } catch (e) {}
  });
  document.getElementById('reset').addEventListener('click', function () { selectClip('idle'); });
})();
</script>
</body>
</html>
"""

html = html.replace("__MVJS__", js).replace("__SRC__", data_uri)
out.write_text(html, encoding="utf-8")
print("written:", out)
print("size MB:", round(out.stat().st_size / 1024 / 1024, 2))
