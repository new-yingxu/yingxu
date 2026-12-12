# 11-监控运营与迭代（索引）

当前无 APM / 日志服务接入，只有版本与发布的轻量闭环。

| 能力 | 位置 |
|---|---|
| 应用内更新检查 | `02-前端多端/desktop/src/api/version-updates.ts` |
| 版本统一与校验 | `12-本地运行/发布脚本/bump-version.sh`、`check-versions.sh` |
| 更新清单生成 | `12-本地运行/发布脚本/gen-latest-json.py`（`latest.json`，`signature` 留空，自动更新未启用） |
| Release 说明渲染 | `12-本地运行/发布脚本/render-release-notes.py` + `10-部署上架/发布手册/发布说明模板.md` |
| 变更日志页面 | `02-前端多端/site/changelog.html` |
| 官网下载区 | `02-前端多端/site/download.html` + `assets/site.js`（读 Releases API） |

## 已知缺口

- `createUpdaterArtifacts: false`，无更新签名密钥，应用内自动更新不可用。
- 无崩溃上报、无使用统计、无远程日志。

## 迭代约定

- 发布前跑 `check-versions.sh`；版本号 7 处必须一致（tauri.conf、2 个 Cargo.toml、2 个 package.json、mobile 的 package.json 与 app.json）。
