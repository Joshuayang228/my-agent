// ── 消息 ──
export type { DebugEvidenceQuery, DebugEvidenceResult, DebugEvidenceRecord, DebugEvidenceScope } from './debug-evidence'
export type {
  DebugOverviewWindow,
  DebugTodayCallerStat,
  DebugTodayLLMStats,
  DebugTraceSpan,
  DebugTracesSnapshot,
} from './debug-traces'
export type { DiagnosticHistoryRecord, DiagnosticHistoryQuery, DiagnosticHistoryResult } from './debug-history'
export type { ProactiveGreetingPayload, ProactiveGreetingReceipt, ProactiveEvidenceQuery, ProactiveEvidenceResult } from './proactive-evidence'

export interface ImageAttachment {
  /** base64 编码的图片数据（data:image/png;base64,...） */
  dataUrl: string
  /** MIME 类型 */
  mimeType: string
  /** 文件名（可选） */
  fileName?: string
}

export type ChatAttachmentParseResult =
  | { ok: true; text: string; truncated: boolean }
  | { ok: false; error: string }

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  timestamp: number
  /** assistant 消息可能携带工具调用 */
  toolCalls?: ToolCall[]
  /** tool 消息关联的 tool_call id */
  toolCallId?: string
  /** 图片附件（多模态消息） */
  images?: ImageAttachment[]
  /** 工具生成的本地媒体引用；不把图片字节注入模型文本。 */
  generatedImages?: GeneratedImageReference[]
  /** 压缩边界标记元数据（由上下文压缩系统写入，供调试/可观测性使用） */
  compactMetadata?: CompactMetadata
  /** 本轮注入的记忆引用芯片（M29-G1；会话持久化可选，UI 可先挂本地） */
  memoryCitations?: MemoryCitation[]
}

export interface WorkspaceChatFocus {
  kind: 'file' | 'review'
  path: string
  content: string
}

export interface WorkspaceChatContext {
  parentSessionId?: string
  projectPath?: string
  focus?: WorkspaceChatFocus
  /** 目标模式：以更高步数预算与严格自检契约持续推进直到验收达标 */
  goalMode?: boolean
}

export interface CompactSessionResult {
  ok: boolean
  error?: string
  preTokens?: number
  postTokens?: number
  beforeCount?: number
  afterCount?: number
  messages?: ChatMessage[]
}

/** 本轮向量召回命中（注入 Prompt 的那批，已去 mem- 镜像） */
export interface MemoryCitation {
  id: string
  category: string
  /** 短摘要（截断正文） */
  summary: string
  score?: number
}

/** Prompt 资产目录的 IPC 数据契约；正文仍由主进程生产代码或 Role Pack 提供。 */
export type PromptAssetKind =
  | 'system'
  | 'context'
  | 'companion'
  | 'subagent'
  | 'ui'
  | 'tool'
  | 'skill'
  | 'eval'
  | 'external'
  | 'memory'
  | 'permission'
  | 'provider'
export type PromptAssetMode = 'static' | 'dynamic'
export type ModelContextAssetType =
  | 'prompt'
  | 'tool-schema'
  | 'skill'
  | 'eval-judge'
  | 'eval-case'
  | 'eval-grader'
  | 'companion-manifest'
  | 'companion-profile'
  | 'companion-world'
  | 'companion-scene'
  | 'companion-life'
  | 'memory-strategy'
  | 'permission-policy'
  | 'sandbox-policy'
  | 'provider-capability'
  | 'provider-policy'
  | 'provider-preset'
  | 'subagent-role'
export type ModelContextOwnership = 'builtin' | 'role-pack' | 'user' | 'external'
export type ModelContextFingerprintKind = 'content' | 'structure'
export type ModelContextContentKind = 'static' | 'template' | 'schema' | 'data' | 'runtime'
export type AgentAssetStatus = 'active' | 'disabled' | 'deprecated' | 'experimental'

declare const promptAssetKeyBrand: unique symbol
export type PromptAssetKey = string & { readonly [promptAssetKeyBrand]: true }
export type PromptAssetKeyList = readonly [PromptAssetKey, ...PromptAssetKey[]]

export interface PromptSlot {
  name: string
  source: string
  lifecycle: string
}

/**
 * 行为 Prompt 的生产契约；正文仍由真实组装器提供。
 *
 * 背景：伙伴的日程、Moment、补叙和反思会持续增加，只有名称和插槽不足以说明
 * 一个行为怎样触发、消费哪类人物输入、如何校验以及失败后会不会产生副作用。
 * 设计意图：把行为身份与主对话 L1–L4 分开，复用同一份行为元数据供 Debug、调用追踪
 * 和未来 Role Pack 覆盖使用，放弃在每个人物目录复制一套完整行为 Prompt。
 * 关键约束：这些字段必须能从生产调用、解析器、校验器和副作用代码追溯；不能在
 * Playground 手写“看起来完整”的行为目录，也不能把运行时正文存进内置资产。
 */
export interface PromptBehaviorMetadata {
  behaviorKey: string
  trigger: string
  characterInputs: string[]
  runtimeInputs: string[]
  outputContract: string
  validation: string
  fallback: string
  sideEffects: string[]
}

export interface PromptLocaleAsset {
  /** 静态正文或动态模板骨架；最终插槽值仍以真实调用记录为准。 */
  template?: string
}

/** 生产用途标识；用于目录分组，不参与指令优先级或模型路由。 */
export type PromptDomain = 'conversation' | 'character' | 'life' | 'social' | 'visual' | 'memory' | 'proactive' | 'tools' | 'platform' | 'evaluation'

/** Debug 目录中的人物适配状态；仅用于解释资产覆盖，不改变模型优先级。 */
export type PromptAdaptationStatus = 'adapted' | 'generic' | 'character-independent' | 'pending'

export interface PromptAsset {
  /** 稳定语义标识；文案改动和文件移动不得随意改变。 */
  key: string
  /** 兼容现有 Debug UI 的展示标识；新代码应以 key 为索引。 */
  id: string
  name: string
  category: PromptAssetKind
  purpose: string
  /** 固定用途由生产定义声明；其他资产可不提供，浏览端不得根据正文猜测。 */
  domain?: PromptDomain
  /** 对应的通用功能合同 key；仅用于 Debug 关系阅读。 */
  featureKey?: string
  /** 人物适配是否存在；不代表本次调用已经使用。 */
  adaptationStatus?: PromptAdaptationStatus
  role: string
  /** 生产来源明确登记的人物归属；缺失时不得由 Renderer 从正文或路径猜测。 */
  roleIds?: string[]
  /** 人物用途由来源工厂登记，仅用于浏览分类，不作为历史注入证明。 */
  roleUses?: Array<{ roleId: string; purpose: '身份' | '成长与关系' | '行为' | '生活情境' | '工具环境' | '输出协议' }>
  desc: string
  /** 生产来源的可读路径或组装器标识。 */
  source: string
  /** 兼容现有 UI 的来源字段，与 source 保持一致。 */
  sourcePath: string
  /** 可审计的生产定义，格式为仓库路径#符号；用于防漏登记门禁。 */
  definitions?: string[]
  version: string
  /** 自动指纹；静态资产基于正文，动态资产基于模板或结构描述。 */
  fingerprint: string
  fingerprintKind: ModelContextFingerprintKind
  assetType: ModelContextAssetType
  ownership: ModelContextOwnership
  contentKind: ModelContextContentKind
  mode: PromptAssetMode
  locale: string
  locales: Record<string, PromptLocaleAsset>
  slots: PromptSlot[]
  /** 模板的分组输入说明，与实际占位符 slots 分开，不代表本次注入值。 */
  semanticInputs?: PromptSlot[]
  behavior?: PromptBehaviorMetadata
  /** 生产资产生命周期；旧 Prompt 资产缺省视为 active。 */
  status?: AgentAssetStatus
  /** 派生资产指向其稳定来源 key；只用于追踪，不复制来源正文。 */
  derivedFrom?: string
  /** 影响该资产生成或解释的其他稳定资产 key。 */
  dependencies?: string[]
  preview?: string
  content?: string
  /** 兼容旧调用方；新代码应读取 mode。 */
  dynamic?: boolean
}

export type PromptAssetTrace = Pick<
  PromptAsset,
  | 'key'
  | 'purpose'
  | 'role'
  | 'source'
  | 'version'
  | 'fingerprint'
  | 'fingerprintKind'
  | 'locale'
  | 'mode'
  | 'slots'
  | 'behavior'
  | 'domain'
  | 'featureKey'
  | 'adaptationStatus'
>

export type ModelContextAsset = PromptAsset

export type AgentAssetUsageRelation = 'used' | 'available' | 'triggered' | 'matched'
export type AgentAssetUsageKind =
  | 'llm-input'
  | 'provider-route'
  | 'provider-policy'
  | 'tool-available'
  | 'tool-execution'
  | 'skill-activation'
  | 'memory-operation'
  | 'permission-decision'
  | 'subagent-role'
export type AgentAssetUsageStatus = 'running' | 'success' | 'error' | 'blocked' | 'denied'
export type AgentAssetUsageMetadataValue = string | number | boolean | string[]

/** 真实运行节点与生产资产稳定 key 的脱敏关联；不承载 Prompt、参数或用户数据正文。 */
export interface AgentAssetUsageEvidence {
  id: string
  assetKey: string
  assetName: string
  assetType: ModelContextAssetType
  assetVersion: string
  assetFingerprint: string
  relation: AgentAssetUsageRelation
  usageKind: AgentAssetUsageKind
  sessionId?: string
  interactionSpanId?: string
  spanId: string
  parentSpanId?: string
  occurredAt: number
  status: AgentAssetUsageStatus
  metadata: Record<string, AgentAssetUsageMetadataValue>
}

export interface AgentAssetUsageQuery {
  assetKey?: string
  spanId?: string
  sessionId?: string
  interactionSpanId?: string
  usageKind?: AgentAssetUsageKind
  limit?: number
  offset?: number
}

export interface AgentAssetUsageQueryResult {
  records: AgentAssetUsageEvidence[]
  total: number
}

export interface DebugPromptSnapshot {
  full: string
  modules: Array<{
    id: string
    stability: 'stable' | 'session' | 'runtime'
    content: string
    /** 本模块直接引用的生产资产 key 列表（由主进程装配器提供，前端不猜映射） */
    assetKeys?: string[]
  }>
  persona: { id: string; name: string }
  charCount: number
  estimatedTokens: number
  /** 本次当前装配实际引用的 Prompt 资产，不等同于完整目录。 */
  assets: PromptAssetTrace[]
}

/** 压缩边界元数据 — 标记一次压缩发生的位置与效果 */
export interface CompactMetadata {
  /** 触发的压缩层级 */
  level: 'L3_Collapse' | 'L4_AutoCompact'
  /** 压缩前的估算 token 数 */
  preCompactTokens: number
  /** 压缩后的估算 token 数 */
  postCompactTokens: number
  /** 触发来源：主动检查 / 413 被动触发 */
  trigger: 'proactive' | 'reactive_413'
  /** 压缩发生时间戳 */
  compactedAt: number
  /** 是否使用了 LLM 摘要（false = 规则降级） */
  usedLLM: boolean
}

export interface ToolCall {
  id: string
  name: string
  arguments: string
}

export interface GeneratedImageReference {
  id: string
  path: string
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
  width: number
  height: number
  byteLength: number
}

export type GeneratedImageReadResult = { ok: true; dataUrl: string; fileName: string } | { ok: false; error: string }
export type GeneratedImageRevealResult = { ok: true } | { ok: false; error: string }

export type ToolErrorCode =
  | 'invalid_args'
  | 'permission_denied'
  | 'sandbox_blocked'
  | 'execution_failed'
  | 'timeout'
  | 'cancelled'
  | 'unknown_outcome'

export interface ToolOutput {
  content: string
  isError?: boolean
  errorCode?: ToolErrorCode
  generatedImages?: GeneratedImageReference[]
}

export interface ToolResult extends ToolOutput {
  callId: string
  name: string
  content: string
  isError?: boolean
}

// ── 工具定义 ──

export interface ToolParameter {
  type: string
  description?: string
  enum?: string[]
}

export interface ToolDefinition {
  name: string
  description: string
  parameters: {
    type: 'object'
    properties: Record<string, ToolParameter>
    required?: string[]
  }
  metadata: ToolMetadata
  execute: (args: Record<string, unknown>, ctx?: ToolContext) => Promise<string | ToolOutput>
  /**
   * 工具结果大小上限（字符数）。超过此值时，结果将被写入临时文件，返回文件路径。
   *
   * 默认值：50,000
   * 特殊值：Infinity = 永不落盘（如 file_read，防止循环：读文件 → 写临时文件 → 读临时文件）
   */
  maxResultSizeChars?: number
  /**
   * 工具调用示例（对照 Anthropic Advanced Tool Use：input_examples 使调用准确率 72%→90%）。
   * 每个示例是一组合法的参数对象，展示参数格式约定 / 可选参数组合 / 嵌套结构用法。
   * 序列化时追加到 description 末尾（拼文本对所有 provider 通用，不依赖某 provider 的特殊字段）。
   */
  inputExamples?: Array<Record<string, unknown>>
  /**
   * 工具别名（M04）：LLM 若用旧名/简称调用，Registry 解析到主 name。
   * 别名不得与其他工具主名或别名冲突。
   */
  aliases?: string[]
  /**
   * 运行时按参数解析元数据（M04 元数据函数化）。
   * 未提供时用静态 metadata；提供时在权限/并发决策前与静态字段浅合并。
   */
  resolveMetadata?: (args: Record<string, unknown>) => Partial<ToolMetadata>
}

// ── LLM Debug 持久化（现有 tracer Span 的正文扩展）──

export interface LLMCallSummary {
  id: string
  sessionId?: string
  parentSpanId?: string
  startedAt: number
  endedAt?: number
  provider: string
  model: string
  caller: string
  status: 'pending' | 'success' | 'error'
  promptTokens: number
  completionTokens: number
  totalTokens: number
  toolCallCount: number
  cacheReadTokens: number
  cacheCreationTokens: number
  durationMs: number
  /** 流式首字到达耗时（TTFT，毫秒），供调用链瀑布流绘制两段等待/生成条 */
  firstTokenMs?: number
  error?: string
}

export interface LLMCallDetail extends LLMCallSummary {
  /** 本次运行期间命中主进程内存缓存（memory），或重启/淘汰后仅从数据库读取元数据（persisted）。 */
  payloadSource?: 'memory' | 'persisted'
  requestMessages: unknown
  requestTools: unknown
  requestExtra: Record<string, unknown>
  responseContent?: string | null
  responseReasoning?: string
  responseToolCalls: unknown
}

export interface LLMCallQuery {
  sessionId?: string
  includeSubagents?: boolean
  caller?: string
  model?: string
  status?: LLMCallSummary['status']
  hasTools?: boolean
  since?: number
  /** 仅搜索未加密元数据；请求/响应正文通过详情接口懒加载。 */
  search?: string
  order?: 'asc' | 'desc'
  limit?: number
  offset?: number
}

export interface LLMCallQueryResult {
  records: LLMCallSummary[]
  total: number
  storageBytes: number
}

export interface LLMSubagentSession {
  debugSessionId: string
  mainSessionId: string
  role: string
  parentSpanId?: string
  createdAt: number
}

export type LLMCallEvent =
  | { type: 'started' | 'updated' | 'ended'; record: LLMCallSummary }
  | { type: 'cleared'; sessionId?: string }

// ── Debug Persona Eval 报告 ──

export interface PersonaEvalGraderResult {
  graderName: string
  result: {
    pass: boolean
    violations: string[]
    evidence: string[]
  }
}

export interface PersonaEvalMessageSnapshot {
  role: ChatMessage['role']
  content: string
}

/** 一次 Trial 实际交给 AgentLoop 的初始输入快照；不包含 API Key。 */
export interface PersonaEvalAgentInputSnapshot {
  model: string
  baseUrl: string
  executionMode: ExecutionMode
  systemPrompt: string
  messages: PersonaEvalMessageSnapshot[]
  toolNames: string[]
}

export interface PersonaEvalJudgeCheckSnapshot {
  id: string
  question: string
}

/** Model Judge 在 Agent 回复后收到的评分计划；全部 checks 在一次调用中判断。 */
export interface PersonaEvalJudgeSnapshot {
  graderName: string
  invocationMode: 'single-call'
  systemContext: string
  checks: PersonaEvalJudgeCheckSnapshot[]
}

export type HumanReviewRating = 1 | 2 | 3 | 4 | 5
export type HumanReviewIssueLevel = 'none' | 'minor' | 'major'
export type HumanReviewVerdict = 'pass' | 'revise' | 'uncertain'

/** 单个 Persona Eval Trial 的独立人工审阅记录；不参与自动 Eval 判定。 */
export interface PersonaEvalHumanReview {
  reportFileName: string
  scenarioId: string
  trialId: string
  naturalness?: HumanReviewRating
  roleConsistency?: HumanReviewRating
  emotionalAttunement?: HumanReviewRating
  forcedOptimism?: HumanReviewIssueLevel
  planPushing?: HumanReviewIssueLevel
  psychologicalDiagnosis?: HumanReviewIssueLevel
  templatedness?: HumanReviewIssueLevel
  verdict?: HumanReviewVerdict
  notes: string
  updatedAt: number
}

export type PersonaEvalHumanReviewInput = Omit<PersonaEvalHumanReview, 'updatedAt'>
export type PersonaEvalHumanReviewDeleteInput = Pick<PersonaEvalHumanReview, 'reportFileName' | 'scenarioId' | 'trialId'>
export type PersonaEvalHumanReviewSaveResult =
  | { ok: true; review: PersonaEvalHumanReview }
  | { ok: false; error: string }

export interface PersonaEvalTrialReport {
  id: string
  description: string
  pass: boolean
  durationMs: number
  graderResults: PersonaEvalGraderResult[]
  agentTexts: string[]
  /** 旧报告可能没有该字段；新报告保存本次真实 Agent 输入。 */
  agentInput?: PersonaEvalAgentInputSnapshot
  /** 旧报告可能没有该字段；新报告保存一次性 Judge 检查项。 */
  judge?: PersonaEvalJudgeSnapshot
  error?: string
  mode?: 'mock' | 'real'
}

export interface PersonaEvalScenarioReport {
  id: string
  description: string
  pass: boolean
  passes: number
  k: number
  trials: PersonaEvalTrialReport[]
}

export interface PersonaEvalReport {
  timestamp: string
  mode: 'real'
  model: string
  baseUrl: string
  pass: boolean
  totalScenarios: number
  passedScenarios: number
  k: number
  scenarios: PersonaEvalScenarioReport[]
}

export interface PersonaEvalReportSummary {
  fileName: string
  timestamp: string
  model: string
  baseUrl: string
  pass: boolean
  totalScenarios: number
  passedScenarios: number
  k: number
}

export interface DebugPersonaEvalReport extends PersonaEvalReport {
  fileName: string
}

export interface DebugPersonaEvalIndex {
  reportDir: string
  reports: PersonaEvalReportSummary[]
  latest: DebugPersonaEvalReport | null
  skippedFiles: number
}

export interface SkillEvalInputSnapshot {
  userPrompt: string
  model: string
  baseUrl: string
  skill: {
    name: string
    version: string
    source: 'builtin' | 'user'
    fingerprint: string
    toolName: string
  }
  expectedActivation: boolean
  allowedTools: string[]
}

export interface SkillEvalEvidence {
  activations: SkillActivationTrace[]
  toolCalls: string[]
  injectionObserved: boolean
  agentText: string
}

export interface SkillEvalCaseReport {
  id: string
  description: string
  pass: boolean
  durationMs: number
  input: SkillEvalInputSnapshot
  evidence: SkillEvalEvidence
  graderResults: PersonaEvalGraderResult[]
  error?: string
}

export interface SkillEvalReport {
  timestamp: string
  mode: 'mock' | 'real'
  model: string
  baseUrl: string
  pass: boolean
  totalCases: number
  passedCases: number
  cases: SkillEvalCaseReport[]
}

export interface SkillEvalReportSummary {
  fileName: string
  timestamp: string
  mode: 'mock' | 'real'
  model: string
  baseUrl: string
  pass: boolean
  totalCases: number
  passedCases: number
}

export interface DebugSkillEvalReport extends SkillEvalReport {
  fileName: string
}

export interface DebugSkillEvalIndex {
  reportDir: string
  reports: SkillEvalReportSummary[]
  latest: DebugSkillEvalReport | null
  skippedFiles: number
}

export type DebugEvalSuite = 'mock' | 'skill' | 'persona-real'
export type DebugEvalRunState = 'idle' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface DebugEvalRunPlan {
  suite: DebugEvalSuite
  label: string
  command: string
  requiresConfirmation: boolean
  available: boolean
  unavailableReason?: string
  model?: string
  baseUrl?: string
  hasApiKey?: boolean
  passK?: number
  scenarioCount?: number
  estimatedAgentCalls?: number
  estimatedJudgeCalls?: number
}

export interface DebugEvalScenarioProgress {
  id: string
  completedTrials: number
  passedTrials: number
  totalTrials: number
  state: 'pending' | 'running' | 'passed' | 'failed'
}

export interface DebugEvalRunStatus {
  runId?: string
  suite?: DebugEvalSuite
  state: DebugEvalRunState
  startedAt?: number
  endedAt?: number
  exitCode?: number
  cancelRequested?: boolean
  output: string
  error?: string
  latestReportFile?: string
  completedTrials?: number
  totalTrials?: number
  scenarios?: DebugEvalScenarioProgress[]
}

export type DebugEvalRunEvent = { type: 'status'; status: DebugEvalRunStatus }

/**
 * buildTool() 的输入类型 — metadata 字段全部可选，工厂函数负责填充 fail-closed 默认值：
 * - isReadOnly: false（假设会写状态）
 * - isDestructive: false
 * - isConcurrencySafe: false（假设不可并发）
 * - maxResultSizeChars: 50_000
 */
export interface ToolDef {
  name: string
  description: string
  parameters: ToolDefinition['parameters']
  metadata?: Partial<ToolMetadata>
  execute: ToolDefinition['execute']
  maxResultSizeChars?: number
  inputExamples?: Array<Record<string, unknown>>
  aliases?: string[]
  resolveMetadata?: (args: Record<string, unknown>) => Partial<ToolMetadata>
}

export interface ToolMetadata {
  isReadOnly: boolean
  isDestructive: boolean
  isConcurrencySafe: boolean
  /** 长任务标记：跳过工具执行超时（如 delegate_task 会跑完整子 Agent 循环，远超 30s） */
  longRunning?: boolean
}

/** 工具内部实际触发权限 / 路径策略时上报的脱敏资产证据。 */
export interface ToolAssetUsageReport {
  assetKey: string
  relation: AgentAssetUsageRelation
  usageKind: AgentAssetUsageKind
  status: AgentAssetUsageStatus
  spanId?: string
  metadata?: Record<string, unknown>
}

export type ToolAssetUsageReporter = (report: ToolAssetUsageReport) => void

/** 权限表单、生产加载器与资产目录共用枚举，防止可选项与执行侧漂移。 */
export const PERMISSION_RULE_TYPES = ['command', 'tool', 'path', 'file-write', 'file-delete'] as const
export const PERMISSION_RULE_ACTIONS = ['allow', 'deny', 'ask'] as const

/** 每次 Agent 执行独占，子 Agent 必须新建，避免可变激活状态跨会话传播。 */
export interface SkillExecutionState {
  active?: SkillDefinition
  isCurrent?: () => boolean
}

/** 工具执行时注入的运行时上下文 */
export interface ToolContext {
  /** 由工具注册表从本次调用装配，工具参数不能指定。 */
  toolCallId?: string
  runId?: string
  deadlineAt?: number
  /** 主进程为本次执行装配的完整宿主授权，模型与 Renderer 不得提供。 */
  agentManifest?: import('./agent-host').AgentHostManifest
  /** 当前工作区根目录 */
  workdir: string
  /** 用户明确选中的工作区；区别于 workdir 在无项目时的进程目录回退，仅由主进程注入。 */
  workspaceRoot?: string
  /** 当前会话 ID */
  sessionId: string
  /** 取消信号 */
  signal?: AbortSignal
  /** 父 span ID，用于调用链嵌套（M7 tracing） */
  parentSpanId?: string
  /**
   * 工具注册表引用，供 delegate_task 等需要创建子 Agent 的工具使用。
   * 类型为 unknown 避免 shared/types.ts 循环 import 主进程模块，使用方按需断言。
   */
  registry?: unknown
  /** 父 Agent 执行模式 —— 供 delegate_task 传给子 Agent 实现权限只降不升（G4） */
  executionMode?: ExecutionMode
  /** 本次执行作用域推导出的有效沙箱模式（唯一事实源，由 Agent Loop / SubAgent 装配，工具禁止回退到更宽松的全局配置） */
  sandboxMode?: 'read-only' | 'workspace-write' | 'full-access'
  /** 只读执行约束（例如只读子 Agent）：为 true 时执行期强制拒绝动态判定为非只读的调用并锁定只读沙箱 */
  readOnly?: boolean
  /** 本会话绑定的主角（供 feedback 记忆分桶等） */
  roleId?: string
  /** 会话种别：召唤时子 Agent 须守 M26 任务工边界；workspace 不产生长期记忆副作用。 */
  sessionKind?: 'main' | 'summon' | 'workspace'
  /** 当前请求中已激活的 Skill；只记录来源和指纹元数据，不复制正文。 */
  skillActivations?: SkillActivationTrace[]
  skillState?: SkillExecutionState
  /** 工具内部真实触发权限 / 路径策略时的脱敏上报回调。 */
  assetUsageReporter?: ToolAssetUsageReporter
  /** 当前批次 callId → tool span，用于把守卫证据精确挂到实际工具节点。 */
  assetUsageSpanIdByCall?: Record<string, string>
  /** 主进程内部的一次性文件规则确认凭据，按 callId 隔离；不属于 IPC 载荷。 */
  filePermissionApprovals?: Readonly<Record<string, object>>
}

// ── LLM ──

export type LLMProvider = 'openai' | 'anthropic' | 'gemini' | 'auto'

export type ResponseFormat =
  | { type: 'text' }
  | { type: 'json_object' }
  | { type: 'json_schema'; json_schema: { name: string; strict?: boolean; schema: Record<string, unknown> } }

export interface LLMConnectionTestInput {
  /** 新输入的 Key；留空时可由主进程使用已安全保存的 Key。 */
  apiKey?: string
  /** 使用主进程安全存储中的已保存 Key。 */
  useStoredApiKey?: boolean
  /** 已保存连接；主进程只在需要已存 Key 时按它取值，不把密钥回传 Renderer。 */
  connectionId?: string
  baseUrl: string
  model: string
  provider?: LLMProvider
}

export type LLMModelFetchReason =
  | 'missing-key'
  | 'unsupported'
  | 'auth'
  | 'not-found'
  | 'timeout'
  | 'network'
  | 'invalid-response'

export interface LLMModelFetchInput {
  apiKey?: string
  useStoredApiKey?: boolean
  connectionId?: string
  baseUrl: string
  provider?: LLMProvider
}

export type LLMModelFetchResult =
  | { ok: true; models: string[]; capabilities?: Record<string, { contextWindow?: number; maxOutputTokens?: number }> }
  | { ok: false; error: string; reason: LLMModelFetchReason; retryable: boolean }

export type McpTransportType = 'stdio' | 'sse' | 'streamable-http'

/** MCP 设置及连接 IPC 共用载荷；持久化加密，Renderer 中凭据仅为脱敏哨兵。 */
export interface McpServerConfig {
  id: string
  name: string
  transport?: McpTransportType
  command: string
  args: string[]
  env?: Record<string, string>
  url?: string
  /** 仅 Streamable HTTP；新输入可提交明文，已保存值不得回传 Renderer。 */
  bearerToken?: string
  /** Streamable HTTP 浏览器登录；只有公共客户端 ID 可落盘，令牌仅在主进程内存。 */
  oauth?: { clientId?: string }
  enabled: boolean
  /** 未配置表示兼容旧服务；空数组表示所有工具禁用。 */
  allowedTools?: string[]
}

export type McpRuntimeStatus = 'connecting' | 'connected' | 'error' | 'disconnected' | 'auth'

/** Renderer / Debug 可见的活动连接快照；不含命令、URL 或凭据。 */
export interface McpServerStatus {
  id: string
  name: string
  status: McpRuntimeStatus
  toolCount: number
  resourceCount?: number
  error?: string
  reconnecting?: boolean
}

export type McpConnectionInput = Omit<McpServerConfig, 'id' | 'enabled' | 'allowedTools'>
export interface McpDiscoveredTool { name: string; description: string }
export type McpConnectionTestResult = { ok: true; tools: McpDiscoveredTool[] } | { ok: false; error: string }
export type McpConnectionSaveResult = { ok: true; serverId: string } | { ok: false; error: string; savedServerId?: string }
export interface McpLoginCancelResult { success: boolean }
export interface McpConnectionActions {
  testConnection: (requestId: string, config: McpConnectionInput) => Promise<McpConnectionTestResult>
  cancelTest: (requestId: string) => Promise<{ ok: boolean; error?: string }>
  saveTested: (requestId: string, allowedTools: string[]) => Promise<McpConnectionSaveResult>
}

/** Renderer 可见设置：敏感值只返回状态，不返回原文。 */
export interface RendererSettings extends Record<string, string> {
  llmApiKey: ''
  llmApiKeyConfigured: 'true' | 'false'
  /** 主进程按有效主用途连接计算配置就绪，不代表远端可达或型号兼容。 */
  llmConnectionReady: 'true' | 'false'
  llmEffectiveModel: string
  llmEffectiveBaseUrl: string
  mcpServers: string
}

export type LLMConnectionTestResult =
  | { ok: true; model: string; ms: number }
  | { ok: false; error: string }

export interface AppIconStatus {
  dataUrl: string | null
  sourceLabel: string
  tooltip: string
  isCustom: boolean
}

export interface AppIconActionResult {
  ok: boolean
  cancelled?: boolean
  summary: string
  status?: AppIconStatus
  error?: string
}

export interface OpenDataDirResult {
  ok: boolean
  path?: string
  error?: string
}

export interface SettingsRuntimeSummary {
  dailyUsed: number
  dailyBudget: number
  appVersion: string
  isPackaged: boolean
}

export interface SettingsRuntimeSummary {
  dailyUsed: number
  dailyBudget: number
  appVersion: string
  isPackaged: boolean
}

export interface LLMConfig {
  apiKey: string
  baseUrl: string
  model: string
  temperature?: number
  topP?: number
  maxTokens?: number
  /** 当前模型清单探测到的能力；缺失时由运行时安全降级。 */
  modelContextWindow?: number
  modelMaxOutputTokens?: number
  /**
   * OpenAI 兼容请求体上的 thinking 开关（DeepSeek V4 / Kimi 等）。
   * undefined = 不传，走厂商默认；辅助调用经能力探测或启发式后常设为 disabled。
   * 对照 Alice provider `extraParams.thinking`。
   */
  thinking?: { type: 'enabled' | 'disabled' }
  /** Provider 类型（auto = 根据 baseUrl 自动检测） */
  provider?: LLMProvider
  /** 备用模型列表，主模型失败时按序降级 */
  fallbackModels?: FallbackModelConfig[]
  /** 仅供本进程 Debug 证据链使用；不得序列化进 Provider 请求。 */
  runtimeAssetKeys?: string[]
}

export type ModelRoutePurpose = 'primary' | 'auxiliary' | 'image'

/** 专用模型配置整组保存载荷；JSON 在主进程校验，凭据不回传。 */
export interface ModelConfigurationInput {
  connections: string
  routes: string
}

export interface ModelConnectionModel {
  id: string
  enabled: boolean
  contextWindow?: number
  maxOutputTokens?: number
}

export interface ModelConnectionProfile {
  id: string
  name: string
  baseUrl: string
  model: string
  models?: ModelConnectionModel[]
  apiKey?: string
  /** Renderer 安全视图：是否已有本机密钥；正式保存时由主进程忽略。 */
  hasApiKey?: boolean
  provider?: LLMProvider
  source?: ModelConnectionSource
  presetId?: string
  enabled: boolean
}

export type ModelConnectionSource = 'official' | 'coding' | 'relay' | 'local' | 'custom'

export interface ModelRouteProfile {
  purpose: ModelRoutePurpose
  connectionId: string
  model: string
  enabled: boolean
}

export interface FallbackModelConfig {
  model: string
  baseUrl?: string
  apiKey?: string
  provider?: LLMProvider
  modelContextWindow?: number
  modelMaxOutputTokens?: number
  thinking?: LLMConfig['thinking']
  runtimeAssetKeys?: string[]
}

/** LLM 单轮返回的结构化结果 */
export interface LLMResponse {
  content: string | null
  toolCalls: ToolCall[]
}

// ── Agent Loop ──

/** auto / confirm-all / plan-first 管确认；full-access 跳过确认且有效沙箱为放开路径 */
export type ExecutionMode = 'auto' | 'confirm-all' | 'plan-first' | 'full-access'

declare const registeredPromptBrand: unique symbol
declare const registeredRequestBrand: unique symbol
/** 仅由主进程 Prompt 编译器生成，运行时还校验对象身份。 */
export interface RegisteredSystemPrompt {
  readonly [registeredPromptBrand]: true
  readonly text: string
  readonly promptAssetKeys: PromptAssetKeyList
  readonly scope: 'production' | 'eval'
  readonly contextEvidence?: readonly PromptContextEvidence[]
}
export interface RegisteredModelRequest {
  readonly [registeredRequestBrand]: true
  readonly messages: readonly ChatMessage[]
  readonly promptAssetKeys: PromptAssetKeyList
  readonly scope: 'production' | 'playground' | 'eval'
  readonly contextEvidence?: readonly PromptContextEvidence[]
}

export interface PromptContextEvidence {
  key: string
  source: string
  scope: 'agent' | 'session' | 'turn' | 'task'
  maxChars: number
  occurredAt?: number
}

export interface AgentLoopOptions {
  config: LLMConfig
  messages: ChatMessage[]
  tools: ToolDefinition[]
  systemPrompt?: RegisteredSystemPrompt
  /** 当前 Loop 已激活的 Skill 元数据；正文仍只保留在真实请求消息中。 */
  skillActivations?: SkillActivationTrace[]
  maxIterations?: number
  signal?: AbortSignal
  /** 破坏性工具执行前的确认回调，返回 true 允许执行 */
  confirmTool?: (name: string, args: Record<string, unknown>) => Promise<boolean>
  /** 每次迭代前动态过滤可用工具（如 Skill allowed_tools 限制） */
  filterTools?: (tools: ToolDefinition[]) => ToolDefinition[]
  /** 执行模式：auto=自动(仅破坏性确认) | confirm-all=全部确认 | plan-first=先计划后执行 */
  executionMode?: ExecutionMode
  /** 工具执行上下文（workdir/sessionId/signal），注入到所有工具 */
  toolContext?: ToolContext
  /** 父 interaction span ID，用于将 loop 内的子 span 挂在同一棵调用链树下 */
  interactionSpanId?: string
  /** 持久回合账本 ID（由 Runtime 传入，用于步级工具执行落账与崩溃恢复分类） */
  turnId?: string
  /**
   * 覆盖默认 streamChat 实现，主要供 eval / 集成测试使用。
   * 传入时 loop 不调真实 LLM，而是走这个函数。
   * 前缀下划线提示：仅测试/eval 场景，勿在生产业务逻辑里使用。
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _streamChatOverride?: (options: any) => AsyncGenerator<any, any>
}

/** Agent 循环终止原因 */
export type TerminalReason =
  | 'completed'         // LLM 返回纯文本，正常结束
  | 'max_turns'         // 达到最大迭代次数
  | 'aborted'           // 被 AbortSignal 取消
  | 'prompt_too_long'   // 413 压缩后仍超限
  | 'model_error'       // LLM 调用不可恢复错误
  | 'output_truncated'  // LLM 达到输出上限且没有产生可继续的内容或工具调用
  | 'too_many_denials'  // 拒绝次数超限（Deny-and-Continue 熔断，防无限撞墙）

export type AgentStreamEvent =
  | { type: 'text'; content: string }
  | { type: 'thinking'; content: string }
  | { type: 'tool_calls'; calls: ToolCall[] }
  | { type: 'tool_call_delta'; index: number; id?: string; name?: string; argumentsDelta: string }
  | { type: 'tool_start'; callId: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_end'; callId: string; name: string; result: string; isError?: boolean; generatedImages?: GeneratedImageReference[] }
  | { type: 'tool_confirm'; callId: string; name: string; args: Record<string, unknown> }
  | { type: 'usage'; promptTokens: number; completionTokens: number }
  | { type: 'error'; message: string; code?: string }
  | { type: 'execution_mode_changed'; mode: ExecutionMode; reason: string }
  | { type: 'process'; message: string }
  | {
      /** M29-G1：本轮注入 Prompt 的记忆引用（供 UI 芯片） */
      type: 'memory_citations'
      items: MemoryCitation[]
    }
  | {
      /** M4 compactMetadata 可观测事件 — 压缩发生后由 agentLoop yield */
      type: 'compact'
      level: 'L3_Collapse' | 'L4_AutoCompact'
      preTokens: number
      postTokens: number
      trigger: 'proactive' | 'reactive_413'
      usedLLM: boolean
    }
  | { type: 'done'; reason: TerminalReason }

// ── Companion 主角 ──

/** 设置页 / IPC 列表用的主角摘要 */
export interface RoleSummary {
  id: string
  name: string
  description: string
  avatarDataUrl?: string | null
  bannerDataUrl?: string | null
  themeColor?: string | null
  hasCustomAvatar?: boolean
  hasCustomBanner?: boolean
}

export interface CompanionRoleVisuals {
  roleId: string
  roleName: string
  avatarDataUrl?: string | null
  bannerDataUrl?: string | null
  themeColor?: string | null
  hasCustomAvatar?: boolean
  hasCustomBanner?: boolean
}

export interface CompanionAssetUpdatedEvent {
  roleId: string
  assetId: string
  kind?: string
}

/** @deprecated 使用 RoleSummary */
export type PersonaConfig = RoleSummary

/** 新增绑定页面已展示的角色；主进程必须核对，不能用当前角色替换过期归属。 */
export interface CompanionAssetCreateInput {
  roleId: string
  kind: string
  name: string
  payload?: Record<string, unknown>
}

export type MomentUserInteractionKind = 'like' | 'comment'

export interface MomentUserLikeView {
  id: string
  createdAt: number
}

export interface MomentUserCommentView {
  id: string
  actorName: string
  text: string
  createdAt: number
  source?: 'user' | 'protagonist' | 'cast'
  parentInteractionId?: string | null
  replyToActorName?: string | null
}

export interface AddMomentCommentOptions {
  parentInteractionId?: string | null
  replyToActorName?: string | null
  immediate?: boolean
  universeId?: string
}

export interface MomentSocialView {
  liked: boolean
  likeCount: number
  like?: MomentUserLikeView
  comments: MomentUserCommentView[]
  commentCount: number
}

export interface MomentListResult {
  roleId: string
  items: Array<{
    id: string
    roleId: string
    eventId: string
    publishedAt: number
    text: string
    meta: Record<string, unknown>
    imageIds?: string[]
  }>
  socialByMomentId: Record<string, MomentSocialView>
  relationshipStage?: 'stranger' | 'familiar' | 'rapport'
  visibilityDays?: number | null
  visibilityLabel?: string
}

/** 人物世界生活切片：由事件聚合动态和其产生的长期资产，供详情页按主角读取。 */
export interface CompanionLifeSlice {
  event: {
    id: string
    roleId: string
    scheduledAt: number
    status: 'planned' | 'published' | 'cancelled'
    type: string
    payload: Record<string, unknown>
    dayScriptId: string | null
  }
  moment: {
    id: string
    roleId: string
    eventId: string
    publishedAt: number
    text: string
    meta: Record<string, unknown>
  } | null
  assets: BackupLivingAsset[]
  links: CompanionEventLink[]
}

export interface CompanionEventLink {
  id: string
  eventId: string
  roleId: string
  targetType: string
  targetId: string
  relation: string
  metadata: Record<string, unknown>
  createdAt: number
}

export type MomentSocialMutationResult =
  | { ok: true; social: MomentSocialView }
  | { ok: false; error: string; code?: string }

/** 用户可创建、也可经备份往返的生活资产类型；createAsset 与 data-export 共用此白名单。 */
export const BACKUP_LIVING_ASSET_KINDS = [
  'wardrobe',
  'bookshelf',
  'culture',
  'home',
  'footprint',
  'furniture',
  'symbolic-item',
] as const

export type BackupLivingAssetKind = (typeof BACKUP_LIVING_ASSET_KINDS)[number]

export interface BackupLivingAsset {
  id: string
  roleId: string
  kind: string
  name: string
  payload: Record<string, unknown>
  acquiredAt: number
  sourceEventId: string | null
}

export interface BackupLivingAssetSeed {
  roleId: string
  kind: string
}

export interface DataExportStats {
  sessions: number
  memories: number
  livingAssets: number
}

export interface DataImportStats {
  sessions: number
  memories: number
  settings: number
  livingAssets: number
  livingAssetSeeds: number
}

// ── 记忆 ──

export type MemoryCategory = 'identity' | 'preference' | 'fact' | 'workflow' | 'voice' | 'feedback'

export interface MemoryEntry {
  id: string
  category: MemoryCategory
  content: string
  createdAt: number
  updatedAt: number
  /**
   * 归属主角（主要给 feedback 分桶，防反思串味）。
   * 空字符串 = 未分桶（旧数据或全局类记忆）。
   */
  roleId?: string
  provenance?: import('./content-integrity').ContentProvenance
}

// ── 后台任务（M11 任务生命周期）──

/**
 * 后台任务类型。
 * 这些任务在主对话结束后异步执行，产出注入 M5 记忆系统。
 */
export type TaskType =
  | 'profile-extract'    // 用户画像提取（→ SQLite + 向量库）
  | 'smart-title'        // 智能标题生成
  | 'vector-index-user'  // 用户消息向量索引
  | 'persona-reflection' // 活跃主角 MUTABLE 低频反思（成长核）

/** 后台任务五态状态机 */
export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

/** 长任务断点（M09）：重试/恢复时可续接的轻量状态 */
export interface TaskCheckpoint {
  step?: number
  label?: string
  payload?: Record<string, unknown>
  updatedAt: number
}

/** 可通过 IPC 查询的任务摘要（不含 fn） */
export interface BackgroundTaskInfo {
  id: string
  name: TaskType
  sessionId: string
  status: TaskStatus
  /** Renderer 已确认接收完成/失败通知，发送尝试本身不能置位。 */
  notified: boolean
  createdAt: number
  updatedAt: number
  error?: string
  /** 已重试次数（指数退避，最多 MAX_RETRIES=3 次） */
  retryCount?: number
  nextRetryAt?: number
  /** 断点续接数据（JSON） */
  checkpoint?: TaskCheckpoint
}

/**
 * 任务生命周期事件，通过 `task:event` IPC 通道推送给渲染进程。
 * 渲染进程订阅后按 type 分发（可显示 Toast、更新状态 pill 等）。
 */
export type TaskLifecycleEvent =
  | { type: 'task:cancelled'; task: BackgroundTaskInfo }
  | { type: 'task:started';   task: BackgroundTaskInfo }
  | { type: 'task:completed'; task: BackgroundTaskInfo }
  | { type: 'task:failed';    task: BackgroundTaskInfo }

/** 会话种类：main=活跃主角主线；summon=名册召唤（装载对方 Pack，不启生活世界） */
export type SessionKind = 'main' | 'summon' | 'workspace'

export interface ChatSession {
  id: string
  messages: ChatMessage[]
  createdAt: number
  /** 创建时绑定的角色 id，中途不可改 */
  roleId: string
  /** 缺省视为 main（旧数据迁移后默认 main） */
  sessionKind?: SessionKind
  /** 依附的主会话 id（例如 workspace 会话绑定的 parentSessionId） */
  parentSessionId?: string
}

// ── Skill 系统 ──

export interface SkillFrontmatter {
  name: string
  description: string
  author?: string
  when_to_use?: string
  allowed_tools?: string[]
  disable_model_invocation?: boolean
  version?: string
}

export type SkillValidationSeverity = 'error' | 'warning'

export interface SkillInfo extends SkillFrontmatter {
  source: 'builtin' | 'user'
  enabled: boolean
}

export type SkillEnabledResult = { success: true; enabled: boolean } | { success: false; error: string }

export interface SkillValidationIssue {
  severity: SkillValidationSeverity
  code: string
  field?: string
  message: string
}

export interface SkillValidationResult {
  valid: boolean
  issues: SkillValidationIssue[]
  name?: string
  meta?: SkillFrontmatter
}

export interface SkillVersionInfo {
  version: number
  createdAt: number
  current: boolean
}

export interface SkillActivationTrace {
  name: string
  toolName: string
  source: 'builtin' | 'user'
  version: string
  fingerprint: string
  reason?: string
  activatedAt: number
}

export interface SkillDefinition {
  /** Frontmatter 元数据 */
  meta: SkillFrontmatter
  /** Skill 正文（Markdown） */
  body: string
  /** 文件路径 */
  filePath: string
  /** 来源：内置 / 用户 */
  source: 'builtin' | 'user'
}

export interface CompanionContactPerson { id: string; name: string; introduction: string; avatarSrc?: string }
export interface CompanionContactRelation {
  ownerRoleId: string; personId: string; relationType: string; summary: string
}
export interface CompanionContactExperience {
  id: string; ownerRoleId: string; personId: string; occurredAt: number;
  title: string; story: string; eventId: string;
  references: Array<{ kind: 'moment' | 'trip'; targetId: string }>
}
export interface CompanionContactsData {
  roleId: string; people: CompanionContactPerson[];
  relations: CompanionContactRelation[]; experiences: CompanionContactExperience[]
}

export interface CompanionWardrobeChangeInput { roleId: string; assetId: string; expectedVersion: number }
export type CompanionWardrobeChangeResult =
  | { ok: true; asset: { id: string; roleId: string; kind: string; name: string; payload: Record<string, unknown>; acquiredAt: number; sourceEventId: string | null } }
  | { ok: false; code: 'INVALID' | 'ROLE_MISMATCH' | 'NOT_FOUND'; error: string }

export interface CompanionTodayTimelineSlot {
  hour: number
  minute: number
  timeStr: string
  activity: string
  mood: string
  location: string
  type: 'moment' | 'activity'
  status: 'past' | 'current' | 'upcoming'
  scheduledAt: number
  eventId?: string
  momentId?: string
}

export interface CompanionTodayTimeline {
  roleId: string
  date: string
  theme: string
  slots: CompanionTodayTimelineSlot[]
  currentSlotIndex: number
}

export interface CompanionTimelineUpdateEvent {
  roleId: string
  now: number
}

export type CompanionLifeResonanceKind = 'culture_wish' | 'day_activity_wish' | 'travel_wish' | 'cuisine_wish'

export interface CompanionLifeResonance {
  id: string
  roleId: string
  sessionId: string
  kind: CompanionLifeResonanceKind
  title: string
  targetName: string
  userQuote: string
  reason: string
  cultureType?: 'reading' | 'film' | 'music' | null
  status: 'active' | 'absorbed_in_script' | 'fulfilled' | 'completed' | 'archived'
  createdAt: number
  absorbedAt: number | null
  completedAt?: number | null
  feedbackText?: string | null
  feedbackDeliveredAt?: number | null
  assetId: string | null
}

export interface CompanionResonanceCompletedEvent {
  roleId: string
  resonance: CompanionLifeResonance
  reviewText: string
  feedbackText: string
  message: string
}

export type SpontaneousImpulseTopicKind = 'activity' | 'vitals' | 'casual' | 'adventure'

export interface CompanionSpontaneousImpulseRecord {
  id: string
  roleId: string
  sessionId: string
  messageId: string
  impulseText: string
  topicKind: SpontaneousImpulseTopicKind
  contextHint: string
  createdAt: number
}

export interface SpontaneousImpulseEvent {
  roleId: string
  sessionId: string
  messageId: string
  impulseText: string
  topicKind: SpontaneousImpulseTopicKind
  contextHint: string
  toastMessage: string
  timestamp: number
}

export interface CompanionInnerThoughtRecord {
  id: string
  roleId: string
  title: string
  content: string
  mood?: string
  weather?: string
  location?: string
  activity?: string
  isFavorite?: boolean
  createdAt: number
  thoughtType?: 'general' | 'nightly_reflection'
  epiphany?: string
  provenance?: import('./content-integrity').ContentProvenance
}

export interface CompanionNostalgiaItem {
  text: string
  sourceKind: 'memory_feedback' | 'keepsake' | 'epiphany'
  timestamp?: number
}

export interface CompanionKeepsakeRecord {
  id: string
  roleId: string
  name: string
  description: string
  lore: string
  giftMessage: string
  giftReason: string
  iconName: string
  imageUrl?: string
  acquiredAt: number
}

export interface CompanionKeepsakeGiftEvent {
  roleId: string
  keepsake: CompanionKeepsakeRecord
  giftMessage: string
  toastTitle: string
  timestamp: number
}

export interface CompanionAutonomousDressingRecord {
  id: string
  roleId: string
  assetId: string
  outfitName: string
  triggerReason: string
  outfitVersion: number
  createdAt: number
}

export interface CompanionTravelProgressionRecord {
  id: string
  roleId: string
  tripId: string
  stopId: string
  stopName: string
  stopDate: string
  story: string
  triggerReason: string
  createdAt: number
}

export interface CompanionTravelProgressedEvent {
  roleId: string
  tripId: string
  tripTitle: string
  stop: {
    id: string
    name: string
    date: string
    story: string
  }
  toastTitle: string
  timestamp: number
}

export interface CoDecisionOption {
  id: string
  label: string
  desc?: string
  impactHint?: string
}

export interface CompanionCoDecisionRecord {
  id: string
  roleId: string
  title: string
  dilemma: string
  options: CoDecisionOption[]
  status: 'pending' | 'resolved' | 'expired'
  selectedOptionId?: string
  selectedOptionLabel?: string
  companionReaction?: string
  createdAt: number
  resolvedAt?: number
  absorbedInScript?: boolean
}

export interface CompanionCoDecisionEvent {
  roleId: string
  decision: CompanionCoDecisionRecord
}

export type VulnerabilityMoodState = 'melancholy' | 'exhausted' | 'anxious' | 'nostalgic' | 'doubt'

export interface CompanionVulnerabilityRecord {
  id: string
  roleId: string
  title: string
  moodState: VulnerabilityMoodState
  triggerContext: string
  vulnerabilityText: string
  comfortPromptHint?: string
  status: 'active' | 'comforted' | 'faded'
  comfortText?: string
  companionReaction?: string
  createdAt: number
  comfortedAt?: number
}

export interface CompanionVulnerabilityEvent {
  roleId: string
  vulnerability: CompanionVulnerabilityRecord
}

export type GiftCategory = 'food' | 'collectible' | 'practical' | 'emotional'

export interface CompanionGiftItem {
  key: string
  name: string
  category: GiftCategory
  iconName: string
  description: string
  vitalsBuff?: {
    satiety?: number
    mood?: number
    energy?: number
  }
  roleAffinity?: Record<string, 'favorite' | 'liked' | 'neutral'>
}

export interface CompanionGiftRecord {
  id: string
  roleId: string
  giftKey: string
  giftName: string
  category: GiftCategory
  giverName?: string
  userNote?: string
  companionReaction: string
  imageUrl?: string
  createdAt: number
  vitalsBuff?: {
    satiety?: number
    mood?: number
    energy?: number
  }
}

export interface CompanionGiftEvent {
  roleId: string
  gift: CompanionGiftRecord
}

export interface EventCausalityLink {
  trigger: 'vitals_exhaustion' | 'vulnerability' | 'co_decision' | 'manual'
  reason: string
  previousActivity?: string
  at: number
}

export type HostCareKind = 'fatigue_break' | 'late_night_sleep' | 'welcome_back'

export interface HostCareEvent {
  kind: HostCareKind
  title: string
  message: string
  suggestedAction?: string
  continuousActiveMinutes: number
  triggeredAt: number
}

export interface HostPresenceStatus {
  continuousActiveMinutes: number
  idleSeconds: number
  isLateNight: boolean
  isFocusSession: boolean
}

export interface ReplanResult {
  ok: boolean
  roleId: string
  replannedCount: number
  trigger: string
  reason: string
  adjustedSlots: Array<{
    eventId: string
    hour: number
    minute: number
    activity: string
    mood: string
    location?: string
  }>
}

export type HostCareTriggerInput = 'fatigue_break' | 'late_night_sleep' | 'welcome_back'

export interface ProjectFilePreviewSheetCellStyle {
  bold?: boolean
  italic?: boolean
  color?: string
  bgColor?: string
  align?: 'left' | 'center' | 'right'
  vAlign?: 'top' | 'middle' | 'bottom'
  isFormula?: boolean
  formula?: string
}

export interface ProjectFilePreviewSheetMerge {
  /** 0 起始起止坐标 */
  startRow: number
  startCol: number
  endRow: number
  endCol: number
}

export interface ProjectFilePreviewSheet {
  name: string
  rows: string[][]
  colWidths?: number[]
  merges?: ProjectFilePreviewSheetMerge[]
  /** 稀疏单元格样式映射，键为 `${row}:${col}`（0 起始） */
  cellStyles?: Record<string, ProjectFilePreviewSheetCellStyle>
  editable?: boolean
  truncatedRows?: boolean
  truncatedCols?: boolean
  totalRows?: number
  totalCols?: number
}

export interface SpreadsheetCellEditInput {
  sheetIndex: number
  sheetName: string
  row: number
  col: number
  value: string
}

export type ProjectSaveSpreadsheetResult =
  | { ok: true; mtimeMs: number; sheets: ProjectFilePreviewSheet[] }
  | { ok: false; code?: 'CONFLICT' | 'LOCKED' | 'UNSUPPORTED' | 'INVALID' | 'ERROR'; error: string; currentMtimeMs?: number }

export type ProjectWriteFileResult =
  | { ok: true; mtimeMs: number; size: number }
  | { ok: false; code?: 'CONFLICT' | 'LOCKED' | 'INVALID' | 'ERROR'; error: string; currentMtimeMs?: number }

export type ProjectConvertOfficePdfResult =
  | { ok: true; pdfBase64: string; converter: 'wps' | 'office' | 'libreoffice' }
  | { ok: false; error: string }

export interface ProjectFileChangedEvent {
  filePath: string
  mtimeMs: number
}

export interface ProjectFilePreviewPdfPage {
  pageNumber: number
  imageUrl?: string
  fallbackText?: string
}

export interface ProjectFilePreviewPptxSlide {
  slideNumber: number
  title: string
  bullets: string[]
  notes?: string
}

export interface ProjectReadFileResult {
  kind?: 'text' | 'image' | 'spreadsheet' | 'docx' | 'pdf' | 'pptx' | 'unsupported'
  content?: string
  dataUrl?: string
  mimeType?: string
  languageHint?: string
  sheets?: ProjectFilePreviewSheet[]
  html?: string
  docxBase64?: string
  notices?: string[]
  pages?: ProjectFilePreviewPdfPage[]
  pdfBase64?: string
  slides?: ProjectFilePreviewPptxSlide[]
  mtimeMs?: number
  nativePdfAvailable?: boolean
  reason?: string
  size?: number
  error?: string
}

// ── 本地存储与缓存清理 ──

export type StorageCleanupCategory = 'llm_debug_logs' | 'diagnostic_history' | 'asset_usage'

export interface StorageCategoryStat {
  id: StorageCleanupCategory
  label: string
  description: string
  count: number
  estimatedBytes: number
}

export interface StorageOverview {
  databaseBytes: number
  cleanableBytes: number
  categories: StorageCategoryStat[]
  updatedAt: number
}

export interface StorageCleanupResult {
  ok: boolean
  clearedCategories: StorageCleanupCategory[]
  deletedRows: number
  freedBytes: number
  databaseBytesAfter: number
  error?: string
}

// ── 主进程统一应用内高风险确认 ──

export type InAppConfirmTone = 'warning' | 'danger' | 'accent'

export interface InAppConfirmRequest {
  requestId: string
  title: string
  message: string
  detail?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: InAppConfirmTone
}

export * from './eval-types'
