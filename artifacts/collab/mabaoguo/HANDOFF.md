# 马保国 GLB 资产交接

- `model/mabaoguo.glb`：meshopt 压缩，9 段动作，87060 B。
- `asset-spec.json`：sha256 `fc3fede7b47905ac9956913b2c5838277847fd94122dcdf6e67dc5b08b73b8ee`、clip 时长与标准化契约。
- `src/generate.mjs`：调用 `_shared/bake-kit-character.mjs`，复用 `client/src/battle3d/characters/mabaoguo.ts` 的专属 `kit.ts` rig；这是它区别于 legacy Humanoid 兜底的来源。
- 运行时：`client/src/battle3d/characters/collab-assets.ts` → `mabaoguo-glb-v1`；入口 `CHAMPION` 索引 4（0-based）；入口预载和战场预载都会加载。
- 入口静态文件：`client/public/entrance/assets/models/mabaoguo.glb`。

## 动作

| clip | 秒 | 语义 |
| --- | ---: | --- |
| idle | 2.64 | 待机 |
| walk | 1.0 | 行走 |
| attack | 0.9 | 攻击 |
| cast | 1.2 | 施法 / 前摇 |
| flinch | 0.64 | 受击后仰 |
| dead | 1.25 | 淘汰倒地 |
| revive | 0.9 | 复活起身 |
| victory | 2.2 | 胜利 |
| crouch | 0.7 | 下蹲 / 躲藏 |

## 重新生成

```bash
npx tsx artifacts/collab/mabaoguo/src/generate.mjs
cp artifacts/collab/mabaoguo/model/mabaoguo.glb /tmp/mabaoguo.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/mabaoguo.raw.glb \
  artifacts/collab/mabaoguo/model/mabaoguo.glb --compress meshopt --texture-compress false
npm run build:entrance
```

`bake-kit-character.mjs` 采样 `pelvis/body/head/headTop/armL/armR/elbowL/elbowR/thighL/thighR/kneeL/kneeR`，并把该角色专属道具一并挂在对应骨骼下；静态帧与 idle 第 0 帧一致。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  node scripts/check-entrance.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  node scripts/check-battle-glb.mjs mabaoguo
```

入口/战场截图：`evidence/entrance.jpg`、`evidence/battle.jpg`；近景：`evidence/harness.png`。
