/**
 * 双报告结构化 Diff 纯函数。
 *
 * 背景：Prompt 迭代与模型选型最核心的决策依据是“改完后有没有退步、哪个模型更划算”。
 * 设计意图：对照两份 `UnifiedEvalReport`，计算总体通过率/耗时/Token 差值，并把逐题结果按
 *           「退步（Pass → Fail）置顶 → 进步 → 持续失败 → 新增/移除 → 持续通过」排序，
 *           供 CLI、MCP 与 Debug 双报告对比视图直接消费。
 * 关键约束：纯函数，不修改输入对象；允许两份报告题集不完全一致（标为 added / removed）。
 */

import type {
  UnifiedEvalCaseResult,
  UnifiedEvalCompareReport,
  UnifiedEvalDiffCase,
  UnifiedEvalDiffCaseSide,
  UnifiedEvalDiffChange,
  UnifiedEvalReport,
} from '../../src/shared/eval-types'

const CHANGE_SORT_WEIGHT: Record<UnifiedEvalDiffChange, number> = {
  regressed: 0,
  improved: 1,
  'unchanged-fail': 2,
  added: 3,
  removed: 4,
  'unchanged-pass': 5,
}

function summarizeCaseSide(item: UnifiedEvalCaseResult): UnifiedEvalDiffCaseSide {
  const firstTrial = item.trials[0]
  const violations: string[] = []
  for (const trial of item.trials) {
    if (trial.error) violations.push(trial.error)
    for (const gr of trial.graderResults) {
      if (!gr.result.pass) {
        violations.push(...gr.result.violations)
      }
    }
  }
  return {
    pass: item.pass,
    passes: item.passes,
    k: item.k,
    avgDurationMs: item.avgDurationMs,
    agentText: firstTrial?.agentTexts.join('\n\n') ?? '',
    violations: Array.from(new Set(violations)),
    graderResults: firstTrial?.graderResults,
  }
}

function classifyChange(
  baseline: UnifiedEvalCaseResult | undefined,
  candidate: UnifiedEvalCaseResult | undefined,
): UnifiedEvalDiffChange {
  if (!baseline && candidate) return 'added'
  if (baseline && !candidate) return 'removed'
  if (baseline!.pass && !candidate!.pass) return 'regressed'
  if (!baseline!.pass && candidate!.pass) return 'improved'
  return candidate!.pass ? 'unchanged-pass' : 'unchanged-fail'
}

export function compareUnifiedReports(
  baseline: UnifiedEvalReport,
  candidate: UnifiedEvalReport,
  meta?: { baselineFileName?: string; candidateFileName?: string },
): UnifiedEvalCompareReport {
  const baselineMap = new Map(baseline.cases.map((c) => [c.id, c]))
  const candidateMap = new Map(candidate.cases.map((c) => [c.id, c]))
  const allCaseIds = Array.from(new Set([...baselineMap.keys(), ...candidateMap.keys()]))

  const cases: UnifiedEvalDiffCase[] = allCaseIds.map((caseId) => {
    const baseCase = baselineMap.get(caseId)
    const candCase = candidateMap.get(caseId)
    const ref = candCase ?? baseCase!
    return {
      caseId,
      suiteId: ref.suiteId,
      description: ref.description,
      difficulty: ref.difficulty,
      change: classifyChange(baseCase, candCase),
      baseline: baseCase ? summarizeCaseSide(baseCase) : undefined,
      candidate: candCase ? summarizeCaseSide(candCase) : undefined,
    }
  })

  cases.sort((a, b) => {
    const weightDiff = CHANGE_SORT_WEIGHT[a.change] - CHANGE_SORT_WEIGHT[b.change]
    if (weightDiff !== 0) return weightDiff
    return a.caseId.localeCompare(b.caseId)
  })

  const countBy = (kind: UnifiedEvalDiffChange) => cases.filter((c) => c.change === kind).length

  return {
    baseline: {
      fileName: meta?.baselineFileName,
      id: baseline.id,
      timestamp: baseline.timestamp,
      model: baseline.target.model,
      roleId: baseline.target.roleId,
      mode: baseline.mode,
      passRate: baseline.passRate,
      ceilingLevel: baseline.ceilingLevel,
      totalDurationMs: baseline.totalDurationMs,
      totalUsage: { ...baseline.totalUsage },
    },
    candidate: {
      fileName: meta?.candidateFileName,
      id: candidate.id,
      timestamp: candidate.timestamp,
      model: candidate.target.model,
      roleId: candidate.target.roleId,
      mode: candidate.mode,
      passRate: candidate.passRate,
      ceilingLevel: candidate.ceilingLevel,
      totalDurationMs: candidate.totalDurationMs,
      totalUsage: { ...candidate.totalUsage },
    },
    summary: {
      passRateDelta: Math.round((candidate.passRate - baseline.passRate) * 10000) / 10000,
      passedDelta: candidate.passedCases - baseline.passedCases,
      durationDeltaMs: candidate.totalDurationMs - baseline.totalDurationMs,
      promptTokensDelta: candidate.totalUsage.promptTokens - baseline.totalUsage.promptTokens,
      completionTokensDelta: candidate.totalUsage.completionTokens - baseline.totalUsage.completionTokens,
      regressedCount: countBy('regressed'),
      improvedCount: countBy('improved'),
      unchangedPassCount: countBy('unchanged-pass'),
      unchangedFailCount: countBy('unchanged-fail'),
      addedCount: countBy('added'),
      removedCount: countBy('removed'),
    },
    cases,
  }
}
