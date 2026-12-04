import { buildReflectionPrompt } from '../../prompts/companion-behaviors'
/**
 * 人格反思服务（对照 Alice PersonaReflectionService + runPersonaReflection）
 *
 * 背景：低频把互动默契固化进 MUTABLE，不碰 PROTECTED。
 * 意图：scheduleReflection / runReflectionNow；门闸 + LLM runner + setMutable。
 * 约束：仅 active 主角；召唤会话不触发；同 role 去重入队。
 */

import type { LLMConfig } from '../../../../src/shared/types'
import { chatComplete } from '../../llm/index'
import { listFeedbackForRole } from '../../storage/memory-store'
import {
  listRecentUserMessagesForRole,
} from '../../storage/session-store'
import { createLogger } from '../../utils/logger'
import { taskQueue } from '../../services/task-queue'
import { loadRolePack, resolveRoleUniverseId } from '../identity/loader'
import { compileReflectionRequest } from '../../prompts/registered-request'
import { recordAndBroadcastMilestone } from './milestones'
import { getMutable, setMutable } from './mutable-store'
import { MUTABLE_MAX_CHARS } from './mutable-validate'
import { collectLifeSignalsForRole } from './life-signals'
import {
  LOOKBACK_MS,
  ensureGrowthStartedAt,
  shouldReflectNow,
  type ReflectGateResult,
} from './reflection-gate'
import { getReflectionState, recordReflectionRun } from './reflection-log'
import { recordRelationshipEvent } from '../core/persistence/life-repository'
import { executeCompanionCommand } from '../core/commands/gateway'
import { withCompanionUnitOfWork } from '../core/transaction/unit-of-work'
import { getSetting } from '../../storage/settings-store'

const log = createLogger('PersonaReflection')

const pendingRoles = new Set<string>()

function parseReflectionJson(raw: string): { newMutable: string | null; summary: string } {
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) return { newMutable: null, summary: 'parse-failed' }
  try {
    const obj = JSON.parse(match[0]) as { newMutable?: unknown; summary?: unknown }
    let newMutable: string | null = null
    if (typeof obj.newMutable === 'string') {
      const t = obj.newMutable.trim()
      if (t && t.toLowerCase() !== 'null') newMutable = t.slice(0, MUTABLE_MAX_CHARS)
    }
    const summary = typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim().slice(0, 200)
      : 'reflection-complete'
    return { newMutable, summary }
  } catch {
    return { newMutable: null, summary: 'parse-failed' }
  }
}

export interface ReflectionResult {
  skipped: boolean
  reason?: string
  changed: boolean
  summary: string
  version?: number
  gate?: ReflectGateResult
}

async function runReflectionCore(
  roleId: string,
  llmConfig: LLMConfig,
  opts?: { force?: boolean; now?: number; universeId?: string },
): Promise<ReflectionResult> {
  const now = opts?.now ?? Date.now()
  const universeId = opts?.universeId ?? resolveRoleUniverseId(roleId)
  const recordRun = (changed: boolean, summary: string) =>
    withCompanionUnitOfWork(() => recordReflectionRun(roleId, { at: now, changed, summary }))
  const gate = await shouldReflectNow(roleId, { now, force: opts?.force })
  if (!gate.allowed) {
    log.info('Reflection skipped by gate', { roleId, reason: gate.reason, detail: gate.detail })
    return {
      skipped: true,
      reason: gate.reason,
      changed: false,
      summary: gate.detail || gate.reason,
      gate,
    }
  }

  const pack = loadRolePack(roleId, universeId)
  const currentMutable = await getMutable(roleId, universeId)
  const recentUserMessages = await listRecentUserMessagesForRole(
    roleId,
    now - LOOKBACK_MS,
    40,
  )
  const feedbacks = (await listFeedbackForRole(roleId, 12)).map((m) => m.content)
  const lifeSignals = await collectLifeSignalsForRole(roleId)
  const protectedSummary = pack.protected.slice(0, 400)

  const request = compileReflectionRequest(pack, {
    roleName: pack.name,
    protectedSummary,
    currentMutable,
    recentUserMessages,
    feedbackNotes: feedbacks,
    lifeSignals,
  })

  let parsed: { newMutable: string | null; summary: string }
  try {
    const raw = await chatComplete({
      config: llmConfig,
      request,
      temperature: 0.7,
      maxTokens: 1500,
      caller: 'persona-reflection',
    })
    parsed = parseReflectionJson(raw)
  } catch (err) {
    log.warn('Reflection LLM failed', { roleId, error: String(err) })
    await recordRun(false, 'llm-failed')
    return {
      skipped: false,
      changed: false,
      summary: 'llm-failed',
      gate,
    }
  }

  if (!parsed.newMutable) {
    await recordRun(false, parsed.summary || 'no-change')
    log.info('Reflection no change', { roleId, summaryLength: parsed.summary.length })
    return {
      skipped: false,
      changed: false,
      summary: parsed.summary || 'no-change',
      gate,
    }
  }

  // 与当前完全相同则不写版本
  if (parsed.newMutable.trim() === currentMutable.trim()) {
    await recordRun(false, parsed.summary || 'same-as-current')
    return {
      skipped: false,
      changed: false,
      summary: 'same-as-current',
      gate,
    }
  }

  const candidate = parsed.newMutable
  // 模型等待发生在事务外。版本与冷却在同一人物命令事务内提交，失效执行不能写入任何一边。
  const write = await withCompanionUnitOfWork(async () => {
    const result = await setMutable(roleId, candidate, `reflection: ${parsed.summary}`, { universeId })
    await recordReflectionRun(roleId, { at: now, changed: result.ok, summary: result.ok ? parsed.summary : `rejected:${result.code}` })
    if (result.ok) {
      await recordRelationshipEvent({
        roleId,
        subjectId: 'user',
        phase: 'rapport',
        delta: 5,
        note: `人格反思与默契沉淀：${parsed.summary.slice(0, 80)}`,
        sourceEventId: `reflection:${roleId}:v${result.version}`,
      })
    }
    return result
  })
  if (!write.ok) {
    log.warn('Reflection mutable rejected', {
      roleId,
      code: write.code,
      error: write.error,
    })
    return {
      skipped: false,
      changed: false,
      summary: `rejected:${write.code}`,
      gate,
    }
  }
  log.info('Reflection applied', { roleId, version: write.version, summaryLength: parsed.summary.length })

  // M30-G1：第一次反思真正写入 MUTABLE
  try {
    const pack = loadRolePack(roleId)
    void recordAndBroadcastMilestone(roleId, 'first_reflection', {
      roleDisplayName: pack.name,
    })
  } catch {
    void recordAndBroadcastMilestone(roleId, 'first_reflection')
  }

  return {
    skipped: false,
    changed: true,
    summary: parsed.summary,
    version: write.version,
    gate,
  }
}

/**
 * 对话结束后调度（低打扰）。门闸不满足则立即返回，不入队。
 */
export async function scheduleReflectionAfterChat(
  roleId: string,
  sessionId: string,
  llmConfig: LLMConfig,
  source: { id: string; assistantMessageId: string; universeId: string; occurredAt: number },
): Promise<{ queued: boolean; reason?: string }> {
  if (pendingRoles.has(roleId)) {
    return { queued: false, reason: 'already-queued' }
  }
  pendingRoles.add(roleId)
  let queued = false
  try {
    await ensureGrowthStartedAt(roleId, source.occurredAt)
    const gate = await shouldReflectNow(roleId)
    if (!gate.allowed) return { queued: false, reason: gate.reason }
    queued = await taskQueue.enqueueOnce({
      id: `task-persona-reflection-${source.id}`,
      sessionId,
      name: 'persona-reflection',
      checkpoint: {
        payload: { roleId, universeId: source.universeId, sourceEventId: source.id, assistantMessageId: source.assistantMessageId },
        updatedAt: source.occurredAt,
      },
      fn: async () => {
        try { await runReflectionNow(roleId, llmConfig, { universeId: source.universeId }) }
        finally { pendingRoles.delete(roleId) }
      },
    })
    if (!queued) return { queued, reason: 'already-queued' }
    log.info('Reflection queued', { roleId, sessionId })
    return { queued }
  } finally {
    if (!queued) pendingRoles.delete(roleId)
  }
}

/** 设置页/调试：立即跑一轮（可 force） */
export async function runReflectionNow(
  roleId: string,
  llmConfig: LLMConfig,
  opts?: { force?: boolean; universeId?: string },
): Promise<ReflectionResult> {
  return executeCompanionCommand({
    roleId,
    actionType: 'persona-reflection',
    handler: async () => {
      const universeId = await getSetting('universeId')
      if (opts?.universeId && opts.universeId !== universeId) throw new Error('人格反思的原世界观已切换。')
      await withCompanionUnitOfWork(() => ensureGrowthStartedAt(roleId))
      return runReflectionCore(roleId, llmConfig, { ...opts, universeId })
    },
  })
}

export async function getReflectionStatus(roleId: string): Promise<{
  gate: ReflectGateResult
  state: Awaited<ReturnType<typeof getReflectionState>>
}> {
  const gate = await shouldReflectNow(roleId)
  const state = await getReflectionState(roleId)
  return { gate, state }
}

/** 测试用：暴露解析与门闸辅助 */
export const __test = {
  parseReflectionJson,
  buildReflectionPrompt,
}
