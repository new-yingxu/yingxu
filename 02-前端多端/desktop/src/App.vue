<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview, type DragDropEvent } from "@tauri-apps/api/webview";
import ScanSummary from "./components/ScanSummary.vue";
import NetdiskPanel from "./components/NetdiskPanel.vue";
import ModelConsent from "./components/ModelConsent.vue";
import AgentLocalFileActions from "./components/AgentLocalFileActions.vue";
import OllamaOnboarding from "./components/OllamaOnboarding.vue";
import CloudModelSettings from "./components/CloudModelSettings.vue";
import TrayAgentPanel from "./components/TrayAgentPanel.vue";
import AgentActionCard from "./components/AgentActionCard.vue";
import { shouldShowLocalAgentAdapterNotice } from "./api/local-agent";
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from "vue";
import type {
  AgentReply,
  AppSettings,
  ArchiveTask,
  AuditResult,
  MediaFile,
  NamePreset,
  TaskState,
  Confirmation,
  LocalCapabilities,
  MediaAnalysis,
  AppApi,
  ModelProviderConfig,
  ScanReport, IndexResult,
  NetdiskProvider,
  NetdiskTask,
  VolumeCard,
} from "./api/contracts";
import { createDesktopApi } from "./api";
import { errorText, presetFieldLabels } from "./api/tauri";
import { loadAgentConversations, saveAgentConversations, type AgentConversation } from "./api/agent-conversations";
import {
  agentModelDisplayLabel,
  agentModelSelection,
  canSendAgent,
  friendlyUiError,
  presetDisplayName as displayPresetName,
} from "./api/ui-safety";
import {
  canControl,
  canEnterStep,
  canRetryTarget,
  summarizeResult,
} from "./api/backup-state";
import { formatBytes } from "./api/format";
import type { RawJob } from "./api/format";
import { checkForUpdates, checkNativeUpdate, currentAppVersion, installNativeUpdate, openReleaseUrl, releasesPageUrl, restartApp } from "./api/version-updates";
import type { InstallProgress, UpdateCheckResult } from "./api/version-updates";
import {
  applyLibraryPage,
  canLoadNextPage,
  canLoadPreviousPage,
  createLibraryPage,
  describeLibraryPage,
  failLibraryLoad,
  LIBRARY_PAGE_SIZE,
  nextLibraryOffset,
  previousLibraryOffset,
  resetLibraryPage,
  startLibraryLoad,
} from "./api/library-paging";
import type { LibraryPageState } from "./api/library-paging";
import {
  Activity,
  Archive,
  ArrowDownToLine,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Cloud,
  Copy,
  Database,
  FileImage,
  FileVideo,
  Filter,
  Folder,
  HardDrive,
  Image,
  LayoutDashboard,
  LockKeyhole,
  Moon,
  Play,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  WandSparkles,
  X,
} from "./icons";

const props = defineProps<{
  createApi?: (confirm: (value: Confirmation) => Promise<boolean>) => AppApi;
  testTransport?: string;
}>();
const isTrayAgentWindow = new URLSearchParams(window.location.search).get("window") === "tray-agent";
const pendingConfirmation = ref<Confirmation | null>(null);
let resolveConfirmation: ((accepted: boolean) => void) | null = null;
function requestConfirmation(value: Confirmation): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (resolveConfirmation) {
      reject(new Error("请先处理当前确认"));
      return;
    }
    pendingConfirmation.value = value;
    resolveConfirmation = resolve;
  });
}
const api = (props.createApi || createDesktopApi)(requestConfirmation, async () => true);
const isMock = api.mode === "mock";
// LocalIntegration enables offline library/backup; Agent model IPC is checked independently.
const showLocalAgentAdapterNotice = shouldShowLocalAgentAdapterNotice(api.mode, !!api.model);
const canUseBaidu = computed(() => !!api.netdisk);
const canShowLocalDiagnostics = api.mode === "native" && !!api.local && import.meta.env.DEV;
const displayName = "本机";
const localCapabilities = ref<LocalCapabilities | null>(null);
const hostStatus = ref("正在检查本地后端");
const appVersion = ref("读取中…");
const updateCheckBusy = ref(false);
const updateCheckResult = ref<UpdateCheckResult | null>(null);
const updateCheckError = ref("");
const updateCheckedAt = ref("");
const updateInstallSupported = ref(false);
const updateInstallBusy = ref(false);
const updateInstallPhase = ref<"idle" | "downloading" | "installing" | "installed">("idle");
const updateProgress = ref<{ downloaded: number; total: number | null }>({ downloaded: 0, total: null });
const updatePercent = computed(() => {
  const total = updateProgress.value.total;
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.round((updateProgress.value.downloaded / total) * 100));
});
const updateProgressText = computed(() => {
  const { downloaded, total } = updateProgress.value;
  const mb = (value: number) => `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (!total || total <= 0) return `已下载 ${mb(downloaded)}`;
  return `已下载 ${mb(downloaded)} / ${mb(total)} · ${updatePercent.value}%`;
});
const operationBusy = ref(false);
const analysis = ref<MediaAnalysis | null>(null);
const analysisTitle = ref("");
const thumbnails = reactive<Record<string, string>>({});
// 自动生成缩略图时失败过的条目，避免反复重试拖慢列表
const thumbnailFailed = new Set<string>();
const taskReport = ref<Record<string, unknown> | null>(null);
const healthyReplicas = ref<{ id: string; path: string; verified: boolean }[]>(
  [],
);
const restorePath = ref("");
function defaultNamingValues(): Record<string, string> {
  return {
    date: new Date().toLocaleDateString("sv-SE"),
    event: "手动导入",
    device: "本机来源",
    location: "未指定地点",
    kind: "影像",
    custom: "归档",
  };
}
const namingDefaults = reactive(defaultNamingValues());
const namingValues = reactive({ ...namingDefaults });
const namingEditedFields = new Set<string>();
const namingGeneratedFields = new Set<string>();
let stopEvents: (() => void) | undefined;
let polling: number | undefined;
let pollingBusy = false;
let thumbnailEpoch = 0;

type Page =
  | "home"
  | "backup"
  | "library"
  | "history"
  | "task"
  | "agent"
  | "presets"
  | "health"
  | "delivery"
  | "settings";
const page = ref<Page>("home");
const notice = ref("");
const toastEl = ref<HTMLElement | null>(null);
const showModal = ref("");
const globalSearchOpen = ref(false);
const globalSearchQuery = ref("");
const libraryQuery = ref("");
const historyQuery = ref("");
const presetEditorOpen = ref(false);
const presetEditingId = ref<string | null>(null);
const presetDraftName = ref("");
const presetFieldChoices = Object.values(presetFieldLabels);
const presetDraftFields = ref<string[]>([]);
const presetDrag = ref<{ pointerId: number; index: number; original: string[] } | null>(null);
const presetToDelete = ref<NamePreset | null>(null);
const taskToRename = ref<ArchiveTask | null>(null);
const taskRenameDraft = ref("");
const filterKind = ref<"all" | "photo" | "video" | "other">("all");
const filterQuality = ref("all");
const filterState = ref<TaskState | "all">("all");
const selectedTaskId = ref("YX-20250422-014");
const taskDetail = ref<ArchiveTask | null>(null);
const tasks = ref<ArchiveTask[]>([]);
const files = ref<MediaFile[]>([]);
const libraryPage = ref<LibraryPageState>(createLibraryPage());
const sources = ref<
  {
    id: string;
    name: string;
    path: string;
    files: number;
    size: string;
    free: string;
  }[]
>([]);
const presets = ref<NamePreset[]>([]);
const auditResult = ref<AuditResult | null>(null);
const scanBusy = ref(false);
const volumes = ref<VolumeCard[]>([]);
const cardToEdit = ref<VolumeCard | null>(null);
const cardDraftName = ref("");
const cardDraftNote = ref("");
const cardSaveBusy = ref(false);
const detectedCards = computed(() =>
  volumes.value.filter((volume) => volume.kind === "removable"),
);
const backupScan = ref<ScanReport|null>(null);
const indexScan = ref<IndexResult|null>(null);
const removeSourceAfterCopy = ref(false);
type NamingField = "date" | "device" | "kind" | "location" | "event";
type NamingHints = Partial<Record<NamingField, string | null>> & { clues: string[] };
type NamingModel = { configured: boolean; provider: "ollama" | "deepseek" | "dashscope"; model: string };
const namingEnabled = ref(false);
const namingBusy = ref(false);
const namingModelChecking = ref(false);
const namingModel = ref<NamingModel | null>(null);
const namingModelLabel = computed(() =>
  namingModel.value
    ? `${namingModel.value.provider === "deepseek" ? "DeepSeek" : namingModel.value.provider === "dashscope" ? "通义千问" : "本机"} · ${namingModel.value.model}`
    : "仅本地规则",
);
let namingRun = 0;
const backupStep = ref(1);
watch(() => [page.value, backupStep.value, sources.value[0]?.path] as const, async ([view, step, source], previous) => {
  if (source !== previous?.[2]) {
    Object.assign(namingDefaults, defaultNamingValues());
    Object.assign(namingValues, namingDefaults);
    namingEditedFields.clear();
    namingGeneratedFields.clear();
  }
  if (view !== "backup" || step !== 3 || !source) {
    namingRun++;
    namingBusy.value = false;
    namingEnabled.value = false;
    namingModelChecking.value = false;
    namingModel.value = null;
    return;
  }
  if (!isMock) await refreshNamingModel();
});

async function refreshNamingModel() {
  const run = namingRun;
  namingModelChecking.value = true;
  namingModel.value = null;
  try {
    const status = await invoke<NamingModel>("agent_local_status");
    if (run === namingRun && status.configured) namingModel.value = status;
  } catch {
    // 没有可用模型时仍可用本地规则识别。
  } finally {
    if (run === namingRun) namingModelChecking.value = false;
  }
}

function canFillNamingField(field: NamingField) {
  return !namingEditedFields.has(field) && !namingGeneratedFields.has(field);
}

async function setNamingRecognition(enabled: boolean) {
  if (enabled && namingBusy.value) return;
  const run = ++namingRun;
  namingEnabled.value = enabled;
  if (!enabled) {
    namingBusy.value = false;
    return;
  }
  const source = sources.value[0]?.path;
  if (!source) return;
  namingBusy.value = true;
  let hintCount = 0;
  const fill = (field: NamingField, value?: string | null) => {
    if (value && canFillNamingField(field)) {
      namingValues[field] = value;
      namingGeneratedFields.add(field);
      hintCount++;
    }
  };
  try {
    // 打开开关时重新检测：可能刚在设置里配置了模型，或侧车刚刚可用。
    await refreshNamingModel();
    if (run !== namingRun) return;
    const hints = await invoke<NamingHints>("backup_naming_hints", { source });
    if (run !== namingRun) return;
    for (const field of ["date", "device", "kind", "location", "event"] as const) {
      fill(field, hints[field]);
    }
    const fields = (["location", "event"] as const).filter(canFillNamingField);
    const model = namingModel.value;
    // 无语义线索时不发送模型请求，让用户继续手填。
    const clues = hints.clues.filter((value) => !/^(?:img|dsc|dji|vid|mov|pict|dcim|pxl|gopr)?[ _-]*\d[\d _-]*$/i.test(value));
    if (!model) {
      say(
        hintCount
          ? "已填入本地识别结果；未检测到已配置的 AI 模型。"
          : "未检测到已配置的 AI 模型，仅使用本地规则。",
      );
    } else if (!fields.length) {
      say("已按本地规则填满可填字段。");
    } else if (!clues.length) {
      say(
        hintCount
          ? "已填入本地识别结果；没有可发送给 AI 的线索。"
          : "没有可发送给 AI 的命名线索。",
      );
    } else {
      if (model.provider !== "ollama") {
        const accepted = await requestConfirmation({
          title: "发送命名线索",
          description: "仅发送以下名称线索，不发送文件内容、完整路径或坐标。",
          rows: [{ label: "模型", value: model.model }, { label: "线索", value: clues.join("\n") }],
          confirmLabel: "识别",
        });
        if (run !== namingRun) return;
        if (!accepted) {
          namingEnabled.value = false;
          return;
        }
      }
      const suggestions = await invoke<Partial<Record<"location" | "event", string>>>("backup_naming_suggest", {
        payload: { provider: model.provider, model: model.model, fields, clues },
      });
      if (run !== namingRun) return;
      for (const field of fields) fill(field, suggestions[field]);
      const filledAi = fields.some((field) => Boolean(suggestions[field]));
      say(
        filledAi
          ? hintCount > 0
            ? "AI 命名识别完成，已补充本地规则未填的字段。"
            : "AI 命名识别完成。"
          : "AI 已完成分析，但没有找到明确的地点或事件线索，可手动填写。",
      );
    }
  } catch (error) {
    if (run === namingRun) {
      namingEnabled.value = false;
      const detail = errorText(error).slice(0, 80);
      say(
        namingModel.value
          ? `AI 命名失败${detail ? `：${detail}` : ""}。已关闭自动识别，可手动填写。`
          : "识别未完成，可手动填写。",
      );
    }
  } finally {
    if (run === namingRun) namingBusy.value = false;
  }
}

const backupSourceMenuOpen = ref(false);
const backupTargetMenu = ref<string | null>(null);
const chooseBackupTargetButton = ref<HTMLButtonElement | null>(null);
const backupSourceMenuButton = ref<HTMLButtonElement | null>(null);
const addBackupSourceButton = ref<HTMLButtonElement | null>(null);
const backupDropHover = ref(false);
let stopBackupDrop: (() => void) | undefined;
let backupDropDisposed = false;
const backupTargets = ref<string[]>(isMock ? ["local"] : []);
const backupPreset = ref("preset-camera");
const backupNamingFields = computed(() => {
  const preset = presets.value.find((item) => item.id === backupPreset.value);
  const availableFields = Object.entries(presetFieldLabels);
  if (!preset) return availableFields;
  return preset.pattern.split("/").flatMap((segment) => {
    const token = segment.trim();
    const field = availableFields.find(([key, label]) => token === key || token === label);
    return field ? [field] : [];
  });
});
const backupTask = ref<ArchiveTask | null>(null);
const agentInput = ref("");
const agentModelConfig = ref<ModelProviderConfig | null>(null);
const agentLocalModels = ref<string[]>([]);
const agentSelectedModel = ref("");
const agentModelBusy = ref(false);
const agentActionBusy = ref(false);
const agentConversationKey = ref(0);
const savedAgentConversations = loadAgentConversations();
if (!savedAgentConversations.length) savedAgentConversations.push({ id: crypto.randomUUID(), title: "新对话", updatedAt: new Date().toISOString(), messages: [] });
const agentConversations = ref<AgentConversation[]>(savedAgentConversations);
const activeAgentConversationId = ref(agentConversations.value[0]?.id ?? "");
const agentNewConversationReview = ref(false);
const agentHasArchivedUnresolvedTurn = computed(() => agentConversations.value.some(
  (conversation) => conversation.unresolved && conversation.id !== activeAgentConversationId.value,
));
const agentChatScrollRef = ref<HTMLElement | null>(null);
const modelConsentRef = ref<{
  submit(query: string): Promise<void>;
  requiresRecovery(): boolean;
  isBusy(): boolean;
} | null>(null);
type AgentMessage = AgentConversation["messages"][number];
const restoreAgentMessage = (message: AgentMessage): AgentMessage => ({
  ...message,
  actionId: undefined,
  reply: message.reply ? { ...message.reply, proposedAction: undefined } : undefined,
});
const activeStoredAgentConversation = agentConversations.value.find((item) => item.id === activeAgentConversationId.value);
const agentMessages = ref<AgentMessage[]>(activeStoredAgentConversation?.messages.map(restoreAgentMessage) ?? []);
const agentThinking = ref(false);
const activeAgentConversation = computed(() => agentConversations.value.find((item) => item.id === activeAgentConversationId.value) ?? null);
const agentModelValue = computed(() => agentModelSelection(agentModelConfig.value));
const agentModelLabel = computed(() => agentModelDisplayLabel(agentModelConfig.value));
const agentCanSend = computed(() => !activeAgentConversation.value?.unresolved && canSendAgent(agentModelConfig.value, agentSelectedModel.value, agentLocalModels.value));
const latestAgentMatches = computed(() => {
  for (let index = agentMessages.value.length - 1; index >= 0; index -= 1) {
    const message = agentMessages.value[index];
    if (message.role === "assistant" && message.reply?.matches.length) return message.reply.matches;
  }
  return [];
});
const settings = reactive<AppSettings>({
  theme: "light",
  startOnLogin: true,
  backgroundOnClose: true,
  verify: true,
  autoAnalyze: true,
  similarity: 88,
  maxUploadMbps: 0,
  conflictPolicy: "smart",
});
const conflictPolicyOptions: { value: AppSettings["conflictPolicy"]; label: string; detail: string }[] = [
  { value: "smart", label: "智能处理（推荐）", detail: "内容相同跳过；不同内容自动添加序号，不覆盖已有文件" },
  { value: "overwrite", label: "覆盖同名文件", detail: "同名文件先完成校验再替换目标已有文件，原目标内容将被覆盖" },
  { value: "skip", label: "跳过同名文件", detail: "遇到同名文件直接跳过，不覆盖目标已有文件" },
  { value: "rename", label: "重命名保留两份", detail: "存在同名文件时始终自动添加序号，保留两份" },
];
const conflictPolicyDetail = computed(
  () => conflictPolicyOptions.find((item) => item.value === settings.conflictPolicy)?.detail || conflictPolicyOptions[0].detail,
);
const deliveryName = ref("客户交付包 · 春日人像");
const deliveryContact = ref(true);
const deliveryManifest = ref(true);
const deliverySelection = ref<string[]>(isMock ? ["f1", "f3"] : []);
const summary = reactive({
  fileCount: 0,
  totalSize: "",
  destinations: 0,
  reviewCount: 0,
  diskTotalBytes: 0,
  diskAvailableBytes: 0,
  verifiedCount: 0,
  verifiedBytes: 0,
});
const diskUsage = computed(() => {
  const total = Math.max(0, summary.diskTotalBytes || 0);
  const available = Math.min(total, Math.max(0, summary.diskAvailableBytes || 0));
  const used = total > 0 ? Math.max(0, total - available) : 0;
  const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return { total, available, used, percent, hasData: total > 0 };
});
const dashboardBaiduProvider = ref<NetdiskProvider | null>(null);
const dashboardBaiduTasks = ref<NetdiskTask[]>([]);
const dashboardBaiduLoading = ref(false);
const dashboardBaiduError = ref("");
let dashboardBaiduLastRefresh = 0;
const dashboardBaiduCounts = computed(() => ({
  queued: dashboardBaiduTasks.value.filter((task) => task.state === "queued").length,
  uploading: dashboardBaiduTasks.value.filter((task) => task.state === "uploading").length,
  verified: dashboardBaiduTasks.value.filter((task) => task.state === "completed" && task.verifiedRemote).length,
}));
const dashboardBaiduStatus = computed(() => {
  if (!api.netdisk) return { label: "当前版本不可用", detail: "当前运行环境未提供原生网盘服务。", tone: "failed" };
  if (dashboardBaiduLoading.value && !dashboardBaiduProvider.value) return { label: "正在读取", detail: "正在读取百度网盘授权状态。", tone: "queued" };
  if (dashboardBaiduError.value) return { label: "状态暂不可读", detail: dashboardBaiduError.value, tone: "failed" };
  const provider = dashboardBaiduProvider.value;
  if (!provider) return { label: "尚未连接", detail: "当前没有可用的百度网盘授权记录。", tone: "queued" };
  if (!provider.credentialsBundled)
    return { label: "应用凭证未内置", detail: "当前安装包未内置百度网盘应用凭证，连接与上传暂不可用。", tone: "failed" };
  if (provider.approval !== "approved" || !provider.realUploadAvailable)
    return { label: "上传暂未开放", detail: "需先满足百度网盘官方应用权限要求。", tone: "queued" };
  return provider.authorized
    ? { label: "已连接", detail: "上传前仍需选择并确认已校验的本地副本。", tone: "success" }
    : { label: "待连接", detail: "连接个人百度网盘后可查看上传队列。", tone: "queued" };
});
const latestDashboardBaiduTask = computed(() => dashboardBaiduTasks.value[0] || null);
const navGroups = [
  {
    title: "工作区",
    items: [
      { id: "home" as Page, label: "工作台", icon: LayoutDashboard },
      { id: "backup" as Page, label: "复制内容", icon: ArrowDownToLine },
      { id: "library" as Page, label: "影像资料库", icon: Image },
      { id: "history" as Page, label: "归档记录", icon: Archive },
    ],
  },
  {
    title: "工具",
    items: [
      { id: "agent" as Page, label: "Agent 助手", icon: Sparkles },
      { id: "presets" as Page, label: "导入预设", icon: WandSparkles },
      { id: "health" as Page, label: "恢复与健康审计", icon: ShieldCheck },
      { id: "delivery" as Page, label: "交付包", icon: FileImage },
    ],
  },
];
const pageLabels: Record<Page, string> = {
  home: "工作台",
  backup: "复制内容",
  library: "影像资料库",
  history: "归档记录",
  task: "任务详情",
  agent: "Agent 助手",
  presets: "导入预设",
  health: "恢复与健康审计",
  delivery: "交付包",
  settings: "偏好设置",
};
const visibleFiles = computed(() => files.value);
/** The newest proposal that still waits for an explicit local decision. */
const pendingAgentAction = computed(() => {
  for (let index = agentMessages.value.length - 1; index >= 0; index -= 1) {
    const message = agentMessages.value[index];
    if (message.actionId && message.reply?.proposedAction) return message;
  }
  return null;
});
const selectedTask = computed(
  () =>
    taskDetail.value ||
    tasks.value.find((task) => task.id === selectedTaskId.value) ||
    null,
);
const resultSummary = computed(() =>
  selectedTask.value ? summarizeResult(selectedTask.value) : null,
);
const wizardContext = computed(() => ({
  scanned: sources.value.length > 0,
  targets: backupTargets.value.length,
  busy: operationBusy.value || scanBusy.value,
}));
const activeTitle = computed(() => pageLabels[page.value]);
const globalSearchItems = computed(() => [
  ...navGroups.flatMap((group) =>
    group.items.map((item) => ({ ...item, group: group.title })),
  ),
  { id: "settings" as Page, label: "偏好设置", group: "工具", icon: Settings2 },
]);
const globalSearchMatches = computed(() => {
  const q = globalSearchQuery.value.trim().toLocaleLowerCase();
  return q
    ? globalSearchItems.value.filter((item) =>
        item.label.toLocaleLowerCase().includes(q),
      )
    : [];
});

watch(globalSearchQuery, (value) => {
  const exact = globalSearchItems.value.find(
    (item) => item.label === value.trim(),
  );
  if (exact) chooseGlobalSearch(exact.id);
});

const resultRows = computed(() => {
  if (taskReport.value) {
    const job = taskReport.value.job as RawJob | undefined;
    return job
      ? [
          { label: "状态", value: taskStateLabel(job.state) },
          {
            label: "文件",
            value: `${job.files} 项 · ${formatBytes(job.totalBytes)}`,
          },
          { label: "来源", value: job.source },
          {
            label: "完整性",
            value: job.verify
              ? "已启用 SHA-256，逐目标结果如下"
              : "未执行目标校验",
          },
          {
            label: "逐目标校验",
            value: job.targets
              .map(
                (t) =>
                  `${t.path}：通过 ${t.verified}、失败 ${t.failed}、跳过 ${t.skipped}`,
              )
              .join("\n"),
          },
        ]
      : [];
  }
  const result = analysis.value;
  if (!result) return [];
  const metadata = result.metadata || {};
  const video = (metadata.video || {}) as Record<string, unknown>;
  const quality = (metadata.quality || {}) as Record<string, unknown>;
  return [
    {
      label: "解码 / 抽帧",
      value: String(metadata.decodeStatus || result.previewSource || "未提供"),
    },
    {
      label: "缩略图",
      value: result.thumbnailAvailable
        ? "已生成本地预览"
        : "无可用预览，不等于原片损坏",
    },
    {
      label: "RAW 方式",
      value:
        result.fullDecodePerformed === false
          ? "内嵌预览，未做 RAW 显影"
          : "不适用",
    },
    {
      label: "视频信息",
      value: video.width
        ? `${video.width} × ${video.height} · ${video.fps || "未知"} fps · ${video.durationMs || "未知"} ms`
        : "不适用",
    },
    { label: "抽帧数量", value: String(metadata.framesAnalyzed ?? "不适用") },
    { label: "结果完整性", value: metadata.decodeStatus === "frames_sampled" && metadata.framesAnalyzed === 0 ? "有效逐帧信号为 0，结果不完整；不能据此判断或清理" : "仅供人工复核，不自动清理" },
    {
      label: "抽帧来源",
      value: String(result.frameSource || metadata.frameSource || "").startsWith("ffmpeg_") ? `ffmpeg 本地抽帧（${result.frameSource || metadata.frameSource}）` : String(result.frameSource || metadata.frameSource || "不适用"),
    },
    {
      label: "帧定位方式",
      value: Array.isArray(quality.frameSignals) ? quality.frameSignals.map((s: Record<string, unknown>) => `${s.frame}: ${s.frameMode === "keyframe" ? "关键帧" : s.frameMode === "nearest" ? "邻近帧" : String(s.frameMode || "未提供")}`).join("；") || "无逐帧信号" : "不适用",
    },
    {
      label: "上传状态",
      value:
        result.framesUploaded === false || metadata.framesUploaded === false
          ? "抽帧未上传"
          : "本地分析，未调用云端视觉服务",
    },
    {
      label: "质量候选",
      value:
        Array.isArray(quality.candidates) && quality.candidates.length
          ? quality.candidates.join("、")
          : "未标出候选，不代表质量已获人工确认",
    },
    { label: "判断边界", value: "阈值未校准，不能据此自动清理" },
    {
      label: "补充原因",
      value: String(metadata.decodeReason || metadata.previewReason || "—"),
    },
  ];
});
watch(pendingConfirmation, async (value) => {
  if (value) {
    await nextTick();
    document
      .querySelector<HTMLButtonElement>(
        ".integration-confirm .secondary-button",
      )
      ?.focus();
  }
});
function modalKeys(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    finishConfirmation(false);
    return;
  }
  if (event.key !== "Tab") return;
  const dialog = event.currentTarget as HTMLElement;
  const fields = [
    ...dialog.querySelectorAll<HTMLElement>(
      'button,input,select,summary,[tabindex="0"]',
    ),
  ].filter((e) => e.offsetParent !== null && !e.hasAttribute("disabled"));
  if (!fields.length) return;
  const index = fields.indexOf(document.activeElement as HTMLElement);
  if (event.shiftKey && index <= 0) {
    event.preventDefault();
    fields.at(-1)?.focus();
  } else if (!event.shiftKey && index === fields.length - 1) {
    event.preventDefault();
    fields[0].focus();
  }
}
function positionToast() {
  const el = toastEl.value;
  if (!el) return;
  const content = document.querySelector<HTMLElement>(".page-content");
  const contentRect = content?.getBoundingClientRect();
  if (contentRect && contentRect.width > 0) {
    el.style.setProperty("--toast-left", `${Math.round(contentRect.left + contentRect.width / 2)}px`);
  } else {
    el.style.removeProperty("--toast-left");
  }
  const bar = document.querySelector<HTMLElement>(".topbar");
  const barBottom = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
  const stepper = document.querySelector<HTMLElement>(".page-content .stepper");
  const stepperTop = stepper?.getBoundingClientRect().top ?? Number.NaN;
  const lower = Number.isFinite(stepperTop) && stepperTop > barBottom + 8
    ? stepperTop
    : barBottom + 96;
  const center = (barBottom + lower) / 2;
  el.style.setProperty("--toast-top", `${Math.round(center)}px`);
}
function say(text: string) {
  notice.value = text;
  void nextTick(positionToast);
  window.setTimeout(() => {
    if (notice.value === text) notice.value = "";
  }, 6500);
}
function showError(error: unknown) {
  const friendlyMessage = friendlyUiError(error);
  if (friendlyMessage) {
    say(friendlyMessage);
    return;
  }
  say(errorText(error));
}
function finishConfirmation(accepted: boolean) {
  const resolve = resolveConfirmation;
  resolveConfirmation = null;
  pendingConfirmation.value = null;
  resolve?.(accepted);
}
async function runAction(action: () => Promise<void>) {
  if (operationBusy.value) return;
  operationBusy.value = true;
  try {
    await action();
  } catch (error) {
    showError(error);
  } finally {
    operationBusy.value = false;
  }
}
async function checkAppUpdates() {
  if (updateCheckBusy.value || updateInstallBusy.value) return;
  updateCheckBusy.value = true;
  updateCheckError.value = "";
  updateInstallPhase.value = "idle";
  updateProgress.value = { downloaded: 0, total: null };
  try {
    const native = await checkNativeUpdate();
    updateInstallSupported.value = native.supported;
    if (native.supported) {
      const version = await currentAppVersion();
      appVersion.value = version;
      updateCheckResult.value = native.update
        ? {
            kind: "available",
            currentVersion: native.update.current || version,
            latestVersion: native.update.version,
            releaseUrl: releasesPageUrl,
            downloadUrl: null,
            notes: native.update.body ?? "",
          }
        : { kind: "up-to-date", currentVersion: version, latestVersion: version };
      updateCheckedAt.value = new Date().toLocaleString();
      return;
    }
    const result = await checkForUpdates();
    appVersion.value = result.currentVersion;
    updateCheckResult.value = result;
    updateCheckedAt.value = new Date().toLocaleString();
  } catch (error) {
    updateCheckError.value = errorText(error, "版本查询暂时不可用，请稍后重试。");
  } finally {
    updateCheckBusy.value = false;
  }
}
async function installAppUpdate() {
  if (updateInstallBusy.value) return;
  updateInstallBusy.value = true;
  updateCheckError.value = "";
  updateInstallPhase.value = "downloading";
  updateProgress.value = { downloaded: 0, total: null };
  try {
    await installNativeUpdate((progress: InstallProgress) => {
      if (progress.phase === "downloading") {
        updateProgress.value = { downloaded: progress.downloaded, total: progress.total };
        return;
      }
      updateInstallPhase.value = progress.phase;
    });
    updateInstallPhase.value = "installed";
  } catch (error) {
    updateInstallPhase.value = "idle";
    updateCheckError.value = errorText(error, "更新下载失败，请稍后重试。");
  } finally {
    updateInstallBusy.value = false;
  }
}
async function restartToUpdate() {
  try {
    await restartApp();
  } catch (error) {
    showError(error);
  }
}
async function openAppUpdate() {
  const result = updateCheckResult.value;
  if (result?.kind !== "available") return;
  try {
    await openReleaseUrl(result.releaseUrl);
  } catch (error) {
    showError(error);
  }
}
async function openReleaseList() {
  try {
    await openReleaseUrl("https://github.com/new-yingxu/yingxu/releases");
  } catch (error) {
    showError(error);
  }
}
async function loadData() {
  const [snapshot, settingData, presetData, page] = await Promise.all([
    api.workbench.snapshot(),
    api.settings.get(),
    api.presets.list(),
    api.library.searchPage("", "all", "all", LIBRARY_PAGE_SIZE, 0),
  ]);
  tasks.value = snapshot.tasks;
  Object.assign(summary, snapshot);
  Object.assign(settings, settingData);
  presets.value = presetData;
  const next = applyLibraryPage(libraryPage.value, page);
  libraryPage.value = next;
  files.value = next.items;
  if (!presetData.some((p) => p.id === backupPreset.value))
    backupPreset.value =
      presetData.find((p) => p.isDefault)?.id || presetData[0]?.id || "";
  document.documentElement.dataset.theme = settings.theme;
  void refreshDashboardBaidu(true);
}
async function refreshDashboardBaidu(force = false) {
  const netdisk = api.netdisk;
  if (!netdisk || !canUseBaidu.value) {
    dashboardBaiduProvider.value = null;
    dashboardBaiduTasks.value = [];
    dashboardBaiduError.value = "";
    dashboardBaiduLastRefresh = 0;
    return;
  }
  if (dashboardBaiduLoading.value || (!force && Date.now() - dashboardBaiduLastRefresh < 8_000)) return;
  dashboardBaiduLoading.value = true;
  dashboardBaiduLastRefresh = Date.now();
  try {
    const [providers, tasks] = await Promise.all([
      netdisk.providers(),
      netdisk.tasks(),
    ]);
    dashboardBaiduProvider.value = providers.find((provider) => provider.id === "baidu") || null;
    // The native API returns tasks in update order; preserve it for the latest-task summary.
    dashboardBaiduTasks.value = tasks.filter((task) => task.provider === "baidu");
    dashboardBaiduError.value = "";
  } catch (error) {
    dashboardBaiduError.value = errorText(error);
  } finally {
    dashboardBaiduLoading.value = false;
  }
}
function onAppError(event: Event) {
  showError((event as CustomEvent).detail);
}
function onUnhandled(event: PromiseRejectionEvent) {
  event.preventDefault();
  showError(event.reason);
}
onMounted(async () => {
  window.addEventListener("pointerdown", dismissBackupSourceMenu);
  if (!isMock) {
    void Promise.resolve()
      .then(() => getCurrentWebview().onDragDropEvent(({ payload }) => handleBackupDrop(payload)))
      .then((stop) => {
        if (backupDropDisposed) stop();
        else stopBackupDrop = stop;
      })
      .catch(() => {});
  }
  window.addEventListener("yingxu-error", onAppError);
  window.addEventListener("unhandledrejection", onUnhandled);
  void currentAppVersion().then((version) => { appVersion.value = version; }).catch(() => {});
  try {
    await loadData();
  } catch (error) {
    showError(error);
  }
  if (api.local) {
    try {
      const health = await api.local.health();
      hostStatus.value =
        health.workerReady === false
          ? "本地 worker 未就绪"
          : "已连接 Rust / SQLite";
    } catch (error) {
      hostStatus.value = errorText(error);
    }
    try {
      localCapabilities.value = await api.local.capabilities();
    } catch (error) {
      hostStatus.value += `；扩展能力不可用：${errorText(error)}`;
    }
    try {
      stopEvents = await api.local.subscribe((task) => {
        tasks.value = [task, ...tasks.value.filter((t) => t.id !== task.id)];
        if (selectedTaskId.value === task.id) taskDetail.value = task;
      }, showError, say);
    } catch (error) {
      say(`使用轮询：${errorText(error)}`);
    }
    polling = window.setInterval(async () => {
      if (
        pollingBusy ||
        document.hidden
      )
        return;
      pollingBusy = true;
      try {
        if (page.value === "task" && selectedTaskId.value) {
          taskDetail.value = await api.history.detail(selectedTaskId.value);
          tasks.value = tasks.value.map((t) =>
            t.id === taskDetail.value?.id ? taskDetail.value! : t,
          );
        } else if (page.value === "home") {
          const snapshot = await api.workbench.snapshot();
          tasks.value = snapshot.tasks;
          Object.assign(summary, snapshot);
          await refreshDashboardBaidu();
        }
      } catch (error) {
        showError(error);
      } finally {
        pollingBusy = false;
      }
    }, 1200);
  }
});
onUnmounted(() => {
  backupDropDisposed = true;
  stopBackupDrop?.();
  window.removeEventListener("pointerdown", dismissBackupSourceMenu);
  thumbnailEpoch++;
  stopEvents?.();
  if (polling) clearInterval(polling);
  stopVolumeWatch();
  window.removeEventListener("yingxu-error", onAppError);
  window.removeEventListener("unhandledrejection", onUnhandled);
  finishConfirmation(false);
});
function dismissBackupSourceMenu(event: PointerEvent) {
  if (event.target instanceof Node && !backupSourceMenuButton.value?.contains(event.target)) {
    backupSourceMenuOpen.value = false;
    backupTargetMenu.value = null;
  }
}
async function openBackupSourceMenu() {
  if (scanBusy.value || operationBusy.value) return;
  backupSourceMenuOpen.value = true;
  await nextTick();
  backupSourceMenuButton.value?.focus();
}
async function removeBackupSource() {
  if (scanBusy.value || operationBusy.value) return;
  backupSourceMenuOpen.value = false;
  sources.value = [];
  backupScan.value = null;
  backupStep.value = 1;
  say("已移除本次复制的来源。");
  await nextTick();
  addBackupSourceButton.value?.focus();
}
function handleBackupDrop(event: DragDropEvent) {
  const bounds = page.value === "backup" && backupStep.value === 1
    ? addBackupSourceButton.value?.getBoundingClientRect()
    : undefined;
  // macOS 的 Wry 拖放坐标使用窗口点，其他平台需换算物理像素。
  const ratio = /Macintosh/.test(navigator.userAgent) ? 1 : window.devicePixelRatio || 1;
  const inside = event.type !== "leave" && bounds && !scanBusy.value && !operationBusy.value
    && event.position.x / ratio >= bounds.left && event.position.x / ratio <= bounds.right
    && event.position.y / ratio >= bounds.top && event.position.y / ratio <= bounds.bottom;
  backupDropHover.value = Boolean(inside && event.type !== "drop");
  if (!inside || event.type !== "drop") return;
  if (event.paths.length !== 1 || !event.paths[0]) {
    say("请一次拖入一个文件或文件夹。");
    return;
  }
  void scanSource(event.paths[0], true);
}
async function scanSource(path?: string, fromDrop = false) {
  if (scanBusy.value || operationBusy.value) return;
  backupSourceMenuOpen.value = false;
  scanBusy.value = true;
  try {
    const provided = fromDrop ? await invoke<string>("accept_backup_drop", { path }) : path;
    const scanned = await api.backup.scan(provided);
    sources.value = scanned.sources;
    backupScan.value = scanned.scanReport || null;
    say(
      isMock
        ? "扫描完成（演示数据）。"
        : `只读扫描完成：${sources.value[0]?.files || 0} 个文件。`,
    );
  } catch (error) {
    showError(error);
  } finally {
    scanBusy.value = false;
  }
}
let volumeTimer: number | undefined;
async function refreshVolumes() {
  try {
    volumes.value = await api.volumes.list();
  } catch {
    // 识别失败不打断备份流程，下次轮询会重试
  }
}
function startVolumeWatch() {
  void refreshVolumes();
  if (volumeTimer === undefined)
    volumeTimer = window.setInterval(() => void refreshVolumes(), 5000);
}
function stopVolumeWatch() {
  if (volumeTimer !== undefined) {
    window.clearInterval(volumeTimer);
    volumeTimer = undefined;
  }
}
function useCardAsSource(card: VolumeCard) {
  void scanSource(card.mountPoint);
}
function editCardLabel(card: VolumeCard) {
  cardToEdit.value = card;
  cardDraftName.value = card.customName;
  cardDraftNote.value = card.note;
}
async function saveCardLabel() {
  if (!cardToEdit.value) return;
  cardSaveBusy.value = true;
  try {
    volumes.value = await api.volumes.setLabel(
      cardToEdit.value.mountKey,
      cardDraftName.value.trim(),
      cardDraftNote.value.trim(),
    );
    cardToEdit.value = null;
    say("已保存存储卡名称与备注。");
  } catch (error) {
    showError(error);
  } finally {
    cardSaveBusy.value = false;
  }
}
function volumeSummary(card: VolumeCard) {
  return `${formatBytes(card.totalBytes)} · 可用 ${formatBytes(card.availableBytes)} · ${card.fileSystem || "未知格式"}`;
}
async function openBackupTargetMenu(target: string) {
  if (operationBusy.value) return;
  backupTargetMenu.value = target;
  await nextTick();
  backupSourceMenuButton.value?.focus();
}
async function removeBackupTarget(target: string) {
  if (operationBusy.value) return;
  backupTargetMenu.value = null;
  backupTargets.value = backupTargets.value.filter((path) => path !== target);
  await nextTick();
  chooseBackupTargetButton.value?.focus();
}
async function chooseBackupDestination() {
  if (api.local)
    try {
      const path = await api.local.chooseDirectory("destination");
      if (!backupTargets.value.includes(path)) backupTargets.value.push(path);
    } catch (error) {
      showError(error);
    }
}
async function startBackup() {
  await runAction(async () => {
    const source = sources.value[0]?.path;
    if (!source) {
      say("请先扫描来源");
      return;
    }
    const payload = {
      sourceId: source,
      destinations: backupTargets.value,
      presetId: backupPreset.value,
      verify: settings.verify,
      nameValues: { ...namingValues },
    };
    const transfer = removeSourceAfterCopy.value && !!api.transfer.startFromSource;
    const task = transfer
      ? await api.transfer.startFromSource!({ ...payload, verify: true })
      : api.local
        ? await api.local.startBackup(payload)
        : await api.backup.start(payload);
    backupTask.value = task;
    tasks.value = [task, ...tasks.value.filter((t) => t.id !== task.id)];
    page.value = "task";
    selectedTaskId.value = task.id;
    taskDetail.value = task;
    say(
      isMock
        ? "演示任务已启动。"
        : transfer
          ? "转移任务已排队；目标副本校验通过后，还需在任务详情再次确认移除来源。"
          : "本地任务已排队，等待实际执行。",
    );
  });
}
async function controlTask(action: "pause" | "resume" | "cancel" | "retry") {
  await runAction(async () => {
    if (!selectedTask.value) return;
    taskDetail.value = await api.backup.control(selectedTask.value.id, action);
    say(`任务状态：${taskDetail.value.phase}`);
  });
}
async function openTask(task: ArchiveTask) {
  selectedTaskId.value = task.id;
  taskDetail.value = await api.history.detail(task.id);
  page.value = "task";
}
async function refreshHistory() {
  tasks.value = await api.history.list(historyQuery.value, filterState.value);
}
async function loadThumbnails(list: MediaFile[], epoch: number) {
  if (!api.local) return;
  const pending = list
    .filter(
      (file) =>
        file.kind !== "other" &&
        !thumbnails[file.id] &&
        !thumbnailFailed.has(file.id),
    )
    .slice(0, 60);
  for (let i = 0; i < pending.length; i += 4) {
    if (epoch !== thumbnailEpoch) return;
    await Promise.allSettled(
      pending.slice(i, i + 4).map(async (file) => {
        // 已有导数就直接取；没有就顺手生成本地缩略图（只解码一次），
        // 这样列表打开即可显示图片，不用逐张点「分析/预览」。
        try {
          const image = await api.local!.thumbnail(file.id);
          if (epoch === thumbnailEpoch) thumbnails[file.id] = image;
          return;
        } catch {
          if (file.kind !== "photo") {
            thumbnailFailed.add(file.id);
            return;
          }
        }
        try {
          await api.local!.analyze(file.id, file.kind);
          const image = await api.local!.thumbnail(file.id);
          if (epoch === thumbnailEpoch) thumbnails[file.id] = image;
        } catch {
          // 解码失败（RAW/损坏/无权限）就记下来，不再重试
          thumbnailFailed.add(file.id);
        }
      }),
    );
  }
}
async function loadLibraryPage(offset: number, append: boolean) {
  const epoch = ++thumbnailEpoch;
  const base = append
    ? libraryPage.value
    : resetLibraryPage(libraryPage.value);
  libraryPage.value = startLibraryLoad(base);
  try {
    const page = await api.library.searchPage(
      libraryQuery.value,
      filterKind.value,
      filterQuality.value,
      libraryPage.value.limit,
      offset,
    );
    if (epoch !== thumbnailEpoch) return;
    const next = applyLibraryPage(libraryPage.value, page);
    libraryPage.value = next;
    files.value = next.items;
    await loadThumbnails(next.items, epoch);
  } catch (error) {
    if (epoch !== thumbnailEpoch) return;
    libraryPage.value = failLibraryLoad(
      libraryPage.value,
      errorText(error),
    );
    showError(error);
  }
}
async function searchFiles() {
  await loadLibraryPage(0, false);
}
async function loadNextPage() {
  if (!canLoadNextPage(libraryPage.value)) return;
  await loadLibraryPage(nextLibraryOffset(libraryPage.value), true);
}
async function loadPreviousPage() {
  if (!canLoadPreviousPage(libraryPage.value)) return;
  await loadLibraryPage(previousLibraryOffset(libraryPage.value), false);
}
const baiduUploadingId = ref("");
async function queueBaidu(file: MediaFile) {
  if (!api.netdisk || !canUseBaidu.value || baiduUploadingId.value) return;
  baiduUploadingId.value = file.id;
  say(`正在上传“${file.name}”到百度网盘…`);
  try {
    await api.netdisk.enqueue("baidu", file);
    await refreshDashboardBaidu(true);
    say(`“${file.name}”已上传到百度网盘并完成远端校验。`);
  } catch (error) {
    showError(error);
  } finally {
    baiduUploadingId.value = "";
  }
}
async function indexLibrary() {
  if (api.local)
    await runAction(async () => {
      const result = await api.local!.indexSource();
      indexScan.value = result;
      await searchFiles();
      say(`只读索引 ${result.files} 项，更新 ${result.changed} 项。`);
    });
}
async function analyzeFile(file: MediaFile) {
  if (api.local)
    await runAction(async () => {
      analysis.value = await api.local!.analyze(file.id, file.kind);
      analysisTitle.value = file.name;
      if (analysis.value.thumbnailAvailable)
        try {
          thumbnails[file.id] = await api.local!.thumbnail(file.id);
        } catch (error) {
          showError(error);
        }
      await searchFiles();
    });
}
async function viewReport() {
  if (selectedTask.value && api.local)
    await runAction(async () => {
      taskReport.value = await api.local!.report(selectedTask.value!.id);
    });
  else say("演示报告，不包含真实结果。");
}
async function exportReport() {
  if (selectedTask.value && api.local)
    await runAction(async () =>
      say(
        `报告已导出：${await api.local!.exportReport(selectedTask.value!.id, "json")}`,
      ),
    );
}
async function stageSource() {
  if (selectedTask.value && api.local)
    await runAction(async () => {
      await api.local!.confirmSourceRemoval(selectedTask.value!.id);
      say("来源已按确认暂存，仍占来源空间。");
    });
}
async function askAgent() {
  const text = agentInput.value.trim();
  if (!text) return;
  // 上一轮仍在等待模型或确认时不要吞掉这次发送：既不追加无回复的气泡，也保留输入内容。
  if (agentThinking.value || modelConsentRef.value?.isBusy()) return;
  if (activeAgentConversation.value?.unresolved) {
    say("这段对话有未确认的旧轮次，只能查看记录。请新建独立对话继续。");
    return;
  }
  if (!activeAgentConversationId.value) createAgentConversation();
  if (api.model) {
    if (!agentCanSend.value) {
      say("请选择已安装的本机模型，或在偏好设置 → Agent 与模型中配置并启用云端模型。");
      return;
    }
    if (!modelConsentRef.value) {
      showError(new Error("本机模型确认界面尚未就绪，请稍后重试"));
      return;
    }
    agentMessages.value.push({ role: "user", text });
    agentInput.value = "";
    agentThinking.value = true;
    scrollAgentToLatest();
    try {
      await modelConsentRef.value.submit(text);
    } finally {
      agentThinking.value = false;
    }
    return;
  }
  agentMessages.value.push({ role: "user", text });
  agentInput.value = "";
  agentThinking.value = true;
  scrollAgentToLatest();
  try {
    const reply = await api.agent.ask(text);
    agentMessages.value.push({
      role: "assistant",
      text: reply.text,
      reply,
      actionId: reply.proposedAction?.kind === "open"
        ? reply.proposedAction.actionId
        : isMock && reply.proposedAction ? `act-${Date.now()}` : undefined,
    });
    scrollAgentToLatest();
  } catch (error) {
    showError(error);
  } finally {
    agentThinking.value = false;
  }
}

async function refreshAgentModelChoices() {
  const providerConfig = api.modelProviderConfig;
  if (!providerConfig || agentModelBusy.value) return;
  agentModelBusy.value = true;
  try {
    const config = await providerConfig.status();
    agentModelConfig.value = config;
    try {
      const catalog = await api.model?.listLocalModels();
      agentLocalModels.value = catalog?.models ?? [];
    } catch {
      agentLocalModels.value = [];
    }
    agentSelectedModel.value = config.configured && config.provider !== "ollama"
      ? agentModelValue.value
      : agentLocalModels.value.includes(config.localModel || config.model)
        ? `local:${config.localModel || config.model}`
        : "";
  } catch {
    say("读取模型配置失败，请稍后重试。");
  } finally {
    agentModelBusy.value = false;
  }
}

async function selectAgentModel() {
  const providerConfig = api.modelProviderConfig;
  if (!providerConfig || agentModelBusy.value || !agentSelectedModel.value) return;
  agentModelBusy.value = true;
  try {
    if (agentSelectedModel.value.startsWith("cloud:")) {
      agentModelConfig.value = await providerConfig.activateCloudModel();
    } else if (agentSelectedModel.value.startsWith("local:")) {
      const model = agentSelectedModel.value.slice("local:".length);
      if (model) agentModelConfig.value = await providerConfig.selectLocalModel(model);
    }
    agentSelectedModel.value = agentModelValue.value;
  } catch (error) {
    agentSelectedModel.value = agentModelValue.value;
    say(errorText(error, "切换模型失败，请在偏好设置 → Agent 与模型中检查模型配置。"));
  } finally {
    agentModelBusy.value = false;
  }
}

watch(page, (next) => {
  if (next === "agent") void refreshAgentModelChoices();
  if (next === "backup") startVolumeWatch();
  else stopVolumeWatch();
});
watch(agentConversations, (value) => saveAgentConversations(value), { deep: true, immediate: true });
watch(agentMessages, (value) => {
  const conversation = agentConversations.value.find((item) => item.id === activeAgentConversationId.value);
  if (!conversation) return;
  conversation.messages = value.map((message) => ({ ...message }));
  const firstQuery = value.find((message) => message.role === "user")?.text.trim();
  if (firstQuery && conversation.title === "新对话") {
    conversation.title = firstQuery.length > 26 ? `${firstQuery.slice(0, 26)}…` : firstQuery;
  }
  conversation.updatedAt = new Date().toISOString();
  agentConversations.value.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}, { deep: true });

function agentTextSegments(text: string) {
  return text.split(/\*\*([^*]+)\*\*/g);
}
function appendModelReply(value: { query: string; reply: AgentReply }) {
  agentMessages.value.push({
    role: "assistant",
    text: value.reply.text,
    reply: value.reply,
    actionId: value.reply.proposedAction?.kind === "open"
      ? value.reply.proposedAction.actionId
      : undefined,
  });
  if (agentInput.value === value.query) agentInput.value = "";
  scrollAgentToLatest();
}
function scrollAgentToLatest() {
  void nextTick(() => {
    const scroller = agentChatScrollRef.value;
    if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  });
}
function createAgentConversation() {
  const conversation: AgentConversation = {
    id: crypto.randomUUID(),
    title: "新对话",
    updatedAt: new Date().toISOString(),
    messages: [],
  };
  agentConversations.value.unshift(conversation);
  activeAgentConversationId.value = conversation.id;
  agentMessages.value = [];
  agentInput.value = "";
  agentConversationKey.value += 1;
  agentNewConversationReview.value = false;
}
function requestNewAgentConversation() {
  if (modelConsentRef.value?.isBusy()) return;
  if (modelConsentRef.value?.requiresRecovery()) {
    agentNewConversationReview.value = true;
    return;
  }
  createAgentConversation();
}
function confirmNewAgentConversation() {
  if (!agentNewConversationReview.value) return;
  const current = activeAgentConversation.value;
  if (current) current.unresolved = true;
  createAgentConversation();
}
function openAgentConversation(id: string) {
  if (id === activeAgentConversationId.value || modelConsentRef.value?.isBusy()) return;
  if (modelConsentRef.value?.requiresRecovery()) {
    const current = activeAgentConversation.value;
    if (current) current.unresolved = true;
  }
  const conversation = agentConversations.value.find((item) => item.id === id);
  if (!conversation) return;
  agentMessages.value.forEach((message) => { message.actionId = undefined; });
  activeAgentConversationId.value = conversation.id;
  agentMessages.value = conversation.messages.map(restoreAgentMessage);
  agentInput.value = "";
  agentConversationKey.value += 1;
  scrollAgentToLatest();
}
function deleteAgentConversation(id: string) {
  if (id === activeAgentConversationId.value && modelConsentRef.value?.isBusy()) return;
  const conversation = agentConversations.value.find((item) => item.id === id);
  if (!conversation) return;
  const wasActive = id === activeAgentConversationId.value;
  agentConversations.value = agentConversations.value.filter((item) => item.id !== id);
  if (!wasActive) return;
  agentMessages.value = [];
  agentInput.value = "";
  agentConversationKey.value += 1;
  agentNewConversationReview.value = false;
  if (agentConversations.value.length) {
    const nextConversation = agentConversations.value[0];
    activeAgentConversationId.value = nextConversation.id;
    agentMessages.value = nextConversation.messages.map(restoreAgentMessage);
    scrollAgentToLatest();
  } else {
    activeAgentConversationId.value = "";
    createAgentConversation();
  }
}
async function confirmAgent(message: AgentMessage, accepted: boolean) {
  if (!message.actionId || agentActionBusy.value) return;
  agentActionBusy.value = true;
  try {
    const result = await api.agent.confirm(message.actionId, accepted);
    if (typeof result === "string") say(result);
    else agentMessages.value.push({
      role: "assistant",
      text: result.text,
      reply: result,
      actionId: result.proposedAction?.kind === "open"
        ? result.proposedAction.actionId
        : undefined,
    });
    message.actionId = undefined;
  } catch (error) {
    // A host action is single use: a failed decision never stays on screen.
    message.actionId = undefined;
    if (message.reply?.proposedAction?.kind === "open") {
      agentMessages.value.push({
        role: "assistant",
        text: "打开未确认：本机没有返回可验证的成功回执，不能把素材标记为已打开。",
      });
    }
    showError(error);
  } finally {
    agentActionBusy.value = false;
  }
}
async function updateSetting<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K],
) {
  try {
    Object.assign(settings, await api.settings.update({ [key]: value }));
    document.documentElement.dataset.theme = settings.theme;
  } catch (error) {
    showError(error);
  }
}
async function createPreset() {
  presetEditingId.value = null;
  presetDraftName.value = "";
  presetDraftFields.value = [presetFieldLabels.date, presetFieldLabels.event, presetFieldLabels.device];
  presetEditorOpen.value = true;
}
function editPreset(preset: NamePreset) {
  presetEditingId.value = preset.id;
  presetDraftName.value = preset.name.trim() === "新建预设" ? "" : preset.name;
  presetDraftFields.value = preset.pattern.split("/").map((field) => field.trim()).filter(Boolean);
  presetEditorOpen.value = true;
}
function movePresetField(index: number, target: number) {
  const fields = [...presetDraftFields.value];
  if (target < 0 || target >= fields.length || target === index) return;
  const [field] = fields.splice(index, 1);
  fields.splice(target, 0, field);
  presetDraftFields.value = fields;
}
function startPresetDrag(event: PointerEvent, index: number) {
  if (event.button !== 0 || presetDrag.value || presetDraftFields.value.length < 2) return;
  const list = (event.currentTarget as HTMLElement).closest("ol");
  if (!list) return;
  list.setPointerCapture(event.pointerId);
  presetDrag.value = { pointerId: event.pointerId, index, original: [...presetDraftFields.value] };
}
function updatePresetDrag(event: PointerEvent) {
  const drag = presetDrag.value;
  if (!drag || drag.pointerId !== event.pointerId) return;
  const rows = Array.from((event.currentTarget as HTMLElement).children);
  const target = rows.reduce((index, row, rowIndex) => {
    const bounds = row.getBoundingClientRect();
    const midpoint = bounds.top + bounds.height / 2;
    if (rowIndex < drag.index && event.clientY < midpoint) return Math.min(index, rowIndex);
    if (rowIndex > drag.index && event.clientY > midpoint) return rowIndex;
    return index;
  }, drag.index);
  movePresetField(drag.index, target);
  drag.index = target;
}
function finishPresetDrag(event: PointerEvent) {
  const drag = presetDrag.value;
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (event.type !== "pointerup") presetDraftFields.value = drag.original;
  presetDrag.value = null;
}
async function movePresetFieldByKey(event: KeyboardEvent, index: number, direction: -1 | 1) {
  const list = (event.currentTarget as HTMLElement).closest("ol");
  const target = index + direction;
  if (presetDrag.value || !list || target < 0 || target >= presetDraftFields.value.length) return;
  movePresetField(index, target);
  await nextTick();
  list.children[target]?.querySelector<HTMLElement>(".preset-field-grip")?.focus();
}
async function savePreset() {
  await runAction(async () => {
    const name = presetDraftName.value.trim();
    const pattern = presetDraftFields.value.join(" / ");
    if (!name || !pattern) {
      say("请填写预设名称并选择命名字段。");
      return;
    }
    if (presets.value.some((preset) => preset.id !== presetEditingId.value && preset.name.trim() === name)) {
      say("已有同名预设，请换一个名称以便区分。");
      return;
    }
    const item = await api.presets.save({
      id: presetEditingId.value || crypto.randomUUID(),
      name,
      pattern,
      isDefault: presets.value.find((preset) => preset.id === presetEditingId.value)?.isDefault || false,
    });
    presets.value = presetEditingId.value
      ? presets.value.map((preset) => preset.id === item.id ? item : preset)
      : [...presets.value, item];
    presetEditorOpen.value = false;
    say(presetEditingId.value ? "预设已更新。" : "预设已保存。");
  });
}
function presetDisplayName(preset: NamePreset, index: number) {
  return displayPresetName(preset, index, presets.value);
}
async function removePreset(item: NamePreset) {
  if (item.isDefault) return;
  presetToDelete.value = item;
}
async function confirmRemovePreset() {
  const item = presetToDelete.value;
  if (!item) return;
  await runAction(async () => {
    await api.presets.remove(item.id);
    presets.value = presets.value.filter((preset) => preset.id !== item.id);
    if (backupPreset.value === item.id) {
      backupPreset.value = (presets.value.find((preset) => preset.isDefault) ?? presets.value[0])?.id ?? "";
    }
    presetToDelete.value = null;
    say("预设已删除。");
  });
}
async function runAudit() {
  await runAction(async () => {
    auditResult.value = await api.audit.run();
    if (api.local) {
      healthyReplicas.value = (await api.local.replicas()).filter(
        (r) => r.verified,
      );
      restorePath.value = healthyReplicas.value[0]?.path || "";
    }
  });
}
async function restoreHealthyReplica() {
  await runAction(async () => {
    if (!restorePath.value) return;
    say(await api.audit.restore(restorePath.value, ""));
  });
}
async function restoreFile(file: MediaFile) {
  if (!isMock) {
    say("来源路径不是副本；请从审计登记的健康副本恢复。");
    return;
  }
  say(await api.audit.restore(file.path, ""));
}
async function createDelivery() {
  await runAction(async () => {
    const item = await api.delivery.create(
      deliveryName.value,
      deliverySelection.value,
      deliveryContact.value,
      deliveryManifest.value,
    );
    say(
      isMock
        ? `演示交付包 ${item.id}`
        : `交付任务 ${item.id} 已登记，请查看实际任务状态。`,
    );
    if (!isMock) {
      await refreshHistory();
      const task = tasks.value.find((t) => t.id === item.id);
      if (task) await openTask(task);
    }
  });
}
async function clearHistory() {
  await runAction(async () => {
    await api.history.clear();
    tasks.value = [];
    showModal.value = "";
    say("归档历史已清空，媒体文件保留。");
  });
}
async function renameTask(task: ArchiveTask) {
  taskToRename.value = task;
  taskRenameDraft.value = task.name;
}
async function saveTaskRename() {
  const task = taskToRename.value;
  const name = taskRenameDraft.value.trim();
  if (!task || !name) {
    say("记录名称不能为空。");
    return;
  }
  await runAction(async () => {
    await api.history.rename(task.id, name);
    task.name = name;
    taskToRename.value = null;
    say("归档记录名称已更新。");
  });
}
async function resetSettings() {
  try {
    Object.assign(settings, await api.settings.reset());
    document.documentElement.dataset.theme = settings.theme;
  } catch (error) {
    showError(error);
  }
}
function setPage(next: Page) {
  page.value = next;
  taskDetail.value = next === "task" ? selectedTask.value : null;
  if (next === "history") void refreshHistory().catch(showError);
  if (next === "library") void searchFiles().catch(showError);
  if (next === "presets")
    void api.presets
      .list()
      .then((value) => (presets.value = value))
      .catch(showError);
}
function openBaiduSettings() {
  setPage("settings");
  void nextTick(() => {
    document.getElementById("cloud")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
function openAgentModelSettings() {
  setPage("settings");
  void nextTick(() => {
    document.getElementById("agent-model")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
function toggleGlobalSearch() {
  globalSearchOpen.value = !globalSearchOpen.value;
  globalSearchQuery.value = "";
}
function chooseGlobalSearch(next: Page) {
  setPage(next);
  globalSearchOpen.value = false;
  globalSearchQuery.value = "";
}
function submitGlobalSearch() {
  const match = globalSearchMatches.value[0];
  if (match) chooseGlobalSearch(match.id);
}
function taskStateLabel(state: TaskState) {
  return (
    {
      queued: "排队中",
      running: "进行中",
      paused: "已暂停",
      success: "已完成",
      partial: "部分完成",
      cancelled: "已取消",
      failed: "失败",
    } as Record<TaskState, string>
  )[state];
}
function baiduTaskStateLabel(state: string) {
  return ({
    queued: "等待上传",
    uploading: "上传中",
    failed: "上传失败",
    completed: "已上传并核验",
    cancelled: "已取消",
    committing: "正在核对",
    commit_uncertain: "结果待核对",
  } as Record<string, string>)[state] || "状态未知";
}
</script>

<template>
  <TrayAgentPanel v-if="isTrayAgentWindow" />
  <div
    v-else
    class="app-shell"
    :data-api-mode="api.mode"
    :inert="!!pendingConfirmation || !!analysis || !!taskReport"
  >
    <aside class="sidebar">
      <div class="brand-row">
        <img class="brand-mark-img" src="/yingxu-app-icon.png" alt="影序应用图标" />
        <div>
          <b>影序</b>
        </div>
      </div>
      <nav class="side-nav">
        <section v-for="group in navGroups" :key="group.title">
          <h2>{{ group.title }}</h2>
          <button
            v-for="item in group.items"
            :key="item.id"
            :class="['nav-item', { active: page === item.id }]"
            :aria-label="item.label"
            :title="item.label"
            @click="setPage(item.id)"
          >
            <component :is="item.icon" :size="17" /><span>{{ item.label }}</span
            ><i
              v-if="
                item.id === 'backup' && tasks.some((t) => t.state === 'running')
              "
              class="nav-dot"
            ></i>
          </button>
        </section>
      </nav>
      <div class="side-bottom">
        <button
          class="nav-item"
          :class="{ active: page === 'settings' }"
          aria-label="偏好设置"
          title="偏好设置"
          @click="setPage('settings')"
        >
          <Settings2 :size="17" /><span>偏好设置</span>
        </button>
        <button class="workspace-switch">
          <span class="workspace-avatar">{{ displayName.slice(0, 1) }}</span
          ><span
            ><b>{{ displayName }} 的空间</b></span
          ><ChevronDown :size="14" />
        </button>
      </div>
    </aside>
    <section class="main-area">
      <header class="topbar">
        <div class="breadcrumbs">
          <span>影序</span><ChevronRight :size="13" /><b>{{ activeTitle }}</b>
        </div>
        <div class="top-actions">
          <span class="demo-chip"
            ><i></i>{{ isMock ? "演示数据" : "本地数据" }}</span
          >
          <div class="search-action-wrap">
            <button
              class="icon-button"
              aria-label="搜索工作区和工具"
              :aria-expanded="globalSearchOpen"
              @click="toggleGlobalSearch"
            >
              <Search :size="17" /></button
            ><span
              v-if="!globalSearchOpen"
              class="search-tooltip"
              role="tooltip"
              >搜索</span
            >
            <div
              v-if="globalSearchOpen"
              class="global-search-popover"
              @keydown.esc="globalSearchOpen = false"
            >
              <form
                class="global-search-field"
                @submit.prevent="submitGlobalSearch"
              >
                <Search :size="16" /><input
                  v-model="globalSearchQuery"
                  autofocus
                  placeholder="搜索工作区和工具"
                  aria-label="搜索工作区和工具"
                /><button
                  v-if="globalSearchQuery"
                  type="button"
                  class="global-search-clear"
                  aria-label="清除搜索"
                  @click="globalSearchQuery = ''"
                >
                  ×
                </button>
              </form>
              <div
                v-if="globalSearchQuery.trim() && globalSearchMatches.length"
                class="global-search-results"
              >
                <button
                  v-for="item in globalSearchMatches"
                  :key="item.id"
                  class="global-search-result"
                  @click="chooseGlobalSearch(item.id)"
                >
                  <component :is="item.icon" :size="15" /><span>{{
                    item.label
                  }}</span
                  ><small>{{ item.group }}</small>
                </button>
              </div>
              <div
                v-else-if="globalSearchQuery.trim()"
                class="global-search-empty"
              >
                未搜索到相关页面
              </div>
              <div v-else class="global-search-hint">
                搜索工作区与工具，输入完整名称可直接跳转
              </div>
            </div>
          </div>
          <button
            class="icon-button"
            aria-label="通知"
            title="通知"
            @click="say('当前没有新的演示通知。')"
          >
            <Bell :size="17" /></button
          ><span class="top-divider"></span
          ><button
            class="theme-button"
            @click="
              updateSetting(
                'theme',
                settings.theme === 'light' ? 'dark' : 'light',
              )
            "
          >
            <component
              :is="settings.theme === 'light' ? Sun : Moon"
              :size="15"
            />{{ settings.theme === "light" ? "浅色" : "深色" }}
          </button>
        </div>
      </header>
      <div :class="['page-scroll', { 'agent-page-scroll': page === 'agent' }]">
        <div :class="['page-content', { 'agent-page-content': page === 'agent' }]">
          <div v-if="notice" ref="toastEl" class="toast inline-toast">{{ notice }}</div>
          <template v-if="page === 'home' && !isMock"
            ><PageHeading
              title="工作台"
              :description="props.testTransport"
            />
            <section class="panel native-home-summary">
              <div class="native-home-cluster">
                <div class="native-overview-heading">
                  <div>
                    <h3>本地资料概况</h3>
                  </div>
                  <span :class="['state-pill', hostStatus.includes('已连接') ? 'success' : 'queued']"><i :class="['status-dot', hostStatus.includes('已连接') ? 'online' : 'running']"></i> {{ hostStatus.includes('已连接') ? '本地服务已连接' : hostStatus }}</span>
                </div>
                <div class="native-metrics">
                  <span><b>{{ summary.fileCount.toLocaleString() }}</b><small>已索引文件</small></span>
                  <span><b>{{ summary.totalSize || '—' }}</b><small>资料库容量</small></span>
                  <span><b>{{ summary.reviewCount.toLocaleString() }}</b><small>待复核素材</small></span>
                </div>
                <div class="native-home-actions">
                  <button class="primary-button" @click="setPage('backup')">开始本地备份</button>
                  <button class="secondary-button" @click="setPage('library')">打开资料库</button>
                  <button class="secondary-button" @click="setPage('history')">查看归档记录</button>
                </div>
              </div>
            </section>
            <section class="content-grid native-home-lower">
              <div class="panel">
                <div class="panel-heading">
                  <div>
                    <h3>最近本地任务</h3>
                  </div>
                  <button class="text-button" @click="setPage('history')">全部记录 <ArrowRight :size="14" /></button>
                </div>
                <div v-if="tasks.length" class="native-task-list">
              <button
                v-for="task in tasks.slice(0, 4)"
                :key="task.id"
                class="native-task"
                @click="openTask(task)"
              >
                    <span class="task-icon"><Archive :size="16" /></span>
                    <span class="native-task-main">
                      <b>{{ task.name }}</b>
                      <small>{{ task.createdAt }} · {{ task.files }} 个文件 · {{ task.size }}</small>
                      <span class="native-task-track"><i :style="{ width: `${Math.max(0, Math.min(100, task.progress))}%` }"></i></span>
                    </span>
                    <span class="native-task-status">
                      <span :class="['state-pill', task.state]">{{ taskStateLabel(task.state) }}</span>
                      <small>{{ task.progress }}%</small>
                    </span>
              </button>
                </div>
                <div v-else class="native-home-empty">
                  <span class="task-icon"><Archive :size="16" /></span>
                  <span><b>尚无本地任务</b></span>
                  <button class="text-button" @click="setPage('backup')">开始备份 <ArrowRight :size="13" /></button>
                </div>
              </div>
              <div class="panel quick-panel native-home-quick">
                <div class="panel-heading native-baidu-heading">
                  <div><h3>百度网盘</h3></div>
                  <span :class="['state-pill', dashboardBaiduStatus.tone]">{{ dashboardBaiduStatus.label }}</span>
                </div>
                <p class="native-baidu-detail">{{ dashboardBaiduStatus.detail }}</p>
                <div class="native-baidu-stats" aria-label="百度网盘上传统计">
                  <div><b>{{ dashboardBaiduProvider?.authorized && canUseBaidu ? dashboardBaiduCounts.queued : "—" }}</b><small>等待上传</small></div>
                  <div><b>{{ dashboardBaiduProvider?.authorized && canUseBaidu ? dashboardBaiduCounts.uploading : "—" }}</b><small>上传中</small></div>
                  <div><b>{{ dashboardBaiduProvider?.authorized && canUseBaidu ? dashboardBaiduCounts.verified : "—" }}</b><small>已核验</small></div>
                </div>
                <div class="native-baidu-latest">
                  <b>最近上传</b>
                  <span v-if="latestDashboardBaiduTask">
                    <span>{{ latestDashboardBaiduTask.name }}</span>
                    <small>{{ baiduTaskStateLabel(latestDashboardBaiduTask.state) }} · {{ latestDashboardBaiduTask.chunksTotal ? Math.round(latestDashboardBaiduTask.chunksDone / latestDashboardBaiduTask.chunksTotal * 100) : 0 }}%</small>
                  </span>
                  <small v-else>{{ dashboardBaiduProvider?.authorized && canUseBaidu ? "暂无上传记录" : "连接后显示上传记录" }}</small>
                </div>
                <div class="native-baidu-actions">
                  <button class="secondary-button compact" @click="openBaiduSettings">管理网盘</button>
                  <button class="primary-button compact" :disabled="!canUseBaidu || !dashboardBaiduProvider?.authorized || !dashboardBaiduProvider.realUploadAvailable" @click="setPage('library')">选择素材上传</button>
                </div>
              </div>
            </section></template
          ><template v-else-if="page === 'home'">
            <header class="welcome-row">
              <div>
                <span class="eyebrow">桌面工作空间 · 演示模式</span>
                <h1>早上好，{{ displayName }} <span>☀</span></h1>
              </div>
              <button
                class="primary-button"
                @click="
                  backupStep = 1;
                  setPage('backup');
                "
              >
                <Plus :size="16" /> 新建备份任务
              </button>
            </header>
            <section class="hero-card">
              <div>
                <span class="hero-eyebrow"
                  ><i class="status-dot running"></i>
                  {{ tasks[0]?.phase || "任务状态" }} ·
                  {{ tasks[0]?.progress || 0 }}%</span
                >
                <h2>{{ tasks[0]?.name || "欢迎开始你的第一次归档" }}</h2>
                <div class="progress-line">
                  <i :style="{ width: `${tasks[0]?.progress || 0}%` }"></i>
                </div>
                <div class="hero-meta">
                  <span>{{ tasks[0]?.source || "尚无来源" }}</span
                  ><b>{{ tasks[0]?.speed || "等待任务" }}</b>
                </div>
              </div>
              <span class="hero-art"
                ><Image :size="42" /><ShieldCheck :size="22" /></span
              ><button
                class="hero-link"
                @click="tasks[0] && openTask(tasks[0])"
              >
                <ArrowRight :size="17" />
              </button>
            </section>
            <section class="stat-grid">
              <article class="stat-card">
                <span class="stat-icon green"><Database :size="17" /></span
                ><small>已归档文件</small
                ><b>{{ summary.fileCount.toLocaleString() }} <em>个</em></b
                ><span>{{ summary.totalSize }} 安全副本</span>
              </article>
              <article class="stat-card">
                <span class="stat-icon gold"><Activity :size="17" /></span
                ><small>近 30 天任务</small><b>{{ tasks.length }} <em>个</em></b
                ><span>包含部分完成与失败记录</span>
              </article>
              <article class="stat-card">
                <span class="stat-icon blue"><Cloud :size="17" /></span
                ><small>备份目的地</small
                ><b>{{ summary.destinations }} <em>个</em></b
                ><span>网盘状态为演示数据</span>
              </article>
              <article class="stat-card">
                <span class="stat-icon violet"><Sparkles :size="17" /></span
                ><small>质量待复核</small
                ><b>{{ summary.reviewCount }} <em>项</em></b
                ><span>不会自动删除原片</span>
              </article>
            </section>
            <section class="content-grid">
              <div class="panel">
                <div class="panel-heading">
                  <div>
                    <h3>最近归档</h3>
                  </div>
                  <button class="text-button" @click="setPage('history')">
                    全部记录 <ArrowRight :size="14" />
                  </button>
                </div>
                <div class="task-list">
                  <button
                    v-for="task in tasks.slice(0, 4)"
                    :key="task.id"
                    class="task-row"
                    @click="openTask(task)"
                  >
                    <span class="task-icon"><Archive :size="17" /></span
                    ><span class="task-name"
                      ><b>{{ task.name }}</b
                      ><small
                        >{{ task.createdAt }} · {{ task.files }} 个 ·
                        {{ task.size }}</small
                      ></span
                    ><span class="task-dests"
                      ><i
                        v-for="dest in task.destinations"
                        :key="dest.id"
                        :class="['mini-state', dest.state]"
                        >{{ dest.name }} · {{ taskStateLabel(dest.state) }}</i
                      ></span
                    ><span :class="['state-pill', task.state]">{{
                      taskStateLabel(task.state)
                    }}</span
                    ><ChevronRight :size="15" />
                  </button>
                </div>
              </div>
              <div class="panel quick-panel">
                <div class="panel-heading">
                  <div>
                    <h3>继续处理</h3>
                  </div>
                  <WandSparkles :size="17" />
                </div>
                <button class="quick-action" @click="setPage('backup')">
                  <ArrowDownToLine :size="17" /><span
                    ><b>复制内容</b></span
                  ><ArrowRight :size="14" /></button
                ><button class="quick-action" @click="setPage('health')">
                  <ShieldCheck :size="17" /><span
                    ><b>备份健康审计</b></span
                  ><ArrowRight :size="14" /></button
                ><button class="quick-action" @click="setPage('agent')">
                  <Sparkles :size="17" /><span
                    ><b>询问 Agent</b></span
                  ><ArrowRight :size="14" />
                </button>
              </div>
            </section>
            <section class="panel notice-card">
              <ShieldCheck :size="18" />
              <div>
                <b>安全提醒</b
                ><span
                  >浏览器预览仅展示演示数据。请在桌面 App 中操作真实文件。</span
                >
              </div>
              <button class="text-button" @click="setPage('settings')">
                查看隐私设置 <ArrowRight :size="13" />
              </button>
            </section>
          </template>

          <template v-else-if="page === 'backup'">
            <PageHeading title="复制内容" />
            <div class="stepper">
              <button
                v-for="(label, index) in [
                  '来源扫描',
                  '复制目的地',
                  '命名预览',
                  '确认摘要',
                ]"
                :key="label"
                :class="{
                  current: backupStep === index + 1,
                  done: backupStep > index + 1,
                }"
                :disabled="!canEnterStep(index + 1, wizardContext)"
                @click="backupStep = index + 1"
              >
                <i>{{ backupStep > index + 1 ? "✓" : index + 1 }}</i
                >{{ label }}
              </button>
            </div>
            <section
              class="panel flow-panel"
              :class="{
                'backup-selection-panel': backupStep <= 2,
                'backup-naming-panel': backupStep === 3,
              }"
            >
              <template v-if="backupStep === 1"
                ><div class="panel-heading">
                  <h3>选择来源</h3>
                </div>
                <button
                  ref="addBackupSourceButton"
                  type="button"
                  class="backup-drop-zone"
                  :class="{ 'is-dragging': backupDropHover }"
                  :disabled="scanBusy || operationBusy"
                  @click="scanSource()"
                >
                  <Folder :size="26" aria-hidden="true" />
                  <strong>{{ scanBusy ? "扫描中…" : "添加文件" }}</strong>
                  <span v-if="!scanBusy">点击选择，或拖入一个文件或文件夹</span>
                </button>
                <div v-if="detectedCards.length" class="card-detect-list">
                  <div
                    v-for="card in detectedCards"
                    :key="card.mountKey"
                    class="source-card card-identity"
                  >
                    <HardDrive :size="20" />
                    <div>
                      <b>{{ card.customName || card.label || card.mountPoint }} · 已识别</b
                      ><span
                        >{{ card.note || "未填写备注" }} · {{ card.mountPoint }} ·
                        {{ volumeSummary(card) }}</span
                      >
                    </div>
                    <div class="card-identity-actions">
                      <button
                        class="text-button"
                        @click="useCardAsSource(card)"
                      >
                        用作来源
                      </button>
                      <button
                        class="text-button"
                        @click="editCardLabel(card)"
                      >
                        名称备注
                      </button>
                    </div>
                  </div>
                </div>
                <div v-if="sources.length" class="backup-selection-slot">
                  <div
                    class="source-card backup-source-card"
                    @contextmenu.prevent="openBackupSourceMenu"
                    @keydown.esc.stop="backupSourceMenuOpen = false"
                  >
                    <HardDrive :size="22" />
                    <div>
                      <b :title="sources[0].name">{{ sources[0].name }} · 已连接</b
                      ><span :title="sources[0].path"
                        >{{ sources[0].path }} ·
                        {{ sources[0].files.toLocaleString() }} 个文件 ·
                        {{ sources[0].size }}</span
                      >
                    </div>
                    <CheckCircle2 :size="18" class="backup-source-ready" aria-hidden="true" />
                    <button
                      type="button"
                      class="backup-source-remove"
                      title="移除来源"
                      aria-label="移除来源"
                      :disabled="scanBusy || operationBusy"
                      @click="removeBackupSource"
                    >
                      <X :size="18" />
                    </button>
                    <div v-if="backupSourceMenuOpen" class="backup-source-menu">
                      <button
                        ref="backupSourceMenuButton"
                        type="button"
                        aria-label="从本次复制中删除来源"
                        @blur="backupSourceMenuOpen = false"
                        @click="removeBackupSource"
                      >删除</button>
                    </div>
                  </div>
                </div>
              </template
              >
              <template v-else-if="backupStep === 2"
                ><div class="panel-heading">
                  <h3>选择复制目的地</h3>
                </div>
                <template v-if="!isMock">
                  <button
                    type="button"
                    class="backup-drop-zone"
                    ref="chooseBackupTargetButton"
                    @click="chooseBackupDestination"
                  >
                    <Folder :size="26" aria-hidden="true" />
                    <strong>选择本地目录</strong>
                  </button>
                  <div v-if="backupTargets.length" class="backup-selection-slot backup-target-list option-list">
                    <div
                      v-for="target in backupTargets"
                      :key="target"
                      class="source-card backup-source-card"
                      @contextmenu.prevent="openBackupTargetMenu(target)"
                      @keydown.esc.stop="backupTargetMenu = null"
                    >
                      <HardDrive :size="22" aria-hidden="true" />
                      <div><b :title="target">{{ target }}</b></div>
                      <CheckCircle2 :size="18" class="backup-source-ready" aria-hidden="true" />
                      <button
                        type="button"
                        class="backup-source-remove"
                        title="移除目的地"
                        aria-label="移除目的地"
                        :disabled="operationBusy"
                        @click="removeBackupTarget(target)"
                      >
                        <X :size="18" />
                      </button>
                      <div v-if="backupTargetMenu === target" class="backup-source-menu backup-target-menu">
                        <button
                          :ref="(element) => { backupSourceMenuButton = element as HTMLButtonElement | null }"
                          type="button"
                          aria-label="从本次复制中删除目的地"
                          @blur="backupTargetMenu = null"
                          @click="removeBackupTarget(target)"
                        >删除</button>
                      </div>
                    </div>
                  </div>
                </template>
                <div v-else class="option-list">
                  <label
                    v-for="item in [
                      {
                        id: 'local',
                        name: '本机硬盘',
                        meta: 'Mac Studio / 摄影归档 · 可用 616 GB',
                      },
                      {
                        id: 'baidu',
                        name: '百度网盘',
                        meta: '需要官方账号授权',
                      },
                    ]"
                    :key="item.id"
                    class="option-row"
                    ><input
                      v-model="backupTargets"
                      type="checkbox"
                      :value="item.id"
                      :disabled="item.id !== 'local'"
                    /><span
                      ><b>{{ item.name }}</b
                      ><small>{{ item.meta }}</small></span
                    ><span class="demo-label">{{
                      item.id === "local" ? "可用" : "待接入"
                    }}</span></label
                  >
                </div>
              </template
              >
              <template v-else-if="backupStep === 3">
                <div class="panel-heading">
                  <h3>命名规则</h3>
                  <button class="text-button" @click="setPage('presets')">
                    管理预设 <ArrowRight :size="13" />
                  </button>
                </div>
                <div class="backup-naming-tools">
                  <label class="backup-naming-preset">
                    <span class="field-label">导入预设</span>
                    <select v-model="backupPreset" class="select-field">
                      <option v-for="(preset, index) in presets" :key="preset.id" :value="preset.id">
                        {{ presetDisplayName(preset, index) }} · {{ preset.pattern }}
                      </option>
                    </select>
                  </label>
                  <label v-if="!isMock" class="backup-naming-recognition">
                    <input
                      type="checkbox"
                      role="switch"
                      :checked="namingEnabled"
                      :disabled="namingModelChecking"
                      @change="setNamingRecognition(($event.target as HTMLInputElement).checked)"
                    />
                    <span>
                      <strong>自动识别</strong>
                      <small>{{ namingBusy ? "识别中…" : namingModelChecking ? "检测模型…" : namingModelLabel }}</small>
                    </span>
                  </label>
                </div>
                <div v-if="!isMock" class="two-column-fields backup-naming-fields">
                  <label
                    v-for="([key, label], index) in backupNamingFields"
                    :key="`${key}-${index}`"
                  >
                    <span>{{ label }}</span>
                    <input v-model="namingValues[key]" @input="namingEditedFields.add(key)" />
                  </label>
                </div>
                <div v-else class="rule-chips">
                  <span>拍摄日期</span><ChevronRight :size="13" /><span
                    >事件名称</span
                  ><ChevronRight :size="13" /><span>设备型号</span
                  ><button
                    class="secondary-button compact"
                    @click="
                      say(
                        '规则编辑表单已在 V2 预览中留位，复杂规则由本机任务接口生成。',
                      )
                    "
                  >
                    <Plus :size="13" />编辑规则
                  </button>
                </div>
                <div v-if="isMock" class="path-preview">
                  <Folder :size="15" />摄影归档 / 2025 / 04-21_海边日落 / Sony_A7_IV
                </div>
                <label class="check-row"
                  ><input
                    v-model="settings.verify"
                    type="checkbox"
                  />复制后校验完整性（SHA-256）</label
                ></template
              >
              <template v-else
                ><div class="panel-heading">
                  <div>
                    <h3>确认复制任务</h3>
                    <p>
                      {{
                        isMock
                          ? "确认后启动演示任务。"
                          : removeSourceAfterCopy
                            ? "预检并确认转移；校验通过后仍需再次确认移除来源。"
                            : "预检后确认复制。"
                      }}
                    </p>
                  </div>
                  <span class="state-pill queued">等待确认</span>
                </div>
                <dl class="summary-list">
                  <div>
                    <dt>来源</dt>
                    <dd>{{ sources[0]?.path || "SD_CARD/DCIM（示例）" }}</dd>
                  </div>
                  <div>
                    <dt>复制目标</dt>
                    <dd>
                      {{
                        isMock
                          ? backupTargets
                              .map((id) =>
                                id === "local"
                                  ? "本机硬盘"
                                  : id === "baidu"
                                    ? "百度网盘"
                                    : "百度网盘",
                              )
                              .join("、")
                          : backupTargets.join("、") || "请选择目标"
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>命名预设</dt>
                    <dd>
                      {{
                        presets.find((p) => p.id === backupPreset)?.name ||
                        "默认规则"
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>文件与校验</dt>
                    <dd>
                      {{ sources[0]?.files || 0 }} 个 ·
                      {{ sources[0]?.size || "—" }} ·
                      {{ settings.verify || removeSourceAfterCopy ? "SHA-256" : "按设置跳过校验" }}
                    </dd>
                  </div>
                  <div>
                    <dt>方式</dt>
                    <dd>
                      {{
                        removeSourceAfterCopy
                          ? "转移：校验后移除来源"
                          : "复制：保留来源"
                      }}
                    </dd>
                  </div>
                </dl>
                <div class="copy-mode-row">
                  <label class="check-row danger-check">
                    <input v-model="removeSourceAfterCopy" type="checkbox" />
                    复制后在目标副本校验成功时移除来源（转移）
                  </label>
                  <small class="copy-mode-hint">
                    仅在目标副本 SHA-256 校验成功且来源未变化后移除来源；任务完成后还需在任务详情中再次确认。
                  </small>
                </div>
              </template>
              <div v-if="backupStep > 1 || sources.length" class="panel-actions">
                <button
                  class="secondary-button"
                  v-if="backupStep > 1"
                  @click="backupStep--"
                >
                  上一步</button
                ><span v-else></span
                ><button
                  v-if="backupStep < 4"
                  class="primary-button"
                  :disabled="scanBusy || operationBusy || (backupStep === 2 && !backupTargets.length)"
                  @click="backupStep++"
                >
                  继续
                  <ArrowRight :size="15" /></button
                ><button
                  v-else
                  class="primary-button"
                  @click="startBackup"
                  :disabled="!backupTargets.length || operationBusy"
                >
                  <Play :size="15" />{{
                    isMock
                      ? "确认并开始（演示）"
                      : removeSourceAfterCopy
                        ? "预检并确认转移"
                        : "预检并查看确认摘要"
                  }}
                </button>
              </div>
            </section>
          </template>

          <template v-else-if="page === 'library'">
            <PageHeading
              title="影像资料库"

              ><button
                v-if="!isMock"
                class="primary-button"
                @click="indexLibrary"
                :disabled="operationBusy"
              >
                选择来源并只读索引
              </button></PageHeading
            >
            <section class="panel">
              <div class="filter-toolbar">
                <div class="search-field">
                  <Search :size="16" /><input
                    v-model="libraryQuery"
                    placeholder="搜索文件名、设备、地点或路径"
                    @keydown.enter="searchFiles"
                  /><button class="text-button" @click="searchFiles">
                    搜索
                  </button>
                </div>
                <select
                  v-model="filterKind"
                  class="select-field small-select"
                  @change="searchFiles"
                >
                  <option value="all">全部类型</option>
                  <option value="photo">照片</option>
                  <option value="video">视频</option>
                  <option value="other">关联文件</option></select
                ><select
                  v-model="filterQuality"
                  class="select-field small-select"
                  @change="searchFiles"
                >
                  <option value="all">全部质量</option>
                  <option value="good">正常</option>
                  <option value="review">待复核</option>
                  <option value="unanalyzed">未分析</option>
                </select>
              </div>
              <div class="media-grid">
                <article
                  v-for="file in visibleFiles"
                  :key="file.id"
                  class="media-card"
                >
                  <div :class="['media-art', file.kind, file.qualityState]">
                    <img
                      v-if="thumbnails[file.id]"
                      :src="thumbnails[file.id]"
                      :alt="file.name"
                    /><Image
                      v-else-if="file.kind === 'photo'"
                      :size="25"
                    /><FileVideo
                      v-else-if="file.kind === 'video'"
                      :size="25"
                    /><Copy v-else :size="25" /><span>{{
                      file.kind === "photo"
                        ? "PHOTO"
                        : file.kind === "video"
                          ? "VIDEO"
                          : "SIDECAR"
                    }}</span>
                  </div>
                  <div class="media-copy">
                    <b>{{ file.name }}</b
                    ><small>{{ file.capturedAt }} · {{ file.device }}</small
                    ><small>{{ file.location }} · {{ file.size }}</small>
                    <div class="quality-row">
                      <span :class="file.qualityState">{{ file.quality }}</span
                      ><button
                        v-if="!isMock && file.kind !== 'other'"
                        class="text-button"
                        @click="analyzeFile(file)"
                        :disabled="operationBusy || !localCapabilities"
                      >
                        {{
                          file.kind === "video" ? "分析视频" : "分析 / 预览"
                        }}</button
                      ><button
                        v-if="canUseBaidu"
                        class="text-button"
                        :disabled="!!baiduUploadingId"
                        @click="queueBaidu(file)"
                      >
                        {{
                          baiduUploadingId === file.id
                            ? "上传中…"
                            : "上传到百度网盘"
                        }}</button
                      ><button
                        v-if="isMock"
                        class="text-button"
                        @click="restoreFile(file)"
                      >
                        恢复副本
                      </button>
                    </div>
                  </div>
                </article>
                <div
                  v-if="libraryPage.status === 'empty'"
                  class="empty-state library-empty-state"
                >
                  没有匹配素材，请调整搜索或筛选条件。
                </div>
                <p
                  v-else-if="libraryPage.status === 'loading'"
                  class="empty-state"
                >
                  正在读取资料库…
                </p>
              </div>
              <div class="library-pager">
                <span class="pager-summary">{{
                  describeLibraryPage(libraryPage)
                }}</span>
                <button
                  class="text-button"
                  :disabled="!canLoadPreviousPage(libraryPage)"
                  @click="loadPreviousPage"
                >
                  上一页
                </button>
                <button
                  class="text-button"
                  :disabled="!canLoadNextPage(libraryPage)"
                  @click="loadNextPage"
                >
                  下一页
                </button>
              </div>
              <p
                v-if="libraryPage.status === 'error'"
                class="library-error"
                role="alert"
              >
                {{ libraryPage.error }}
              </p>
            </section>
          </template>

          <template v-else-if="page === 'history'">
            <PageHeading
              title="归档记录"

            />
            <section class="panel">
              <div class="filter-toolbar">
                <div class="search-field">
                  <Search :size="16" /><input
                    v-model="historyQuery"
                    placeholder="搜索任务名称或任务 ID"
                    @keydown.enter="refreshHistory"
                  /><button class="text-button" @click="refreshHistory">
                    搜索
                  </button>
                </div>
                <select
                  v-model="filterState"
                  class="select-field small-select"
                  @change="refreshHistory"
                >
                  <option value="all">全部状态</option>
                  <option value="success">成功</option>
                  <option value="partial">部分完成</option>
                  <option value="running">进行中</option>
                  <option value="paused">暂停</option>
                  <option value="cancelled">已取消</option>
                  <option value="failed">失败</option></select
                ><button
                  class="secondary-button"
                  @click="showModal = 'clear-history'"
                >
                  清空历史
                </button>
              </div>
              <div class="history-list">
                <article
                  v-for="task in tasks"
                  :key="task.id"
                  class="history-row"
                >
                  <div class="task-icon"><Archive :size="17" /></div>
                  <div class="task-name">
                    <b>{{ task.name }}</b
                    ><small
                      >{{ task.id }} · {{ task.createdAt }} ·
                      {{ task.files }} 个 · {{ task.size }}</small
                    >
                  </div>
                  <div class="task-dests">
                    <i
                      v-for="destination in task.destinations"
                      :key="destination.id"
                      :class="['mini-state', destination.state]"
                      >{{ destination.name }} ·
                      {{ taskStateLabel(destination.state)
                      }}{{
                        destination.error ? `：${errorText(destination.error)}` : ""
                      }}</i
                    >
                  </div>
                  <span :class="['state-pill', task.state]">{{
                    taskStateLabel(task.state)
                  }}</span
                  ><button class="text-button" @click="renameTask(task)">
                    改名</button
                  ><button
                    class="secondary-button compact"
                    @click="openTask(task)"
                  >
                    详情 / 报告
                  </button>
                </article>
                <div v-if="!tasks.length" class="empty-state">
                  没有符合条件的归档记录。
                </div>
              </div>
            </section>
          </template>

          <template v-else-if="page === 'task'">
            <PageHeading
              :eyebrow="selectedTask?.id"
              title="任务详情与报告"
              ><button class="secondary-button" @click="setPage('history')">
                <Archive :size="15" />返回归档记录
              </button></PageHeading
            >
            <section v-if="selectedTask" class="task-detail-layout">
              <div class="panel">
                <div class="panel-heading">
                  <div>
                    <h3>{{ selectedTask.name }}</h3>
                    <p>
                      {{ selectedTask.createdAt }} · 来源：{{
                        selectedTask.source
                      }}
                    </p>
                  </div>
                  <span :class="['state-pill', selectedTask.state]">{{
                    taskStateLabel(selectedTask.state)
                  }}</span>
                </div>
                <div class="detail-progress">
                  <div class="progress-line">
                    <i :style="{ width: `${selectedTask.progress}%` }"></i>
                  </div>
                  <b>{{ selectedTask.progress }}%</b
                  ><span>{{ selectedTask.phase }}</span>
                </div>
                <div
                  v-if="selectedTask.error"
                  class="result-banner failed"
                  role="alert"
                >
                  <b>任务错误</b><span>{{ errorText(selectedTask.error) }}</span>
                </div>
                <div
                  v-if="resultSummary"
                  :class="['result-banner', resultSummary.state]"
                >
                  <b>{{ resultSummary.headline }}</b
                  ><span>{{ resultSummary.detail }}</span>
                </div>
                <div class="detail-stats">
                  <span
                    ><b>{{ selectedTask.files }}</b> 计划文件</span
                  ><span
                    ><b>{{ selectedTask.size }}</b> 数据量</span
                  ><span
                    ><b>{{ selectedTask.speed }}</b> 当前速度</span
                  >
                </div>
                <p
                  v-if="
                    selectedTask.state === 'running' &&
                    selectedTask.currentFile
                  "
                  class="current-file"
                >
                  正在写入：{{ selectedTask.currentFile }}
                </p>
                <div class="destination-list">
                  <h4>目的地结果</h4>
                  <div
                    v-for="destination in selectedTask.destinations"
                    :key="destination.id"
                    class="destination-row"
                  >
                    <Cloud :size="17" /><span
                      ><b>{{ destination.name }}</b
                      ><small>{{
                        destination.error
                          ? errorText(destination.error)
                          : `阶段：${taskStateLabel(destination.state)} · ${destination.progress}%`
                      }}</small></span
                    ><span :class="['state-pill', destination.state]">{{
                      taskStateLabel(destination.state)
                    }}</span
                    ><button
                      v-if="canRetryTarget(selectedTask, destination.id)"
                      class="secondary-button compact"
                      @click="
                        api.history
                          .retry(selectedTask.id, destination.id)
                          .then((task) => {
                            taskDetail = task;
                            say('失败目标正在演示重试。');
                          })
                      "
                    >
                      重试此目标
                    </button>
                  </div>
                </div>
                <div class="panel-actions">
                  <button
                    v-if="canControl(selectedTask.state, 'pause')"
                    class="secondary-button"
                    @click="controlTask('pause')"
                  >
                    暂停</button
                  ><button
                    v-if="canControl(selectedTask.state, 'resume')"
                    class="secondary-button"
                    @click="controlTask('resume')"
                  >
                    继续</button
                  ><button
                    v-if="canControl(selectedTask.state, 'cancel')"
                    class="danger-button"
                    @click="controlTask('cancel')"
                  >
                    取消剩余任务</button
                  ><button class="secondary-button" @click="viewReport">
                    查看报告</button
                  ><button
                    v-if="!isMock"
                    class="secondary-button"
                    @click="exportReport"
                    :disabled="operationBusy"
                  >
                    导出报告</button
                  ><button
                    v-if="
                      !isMock &&
                      selectedTask.state === 'success' &&
                      selectedTask.kind === 'transfer'
                    "
                    class="secondary-button"
                    @click="stageSource"
                    :disabled="operationBusy"
                  >
                    转移任务：再次确认来源暂存
                  </button>
                </div>
              </div>
              <aside class="panel report-panel">
                <h3>报告摘要</h3>
                <dl class="summary-list">
                  <div>
                    <dt>完整性</dt>
                    <dd>
                      {{
                        (selectedTask?.verify ?? settings.verify)
                          ? "SHA-256 校验"
                          : "校验已跳过"
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>来源安全</dt>
                    <dd>
                      {{
                        selectedTask.kind === "transfer"
                          ? "来源安全以实际报告为准，暂存需再次确认"
                          : "普通备份保留来源"
                      }}
                    </dd>
                  </div>
                </dl>
              </aside>
            </section>
          </template>

          <template v-else-if="page === 'agent'"
            ><p v-if="showLocalAgentAdapterNotice" class="integration-banner">
              当前桌面环境未接入本机 Agent 模型适配器，Agent 对话不可用。
            </p>
            <PageHeading
              title="Agent 助手"

            ><button class="secondary-button agent-settings-trigger" type="button" aria-label="Agent 设置" title="在偏好设置中管理 Agent 与模型" @click="openAgentModelSettings"><Settings2 :size="15" />设置</button></PageHeading>
            <section class="agent-layout">
              <aside class="panel agent-aside">
                <button
                  class="primary-button full-width"
                  :disabled="modelConsentRef?.isBusy()"
                  @click="requestNewAgentConversation"
                >
                  <Plus :size="15" />新建对话
                </button>
                <h4>最近对话</h4>
                <div class="agent-conversation-list">
                  <div v-for="conversation in agentConversations" :key="conversation.id" :class="['conversation-item', { active: conversation.id === activeAgentConversationId }]">
                    <button class="conversation-link" type="button" :disabled="modelConsentRef?.isBusy()" @click="openAgentConversation(conversation.id)">
                      <Sparkles :size="14" /><span>{{ conversation.title }}</span>
                      <small>{{ new Date(conversation.updatedAt).toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) }}</small>
                    </button>
                    <button class="conversation-delete" type="button" :disabled="conversation.id === activeAgentConversationId && modelConsentRef?.isBusy()" :aria-label="`删除对话：${conversation.title}`" title="删除对话" @click="deleteAgentConversation(conversation.id)">删除</button>
                  </div>
                  <p v-if="!agentConversations.length" class="agent-conversation-empty">暂无对话，点击“新建对话”开始。</p>
                </div>
              </aside>
              <div class="panel chat-panel">
                <div ref="agentChatScrollRef" :class="['chat-scroll', { 'chat-scroll-empty': agentMessages.length === 0 }]">
                  <div class="agent-welcome">
                    <span class="agent-orb"><Sparkles :size="20" /></span
                    ><b>你好</b>
                  </div>
                  <div
                    v-for="(message, index) in agentMessages"
                    :key="index"
                    :class="['message-row', message.role]"
                  >
                    <span v-if="message.role !== 'user'" class="agent-mini">✦</span>
                    <div class="message-content">
                      <p><template v-for="(part, segmentIndex) in agentTextSegments(message.text)" :key="segmentIndex"><strong v-if="segmentIndex % 2">{{ part }}</strong><template v-else>{{ part }}</template></template></p>
                      <div
                        v-if="message.reply?.matches.length"
                        class="match-list"
                      >
                        <article
                          v-for="match in message.reply.matches"
                          :key="match.kind === 'media' ? match.media.id : match.kind === 'local_media' ? match.media.mediaId : `${match.deviceId}:${match.jobId}`"
                        >
                          <Image :size="15" /><span
                            ><b>{{ match.kind === "media" || match.kind === "local_media" ? match.media.name : match.name }}</b
                            ><small
                              >{{ match.kind === "media" ? `${match.media.path} · ${match.media.quality}` : match.kind === "local_media" ? `${match.media.kind} · ${formatBytes(match.media.bytes)} · ${match.media.qualityState}` : `已同步任务 · ${match.state} · 设备 ${match.deviceId} · ${match.jobId}` }}</small
                            ></span
                          >
                        </article>
                      </div>
                      <div
                        v-if="message.reply?.proposedAction"
                        class="action-plan"
                      >
                        <b>待确认操作计划</b
                        ><span
                          >操作：{{ message.reply.proposedAction.kind === "open" ? "打开" : message.reply.proposedAction.kind }} ·
                          {{ message.reply.proposedAction.label }}</span
                        ><span
                          >对象：{{
                            message.reply.proposedAction.objects.join("、")
                          }}</span
                        ><span
                          >目标：{{ message.reply.proposedAction.target }}</span
                        >
                        <small v-if="message.actionId"
                          >等待你在确认卡片里明确同意或拒绝。</small
                        >
                      </div>
                    </div>
                  </div>
                  <div v-if="agentThinking" class="message-row assistant typing-row" role="status" aria-live="polite">
                    <span class="agent-mini">✦</span>
                    <div class="message-content typing-content">
                      <p>
                        <span class="typing-label">正在思考</span>
                        <span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                      </p>
                    </div>
                  </div>
                </div>
                <p v-if="activeAgentConversation?.unresolved" role="status" class="safety-callout">
                  此对话已转为只读。请新建对话继续。
                </p>
                <p v-else-if="agentHasArchivedUnresolvedTurn" role="status" class="safety-callout">
                  上一轮尚未确认，原记录已保留。
                </p>
                <ModelConsent :key="agentConversationKey" ref="modelConsentRef" :service="api.model" :conversation-id="activeAgentConversationId" :query="agentInput" :hide-status="true" :auto-confirm="true" @reply="appendModelReply" @unavailable="say" />
                <form class="composer" @submit.prevent="askAgent">
                  <input
                    v-model="agentInput"
                    placeholder="例如：把今天的 RAW 文件整理到项目目录…"
                  />
                  <select
                    v-if="api.modelProviderConfig"
                    v-model="agentSelectedModel"
                    class="agent-composer-model"
                    aria-label="切换 Agent 模型"
                    :disabled="agentModelBusy || !agentModelConfig"
                    @change="selectAgentModel"
                  >
                    <option v-if="!agentModelConfig" value="">{{ agentModelBusy ? '读取模型…' : '选择模型' }}</option>
                    <option v-else-if="!agentSelectedModel" value="" disabled>选择已安装的本机模型或配置云端模型</option>
                    <option v-else-if="agentModelConfig.configured && agentModelConfig.provider !== 'ollama'" :value="agentModelValue">{{ agentModelBusy ? '切换中…' : agentModelLabel }}</option>
                    <option
                      v-if="agentModelConfig?.cloudKeyStored && !(agentModelConfig.configured && agentModelConfig.provider !== 'ollama')"
                      :value="`cloud:${agentModelConfig.cloudProvider || agentModelConfig.provider}:${agentModelConfig.cloudModel || agentModelConfig.model}`"
                    >
                      云端 · {{ (agentModelConfig.cloudProvider || agentModelConfig.provider) === 'deepseek' ? 'DeepSeek' : '通义千问' }} · {{ agentModelConfig.cloudModel || agentModelConfig.model }}
                    </option>
                    <option v-for="model in agentLocalModels" :key="model" :value="`local:${model}`">
                      本机 · {{ model }}
                    </option>
                  </select>
                  <button class="primary-button" type="submit" :disabled="!agentCanSend || agentThinking || modelConsentRef?.isBusy()">
                    <Send :size="15" />{{ agentThinking ? '思考中…' : '发送' }}
                  </button>
                </form>
              </div>
            </section>
            <AgentActionCard
              v-if="pendingAgentAction?.reply?.proposedAction"
              :action="pendingAgentAction.reply.proposedAction"
              :busy="agentActionBusy"
              @decide="confirmAgent(pendingAgentAction, $event)"
            />
            <div v-if="agentNewConversationReview" class="modal-backdrop" @keydown.esc="agentNewConversationReview = false">
              <section role="alertdialog" aria-modal="true" aria-labelledby="new-agent-conversation-title" class="confirm-modal integration-confirm">
                <h2 id="new-agent-conversation-title">新建独立对话</h2>
                <p>上一轮尚未确认。新对话会保留原记录。</p>
                <div class="modal-actions">
                  <button class="secondary-button" @click="agentNewConversationReview = false">保留当前状态</button>
                  <button class="primary-button" @click="confirmNewAgentConversation">保留旧记录并新建对话</button>
                </div>
              </section>
            </div>
          </template>

          <template v-else-if="page === 'presets'">
            <PageHeading
              title="导入预设"

              ><button class="primary-button" @click="createPreset">
                <Plus :size="15" />新建预设
              </button></PageHeading
            >
            <section class="preset-grid">
              <article
                v-for="(preset, index) in presets"
                :key="preset.id"
                class="panel preset-card"
              >
                <span class="preset-icon"><WandSparkles :size="20" /></span
                ><span v-if="preset.isDefault" class="state-pill success"
                  >默认预设</span
                >
                <h3>{{ presetDisplayName(preset, index) }}</h3>
                <p>{{ preset.pattern }}</p>
                <div class="preset-meta">
                  <span>{{
                    isMock ? "本机保存 · 演示规则" : "本机 SQLite 持久保存"
                  }}</span>
                  <div>
                    <button
                      class="text-button"
                      @click="
                        backupPreset = preset.id;
                        setPage('backup');
                        backupStep = 3;
                      "
                    >
                      应用到备份</button
                    ><button class="text-button" @click="editPreset(preset)">
                      编辑 / 重命名
                    </button
                    ><button
                      v-if="!preset.isDefault"
                      class="text-button danger-text"
                      @click="removePreset(preset)"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </article>
              <article class="panel preset-create">
                <b>新建导入预设</b>
                <button class="secondary-button" @click="createPreset">
                  <Plus :size="14" />配置预设
                </button>
              </article>
            </section>
          </template>

          <template v-else-if="page === 'health'">
            <PageHeading
              title="恢复与健康审计"

              ><button class="primary-button" @click="runAudit">
                <Activity :size="15" />{{
                  isMock ? "运行健康审计（演示）" : "运行本地健康审计"
                }}
              </button></PageHeading
            >
            <section class="panel">
              <div v-if="auditResult" class="audit-summary">
                <div>
                  <b>{{ auditResult.checked }}</b
                  ><span>已抽查文件</span>
                </div>
                <div>
                  <b>{{ auditResult.healthy }}</b
                  ><span>校验正常</span>
                </div>
                <div>
                  <b>{{ auditResult.issues.length }}</b
                  ><span>需处理项目</span>
                </div>
                <span class="demo-label">{{ auditResult.lastRun }}</span>
              </div>
              <div v-else class="empty-state">
                <ShieldCheck :size="28" /><b>尚未运行审计</b
                ><span>审计只检查备份副本，不会修改来源或目标文件。</span
                ><button class="secondary-button" @click="runAudit">
                  {{ isMock ? "开始抽查（演示）" : "开始逐副本校验" }}
                </button>
              </div>
              <div v-if="auditResult" class="issue-list">
                <article
                  v-for="issue in auditResult.issues"
                  :key="issue.path"
                  class="issue-row"
                >
                  <span class="status-dot running"></span
                  ><span
                    ><b>{{ issue.path }}</b
                    ><small
                      >{{ issue.reason }} ·
                      {{
                        issue.recoverable
                          ? "可从其他健康副本恢复"
                          : "需要人工检查"
                      }}</small
                    ></span
                  ><button
                    class="secondary-button compact"
                    @click="
                      say(
                        `恢复预览：${issue.path} → 指定目标。未执行文件写入。`,
                      )
                    "
                  >
                    预览恢复
                  </button>
                </article>
              </div>
            </section>
            <section v-if="isMock" class="panel restore-panel">
              <h3>恢复文件</h3>
              <div class="two-column-fields">
                <label
                  ><span>恢复来源</span
                  ><select class="select-field">
                    <option>已校验备份副本 · 山野纪行</option>
                  </select></label
                ><label
                  ><span>恢复目标</span><input value="桌面 / 恢复文件（演示）"
                /></label>
              </div>
              <button
                class="primary-button"
                @click="
                  say(
                    '恢复流程将重新计算 SHA-256 并提供同名文件另存选项；当前仅展示。',
                  )
                "
              >
                选择文件并预览恢复
              </button>
            </section>
            <section v-else class="panel restore-panel">
              <h3>从已校验副本恢复</h3>
              <label class="field-label">健康副本</label
              ><div class="restore-controls"><select v-model="restorePath" class="select-field">
                <option
                  v-for="replica in healthyReplicas"
                  :key="replica.id"
                  :value="replica.path"
                >
                  {{ replica.path }}
              </option></select><button
                class="primary-button"
                @click="restoreHealthyReplica"
                :disabled="!restorePath || operationBusy"
              >
                选择目标并预览恢复
              </button></div>
              <p v-if="!healthyReplicas.length">尚无本轮审计通过的副本。</p>
            </section>
          </template>

          <template v-else-if="page === 'delivery'">
            <PageHeading
              title="客户交付包"

            />
            <section class="delivery-layout">
              <div class="panel">
                <div class="panel-heading">
                  <div>
                    <h3>选择交付素材</h3>
                  </div>
                  <span class="demo-label"
                    >{{ deliverySelection.length }} 项已选</span
                  >
                </div>
                <label
                  v-for="file in files.filter((f) => f.kind !== 'other')"
                  :key="file.id"
                  class="delivery-file"
                  ><input
                    v-model="deliverySelection"
                    type="checkbox"
                    :value="file.id"
                  /><span class="delivery-file-main"
                    ><b>{{ file.name }}</b
                    ><small
                      >{{ file.capturedAt }} · {{ file.size }}</small
                    ></span
                  ><span class="delivery-file-quality">{{
                    file.quality
                  }}</span></label
                >
              </div>
              <div class="panel">
                <h3>交付设置</h3>
                <label class="field-label">交付包名称</label
                ><input v-model="deliveryName" /><label class="check-row"
                  ><input v-model="deliveryContact" type="checkbox" />生成联系表
                  / 预览图</label
                ><label class="check-row"
                  ><input
                    v-model="deliveryManifest"
                    type="checkbox"
                  />包含文件清单与 SHA-256 校验文件</label
                >
                <button
                  class="primary-button full-width delivery-submit"
                  @click="createDelivery"
                  :disabled="!deliverySelection.length"
                >
                  <PackageGlyph />{{
                    isMock ? "生成交付包（演示）" : "预检并生成 ZIP 交付包"
                  }}
                </button>
              </div>
            </section>
          </template>

          <template v-else-if="page === 'settings'">
            <PageHeading
              title="偏好设置"

              ><button class="secondary-button" @click="resetSettings">
                恢复默认值
              </button></PageHeading
            >
            <div class="settings-layout">
              <nav class="panel settings-nav">
                <a href="#general">通用</a
                ><a href="#backup-settings">备份与校验</a
                ><a href="#naming">命名与 AI</a
                ><a href="#agent-model">Agent 与模型</a><a href="#quality">质量分析</a
                ><a href="#cloud">百度网盘</a
                ><a href="#updates">版本更新</a>
                <a href="#privacy">隐私安全</a>
              </nav>
              <div class="settings-content">
                <section id="general" class="panel settings-section">
                  <div class="panel-heading">
                    <div>
                      <h3>通用与外观</h3>
                    </div>
                  </div>
                  <label class="setting-row"
                    ><span><b>外观主题</b></span
                    ><select
                      class="select-field small-select"
                      :value="settings.theme"
                      @change="
                        updateSetting(
                          'theme',
                          ($event.target as HTMLSelectElement)
                            .value as AppSettings['theme'],
                        )
                      "
                    >
                      <option value="light">浅色</option>
                      <option value="dark">深色</option>
                    </select></label
                  ><label class="setting-row"
                    ><span
                      ><b>登录桌面后启动</b
                      ><small>{{
                        isMock
                          ? "开机启动演示偏好"
                          : "暂不支持"
                      }}</small></span
                    ><input
                      type="checkbox"
                      :checked="isMock ? settings.startOnLogin : false"
                      :disabled="!isMock"
                      :title="isMock ? '演示偏好' : '开机启动能力尚未接入，当前偏好不生效'"
                      @change="
                        updateSetting(
                          'startOnLogin',
                          ($event.target as HTMLInputElement).checked,
                        )
                      " /></label
                  ><label class="setting-row"
                    ><span
                      ><b>关闭窗口后后台运行</b
                      ><small>{{
                        isMock
                          ? "后台运行演示偏好"
                          : "暂不支持"
                      }}</small></span
                    ><input
                      type="checkbox"
                      :checked="isMock ? settings.backgroundOnClose : false"
                      :disabled="!isMock"
                      :title="isMock ? '演示偏好' : '后台运行能力尚未接入，当前未启用'"
                      @change="
                        updateSetting(
                          'backgroundOnClose',
                          ($event.target as HTMLInputElement).checked,
                        )
                      "
                  /></label>
                </section>
                <section id="backup-settings" class="panel settings-section">
                  <div class="panel-heading">
                    <div>
                      <h3>备份、校验与冲突</h3>
                    </div>
                  </div>
                  <label class="setting-row"
                    ><span
                      ><b>复制后校验</b
                      ></span
                    ><input
                      type="checkbox"
                      :checked="settings.verify"
                      @change="
                        updateSetting(
                          'verify',
                          ($event.target as HTMLInputElement).checked,
                        )
                      "
                  /></label>
                  <div class="setting-row conflict-policy-row">
                    <span
                      ><b>同名文件策略</b
                      ><small>{{ conflictPolicyDetail }}</small></span
                    ><select
                      class="select-field conflict-policy-select"
                      :value="settings.conflictPolicy"
                      aria-label="同名文件策略"
                      @change="
                        updateSetting(
                          'conflictPolicy',
                          ($event.target as HTMLSelectElement)
                            .value as AppSettings['conflictPolicy'],
                        )
                      "
                    >
                      <option
                        v-for="policy in conflictPolicyOptions"
                        :key="policy.value"
                        :value="policy.value"
                      >
                        {{ policy.label }}
                      </option>
                    </select>
                  </div>
                  <div class="setting-row disk-summary-row">
                    <span
                      ><b>本机空间与已备份统计</b
                      ><small>{{
                        `已索引 ${summary.totalSize || "—"}，已备份 ${summary.verifiedCount.toLocaleString()} 项${summary.verifiedBytes ? `（${formatBytes(summary.verifiedBytes)}）` : ""} · 目标空闲空间在预检时检查`
                      }}</small></span
                    >
                    <div class="disk-summary">
                      <div
                        class="disk-ring"
                        role="img"
                        :aria-label="`本机磁盘已使用 ${diskUsage.percent}%`"
                        :style="diskUsage.hasData ? { background: `conic-gradient(var(--green) ${diskUsage.percent}%, var(--line) 0)` } : undefined"
                      >
                        <span
                          ><b>{{ diskUsage.hasData ? `${diskUsage.percent}%` : "—" }}</b
                          ><small>已用</small></span
                        >
                      </div>
                      <div class="disk-legend">
                        <span
                          ><i class="used"></i>已用
                          {{ diskUsage.hasData ? formatBytes(diskUsage.used) : "—" }}</span
                        ><span
                          ><i class="free"></i>可用
                          {{ diskUsage.hasData ? formatBytes(diskUsage.available) : "—" }}</span
                        ><span
                          ><i class="total"></i>共
                          {{ diskUsage.hasData ? formatBytes(diskUsage.total) : "—" }}</span
                        >
                      </div>
                    </div>
                  </div>
                </section>
                <section id="naming" class="panel settings-section">
                  <div class="panel-heading">
                    <div>
                      <h3>命名与智能整理</h3>
                    </div>
                  </div>
                  <div class="setting-row naming-preset-row">
                    <span
                      ><b>当前命名预设</b
                      ><small>{{
                        presets.find((p) => p.isDefault)?.pattern ||
                        "日期 / 事件 / 设备"
                      }}</small></span
                    ><button class="text-button" @click="setPage('presets')">
                      管理预设
                    </button>
                  </div>
                </section>
                <section id="agent-model" class="settings-section agent-model-section">
                  <div class="panel-heading agent-model-heading">
                    <div>
                      <h3>Agent 与模型</h3>
                      <p>配置云端模型与本机 Ollama 模型，以及本机文件操作；密钥仅保存在本机凭据文件，云端请求发送前仍需逐次确认。</p>
                    </div>
                  </div>
                  <div class="agent-model-stack">
                    <CloudModelSettings :service="api.modelProviderConfig" @updated="refreshAgentModelChoices" />
                    <OllamaOnboarding :service="api.model" :provider-config="api.modelProviderConfig" />
                    <AgentLocalFileActions
                      v-if="api.fileActions"
                      :service="api.fileActions"
                      :matches="latestAgentMatches"
                      :demo="isMock"
                    />
                  </div>
                </section>
                <section id="quality" class="panel settings-section">
                  <div class="panel-heading">
                    <div>
                      <h3>影像质量与相似度</h3>
                    </div>
                  </div>
                  <label class="setting-row"
                    ><span
                      ><b>自动生成质量建议</b
                      ><small>{{
                        isMock
                          ? "照片/视频分别分析"
                          : "仅支持手动分析"
                      }}</small></span
                    ><input
                      type="checkbox"
                      :checked="settings.autoAnalyze"
                      @change="
                        updateSetting(
                          'autoAnalyze',
                          ($event.target as HTMLInputElement).checked,
                        )
                      " /></label
                  ><label class="setting-row"
                    ><span
                      ><b>视觉相似度阈值</b
                      ><small
                        >当前 {{ settings.similarity }}%</small
                      ></span
                    ><input
                      class="range-control"
                      type="range"
                      min="50"
                      max="99"
                      :value="settings.similarity"
                      @input="
                        updateSetting(
                          'similarity',
                          Number(($event.target as HTMLInputElement).value),
                        )
                      "
                  /></label>
                </section>
                <section id="cloud" class="panel settings-section">
                  <div class="panel-heading">
                    <div>
                      <h3>百度网盘</h3>
                    </div>
                  </div>
                  <NetdiskPanel v-if="api.netdisk" :api="api.netdisk" />
                  <p v-else>浏览器演示不连接真实网盘。请在原生应用查看本机资质、授权与上传队列。</p>
                </section>
                <section id="updates" class="panel settings-section update-section">
                  <div class="panel-heading">
                    <div>
                      <h3>版本更新</h3>
                    </div>
                    <button class="secondary-button" :disabled="updateCheckBusy" @click="checkAppUpdates">
                      {{ updateCheckBusy ? '正在检查…' : '检查更新' }}
                    </button>
                  </div>
                  <div class="update-current-row">
                    <span><b>当前版本</b></span>
                    <code>{{ appVersion }}</code>
                  </div>
                  <p v-if="updateCheckError" class="error-note" role="alert">{{ updateCheckError }}</p>
                  <div v-else-if="updateCheckResult" class="update-result" role="status" aria-live="polite">
                    <template v-if="updateCheckResult.kind === 'no-release'">
                      <b>暂无可用桌面版本</b><span>目前没有包含此平台安装包的公开 Release。你可以查看发布页了解后续版本。</span>
                      <button class="text-button" @click="openReleaseList">查看发布页 <ArrowRight :size="13" /></button>
                    </template>
                    <template v-else-if="updateCheckResult.kind === 'up-to-date'">
                      <b>当前已是最新版本</b><span>已与公开版本 {{ updateCheckResult.latestVersion }} 比较。</span>
                    </template>
                    <template v-else>
                      <b>发现新版本 {{ updateCheckResult.latestVersion }}</b>
                      <span>{{ updateCheckResult.notes || '新版本已发布，安装包会在下载后校验签名。' }}</span>
                      <div v-if="updateInstallPhase === 'downloading'" class="update-progress" role="status">
                        <div class="progress-line"><i :style="{ width: `${updatePercent}%` }"></i></div>
                        <small>{{ updateProgressText }}</small>
                      </div>
                      <small v-else-if="updateInstallPhase === 'installing'">正在校验并安装更新包，请勿退出影序…</small>
                      <small v-else-if="updateInstallPhase === 'installed'" class="update-installed">更新已安装，重启影序后生效。</small>
                      <div class="update-actions">
                        <button
                          v-if="updateInstallSupported && updateInstallPhase !== 'installed'"
                          class="primary-button"
                          :disabled="updateInstallBusy"
                          @click="installAppUpdate"
                        >{{ updateInstallBusy ? '正在下载安装…' : '立即下载并安装' }}</button>
                        <button
                          v-if="updateInstallPhase === 'installed'"
                          class="primary-button"
                          @click="restartToUpdate"
                        >立即重启并应用</button>
                        <button class="text-button" :disabled="updateInstallBusy" @click="openAppUpdate">
                          打开发布页 <ArrowRight :size="13" />
                        </button>
                      </div>
                    </template>
                  </div>
                  <p v-else class="update-hint">检查时只读取签名清单；下载安装需你点击确认，装完再重启生效。</p>
                  <small v-if="updateCheckedAt" class="update-timestamp">上次检查：{{ updateCheckedAt }}</small>
                </section>
                <section id="privacy" class="panel settings-section">
                  <div class="panel-heading">
                    <div>
                      <h3>隐私与安全</h3>
                    </div>
                  </div>
                  <div class="consent-box">
                    <LockKeyhole :size="17" /><span
                      >上传与文件操作需确认。云模型接收查询和必要的脱敏摘要。</span
                    >
                  </div>
                </section>
              </div>
            </div>
          </template>
        </div>
      </div>
      <footer class="statusbar">
        <span
          ><i class="status-dot online"></i
          >{{ isMock ? "浏览器演示模式" : "本机工作区" }}</span>
      </footer>
    </section>
    <div v-if="showModal === 'clear-history'" class="modal-backdrop">
      <section class="confirm-modal">
        <button class="modal-close" @click="showModal = ''">×</button
        ><span class="modal-icon"><Archive :size="22" /></span>
        <h2>清空归档记录？</h2>
        <p>此操作会清空本机归档记录和报告，不会删除已备份媒体文件。</p>
        <div class="modal-actions">
          <button class="secondary-button" @click="showModal = ''">取消</button
          ><button class="danger-button" @click="clearHistory">确认清空</button>
        </div>
      </section>
    </div>
    <div v-if="presetEditorOpen" class="modal-backdrop" @click.self="presetEditorOpen = false">
      <form class="confirm-modal preset-editor" role="dialog" aria-modal="true" aria-labelledby="preset-editor-title" @submit.prevent="savePreset">
        <button class="modal-close" type="button" aria-label="关闭" @click="presetEditorOpen = false">×</button>
        <h2 id="preset-editor-title">{{ presetEditingId ? "编辑导入预设" : "新建导入预设" }}</h2>
        <label class="field-label" for="preset-name">预设名称</label>
        <input id="preset-name" v-model="presetDraftName" maxlength="80" required placeholder="例如：旅行项目归档" />
        <fieldset class="preset-rule">
          <legend class="field-label">命名规则</legend>
          <div class="preset-field-choices">
            <button
              v-for="field in presetFieldChoices"
              :key="field"
              type="button"
              :disabled="presetDraftFields.includes(field) || presetDraftFields.length >= presetFieldChoices.length"
              @click="presetDraftFields.push(field)"
            ><Plus :size="12" />{{ field }}</button>
          </div>
          <ol
            v-if="presetDraftFields.length"
            class="preset-field-order"
            role="list"
            aria-label="目录层级顺序"
            @pointermove="updatePresetDrag"
            @pointerup="finishPresetDrag"
            @pointercancel="finishPresetDrag"
            @lostpointercapture="finishPresetDrag"
          >
            <li v-for="(field, index) in presetDraftFields" :key="index" :class="{ dragging: presetDrag?.index === index }">
              <span class="preset-field-number" aria-hidden="true">{{ index + 1 }}.</span>
              <button
                class="preset-field-grip"
                type="button"
                :aria-label="`${field}，按上下方向键排序`"
                title="按住拖动排序"
                @pointerdown="startPresetDrag($event, index)"
                @keydown.up.prevent="movePresetFieldByKey($event, index, -1)"
                @keydown.down.prevent="movePresetFieldByKey($event, index, 1)"
              ><span class="preset-grip-dots" aria-hidden="true"></span>{{ field }}</button>
              <button class="preset-field-remove" type="button" :aria-label="`移除${field}`" title="移除" @click="presetDraftFields.splice(index, 1)">×</button>
            </li>
          </ol>
          <p v-else class="preset-rule-empty">请选择至少一个字段。</p>
        </fieldset>
        <div class="modal-actions">
          <button class="secondary-button" type="button" @click="presetEditorOpen = false">取消</button>
          <button class="primary-button" type="submit" :disabled="!presetDraftFields.length">保存预设</button>
        </div>
      </form>
    </div>
    <div v-if="presetToDelete" class="modal-backdrop" @click.self="presetToDelete = null">
      <section class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-preset-title">
        <button class="modal-close" aria-label="关闭" @click="presetToDelete = null">×</button>
        <h2 id="delete-preset-title">删除导入预设？</h2>
        <p>将删除“{{ presetDisplayName(presetToDelete, 0) }}”。不会影响已创建的任务或媒体文件。</p>
        <div class="modal-actions">
          <button class="secondary-button" @click="presetToDelete = null">取消</button>
          <button class="danger-button" @click="confirmRemovePreset">确认删除</button>
        </div>
      </section>
    </div>
    <div v-if="taskToRename" class="modal-backdrop" @click.self="taskToRename = null">
      <form class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="rename-task-title" @submit.prevent="saveTaskRename">
        <button class="modal-close" type="button" aria-label="关闭" @click="taskToRename = null">×</button>
        <h2 id="rename-task-title">重命名归档记录</h2>
        <label class="field-label" for="task-rename">记录名称</label>
        <input id="task-rename" v-model="taskRenameDraft" maxlength="120" required />
        <div class="modal-actions">
          <button class="secondary-button" type="button" @click="taskToRename = null">取消</button>
          <button class="primary-button" type="submit">保存名称</button>
        </div>
      </form>
    </div>
    <div v-if="cardToEdit" class="modal-backdrop" @click.self="cardToEdit = null">
      <form class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="card-label-title" @submit.prevent="saveCardLabel">
        <button class="modal-close" type="button" aria-label="关闭" @click="cardToEdit = null">×</button>
        <h2 id="card-label-title">存储卡名称与备注</h2>
        <label class="field-label" for="card-label-name">卡片名称</label>
        <input id="card-label-name" v-model="cardDraftName" maxlength="80" :placeholder="cardToEdit.label || '例如：云南旅拍 A 卡'" />
        <label class="field-label" for="card-label-note">备注</label>
        <input id="card-label-note" v-model="cardDraftNote" maxlength="300" placeholder="例如：客户成片已交付" />

        <div class="modal-actions">
          <button class="secondary-button" type="button" @click="cardToEdit = null">取消</button>
          <button class="primary-button" type="submit" :disabled="cardSaveBusy">{{ cardSaveBusy ? "保存中…" : "保存" }}</button>
        </div>
      </form>
    </div>
  </div>
  <div v-if="pendingConfirmation" class="modal-backdrop" @keydown="modalKeys">
    <section
      class="confirm-modal integration-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-heading"
    >
      <h2 id="confirm-heading">{{ pendingConfirmation.title }}</h2>
      <p>{{ pendingConfirmation.description }}</p>
      <dl class="summary-list">
        <div v-for="row in pendingConfirmation.rows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
      <details v-if="pendingConfirmation.files?.length">
        <summary>文件列表预览</summary>
        <ul>
          <li v-for="file in pendingConfirmation.files" :key="file">
            {{ file }}
          </li>
        </ul>
      </details>
      <div class="modal-actions">
        <button class="secondary-button" @click="finishConfirmation(false)">
          取消</button
        ><button class="primary-button" @click="finishConfirmation(true)">
          {{ pendingConfirmation.confirmLabel || "确认执行" }}
        </button>
      </div>
    </section>
  </div>
  <div v-if="analysis || taskReport" class="modal-backdrop">
    <section
      class="confirm-modal integration-result"
      role="dialog"
      aria-modal="true"
      aria-label="本地分析或报告"
    >
      <button
        class="modal-close"
        @click="
          analysis = null;
          taskReport = null;
        "
        aria-label="关闭"
      >
        ×
      </button>
      <h2>{{ taskReport ? "本地任务报告" : analysisTitle }}</h2>
      <dl class="summary-list">
        <div v-for="row in resultRows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
      <details v-if="canShowLocalDiagnostics">
        <summary>开发联调诊断 JSON</summary>
        <pre>{{ JSON.stringify(taskReport || analysis, null, 2) }}</pre>
      </details>
      <button
        class="secondary-button"
        @click="
          analysis = null;
          taskReport = null;
        "
      >
        关闭
      </button>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent, h } from "vue";
const PageHeading = defineComponent({
  props: { eyebrow: String, title: String, description: String },
  setup(props, { slots }) {
    return () =>
      h("header", { class: "page-heading-row" }, [
        h("div", [
          props.eyebrow ? h("span", { class: "eyebrow" }, props.eyebrow) : null,
          h("h1", props.title),
          props.description ? h("p", props.description) : null,
        ]),
        slots.default?.(),
      ]);
  },
});
const PackageGlyph = defineComponent({
  setup() {
    return () =>
      h("span", { class: "package-glyph", "aria-hidden": "true" }, "▣");
  },
});
export default { components: { PageHeading, PackageGlyph } };
</script>
