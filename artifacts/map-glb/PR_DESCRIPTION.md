# MAP01 悬浮遗迹 GLB 优化

## 概要

将悬浮遗迹的静态房间、桥梁、核心与远景整理为可重复生成的 GLB 模块，并在运行时按材质合批；保留程序化地图作为资源加载失败时的回退。地图规则不变，**1–10 名玩家始终生成相同数量的独立房间**。

## 主要变化

- 新增确定性的 `scripts/build-map-glb.mjs`，导出 9 个模块根：6 个独立房间、桥梁、静态核心、远景。
- 使用 `KHR_mesh_quantization`：Int16 位置（1/1000 单位精度）、归一化 Int16 法线、Uint8 顶点色。
- GLB 共 1,397,024 bytes、36,295 三角面、54 个网格节点、7 个共享材质；无贴图、动画、蒙皮或相机。
- 新增运行时资源提供器与 `BatchedMesh` 静态合批，保留房间拾取身份；动态角色、状态灯塔、标签与事件演出不进入地图静态批次。
- 六房棋盘采用稳定不规则锚点，每房保留 10 个互不重叠且位于房间半径内的泊位。
- 增加 PMREM 环境反射、分层天空、远景遗迹、核心雕饰、桥体斜撑与岩石细节；保留 `main` 最新角色、躲藏、槽位机、倒塌和死亡演出。
- 新增地图验收页、GLB/布局/资源所有权测试及真实 Chromium 桌面与移动端证据。

## 验证

- `npx vitest run tests/map-glb.test.ts tests/ruins-layout.test.ts tests/ui/map-assets.test.ts tests/ui/battle3d.test.ts`：34 项通过。
- `npm test`：63 个文件、926 项测试通过，含 Chromium E2E。
- `npm run typecheck:client`：通过。
- `npm run build`：通过（本机 esbuild 系统临时目录出现访问拒绝，改用工作区临时目录后成功；不改项目构建配置）。
- `node scripts/build-map-glb.mjs --check`：通过，SHA-256 为 `77ffe4f8a4e8fe2d4c86d577fdc7a6291c9445664e3c527694c2a26ccca594d1`。
- `node scripts/check-map-harness.mjs`：1/6/10/20 房间的 GLB 加载、房间/桥梁数量、桌面与移动端截图全部通过，无浏览器错误。

## 渲染测量

| 场景 | Draw calls | 三角面 | Geometry | 中位帧时间 |
| --- | ---: | ---: | ---: | ---: |
| 6 房 | 26 | 52,199 | 26 | 4.2 ms |
| 10 房 | 34 | 77,549 | 34 | 4.2 ms |
| 20 房压力验证 | 54 | 140,017 | 54 | 4.1 ms |

上述数据来自 `artifacts/map-glb/browser-metrics.json` 的纯地图验收场景；完整对局还会叠加角色、状态与事件特效。

## 预览

- 六房总览：`artifacts/map-glb/desktop-overview.png`
- 十房总览：`artifacts/map-glb/desktop-10-rooms.png`
- 移动端十房：`artifacts/map-glb/mobile-10-rooms.png`
- 房间近景：`artifacts/map-glb/desktop-room.png`
