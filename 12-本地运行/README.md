# 12-本地运行

构建、校验与发布脚本集中在此。四个子目录职责互不重叠。

| 子目录 | 内容 |
|---|---|
| `发布脚本/` | `bump-version.sh`、`check-versions.sh`、`gen-icons.py`、`gen-latest-json.py`、`make-dmg.sh`、`render-release-notes.py` |
| `数据校验/` | raw 样本抓取与矩阵、只读卡（照片/视频）校验、媒体校验、mock 网盘服务 |
| `sidecar构建/` | `build_sidecar.py`、`verify_sidecar.py`、`scan_bundle_secrets.py` 及 3 个自测 |
| `云端部署上下文/` | CloudBase 上下文生成、函数打包/校验、SQL 校验、`scf_bootstrap`、控制台配置清单 |

## 常用命令

```sh
# 版本
./12-本地运行/发布脚本/bump-version.sh 1.1.0-rc.2
./12-本地运行/发布脚本/check-versions.sh

# 图标（需要 Pillow 与 macOS 的 iconutil）
python3 12-本地运行/发布脚本/gen-icons.py

# sidecar
python 12-本地运行/sidecar构建/build_sidecar.py --output-dir <dir> --stage-to <tauri-host>/agent-sidecar/yingxu-local-agent
python 12-本地运行/sidecar构建/scan_bundle_secrets.py <bundle>

# 云端部署上下文
python3 12-本地运行/云端部署上下文/prepare_context.py            # → build/
python3 12-本地运行/云端部署上下文/prepare_function_context.py   # → function-build/
```

## 约定

- 所有脚本从仓库根运行；`ROOT` 计算已改为向仓库根上溯两级（或 `parents[2]`）。
- 脚本里不得写入绝对路径，也不得依赖调用者当前目录。
- `gen-icons.py` 的输入是 `02-前端多端/site/assets/icon-512.png`，输出同时写 Tauri icons、官网 assets、desktop public 与 `01-需求与架构设计/品牌/预览/`。

## 本地 macOS 入口

在仓库根目录执行 `bash 12-本地运行/dev-macos.sh open` 打开现有应用，执行 `bash 12-本地运行/dev-macos.sh build` 原位构建。桌面构建缓存与本机 sidecar 资源均在本目录，应用本体在项目根目录。
