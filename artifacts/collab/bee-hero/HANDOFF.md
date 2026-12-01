# 蜜蜂侠 GLB 资产交接

## 资产

- `model/bee-hero.glb`：meshopt 压缩，9 段动作，约 62 KB。
- `asset-spec.json`：sha256、clip 时长、标准化与运行时契约。
- `src/generate.mjs`：角色参数与 clip 清单；共享生成器在 `../_shared/build-character-glb.mjs`。
- `preview/index.html`：Vite 下加载 GLB、逐段播放与截图预览。

## 动作

| clip | 秒 | 语义 |
| --- | ---: | --- |
| idle | 2.64 | 待机呼吸、蜂翼轻振 |
| walk | 1.0 | 行走 |
| attack | 0.85 | 尾刺突刺（`attackSting`） |
| cast | 1.2 | 施法举手 / 蜂群 |
| flinch | 0.64 | 受击后仰 |
| dead | 1.25 | 淘汰倒地 |
| revive | 0.9 | 复活起身 |
| victory | 2.2 | 胜利欢呼 |
| crouch | 0.7 | 下蹲 / 躲藏 |

## 重新生成

```bash
node artifacts/collab/bee-hero/src/generate.mjs
cp artifacts/collab/bee-hero/model/bee-hero.glb /tmp/bee.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/bee.raw.glb \
  artifacts/collab/bee-hero/model/bee-hero.glb --compress meshopt --texture-compress false
```

生成器直接复用 `client/src/battle3d/rig.ts` 的 `Humanoid` 关节（Root/Hips/Torso/Head/ArmL/ArmR/LegL/LegR/HandR/HeadTop/Back），以 30fps 烘焙位置与四元数轨道；导出后必须 meshopt 压缩，运行时由 `MeshoptDecoder` 解码。

## 运行时

- `client/src/battle3d/characters/collab-assets.ts`：`bee-hero` 条目，`visualId = bee-hero-glb-v1`，`height = 1.62`。
- `clips` 映射：`attackSwing -> attack`、`cheer -> victory`、`reviveRise -> revive`。
- 加载失败自动回退到 legacy `Humanoid` + 程序化 `stinger` 道具，不阻塞对局。
- 外观件：金色头壳/黑色头带、黄黑躯干条纹、双叶半透明蜂翼（WingL/WingR 持续振翅）、触角、右手金色尾刺。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts
```

## 已知约束

- 无 root motion；位移由场景层驱动。
- `dead` 沿用程序化 Humanoid 的倒地姿态，低模披风/条纹在极端角度会有堆叠感。
- 蜂翼为透明材质，不投影；死亡灰化通过 `mats` 统一控制。
- 本轮修正了 `Humanoid` 头部相对躯干的高度（1.04 -> 0.64，`headHeight` 1.28 -> 1.46），修复 legacy 人形头部悬空；所有 legacy 角色共用该修正。
