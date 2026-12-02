# 马保国 GLB 资产交接

- `model/mabaoguo.glb`：meshopt 压缩，9 段动作，250,500 B；造型说明：**长衫太极宗师**。
- `asset-spec.json`：sha256 `aaedca24390d21b2ef06a4e929ca4545395c3297e73bcc4cd3296f33fcdd3a7b`、clip 时长与标准化契约。
- `src/rig.mjs`：本轮新增的实体几何造型；使用 `_shared/forge.mjs` 的球/椭球、胶囊、圆柱、圆角盒、旋转体、管、挤出布片等实体件重新塑形，**不再 import** `client/src/battle3d/characters/mabaoguo.ts` 的旧程序化造型工厂。
- `src/generate.mjs`：只复用 `_shared/bake-kit-character.mjs` 与 `kit.ts` 的 `buildFrame / makePoses / solidMaterial / ease / clamp` 关节合同；传 `hairStyle:false`，头发/胡须由本角色自塑，避免通用发型层叠加。
- 运行时：`client/src/battle3d/characters/collab-assets.ts` → `mabaoguo-glb-v2`；入口 `CHAMPION` 索引 4（0-based）；入口预载和战场预载都会加载。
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

`bake-kit-character.mjs` 采样 `pelvis/body/head/headTop/armL/armR/elbowL/elbowR/thighL/thighR/kneeL/kneeR`，并把角色专属道具挂在对应骨骼下；静态帧与 idle 第 0 帧一致。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  node scripts/check-entrance.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  node scripts/check-battle-glb.mjs mabaoguo
```

入口/战场截图：`evidence/entrance.jpg`、`evidence/battle.jpg`；近景动作总览：`evidence/harness.png`。
