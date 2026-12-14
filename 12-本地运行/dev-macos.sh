#!/usr/bin/env bash
# 在同一个固定应用路径上迭代，不生成安装包。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/影序.app"
HOST="$ROOT/04-后端业务与 Agent 服务/backend/tauri-host"
TARGET="$ROOT/12-本地运行/构建产物/影序桌面"
AGENT="$ROOT/12-本地运行/依赖/原生桌面资源/agent-sidecar/yingxu-local-agent"
case "${1:-build}" in
  open)
    [[ -d "$APP" ]] || { echo "应用尚不存在，请先构建。" >&2; exit 1; }
    exec open "$APP"
    ;;
  build)
    [[ "$(uname -m)" == arm64 ]] || { echo "此入口用于 Apple Silicon Mac。" >&2; exit 1; }
    if pgrep -f '^.*/影序.app/Contents/MacOS/yingxu-desktop-host' >/dev/null; then
      echo "请先退出正在运行的影序，再覆盖构建。" >&2
      exit 1
    fi
    if [[ -z "${SDKROOT:-}" && -d /Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk ]]; then
      export SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
    fi
    # createUpdaterArtifacts 已开启：没有私钥就出不了签名更新包，构建会直接失败。
    # 私钥放在已 gitignore 的 12-本地运行/配置/updater/，CI 用 TAURI_SIGNING_PRIVATE_KEY secret。
    SIGN_KEY="$ROOT/12-本地运行/配置/updater/yingxu-updater.key"
    if [[ -f "$SIGN_KEY" && -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]]; then
      export TAURI_SIGNING_PRIVATE_KEY="$SIGN_KEY"
      export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="${TAURI_SIGNING_PRIVATE_KEY_PASSWORD:-}"
    fi
    [[ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" ]] || {
      echo "缺少更新签名私钥（$SIGN_KEY），无法生成可自动更新的安装包。" >&2
      exit 1
    }
    cd "$ROOT/02-前端多端/desktop"
    pnpm build
    cd "$HOST"
    # 固定输出位置，避免环境变量导致生成另一份本体。
    export CARGO_TARGET_DIR="$TARGET"
    [[ -x "$AGENT/yingxu-local-agent" ]] || {
      echo "缺少 Mac Agent 资源：$AGENT" >&2
      exit 1
    }
    # 内置百度网盘应用凭证：有真实配置文件就用它，没有则用仓库占位文件（空值=未内置）。
    BAIDU_CONF="$ROOT/12-本地运行/配置/baidu-app.json"
    [[ -f "$BAIDU_CONF" ]] || BAIDU_CONF="$HOST/baidu-app.json"
    config="$(python3 -c 'import json,sys; print(json.dumps({"bundle":{"resources":{sys.argv[1]+"/":"agent-sidecar/yingxu-local-agent/",sys.argv[2]:"baidu-app.json"}}}))' "$AGENT" "$BAIDU_CONF")"
    pnpm dlx @tauri-apps/cli@2.12.4 build --target aarch64-apple-darwin --bundles app \
      --config "$config"
    built="$TARGET/aarch64-apple-darwin/release/bundle/macos/影序.app"
    codesign --verify --deep --strict "$built"
    # 新包签名校验后再替换根目录本体，替换失败时恢复旧版。
    if [[ -d "$APP" ]]; then
      backup="$(mktemp -d "$TARGET/.previous-app.XXXXXX")"
      mv "$APP" "$backup/影序.app"
      if ! mv "$built" "$APP"; then
        mv "$backup/影序.app" "$APP"
        rmdir "$backup"
        exit 1
      fi
      rm -rf -- "$backup"
    else
      mv "$built" "$APP"
    fi
    echo "已更新唯一软件本体：$APP"
    ;;
  *) echo "用法：bash 12-本地运行/dev-macos.sh [build|open]" >&2; exit 2 ;;
esac
