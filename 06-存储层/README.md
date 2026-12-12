# 06-存储层

| 层 | 位置 |
|---|---|
| 云端关系库 schema（22 个版本文件） | `schema/`（`schema.mysql.sql`、`schema.postgresql.sql`、`v2`~`v16` 增量） |
| ORM / 模型 | `04-后端业务与Agent服务/cloud/app/db.py`、`models.py` |
| 预设与检查点存储 | `04-后端业务与Agent服务/cloud/app/preset_store.py`、`graph_checkpoints.py`、`local_step_store.py` |
| 本机数据库（不入库） | `数据/roaming/yingxu.sqlite`、`agent.sqlite`（工作区外） |
| 部署上下文生成 | `12-本地运行/云端部署上下文/prepare_context.py` → `build/` |
| 本地 Postgres 校验 | `12-本地运行/云端部署上下文/validate_local_postgres.py` |

## 约定

- schema 版本号只增不改：新增变更写 `schema.postgresql.v<N>-<主题>.sql`，已发布的版本文件不得修改。
- MySQL 侧只有基线 `schema.mysql.sql`，增量以 PostgreSQL 为主。
- `*.sqlite`、`*.db`、`*-wal` 已在 `.gitignore` 中排除，数据库文件永远不进仓库。
