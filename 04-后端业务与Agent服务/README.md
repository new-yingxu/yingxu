# 04-后端业务与 Agent 服务

两套后端同处本目录，各自独立工具链，互不 workspace 关联。

| 子目录 | 内容 | 构建 |
|---|---|---|
| `backend/` | Rust Cargo workspace：`core/`（本地核心）+ `tauri-host/`（Tauri 宿主、IPC、sidecar 资源） | `cargo test --manifest-path 04-后端业务与Agent服务/backend/Cargo.toml` |
| `cloud/` | FastAPI 云端服务 + Agent 边界（21 个模块、10 组测试、Dockerfile） | `uvicorn app.main:app --reload` |

## backend/

- `core/`：只读扫描、备份、校验、检索、网盘；33 项测试通过。
- `tauri-host/`：窗口、IPC 命令、托盘、`tauri.conf.json`、`agent-sidecar/` 资源目录。
- 两者是同一个 workspace，`tauri-host` 通过 `path = "../core"` 依赖 `core`。**整体平移安全，拆开就要改 workspace 成员路径。**

## cloud/

- `app/main.py`：路由与启动；`CONTRACTS_DIR` 回退到 `05-中间件与通信/contracts/`。
- `app/agent_graph.py`、`agent_tools.py`、`local_agent_*.py`：Agent 图、白名单工具与本地端协议。
- `app/model_provider.py`：模型接入（见 `07-AI模型层/`）。
- `tests/`：pytest 组。
- `Dockerfile` 的构建上下文是**仓库根**：`docker build -f 04-后端业务与Agent服务/cloud/Dockerfile .`

## 数据校验脚本

原 `backend/scripts/`（raw 样本、只读卡校验）已迁到 `12-本地运行/数据校验/`，不再随本目录发布。
