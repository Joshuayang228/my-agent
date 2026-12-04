import { randomUUID } from 'node:crypto'
import { buildMomentCommentPrompt, type MomentCommentInput } from './moment-comment'
import { buildMaterialObservationPrompt } from './material-observation'
import { buildMomentReplyPrompt, type MomentReplyInput } from './moment-reply'
import { buildProactiveGreetingPrompt, type ProactiveGreetingInput } from './proactive-greeting'
import { buildChatResonancePrompt, type ChatResonanceInput } from './chat-resonance'
import { buildCultureReviewPrompt, type CultureReviewInput } from './culture-review'
import { buildSpontaneousImpulsePrompt, type SpontaneousImpulseInput } from './spontaneous-impulse'
import { buildInnerThoughtPrompt, type InnerThoughtPromptInput } from './inner-thought'
import { buildKeepsakeGiftPrompt, type KeepsakeGiftPromptInput } from './keepsake-gift'
import { buildCoDecisionReactionPrompt, type CoDecisionReactionPromptInput } from './co-decision-reaction'
import { buildVulnerabilityReactionPrompt, type VulnerabilityReactionPromptInput } from './vulnerability-reaction'
import { buildGiftReactionPrompt, type GiftReactionPromptInput } from './gift-reaction'
import { buildNightlyReflectionUserPrompt, type NightlyReflectionPromptInput } from './nightly-reflection'
import { buildImageGenerationPrompt, buildImageDirectorPrompt, type ImageDirectorPromptInput } from './image-generation'
import { buildReplanSlotsPrompt, type ReplanSlotsPromptInput } from './replan-slots'
import { buildHostCarePrompt, type HostCarePromptInput } from './host-care'
/**
 * 背景：手填资产 key 无法证明正文来自登记的生产定义。
 * 设计意图：只有固定行为配方可以签发请求；模型入口通过私有身份表读取冻结快照，
 * 而不是相信调用方提供的正文、key 或 TypeScript 类型断言。
 * 关键约束：禁止导出通用签发器；实验来源不能冒充生产，消息和来源必须一同冻结。
 */
import type { ChatMessage, PromptAssetKey, PromptAssetKeyList, PromptContextEvidence, RegisteredModelRequest, RegisteredSystemPrompt } from '../../../src/shared/types'
import type { ImageAttachment } from '../../../src/shared/types'
import type { RolePack } from '../companion/types'
import { buildTurnContextPrompt, characterDefinitionFromRolePack, compileMainChatPrompt, type MainChatPromptRequest } from './compiler'
import { getCharacterPromptAssetKeys, getSummonSceneAssetKeys } from './dependencies'
import { PROMPT_KEYS, ROLE_BEHAVIOR_IDS, ROLE_BEHAVIOR_PROMPT_SUFFIX, rolePromptAssetKey } from './keys'
import { DEFAULT_SYSTEM_PROMPT, EXTRACTION_PROMPT, SESSION_TITLE_SYSTEM_PROMPT, MODEL_SMOKE_PROMPT, MODEL_THINKING_PROBE_PROMPT } from './texts'
import { CONNECTION_TEST_MESSAGES } from '../../../src/shared/llm-connection-test'
import { buildDeniedToolsPromptSuffix, buildSubAgentPrompt, buildTimeContextPrompt, OUTPUT_RECOVERY_PROMPT } from './agent-behaviors'
import { AGENT_ROLES } from './subagent-roles'
import { summonWorkerSystemAddon } from '../companion/cast/summon-delegation'
import { buildCompactPrompt, buildCompactHistoryPrompt, formatMinSetWhitelistForCompactPrompt, buildFileRestorePrompt, buildCompactSummaryPrompt } from './compact'
import { buildProfileExtractionInputPrompt } from './profile-extraction'
import { buildPolishPrompt, buildCatchupLlmPrompt, buildLlmPrompt, buildReflectionPrompt } from './companion-behaviors'
import { buildPlaygroundMessages } from './playground'
import { buildEvalJudgePrompt } from './eval-judge'
import { composeFeaturePrompt } from './composition'

type SimpleMessage = { role: ChatMessage['role']; content: string }
type RequestSnapshot = { messages: ChatMessage[]; promptAssetKeys: PromptAssetKeyList; scope: RegisteredModelRequest['scope']; callers: readonly string[]; contextEvidence?: readonly PromptContextEvidence[] }
const systemProofs = new WeakMap<RegisteredSystemPrompt, { text: string; turnContext?: string; promptAssetKeys: PromptAssetKeyList; scope: RegisteredSystemPrompt['scope']; contextEvidence?: readonly PromptContextEvidence[] }>()
const requestProofs = new WeakMap<RegisteredModelRequest, RequestSnapshot>()
const contextProofs = new WeakMap<ChatMessage, string>()

function freezeDeep<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

/** 背景：Loop 会复用 System；意图：正文、本轮动态参考上下文和来源一起冻结；约束：签发器私有，不能给任意外部正文挂生产 key。 */
function signSystem(
  text: string,
  keys: PromptAssetKeyList,
  scope: RegisteredSystemPrompt['scope'] = 'production',
  contextEvidence?: readonly PromptContextEvidence[],
  turnContext?: string,
): RegisteredSystemPrompt {
  const snapshot = freezeDeep({
    text,
    ...(turnContext?.trim() ? { turnContext } : {}),
    promptAssetKeys: [keys[0], ...[...new Set(keys)].filter(key => key !== keys[0])] as PromptAssetKeyList,
    scope,
    ...(contextEvidence?.length ? { contextEvidence: [...contextEvidence] } : {}),
  })
  const proof = snapshot as RegisteredSystemPrompt
  systemProofs.set(proof, snapshot)
  return proof
}

/** 背景：输入历史会继续变化；意图：签发时复制消息并冻结，避免校验后替换正文；约束：只由本文件固定配方调用，实验调用行为不能放宽。 */
function signRequest(messages: Array<SimpleMessage | ChatMessage>, keys: PromptAssetKeyList, callers: readonly string[], scope: RegisteredModelRequest['scope'] = 'production', contextEvidence?: readonly PromptContextEvidence[]): RegisteredModelRequest {
  const normalized = messages.map((m, i) => ({ id: `compiled-${i}`, timestamp: Date.now(), ...m }))
  const snapshot = freezeDeep({ messages: structuredClone(normalized), promptAssetKeys: [keys[0], ...[...new Set(keys)].filter(key => key !== keys[0])] as PromptAssetKeyList, scope, callers: [...callers], ...(contextEvidence?.length ? { contextEvidence: [...contextEvidence] } : {}) })
  const proof = Object.freeze({ messages: snapshot.messages, promptAssetKeys: snapshot.promptAssetKeys, scope, ...(snapshot.contextEvidence ? { contextEvidence: snapshot.contextEvidence } : {}) }) as unknown as RegisteredModelRequest
  requestProofs.set(proof, snapshot)
  return proof
}

/** 背景：类型断言可以伪造形状；意图：校验私有身份并返回副本给 Provider；约束：验证必须先于 Trace / 网络，复制或序列化对象不具备身份。 */
export function readRegisteredModelRequest(request: RegisteredModelRequest, caller?: string): Omit<RequestSnapshot, 'callers'> {
  const snapshot = requestProofs.get(request)
  if (!snapshot) throw new Error('模型请求必须由已注册的编译入口生成')
  if (caller !== undefined && !snapshot.callers.includes(caller)) throw new Error('模型请求来源与调用行为不一致')
  return structuredClone({ messages: snapshot.messages, promptAssetKeys: snapshot.promptAssetKeys, scope: snapshot.scope, ...(snapshot.contextEvidence ? { contextEvidence: snapshot.contextEvidence } : {}) })
}

export function readRegisteredSystemText(prompt: RegisteredSystemPrompt): string {
  const snapshot = systemProofs.get(prompt)
  if (!snapshot) throw new Error('System Prompt 必须由已注册的编译入口生成')
  return snapshot.text
}

export function compileDefaultSystem(): RegisteredSystemPrompt {
  return signSystem(DEFAULT_SYSTEM_PROMPT, [PROMPT_KEYS.loopDefault])
}

type MainRuntimeInput = Omit<MainChatPromptRequest, 'character' | 'output' | 'behavior'> & {
  behavior: Omit<MainChatPromptRequest['behavior'], 'key' | 'purpose' | 'policy' | 'characterSupplement'>
  /** 本轮硬抑制内心独白（冷却期或干活/报错紧绷态），直接不注入 `~>` 格式说明 */
  suppressAside?: boolean
}

/** 背景：主对话来源容易漏记人物和可选插槽；意图：固定行为定义、自动推导实际依赖；约束：输入只提供运行时插槽，不能覆盖输出协议或添加任意行为正文。 */
export function compileMainSystem(pack: RolePack, growth: string, input: MainRuntimeInput, sessionKind = 'main'): RegisteredSystemPrompt {
  const b = input.behavior
  const s = input.situation
  const keys: [PromptAssetKey, ...PromptAssetKey[]] = [PROMPT_KEYS.promptCompiler, ...getCharacterPromptAssetKeys(pack, growth)]
  if (sessionKind === 'summon') keys.push(...getSummonSceneAssetKeys(pack))
  if (sessionKind === 'workspace') keys.push(PROMPT_KEYS.workspaceContext)
  if (b.customInstructions?.trim()) keys.push(PROMPT_KEYS.settingsSystemPrompt)
  if (b.replyStance?.trim()) keys.push(PROMPT_KEYS.replyStance)
  if (b.toneControl?.trim()) keys.push(PROMPT_KEYS.toneControl)
  if (b.relationshipStage?.trim()) keys.push(PROMPT_KEYS.relationshipStage)
  if (b.milestone?.trim()) keys.push(PROMPT_KEYS.relationshipMilestones)
  if (b.expertise?.trim()) keys.push(PROMPT_KEYS.expertiseLevel)
  if (b.skillSummary?.trim() || b.activeSkillBody?.trim()) keys.push(PROMPT_KEYS.skillContext)
  if (s?.userProfile && Object.values(s.userProfile).some(v => v.trim())) keys.push(PROMPT_KEYS.userProfileContext)
  if (s?.memories?.trim()) keys.push(PROMPT_KEYS.memoryRecallContext)
  if ([s?.catchupSummary, s?.worldSlice, s?.recentMomentsSlice, s?.bookshelfSlice, s?.lifeAssetsSlice, s?.conversationImpulse, s?.rosterLines, s?.relationshipSummary, s?.emotionSummary, sessionKind === 'summon' ? s?.sessionInfo : ''].some(v => v?.trim())) keys.push(PROMPT_KEYS.companionContext)
  if (['key', 'purpose', 'policy', 'characterSupplement'].some(key => key in b)) throw new Error('主对话编译入口只接受已定义的运行时插槽')
  const character = characterDefinitionFromRolePack(pack, growth)
  // 背景：DeepSeek / OpenAI 兼容接口按 system → tools → messages 计算 KV-Cache 前缀；
  // 过去 suppressAside 在 [PROTECTED] 删改 asideStyle、worldSlice/memories/stance/tone 留在 system，
  // 且 composeFeaturePrompt 把整份 situation 再次 JSON 序列化，导致跨轮缓存停在 ~17%。
  // 设计意图：System Prompt 只保留跨轮稳定内容（asideStyle 永久留在 [PROTECTED]）；
  // 逐轮易变字段与旁白冷却统一编译为 turnContext，由 compileAgentRequest 附着到当轮最新 user 消息。
  // 关键约束：composeFeaturePrompt 仍满足四层契约，但 runtimeData 只放稳定元数据，禁止把易变情境重新塞回 system。
  const { replyStance, toneControl, ...stableBehavior } = b
  const { worldSlice, conversationImpulse, memories, ...stableSituation } = s ?? {}
  const turnContext = buildTurnContextPrompt({
    worldSlice,
    conversationImpulse,
    memories,
    replyStance,
    toneControl,
    suppressAside: input.suppressAside,
  })
  const compiled = compileMainChatPrompt({
    platform: input.platform,
    situation: s ? stableSituation : undefined,
    currentDate: input.currentDate,
    behavior: { ...stableBehavior, key: 'main-chat', purpose: '在当前人物与会话情境中回应用户并完成请求。' },
    character,
  })
  const layered = composeFeaturePrompt('mainChat', {
    platformRules: '遵守平台权限、事实边界、用户自主和工具安全规则；人物适配不能覆盖这些约束。',
    featureRules: compiled.text,
    characterAdapter: `当前人物：${pack.name}\n人物表达与行为适配来自 Role Pack。`,
    runtimeData: { sessionKind, currentDate: input.currentDate },
    outputRules: '沿用主对话编译器的自然语言、工具调用和协议输出规则。',
  })
  return signSystem(layered, keys, 'production', input.situation?.contextEvidence, turnContext || undefined)
}

export function compileSubagentSystem(role: string, sessionKind?: string): RegisteredSystemPrompt {
  const addon = summonWorkerSystemAddon(sessionKind)
  return signSystem(buildSubAgentPrompt(AGENT_ROLES[role]?.systemPromptAddon ?? role, addon ? `\n\n${addon}` : ''), [PROMPT_KEYS.subagentSystem])
}

/** Eval 的自定义正文是显式实验数据；调用者不能给它指定生产资产 key。 */
export function compileEvalSystem(text: string): RegisteredSystemPrompt {
  return signSystem(text, [PROMPT_KEYS.evalInput], 'eval')
}

const PERSISTED_CONTEXT_MESSAGE_PREFIXES = ['context-summary', 'auto-compact-summary', 'context-file-restore'] as const

/** 提取受控压缩上下文消息 ID 前缀；兼容历史无后缀 ID 与新版带 UUID 后缀的全局唯一 ID。 */
export function extractPersistedContextPrefix(id: string): string | null {
  for (const prefix of PERSISTED_CONTEXT_MESSAGE_PREFIXES) {
    if (id === prefix || id.startsWith(`${prefix}-`)) return prefix
  }
  return null
}

/**
 * 背景：手动 /compact 将压缩摘要（role: 'system'）落盘 SQLite 后，下一轮从库反序列化出的对象不在内存 WeakMap 中，
 *       直接进入 compileAgentRequest 会被当成未登记系统指令拒发，导致会话永久不可用。
 * 设计意图：仅在主进程从自有 SQLite 读回受控压缩摘要 ID 时重新绑定 contextProofs；外部伪造或改写正文仍由 compileAgentRequest 拦截。
 */
export function rehydratePersistedContextMessage(message: ChatMessage): ChatMessage {
  if (message.role !== 'system' || !extractPersistedContextPrefix(message.id)) return message
  const hydrated: ChatMessage = { ...message }
  contextProofs.set(hydrated, hydrated.content)
  return hydrated
}

/** 背景：压缩追加系统消息；意图：上下文管理器签发真实包装并保持消息身份，且生成全局唯一 ID 避免跨会话或二次压缩触发 SQLite messages.id 主键冲突；约束：复制对象或修改正文会失去证明，压缩元数据允许后续补齐。 */
export function compileContextMessage(kind: 'summary' | 'auto-summary' | 'files', data: string): ChatMessage {
  const prefix = kind === 'summary' ? 'context-summary' : kind === 'auto-summary' ? 'auto-compact-summary' : 'context-file-restore'
  const id = `${prefix}-${randomUUID()}`
  const content = kind === 'summary' ? data : kind === 'auto-summary' ? buildCompactSummaryPrompt(data) : buildFileRestorePrompt(data)
  const message: ChatMessage = { id, role: 'system', content, timestamp: Date.now() }
  contextProofs.set(message, content)
  return message
}

/** 背景：Loop 每轮会追加时间、拒绝与恢复包装；意图：由固定配方生成包装和来源，不信任历史中替换的主正文；约束：额外系统消息必须来自上下文管理器，同 ID 不能充当证明。 */
export function compileAgentRequest(input: {
  systemPrompt: RegisteredSystemPrompt
  messages: ChatMessage[]
  deniedTools: Parameters<typeof buildDeniedToolsPromptSuffix>[0]
  deniedCommands: NonNullable<Parameters<typeof buildDeniedToolsPromptSuffix>[1]>
  time?: string
}): RegisteredModelRequest {
  const base = systemProofs.get(input.systemPrompt)
  if (!base) throw new Error('System Prompt 必须由已注册的编译入口生成')
  const messages = structuredClone(input.messages)
  const keys: [PromptAssetKey, ...PromptAssetKey[]] = [base.promptAssetKeys[0], ...base.promptAssetKeys.slice(1)]
  keys.push(PROMPT_KEYS.toolResultSafety)
  if (messages[0]?.id !== 'system' || messages[0]?.role !== 'system') throw new Error('Agent 请求缺少主 System Prompt')
  messages[0].content = base.text + buildDeniedToolsPromptSuffix(input.deniedTools, input.deniedCommands)
  if (input.deniedTools.length || input.deniedCommands.length) keys.push(PROMPT_KEYS.permissionDenial)
  for (let index = 1; index < messages.length; index++) {
    const message = messages[index]
    if (message.role === 'system' && contextProofs.get(input.messages[index]) !== message.content) throw new Error('Agent 历史中含有未登记的系统指令入口')
    if (message.id.startsWith('user-recovery-')) {
      message.content = OUTPUT_RECOVERY_PROMPT
      keys.push(PROMPT_KEYS.loopOutputRecovery)
    }
    if (message.role === 'system') keys.push(PROMPT_KEYS.compactRestoreContext)
  }
  // 定位本轮最新一条 user 消息（优先非恢复消息，回退到末条 user 消息），
  // 将本轮易变情境与冻结时间附着在请求副本上，不污染 System Prompt 与持久化历史。
  let targetUserIndex = -1
  for (let index = messages.length - 1; index >= 1; index--) {
    if (messages[index].role === 'user' && !messages[index].id.startsWith('user-recovery-')) {
      targetUserIndex = index
      break
    }
  }
  if (targetUserIndex === -1 && messages.at(-1)?.role === 'user') {
    targetUserIndex = messages.length - 1
  }
  if (targetUserIndex >= 1) {
    const target = messages[targetUserIndex]
    let content = target.content
    if (input.time) {
      content = buildTimeContextPrompt(input.time, content)
      keys.push(PROMPT_KEYS.loopTimeContext)
    }
    if (base.turnContext) {
      content = `${base.turnContext}\n\n${content}`
    }
    target.content = content
  }
  return signRequest(messages, keys, [base.scope === 'eval' ? 'eval-agent' : 'main'], base.scope, base.contextEvidence)
}

type BehaviorInput<F extends (...args: never[]) => string> = Omit<Parameters<F>[0], 'character' | 'behaviorPrompt'>
/** 背景：四类行为共用人物文件，语气可能回退到摘要；意图：在配方内投影实际依赖；约束：只有实际注入的行为增量与回退来源才能登记为使用。 */
function behaviorKeys(pack: RolePack, kind: keyof typeof ROLE_BEHAVIOR_IDS, growth?: string): PromptAssetKeyList {
  const keys: [PromptAssetKey, ...PromptAssetKey[]] = [({ momentPolish: PROMPT_KEYS.companionMomentPolish, catchup: PROMPT_KEYS.companionCatchup, dayScript: PROMPT_KEYS.companionDayScript, reflection: PROMPT_KEYS.companionReflection })[kind], PROMPT_KEYS.companionCompiler, ...getCharacterPromptAssetKeys(pack, growth)]
  if (kind !== 'reflection' && !pack.voice?.trim() && pack.summary?.trim()) keys.push(rolePromptAssetKey(pack.id, 'summary.txt'))
  if (pack.behaviorPrompts?.[ROLE_BEHAVIOR_IDS[kind]]) keys.push(rolePromptAssetKey(pack.id, ROLE_BEHAVIOR_PROMPT_SUFFIX[kind]))
  return keys
}
export function compileMomentRequest(pack: RolePack, input: BehaviorInput<typeof buildPolishPrompt>): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildPolishPrompt({ ...input, character: characterDefinitionFromRolePack(pack), behaviorPrompt: pack.behaviorPrompts?.[ROLE_BEHAVIOR_IDS.momentPolish] }) }], behaviorKeys(pack, 'momentPolish'), ['moment-polish'])
}
export function compileCatchupRequest(pack: RolePack, input: BehaviorInput<typeof buildCatchupLlmPrompt>): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildCatchupLlmPrompt({ ...input, character: characterDefinitionFromRolePack(pack), behaviorPrompt: pack.behaviorPrompts?.[ROLE_BEHAVIOR_IDS.catchup] }) }], behaviorKeys(pack, 'catchup'), ['catchup-summary'])
}
export function compileDayRequest(pack: RolePack, input: BehaviorInput<typeof buildLlmPrompt>): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildLlmPrompt({ ...input, character: characterDefinitionFromRolePack(pack), behaviorPrompt: pack.behaviorPrompts?.[ROLE_BEHAVIOR_IDS.dayScript] }) }], behaviorKeys(pack, 'dayScript'), ['day-script'])
}
export function compileReflectionRequest(pack: RolePack, input: BehaviorInput<typeof buildReflectionPrompt>): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildReflectionPrompt({ ...input, character: characterDefinitionFromRolePack(pack, input.currentMutable), behaviorPrompt: pack.behaviorPrompts?.[ROLE_BEHAVIOR_IDS.reflection] }) }], behaviorKeys(pack, 'reflection', input.currentMutable), ['persona-reflection'])
}
export function compileMaterialObservationRequest(input: { source: string; image: ImageAttachment }): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildMaterialObservationPrompt(input), images: [input.image] }], [PROMPT_KEYS.materialObservation], ['material-observation'])
}
export function compileCompactRequest(messages: ChatMessage[], comprehensive: boolean): RegisteredModelRequest {
  const history = buildCompactHistoryPrompt(messages)
  const system = composeFeaturePrompt('compact', {
    platformRules: '保留用户首条任务、关系约定和必要文件恢复边界；不把压缩摘要当成长期用户记忆。',
    featureRules: buildCompactPrompt(comprehensive ? 500 : 300, formatMinSetWhitelistForCompactPrompt()),
    characterAdapter: '人物事实只在相关上下文中保留，不得覆盖用户事实边界。',
    runtimeData: { history },
    outputRules: '输出压缩摘要，沿用当前压缩服务的结构和长度协议。',
  })
  return signRequest([{ role: 'system', content: system }, { role: 'user', content: history }], [comprehensive ? PROMPT_KEYS.l4Autocompact : PROMPT_KEYS.l3Collapse], ['summary'])
}
export function compileProfileRequest(messages: ChatMessage[], existingFacts: string): RegisteredModelRequest {
  return signRequest([{ role: 'system', content: EXTRACTION_PROMPT }, { role: 'user', content: buildProfileExtractionInputPrompt(messages, existingFacts) }], [PROMPT_KEYS.profileExtraction, PROMPT_KEYS.profileExtractionInput], ['profile'])
}
export function compileTitleRequest(user: string, assistant: string): RegisteredModelRequest {
  return signRequest([{ role: 'system', content: SESSION_TITLE_SYSTEM_PROMPT }, { role: 'user', content: user.slice(0, 200) }, { role: 'assistant', content: assistant.slice(0, 200) }], [PROMPT_KEYS.sessionTitle], ['title'])
}
export function compileConnectionRequest(): RegisteredModelRequest {
  return signRequest(CONNECTION_TEST_MESSAGES, [PROMPT_KEYS.connectionTest], ['connection-test'])
}
export function compileModelProbeRequest(kind: 'smoke' | 'thinking'): RegisteredModelRequest {
  if (kind !== 'smoke' && kind !== 'thinking') throw new Error('未知模型诊断配方')
  return signRequest([{ role: 'user', content: kind === 'smoke' ? MODEL_SMOKE_PROMPT : MODEL_THINKING_PROBE_PROMPT }], [PROMPT_KEYS.playgroundModelTest], kind === 'smoke' ? ['model-smoke'] : ['model-probe-default', 'model-probe-disabled'])
}
export function compilePlaygroundRequest(input: { systemPrompt?: string; userPrompt: string; history?: Array<{ role: 'user' | 'assistant'; content: string }> }): RegisteredModelRequest {
  return signRequest(buildPlaygroundMessages(input), [input.systemPrompt?.trim() ? PROMPT_KEYS.playgroundDraft : PROMPT_KEYS.playgroundDefault], ['playground'], 'playground')
}
export function compileJudgeRequest(input: Parameters<typeof buildEvalJudgePrompt>[0]): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildEvalJudgePrompt(input) }], [PROMPT_KEYS.evalJudge], ['eval-judge'], 'eval')
}


export interface RegisteredImageRequest {
  readonly prompt: string
  readonly promptAssetKeys: PromptAssetKeyList
}
const imageProofs = new WeakMap<RegisteredImageRequest, { prompt: string; promptAssetKeys: PromptAssetKeyList }>()

/** 背景：图片独立协议不经过聊天签发；意图：固定配方把包装与来源一起签发，禁止对任意文本手填 key。
 * 约束：图片模型只调用一次；运行时描述不写入内置目录，复制对象或强制断言不具备证明。
 */
export function compileImageGenerationRequest(description: string, visualAnchor?: string): RegisteredImageRequest {
  if (typeof description !== 'string' || !description.trim() || description.length > 16_000) throw new Error('请提供不超过 16000 字的图片描述。')
  const request = Object.freeze({ prompt: buildImageGenerationPrompt(description, visualAnchor), promptAssetKeys: Object.freeze([PROMPT_KEYS.imageGeneration]) as unknown as PromptAssetKeyList })
  imageProofs.set(request, request)
  return request
}
export function readRegisteredImageRequest(request: RegisteredImageRequest): { prompt: string; promptAssetKeys: PromptAssetKeyList } {
  const proof = imageProofs.get(request)
  if (!proof) throw new Error('生图请求必须由已登记的图片配方生成。')
  return structuredClone(proof)
}


export function compileMomentCommentRequest(input: MomentCommentInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildMomentCommentPrompt(input) }], [PROMPT_KEYS.momentComment], ['moment-comment'])
}
export function compileMomentReplyRequest(input: MomentReplyInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildMomentReplyPrompt(input) }], [PROMPT_KEYS.momentReply], ['moment-reply'])
}
export function compileProactiveGreetingRequest(input: ProactiveGreetingInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildProactiveGreetingPrompt(input) }], [PROMPT_KEYS.proactiveGreeting], ['proactive-greeting'])
}

export function compileChatResonanceRequest(input: ChatResonanceInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildChatResonancePrompt(input) }], [PROMPT_KEYS.companionChatResonance], ['chat-resonance'])
}

export function compileCultureReviewRequest(input: CultureReviewInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildCultureReviewPrompt(input) }], [PROMPT_KEYS.companionCultureReview], ['culture-review'])
}

export function compileSpontaneousImpulseRequest(input: SpontaneousImpulseInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildSpontaneousImpulsePrompt(input) }], [PROMPT_KEYS.companionSpontaneousImpulse], ['spontaneous-impulse'])
}

export function compileInnerThoughtRequest(input: InnerThoughtPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildInnerThoughtPrompt(input) }], [PROMPT_KEYS.companionInnerThought], ['inner-thought'])
}

export function compileKeepsakeGiftRequest(input: KeepsakeGiftPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildKeepsakeGiftPrompt(input) }], [PROMPT_KEYS.companionKeepsakeGift], ['keepsake-gift'])
}

export function compileCoDecisionReactionRequest(input: CoDecisionReactionPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildCoDecisionReactionPrompt(input) }], [PROMPT_KEYS.companionCoDecisionReaction], ['co-decision-reaction'])
}

export function compileVulnerabilityReactionRequest(input: VulnerabilityReactionPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildVulnerabilityReactionPrompt(input) }], [PROMPT_KEYS.companionVulnerabilityReaction], ['vulnerability-reaction'])
}

export function compileNightlyReflectionRequest(input: NightlyReflectionPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildNightlyReflectionUserPrompt(input) }], [PROMPT_KEYS.companionNightlyReflection], ['nightly-reflection'])
}

export function compileGiftReactionRequest(input: GiftReactionPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildGiftReactionPrompt(input) }], [PROMPT_KEYS.companionGiftReaction], ['gift-reaction'])
}

export function compileReplanSlotsRequest(input: ReplanSlotsPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildReplanSlotsPrompt(input) }], [PROMPT_KEYS.companionReplanSlots], ['replan-slots'])
}

export function compileHostCareRequest(input: HostCarePromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildHostCarePrompt(input) }], [PROMPT_KEYS.companionHostCare], ['host-care'])
}

export function compileImageDirectorRequest(input: ImageDirectorPromptInput): RegisteredModelRequest {
  return signRequest([{ role: 'user', content: buildImageDirectorPrompt(input) }], [PROMPT_KEYS.companionImageDirector], ['image-director'])
}
