<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { ModelProviderConfigService, ModelService, ModelStatus } from '../api/contracts'

const props = defineProps<{ service?: ModelService; providerConfig?: ModelProviderConfigService }>()
const status = ref<ModelStatus | null>(null)
const available = ref(false)
const models = ref<string[]>([])
const selectedModel = ref('')
const busy = ref(false)
const failure = ref('')
const notice = ref('')
const connected = computed(() => !!props.service && !failure.value)
const configuredStatus = computed(() => status.value?.configured ? status.value : null)
const statusText = computed(() => {
  if (!connected.value) return '本机 Agent 服务暂不可用'
  if (!configuredStatus.value) return '尚未配置可用的 Agent 模型'
  if (configuredStatus.value.provider !== 'ollama') return `当前运行：${configuredStatus.value.provider === 'deepseek' ? 'DeepSeek' : '通义千问'} · ${configuredStatus.value.model}`
  if (configuredStatus.value.availability === 'ready') return `本机模型已就绪 · ${configuredStatus.value.model}`
  if (configuredStatus.value.availability === 'ollama_unavailable') return '尚未检测到 Ollama'
  return `本机模型未就绪 · ${configuredStatus.value.model || '等待选择'}`
})
let mounted = true

async function refresh() {
  if (!props.service || busy.value) return
  busy.value = true
  failure.value = ''
  notice.value = ''
  try {
    const [nextStatus, catalog, providerConfig] = await Promise.all([
      props.service.status(),
      props.service.listLocalModels(),
      props.providerConfig?.status() ?? Promise.resolve(null),
    ])
    if (!mounted) return
    status.value = nextStatus
    available.value = catalog.available
    models.value = catalog.models
    const current = providerConfig?.localModel || (nextStatus.configured && nextStatus.provider === 'ollama' ? nextStatus.model : '')
    selectedModel.value = current && catalog.models.includes(current) ? current : catalog.models[0] || ''
  } catch (error) {
    if (mounted) failure.value = error instanceof Error && error.message.startsWith('DESKTOP_STATUS_TIMEOUT:')
      ? error.message.slice('DESKTOP_STATUS_TIMEOUT: '.length)
      : '读取 Ollama 模型列表失败。请确认本机 Ollama 已启动，再刷新。'
  } finally {
    if (mounted) busy.value = false
  }
}

async function useSelectedModel() {
  if (!props.providerConfig || !selectedModel.value || busy.value) return
  busy.value = true
  failure.value = ''
  notice.value = ''
  try {
    const selected = await props.providerConfig.selectLocalModel(selectedModel.value)
    if (!props.service) return
    status.value = await props.service.status()
    notice.value = `已切换到本机模型 ${selected.model}。切换没有发送模型请求；运行 Agent 时仍会逐次请求确认。`
  } catch {
    failure.value = '切换本机模型失败。请刷新后重试；已有云端 Key 不会被删除。'
  } finally {
    busy.value = false
  }
}

onMounted(() => void refresh())
onUnmounted(() => { mounted = false })
</script>

<template>
  <section class="ollama-settings" aria-labelledby="ollama-settings-title">
    <header class="ollama-heading">
      <div>
        <h3 id="ollama-settings-title">本机模型</h3>
        <small>在本机运行 Ollama 模型，不把查询发送到云端。</small>
      </div>
      <button class="text-button" type="button" :disabled="busy" @click="refresh">{{ busy ? '正在检查…' : '刷新列表' }}</button>
    </header>

    <p class="ollama-status" role="status">{{ statusText }}</p>
    <p v-if="failure" class="ollama-message error-note" role="alert">{{ failure }}</p>
    <p v-else-if="notice" class="ollama-message success-note" role="status">{{ notice }}</p>

    <div v-if="available && models.length" class="model-picker">
      <label for="local-model-select">已安装模型</label>
      <div class="model-picker-row">
        <select id="local-model-select" v-model="selectedModel" :disabled="busy">
          <option v-for="model in models" :key="model" :value="model">{{ model }}</option>
        </select>
        <button class="primary-button" type="button" :disabled="busy || !selectedModel || (configuredStatus?.provider === 'ollama' && configuredStatus.model === selectedModel)" @click="useSelectedModel">{{ busy ? '切换中…' : '设为当前模型' }}</button>
      </div>
    </div>
    <div v-else class="ollama-empty">
      <b>{{ available ? '尚未安装本机模型' : 'Ollama 当前不可用' }}</b>
      <p>启动 Ollama 后刷新。可运行 <code>ollama pull qwen2.5:7b</code> 下载模型。</p>
      <a class="secondary-button" href="https://ollama.com/download" target="_blank" rel="noreferrer">打开 Ollama 官方下载页</a>
    </div>

  </section>
</template>

<style scoped>
.ollama-settings{box-sizing:border-box;width:100%;min-width:0;padding:20px 22px;border:1px solid var(--line);border-radius:15px;background:var(--card)}
.ollama-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}
.ollama-heading h3{margin:0 0 4px;font-size:15px}
.ollama-heading small{display:block;color:var(--muted);font-size:11px;line-height:1.55}
.ollama-status{display:inline-flex;align-items:center;max-width:100%;margin:14px 0 16px;padding:6px 11px;border-radius:99px;background:#edf3ed;color:var(--green);font-size:12px;font-weight:650;line-height:1.45}
.model-picker{display:grid;gap:8px;padding:14px 0 0;border-top:1px solid var(--line)}
.model-picker>label{font-size:11px;font-weight:650;color:var(--muted)}
.model-picker-row{display:flex;gap:10px;align-items:center}
.model-picker select{box-sizing:border-box;height:40px;flex:1;min-width:0;padding:0 11px;border:1px solid var(--line);border-radius:10px;background:var(--surface,#f8f7f3);color:var(--text);font:inherit;font-size:12px}
.model-picker>p,.ollama-empty p{margin:0;color:var(--muted);font-size:11px;line-height:1.55;overflow-wrap:anywhere}
.ollama-empty{display:grid;justify-items:start;gap:9px;padding:14px 0 0;border-top:1px solid var(--line)}
.ollama-empty>b{font-size:12px}
.ollama-message{margin:12px 0 0;padding:9px 11px;border-radius:10px;font-size:12px;line-height:1.55}
.error-note{background:#fdf0ee;color:var(--red)}
.success-note{background:#edf3ed;color:var(--green)}
@media(max-width:620px){.ollama-settings{padding:16px}.ollama-heading{flex-direction:column}.model-picker-row{align-items:stretch;flex-direction:column}.model-picker-row button{align-self:flex-start}}
</style>
