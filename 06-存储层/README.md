# 06-存储层

产品运行时只有**本机 SQLite**；`schema/` 里的历史 PostgreSQL 定义保留作参考，当前不参与任何部署。

| 层 | 位置 |
|---|---|
| 本机数据库（运行时） | `数据/roaming/yingxu.sqlite`、`agent.sqlite`（工作区外，不入库） |
| 建表方式 | SQLAlchemy `Base.metadata.create_all`，见 `04-后端业务与 Agent 服务/cloud/app/local_agent_app.py` |
| ORM / 模型 | `04-后端业务与 Agent 服务/cloud/app/db.py`、`models.py` |
| 检查点与步骤存储 | `04-后端业务与 Agent 服务/cloud/app/graph_checkpoints.py`、`local_step_store.py` |
| 历史云端 schema（参考） | `schema/`（`schema.mysql.sql`、`schema.postgresql.sql`、`v2`~`v16`） |

## 约定

- `*.sqlite`、`*.db`、`*-wal` 已在 `.gitignore` 中排除，数据库文件永远不进仓库。
- 本机库由 sidecar 启动时自动建表，不需要手工迁移。
- `schema/` 是 2026-12-13 停止云端部署前的历史资产：版本号只增不改；如果将来恢复服务端，按 `schema.postgresql.sql` → `v2`~`v16` 顺序应用，并先补齐 `anon` / `authenticated` / `service_role` 角色。
