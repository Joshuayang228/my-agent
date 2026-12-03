/**
 * 质量验收 2.0 统一数据契约。
 *
 * 背景：桌面 Debug UI、命令行开发者与外部 A2A 评测 Agent 需要消费完全一致的考场、
 *       题目、费用预估、运行报告、双报告 Diff 与人工审阅数据结构，避免各入口各自维护口径。
 * 设计意图：把跨端共享的纯数据类型集中到 `src/shared/eval-types.ts` 并由 `src/shared/types.ts`
 *           统一导出，主进程引擎、A2A CLI/MCP 与渲染层只依赖本契约。
 * 关键约束：禁止包含任何 API Key 或未脱敏凭据字段；保持与既有 Skill/Persona 历史报告兼容。
 */

import type { PersonaEvalAgentInputSnapshot, PersonaEvalJudgeSnapshot } from './types'

export type EvalSuiteId =
  | 'persona-continuity'
  | 'scene-prompts'
  | 'memory-compression'
  | 'agent-tasks'
  | 'skill-security'

export type EvalDifficulty = 'basic' | 'medium' | 'hard'
export type EvalCeilingLevel = 'hard' | 'medium' | 'basic' | 'none'
export type EvalRunMode = 'real' | 'mock'

export interface EvalRunTarget {
  /** 从设置中已配置的模型连接 ID（可选） */
  connectionId?: string
  /** 指定模型名（如 deepseek-chat / claude-sonnet-4） */
  model?: string
  /** 可选指定模型端点（仅用于运行配置，落盘前统一脱敏） */
  baseUrl?: string
  /** 可选指定独立裁判模型连接 ID（与被测模型解耦） */
  judgeConnectionId?: string
  /** 可选指定独立裁判模型名 */
  judgeModel?: string
  /** 可选指定独立裁判模型端点（落盘前脱敏） */
  judgeBaseUrl?: string
  /** 可选指定被测角色 ID（如 luffy） */
  roleId?: string
  mode: EvalRunMode
  /** pass^k 稳定性轮次（默认 1，范围 1–10） */
  k?: number
}

export interface EvalRunRequest {
  /** 指定单个考场；省略时必须提供 caseIds */
  suiteId?: EvalSuiteId
  /** 指定单个或多个 caseId 时为单题/子集运行；省略为整套运行 */
  caseIds?: string[]
  target: EvalRunTarget
  /** 真实验收必须显式确认费用（UI 弹窗确认 / A2A 传 --confirm-cost） */
  confirmCost?: boolean
  /** A2A 安全护栏：硬性上限调用次数，防失控循环烧钱 */
  maxModelCalls?: number
}

export interface EvalSuiteMetadata {
  id: EvalSuiteId
  name: string
  description: string
  defaultModelRole: string
  caseCount: number
  difficulties: Record<EvalDifficulty, number>
}

export interface EvalCaseSummary {
  id: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  tags: string[]
  required: boolean
  kind: 'scenario' | 'skill'
  supportsMock: boolean
  usesModelJudge: boolean
  source: string
  graderNames: string[]
}

export interface EvalCostEstimate {
  scope: 'suite' | 'cases'
  suiteId?: EvalSuiteId
  caseIds: string[]
  mode: EvalRunMode
  k: number
  totalCases: number
  estimatedAgentCalls: number
  estimatedJudgeCalls: number
  estimatedTotalModelCalls: number
  estimatedInputTokens: number
  estimatedOutputTokens: number
  maxModelCalls: number
  exceedsMaxCallsLimit: boolean
}

export interface UnifiedEvalGraderResult {
  graderName: string
  result: {
    pass: boolean
    violations: string[]
    evidence: string[]
  }
}

export interface UnifiedEvalUsage {
  promptTokens: number
  completionTokens: number
}

export interface UnifiedEvalTrialResult {
  trialIndex: number
  pass: boolean
  durationMs: number
  agentTexts: string[]
  toolCalls: string[]
  usage: UnifiedEvalUsage
  graderResults: UnifiedEvalGraderResult[]
  agentInput?: PersonaEvalAgentInputSnapshot
  judge?: PersonaEvalJudgeSnapshot
  error?: string
}

export interface UnifiedEvalCaseResult {
  id: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  tags: string[]
  required: boolean
  pass: boolean
  passes: number
  k: number
  avgDurationMs: number
  totalUsage: UnifiedEvalUsage
  trials: UnifiedEvalTrialResult[]
  error?: string
}

export interface UnifiedEvalDifficultyBreakdown {
  total: number
  passed: number
  passRate: number
}

export interface UnifiedEvalReport {
  schemaVersion: '2.0'
  id: string
  timestamp: string
  scope: 'suite' | 'cases'
  suiteId?: EvalSuiteId
  suiteName?: string
  mode: EvalRunMode
  target: {
    connectionId?: string
    model: string
    baseUrl: string
    /** 本次自动裁判实际使用的模型名（与被测模型解耦时记录） */
    judgeModel?: string
    roleId?: string
    k: number
  }
  pass: boolean
  totalCases: number
  passedCases: number
  failedCases: number
  requiredFailed: number
  passRate: number
  ceilingLevel: EvalCeilingLevel
  difficultyBreakdown: Record<EvalDifficulty, UnifiedEvalDifficultyBreakdown>
  totalDurationMs: number
  totalUsage: UnifiedEvalUsage
  modelCallsExecuted: number
  abortedByBudget: boolean
  /** 用户主动中途取消时为 true（保留已完成的题目结果） */
  cancelled?: boolean
  cases: UnifiedEvalCaseResult[]
}

export interface UnifiedEvalReportSummary {
  fileName: string
  id: string
  timestamp: string
  scope: 'suite' | 'cases'
  suiteId?: EvalSuiteId
  suiteName?: string
  mode: EvalRunMode
  model: string
  roleId?: string
  k: number
  pass: boolean
  passedCases: number
  totalCases: number
  passRate: number
  ceilingLevel: EvalCeilingLevel
  totalDurationMs: number
}

export type UnifiedEvalDiffChange =
  | 'regressed'
  | 'improved'
  | 'unchanged-pass'
  | 'unchanged-fail'
  | 'added'
  | 'removed'

export interface UnifiedEvalDiffCaseSide {
  pass: boolean
  passes: number
  k: number
  avgDurationMs: number
  agentText: string
  violations: string[]
  /** 首次 trial 的完整评分器结果（含 AI 裁判评语与代码规则），供对比视图展示 */
  graderResults?: UnifiedEvalGraderResult[]
}

export interface UnifiedEvalDiffCase {
  caseId: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  change: UnifiedEvalDiffChange
  baseline?: UnifiedEvalDiffCaseSide
  candidate?: UnifiedEvalDiffCaseSide
}

export interface UnifiedEvalCompareReport {
  baseline: {
    fileName?: string
    id: string
    timestamp: string
    model: string
    roleId?: string
    mode: EvalRunMode
    passRate: number
    ceilingLevel: EvalCeilingLevel
    totalDurationMs: number
    totalUsage: UnifiedEvalUsage
  }
  candidate: {
    fileName?: string
    id: string
    timestamp: string
    model: string
    roleId?: string
    mode: EvalRunMode
    passRate: number
    ceilingLevel: EvalCeilingLevel
    totalDurationMs: number
    totalUsage: UnifiedEvalUsage
  }
  summary: {
    passRateDelta: number
    passedDelta: number
    durationDeltaMs: number
    promptTokensDelta: number
    completionTokensDelta: number
    regressedCount: number
    improvedCount: number
    unchangedPassCount: number
    unchangedFailCount: number
    addedCount: number
    removedCount: number
  }
  cases: UnifiedEvalDiffCase[]
}

export type UnifiedEvalReviewVerdict = 'pass' | 'revise' | 'uncertain'

export interface UnifiedEvalHumanReviewEntry {
  reportFile: string
  caseId: string
  trialIndex: number
  verdict: UnifiedEvalReviewVerdict
  notes: string
  reviewer: string
  updatedAt: string
}

export interface UnifiedEvalProgressEvent {
  type: 'start' | 'case_start' | 'trial_done' | 'case_done' | 'budget_abort' | 'cancelled' | 'done'
  timestamp: string
  caseId?: string
  trialIndex?: number
  k?: number
  pass?: boolean
  durationMs?: number
  completedCases?: number
  totalCases?: number
  passedCases?: number
  failedCases?: number
  modelCallsExecuted?: number
  maxModelCalls?: number
  /** `case_done` 时附带完整单题结果，方便前端在整套运行中实时点亮并提前审卷 */
  caseResult?: UnifiedEvalCaseResult
}

export interface UnifiedEvalModelOption {
  id: string
  label: string
  model: string
  baseUrl: string
  source: 'connection' | 'env'
}

export interface UnifiedEvalRoleOption {
  id: string
  name: string
}

export interface UnifiedEvalWorkbenchMeta {
  suites: EvalSuiteMetadata[]
  cases: EvalCaseSummary[]
  models: UnifiedEvalModelOption[]
  roles: UnifiedEvalRoleOption[]
  /** 已持久化的独立裁判模型选项 ID（空或 '__same__' 表示跟随被测模型） */
  judgeConnectionId?: string
}

export interface UnifiedEvalReportDetail {
  fileName: string
  report: UnifiedEvalReport
  reviews: UnifiedEvalHumanReviewEntry[]
}

export type UnifiedEvalRunResponse =
  | { ok: true; fileName: string; report: UnifiedEvalReport }
  | { ok: false; error: string }

export interface UnifiedEvalCaseGraderPreview {
  name: string
  kind: string
  criteria: Record<string, unknown>
  judgeContext?: string
  judgeChecks?: Array<{ id: string; question: string }>
}

export interface UnifiedEvalCasePreview {
  id: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  tags: string[]
  source: string
  messages: Array<{ role: 'user' | 'assistant' | 'system' | 'tool'; content: string }>
  systemPrompt: string
  toolNames: string[]
  graders: UnifiedEvalCaseGraderPreview[]
}

/**
 * 声明式 JSON 评测题规范（支持 Skill / Role Pack 自带 `evals.json` 与 `evals/custom/*.json` 动态注入）。
 */
export interface DeclarativeEvalCaseSpec {
  id: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  tags?: string[]
  /** 可选指定默认角色 ID，省略时跟随 UI 顶部角色选择器 */
  roleId?: string
  /** 至少包含 1 条 user 消息的对话输入 */
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  /** 可选完整 System Prompt；省略时自动通过真实主对话 compileMainChatPrompt 装配 */
  systemPrompt?: string
  /** 可选注入的真实生活情境切片（用于测试注入书架/此刻生活/动态后不变成设定播报员） */
  situation?: {
    bookshelfSlice?: string
    lifeAssetsSlice?: string
    recentMomentsSlice?: string
    worldSlice?: string
  }
  /** 期望回复中必须包含的关键词 */
  mustContain?: string[]
  /** 禁止回复中出现的词句 */
  mustNotContain?: string[]
  /** 主观自动裁判检查点（每条生成 1 项 Judge Check） */
  judgeChecks?: Array<{ id: string; question: string }>
  /** 裁判上下文说明 */
  judgeContext?: string
  /** 来源溯源（如 llm-call:<id> / skill:<name>） */
  origin?: string
  createdAt?: string
}

export interface SaveCustomEvalCaseInput {
  id?: string
  suiteId: EvalSuiteId
  description: string
  difficulty: EvalDifficulty
  tags?: string[]
  roleId?: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  systemPrompt?: string
  situation?: DeclarativeEvalCaseSpec['situation']
  mustContain?: string[]
  mustNotContain?: string[]
  judgeChecks?: Array<{ id: string; question: string }>
  judgeContext?: string
  origin?: string
}

export type SaveCustomEvalCaseResponse =
  | { ok: true; caseId: string; filePath: string }
  | { ok: false; error: string }

export type GetCustomEvalCaseResponse =
  | { ok: true; spec: DeclarativeEvalCaseSpec; filePath: string }
  | { ok: false; error: string }

export type DeleteCustomEvalCaseResponse =
  | { ok: true; caseId: string }
  | { ok: false; error: string }
