import { invoke, isTauri } from '@tauri-apps/api/core'

export interface NativeCoreReply<T> { ok: boolean; data?: T; error?: { code: string; message: string } }

export async function nativeCoreRequest<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!isTauri()) throw new Error('本机数据库仅在影序桌面端可用。')
  const reply = await invoke<NativeCoreReply<T>>('backend_request', {
    request: { requestId: `ui-${Date.now()}`, version: 1, method, params },
  })
  if (!reply.ok) throw new Error(reply.error?.message || '本机数据库请求失败。')
  return reply.data as T
}
