<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { ModelProviderConfigService } from '../api/contracts'

const props = defineProps<{ service?: ModelProviderConfigService }>()
const emit = defineEmits<{ updated: [] }>()
const state = ref<{ configured: boolean; provider: 'ollama'|'dashscope'|'deepseek'; model: string; localModel?: string; cloudKeyStored?: boolean } | null>(null)
const provider = ref<'dashscope'|'deepseek'>('dashscope')
const model = ref('qwen-plus')
const apiKey = ref('')
const busy = ref(false)
const notice = ref('')
const failure = ref('')
const providerName = (value: string) => value === 'deepseek' ? 'DeepSeek' : value === 'dashscope' ? '通义千问' : '本机 Ollama'

async function refresh() {
  if (!props.service) return
  busy.value = true; failure.value = ''; notice.value = ''
  try {
    state.value = await props.service.status()
    if (state.value.provider === 'dashscope' || state.value.provider === 'deepseek') {
      provider.value = state.value.provider
      model.value = state.value.provider === 'deepseek' ? normalizeDeepSeekModel(state.value.model) : state.value.model
    }
  } catch (error) {
    failure.value = error instanceof Error && error.message.startsWith('DESKTOP_STATUS_TIMEOUT:')
      ? error.message.slice('DESKTOP_STATUS_TIMEOUT: '.length)
      : '读取本机保存的模型设置失败。'
  }
  finally { busy.value = false }
}
// 旧版 Flash 名称统一映射到当前的 DeepSeek API 模型 ID。
const LEGACY_DEEPSEEK_MODELS: Record<string, string> = { 'deepseek-v4-flash': 'deepseek-flash', 'deepseek-chat': 'deepseek-flash', 'deepseek-reasoner': 'deepseek-flash' }
function normalizeDeepSeekModel(value: string) { return LEGACY_DEEPSEEK_MODELS[value.trim()] || value }
function chooseProvider(value: 'dashscope'|'deepseek') {
  provider.value = value
  model.value = value === 'dashscope' ? 'qwen-plus' : 'deepseek-flash'
}
async function save() {
  if (!props.service || busy.value) return
  failure.value = ''; notice.value = ''
  if (!model.value.trim() || !apiKey.value.trim()) { failure.value = '请填写模型名称和 API Key。'; return }
  const key = apiKey.value.trim()
  if (provider.value === 'deepseek' && !key.startsWith('sk-')) {
    failure.value = '这不是有效的 DeepSeek API Key：应以 sk- 开头。请到 platform.deepseek.com → API keys 新建并完整复制（只显示一次）。'
    return
  }
  busy.value = true
  try {
    const modelName = provider.value === 'deepseek' ? normalizeDeepSeekModel(model.value.trim()) : model.value.trim()
    state.value = await props.service.save(provider.value, modelName, key)
    apiKey.value = ''
    notice.value = '已保存到本机凭据文件（仅当前用户可读）。本机 Agent 已切换到该云端模型。保存时没有发送测试请求。'
    emit('updated')
  } catch { failure.value = '保存失败。请检查应用数据目录是否可写。' }
  finally { busy.value = false }
}
async function remove() {
  if (!props.service || busy.value) return
  if (!window.confirm('移除本机保存的云端模型 Key，并恢复本机本地模型？')) return
  busy.value = true; failure.value = ''; notice.value = ''
  try { state.value = await props.service.remove(); provider.value = 'dashscope'; model.value = 'qwen-plus'; notice.value = '已移除云端模型 Key；Agent 将恢复为本机 Ollama。'; emit('updated') }
  catch { failure.value = '无法移除本机保存的模型 Key。' }
  finally { busy.value = false }
}
onMounted(() => void refresh())
</script>

<template>
  <section v-if="service" class="provider-settings" aria-labelledby="byok-title">
    <div class="provider-heading">
      <div>
        <h3 id="byok-title">云端模型</h3>
        <small>接入 DeepSeek 或通义千问兼容接口；API Key 只保存在本机凭据文件。</small>
      </div>
      <button class="text-button" :disabled="busy" @click="refresh">刷新</button>
    </div>
    <p class="provider-state" role="status">{{ busy ? '处理中…' : state?.configured && state.provider !== 'ollama' ? `当前已配置：${providerName(state.provider)} · ${state.model}` : state?.cloudKeyStored ? `当前使用本机模型 ${state.localModel || 'Ollama'} · 云端已配置` : `当前使用本机模型 ${state?.localModel || 'Ollama'} · 云端未配置` }}</p>
    <div class="provider-form">
      <label><span>模型平台</span><select :value="provider" :disabled="busy" @change="chooseProvider(($event.target as HTMLSelectElement).value as 'dashscope'|'deepseek')"><option value="deepseek">DeepSeek 开放平台</option><option value="dashscope">通义千问（阿里云百炼）</option></select></label>
      <label><span>模型名称</span><input v-model="model" autocomplete="off" list="cloud-model-options" :disabled="busy" :placeholder="provider === 'deepseek' ? 'deepseek-flash' : 'qwen-plus'"></label>
      <datalist id="cloud-model-options">
        <template v-if="provider === 'deepseek'"><option value="deepseek-flash"></option><option value="deepseek-v4-pro"></option></template>
        <template v-else><option value="qwen-plus"></option><option value="qwen-max"></option></template>
      </datalist>
      <label class="key-field"><span>API Key</span><input v-model="apiKey" type="password" autocomplete="new-password" :disabled="busy" placeholder="粘贴你的 API Key；不会保存到浏览器"></label>
      <button class="primary-button" :disabled="busy || !apiKey.trim() || !model.trim()" @click="save">{{ busy ? '保存中…' : '保存并启用' }}</button>
    </div>
    <p v-if="failure" class="provider-error" role="alert">{{ failure }}</p><p v-else-if="notice" class="provider-notice" role="status">{{ notice }}</p>
    <div class="provider-foot">
      <p class="provider-privacy">云端请求发送前需确认。发送内容包括查询和必要的脱敏摘要，用量由供应商计费。</p>
      <button v-if="state?.configured && state.provider !== 'ollama'" class="text-button remove-key" :disabled="busy" @click="remove">移除 Key 并恢复本机 Ollama</button>
    </div>
  </section>
</template>

<style scoped>
.provider-settings{box-sizing:border-box;width:100%;min-width:0;padding:20px 22px;border:1px solid var(--line);border-radius:15px;background:var(--card)}
.provider-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}
.provider-heading h3{margin:0 0 4px;font-size:15px}
.provider-heading small{display:block;color:var(--muted);font-size:11px;line-height:1.55}
.provider-state{display:inline-flex;align-items:center;max-width:100%;margin:14px 0 16px;padding:6px 11px;border-radius:99px;background:#edf3ed;color:var(--green);font-size:12px;font-weight:650;line-height:1.45}
.provider-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end}
.provider-form label{display:grid;gap:6px;min-width:0;font-size:11px;font-weight:650;color:var(--muted)}
.provider-form input,.provider-form select{box-sizing:border-box;width:100%;min-width:0;height:40px;padding:0 11px;border:1px solid var(--line);border-radius:10px;background:var(--surface,#f8f7f3);color:var(--text);font:inherit;font-size:12px}
.provider-form .key-field{grid-column:1/-1}
.provider-form>button{grid-column:1/-1;min-height:40px;justify-content:center}
.provider-error,.provider-notice{display:block;margin:12px 0 0;padding:9px 11px;border-radius:10px;font-size:12px;line-height:1.55}
.provider-error{background:#fdf0ee;color:var(--red)}
.provider-notice{background:#edf3ed;color:var(--green)}
.provider-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}
.provider-privacy{margin:0;flex:1 1 240px;color:var(--muted);font-size:11px;line-height:1.55;overflow-wrap:anywhere}
.remove-key{margin:0;flex:none}
@media(max-width:560px){.provider-settings{padding:16px}.provider-form{grid-template-columns:1fr}}
</style>
