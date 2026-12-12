-- 裸 PostgreSQL 兼容层（部署到阿里云 RDS / 自建 PG 时先跑这个）。
--
-- 原始 schema 写于 CloudBase / Supabase 环境，v2~v16 里有：
--   REVOKE ALL ON ... FROM anon, authenticated, PUBLIC;
--   GRANT ... TO service_role;
-- 角色不存在时 PostgreSQL 直接报 "role does not exist"，整批迁移中断。
-- 这里只建三个 NOLOGIN 占位角色，权限语义交给数据库连接账号本身。

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END
$$;
