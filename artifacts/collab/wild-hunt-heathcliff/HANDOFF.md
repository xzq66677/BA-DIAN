# HANDOFF — 希斯克利夫·狂猎角色资产（wild-hunt-heathcliff-v2）

> 角色：**希斯克利夫 · 狂猎 / Wild Hunt Heathcliff**（边狱巴士，第4赛季提取人格）
> 职责：**美术资产 agent**。本包只交付资产，不修改 `client/`、`server/`、`shared/` 与规则/注册表。
> 依据：`docs/CHARACTER_PRESENTATION_WORKFLOW.md` 第 0/1/6/9 节；用户参考图与灰机 wiki「希斯克利夫狂猎」。

## 1. 交付物

| 文件 | 说明 |
|---|---|
| `model/wild-hunt-heathcliff.glb` | 成品 GLB 2.0，内嵌纹理，**2,754,620 字节** |
| `model/wild-hunt-heathcliff-viewer.html` | model-viewer 单文件预览（相对路径引用 GLB） |
| `src/wild-hunt-heathcliff.js` | 可复现 three.js 程序化源（骨骼、材质、几何、10 段动画） |
| `src/build-asset.mjs` | Playwright 驱动：验证 → 导出 → 截图 → 报告 |
| `preview/` | 逐帧检查实验室（vite，含 `/__export` `/__validation` `/__evidence` 本地端点） |
| `reference/Character_design_sheet__turnar_2026-11-26T11-43-55.png` | 三视图设定参考（资产.角色三视图 skill 生成，AI 生成水印） |
| `evidence/preview-*.png` | 9 张关键帧截图（idle / mount ×2 / mountedAttack ×2 / dismount ×2 / attackSwing / dead） |
| `evidence/validation.json` / `validation-final.json` | 验证原始与最终报告 |
| `evidence/build-report.json` | 构建/错误汇总 |
| `asset-spec.json` | 资产规格、坐标契约、动画语义、挂点 |

**SHA-256**：`988b1acd2199442ad919209aedb18dfc2fc94a58e5e62ec62d31be904881eebd`

## 2. 还原度要点（按用户反馈修正）

- **右手是剑，不是长刺的手**：v1 中玻璃碎片从手部横向突出像刺。v2 改为剑柄穿过拳头、四指+拇指包住握把、剑刃朝前下方斜持（`SwordTilt` 挂点），玻璃碎片**嵌入剑身**而非手部。
- **精细**：54k→57k 三角面（预算 65k），20 组 PBR 材质（皮革/布/皮肤/头发/铁/玻璃/荆棘/马皮/马鬃/余烬），分层风衣、领口/翻领/扣具/皮带/锁链、面部颧骨阴影与疤痕、马具/缰绳/马鞍脚蹬、层叠鬃毛。
- **独眼**：左眼为发光猩红眼 + 暗眼窝 + 红色荆棘眼环；右眼由分层发绺与纵向疤痕遮挡，形成清晰独眼。头部与马头各有独立红眼。
- **马要素**：杜拉罕幽马为独立骨骼 rig（`HorseRoot` 等 14 根马骨），余烬马蹄、红眼、层叠鬃尾，可单独待机。

## 3. 坐标与动画契约

- 单位米，`+Y` 上、`+Z` 前，脚底 `y≈0`，pivot 脚底中心；纹理内嵌无外部请求。
- 44 骨骼、20 网格、57,316 三角面、高度约 1.87 m；footY 验证通过。

| Clip | 语义 | 时长 | 用途 / 落点 |
|---|---|---|---|
| `idle` | `idle` | 4 s | 下马待机，马在旁呼吸 |
| `walk` | `walk` | 1 s | 行走循环 |
| `mount` | **新增** `mount` | 1.6 s | 上马：踏镫→翻身→落座；末帧 Root=(0.96,0.48,0.04) 位于鞍座 |
| `dismount` | **新增** `dismount` | 1.5 s | 下马：末帧 Root 回到 (0,0,0) |
| `mountedAttack` | **新增** `mountedAttack` | 1.4 s | 上马攻击：**ChargeOffset.position.z 0→2.55 m 单调递增**，马奔驰 + 骑手挥剑 |
| `attackSwing` | `attackSwing` | 1 s | 下马挥剑 |
| `flinch` / `dead` / `reviveRise` / `cheer` | 同名语义 | 0.7 / 1.4 / 1.4 / 1.2 s | 受击 / 倒地 / 复活 / 胜利 |

**位移说明**：`mountedAttack` 的前冲位移写在独立节点 `ChargeOffset.position.z`，不烘入角色根运动，符合工作流「无根运动」契约。演出 presenter 读取该轨道并把位移施加到视觉挂载点；伤害/击退/命中时点仍由服务端权威日志决定。

## 4. 接入边界与已知限制

- `mount` / `dismount` / `mountedAttack` 为**新增语义类别**，不属于现有 `CharacterRig` 通用姿态。按工作流 §6，演出负责人需先在 `CharacterRig` 与场景公开能力中新增带安全默认实现的方法，再接入异步 GLB 适配器；本包不做该改动。
- 本资产为**风格化程序化低模**，非照片写实扫描质量；三视图参考图仅用于视觉方向，未作为贴图直接使用（无外部依赖）。
- 未接 `action-presentation` / `fx-overlays` / `action-presenters` / 回放；未提交、未推送、未提 Issue/PR。
- `HY-角色工坊` skill 在本机未安装（已检索用户与插件技能目录），故改用项目已验证的 `skeleton-archer` 程序化 GLB 流水线。
- 三视图参考图由 ImageGen 生成，含「AI生成」水印，仅内部参考用，不作对外发行资产。

## 5. 验证记录

- Playwright Chromium（headless + SwiftShader WebGL）：console error 0、page error 0、请求失败 0。
- `validation.json`：`errors: []`；位移单调、上马落座坐标、下马回原点、各片段不穿地、同帧确定性采样均通过。
- 预算：2.75 MB < 4 MB；57,316 三角面 < 65,000；10 段动画齐全。
- 证据：9 张关键帧 PNG + `validation-final.json` + `build-report.json`。

## 6. 后续（玩法负责人决定）

- 确定 `mount` / `dismount` 是否需要玩家手动 gate（`mode: 'manual'`）以及权威日志中的 `actionName`。
- 决定 `mountedAttack` 位移是纯视觉还是与权威位移字段对齐；目前 GLB 只提供视觉位移信号。
- 资产接入采用异步预加载 + `SkeletonUtils.clone()`，释放时解绑 action 并释放 geometry/material/texture。
