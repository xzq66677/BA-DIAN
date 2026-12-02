# 变更日志（Changelog）

按时间倒序记录对外可见的变更。标签含义：**新增** / **修复** / **变更**（行为调整）/ **安全**。
测试数字均为当轮 `npm test` 实跑结果。开发过程细节见 `TASKS.md`，规则假设见 `docs/GAME_RULES.md`。

---

## 2026-12-02 · 三只角色审美重做（去猴相）

- 参考少年武士 undercut、反戴棒球帽胖小孩、Q 版关公长须三组图，今日勇者/大屁孩改成截面放样头型，马保国重做长须。
- **今日勇者**：口鼻收平、耳朵缩小、眼型放大；短棕 undercut + 小发髻，去掉额前发带/骰冠。GLB **270,068 B**。
- **大屁孩**：圆脸收短、口鼻收平；齐刘海碗盖改成反戴蓝色棒球帽 + 帽下碎发，闭嘴笑。GLB **212,964 B**。
- **马保国**：耳鼻缩小；白须从细管改成两撇厚八字胡 + 整块下垂长须。GLB **250,500 B**。
- 运行时高度 1.434 / 1.363 / 1.140（大屁孩实际站高 0.844）；入口模型、asset-spec、HANDOFF 与主视觉同步。

## 2026-12-02 · 三只 GLB 二次精修：去掉球关节与木偶感

### 变更
- **共同**：新增/重写 `forge.mjs` 的 `limb()` 软肢体（两端收圆、旋转体接缝焊接后重算法线）、`fingers()` 掌心+拇指+四指、`shoe()` 鞋面/鞋头/后跟/鞋底分件；三只删除可见肩/肘球关节，改为同色肩窝与重叠软过渡。
- **马保国**：云肩改三片贴肩云瓣，袖口改贴合织带；手改张开掌；耳鼻缩小、多绺白须；背后太极从肩后光环改成背中干净阴阳章；单掌推出幅度加大。GLB **251,328 B**。
- **今日勇者**：撤销头顶骰冠，骰运符号改成左腰一颗小骰挂饰；头发改棕色斜扫短发+后颈短马尾，与马保国白色发髻、大屁孩黑色碗盖头区分；补 `hairShade` 修掉发际白线。胸带压扁并加铆钉，肩甲压成三层叶片；领口改深绿并下移围巾；短剑补握柄缠绳/剑格/剑首/血槽。GLB **260,756 B**。
- **大屁孩**：删除肩球、帽环与呼啦圈下摆；卫衣帽改后颈软褶；上臂删横向鼓包；鞋改厚底运动鞋；背包补肩带/提手/拉链；后脑补发量；去掉脸部创可贴与抽绳。GLB **208,004 B**。
- 运行时高度同步为 1.434 / 1.363 / 1.120（大屁孩实际站高 0.829）；GLB 体积测试上限提高到 320,000 B；入口静态模型、`asset-spec.json`、`HANDOFF.md` 与 `docs/screenshots-3d/` 主视觉同步。

### 验证
- `node artifacts/collab/verify-assets.mjs`：**23 assets OK**。
- `tests/ui/collab-glb.test.ts`：**23 passed**。
- `scripts/check-entrance.mjs`：**RESULT PASS**，`ERRORS []`；三只真实对局均 `failed: '0'`。

---

## 2026-12-02 · 三只 GLB 原创重制：长衫太极宗师 / 骰运游侠 / 爆裂幼崽

### 变更
- **不再复刻原程序化造型**：新增 `artifacts/collab/_shared/forge.mjs` 实体几何锻造台（球/椭球、胶囊、圆柱、圆角盒、旋转体、管、挤出布片），三只角色各自新增 `src/rig.mjs`；只复用 `kit.ts` 的 `buildFrame / makePoses / solidMaterial / ease / clamp` 关节合同，不再 import 原 `mabaoguo.ts / hero-today.ts / dapihuai.ts` 造型工厂。
- **马保国**：红色拼块老人 → 朱红长衫太极宗师。长衫盖到小腿、前后开衩、象牙白大襟/立领/云肩/盘扣/腰带/玉扣/飘带；长白须、八字胡、山羊须、圆金丝镜、发髻发簪；太极盘改为肩后小型旋转“太极气环”（细象牙环 + 阴阳半片 + 双鱼眼 + 八组卦爻）；攻击改为单掌推出。GLB **216,972 B**。
- **今日勇者**：绿色拼块 + 方块 → 骰运游侠。苔绿轻甲、双层破浪披风、左肩三层不对称护肩、象牙白颈巾、斜跨皮带、腰带金扣、右腰皮包；六面骰冠（六面点数 + 3 枚小骰）、发带乱发、右手短剑与左腰剑鞘。GLB **203,900 B**。
- **大屁孩**：红卫衣拼块小孩 → 爆裂幼崽。超大圆头、碗盖短发、七束厚刘海、呆毛、黑豆眼白高光、圆鼻、咧嘴笑小牙、腮红、创可贴；红卫衣袋鼠兜/罗纹下摆/抽绳、牛仔背带裤金扣、火箭背包与小火箭挂件、厚底白球鞋。GLB **187,408 B**。
- `bake-kit-character.mjs` 新增可选 `hairStyle` 参数（默认 `true`，旧角色不受影响）；三只重制角色传 `false`，头发/胡须自塑，避免通用发型层叠加。
- 三只 visual id 升级为 `mabaoguo-glb-v2` / `hero-today-glb-v2` / `dapihuai-glb-v2`，高度同步为 1.461 / 1.452 / 1.131；入口静态模型、`asset-spec.json`、`HANDOFF.md`、`evidence/` 与 `docs/screenshots-3d/` 已同步。旧程序化 rig 继续作为加载失败兜底。

### 验证
- `node artifacts/collab/verify-assets.mjs`：**23 assets OK**；三只均 9 clips 与 sha256 对齐。
- `scripts/check-entrance.mjs`：**RESULT PASS**，入口三只 `*-glb-v2` 全部命中，`ERRORS []`。
- `scripts/check-battle-glb.mjs` 三只真实对局：均 `SELECTED`、`LOBBY 2 seats`、`data-failed=0`、`canvases:1`、`ERRORS []`。
- `npm run typecheck:client` 通过；全量 `npm test`：**1081 passed / 74 files**；`npm run build` 通过。
- 近景动作总览、三只并排图与入口/战场截图已归档：`docs/screenshots-3d/rework-trio-lineup.png`、`rework-*-sheet.png`、`docs/screenshots-3d/rework-*.png`；各资产 `evidence/` 已更新。

### 边界
- 神父本轮仍未触碰；工作区原有 priest 未提交实装不纳入本次交付。
- 三只角色的技能、数值、9 段动作时长契约不变，本次只重制造型与局部攻击演出。

## 2026-12-01 · 神父 GLB 精修：硬骨相、方肩线与非圆润剪裁

### 变更
- **头骨重做**：不再用球体或 Lathe 旋转体。改为八边截面逐环叠出的自定义头骨，前脸是平切面，颧骨向两侧撑开、下颌收窄、下巴削尖；侧脸保留颧骨/下颌切面，正面和 3/4 都不再是圆球或土豆形。头部整体缩短，帽檐压到眉线附近，避免露出大片圆额头。
- **面部收敛**：去掉耳侧方片、护目镜式眼周方块和额头横条；保留并加强灰眉压眼、深眼窝、鹰钩鼻、法令纹、右颊疤、灰白八字胡、山羊胡、雪茄和烟灰。眉毛角度改为内低外高，强化教父式压迫感。
- **肩线变硬**：两个球体垫肩改成六边形截锥肩甲 + 薄肩章，肩披改为八边形；长袍改成八片窄摆裁片，增加前襟叠门、酒红滚边、绳带、腰结、前襟垂带和口袋盖。
- **胸腰细化**：白衬衫收成黑马甲上的小面积白领，不再是一整块白围兜；金十字增加双层压边和红宝石中心，追加金色怀表与链；玫瑰改成两层角面花瓣、深色花心、绿叶和花茎。
- **配件精修**：fedora 改为十二边帽檐、十边帽冠，帽带、金扣、帽针细化；手杖改为多面银球 + 金属箍 + 六边杖身；圣经增加书脊、书页线、金扣和酒红书签；增加袖口、袖扣和金图章戒指。
- 重新生成并 meshopt 压缩 `artifacts/collab/priest/model/priest.glb`：67,408 B → **76,580 B**，9 clips，预览实测高度 **1.683 m**，sha256 `e8b2427b6dbd3404b08e8654eaf9df1346e6a88b110879484e8adab5559f8c50`。
- 同步 `asset-spec.json`（sha256 / heightMeters / 新版视觉描述 / visualRevision=2）、`HANDOFF.md`、`evidence/priest-idle.png`、`evidence/priest-attack.png`；新增 `docs/screenshots-3d/priest-godfather-front.png`、`priest-godfather-sheet.png`，替换旧版 `priest-godfather.png` / `priest-godfather-attack.png`。
- 清理神父临时预览文件 `client/priest-preview.*`、`client/priest-raw.html`、`client/public/priest-{preview,raw}.glb`；正式预览页仍为 `artifacts/collab/priest/preview/index.html`。

### 验证
- `node artifacts/collab/verify-assets.mjs`：23 assets OK；神父 9 clips 与 sha256 全对上。
- `npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts`：24/24 通过。
- 全量 `npm test`：**1077 passed / 73 files**；`npm run build` 通过。
- 独立预览：9 段动作可切换；仅 favicon 404，无页面报错。

### 边界
- 神父仍是 **asset-only**：没有 `CharDef`、入口卡面和技能规则，不能从入口选角或进入真实对局。
- 马保国、今日勇者、大屁孩的 GLB 沿用上一提交 `46500b4` 的成品，本轮没有视觉/数值改动。

---

## 2026-12-01 · 补齐三名缺失 GLB，新增神父独立资产

### 新增
- 盘点 19 名注册角色后确认，`mabaoguo`（马保国）、`hero-today`（今日勇者）、`dapihuai`（大屁孩）只有专属程序化 rig、没有 GLB；为其新增 `artifacts/collab/_shared/bake-kit-character.mjs`，逐帧采样 kit 骨骼并烘焙 `idle / walk / attack / cast / flinch / dead / revive / victory / crouch` 9 段动作。
- 三只 GLB 经 meshopt 压缩后分别为：马保国 `mabaoguo.glb` 87,060 B、今日勇者 `hero-today.glb` 79,472 B、大屁孩 `dapihuai.glb` 80,336 B；均通过 `verify-assets` 的 9 clips 契约。
- 新增神父独立 GLB：`artifacts/collab/priest/model/priest.glb`，meshopt 压缩后 67,408 B、9 clips；视觉为黑手党教父风牧师——黑长袍、fedora、白领、金十字、红玫瑰、雪茄、圣经与银头手杖。当前是 **asset-only**，没有 `CharDef` / 技能规则，不进入选角与对局。

### 接入
- `client/src/battle3d/characters/collab-assets.ts` 增加 `mabaoguo-glb-v1` / `hero-today-glb-v1` / `dapihuai-glb-v1`，并保留原程序化 rig 作为加载失败兜底。
- 入口 `v5-entrance.html` 新增 3 个模型 URL 与预载；`menu-bundle.js` 重新生成。入口 6 只 GLB 角色（马保国、今日勇者、大屁孩、蜜蜂侠、麦克雷、小撸哥）均可预览。
- `char-harness.html`、`scripts/check-entrance.mjs`、`scripts/check-battle-glb.mjs` 的允许列表/索引同步；三只角色分别位于入口索引 4 / 7 / 9。
- 三只新资产各带 `asset-spec.json`、`HANDOFF.md`、`preview/index.html`、`evidence/`；神父同样补齐 spec、交接、预览和截图。
- 入口静态模型同步到 `client/public/entrance/assets/models/`；截图归档到 `docs/screenshots-3d/missing-glb-trio.png`、`docs/screenshots-3d/priest-godfather*.png` 与 `docs/screenshots-entrance/select-*.png`。

### 验证
- `node artifacts/collab/verify-assets.mjs`：23 assets OK。
- `npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts`：24/24 通过。
- `scripts/check-entrance.mjs`：14 tabs 可切换，6 个协作 GLB visual id 全部命中，`RESULT PASS`。
- 马保国/今日勇者/大屁孩真实对局：`[data-failed=0]`、canvas 正常、页面报错 0。
- 全量 `npm test`：**1077 passed / 73 files**；`npm run build` 通过。

### 边界
- 神父仅交付视觉资产，不能从入口选角或进入对局；若要实装，需要另补 `shared/src/characters/priest.ts` 的 CharDef、技能规则与入口卡面。
- 三只新增角色仍沿用各自原有程序化 rig 的技能与数值，本次只替换视觉表现，不改规则。

---

## 2026-12-01 · 麦克雷体型改为西部牛仔

### 变更
- 重做麦克雷体型：胸廓改为上宽下窄的倒三角，腰带收进胸廓下缘，髋距和腿围收窄，腿部加长；去掉旧版的圆腹/梨形轮廓。
- serape 缩短并收窄，外套后摆和领口同步收窄；保留宽檐帽、机械左肩、枪带、马刺、雪茄和左轮等西部牛仔识别件。
- 重新生成并 meshopt 压缩 `mcree.glb`（90,316 B / 13 clips），更新 `asset-spec.json` 的 sha256 与美术描述。
- 新透明立绘 `client/public/entrance/assets/characters3d/mcree.png` 已替换；入口选角、经典首页缩略图同步使用新图。
- 入口 GLB 副本 `client/public/entrance/assets/models/mcree.glb` 已同步。

### 验证
- `node artifacts/collab/verify-assets.mjs`：19 assets OK。
- `npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts`：20/20 通过。
- 默认入口选角 + GLB 预览、真实对局截图已复验；`scripts/verify-entrance-online.mjs` 13/13 PASS；全量 `npm test`：**1073 passed / 73 files**。

---

## 2026-12-01 · 麦克雷「午时已到」：躲藏后打不到

### 变更
- **午时已到**：锁定阶段仍只能选择**可见**目标；但开枪时目标若已**躲藏/隐身**，子弹**落空、不造成伤害**，不再穿透躲藏。锁定与瞄准状态会正常清理，目标可以靠躲藏规避这次必杀。
- 仍保留：再过 3 个回合末开枪、物理秒杀（伤害 = 目标当前血量）、无视距离/反弹、尊重命数；麦克雷或目标提前死亡则哑火。
- 同步更新麦克雷角色描述、卡面、状态提示、入口技能文案与规则文档 A-39/A-40。

### 测试
- `tests/character-mcree.test.ts` 新增 2 例：开枪前躲藏 → 落空且清理锁定；锁定阶段目标已躲藏 → 无法发动。当前 16/16 通过。
- 全量 `npm test`：**1073 passed / 73 files**；`npm run typecheck:client`、`npm run build` 均通过。

---

## 2026-12-01 · GLB 资产与入口选角整合

- **电影感入口**：角色池从 11 名扩展到 **14 名**，追加蜜蜂侠 / 麦克雷 / 小撸哥；入口 tab、3D 焦点预览、角色说明与 `CHAMPION xx / 14` 计数同步。
- **GLB 预览链路**：入口 `menu-bundle.js` 由 `client/src/battle3d/render-entry.ts` 重建，暴露 `setCollaborationAssetUrl` / `preloadCollaborationAssets`；入口启动时预载 3 只 GLB，选中后直接复用真实 `createCharacterAsset`，不再落到 Humanoid 兜底。GLB 静态文件放在 `client/public/entrance/assets/models/`。
- **入口立绘**：从 GLB 真实 WebGL 渲染生成透明底 620×820 角色图，接入入口 tab 与经典首页卡池；蜜蜂侠另出方形卡面图，避免 `object-fit: cover` 顶部裁切只剩透明留白。
- **构建**：新增 `npm run build:entrance`；`npm run build` 先重建入口 bundle 再执行 Vite，避免入口 bundle 落后于角色代码。`client/src/battle3d/characters/collab-assets.ts` 对 GLTF 地址增加安全解析，Vite 下仍可静态收集 GLB，IIFE 入口下无 `import.meta` 时回退到运行时覆盖地址。
- **战场验证**：默认入口分别选择 3 只新角色 → 创建含 AI 的房间 → 开始对局，`[data-testid="battle3d"]` `data-failed=0`、canvas 正常，蜜蜂侠/麦克雷/小撸哥均显示对应 GLB 造型；麦克雷卡面显示 6/6 弹夹与 0/2 翻滚装弹。
- **回归**：入口 `scripts/verify-entrance-online.mjs` 13/13 PASS；`scripts/check-entrance.mjs` 14 个 tab 全部可切换，3 只 GLB 预览 id 均正确；`npm test` **1071 passed / 73 files**，`npm run typecheck:client`、`npm run build` 均通过。

---

## 2026-12-01 · 规则修正：蜜蜂侠数值 / 麦克雷六发弹夹 / 眩晕延后

### 变更
- **蜜蜂侠**：血量 **3 → 4**，基础攻击 **2 → 1**；振翅突袭仍自动飞抵目标房间，命中造成 **1 伤**。尖刺反击保持 **2 伤**、永久扣 1 点血量上限，只剩 1 血不能闪避。卡面、`desc` 与规则文档同步。
- **麦克雷**：左轮改为 **6 发弹夹、初始满弹**，每次射击或治疗消耗 **2 发**。普攻 **只能打异房间目标**（同房间会被拒绝，提示「只能远程」），造成 **2 伤**，**不限使用次数**；子弹不足不能开枪。
- **翻滚装弹**：消耗一次行动换到任意其他房间并**装满 6 发**，**每局最多 2 次**；删除普通「装弹」行动，空弹只能靠翻滚补弹。治疗子弹消耗 2 发回复至满血，满血时不可用。
- **眩晕**：不再按自然回合数计时，改为**保留到目标下一次真正能行动的回合**。目标在该回合整回合无法行动（仍参与猜拳），引擎实际跳过其行动后才消耗；若本回合本来不能行动（没获得行动资格、已行动过、被其他效果跳过），状态继续保留。已在眩晕中的目标不重复刷新。
- **午时已到**：文案与判定统一为**再过 3 个回合末**结算（发动后第 3 个回合末，平局也计时）；当时为物理秒杀、无视躲藏/距离/反弹、尊重命数（本轮已改为开枪时目标躲藏/隐身则落空）。
- **AI**：麦克雷按「能开大先开大 → 残血先治疗 → 有子弹打异房间最残目标 → 空弹且翻滚次数未满则翻滚装弹」行动。

### 测试
- `npm test`：**1071 passed / 73 files**；`npm run typecheck:client`、服务端 `tsc --noEmit`、`npm run build` 均通过。
- 角色回归：`tests/character-mcree.test.ts` 14 项、`tests/character-bee-hero.test.ts` 12 项、`tests/shared-cases.test.ts` 160 项全部通过。
- 3D 资产未因数值改动重烘焙，仍为上一轮 GLB（蜜蜂 9 动作 / 麦克雷 13 动作 / 小撸哥 10 动作）。

---

## 2026-12-01 · 三只角色 3D 外观重做（第四轮）

### 变更
- **蜜蜂侠**：不再复用 `Humanoid` 人形骨架，改为自建飞行蜜蜂模型：横向黄黑条纹蜂腹、金色胸球、黑色复眼、金色触角、双对半透明蜂翼（独立 `WingL/WingR` 高频扇动）、六条分节腿与后腿花粉篮、腹部金色尾刺。`idle/walk/cast/crouch` 均为悬停/巡航/盘旋/低空，不再出现“人形蜂侠走路”。运行时 `visualId` 升级为 `bee-hero-glb-v2`，height 1.093。
- **麦克雷**：躯干由方胸方腰改为收腰圆截面（14 边），默认方肩块隐藏，改为左肩机械护甲 + 右肩深色皮袖，手臂略外移；方腰带改圆截面，腿/臂圆柱 8 段升 12 段，serape 由 4 边改 8 边并收窄，胡须/八字胡/鬓角改为球体缩放；默认黄色方发块隐藏，帽子下移并后仰，帽檐不遮眼。仍沿用 `Humanoid` 关节与 13 段动作，`visualId` 升为 `mcree-glb-v2`。
- **小撸哥**：从橙衫木棒升级为梨形矮壮身材，加入红头巾/飘带、金牙、粗眉、旧疤、左耳铜环、毛领皮马甲、不对称旧皮护肩与铜钉、前臂缠布、露指手套、宽腰封与三道布带、三个分身铜钱腰牌、包铁木棒（三道铁箍/铁钉/红布条/流苏）、绑腿/护膝/草鞋头，并强化 `split` 分裂姿态。`luge.ts` 为主要改造点，GLB 仍为 10 段动作，`visualId` 升为 `luge-glb-v2`。
- 三只 GLB 均重新生成并 meshopt 压缩，`verify-assets.mjs` 19 个资产全过；新增 `roundMcreeBody` 共享身形修正，蜜蜂生成器改为独立 `BeeBody/Head/WingL/WingR` 节点。

### 资产
| 资产 | 大小 | sha256 | 动作数 |
| --- | ---: | --- | ---: |
| `artifacts/collab/bee-hero/model/bee-hero.glb` | 59,876 B | `69da1611f69130031e4c3676a87f71c835b41ab9393f6589eaaf7bc4f6a47d83` | 9 |
| `artifacts/collab/mcree/model/mcree.glb` | 90,512 B | `026154456234517f1ec703ed6516584c5830ea47f4efe7ba9c91e1307aca1815` | 13 |
| `artifacts/collab/luge/model/luge.glb` | 118,580 B | `454dfeec961092981c3f1b96e3257eb7a78ea96e0f1c944d5c7d41586332a73f` | 10 |

### 测试
- `npm test`：**1067 passed / 73 files**；`npm run build`、`npm run typecheck:client` 均通过。
- 浏览器运行时：三只模型全部加载成功，`presentation.play('attack'/'walk')` 均为 true，控制台错误为空。

---

## 2026-12-01 · 新角色：蜜蜂侠 / 麦克雷（《拔典2》第 36 / 13 页）

### 新增
- **蜜蜂侠**（`bee-hero`）：血量 3、攻击 2。振翅突袭可锁定任意房间目标并自动飞抵（2 伤）；目标躲藏/隐身时「找不到目标」，攻击无效但仍消耗行动。受击时与来源判定（player 模式双方亲自出拳，平局再来一把）：赢则完全闪避，尖刺反击 2 伤、麻痹 1 回合（下回合无法行动）、**永久扣除来源 1 点血量上限**（下限 0.5）；输正常受伤。只剩 1 血无法闪避，精神秒杀 / 环境伤害不触发。
- **麦克雷**（`mcree`）：血量 3、攻击 2。左轮 3 格弹巢（2 攻击弹 + 1 治疗弹）初始空：装弹装满；普攻远程 2 伤（可打同房间）、每局 ≤2 次；翻滚换位并同时装弹；治疗子弹回满。被动：敌人进入所在房间时眩晕 1 回合（下回合无法行动）。连续赢下 2 个回合判定后可发动「午时已到」（每局一次）：锁定可见目标，3 个回合末后物理秒杀（无视躲藏/距离/反弹，尊重命数）。
- **通用硬控状态 `stunned`**：状态注册表新增 `skipsAction` 泛化标记，引擎在行动队列推进与行动合法性校验两处统一跳过；统一语义「下回合无法行动」，施加当回合不生效。
- **通用角色钩子 `onPlayerEnterRoom`**：由移动唯一入口 `relocatePlayer` 在进入同房间（含塔内外切换）后分发，供靠近类被动使用；钩子不得再次移动玩家。
- **客户端表现**：3D 调色板 / 程序化道具（蜂刺、左轮）、状态读取器（眩晕 / 午时锁定 / 瞄准 / 弹巢 / 本局普攻 / 连胜）、行动演出（装弹 / 翻滚 / 治疗弹 / 午时已到）与卡池文案。
- **AI**：宗师策略注册表补齐两角色；麦克雷新增全难度 `aiPriorityAction`（空仓先装弹，避免 AI 卡壳）。
- **测试**：新增 `tests/character-bee-hero.test.ts`（12 例）、`tests/character-mcree.test.ts`（10 例）；机制测试场新增 TC-C118~C122（共 157 例）。

### 3D 资产（GLB）
- 新增 `artifacts/collab/bee-hero/model/bee-hero.glb`（9 段动作，61,988 B）与 `artifacts/collab/mcree/model/mcree.glb`（13 段动作，59,980 B），均经 `@gltf-transform/cli optimize --compress meshopt` 压缩，保留 `EXT_meshopt_compression` / `KHR_mesh_quantization`。
- 复用 `client/src/battle3d/rig.ts` 的 `Humanoid` 关节契约烘焙 AnimationClip：蜜蜂侠 `idle/walk/attack/cast/flinch/dead/revive/victory/crouch`；麦克雷另含 `reload/roll/heal/highNoon/crouch`。新增 `attackSting`、`attackShoot`、`reload`、`roll`、`healBullet`、`highNoon` 程序化姿态，并给关节稳定命名（Root/Hips/Torso/Head/ArmL/ArmR/LegL/LegR/HandR/HeadTop/Back）。
- 运行时接入 `client/src/battle3d/characters/collab-assets.ts`：`bee-hero-glb-v1`（height 1.62）、`mcree-glb-v1`（height 1.70）、`luge-glb-v1`（height 1.131）；`attackSwing/cheer/reviveRise` 映射到 GLB clip。`collaboration-presentations.ts` 的麦克雷 `reload` / `highNoon` 改播同名 clip。
- 资产包附 `asset-spec.json`、`HANDOFF.md`、Vite 预览页；`verify-assets.mjs` 纳入两资产，`collab-glb.test.ts` 增加 meshopt + 体积上限断言。
- **修复**：legacy `Humanoid` 头部相对躯干高度由 1.04 改为 0.64（`headHeight` 1.28 → 1.46），消除默认人形头部悬空；所有 GLB 与新角色共享该骨骼契约。

### 文档
- README 角色表（19 名）、`docs/GAME_RULES.md` 角色条目与假设 **A-33~A-40**、本 CHANGELOG 同步。

### 测试
- **1017 用例 / 71 文件全过**（含 E2E 14 例、机制测试场 157 例、GLB 资产验收 18 项）；生产构建通过。

---


## 2026-11-30 · 小撸哥规则落地（Issue #2）

### 新增
- **小撸哥**（`luge`，原稿第 36 页 · 速查表 R29）：血量 4、攻击 2 的一窝分身角色。
  - **分裂**：受到普通攻击（单次 ≤4 伤）且命中后分身仍存活 → **只有被打中的那个分身一分为二**（它的当前血量与上限各对半，其余分身不动，总量守恒）；也可消耗行动「主动分裂」，把还能分裂的分身各分一次（1 → 2 → 4）。**每个分身两代封顶（0→1→2）、场上最多 4 个**；>4 伤压不住，不分裂。
  - **承伤**：单体攻击只落一个分身、伤害不溢出——一次单体攻击最多碎 1 个分身；范围伤害依次承担，可一次带走多个；精神/秒杀按整团结算。
  - **一起攻击**：本体 2 伤 + 每个分裂体 1 伤，基础攻击总伤 = 2 + 分裂体数；新增「分身集火」把总伤害平均分配给多名同房间目标。
  - **衰减**：分裂体每次攻击后血量上限 -1（最低 1），本体不衰减。
  - **复活判定**：最后一个分身倒下时与对手三局判定（`kind: 'luge'`，双方亲自出拳），赢满 2 局扣对方 2 血并以 1 血次级小撸哥复活（最后一级，不能再分裂）；全局 3 次、对同一人 2 次，失败或次数用尽即淘汰。
  - 不能主动「回复」；宗师档 AI 会先补刀、再挑合适时机分裂、多目标时集火分摊。
- **通用扩展点** `CharDef.onDamaged`：伤害扣血后、附加效果与淘汰判定前的钩子（小撸哥的多分身记账用它，后续按部位承伤的角色可直接复用）。
- 3D 专属模型 `luge-v1`（矮壮短打 + 包铁木棒）、状态读取器（分身数量/各自血量 + 复活判定剩余次数）、卡池占位卡面（卡图待补）。
- 3D 资产 `artifacts/collab/luge/model/luge.glb`（10 段动作，82,604 B，meshopt 压缩）：复用 `createLugeRig` 短身骨架，新增 `split` 分裂姿态；运行时接入 `luge-glb-v1`，`splitBody/swarmStrike` 行动对应 `split/attack`。

### 变更
- `SkillJudgeKind` 增加 `'luge'`（技能内判定的类别，仅影响回放/日志标签与读取器）。
- 花名册补齐老虎机侠与小撸哥两行；AI 专家注册表同步注册 `luge` 打法（测试断言注册表覆盖全部在册角色）。

### 文档
- `docs/GAME_RULES.md` 新增小撸哥条目与 **A-33 / A-34**（分裂口径、分身上限、伤害分配方式、判定对手来源与通用找人接口），待确认项第 8 条记录待作者确认的三处歧义。

### 测试
- 新增 `tests/character-luge.test.ts`（25 例：受击只分被打中的那个、主动分裂整窝、两代封顶与 4 个上限、复活形态为最后一级且不能再分裂、单体不溢出、AOE 碎多体、总伤 = 场上分身数、分裂体衰减、集火分摊与跨房间拒绝、真人自选判定对手、三局判定的成功/失败/次数上限/同人上限、player 模式完整判定流程、禁止回复、公开快照）。
- 新增 `tests/duel-target.test.ts`（8 例：候选人过滤、自动兜底顺序、真人/AI/serverRoll 三条发起路径、平局重判、无候选回调）。
- `tests/ui/player-status.test.ts` 增加分身/复活判定读取器用例；`tests/ui/character-assets.test.ts` 纳入 `luge-v1` 资产契约。

### 校准
- 2026-12-01 按作者口径定稿数值：初始 4/4、攻击 2；第一次分裂 2 个（各 2 血、攻击 1）；第二次 4 个（各 1 血、攻击 1）。
- 2026-12-01 二次校准分裂口径：**受击分裂只分被打中的那个分身**（`4/4` 挨 1 伤 → `1.5/2 ×2`；再打中其中一个 → `1.5/2 + 0.25/1 ×2` 共 3 个；把另一个 1.5 也打分裂才到 4 个 `0.25/1`），与「单体攻击只打一个分身」一致；**主动分裂**才把还能分裂的分身各分一次（1 → 2 → 4）。每个分身两代封顶（0→1→2）、场上最多 4 个。
- 2026-12-01 三次校准：**复活后的次级小撸哥是 1 血最后一级（gen=2），不能再分裂**；分裂只发生在 0→1→2 代内。

### 新增（通用扩展点）
- **找人判定接口** `shared/src/duel.ts`（`requestDuel` / `duelCandidates` / `autoDuelTarget`）：判定前先找对手，支持候选池、首选对手、同一对手次数上限；真人 + `player` 模式进入「选对手」阶段（快照 `duel`、`game:duelTarget`、`submitDuelTarget`），AI / 超时 / `serverRoll` 自动兜底。小撸哥复活与马保国「不讲武德」已接入，后续需要「找人开判」的角色直接复用。

---

## 2026-11-29 · 高塔承伤语义定案 + 辱骂聚合 / 狂猎上马 / 灯塔演出（Issue #128/#134/#129）

### 变更（行为定案）
- **飞天水螅·玄武岩高塔承伤语义**（Issue #128，2026-11-29 定案）：高塔是房间内的实体结构，**始终承受所在房间的房间级伤害**——大伊万/伍六七三刀/老虎机炸弹等**无论塔内是否有人**都会击中高塔（**塔内无人也会被炸塌**）；塔壁**只豁免塔内玩家**，塔外玩家不受塔保护、按房间级伤害正常结算（坍塌弹出者不吃同一波伤害）。此前 #133 的「塔内无人不承伤」方案已回退，本版按定案重修并补回归测试。角色 desc、造塔说明与卡牌文案同步。
- **大贱客·辱骂改为跟随目标的聚合状态**（Issue #134，PR #135 已合并）：计数从「每个辱骂者各自记账」改为目标侧公开状态 `insulted`（快照下发 `stacks` 与最近辱骂者 `source`），**不同大贱客辱骂同一目标时叠加**，累计 3 次（不论是谁骂的）精神淘汰、致死后重置；状态读取器改为受害者视角「被辱骂 n/3」，AI 专家层优先补刀读聚合层数，3D「被辱骂 n/3」浮字按目标累计（TC-C117 覆盖跨辱骂者叠加）。

### 修复
- **狂猎反击成功上马 1 → 3 回合**（Issue #129，PR #130 已合并）：受击判定胜利（未骑乘）反击后上马 3 回合，`mountExpiresRound` 同步 +3；TC-C105 增加到期断言，新增「骑乘持续 3 个完整回合（第 3 回合爆发）、第 4 回合开始前自动下马」回归。
- **潮汐钟楼灯塔扫光圆锥装反**（PR #132 已合并）：`rotation.z` 翻转使锥尖（顶点）恰好落在塔顶灯位、锥底向外扩散；新增顶点位置回归测试。

### 文档
- README 角色表、`docs/GAME_RULES.md`（狂猎 / 大贱客 / 飞天水螅条目 + 决策表 A-30~A-32）、本 CHANGELOG 同步以上定案。

### 测试
- **960 用例 / 67 文件全过**：塔内无人用例翻转为定案语义（塔承伤爆炸/扣耐久），保留「敌方在塔内受保护」用例；辱骂聚合回归与读取器测试随 #135 入库；机制测试场 152 例全 PASS。串行完整测试与生产构建通过。

---

## 2026-11-27 · V6.1 大版本：飞天水螅指定房间吹飞（Issue #85）

### 新增
- **飞天水螅「吹」支持指定落点房间**（Issue #85）：发动时需同时选择一名或多名目标与一个其他房间；塔内或同房间的可见敌人会被统一吹到该房间，塔内目标同时离塔。2D 牌桌、3D 战场和原型入口均支持“目标 + 房间”组合选择，AI 也会自动补合法落点。
- **通用目标提示** `sameRoomOrTowerPlayer`：客户端按“同房间（含塔内/塔外）+ 可见”过滤高亮目标，服务端仍做权威校验，避免后续角色在 UI 主流程写名字分支。

### 变更
- 「吹」的落点从“自动回初始房间/首个其他房间”改为玩家显式选择；缺少落点、落点为当前房间或不存在房间、目标不在身边时返回明确错误。
- README、角色规则与机制测试场同步为新口径；TC-C109 / TC-C111 覆盖指定房间与多目标统一落点。

### 测试
- **805 用例 / 50 文件全过**：飞天水螅角色测试合并后为 21 例（新增指定房间、非法落点/目标、AI 合法落点），共享用例 TC-C109 / TC-C111 同步；串行完整测试与客户端/服务端生产构建通过。
---

## 2026-11-27 · 老虎机侠规则落地（Issue #72）

---

## 2026-11-26 · 新角色：飞天水螅（Issue #71）

### 新增
- **角色「飞天水螅」**（`water-snake`，血量 3、攻击 1.5）：消耗一次行动造**玄武岩高塔**（需 2 次行动）——塔内外隔绝、算作新房间（房间级效果不穿透、跨塔不能直接攻击）；与敌人同处塔内时，敌人**行动前须判定**（胜=正常行动、平=本次行动无效、负=攻击自己）；**吸/吹**各消耗一次行动、只移动一格（吸：其他房间→自己房间 / 自己房间→塔内；吹：塔内→自己房间 / 自己房间→其他房间）；**死后化亡魂**：不可被攻击、仍参与猜拳并使用吸/吹。
- **通用扩展**：`CharDef.onBeforeAction`（行动前压制：无效/自伤，仍消耗行动）、`CharDef.validateAction`（角色状态限制行动，如亡魂只能吸/吹）；引擎新增 `isInTower`，`roomMembers`/`isSameRoom` 把塔内视为独立房间，`base-actions.actAttack` 增加跨塔壁拒绝。
- 3D：`palette.ts` 新增水青/浅水配色与 `tentacle` 触手道具；客户端状态读取器新增「高塔/造塔中/塔内/亡魂」，攻击目标列表按塔内外过滤。

### 变更（2026-11-26 用户反馈）
- **高塔可被攻击**：同房间玩家（塔内或塔外）都可消耗一次行动攻击高塔（伤害=自身攻击力）；6 点耐久归零后高塔**坍塌**，塔内玩家被弹出塔外，塔回到未建造状态（可重新造塔）。
- **吸/吹多目标**：一次行动可通过 `ActionRequest.targetIds` 指定多名敌人，每人仍只移动一格；客户端行动坞支持多选目标。
- **塔内压制改为双方亲自出拳**：默认 player 模式进入 `judge` 阶段（平局=本次行动无效且不重掷）；新增引擎「行动前判定」挂起/恢复流程（`pendingPreAction`/`completePreAction`），AI 对局/测试场保留 `serverRoll` 即时结算。

### 测试
- **761 用例 / 48 文件全过**：`tests/character-water-snake.test.ts` 扩到 16 例（造塔/隔绝/压制即时与亲自出拳/吸吹单多目标/攻击高塔坍塌/亡魂）、共享用例 TC-C107~C111、状态读取器高塔用例。

---

## 2026-11-26 · 新角色：狂猎（Issue #71）

### 新增
- **角色「狂猎」**（`wild-hunt`，血量 4、攻击 1）：受到**攻击**时与来源猜拳（**平局立即重掷**直到分出胜负）——赢则本次伤害完全抵消并反击（未骑乘：反击 1 伤并上马 1 回合；已骑乘：反击改为 6 伤、用后下马），输则正常承伤；燃烧/爆炸/精神攻击等非攻击伤害不触发。骑乘期间攻击**无视距离 + 带位移**（攻击后移动到目标房间）、伤害 **×2**；骑乘**最后一回合**攻击变为 **6 伤单体**；可消耗一次行动**主动上马 2 回合**；每次**击杀敌人后攻击 ×1.5**（可叠加）。
- **通用扩展**：`DamageRequest.isAttack`（普攻/燃烧箭/操控攻击标记，受击判定类被动只认这个标记）；`CharDef.onKill` 击杀钩子（击杀后成长类被动复用）；骑乘用状态 `mounted`（引擎统一递减剩余回合，到期 `cleanup` 自动下马）。
- 3D：`palette.ts` 新增暗红/金配色与 `lance` 长枪骑旗道具；客户端新增「骑乘中」状态读取器、骑乘时攻击可选任意房间目标。

### 变更（2026-11-26 用户反馈）
- **受击判定改为双方亲自出拳**：默认 `skillJudgeMode: 'player'` 下进入 `judge` 阶段，双方各出一拳；**平局「再来一把」**（`SkillJudgeOptions.rerollTie`，不推进局数）直到分出胜负；AI 对局/测试场仍可切 `serverRoll` 即时结算。
- **最后一回合 6 伤单体可叠加击杀加成**：改为 `6 × 1.5^击杀数`（1 杀 → 9 伤），与普通/骑乘攻击口径一致。

### 测试
- **731 用例 / 47 文件全过**：新增 `tests/character-wild-hunt.test.ts`（14 例，含 player 模式亲自出拳与平局重来）、共享用例 TC-C105~C106、状态读取器骑乘用例。

---

## 2026-11-26 · 新角色：鬼影（Issue #71）

### 新增
- **角色「鬼影」**（`ghost`，血量 2、攻击 1.5）：**单次受伤上限 0.5**（任何伤害含秒杀，结算前压缩且清除秒杀标记）、无法主动回复；消耗一次行动**无视距离**移动到目标房间并附身（不能锁定躲藏/隐身者）；宿主每回合受 1 点伤害（**平局也结算**，附身与驱赶当回合不结算），伤害**等量回血**；赢下判定后可花一次行动「折磨宿主」（+1 伤）或「操控宿主」攻击其同房间目标；附身期间自身类似躲藏不可被锁定（AOE 仍可命中）；宿主可花一次行动「驱逐鬼影」，宿主/鬼影死亡自动解除。
- **通用状态**：新增 `possessed`（宿主：回合末伤害 + 驱逐行动）与 `possessing`（鬼影：折磨/操控附加行动），两者互解清理；`CharDef.onBeforeDamage` 演示可复用的限伤/减伤扩展点。
- **AI**：`server/src/ai.ts` 候选链自动追加所有**无需目标**的附加行动（扑灭/驱逐/折磨等）；鬼影 `aiStrategy` 未附身优先附身可见目标、附身后折磨宿主。
- 3D：`palette.ts` 新增雾青/幽光配色与 `ghost` 道具（`rig.ts` 程序化灵环）；客户端新增 `possessed`/`possessing` 状态读取器；顺带修正客户端近战目标未过滤隐身的问题。

### 变更（2026-11-26 用户反馈）
- **受伤上限口径**：鬼影的 0.5 上限只拦普通伤害（物理/特殊，含大伊万 999999 与 AOE）；**秒杀类精神攻击无视上限**（`dtype: 'mental'` + `instakill`：大屁孩暴走、大贱客辱骂、不讲武德等直接淘汰）。

### 测试
- **714 用例 / 46 文件全过**：新增 `tests/character-ghost.test.ts`（10 例）、共享用例 TC-C102~C104、状态读取器鬼影用例。

---

## 2026-11-26 · 新角色：佝偻弓箭手（Issue #71）

### 新增
- **角色「佝偻弓箭手」**（`hunchback-archer`，血量 3、远程攻击 1）：普攻命中造成 1 伤并**点燃**——燃烧每回合 0.5 伤害（**含平局回合**、无限持续），直到目标消耗一次行动扑灭；点燃与扑灭当回合不结算。**骷髅身躯**：非精神/非燃烧伤害致死不会死亡，原地倒地 1 回合（仍参与猜拳、平局计入；不可行动），下一回合开始以半血（1.5）复原；**燃烧致死彻底死亡**（燃烧期间其他伤害致死仍可复原）。同房间的燃烧敌人可消耗一次行动**引燃骷髅**；同房间的任何敌人可消耗 2 次行动**取出燃烧箭**、再 1 次行动以燃烧箭近战（1 伤 + 点燃），取箭期间被弓箭手普攻命中会中断。
- **通用状态系统**：`shared/src/statuses.ts` 状态注册表 + 引擎生命周期（`PlayerState.effects` 权威状态、`addStatus/removeStatus/tickStatuses`、死亡清理、快照只投影公开字段）；客户端 `status-readers.ts` 新增「燃烧」读取器，复用既有 2D/3D 状态 UI。
- **附加行动框架**：状态与在场角色可通过 `extraActions` 为**当前行动者**提供行动（服务端权威、随快照下发，客户端只渲染）；引擎统一校验/执行与日志标签，避免 UI 写死角色名。
- **角色扩展点**：`CharDef` 新增 `traits / attackEffects / onLethalDamage / onRoundStart / skipsAction / onAttackLanded / extraActionsForOthers`，后续角色可复用，引擎不写角色名分支。
- 3D：`palette.ts` 新增骨灰绿/骨白配色与 `bow` 道具（`rig.ts` 程序化骨弓）；未做专属 rig，按既有「新增角色不需要等 3D」规则回退 legacy Humanoid。

### 变更（2026-11-26 用户反馈调整）
- **倒地时长**：由「倒地当回合剩余时间」改为**完整缺席 1 回合**——倒地当回合之后的那个回合整回合不能行动（仍参与猜拳、平局计入），**再下一回合开始**以生命上限一半复原。
- **远程攻击可打同房间目标**（`CharDef.rangedSameRoom`）：佝偻弓箭手可在同房间近距离放箭（仍造成 1 伤 + 点燃）。
- **燃烧箭一次失效**：取出的箭只够攻击一次，用过即失效（需重新取箭）。
- **无法主动回血**：骷髅不能使用基础行动「回复」（新增 `CharDef.blockBaseActions`，引擎拒绝 + 客户端隐藏该行动），只能靠倒地复原机制回血。

### 测试
- **697 用例 / 45 文件全过**：新增 `tests/character-hunchback.test.ts`（15 例）、共享用例 TC-C098~C101（机制测试场同源）、状态读取器 +2 例（燃烧展示、淘汰清理与未知状态安全降级）。

---

## 2026-11-25 · 五连鞭平局重判与战斗日志关闭入口（Issue #64 / #70）

### 修复
- **马保国「闪电五连鞭」平局不计局数**（Issue #64）：玩家亲自出拳与 `serverRoll` 兼容模式均改为累计 **5 次分出胜负**后结算；平局留在当前局号重判，第 5 局平局也不会提前结束。胜负记录、日志文案、角色说明与规则文档同步更新；混元形意太极、不讲武德行为不变。
- **战斗日志可随时关闭**（Issue #70）：日志面板新增右上角「×」关闭按钮，顶栏开关补充 `aria-expanded` / `aria-controls`，面板同步 `aria-hidden`；手机横屏矮视口下抽屉即使覆盖顶栏，也能从面板内部直接关闭。合并最新主线后同时修正 3D 悬浮层覆盖 `log-closed` 的问题，关闭状态在 2D/3D 均不再占位或遮挡。

### 验证
- 真实 Chromium 双客户端验证：房主创建房间 → 客人从实时列表加入 → 双方座位同步 → 双向聊天 → 房主开局 → 双方进入同一房间战场，全程无页面 JS 错误。
- 日志 E2E 覆盖桌面 2D、3D、手机竖屏与 844×390 横屏，验证顶栏开关、面板关闭按钮及关闭后不占布局。
- 合并 `origin/main`（`dd201f1`）后全量 `npm test` 实跑 **653 用例 / 41 文件全绿**；本次新增五连鞭回归 2 项、浏览器 E2E 2 项。
- `npm run build` 双端通过（server tsc + client vite）。

---

## 2026-11-24 · 老大爷：血量 1.5、领域展开即完全体

### 变更
- **血量 3 → 1.5**（作者 2026-11-24 确认）：`hp` / `maxHp` 均为 1.5，回血上限同步。
- **领域展开即完全体**：移除「领域强化」动作与 `boosted` 状态；未展开领域时近战 3 / 远程 2，**展开领域后自动**近战 5 / 远程 3（平局回合仍可行动、平局结果不变）。
- 远程攻击继续**默认免瞄准**（无瞄准动作）。
- **AI 策略**：新增 `laodaye` 策略——无领域先开领域，有领域后用完全体伤害攻击（同房间近战、异房间远程）。
- 状态栏「领域」说明更新：去掉旧文案「判定平局算其胜」，改为「平局回合可行动」+ 领域伤害说明。

### 测试
- `TC-C024` 重写：血量 1.5、基础近战 3、领域后近战 5/远程 3（不再需要强化动作）。
- 新增 AI 策略用例（无领域开领域 → 有领域后近战/远程攻击）。
- UI 状态与「自身技能不需要目标」用例同步移除「领域强化」。
- 全量 `npm test`：41 文件 / 650 用例全部通过；`npm run build` 通过。

### 文档
`GAME_RULES`（老大爷段、A-19）、卡面、`docs/characters/laodaye.md`、`README` 同步。
## 2026-11-24 · 今日勇者：基础攻击 1、变身即满血、运势反馈文案

### 变更
- **基础攻击 2 → 1**（作者 2026-11-24 确认；原稿 OCR 的「攻 2」作废），初始面板为 3 血 1 攻。
- **变身即满血**：抽取运势后当前血量与上限**同时**变为掷出值（如掷 2/3 → 1/1），回血也按新上限。
- **运势反馈**：抽取后给出玩家可见文案，例如「中头奖了，今日勇者势不可挡！」（9）、「鸿运当头，气势如虹！」（8）、「小有斩获，渐入佳境。」（6）、「时运不济，聊胜于无…」（2/3）、「运势极凶，当场暴毙！」（0/1），日志带 `roll` / `feedback` 结构化字段。

### 测试
- `TC-C060` 改为初始 3 血 1 攻（普攻 1 伤）；新增 `TC-C067`（转身即满血 + 2/3 与 8 的反馈）；`TC-C062/C063/C064` 增加「中头奖 / 运势极凶 / 小有斩获」反馈断言。
- 全量 `npm test`：41 文件 / 650 用例通过；`npm run build` 通过。

### 文档
`GAME_RULES`（今日勇者段、A-16）、卡面、`docs/characters/hero-today.md`、`README` 同步。
## 2026-11-24 · 伍六七改为「指定房间 → 下一回合末三刀」延迟攻击

### 变更
- **攻击改为指定房间**：行动阶段选择攻击时，立即前往任意指定房间（可原地，移动真实发生），并在**下一回合的回合末**于该房间砍出**三刀**（每刀 1 伤）。
- **刀落瞬间动态判定**：目标为回合末那一刻房间内的存活玩家（蓄力期间走进来的会挨、走出去的不挨）；AOE 命中躲藏/隐身；**不打自己**。
- **结算顺序**：回合末延迟事件按「伍六七三刀 → 通用延迟伤害 → 大伊万爆炸」执行，三刀先于大伊万；**平局回合同样落刀**。
- **蓄力回合不能行动**：刀落那一回合，伍六七即使赢下初次判定也被移出行动队列（日志提示「蓄力中不能进行其他行动」）。
- **同批复活排除**：五条悟被某一刀打死并消耗命数复活后，同一批剩余刀跳过该玩家。
- 大贱客的「回合末瞬时爆发全部吸收」同样覆盖三刀（含其阵亡后的遗体吸收）。
- 面板/卡面/AI：攻击入口改为房间选择（`attackRoomHint`）；AI 选择「其他存活玩家最多」的房间蓄力；行动坞显示待落三刀的房间与回合。

### 测试
- 重写/新增 `TC-C040~C047`（延迟落刀、动态目标、蓄力禁行动、命中躲藏、不打自己、五条悟复活排除、平局落刀、先于大伊万）。
- 更新 `battle-events`（三刀分组事件）、`skill-judge`（三刀逐段挂起太极）、`ai-difficulty`（AI 指定房间蓄力）、`TC-C071`/`TC-X001`/`TC-X004`/`TC-X012`（大贱客与太极交互）。
- 全量 `npm test`：**41 文件 / 649 用例全部通过**；`npm run build` 通过。

### 文档
- `GAME_RULES` 伍六七段与 A-05；`ARCHITECTURE`（回合末延迟事件顺序）；`docs/characters/wuliuqi.md`；卡面/README/CHANGELOG 同步。
## 2026-11-24 · 大屁孩触发前移（回合最前 / 指定目标 / 多人排序）+ 判定中断与反杀修复

### 变更
- **大屁孩的暴走/自爆改为「回合前触发」**：判定结算时只标记待结算，在**判定结束之后、行动阶段之前**统一结算（新 `trigger` 阶段），先于任何玩家行动；自爆仍自动结算（自身淘汰）。
- **暴走目标由本人指定**：任意一名其他存活玩家（任意房间、无视躲藏/隐身），不再随机。
- **多名大屁孩同时暴走**：先做二次判定（资格者亲自出拳，规则同行动排序：输者先）决定**暴走权顺序**（`orderPurpose: 'berserk'`），再按顺序逐个指定目标；中途被秒杀者失去暴走权。
- 快照新增 `trigger`（当前等待谁指定目标）与 `orderPurpose`；行动坞新增暴走目标选择面板；AI 自动选目标（`aiBerserkTarget`：血量最低）。

### 修复（P1）
- **平局暴走击杀马保国后卡死**：不讲武德已排队，但 `endRoundAfterJudge` 因 `checkWin` 因待判定而返回，判定从未启动，对局停在 rps1。现在判定结算途中排入的判定会**立刻接管**（`judgeResumeHook`），判定全部结束后再继续收尾。
- **暴走被太极挂起时行动阶段先开始**：马保国可以先回血、再用旧伤害值结算。现在触发/判定先于行动；新增 `DamageRequest.instakill`，精神攻击在**结算时**按目标当前血量计算，挂起期间回血无法抵消。
- **太极反弹精神攻击不反杀**：反弹只改受击目标、沿用马保国血量，且 `source` 仍是被攻击者。现在反弹的精神攻击按大屁孩当前血量**秒杀（反杀）**，伤害事件来源改为反弹者（马保国）。

### 测试
- 更新 `TC-C080/C084/C088/C089/C093`（触发阶段 + 指定目标），新增 `TC-C094`（自爆最前）、`TC-C095`（多人暴走二次判定）、`TC-C096`（任意房间目标）、`TC-C097`（目标校验）。
- 新增 `tests/dapihuai-trigger.test.ts`（触发阶段/快照/AI 选目标）；`tests/skill-judge.test.ts` 补三条 P1 回归（卡死、先行动、反杀）。
- 全量 `npm test`：**41 文件 / 645 用例全部通过**；真实房间对局验证：两名大屁孩同时暴走 → 二次判定排序 → 依次指定目标 → 反杀。

### 文档
- `GAME_RULES`：大屁孩段（时机/指定目标/多人排序）、A-07、4.2 表；`ARCHITECTURE`：阶段机（trigger）、判定中断与恢复、`instakill`；`cards.ts`、`README`、`KNOWN_ISSUES` 同步。
## 2026-11-24 · 精神攻击收敛为独立词条（无视躲藏 / 无视命数）

### 变更
- 新增 `shared/src/mental.ts`：`mentalKill()` 是精神攻击的**唯一入口**，固定词条 `dtype: 'mental'` + `bypassHide` + `ignoreLives`，伤害 = 目标当前血量（秒杀），可选 `noReflect` 与叙事日志。
- 三处精神攻击统一改造：
  - **大贱客·辱骂**第 3 次：原先直接 `eliminate()`（绕过伤害管线，五条悟的命数能挡、也没有伤害/战绩），改为 `mentalKill()`；
  - **马保国·不讲武德**：改为 `mentalKill({ noReflect: true })`（保持不可被太极反弹）；
  - **大屁孩·暴走**：改为 `mentalKill()`。
- 统一后的词条：**无视躲藏/隐身**、**无视命数**（五条悟式复活不触发）、**不被大贱客转移**、**可被马保国太极判定反弹并反杀**（`noReflect` 的不讲武德除外）；已被反弹过的伤害带 `reflected` 标记，不会再次被反弹。

### 测试
- 新增 `TC-C090`（辱骂无视命数）、`TC-C091`（辱骂无视躲藏+隐身）、`TC-C092`（不讲武德无视命数）、`TC-C093`（暴走无视躲藏+隐身）。
- 全量 `npm test`：**40 文件 / 634 用例全部通过**（含真实 Chromium E2E；机制测试场 121 条共享用例全 PASS）。
- 真实房间对局（真服务 + 真 socket）：大贱客 vs 五条悟 连续三回合辱骂 → 第三次 `alive=false`、`livesLeft=2`、无复活日志，击杀日志为「被精神攻击击杀（无视躲藏/命数）」。

### 文档
- `docs/GAME_RULES.md` 新增 §4.2「精神攻击（独立词条）」；大贱客 / 马保国 / 大屁孩段落引用之；`KNOWN_ISSUES`、`ARCHITECTURE`、三个角色的卡面文案同步。
## 2026-11-24 · 大屁孩：血量 20/攻击 0、暴走改为秒杀、阵亡不再触发、连判进度可见

### 变更
- **数值**：`hp: 20`、`attack: 0`（近战攻击打不出伤害，暴走/自爆是唯一输出）。
- **暴走改为秒杀**：随机一名其他存活玩家受到**精神攻击·秒杀**——伤害取目标当前血量（等效即死，与「不讲武德」同款），仍走普通扣血管线：**无视命数**（五条悟的 2 条命不触发「消耗一条命复活」，直接淘汰）、马保国太极仍可判定反弹并反杀、大贱客不吸收精神伤害。原 `RuleConfig.berserkDamage` 配置随之移除。
- **连判进度公开**：快照为每名玩家新增 `judgeStreak`（最近至多 3 条**已结算**判定结果），行动坞标题下方新增「🌀 连判」进度条（三个结果格 + 下一步提示：再出一个「X」会暴走/自爆）。完整判定历史仍不下发，未结算出拳不会泄露。

### 修复
- **阵亡的大屁孩仍会触发暴走**：同一子轮里先被另一名大屁孩暴走秒杀后，引擎仍会给它追加判定历史并分发 `onJudgeAppend` 钩子，导致「尸体」再暴走一次（可真伤到人、并计入击杀）。现在 `appendJudgeHistory` 只对存活玩家分发钩子。

### 测试
- `TC-C080` 改为校验暴走秒杀（随机对手阵亡）+ 血量 20/攻击 0；`TC-C084` 改为校验秒杀目标可复现。
- 新增 `TC-C088`（阵亡后不再暴走）、`TC-C089`（秒杀无视命数）与 `tests/judge-streak.test.ts`（快照 `judgeStreak` 只含已结算结果、最多 3 条、触发后清空）。

### 文档
- `docs/GAME_RULES.md` 大屁孩段落与 A-07 假设更新；`client/src/cards.ts` 卡面文案、`README.md` 角色表同步。

### 验证
- 全量 `npm test`：**40 文件 / 630 用例全部通过**（含真实 Chromium E2E；机制测试场里 117 条共享用例全 PASS）。
- 真实浏览器（系统 Edge）：经典入口选大屁孩 + 1 AI 开局，席位显示 `♥ 20/20`，行动坞标题下方出现「🌀 连判 平 · · 还需 2 次判定」。
- 真实房间对局（真服务 + 真 socket）：大屁孩 vs 五条悟，凑出 赢→输→平 三不同触发暴走，五条悟 `alive=false`、`livesLeft=2`、无「消耗一条命」复活日志，连判进度清空。
## 2026-11-24 · 修复：远程攻击可打同房间目标（Issue #65）

### 修复
- **远程攻击缺少房间校验**：`shared/src/base-actions.ts` 的 `actAttack` 只校验角色是否具备 `rangedCapable`，不校验目标房间，于是客户端直接提交 `{ type: 'attack', targetId, ranged: true }` 就能对**同房间**目标造成远程伤害：
  - 吹箫哥（`attackType: 'ranged'`）可绕过「无法近战」，隔空打同房间的人；
  - 五条悟可把 1 伤的近战换成 2 伤的远程（领域内免瞄准时连瞄准都省了），等于白嫖伤害；
  - 老大爷同理可把近战 3 伤换成远程 2 伤（数值上吃亏，但仍是规则外的路径）。
- 现在 `ranged && sameRoom` 直接拒绝（`远程攻击只能针对异房间目标（同房间请用近战）`），**不消耗行动**、不掉血。界面本来就不会发这种请求（`Game.tsx` 的 `validTargets` 只把异房间目标标为远程），因此不影响正常对局与 AI。

### 测试
- `TC-C011c`（吹箫哥）：同房间 `ranged:true` 被拒绝、目标满血、行动未消耗。
- `TC-C020b`（五条悟）：领域生效时同房间 `ranged:true` 被拒绝；改走近战仍为 1 伤。

### 文档
- `docs/GAME_RULES.md`「攻击」一行补充房间约束与本次修复说明。

---

## 2026-11-24 · 五条悟机制修正（Issue #23）

### 变更
- **近战伤害改为 1**（原 3）：`meleeDamage: 1`、`attack: 1`，远程仍 2 伤、需瞄准；领域展开后远程免瞄准，**领域内近战也仍是 1 伤**（作者确认「始终为 1」）。
- **领域「平局」口径扩大**（作者确认）：除了全员同拳，**三拳齐全（三人循环）也算平局**。
- **领域不把平局改判为胜**（作者确认）：持有者只是获得「该平局回合的行动资格」。`shared/src/judge.ts` 的 `resolveSubRound` 新增 `tieAct` 结果（`winners: [持有者]`、`losers: []`），引擎据此只让持有者行动，**回合仍是平局**：`roundResolved` 保持 `false`（大伊万照样顺延）、判定历史与战绩照记**平**（大屁孩只按自己的输赢/平局累计）。二次判定（行动排序）依旧不传领域：排序子轮的同拳/循环仍是同组重掷。
- **领域被覆盖后可再次展开夺回**：`openDomain` 的覆盖语义不变，补了测试与文档；仅「自己正持有」时重复展开被拒绝（不消耗行动）。
- **「无量」就是领域展开**：不新增独立技能；卡面技能名改为「无量空处 / 领域展开」。
- **重命名以消除误导**：`CharDef.domainTieWin` → `domainActsOnTie`（领域只给平局行动权）、`Game.tieWinHolder()` → `drawActorHolder()`、`TieWinFn` → `DrawActorFn`；判定结果 `'tieWin'` → `'tieAct'`（`'tieWin'` 仅保留给旧回放数据）。
- **清理「领域对冲」残留文案**（角色 `desc`、`judge.ts` 头注释、卡面、老大爷角色文档）：领域是全场唯一 + 后展开覆盖，并非多人效果互相抵消。

### 修复
- **只剩 1 人 + 待引爆大伊万会导致对局永远打不完**（既有隐患，被「领域平局不判胜」暴露）：`checkWin()` 原先只要场上挂着已到期的大伊万就不判终局，而平局回合又永远不会引爆它，于是「只剩 1 人 + 连续平局」无限翻页。现在只在本回合**已分出胜负**（`roundResolved`）时才为炸弹让路；平局回合的炸弹仍顺延，但最后一名幸存者可以正常终局（待爆事件随游戏结束取消）。新增 `tests/win-condition.test.ts` 回归。

### 文档
- `docs/GAME_RULES.md`：§2 平局口径的领域例外改为「可行动但不改判」、§4 五条悟数值与 2026-11-24 修订说明、4.1 领域规则（平局回合行动 `tieAct`、不改判后果、被覆盖后再展开）、A-10 补注。
- `docs/KNOWN_ISSUES.md` 规则确认区补 5 条；`README.md` 角色表、`client/src/cards.ts` 卡面文案、`docs/characters/laodaye.md` 同步。

### 测试
- `tests/domain.test.ts`：持有者获平局行动资格且判定仍为平局（历史/战绩记平）、领域平局回合不引爆大伊万、三人循环同规则、被覆盖后反复展开夺回。
- `shared/src/testcases/character-cases.ts`：`TC-C020` 改为近战 1 伤（含领域内）、`TC-C022`/`TC-C022b` 改为平局行动（含三人循环）、新增 `TC-C023c`（反复展开夺回）。
- `tests/win-condition.test.ts`（新增）：待爆炸弹不再阻止「只剩 1 人」终局。
- `tests/integration/ai-difficulty.test.ts`：新增「同房间只剩躲藏对手时会找出来」。
- `tests/integration/gojo-domain-match.test.ts`（新增，**真实房间对局**）：真服务进程 + 真 Socket.IO 客户端打 5 个回合——R1 无领域同拳平局无人行动、R2 开领域、R3 投大伊万、**R4 领域平局回合五条悟可行动且炸弹不引爆**、R5 分出胜负后炸弹引爆。
- 真实浏览器验证：用系统 Edge 作为 Chromium 跑通 `tests/ui/e2e.test.ts` 6 条（含「机制测试场：全部用例 PASS」）。
- 全量 `npm test`：**39 文件 / 623 用例全部通过**（`$env:CHROMIUM_PATH='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'; npm test`；不设该变量时 e2e 6 条跳过，其余照常）。

### 待办（本轮不做）
- 「血量 ≥ 20 时叠伤 ×2（仅下一发）」与「完全体领域内远程必中」暂不实现（作者 2026-11-24 决定）；前者在现有血量体系（上限 3）下触发条件本身悬空。

---

D
## 2026-11-24 · 真人对 AI 默认慢速演出 + AI 找出来策略（Issue #61）

### 变更
- **人机混合局强制慢速演出**：新增 `client/src/battle/pace-policy.ts` 的 `resolvePresentationPace(seats, search)`——真人/本机玩家 + AI 混合局默认 `slow` 档（此前仅默认档为 slow，无按座位的策略）；纯 AI / 纯真人局跟随 URL 或默认档。显式合法 `?pace=` 仍是最优先的调试覆盖（`Object.hasOwn` 防原型键）。`Game.tsx` 按 `lobby.seats` 计算并经 `useBattlePresentation` 第 6 参传入。
- **档位可观测**：`QueueState` 新增 `pace` 字段，构造 / `setPace` / 状态广播同步；`.battlefield` 输出 `data-pace`（常驻，不依赖演出队列是否忙碌）。

### 修复
- **AI 不会「找出来」**：此前三档 AI 把躲藏目标过滤掉后只能移动/躲藏/跳过，同房间只剩躲藏者时白白空过。现在 `server/src/ai.ts` 新增 `seekTargets` / `shouldSeekHidden`：普通/硬核首选 `seek`（按残血/威胁排序），候选链兜底含 `seek`，休闲档随机首选被拒时仍能落地。
- **不浪费找出来**：`allowSeek=false`、目标隐身（seek 无法解除）、异房间、已淘汰不产生 `seek`；无视躲藏（拔棍）、AOE/辱骂接管、纯远程、零攻击角色豁免。
- **角色特化修正**：`firstInRoom` 去掉难度门槛（硬核伍六七/大剑客可直接 AOE/接管打躲藏者）；五条悟普通难度先过滤可见成员，不再盲打躲藏目标。

### 新增
- `tests/pace.test.ts` +6（座位策略、调试覆盖、原型键安全、队列 `pace` 状态、`setPace` 同步）。
- `tests/integration/ai-difficulty.test.ts` +10（三档 seek 首选/候选链/引擎真实落地/规则关闭/隐身/异房间/淘汰/角色豁免/伍六七 AOE/五条悟）。
- e2e：单人（本机 + 2AI）开局断言 `.battlefield[data-pace=slow]`。
- `npm test` **37 文件 / 615 用例全过**；AGENTS.md「演出节奏与 AI 策略扩展点」、README（Pace / AI 难度章节）、TASKS.md 同步。

---

## 2026-11-23 · 战斗演出节奏可调（Pace 档位）

### 修复
- **AI 演出过快、看不清**：根因不在单个时长数字，而是拥堵判定把「AI 一整轮行动」误判成积压——服务端 `kickAI()` 同步批量驱动，客户端一次收到十几到几十条事件，按「估算时长 > 9s」判积压时 6~10 人局天然超标，于是**每批 AI 动作都被压成 fast 档 260ms/条**（实测 18 条演出只给 5.2s）。
- **演出预算短于动画长度**：基线「一次攻击」= 340 + 200 + 640 = 1180ms，而 3D 受击动画 1250ms、出手特效 1400ms，动画未播完就被下一条覆盖，观感被「剪断」。

### 变更
- **新增演出节奏档位 `PACE_PROFILES`**（`client/src/battle/queue.ts`）：`current` 1.0×（基线）/ `relaxed` 1.45× / `cinematic` 1.85× / `slow` 2.3×（**默认**）；每种事件的基础时长、`fast` 压缩时长、簇间呼吸、多段/致命伤害停留、拥堵阈值全部集中在这张表里。
- **拥堵判定改以「待播条数」为主判据**：`fastPendingEvents 60` / `turboPendingEvents 160`，估算时长阈值同步放宽到 30~88s。正常 AI 回合按原速播，只有重连补发/整局回放这类真正的洪水才压缩。
- **一次攻击时长**：1.18s → **2.71s**（默认档 `slow`，完整覆盖受击/出手动画并留足阅读时间）；同一段 18 条 AI 行动整段 8.8s → 20.2s。
- **运行时切换**：URL `?pace=current|relaxed|cinematic|slow`（未知值安全回退）；`DEFAULT_PACE` 一行改默认；`queue.setPace()` 支持局内即时切换。

### 新增
- `tests/pace.test.ts`（8 条）：档位单调性、默认档取值、`?pace=` 回退、`eventMs` 缩放、**典型 AI 批次（18 条）不压缩**、**洪水（≥160 条）仍压缩**、分簇与档位无关。
- 节奏对照材料：四档各一条录像 + 四档并排对比 + 交互对比页（见 `pace/`）。
---

## 2026-11-23 · 入口身份修复 + 10 人上限 + 全局播报 V2

### 修复
- **V5.0 入口无法取名定身份**：默认电影感入口此前没有任何昵称输入框，桥接协议也没有 `name` 字段，游客建/入房间时昵称写死为 `棋手`，导致进游戏后「所有人是同一个人」（服务端 `playerId`/`token` 本来独立，问题在显示名）。现在创建/加入都先弹**房间设置**面板：昵称必填并记忆、未填则生成带随机后缀的默认名（如 `棋手4821`）；本机玩家数生成 `名字1/名字2/…` 独立身份；加入房间只填自己昵称、只持有自己那一个座位。经典入口能力（单设备多人 / AI 数量 / 天气）在新入口全部恢复。
- 新增纯函数模块 `client/src/entrance-identity.ts`（`defaultName` / `resolveName` / `buildLocalNames`）与 6 条回归测试，集中昵称与本地身份构造逻辑。

### 变更
- **房间人数上限改为 10 人**（原 20）：新增共享常量 `shared/src/room-limits.ts`（`MAX_ROOM_SEATS` / `remainingSeats`）。`room:create`（本机人数超限在创建 Room 前拒绝，不留僵尸房）、`room:join`（≥10 拒绝）、`room:addAI`（钳制到剩余席位）三条路径统一校验；`Room.canAddSeat()` 供测试与后续复用。新入口与经典入口的本机人数 / AI 数量下拉框联动收紧，显示「共 N/10 人」。
- **全局播报 V2（`ANNOUNCE_VERSION = 2`）**：
  - **信息分级**：移动 / 攻击 / 技能 / 回血 / 躲藏列为重要信息（`high`，横幅必播、拥堵保留）；胜负 / 回合 / 阶段 / 顺序 / 未命中列为次要信息（`low`，只进抽屉）；淘汰 / 领域 / 复活 / 致命仍为最高规格重大瞬间。
  - **时长调整**（`ANNOUNCE_TTL`）：`brief 1000→800`、`action 1500→1900`、`combat 1700→2200`、`major 2400→2600`、`spotlight 2200→2100`（ms）。
  - **文案精简**：`ANNOUNCE_MAX_TEXT 64→48`，新增 `simplifyAnnounceText()`；如 `从 R1 移动到 R2→R1→R2`、`受到 1 点伤害（HP 3→2）→-1（3→2）`、`被淘汰，击杀者 A→A 淘汰 B`、`游戏结束：A 获得胜利！→A 获胜`。
  - **类型差异化展示**：新增 `AnnounceKind`（`move/attack/skill/heal/hide/outcome/round/system`），`AnnounceItem` 带 `kind`；横幅与抽屉输出 `kind-*` class 与 `data-announce-kind`，各类有不同的形状/配色/动效（攻击红色尖角、技能紫色斜角、回血绿色胶囊、移动蓝色虚线滑入、躲藏灰色半透明、战果金色双线、回合小灰条）及类型短标签。
  - 规则扩展点的 `AnnounceDraft` 也新增必填 `kind` 字段。

### 验证
- `npm run build`（服务端 tsc + 客户端 vite）通过。
- `npm test`：**577 passed / 579**（Node v22.16.0）。新增：入口身份 6 条、10 人上限（纯逻辑 2 + socket 集成 3）、播报 V2 分类与类型展示用例。
- jsdom 用例在 Node 22.13/22.14 下会因 `undici` 需要 `createZstdDecompress` 报错，升级到 Node ≥ 22.15 后恢复正常。
- 系统 Chrome 跑 e2e：5 条中 3 条通过；另 2 条断言卡面 `.webp` 加载，因精简工作区不含 webp 二进制资源失败，与改动无关。
- README / CHANGELOG 已同步更新三项改动。

---

## 2026-11-23 · V5.0 电影感入口上线为默认游客态（Issue #待填）

### 变更
- **默认游客态切换为电影感入口**：未登录访问根路径现在加载 V5.0 四段入口（开场竞技场 → 主菜单 → 作战室 → 选角 → 战场交接，实时 Three.js 低模角色 + 吹箫哥待机/点击回应），取代原先直接落到「拔典」卡桌首页。原型资产以同源 iframe 承载（`/entrance/prototypes/`），零改原型内部。
- **`?entrance=classic` 回退开关**：入口页右上角提供「经典入口」按钮，或直接在 URL 加 `?entrance=classic` 回到原 Home（角色卡池 / 房间列表）。入口原型探索 `?proto=A|B|C` 不受影响。
- **`?stage=<id>` 透传**：入口 URL 的地图参数转发给 iframe，可在 `v6-floating-ruins` / `demo-crystal-arena` / `map006-weather` 之间切换（天气版含四态天气 + 泥潭两态）。

### 新增
- **真实房间桥接**：选角「确认出战」后，把选中角色 ID 随 `postMessage` 交给宿主，宿主调用真实 `net.createRoom` / `joinRoom` 建/入房间并进入真实对局——选中角色带入战场；加入房间时弹邀请码输入。桥接只认同源消息，失败给出「切到经典入口」逃生口。
- **`client/src/pages/Entrance.tsx` + `client/src/entrance.css`**：宿主组件，负责加载原型、挂桥、建/入房间与回退；不侵入 lobby/game 运行时。
- **`client/public/entrance/`**：原型静态资产（HTML/CSS/Three.js bundle/角色立绘），随客户端构建产出。
- **`scripts/verify-entrance-online.mjs`**：入口上线回归（默认入口、四段流程、选角切换、真实对局链路、stage 透传、经典回退、原型探索、报错 0）。

### 验证
- `npm test`：**560/560 PASS**（33 文件）；E2E 5 处首页入口改用 `?entrance=classic`，保持原有卡桌测试语义。
- `scripts/verify-entrance-online.mjs`：12/12 PASS，页面报错 0；Playwright 真机截图目视复核选角页（3D 双角色 + 技能面板 + 11 角色标签 + 回退开关）无破图。
- `npm run build:client` / `build:server` 均通过；`client/dist/entrance/` 资产路径完整。

---

## 2026-11-23 · 入口视觉原型：可复用地图适配层 + MAP-006 天气适配（纯原型资产）

### 新增
- **`visual-prototype/`（纯视觉原型，不参与客户端构建与线上版本）**：把 V5.0/V6.0 四段入口原型（开场→主菜单→大厅→选角→战场/猜拳）、低模发型增强层、11 名原生 Three.js 角色立绘与造型评审页作为可复用资产归档。席位/准备态/猜拳均为 Demo 示例数据。
- **地图适配层 `stage-adapter.js`**：把台面高度、主/侧台与栈桥几何、八个落点锚点、六组机位、遗物/接触阴影、雾与灯光全部收敛为稳定接口 `BAStage`；原型主体不再出现地图数值，`?stage=<id>` 即可换图。已交付三张地图：`v6-floating-ruins`（默认）、`demo-crystal-arena`（换图验证）、`map006-weather`（天气版）。
- **`map006-weather` 天气适配器**：对齐线上 MAP-006（`client/src/battle3d/ruins-weather.ts`），在复用 V6 几何之上叠加四态天气（云海初霁/穿岛阵风/斜风骤雨/雨后薄雾）、岛底流云、斜雨气流线、雾色雾距联动与泥潭预警/封路两态。通过可选每帧钩子 `update` 下发动态效果——**主体零改动**，证明「同一张地图新增动态系统」也能复用接口。
- **`docs/地图适配指南.md`**：接口契约、可选钩子设计、三张地图清单、天气版与线上契约对照表、迁移注意点；`docs/角色造型标准.md`：三名样板锚点与全角色推广规则。

### 验证（原型回归，非 npm test）
- `scripts/verify-stage-adapter.mjs`：三图四段流程、换图后机位随 floorY 自动调整（选角相机 y 3.57→3.15），页面报错 0。
- `scripts/verify-weather-stage.mjs`（独立工作区）：天气四态切换、泥潭预警/封路两态、天气版四段流程、V6/晶格两图回归均 PASS，页面报错 0。
- 本轮为原型资产新增，未改动运行时代码，`npm test` 用例数不变；上述结论来自 Playwright 真机渲染与截图目视复核。

---

## 2026-11-22 · 全局播报机制代替日志翻找（Issue #39 / TASKS.md T-6.0.1）

### 新增
- **全局播报（`shared/src/announce.ts`）**：把引擎日志统一派生为 `AnnounceItem`（`id / seq / ts / round / icon / text / tone / priority / ttlMs / rule`）。服务端一次计算、随 `room:update` 的 `announces` 字段发给所有座位——**同一房间所有人看到同一句话、同一个时间戳**，这是「所有人可见」的硬保证（不靠各客户端各自解析日志）。
- **16 条内置规则 + 兜底**：`milk / fortune / domain / revive / eliminate / damage(宣告/未命中/扣血/致命) / heal / move / deferred(大伊万) / judge / order / result / trigger / action / phase / error / fallback`。兜底规则保证「引擎写了日志就一定有播报」——以后新增角色技能无需改播报代码。
- **可复用接口** `registerAnnounceRule(rule, { before })`：默认插在规则表最前（优先于内置通用规则），返回撤销函数；`listAnnounceRules()` / `resetAnnounceRules()` 便于测试与热重载。
- **战场横幅升级**：通用 `AnnounceItem` 横幅（图标 + 文本 + 服务端 `HH:MM:SS` + 右侧停留秒数），动画时长按 `ttlMs` 内联覆盖；色调 `tone-*` 与优先级 `prio-*` 各一档，淘汰/致命用 danger 配色。
- **「📣 播报」抽屉**（`client/src/battle/announce-view.tsx`，独立于游戏页的纯展示组件）：按时间倒序、每行「时间 · 图标 · 文本 · 停留时长」，可切「⭐ 重点」过滤掉阶段提示类，空态给出「不用再翻日志」的引导；顶栏按钮带未读徽标。
- **播报独立队列**：`useBattlePresentation` 内与战斗演出队列解耦——seq 去重、首帧（重连补发）只推游标不回放、局号变化清空、积压时 `condenseAnnounceQueue` 保留队首与 `high`（过时的中低价值条目直接丢弃）。
- 纯函数工具：`buildAnnouncements` / `mergeAnnouncements` / `condenseAnnounceQueue` / `isBannerCandidate` / `fmtAnnounceClock` / `fmtAnnounceTtl` / `stripLogIcon` / `clampAnnounceText`。

### 变更
- `room:update` 新增 `announces?: AnnounceItem[]`：与 `newLogs` 同批、所有座位完全一致；断线重连在 `catchUp` 时补发最近 300 条日志对应的播报。旧客户端忽略该字段即可；旧服务端不发送时客户端按「无播报」安全降级。
- 喝牛奶 / 今日运势的横幅从 `useBattlePresentation` 的硬编码分支（`kind: 'milk' | 'fortune'`）迁移到规则表；`PresentationState.announce` 改为 `globalAnnounce: AnnounceItem | null`。
- 零规则侵入：播报只读日志的 `type / text / data / important`，不改数值、不改结算顺序、不影响隐藏出拳（提交阶段日志里没有拳种，因此不会提前泄露）。
- 优先级语义：`high`（淘汰/致命/领域/复活/终局）必上横幅且拥堵时保留；`normal`（普通动作/伤害/移动/回复）依次播放；`low`（阶段提示/未命中）只进抽屉，不抢镜头。

### 测试
- `npm test` **32 文件 / 553 用例全过**（基线 30 / 520，+33）：`tests/announce.test.ts`（25 例：全动作覆盖、去重/幂等、有界历史、队列压缩、可插拔规则、时间格式化、房间层全员一致与补发）+ `tests/ui/announce-ui.test.tsx`（8 例：横幅时间戳与停留时长、抽屉倒序/重点过滤/空态/收起、游戏页「📣 播报」集成）。
- 双端 `tsc --noEmit` 0 错误；`vite build` 通过；e2e 5 例真实 Chromium 全过（含无 JS 错误检查）。
- 环境说明：Node 22.13 下 jsdom 依赖的 undici 会抛 `Cannot read properties of undefined (reading 'bind')`（与本次改动无关；仓库验证基线为 Node 24），本机以 Node v24.22.3 复跑全量。

---

## 2026-11-22 · 全员低模发型增强层（V6.0 适配）

### 新增
- **全员 11 名角色的低模发型增强层**（`client/src/battle3d/characters/hair-style.ts`）：在既有 rig 的 `head` / `headTop` 挂点上追加顶点色平面着色低模几何，补足束发、鬓角、后脑发量、短发发际线与刘海体积。三名样板先定锚点再推广全员：吹箫哥（束发髻 + 鬓角 + 后脑，绿袍/竹箫/抬箫保持）、拔棍（短发发际线 + 后脑轮廓，收棍态只看头部站姿可辨）、大伊万（刘海 + 两侧体积，脸与橙衣轮廓拉开，怀里炸弹保留）；其余按束发/短发/强发量/配件优先/大头比例推广。
- 几何原语复用 `kit.ts` 的 `Surface`，与角色 rig 同源；沿用原发色、无新增贴图或外部模型资产，随材质一起淡入淡出与释放。造型标准见 [CHARACTER_HAIR_STYLE.md](docs/CHARACTER_HAIR_STYLE.md)。

### 变更
- 专用 rig 工厂路径（`characters/index.ts` 的 `createCharacterAsset`）统一挂接发型层，幂等；无 3D 兜底的 legacy Humanoid 挂点未命名，行为不变。
- 新增整体显隐开关 `setCharacterHairStyle(rig, on)`，供新旧对照与回退。
- `Surface` 增加只读 `isEmpty` 判据，避免生成零顶点空网格（老大爷/大贱客/五条悟头顶无新增件时跳过）。
- 顺手修复取证 harness 的既有导入 bug：`char-harness.html` 引用的 `DEDICATED_CHAR_IDS` 原先未导出，现补只读常量快照。

### 测试
- `npm test` 全量 **520 用例 / 30 文件全绿**（V6.0 基线 504/29 + 发型专项 `tests/ui/hair-style.test.ts` 16/1：全员挂接非空几何、发际线/后脑件、材质复用、整体开关、姿态不破坏与脚底落地、实例几何隔离）。
- 真实 WebGL 取证：三名样板全姿态原帧 108 张，正面/侧面/3-4 视角目视复核无破面穿模，拔棍收棍态与拔棍态均正确；关键帧归档 `docs/screenshots-hair-style/`。
- `npx esbuild` 打包角色工厂通过；客户端 `vite build` 在本机受系统临时目录权限限制（环境问题，非代码错误），改用工作区内临时目录后编译通过。

---

## 2026-11-22 · V6.0「悬浮遗迹」大版本（MAP 链落地 main）

### 版本摘要
把此前只在 `feat/map105-edge-tests` 分支的 V5-MAP → MAP-101 → MAP-102 → MAP-105 → MAP-103 整条链合并进 `main`，与已在 main 的马保国「亲自出拳」判定链（`judge` 阶段 + skill-judge 测试）共存。这是自 V4.4 / V5.0-B 之后第一次把地图主线真正发布到默认分支；线上部署跟随 `main`，自此包含悬浮遗迹战场。

### 新增（地图主线）
- **V5 悬浮遗迹竞技场**：六棱石台 + 程序化图腾 + 石桥 + 中央仪式台，房间按服务器 ID 固定，角色移动/攻击/回复/范围预警与延迟爆炸同步演出；自动镜头优先级、拖动/缩放/总览、精简特效、2D 回退。设计/架构/验收见 [MAP_DESIGN.md](docs/MAP_DESIGN.md)、[MAP_ARCHITECTURE.md](docs/MAP_ARCHITECTURE.md)、[MAP_ACCEPTANCE.md](docs/MAP_ACCEPTANCE.md)。
- **MAP-101 石材与遗迹细化**：五层浮岛岩层 + 顶点色凿刻纹理、断柱环阵、渐变天穹；绘制调用 169→189、三角形 11,664→14,424（SwiftShader 同负载实测）。
- **MAP-102 密集名牌与危险标识**：名牌按房间分批布局（≤4 逐个 / 5–10 三列 / >6 紧凑），淘汰名牌保留灰章，待爆警示增强；三种分辨率键盘选取取证。
- **MAP-105 自动化边角案例**：未命中 / 同归于尽平局 / 重复播报 2×·4× / WebGL 上下文恢复；仅测试与脚本改动，零生产代码风险。
- **MAP-103 精简模式性能采样**：双模式 × 两局帧耗时/上下文/资源对账，报告见 [MAP103_REPORT.md](docs/screenshots-map103/MAP103_REPORT.md)。**诚实标记硬件验收未完成**（SwiftShader 软渲染 pixelRatio 锁 1，降分辨率收益需真机补测）。

### 变更（集成层）
- 解决两条分支的 3 处合并冲突：`useBattlePresentation` 的函数签名同时保留马保国链的 `judge` 阶段与 MAP 链的 `resync` 重连游标参数；README 测试数字与 CHANGELOG 历史条目双向合并保留。
- 演出队列、场景、网络层自动合并后两边功能均在：`scene.ts` 同时含 V5 遗迹环境与 GL 软渲染降级/强制上下文丢失；`Game.tsx` 同时含技能判定面板与 resync 透传；`net.ts` 同时含 catchUp 与重连重绑定。
- README 新增「V6.0 地图任务进展」章节（MAP-101~106 状态与验收入口），测试数字统一为合并后实测值。

### 测试
- `npm run build` 双端 0 错误（server tsc + client vite）。
- `npm test` 合并后全量 **504 用例 / 29 文件全绿**（= 马保国链 488 + MAP 链新增 map-playback 16；skill-judge 12 + skill-judge-ui 2 与地图测试共存）。
- 已知环境瞬态：`scripts/map-match.ts` 在 SwiftShader 高负载下边角/AI 场景偶发等待超时（与本次合并无关，详见 MAP-103 报告）。

---


## 2026-11-22 · 马保国三种判定改为玩家亲自出拳（Issue #10）

### 变更
- **混元形意太极 / 闪电五连鞭 / 不讲武德：判定出拳由「服务端种子代掷」改为「双方玩家亲自出拳」**（`skillJudgeMode: 'player'`，线上房间默认）：触发时对局暂停进入新的 **`judge`** 阶段，双方逐局隐藏出拳、揭牌结算；AI 由服务端即刻代出；房间内 ≥2 名真人时按出拳超时代掷（与初次判定共用配置，同样只在「有人等」时布防）。
  - 太极是反应型（出现在别人的行动里）：本次伤害**先挂起**，判定结束再补结算——赢则原伤反弹给来源，平局/输则正常承受；反弹链仍由 `reflected` 终止。
  - 五连鞭：5 局判定结束后**一次性**结算；伤害基数由「胜次 × 20% × **最大血量**」改为「胜次 × 20% × **当前血量**」，仍是**单次总量**。
  - 不讲武德：5 局判定赢 ≥3 局后，对击杀者发动**精神攻击**（`dtype: 'mental'`，伤害 = 其当前血量、等效即死；`noReflect`：不被太极反弹，也不被大贱客转移）。
- **胜负判定修正**：存在待结算的「不讲武德」时不再把最后一名幸存者提前判胜（否则判定会被终局短路），保留「同归于尽」语义。
- `skillJudgeMode: 'serverRoll'` 保留：自动化用例 / 机制测试场仍按种子代掷**即时结算**（与线上规则同源，只有出拳来源不同）。

### 新增
- 引擎 `judge` 阶段与判定队列：`requestJudge` / `deferDamageJudge` / `submitJudgeThrow` / `forceFillJudgeThrows` / `skillJudgeView()`；快照新增 `judge`（局数、已提交名单、上一局揭牌结果；提交阶段不含拳种）。
- 服务端：`game:throw` 按阶段路由到 `rps1` / `rps2` / `judge`；AI 的判定出拳由 `kickAI` 即刻代出；出拳超时覆盖 `judge`；AI 看门狗纳入判定阶段。
- 客户端：游戏页新增技能判定出拳面板（复用交设备遮罩，支持单设备多人）、等待态提示、局数与胜负提示、阶段文案；座位「已出拳」角标覆盖 `judge`。

### 测试
- **488 用例 / 28 文件全过**（较基线 +14）：`tests/skill-judge.test.ts`（12 例）覆盖三种判定的交互流程、当前血量伤害、单次总量、精神攻击、越权/重复提交、AI 代出、超时代掷、`serverRoll` 兼容；`tests/ui/skill-judge-ui.test.tsx`（2 例）覆盖出拳面板与等待态渲染。

---

## 2026-11-22 · MAP-103 精简模式性能采样

### 新增（仅采样脚本与取证，零生产代码改动）
- **双模式 × 两局性能采样器**（`scripts/map-sample.mjs`）：同一对局窗口（第二回合、伊万待爆预警可见、4 角色在场）分别采标准/精简模式各 4 秒 rAF 帧间隔，记录平均/P50/P95/P99/最大帧耗时、卡顿数与等效 FPS；采样页 `deviceScaleFactor=2` 并记录真实 UA、CPU/内存、WebGL 渲染器与厂商。`ruins.ts` 未改动（与 MAP-101 串行，MAP-101 成果保持不变）。
- **上下文与资源对账**：统计 WebGL created/lost/active/peak（含 2D/3D 各切换 2 次前后），逐局记录场景 mesh/几何体/材质与 GPU 几何体/纹理计数；对多局增长与 2D 切换后的释放做判定。
- **功能保留检查**：逐模式核对角色可见、4 房间名牌与 4 角色名牌、待爆危险标识；输出 `docs/screenshots-map103/map103-samples.json`、两局标准/精简对照截图与 `MAP103_REPORT.md`。
- **诚实标记硬件验收**：本机 SwiftShader 软渲染，JSON 中 `hardwareAcceptance='not-performed'`；不编造真机数据。

### 变更（采样脚本稳健性）
- 回合驱动按服务端阶段区分 `rps1`/`rps2`（排序轮仅资格者重掷），每个分支自带结算等待；首回合伊万埋弹后等待展示层显示待爆标记再进采样窗口。
- 精简特效开关改为读取当前状态后再决定是否点击（按钮文案表示当前状态而非目标状态），支持缺省属性与两局之间状态延续；终局弹层先「查看战场」收起遮挡再重开下一局。
- 修正分析口径：`delta = low - standard` 同时适用于帧耗时、绘制调用与三角形；上下文记录切换前基线；终局 2D 后的 GPU 归零单独标注，避免误判为泄漏。

### 测试
- `npm run build` 双端 0 错误；`npm test` 当轮 **490 用例 / 27 文件全绿**。
- `node scripts/map-sample.mjs map103` 两局完整通过：标准→精简平均帧耗时 29.92→18.90 ms（局 1）、29.81→18.81 ms（局 2），P95 50.1→33.3 / 66.6→33.3 ms，卡顿 37→0 / 34→1；绘制调用 191→190、三角形持平；上下文 active 切换前后均为 2（1 探测 + 1 场景）、peak 2；资源判定 `no-growth`；页面 JS 零报错。
- `npx tsx scripts/map-match.ts` 连续三次均在 SwiftShader 高负载下的边角/AI 场景出现等待超时（两次为「3D 场景 60s 未渲染」，一次为 AI 局「确认发动」未启用）；与既有记录中的环境瞬态一致，本次未改动 `map-match.ts` 或任何生产代码。

### 已知问题
- 本机软渲染把场景 `pixelRatio` 固定为 1（JSON 中 `1 -> 1`，canvas backing 均 1440×851），精简模式的「降分辨率」收益无法在此验证；帧耗时改善主要来自动效/粒子/CSS 动画跳过，**真实 GPU 设备验收未完成**，需在目标设备补测。

---

## 2026-11-22 · MAP-105 自动化边角案例测试

### 新增（仅测试与脚本，零生产代码改动）
- **实际未命中**：单元层验证 `state+missed` 日志解析为 miss 事件（无 hp 字段不改写投影、携带目标实际房间）、move→宣告→未命中序列中目标始终显示在新房间且 HP 与权威一致；E2E 场景 `missMatch` 真实对局编排「大伊万弹房目标撤离」——权威日志确认「爆炸时房间内成员：（无存活玩家）」、伊万伤害为零、撤离者 HP 不变、危险标识按 投掷→起爆 正确出现与清除。
- **同归于尽平局**：单元层验证同一发伊万（同 groupId）连杀两人的投影——播放全程 winner=null、双方按日志顺序归零/淘汰、揭示后仍平局，演出队列按权威顺序完整播放伊万链且不做 AOE 预警合并；E2E 场景 `drawMatch` 真实对局编排清场→投掷→投掷者走入弹房→回合末同归尽——winner=null、权威文案「所有玩家同时淘汰，平局」、`.win-modal.draw` + `shot:'draw'`、无人欢呼、双方名牌归零。
- **重复播报 2×/4×**：同一 seq 连续下发 2 次（同批）/4 次（跨批重发）只演出一次；同一伤害事件重复播放 4 次与不同 seq 的同内容重发都不叠加扣血（绝对 hpBefore/hpAfter）；4× 倍速演出顺序与 1× 完全一致；严重积压 fast 压缩下关键事件（爆炸/致命伤/淘汰）不丢且顺序保持、低重要度宣告可丢。E2E 在真实对局播放中切 4× 并做全员 HP 权威对账。
- **WebGL 上下文恢复**（E2E）：`WEBGL_lose_context` 强制丢失→恢复——4s 窗口内恢复则保持 3D（`.b3-canvas` 仍在、场景继续渲染、4 房间完整）、不重复创建上下文（created 计数不变）、几何对象数零泄漏（189→189）；与既有的「丢失不恢复→2D 回退」用例互补覆盖两条恢复路径。
- **取证**：`match.json` 保存 122 条权威日志、事件展示顺序与各场景状态切片；失败时自动抓取当前活动页 URL + 正文摘要 + 截图定位现场。

### 变更（`scripts/map-match.ts` 测试脚本稳健化）
- 种子脆弱断言修正：AOE 后 `!== '0'` 改为与权威日志 `hpAfter` 精确对账。
- SwiftShader 负载适应：截图改 CDP 直接抓合成帧（绕过被饱和主线程饿死的字体/稳定等待）；事件类断言超时统一提到 15-30s；倍速按钮以 DOM 轮询抢点（忙碌窗口 ≈1.3s）；座位出拳按钮 `dispatchEvent` 派发（揭示台重渲染导致按钮位移）；场景开局带重试助手 + 60s goto/冷启动等待；新增场景失败时保留现场供主 catch 取证。
- 交互助手抽取为 `makeHelpers`（主流程与边角场景共用同一驱动口径）。

### 测试
- `npx vitest run tests/ui/map-playback.test.ts` **16/16 全绿**（新增 9 项）；`npm test` 当轮 **490 用例 / 27 文件全绿**。
- `npx tsx scripts/map-match.ts` **完整通过**：主流程（01–11 含 WebGL 恢复/回退 + 4× 倍速）→ missEscape → draw → 多人重连 → AI 全对局，页面 JS 零报错，取证在 `docs/screenshots-map105/`。

---

## 2026-11-22 · MAP-102 密集名牌与危险标识优化

### 变更
- **名牌按房间分批布局**（`scene.ts` updateOverlay，仅覆盖层定位）：≤4 人逐个锚定各自头顶（屏幕 x 排序，与站位对应，重叠时横向让位）；5-10 人收拢为房间锚定的 3 列名册、自最高头顶向上生长（不遮角色站立面），>6 人切换紧凑档（头像/名字/HP/徽标全部保留）；行动者/可选目标/选中/本人名牌恢复完整尺寸并置顶（z6）。**已淘汰成员名牌不再隐藏**（旧版 >4 人同房直接隐藏死亡名牌），压缩为灰章仍可读。泊位、锚点、动作提交、镜头优先级均未改动。
- **名牌-标签冲突解决**：近侧房间（靠镜头）标签移到平台下方「门牌位」——俯视相机下头顶锚点与角色几乎重合（实测仅差 10px），标签原位必然压住名牌；跨房间标签不做链式避让（会把名牌连锁推到屏幕顶端），残余重叠由标签 z8 置顶兜底（小胶囊浮在名牌上始终可读）。
- **危险标识**：待爆房间标签改实底橙渐变 + 双环阴影，警示文本独立成行胶囊（窄屏自动换行），与普通/可选/行动状态区分明显；平台边环橙色与 💣 浮标保持不变。
- **取证工具** `scripts/map102-shots.ts`：真实开局（6 人局=5 本机+1 AI、10 人局=5+5 AI，房间数=人数）注入同房显示快照，采集 1440×900 / 390×844 / 844×390 三种分辨率 ×（全景 / 6 人同房 / 10 人同房）截图与键盘选择事件记录（房间标签 Enter → onPickRoom、名牌 Enter → onPickPlayer），存档 `docs/screenshots-map102/`。

### 测试
- `npx vitest run tests/ui/battle3d.test.ts` **27/27 全绿**；`npm test` 当轮 **481/481 全绿**；`npm run build` 双端 0 错误；键盘选择事件记录三种分辨率全部触发（`map102-after-keyboard.json`）。
- 已知环境瞬态（非本改动引入）：`scripts/map-match.ts` 在 SwiftShader 强制软渲染下截图随机饿死（失败点随负载漂移：05-aoe / 07-result / R6 回复 / R7 攻击断言）；MAP-101 期间 stash 对照已证明原版代码同负载同样失败。本机一局最高跑通至 05-aoe（01–05 过程截图存档，页面 JS 零报错）。

---

## 2026-11-22 · MAP-101 石材与遗迹细化

### 变更
- **石材层次**（`ruins.ts`）：浮岛岩层由 4 层改为 5 层锥度（凿刻基座圈梁 → 上岩 → 中岩 → 深岩 → 底岩尖），深层错位旋转与微倾角营造断层感；`mottle()` 顶点色烘焙（朝上亮/朝下暗 + 面级杂色 + 高度衰减）为岩面、桥面、台面提供凿刻纹理，零纹理与运行时开销；每个浮岛增加 6 块实例化层缝碎岩。
- **遗迹轮廓**：中央仪式台外环新增 8 根断柱残柱环阵（实例化残柱 + 柱头，避开石桥轴向与步行弧线，柱顶 ≤ 1.19 < 弧线 ≈ 1.3）、1 根倒伏残柱、6 粒台缘碎砾；核心岛底部悬挂遗物青晶簇；遗物伴生 7 枚小浮岩挂在遗物节点下随其自转/浮动（复用既有动画）；石桥新增断续护栏（确定性缺失模式，1 次绘制调用）。
- **色彩系统**：`RUINS_COLORS` 扩展为完整岩层色阶（capStone/strataWarm/strataDeep/strataVoid/glyphTeal），石材、碎岩、远景统一冷灰蓝岩体 + 暖铜嵌线 + 遗物青；`palette.ts` R4 城堡底色 0x3d3d47 → 0x474060（与 R1 山脉区分，其余房间识别色不动）；背景由平色改为三段式渐变天穹（1 次绘制调用，地平线与雾色衔接）。
- **性能约束**：光照保持 3 盏静态灯不变；纹理数保持 1；所有装饰位于角色站立面之下或步行弧线之外；绘制调用 169 → 189（+11.8%）、三角形 11,664 → 14,424（+23.7%）（SwiftShader 同负载实测）。

### 测试
- `npm test` 当轮实跑 **481 用例 / 27 文件全绿**；`npm run build` 双端 0 错误；`node scripts/map-sample.mjs` 四人开局取证无页面 JS 错误（`docs/screenshots-map101/map101-before/after.png+json` 同机位对比，绘制调用对比在内）；`scripts/map-match.ts` 全对局跑通至 06-blast（01–06 过程截图存档）。已知环境瞬态：07-result 截图在 SwiftShader 高负载下 30s 超时，原版代码同负载复现一致，与本次改动无关。

---

## 2026-11-22 · 全员角色专属 3D 视觉 + 新角色无 3D 兜底接口

### 新增
- **11 名角色全部拥有专属程序化 3D 视觉**（`<charId>-v1`；五条悟 gojo-v1 已于 V5.0-B 验收，本批新增 10 名）：老大爷（斗笠白须+领域玉坠）、拔棍（短打发髻+木棍随快照 `stickDrawn` 收/拔）、吹箫哥（青竹宽袍+常驻唇边竹箫）、伍六七（暗银+挥剪开合的大剪刀）、马保国（朱红褂+头后自转太极光环）、卖大伊万的小女孩（矮个双马尾+怀抱炸弹+过顶投掷）、今日勇者（绿披风+头顶自转大骰子）、大贱客（紫衫瘦高+头顶悬浮磁环）、大屁孩（0.74 矮个大圆头+背带裤）、无业游民（灰蓝便服驼背）。全部几何拼装原创、无外部模型资产，走与 gojo-v1 相同的同步程序化路线。
- **共享骨架套件 `client/src/battle3d/characters/kit.ts`**：Surface 顶点烘焙原语、参数化关节帧（pelvis/body/head/肩肘髋膝）、通用人形姿态库（idle/walk/attack/flinch/dead/revive 等 11 项）；`gojo.ts` 未改动。
- **新角色无 3D 兜底接口**：只加 `shared/src/characters/` 的新角色（无调色板、无 rig）自动回退 legacy Humanoid（未收录调色板时用默认灰蓝），完整姿态接口可用、正常出现在对局中。后续 3D 化只需三步：调色板加条目 → 写 rig（复用 kit）→ `registerCharacterRig(charId, '<charId>-v1', factory)` 一行注册；`dedicatedCharIds()` 实时返回已注册清单。
- **视觉取证工具**：`client/char-harness.html` + `scripts/char-shots.ts`（隔离渲染、真实 WebGL、逐姿态原帧 + gojo 同尺对比）；取证帧归档 `docs/screenshots-characters/`（每角色 39 帧 + 真实对局帧，`2026-11-21-realmatch/` 两局 AI 对局 8 种新资产正确挂载、无页面 JS 报错）。
- 逐角色规格/QA/迭代记录 `docs/characters/*.md`（10 份），索引已加入 README。

### 变更
- 3D 战场角色工厂（`characters/index.ts`）改为注册制：`registerCharacterRig` 为接入唯一接口；专用 rig 可经返回对象暴露 `stick` 挂件（拔棍快照契约为 `char.stickDrawn` → `asset.stick.visible`，与旧版一致）。
- 未知 charId 的回退路径不变（legacy Humanoid），`gojo-asset`/`gojo-lifecycle` 测试参数化扩展到全体专属角色。

### 测试
- 基线 300 → **471 用例 / 26 文件全绿**（character-assets 152 项含兜底契约 2 项）：新增 `tests/ui/character-assets.test.ts`（152 项：全员工厂 ID/缩放/脚底落地、11 姿态动网格+复位幂等、实例几何材质隔离、dispose 幂等、无 3D 新角色兜底契约 + 注册升级）；gojo 资产/生命周期专项参数化覆盖新角色（+17）。
- `tsc --noEmit` 双端 0 错误；真实对局取证无 JS 错误。已知瞬态：倒地/复活中段腿部弧线最低约 -0.12（gojo-v1 同款公式，终帧正常），已在 `docs/characters/` 标注。

### 文档
- `README.md`（新增「角色 3D 视觉与新增角色指引」章节、文档索引表、目录结构、测试数字 471）。

---

## 2026-11-21 · 二次判定改为玩家亲自出拳（交互层）

### 变更
- **二次判定（行动排序）由服务端代掷改为资格者亲自出拳**（`secondJudgeMode: 'player'`，线上房间默认）：初次判定分出胜负后，资格者 ≥2 人时进入新的 **`rps2`** 阶段——逐子轮隐藏出拳，每轮「输者整组先动、赢者整组靠后」，同侧继续递归判定；平局（同拳 / 三人循环）同组重出拳、不消耗回合；仅 1 名资格者时跳过排序直接行动（不额外出拳）。
- **领域不参与二次判定**：排序子轮的同拳平局只算平局并重掷，不再触发「平局算胜」（此前 `resolveActionOrder` 会带 tieWin）。
- **角色判定历史不再记录二次判定**：判定历史只由回合判定（rps1）写入，因此大屁孩的暴走攻击与三同自爆与排序完全无关（此前 rps2 子轮会写入历史，可能被排序判定意外引爆）。

### 新增
- 引擎 `rps2` 阶段状态机与公开接口：`submitOrderThrow` / `forceFillOrderThrows` / `currentOrderGroup()`；递归分组用「待排序组队列」迭代实现，保留 10000 子轮安全上限；快照新增 `orderGroup` / `orderSubmittedIds` / `orderResult` / `orderSub`，`reveal` 在排序阶段优先揭示最近一个已结算的排序子轮。
- 客户端：行动排序出拳交互（含单设备多人的交设备遮罩与「等待 XX 出拳」）、揭示台区分「初次判定 / 排序判定·子轮 N」并给出排序结论、顶栏阶段文案。
- 服务端：`game:throw` 按阶段路由到 rps1/rps2、AI 即时代出排序出拳（`kickAI`）、超时代掷（`armSubmitTimeout` 覆盖两个出拳阶段）、AI 看门狗覆盖排序阶段。

### 修复
- **单设备多人出拳遮罩偶发白屏**（用户实测反馈：二次判定点出拳按钮时「所有面板消失」）：`ThrowPrivacy` 旧实现用**数组下标**追踪当前出拳身份，而提交后该身份会从待出拳名单移除、数组收缩；一旦「选中下标 ≥ 新长度」，渲染里读 `myIds[idx].name` 抛 `TypeError`，React 卸载整棵树 → 白屏。是否触发取决于「room:update 广播先到」还是「submit ack 先到」，所以表现为**概率性**（本机 localhost 多在同一批处理中，慢网/移动网络更容易复现）。修复：改为按 `playerId` 追踪选中身份，身份消失时自动回退到选择遮罩，并给提交加异常兜底。
- **新增全局错误边界** `client/src/ErrorBoundary.tsx`（`main.tsx` 包裹 `<App/>`）：今后任何渲染期异常都只显示「界面遇到了一个错误 + 重新载入」，不再整页白屏（对局状态在服务端，刷新即恢复）。
- 新增回归 `tests/ui/throw-privacy.test.tsx`（4 例）：3→2 / 2→1 名单收缩不崩、正常出拳与返回、错误边界兜底。测试 294 → **298**。

### 测试
- 基线 282 → **298 用例 / 23 文件全过**。新增 `tests/order-rps2.test.ts`（12 项）：两名/三名资格者的递归排序、平局与三人循环重掷、单人资格跳过、非法/重复/越权提交拒绝、超时兜底、领域不参与（alltie 而非 tieWin）、大屁孩历史不受影响（连续同拳不自爆）、房间层阶段流转、AI 自动补完排序出拳、≥2 真人排序超时代掷。
- 既有自动化用例显式使用 `serverRoll`（`shared/src/testcases/helpers.ts` + AI 模拟用例），保持规则单测不被交互流程污染。
- 合并 `main`（V4.3 / V4.4，演出队列 +2）后全量 **300 用例 / 23 文件** 全过。

### 文档
- `docs/GAME_RULES.md`（规则 2 重写、A-02/A-09、待确认第 5 项）、`docs/KNOWN_ISSUES.md`（功能限制 1 标记已解决）、`docs/ARCHITECTURE.md`（阶段机与 judge 说明）、`README.md`、`CONTRIBUTING.md`（测试数 300）、`docs/OPTIMIZATION_PLAN.md`（第 6 项完成）同步。

---

## 2026-11-21 · V4.4 · 3D 战场体验迭代（用户实测反馈 11 项）

以真实游玩截图与逐条反馈驱动的体验轮；规则、数值与结算体系零改动。

### 新增
- **移动房间行走动画（根因修复）**：此前快照与演出日志同批到达时，快照先把实体瞬移到新房间，随后的行走演出起终点相同、动画不可见。现快照房间迁移改为「从当前位置平滑走到新槽位」（弧线绕行；终态仍以快照为权威），演出与快照共用同一路径函数——无论谁先处理都有完整行走动画。
- **3D 房间直接点选**：选房类行动（移动/指定房间技能）时全部房间石台绿光高亮，直接点击战场房间完成选择——确认栏以提示替代下拉框；3D 模式不再预填默认房间（确认按钮在选择前禁用，防误确认）；2D 牌桌保留原下拉。
- **全局播报**：喝牛奶（嘲讽全场）与今日勇者「抽取今日运势」以战场中央横幅全局播报一次（`pres.announce` 桶，2.1s 自动消失）；引擎运势日志补结构化 `data {pid,fortune,roll}`；运势事件纳入演出队列拥堵保留名单（900ms 可读时长）。
- **不可选目标原因提示**：点击无法选择的目标时明确说明——👻隐身 / 🙈躲藏（注明 AOE 与无视躲藏攻击仍可命中）/ ⚔异房间近战不可及 / 🎯远程需先瞄准；不再默默打开详情让玩家困惑。
- **今日运势用后灰化**：抽取今日运势全局仅一次，用后技能卡灰化（`is-used` + disabled +「🚫 本局已使用」），状态来自快照 `char.fortuneUsed`（重开新局自动复位）。
- **战斗日志未读徽标**：日志抽屉收起时顶栏「📜 日志」显示新增条数（金色 badge）；进入对局/打开抽屉即清零，挂载期已有日志不计未读。

### 变更
- **对局结束「🔄 再来一局」直达新局**（服务端 `restart({autoStart})`）：房主确认后立即以原座位开新局（一次广播，不回大厅中间态）；终局面板仍保留「返回房间大厅」入口；无参 restart 行为不变（回大厅），存量测试零改动兼容。
- **看板收敛**：3D 揭示板从顶部居中移至左上角（宽度 37%），隐藏长说明文案、等待列表与揭示卡密度收紧——不再遮挡远端房间与中央舞台。
- **名牌防重叠**：同房间多人名牌按成员序横向错开（58px 步长）；房间标签外移下移避让。
- **尸体及时回收**：淘汰演出播完后约 2.6s 尸体淡出并隐藏（名牌保留「淘汰」徽标）；复活时恢复。

### 修复
- **建模与打击感**：人形加肩部/发型/鞋部剪影细节；受击新增沿攻击来源方向的击退位移与「白闪→红闪」两段命中反馈（叠加此前的挤压脉冲与微慢动作）。

### 测试
- `tsc --noEmit` 双端 0 错误；**284 用例全部通过**（含真实 Chromium E2E 5/5）；移动端（390×844 / 844×390）回归：无横向溢出、揭示板与按钮无重叠、触摸轨道 0 错误、2D 回退正常；多局实测 0 JS 错误。

---

## 2026-11-21 · V4.3 · 3D 战场稳定性与体验闭环（长局压测 / 演出分级 / 移动端复验）

承接 V4.2 的 B-031 根因修复与会话降级，本轮完成全部残余验证并把演出体系按「S/A/B 分级」收敛。

### 新增
- **长局压测体系** `scripts/soak3d.ts`：多局连续对局（restart→再开局）、后台标签页暂停/恢复（帧率采样确认渲染循环不双启动）、WebGL 上下文丢失注入三场景（恢复路径 / 4s 超时回退 2D / 会话持久降级重载生效）、DOM 节点与 JS heap 观测——多轮实测 **0 JS 错误 / 0 上下文丢失 / heap 稳定**。
- **镜头聚焦三级优先级**（演出分级 S/A/B）：S 级（终局/大伊万链/领域/复活）> A 级（淘汰/AOE）> B 级（攻击宣告/移动/行动者切换）；高优先级保持期内忽略低优先级请求（消除镜头争抢与抖动）；聚焦令牌化防止旧衰减定时器压低新聚焦。复活补上 S 级聚焦（此前无镜头价值）。
- **拥堵丢弃保留 S/A 级演出簇**：AI 局日志常以大批量瞬间涌入（实测单批 131~473 条），旧策略「丢弃全部旧积压」会把大伊万/淘汰/领域/致命一击一并丢掉——现只丢 B 级簇，重大事件保留；fast 模式重大事件时长 260→420ms 下限（可辨认）。实测终局窗口演出浮层 0~3 → 5~7 持续，gojo 布阵矩阵 reviveBurst ×9 / domainTicker 36~69 次捕获恢复。
- **渲染器切换生命周期修复**：此前 3D→2D 切换后场景不销毁（rAF 与 WebGL 上下文持续空转泄漏）且 2D 模式无切回 3D 入口。现 `Battle3D` 增加 `active` 生命周期（false → 完整 dispose），重建后以 epoch 代数立即水合当前局面（快照/演出/高亮/目标选择不等下一次广播）；2D 模式对称提供「3D」按钮；用户主动切回 3D 时清除会话降级标记。
- **诊断日志 `gllog`**：环形缓冲记录 scene-init（渲染器/软件渲染/像素比）/ ctx-lost / ctx-restored（含恢复耗时）/ 回退与降级决策，带回合/阶段/场景统计上下文；`window.__b3log` 取证探针。
- **移动端验证脚本** `scripts/mobile3d-check.ts`：窄屏/横屏遮挡检查、点击目标尺寸、触摸轨道拖拽、2D 回退与渲染器切换。

### 修复
- 窄屏（390×844）出拳揭示板与「视角/2D」按钮组重叠 12px（CSS 预留 < 按钮组实宽）→ 预留宽度修正，复测无重叠。
- 打击感：受击挤压脉冲（squash & stretch，基准缩放防连续受击漂移）+ 致命/重击 90ms 微慢动作（reduced-motion 均禁用）。
- 上下文恢复后强制 `resize()` 重建绘制缓冲（three.js 自动重建 GL 资源之外的尺寸一致性保险）。

### 测试
- `tsc --noEmit` 双端 0 错误；**282 → 284 用例**（演出队列拥堵保留 +2；battle3d 含 GL 会话降级策略与 gllog 诊断日志）；三视口演出矩阵（随机 + gojo 布阵）0 JS 错误 / 0 上下文丢失；取证截图归档 `docs/screenshots-v4/v43/`。

---

## 2026-11-21 · V4.2 · 3D 战场持续开发（移动端可玩 / 演出矩阵补全 / 稳定性）

承接 V4.1 的 3D 战场（Three.js），本轮以真实对局截图逐项审稿后完成三轮实质迭代；规则引擎、联机同步与结构化事件体系不变。

### 新增
- **3D 战场正式作为默认主舞台**：WebGL 可用时对局以 3D 呈现——椭圆牌桌 + 六棱石台房间（台阶/界柱/主题图腾/石径/中央事件核心光柱）+ 程序化低模人形（待机/行走/攻击/受击/施法/倒地/欢呼姿态、朝向、名牌头像+HP条+状态徽标）；拖拽轨道/滚轮缩放/事件聚焦/一键复位镜头；右上角「2D」按钮随时切回经典牌桌。
- **WebGL 上下文丢失：根因修复 + 分级兜底**（B-031）：
  - **根因（已定位并修复）**：`detectWebGL()` 每次调用都会创建真实 WebGL 上下文，而此前的 `useState(!detectWebGL())` 写法在每次渲染都会执行——高频快照广播的对局里每渲染泄漏一个探测上下文；Chromium 对存活 WebGL 上下文数量有上限，触顶时「驱逐最旧存活上下文」，主游戏画布一旦成为最旧者即被驱逐（`webglcontextlost`）。修复：懒初始化（只执行一次）+ 探测上下文用 `WEBGL_lose_context` 显式释放（能力检测与软件渲染器探测两处）。
  - **分级兜底（残余风险）**：恢复窗口（4s）内恢复 → 继续 3D；未恢复 → 本局回退 2D；会话累计丢失 ≥3 次，或 60s 内连续 ≥2 次 → **本会话持久降级 2D**（`gl-policy`，sessionStorage 计数，防「重建 3D → 再丢失」循环；用户在 UI 主动切回 3D 时清除标记）。丢失/恢复/降级全程 `gllog` 留痕（含回合/阶段/场景统计上下文）。
- **领域展开完整演出**（B-032，此前为死代码）：引擎领域日志补结构化 `data.domain=true` → 解析为独立 `domain` 演出事件（850ms，不进拥堵可丢弃名单）→ 3D 爆发+闪光+「✨ 领域展开！」ticker+镜头聚焦；旧格式日志安全降级为普通技能触发。
- **性能与续航**：空闲时段（无演出/镜头运动）自动降帧至 20fps、后台标签页暂停渲染循环；软件渲染器（SwiftShader 等）自动降级（关抗锯齿+锁 1× 像素比）；移除 3D 悬浮面板的 backdrop-filter 逐帧模糊（软件/低端 GPU 上合成开销极大），以更高底色不透明度替代。
- **演出矩阵取证脚本** `scripts/pres3d-matrix.ts`：三视口（1440×900 / 390×844 / 844×390）各跑一局真实对局，按演出类别自动抓帧（`LINEUP=gojo` 定向布阵覆盖复活/领域）；取证截图归档 `docs/screenshots-v4/`。
- 3D 场景调试探针 `window.__b3scene.debugStats()`（E2E 只读，不参与游戏逻辑）。

### 变更
- 桌面默认机位重取景：避开顶部揭示台与底部行动坞两块 UI 遮挡区，「我的房间」整体可见（此前近端平台被裁切）。
- 横屏（844×390）机位改高机位小 FOV；窄屏揭示面板与「视角/2D」按钮分离（不再叠压）、横屏揭示面板靠左让出远端房间、3D 窄屏顶栏紧凑化；死者名牌淡化缩小。
- 中央事件舞台升级：徽记放大 + 极淡光柱（待机阶段空场有核心存在感，reduced-motion 静止）。

### 修复
- **B-034**：E2E「单人开局→战场渲染」断言 `.ccard-art img` 在 3D 模式下必然为 0（战场卡牌由场景与名牌头像取代）→ 扩为 `.ccard-art img, .b3-av img, .ms-art img` 双模式兼容。HEAD 此前带病通过（V4.1 记录的 247 通过为 3D 集成前的基线）。
- **B-035**：E2E「战斗演出」用例的 HP 条断言与驱动点击均为 2D 时代写法——HP 条断言扩为 `.ccard-hpbar, .b3-hpbar` 双模式兼容；驱动改用原生 DOM click（React 高频重渲染下 Playwright actionability 检查会超时导致驱动静默停滞、对局无事件可采样），消除偶发失败。
- 环境修正：本机全新复制环境补 `npm install` + esbuild postinstall 批准（package.json `allowScripts`）。

### 测试
- 241 → **282 用例**（battle3d 布局/视觉元数据/适配层/GL 会话降级 27 + 终局延迟呈现 6，以及合并上游修复带来的共享用例增量）；`tsc --noEmit` 双端 0 错误；真实 Chromium E2E 5/5（含复跑稳定性验证）；三视口自动对局 0 JS 错误。

---

## 2026-11-21 · Cinematic Battlefield V3.0（终局演出 / 大伊万演出链 / 音效）

以「舞台感、事件因果链、终局情绪」为核心的视觉升级；规则引擎、联机同步、BattleEventQueue 与 Snapshot 权威体系不变。

### 新增
- **大伊万完整演出链**：投掷 → 投掷物从投掷者卡面弧线飞向目标房间（≈1.05s，橙色辉光+旋转）→ 落点橙色冲击波（≈1.1s）→ 房间内成员按事件顺序逐个受击/淘汰；投掷/爆炸日志补全结构化 `data`（公开信息），旧格式客户端安全降级。目标房间在爆炸前持续显示「💣 第 N 回合末爆炸」待爆警示（快照 `deferred` 驱动，真人局全程可见）。
- **终局舞台**：胜负弹层升级——聚光光柱、一次性金色光屑（1.8s 内结束、不循环）、卡面光柱入场、金渐层胜者名、结果摘要（终局回合/出局人数/存活）；**平局使用独立冷灰构图**（无金光），不再套用胜利演出。关闭弹层后战场进入终局态：胜者卡金色光环+👑徽章、胜者房间金辉、空房间进一步弱化；终局横幅升级为完整结果条。
- **轻量原创音效**（可关）：WebAudio 实时合成（零素材/零网络/零许可风险），绑定 受击/回复/移动/淘汰/复活/投掷/爆炸/胜利 等结构化事件；顶栏 🔊/🔇 开关（localStorage 持久化，默认开、音量克制）；拥堵时只保留重大事件音效，reduced-motion 只留关键反馈，无 WebAudio 环境自动静默。
- **行动阶段空间优化**：判定完成后的揭示台收缩为单行状态条（判定结果+出牌顺序保留），战场获得更大空间；空房间由等大虚线框轻量化为斜纹底小字。
- 行动房间呼吸金边、对手座位条弱化（辅助视图让位于战场卡面）、水印微调至可感知的低存在感。

### 修复
- **B-030 测试与生产隔离**：E2E 测试此前直接重建 `client/dist`，而本机 systemd 生产实例恰好静态服务该目录（跑一次 `npm test` = 无意间更新生产内容，本轮实测复现并已恢复）。E2E 构建改到独立 `client/dist-e2e`，测试不再触碰生产内容。
- 手机横屏（844×390）终局弹层按钮被裁切 → 弹层整体压缩，实测按钮完整可见。
- 终局后演出控制条（倍速/跳过）残留显示 → 随对局结束隐藏。
- 客户端 3 个遗留 TypeScript 错误清零（`LogLike.type` 可选化等），`tsc --noEmit` 双端 0 错误。

### 测试
- 233 → **241 用例**（组件 +3：揭示台收缩/待爆警示/终局态渲染；演出队列 +2：伊万链顺序；音效 +3：无 WebAudio 安全性）；Playwright 实测：伊万全链时间线（飞行→爆炸→逐目标结算）、reduced-motion 全动画降级、窄屏/横屏终局按钮零溢出、三视口自动对局 0 JS 错误。

---

## 2026-11-21 · 房间退出 / 占用系统修复（B-029） · `5bd3161`

用户报告：退出对局后首页永久卡死在「你已在房间 97FR 中，请先退出该房间」。

### 修复
- **退出 = 整台设备退出**：单设备多人（本机玩家数 >1）退出时，此前只移除主身份，其余身份残留在连接上导致之后创建/加入房间被永久拒绝。现在同连接绑定的全部身份一起退出；对局中退出 = 引擎内淘汰并写公示日志。
- **退出后无真人 → 默认解散房间**：空房 / 只剩 AI 的房间不再永久占用房间列表（`room:leave` / 踢人 / 移除座位统一生效，广播 `room:dissolved`）。仍有其他真人则对局继续、房主自动移交。
- **同设备重复加入同一房间被拒绝**：不再产生「两个自己」；提示刷新页面即可回到房间。
- **对局中退出不再卡死行动队列**：残留活人会被引擎淘汰，剩余玩家正常推进。

### 新增
- `room:detach` 逃生口：以当前连接为凭证（无需 token）解除旧房间占用，并按同样规则解散；客户端在首页被占用时展示「↩ 回到房间 / 🚪 退出旧房间并继续」面板。
- 所有「退出 / 离开房间 / 返回首页」入口收敛到统一退出流程（`App.exitSession`），不再出现半退出状态。

### 测试
- 225 → **233 用例**（新增 退出/占用集成 7 例 + 逃生口 UI 1 例）；Playwright 复现用户卡死场景验证修复；线上 socket 实测 5 项语义全过。

---

## 2026-11-21 · 战斗演出系统（Arena 视觉升级） · `cae1ad7`

将「事件瞬间刷完」的战斗反馈升级为结构化事件驱动的数字卡牌式演出，并完成 12 项工程风险专项核查。

### 新增
- **结构化战斗事件 schema**：引擎对 攻击宣告 / 实际扣血（amount、hpBefore/hpAfter、lethal、房间、事件组）/ 回复 / 移动（from/to）/ 淘汰 / 复活 / 行动 全量携带类型化 `data`；AOE / 多段 / 延迟伤害共享 `groupId` 供演出分组；旧格式日志客户端安全降级。
- **BattleEventQueue 演出队列**（`client/src/battle/`）：seq 幂等去重、分簇（行动 fx 先播）、分组顺序演出、按积压时长的拥堵压缩（丢弃最旧、**最新事件永不丢**）、1×/2×/4× 倍速、跳过本段 / 全部跳过、`prefers-reduced-motion` 降级、StrictMode 兼容。
- **战场演出**：受击斩击（弹出+斜向斩击线+冲击闪光+震动+伤害飘字+HP 条平滑下降）、回复柔光、移动卡片跨房间 FLIP 飞行 + 房间高亮 + from→to 横幅、淘汰印章、复活金色爆发、AOE/大伊万房间告警；演出控制条浮现在牌桌右上（不锁定输入）。
- **出拳揭示节奏**：揭示卡按座次逐张翻开。

### 修复
- B-024 演出动画不可重播（同类事件连续触发第二次不播）→ 叠加层以事件 seq 为 key。
- B-025 断线重连后历史特效重播 → 游标以接收水位初始化，重连不回放。
- B-026 跨房间加入时局号比较基线残留。
- B-027 **E2E 构建混入 React 开发版**（vitest 进程内 `NODE_ENV=test` 执行 vite build）→ E2E 强制 production 构建；部署脚本不受影响。
- B-028 拥堵策略按簇数误判 AI 局节奏并冲刷全部演出 → 改按积压时长判定。

### 变更
- 服务端日志增量游标从隐藏字段收编为 `Room.takeNewLogs()/catchUpLogs()`；断线重连改为**按 socket 定向补发**最近日志（不再重置全局游标导致其他客户端重复收历史）。
- 受击反馈不再通过快照 HP 差分猜测，全部由服务端结构化事件驱动（快照仍是显示权威）。

### 测试
- 185 → **225 用例**（战斗演出事件 14 + 演出队列 21 + 广播游标 4 + 真实浏览器 E2E 演出场景 1）；Playwright 截图实测斩击/控制条/窄屏无溢出。

---

## 2026-11-20（下午~晚） · 对局体验与规则修订

### 新增
- **局内战绩面板**（出拳胜/负/平、伤害、击杀、存活回合等，纯展示不参与判定）与 **丢番茄/鸡蛋/献花互动**（广播动画 + 冷却，不进战斗日志）。
- **AI 难度分级**（休闲/普通/硬核：反制出拳、威胁评估、补刀优先），AI 只读取已公开的判定历史，不破坏隐藏出拳。
- **对局回放**（状态帧录制 + 播放器）——按用户要求**暂未启用**（`REPLAY_ENABLED=false`，入口不挂载）。
- **出拳揭示全员可见**：判定结算后所有人可见彼此出拳（提交期间仍保密）。
- **横屏 / 竖屏适配**：手机横放紧凑牌桌、竖屏单手可玩、桌面单屏不滚动。
- **牌桌斗地主式布局**：上方对手座位条 / 中央揭示台 / 底部手牌 / 右侧战斗日志。

### 修复
- B-023 **同房间第二局战斗日志不再更新**：日志 seq 改为跨局单调递增（`Room.logSeqCursor` 续接），并下发 `gameNo` 供客户端清空上一局日志。
- B-017~B-020 领域体系修订：全场唯一持有者、后展开覆盖先展开（废止「对冲」）；今日勇者改全局限一次；二次判定顺序显式化。
- B-021 自身技能（领域展开/运势/拔棍等）不再要求选目标。
- B-022 单人 vs AI / 单设备多人取消出拳与行动超时（不再被系统代掷/跳过）；新增 1.2s **AI 看门狗**兜底（只驱动 AI，绝不代打真人）。
- 桌面牌桌被压缩 / 手机竖屏看不到出拳按钮 / 横屏手牌挤出视野等布局问题（B-012~B-016 系列）。

### 测试
- 120 → **185 用例**。

---

## 2026-11-20（凌晨~上午） · 部署体系与移动端

### 新增
- **一键部署 + 自动上线**：`scripts/deploy.sh`（`npm run deploy`）+ systemd timer 每 2 分钟巡检仓库自动部署；隧道地址持久化（`TUNNEL_URL.txt`）；部署指南 `docs/DEPLOY.md`。
- **局内发言**（底部常驻面板，实时同步、可收起）、攻击瞄准状态条与「一键瞄准该目标」。
- 房间管理完善：房主解散房间（全员通知）、对局中退出=淘汰、一人不可加入多个房间、昵称必填且本设备记忆、胜负全屏弹层（胜者卡面 + 再来一局）。
- **行动可视化特效**（卡牌上弹出 ⚔️/💊/🚶/✨ 动画，引擎日志携带 pid+fx）、房主踢人（对局中=淘汰）。
- 规则更新：五条悟 **2 条命**（首次致死满血复活）、吹箫哥免瞄准直接远程、远程攻击默认免瞄准（需瞄准角色在描述中标注）。
- 断线自动重连恢复座位绑定；快照日志增量下发（seq 去重 + 重连补发）；AI 击杀优先策略；出拳状态徽章 + 伤害飘字。

### 修复
- B-005 断线玩家阻塞出拳（服务端超时代掷）。
- B-014 前端修改后未重建 dist 导致测试/线上行为不一致（E2E 内置构建前置）。
- B-015 **tcg.css 从未被打包**（导入写错文件，静默失败）——手机端「没有开始界面」的根因。
- 撤销 IP 直连入口（避免暴露服务器，回退隧道方案）；手机端 390px 视口零溢出适配。

### 测试
- 109 → **120 用例**（新增 UI 组件 / 解散退出 / 昵称必填等）。

---

## 2026-11-19 · 初始发布（引擎 → 联机 → 前端 → TCG 视觉）

### 新增
- **核心规则引擎**（`shared/src`）：隐藏出拳判定（平局递归/三人循环/多名胜者）、二次判定行动排序（输者先动）、伤害管线（转移/躲避/反弹/秒杀/多段钩子）、回合末延迟事件、淘汰与胜负；**9 个首轮角色 + 老大爷 + 默认角色**全部按《角色速查表》实现，OCR 存疑处标注规则假设；**89 个共享测试用例**（引擎与网页测试场同源）。
- **联机服务端**（`server/src`）：Socket.IO 房间制（邀请码/房主/座位/令牌）、隐藏提交（快照不含拳种）、断线重连、单设备多人（同 socket 多身份隐私遮罩）、AI 玩家（与真人同一引擎接口）。
- **React 前端**（`client/src`）：首页（创建/加入/单人/单设备多人/测试场入口）、大厅（座位/角色选择/聊天）、游戏页、机制测试场（与 vitest 同源数据）。
- **今日勇者运势技能**（掷 0-9 转换面板，0/1 暴毙）与**喝牛奶**（嘲讽，无实际作用——用户确认）。
- **TCG 卡桌风格升级**：游戏王风角色卡战场、技能卡行动坞、大厅房间列表与聊天、角色卡面素材入库。
- AI 角色选择（随机/房主指定/随时改角）、真实 Chromium E2E 解锁、systemd 服务（开机自启/崩溃重启）。

### 测试
- 89 → **114 用例**。

---

## 已知历史缺陷编号索引

B-001~B-028 逐条记录见 `TASKS.md`「发现并修复的 Bug」；规则假设 A-01~A-16 见 `docs/GAME_RULES.md`；环境限制与取舍见 `docs/KNOWN_ISSUES.md`。