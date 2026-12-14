# 05-中间件与通信

没有独立中间件进程，跨端协议以 schema 形式冻结在本目录，运行时全部是同源 HTTP / WebSocket / 本机管道。

| 能力 | 位置 |
|---|---|
| 共享协议 schema（v1，基线已冻结） | `contracts/sync-event-v1.schema.json`、`contracts/agent-proposal-v1.schema.json` |
| 协议语义与修改规则 | `contracts/README.md` |
| 协议校验位置 | 本机 Agent 侧 `04-后端业务与 Agent 服务/cloud/app/local_tool_protocol.py`（JWT + 参数校验） |
| 本机 Agent sidecar 管道 | `04-后端业务与 Agent 服务/backend/tauri-host/agent-sidecar/` + `04-后端业务与 Agent 服务/cloud/app/local_tool_protocol.py` |
| 桌面宿主 ↔ 前端通道 | Tauri IPC（`04-后端业务与 Agent 服务/backend/tauri-host/src/main.rs`） |
| 桌面端调用封装 | `02-前端多端/desktop/src/api/contracts.ts`、`tauri.ts`、`local-agent.ts` |

## 约束

- 两个 schema 是冻结基线，字段变更前先在 `01-需求与架构设计/团队交接/协议变更请求.md` 提请求，双方确认后再改。
- 服务端读取顺序：先找 `cloud/contracts/`，不存在则回退到本目录。
- sidecar 构建与校验脚本在 `12-本地运行/sidecar构建/`。
