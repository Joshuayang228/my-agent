/**
 * 质量验收 2.0 统一评测执行引擎（UnifiedEvalEngine）。
 *
 * 背景：桌面 Debug UI、命令行开发者与外部 A2A 调度 Agent 需要共享同一套编排、预算护栏、
 *       `pass^k` 统计与 `ceiling_level` 计算逻辑，避免各入口分叉。
 * 设计意图：在完全零侵入现有 Agent 底层框架与存量 Eval 场景的前提下，以隔离上下文包裹
 *           现有 `runScenario` / `runSkillEvalCase`，统一采集结果、强制费用确认与调用上限。
 * 关键约束：
 * - `mode === 'real'` 时必须显式传入 `confirmCost: true` 且具备 API Key，杜绝静默产生费用
 * - 任何对环境变量的临时覆盖必须在 `finally` 块严格恢复，不污染宿主进程
 * - 所有落盘与返回报告必须脱敏，禁止暴露 API Key 或凭据
 */

import { randomUUID } from 'node:crypto'
import type {
  EvalRunRequest,
  UnifiedEvalCaseResult,
  UnifiedEvalProgressEvent,
  UnifiedEvalReport,
  UnifiedEvalTrialResult,
} from '../../src/shared/eval-types'
import { getEvalModelInfo, hasEvalApiKey, loadEvalEnvironment } from '../eval-config'
import { runScenario } from '../runner'
import { runSkillEvalCase } from '../skill/runner'
import { getEvalSuiteDefinition, resolveEvalCases } from './registry'
import { sanitizeUnifiedEvalReport } from './report-store'
import {
  computeCeilingLevel,
  computeDifficultyBreakdown,
  resolveDefaultMaxModelCalls,
} from './scoring'
import type { UnifiedEvalCaseDefinition } from './types'

export interface RunUnifiedEvalOptions {
  onProgress?: (event: UnifiedEvalProgressEvent) => void
  /** 可选取消信号：触发后在当前题/当前 trial 边界安全停止，并保留已完成题目结果 */
  signal?: AbortSignal
  /** 可选覆盖每题执行器（供单元测试注入替身，生产默认走真实 runScenario / runSkillEvalCase） */
  executeTrialOverride?: (
    item: UnifiedEvalCaseDefinition,
    trialIndex: number,
  ) => Promise<UnifiedEvalTrialResult>
}

const VALID_ROLE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,48}$/i

function validateRequest(request: EvalRunRequest): { k: number } {
  const mode = request.target?.mode
  if (mode !== 'mock' && mode !== 'real') {
    throw new Error(`运行模式只支持 mock 或 real，当前值为 ${String(mode)}`)
  }
  const k = request.target.k ?? 1
  if (!Number.isInteger(k) || k < 1 || k > 10) {
    throw new Error(`稳定性轮次 k 必须是 1–10 的整数，当前值为 ${String(k)}`)
  }
  if (request.target.roleId && !VALID_ROLE_ID_PATTERN.test(request.target.roleId)) {
    throw new Error(`非法角色 ID：${request.target.roleId}`)
  }
  if (mode === 'real' && request.confirmCost !== true) {
    throw new Error('真实模型评测必须显式确认费用（UI 确认或 CLI 传 --confirm-cost）')
  }
  return { k }
}

/**
 * 在隔离作用域内临时设置本次评测所需的模式与模型覆盖参数，并在结束时严格还原。
 *
 * 设计意图：在不修改生产底层框架和存量 26 题签名的前提下，实现单次评测自由切换
 *           `mode / model / baseUrl / roleId`，且不影响宿主进程后续行为。
 */
async function withScopedEvalEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<T>,
): Promise<T> {
  const previous = new Map<string, string | undefined>()
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, process.env[key])
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
  try {
    return await fn()
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

async function executeDefaultTrial(
  item: UnifiedEvalCaseDefinition,
  trialIndex: number,
): Promise<UnifiedEvalTrialResult> {
  if (item.kind === 'skill') {
    const res = await runSkillEvalCase(item.skillCase)
    return {
      trialIndex,
      pass: res.pass,
      durationMs: res.durationMs,
      agentTexts: res.evidence.agentText ? [res.evidence.agentText] : [],
      toolCalls: [...res.evidence.toolCalls],
      usage: { promptTokens: 0, completionTokens: 0 },
      graderResults: res.graderResults.map((gr) => ({
        graderName: gr.graderName,
        result: {
          pass: gr.result.pass,
          violations: [...gr.result.violations],
          evidence: [...gr.result.evidence],
        },
      })),
      error: res.error,
    }
  }

  const res = await runScenario(item.scenario)
  return {
    trialIndex,
    pass: res.pass,
    durationMs: res.durationMs,
    agentTexts: [...res.agentTexts],
    toolCalls: [],
    usage: { promptTokens: 0, completionTokens: 0 },
    graderResults: res.graderResults.map((gr) => ({
      graderName: gr.graderName,
      result: {
        pass: gr.result.pass,
        violations: [...gr.result.violations],
        evidence: [...gr.result.evidence],
      },
    })),
    agentInput: res.agentInput,
    judge: res.judge,
    error: res.error,
  }
}

/**
 * 执行一次统一评测（支持整套考场或任意单题/子集、支持 pass^k 与预算熔断）。
 */
export async function runUnifiedEval(
  request: EvalRunRequest,
  options: RunUnifiedEvalOptions = {},
): Promise<UnifiedEvalReport> {
  loadEvalEnvironment()
  const { k } = validateRequest(request)
  const resolved = resolveEvalCases({ suiteId: request.suiteId, caseIds: request.caseIds })
  const maxModelCalls = resolveDefaultMaxModelCalls(resolved.scope, request.maxModelCalls)
  const mode = request.target.mode

  if (mode === 'real' && !options.executeTrialOverride && !hasEvalApiKey()) {
    throw new Error('真实模型评测缺少 API Key（请配置 LLM_API_KEY 或 TEST_LLM_API_KEY）')
  }

  const envModel = getEvalModelInfo()
  const effectiveModel = request.target.model?.trim() || envModel.model
  const effectiveBaseUrl = request.target.baseUrl?.trim() || envModel.baseUrl
  const effectiveJudgeModel = request.target.judgeModel?.trim() || undefined
  const effectiveJudgeBaseUrl = request.target.judgeBaseUrl?.trim() || undefined
  const effectiveRoleId = request.target.roleId?.trim() || undefined

  const emit = (event: Omit<UnifiedEvalProgressEvent, 'timestamp'>) => {
    options.onProgress?.({
      ...event,
      timestamp: new Date().toISOString(),
    })
  }

  const startedAt = Date.now()
  const caseResults: UnifiedEvalCaseResult[] = []
  let modelCallsExecuted = 0
  let abortedByBudget = false
  let cancelled = false

  emit({
    type: 'start',
    totalCases: resolved.cases.length,
    k,
    maxModelCalls,
  })

  const executeTrial = options.executeTrialOverride ?? executeDefaultTrial

  await withScopedEvalEnv(
    {
      EVAL_MODE: mode,
      LLM_MODEL: effectiveModel,
      LLM_BASE_URL: effectiveBaseUrl,
      EVAL_JUDGE_MODEL: effectiveJudgeModel,
      EVAL_JUDGE_BASE_URL: effectiveJudgeBaseUrl,
      EVAL_ROLE_ID: effectiveRoleId,
    },
    async () => {
      for (const item of resolved.cases) {
        if (options.signal?.aborted) {
          cancelled = true
          const passedSoFar = caseResults.filter((c) => c.pass).length
          emit({
            type: 'cancelled',
            caseId: item.id,
            completedCases: caseResults.length,
            totalCases: resolved.cases.length,
            passedCases: passedSoFar,
            failedCases: caseResults.length - passedSoFar,
            modelCallsExecuted,
            maxModelCalls,
          })
          break
        }

        const callsNeededPerTrial = mode === 'mock'
          ? 0
          : item.estimatedAgentCallsPerTrial + (item.usesModelJudge ? 1 : 0)

        if (mode === 'real' && modelCallsExecuted + callsNeededPerTrial > maxModelCalls) {
          abortedByBudget = true
          emit({
            type: 'budget_abort',
            caseId: item.id,
            modelCallsExecuted,
            maxModelCalls,
            completedCases: caseResults.length,
            totalCases: resolved.cases.length,
          })
          break
        }

        emit({
          type: 'case_start',
          caseId: item.id,
          k,
          completedCases: caseResults.length,
          totalCases: resolved.cases.length,
          passedCases: caseResults.filter((c) => c.pass).length,
          failedCases: caseResults.filter((c) => !c.pass).length,
        })

        const trials: UnifiedEvalTrialResult[] = []
        for (let trialIndex = 0; trialIndex < k; trialIndex += 1) {
          if (options.signal?.aborted) {
            cancelled = true
            break
          }
          if (mode === 'real' && modelCallsExecuted + callsNeededPerTrial > maxModelCalls) {
            abortedByBudget = true
            emit({
              type: 'budget_abort',
              caseId: item.id,
              trialIndex,
              modelCallsExecuted,
              maxModelCalls,
            })
            break
          }

          const trial = await executeTrial(item, trialIndex)
          trials.push(trial)
          modelCallsExecuted += callsNeededPerTrial

          emit({
            type: 'trial_done',
            caseId: item.id,
            trialIndex,
            k,
            pass: trial.pass,
            durationMs: trial.durationMs,
            modelCallsExecuted,
            maxModelCalls,
          })

          if (options.signal?.aborted) {
            cancelled = true
            break
          }
        }

        // 若在本题任何 trial 完成前就被取消，则不写入残缺题记录，直接退出
        if (trials.length === 0 && cancelled) {
          const passedSoFar = caseResults.filter((c) => c.pass).length
          emit({
            type: 'cancelled',
            caseId: item.id,
            completedCases: caseResults.length,
            totalCases: resolved.cases.length,
            passedCases: passedSoFar,
            failedCases: caseResults.length - passedSoFar,
            modelCallsExecuted,
            maxModelCalls,
          })
          break
        }

        const passes = trials.filter((t) => t.pass).length
        const casePass = trials.length === k && passes === k
        const totalTrialDuration = trials.reduce((sum, t) => sum + t.durationMs, 0)
        const totalUsage = trials.reduce(
          (acc, t) => ({
            promptTokens: acc.promptTokens + t.usage.promptTokens,
            completionTokens: acc.completionTokens + t.usage.completionTokens,
          }),
          { promptTokens: 0, completionTokens: 0 },
        )

        const caseResult: UnifiedEvalCaseResult = {
          id: item.id,
          suiteId: item.suiteId,
          description: item.description,
          difficulty: item.difficulty,
          tags: [...item.tags],
          required: item.required,
          pass: casePass,
          passes,
          k,
          avgDurationMs: trials.length > 0 ? Math.round(totalTrialDuration / trials.length) : 0,
          totalUsage,
          trials,
          error: trials.find((t) => t.error)?.error,
        }
        caseResults.push(caseResult)

        const passedSoFar = caseResults.filter((c) => c.pass).length
        emit({
          type: 'case_done',
          caseId: item.id,
          pass: casePass,
          durationMs: caseResult.avgDurationMs,
          completedCases: caseResults.length,
          totalCases: resolved.cases.length,
          passedCases: passedSoFar,
          failedCases: caseResults.length - passedSoFar,
          modelCallsExecuted,
          maxModelCalls,
          caseResult,
        })

        if (cancelled) {
          emit({
            type: 'cancelled',
            caseId: item.id,
            completedCases: caseResults.length,
            totalCases: resolved.cases.length,
            passedCases: passedSoFar,
            failedCases: caseResults.length - passedSoFar,
            modelCallsExecuted,
            maxModelCalls,
          })
          break
        }
        if (abortedByBudget) break
      }
    },
  )

  const passedCases = caseResults.filter((c) => c.pass).length
  const failedCases = caseResults.length - passedCases
  const requiredFailed = caseResults.filter((c) => !c.pass && c.required).length
  const passRate = caseResults.length > 0
    ? Math.round((passedCases / caseResults.length) * 10000) / 10000
    : 0
  const difficultyBreakdown = computeDifficultyBreakdown(caseResults)
  const ceilingLevel = computeCeilingLevel(difficultyBreakdown)
  const totalUsage = caseResults.reduce(
    (acc, item) => ({
      promptTokens: acc.promptTokens + item.totalUsage.promptTokens,
      completionTokens: acc.completionTokens + item.totalUsage.completionTokens,
    }),
    { promptTokens: 0, completionTokens: 0 },
  )

  const suiteMeta = resolved.suiteId ? getEvalSuiteDefinition(resolved.suiteId) : undefined
  const report: UnifiedEvalReport = sanitizeUnifiedEvalReport({
    schemaVersion: '2.0',
    id: randomUUID().slice(0, 12),
    timestamp: new Date().toISOString(),
    scope: resolved.scope,
    suiteId: resolved.suiteId,
    suiteName: suiteMeta?.name,
    mode,
    target: {
      connectionId: request.target.connectionId,
      model: effectiveModel,
      baseUrl: effectiveBaseUrl,
      ...(effectiveJudgeModel ? { judgeModel: effectiveJudgeModel } : {}),
      roleId: effectiveRoleId,
      k,
    },
    pass: !abortedByBudget && !cancelled && failedCases === 0 && caseResults.length === resolved.cases.length,
    totalCases: caseResults.length,
    passedCases,
    failedCases,
    requiredFailed,
    passRate,
    ceilingLevel,
    difficultyBreakdown,
    totalDurationMs: Date.now() - startedAt,
    totalUsage,
    modelCallsExecuted,
    abortedByBudget,
    ...(cancelled ? { cancelled: true } : {}),
    cases: caseResults,
  })

  emit({
    type: 'done',
    pass: report.pass,
    completedCases: report.totalCases,
    totalCases: resolved.cases.length,
    durationMs: report.totalDurationMs,
    modelCallsExecuted,
    maxModelCalls,
  })

  return report
}
