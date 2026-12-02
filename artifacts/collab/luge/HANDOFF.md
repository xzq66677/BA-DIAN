# 小撸哥 GLB 资产交接

## 资产

- `model/luge.glb`：meshopt 压缩，10 段动作，118,580 B。
- `asset-spec.json`：sha256、clip 时长、标准化与运行时契约。
- `src/generate.mjs`：复用 `client/src/battle3d/characters/luge.ts` 的 `createLugeRig` 与 `hair-style.ts` 的 `luge` 短发，逐帧采样后导出。
- `preview/index.html`：Vite 下加载 GLB、逐段播放与截图预览。

## 动作

| clip | 秒 | 语义 |
| --- | ---: | --- |
| idle | 2.64 | 待机（握棒微蹲） |
| walk | 1.0 | 行走 |
| attack | 0.85 | 挥棒（`attackSwing` / `swarmStrike` 共用） |
| cast | 1.2 | 技能前摇 |
| flinch | 0.64 | 受击后仰 |
| dead | 1.25 | 淘汰倒地 |
| revive | 0.9 | 复活起身 |
| victory | 2.2 | 胜利欢呼 |
| crouch | 0.7 | 下蹲 / 躲藏 |
| split | 0.9 | 主动分裂：微蹲、双臂向两侧撑开 |

## 重新生成

```bash
npx tsx artifacts/collab/luge/src/generate.mjs
cp artifacts/collab/luge/model/luge.glb /tmp/luge.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/luge.raw.glb \
  artifacts/collab/luge/model/luge.glb --compress meshopt --texture-compress false
```

## 运行时

- `client/src/battle3d/characters/collab-assets.ts`：`luge` 条目，`visualId = luge-glb-v2`，`height = 1.089`。
- `clips` 映射：`attackSwing -> attack`、`cheer -> victory`、`reviveRise -> revive`。
- `client/src/battle/collaboration-presentations.ts`：`splitBody -> split`、`swarmStrike -> attack`。
- 加载失败回退分支自带的 `luge-v1` 程序化 rig（`createLugeRig`）。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts
```

## 已知约束

- 无 root motion；分裂/集火只做身体演出，分身实体与伤害结算由引擎负责。
- 骨架来自 `kit.ts` 的短身关节命名，不复用 `Humanoid`；因此单独提供生成器，不进入 `_shared/build-character-glb.mjs` 的 Humanoid 分支。
- 角色身高 1.158 m 是刻意矮壮设定，不是缩放错误。
