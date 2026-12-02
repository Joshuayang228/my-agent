/**
 * 统一评测评分统计与成本预估纯函数。
 *
 * 背景：借鉴 XSCT Bench 的三档难度天花板（`ceiling_level`）与调用前预算护栏，
 *       需要把「通过率、难度分布、ceiling_level 与费用预估」收敛为确定性纯函数，
 *       供 Engine、CLI、MCP 与 Debug UI 共享，避免展示层各自计算产生漂移。
 * 设计意图：全部输入输出为纯数据；无文件 IO、无网络调用。
 * 关键约束：
 * - `ceiling_level` 门槛为各难度通过率 >= 60%（0.6），且较高难度不能跳过已存在但未达标的低难度
 * - Mock 模式预估模型调用次数为 0（不产生外部 API 费用），Real 模式按 Agent + Judge 实算
 */

import type {
  EvalCeilingLevel,
  EvalCostEstimate,
  EvalDifficulty,
  EvalRunMode,
  EvalSuiteId,
  UnifiedEvalCaseResult,
  UnifiedEvalDifficultyBreakdown,
} from '../../src/shared/eval-types'
import type { UnifiedEvalCaseDefinition } from './types'

export const CEILING_PASS_RATE_THRESHOLD = 0.6
export const DEFAULT_SINGLE_CASE_MAX_CALLS = 15
export const DEFAULT_SUITE_MAX_CALLS = 120

const AVG_INPUT_TOKENS_PER_AGENT_CALL = 1800
const AVG_OUTPUT_TOKENS_PER_AGENT_CALL = 450
const AVG_INPUT_TOKENS_PER_JUDGE_CALL = 1400
const AVG_OUTPUT_TOKENS_PER_JUDGE_CALL = 260

function roundRate(value: number): number {
  return Math.round(value * 10000) / 10000
}

/** 按 basic / medium / hard 统计各难度的题量、通过数与通过率。 */
export function computeDifficultyBreakdown(
  cases: ReadonlyArray<Pick<UnifiedEvalCaseResult, 'difficulty' | 'pass'>>,
): Record<EvalDifficulty, UnifiedEvalDifficultyBreakdown> {
  const counts: Record<EvalDifficulty, { total: number; passed: number }> = {
    basic: { total: 0, passed: 0 },
    medium: { total: 0, passed: 0 },
    hard: { total: 0, passed: 0 },
  }

  for (const item of cases) {
    counts[item.difficulty].total += 1
    if (item.pass) counts[item.difficulty].passed += 1
  }

  return {
    basic: {
      total: counts.basic.total,
      passed: counts.basic.passed,
      passRate: counts.basic.total > 0 ? roundRate(counts.basic.passed / counts.basic.total) : 0,
    },
    medium: {
      total: counts.medium.total,
      passed: counts.medium.passed,
      passRate: counts.medium.total > 0 ? roundRate(counts.medium.passed / counts.medium.total) : 0,
    },
    hard: {
      total: counts.hard.total,
      passed: counts.hard.passed,
      passRate: counts.hard.total > 0 ? roundRate(counts.hard.passed / counts.hard.total) : 0,
    },
  }
}

/**
 * 计算难度天花板 `ceiling_level`。
 *
 * 背景：总通过率容易掩盖“简单题全过、难题全挂”或“高档靠单题蒙对但基础题不稳”的问题。
 * 设计意图：按 basic → medium → hard 顺序递进检查：每个实际包含题目的档位都必须达到 >= 60%
 *           才可继续晋级；若某档没有题目则跳过该档不惩罚，最高达到实际存在且达标的最高档。
 * 关键约束：若所有档位均未达标或题目列表为空，返回 `'none'`。
 */
export function computeCeilingLevel(
  breakdown: Record<EvalDifficulty, UnifiedEvalDifficultyBreakdown>,
): EvalCeilingLevel {
  const levels: EvalDifficulty[] = ['basic', 'medium', 'hard']
  let ceiling: EvalCeilingLevel = 'none'

  for (const level of levels) {
    const stat = breakdown[level]
    if (stat.total === 0) continue
    if (stat.passRate >= CEILING_PASS_RATE_THRESHOLD) {
      ceiling = level
    } else {
      break
    }
  }

  return ceiling
}

export function resolveDefaultMaxModelCalls(scope: 'suite' | 'cases', explicit?: number): number {
  if (explicit !== undefined) {
    if (!Number.isInteger(explicit) || explicit < 1 || explicit > 500) {
      throw new Error(`maxModelCalls 必须是 1–500 的整数，当前值为 ${String(explicit)}`)
    }
    return explicit
  }
  return scope === 'cases' ? DEFAULT_SINGLE_CASE_MAX_CALLS : DEFAULT_SUITE_MAX_CALLS
}

/**
 * 运行前静态成本预估（零网络调用）。
 *
 * 背景：无论桌面 UI 二次确认弹窗还是 A2A 自动化调用，运行前都需要明确看到预计消耗多少次
 *       Agent 调用与 Judge 调用，以及是否超过安全上限 `maxModelCalls`。
 * 设计意图：Mock 模式计 0 次真实模型调用；Real 模式按题目静态元信息与 `k` 轮次精确计算。
 */
export function estimateEvalCost(input: {
  scope: 'suite' | 'cases'
  suiteId?: EvalSuiteId
  cases: readonly UnifiedEvalCaseDefinition[]
  mode: EvalRunMode
  k: number
  maxModelCalls?: number
}): EvalCostEstimate {
  const maxModelCalls = resolveDefaultMaxModelCalls(input.scope, input.maxModelCalls)
  const isMock = input.mode === 'mock'

  let estimatedAgentCalls = 0
  let estimatedJudgeCalls = 0

  if (!isMock) {
    for (const item of input.cases) {
      estimatedAgentCalls += item.estimatedAgentCallsPerTrial * input.k
      if (item.usesModelJudge) {
        estimatedJudgeCalls += input.k
      }
    }
  }

  const estimatedTotalModelCalls = estimatedAgentCalls + estimatedJudgeCalls
  const estimatedInputTokens =
    estimatedAgentCalls * AVG_INPUT_TOKENS_PER_AGENT_CALL
    + estimatedJudgeCalls * AVG_INPUT_TOKENS_PER_JUDGE_CALL
  const estimatedOutputTokens =
    estimatedAgentCalls * AVG_OUTPUT_TOKENS_PER_AGENT_CALL
    + estimatedJudgeCalls * AVG_OUTPUT_TOKENS_PER_JUDGE_CALL

  return {
    scope: input.scope,
    suiteId: input.suiteId,
    caseIds: input.cases.map((c) => c.id),
    mode: input.mode,
    k: input.k,
    totalCases: input.cases.length,
    estimatedAgentCalls,
    estimatedJudgeCalls,
    estimatedTotalModelCalls,
    estimatedInputTokens,
    estimatedOutputTokens,
    maxModelCalls,
    exceedsMaxCallsLimit: !isMock && estimatedTotalModelCalls > maxModelCalls,
  }
}
