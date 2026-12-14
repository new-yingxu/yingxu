# 开发约定

- 唯一仓库为 `new-yingxu/yingxu`；唯一工作目录为本仓库。不创建第二份 clone、worktree 或按日期保存的应用副本。
- 本地与远端只保留 `main`。新建任何分支（含工具间接创建）前，先说明用途、名称与基线，并等用户明确确认。
- 目录按 01~12 编号归档，含义固定：01 需求与架构、02 前端多端、03 API 网关索引、04 后端业务与 Agent、05 中间件与通信、06 存储层、07 AI 模型层索引、08 测试与安全、09 CI/CD 索引、10 部署上架、11 监控运营、12 本地运行脚本。
- `.github/workflows/` 必须留在仓库根——GitHub 只识别这个位置，搬走等于 CI 失效。09 目录只写索引。
- 代码进实体目录，索引目录（03、07、09、11 以及 05/06 的非 schema 部分）不复制实现，只写「能力 → 位置」表，避免同一份代码两处维护。
- 依赖分别落在各自模块：Cargo workspace 在 `04-后端业务与 Agent 服务/backend/`，pnpm 在 `02-前端多端/desktop/` 与 `02-前端多端/mobile/`，Python 在 `04-后端业务与 Agent 服务/cloud/`。仓库根故意没有统一的 `package.json` / `Cargo.toml`。
- 跨目录硬编码路径只允许出现在两类地方：`.github/workflows/*.yml` 和 `12-本地运行/**` 的脚本。改动目录名必须同一次提交改完这两类文件，并跑 `check-versions.sh` 验证。
- `02-前端多端/desktop/dist` 被 `tauri.conf.json` 的 `build.frontendDist` 引用；移动 desktop 目录必须同步改那一行。
- `05-中间件与通信/contracts/` 是冻结基线，字段变更前先在 `01-需求与架构设计/团队交接/协议变更请求.md` 提请求。
- 快照目录（`02-前端多端/desktop-v1/`、`02-前端多端/mobile-snapshot-2026-10-31/`）只回看不修改，也不参与 CI。
- 历史文档保留原文，不改写旧稿中的旧路径；路径以各级 README 与根 README 的结构表为准。
- 修改后跑对应门禁：`cargo fmt --all --check`、`cargo clippy -p yingxu-core --all-targets -- -D warnings`、`cargo test -p yingxu-core --all-targets`、前端 `pnpm build`、云端 pytest。未通过的检查如实记录，不隐藏。

## 本地应用

根目录 `影序.app` 是唯一的应用本体。使用 `bash 12-本地运行/dev-macos.sh build` 与 `open` 原位构建和启动。仅在用户要求时另行生成发布安装包。
