# 08-测试与安全加固

测试代码随各自模块留在原处，本目录放隔离验收配置与运行索引。

| 层 | 位置 | 规模 |
|---|---|---|
| Rust 单元与集成 | `04-后端业务与 Agent 服务/backend/core/tests/` | 33 项（21 集成 + 6 media + 6 api/delivery） |
| 云端 pytest | `04-后端业务与 Agent 服务/cloud/tests/` | 10 组（账号、同步、Agent、OAuth、身份） |
| 前端回归 | `02-前端多端/desktop/tests/*.mjs`，由 `package.json` 的 `verify:*` 驱动 | local-agent / native-adapter / ui-regressions / cloudbase-auth |
| 移动端 | `02-前端多端/mobile/tests/*.test.cjs` | `node --test` |
| 隔离验收配置 | `qa/qa-isolated.config.json` | 独立 identifier 的本机验收实例 |
| sidecar 自测 | `12-本地运行/sidecar构建/test_*.py` | 构建、校验、凭据扫描 |

## 证据目录

运行产物留在各自模块内，不合并：

- `04-后端业务与 Agent 服务/backend/evidence/`（card 校验、core build/clippy 日志）
- `04-后端业务与 Agent 服务/cloud/evidence/`
- `02-前端多端/desktop/evidence/`（`verify:*` 输出的 SSR 模块）

## 安全相关

- 凭据扫描：`12-本地运行/sidecar构建/scan_bundle_secrets.py`，打包前必须对 sidecar 产物跑一遍。
- 常量：原片不进云端；Agent 只出提议；每项目标结果独立，部分成功不得显示为全成功。

```sh
# 空跑全部后端门禁
cargo fmt --all --check
cargo clippy -p yingxu-core --all-targets -- -D warnings
cargo test -p yingxu-core --all-targets
```
