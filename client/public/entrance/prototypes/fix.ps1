$p = "v8.js"
$s = Get-Content -Raw -LiteralPath $p
$s = $s -replace "scene.fog = new THREE.FogExp2\(0x081019, 0.0135\);", "scene.fog = new THREE.FogExp2(0x081019, 0.0075);"
# 1) starMat 提前声明
$s = $s -replace "  // 星\r?\n  \(function stars\(\) \{", "  // 星`r`n  let starMat = null;`r`n  (function stars() {"
$s = $s -replace "    scene.add\(p\);\r?\n    starMat = mat;\r?\n  \}\)\(\);\r?\n  let starMat = null;", "    scene.add(p);`r`n    starMat = mat;`r`n  })();"
# 2) brazierFlames 提前声明
$s = $s -replace "  // 门前石炉\r?\n  \[\[-7.4, -2.4\], \[8.6, -3.2\]\]\.forEach", "  // 门前石炉`r`n  const brazierFlames = [];`r`n  [[-7.4, -2.4], [8.6, -3.2]].forEach"
$s = $s -replace "  \}\);\r?\n  var brazierFlames = window\.__brazierFlames \|\| \[\];", "  });"
# 3) 粒子尺寸换算
$s = $s -replace "gl_PointSize = aSize \* uPR \* \(48\.0 / max\(1\.0, -mv\.z\)\);", "gl_PointSize = aSize * uPR * (26.0 / max(1.0, -mv.z));"
$s = $s -replace "size: \[10, 26\], speed: \[0\.18, 0\.55\]", "size: [0.9, 2.2], speed: [0.18, 0.55]"
$s = $s -replace "size: \[6, 16\], speed: \[0\.03, 0\.12\]", "size: [0.6, 1.5], speed: [0.03, 0.12]"
# 4) camTo dur=0 同步 camBase
$s = $s -replace "      cam.fov = view.fov;\r?\n      cam.tw = null;\r?\n      return;", "      cam.fov = view.fov;`r`n      cam.tw = null;`r`n      camBase = { pos: cam.pos.clone(), look: cam.look.clone(), fov: cam.fov };`r`n      return;"
# 5) confirm 不再直接黑屏
$s = $s -replace "    Sound\.blip\('confirm'\);\r?\n    ui\.transition\.classList\.add\('on'\);", "    Sound.blip('confirm');"
Set-Content -LiteralPath $p -Value $s -Encoding UTF8
Select-String -LiteralPath $p -Pattern "let starMat|const brazierFlames|26.0 / max|camBase = \{ pos: cam.pos.clone" | Select-Object LineNumber,Line
