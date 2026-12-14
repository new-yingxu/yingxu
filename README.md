# 影序 YINGXU · Agent 智能影像资料管理

面向摄影师的照片导入、备份、校验、整理、检索的桌面应用。AI 定位为 L3 Agent 驱动，本地文件操作由确定性代码执行，模型只调用白名单工具。

## 仓库结构

目录按 01~12 编号组织：实体模块放代码，索引模块只写「能力 → 位置」表。

| 目录 | 内容 | 状态 |
|---|---|---|
| `01-需求与架构设计/` | 功能/技术框架、协作交接、品牌、桌面与移动端文档 | 见 [`01/README.md`](01-需求与架构设计/README.md) |
| `02-前端多端/` | `desktop/`（Vue3 V2）、`desktop-v1/`（快照）、`mobile/`（Expo）、`mobile-snapshot-2026-10-31/`（快照）、`site/`（官网） | 见 [`02/README.md`](02-前端多端/README.md) |
| `03-API 网关/` | 索引：本机 IPC 契约在 `04` 的 `tauri-host`，无 HTTP 服务端 | — |
| `04-后端业务与 Agent 服务/` | `backend/`（Rust core + tauri-host）、`cloud/`（FastAPI + Agent） | **33 项 Rust 测试通过**；云端 11 个 REST 路由 + WS |
| `05-中间件与通信/` | `contracts/`：桌面 ↔ 云端共享协议 schema（v1，冻结） | 改动需提协议变更请求 |
| `06-存储层/` | `schema/`：22 个 SQL 版本文件 | 版本只增不改 |
| `07-AI 模型层/` | 索引：模型接入、Agent 图、Ollama 引导、授权确认 | — |
| `08-测试与安全加固/` | 索引 + `qa/` 隔离验收配置 | 见 [`08/README.md`](08-测试与安全加固/README.md) |
| `09-容器化与 CI／CD/` | 索引：4 个 workflow（必须留在仓库根） | 见 [`09/README.md`](<09-容器化与 CI／CD/README.md>) |
| `10-部署上架/` | `发布手册/`、`安装包留档/` | 最新 `v1.1.0-rc.1` |
| `11-监控运营与迭代/` | 索引：版本检查、更新清单、变更日志 | 无 APM |
| `12-本地运行/` | `发布脚本/`、`数据校验/`、`sidecar构建/`、`云端部署上下文/` | 见 [`12/README.md`](12-本地运行/README.md) |

## 快速开始

```sh
# 本地核心（macOS 需指定 SDK，系统默认 27 与当前链接器不兼容）
SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk \
  cargo test --manifest-path 04-后端业务与 Agent 服务/backend/Cargo.toml

# 前端
cd 02-前端多端/desktop && pnpm install && pnpm dev     # http://127.0.0.1:5173

# 云端（开发态，需显式 dev token；生产不接受开发认证）
cd 04-后端业务与 Agent 服务/cloud && pip install -r requirements.txt
APP_ENV=development AUTH_MODE=dev DEV_AUTH_TOKEN=xxx \
  DATABASE_URL=sqlite:///./dev.db uvicorn app.main:app --reload

# 桌面打包（Tauri 读取 02-前端多端/desktop/dist）
cd 04-后端业务与 Agent 服务/backend/tauri-host && npx tauri build

# 生成 CloudBase 部署上下文
python3 12-本地运行/云端部署上下文/prepare_context.py          # → build/
python3 12-本地运行/云端部署上下文/prepare_function_context.py # → function-build/
```

## 环境

- CloudBase 环境：`yingxu-dev` / `yingxu-dev-d8gowpye17ee27a61`（体验版，到期 2027-04-25）
- 本机尚无 `tcb` CLI / Docker / 腾讯云密钥，真实部署前需先配置

## 边界

- 原片不进影序云端；只同步任务摘要、对话和可关闭的缩略图/路径
- 备份必须完全离线可跑；云端不可用不阻断本地复制与校验
- Agent 只生成提议，写操作需桌面端本地二次确认
- 每项目标结果独立，部分成功不得显示为全成功

## 开发约定

见 [`AGENTS.md`](AGENTS.md)：唯一 main、目录职责、路径改动必须同一次提交改完 workflow 与脚本。
