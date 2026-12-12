# 10-部署上架

| 子目录 / 文件 | 内容 |
|---|---|
| `发布手册/` | 打包与发布手册、发布说明模板、证书申请与接入清单、首次打开说明 |
| `安装包留档/` | `v1.0.0/` 的 SHA256SUMS 与说明（二进制在 GitHub Releases，不入库） |
| [`阿里云部署手册.md`](阿里云部署手册.md) | 云端 FastAPI 迁到 ECS + 容器 PostgreSQL 的完整步骤（含认证阻塞项） |

## 云端部署

桌面端与服务端分开部署：

| 部分 | 方式 |
|---|---|
| 桌面应用 | GitHub CI 打 dmg / nsis，走 Release（见下） |
| 移动端 | `android-release.yml` 出 apk |
| 云端后端 | `docker compose` → 阿里云 ECS，详见 [`阿里云部署手册.md`](阿里云部署手册.md) |

## 发布流程

1. `12-本地运行/发布脚本/bump-version.sh <version>` 统一 7 处版本号，`check-versions.sh` 复核。
2. 提交并推 tag `v<version>` → `release.yml` 自动构建 macOS/Windows，`android-release.yml` 出 apk。
3. 产物进**草稿** Release，人工复核签名状态后手动 Publish。
4. 官网下载区动态读 Releases API，无需改 HTML。

## 当前状态

| 项 | 状态 |
|---|---|
| 最新发布 | `v1.1.0-rc.1`（2026-11-07） |
| Windows exe | 未代码签名，SmartScreen 会拦截 |
| macOS dmg | 仅 ad-hoc 签名，未公证，首次打开需右键 |
| iOS | 未完成，只有 PWA 移植框架草稿 |

## 首次打开说明

`发布手册/首次打开说明.md` 会被 `release.yml` 复制成 Release 里的 `FIRST-RUN-README.md`。
