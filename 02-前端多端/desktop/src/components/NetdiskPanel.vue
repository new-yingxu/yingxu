<script setup lang="ts">
import { computed,onMounted,onUnmounted,ref } from 'vue'
import type { NetdiskApi,NetdiskProvider,NetdiskTask } from '../api/contracts'
import { uploadState,uploadChunks } from '../api/netdisk-view'
import { errorText } from '../api/tauri'
const props=defineProps<{api:NetdiskApi;allowUpload?:boolean}>()
const providers=ref<NetdiskProvider[]>([]),tasks=ref<NetdiskTask[]>([]),error=ref(''),loading=ref(false),running=ref<string[]>([])
const auth=ref<{provider:string;url:string;expiresAt:number;state:string}|null>(null)
const openFailed=ref(false)
const copied=ref(false)
let alive=true,refreshing=false,pollTimer:number|undefined,copyTimer:number|undefined
const authStateLabel=computed(()=>{
  if(!auth.value)return ''
  if(auth.value.state==='ready')return '已授权，待保存'
  if(auth.value.state==='pending')return '等待浏览器授权'
  return auth.value.state
})
async function refresh(){if(refreshing)return;refreshing=true;try{const [p,t]=await Promise.all([props.api.providers(),props.api.tasks()]);if(alive){providers.value=p.filter(row=>row.id==="baidu");tasks.value=t}}catch(e){if(alive)error.value=errorText(e)}finally{refreshing=false}}
async function action(work:()=>Promise<unknown>){loading.value=true;error.value='';try{await work();await refresh()}catch(e){error.value=errorText(e)}finally{loading.value=false}}
async function tryOpen(){
  if(!auth.value)return
  try{await props.api.openAuthorize?.(auth.value.url);openFailed.value=false}
  catch{openFailed.value=true}
}
async function connect(provider:string){
  await action(async()=>{
    const a=await props.api.beginAuth(provider)
    auth.value={provider,url:a.authorizeUrl,expiresAt:Date.now()+a.expiresInSeconds*1000,state:'pending'}
    openFailed.value=false;copied.value=false
    await tryOpen()
    startAutoPoll()
  })
}
function stopAutoPoll(){if(pollTimer){window.clearInterval(pollTimer);pollTimer=undefined}}
function startAutoPoll(){
  stopAutoPoll()
  pollTimer=window.setInterval(async()=>{
    if(!alive||!auth.value)return
    if(Date.now()>auth.value.expiresAt){stopAutoPoll();return}
    try{
      const r=await props.api.authPoll(auth.value.provider)
      if(auth.value)auth.value.state=r.state
      if(r.state==='ready')stopAutoPoll()
    }catch{/* 静默轮询：失败时仍可手动点「检查授权结果」 */}
  },4000)
}
async function poll(){
  if(!auth.value)return
  if(Date.now()>auth.value.expiresAt){auth.value=null;stopAutoPoll();error.value='授权窗口已过期，请重新连接个人网盘。';return}
  await action(async()=>{const r=await props.api.authPoll(auth.value!.provider);if(auth.value)auth.value.state=r.state;if(r.error)error.value=`授权未完成（${r.error}）`})
}
async function complete(){
  if(!auth.value)return
  await action(async()=>{await props.api.completeAuth(auth.value!.provider);auth.value=null;stopAutoPoll()})
}
function cancelAuth(){auth.value=null;openFailed.value=false;stopAutoPoll()}
async function copyLink(){
  if(!auth.value)return
  const url=auth.value.url
  try{await navigator.clipboard.writeText(url)}
  catch{
    const area=document.createElement('textarea')
    area.value=url;area.style.position='fixed';area.style.opacity='0'
    document.body.appendChild(area);area.select()
    try{document.execCommand('copy')}catch{error.value='无法复制，请手动选中授权链接复制。'}
    area.remove()
  }
  copied.value=true
  if(copyTimer)window.clearTimeout(copyTimer)
  copyTimer=window.setTimeout(()=>{copied.value=false},2500)
}
async function run(task:NetdiskTask){if(props.allowUpload===false){error.value='请先在偏好设置 → 隐私与安全中勾选「允许上传」。';return}if(running.value.includes(task.taskId))return;running.value.push(task.taskId);error.value='';try{await props.api.run(task.taskId)}catch(e){error.value=errorText(e)}finally{running.value=running.value.filter(id=>id!==task.taskId);await refresh()}}
const allowed=(id:string)=>providers.value.some(p=>p.id===id&&p.approval==='approved'&&p.authorized&&p.realUploadAvailable)
const tasksExpanded=ref(false)
const visibleTasks=computed(()=>{
  if(tasksExpanded.value)return tasks.value
  // 自动折叠：默认只展示最近一条，正在上传的任务始终露出。
  return tasks.value.filter((task,index)=>index===0||running.value.includes(task.taskId))
})
const hiddenTaskCount=computed(()=>Math.max(0,tasks.value.length-visibleTasks.value.length))
onMounted(()=>void refresh());const timer=window.setInterval(()=>{if(!document.hidden&&running.value.length)void refresh()},1000)
onUnmounted(()=>{alive=false;window.clearInterval(timer);stopAutoPoll();if(copyTimer)window.clearTimeout(copyTimer);auth.value=null})
</script>
<template><div class="netdisk-native"><div class="panel-heading"><div><h3>网盘授权与上传</h3></div><button class="secondary-button compact" :disabled="loading" @click="refresh">刷新网盘状态</button></div>
 <div v-for="p in providers" :key="p.id" class="provider-row"><span><b>{{p.display}}</b><small>{{p.approval!=='approved' ? p.approval==='no_public_api'?'无公开第三方 API':p.authorized?'资质未获批；检测到既有授权，上传未启用':'资质未获批' : p.authorized?'已授权':'资质已获批，尚未授权'}}</small></span><button v-if="p.approval==='approved'&&p.realUploadAvailable&&!p.authorized" class="secondary-button compact" :disabled="loading" @click="connect(p.id)">连接个人网盘</button><button v-if="p.authorized" class="text-button" :disabled="loading" @click="action(()=>api.unbind(p.id))">解除本机授权</button></div>
 <section v-if="auth" class="auth-card">
   <div class="auth-head">
     <span class="auth-step">授权</span>
     <div class="auth-copy"><b>在系统浏览器完成百度授权</b><small>不在这里输入密码或授权码。链接只在本轮有效，10 分钟内完成。</small></div>
     <span class="state-pill" :class="auth.state==='ready'?'success':'queued'">{{ authStateLabel }}</span>
   </div>
   <p v-if="openFailed" class="auth-warn">浏览器没有自动打开，点下方「复制链接」粘贴到地址栏。</p>
   <p v-else class="auth-hint">已尝试用默认浏览器打开。页面一直转圈打不开？先关闭代理 / VPN，或把 baidu.com 设为直连后重试。</p>
   <div class="auth-actions">
     <button class="primary-button compact" :disabled="loading" @click="tryOpen">打开授权页</button>
     <button class="secondary-button compact" @click="copyLink">{{ copied ? '已复制' : '复制链接' }}</button>
     <button class="secondary-button compact" :disabled="loading" @click="poll">检查授权结果</button>
     <button v-if="auth.state==='ready'" class="primary-button compact" :disabled="loading" @click="complete">完成授权保存</button>
     <button v-else class="text-button" @click="cancelAuth">取消</button>
   </div>
 </section>
 <p v-if="error" role="alert" class="netdisk-error">{{error}}</p>
 <p v-if="!tasks.length" class="table-foot">没有本机上传任务。可在资料库为已校验的本地副本排队，上传还需确认。</p>
 <article v-for="task in visibleTasks" :key="task.taskId" class="netdisk-task"><div><b :title="task.name">{{task.name}}</b><small :title="`${uploadState(task)} · ${uploadChunks(task)}`">{{uploadState(task)}} · {{uploadChunks(task)}}</small><small v-if="task.error" class="netdisk-task-error" :title="errorText(task.error)">{{ errorText(task.error) }}</small></div><div class="netdisk-actions"><button v-if="task.state!=='completed'" class="primary-button compact" :disabled="!allowed(task.provider)||running.includes(task.taskId)||allowUpload===false" :title="allowUpload===false?'请先在隐私与安全中勾选「允许上传」':''" @click="run(task)">{{running.includes(task.taskId)?'上传中…':'上传 / 续传'}}</button><button v-if="!['completed','cancelled'].includes(task.state)" class="secondary-button compact" @click="action(()=>api.cancel(task.taskId))">停止任务</button></div></article>
 <button v-if="tasks.length>1" type="button" class="text-button netdisk-fold-toggle" :aria-expanded="tasksExpanded" @click="tasksExpanded=!tasksExpanded">{{ tasksExpanded ? '收起任务列表' : `展开全部 ${tasks.length} 个任务${hiddenTaskCount ? `（已折叠 ${hiddenTaskCount} 个）` : ''}` }}</button>
</div></template>
<style scoped>.netdisk-native{margin-bottom:16px}.netdisk-native .provider-row{justify-content:space-between;gap:14px}.netdisk-native .provider-row>span{display:grid;gap:5px;min-width:0;flex:1}.netdisk-native .provider-row b{font-size:13px;line-height:1.3}.netdisk-native .provider-row small{font-size:11px;line-height:1.55;color:var(--muted)}.netdisk-native .provider-row>button{flex:none}.auth-card{display:grid;gap:10px;padding:15px 16px;margin:14px 0 4px;border:1px solid var(--line);border-radius:14px;background:var(--card-soft)}.auth-head{display:flex;align-items:flex-start;gap:11px}.auth-step{flex:none;font-size:10px;font-weight:650;letter-spacing:.4px;color:var(--green);background:#eaf3ec;border-radius:99px;padding:4px 9px;margin-top:1px}.auth-copy{flex:1;min-width:0;display:grid;gap:4px}.auth-copy b{font-size:13px;line-height:1.35}.auth-copy small{font-size:11px;line-height:1.6;color:var(--muted)}.auth-hint,.auth-warn{margin:0;font-size:11px;line-height:1.6;color:var(--muted);overflow-wrap:anywhere}.auth-warn{color:#9a6a2f}.auth-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:2px}.auth-actions .text-button{margin-left:auto;font-size:11px}.netdisk-error{color:var(--red);overflow-wrap:anywhere}.netdisk-task{display:flex;justify-content:space-between;gap:14px;align-items:center;border-top:1px solid var(--line);padding:14px 0}.netdisk-task>div:first-child{flex:1;min-width:0}.netdisk-task b{display:block;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.netdisk-task small{display:block;color:var(--muted);margin-top:6px;font-size:11px;line-height:1.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.netdisk-task .netdisk-task-error{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.netdisk-actions{display:flex;gap:8px;flex-wrap:wrap;flex:none}.netdisk-fold-toggle{display:block;margin:10px auto 0}@media(max-width:800px){.netdisk-task{align-items:flex-start;flex-direction:column}.auth-head{flex-wrap:wrap}}</style>
