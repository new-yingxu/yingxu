#!/usr/bin/env bash
# 初始化影序云端 PostgreSQL：补角色 → 基线 → v2..v16 增量。
# 两种用法：
#   1) postgres 容器首次启动（挂到 /docker-entrypoint-initdb.d/ 自动执行）
#   2) 手工对阿里云 RDS 执行：DATABASE_URL/psql 参数自行设置后 SCHEMA_DIR=<本目录> 运行
set -euo pipefail

DB="${POSTGRES_DB:-yingxu}"
DBUSER="${POSTGRES_USER:-yingxu}"
SCHEMA_DIR="${SCHEMA_DIR:-$(cd "$(dirname "$0")" && pwd)/schema}"

# 顺序必须显式写：字符串排序会把 v10 排在 v2 前面
ORDER=(
  "00-roles-compat.sql"
  "schema.postgresql.sql"
  "schema.postgresql.v2-access.sql"
  "schema.postgresql.v3-preferences-rpc.sql"
  "schema.postgresql.v4-action-receipts.sql"
  "schema.postgresql.v5-atomic-sync.sql"
  "schema.postgresql.v6-request-fingerprint.sql"
  "schema.postgresql.v7-agent-turns.sql"
  "schema.postgresql.v8-session-deletion.sql"
  "schema.postgresql.v9-sync-invalidations.sql"
  "schema.postgresql.v10-model-requests.sql"
  "schema.postgresql.v11-graph-checkpoints.sql"
  "schema.postgresql.v12-presets.sql"
  "schema.postgresql.v13-account-data-cleanup.sql"
  "schema.postgresql.v14-sync-snapshots.sql"
  "schema.postgresql.v15-local-agent-steps.sql"
  "schema.postgresql.v16-atomic-action-insert.sql"
)

for f in "${ORDER[@]}"; do
  [ -f "$SCHEMA_DIR/$f" ] || { echo "[init-schema] 缺少 $SCHEMA_DIR/$f" >&2; exit 1; }
  echo "[init-schema] applying $f"
  psql -v ON_ERROR_STOP=1 -q --username "$DBUSER" --dbname "$DB" -f "$SCHEMA_DIR/$f"
done

VERSION=$(psql -tAq --username "$DBUSER" --dbname "$DB" -c 'SELECT max(version) FROM schema_migrations')
echo "[init-schema] done. schema_migrations 最高版本 = ${VERSION}"
if [ "$VERSION" != "16" ]; then
  echo "[init-schema] 版本不是 16，服务 /readyz 会拒绝就绪" >&2
  exit 1
fi
