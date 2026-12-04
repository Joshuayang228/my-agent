/**
 * Moments 卡司互动派生（M26-G1）
 *
 * 背景：朋友圈默认只见 active；圈子感需要「别人出现」但不另开真相。
 * 意图：对已 published 事件，用名册浅层 + 确定性种子派生评论/同框，写入 meta。
 * 约束：不 tick/不反思对方；只用 name（及模板句），绝不读他人 protected；
 *       互动是投影附属，不是独立事件行。
 */

import { resolveRoleUniverseId } from '../identity/loader'
import { buildRosterLines, type RosterLine } from '../cast/roster'
import type { CompanionEvent } from '../types'

export type MomentInteraction =
  | { kind: 'coframe'; castId: string; castName: string }
  | { kind: 'comment'; castId: string; castName: string; text: string }

const SOCIAL_LOC = /咖啡|街道|公园|户外|路上|合租|甲板|广场|集市/
const SOCIAL_ACT = /约|朋友|见面|午饭|出门|逛街|聚|伙伴|一起|分享|航行/

const COMMENT_BY_TYPE: Record<string, string[]> = {
  colleague: ['辛苦啦', '回头见', '下次一起吃饭？'],
  friend: ['哈哈', '下次叫上我', '看着不错嘛'],
  family: ['注意休息', '记得按时吃饭', '别太累了'],
  mentor: ['不错', '有长进', '慢慢来'],
  rival: ['还行吧', '下次再比过', '哼'],
  acquaintance: ['挺好的', '巧了', '回头见'],
}

const COMMENT_DEFAULT = ['不错', '挺有意思的', '看着挺好']

function hashSeed(eventId: string, scheduledAt: number): number {
  let h = scheduledAt >>> 0
  for (let i = 0; i < eventId.length; i++) {
    h = (Math.imul(h, 31) + eventId.charCodeAt(i)) >>> 0
  }
  return h
}

function socialAffinity(event: CompanionEvent): number {
  const p = event.payload
  const loc = String(p.location ?? '')
  const act = String(p.activity ?? '')
  const theme = String(p.theme ?? '')
  let score = 0
  if (event.type === 'moment') score += 1
  if (SOCIAL_LOC.test(loc)) score += 2
  if (SOCIAL_ACT.test(act) || SOCIAL_ACT.test(theme)) score += 2
  return score
}

function pickCommentText(relationType: string, seed: number): string {
  const pool = COMMENT_BY_TYPE[relationType] ?? COMMENT_DEFAULT
  return pool[seed % pool.length]
}

export interface DeriveCastInteractionsOpts {
  universeId?: string
  /** 单测注入，避免依赖宇宙文件 */
  roster?: RosterLine[]
}

function findMentionedCast(event: CompanionEvent, roster: RosterLine[]): RosterLine[] {
  const p = event.payload
  const haystack = [p.title, p.activity, p.story, p.location, p.theme]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
  const explicitIds = new Set(
    Array.isArray(p.participantIds)
      ? p.participantIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [],
  )
  return roster.filter(item => explicitIds.has(item.otherId) || (item.otherName.length > 0 && haystack.includes(item.otherName)))
}

/**
 * 从事件 + 名册派生 0～2 条互动（确定性）。
 *
 * 背景：此前对任意甲板/社交动态按 hash 随机抽配角当 coframe，会把主角独自吹风的动态错挂到配角「共同经历」。
 * 设计意图：coframe（同框）仅在事件正文/地点/参与者里真实提到该伙伴时派生；未提具体人名时只派生朋友圈评论（comment）。
 * 关键约束：不 tick/不反思对方；只用名册 name 与关系类型，绝不读取他人 protected。
 */
export function deriveCastInteractions(
  event: CompanionEvent,
  opts?: DeriveCastInteractionsOpts,
): MomentInteraction[] {
  if (event.status !== 'published') return []
  if (event.type !== 'moment') return []

  const roster = opts?.roster ?? buildRosterLines(event.roleId, opts?.universeId ?? resolveRoleUniverseId(event.roleId))
  if (!roster.length) return []

  const seed = hashSeed(event.id, event.scheduledAt)
  const mentioned = findMentionedCast(event, roster)
  const out: MomentInteraction[] = []

  // 1. 仅对事件中真实提及或显式参与的伙伴生成 coframe（同框共同经历）
  if (mentioned.length > 0) {
    const coframed = mentioned[0]
    out.push({ kind: 'coframe', castId: coframed.otherId, castName: coframed.otherName })
  }

  // 2. 社交亲和度足够时，可派生一条配角朋友圈评论（优先选未同框的伙伴）
  const affinity = socialAffinity(event)
  const allowComment =
    (affinity >= 2 && seed % 4 !== 0) ||
    (affinity < 2 && seed % 5 === 0)
  if (allowComment) {
    const candidates = out.length > 0
      ? roster.filter(item => item.otherId !== out[0].castId)
      : roster
    const pool = candidates.length > 0 ? candidates : roster
    const commenter = pool[seed % pool.length]
    out.push({
      kind: 'comment',
      castId: commenter.otherId,
      castName: commenter.otherName,
      text: pickCommentText(commenter.relationType, seed >> 3),
    })
  }

  return out.slice(0, 2)
}

export const __test = {
  hashSeed,
  socialAffinity,
  pickCommentText,
}
