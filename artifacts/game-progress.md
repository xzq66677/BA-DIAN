# 拔典前端审美升级 · 进度记录

更新日期：2026-11-26

## 目标与约束

- 目标：实际升级大厅、角色建模与 3D 战场可读性，并给出可验证的升级方案，而不是只做提案。
- 重点：用户明确指出人物建模“丑爆了”，因此角色是本次第一优先级。
- 最新反馈：马保国头部巨大圆盘必须移除；角色不能停留在简单低模，应继续向高保真方向推进；悬浮遗迹地图需要更多 authored 细节；恢复全局播报并修正其他角色头顶挂件。
- 保留：房间创建/加入、AI、隐藏出拳、角色技能、战斗日志、回放、移动端布局和既有联机行为。
- 不重复开发已有 Assignee 的 Issue；未提交、未推送。
- 外部 3D 生成凭据缺失（TRIPO/GEMINI/ELEVENLABS 均 MISSING），因此角色采用现有程序化 Three.js 架构重做，2D 主视觉使用 ImageGen。没有伪造外部 3D 任务 ID。

## 已完成

### 大厅与交互

- 新建沉浸式大厅：悬浮遗迹主视觉、左侧实时角色展台、右侧房间操作区。
- 新增大厅角色预览器：拖拽旋转、滚轮缩放、自转开关、站姿/待机/行走/出手/施法/欢呼切换。
- 加入 980px / 640px 响应式布局、金色自定义滚动条、键盘焦点样式和无 WebGL 卡面回退。
- 保留用户已有的单设备加入座位凭据修改及服务端对应行为。

### 角色高保真程序化升级

- 共享套件加入焊接位置的平均法线，减少圆柱/球体的硬面感，同时保留顶点色和面部 AO。
- 共享材质升级为 `MeshPhysicalMaterial`：低金属度、适度 clearcoat、sheen 与粗糙度分层。
- 头部与躯干提高环数，四肢提高径向分段。
- 手部分离四指、指甲和掌部几何；靴子加入鞋带。
- 面部加入虹膜/瞳孔高光、睫毛、闭眼、眼镜、脸红，以及可调年龄细节：鱼尾纹、鼻唇沟、额头皱纹和唇部高光。
- 马保国重新绘制白发发束、圆髻、立领、盘扣和衣褶；巨大头部/肩后圆盘改为背部小型太极铜牌。
- 十个套件角色共享升级；五条悟保留定制模型作为质量基准。

### 悬浮遗迹地图

- 新增 8 座远景浮岛与断拱，使用实例化和确定性种子形成稳定纵深。
- 核心岛加入 24 块台缘石砌、12 枚遗物刻纹、两座残拱、两面飘动残旗和 14 条垂落根系。
- 浮岛层缝碎岩从 6 块增至 12 块，尘埃从 72 点增至 108 点。
- 桥面加入双侧斜撑，保留原有桥面锚点、步行弧线和碰撞行为。
- 五层浮岩合并为单一顶点色几何，核心铜环/辐条合批，残旗/徽记实例化；三人对局桌面与手机均降到 142 calls。

### 渲染与资产

- 战场加入一次性 PMREM 环境反射、ACES 曝光调整、暖主光/冷轮廓光平衡；测试 mock 缺少 `getClearColor` 时安全跳过 PMREM。
- 补齐环境贴图与角色资源释放。
- `client/public/art/lobby-key-art-v1.webp`：320,038 bytes。
- `client/public/art/character-redesign-sheet-v1.webp`：192,926 bytes。
- 原始 PNG 保留在 `vibe_images/`；WebP 质量 82。

### 全局播报与剩余头顶挂件

- 从 `origin/main` 选择性移植播报规则引擎，不合并入口身份、房间人数、协议等无关改动。
- 服务端从公开日志统一派生 `AnnounceItem[]`，通过 `room:update` 增量广播；重连复用有界日志补发窗口。
- 客户端按序号累积、去重和截断；重要事件进入中央队列，回合/结果等低优先级信息只进抽屉。
- 顶栏恢复「📣 播报」入口，支持重点筛选、服务端时间、展示时长、未读徽标和手机抽屉定位。
- 未读按最新序号而非数组长度计算；StrictMode 清理会重置播报游标；躲藏/寻找由带结构化 data 的状态日志唯一播报。
- 今日勇者的骰子、大贱客的磁铁从头顶移到肩背侧；大伊万投掷改为侧袋→侧举→过头→前投，动作路径避开脸部。
- 新增播报规则、UI、StrictMode、截断未读和挂件净空回归测试。

## 验证状态

- `npm run build`：服务端 TypeScript 与 Vite 生产构建通过。系统 Temp 目录对 esbuild 临时文件删除报 Access denied，改用 `artifacts/tmp` 作为 TEMP/TMP/TMPDIR 后成功；这不是代码错误。
- 角色契约：`tests/ui/character-assets.test.ts` 152 项通过，新增“存在 back-sigil 且不存在旧 spin”回归断言。
- `npm test`：30 个文件、514 项测试最终全部通过。此前一次运行只剩 `battle-queue` 的 4× 计时阈值波动；单独复跑与最终整套复跑均通过。
- 角色取证：`artifacts/pass5/mabaoguo-{three,front,back}.png` 与 `character-lineup.png`，页面错误 0。
- 真实对局：三人桌面/手机、四人桌面/手机截图，控制台错误 0、页面错误 0。
- 三人对局 renderer：142 calls / 23,860 triangles / 142 geometries / 2 textures，桌面与手机一致。
- 四人对局 renderer：187 calls / 30,244 triangles / 187 geometries / 2 textures；桌面低于 300 calls，手机高于 150 calls 起始预算，作为已记录的同屏密度取舍。
- 没有测量真实玩家设备 FPS；不把 SwiftShader 截图运行当作硬件性能结论。
- 最终 `npm test`：32 个文件、559 项全部通过；生产构建通过（125 modules，JS 1,122.75 kB / gzip 325.02 kB，CSS 117.84 kB / gzip 24.09 kB）。
- 最终浏览器取证 `artifacts/pass7/`：中央播报、桌面/手机抽屉、未读徽标、三名角色施法/投掷姿态均实际观察，控制台与页面错误 0。
- 最终三人对局：143 calls / 23,506 triangles / 143 geometries / 2 textures；行动阶段 144 calls，桌面与手机一致，仍低于手机 150 calls 起始预算。
- 手机播报抽屉顶部 88px，实际顶栏高度 84px，未遮挡顶栏；`git diff --check` 通过。

## 交付状态

- 最终完整测试、生产构建、角色/地图浏览器取证均已完成。
- 详细数据与限制见 `artifacts/final-evidence.md`。
- 不提交、不推送。

## 关键文件

- `client/src/pages/Home.tsx`
- `client/src/components/CharPreview3D.tsx`
- `client/src/tcg.css`
- `client/src/battle3d/characters/kit.ts`
- `client/src/battle3d/characters/mabaoguo.ts`
- `client/src/battle3d/scene.ts`
- `client/src/battle3d/ruins.ts`
- `tests/ui/character-assets.test.ts`
- `scripts/visual-audit.mjs`
- `artifacts/pass3/`
- `artifacts/pass4/`
- `artifacts/pass5/`
- `artifacts/pass7/`
- `artifacts/inspector/`
- `shared/src/announce.ts`
- `client/src/battle/announce-view.tsx`
- `client/src/battle/useBattlePresentation.ts`
- `client/src/battle3d/characters/hero-today.ts`
- `client/src/battle3d/characters/dajianke.ts`
- `client/src/battle3d/characters/ivan-girl.ts`
