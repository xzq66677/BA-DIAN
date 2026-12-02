# 今日勇者 GLB 资产交接

- `model/hero-today.glb`：meshopt 压缩，9 段动作，284,340 B；造型说明：**骰运游侠**。
- `asset-spec.json`：sha256 `8a342e8574d6f8bfe69e00925c39da8f64ed50b304c66848a109e7338dda42d2`、clip 时长与标准化契约。
- `src/rig.mjs`：本轮新增的实体几何造型；使用 `_shared/forge.mjs` 的球/椭球、胶囊、圆柱、圆角盒、旋转体、管、挤出布片等实体件重新塑形，**不再 import** `client/src/battle3d/characters/hero-today.ts` 的旧程序化造型工厂。
- `src/generate.mjs`：只复用 `_shared/bake-kit-character.mjs` 与 `kit.ts` 的 `buildFrame / makePoses / solidMaterial / ease / clamp` 关节合同；传 `hairStyle:false`，头发/胡须由本角色自塑，避免通用发型层叠加。
- 运行时：`client/src/battle3d/characters/collab-assets.ts` → `hero-today-glb-v2`；入口 `CHAMPION` 索引 7（0-based）；入口预载和战场预载都会加载。
- 入口静态文件：`client/public/entrance/assets/models/hero-today.glb`。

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
npx tsx artifacts/collab/hero-today/src/generate.mjs
cp artifacts/collab/hero-today/model/hero-today.glb /tmp/hero-today.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/hero-today.raw.glb \
  artifacts/collab/hero-today/model/hero-today.glb --compress meshopt --texture-compress false
npm run build:entrance
```

`bake-kit-character.mjs` 采样 `pelvis/body/head/headTop/armL/armR/elbowL/elbowR/thighL/thighR/kneeL/kneeR`，并把角色专属道具挂在对应骨骼下；静态帧与 idle 第 0 帧一致。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  node scripts/check-entrance.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  node scripts/check-battle-glb.mjs hero-today
```

入口/战场截图：`evidence/entrance.jpg`、`evidence/battle.jpg`；近景动作总览：`evidence/harness.png`。
