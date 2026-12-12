FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

# 构建上下文必须是仓库根（COPY 路径含 01~12 编号目录）：
#   docker build -f 04-后端业务与Agent服务/cloud/Dockerfile .
COPY 04-后端业务与Agent服务/cloud/requirements.lock ./requirements.lock
RUN pip install --no-cache-dir --requirement ./requirements.lock
COPY 04-后端业务与Agent服务/cloud/app ./app
COPY 05-中间件与通信/contracts ./contracts

EXPOSE 8080
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers"]

