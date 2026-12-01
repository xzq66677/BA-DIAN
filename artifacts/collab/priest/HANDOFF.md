# 神父 GLB 资产交接

## 资产

- `model/priest.glb`：meshopt 压缩，9 段动作，67,408 B。
- `asset-spec.json`：sha256、clip 时长、标准化与视觉契约。
- `src/generate.mjs`：复用 `_shared/build-character-glb.mjs` 的 Humanoid 烘焙管线与 `decoratePriest` 外观。
- `preview/index.html`：Vite 下加载 GLB、逐段播放与截图预览。

## 造型

黑手党教父气质的低模牧师：及踝黑长袍 + 酒红滚边、宽檐 fedora、白领、 oversized 金十字、左胸红玫瑰、细雪茄、左手黑皮圣经、右手银头手杖；瘦高窄腰、宽肩垫肩，保留牧师识别同时有教父的压迫感。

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

## 重新生成

```bash
node artifacts/collab/priest/src/generate.mjs
cp artifacts/collab/priest/model/priest.glb /tmp/priest.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/priest.raw.glb \
  artifacts/collab/priest/model/priest.glb --compress meshopt --texture-compress false
```

## 运行时状态

- 目前 `shared/src/characters` 没有 `priest` 的 CharDef，因此按**独立资产**交付，不接入选角/对局。
- 后续若实装神父，只需在 `collab-assets.ts` 增加 `priest` 地址与 `priest-glb-v1`，并把 `height` 定为 1.6 左右；动作已按 Humanoid 关节契约烘焙。
- 原始速查表 R35「神父」：4 血；在除自己外的任意房间吃绿色水果，再开「天堂制造」，赢一回合可行动 3 次。该规则尚未进入引擎。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts
```
