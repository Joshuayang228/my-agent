import { registerSecureIpcHandler } from './ipc-security'
/**
 * Companion IPC — 取代旧 persona:* 通道
 *
 * 四处同步：本文件 / preload / vite-env / 调用方（SettingsPanel 等）
 */

import fs from 'node:fs'
import { BrowserWindow, dialog, shell } from 'electron'
import { acknowledgeProactiveGreeting, queryProactiveEvidence } from '../companion/adapters/proactive-evidence'
import type { CompanionAssetCreateInput, CompanionWardrobeChangeInput } from '../../../src/shared/types'
import { hasLLMAuthentication } from '../../../src/shared/llm-connection-test'
import {
  getCompanionRuntimeReadModel,
  getActiveRole,
  getActiveRoleId,
  getActiveRoster,
  getRoleVisuals,
  listActiveUniverseProtagonists,
  listAvailableUniverseIds,
  requestUniverseSwitch,
  getCastAvailability,
  requestSwitch,
  startSummonSession,
  summonCastBrief,
  identity,
  isValidVisualSlot,
  resetRoleVisualOverride,
  saveRoleVisualOverride,
  getMutable,
  listMutableVersions,
  rollbackMutable,
  setMutable,
  getReflectionStatus,
  runReflectionNow,
  listKeepsakes,
  triggerGiftKeepsake,
  listMilestoneKinds,
  describeCastPresence,
  getContactsForRole,
  createAsset,
  changeWardrobe,
  deleteAsset,
  ensureStarterAssets,
  getAsset,
  listAssets,
  updateAsset,
  addMomentCommentForRole,
  listMomentUserInteractionsForRole,
  listMomentsForRole,
  toggleMomentLikeForRole,
  claimFirstContact,
  listRelationshipStates,
  describeMomentVisibility,
  resolveMomentVisibilityDays,
  resolveRelationshipStageForRole,
  getLifeSliceForRole,
  getTodayTimelineForRole,
  listLifeResonances,
  momentImageIdsForRole,
  readMomentImageForRole,
  getHostPresenceStatus,
  checkAndTriggerHostCare,
  replanRemainingSlots,
  executeCompanionCommand,
  listInnerThoughts,
  deleteInnerThought,
  triggerNightlyReflection,
  pickNostalgicReminiscence,
  getActiveVulnerability,
  listVulnerabilities,
  comfortVulnerability,
  triggerVulnerability,
  listAvailableGifts,
  listReceivedGifts,
  sendGiftToCompanion,
  listAutonomousDressings,
  listTravelProgressions,
  triggerTravelProgression,
} from '../companion/application/companion-facade'
import { describeMomentSocial } from '../../../src/shared/moment-user-interactions'
import * as settings from '../storage/settings-store'
import { loadAuxLLMConfig } from '../llm/aux-config'
import { createLogger } from '../utils/logger'
import { readGeneratedImageReference, loadGeneratedImageReference } from '../storage/generated-images'

const log = createLogger('CompanionIPC')
const boundedLimit = (value: unknown, fallback = 50, maximum = 200): number => Number.isSafeInteger(value) ? Math.max(1, Math.min(maximum, value as number)) : fallback

/**
 * 校验 Renderer 发来的生活写入是否仍属于当前人物。
 *
 * 背景：切换人物后，旧页面可能迟到提交 roleId，若直接信任它会把赠礼、旅行或关怀事实写进旧人物。
 * 设计意图：所有手动生活写入口统一以主进程当前 activeRole 为准，避免每个 handler 各自实现不完整的角色校验。
 * 关键约束：缺省 roleId 代表当前人物；显式 roleId 不匹配必须拒绝，不能静默改写成新人物。
 */
async function requireActiveWriteRole(roleId?: unknown): Promise<string> {
  const activeRoleId = await getActiveRoleId()
  if (typeof roleId === 'undefined' || (typeof roleId === 'string' && roleId.trim() === '')) return activeRoleId
  if (typeof roleId !== 'string' || roleId.trim() !== activeRoleId) throw new Error('伙伴已切换，请刷新人物页面后重试。')
  return activeRoleId
}

export function registerCompanionIPC(): void {
  const handle = registerSecureIpcHandler
  handle('companion:proactive-greeting-receipt', (event, input: unknown) => acknowledgeProactiveGreeting(event, input))
  handle('companion:proactive-evidence-query', (_event, input: unknown) => {
    try { return queryProactiveEvidence(input) } catch { throw new Error('无法读取问候记录，请检查人物与查询范围后重试') }
  })
  handle('companion:list-protagonists', async () => {
    const universeId = await settings.getSetting('universeId')
    return listActiveUniverseProtagonists(universeId)
  })
  handle('companion:list-universes', async () => {
    const active = await settings.getSetting('universeId')
    return listAvailableUniverseIds().map(id => {
      try {
        const manifest = identity.loadUniverseManifest(id)
        return { id, title: manifest.title, version: manifest.version, defaultProtagonistId: manifest.defaultProtagonistId, active: id === active }
      } catch { return { id, title: id, version: 0, defaultProtagonistId: '', active: id === active } }
    })
  })
  handle('companion:switch-universe', async (_e, universeId: unknown) => {
    if (typeof universeId !== 'string') return { ok: false as const, code: 'INVALID_UNIVERSE' as const }
    try { return await requestUniverseSwitch(universeId) } catch { return { ok: false as const, code: 'SWITCH_FAILED' as const } }
  })

  handle('companion:get-active', async () => getActiveRole())
  handle('companion:get-role-visuals', async (_e, roleId?: unknown) => {
    const target = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : undefined
    return getRoleVisuals(target)
  })
  handle('companion:pick-role-visual', async (_e, slot: unknown, roleId?: unknown) => {
    if (!isValidVisualSlot(slot)) return { ok: false as const, error: '无效的视觉槽位。' }
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    const picked = await dialog.showOpenDialog({
      title: slot === 'avatar' ? '选择角色头像图片' : '选择主页封面壁纸',
      properties: ['openFile'],
      filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return { ok: false as const, canceled: true as const }
    try {
      const bytes = fs.readFileSync(picked.filePaths[0])
      const universeId = identity.resolveRoleUniverseId(targetRoleId)
      const saved = await saveRoleVisualOverride(targetRoleId, slot, bytes, { universeId })
      if (!saved.ok) return { ok: false as const, error: saved.error }
      const visuals = await getRoleVisuals(targetRoleId)
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send('companion:visuals-updated', visuals)
      }
      return { ok: true as const, visuals }
    } catch {
      return { ok: false as const, error: '无法读取所选图片文件。' }
    }
  })
  handle('companion:reset-role-visual', async (_e, slot: unknown, roleId?: unknown) => {
    if (!isValidVisualSlot(slot)) return { ok: false as const, error: '无效的视觉槽位。' }
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    const universeId = identity.resolveRoleUniverseId(targetRoleId)
    const res = resetRoleVisualOverride(targetRoleId, slot, { universeId })
    if (!res.ok) return { ok: false as const, error: res.error }
    const visuals = await getRoleVisuals(targetRoleId)
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('companion:visuals-updated', visuals)
    }
    return { ok: true as const, visuals }
  })
  handle('companion:claim-first-contact', async () => {
    try { return await claimFirstContact(await getActiveRoleId()) } catch { throw new Error('无法读取人物首次冷启状态') }
  })

  handle('companion:request-switch', async (_e, roleId: string) => {
    if (typeof roleId !== 'string' || !roleId.trim()) {
      return { ok: false, code: 'UNKNOWN_ROLE' as const }
    }
    return requestSwitch(roleId.trim())
  })

  handle('companion:get-mutable', async (_e, roleId?: string) => {
    const id = (typeof roleId === 'string' && roleId.trim()) || (await getActiveRoleId())
    const universeId = await settings.getSetting('universeId')
    const body = await getMutable(id, universeId)
    return { roleId: id, body }
  })

  handle(
    'companion:set-mutable',
    async (_e, roleId: string, body: string, summary?: string) => {
      if (typeof roleId !== 'string' || !roleId.trim()) {
        return { ok: false as const, error: 'INVALID_ROLE' }
      }
      if (typeof body !== 'string') {
        return { ok: false as const, error: 'INVALID_BODY' }
      }
      const targetRoleId = await requireActiveWriteRole(roleId)
      const universeId = await settings.getSetting('universeId')
      return executeCompanionCommand({
        roleId: targetRoleId,
        actionType: 'set-mutable',
        local: true,
        handler: async () => {
          const result = await setMutable(targetRoleId, body, summary || '', { universeId })
          if (!result.ok) {
            return { ok: false as const, error: result.error, code: result.code }
          }
          return { ok: true as const, version: result.version }
        },
      })
    },
  )

  handle('companion:list-mutable-versions', async (_e, roleId: string) => {
    if (typeof roleId !== 'string' || !roleId.trim()) return []
    return listMutableVersions(roleId.trim())
  })

  handle('companion:rollback-mutable', async (_e, roleId: string, toVersion: number) => {
    if (typeof roleId !== 'string' || !roleId.trim() || !Number.isFinite(toVersion)) {
      return { ok: false as const, error: 'INVALID_ARGS' }
    }
    try {
      const targetRoleId = await requireActiveWriteRole(roleId)
      const universeId = await settings.getSetting('universeId')
      const { version } = await executeCompanionCommand({
        roleId: targetRoleId,
        actionType: 'rollback-mutable',
        local: true,
        handler: () => rollbackMutable(targetRoleId, toVersion, { universeId }),
      })
      return { ok: true as const, version }
    } catch (err) {
      log.warn('Mutable rollback failed', { errorType: err instanceof Error ? err.name : 'unknown' })
      return { ok: false as const, error: '回滚失败，请稍后重试' }
    }
  })

  /** 朋友圈：仅返回当前活跃主角；用户赞 / 评论不写回动态正文 */
  handle(
    'companion:get-moments',
    async (_e, opts?: { limit?: number; offset?: number }) => {
      const roleId = await getActiveRoleId()
      const limit = Number.isSafeInteger(opts?.limit) ? Math.max(1, Math.min(200, opts!.limit!)) : 50
      const offset = Number.isSafeInteger(opts?.offset) ? Math.max(0, opts!.offset!) : 0
      const visibility = await settings.getSetting('companionMomentVisibility')
      const relationshipStage = (await resolveRelationshipStageForRole(roleId)).stage
      const visibilityInfo = describeMomentVisibility(visibility === 'always' ? 'ai' : visibility, relationshipStage)
      const visibilityDays = visibilityInfo.visibilityDays
      let moments = await listMomentsForRole(roleId, { limit: visibilityDays === null ? 1 : Math.min(200, limit + offset + 200), offset: 0 })
      if (visibilityDays === null) moments = []
      if (visibilityDays !== null) {
        const cutoff = Date.now() - visibilityDays * 24 * 60 * 60 * 1000
        moments = moments.filter((moment) => moment.publishedAt >= cutoff).slice(offset, offset + limit)
      }
      const items = await Promise.all(moments.map(async moment => ({ ...moment, imageIds: await momentImageIdsForRole(roleId, moment.id) })))
      const interactions = await listMomentUserInteractionsForRole(roleId)
      const socialByMomentId = Object.fromEntries(
        items.map((item) => [item.id, describeMomentSocial(item.id, interactions)]),
      )
      return {
        roleId,
        items,
        socialByMomentId,
        relationshipStage,
        visibilityDays,
        visibilityLabel: `${visibilityInfo.stageLabel} · ${visibilityInfo.visibilityLabel}`,
      }
    },
  )

  handle('companion:read-moment-image', async (_e, momentId: unknown, imageId: unknown) => {
    if (typeof momentId !== 'string' || !momentId || momentId.length > 200
      || typeof imageId !== 'string' || !/^[a-f0-9]{64}$/.test(imageId)) return { ok: false as const, error: '图片引用无效。' }
    try {
      const roleId = await getActiveRoleId()
      const result = await readMomentImageForRole(roleId, momentId, imageId)
      if (await getActiveRoleId() !== roleId) return { ok: false as const, error: '人物已切换，请重新读取图片。' }
      return result
    } catch { return { ok: false as const, error: '图片暂时无法读取，请重试。' } }
  })

  /** 生活切片：事件是事实源，Renderer 不自行拼接跨表关联。 */
  handle('companion:get-life-slice', async (_e, eventId: unknown) => {
    if (typeof eventId !== 'string' || !eventId.trim()) return null
    const roleId = await getActiveRoleId()
    return getLifeSliceForRole(roleId, eventId.trim())
  })

  handle('companion:toggle-moment-like', async (_e, momentId: string) => {
    if (typeof momentId !== 'string' || !momentId.trim()) {
      return { ok: false as const, error: '动态不存在', code: 'INVALID' }
    }
    const roleId = await getActiveRoleId()
    return executeCompanionCommand({ roleId, actionType: 'toggle-moment-like', local: true, handler: () => toggleMomentLikeForRole(roleId, momentId.trim()) })
  })

  handle(
    'companion:add-moment-comment',
    async (
      _e,
      momentId: string,
      text?: string,
      opts?: import('../../../src/shared/types').AddMomentCommentOptions,
    ) => {
      if (typeof momentId !== 'string' || !momentId.trim()) {
        return { ok: false as const, error: '动态不存在', code: 'INVALID' }
      }
      const roleId = await getActiveRoleId()
      const result = await executeCompanionCommand({ roleId, actionType: 'add-moment-comment', handler: () => addMomentCommentForRole(roleId, momentId.trim(), text, opts) })
      return result.ok ? { ok: true as const, social: result.social } : result
    },
  )

  handle('companion:get-today-timeline', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return getTodayTimelineForRole(targetRoleId)
  })

  handle('companion:get-host-presence-status', async () => getHostPresenceStatus())
  handle('companion:trigger-host-care-check', async (_e, roleId?: unknown, kind?: unknown) => {
    const targetRoleId = await requireActiveWriteRole(roleId)
    if (typeof kind !== 'undefined' && kind !== 'fatigue_break' && kind !== 'late_night_sleep' && kind !== 'welcome_back') return { ok: false as const, error: '关怀类型无效。' }
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'host-care-check', handler: async () => ({ ok: true as const, care: await checkAndTriggerHostCare(targetRoleId, Date.now(), kind as import('../../../src/shared/types').HostCareKind | undefined) }) })
  })
  handle('companion:replan-today-slots', async (_e, roleId?: unknown, reason?: unknown) => {
    const targetRoleId = await requireActiveWriteRole(roleId)
    if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 500) return { ok: false as const, error: '重排原因无效。' }
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'replan-today-slots', handler: () => replanRemainingSlots(targetRoleId, { trigger: 'manual', reason: reason.trim(), now: Date.now(), preferLlm: true }) })
  })

  handle('companion:list-life-resonances', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listLifeResonances(targetRoleId)
  })

  handle('companion:list-inner-thoughts', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listInnerThoughts(targetRoleId)
  })

  handle('companion:delete-inner-thought', async (_e, id: string) => {
    const roleId = await getActiveRoleId()
    return executeCompanionCommand({ roleId, actionType: 'delete-inner-thought', local: true, handler: () => deleteInnerThought(id, roleId) })
  })

  handle('companion:trigger-nightly-reflection', async (_e, roleId?: string, force?: boolean) => {
    const targetRoleId = await requireActiveWriteRole(roleId)
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'nightly-reflection', handler: () => triggerNightlyReflection(targetRoleId, Date.now(), { force: force === true }) })
  })

  handle('companion:get-nostalgic-reminiscence', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return pickNostalgicReminiscence(targetRoleId, Date.now())
  })

  handle('companion:list-keepsakes', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listKeepsakes(targetRoleId)
  })

  handle('companion:gift-keepsake', async (_e, roleId?: string, keepsakeKey?: string, customReason?: string) => {
    if (typeof keepsakeKey !== 'undefined' && (typeof keepsakeKey !== 'string' || keepsakeKey.length > 100) || typeof customReason !== 'undefined' && (typeof customReason !== 'string' || customReason.length > 500)) throw new Error('信物信息无效。')
    const targetRoleId = await requireActiveWriteRole(roleId)
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'gift-keepsake', handler: () => triggerGiftKeepsake(targetRoleId, keepsakeKey, customReason) })
  })

  handle('companion:get-active-vulnerability', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return getActiveVulnerability(targetRoleId)
  })

  handle('companion:list-vulnerabilities', async (_e, roleId?: string, limit?: number) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listVulnerabilities(targetRoleId, boundedLimit(limit, 20))
  })

  handle('companion:comfort-vulnerability', async (_e, vulnerabilityId: string, comfortText?: string) => {
    if (typeof vulnerabilityId !== 'string' || vulnerabilityId.length === 0 || vulnerabilityId.length > 160 || typeof comfortText !== 'undefined' && (typeof comfortText !== 'string' || comfortText.length > 500)) return { ok: false as const, error: '安慰内容无效。' }
    const roleId = await getActiveRoleId()
    return executeCompanionCommand({ roleId, actionType: 'comfort-vulnerability', handler: () => comfortVulnerability(vulnerabilityId, comfortText) })
  })

  handle('companion:trigger-vulnerability', async (_e, roleId?: string, forceContext?: string) => {
    if (typeof forceContext !== 'undefined' && (typeof forceContext !== 'string' || forceContext.length > 500)) throw new Error('心境上下文无效。')
    const targetRoleId = await requireActiveWriteRole(roleId)
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'trigger-vulnerability', handler: () => triggerVulnerability(targetRoleId, forceContext) })
  })

  handle('companion:list-available-gifts', async (_e, roleId?: string) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listAvailableGifts(targetRoleId)
  })

  handle('companion:list-received-gifts', async (_e, roleId?: string, limit?: number) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listReceivedGifts(targetRoleId, boundedLimit(limit))
  })

  handle('companion:send-gift', async (_e, roleId: string, giftKey: string, userNote?: string) => {
    if (typeof giftKey !== 'string' || giftKey.length > 100 || typeof userNote === 'string' && userNote.length > 500) throw new Error('赠礼信息无效。')
    const targetRoleId = await requireActiveWriteRole(roleId)
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'send-gift', handler: () => sendGiftToCompanion(targetRoleId, giftKey, userNote) })
  })

  handle('companion:list-autonomous-dressings', async (_e, roleId?: string, limit?: number) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listAutonomousDressings(targetRoleId, boundedLimit(limit))
  })

  handle('companion:list-travel-progressions', async (_e, roleId?: string, limit?: number) => {
    const targetRoleId = typeof roleId === 'string' && roleId.trim() ? roleId.trim() : await getActiveRoleId()
    return listTravelProgressions(targetRoleId, boundedLimit(limit))
  })

  handle('companion:trigger-travel-progression', async (_e, roleId?: string, customStop?: { name: string; story: string }) => {
    if (typeof customStop !== 'undefined' && (!customStop || typeof customStop !== 'object' || typeof customStop.name !== 'string' || typeof customStop.story !== 'string' || customStop.name.length > 100 || customStop.story.length > 5000)) throw new Error('旅行站点内容无效。')
    const targetRoleId = await requireActiveWriteRole(roleId)
    return executeCompanionCommand({ roleId: targetRoleId, actionType: 'travel-progression', handler: () => triggerTravelProgression(targetRoleId, customStop) })
  })

  handle('companion:catchup-status', async () => {
    const roleId = await getActiveRoleId()
    const state = await getCompanionRuntimeReadModel(roleId)
    const universeId = await settings.getSetting('universeId')
    const presence = (await describeCastPresence(roleId, { universeId })) || ''
    return {
      roleId,
      pausedAt: state?.pausedAt ?? null,
      catchupSummary: state?.catchupSummary ?? '',
      lastTickAt: state?.lastTickAt ?? 0,
      /** 此刻活动/地点一句话（供 Chat 状态条） */
      presence,
    }
  })

  /** 物什（衣柜/书架）：仅活跃主角；空 kind 时播种 starter */
  handle(
    'companion:get-assets',
    async (_e, opts?: { kind?: string }) => {
      const roleId = await getActiveRoleId()
      await ensureStarterAssets(roleId)
      const kind = typeof opts?.kind === 'string' ? opts.kind : undefined
      const items = await listAssets(roleId, kind ? { kind } : undefined)
      return { roleId, items }
    },
  )

  /** 用户主动写入活跃主角生活资产；kind 白名单由 createAsset 校验 */
  handle(
    'companion:create-asset',
    async (
      _e,
      input?: CompanionAssetCreateInput,
    ) => {
      if (!input || typeof input !== 'object') {
        return { ok: false as const, error: 'INVALID_INPUT' }
      }
      if (typeof input.kind !== 'string' || typeof input.name !== 'string') {
        return { ok: false as const, error: 'INVALID_INPUT' }
      }
      if (typeof input.roleId !== 'string' || !input.roleId.trim() || input.roleId.length > 128) {
        return { ok: false as const, code: 'INVALID', error: '请刷新人物页面后重试。' }
      }
      // 切角通知可能迟到；先核对页面归属，拒绝替用户把旧草稿写给新角色。
      // 受理后固定使用此次核验的 roleId，后续切角不能改变这次写入归属。
      const roleId = await getActiveRoleId()
      if (input.roleId !== roleId) {
        return { ok: false as const, code: 'ROLE_MISMATCH', error: '伙伴已切换，请刷新人物页面后重试。' }
      }
      return executeCompanionCommand({
        roleId,
        actionType: 'create-asset',
        local: true,
        handler: async () => {
          const result = await createAsset({ roleId, kind: input.kind, name: input.name, payload: input.payload })
          if (!result.ok) return { ok: false as const, error: result.error, code: result.code }
          return { ok: true as const, asset: result.asset }
        },
      })
    },
  )

  /** 显式换装：核对当前角色与页面版本，按完整槽位原子保存。 */
  handle('companion:change-wardrobe', async (_e, input?: CompanionWardrobeChangeInput) => {
    if (!input || typeof input.roleId !== 'string' || input.roleId.length > 128 || typeof input.assetId !== 'string' || input.assetId.length > 160
      || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0) return { ok: false as const, code: 'INVALID', error: '换装信息无效，请重新读取衣柜。' }
    const roleId = await getActiveRoleId()
    if (input.roleId !== roleId) return { ok: false as const, code: 'ROLE_MISMATCH', error: '伙伴已切换，请重新读取衣柜。' }
    try { return await executeCompanionCommand({ roleId, actionType: 'change-wardrobe', local: true, handler: () => changeWardrobe({ ...input, roleId }) }) } catch (error) {
      log.error('Wardrobe change failed', { errorType: error instanceof Error ? error.name : 'unknown' })
      return { ok: false as const, code: 'INVALID', error: '换装暂时未能保存，请重新读取衣柜后重试。' }
    }
  })

  /** M25-G1：更新活跃主角资产 */
  handle(
    'companion:update-asset',
    async (
      _e,
      assetId: string,
      patch?: { name?: string; payload?: Record<string, unknown> },
    ) => {
      if (typeof assetId !== 'string' || !assetId.trim()) {
        return { ok: false as const, error: 'INVALID_ID' }
      }
      if (!patch || typeof patch !== 'object') {
        return { ok: false as const, error: 'INVALID_PATCH' }
      }
      const roleId = await getActiveRoleId()
      return executeCompanionCommand({
        roleId,
        actionType: 'update-asset',
        local: true,
        handler: async () => {
          const result = await updateAsset(assetId.trim(), patch, { expectedRoleId: roleId })
          if (!result.ok) return { ok: false as const, error: result.error, code: result.code }
          return { ok: true as const, asset: result.asset }
        },
      })
    },
  )

  /** M25-G1：删除活跃主角资产 */
  handle('companion:delete-asset', async (_e, assetId: string) => {
    if (typeof assetId !== 'string' || !assetId.trim()) {
      return { ok: false as const, error: 'INVALID_ID' }
    }
    const roleId = await getActiveRoleId()
    return executeCompanionCommand({
      roleId,
      actionType: 'delete-asset',
      local: true,
      handler: async () => {
        const result = await deleteAsset(assetId.trim(), { expectedRoleId: roleId })
        if (!result.ok) return { ok: false as const, error: result.error, code: result.code }
        return { ok: true as const }
      },
    })
  })

  /**
   * 背景：人物世界图片可能来自项目生成或用户数据备份恢复，不能以当前项目判定归属。
   * 意图：只读取活跃角色的持久化资产引用，沿用文件摘要与真实路径校验，而非放开任意路径。
   * 约束：Renderer 只传资产和图片 ID；异步读取后必须再次核对角色与资产图片引用。
   */
  handle('companion:read-asset-image', async (_e, assetId: unknown, imageId: unknown) => {
    if (typeof assetId !== 'string' || !assetId.trim() || typeof imageId !== 'string') return { ok: false as const, error: '图片引用无效。' }
    const roleId = await getActiveRoleId()
    const asset = await getAsset(assetId.trim())
    if (!asset || asset.roleId !== roleId) return { ok: false as const, error: '人物世界资产不存在。' }
    const result = await readGeneratedImageReference(asset.payload.image, imageId)
    const current = await getAsset(asset.id)
    if (roleId !== await getActiveRoleId() || !current || current.roleId !== roleId
      || JSON.stringify(current.payload.image) !== JSON.stringify(asset.payload.image)) return { ok: false as const, error: '人物或图片已变化，请重新读取。' }
    return result
  })

  handle('companion:reveal-asset-image', async (event, assetId: unknown, imageId: unknown) => {
    try {
      if (typeof assetId !== 'string' || !assetId.trim() || typeof imageId !== 'string') return { ok: false as const, error: '图片引用无效。' }
      const frame = event.senderFrame
      if (event.sender.isDestroyed() || !frame || frame !== event.sender.mainFrame) return { ok: false as const, error: '当前页面不能定位人物世界图片。' }
      const roleId = await getActiveRoleId()
      const asset = await getAsset(assetId.trim())
      if (!asset || asset.roleId !== roleId) return { ok: false as const, error: '人物世界资产不存在。' }
      const result = await loadGeneratedImageReference(asset.payload.image, imageId)
      if (result.ok === false) return { ok: false as const, error: result.error }
      const current = await getAsset(asset.id)
      if (roleId !== await getActiveRoleId() || !current || current.roleId !== roleId
        || JSON.stringify(current.payload.image) !== JSON.stringify(asset.payload.image)) return { ok: false as const, error: '人物或图片已变化，未定位图片。' }
      if (event.sender.isDestroyed() || frame.detached || frame !== event.sender.mainFrame) return { ok: false as const, error: '页面已变化，未定位图片。' }
      shell.showItemInFolder(result.filePath)
      return { ok: true as const }
    } catch {
      return { ok: false as const, error: '无法定位图片，请稍后重试。' }
    }
  })

  /** 名册：以活跃主角为视角的关系短句 + 卡司浅层 */
  handle('companion:get-roster', async () => getActiveRoster())
  handle('companion:get-contacts', async () => {
    try {
      const roleId = await getActiveRoleId()
      const universeId = (await settings.getSetting('universeId')) || 'default'
      const result = await getContactsForRole(roleId, universeId)
      if (roleId !== await getActiveRoleId()) throw new Error('角色已切换')
      return result
    } catch (error) {
      log.warn('Contacts read failed', { errorType: error instanceof Error ? error.name : 'unknown' })
      throw new Error('通讯录暂时未能读取，请重新读取。')
    }
  })

  /** 召唤摘要：不含 protected，不启用对方生活世界 */
  handle('companion:summon-brief', async (_e, roleId: string) => {
    if (typeof roleId !== 'string' || !roleId.trim()) {
      return { ok: false as const, error: 'INVALID_ROLE' }
    }
    try {
      const brief = await summonCastBrief(roleId.trim())
      return { ok: true as const, brief }
    } catch (err) {
      log.warn('Summon brief failed', { errorType: err instanceof Error ? err.name : 'unknown' })
      return { ok: false as const, error: '召唤摘要生成失败，请稍后重试' }
    }
  })

  /** 召唤前忙闲（Alice checkFriendAvailability 对照） */
  handle('companion:check-cast-availability', async (_e, roleId: string) => {
    if (typeof roleId !== 'string' || !roleId.trim()) {
      return { ok: false as const, error: 'INVALID_ROLE' }
    }
    return getCastAvailability(roleId.trim())
  })

  /** 召唤子会话：装载对方完整 Pack，不改 active、不启对方生活 */
  handle(
    'companion:start-summon',
    async (_e, roleId: string, force?: boolean) => {
      if (typeof roleId !== 'string' || !roleId.trim()) {
        return { ok: false as const, error: 'INVALID_ROLE' }
      }
      return startSummonSession(roleId.trim(), { force: !!force })
    },
  )

  /** 成长反思状态（门闸 + 最近 runs） */
  handle('companion:reflection-status', async (_e, roleId?: string) => {
    const id = (typeof roleId === 'string' && roleId.trim()) || (await getActiveRoleId())
    return getReflectionStatus(id)
  })

  /** 立即反思；force 跳过 72h/24h/消息数门闸 */
  handle(
    'companion:run-reflection',
    async (_e, roleId?: string, force?: boolean) => {
      const id = (typeof roleId === 'string' && roleId.trim()) || (await getActiveRoleId())
      const llm = await loadAuxLLMConfig()
      if (!hasLLMAuthentication(llm)) {
        return { skipped: true, changed: false, summary: 'NO_API_KEY', reason: 'NO_API_KEY' }
      }
      return runReflectionNow(id, llm, { force: !!force })
    },
  )

  /** M30-G1：已记录的关系里程碑种类（无成就点数） */
  handle('companion:list-milestones', async (_e, roleId?: string) => {
    const id = (typeof roleId === 'string' && roleId.trim()) || (await getActiveRoleId())
    return { roleId: id, kinds: await listMilestoneKinds(id) }
  })
}
