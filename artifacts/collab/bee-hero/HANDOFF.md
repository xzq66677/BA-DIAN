# 蜜蜂侠 GLB 资产交接（飞行蜜蜂版）

## 资产

- `model/bee-hero.glb`：meshopt 压缩，9 段动作，59,876 B。
- `asset-spec.json`：sha256、clip 时长、标准化与运行时契约。
- `src/generate.mjs`：自建飞行蜜蜂骨架（腹部/胸/头/双对翅/六legs/尾刺），不再复用 Humanoid。
- `preview/index.html`：Vite 下加载 GLB、逐段播放与截图预览。

## 设计

- 横向蜂体，黄底黑环腹部、金色胸部、黑亮复眼与金色触角。
- 双对半透明蜂翼，翅根独立枢轴，按 26–34 rad/s 高频扇动。
- 六条分节腿自然下垂，后腿带花粉篮；尾刺在腹部末端。
- 飞行高度由 `BeeBody` 承担：root 仍落在场景脚底，待机/巡航都悬空，死亡时坠地、复活时重新升起。

## 动作

| clip | 秒 | 语义 |
| --- | ---: | --- |
| idle | 2.64 | 悬停：身体上下浮动、翅膀高频扇动 |
| walk | 1.0 | 飞行巡航：前倾、加速浮沉、双腿后摆（不是走路） |
| attack | 0.85 | 向前俯冲，尾刺/身体突进 |
| cast | 1.2 | 升高盘旋、技能前摇 |
| flinch | 0.64 | 受击后缩、翅膀紊乱 |
| dead | 1.25 | 坠地侧倒 |
| revive | 0.9 | 从地面重新升起 |
| victory | 2.2 | 空中环绕/旋转庆祝 |
| crouch | 0.7 | 低空贴地躲藏 |

## 重新生成

```bash
node artifacts/collab/bee-hero/src/generate.mjs
cp artifacts/collab/bee-hero/model/bee-hero.glb /tmp/bee.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/bee.raw.glb   artifacts/collab/bee-hero/model/bee-hero.glb --compress meshopt --texture-compress false
```

## 运行时

- `client/src/battle3d/characters/collab-assets.ts`：`bee-hero` 条目，`visualId = bee-hero-glb-v2`，`height = 1.093`（模型 1.115 × palette scale 0.98）。
- `clips` 映射：`attackSwing -> attack`、`cheer -> victory`、`reviveRise -> revive`。
- 加载失败回退 legacy Humanoid + 程序化蜂刺；GLB 正常时不再出现人形蜂侠。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome   npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts
```

## 已知约束

- 无 root motion；房间间位移仍由场景层驱动，GLB 只表现悬停/巡航/俯冲。
- 蜂翼为透明材质，不投影；运行时透明度/灰化由材质克隆逻辑控制。
- 体型刻意做成小蜜蜂（约 1.1 m 视觉高度），不是缩放错误。
