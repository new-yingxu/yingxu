# 03-API 网关（索引）

本仓库没有独立的网关进程。对外接口由 FastAPI 服务直接提供，桌面端只做同源转发与鉴权包装。

| 能力 | 位置 |
|---|---|
| REST 路由（`/v1/*`：账号、同步、Agent 会话、预设） | `04-后端业务与Agent服务/cloud/app/main.py` |
| Agent 会话 WebSocket | `04-后端业务与Agent服务/cloud/app/main.py`、`agent_graph.py` |
| 桌面端 API 客户端（24 个模块） | `02-前端多端/desktop/src/api/`，入口 `index.ts` |
| 云端身份与令牌 | `04-后端业务与Agent服务/cloud/app/auth.py`、`cloudbase_identity.py` |
| 百度网盘 OAuth 中转 | `04-后端业务与Agent服务/cloud/app/baidu_oauth.py` |
| 本机 sidecar 工具协议 | `04-后端业务与Agent服务/cloud/app/local_tool_protocol.py` |

## 路由清单来源

`04-后端业务与Agent服务/cloud/app/main.py` 是唯一真源；OpenAPI 导出在 `01-需求与架构设计/云端与Agent/openapi.json`。

## 相关测试

`04-后端业务与Agent服务/cloud/tests/` 下的 `test_account_data_http.py`、`test_agent_graph.py`、`test_baidu_oauth.py`。

改动路由必须先看 `01-需求与架构设计/团队交接/协议变更请求.md`。
