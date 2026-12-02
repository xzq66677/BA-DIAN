# 神父 GLB 资产交接

## 资产

- `model/priest.glb`：meshopt 压缩，9 段动作，**76,580 B**，包围盒高度约 **1.683 m**。
- `asset-spec.json`：sha256、clip 时长、标准化与视觉契约；`visualRevision = 2`。
- `src/generate.mjs`：复用 `_shared/build-character-glb.mjs` 的 Humanoid 烘焙管线与 `decoratePriest` 外观。
- `preview/index.html`：Vite 下加载 GLB、逐段播放与截图预览。
- `evidence/priest-idle.png`、`evidence/priest-attack.png`：本轮精修后的待机与挥杖截图。

## 造型

黑手党教父气质的低模牧师，核心是“硬”而不是“圆”：

- **头骨**：不再用球体或 Lathe 旋转体，改为八边截面逐环叠出的自定义头骨。前脸是平切面，颧骨向两侧撑开、下颌收窄、下巴削尖；侧脸保留颧骨/下颌切面，正面不再是圆球或土豆形。
- **帽子**：十二边帽檐 + 十边帽冠，帽檐压在眉线附近；帽带、金扣和帽针保留。帽檐不再高到露出大片圆额头。
- **面部**：灰眉压眼、深眼窝、鹰钩鼻、法令纹、右颊疤、灰白八字胡和山羊胡，嘴里细雪茄带烟灰/火星；去掉耳侧方片和护目镜式眼周方块。
- **肩线**：两个球体垫肩改为六边形截锥肩甲 + 薄肩章，肩披压成八边形，形成明确的 mafia 方肩。
- **长袍**：八片窄摆裁片、前襟叠门、酒红滚边、绳带、腰结、前襟垂带和口袋盖；白衬衫收成黑马甲上的小面积白领，不再是一整块白围兜。
- **配件**：双层压边金十字 + 红宝石、金色怀表与链、两层角面花瓣的红玫瑰 + 绿叶花茎、黑皮圣经（书脊/书页线/金扣/酒红书签）、多面银球 + 金属箍 + 六边杖身的银头手杖、袖口和袖扣、金图章戒指。

目标识别度：黑色及踝长袍、fedora、白领、金十字、玫瑰、雪茄、圣经、手杖都必须在正常游戏机位读得出来；同时肩线和长袍轮廓要比 v1 更硬朗。

## 动作

| clip | 秒 | 语义 |
| --- | ---: | --- |
| idle | 2.64 | 待机：手杖点地、轻微呼吸 |
| walk | 1.0 | 行走 |
| attack | 0.9 | 挥杖 / 近身打击 |
| cast | 1.2 | 布道 / 技能前摇 |
| flinch | 0.64 | 受击后仰 |
| dead | 1.25 | 淘汰倒地 |
| revive | 0.9 | 复活起身 |
| victory | 2.2 | 胜利欢呼 |
| crouch | 0.7 | 下蹲 / 躲藏 |

动作契约未变，仍是 9 段 Humanoid 关节动画。

## 重新生成

```bash
node artifacts/collab/priest/src/generate.mjs
cp artifacts/collab/priest/model/priest.glb /tmp/priest.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/priest.raw.glb \
  artifacts/collab/priest/model/priest.glb --compress meshopt --texture-compress false
```

注意：`gltf-transform optimize` 会合并同名材质网格，压缩后的 GLB 里很多 `Priest*` 节点会消失，只剩部分网格名；排查面部零件必须用未压缩 raw GLB。

## 运行时状态

- 目前 `shared/src/characters` 没有 `priest` 的 CharDef，因此按**独立资产**交付，不接入选角/对局。
- 后续若实装神父，在 `collab-assets.ts` 增加 `priest` 地址与 `priest-glb-v1`，身高按 **1.68** 左右配置；动作已按 Humanoid 关节契约烘焙。
- 原始速查表 R35「神父」：4 血；在除自己外的任意房间吃绿色水果，再开「天堂制造」，赢一回合可行动 3 次。该规则尚未进入引擎。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts
```

本轮截图：

- `../../docs/screenshots-3d/priest-godfather.png`：3/4 全身。
- `../../docs/screenshots-3d/priest-godfather-front.png`：正面近景。
- `../../docs/screenshots-3d/priest-godfather-attack.png`：attack 挥杖。
- `../../docs/screenshots-3d/priest-godfather-sheet.png`：正面 / 3/4 / attack 三联。
