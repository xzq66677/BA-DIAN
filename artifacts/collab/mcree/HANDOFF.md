# 麦克雷 GLB 资产交接

## 资产

- `model/mcree.glb`：meshopt 压缩，13 段动作，90,316 B。
- `asset-spec.json`：sha256、clip 时长、标准化与运行时契约。
- `src/generate.mjs`：角色参数与 clip 清单；共享生成器在 `../_shared/build-character-glb.mjs`。
- `preview/index.html`：Vite 下加载 GLB、逐段播放与截图预览。

## 动作

| clip | 秒 | 语义 |
| --- | ---: | --- |
| idle | 2.64 | 待机呼吸 |
| walk | 1.0 | 行走 |
| attack | 0.9 | 拔枪射击（`attackShoot`） |
| cast | 1.2 | 举手 / 技能前摇 |
| flinch | 0.64 | 受击后仰 |
| dead | 1.25 | 淘汰倒地 |
| revive | 0.9 | 复活起身 |
| victory | 2.2 | 胜利欢呼 |
| reload | 0.9 | 装弹 |
| roll | 0.9 | 战术翻滚 / 下蹲闪避 |
| heal | 0.9 | 治疗弹 |
| highNoon | 1.5 | 午时已到瞄准 |
| crouch | 0.7 | 下蹲 / 躲藏 |

## 重新生成

```bash
node artifacts/collab/mcree/src/generate.mjs
cp artifacts/collab/mcree/model/mcree.glb /tmp/mcree.raw.glb
npx --yes @gltf-transform/cli optimize /tmp/mcree.raw.glb \
  artifacts/collab/mcree/model/mcree.glb --compress meshopt --texture-compress false
```

## 运行时

- `client/src/battle3d/characters/collab-assets.ts`：`mcree` 条目，`visualId = mcree-glb-v2`，`height = 1.7`。
- `clips` 映射：`attackSwing -> attack`、`cheer -> victory`、`reviveRise -> revive`。
- `client/src/battle/collaboration-presentations.ts`：`reload -> reload`、`highNoon -> highNoon`，与 GLB clip 对齐。
- 加载失败回退 legacy `Humanoid` + 程序化 `revolver` 道具。
- 外观件：卷边宽檐帽 + 帽带银扣、黑/金织带四角 serape、外套后摆金边、领巾、马甲/枪带/斜挎弹链、右髋枪套、机械左臂（金环 + 红色能量核 + 不对称肩甲）、皮靴/马刺、络腮胡/八字胡/雪茄，以及加细节的黄铜左轮。

## 验收

```bash
node artifacts/collab/verify-assets.mjs
CHROMIUM_PATH=/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome \
  npx vitest run tests/ui/collab-glb.test.ts tests/ui/collab-verify-script.test.ts
```

## 已知约束

- 无 root motion；翻滚为原地团身闪避，位移由场景层驱动。
- 左轮朝向 +Z；朝镜头射击时枪管透视缩短属正常。
- 体型为宽肩窄腰、瘦长四肢的西部牛仔：胸廓上宽下窄、腰带收进胸廓下缘、腿加长变细；默认方肩块已隐藏，左肩机械护甲、右肩深色皮袖。
- `roll` 当前是下蹲侧倾闪避，不是完整 360° 前滚，避免低模披风穿地。
- 本轮修正了 `Humanoid` 头部相对躯干的高度（1.04 -> 0.64，`headHeight` 1.28 -> 1.46），修复 legacy 人形头部悬空；所有 legacy 角色共用该修正。
