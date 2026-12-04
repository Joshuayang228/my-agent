import { randomUUID } from 'node:crypto'
import { buildTool } from '../builder'
import { POST_MOMENT_DEFINITION, publishCompanionMoment, textArg } from '../../companion/application/publish-moment'
import { changeWardrobe, createAsset, getAsset, listAssets, updateAsset } from '../../companion/life/assets'
import { listReceivedGifts, recordGiftFromChat } from '../../companion/life/gifting'
import { listInnerThoughts } from '../../companion/life/inner-thoughts'
import { listKeepsakes } from '../../companion/growth/relationship-keepsake'
import { getContactsForRole } from '../../companion/cast/contacts'
import { getTodayTimelineForRole } from '../../companion/life/timeline'
import { addProtagonistMomentCommentForRole, listMomentUserInteractionsForRole } from '../../companion/life/moments'
import { listMoments } from '../../companion/core/persistence/life-repository'
import { COMPANION_WORLD_READ_VIEWS, type CompanionWorldReadView } from '../../companion/core/projections/surface-registry'
import { parseCastInteractions } from '../../../../src/shared/moment-user-interactions'
import { getSession } from '../../storage/session-store'
import { loadAuxLLMConfig } from '../../llm/aux-config'
import { chatComplete } from '../../llm/index'
import { compileCultureReviewRequest, compileMaterialObservationRequest } from '../../prompts/registered-request'
import { hasLLMAuthentication } from '../../../../src/shared/llm-connection-test'
import { loadRolePack, resolveRoleUniverseId } from '../../companion/identity/loader'
import { recordMaterialObservationAttempt } from '../../companion/life/material-observation-store'
import { executeCompanionCommand } from '../../companion/core/commands/gateway'

const ASSET_KINDS = ['home', 'furniture', 'footprint', 'culture', 'bookshelf', 'wardrobe'] as const
type CompanionAssetKind = (typeof ASSET_KINDS)[number]

/**
 * 背景：Chat 写入和评论需要真实目标 ID，最近动态摘要无法支持完整查找流程。
 * 设计意图：查询复用同人物存储，只返回有界摘要及稳定 ID，让后续工具使用真实引用。
 * 关键约束：不接受外部 roleId，不播种默认资产，不返回文件路径；失败交由工具中间件报告。
 */
export const companionReadWorldTool = buildTool({
  name: 'companion_read_world',
  description: '读取当前会话人物的世界记录（朋友圈含点赞评论、生活资产、日记、送出与收到的礼物、通讯录、今日轨迹），返回真实 ID 和摘要。聊到日记/礼物/动态评论或操作已有记录前先查询，绝不凭空猜测。',
  parameters: {
    type: 'object',
    properties: {
      view: {
        type: 'string',
        enum: [...COMPANION_WORLD_READ_VIEWS],
        description: '要读取的人物世界切面：moments（朋友圈含评论）、assets（衣柜/文化角/家居/足迹）、journal（日记与深夜反思）、gifts（送出的信物与收到的礼物）、contacts（通讯录与伙伴关系）、timeline（今日轨迹）。',
      },
      kind: { type: 'string', enum: [...ASSET_KINDS], description: '当 view=assets 时可按资产类型筛选。' },
      offset: { type: 'integer', description: '分页起点，默认 0。' },
    },
    required: ['view'],
  },
  metadata: { isReadOnly: true, isConcurrencySafe: true },
  execute: async (args, context) => {
    const roleId = context?.roleId?.trim()
    if (!roleId) return '当前会话没有绑定人物，暂时不能读取人物世界。'
    const offset = args.offset === undefined ? 0 : args.offset
    if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > 10000) return '分页起点必须是 0–10000 的整数。'
    const view = args.view as CompanionWorldReadView
    const handlers: Record<CompanionWorldReadView, () => Promise<string>> = {
      moments: async () => {
        const [rows, interactions] = await Promise.all([
          listMoments(roleId, { offset, limit: 21 }),
          listMomentUserInteractionsForRole(roleId),
        ])
        const items = rows.slice(0, 20).map((row) => {
          const momentInteractions = interactions.filter((item) => item.momentId === row.id)
          const likes = momentInteractions.filter((item) => item.kind === 'like')
          const userAndProtagonistComments = momentInteractions
            .filter((item) => item.kind === 'comment')
            .map((item) => ({
              id: item.id,
              actorName: item.actorName || (item.actorType === 'user' ? '我' : roleId),
              actorType: item.actorType,
              replyToActorName: item.replyToActorName ?? null,
              text: String(item.text ?? '').slice(0, 280),
              createdAt: item.createdAt,
            }))
          const parsedCast = parseCastInteractions(row.meta || {})
          const castComments = parsedCast
            .filter((item) => item.kind === 'comment')
            .map((item, idx) => ({
              id: `cast:${row.id}:${idx}`,
              actorName: item.castName,
              actorType: 'cast' as const,
              replyToActorName: null,
              text: String(item.text || '').slice(0, 280),
              createdAt: row.publishedAt,
            }))
          const coframedCast = parsedCast
            .filter((item) => item.kind === 'coframe')
            .map((item) => item.castName)
          return {
            id: row.id,
            text: row.text.slice(0, 2000),
            publishedAt: row.publishedAt,
            likeCount: likes.length,
            likedByUser: likes.some((item) => item.actorType === 'user'),
            ...(coframedCast.length > 0 ? { coframedCast } : {}),
            comments: [...castComments, ...userAndProtagonistComments].slice(-20),
          }
        })
        return JSON.stringify({ roleId, items, nextOffset: rows.length > 20 ? offset + 20 : null })
      },
      assets: async () => {
        if (args.kind !== undefined && !ASSET_KINDS.includes(args.kind as CompanionAssetKind)) return '资产类型无效。'
        const rows = await listAssets(roleId, { kind: args.kind as string | undefined })
        return JSON.stringify({
          roleId,
          items: rows.slice(offset, offset + 20).map((row) => ({
            id: row.id,
            kind: row.kind,
            name: row.name,
            description: typeof row.payload.description === 'string' ? row.payload.description.slice(0, 500) : '',
          })),
          nextOffset: rows.length > offset + 20 ? offset + 20 : null,
        })
      },
      journal: async () => {
        const thoughts = await listInnerThoughts(roleId, Math.min(100, offset + 21))
        const slice = thoughts.slice(offset, offset + 20)
        return JSON.stringify({
          roleId,
          items: slice.map((item) => ({
            id: item.id,
            title: item.title,
            content: item.content.slice(0, 1200),
            epiphany: item.epiphany ?? null,
            mood: item.mood ?? null,
            location: item.location ?? null,
            thoughtType: item.thoughtType,
            createdAt: item.createdAt,
          })),
          nextOffset: thoughts.length > offset + 20 ? offset + 20 : null,
        })
      },
      gifts: async () => {
        const [sent, received] = await Promise.all([
          listKeepsakes(roleId),
          listReceivedGifts(roleId, 50),
        ])
        return JSON.stringify({
          roleId,
          sent: sent.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description.slice(0, 400),
            lore: item.lore?.slice(0, 400) ?? null,
            giftMessage: item.giftMessage?.slice(0, 400) ?? null,
            giftReason: item.giftReason?.slice(0, 200) ?? null,
            acquiredAt: item.acquiredAt,
          })),
          received: received.map((item) => ({
            id: item.id,
            giftName: item.giftName,
            giverName: item.giverName || '你',
            category: item.category,
            note: item.userNote?.slice(0, 300) ?? null,
            reaction: item.companionReaction.slice(0, 400),
            createdAt: item.createdAt,
          })),
        })
      },
      contacts: async () => {
        const contacts = await getContactsForRole(roleId, resolveRoleUniverseId(roleId))
        return JSON.stringify({
          roleId,
          people: contacts.people.map((person) => ({
            id: person.id,
            name: person.name,
            introduction: person.introduction.slice(0, 300),
          })),
          relations: contacts.relations,
          recentExperiences: contacts.experiences.slice(0, 10),
        })
      },
      timeline: async () => {
        const timeline = await getTodayTimelineForRole(roleId)
        return JSON.stringify({
          roleId,
          date: timeline.date,
          theme: timeline.theme,
          currentSlotIndex: timeline.currentSlotIndex,
          slots: timeline.slots.map((slot) => ({
            timeStr: slot.timeStr,
            activity: slot.activity,
            mood: slot.mood,
            location: slot.location,
            status: slot.status,
          })),
        })
      },
    }
    const handler = handlers[view]
    if (!handler) return `请选择有效的视图：${COMPANION_WORLD_READ_VIEWS.join(' / ')}。`
    return handler()
  },
})

function parseMaterialObservation(raw: string): { observation: string; inference?: string; uncertainties: string[] } | null {
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) return null
  try {
    const value = JSON.parse(match[0]) as Record<string, unknown>
    const observation = typeof value.observation === 'string' ? value.observation.trim().slice(0, 4000) : ''
    const inference = typeof value.inference === 'string' ? value.inference.trim().slice(0, 4000) : ''
    const uncertainties = Array.isArray(value.uncertainties)
      ? value.uncertainties.filter((item): item is string => typeof item === 'string').map(item => item.trim().slice(0, 300)).filter(Boolean).slice(0, 8)
      : []
    return observation ? { observation, ...(inference ? { inference } : {}), uncertainties } : null
  } catch {
    return null
  }
}

/**
 * 背景：图片可以提供阅读材料，但视觉模型的猜测不能绕过来源和人物世界写回边界。
 * 设计意图：只读取当前会话已有附件，返回候选观察；写回仍必须调用带 source / author 的阅读笔记工具。
 * 关键约束：不接受本地路径或外部 URL，不把图片二进制写入资产；模型失败和解析失败都不产生阅读事实。
 */
export const companionObserveMaterialTool = buildTool({
  name: 'companion_observe_material',
  description: '观察当前会话已有图片中的阅读材料，返回分开的材料观察、人物推断和不确定性。只生成候选，不会自动写入人物世界；确认后再调用 companion_add_reading_note。',
  parameters: {
    type: 'object',
    properties: {
      messageId: { type: 'string', description: '当前会话中包含图片的消息 ID。' },
      imageIndex: { type: 'integer', description: '消息图片下标，默认 0。' },
      source: { type: 'string', description: '材料来源范围，例如“用户提供的书页照片，第 12 页”。最多 300 字。' },
    },
    required: ['messageId', 'source'],
  },
  metadata: { isReadOnly: true, isConcurrencySafe: false },
  execute: async (args, context) => {
    if (!context?.sessionId) return '当前会话不可用，暂时不能观察图片材料。'
    const messageId = textArg(args, 'messageId', 200)
    const source = textArg(args, 'source', 300)
    if (!messageId || !source) return '消息 ID 和材料来源范围不能为空。'
    const imageIndex = args.imageIndex === undefined ? 0 : args.imageIndex
    if (typeof imageIndex !== 'number' || !Number.isSafeInteger(imageIndex) || imageIndex < 0 || imageIndex > 8) return '图片下标必须是 0–8 的整数。'
    const session = await getSession(context.sessionId)
    const message = session?.messages.find(item => item.id === messageId)
    const image = message?.images?.[imageIndex]
    const attemptAt = Date.now()
    const recordFailure = async (reason: string) => { await recordMaterialObservationAttempt({ roleId: context.roleId?.trim() || 'unbound', sessionId: context.sessionId!, messageId, imageIndex, source, status: 'failed', reason, attemptedAt: attemptAt, completedAt: Date.now() }) }
    if (!image || typeof image.dataUrl !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image.dataUrl)) { await recordFailure('image-unavailable'); return '只能观察当前会话中可读取的图片附件。' }
    if (image.dataUrl.length > 20_000_000) { await recordFailure('image-too-large'); return '图片过大，暂时不能观察。' }
    await recordMaterialObservationAttempt({ roleId: context.roleId?.trim() || 'unbound', sessionId: context.sessionId, messageId, imageIndex, source, status: 'started', reason: 'requested', attemptedAt: attemptAt, completedAt: null })
    try {
      const raw = await chatComplete({
        config: await loadAuxLLMConfig(),
        request: compileMaterialObservationRequest({ source, image }),
        temperature: 0.1,
        maxTokens: 1200,
        caller: 'material-observation',
        sessionId: context.sessionId,
        parentSpanId: context.parentSpanId,
        signal: context.signal,
      })
      const parsed = parseMaterialObservation(raw)
      if (!parsed) { await recordFailure('invalid-model-output'); return '图片观察未得到可核对结果，未生成阅读事实。' }
      await recordMaterialObservationAttempt({ roleId: context.roleId?.trim() || 'unbound', sessionId: context.sessionId, messageId, imageIndex, source, status: 'succeeded', reason: 'candidate-ready', attemptedAt: attemptAt, completedAt: Date.now() })
      return JSON.stringify({ source, ...parsed, writeback: '如需保存，必须由用户或人物明确调用 companion_add_reading_note，并同时提供 source、author 和 observation。' })
    } catch (error) {
      await recordFailure(error instanceof Error ? error.message.slice(0, 160) : 'model-failed')
      return `图片观察失败，未写入阅读事实：${error instanceof Error ? error.message.slice(0, 160) : '模型调用失败'}`
    }
  },
})

/**
 * 背景：Chat 需要把已确认的生活片段写入朋友圈，才能让人物的生活事件、互动和 Debug 共享同一事实源。
 * 设计意图：直接创建已发布事件并复用 Moment 投影器，放弃在工具内拼另一份朋友圈数据。
 * 关键约束：必须绑定当前人物；图片只能引用本会话已经生成的图片；关系参与者必须来自静态关系表；投影失败会删除整条事件。
 */
export const companionPostMomentTool = buildTool({
  name: 'companion_post_moment',
  ...POST_MOMENT_DEFINITION,
  metadata: { isReadOnly: false, isDestructive: false, isConcurrencySafe: false },
  inputExamples: [
    { text: '午后窗边风很舒服，把今天想好的下一段计划随手记了下来。', activity: '整理接下来的计划', location: '窗边书桌', relationshipPhase: 'bonding' },
  ],
  execute: publishCompanionMoment,
})

/**
 * 背景：家居、家具、足迹和文化资料需要从 Chat 进入人物世界，不能只靠页面表单才能存在。
 * 设计意图：把自然语言请求压成现有 createAsset 契约，由资产层统一做类型、角色和字段校验。
 * 关键约束：不接受 roleId 参数，始终写当前会话人物；payload 只作为结构化资料交给白名单校验。
 */
export const companionCreateAssetTool = buildTool({
  name: 'companion_create_asset',
  description: '为当前人物添加一项生活资产，例如家居、家具、足迹、文化资料、书架条目或衣物；资料会进入人物世界。',
  parameters: {
    type: 'object',
    properties: {
      kind: { type: 'string', description: '资产类型。', enum: [...ASSET_KINDS] },
      name: { type: 'string', description: '资产名称，1–40 字。' },
      payload: { type: 'object', description: '可选结构化资料，例如 residence、description、detail、recordType、status。' },
    },
    required: ['kind', 'name'],
  },
  metadata: { isReadOnly: false, isDestructive: false, isConcurrencySafe: false },
  inputExamples: [
    { kind: 'furniture', name: '窗边木质书架', payload: { description: '摆在窗边，用来放常翻的书和旅行纪念品。' } },
    { kind: 'home', name: '日常住所', payload: { recordType: 'residence', residence: '平时生活和休息的空间。' } },
  ],
  execute: async (args, context) => {
    const roleId = context?.roleId?.trim()
    if (!roleId) return '当前会话没有绑定人物，暂时不能添加生活资产。'
    const kind = typeof args.kind === 'string' ? args.kind.trim() : ''
    if (!ASSET_KINDS.includes(kind as CompanionAssetKind)) return `资产类型无效，可选：${ASSET_KINDS.join('、')}。`
    const name = textArg(args, 'name', 40)
    if (!name) return '资产名称不能为空，且不能超过 40 字。'
    const payload = args.payload === undefined ? undefined : args.payload
    if (payload !== undefined && (!payload || typeof payload !== 'object' || Array.isArray(payload))) return '资产资料必须是结构化对象。'
    try {
      return executeCompanionCommand({
        roleId,
        actionType: 'create-asset-tool',
        idempotencyKey: context?.sessionId && context.toolCallId
          ? JSON.stringify([context.sessionId, context.toolCallId])
          : undefined,
        signal: context?.signal,
        local: true,
        handler: async () => {
          const result = await createAsset({ roleId, kind, name, payload: payload as Record<string, unknown> | undefined })
          return result.ok ? `已添加${name}到人物世界（资产 ID：${result.asset.id}）。` : `生活资产未保存：${result.error}`
        },
      })
    } catch (error) {
      return `生活资产未保存：${error instanceof Error ? error.message : '资料校验失败'}`
    }
  },
})

/**
 * 背景：阅读感想可能来自用户记录，也可能来自人物对明确材料的自主整理；两者都必须留下来源范围。
 * 设计意图：复用资产层的角色归属、字段长度和持久化校验，将多条来源笔记存入同一书架资产，不复制另一套文化存储。
 * 关键约束：只接受当前人物的 bookshelf 资产；source 和 author 必须显式提供，不能仅凭书名或无来源聊天内容伪造已读事实。
 */
export const companionAddReadingNoteTool = buildTool({
  name: 'companion_add_reading_note',
  description: '为当前人物已存在的书架条目保存一条带来源范围的阅读笔记；可以由用户记录，也可以由人物根据明确材料自主记录。先用 companion_read_world 查询真实资产 ID。',
  parameters: {
    type: 'object',
    properties: {
      assetId: { type: 'string', description: '书架条目的真实资产 ID。' },
      note: { type: 'string', description: '阅读笔记，最多 4000 字；当 author=companion 且 autoGenerateNote=true 时可省略由已核对材料自动生成。' },
      autoGenerateNote: { type: 'boolean', description: '可选：仅当 author=companion 且已提供明确 observation 时，按人物口吻自动生成感想；失败不写库。' },
      source: { type: 'string', description: '笔记依据，例如“用户提供的摘录”或“人物读取的第 3 章材料”，最多 300 字。' },
      author: { type: 'string', enum: ['user', 'companion'], description: '记录者：user = 用户记录，companion = 人物根据明确材料记录。' },
      observation: { type: 'string', description: '材料中可以直接核对的内容，人物记录者必填，最多 4000 字。' },
      inference: { type: 'string', description: '人物基于材料观察形成的解释，可省略，最多 4000 字；不能替代 observation。' },
      page: { type: 'integer', description: '可选：页码，必须是 1–100000 的整数。' },
      chapter: { type: 'string', description: '可选：章节或段落范围，最多 120 字。' },
    },
    required: ['assetId', 'source', 'author'],
  },
  metadata: { isReadOnly: false, isDestructive: false, isConcurrencySafe: false },
  execute: async (args, context) => {
    const roleId = context?.roleId?.trim()
    if (!roleId) return '当前会话没有绑定人物，暂时不能保存阅读笔记。'
    const assetId = textArg(args, 'assetId', 200)
    const autoGenerateNote = args.autoGenerateNote === true
    let note = args.note === undefined ? '' : textArg(args, 'note', 4000)
    if (!assetId) return '资产 ID 不能为空。'
    if (!autoGenerateNote && !note) return '资产 ID 和阅读笔记不能为空。'
    const source = textArg(args, 'source', 300)
    const author = args.author === 'user' || args.author === 'companion' ? args.author : ''
    if (!source || !author) return '阅读笔记必须提供来源范围和记录者（user 或 companion）。'
    if (autoGenerateNote && author !== 'companion') return '只有人物记录者（author=companion）才支持基于材料观察自动生成感想。'
    const observation = textArg(args, 'observation', 4000)
    const inference = args.inference === undefined ? '' : textArg(args, 'inference', 4000)
    if (args.observation !== undefined && !observation) return '材料观察不能为空，且不能超过 4000 字。'
    if (args.inference !== undefined && !inference) return '材料推断不能为空，且不能超过 4000 字。'
    if (author === 'companion' && !observation) return '人物记录阅读笔记必须提供材料观察，不能只根据书名或无来源聊天推断。'
    const page = args.page === undefined ? undefined : args.page
    if (page !== undefined && (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 || page > 100000)) return '页码必须是 1–100000 的整数。'
    const chapter = args.chapter === undefined ? '' : textArg(args, 'chapter', 120)
    if (args.chapter !== undefined && !chapter) return '章节或段落范围不能为空，且不能超过 120 字。'
    const asset = await getAsset(assetId)
    if (!asset || asset.roleId !== roleId || asset.kind !== 'bookshelf') return '只能为当前人物已存在的书架条目保存笔记。'

    if (autoGenerateNote && !note) {
      const auxConfig = await loadAuxLLMConfig()
      if (!hasLLMAuthentication(auxConfig)) {
        return '阅读感想自动生成未执行：尚未配置可用的辅助模型，未写入阅读笔记。'
      }
      try {
        const pack = loadRolePack(roleId)
        const raw = await chatComplete({
          config: auxConfig,
          request: compileCultureReviewRequest({
            protagonistName: pack.name,
            protagonistBrief: (pack.voice || pack.summary || pack.description).slice(0, 600),
            targetName: asset.name,
            cultureType: 'reading',
            userQuote: observation.slice(0, 1200),
            userReason: [source, inference].filter(Boolean).join('；').slice(0, 600),
          }),
          temperature: 0.5,
          maxTokens: 600,
          caller: 'culture-review',
          sessionId: context?.sessionId,
          parentSpanId: context?.parentSpanId,
          signal: context?.signal,
        })
        const match = raw.match(/\{[\s\S]*\}/)
        const parsed = match ? JSON.parse(match[0]) as { reviewText?: unknown } : null
        const reviewText = typeof parsed?.reviewText === 'string' ? parsed.reviewText.trim().slice(0, 4000) : ''
        if (!reviewText) {
          return '阅读感想自动生成未返回有效文本，未写入阅读笔记。'
        }
        note = reviewText
      } catch (error) {
        return `阅读感想自动生成失败，未写入阅读笔记：${error instanceof Error ? error.message.slice(0, 160) : '模型调用失败'}`
      }
    }
    return executeCompanionCommand({
      roleId,
      actionType: 'add-reading-note',
      idempotencyKey: context?.sessionId && context.toolCallId
        ? JSON.stringify([context.sessionId, context.toolCallId])
        : undefined,
      signal: context?.signal,
      local: true,
      handler: async () => {
        // 两个会话可同时追加笔记。事务内重读并合并，避免写入事务外算出的旧列表覆盖另一条笔记。
        const current = await getAsset(assetId)
        if (!current || current.roleId !== roleId || current.kind !== 'bookshelf') return '只能为当前人物已存在的书架条目保存笔记。'
        const existingNotes = Array.isArray(current.payload.readingNotes) ? current.payload.readingNotes : []
        const normalizedNotes = existingNotes.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
        const duplicate = normalizedNotes.some(item => item.text === note && item.source === source && item.page === page && item.chapter === chapter)
        const now = Date.now()
        const readingNotes = duplicate ? normalizedNotes : [...normalizedNotes, {
          id: randomUUID(), text: note, source, author,
          ...(observation ? { grounding: { observation, ...(inference ? { inference } : {}) } } : {}),
          confirmation: { by: author, at: now },
          ...(page === undefined ? {} : { page }), ...(chapter ? { chapter } : {}), createdAt: now,
        }].slice(-50)
        const result = await updateAsset(assetId, { payload: { readingNotes } }, { expectedRoleId: roleId })
        return result.ok ? `已保存《${current.name}》的阅读笔记${duplicate ? '（已存在相同来源记录）' : ''}。${author === 'companion' ? '记录者：人物。' : '记录者：用户。'}来源：${source}${page === undefined ? '' : `，第 ${page} 页`}${chapter ? `，${chapter}` : ''}` : `阅读笔记未保存：${result.error}`
      },
    })
  },
})

/**
 * 背景：朋友圈评论原先只有 WorldHub 的 IPC 入口，Chat 无法完成“看到动态后回应”的人物旅程。
 * 设计意图：复用既有评论服务，让用户评论、主角回复、失败回退和持久化继续走同一条链，放弃在工具内复制评论表或回复 Prompt。
 * 关键约束：动态必须属于当前会话人物；评论先落库，人物回复失败不能撤销用户评论；工具不接受 roleId，避免跨人物写入。
 */
export const companionCommentMomentTool = buildTool({
  name: 'companion_comment_moment',
  description: '以当前伙伴自己的身份在朋友圈动态下发表评论或回复某条评论。只能评论当前人物的动态；如需回复具体评论，可先调用 companion_read_world(view="moments") 获取评论 ID。',
  parameters: {
    type: 'object',
    properties: {
      momentId: { type: 'string', description: '要评论的动态 ID。' },
      text: { type: 'string', description: '评论内容，最多 280 字。' },
      replyToCommentId: { type: 'string', description: '可选，要回复的评论 ID。' },
      replyToActorName: { type: 'string', description: '可选，被回复人的称呼（如“我”或同伴名）。' },
    },
    required: ['momentId', 'text'],
  },
  metadata: { isReadOnly: false, isDestructive: false, isConcurrencySafe: false },
  inputExamples: [
    { momentId: 'moment-id', text: '这段航线看起来很有意思，下一站准备去哪？' },
  ],
  execute: async (args, context) => {
    const roleId = context?.roleId?.trim()
    if (!roleId) return '当前会话没有绑定人物，暂时不能评论朋友圈。'
    const momentId = textArg(args, 'momentId', 200)
    const text = textArg(args, 'text', 280)
    const replyToCommentId = textArg(args, 'replyToCommentId', 200)
    const replyToActorName = textArg(args, 'replyToActorName', 80)
    if (!momentId || !text) return '动态 ID 和评论内容不能为空，评论不能超过 280 字。'
    const result = await executeCompanionCommand({
      roleId,
      actionType: 'comment-moment-tool',
      signal: context?.signal,
      handler: () => addProtagonistMomentCommentForRole(roleId, momentId, text, {
        parentInteractionId: replyToCommentId || null,
        replyToActorName: replyToActorName || null,
      }),
    })
    if (!result.ok) return `朋友圈评论未保存：${result.error}`
    return `已以当前伙伴身份评论朋友圈：「${text}」`
  },
})

/**
 * 背景：用户聊天中常自然提到换装或天气穿搭，此前衣柜只能通过后台生活时钟或界面手动换上。
 * 设计意图：暴露 `companion_change_wardrobe` 给当前会话角色，支持按 assetId 或衣物名查找当前角色衣柜并经统一命令网关换上。
 * 关键约束：严格校验 roleId 归属与资产类型（排除 wear-state），携带当前 outfitVersion 做乐观锁，禁止跨角色换装；由 Agent Host Manifest 双端权限纳管。
 */
export const companionChangeWardrobeTool = buildTool({
  name: 'companion_change_wardrobe',
  description: '为当前会话人物换上衣柜里已有的一件衣物或套装。可传 assetId 或衣物名称；如果不确定衣柜里有什么，先调用 companion_read_world(view="assets", kind="wardrobe")。',
  parameters: {
    type: 'object',
    properties: {
      assetId: { type: 'string', description: '可选：衣柜条目的真实资产 ID。' },
      name: { type: 'string', description: '可选：衣物或套装名称（与 assetId 至少提供一项）。' },
      reason: { type: 'string', description: '可选：简短换装原因，例如“外面起风换件外套”，最多 120 字。' },
    },
  },
  metadata: { isReadOnly: false, isConcurrencySafe: false },
  inputExamples: [
    { name: '深色针织外套', reason: '傍晚起风换件外套' },
  ],
  execute: async (args, context) => {
    const roleId = context?.roleId?.trim()
    if (!roleId) return '当前会话没有绑定人物，暂时不能换装。'
    const assetId = textArg(args, 'assetId', 200)
    const name = textArg(args, 'name', 80)
    const reason = textArg(args, 'reason', 120)
    if (!assetId && !name) return '请提供衣物 ID（assetId）或衣物名称（name）。'

    const wardrobe = await listAssets(roleId, { kind: 'wardrobe' })
    const wearState = wardrobe.find((item) => item.payload.recordType === 'wear-state')
    const expectedVersion = typeof wearState?.payload.outfitVersion === 'number' && Number.isSafeInteger(wearState.payload.outfitVersion)
      ? wearState.payload.outfitVersion
      : 0
    const wearableItems = wardrobe.filter((item) => item.payload.recordType !== 'wear-state')
    let target = assetId ? wearableItems.find((item) => item.id === assetId) : undefined
    if (!target && name) {
      target = wearableItems.find((item) => item.name === name) ?? wearableItems.find((item) => item.name.includes(name))
    }
    if (!target) {
      return '在当前人物衣柜里没有找到这件衣物，请先查询衣柜确认名称或 ID。'
    }

    const idempotencyKey = context?.sessionId && context?.toolCallId
      ? `change-wardrobe:${roleId}:${context.sessionId}:${context.toolCallId}`
      : undefined
    const result = await executeCompanionCommand({
      roleId,
      actionType: 'change-wardrobe-tool',
      idempotencyKey,
      signal: context?.signal,
      handler: () => changeWardrobe({ roleId, assetId: target.id, expectedVersion }),
    })
    if (!result.ok) return `换装未完成：${result.error}`
    return `已换上「${target.name}」（ID: ${target.id}）${reason ? `，原因：${reason}` : ''}。`
  },
})


/**
 * 聊天收礼工具：用户在对话中送出礼物时，将礼物收进当前伙伴的礼物柜。
 *
 * 背景：人物世界「礼物」Tab 定位为只读礼物柜，不保留手动点按钮送礼；
 * 用户在聊天里自然表达“送你一块烤肉/这张海图/一条围巾”时，由伙伴通过本工具收进礼物柜。
 * 设计意图：复用 recordGiftFromChat 在本地工作单元内记录礼物、微调体征与关系事件并广播礼物柜更新；
 * 普通闲聊或随口提到食物时不调用。
 * 关键约束：严格绑定当前会话 roleId，通过 Agent Host DOMAIN_TOOL_POLICIES（companion.write）双端纳管。
 */
export const companionReceiveGiftTool = buildTool({
  name: 'companion_receive_gift',
  description: '当用户在聊天中明确赠送给伙伴一件礼物（食物、纪念品、实用小物或心意物件）时，将其收进伙伴的礼物柜并记录此次心意。普通闲聊或只是随口聊到食物时不调用。',
  parameters: {
    type: 'object',
    properties: {
      giftName: { type: 'string', description: '礼物名称，1~40 字（例如：手冲咖啡豆、旧书签、手织围巾）。' },
      category: { type: 'string', enum: ['food', 'collectible', 'practical', 'emotional'], description: '礼物分类，默认 emotional。' },
      userNote: { type: 'string', description: '可选：用户送礼时附带的话或心意（最多 120 字）。' },
      reaction: { type: 'string', description: '可选：伙伴收下礼物时的一句简短开心回响（最多 200 字）。' },
    },
    required: ['giftName'],
  },
  metadata: { isReadOnly: false, isConcurrencySafe: false },
  inputExamples: [
    { giftName: '手织围巾', category: 'practical', userNote: '天凉了戴着正好', reaction: '颜色真好看，我先收进礼物柜了。' },
  ],
  execute: async (args, context) => {
    const roleId = context?.roleId?.trim()
    if (!roleId) return '当前会话没有绑定人物，暂时无法收下礼物。'
    const giftName = textArg(args, 'giftName', 40)
    if (!giftName) return '请提供礼物名称（giftName，不超过 40 字）。'
    const rawCategory = textArg(args, 'category', 20)
    const category = rawCategory === 'food' || rawCategory === 'collectible' || rawCategory === 'practical' || rawCategory === 'emotional'
      ? rawCategory
      : undefined
    const userNote = textArg(args, 'userNote', 120) || undefined
    const reaction = textArg(args, 'reaction', 200) || undefined

    const idempotencyKey = context?.sessionId && context?.toolCallId
      ? `receive-gift:${roleId}:${context.sessionId}:${context.toolCallId}`
      : undefined
    const saved = await executeCompanionCommand({
      roleId,
      actionType: 'receive-gift-tool',
      idempotencyKey,
      signal: context?.signal,
      handler: () => recordGiftFromChat({ roleId, giftName, category, userNote, companionReaction: reaction }),
    })
    return `已将「${saved.giftName}」收进伙伴的礼物柜（ID: ${saved.id}）。`
  },
})
