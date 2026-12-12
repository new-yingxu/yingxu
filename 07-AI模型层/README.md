# 07-AI 模型层（索引）

没有独立模型服务进程。模型调用统一走云端 `model_provider.py`，本机 Agent 走 sidecar，桌面端只负责授权与展示。

| 能力 | 位置 |
|---|---|
| 模型接入与凭据解析 | `04-后端业务与Agent服务/cloud/app/model_provider.py` |
| Agent 图与白名单工具 | `04-后端业务与Agent服务/cloud/app/agent_graph.py`、`agent_tools.py` |
| 本机 Agent 运行器 | `04-后端业务与Agent服务/cloud/app/local_agent_runner.py`、`local_agent_app.py`、`local_turn_service.py` |
| 检查点持久化 | `04-后端业务与Agent服务/cloud/app/graph_checkpoints.py`、`local_step_store.py` |
| 本机 Ollama 引导 | `02-前端多端/desktop/src/components/OllamaOnboarding.vue`、`src/api/ollama-onboarding.ts` |
| 模型授权确认 | `02-前端多端/desktop/src/components/ModelConsent.vue`、`src/api/model-consent.ts` |
| 云端模型设置 | `02-前端多端/desktop/src/components/CloudModelSettings.vue` |
| 本机 sidecar 构建 | `12-本地运行/sidecar构建/build_sidecar.py` |

## 边界

- 模型只生成提议（`agent-proposal-v1`），写操作必须由桌面端本地二次确认后执行。
- 账号级模型凭据存在 `preset_store.py`，不下发到前端。

新增模型能力建议落在本目录并在 `04-后端业务与Agent服务/cloud/requirements.txt` 登记依赖。
