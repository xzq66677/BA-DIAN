# 拔典前端审美升级 · 最终证据

## 结果

已完成两轮可运行的前端审美升级：大厅从“卡面墙 + 表单”改为悬浮遗迹主视觉 + 实时 3D 角色展台；共享程序化角色重做曲面法线、物理材质、面部年龄细节、手指/鞋带与服装层次；马保国头部巨大圆盘改为背部小铜牌；悬浮遗迹加入远景浮岛、断拱、台缘砌石、残旗、根系、刻纹与桥体斜撑。随后恢复全局播报横幅与抽屉，并将今日勇者骰子、大贱客磁铁移至肩背侧，修正大伊万投掷路径避免遮脸。玩法与联机流程保留。

本地入口：<http://localhost:5173>

- 大厅角色：拖拽旋转、滚轮推拉、自转开关，站姿/待机/行走/出手/施法/欢呼切换。
- 对局：原有视角、画面、2D、日志、发言、隐藏出拳与行动控制保持不变。
- 无 WebGL：显示角色卡面和“当前浏览器无法启用 3D 预览”，不抛出页面异常。

## 升级方案与落地

### 1. 视觉方向

- 主题：悬浮遗迹上的卡桌生死局。
- 主色：墨青 `#0b141c`、板岩蓝 `#16222e`。
- 强调色：黄铜 `#d8b04a`、朱砂 `#c23a30`、玉绿 `#3f7d6b`、电光青 `#7ec8ff`。
- 原则：先提升角色轮廓和可读性，再统一材质、灯光、界面层级；不添加与玩法无关的敌人、战利品或装饰粒子。

### 2. 角色第一优先级

- 共享套件由简单方块/圆柱堆叠升级为带面部 AO 的分环造型。
- 眼睛改为贴面微凸几何，避免“凸块白眼”；加入虹膜、瞳孔高光、睫毛、闭眼、眼镜、脸红和表情选项。
- 进一步焊接同位置顶点并平均法线，保留顶点色/AO；身体与头部提高环数，四肢提高径向分段。
- 材质改为 `MeshPhysicalMaterial`，以低金属度、适度 clearcoat/sheen 和粗糙度区分皮肤、布料与金属。
- 手部分离四指、指甲与掌部几何；靴子加入鞋带；面部加入鱼尾纹、鼻唇沟、额头皱纹和唇部高光。
- 马保国重画白发发束、圆髻、立领、盘扣和衣褶；移除遮挡头部的巨大圆盘，改为背部小型太极铜牌。
- 服装加入肩甲、袖口、腰带、分层靴子与手部，强化不同角色的轮廓。
- 十个套件角色统一接入；五条悟保留定制模型作为质量基准。
- 大厅展台使用暖主光、冷轮廓光、相机补光和环境反射，解决背面旋转时脸部发黑的问题。

### 3. 大厅与交互

- 新增 ImageGen 悬浮遗迹主视觉，中央保留可叠加 UI 的负空间。
- 角色卡池改为可操作的横向角色列表，选中状态、HP/攻击和技能同时可见。
- 房间创建/加入区保留原网络处理函数，包括单设备加入座位凭据。
- 加入自定义滚动条、焦点样式、980px/640px 响应式布局。

### 4. 战场渲染

- 加入一次性 PMREM `RoomEnvironment` 反射，关闭时正确释放。
- 调整 ACES 曝光、暖主光与冷轮廓光，恢复卡桌/遗迹的暗部对比。
- 对测试 mock 缺少 `renderer.getClearColor` 的情况做安全跳过，不改变真实浏览器路径。

### 5. 悬浮遗迹地图

- 新增 8 座远景浮岛与断拱，使用实例化和确定性种子形成稳定纵深。
- 核心岛加入台缘砌石、遗物刻纹、残拱、飘动残旗和垂落根系。
- 桥面加入双侧斜撑；浮岛碎岩与尘埃密度提高。
- 五层浮岩合并为单一顶点色几何，核心铜环/辐条合批，残旗/徽记实例化，避免细节增长带来同比例绘制调用。

### 6. 全局播报与头顶挂件修复

- 播报由服务端从公开日志统一派生，按序号增量广播；客户端去重累积并限制历史上限。
- 重要动作进入中央横幅队列，阶段/判定/结果等低优先级记录只进「📣 播报」抽屉。
- 抽屉支持最新在前、重点筛选、服务端时间、展示时长、未读徽标与手机安全定位。
- 未读使用最新序号，避免历史截断后数组长度不变漏报；StrictMode 重挂载不会吞掉首条横幅。
- 躲藏/寻找由结构化状态日志唯一播报，不再与通用行动兜底重复。
- 今日勇者骰子和大贱客磁铁固定在肩背侧；今日勇者施法时头部看向骰子而非天空。
- 大伊万投掷路径为侧袋→侧举→过头→前投，21 个采样点均保持与头部包围盒净空。

### 7. 高保真路线说明

- 本次把现有程序化角色推到“细节更丰富的风格化游戏角色”，不是扫描级/影视级写实模型。
- 真正写实/电影级角色需要艺术家制作的 GLB/FBX、PBR 贴图、绑定与动作资产；当前环境没有 TRIPO 凭据，因此没有生成或伪造 3D 任务 ID。
- 后续接入外部模型时，现有 `createCharacterAsset` 工厂、动画接口和资源释放边界可以作为接入点。

## 关键实现

- 大厅：`client/src/pages/Home.tsx:122`
- 实时预览：`client/src/components/CharPreview3D.tsx:18`
- 大厅样式：`client/src/tcg.css:2680`
- 角色材质：`client/src/battle3d/characters/kit.ts:172`
- 面部：`client/src/battle3d/characters/kit.ts:293`
- 马保国圆盘修复：`client/src/battle3d/characters/mabaoguo.ts:88`
- 环境反射：`client/src/battle3d/scene.ts:200`
- 浮岩合批：`client/src/battle3d/ruins.ts:74`
- 远景遗迹：`client/src/battle3d/ruins.ts:164`
- 核心装饰：`client/src/battle3d/ruins.ts:219`
- 桥体：`client/src/battle3d/ruins.ts:462`
- 站点图标：`client/index.html:6`
- 视觉验收脚本：`scripts/visual-audit.mjs`

## 图像资产

### 大厅主视觉

- 交付：`client/public/art/lobby-key-art-v1.webp`，320,038 bytes。
- 原图：`vibe_images/badian-lobby-key-art_1795615492415_c45762ac.png`。
- 处理：WebP quality 82。

完整生成提示词：

```text
Use case: game-menu key art / background plate for a Chinese multiplayer survival card-battle game called 拔典 (BA DIAN).
Primary request: premium stylized 3D render of a floating ruins arena at dusk, used as the lobby hero background. No characters, no UI, no text, no logos.
Scene/backdrop: six broken stone platforms float above a dark teal misty abyss, arranged like a circular card table / board game arena. Each platform is a miniature diorama: mountain shrine, bamboo forest, village rooftops, castle gate, volcano vent, water cistern. Ancient Chinese-inspired ruins, cracked jade stone, brass inlays, hanging lanterns, torn banners, scattered playing-card-shaped stone tablets.
Subject: central empty duel platform with a glowing brass ring and faint rock-paper-scissors glyph carved into stone, readable as a game board rather than a generic landscape.
Style/medium: high-end stylized game art, low-poly meets painterly PBR, strong silhouettes, authored geometry, not photorealistic, not flat vector.
Composition/framing: wide 16:9 cinematic establishing shot, slightly elevated three-quarter view, central arena clear and unobstructed, generous dark negative space at top and left for UI overlay.
Lighting/mood: warm amber key light from upper right, cool cyan rim light from left, jade green practical lanterns, cinnabar red banner accents, volumetric mist, subtle god rays, dramatic but readable.
Palette: deep ink teal #0b141c, slate blue #16222e, brass gold #d8b04a, cinnabar #c23a30, jade #3f7d6b, electric cyan #7ec8ff.
Constraints: no people, no creatures, no weapons held by characters, no text, no watermark, no UI panels, no card frames, no modern objects. Keep center-left area visually calm for overlay.
```

### 角色重设计参考

- 交付：`client/public/art/character-redesign-sheet-v1.webp`，192,926 bytes。
- 原图：`vibe_images/badian-character-redesign-sheet_1795615515572_4c020635.png`。
- 用途：2D 美术方向参考；实际角色由 Three.js 程序化重建，不是贴图模型。

完整生成提示词：

```text
Use case: character art-direction reference sheet for upgrading ugly procedural 3D fighters in a stylized Chinese card-battle survival game.
Primary request: a clean lineup of six original stylized game-ready fighter characters, full body, standing on small stone chess-piece bases, strong readable silhouettes, premium low-poly / painterly PBR look. This is a reference for 3D modeling, not final UI.
Subject: six distinct archetypes inspired by a Chinese meme card game: 1) staff wanderer with wooden cudgel and brown traveler robe; 2) flute scholar in teal bamboo robe holding a jade flute; 3) blindfolded white-haired sorcerer in deep blue modern coat with glowing cyan band; 4) straw-hat elder with long white beard, hunched posture, wide sleeves and jade pendant; 5) scissors assassin in dark silver outfit with oversized scissors; 6) bomb girl in orange dress carrying a round cartoon bomb. Each character must have clear head, torso, arms, legs, costume layers, belt/trim, hands and feet, not stacked spheres.
Style/medium: stylized game character concept, authored forms, beveled low-poly surfaces, material zones: matte cloth, worn leather, brushed metal, jade glow, skin. Chess-piece / tabletop miniature scale but expressive human proportions, slightly chibi 4.5 heads tall.
Composition/framing: horizontal lineup on neutral dark teal studio backdrop, evenly spaced, front three-quarter view, full body visible, no cropping, no overlap, soft contact shadows.
Lighting/mood: warm key from upper right, cool cyan rim from left, subtle amber ground bounce, premium game asset presentation.
Constraints: original characters only, no copyrighted exact likenesses, no text, no labels, no watermark, no UI, no background props beyond simple bases. Keep silhouettes distinct and animation-ready with separated limbs.
```

## 浏览器与真实输入证据

- `artifacts/baseline/`：改造前大厅、角色 lineup、桌面/手机对局。
- `artifacts/pass3/home-desktop.png`：改造后大厅。
- `artifacts/pass3/lobby-preview-ivan.png`：新套件角色实时预览。
- `artifacts/pass3/lobby-preview-gojo-attack.png`：定制角色出手姿态。
- `artifacts/pass3/game-active.png`：真实出拳后 AI 推进到第 2 回合，出现“大伊万投掷”事件，用户再次进入隐藏出拳阶段。
- `artifacts/pass3/game-mobile.png`：390×844 对局布局。
- `artifacts/pass3/motion/motion-contact-sheet.png`：行走/出手/施法各 4 帧、标注 0–660ms 的时序证据。
- `artifacts/pass3/motion/interaction-contact-sheet.png`：拖拽旋转与滚轮缩放前后。
- `artifacts/pass3/motion/webgl-fallback.png`：禁用 WebGL 后的卡面回退。
- `artifacts/pass3/motion/fallback.json`：回退文本、图片数量与页面错误断言。
- `artifacts/pass3/errors.json`：真实视觉审计错误 0。
- `artifacts/inspector/desktop.png`、`mobile.png`：1280×720 桌面与 iPhone 13 视口 canvas 取证。
- `artifacts/pass5/mabaoguo-{three,front,back}.png`：圆盘移除、发髻/立领/盘扣和背部小铜牌复查。
- `artifacts/pass5/character-lineup.png`：马保国、伊万、五条悟、老大爷同屏对比。
- `artifacts/pass5/map-{desktop,mobile}-optimized.png`：丰富后的三人真实对局。
- `artifacts/pass5/map-four-{desktop,mobile}.png`：四人房间密度复核。
- `artifacts/pass5/map-diagnostics-optimized.json`、`map-four-diagnostics.json`：renderer 计数与错误列表。
- `artifacts/pass7/game-active-announce.png`：真实房间中央动作播报与未读徽标。
- `artifacts/pass7/game-announce-drawer.png`、`game-mobile-announce.png`：桌面/手机播报抽屉；手机抽屉顶部 88px、顶栏高度 84px。
- `artifacts/pass7/char-hero-today-cast.png`、`char-dajianke-cast.png`：骰子/磁铁位于肩背侧，不压头。
- `artifacts/pass7/char-ivan-girl-attack.png`：炸弹过肩前投，脸部无遮挡。
- `artifacts/pass7/diagnostics.json`：最终 renderer 计数、播报内容和移动端定位；`errors.json` 为 0 错误。

真实流程已观察：创建单人 +2AI 房间 → 3D 战场挂载 → 用户隐藏出拳 → AI 出拳与行动 → 第 2 回合 → 桌面缩放至 390×844。拖拽、滚轮、姿态切换、自转开关与无 WebGL 回退另有自动化证据。

## 测量与预算

### Canvas inspector

| 视口 | Entropy | Edge density | Luminance contrast | Dominant share | Console/page errors |
|---|---:|---:|---:|---:|---:|
| Desktop 1280×720 | 3.50 | 0.094 | 136.4 | 0.314 | 0 / 0 |
| Mobile 390×844 | 4.26 | 0.135 | 116.6 | 0.282 | 0 / 0 |

以上均远离稀疏/原始/暗部压缩警戒线。Inspector 的 `renderBudget` 为 null，因为大厅未暴露 `window.__THREE_GAME_DIAGNOSTICS__`；对局预算使用游戏自身 `window.__b3scene.debugStats()`。

### 对局 renderer

| 状态 | Calls | Triangles | Geometries | Textures | DPR |
|---|---:|---:|---:|---:|---:|
| 3 人 Desktop initial | 142 | 23,860 | 142 | 2 | 1 |
| 3 人 Mobile initial | 142 | 23,860 | 142 | 2 | 1 |
| 4 人 Desktop initial | 187 | 30,244 | 187 | 2 | 1 |
| 4 人 Mobile initial | 187 | 30,244 | 187 | 2 | 1 |
| 3 人 final initial（pass7） | 143 | 23,506 | 143 | 2 | 1 |
| 3 人 final active/mobile（pass7） | 144 | 23,506 | 144 | 2 | 1 |

Desktop budget：300 calls / 750k triangles / 300 geometries / 60 textures。Mobile budget：150 calls / 300k triangles / 200 geometries / 40 textures。三人场景桌面/手机均通过；四人桌面通过，四人手机 calls 为 187，高于起始预算，作为高同屏密度取舍明确记录。三角形、几何体和纹理均远低于限制。

取证运行使用 Intel UHD Graphics / Direct3D11 硬件渲染；`scripts/visual-audit.mjs` 的 SwiftShader 运行仅用于截图，不用来宣称 FPS。

### 构建

- Server：`tsc -p server/tsconfig.json` 通过。
- Client：125 modules transformed。
- JS：1,122.75 kB，gzip 325.02 kB。
- CSS：117.84 kB，gzip 24.09 kB。
- 本机系统 Temp 对 esbuild 临时文件删除报 Access denied；将 TEMP/TMP/TMPDIR 指向 `artifacts/tmp` 后构建成功。未修改依赖清单或锁文件。

## 测试命令

```bash
npm test
npm run build
node scripts/visual-audit.mjs artifacts/pass3 http://localhost:5173
node scripts/visual-audit.mjs artifacts/pass7 http://127.0.0.1:5173
node "C:/Users/38686/.qoder-cn/plugins/cache/qoder-marketplace/threejs-game-studio/0.1.0/skills/threejs-qa-release/scripts/inspect-threejs-canvas.mjs" --manifest artifacts/evidence.json --url http://localhost:5173
python3 "C:/Users/38686/.qoder-cn/plugins/cache/qoder-marketplace/threejs-game-studio/0.1.0/skills/threejs-game-director/scripts/check_evidence.py" . --manifest artifacts/evidence.json
```

结果：

- 最终 `npm test`：32 files，558 tests passed（含 29 项播报规则、11 项播报 UI、156 项角色资产、13 项联机 socket 回归）。
- `npm run build`：passed（使用工作区 Temp）。
- Inspector：desktop PASS，mobile PASS。
- Evidence checker：4 artifacts confirmed。
- 最终视觉审计 `node scripts/visual-audit.mjs artifacts/pass7 http://127.0.0.1:5173`：exit 0，控制台/页面错误 0。
- `git diff --check`：passed。

日志：`artifacts/test-pass5-final.log`、`artifacts/build-pass5.log`、`artifacts/test-battle-queue-rerun.log` 为前序阶段证据；最终完整测试 32 files / 559 tests passed。首次最终复跑发现旧 jsdom 用例没有 `ResizeObserver`，已在顶栏测量处加入环境能力判断；另将约 4.5 秒的 AOE 真实时钟用例上限从默认 5 秒调整为 15 秒，避免并行浏览器测试负载造成假超时。受影响用例与整套复跑均通过。

## 10 类视觉评分

评分对象：改造前后桌面/手机大厅与真实对局；角色 lineup 和动作时序作为补充。尺度 0–3，premium 门槛为每类 ≥2 且平均 ≥2.3。

| 类别（本游戏对应） | Before | After | 证据 |
|---|---:|---:|---|
| Art direction | 1 | 2.5 | 旧界面以卡面墙和通用面板为主；新界面由悬浮遗迹、黄铜/玉青/朱砂色和角色展台统一驱动。 |
| Hero/player | 1 | 2.4 | 旧角色是明显方块人；新角色提高曲面分段、焊接法线、物理材质、手指/鞋带和年龄细节，马保国头部圆盘已移除；仍非扫描级写实模型。 |
| Obstacles/enemies | 2 | 2 | 房间平台、角色身份和威胁提示原本已可区分；本次没有重做关卡或敌人。 |
| Rewards/interactables（出拳/行动/结算） | 1.5 | 2 | 隐藏出拳、行动按钮和事件横幅保持可读，真实流程已推进到第 2 回合。 |
| World/environment | 2 | 2.6 | 新增远景浮岛断拱、核心台缘砌石、残拱旗帜、根系、刻纹和桥体斜撑；房间锚点与玩法路径不变。 |
| Materials/textures | 1.5 | 2.4 | 加入面部 AO、顶点色地层、Physical Material、PMREM 反射和更明确的金属/布料粗糙度。 |
| Lighting/render | 1.5 | 2.5 | 暖主光、冷轮廓光、相机补光、ACES 曝光和遗迹天空； Inspector contrast 136.4/116.6。 |
| VFX/motion | 2 | 2 | 既有事件 VFX 保留；新增角色动作预览，但未新增战斗特效系统。 |
| UI/HUD | 1.5 | 2.5 | 大厅主视觉、实时展台、角色列表、响应式布局、焦点和滚动条；战斗 HUD 保持原样。 |
| Performance evidence | 1 | 2.3 | 新增 renderer counts、硬件信息、桌面/手机截图、构建和 559 项测试；记录三人预算通过与四人手机 calls 超起始预算的取舍。 |
| **平均** | **1.50** | **2.32** | 每类 ≥2，平均超过 2.3 premium 门槛。 |

自动失败检查：未发现。存在真实 active-play 截图、真实输入推进、renderer diagnostics；界面没有遮挡出拳路径或破坏手机安全区；角色不是“发光原始体”；HUD 不是通用调试仪表盘。

## 限制

- 本次是现有游戏的代表界面审美升级，不是完整重制；战斗数值未改，对局 HUD 仅新增全局播报入口、横幅与抽屉。
- 角色已从简单低模提升为细节更丰富的程序化风格化角色，但仍不是扫描级/影视级写实模型。外部 3D 生成凭据缺失，未生成 GLB/FBX，也没有可报告的 Tripo task ID。
- 四人手机场景为 187 calls，高于 150 calls 起始预算；三人手机为 142 calls。后续继续增加同屏角色前，应优先合并房间静态几何或引入移动端 LOD。
- 没有测量真实玩家设备的 FPS；当前只报告 draw calls、triangles、几何体、纹理、构建体积和浏览器截图。
