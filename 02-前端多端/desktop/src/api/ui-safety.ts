import type { ModelProviderConfig, NamePreset } from "./contracts";

export function agentModelSelection(config: ModelProviderConfig | null): string {
  if (!config) return "";
  return config.configured && config.provider !== "ollama"
    ? `cloud:${config.provider}:${config.model}`
    : `local:${config.localModel || config.model}`;
}

export function agentModelDisplayLabel(config: ModelProviderConfig | null): string {
  if (!config) return "读取模型…";
  if (config.configured && config.provider !== "ollama") {
    return `云端 · ${config.provider === "deepseek" ? "DeepSeek" : "通义千问"} · ${config.model}`;
  }
  return `本机 · ${config.localModel || config.model}`;
}

export function canSendAgent(
  config: ModelProviderConfig | null,
  selectedModel = "",
  installedLocalModels: readonly string[] = [],
): boolean {
  if (config?.configured && config.provider !== "ollama") {
    return selectedModel === `cloud:${config.provider}:${config.model}`;
  }
  return selectedModel.startsWith("local:") && installedLocalModels.includes(selectedModel.slice("local:".length));
}

export function presetDisplayName(preset: NamePreset, index: number, all: NamePreset[]): string {
  const name = preset.name.trim();
  const suffix = `#${index + 1}`;
  const duplicate = name && all.filter((item) => item.name.trim() === name).length > 1;
  if (name && name !== "新建预设" && !duplicate) return name;
  if (duplicate) return `${name} · ${suffix}`;
  return `未命名预设 · ${suffix}`;
}

export function friendlyUiError(error: unknown): string | null {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "USER_CANCELLED") {
    const message = error instanceof Error ? error.message : "";
    return message.includes("目录选择") ? "已取消目录选择，尚未开始扫描。" : "已取消操作，未执行更改。";
  }
  if (code === "REPORT_NOT_READY") return "当前任务尚未生成报告，请在任务完成后再查看。";
  return null;
}

/** 面向用户的中文错误提示；绝不直接展示内部英文错误码、英文异常信息或素材编号。 */
const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  VERIFIED_REPLICA_REQUIRED: "所选素材还没有完成校验的备份副本，请先完成备份后再生成交付包。",
  DUPLICATE_SELECTION: "所选素材中有重复项，请重新选择。",
  INVALID_DELIVERY: "交付包设置无效，请检查交付包名称和所选素材。",
  DELIVERY_ARCHIVE_FAILED: "生成交付压缩包失败，请检查磁盘空间和目录权限后重试。",
  DELIVERY_CHANGED: "交付素材在生成过程中发生变化，请重新扫描后再试。",
  METADATA_CONFLICT: "目标目录中已有同名交付文件，请更换目标目录后再试。",
  INSUFFICIENT_SPACE: "目标磁盘空间不足，请清理空间后再试。",
  INVALID_NAME: "名称不能为空或过长，请修改后重试。",
  INVALID_FILENAME: "文件名无效，请修改后重试。",
  INVALID_FILE_NAME: "文件名无效，请修改后重试。",
  CONFIRMATION_REQUIRED: "请先确认本次操作内容。",
  CONFIRMATION_EXPIRED: "确认已失效，请重新操作。",
  CONFIRMATION_ALREADY_USED: "确认已使用，请重新操作。",
  IDEMPOTENCY_CONFLICT: "该操作已提交过不同内容，请刷新后重试。",
  IDEMPOTENCY_KEY_REQUIRED: "操作缺少必要标识，请重试。",
  UNKNOWN_METHOD: "当前版本不支持该操作，请更新应用后再试。",
  UNSUPPORTED_PROTOCOL: "应用与本地服务版本不一致，请重启应用。",
  INVALID_REQUEST: "请求内容无效，请重试。",
  INVALID_PARAMS: "请求参数无效，请检查输入后重试。",
  INVALID_REQUEST_ID: "请求标识无效，请重试。",
  REQUEST_TOO_LARGE: "请求内容过大，请缩小范围后重试。",
  UNKNOWN_SETTING: "设置内容无效，请恢复默认值后重试。",
  INVALID_SETTINGS: "设置内容无效，请恢复默认值后重试。",
  INVALID_SETTING_RANGE: "设置数值超出允许范围，请调整后重试。",
  INVALID_SETTING_TYPE: "设置类型无效，请恢复默认值后重试。",
  INVALID_THEME: "主题设置无效，请恢复默认值后重试。",
  INVALID_CONFLICT_POLICY: "同名文件策略无效，请重新选择。",
  NOT_FOUND: "找不到对应的素材，请重新扫描素材库。",
  MEDIA_NOT_FOUND: "找不到对应的素材，请重新扫描素材库。",
  INVALID_MEDIA_ID: "找不到对应的素材，请重新扫描素材库。",
  MISSING_CHECKSUM: "素材缺少校验信息，请重新扫描并备份。",
  INVALID_JOB_ID: "找不到对应的任务，请刷新任务列表后重试。",
  INVALID_TASK_ID: "找不到对应的任务，请刷新任务列表后重试。",
  SELECTION_NOT_FOUND: "找不到所选文件，请刷新后重试。",
  SOURCE_CHANGED: "素材在操作期间发生变化，请重新扫描并校验后再试。",
  FILE_CHANGED: "素材在操作期间发生变化，请重新扫描并校验后再试。",
  MEDIA_INDEX_CHANGED: "素材索引已变化，请重新扫描后再试。",
  EXPECTED_CHECKSUM_MISMATCH: "素材校验结果不一致，请重新扫描并备份。",
  LOCAL_HASH_MISMATCH: "本地备份副本发生变化，已停止操作。",
  CHECKSUM_MISMATCH: "文件校验结果不一致，原文件已保留。",
  TARGET_CHANGED: "目标在操作期间发生变化，请重新扫描后再试。",
  DESTINATION_CHANGED: "目标目录身份已变化，请重新选择目录。",
  ROOT_CHANGED: "来源或目标磁盘已变化，请重新扫描后再试。",
  REPLICA_DAMAGED: "备份副本已损坏或发生变化，请重新备份后再试。",
  RECOVERY_CHANGED: "可恢复文件发生变化，请重新检查后再试。",
  PLAN_EXPIRED: "预检结果已过期，请重新扫描并确认。",
  EMPTY_SOURCE: "来源中没有可处理的文件。",
  INVALID_SOURCE: "所选文件或目录无效，请重新选择。",
  INVALID_DESTINATION: "目标目录无效，请重新选择。",
  NOT_DIRECTORY: "所选位置不是有效目录，请重新选择。",
  NOT_REGULAR_FILE: "所选文件不是普通文件，无法处理。",
  INVALID_LOCAL_DIRECTORY: "所选目录无效，请重新选择。",
  DIRECTORY_GRANT_REQUIRED: "目录授权已失效，请重新选择目录。",
  DESTINATION_GRANT_REQUIRED: "目标目录授权已失效，请重新选择目录。",
  LOCAL_PATH_REQUIRED: "请选择本机或移动磁盘中的路径，不支持网络位置。",
  NETWORK_TARGET_UNSUPPORTED: "不支持使用网络映射盘作为目标。",
  PERMISSION_DENIED: "当前窗口没有执行该操作的权限，请在主界面重试。",
  UNSAFE_PATH: "素材路径不安全，已拒绝操作。",
  UNSAFE_MEDIA_PATH: "素材路径不安全或已变化，已拒绝操作。",
  UNSAFE_MEDIA_FILE: "素材不是普通文件或包含符号链接，已拒绝操作。",
  UNSAFE_MEDIA_NAME: "素材名称无效，已拒绝操作。",
  UNSAFE_QUARANTINE_PATH: "隔离目录路径不安全，已拒绝操作。",
  SYMLINK_REJECTED: "检测到符号链接，已拒绝操作。",
  OVERLAPPING_PATHS: "来源与目标目录不能相同或相互包含，请重新选择。",
  SAME_DESTINATION: "目标不能与来源相同，请重新选择。",
  APP_DATA_OVERLAP: "不能选择应用数据目录，请重新选择。",
  TARGET_EXISTS: "目标位置已存在同名文件，请更换位置或名称。",
  TOO_MANY_CONFLICTS: "目标目录中同名文件过多，请更换目录后再试。",
  FILE_TOO_LARGE: "文件过大，无法处理。",
  SIZE_OVERFLOW: "文件总大小超出支持范围。",
  IO_NOT_FOUND: "找不到目标文件，请检查文件是否仍在原位置。",
  IO_PERMISSION_DENIED: "没有读写该位置的权限，请检查目录权限。",
  IO_ALREADY_EXISTS: "目标位置已存在同名文件。",
  IO_ERROR: "读写文件失败，请检查磁盘状态后重试。",
  DATABASE_ERROR: "本地数据读写失败，请重启应用后重试。",
  DATABASE_CORRUPT: "本地数据异常，请重启应用或联系支持。",
  DATABASE_VERSION_NEWER: "本地数据版本高于当前应用，请更新应用。",
  STATE_UNAVAILABLE: "本地状态暂不可用，请稍后重试。",
  BACKGROUND_TASK_FAILED: "后台任务处理失败，请稍后重试。",
  APP_DATA_DIR_FAILED: "无法打开本地数据目录，请检查权限后重启应用。",
  HOME_DIR_FAILED: "无法打开用户目录，请检查权限后重启应用。",
  LOCAL_AGENT_KEYSTORE_UNAVAILABLE: "无法保存本机智能助手凭据，请检查目录权限后重启应用。",
  MODEL_KEYSTORE_UNAVAILABLE: "无法保存模型凭据，请检查目录权限后重启应用。",
  CREDENTIAL_STORE_FAILED: "凭据保存失败，请检查系统凭据库后重试。",
  CREDENTIAL_STORE_UNAVAILABLE: "系统凭据库不可用，请检查权限后重试。",
  KEYCHAIN_LOCKED: "系统凭据库已锁定，请解锁后重试。",
  TRANSFER_REQUIRES_VERIFY: "转移操作必须开启校验。",
  TRANSFER_NOT_VERIFIED: "转移任务尚未完成校验，暂不能移除来源。",
  NOTHING_TO_REMOVE: "没有可移除的来源文件。",
  ACTION_EXPIRED: "操作预览已过期，请重新发起。",
  ACTION_NOT_FOUND: "操作预览已失效，请重新发起。",
  ACTION_ALREADY_USED: "操作预览已使用，请重新发起。",
  DUPLICATE_ACTION_ID: "操作编号重复，请重新发起。",
  INVALID_ACTION_ID: "操作编号无效，请重新发起。",
  INVALID_ACTION_PREVIEW: "操作预览无效，请重新检查。",
  PHOTO_REQUIRED: "当前操作只支持照片文件。",
  RAW_REQUIRED: "当前操作只支持相机原始格式文件。",
  VIDEO_REQUIRED: "当前操作只支持视频文件。",
  ANALYZE_UNSUPPORTED: "该文件类型暂不支持分析。",
  RAW_UNSUPPORTED: "该相机原始格式暂不支持预览。",
  RAW_PREVIEW_NOT_FOUND: "未找到可用的内嵌预览图。",
  RAW_PREVIEW_DECODE_FAILED: "内嵌预览图解析失败。",
  DECODE_LIMIT: "图片数据过大，无法解析。",
  THUMBNAIL_ENCODE_FAILED: "缩略图生成失败，请重新扫描该素材。",
  THUMBNAIL_TOO_LARGE: "缩略图过大，无法保存。",
  STALE_THUMBNAIL: "素材已变化，请重新分析。",
  VIDEO_CONTAINER_UNSUPPORTED: "当前只支持常见视频封装格式。",
  VIDEO_MOOV_MISSING: "视频文件不完整，无法解析。",
  VIDEO_MOOV_TOO_LARGE: "视频索引区域过大，无法解析。",
  VIDEO_UNREADABLE: "无法读取视频文件。",
  QUARANTINE_ACTION_NOT_FOUND: "隔离操作预览已失效，请重新发起。",
  QUARANTINE_ACTION_USED: "隔离操作预览已使用。",
  QUARANTINE_CANDIDATE_REQUIRED: "只有待复核素材可以放入隔离区。",
  QUARANTINE_COPY_CHANGED: "隔离副本已变化，请重新检查。",
  QUARANTINE_ITEM_NOT_FOUND: "找不到对应的隔离副本。",
  QUARANTINE_STATE_INVALID: "该副本当前不能移入系统废纸篓。",
  OS_OPEN_FAILED: "系统未能打开该素材，请稍后重试。",
  NATIVE_OPENER_REQUIRED: "当前版本暂不支持直接打开素材。",
  SYSTEM_TRASH_FAILED: "系统废纸篓操作失败，请稍后重试。",
  SYSTEM_TRASH_OPEN_FAILED: "无法打开系统废纸篓，请稍后重试。",
  REPORT_NOT_READY: "当前任务还没有可用的报告，请完成任务后再查看。",
  INVALID_REPORT_FORMAT: "报告格式无效，请重新生成。",
  INVALID_REVIEW: "复核内容无效，请检查后重试。",
  INVALID_TARGETS: "请选择一至八个本地目标目录。",
  INVALID_PAGE: "分页参数无效，请重新加载。",
  INVALID_FILTER: "筛选条件无效，请重新筛选。",
  DEFAULT_PRESET_REQUIRED: "请先设置另一个默认预设。",
  INVALID_PRESET: "预设内容无效，请检查命名规则。",
  NAMING_VALUE_REQUIRED: "请填写完整的命名内容。",
  ACTIVE_JOBS_EXIST: "请先处理正在进行的任务。",
  WORKER_ALREADY_RUNNING: "已有后台服务在运行，请重启应用后再试。",
  NETDISK_NOT_APPROVED: "百度网盘应用凭证未配置，暂时无法连接网盘。",
  NETDISK_AUTH_EXPIRED: "百度网盘授权已过期，请重新授权。",
  NETDISK_AUTH_FAILED: "百度网盘授权失败，请重新授权后再试。",
  NETDISK_AUTH_MISMATCH: "百度网盘授权信息不一致，请重新授权。",
  NETDISK_AUTH_PENDING: "正在等待百度网盘授权，请在浏览器中完成授权。",
  NETDISK_AUTH_TIMEOUT: "等待授权超时，请重新发起授权。",
  NETDISK_BAD_RESPONSE: "百度网盘返回数据异常，请稍后重试。",
  NETDISK_BAD_URL: "百度网盘授权地址无效，请重新发起授权。",
  NETDISK_CANCELLED: "上传任务已取消。",
  NETDISK_CONNECT_FAILED: "连接百度网盘失败，请检查网络后重试。",
  NETDISK_PATH_INVALID: "网盘目录或文件名无效，请重新选择。",
  NETDISK_PROVIDER_UNKNOWN: "不支持该网盘服务。",
  NETDISK_QUOTA_EXCEEDED: "百度网盘空间不足，请清理网盘后重试。",
  NETDISK_REDIRECT_INVALID: "授权回调地址无效，请重新发起授权。",
  NETDISK_REMOTE_ERROR: "百度网盘服务暂时不可用，请稍后重试。",
  NETDISK_TLS_FAILED: "安全连接失败，请检查网络或系统时间后重试。",
  NETDISK_UPLOAD_FAILED: "上传到百度网盘失败，请稍后重试。",
  NETDISK_ALREADY_COMPLETED: "该上传任务已经完成。",
  BAIDU_ALREADY_COMPLETED: "该上传任务已经完成。",
  BAIDU_COMMIT_UNCERTAIN: "上传合并结果尚未确定，请点击核对结果。",
  BAIDU_HTTP_ERROR: "百度网盘服务暂时不可用，请稍后重试。",
  BAIDU_INVALID_APP_FOLDER: "百度网盘应用目录无效，请重新授权。",
  BAIDU_INVALID_FILENAME: "文件名无效，请重新选择文件。",
  BAIDU_INVALID_REQUEST: "百度网盘请求无效，请重试。",
  BAIDU_INVALID_RESPONSE: "百度网盘返回数据异常，请稍后重试。",
  BAIDU_INVALID_TASK: "上传任务无效，请重新创建。",
  BAIDU_NETWORK_UNAVAILABLE: "网络连接未完成，可稍后继续上传。",
  BAIDU_NOT_AUTHORIZED: "尚未授权百度网盘，请先完成授权。",
  BAIDU_PERMISSION_DENIED: "百度网盘应用权限不足，请检查授权范围。",
  BAIDU_PROVIDER_ERROR: "百度网盘服务暂时不可用，请稍后重试。",
  BAIDU_REMOTE_HASH_MISMATCH: "网盘文件校验结果不一致，请核对远端文件。",
  BAIDU_TASK_BUSY: "上传任务正在处理中，请稍后查看。",
  BAIDU_TASK_CONFLICT: "上传任务状态冲突，请刷新后重试。",
  BAIDU_TASK_NOT_FOUND: "找不到对应的上传任务，请刷新后重试。",
  BAIDU_TOKEN_EXPIRED: "百度授权已过期，请重新授权后继续。",
  MODEL_CONFIGURATION_MISSING: "尚未配置可用的模型，请先在偏好设置中完成配置。",
  MODEL_CONFIGURATION_INVALID: "模型配置无效，请重新检查并保存。",
  MODEL_CONFIGURATION_CHANGED: "模型配置已变化，请重新核对后重试。",
  INVALID_MODEL_CONFIGURATION: "模型名称或密钥格式无效，请检查后重试。",
  INVALID_MODEL_ACTION: "模型配置操作无效，请刷新后重试。",
  MODEL_CONSENT_REQUIRED: "请先确认本次发送内容。",
  MODEL_NOT_CONFIGURED: "尚未配置可用的模型，请先在偏好设置中完成配置。",
  MODEL_NOT_INSTALLED: "本机模型尚未安装，请安装后重试。",
  OLLAMA_UNAVAILABLE: "本机模型服务未运行，请启动后重试。",
  LOCAL_AGENT_SIDECAR_MISSING: "本机智能助手组件尚未安装，请重新安装应用。",
  LOCAL_AGENT_UNAVAILABLE: "本机智能助手服务暂不可用，请重启应用后再试。",
  LOCAL_AGENT_START_FAILED: "本机智能助手启动失败，请重启应用后再试。",
  LOCAL_AGENT_START_TIMEOUT: "本机智能助手启动超时，请重启应用后再试。",
  LOCAL_AGENT_STATE_UNAVAILABLE: "本机智能助手状态不可用，请稍后重试。",
  LOCAL_AGENT_STATUS_TIMEOUT: "读取本机智能助手状态超时，请稍后重试。",
  LOCAL_AGENT_REQUEST_REJECTED: "本机智能助手暂时无法处理本次请求，请稍后重试。",
  LOCAL_AGENT_INVALID_RESPONSE: "本机智能助手返回数据异常，请稍后重试。",
  LOCAL_AGENT_RESPONSE_TOO_LARGE: "本机智能助手返回内容过大，请缩小范围后重试。",
  LOCAL_AGENT_CONTRACT_MISMATCH: "本机智能助手返回数据异常，请稍后重试。",
  LOCAL_AGENT_TURN_UNCONFIRMED: "本轮请求状态未确认，请刷新后重试或新建对话。",
  LOCAL_AGENT_CONTINUATION_UNCONFIRMED: "本轮请求状态未确认，请刷新后重试或新建对话。",
  LOCAL_STEP_OUTCOME_UNCERTAIN: "本轮请求状态未确认，请刷新后重试或新建对话。",
  MODEL_RECOVERY_REQUIRED: "上一轮对话状态尚未确认，请处理后再发送。",
  MODEL_REQUEST_ALREADY_SENT: "本轮已经发送过，请勿重复提交。",
  MODEL_REQUEST_PENDING: "本轮仍在处理中，请稍候。",
  MODEL_REQUEST_UNCERTAIN: "本轮结果未确认，请保留当前对话并稍后重试。",
  MODEL_REQUEST_COMPLETED_UNRETAINED: "本轮结果未能保存，请稍后重试。",
  MODEL_OUTCOME_UNCERTAIN: "本轮结果未确认，请稍后重试。",
  CHECKPOINT_NOT_FOUND: "找不到可恢复的对话进度，请新建对话。",
  CHECKPOINT_SYNC_DISABLED: "当前未开启对话恢复，请新建对话继续。",
  RESUME_REQUIRES_SESSION_AND_TURN: "缺少对话恢复信息，请新建对话继续。",
  AUTH_REQUIRED: "登录状态已失效，请重新登录。",
  OWNER_SESSION_STOPPED: "当前会话已停止，请重新进入页面。",
  INVALID_QUERY: "请输入有效的问题后重试。",
  INVALID_AGENT_SEARCH: "搜索条件无效，请修改后重试。",
  INVALID_AGENT_TOOL_ARGS: "本机工具参数无效，请重试。",
  AGENT_CAPABILITY_NOT_ALLOWED: "当前对话不具备该操作权限。",
  AGENT_TOOL_NOT_ALLOWED: "当前对话不支持该操作。",
  NETDISK_INVALID_REQUEST: "百度网盘请求无效，请重试。",
};

export function localizedErrorText(error: unknown, fallback = "操作失败，请稍后重试。"): string {
  let code = "";
  let message = "";
  if (typeof error === "string") message = error;
  else if (error && typeof error === "object") {
    const row = error as Record<string, unknown>;
    if (typeof row.code === "string") code = row.code;
    if (typeof row.message === "string") message = row.message;
    else if (typeof row.error === "string") message = row.error;
  }
  const match = message.match(/^\s*\[([A-Za-z][A-Za-z0-9_]*)\]\s*([\s\S]*)$/);
  if (match) {
    if (!code) code = match[1];
    message = match[2];
  } else {
    const prefixed = message.match(/^\s*([A-Z][A-Z0-9_]{2,})\s*[:：]\s*([\s\S]*)$/);
    if (prefixed) {
      if (!code) code = prefixed[1];
      message = prefixed[2];
    }
  }
  code = code.toUpperCase();
  if (code === "USER_CANCELLED") {
    return message.includes("目录选择") ? "已取消目录选择，尚未开始扫描。" : "已取消操作，未执行更改。";
  }
  if (code === "REPORT_NOT_READY") return "当前任务还没有可用的报告，请完成任务后再查看。";
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  let cleaned = message
    .replace(/\[[A-Za-z][A-Za-z0-9_]{2,}\]/g, " ")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[\u4e00-\u9fff]/.test(cleaned)) return fallback;
  // 中文前缀后若拼接了英文异常详情，只保留中文提示部分。
  const colon = cleaned.match(/^([^：:]*[\u4e00-\u9fff][^：:]*)[：:]\s*(.*)$/);
  if (colon && /[A-Za-z]{3,}/.test(colon[2])) cleaned = colon[1].trim();
  return cleaned || fallback;
}
