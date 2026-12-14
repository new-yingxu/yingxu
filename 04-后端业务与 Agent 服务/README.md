# 04-后端业务与 Agent 服务

两套后端同处本目录，各自独立工具链，互不 workspace 关联。

| 子目录 | 内容 | 构建 |
|---|---|---|
| `backend/` | Rust Cargo workspace：`core/`（本地核心）+ `tauri-host/`（Tauri 宿主、IPC、sidecar 资源） | `cargo test --manifest-path 04-后端业务与 Agent 服务/backend/Cargo.toml` |
| `cloud/` | FastAPI 服务 + Agent 边界（21 个模块、10 组测试）；**当前不做云端部署，本机 Agent sidecar 仍从这里打包** | `uvicorn app.main:app --reload` |

## backend/

- `core/`：只读扫描、备份、校验、检索、网盘；33 项测试通过。
- `tauri-host/`：窗口、IPC 命令、托盘、`tauri.conf.json`、`agent-sidecar/` 资源目录。
- 两者是同一个 workspace，`tauri-host` 通过 `path = "../core"` 依赖 `core`。**整体平移安全，拆开就要改 workspace 成员路径。**

## cloud/

- 入口是 `app/local_agent_app.py`（loopback sidecar），不再有 HTTP 服务端。
- `app/local_agent_*.py`、`agent_tools.py`、`model_provider.py`：本地 Agent 运行器、白名单工具与模型接入。
- `app/model_provider.py`：模型接入（见 `07-AI 模型层/`）。
- `tests/`：pytest 组。

## 数据校验脚本

原 `backend/scripts/`（raw 样本、只读卡校验）已迁到 `12-本地运行/数据校验/`，不再随本目录发布。
