/**
 * 质量验收 2.0 A2A CLI 命令解析与调度器。
 *
 * 背景：外部编码 Agent（Claude Code / Codex / Cursor）与开发者需要无 UI、机器可读、
 *       退出码语义明确的标准命令行入口来拉题、预估费用、单题/整套运行、读报告、做 Diff 和写审阅。
 * 设计意图：全部参数解析、命令执行与格式化放在 TypeScript 模块中以便直接单测；
 *           `scripts/eval-cli.mjs` 只做极薄的 Node 启动壳。
 * 关键约束：
 * - 退出码：0 = 成功/全通过；1 = 评测存在失败；2 = 参数错误/环境缺失/费用护栏拦截
 * - 所有子命令在 `--json` 下严格只向 stdout 输出合法 JSON（进度日志走 stderr 或 `--ndjson`）
 */

import type {
  EvalDifficulty,
  EvalRunMode,
  EvalSuiteId,
  UnifiedEvalReviewVerdict,
} from '../../src/shared/eval-types'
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
  saveUnifiedEvalHumanReview,
  writeUnifiedEvalReport,
} from './report-store'
import { estimateEvalCost } from './scoring'

export const EVAL_CLI_HELP = `
My Agent 质量验收 2.0 A2A CLI

用法：
  node scripts/eval-cli.mjs <command> [options]

子命令：
  list [--suite <id>] [--difficulty basic|medium|hard] [--json]
      列出五大考场及题目元数据。

  estimate (--suite <id> | --case <id1,id2>) [--mode mock|real] [--k <n>] [--max-calls <n>] [--json]
      静态预估 Agent / Judge 调用次数与 Token 预算（不花钱）。

  run (--suite <id> | --case <id1,id2>) [--mode mock|real] [--model <name>] [--base-url <url>]
      [--role <roleId>] [--k <n>] [--confirm-cost] [--max-calls <n>] [--no-save] [--ndjson] [--json]
      执行整套或单题评测；real 模式必须传 --confirm-cost。

  report [fileName|latest] [--suite <id>] [--list] [--limit <n>] [--json]
      读取指定报告或最新报告；加 --list 列出历史报告摘要。

  compare <baselineFile> <candidateFile> [--json]
      对比两份质量验收 2.0 报告（退步置顶、进步与耗时/Token 差值）。

  review --report <file> --case <id> [--trial <0>] --verdict <pass|revise|uncertain>
      [--notes <text>] [--reviewer <name>] [--json]
      写入人工或外部 Agent 审阅结论。

退出码：0 全通过 / 1 评测未通过 / 2 参数、环境或费用护栏错误
`.trim()

export interface ParsedEvalCliArgs {
  command: 'list' | 'estimate' | 'run' | 'report' | 'compare' | 'review' | 'help'
  positionals: string[]
  flags: Record<string, string | boolean>
}

export interface EvalCliOutput {
  exitCode: 0 | 1 | 2
  stdout: string
  stderr?: string
}

const VALUE_FLAGS = new Set([
  'suite',
  'case',
  'cases',
  'difficulty',
  'tag',
  'mode',
  'model',
  'base-url',
  'role',
  'k',
  'max-calls',
  'limit',
  'report',
  'trial',
  'verdict',
  'notes',
  'reviewer',
  'reports-dir',
])

const BOOLEAN_FLAGS = new Set([
  'json',
  'ndjson',
  'confirm-cost',
  'no-save',
  'list',
  'help',
  'h',
])

export function parseEvalCliArgs(argv: readonly string[]): ParsedEvalCliArgs {
  const positionals: string[] = []
  const flags: Record<string, string | boolean> = {}

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--') continue
    if (token === '-h' || token === '--help') {
      flags.help = true
      continue
    }
    if (token.startsWith('--')) {
      const raw = token.slice(2)
      const eqIndex = raw.indexOf('=')
      if (eqIndex >= 0) {
        const key = raw.slice(0, eqIndex)
        const val = raw.slice(eqIndex + 1)
        if (!VALUE_FLAGS.has(key) && !BOOLEAN_FLAGS.has(key)) {
          throw new Error(`未知参数：--${key}`)
        }
        flags[key] = BOOLEAN_FLAGS.has(key) ? val !== 'false' : val
        continue
      }
      if (BOOLEAN_FLAGS.has(raw)) {
        flags[raw] = true
        continue
      }
      if (VALUE_FLAGS.has(raw)) {
        const next = argv[i + 1]
        if (next === undefined || next.startsWith('--')) {
          throw new Error(`参数 --${raw} 缺少取值`)
        }
        flags[raw] = next
        i += 1
        continue
      }
      throw new Error(`未知参数：--${raw}`)
    }
    positionals.push(token)
  }

  if (flags.help || positionals.length === 0) {
    return { command: 'help', positionals: [], flags }
  }

  const cmd = positionals[0]
  if (
    cmd !== 'list'
    && cmd !== 'estimate'
    && cmd !== 'run'
    && cmd !== 'report'
    && cmd !== 'compare'
    && cmd !== 'review'
  ) {
    throw new Error(`未知子命令：${cmd}`)
  }

  return { command: cmd, positionals: positionals.slice(1), flags }
}

function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const value = flags[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function parseIntFlag(flags: Record<string, string | boolean>, key: string): number | undefined {
  const raw = getStringFlag(flags, key)
  if (!raw) return undefined
  const num = Number(raw)
  if (!Number.isInteger(num)) {
    throw new Error(`参数 --${key} 必须是整数，当前值为 ${raw}`)
  }
  return num
}

function parseCaseIds(flags: Record<string, string | boolean>): string[] | undefined {
  const raw = getStringFlag(flags, 'case') ?? getStringFlag(flags, 'cases')
  if (!raw) return undefined
  return raw.split(',').map((item) => item.trim()).filter(Boolean)
}

function parseSuiteFlag(flags: Record<string, string | boolean>): EvalSuiteId | undefined {
  const raw = getStringFlag(flags, 'suite')
  if (!raw) return undefined
  if (!isValidEvalSuiteId(raw)) {
    throw new Error(`未知考场 ID：${raw}（可选：persona-continuity, scene-prompts, memory-compression, agent-tasks, skill-security）`)
  }
  return raw
}

function parseDifficultyFlag(flags: Record<string, string | boolean>): EvalDifficulty | undefined {
  const raw = getStringFlag(flags, 'difficulty')
  if (!raw) return undefined
  if (raw !== 'basic' && raw !== 'medium' && raw !== 'hard') {
    throw new Error(`--difficulty 只支持 basic / medium / hard，当前值为 ${raw}`)
  }
  return raw
}

function parseModeFlag(flags: Record<string, string | boolean>): EvalRunMode {
  const raw = getStringFlag(flags, 'mode') ?? 'mock'
  if (raw !== 'mock' && raw !== 'real') {
    throw new Error(`--mode 只支持 mock 或 real，当前值为 ${raw}`)
  }
  return raw
}

function parseVerdictFlag(flags: Record<string, string | boolean>): UnifiedEvalReviewVerdict {
  const raw = getStringFlag(flags, 'verdict')
  if (raw !== 'pass' && raw !== 'revise' && raw !== 'uncertain') {
    throw new Error(`--verdict 只支持 pass / revise / uncertain，当前值为 ${String(raw ?? '')}`)
  }
  return raw
}

/**
 * 执行一次 A2A CLI 调用并返回结构化退出码与输出文本。
 */
export async function executeEvalCli(
  argv: readonly string[],
  runtimeOpts: {
    reportsDir?: string
    onNdjsonLine?: (line: string) => void
    engineOptions?: RunUnifiedEvalOptions
  } = {},
): Promise<EvalCliOutput> {
  const wantJson = argv.includes('--json')
  try {
    const parsed = parseEvalCliArgs(argv)
    if (parsed.command === 'help') {
      return { exitCode: 0, stdout: EVAL_CLI_HELP }
    }

    const asJson = Boolean(parsed.flags.json)
    const reportsDir = getStringFlag(parsed.flags, 'reports-dir') ?? runtimeOpts.reportsDir ?? DEFAULT_UNIFIED_REPORTS_DIR

    if (parsed.command === 'list') {
      const suiteId = parseSuiteFlag(parsed.flags)
      const difficulty = parseDifficultyFlag(parsed.flags)
      const tag = getStringFlag(parsed.flags, 'tag')
      const suites = listEvalSuites()
      const cases = listEvalCases({ suiteId, difficulty, tag })
      const payload = { suites, totalCases: cases.length, cases }
      if (asJson) return { exitCode: 0, stdout: JSON.stringify(payload, null, 2) }
      const lines = [
        `共 ${suites.length} 个考场，当前筛选命中 ${cases.length} 道题：`,
        ...suites.map((s) => `  - ${s.id} (${s.name})：${s.caseCount} 题 [basic:${s.difficulties.basic} medium:${s.difficulties.medium} hard:${s.difficulties.hard}]`),
        '',
        ...cases.map((c) => `  [${c.id}] (${c.suiteId} · ${c.difficulty}) ${c.description}`),
      ]
      return { exitCode: 0, stdout: lines.join('\n') }
    }

    if (parsed.command === 'estimate') {
      const suiteId = parseSuiteFlag(parsed.flags)
      const caseIds = parseCaseIds(parsed.flags)
      const mode = parseModeFlag(parsed.flags)
      const k = parseIntFlag(parsed.flags, 'k') ?? 1
      const maxModelCalls = parseIntFlag(parsed.flags, 'max-calls')
      const resolved = resolveEvalCases({ suiteId, caseIds })
      const estimate = estimateEvalCost({
        scope: resolved.scope,
        suiteId: resolved.suiteId,
        cases: resolved.cases,
        mode,
        k,
        maxModelCalls,
      })
      if (asJson) return { exitCode: 0, stdout: JSON.stringify(estimate, null, 2) }
      return {
        exitCode: 0,
        stdout: [
          `范围：${estimate.scope === 'suite' ? estimate.suiteId : estimate.caseIds.join(', ')}（${estimate.totalCases} 题 × k=${estimate.k}，模式 ${estimate.mode}）`,
          `预计调用：Agent ${estimate.estimatedAgentCalls} 次 + Judge ${estimate.estimatedJudgeCalls} 次 = 共 ${estimate.estimatedTotalModelCalls} 次（上限 ${estimate.maxModelCalls}）`,
          `预计 Token：输入约 ${estimate.estimatedInputTokens} / 输出约 ${estimate.estimatedOutputTokens}`,
          estimate.exceedsMaxCallsLimit ? '警告：预计调用次数超过 max-calls 安全上限！' : '状态：在安全预算范围内。',
        ].join('\n'),
      }
    }

    if (parsed.command === 'run') {
      const suiteId = parseSuiteFlag(parsed.flags)
      const caseIds = parseCaseIds(parsed.flags)
      const mode = parseModeFlag(parsed.flags)
      const k = parseIntFlag(parsed.flags, 'k') ?? 1
      const maxModelCalls = parseIntFlag(parsed.flags, 'max-calls')
      const ndjson = Boolean(parsed.flags.ndjson)
      const noSave = Boolean(parsed.flags['no-save'])

      const report = await runUnifiedEval(
        {
          suiteId,
          caseIds,
          target: {
            mode,
            model: getStringFlag(parsed.flags, 'model'),
            baseUrl: getStringFlag(parsed.flags, 'base-url'),
            roleId: getStringFlag(parsed.flags, 'role'),
            k,
          },
          confirmCost: Boolean(parsed.flags['confirm-cost']),
          maxModelCalls,
        },
        {
          ...runtimeOpts.engineOptions,
          onProgress: (ev) => {
            runtimeOpts.engineOptions?.onProgress?.(ev)
            if (ndjson) {
              runtimeOpts.onNdjsonLine?.(JSON.stringify(ev))
            }
          },
        },
      )

      const saved = noSave ? undefined : writeUnifiedEvalReport(report, reportsDir)
      const payload = {
        reportFile: saved?.fileName,
        jsonPath: saved?.jsonPath,
        markdownPath: saved?.markdownPath,
        report,
      }

      const exitCode: 0 | 1 = report.pass ? 0 : 1
      if (asJson) {
        return { exitCode, stdout: JSON.stringify(payload, null, 2) }
      }
      const lines = [
        `[${report.pass ? 'PASS' : 'FAIL'}] ${report.suiteName ?? report.suiteId ?? '自定义题集'} · ${report.passedCases}/${report.totalCases} (${Math.round(report.passRate * 100)}%) · ceiling=${report.ceilingLevel} · ${report.totalDurationMs}ms`,
        ...(saved ? [`报告已写入：${saved.jsonPath}`] : []),
        ...report.cases
          .filter((c) => !c.pass)
          .map((c) => `  ✗ ${c.id} (${c.passes}/${c.k}) ${c.description}${c.error ? ` — ${c.error}` : ''}`),
      ]
      return { exitCode, stdout: lines.join('\n') }
    }

    if (parsed.command === 'report') {
      const suiteId = parseSuiteFlag(parsed.flags)
      if (parsed.flags.list || parsed.positionals.length === 0) {
        const limit = parseIntFlag(parsed.flags, 'limit') ?? 20
        const list = listUnifiedEvalReports(reportsDir, { suiteId, limit })
        if (asJson) return { exitCode: 0, stdout: JSON.stringify({ reports: list }, null, 2) }
        if (list.length === 0) return { exitCode: 0, stdout: '暂无统一评测报告。' }
        return {
          exitCode: 0,
          stdout: list
            .map((r) => `${r.fileName} | ${r.mode} | ${r.model} | ${r.passedCases}/${r.totalCases} | ceiling=${r.ceilingLevel}`)
            .join('\n'),
        }
      }

      const target = parsed.positionals[0]
      const loaded = readUnifiedEvalReport(target, reportsDir, suiteId)
      if (asJson) return { exitCode: 0, stdout: JSON.stringify(loaded, null, 2) }
      return {
        exitCode: 0,
        stdout: `${loaded.fileName} (${loaded.report.pass ? 'PASS' : 'FAIL'} · ${loaded.report.passedCases}/${loaded.report.totalCases} · ceiling=${loaded.report.ceilingLevel})`,
      }
    }

    if (parsed.command === 'compare') {
      if (parsed.positionals.length < 2) {
        throw new Error('compare 需要提供两个报告文件名：<baselineFile> <candidateFile>')
      }
      const base = readUnifiedEvalReport(parsed.positionals[0], reportsDir)
      const cand = readUnifiedEvalReport(parsed.positionals[1], reportsDir)
      const diff = compareUnifiedReports(base.report, cand.report, {
        baselineFileName: base.fileName,
        candidateFileName: cand.fileName,
      })
      const exitCode: 0 | 1 = diff.summary.regressedCount > 0 ? 1 : 0
      if (asJson) return { exitCode, stdout: JSON.stringify(diff, null, 2) }
      const lines = [
        `对比：${base.fileName} (${base.report.target.model}) → ${cand.fileName} (${cand.report.target.model})`,
        `通过率变化：${Math.round(diff.summary.passRateDelta * 100)}% · 退步 ${diff.summary.regressedCount} · 进步 ${diff.summary.improvedCount} · 天花板 ${diff.baseline.ceilingLevel} → ${diff.candidate.ceilingLevel}`,
        ...diff.cases
          .filter((c) => c.change === 'regressed' || c.change === 'improved')
          .map((c) => `  [${c.change.toUpperCase()}] ${c.caseId} — ${c.description}`),
      ]
      return { exitCode, stdout: lines.join('\n') }
    }

    if (parsed.command === 'review') {
      const reportFile = getStringFlag(parsed.flags, 'report')
      const caseId = getStringFlag(parsed.flags, 'case')
      if (!reportFile || !caseId) {
        throw new Error('review 必须提供 --report <file> 与 --case <id>')
      }
      const trialIndex = parseIntFlag(parsed.flags, 'trial') ?? 0
      const verdict = parseVerdictFlag(parsed.flags)
      const notes = getStringFlag(parsed.flags, 'notes') ?? ''
      const reviewer = getStringFlag(parsed.flags, 'reviewer') ?? 'a2a-agent'
      const saved = saveUnifiedEvalHumanReview(
        { reportFile, caseId, trialIndex, verdict, notes, reviewer },
        reportsDir,
      )
      if (asJson) return { exitCode: 0, stdout: JSON.stringify({ review: saved }, null, 2) }
      return {
        exitCode: 0,
        stdout: `已保存审阅结论：${saved.reportFile} · ${saved.caseId} #${saved.trialIndex} → ${saved.verdict}`,
      }
    }

    throw new Error(`未处理的子命令：${parsed.command}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (wantJson) {
      return { exitCode: 2, stdout: JSON.stringify({ error: message }, null, 2) }
    }
    return { exitCode: 2, stdout: '', stderr: `错误：${message}` }
  }
}
