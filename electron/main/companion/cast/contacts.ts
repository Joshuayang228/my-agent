import { getRoleVisualDataUrl, getRoleVisuals, loadRelations } from '../identity/loader'
import { listRelatedCast } from './roster'
import { formatRelationSummary } from './relation-summary'
import { listEvents, listEventLinks, getMomentByEventId } from '../core/persistence/life-repository'
import { listAssets } from '../life/assets'
import type { CompanionContactsData, CompanionContactExperience } from '../../../../src/shared/types'

/**
 * 背景：通讯录需要生活共同经历，召唤会话不是生活事件，不能拿聊天历史充数。
 * 设计意图：人物浅层与关系分离，只投影已发布且明确共同在场关联的事件。
 * 关键约束：事件、动态、旅行和关联都限定 ownerRoleId；缺失目标不提供死链接，不写第二份事实库。
 */
export async function getContactsForRole(roleId: string, universeId = 'default'): Promise<CompanionContactsData> {
  const resolvedUniverseId = universeId?.trim() || 'default'
  const cast = listRelatedCast(roleId, universeId)
  const ids = new Set(cast.map(person => person.id))
  const nameById = new Map(cast.map(person => [person.id, person.name]))
  const relations = loadRelations(universeId).edges.flatMap(edge => {
    const personId = edge.from === roleId ? edge.to : edge.to === roleId ? edge.from : null
    return personId && ids.has(personId) ? [{ ownerRoleId: roleId, personId, relationType: edge.type, summary: formatRelationSummary(edge) }] : []
  })
  const [events, assets] = await Promise.all([listEvents(roleId, { status: 'published', order: 'desc' }), listAssets(roleId)])
  const experiences: CompanionContactExperience[] = []
  for (const event of events) {
    if (event.roleId !== roleId || event.status !== 'published') continue
    const links = await listEventLinks(roleId, event.id)
    const moment = await getMomentByEventId(roleId, event.id)
    const story = typeof event.payload.story === 'string' ? event.payload.story : moment?.roleId === roleId ? moment.text : typeof event.payload.activity === 'string' ? event.payload.activity : ''
    if (!story.trim()) continue
    const title = typeof event.payload.title === 'string' ? event.payload.title : typeof event.payload.activity === 'string' ? event.payload.activity : '共同经历'
    const explicitParticipantIds = new Set(
      Array.isArray(event.payload.participantIds)
        ? event.payload.participantIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        : [],
    )
    const mentionHaystack = [
      title,
      story,
      typeof event.payload.activity === 'string' ? event.payload.activity : '',
      typeof event.payload.location === 'string' ? event.payload.location : '',
    ].join(' ')
    // 背景：历史版本曾用 hash 随机写入未提及配角的 coframe 链接；读取时校验真实提及或显式 participantIds，防止独自动态污染通讯录共同经历。
    const participants = new Set(links.filter(link => {
      if (link.roleId !== roleId || link.eventId !== event.id || !ids.has(link.targetId)) return false
      if (link.targetType === 'person' && link.relation === 'participant') return true
      if (link.targetType === 'cast' && link.relation === 'coframe') {
        if (explicitParticipantIds.has(link.targetId)) return true
        const castName = nameById.get(link.targetId)
        return Boolean(castName && mentionHaystack.includes(castName))
      }
      return false
    }).map(link => link.targetId))
    if (!participants.size) continue
    const references: CompanionContactExperience['references'] = []
    if (moment?.roleId === roleId) references.push({ kind: 'moment', targetId: moment.id })
    for (const link of links) {
      if (link.roleId !== roleId || link.targetType !== 'asset') continue
      const trip = assets.find(asset => asset.id === link.targetId && asset.roleId === roleId && asset.kind === 'footprint' && asset.payload.recordType === 'trip' && ['active', 'completed'].includes(String(asset.payload.status)))
      if (trip && !references.some(reference => reference.kind === 'trip' && reference.targetId === trip.id)) references.push({ kind: 'trip', targetId: trip.id })
    }
    for (const personId of participants) experiences.push({ id: `${event.id}:${personId}`, ownerRoleId: roleId, personId, occurredAt: event.scheduledAt, eventId: event.id, title, story, references })
  }
  return {
    roleId,
    people: cast.map(person => {
      let avatarSrc: string | undefined
      try {
        avatarSrc = getRoleVisuals(person.id, resolvedUniverseId).avatarDataUrl ?? undefined
      } catch {
        // 仅作为配角存在（无完整 protected.md/mutable.default.md）的角色直接读取其 Role Pack 头像文件
        avatarSrc = getRoleVisualDataUrl(person.id, 'visual/avatar-v1.png', resolvedUniverseId) ?? undefined
      }
      return {
        id: person.id,
        name: person.name,
        introduction: person.description || person.summary,
        ...(avatarSrc ? { avatarSrc } : {}),
      }
    }),
    relations,
    experiences,
  }
}
