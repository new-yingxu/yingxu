import assert from 'node:assert/strict'
import { CloudError, createModelConsent, modelFailure, modelRecoveryRequired } from '../evidence/r10-module/model-recovery-r10-entry.js'

let count = 0
const test = async (name, work) => { await work(); count++; console.log(`PASS ${name}`) }
const configured = { configured: true, provider: 'fixture', model: 'synthetic-model', region: 'local', requiresExplicitConsent: true, executionAuthorized: false }
const identity = { sessionId: 'r10-session', turnId: 'r10-turn' }
await test('同轮 pending/uncertain 后锁住新轮次入口，不产生第二次模型请求', async () => {
  for (const code of ['MODEL_REQUEST_PENDING', 'MODEL_REQUEST_UNCERTAIN']) {
    let asks = 0
    const consent = createModelConsent({
      status: async () => configured,
      ask: async () => { asks++; throw new CloudError(code, 'fixture error', 409, false) },
    })
    const plan = await consent.prepare('合成任务', identity)
    await assert.rejects(() => consent.confirm(plan, true), { code })
    assert.equal(consent.requiresRecovery(), true)
    await assert.rejects(() => consent.prepare('合成任务', { ...identity, turnId: 'new-turn-must-not-send' }), { code: 'MODEL_RECOVERY_REQUIRED' })
    assert.equal(asks, 1)
    assert.match(modelFailure(new CloudError('MODEL_RECOVERY_REQUIRED', 'blocked', 0, false)).message, /阻止再次发送/)
  }
})

await test('恢复需第二次明确确认且成功后才解除新轮次锁定', async () => {
  let asks = 0, resumes = 0, resumedQuery, resumedIdentity
  const consent = createModelConsent({
    status: async () => configured,
    ask: async () => { asks++; throw new CloudError('MODEL_REQUEST_PENDING', 'pending', 409, false) },
    resume: async (query, sameIdentity) => {
      resumes++; resumedQuery = query; resumedIdentity = sameIdentity
      return { text: '恢复成功', matches: [] }
    },
  })
  const original = await consent.prepare('合成任务', identity)
  await assert.rejects(() => consent.confirm(original, true), { code: 'MODEL_REQUEST_PENDING' })
  assert.equal(consent.canResume(), true)
  const originalRecoveryPlan = consent.getRecoveryPlan()
  await assert.rejects(() => consent.resume(false), { code: 'MODEL_CONSENT_REQUIRED' })
  assert.equal(resumes, 0)
  const reply = await consent.resume(true)
  assert.equal(reply.text, '恢复成功')
  assert.equal(resumedQuery, '合成任务')
  assert.deepEqual(resumedIdentity, identity)
  assert.equal(originalRecoveryPlan.turnId, identity.turnId)
  assert.equal(asks, 1)
  assert.equal(resumes, 1)
  assert.equal(consent.requiresRecovery(), false)
})

await test('服务端拒绝恢复时关闭恢复入口且不允许另起模型轮次', async () => {
  let asks = 0, resumes = 0
  const consent = createModelConsent({
    status: async () => configured,
    ask: async () => { asks++; throw new CloudError('MODEL_REQUEST_UNCERTAIN', 'uncertain', 409, false) },
    resume: async () => { resumes++; throw new CloudError('CHECKPOINT_NOT_FOUND', 'no checkpoint', 409, false) },
  })
  const plan = await consent.prepare('合成任务', identity)
  await assert.rejects(() => consent.confirm(plan, true), { code: 'MODEL_REQUEST_UNCERTAIN' })
  await assert.rejects(() => consent.resume(true), { code: 'CHECKPOINT_NOT_FOUND' })
  assert.equal(consent.canResume(), false)
  assert.equal(consent.requiresRecovery(), true)
  await assert.rejects(() => consent.prepare('不可改用新轮次', { ...identity, turnId: 'replacement-turn' }), { code: 'MODEL_RECOVERY_REQUIRED' })
  assert.equal(asks, 1)
  assert.equal(resumes, 1)
  assert.match(modelFailure(new CloudError('CHECKPOINT_NOT_FOUND', 'missing')).message, /未找到本轮恢复点/)
})


console.log(`${count} R10 recovery checks passed; synthetic transport only, no real provider or backend changes.`)
