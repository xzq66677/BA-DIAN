# 希斯克利夫·狂猎 — AI 高精度版交接（v3）

## 交付内容

| 文件 | 说明 |
|---|---|
| `model/wild-hunt-heathcliff-ai.glb` | 最终 GLB（27.1 MB，796,902 三角面，10 段动画） |
| `model/wild-hunt-heathcliff-ai-viewer.html` | **完全离线单文件** model-viewer 预览（35 MB，库与 GLB 全部内联为 data URI，`file://` 双击即可打开；带 10 段动画下拉切换、播放/暂停、回到 idle，默认正面视角） |
| `src/make-standalone-viewer.py` | 重新生成上述单文件预览的脚本（改库或 GLB 后重跑即可） |
| `evidence/validation-ai-final.json` | 验证报告（errors: []，位移 2.55 m） |
| `evidence/ai-preview-*.png` | 6 张关键帧证据（idle/mount/mountedAttack/dismount/attackSwing/dead） |
| `preview/ai-index.html` + `preview/ai-main.js` + `preview/ai-assemble.js` | 逐帧检查实验室与可复现组装源码 |
| `src/gen3d.py` / `gen-foot.py` / `compress_glb.py` / `build-ai-asset.mjs` | 生成、压缩、导出脚本 |
| `reference/ai-image/`、`reference/ai-foot/` | AI 原始 GLB/OBJ/PBR 贴图与预览 |

## 与 v2（程序化玩具版）的区别

v2 用 three.js 基础几何体程序化拼装，造型粗糙、拼接感强。**本版完全重做**：
- **骑乘态**：以用户提供的参考图做图生 3D（Hunyuan 3.1 + PBR，40 万面），得到贴图的暗黑骑乘剪影——马骨架、荆棘烟散、红色裂纹护甲，与参考图同一气质。
- **徒步态**：文字生成 3D（40 万面 PBR），白色骨面 + 猩红独眼 + 长发 + 破烂风衣 + 右手红色玻璃巨剑 + 红靴，单人无马。
- 4K 贴图压缩为 1K JPEG（36/50 MB → 13.4 MB），几何精度完整保留。

## 动画契约

10 段 clip：`idle`、`walk`、**`mount`（上马）**、**`dismount`（下马）**、**`mountedAttack`（上马攻击，附带位移）**、`attackSwing`、`flinch`、`dead`、`reviveRise`、`cheer`。

- 徒步态 / 骑乘态通过 `FootForm.scale` / `MountedForm.scale` 轨道切换（glTF 无 visible 轨道，用 0.001 缩放模拟隐藏）。
- 位移写在独立节点 `ChargeOffset.position.z`，0 → 2.55 m 单调递增，不烘进根运动，供 presenter 读取。
- 模型面朝 +Z。骑乘态原始为朝 -X 的冲锋姿态，组装时绕 Y 旋转 +90° 对齐。

## 接入方式

- 把 `wild-hunt-heathcliff-ai.glb` 作为角色视觉资源加载，播放上述 clip 名。
- 位移读取 `ChargeOffset.position.z`，不要从根节点取根运动。
- 上马/下马是**双形态缩放切换**（AI 网格为静态单体网格，无法逐骨骼蒙皮做跨腿动作）；如需逐关节上马动作，需要可蒙皮的绑定网格，届时应重新走「角色工坊」角色绑定流程。

## 预览页显示问题修复（2026-11-26）

- **原因**：旧 viewer 从 Google CDN 加载 `model-viewer`，且用相对路径 `src="./...glb"`；预览面板以 `file://` 打开时，相对路径 GLB 被 CORS 拦截，且离线环境拿不到 CDN 库 → 只剩文字、模型不显示。
- **修复**：改为完全自包含单文件——model-viewer 4.0.0 库内联为 `<script type="module">`，27 MB GLB 内联为 `data:model/gltf-binary;base64,...`，不依赖网络也不依赖本地文件 fetch。
- 增加动画下拉框（读 `availableAnimations`，兼容字符串/对象两种返回格式）、播放/暂停、回到 idle；切换 clip 时暂停自动旋转并对带位移片段自动拉远相机；默认正面视角（独眼 + 剑最清晰）。
- 实测：在**不加任何 file 访问放行参数**的 Playwright Chromium 下，`file://` 打开 → 状态「模型已载入」、10 段动画齐全、canvas 正常渲染。
- 注意：单文件 35 MB，首次打开需数秒解析；原始 27 MB GLB 仍单独保留供游戏接入。

## 验证结果

- Playwright Chromium（SwiftShader WebGL）实测：console/page/网络错误均为 0，`errors: []`。
- 位移采样 15 点：0 → 2.55 m 单调递增；各 clip 无穿地。
- SHA-256：`d74c289a9644daf5126ba6736f295f29fa0af352e15a43d4ea75043a6bebb27c`

## 已知限制

1. **面数超出旧预算**：796,902 面（徒步 + 骑乘两态）远超旧 asset-spec 的 65k 预算，这是为满足「精细」要求的有意取舍。如需游戏内实时使用，建议在 DCC 中分别降到 60–80k 面并重烘焙法线/贴图。
2. **骑乘态朝向**：图生 3D 的冲锋姿态是侧身剪影，独眼在骑乘态正面角度不清晰；徒步态独眼非常清晰。
3. **上马/下马非逐关节动作**：受限于 AI 静态网格，采用双形态切换实现，非真实跨腿骨骼动画。
4. **未改主仓库**：按工作流约定，`client/server/shared` 与主分支均未触碰，隔离在 `badian-game-slot-hero-effects/artifacts/collab/`，未提交、未开 PR。

## 资源来源

- 图生 3D / 文字 3D：Hunyuan 3.1（经 WorkBuddy 多模态生成通道），消耗 120 积分（3 次生成）。
- 参考图：`C:\Users\38686\.workbuddy\clipboard-images\clipboard-2026-11-26T12-19-30-876Z-4befe93a.png`（用户提供的边狱巴士狂猎立绘）。
