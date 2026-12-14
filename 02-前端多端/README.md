# 02-前端多端

五个实现物共用本目录，桌面、移动与官网各自独立依赖和构建流程，没有统一 workspace。

| 子目录 | 内容 | 状态 |
|---|---|---|
| `desktop/` | Vue 3 + TypeScript + Vite 桌面前端（V2，当前使用） | 界面已确认，接 Mock，`pnpm build` 通过 |
| `desktop-v1/` | V1 前端源码快照（升级 V2 前留档） | 仅回看 |
| `mobile/` | Expo / React Native 移动端（影序 Pocket，含 `yingxu-media-access` 原生模块） | 活跃，`pnpm install` + `expo prebuild` |
| `mobile-snapshot-2026-10-31/` | 移动端快照（含 `.idea`，与 `mobile/` 逐文件有差异） | 仅回看 |
| `site/` | 官网静态站（7 个页面 + assets，无构建步骤） | Pages 直传 |

## 桌面端

```sh
cd 02-前端多端/desktop
pnpm install
pnpm dev        # http://127.0.0.1:5173
pnpm build      # → dist/，由 Tauri 宿主在打包时读取
```

`desktop/dist` 的消费方是 Tauri 宿主：`04-后端业务与 Agent 服务/backend/tauri-host/tauri.conf.json` 的 `build.frontendDist = ../../../02-前端多端/desktop/dist`。移动该目录时必须同步改这一行，否则 `tauri build` 会找不到前端产物。

前端回归脚本在 `desktop/tests/`，由 `package.json` 的 `verify:*` 触发，产物写入 `desktop/evidence/`。

## 移动端

```sh
cd 02-前端多端/mobile
pnpm install
pnpm test                 # node --test tests/*.test.cjs
npx expo prebuild --platform android --no-install
```

CI 的 `android-release.yml` 就运行在这条路径上。

## 官网

`site/` 不做构建，`pages.yml` 直接把整个目录作为 Pages 产物上传；下载区动态读 GitHub Releases API（`site/assets/site.js` 里的 `REPO`）。

## 快照说明

`desktop-v1/` 与 `mobile-snapshot-2026-10-31/` 是留档副本，不参与任何构建与 CI。不要在其中改代码，也不要删——它们记录了 V2 之前与 2026-10-31 时点的实现。
