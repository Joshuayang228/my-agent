/**
 * LifeEngine 核心（W2 / M23-G1）
 *
 * 背景：非活跃角色生活世界完全暂停；活跃角色按日补剧本并 tick 物化到期事件。
 * 意图：pauseRole / resumeRole / ensureDayScripts / tickActiveRole。
 * 约束：tick 仅处理 active；当日剧本 prefer LLM（失败回退哈希）；Catch-up 细补默认哈希。
 */

import type { LLMConfig } from '../../../../src/shared/types'
import { loadAuxLLMConfig } from '../../llm/aux-config'
import { startSpan } from '../../utils/tracer'
import { runWithTraceContext } from '../../utils/trace-context'
import { createLogger } from '../../utils/logger'
import * as settings from '../../storage/settings-store'
import * as identity from '../identity/loader'
import type { DayScriptPayload } from '../types'
import { eachLocalDateInclusive, localDateTimeMs, toLocalDateString } from './dates'
import {
  pickBookshelfAssetId,
  pickWardrobeAssetId,
  shouldAttachBookshelfRef,
} from './assets'
import { publishAndProjectDue } from './moments'
import { maybeNotifyNewMoments } from './moment-tips'
import { resolveDayScript } from './script-generator'
import { refreshSituationFromLife } from './world-state'
import * as store from '../core/persistence/life-repository'
import { updateCompanionRuntimeLifecycle } from '../core/state/runtime-state'
import { createCompanionLifeEvent } from '../application/life-event'
import { createCompanionDayScript } from '../application/day-script'
import { getCompanionRuntimeReadModel } from '../core/read-models/runtime-read-model'
import { getDayScript, hasEventsForScript } from '../core/persistence/life-repository'
import { getExecutionSignal } from '../../utils/execution-cancellation'
import { invalidateCompanionLifecycle } from '../../utils/companion-lifecycle'
import { withCompanionUnitOfWork } from '../core/transaction/unit-of-work'

/** 解析当前活跃主角（不经过 orchestrator，避免 life ↔ orchestrator 循环依赖） */
export async function resolveActiveLifeScope(): Promise<{ roleId: string; universeId: string }> {
  const universeId = (await settings.getSetting('universeId')) || 'default'
  const active = await settings.getSetting('activeRoleId')
  const roleId = active && identity.isKnownProtagonist(active, universeId) ? active : identity.getDefaultProtagonistId(universeId)
  return { roleId, universeId }
}

const log = createLogger('LifeEngine')

export async function pauseRole(roleId: string, at: number): Promise<void> {
  invalidateCompanionLifecycle()
  await updateCompanionRuntimeLifecycle({ roleId, pausedAt: at, updatedAt: at })
  log.info('Role paused', { roleId, at })
}

/** W2：清除暂停。完整 Catch-up 由 W3 runCatchup 接管。 */
export async function resumeRole(roleId: string): Promise<void> {
  await updateCompanionRuntimeLifecycle({ roleId, pausedAt: null })
  log.info('Role resumed (pause cleared)', { roleId })
}

export interface EnsureDayScriptsOpts {
  /** 为 true 且提供 llmConfig/可加载 aux 时，缺页走 LLM（失败回退哈希） */
  preferLlm?: boolean
  llmConfig?: LLMConfig
  universeId?: string
}

/**
 * 补齐 [fromDate, toDate] 缺失日剧本，并为新剧本写入 planned 事件。
 * 可对任意 role 调用（供 Catch-up）；日常 tick 只应对 active 调用。
 * Catch-up 应默认 preferLlm=false，避免换角连打多日 LLM。
 */
export async function ensureDayScripts(
  roleId: string,
  fromDate: string,
  toDate: string,
  opts?: EnsureDayScriptsOpts,
): Promise<{ created: number; llmDays: number }> {
  const dates = eachLocalDateInclusive(fromDate, toDate)
  let created = 0
  let llmDays = 0
  let llmConfig = opts?.llmConfig
  if (opts?.preferLlm && !llmConfig) {
    try {
      llmConfig = await loadAuxLLMConfig()
    } catch (err) {
      log.warn('loadAuxLLMConfig failed; fall back to hash scripts', {
        error: String(err),
      })
    }
  }
  for (const date of dates) {
    const existing = await getDayScript(roleId, date)
    if (existing) {
      // 剧本已在但事件缺失时补事件（幂等）
      if (!(await hasEventsForScript(existing.id))) {
        await withCompanionUnitOfWork(async () => {
          if (!(await hasEventsForScript(existing.id))) await materializePlannedEvents(roleId, existing.id, existing.payload)
        })
      }
      continue
    }
    const { payload, source, absorbedResonanceIds } = await resolveDayScript(roleId, date, {
      preferLlm: opts?.preferLlm,
      llmConfig,
      universeId: opts?.universeId,
      deferAbsorb: true,
    })
    if (source === 'llm') llmDays += 1
    const inserted = await withCompanionUnitOfWork(async () => {
      if (await getDayScript(roleId, date)) return false
      const row = await createCompanionDayScript({ roleId, universeId: opts?.universeId, date, payload })
      await materializePlannedEvents(roleId, row.id, payload)
      if (absorbedResonanceIds?.length) {
        const { markResonancesAbsorbed } = await import('./chat-resonance')
        await markResonancesAbsorbed(absorbedResonanceIds)
      }
      return true
    })
    if (!inserted) continue
    created += 1
  }
  if (created) {
    log.info('Day scripts ensured', { roleId, fromDate, toDate, created, llmDays })
  }
  return { created, llmDays }
}

async function materializePlannedEvents(
  roleId: string,
  dayScriptId: string,
  payload: DayScriptPayload,
): Promise<void> {
  for (const slot of payload.slots) {
    const scheduledAt = localDateTimeMs(payload.date, slot.hour, slot.minute)
    // moment 槽位挂衣柜引用；偶发挂书架（M25 旁路，派生截面）
    const assetId =
      slot.type === 'moment'
        ? await pickWardrobeAssetId(roleId, scheduledAt)
        : null
    const bookAssetId =
      slot.type === 'moment' &&
      shouldAttachBookshelfRef({
        activity: slot.activity,
        location: slot.location,
        seed: scheduledAt,
      })
        ? await pickBookshelfAssetId(roleId, scheduledAt + 17)
        : null
    await createCompanionLifeEvent({
      roleId,
      scheduledAt,
      status: 'planned',
      type: slot.type,
      dayScriptId,
      payload: {
        activity: slot.activity,
        mood: slot.mood,
        location: slot.location,
        date: payload.date,
        theme: payload.theme,
        ...(assetId ? { assetId } : {}),
        ...(bookAssetId ? { bookAssetId } : {}),
        ...(slot.grantAsset ? { grantAsset: slot.grantAsset } : {}),
      },
    })
  }
}

/**
 * 仅对当前 active 角色：确保今日剧本，发布到期事件，更新 last_tick_at。
 * 若 active 仍带 paused_at（异常态），跳过生成（等 resume/catchup）。
 */
export async function tickActiveRole(now: number, binding?: { roleId: string; universeId: string; signal?: AbortSignal }): Promise<{
  roleId: string | null
  published: number
  scriptsCreated: number
  paused: boolean
}> {
  const active = await resolveActiveLifeScope()
  const { roleId, universeId } = binding ?? active
  const signal = getExecutionSignal(binding?.signal)
  signal?.throwIfAborted()
  if (roleId !== active.roleId || universeId !== active.universeId) throw new Error('人物世界运行范围已变更。')
  const runtimeState = await getCompanionRuntimeReadModel(roleId)
  if (runtimeState?.pausedAt != null) {
    log.debug('Skip tick: active role still paused', { roleId, pausedAt: runtimeState.pausedAt })
    return { roleId, published: 0, scriptsCreated: 0, paused: true }
  }

  // 背景：生活推进独立于聊天；意图：记录真实任务身份并给发布节点传父 ID。
  // 约束：只在解析主角且未暂停后开 Span，失败保留失败结果，不从 UI 选角回填。
  const span = startSpan('生活推进', 'system', 'interaction', undefined, { roleId, operation: 'life_tick' })
  return runWithTraceContext({ roleId, interactionSpanId: span.id }, async () => {
    try {
      const today = toLocalDateString(now)
      const { created } = await ensureDayScripts(roleId, today, today, {
        preferLlm: true,
        universeId,
      })
      signal?.throwIfAborted()
      const published = await publishAndProjectDue(roleId, now, span.id, universeId)
      signal?.throwIfAborted()
      // M23-G2：用最近 published 事件刷新短期情境（居所/时区保持稳定）
      await refreshSituationFromLife(roleId, now)
      signal?.throwIfAborted()
      await updateCompanionRuntimeLifecycle({ roleId, lastTickAt: now, updatedAt: now })
      // M31-G1：有新投影时可选应用内轻提示（失败不阻断 tick）
      if (published > 0) {
        try {
          await maybeNotifyNewMoments(roleId, published, now)
        } catch (err) {
          log.warn('moment tip notify failed', { roleId, error: String(err) })
        }
      }
      if (published || created) {
        log.info('Active role ticked', { roleId, published, scriptsCreated: created, now })
      }
      span.end()
      return { roleId, published, scriptsCreated: created, paused: false }
    } catch (error) { span.end('error'); throw error }
  })
}

/** 供单测 / IPC 调试读取 */
/**
 * 背景：Electron 朋友圈互动验收需要在独立 userData 里插入动态，但不能新增调试 IPC。
 * 设计意图：把既有 store.insertMoment 挂到主进程 __lifeStore，测试用 evaluate 播种；Renderer 仍只走正式 companion IPC。
 * 关键约束：不暴露给 preload / Renderer；不改 moment 正文或卡司投影写入路径。
 */
export const __lifeStore = {
  getRoleState: getCompanionRuntimeReadModel,
  getDayScript: store.getDayScript,
  countDayScripts: store.countDayScripts,
  countEvents: store.countEvents,
  listEvents: store.listEvents,
  countMoments: store.countMoments,
  listMoments: store.listMoments,
  insertEvent: store.insertEvent,
  insertMoment: store.insertMoment,
}

;(globalThis as { __lifeStore?: typeof __lifeStore }).__lifeStore = __lifeStore
