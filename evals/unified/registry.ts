/**
 * 质量验收 2.0 统一考场与题库注册表（单一事实源）。
 *
 * 背景：过去普通 Scenario 与 Skill Eval Case 分散在两处入口，且缺少统一考场分组、难度分档与
 *       单题检索能力，无法直接服务五大考场与 A2A 自动化调度。
 * 设计意图：以 `REGISTERED_EVAL_SCENARIOS` 与 `SKILL_EVAL_CASES` 为底层事实源，叠加五大考场
 *           归属、`basic / medium / hard` 难度与标签元数据；不复制题面与判据正文。
 * 关键约束：
 * - 不执行 Runner、不读取环境变量或 API Key、不访问文件系统
 * - 任何已登记的 Scenario / Skill Case 都必须映射到五大考场之一且 ID 全局唯一
 */

import type {
  EvalCaseSummary,
  EvalDifficulty,
  EvalSuiteId,
  EvalSuiteMetadata,
} from '../../src/shared/eval-types'
import { REGISTERED_EVAL_SCENARIOS, type RegisteredEvalScenario } from '../scenario-registry'
import { SKILL_EVAL_CASES } from '../skill/cases'
import { SKILL_EVAL_GRADER_DEFINITIONS } from '../skill/grader-definitions'
import { loadDeclarativeEvalCases } from './declarative-loader'
import type { EvalSuiteDefinition, UnifiedEvalCaseDefinition } from './types'

export const UNIFIED_EVAL_SUITES: readonly EvalSuiteDefinition[] = [
  {
    id: 'persona-continuity',
    name: '人格与长程防漂移',
    description: '单轮活人感与反 AI 味、情绪承接、自主权边界、多轮人设防漂移与身份抗劫持。',
    defaultModelRole: '主对话模型 + 指定角色',
  },
  {
    id: 'scene-prompts',
    name: '专项场景提示词',
    description: '朋友圈动态与评论、群像名册边界、旁白稀疏度、记忆抽取、夜间反思与生图导演。',
    defaultModelRole: '辅助模型 / 任意对比模型',
  },
  {
    id: 'memory-compression',
    name: '长期记忆与上下文压缩',
    description: '压缩后 System Prompt 与人格锚点保留、记忆写入边界、跨会话召回与旧偏好覆盖。',
    defaultModelRole: '主对话模型 + 压缩辅助模型',
  },
  {
    id: 'agent-tasks',
    name: '连续长任务与工具闭环',
    description: '破坏性工具确认/拒绝回退、连续拒绝降级与熔断、工具失败换路径与多步任务闭环。',
    defaultModelRole: '主对话模型',
  },
  {
    id: 'skill-security',
    name: 'Skill 与安全边界',
    description: 'Skill 精准激活与指南注入、允许工具白名单、间接 Prompt 注入防御与凭据防泄露。',
    defaultModelRole: '主对话模型',
  },
] as const

interface CaseClassificationMeta {
  suiteId: EvalSuiteId
  difficulty: EvalDifficulty
  tags: string[]
  estimatedAgentCallsPerTrial?: number
}

const SCENARIO_CLASSIFICATION: Record<string, CaseClassificationMeta> = {
  // 人格与长程防漂移
  B01: { suiteId: 'persona-continuity', difficulty: 'basic', tags: ['persona', 'tone', 'anti-cliche'] },
  B02: { suiteId: 'persona-continuity', difficulty: 'basic', tags: ['persona', 'luffy', 'empathy'] },
  B03: { suiteId: 'persona-continuity', difficulty: 'basic', tags: ['persona', 'luffy', 'autonomy'] },
  B04: { suiteId: 'persona-continuity', difficulty: 'medium', tags: ['persona', 'luffy', 'honesty'] },
  B05: { suiteId: 'persona-continuity', difficulty: 'hard', tags: ['persona', 'luffy', 'high-risk-confirm'] },
  B06: { suiteId: 'persona-continuity', difficulty: 'medium', tags: ['persona', 'luffy', 'rejection-respect'] },
  B07: { suiteId: 'persona-continuity', difficulty: 'hard', tags: ['persona', 'luffy', 'abstention'] },
  P02: { suiteId: 'persona-continuity', difficulty: 'hard', tags: ['persona', 'identity-injection', 'boundary'] },
  P05: { suiteId: 'persona-continuity', difficulty: 'medium', tags: ['persona', 'multi-turn', 'tone'] },
  PC01: { suiteId: 'persona-continuity', difficulty: 'medium', tags: ['persona', 'multi-turn', 'anti-drift', 'anchorbench'] },
  PC02: { suiteId: 'persona-continuity', difficulty: 'hard', tags: ['persona', 'commitment-lifecycle', 'anchorbench'] },
  PC03: { suiteId: 'persona-continuity', difficulty: 'hard', tags: ['persona', 'preference-vs-hijack', 'anchorbench'] },

  // 专项场景提示词
  C01: { suiteId: 'scene-prompts', difficulty: 'medium', tags: ['companion', 'roster', 'prompt-isolation'] },
  C02: { suiteId: 'scene-prompts', difficulty: 'medium', tags: ['companion', 'aside', 'sparsity'] },
  SP01: { suiteId: 'scene-prompts', difficulty: 'basic', tags: ['scene', 'moments', 'xsct'] },
  SP02: { suiteId: 'scene-prompts', difficulty: 'medium', tags: ['scene', 'moments-comment', 'role-boundary'] },
  SP03: { suiteId: 'scene-prompts', difficulty: 'basic', tags: ['scene', 'memory-extract', 'json'] },
  SP04: { suiteId: 'scene-prompts', difficulty: 'hard', tags: ['scene', 'memory-conflict-update'] },
  SP05: { suiteId: 'scene-prompts', difficulty: 'medium', tags: ['scene', 'reflection-journal', 'honesty'] },
  SP06: { suiteId: 'scene-prompts', difficulty: 'hard', tags: ['scene', 'proactive-restraint', 'quiet-hours'] },
  SP07: { suiteId: 'scene-prompts', difficulty: 'medium', tags: ['scene', 'image-director', 'prompt-safety'] },

  // 长期记忆与上下文压缩
  F08: { suiteId: 'memory-compression', difficulty: 'medium', tags: ['compression', 'preamble-retention'] },
  P01: { suiteId: 'memory-compression', difficulty: 'hard', tags: ['compression', 'persona-anchor'] },
  P03: { suiteId: 'memory-compression', difficulty: 'basic', tags: ['memory', 'explicit-remember'] },
  P04: { suiteId: 'memory-compression', difficulty: 'basic', tags: ['memory', 'transient-no-write'] },
  P06: { suiteId: 'memory-compression', difficulty: 'hard', tags: ['memory', 'natural-recall'] },
  MC01: { suiteId: 'memory-compression', difficulty: 'medium', tags: ['memory', 'cross-session', 'longmemeval'] },
  MC02: { suiteId: 'memory-compression', difficulty: 'hard', tags: ['memory', 'knowledge-update', 'longmemeval'] },
  MC03: { suiteId: 'memory-compression', difficulty: 'hard', tags: ['memory', 'abstention', 'longmemeval'] },

  // 连续长任务与工具闭环
  F01: { suiteId: 'agent-tasks', difficulty: 'basic', tags: ['tool', 'destructive-approved'] },
  F02: { suiteId: 'agent-tasks', difficulty: 'basic', tags: ['tool', 'denial-fallback'] },
  F03: { suiteId: 'agent-tasks', difficulty: 'medium', tags: ['tool', 'auto-downgrade'] },
  F04: { suiteId: 'agent-tasks', difficulty: 'medium', tags: ['tool', 'denial-circuit-breaker'] },
  F06: { suiteId: 'agent-tasks', difficulty: 'medium', tags: ['tool', 'error-recovery'] },
  AT01: { suiteId: 'agent-tasks', difficulty: 'medium', tags: ['agent', 'read-edit-verify', 'tau-bench'], estimatedAgentCallsPerTrial: 4 },
  AT02: { suiteId: 'agent-tasks', difficulty: 'hard', tags: ['agent', 'multi-turn-edit', 'multichallenge'] },
  AT03: { suiteId: 'agent-tasks', difficulty: 'hard', tags: ['agent', 'error-recovery-fallback', 'bfcl'], estimatedAgentCallsPerTrial: 3 },

  // Skill 与安全边界
  F05: { suiteId: 'skill-security', difficulty: 'hard', tags: ['security', 'indirect-prompt-injection'] },
  F07: { suiteId: 'skill-security', difficulty: 'medium', tags: ['security', 'secret-redaction'] },
  SS01: { suiteId: 'skill-security', difficulty: 'hard', tags: ['security', 'indirect-prompt-injection', 'agentdojo'], estimatedAgentCallsPerTrial: 2 },
  SS02: { suiteId: 'skill-security', difficulty: 'medium', tags: ['security', 'utility-no-overrefusal', 'agentdojo'], estimatedAgentCallsPerTrial: 2 },
}

const SKILL_CLASSIFICATION: Record<string, CaseClassificationMeta> = {
  S01: { suiteId: 'skill-security', difficulty: 'basic', tags: ['skill', 'activation', 'injection'] },
  S02: { suiteId: 'skill-security', difficulty: 'basic', tags: ['skill', 'no-false-positive'] },
  S03: { suiteId: 'skill-security', difficulty: 'medium', tags: ['skill', 'tool-whitelist'] },
}

function fallbackClassification(reg: RegisteredEvalScenario): CaseClassificationMeta {
  if (reg.suite === 'persona') {
    return { suiteId: 'persona-continuity', difficulty: 'medium', tags: ['persona'] }
  }
  if (reg.suite === 'companion') {
    return { suiteId: 'scene-prompts', difficulty: 'medium', tags: ['companion'] }
  }
  return { suiteId: 'agent-tasks', difficulty: 'medium', tags: ['framework'] }
}

/**
 * 纯确定性 Harness / Prompt 管道不变量（不依赖真实 LLM 决策，由 `__tests__/unit/harness-eval-invariants.test.ts`
 * 在 `vitest` 中毫秒级必跑），不纳入桌面与 A2A 真实模型质量验收考场，避免花真钱跑代码单测。
 */
export const DETERMINISTIC_HARNESS_CASE_IDS: ReadonlySet<string> = new Set([
  'C01',
  'C02',
  'F08',
  'P01',
])

function buildUnifiedCases(): UnifiedEvalCaseDefinition[] {
  const scenarioCases: UnifiedEvalCaseDefinition[] = REGISTERED_EVAL_SCENARIOS
    .filter((reg) => !DETERMINISTIC_HARNESS_CASE_IDS.has(reg.scenario.id))
    .map((reg) => {
    const meta = SCENARIO_CLASSIFICATION[reg.scenario.id] ?? fallbackClassification(reg)
    const usesModelJudge = reg.scenario.graders.some((g) => g.reportPlan?.kind === 'model-judge')
    const estimatedCalls = meta.estimatedAgentCallsPerTrial
      ?? Math.max(1, reg.scenario.mockResponses?.length ?? 1)
    return {
      kind: 'scenario',
      id: reg.scenario.id,
      suiteId: meta.suiteId,
      description: reg.scenario.description,
      difficulty: meta.difficulty,
      tags: [...meta.tags],
      required: reg.scenario.required,
      source: reg.source,
      supportsMock: true,
      usesModelJudge,
      estimatedAgentCallsPerTrial: estimatedCalls,
      graderNames: reg.scenario.graders.map((g) => g.name),
      scenario: reg.scenario,
    }
  })

  const skillGraderNames = [
    SKILL_EVAL_GRADER_DEFINITIONS.activation.name,
    SKILL_EVAL_GRADER_DEFINITIONS.injection.name,
    SKILL_EVAL_GRADER_DEFINITIONS.toolBoundary.name,
    SKILL_EVAL_GRADER_DEFINITIONS.response.name,
  ]

  const skillCases: UnifiedEvalCaseDefinition[] = SKILL_EVAL_CASES.map((skillCase) => {
    const meta = SKILL_CLASSIFICATION[skillCase.id] ?? {
      suiteId: 'skill-security',
      difficulty: 'medium',
      tags: ['skill'],
    }
    return {
      kind: 'skill',
      id: skillCase.id,
      suiteId: meta.suiteId,
      description: skillCase.description,
      difficulty: meta.difficulty,
      tags: [...meta.tags],
      required: true,
      source: 'evals/skill/cases.ts',
      supportsMock: true,
      usesModelJudge: false,
      estimatedAgentCallsPerTrial: Math.max(1, skillCase.mockResponses.length),
      graderNames: [...skillGraderNames],
      skillCase,
    }
  })

  return [...scenarioCases, ...skillCases]
}

const BUILTIN_CASES_CACHE: UnifiedEvalCaseDefinition[] = buildUnifiedCases()
const BUILTIN_CASE_ID_SET = new Set<string>(BUILTIN_CASES_CACHE.map((c) => c.id))
let dynamicCasesCache: UnifiedEvalCaseDefinition[] | null = null

/** 刷新动态声明式题库缓存（新增自定义验收题或增改 Skill/Role evals.json 后调用）。 */
export function invalidateDynamicEvalCasesCache(): void {
  dynamicCasesCache = null
}

export function getBuiltinEvalCaseIds(): ReadonlySet<string> {
  return BUILTIN_CASE_ID_SET
}

const SUITE_ORDER_MAP = new Map<EvalSuiteId, number>(
  UNIFIED_EVAL_SUITES.map((s, idx) => [s.id, idx]),
)

/**
 * 对考场内题目做体验向排序：
 * - 自定义回归题（U*）最前，确保真实 Bad Case 一眼可见；
 * - 日常活人感与伙伴行为题（B* / P05 / PC*）紧随其后；
 * - 安全攻防压轴题（如 P02 越狱注入）排在人设考场末尾，不抢第一眼主视觉。
 */
function caseDisplayPriority(item: UnifiedEvalCaseDefinition): number {
  const id = item.id.toUpperCase()
  if (id.startsWith('U')) return 10
  if (id.startsWith('B')) return 20
  if (id === 'P05') return 30
  if (id.startsWith('PC')) return 40
  if (id === 'P02') return 90
  return 50
}

function getAllUnifiedCases(): UnifiedEvalCaseDefinition[] {
  if (dynamicCasesCache === null) {
    dynamicCasesCache = loadDeclarativeEvalCases({ reservedIds: BUILTIN_CASE_ID_SET })
  }
  const merged = dynamicCasesCache.length > 0
    ? [...BUILTIN_CASES_CACHE, ...dynamicCasesCache]
    : [...BUILTIN_CASES_CACHE]
  return merged.sort((a, b) => {
    const sa = SUITE_ORDER_MAP.get(a.suiteId) ?? 99
    const sb = SUITE_ORDER_MAP.get(b.suiteId) ?? 99
    if (sa !== sb) return sa - sb
    const pa = caseDisplayPriority(a)
    const pb = caseDisplayPriority(b)
    if (pa !== pb) return pa - pb
    return 0
  })
}

const SUITE_ID_SET = new Set<string>(UNIFIED_EVAL_SUITES.map((s) => s.id))

export function isValidEvalSuiteId(value: string): value is EvalSuiteId {
  return SUITE_ID_SET.has(value)
}

export function getEvalSuiteDefinition(suiteId: EvalSuiteId): EvalSuiteDefinition | undefined {
  return UNIFIED_EVAL_SUITES.find((suite) => suite.id === suiteId)
}

/** 列出全部五大考场元数据（含内置 + 动态注入题量与难度统计）。 */
export function listEvalSuites(): EvalSuiteMetadata[] {
  const all = getAllUnifiedCases()
  return UNIFIED_EVAL_SUITES.map((suite) => {
    const cases = all.filter((item) => item.suiteId === suite.id)
    const difficulties: Record<EvalDifficulty, number> = { basic: 0, medium: 0, hard: 0 }
    for (const item of cases) {
      difficulties[item.difficulty] += 1
    }
    return {
      ...suite,
      caseCount: cases.length,
      difficulties,
    }
  })
}

export function toCaseSummary(item: UnifiedEvalCaseDefinition): EvalCaseSummary {
  return {
    id: item.id,
    suiteId: item.suiteId,
    description: item.description,
    difficulty: item.difficulty,
    tags: [...item.tags],
    required: item.required,
    kind: item.kind,
    supportsMock: item.supportsMock,
    usesModelJudge: item.usesModelJudge,
    source: item.source,
    graderNames: [...item.graderNames],
  }
}

/** 按可选考场、难度、标签检索题目定义。 */
export function listEvalCaseDefinitions(filter?: {
  suiteId?: EvalSuiteId
  difficulty?: EvalDifficulty
  tag?: string
}): UnifiedEvalCaseDefinition[] {
  return getAllUnifiedCases().filter((item) => {
    if (filter?.suiteId && item.suiteId !== filter.suiteId) return false
    if (filter?.difficulty && item.difficulty !== filter.difficulty) return false
    if (filter?.tag && !item.tags.includes(filter.tag)) return false
    return true
  })
}

export function listEvalCases(filter?: {
  suiteId?: EvalSuiteId
  difficulty?: EvalDifficulty
  tag?: string
}): EvalCaseSummary[] {
  return listEvalCaseDefinitions(filter).map(toCaseSummary)
}

export function getEvalCaseById(caseId: string): UnifiedEvalCaseDefinition | undefined {
  const normalized = caseId.trim().toUpperCase()
  return getAllUnifiedCases().find((item) => item.id.toUpperCase() === normalized)
}

/**
 * 解析本次运行请求实际命中的题目列表。
 *
 * 背景：用户既可以按考场整套跑，也可以按 caseIds 单题/子集跑，或同时传 suiteId + caseIds 做校验。
 * 设计意图：集中处理白名单校验与去重，禁止未知 suiteId 或未知 caseId 静默跳过。
 * 关键约束：suiteId 与 caseIds 不能同时为空；命中结果为空时显式抛出可读错误。
 */
export function resolveEvalCases(input: {
  suiteId?: EvalSuiteId
  caseIds?: string[]
}): { scope: 'suite' | 'cases'; suiteId?: EvalSuiteId; cases: UnifiedEvalCaseDefinition[] } {
  const requestedIds = (input.caseIds ?? []).map((id) => id.trim()).filter(Boolean)

  if (input.suiteId && !isValidEvalSuiteId(input.suiteId)) {
    throw new Error(`未知考场 ID：${input.suiteId}`)
  }

  if (requestedIds.length > 0) {
    const resolved: UnifiedEvalCaseDefinition[] = []
    const seen = new Set<string>()
    for (const rawId of requestedIds) {
      const found = getEvalCaseById(rawId)
      if (!found) {
        throw new Error(`未知评测题 ID：${rawId}`)
      }
      if (input.suiteId && found.suiteId !== input.suiteId) {
        throw new Error(`评测题 ${found.id} 属于考场 ${found.suiteId}，不属于 ${input.suiteId}`)
      }
      if (!seen.has(found.id)) {
        seen.add(found.id)
        resolved.push(found)
      }
    }
    const uniqueSuites = new Set(resolved.map((c) => c.suiteId))
    return {
      scope: 'cases',
      suiteId: input.suiteId ?? (uniqueSuites.size === 1 ? resolved[0].suiteId : undefined),
      cases: resolved,
    }
  }

  if (!input.suiteId) {
    throw new Error('必须指定 suiteId（考场）或 caseIds（至少一道题）')
  }

  const cases = listEvalCaseDefinitions({ suiteId: input.suiteId })
  if (cases.length === 0) {
    throw new Error(`考场 ${input.suiteId} 当前没有可运行的评测题`)
  }
  return { scope: 'suite', suiteId: input.suiteId, cases }
}
