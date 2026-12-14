# 03-API 网关（索引）

**本产品不做云端，没有 HTTP 服务端，也没有 API 网关。**

客户端与后端之间的唯一接口是**桌面宿主进程的 IPC 契约**，运行在本机。

| 能力 | 位置 |
|---|---|
| Tauri IPC 命令（前端调用入口） | `04-后端业务与 Agent 服务/backend/tauri-host/src/main.rs` |
| 本地核心对外接口（IPC 语义） | `01-需求与架构设计/桌面端/本地后端-API-v1.md` |
| 前端调用封装 | `02-前端多端/desktop/src/api/tauri.ts`、`index.ts` |
| 本机 Agent sidecar 的 loopback 接口 | `04-后端业务与 Agent 服务/cloud/app/local_agent_app.py`（127.0.0.1 + 进程内 bearer token） |
| Agent 工具协议 | `04-后端业务与 Agent 服务/cloud/app/local_tool_protocol.py` |

## 历史说明

原 FastAPI 云端服务（`app/main.py` 的 `/v1/*` 路由、CloudBase 网关、WebSocket 会话）已于 2026-12-13 随「只做多端本地软件」的产品方向一并移除。

改动 IPC 契约前，先看 `01-需求与架构设计/团队交接/协议变更请求.md`。
