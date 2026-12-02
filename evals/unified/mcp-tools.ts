/**
 * 质量验收 2.0 A2A MCP 工具声明与分发器。
 *
 * 背景：外部编码/评测 Agent（Cursor / Claude Code / Codex）可通过标准 stdio MCP 协议
 *       直接发现并调用 My Agent 评测能力，无需拼装 shell 命令或解析非结构化日志。
 * 设计意图：把 7 个 MCP 工具的 Schema 定义与执行分发沉淀在纯 TypeScript 模块中，
 *           复用 `evals/unified/` 单一事实源并可直接由 Vitest 单元测试；`scripts/eval-mcp-server.mjs`
 *           只负责 stdio JSON-RPC 传输壳。
 * 关键约束：
 * - `eval_run_suite` / `eval_run_case` 在 `mode === 'real'` 时强制要求 `confirmCost: true`
 * - 默认强制 `maxModelCalls` 硬上限，防止外部 Agent 循环失控烧钱
 * - 所有返回值均为脱敏后的结构化 JSON
 */

import type { EvalDifficulty, EvalRunMode, EvalSuiteId } from '../../src/shared/eval-types'
import { compareUnifiedReports } from './compare'
import { runUnifiedEval, type RunUnifiedEvalOptions } from './engine'
import {
  isValidEvalSuiteId,
  listEvalCases,
  listEvalSuites,
  resolveEvalCases,
} from './registry'
import {
  DEFAULT_UNIFIED_REPORTS_DIR,
  listUnifiedEvalReports,
  readUnifiedEvalReport,
  writeUnifiedEvalReport,
} from './report-store'
import { estimateEvalCost } from './scoring'

export interface EvalMcpToolDescriptor {
  name:
    | 'eval_list_suites'
    | 'eval_search_cases'
    | 'eval_estimate_cost'
    | 'eval_run_suite'
    | 'eval_run_case'
    | 'eval_get_report'
    | 'eval_compare_reports'
  description: string
  inputSchema: Record<string, unknown>
}

export const EVAL_MCP_TOOLS: readonly EvalMcpToolDescriptor[] = [
  {
    name: 'eval_list_suites',
    description: '列出 My Agent 质量验收 2.0 的全部五大考场元数据及 basic/medium/hard 题量分布。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'eval_search_cases',
    description: '按考场（suiteId）、难度（basic/medium/hard）或标签（tag）检索评测题与判据清单。',
    inputSchema: {
      type: 'object',
      properties: {
        suiteId: {
          type: 'string',
          enum: ['persona-continuity', 'scene-prompts', 'memory-compression', 'agent-tasks', 'skill-security'],
        },
        difficulty: { type: 'string', enum: ['basic', 'medium', 'hard'] },
        tag: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'eval_estimate_cost',
    description: '静态预估运行指定考场或单题的 Agent / Judge 模型调用次数与 Token 预算（零费用）。',
    inputSchema: {
      type: 'object',
      properties: {
        suiteId: { type: 'string' },
        caseIds: { type: 'array', items: { type: 'string' } },
        mode: { type: 'string', enum: ['mock', 'real'], default: 'real' },
        k: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
        maxModelCalls: { type: 'integer', minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'eval_run_suite',
    description: '执行指定考场的整套评测并落盘报告；real 模式必须显式传 confirmCost=true。',
    inputSchema: {
      type: 'object',
      required: ['suiteId'],
      properties: {
        suiteId: {
          type: 'string',
          enum: ['persona-continuity', 'scene-prompts', 'memory-compression', 'agent-tasks', 'skill-security'],
        },
        mode: { type: 'string', enum: ['mock', 'real'], default: 'mock' },
        model: { type: 'string' },
        baseUrl: { type: 'string' },
        roleId: { type: 'string' },
        k: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
        confirmCost: { type: 'boolean', default: false },
        maxModelCalls: { type: 'integer', minimum: 1, maximum: 500 },
        saveReport: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'eval_run_case',
    description: '快速执行单个或多个指定 caseId 的评测并落盘报告；real 模式必须显式传 confirmCost=true。',
    inputSchema: {
      type: 'object',
      required: ['caseIds'],
      properties: {
        caseIds: { type: 'array', items: { type: 'string' }, minItems: 1 },
        mode: { type: 'string', enum: ['mock', 'real'], default: 'mock' },
        model: { type: 'string' },
        baseUrl: { type: 'string' },
        roleId: { type: 'string' },
        k: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
        confirmCost: { type: 'boolean', default: false },
        maxModelCalls: { type: 'integer', minimum: 1, maximum: 500 },
        saveReport: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'eval_get_report',
    description: '读取指定文件名或 latest 的统一评测报告；传 listOnly=true 时返回历史报告列表。',
    inputSchema: {
      type: 'object',
      properties: {
        fileName: { type: 'string', default: 'latest' },
        suiteId: { type: 'string' },
        listOnly: { type: 'boolean', default: false },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'eval_compare_reports',
    description: '对比两份质量验收 2.0 报告，返回通过率/耗时/Token/天花板差值与退步置顶的逐题 Diff。',
    inputSchema: {
      type: 'object',
      required: ['baselineFile', 'candidateFile'],
      properties: {
        baselineFile: { type: 'string' },
        candidateFile: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
] as const

export interface CallEvalMcpToolOptions {
  reportsDir?: string
  engineOptions?: RunUnifiedEvalOptions
}

function asOptionalSuiteId(value: unknown): EvalSuiteId | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const trimmed = value.trim()
  if (!isValidEvalSuiteId(trimmed)) {
    throw new Error(`未知考场 ID：${trimmed}`)
  }
  return trimmed
}

function asOptionalDifficulty(value: unknown): EvalDifficulty | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const trimmed = value.trim()
  if (trimmed !== 'basic' && trimmed !== 'medium' && trimmed !== 'hard') {
    throw new Error(`difficulty 只支持 basic / medium / hard，当前值为 ${trimmed}`)
  }
  return trimmed
}

function asMode(value: unknown, fallback: EvalRunMode): EvalRunMode {
  if (value === undefined || value === null || value === '') return fallback
  if (value !== 'mock' && value !== 'real') {
    throw new Error(`mode 只支持 mock 或 real，当前值为 ${String(value)}`)
  }
  return value
}

function asStringArray(value: unknown): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error('caseIds 必须是字符串数组')
  }
  return value
}

/** 执行单个 MCP 工具并返回可序列化结果对象。 */
export async function callEvalMcpTool(
  toolName: string,
  rawArgs: Record<string, unknown> = {},
  options: CallEvalMcpToolOptions = {},
): Promise<unknown> {
  const reportsDir = options.reportsDir ?? DEFAULT_UNIFIED_REPORTS_DIR

  switch (toolName) {
    case 'eval_list_suites': {
      const suites = listEvalSuites()
      return { suites, totalSuites: suites.length }
    }

    case 'eval_search_cases': {
      const suiteId = asOptionalSuiteId(rawArgs.suiteId)
      const difficulty = asOptionalDifficulty(rawArgs.difficulty)
      const tag = typeof rawArgs.tag === 'string' && rawArgs.tag.trim() ? rawArgs.tag.trim() : undefined
      const cases = listEvalCases({ suiteId, difficulty, tag })
      return { totalCases: cases.length, cases }
    }

    case 'eval_estimate_cost': {
      const suiteId = asOptionalSuiteId(rawArgs.suiteId)
      const caseIds = asStringArray(rawArgs.caseIds)
      const mode = asMode(rawArgs.mode, 'real')
      const k = typeof rawArgs.k === 'number' ? rawArgs.k : 1
      const maxModelCalls = typeof rawArgs.maxModelCalls === 'number' ? rawArgs.maxModelCalls : undefined
      const resolved = resolveEvalCases({ suiteId, caseIds })
      return estimateEvalCost({
        scope: resolved.scope,
        suiteId: resolved.suiteId,
        cases: resolved.cases,
        mode,
        k,
        maxModelCalls,
      })
    }

    case 'eval_run_suite': {
      const suiteId = asOptionalSuiteId(rawArgs.suiteId)
      if (!suiteId) throw new Error('eval_run_suite 必须提供有效的 suiteId')
      const report = await runUnifiedEval(
        {
          suiteId,
          target: {
            mode: asMode(rawArgs.mode, 'mock'),
            model: typeof rawArgs.model === 'string' ? rawArgs.model : undefined,
            baseUrl: typeof rawArgs.baseUrl === 'string' ? rawArgs.baseUrl : undefined,
            roleId: typeof rawArgs.roleId === 'string' ? rawArgs.roleId : undefined,
            k: typeof rawArgs.k === 'number' ? rawArgs.k : 1,
          },
          confirmCost: rawArgs.confirmCost === true,
          maxModelCalls: typeof rawArgs.maxModelCalls === 'number' ? rawArgs.maxModelCalls : undefined,
        },
        options.engineOptions,
      )
      const saveReport = rawArgs.saveReport !== false
      const saved = saveReport ? writeUnifiedEvalReport(report, reportsDir) : undefined
      return { reportFile: saved?.fileName, jsonPath: saved?.jsonPath, report }
    }

    case 'eval_run_case': {
      const caseIds = asStringArray(rawArgs.caseIds)
      if (!caseIds || caseIds.length === 0) {
        throw new Error('eval_run_case 必须提供非空 caseIds 数组')
      }
      const report = await runUnifiedEval(
        {
          caseIds,
          target: {
            mode: asMode(rawArgs.mode, 'mock'),
            model: typeof rawArgs.model === 'string' ? rawArgs.model : undefined,
            baseUrl: typeof rawArgs.baseUrl === 'string' ? rawArgs.baseUrl : undefined,
            roleId: typeof rawArgs.roleId === 'string' ? rawArgs.roleId : undefined,
            k: typeof rawArgs.k === 'number' ? rawArgs.k : 1,
          },
          confirmCost: rawArgs.confirmCost === true,
          maxModelCalls: typeof rawArgs.maxModelCalls === 'number' ? rawArgs.maxModelCalls : undefined,
        },
        options.engineOptions,
      )
      const saveReport = rawArgs.saveReport !== false
      const saved = saveReport ? writeUnifiedEvalReport(report, reportsDir) : undefined
      return { reportFile: saved?.fileName, jsonPath: saved?.jsonPath, report }
    }

    case 'eval_get_report': {
      const suiteId = asOptionalSuiteId(rawArgs.suiteId)
      if (rawArgs.listOnly === true) {
        const limit = typeof rawArgs.limit === 'number' ? rawArgs.limit : 20
        return { reports: listUnifiedEvalReports(reportsDir, { suiteId, limit }) }
      }
      const target = typeof rawArgs.fileName === 'string' && rawArgs.fileName.trim()
        ? rawArgs.fileName.trim()
        : 'latest'
      return readUnifiedEvalReport(target, reportsDir, suiteId)
    }

    case 'eval_compare_reports': {
      if (typeof rawArgs.baselineFile !== 'string' || typeof rawArgs.candidateFile !== 'string') {
        throw new Error('eval_compare_reports 必须提供 baselineFile 与 candidateFile')
      }
      const baseline = readUnifiedEvalReport(rawArgs.baselineFile, reportsDir)
      const candidate = readUnifiedEvalReport(rawArgs.candidateFile, reportsDir)
      return compareUnifiedReports(baseline.report, candidate.report, {
        baselineFileName: baseline.fileName,
        candidateFileName: candidate.fileName,
      })
    }

    default:
      throw new Error(`未知 MCP 工具：${toolName}`)
  }
}
