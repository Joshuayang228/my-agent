/**
 * Debug 质量验收 2.0 主进程受控服务（可拆卸薄适配层）。
 *
 * 背景：桌面 Debug「质量验收」需要调用与 CLI / MCP 完全一致的 `UnifiedEvalEngine`，
 *       并允许开发者在 UI 里直接选择已配置的模型连接、角色、单题重跑与双报告 Diff。
 * 设计意图：仅由 `electron/main/ipc/debug.ts` 单向调用本服务，生产 Agent 核心层完全不依赖
 *           `evals/`；模型连接凭据仅在主进程内临时作用域注入并在 finally 立即还原，绝不泄露给渲染层。
 * 关键约束：
 * - 单次只允许一个统一评测任务运行，防止连点重复扣费
 * - `mode === 'real'` 必须经过主进程弹窗确认（`confirmCost: true`）
 * - 所有文件名与参数经白名单校验，禁止路径穿越
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type {
  EvalCostEstimate,
  EvalRunRequest,
  EvalSuiteId,
  ModelConnectionProfile,
  SaveCustomEvalCaseInput,
  SaveCustomEvalCaseResponse,
  UnifiedEvalCasePreview,
  UnifiedEvalCompareReport,
  UnifiedEvalHumanReviewEntry,
  UnifiedEvalModelOption,
  UnifiedEvalProgressEvent,
  UnifiedEvalReportDetail,
  UnifiedEvalReportSummary,
  UnifiedEvalReviewVerdict,
  UnifiedEvalRoleOption,
  UnifiedEvalRunResponse,
  UnifiedEvalWorkbenchMeta,
} from '../../../src/shared/types'
import {
  compareUnifiedReports,
  estimateEvalCost,
  getBuiltinEvalCaseIds,
  inspectEvalCasePreview,
  invalidateDynamicEvalCasesCache,
  isValidEvalSuiteId,
  listEvalCases,
  listEvalSuites,
  listUnifiedEvalReports,
  loadUnifiedEvalHumanReviews,
  readUnifiedEvalReport,
  resolveEvalCases,
  runUnifiedEval,
  deleteCustomEvalCase,
  getCustomEvalCaseSpec,
  saveCustomEvalCase,
  saveUnifiedEvalHumanReview,
  writeUnifiedEvalReport,
} from '../../../evals/unified'
import { getEvalModelInfo } from '../../../evals/eval-config'
import { resolveChatModelMenuGroups } from '../../../src/shared/model-routing'
import { listProtagonists } from '../companion/identity/loader'
import { getAllSettings } from '../storage/settings-store'
import { redactSensitiveText } from '../utils/text-capture'

let unifiedEvalRunning = false
let activeUnifiedEvalAbort: AbortController | null = null

export function cancelUnifiedEvalForDebug(): { ok: boolean; error?: string } {
  if (!unifiedEvalRunning || !activeUnifiedEvalAbort) {
    return { ok: false, error: '当前没有正在运行的质量验收任务' }
  }
  activeUnifiedEvalAbort.abort()
  return { ok: true }
}

function resolveUnifiedReportsDir(): string {
  return path.join(process.env.APP_ROOT || process.cwd(), 'eval-reports', 'unified')
}

function resolveJudgeConfigPath(): string {
  return path.join(resolveUnifiedReportsDir(), 'judge-config.json')
}

function readSavedJudgeConnectionId(): string {
  try {
    const file = resolveJudgeConfigPath()
    if (!existsSync(file)) return '__same__'
    const parsed = JSON.parse(readFileSync(file, 'utf-8')) as { judgeConnectionId?: unknown }
    return typeof parsed.judgeConnectionId === 'string' && parsed.judgeConnectionId.trim()
      ? parsed.judgeConnectionId.trim()
      : '__same__'
  } catch {
    return '__same__'
  }
}

export function saveUnifiedJudgeModelForDebug(judgeConnectionId: string): { ok: true; judgeConnectionId: string } {
  const normalized = typeof judgeConnectionId === 'string' && judgeConnectionId.trim()
    ? judgeConnectionId.trim()
    : '__same__'
  const dir = resolveUnifiedReportsDir()
  mkdirSync(dir, { recursive: true })
  writeFileSync(resolveJudgeConfigPath(), JSON.stringify({ judgeConnectionId: normalized }, null, 2), 'utf-8')
  return { ok: true, judgeConnectionId: normalized }
}

/** 将一条从调用链或表单沉淀/编辑的自定义验收题写入 `evals/custom/*.json` 并即时刷新动态题库。 */
export function saveCustomEvalCaseForDebug(input: SaveCustomEvalCaseInput): SaveCustomEvalCaseResponse {
  const res = saveCustomEvalCase(input, { reservedIds: getBuiltinEvalCaseIds() })
  if (res.ok) {
    invalidateDynamicEvalCasesCache()
  }
  return res
}

/** 读取一条 `evals/custom/*.json` 自定义验收题原始定义，供质量页原地编辑。 */
export function getCustomEvalCaseForDebug(caseId: string): import('../../../src/shared/eval-types').GetCustomEvalCaseResponse {
  return getCustomEvalCaseSpec(caseId)
}

/** 删除一条 `evals/custom/*.json` 自定义验收题并即时刷新动态题库。 */
export function deleteCustomEvalCaseForDebug(caseId: string): import('../../../src/shared/eval-types').DeleteCustomEvalCaseResponse {
  const res = deleteCustomEvalCase(caseId, { reservedIds: getBuiltinEvalCaseIds() })
  if (res.ok) {
    invalidateDynamicEvalCasesCache()
  }
  return res
}

function sanitizeDisplayUrl(raw: string): string {
  try {
    const url = new URL(raw)
    if (url.username) url.username = '[REDACTED]'
    if (url.password) url.password = '[REDACTED]'
    return redactSensitiveText(url.toString())
  } catch {
    return redactSensitiveText(raw)
  }
}

async function readConfiguredConnections(): Promise<ModelConnectionProfile[]> {
  try {
    const settings = await getAllSettings()
    const parsed = JSON.parse(settings.modelConnections || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is ModelConnectionProfile => Boolean(item && typeof item === 'object'))
  } catch {
    return []
  }
}

/** 列出考场、题目、脱敏模型选项与可用角色列表（模型列表与「设置 → 模型」完全对齐）。 */
export async function getUnifiedEvalWorkbenchMeta(): Promise<UnifiedEvalWorkbenchMeta> {
  const suites = listEvalSuites()
  const cases = listEvalCases()

  const models: UnifiedEvalModelOption[] = []
  try {
    const settings = await getAllSettings()
    const connectionsRaw = settings.modelConnections || '[]'
    const routesRaw = settings.modelRoutes || '[]'
    const groups = resolveChatModelMenuGroups(connectionsRaw, routesRaw)
    const connList = await readConfiguredConnections()
    const connMap = new Map(connList.map((c) => [c.id, c]))

    const ordered = [...groups.primaryModels, ...groups.otherModels]
    // 只有同一模型名挂载在多个不同连接时才追加连接名消歧，避免下拉框里出现冗长截断尾巴
    const modelNameCount = new Map<string, number>()
    for (const opt of ordered) {
      modelNameCount.set(opt.model, (modelNameCount.get(opt.model) ?? 0) + 1)
    }
    ordered.forEach((opt) => {
      const conn = connMap.get(opt.connectionId)
      const needsConnDisambiguation = (modelNameCount.get(opt.model) ?? 0) > 1 && Boolean(opt.connectionName)
      const label = needsConnDisambiguation ? `${opt.model} (${opt.connectionName})` : opt.model
      models.push({
        id: `${opt.connectionId}::${opt.model}`,
        label,
        model: opt.model,
        baseUrl: sanitizeDisplayUrl(conn?.baseUrl || ''),
        source: 'connection',
      })
    })
  } catch {
    // 非标准或无存储单测环境走下方本地配置兜底
  }

  // 仅当「设置 → 模型」中未配置任何可用对话模型时，才回退使用本地 .env 配置
  if (models.length === 0) {
    const envInfo = getEvalModelInfo()
    models.push({
      id: '__env__',
      label: envInfo.model,
      model: envInfo.model,
      baseUrl: sanitizeDisplayUrl(envInfo.baseUrl),
      source: 'env',
    })
  }

  let roles: UnifiedEvalRoleOption[] = [{ id: 'luffy', name: '路飞' }]
  try {
    const protagonists = listProtagonists()
    if (protagonists.length > 0) {
      roles = protagonists.map((p) => ({ id: p.id, name: p.name }))
    }
  } catch {
    // 非标准目录或单测环境回退默认角色
  }

  return { suites, cases, models, roles, judgeConnectionId: readSavedJudgeConnectionId() }
}

/** 获取单道评测题的静态输入消息、System Prompt、工具清单与判据预览（不调用 LLM）。 */
export async function getUnifiedCasePreviewForDebug(
  caseId: string,
  roleId?: string,
): Promise<UnifiedEvalCasePreview | null> {
  try {
    return await inspectEvalCasePreview(caseId, roleId)
  } catch {
    return null
  }
}

export function estimateUnifiedEvalForDebug(input: {
  suiteId?: EvalSuiteId
  caseIds?: string[]
  mode?: 'mock' | 'real'
  k?: number
  maxModelCalls?: number
}): EvalCostEstimate {
  const resolved = resolveEvalCases({ suiteId: input.suiteId, caseIds: input.caseIds })
  return estimateEvalCost({
    scope: resolved.scope,
    suiteId: resolved.suiteId,
    cases: resolved.cases,
    mode: input.mode ?? 'mock',
    k: input.k ?? 1,
    maxModelCalls: input.maxModelCalls,
  })
}

export async function runUnifiedEvalForDebug(
  request: EvalRunRequest,
  options?: { onProgress?: (event: UnifiedEvalProgressEvent) => void },
): Promise<UnifiedEvalRunResponse> {
  if (unifiedEvalRunning) {
    return { ok: false, error: '当前已有质量验收任务正在运行，请等待完成后重试' }
  }

  unifiedEvalRunning = true
  const controller = new AbortController()
  activeUnifiedEvalAbort = controller
  let prevApiKey: string | undefined
  let patchedApiKey = false
  let prevJudgeApiKey: string | undefined
  let patchedJudgeApiKey = false

  try {
    let resolvedModel = request.target.model
    let resolvedBaseUrl = request.target.baseUrl
    let resolvedJudgeModel = request.target.judgeModel
    let resolvedJudgeBaseUrl = request.target.judgeBaseUrl

    const configuredConnections = await readConfiguredConnections()

    if (request.target.connectionId && request.target.connectionId !== '__env__') {
      const sepIdx = request.target.connectionId.indexOf('::')
      const rawConnId = sepIdx >= 0 ? request.target.connectionId.slice(0, sepIdx) : request.target.connectionId
      const encodedModel = sepIdx >= 0 ? request.target.connectionId.slice(sepIdx + 2) : ''
      const matched = configuredConnections.find((c) => c.id === rawConnId)
      if (!matched) {
        return { ok: false, error: '所选模型连接不存在或已被删除' }
      }
      resolvedModel = resolvedModel || encodedModel || matched.model
      resolvedBaseUrl = matched.baseUrl || resolvedBaseUrl
      if (request.target.mode === 'real' && matched.apiKey) {
        prevApiKey = process.env.TEST_LLM_API_KEY
        process.env.TEST_LLM_API_KEY = matched.apiKey
        patchedApiKey = true
      }
    }

    // 独立裁判模型解析：支持显式传参或读取已持久化的全局裁判模型配置
    const effectiveJudgeConnId = request.target.judgeConnectionId ?? readSavedJudgeConnectionId()
    if (effectiveJudgeConnId && effectiveJudgeConnId !== '__same__' && effectiveJudgeConnId !== '__env__') {
      const sepIdx = effectiveJudgeConnId.indexOf('::')
      const rawJudgeConnId = sepIdx >= 0 ? effectiveJudgeConnId.slice(0, sepIdx) : effectiveJudgeConnId
      const encodedJudgeModel = sepIdx >= 0 ? effectiveJudgeConnId.slice(sepIdx + 2) : ''
      const matchedJudge = configuredConnections.find((c) => c.id === rawJudgeConnId)
      if (matchedJudge) {
        resolvedJudgeModel = resolvedJudgeModel || encodedJudgeModel || matchedJudge.model
        resolvedJudgeBaseUrl = matchedJudge.baseUrl || resolvedJudgeBaseUrl
        if (request.target.mode === 'real' && matchedJudge.apiKey) {
          prevJudgeApiKey = process.env.EVAL_JUDGE_API_KEY
          process.env.EVAL_JUDGE_API_KEY = matchedJudge.apiKey
          patchedJudgeApiKey = true
        }
      }
    }

    const report = await runUnifiedEval(
      {
        ...request,
        target: {
          ...request.target,
          model: resolvedModel,
          baseUrl: resolvedBaseUrl,
          judgeModel: resolvedJudgeModel,
          judgeBaseUrl: resolvedJudgeBaseUrl,
        },
      },
      {
        signal: controller.signal,
        onProgress: options?.onProgress,
      },
    )

    // 用户在第 1 题完成前就取消时，不落盘空报告
    if (report.cancelled && report.totalCases === 0) {
      return { ok: false, error: '已取消本次质量验收' }
    }

    const saved = writeUnifiedEvalReport(report, resolveUnifiedReportsDir())
    return { ok: true, fileName: saved.fileName, report }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? redactSensitiveText(error.message) : '质量验收运行失败',
    }
  } finally {
    if (patchedApiKey) {
      if (prevApiKey === undefined) delete process.env.TEST_LLM_API_KEY
      else process.env.TEST_LLM_API_KEY = prevApiKey
    }
    if (patchedJudgeApiKey) {
      if (prevJudgeApiKey === undefined) delete process.env.EVAL_JUDGE_API_KEY
      else process.env.EVAL_JUDGE_API_KEY = prevJudgeApiKey
    }
    if (activeUnifiedEvalAbort === controller) {
      activeUnifiedEvalAbort = null
    }
    unifiedEvalRunning = false
  }
}

export function listUnifiedReportsForDebug(filter?: {
  suiteId?: EvalSuiteId
  limit?: number
}): UnifiedEvalReportSummary[] {
  const suiteId = filter?.suiteId && isValidEvalSuiteId(filter.suiteId) ? filter.suiteId : undefined
  return listUnifiedEvalReports(resolveUnifiedReportsDir(), {
    suiteId,
    limit: filter?.limit ?? 50,
  })
}

export function getUnifiedReportDetailForDebug(fileName: string): UnifiedEvalReportDetail | null {
  try {
    const dir = resolveUnifiedReportsDir()
    const loaded = readUnifiedEvalReport(fileName, dir)
    const reviews = loadUnifiedEvalHumanReviews(loaded.fileName, dir)
    return { fileName: loaded.fileName, report: loaded.report, reviews }
  } catch {
    return null
  }
}

export function compareUnifiedReportsForDebug(
  baselineFile: string,
  candidateFile: string,
): UnifiedEvalCompareReport {
  const dir = resolveUnifiedReportsDir()
  const base = readUnifiedEvalReport(baselineFile, dir)
  const cand = readUnifiedEvalReport(candidateFile, dir)
  return compareUnifiedReports(base.report, cand.report, {
    baselineFileName: base.fileName,
    candidateFileName: cand.fileName,
  })
}

export function saveUnifiedReviewForDebug(input: {
  reportFile: string
  caseId: string
  trialIndex: number
  verdict: UnifiedEvalReviewVerdict
  notes?: string
}): { ok: true; review: UnifiedEvalHumanReviewEntry } | { ok: false; error: string } {
  try {
    if (input.verdict !== 'pass' && input.verdict !== 'revise' && input.verdict !== 'uncertain') {
      return { ok: false, error: '无效的审阅结论' }
    }
    const review = saveUnifiedEvalHumanReview(
      {
        reportFile: input.reportFile,
        caseId: input.caseId,
        trialIndex: Number.isInteger(input.trialIndex) ? input.trialIndex : 0,
        verdict: input.verdict,
        notes: typeof input.notes === 'string' ? input.notes : '',
        reviewer: 'human',
      },
      resolveUnifiedReportsDir(),
    )
    return { ok: true, review }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '保存审阅失败' }
  }
}
