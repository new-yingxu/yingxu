FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

# 运行用户不带 root 权限
RUN groupadd --system yingxu \
    && useradd --system --gid yingxu --home-dir /app --shell /usr/sbin/nologin yingxu

# 构建上下文必须是仓库根（COPY 路径含 01~12 编号目录）：
#   docker build -f 04-后端业务与Agent服务/cloud/Dockerfile -t yingxu-cloud:<tag> .
# 用 linux.lock（uv 以 x86_64-manylinux2014 平台编译，含 greenlet），
# 通用 lock 是本地开发用的，两者包集合不同。
COPY 04-后端业务与Agent服务/cloud/requirements.linux.lock ./requirements.lock
RUN pip install --no-cache-dir --requirement ./requirements.lock

COPY --chown=yingxu:yingxu 04-后端业务与Agent服务/cloud/app ./app
COPY --chown=yingxu:yingxu 05-中间件与通信/contracts ./contracts

USER yingxu

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=25s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)"

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips=*"]
