# 09-容器化与 CI / CD（索引）

**注意**：GitHub Actions 只识别仓库根 `.github/workflows/`，workflow 文件无法搬到本目录，此处仅作索引。

| Workflow | 触发 | 作用 |
|---|---|---|
| `ci.yml` | PR + push 到 main | Rust fmt/clippy/test、前端 vue-tsc+build、版本一致性、站点自检 |
| `release.yml` | 推 `v*` tag 或手动 | 门禁 → macOS arm64 dmg + Windows x64 nsis → 生成 SHA256SUMS/latest.json → 上传**草稿** Release |
| `android-release.yml` | 推 `v*` tag 或手动 | expo prebuild + gradle 出 arm64 apk，上传同名 Release |
| `pages.yml` | `02-前端多端/site/**` 变更 | 官网静态站直传 GitHub Pages |

## 容器化

| 文件 | 说明 |
|---|---|
| `04-后端业务与 Agent 服务/cloud/requirements.lock` | 固定 Python 依赖（本机 Agent sidecar 打包用） |

**当前没有容器化部署**：产品方向改为「多端本地软件」，不做云端账号与托管，原先的 Dockerfile / compose / 部署手册已移除。本目录现在只负责 CI 索引。

## 路径约束

workflow 里所有 `working-directory`、`PROJECT_PATH`、`cache-dependency-path` 都写着 01~12 编号目录。**重排或再改目录名时，这 4 个文件必须同一次提交改完**，否则 CI 直接红。
