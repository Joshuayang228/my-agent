import { extractTemplatePlaceholders } from '../../../src/shared/prompt-template'
import { buildMomentCommentPrompt } from './moment-comment'
import { buildMomentReplyPrompt } from './moment-reply'
import { buildChatResonancePrompt } from './chat-resonance'
import { buildCultureReviewPrompt } from './culture-review'
import { buildSpontaneousImpulsePrompt } from './spontaneous-impulse'
import { buildInnerThoughtPrompt } from './inner-thought'
import { buildKeepsakeGiftPrompt } from './keepsake-gift'
import { buildCoDecisionReactionPrompt } from './co-decision-reaction'
import { buildVulnerabilityReactionPrompt } from './vulnerability-reaction'
import { buildGiftReactionPrompt } from './gift-reaction'
import { buildReplanSlotsPrompt } from './replan-slots'
import { buildHostCarePrompt } from './host-care'
import { buildNightlyReflectionUserPrompt } from './nightly-reflection'
import { buildProactiveGreetingPrompt } from './proactive-greeting'
import { formatRoleAppearanceForImagePrompt } from '../companion/identity/profile'
import { buildImageGenerationPrompt, buildImageDirectorPrompt } from './image-generation'
import { buildImageDraftPrompt, buildWorldAssetImageDraftPrompt } from '../../../src/shared/request-draft-prompts'
/**
 * Prompt 资产目录的唯一运行时来源。
 *
 * 背景：Debug 需要回答“本次系统实际使用了什么 Prompt”，而不是只展示一组手写目录项。
 * 设计意图：注册表直接引用生产常量、Role Pack 和真实组装器来源；用稳定 key、用途、角色、版本
 * 与动态插槽描述资产，未来可在同一资产对象下扩展独立语言版本。
 * 关键约束：当前生产 locale 固定为 zh-CN；动态资产不在此复制一份运行时正文，Playground 只能载入隔离副本。
 */

import type {
  ModelContextAssetType,
  ModelContextContentKind,
  ModelContextOwnership,
  PromptAsset,
  PromptAssetKey,
  PromptAssetMode,
  PromptBehaviorMetadata,
  PromptAssetTrace,
  PromptSlot,
  PromptDomain,
} from '../../../src/shared/types'
import {
  DEFAULT_PLAYGROUND_SYSTEM,
  DEFAULT_SYSTEM_PROMPT,
  EXTRACTION_PROMPT,
  MODEL_SMOKE_PROMPT,
  MODEL_THINKING_PROBE_PROMPT,
  SESSION_TITLE_SYSTEM_PROMPT,
} from './texts'
import { EVAL_JUDGE_TEMPLATE } from './eval-judge'
import { modelContextFingerprint } from './fingerprint'
import { BEHAVIOR_CONTRACTS } from './behavior-contracts'
import { COMPANION_BEHAVIOR_TEMPLATES } from './companion-behaviors'
import { buildWorkspaceContextPrompt, buildSummonContextPrompt } from './runtime-context'
import { buildProfileExtractionInputPrompt } from './profile-extraction'
import { buildSubAgentPrompt, buildDeniedToolsPromptSuffix, OUTPUT_RECOVERY_PROMPT, buildTimeContextPrompt } from './agent-behaviors'
import { TOOL_RESULT_INJECTION_WARNING } from '../agent/tool-result-safety'
import { buildCompactPrompt, formatMinSetWhitelistForCompactPrompt, buildFileRestorePrompt, buildCompactSummaryPrompt, buildCompactHistoryPrompt } from './compact'
import { MAIN_CHAT_TEMPLATE, MAIN_CHAT_TEMPLATE_SLOTS, COMPANION_COMPILER_TEMPLATE } from './compiler'
import { PROMPT_KEYS, rolePromptAssetKey, type RolePromptSuffix } from './keys'
import { CONNECTION_TEST_MESSAGES } from '../../../src/shared/llm-connection-test'
import { getRoleSourceAssetCatalog } from '../companion/identity/source-assets'
import { listAvailableRoleIds, tryReadRoleText } from '../companion/identity/loader'
import { PROMPT_FEATURE_CONTRACTS } from './feature-contracts'
import { buildMaterialObservationPrompt } from './material-observation'

const PROMPT_LOCALE = 'zh-CN'
const DEFAULT_PROMPT_VERSION = '1.0.0'

type PromptAssetInput = {
  id: PromptAssetKey
  name: string
  category: PromptAsset['category']
  domain: PromptDomain
  featureKey?: string
  adaptationStatus?: PromptAsset['adaptationStatus']
  desc: string
  sourcePath: string
  definitions?: string[]
  dependencies?: string[]
  purpose?: string
  role?: string
  roleIds?: string[]
  roleUses?: PromptAsset['roleUses']
  version?: string
  mode?: PromptAssetMode
  locale?: string
  slots?: PromptSlot[]
  semanticInputs?: PromptSlot[]
  behavior?: PromptBehaviorMetadata
  preview?: string
  content?: string
  template?: string
  assetType?: ModelContextAssetType
  ownership?: ModelContextOwnership
  contentKind?: ModelContextContentKind
  dynamic?: boolean
}

function clip(text: string, max = 420): string {
  const normalized = text.trim()
  return normalized.length > max ? `${normalized.slice(0, max - 1)}…` : normalized
}

/**
 * 将旧目录项归一化为结构化资产，保留现有 id/sourcePath 兼容字段。
 *
 * 背景：Prompt 目录最初只有展示字段，不能让每个调用点继续手写 key、版本和 locale。
 * 设计意图：在注册表入口一次性补齐结构化元数据，避免 Debug、测试和生产目录出现分叉。
 * 关键约束：默认只注册 zh-CN；动态资产可登记生产模板骨架，但最终插槽值只认真实调用记录。
 */
function normalizeAsset(input: PromptAssetInput): PromptAsset & { content?: string } {
  const mode: PromptAssetMode = input.mode ?? (input.dynamic ? 'dynamic' : 'static')
  const locale = input.locale ?? PROMPT_LOCALE
  const content = input.content
  const template = input.template
  // 多分支组装器可能有模板样本未覆盖的输入；保留已登记项，同时让新增真实占位符不能从目录消失。
  const slots = new Map((input.slots ?? []).map(slot => [slot.name, slot]))
  if (template !== undefined) {
    for (const name of extractTemplatePlaceholders(template)) {
      if (!slots.has(name)) slots.set(name, { name, source: `生产组装器：${input.sourcePath}`, lifecycle: '每次装配' })
    }
  }
  const fingerprintInput = content ?? template ?? JSON.stringify({
    key: input.id,
    source: input.sourcePath,
    version: input.version ?? DEFAULT_PROMPT_VERSION,
    preview: input.preview ?? '',
    slots: input.slots ?? [],
    behavior: input.behavior ?? null,
  })
  return {
    ...input,
    status: 'active',
    key: input.id,
    purpose: input.purpose ?? input.name,
    role: input.role ?? input.category,
    source: input.sourcePath,
    sourcePath: input.sourcePath,
    version: input.version ?? DEFAULT_PROMPT_VERSION,
    fingerprint: modelContextFingerprint(fingerprintInput),
    fingerprintKind: content !== undefined || template !== undefined ? 'content' : 'structure',
    assetType: input.assetType ?? 'prompt',
    ownership: input.ownership ?? 'builtin',
    contentKind: input.contentKind ?? (content !== undefined ? 'static' : template !== undefined ? 'template' : 'runtime'),
    mode,
    locale,
    locales: {
      [locale]: {
        ...(content !== undefined || template !== undefined ? { template: content ?? template } : {}),
      },
    },
    slots: [...slots.values()],
    ...(template !== undefined ? { semanticInputs: input.semanticInputs ?? input.slots ?? [] } : {}),
    ...(input.behavior ? { behavior: input.behavior } : {}),
    dynamic: mode === 'dynamic',
  }
}

function staticAsset(input: PromptAssetInput & { content: string }): PromptAsset & { content: string } {
  return normalizeAsset({ ...input, preview: clip(input.content) }) as PromptAsset & { content: string }
}

function dynamicAsset(input: PromptAssetInput): PromptAsset & { content?: string } {
  return normalizeAsset({ ...input, mode: 'dynamic', dynamic: true })
}

const CORE_PROMPT_ASSETS: readonly (PromptAsset & { content?: string })[] = [
  staticAsset({
    id: PROMPT_KEYS.compositionEngine,
    domain: 'platform', name: '提示词分层拼接规则', category: 'system', role: 'prompt-composition',
    purpose: '按平台约束、功能协议、人物适配和运行时资料的固定顺序组合请求',
    desc: '组合器只负责结构与边界，不复制功能正文或人物事实。',
    sourcePath: 'electron/main/prompts/composition.ts#composeFeaturePrompt',
    definitions: ['electron/main/prompts/composition.ts#composeFeaturePrompt'],
    content: '平台约束 → 功能协议 → 人物适配 → 运行时资料 → 输出协议。',
  }),
  ...Object.values(PROMPT_FEATURE_CONTRACTS).map((item) => dynamicAsset({
    id: item.key as PromptAssetKey,
    domain: item.domain,
    name: `功能合同 · ${item.name}`,
    category: 'system',
    role: 'feature-contract',
    featureKey: item.key,
    adaptationStatus: 'generic',
    purpose: item.purpose,
    desc: `通用功能协议：${item.output} 回退：${item.fallback}`,
    sourcePath: 'electron/main/prompts/feature-contracts.ts#PROMPT_FEATURE_CONTRACTS',
    definitions: ['electron/main/prompts/feature-contracts.ts#PROMPT_FEATURE_CONTRACTS'],
    template: `功能目的：${item.purpose}\n输出：${item.output}\n回退：${item.fallback}`,
    slots: [...item.staticInputs, ...item.runtimeInputs].map(name => ({ name, source: '功能合同输入', lifecycle: '功能调用时' })),
  })),
  dynamicAsset({
    id: PROMPT_KEYS.momentComment,
    domain: 'social', name: '朋友圈角色评论', category: 'companion', role: 'companion-background',
    featureKey: PROMPT_FEATURE_CONTRACTS.momentComment.key, adaptationStatus: 'adapted',
    purpose: '基于公开名册回应已发布动态', desc: '仅润色已有确定性选中的评论者，不代替用户发言；无配置或校验失败保留原短句。',
    sourcePath: 'electron/main/prompts/moment-comment.ts#buildMomentCommentPrompt',
    definitions: ['electron/main/prompts/moment-comment.ts#buildMomentCommentPrompt', 'electron/main/prompts/registered-request.ts#compileMomentCommentRequest'],
    template: buildMomentCommentPrompt({ posterName: '{{posterName}}', postText: '{{postText}}', commenterName: '{{commenterName}}', commenterBrief: '{{commenterBrief}}' }),
    slots: [{ name: 'posterName', source: '已发布动态所属角色', lifecycle: '动态发布时' }, { name: 'postText', source: '已发布动态正文', lifecycle: '动态发布时' }, { name: 'commenterName', source: '确定性评论者选择', lifecycle: '动态发布时' }, { name: 'commenterBrief', source: 'buildRosterLines 公开关系摘要', lifecycle: '动态发布时' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.imageGeneration,
    domain: 'visual', name: '图片生成描述包装', category: 'tool', role: 'image-generation',
    featureKey: PROMPT_FEATURE_CONTRACTS.imageGeneration.key, adaptationStatus: 'adapted',
    purpose: '约束独立图片协议中的明确描述与人物事实', desc: '图片描述是运行时资料，包装与来源由专用配方签发，不增加文本模型请求。',
    sourcePath: 'electron/main/prompts/image-generation.ts#buildImageGenerationPrompt',
    definitions: ['electron/main/prompts/image-generation.ts#buildImageGenerationPrompt', 'electron/main/prompts/registered-request.ts#compileImageGenerationRequest', 'electron/main/companion/identity/profile.ts#formatRoleAppearanceForImagePrompt'],
    template: buildImageGenerationPrompt('{{description}}', '{{visualAnchor}}'),
    slots: [{ name: 'description', source: 'image_generate.prompt', lifecycle: '每次显式生成' }, { name: 'visualAnchor', source: '当前人物 appearance 与绑定穿搭资产（可为空）', lifecycle: '每次显式生成' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionChatResonance,
    domain: 'life', name: '聊天对伙伴生活的影响提取', category: 'companion', role: 'companion-social',
    featureKey: PROMPT_FEATURE_CONTRACTS.chatResonance.key, adaptationStatus: 'adapted',
    purpose: '从用户与角色的近期对话中识别文化推荐、美食或生活心愿，反哺角色真实生活状态与次日剧本',
    desc: '从对话上下文提取用户推荐的书籍、影视、音乐、美食或行动心愿；无推荐或无意向时不凭空捏造。',
    sourcePath: 'electron/main/prompts/chat-resonance.ts#buildChatResonancePrompt',
    definitions: [
      'electron/main/prompts/chat-resonance.ts#buildChatResonancePrompt',
      'electron/main/prompts/registered-request.ts#compileChatResonanceRequest',
    ],
    template: buildChatResonancePrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      recentDialogue: '{{recentDialogue}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角 Role Pack', lifecycle: '每次会话结算' },
      { name: 'protagonistBrief', source: '当前主角公开简介', lifecycle: '每次会话结算' },
      { name: 'recentDialogue', source: '主会话近期对话记录', lifecycle: '每次会话结算' },
      { name: 'existingCultureTitles', source: '当前主角文化角/书架已有作品名列表', lifecycle: '每次会话结算' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionCultureReview,
    domain: 'life', name: '看书观影后的感想与反馈', category: 'companion', role: 'companion-social',
    featureKey: PROMPT_FEATURE_CONTRACTS.cultureReview.key, adaptationStatus: 'adapted',
    purpose: '角色体验完用户推荐的文化作品后，以第一人称口吻生成个人感想、下次对话话头与朋友圈文案',
    desc: '以角色第一人称生成作品感想、主动交流话头及是否发圈决定；保持鲜明角色人设特征。',
    sourcePath: 'electron/main/prompts/culture-review.ts#buildCultureReviewPrompt',
    definitions: [
      'electron/main/prompts/culture-review.ts#buildCultureReviewPrompt',
      'electron/main/prompts/registered-request.ts#compileCultureReviewRequest',
    ],
    template: buildCultureReviewPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      targetName: '{{targetName}}',
      cultureType: 'reading',
      userQuote: '{{userQuote}}',
      userReason: '{{userReason}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角 Role Pack', lifecycle: '作品体验完成时' },
      { name: 'protagonistBrief', source: '当前主角公开简介', lifecycle: '作品体验完成时' },
      { name: 'targetName', source: '体验作品名称', lifecycle: '作品体验完成时' },
      { name: 'cultureType', source: '文化分类', lifecycle: '作品体验完成时' },
      { name: 'userQuote', source: '用户推荐原文', lifecycle: '作品体验完成时' },
      { name: 'userReason', source: '用户推荐理由', lifecycle: '作品体验完成时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionSpontaneousImpulse,
    domain: 'life', name: '临时起意主动找用户聊', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.spontaneousImpulse.key, adaptationStatus: 'adapted',
    purpose: '当角色产生表达冲动或特定生活状态时，自主生成第一人称突发主动搭话消息',
    desc: '角色在生活活动、体征变化或即兴想法驱动下，像真人朋友一样在即时会话中主动找用户搭话。',
    sourcePath: 'electron/main/prompts/spontaneous-impulse.ts#buildSpontaneousImpulsePrompt',
    definitions: [
      'electron/main/prompts/spontaneous-impulse.ts#buildSpontaneousImpulsePrompt',
      'electron/main/prompts/registered-request.ts#compileSpontaneousImpulseRequest',
    ],
    template: buildSpontaneousImpulsePrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      currentActivity: '{{currentActivity}}',
      currentLocation: '{{currentLocation}}',
      vitalsSummary: '{{vitalsSummary}}',
      topicKind: 'casual',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '突发意图产生时' },
      { name: 'protagonistBrief', source: '当前主角公开简介与性格', lifecycle: '突发意图产生时' },
      { name: 'currentActivity', source: '当前进行中的生活活动', lifecycle: '突发意图产生时' },
      { name: 'currentLocation', source: '当前所在空间或地点', lifecycle: '突发意图产生时' },
      { name: 'vitalsSummary', source: '当前生命体征简况', lifecycle: '突发意图产生时' },
      { name: 'topicKind', source: '话题分类', lifecycle: '突发意图产生时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionInnerThought,
    domain: 'life', name: '私密内心独白与日记', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.innerThought.key, adaptationStatus: 'adapted',
    purpose: '角色在独处、夜航或经历关键生活事件后，以极其真实的私密视角记录个人航海日记或内心独白',
    desc: '角色在独处或夜间产生对伙伴、旅途、梦想与生活的真实感悟，作为不公开的私密记录沉淀在日记流中。',
    sourcePath: 'electron/main/prompts/inner-thought.ts#buildInnerThoughtPrompt',
    definitions: [
      'electron/main/prompts/inner-thought.ts#buildInnerThoughtPrompt',
      'electron/main/prompts/registered-request.ts#compileInnerThoughtRequest',
    ],
    template: buildInnerThoughtPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      currentActivity: '{{currentActivity}}',
      currentLocation: '{{currentLocation}}',
      weather: '{{weather}}',
      moodSummary: '{{moodSummary}}',
      triggerReason: '{{triggerReason}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '独白产生时' },
      { name: 'protagonistBrief', source: '当前主角公开简介与性格', lifecycle: '独白产生时' },
      { name: 'currentActivity', source: '当前进行中的活动或发呆动作', lifecycle: '独白产生时' },
      { name: 'currentLocation', source: '当前所处空间或场景', lifecycle: '独白产生时' },
      { name: 'weather', source: '当前天气或环境', lifecycle: '独白产生时' },
      { name: 'moodSummary', source: '当前心情简述', lifecycle: '独白产生时' },
      { name: 'triggerReason', source: '触发独白的契机或反思动机', lifecycle: '独白产生时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionKeepsakeGift,
    domain: 'character', name: '关系升级时赠送专属信物', category: 'companion', role: 'companion-character',
    featureKey: PROMPT_FEATURE_CONTRACTS.keepsakeGift.key, adaptationStatus: 'adapted',
    purpose: '角色在与用户羁绊升温或关键里程碑达成时，以专属第一人称口吻赠送专属信物并附带赠礼寄语',
    desc: '角色将极具个人象征意义的珍贵信物赠予用户，形成深厚同伴誓约与回忆纪念。',
    sourcePath: 'electron/main/prompts/keepsake-gift.ts#buildKeepsakeGiftPrompt',
    definitions: [
      'electron/main/prompts/keepsake-gift.ts#buildKeepsakeGiftPrompt',
      'electron/main/prompts/registered-request.ts#compileKeepsakeGiftRequest',
    ],
    template: buildKeepsakeGiftPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      keepsakeName: '{{keepsakeName}}',
      keepsakeLore: '{{keepsakeLore}}',
      giftReason: '{{giftReason}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '赠送信物时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '赠送信物时' },
      { name: 'keepsakeName', source: '信物名称', lifecycle: '赠送信物时' },
      { name: 'keepsakeLore', source: '信物深层背景与设定', lifecycle: '赠送信物时' },
      { name: 'giftReason', source: '赠送契机与原因', lifecycle: '赠送信物时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionCoDecisionReaction,
    domain: 'life', name: '共同做决定时的伙伴反应', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.coDecisionReaction.key, adaptationStatus: 'adapted',
    purpose: '用户做出关键生活/航行决策后，角色以第一人称口吻生成即时欢呼与执行回响',
    desc: '当用户在两到三难选择中做出决断，角色生动即时回应，并作为assistant消息推入主会话。',
    sourcePath: 'electron/main/prompts/co-decision-reaction.ts#buildCoDecisionReactionPrompt',
    definitions: [
      'electron/main/prompts/co-decision-reaction.ts#buildCoDecisionReactionPrompt',
      'electron/main/prompts/registered-request.ts#compileCoDecisionReactionRequest',
    ],
    template: buildCoDecisionReactionPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      decisionTitle: '{{decisionTitle}}',
      dilemma: '{{dilemma}}',
      selectedOptionLabel: '{{selectedOptionLabel}}',
      selectedOptionDesc: '{{selectedOptionDesc}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '抉择回响时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '抉择回响时' },
      { name: 'decisionTitle', source: '决策困境标题', lifecycle: '抉择回响时' },
      { name: 'dilemma', source: '求助困境描述', lifecycle: '抉择回响时' },
      { name: 'selectedOptionLabel', source: '用户选中的选项名', lifecycle: '抉择回响时' },
      { name: 'selectedOptionDesc', source: '用户选中的选项说明', lifecycle: '抉择回响时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionVulnerabilityReaction,
    domain: 'life', name: '情绪低落时的安慰回应', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.vulnerabilityReaction.key, adaptationStatus: 'adapted',
    purpose: '用户抚慰角色的脆弱、失落或疲惫后，角色以第一人称口吻生成释怀与回暖回响',
    desc: '当用户送来温暖安慰，角色真诚回应感激与释怀，并作为assistant消息推入主会话。',
    sourcePath: 'electron/main/prompts/vulnerability-reaction.ts#buildVulnerabilityReactionPrompt',
    definitions: [
      'electron/main/prompts/vulnerability-reaction.ts#buildVulnerabilityReactionPrompt',
      'electron/main/prompts/registered-request.ts#compileVulnerabilityReactionRequest',
    ],
    template: buildVulnerabilityReactionPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      vulnerabilityTitle: '{{vulnerabilityTitle}}',
      vulnerabilityText: '{{vulnerabilityText}}',
      comfortText: '{{comfortText}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '抚慰回响时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '抚慰回响时' },
      { name: 'vulnerabilityTitle', source: '脆弱自白标题', lifecycle: '抚慰回响时' },
      { name: 'vulnerabilityText', source: '脆弱心声正文', lifecycle: '抚慰回响时' },
      { name: 'comfortText', source: '用户安慰话语', lifecycle: '抚慰回响时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionNightlyReflection,
    domain: 'life', name: '夜间复盘与反思', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.nightlyReflection.key, adaptationStatus: 'adapted',
    purpose: '夜深人静时角色的第一人称自省随笔与心灵领悟，并沉淀到长期记忆',
    desc: '角色在深夜独处时，回味白天与用户的互动和经历，生成真诚感人的独白与epiphany感悟。',
    sourcePath: 'electron/main/prompts/nightly-reflection.ts#buildNightlyReflectionUserPrompt',
    definitions: [
      'electron/main/prompts/nightly-reflection.ts#NIGHTLY_REFLECTION_SYSTEM_PROMPT',
      'electron/main/prompts/nightly-reflection.ts#buildNightlyReflectionUserPrompt',
      'electron/main/prompts/registered-request.ts#compileNightlyReflectionRequest',
    ],
    template: buildNightlyReflectionUserPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      currentLocation: '{{currentLocation}}',
      currentActivity: '{{currentActivity}}',
      weather: '{{weather}}',
      todayEventsSummary: '{{todayEventsSummary}}',
      recentUserChatSummary: '{{recentUserChatSummary}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '深夜反思时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '深夜反思时' },
      { name: 'currentLocation', source: '当前所处空间', lifecycle: '深夜反思时' },
      { name: 'currentActivity', source: '当前静坐独处动作', lifecycle: '深夜反思时' },
      { name: 'weather', source: '夜色与天气', lifecycle: '深夜反思时' },
      { name: 'todayEventsSummary', source: '今日生活经历摘要', lifecycle: '深夜反思时' },
      { name: 'recentUserChatSummary', source: '今日与用户互动摘要', lifecycle: '深夜反思时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionGiftReaction,
    domain: 'life', name: '收到礼物后的反应', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.giftReaction.key, adaptationStatus: 'adapted',
    purpose: '用户向角色赠送专属或心意礼物后，角色依据个人喜好和性格生成第一人称致谢与喜悦回响',
    desc: '当用户送出心意礼物，角色做出鲜活的收到礼物反馈，直接推入主会话并恢复体征。',
    sourcePath: 'electron/main/prompts/gift-reaction.ts#buildGiftReactionPrompt',
    definitions: [
      'electron/main/prompts/gift-reaction.ts#buildGiftReactionPrompt',
      'electron/main/prompts/registered-request.ts#compileGiftReactionRequest',
    ],
    template: buildGiftReactionPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      giftName: '{{giftName}}',
      giftDescription: '{{giftDescription}}',
      userNote: '{{userNote}}',
      affinity: 'favorite',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '收到礼物时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '收到礼物时' },
      { name: 'giftName', source: '礼物名称', lifecycle: '收到礼物时' },
      { name: 'giftDescription', source: '礼物说明', lifecycle: '收到礼物时' },
      { name: 'userNote', source: '用户附带寄语', lifecycle: '收到礼物时' },
      { name: 'affinity', source: '角色对礼物的喜好程度', lifecycle: '收到礼物时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionReplanSlots,
    domain: 'life', name: '临时调整当天日程', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.replanSlots.key, adaptationStatus: 'adapted',
    purpose: '在角色遭遇重大生理透支、脆弱心境或决策变化时，动态自适应重排今日剩余未发布的计划槽位并注入因果标签',
    desc: '当发生生理透支或心境突变，自适应调整当日待发生槽位为修养生息类活动，保证前后因果承接。',
    sourcePath: 'electron/main/prompts/replan-slots.ts#buildReplanSlotsPrompt',
    definitions: [
      'electron/main/prompts/replan-slots.ts#buildReplanSlotsPrompt',
      'electron/main/prompts/registered-request.ts#compileReplanSlotsRequest',
    ],
    template: buildReplanSlotsPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      trigger: 'vitals_exhaustion',
      reason: '{{reason}}',
      slotsToReplan: [
        { hour: 15, minute: 30, originalActivity: '{{originalActivity}}' },
      ],
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '重排槽位时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '重排槽位时' },
      { name: 'reason', source: '突变诱因与原因', lifecycle: '重排槽位时' },
      { name: 'originalActivity', source: '原定计划活动', lifecycle: '重排槽位时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionHostCare,
    domain: 'life', name: '按用户作息主动关心', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.hostCare.key, adaptationStatus: 'adapted',
    purpose: '结合系统空闲、连续工作专注时长与本地时段，以第一人称口吻生成符合角色人设的现实健康与休息关怀',
    desc: '当检测到连续高强度久坐或深夜仍在工作，角色以同伴口吻发出真诚温馨的健康关切并直接推入主会话。',
    sourcePath: 'electron/main/prompts/host-care.ts#buildHostCarePrompt',
    definitions: [
      'electron/main/prompts/host-care.ts#buildHostCarePrompt',
      'electron/main/prompts/registered-request.ts#compileHostCareRequest',
    ],
    template: buildHostCarePrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      kind: 'fatigue_break',
      continuousActiveMinutes: 120,
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角姓名', lifecycle: '关怀触发时' },
      { name: 'protagonistBrief', source: '当前主角公开人设与风格', lifecycle: '关怀触发时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionImageDirector,
    domain: 'life', name: '角色配图画面扩写', category: 'companion', role: 'companion-life',
    featureKey: PROMPT_FEATURE_CONTRACTS.imageDirector.key, adaptationStatus: 'adapted',
    purpose: '将简短的场景描述结合时段光线、心情、穿着与构图方向扩写为专业中文生图提示词，并推断匹配房间与画幅比例',
    desc: '供伙伴拍照工具与自主朋友圈配图在调用生图模型前执行可选的辅助模型导演扩写；无可用辅助模型或失败时平滑降级。',
    sourcePath: 'electron/main/prompts/image-generation.ts#buildImageDirectorPrompt',
    definitions: [
      'electron/main/prompts/image-generation.ts#buildImageDirectorPrompt',
      'electron/main/prompts/registered-request.ts#compileImageDirectorRequest',
    ],
    template: buildImageDirectorPrompt({
      roleName: '{{roleName}}',
      artStyle: '{{artStyle}}',
      appearanceAnchor: '{{appearanceAnchor}}',
      description: '{{description}}',
      category: 'selfie',
      compositionGuide: '{{compositionGuide}}',
      includeCharacter: true,
      timeLabel: '{{timeLabel}}',
      moodSummary: '{{moodSummary}}',
      currentOutfit: '{{currentOutfit}}',
    }),
    slots: [
      { name: 'roleName', source: '当前主角姓名', lifecycle: '每次生图导演扩写' },
      { name: 'artStyle', source: 'RoleProfile.appearance.artStyle 或平台默认画风锚点', lifecycle: '每次生图导演扩写' },
      { name: 'description', source: '简短场景描述或动态正文', lifecycle: '每次生图导演扩写' },
      { name: 'timeLabel', source: '当前本地时段与光线标签', lifecycle: '每次生图导演扩写' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.momentReply,
    domain: 'social', name: '朋友圈评论自动回复', category: 'companion', role: 'companion-social',
    featureKey: PROMPT_FEATURE_CONTRACTS.momentReply.key, adaptationStatus: 'adapted',
    purpose: '主角或在场 NPC 自主决定是否回复评论、由谁回复及延迟时长', desc: '根据动态与评论自主决策，可由主角或在场 NPC 回应；生成失败不影响用户评论写入。',
    sourcePath: 'electron/main/prompts/moment-reply.ts#buildMomentReplyPrompt',
    definitions: ['electron/main/prompts/moment-reply.ts#buildMomentReplyPrompt', 'electron/main/prompts/registered-request.ts#compileMomentReplyRequest'],
    template: buildMomentReplyPrompt({
      protagonistName: '{{protagonistName}}',
      protagonistBrief: '{{protagonistBrief}}',
      postText: '{{postText}}',
      userComment: '{{userComment}}',
      replyToActorName: '{{replyToActorName}}',
      castContext: '{{castContext}}',
      recentComments: '{{recentComments}}',
    }),
    slots: [
      { name: 'protagonistName', source: '当前主角 Role Pack', lifecycle: '评论提交时' },
      { name: 'protagonistBrief', source: '当前主角公开简介', lifecycle: '评论提交时' },
      { name: 'postText', source: '已发布动态正文', lifecycle: '评论提交时' },
      { name: 'userComment', source: '刚保存的用户评论', lifecycle: '评论提交时' },
      { name: 'replyToActorName', source: '用户回复的对象（若回复特定评论）', lifecycle: '评论提交时' },
      { name: 'castContext', source: '在场卡司名册列表', lifecycle: '评论提交时' },
      { name: 'recentComments', source: '动态下已有的评论历史', lifecycle: '评论提交时' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.proactiveGreeting, domain: 'proactive', name: '个性化主动问候', category: 'companion', role: 'proactive-message',
    featureKey: PROMPT_FEATURE_CONTRACTS.proactiveGreeting.key, adaptationStatus: 'adapted',
    purpose: '依据已发布动态生成轻量主动问候', desc: '只在既有投递门闸允许且辅助模型可用时生成；失败回退确定性提醒。',
    sourcePath: 'electron/main/prompts/proactive-greeting.ts#buildProactiveGreetingPrompt',
    definitions: ['electron/main/prompts/proactive-greeting.ts#buildProactiveGreetingPrompt', 'electron/main/prompts/registered-request.ts#compileProactiveGreetingRequest'],
    template: buildProactiveGreetingPrompt({ roleName: '{{roleName}}', roleBrief: '{{roleBrief}}', momentText: '{{momentText}}' }),
    slots: [{ name: 'roleName', source: '当前主角 Role Pack', lifecycle: '投递前' }, { name: 'roleBrief', source: '当前主角公开简介与 voice', lifecycle: '投递前' }, { name: 'momentText', source: '已发布动态正文', lifecycle: '投递前' }],
  }),
  staticAsset({
    id: PROMPT_KEYS.imageDraft,
    domain: 'visual', name: '生图请求预填', category: 'ui', role: 'user-draft',
    purpose: '用户可编辑的图片请求草稿，不自动发送', desc: '点击聊天生图按钮时填入输入框。',
    sourcePath: 'src/shared/request-draft-prompts.ts#buildImageDraftPrompt',
    definitions: ['src/shared/request-draft-prompts.ts#buildImageDraftPrompt'], content: buildImageDraftPrompt(),
  }),
  dynamicAsset({
    id: PROMPT_KEYS.worldAssetImageDraft,
    domain: 'visual', name: '人物世界配图请求预填', category: 'ui', role: 'user-draft',
    purpose: '从明确资产进入可编辑的图片请求', desc: '用户发送后才进入正常对话与工具审批。',
    sourcePath: 'src/shared/request-draft-prompts.ts#buildWorldAssetImageDraftPrompt',
    definitions: ['src/shared/request-draft-prompts.ts#buildWorldAssetImageDraftPrompt'],
    template: buildWorldAssetImageDraftPrompt({ name: '{{assetName}}', id: '{{assetId}}' }),
    slots: [{ name: 'assetName', source: 'WorldHub 当前资产名称', lifecycle: '点击生成时' }, { name: 'assetId', source: 'WorldHub 当前资产 ID', lifecycle: '点击生成时' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.evalInput,
    domain: 'evaluation',
    definitions: ['electron/main/prompts/registered-request.ts#compileEvalSystem'], name: 'Eval 外部输入', category: 'system',
    desc: 'Eval 场景提供的实验正文与消息，不冒充生产人物或行为定义。',
    sourcePath: 'electron/main/prompts/registered-request.ts#compileEvalSystem',
    ownership: 'external', preview: '实验输入由 Eval 场景提供；真实正文只属于当次实验请求，不是生产目录正文。', slots: [{ name: 'scenarioInput', source: 'Eval 场景与测试夹具', lifecycle: '每次实验' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.profileExtractionInput,
    domain: 'memory', name: '画像提取输入包装', category: 'context',
    desc: '近期对话与已知用户事实的防重复包装；事实正文是运行时数据。', sourcePath: 'electron/main/prompts/profile-extraction.ts#buildProfileExtractionInputPrompt',
    definitions: ['electron/main/prompts/profile-extraction.ts#buildProfileExtractionInputPrompt'],
    template: buildProfileExtractionInputPrompt([{ id: 'template', role: 'user', content: '{{conversation}}', timestamp: 0 }], '{{existingFacts}}'),
    slots: [{ name: 'recentConversation', source: 'profile-extractor', lifecycle: '画像提取' }],
  }),
  staticAsset({
    id: PROMPT_KEYS.loopOutputRecovery,
    domain: 'platform', name: '回复截断恢复', category: 'system',
    desc: '达到输出长度限制时请求从中断处继续。', sourcePath: 'electron/main/prompts/agent-behaviors.ts#OUTPUT_RECOVERY_PROMPT',
    definitions: ['electron/main/prompts/agent-behaviors.ts#OUTPUT_RECOVERY_PROMPT'], content: OUTPUT_RECOVERY_PROMPT,
  }),
  dynamicAsset({
    id: PROMPT_KEYS.loopTimeContext,
    domain: 'platform', name: '当前时间参考', category: 'context',
    desc: '为本轮最后一条用户消息附加当前时间参考。', sourcePath: 'electron/main/prompts/agent-behaviors.ts#buildTimeContextPrompt',
    definitions: ['electron/main/prompts/agent-behaviors.ts#buildTimeContextPrompt'], template: buildTimeContextPrompt('{{time}}', '{{userMessage}}'),
  }),
  dynamicAsset({
    id: PROMPT_KEYS.compactRestoreContext,
    domain: 'memory', name: '压缩后上下文恢复', category: 'context',
    desc: '压缩后的摘要标识和近期文件恢复包装；原始内容是运行时数据。', sourcePath: 'electron/main/prompts/compact.ts',
    definitions: ['electron/main/prompts/registered-request.ts#compileContextMessage', 'electron/main/prompts/compact.ts#buildFileRestorePrompt', 'electron/main/prompts/compact.ts#buildCompactSummaryPrompt'],
    template: [buildFileRestorePrompt('{{fileContents}}'), buildCompactSummaryPrompt('{{summary}}')].join('\n\n'),
  }),
  dynamicAsset({
    id: PROMPT_KEYS.workspaceContext,
    domain: 'conversation', name: '工作区上下文', category: 'context',
    desc: '工作区项目、主会话参考和当前查看内容；不写入长期记忆。',
    sourcePath: 'electron/main/prompts/runtime-context.ts#buildWorkspaceContextPrompt',
    definitions: ['electron/main/prompts/runtime-context.ts#buildWorkspaceContextPrompt'],
    template: buildWorkspaceContextPrompt({ project: '{{project}}', transcript: '{{transcript}}', focus: { kind: 'file', path: '{{path}}', content: '{{content}}' } }),
    slots: [{ name: 'workspace', source: 'runtime workspace context', lifecycle: '每轮装配' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionCompiler,
    domain: 'life',
    definitions: ['electron/main/prompts/compiler.ts#compileCompanionBehaviorPrompt', 'electron/main/companion/identity/profile.ts#formatRoleProfileForPrompt', 'electron/main/companion/identity/profile.ts#formatRoleWorldDefaultsForPrompt'], name: '伙伴行为语义编译器', category: 'companion',
    purpose: '后台行为公共平台与人物模块编译', role: 'companion-background',
    desc: '四类后台行为共享的人物、信任边界和输出模块；领域正文来自各自生产定义。',
    sourcePath: 'electron/main/prompts/compiler.ts#compileCompanionBehaviorPrompt',
    template: COMPANION_COMPILER_TEMPLATE,
    slots: [{ name: 'facts', source: '行为服务事实输入', lifecycle: '每次行为' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.promptCompiler,
    domain: 'conversation',
    featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key,
    adaptationStatus: 'adapted',
    definitions: ['electron/main/prompts/registered-request.ts#compileMainSystem', 'electron/main/prompts/compiler.ts#compileMainChatPrompt', 'electron/main/prompts/compiler.ts#buildTurnContextPrompt', 'electron/main/prompts/compiler.ts#buildPlatformModule', 'electron/main/prompts/compiler.ts#buildCharacterModules', 'electron/main/prompts/compiler.ts#buildBehaviorModule', 'electron/main/prompts/compiler.ts#buildSituationModule', 'electron/main/prompts/compiler.ts#buildOutputModule', 'electron/main/companion/identity/profile.ts#formatRoleProfileForPrompt', 'electron/main/companion/identity/profile.ts#formatRoleWorldDefaultsForPrompt'],
    name: '主对话总装模板',
    category: 'system',
    purpose: '主对话语义模块编译',
    role: 'system',
    desc: '主对话由语义模块编译器组装；具体一轮结果请在 Debug 或「载入当前实装」查看。',
    sourcePath: 'electron/main/prompts/compiler.ts',
    template: MAIN_CHAT_TEMPLATE,
    version: '1.1.0',
    slots: MAIN_CHAT_TEMPLATE_SLOTS,
    preview: '平台规则 · 人物定义 · 人物成长 · 行为定义 · 情境上下文 · 输出契约',
    semanticInputs: [
      { name: 'character', source: 'characterDefinitionFromRolePack', lifecycle: '每次装配' },
      { name: 'toolNames', source: 'ToolRegistry', lifecycle: '每次装配' },
      { name: 'userProfile', source: 'memory-store', lifecycle: '按需注入' },
      { name: 'companionContext', source: 'companion orchestrator', lifecycle: '按需注入' },
      { name: 'sessionInfo', source: 'runtime session context', lifecycle: '会话变更' },
      { name: 'dynamicState', source: 'runtime context', lifecycle: '每轮装配' },
    ],
  }),
  staticAsset({
    id: PROMPT_KEYS.loopDefault,
    domain: 'platform',
    definitions: ['electron/main/prompts/registered-request.ts#compileDefaultSystem', 'electron/main/prompts/registered-request.ts#compileAgentRequest', 'electron/main/prompts/texts.ts#DEFAULT_SYSTEM_PROMPT'],
    name: '无角色时的默认设定',
    category: 'system',
    purpose: 'Agent Loop 兜底 System',
    role: 'system',
    desc: 'Agent Loop 未注入自定义 system 时的兜底指令。',
    sourcePath: 'electron/main/prompts/texts.ts',
    content: DEFAULT_SYSTEM_PROMPT,
  }),
  staticAsset({
    id: PROMPT_KEYS.playgroundDefault,
    domain: 'evaluation',
    definitions: ['electron/main/prompts/registered-request.ts#compilePlaygroundRequest', 'electron/main/prompts/texts.ts#DEFAULT_PLAYGROUND_SYSTEM'],
    name: 'Playground 默认试验指令',
    category: 'system',
    purpose: 'Playground 隔离试跑',
    role: 'playground',
    desc: '对话试验 System 为空时使用；免伴侣上下文与工具。',
    sourcePath: 'electron/main/prompts/texts.ts',
    content: DEFAULT_PLAYGROUND_SYSTEM,
  }),
  dynamicAsset({
    id: PROMPT_KEYS.playgroundDraft,
    domain: 'evaluation',
    definitions: ['electron/main/prompts/registered-request.ts#compilePlaygroundRequest'],
    ownership: 'user',
    name: 'Playground 自定义草稿',
    category: 'system',
    purpose: 'Playground 隔离自定义 Prompt',
    role: 'playground',
    desc: '开发者在对话试验中临时输入的 System 草稿，不写入生产设置。',
    sourcePath: 'electron/main/agent/playground.ts',
    preview: '正文来自本次 Playground 输入；只在隔离试跑中生效。',
    slots: [{ name: 'systemPrompt', source: 'Playground draft', lifecycle: '每次试跑' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.playgroundModelTest,
    domain: 'evaluation',
    definitions: ['electron/main/prompts/registered-request.ts#compileModelProbeRequest', 'electron/main/prompts/texts.ts#MODEL_SMOKE_PROMPT', 'electron/main/prompts/texts.ts#MODEL_THINKING_PROBE_PROMPT'],
    name: 'Playground 模型能力探测',
    category: 'ui',
    purpose: '模型连通与 Thinking 能力探测',
    role: 'playground-model-test',
    desc: '模型测试页用于 smoke test 与 thinking.disabled 对比的短提示。',
    sourcePath: 'electron/main/agent/playground-model-test.ts',
    preview: '短文本探测，不注入主会话人格、记忆或工具。',
    template: `Smoke：${MODEL_SMOKE_PROMPT}\nThinking Probe：${MODEL_THINKING_PROBE_PROMPT}`,
    slots: [{ name: 'probePrompt', source: 'model test runner', lifecycle: '每次探测' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.l3Collapse,
    domain: 'memory',
    featureKey: PROMPT_FEATURE_CONTRACTS.compact.key,
    adaptationStatus: 'generic',
    definitions: ['electron/main/prompts/registered-request.ts#compileCompactRequest', 'electron/main/prompts/compact.ts#buildCompactPrompt', 'electron/main/prompts/compact.ts#formatMinSetWhitelistForCompactPrompt', 'electron/main/prompts/compact.ts#buildCompactHistoryPrompt'],
    name: '对话局部折叠摘要',
    category: 'context',
    purpose: '中段上下文压缩',
    role: 'context-manager',
    desc: '上下文中段压缩时动态生成的结构化摘要指令。',
    sourcePath: 'electron/main/prompts/compact.ts#buildCompactPrompt',
    template: buildCompactPrompt('{{wordLimit}}', formatMinSetWhitelistForCompactPrompt()) + '\n\n' + buildCompactHistoryPrompt([{ id: 'template', role: 'user', content: '{{conversation}}', timestamp: 0 }]),
    preview: '当前任务 · 已完成步骤 · 当前状态 · 下一步计划 · 关键上下文',
    slots: [{ name: 'conversationWindow', source: 'context-manager', lifecycle: '每次压缩' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.l4Autocompact,
    domain: 'memory',
    featureKey: PROMPT_FEATURE_CONTRACTS.compact.key,
    adaptationStatus: 'generic',
    definitions: ['electron/main/prompts/registered-request.ts#compileCompactRequest', 'electron/main/prompts/compact.ts#buildCompactPrompt', 'electron/main/prompts/compact.ts#formatMinSetWhitelistForCompactPrompt', 'electron/main/prompts/compact.ts#buildCompactHistoryPrompt'],
    name: '超长对话自动压缩摘要',
    category: 'context',
    purpose: '超长上下文全量摘要',
    role: 'context-manager',
    desc: '超长上下文的紧急全量摘要路径，与 L3 共用摘要管线。',
    sourcePath: 'electron/main/prompts/compact.ts#buildCompactPrompt',
    template: buildCompactPrompt('{{wordLimit}}', formatMinSetWhitelistForCompactPrompt()) + '\n\n' + buildCompactHistoryPrompt([{ id: 'template', role: 'user', content: '{{conversation}}', timestamp: 0 }]),
    preview: '综合摘要模式；字数上限和上下文范围随运行状态变化。',
    slots: [{ name: 'fullConversation', source: 'context-manager', lifecycle: '每次紧急压缩' }],
  }),
  staticAsset({
    id: PROMPT_KEYS.profileExtraction,
    domain: 'memory',
    featureKey: PROMPT_FEATURE_CONTRACTS.profileExtraction.key,
    adaptationStatus: 'generic',
    version: '1.1.0',
    definitions: ['electron/main/prompts/registered-request.ts#compileProfileRequest', 'electron/main/prompts/texts.ts#EXTRACTION_PROMPT'],
    name: '用户画像提取',
    category: 'context',
    purpose: '用户画像提取',
    role: 'profile-extractor',
    desc: '后台从近期对话提取可长期复用的用户信息。',
    sourcePath: 'electron/main/prompts/texts.ts',
    content: EXTRACTION_PROMPT,
  }),
  dynamicAsset({
    id: PROMPT_KEYS.userProfileContext,
    domain: 'memory',
    name: '用户画像上下文注入',
    category: 'context',
    purpose: '主对话用户画像注入',
    role: 'memory-runtime',
    desc: '把 identity / workflow / voice 用户画像切片注入主 System Prompt。',
    sourcePath: 'electron/main/storage/memory-store.ts',
    preview: '按当前主角分桶读取用户画像；最终正文只在当前装配或真实 LLM 调用中显示。',
    slots: [{ name: 'userProfile', source: 'memory-store', lifecycle: '每次主对话装配' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.memoryRecallContext,
    domain: 'memory',
    name: '向量记忆召回上下文',
    category: 'context',
    purpose: '主对话相关记忆注入',
    role: 'memory-runtime',
    desc: '将向量检索命中的记忆片段格式化后注入主 System Prompt。',
    sourcePath: 'electron/main/memory/vector-store.ts',
    preview: '只在检索命中时注入；实际记忆正文与引用在真实调用和记忆引用事件中查看。',
    slots: [{ name: 'memoryRecall', source: 'vector-store', lifecycle: '每次主对话检索' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.embeddingInput,
    domain: 'memory',
    name: '记忆向量化输入',
    category: 'context',
    purpose: '记忆与查询文本向量化',
    role: 'embedding-runtime',
    desc: '原始记忆或查询文本直接发送 Embeddings API；没有独立 System 指令。',
    sourcePath: 'electron/main/memory/embeddings.ts',
    definitions: ['electron/main/memory/embeddings.ts#createEmbedding', 'electron/main/memory/embeddings.ts#createEmbeddings'],
    preview: '这是模型输入资产而非聊天 Prompt；目录不展示用户原文。',
    slots: [{ name: 'embeddingText', source: 'memory/query text', lifecycle: '每次向量化' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.sessionTitle,
    domain: 'platform',
    definitions: ['electron/main/prompts/registered-request.ts#compileTitleRequest', 'electron/main/prompts/texts.ts#SESSION_TITLE_SYSTEM_PROMPT'],
    name: '会话标题生成',
    category: 'context',
    purpose: '新会话标题生成',
    role: 'session-store',
    desc: '根据首轮用户与助手文本生成 4–10 字中文标题。',
    sourcePath: 'electron/main/storage/session-store.ts',
    template: SESSION_TITLE_SYSTEM_PROMPT,
    preview: '只返回短标题，不注入完整会话历史。',
    slots: [{ name: 'openingTurn', source: 'session messages', lifecycle: '新会话首轮' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.connectionTest,
    domain: 'platform',
    definitions: ['electron/main/prompts/registered-request.ts#compileConnectionRequest', 'src/shared/llm-connection-test.ts#CONNECTION_TEST_MESSAGES'],
    name: '模型连接测试',
    category: 'ui',
    purpose: '设置页模型连接验证',
    role: 'settings',
    desc: '用固定短消息验证 Provider、Base URL、API Key 与模型是否可调用。',
    sourcePath: 'src/shared/llm-connection-test.ts',
    template: CONNECTION_TEST_MESSAGES.map((message) => `[${message.role}] ${message.content}`).join('\n\n'),
    preview: '只验证连接与最小正文返回，不进入真实会话。',
    slots: [{ name: 'connectionProbe', source: 'settings IPC', lifecycle: '每次测试' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.settingsSystemPrompt,
    domain: 'platform',
    ownership: 'user',
    name: '设置里的自定义补充指令',
    category: 'system',
    purpose: '主对话行为补充指令',
    role: 'system',
    desc: '用户拥有的 System 补充指令，编译到行为模块；不能覆盖平台规则、稳定身份或输出协议。',
    sourcePath: 'electron/main/storage/settings-store.ts',
    preview: '正文来自 settings.systemPrompt；Debug 调用详情可查看本次实发内容。',
    slots: [{ name: 'systemPrompt', source: 'settings.systemPrompt', lifecycle: '设置变更' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.replyStance,
    domain: 'conversation',
    version: '1.1.0',
    definitions: ['electron/main/agent/reply-stance.ts#formatReplyStanceForPrompt'],
    name: '回复态度与立场判断',
    category: 'system',
    purpose: '本轮回复立场选择',
    role: 'companion',
    desc: '按用户本轮意图选择问 / 做 / 安慰 / 推回的回复立场。',
    sourcePath: 'electron/main/agent/reply-stance.ts',
    preview: '每轮按用户消息启发式生成；不是固定 System 文案。',
    slots: [{ name: 'userMessage', source: 'reply-stance', lifecycle: '每轮消息' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.toneControl,
    domain: 'conversation',
    definitions: ['electron/main/agent/tone-control.ts#formatToneControlForPrompt'],
    name: '聊天语气松紧控制',
    category: 'system',
    purpose: '本轮语气与 aside 策略',
    role: 'companion',
    desc: '按立场、执行模式和会话种别调整语气与 aside 策略。',
    sourcePath: 'electron/main/agent/tone-control.ts',
    preview: '紧 / 软 / 中性 + aside 策略；不改变角色身份。',
    slots: [{ name: 'replyStance', source: 'reply-stance', lifecycle: '每轮消息' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.relationshipStage,
    domain: 'character',
    definitions: ['electron/main/companion/growth/relationship-stage.ts#formatRelationshipStageForPrompt', 'electron/main/companion/growth/familiarity-mix.ts#formatFamiliarityMixForPrompt'],
    name: '关系阶段提示',
    category: 'companion',
    purpose: '关系阶段边界注入',
    role: 'companion-growth',
    desc: '按角色关系代理指标注入陌生 / 熟悉 / 默契阶段边界。',
    sourcePath: 'electron/main/companion/growth/relationship-stage.ts',
    preview: '阶段动态计算，召唤会话强制按陌生客人处理。',
    slots: [{ name: 'relationshipStage', source: 'relationship-stage', lifecycle: '关系状态变化' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.relationshipMilestones,
    domain: 'character',
    definitions: ['electron/main/companion/growth/milestones.ts#formatMilestonesForPrompt', 'electron/main/companion/growth/milestones.ts#getMilestonePromptHint'],
    name: '关系里程碑提示',
    category: 'companion',
    purpose: '关系里程碑薄提示',
    role: 'companion-growth',
    desc: '偶尔把已达成的关系里程碑作为薄提示带入主会话。',
    sourcePath: 'electron/main/companion/growth/milestones.ts',
    preview: '最多注入少量提示，避免变成成就系统。',
    slots: [{ name: 'milestoneHint', source: 'milestones', lifecycle: '按需注入' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.expertiseLevel,
    domain: 'conversation',
    definitions: ['electron/main/agent/expertise-level.ts#formatExpertiseLevelForPrompt'],
    name: '按用户水平调整解释深浅',
    category: 'system',
    purpose: '解释粒度调整',
    role: 'companion',
    desc: '根据用户画像和近期消息调整解释密度，不改变工具权限。',
    sourcePath: 'electron/main/agent/expertise-level.ts',
    preview: '只调讲解密度，不把专家度标签直接称呼用户。',
    slots: [{ name: 'expertiseLevel', source: 'expertise-level', lifecycle: '画像或消息变化' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.skillContext,
    domain: 'tools',
    featureKey: PROMPT_FEATURE_CONTRACTS.skill.key,
    adaptationStatus: 'generic',
    definitions: ['electron/main/skills/registry.ts#buildSkillSummaryForPrompt', 'electron/main/prompts/runtime-context.ts#buildActiveSkillPrompt'],
    name: '技能说明注入',
    category: 'system',
    purpose: 'Skill 能力上下文注入',
    role: 'skill-runtime',
    desc: '列出可用 Skill，并在 Skill 激活时注入对应操作指南。',
    sourcePath: 'electron/main/skills/registry.ts',
    preview: '可用 Skill 摘要 + 当前激活 Skill 正文。',
    slots: [
      { name: 'skillSummary', source: 'skills/registry', lifecycle: 'Skill 列表变化' },
      { name: 'activeSkillBody', source: 'skill loader', lifecycle: 'Skill 激活' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionContext,
    domain: 'life',
    featureKey: PROMPT_FEATURE_CONTRACTS.summon.key,
    adaptationStatus: 'adapted',
    definitions: ['electron/main/companion/life/assets.ts#formatBookshelfSliceForPrompt', 'electron/main/companion/life/assets.ts#formatLifeAssetsSliceForPrompt', 'electron/main/companion/orchestrator.ts#formatConversationImpulseForPrompt', 'electron/main/companion/life/moment-consistency.ts#formatRecentMomentsForPrompt', 'electron/main/companion/life/world-codec.ts#formatWorldSliceForPrompt', 'electron/main/companion/cast/roster.ts#formatRosterForPrompt', 'electron/main/companion/cast/scene-prompts.ts#defaultCastScenePrompt', 'electron/main/companion/cast/scene-prompts.ts#loadCastScenePrompt', 'electron/main/companion/cast/scene-prompts.ts#formatSummonSceneBlock', 'electron/main/companion/cast/summon-delegation.ts#summonParentDelegationHint', 'electron/main/prompts/runtime-context.ts#buildSummonContextPrompt'],
    template: buildSummonContextPrompt('{{presence}}', '{{delegation}}', '{{scene}}'),
    name: '伙伴世界上下文片段',
    category: 'companion',
    purpose: '伙伴生活世界上下文注入',
    role: 'companion-orchestrator',
    desc: 'Catch-up、世界状态、近 Moment、书架、名册和召唤场景按角色/会话注入。',
    sourcePath: 'electron/main/companion/orchestrator.ts',
    preview: '世界态和生活切片只注入需要它们的主会话；召唤会话有独立场景块。',
    slots: [
      { name: 'catchupSummary', source: 'companion orchestrator', lifecycle: '按需注入' },
      { name: 'worldSlice', source: 'companion world state', lifecycle: '每轮装配' },
      { name: 'recentMomentsSlice', source: 'moments store', lifecycle: '按需注入' },
      { name: 'bookshelfSlice', source: 'electron/main/companion/life/assets.ts#formatBookshelfSliceForPrompt', lifecycle: '按需注入有界摘要，资产正文独立保存' },
      { name: 'lifeAssetsSlice', source: 'electron/main/companion/life/assets.ts#formatLifeAssetsSliceForPrompt', lifecycle: '每轮装配当前态有界摘要（穿着/在读在看在听/进行中旅程），资产正文独立保存' },
      { name: 'conversationImpulse', source: 'electron/main/companion/orchestrator.ts#formatConversationImpulseForPrompt', lifecycle: '每轮装配话头与表达欲，引导自然闲聊' },
      { name: 'rosterLines', source: 'cast store', lifecycle: '按需注入' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionMutableState,
    domain: 'character',
    name: '伙伴当前成长状态',
    category: 'companion',
    purpose: '角色可成长状态注入',
    role: 'companion-orchestrator',
    desc: '当角色 MUTABLE 已偏离 Role Pack 默认正文时，注入当前持久化状态。',
    sourcePath: 'electron/main/companion/growth/mutable-store.ts',
    preview: '只记录来源与版本；实际状态正文保留在本次请求消息中。',
    slots: [{ name: 'mutableBody', source: 'companion mutable store', lifecycle: '角色状态变化' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionReflection,
    domain: 'memory',
    featureKey: PROMPT_FEATURE_CONTRACTS.reflection.key,
    adaptationStatus: 'adapted',
    dependencies: [PROMPT_KEYS.companionCompiler],
    definitions: ['electron/main/prompts/registered-request.ts#compileReflectionRequest', 'electron/main/prompts/companion-behaviors.ts#buildReflectionPrompt'],
    name: '伙伴自我反思与成长更新',
    category: 'companion',
    purpose: '角色 MUTABLE 反思更新',
    role: 'companion-background',
    desc: '根据近期互动判断是否更新角色可成长状态。',
    sourcePath: 'electron/main/prompts/companion-behaviors.ts#buildReflectionPrompt',
    template: COMPANION_BEHAVIOR_TEMPLATES[PROMPT_KEYS.companionReflection],
    preview: '输出结构化反思结果；不复用主对话 System Prompt。',
    slots: [{ name: 'reflectionInput', source: 'recent interaction', lifecycle: '每次反思' }],
    behavior: BEHAVIOR_CONTRACTS[PROMPT_KEYS.companionReflection],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.materialObservation,
    domain: 'visual',
    name: '人物材料图片观察',
    category: 'companion',
    purpose: '把图片材料转为可核对观察和明确标注的有限推断',
    role: 'companion-material',
    desc: '只输出候选观察，不直接写入人物世界；来源和写回由工具单独校验。',
    sourcePath: 'electron/main/prompts/material-observation.ts#buildMaterialObservationPrompt',
    definitions: ['electron/main/prompts/material-observation.ts#buildMaterialObservationPrompt', 'electron/main/prompts/registered-request.ts#compileMaterialObservationRequest'],
    template: buildMaterialObservationPrompt({ source: '{{source}}', image: { dataUrl: '{{image}}', mimeType: 'image/png' } }),
    preview: '观察、推断、不确定性分离；图片材料不自动写回。',
    slots: [{ name: 'source', source: 'tool 参数', lifecycle: '每次调用' }, { name: 'image', source: '当前会话图片附件', lifecycle: '每次调用' }],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionCatchup,
    domain: 'life',
    featureKey: PROMPT_FEATURE_CONTRACTS.catchup.key,
    adaptationStatus: 'adapted',
    dependencies: [PROMPT_KEYS.companionCompiler],
    definitions: ['electron/main/prompts/registered-request.ts#compileCatchupRequest', 'electron/main/prompts/companion-behaviors.ts#buildCatchupLlmPrompt'],
    name: '离线后的经历补叙',
    category: 'companion',
    purpose: '暂停期间生活补叙',
    role: 'companion-background',
    desc: '根据角色与暂停区间生成可校验的 Catch-up 摘要。',
    sourcePath: 'electron/main/prompts/companion-behaviors.ts#buildCatchupLlmPrompt',
    template: COMPANION_BEHAVIOR_TEMPLATES[PROMPT_KEYS.companionCatchup],
    preview: '输出暂停期间的生活摘要，不改写主会话 Prompt。',
    slots: [{ name: 'catchupWindow', source: 'companion lifecycle', lifecycle: '恢复时' }],
    behavior: BEHAVIOR_CONTRACTS[PROMPT_KEYS.companionCatchup],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionMomentPolish,
    domain: 'social',
    featureKey: PROMPT_FEATURE_CONTRACTS.momentPolish.key,
    adaptationStatus: 'adapted',
    dependencies: [PROMPT_KEYS.companionCompiler],
    definitions: ['electron/main/prompts/registered-request.ts#compileMomentRequest', 'electron/main/prompts/companion-behaviors.ts#buildPolishPrompt'],
    name: '朋友圈动态文案润色',
    category: 'companion',
    purpose: '已发布 Moment 文案润色',
    role: 'companion-background',
    desc: '在规则文案基础上按角色语气生成简短生活动态。',
    sourcePath: 'electron/main/prompts/companion-behaviors.ts#buildPolishPrompt',
    template: COMPANION_BEHAVIOR_TEMPLATES[PROMPT_KEYS.companionMomentPolish],
    preview: '只润色已有事件，不新增未发生的事实。',
    slots: [{ name: 'momentEvent', source: 'published life event', lifecycle: '每次发布' }],
    behavior: BEHAVIOR_CONTRACTS[PROMPT_KEYS.companionMomentPolish],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.companionDayScript,
    domain: 'life',
    featureKey: PROMPT_FEATURE_CONTRACTS.dayScript.key,
    adaptationStatus: 'adapted',
    dependencies: [PROMPT_KEYS.companionCompiler],
    definitions: ['electron/main/prompts/registered-request.ts#compileDayRequest', 'electron/main/prompts/companion-behaviors.ts#buildLlmPrompt'],
    name: '每日生活日程生成',
    category: 'companion',
    purpose: '角色日程剧本生成',
    role: 'companion-background',
    desc: '结合人物档案与世界默认值生成结构化日程脚本。',
    sourcePath: 'electron/main/prompts/companion-behaviors.ts#buildLlmPrompt',
    template: COMPANION_BEHAVIOR_TEMPLATES[PROMPT_KEYS.companionDayScript],
    preview: '输出结构化日程载荷，后续仍需规则校验。',
    slots: [{ name: 'dayContext', source: 'role pack and world state', lifecycle: '每日生成' }],
    behavior: BEHAVIOR_CONTRACTS[PROMPT_KEYS.companionDayScript],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.evalJudge,
    domain: 'evaluation',
    definitions: ['electron/main/prompts/registered-request.ts#compileJudgeRequest', 'electron/main/prompts/eval-judge.ts#buildEvalJudgePrompt'],
    name: '质量评测自动打分',
    assetType: 'eval-judge',
    category: 'eval',
    purpose: 'Persona / 行为 Eval 单次 Judge',
    role: 'eval-judge',
    desc: '用陌生用户视角逐项判断违规，输出 VIOLATION_FOUND / NOT_FOUND / UNKNOWN。',
    sourcePath: 'electron/main/prompts/eval-judge.ts',
    template: EVAL_JUDGE_TEMPLATE,
    slots: [
      { name: 'systemContext', source: 'Eval scenario', lifecycle: '每次 Judge' },
      { name: 'agentTexts', source: 'Eval transcript', lifecycle: '每次 Judge' },
      { name: 'checkList', source: 'Violation checks', lifecycle: '每次 Judge' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.subagentSystem,
    domain: 'tools',
    featureKey: PROMPT_FEATURE_CONTRACTS.subagent.key,
    adaptationStatus: 'generic',
    template: buildSubAgentPrompt('{{roleDescription}}', '{{summonBoundary}}'),
    definitions: ['electron/main/prompts/registered-request.ts#compileSubagentSystem', 'electron/main/prompts/agent-behaviors.ts#buildSubAgentPrompt', 'electron/main/agent/subagent.ts#buildSubAgentSystemPrompt', 'electron/main/companion/cast/summon-delegation.ts#summonWorkerSystemAddon'],
    name: '子任务助手基础设定',
    category: 'subagent',
    purpose: '子 Agent 角色与边界',
    role: 'sub-agent',
    desc: '研究、编码、分析等子任务角色描述与边界。',
    sourcePath: 'electron/main/agent/subagent.ts',
    preview: '角色预设会结合任务配置、工具集和只读性动态组装。',
    slots: [
      { name: 'taskDescription', source: 'subagent request', lifecycle: '每次子任务' },
      { name: 'toolSet', source: 'ToolRegistry', lifecycle: '每次子任务' },
    ],
  }),
  dynamicAsset({
    id: PROMPT_KEYS.permissionDenial,
    domain: 'platform',
    definitions: ['electron/main/prompts/agent-behaviors.ts#buildDeniedToolsPromptSuffix'],
    template: buildDeniedToolsPromptSuffix([{ name: '{{tool}}', reason: '{{reason}}' }], [{ command: '{{command}}', reason: '{{reason}}' }]),
    name: '工具被拒绝后的应对提示',
    category: 'system',
    purpose: '权限拒绝后的继续策略',
    role: 'agent-loop',
    desc: '工具或命令被拒绝后注入 Loop 的替代方案提示，并在连续拒绝时停止本轮。',
    sourcePath: 'electron/main/prompts/agent-behaviors.ts#buildDeniedToolsPromptSuffix',
    preview: '不要重试同一动作；换个方式或询问用户如何继续。',
    slots: [{ name: 'deniedTool', source: 'permission engine', lifecycle: '每次拒绝' }],
  }),
  staticAsset({
    id: PROMPT_KEYS.toolResultSafety,
    domain: 'tools',
    featureKey: PROMPT_FEATURE_CONTRACTS.toolContext.key,
    adaptationStatus: 'character-independent',
    definitions: ['electron/main/agent/tool-result-safety.ts#prepareToolResultForModel', 'electron/main/agent/loop.ts#agentLoop'],
    name: '防工具结果提示注入提醒',
    category: 'system',
    purpose: '识别工具结果中的提示词注入并把结果降级为不受信任数据。',
    role: 'agent-loop',
    desc: '工具、网页、文件、RAG 和 MCP 返回内容进入模型前的安全提示。',
    sourcePath: 'electron/main/agent/tool-result-safety.ts',
    content: TOOL_RESULT_INJECTION_WARNING,
  }),
]

const ROLE_PROMPT_FILES = [
  { suffix: 'protected.md', label: 'PROTECTED 人格正文', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'mutable.default.md', label: 'MUTABLE 默认状态', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'voice.md', label: '语气补充', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'summary.txt', label: '角色摘要', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.summon.key },
  { suffix: 'scenes/display.md', label: '展示场景', domain: 'life', featureKey: PROMPT_FEATURE_CONTRACTS.summon.key },
  { suffix: 'scenes/interact.md', label: '互动场景', domain: 'social', featureKey: PROMPT_FEATURE_CONTRACTS.summon.key },
  { suffix: 'scenes/execute.md', label: '执行场景', domain: 'conversation', featureKey: PROMPT_FEATURE_CONTRACTS.summon.key },
  { suffix: 'scenes/first-contact.md', label: '首次冷启场景', domain: 'conversation', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/continuity.md', label: '人物连续性', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/canon.json', label: '既有经历索引', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/current.json', label: '当前状态索引', domain: 'life', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/interaction.json', label: '共同经历索引', domain: 'memory', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/character-view.json', label: '人物经历视角', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/canon.md', label: '人物既有经历提案', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'timeline/external-evidence.md', label: '外部经历证据', domain: 'character', featureKey: PROMPT_FEATURE_CONTRACTS.mainChat.key },
  { suffix: 'behaviors/moment-polish.md', label: 'Moment 行为补充', domain: 'social', featureKey: PROMPT_FEATURE_CONTRACTS.momentPolish.key },
  { suffix: 'behaviors/day-script.md', label: '日程行为补充', domain: 'life', featureKey: PROMPT_FEATURE_CONTRACTS.dayScript.key },
  { suffix: 'behaviors/catchup.md', label: '补叙行为补充', domain: 'life', featureKey: PROMPT_FEATURE_CONTRACTS.catchup.key },
  { suffix: 'behaviors/reflection.md', label: '反思行为补充', domain: 'memory', featureKey: PROMPT_FEATURE_CONTRACTS.reflection.key },
] as const

let roleSourceAssetsCache: PromptAsset[] | undefined
let roleAssetsCache: Array<PromptAsset & { content: string }> | undefined

/**
 * 读取并缓存进程生命周期内的 Role Pack Prompt 资产。
 *
 * 背景：调用级追踪发生在每次 LLM 请求前，不能为每条辅助调用重复同步扫描全部角色文件。
 * 设计意图：Role Pack 是随应用构建加载的生产资产，首次读取后复用不可变快照；开发热更新会重载模块。
 * 关键约束：加载失败返回空数组，让 core 资产和真实 LLM 调用继续工作；未知角色 key 会在 Debug 显式告警。
 */
function loadRoleAssets(): Array<PromptAsset & { content: string }> {
  if (roleAssetsCache) return roleAssetsCache
  try {
    const assets: Array<PromptAsset & { content: string }> = []
    for (const roleId of listAvailableRoleIds()) {
      for (const file of ROLE_PROMPT_FILES) {
        const content = tryReadRoleText(roleId, file.suffix)
        if (!content?.trim()) continue
        assets.push(staticAsset({
          id: rolePromptAssetKey(roleId, file.suffix as RolePromptSuffix),
          name: `${roleId} · ${file.label}`,
          category: 'companion',
          purpose: `角色 Pack · ${file.label}`,
          role: roleId,
          roleIds: [roleId],
          domain: file.domain,
          featureKey: file.featureKey,
          adaptationStatus: 'adapted',
          roleUses: [{ roleId, purpose: file.suffix === 'mutable.default.md' ? '成长与关系' : file.suffix === 'protected.md' || file.suffix === 'summary.txt' ? '身份' : file.suffix.startsWith('scenes/') ? '生活情境' : '行为' }],
          desc: `角色 Pack 的 ${file.label}，由 Identity loader 读取。`,
          sourcePath: `electron/main/companion/universes/default/roles/${roleId}/${file.suffix}`,
          version: 'role-pack-1.0.0',
          ownership: 'role-pack',
          content,
        }))
      }
    }
    roleAssetsCache = assets
    return roleAssetsCache
  } catch {
    roleAssetsCache = []
    return roleAssetsCache
  }
}

export function getPromptAssets(): Array<PromptAsset & { content?: string }> {
  return [...CORE_PROMPT_ASSETS, ...loadRoleAssets(), ...(roleSourceAssetsCache ??= getRoleSourceAssetCatalog())]
}

/**
 * 提供脱离正文的资产追踪信息，供 Debug 当前装配快照和调用链使用。
 *
 * 背景：最终 Prompt 可能包含用户状态和敏感上下文，追踪信息应与正文分离。
 * 设计意图：从同一注册表投影元数据，避免 Debug 维护第二套来源 / 版本描述。
 * 关键约束：该兼容投影只返回已登记资产；调用级未知 key 必须通过 resolvePromptAssetTraces 的 unknownKeys 显式处理。
 */
export function getPromptAssetTraces(keys?: readonly string[]): PromptAssetTrace[] {
  if (keys) return resolvePromptAssetTraces(keys).assets
  return getPromptAssets().map(({ key, purpose, role, domain, featureKey, adaptationStatus, source, version, fingerprint, fingerprintKind, locale, mode, slots, behavior }) => ({
    key,
    purpose,
    role,
    domain,
    ...(featureKey ? { featureKey } : {}),
    ...(adaptationStatus ? { adaptationStatus } : {}),
    source,
    version,
    fingerprint,
    fingerprintKind,
    locale,
    mode,
    slots,
    ...(behavior ? { behavior } : {}),
  }))
}

export interface PromptAssetResolution {
  assets: PromptAssetTrace[]
  unknownKeys: string[]
}

/**
 * 按调用点声明顺序解析 Prompt 资产，并显式保留未知 key。
 *
 * 背景：真实 LLM 调用只应声明稳定 key，来源、版本和 locale 必须回到注册表解析。
 * 设计意图：去重但保留首次出现顺序，便于 Debug 还原本次组装链；未知 key 单独返回，
 *           避免注册表漏项被静默吞掉。
 * 关键约束：这里只投影元数据，不复制 Prompt 正文或动态插槽值。
 */
export function resolvePromptAssetTraces(keys: readonly string[]): PromptAssetResolution {
  const assetsByKey = new Map(getPromptAssets().map((asset) => [asset.key, asset]))
  const seen = new Set<string>()
  const assets: PromptAssetTrace[] = []
  const unknownKeys: string[] = []

  for (const key of keys) {
    if (!key || seen.has(key)) continue
    seen.add(key)
    const asset = assetsByKey.get(key)
    if (!asset) {
      unknownKeys.push(key)
      continue
    }
    const { purpose, role, domain, featureKey, adaptationStatus, source, version, fingerprint, fingerprintKind, locale, mode, slots, behavior } = asset
    assets.push({ key, purpose, role, domain, ...(featureKey ? { featureKey } : {}), ...(adaptationStatus ? { adaptationStatus } : {}), source, version, fingerprint, fingerprintKind, locale, mode, slots, ...(behavior ? { behavior } : {}) })
  }

  return { assets, unknownKeys }
}
