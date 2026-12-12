import os
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import Settings


class Base(DeclarativeBase):
    pass


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def build_database(settings: Settings):
    if not settings.database_url:
        return None, None
    if settings.database_url.startswith("sqlite:"):
        database_path = settings.database_url.removeprefix("sqlite:///")
        if database_path != ":memory:":
            Path(database_path).parent.mkdir(parents=True, exist_ok=True)
        engine = create_engine(
            settings.database_url,
            connect_args={"check_same_thread": False},
            pool_pre_ping=True,
        )
    else:
        # CloudBase 走 API Key 注入的短连接，默认 1/0；自建 PostgreSQL（阿里云 RDS、
        # 容器内 postgres）按 DB_POOL_SIZE / DB_MAX_OVERFLOW 放开，否则并发只有 1。
        engine = create_engine(
            settings.database_url,
            pool_pre_ping=True,
            pool_recycle=_int_env("DB_POOL_RECYCLE", 300),
            pool_size=_int_env("DB_POOL_SIZE", 1),
            max_overflow=_int_env("DB_MAX_OVERFLOW", 0),
            pool_timeout=_int_env("DB_POOL_TIMEOUT", 5),
        )
    return engine, sessionmaker(bind=engine, expire_on_commit=False)
