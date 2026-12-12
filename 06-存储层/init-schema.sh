#!/bin/sh
# 初始化影序云端 PostgreSQL：补角色 → 基线 → v2..v16。
#
# 两种用法：
#   1) postgres 容器首次启动（挂在 /docker-entrypoint-initdb.d/ 自动执行，
#      此时 schema 在 /schema）
#   2) 手工对已有库执行：SCHEMA_DIR=<仓库>/06-存储层/schema ./init-schema.sh
#
# 注意：这里刻意只用 POSIX sh —— postgres:alpine 里没有 bash，
# entrypoint 用 source 执行脚本时 bash 数组会直接失败。
set -eu

DB="${POSTGRES_DB:-yingxu}"
DBUSER="${POSTGRES_USER:-yingxu}"

if [ -n "${SCHEMA_DIR:-}" ]; then
  DIR="$SCHEMA_DIR"
elif [ -d /schema ]; then
  DIR=/schema
else
  DIR="$(cd "$(dirname "$0")" && pwd)/schema"
fi

apply() {
  f="$1"
  [ -f "$DIR/$f" ] || { echo "[init-schema] 缺少 $DIR/$f" >&2; exit 1; }
  echo "[init-schema] applying $f"
  psql -v ON_ERROR_STOP=1 -q --username "$DBUSER" --dbname "$DB" -f "$DIR/$f"
}

# 顺序必须显式写：文件名字符串排序会把 v10 排在 v2 前面
apply 00-roles-compat.sql
apply schema.postgresql.sql
apply schema.postgresql.v2-access.sql
apply schema.postgresql.v3-preferences-rpc.sql
apply schema.postgresql.v4-action-receipts.sql
apply schema.postgresql.v5-atomic-sync.sql
apply schema.postgresql.v6-request-fingerprint.sql
apply schema.postgresql.v7-agent-turns.sql
apply schema.postgresql.v8-session-deletion.sql
apply schema.postgresql.v9-sync-invalidations.sql
apply schema.postgresql.v10-model-requests.sql
apply schema.postgresql.v11-graph-checkpoints.sql
apply schema.postgresql.v12-presets.sql
apply schema.postgresql.v13-account-data-cleanup.sql
apply schema.postgresql.v14-sync-snapshots.sql
apply schema.postgresql.v15-local-agent-steps.sql
apply schema.postgresql.v16-atomic-action-insert.sql

VERSION="$(psql -tAq --username "$DBUSER" --dbname "$DB" -c 'SELECT max(version) FROM schema_migrations')"
echo "[init-schema] done. schema_migrations 最高版本 = ${VERSION}"
if [ "$VERSION" != "16" ]; then
  echo "[init-schema] 版本不是 16，服务 /readyz 会拒绝就绪" >&2
  exit 1
fi
