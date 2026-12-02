/**
 * 统一评测报告持久化与人工/A2A 审阅存储。
 *
 * 背景：统一引擎产出的 2.0 报告需要同时被桌面 Debug、CLI 与 MCP Server 读取和对比，
 *       且不能干扰 `eval-reports/` 下存量的旧版 Persona / Skill 报告。
 * 设计意图：独立落盘在 `eval-reports/unified/`，每份报告同步写 JSON（机器真相）与
 *           Markdown（人类可读），审阅记录集中在同目录 `reviews.json`。
 * 关键约束：
 * - 所有文件名入参必须做防目录穿越校验，仅允许 basename（不含 `/`、`\`、`..`）
 * - 写入前强制递归脱敏，确保绝不把 API Key 或 basic-auth 写入磁盘
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  EvalSuiteId,
  UnifiedEvalHumanReviewEntry,
  UnifiedEvalReport,
  UnifiedEvalReportSummary,
} from '../../src/shared/eval-types'
import { redactSensitiveText } from '../../electron/main/utils/text-capture'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_UNIFIED_REPORTS_DIR = path.resolve(currentDir, '..', '..', 'eval-reports', 'unified')
const REVIEWS_FILE_NAME = 'reviews.json'
const REPORT_FILE_PATTERN = /\.unified-eval\.json$/

function sanitizeBaseUrl(raw: string): string {
  try {
    const url = new URL(raw)
    if (url.username) url.username = '[REDACTED]'
    if (url.password) url.password = '[REDACTED]'
    return redactSensitiveText(url.toString())
  } catch {
    return redactSensitiveText(raw)
  }
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') return redactSensitiveText(value)
  if (Array.isArray(value)) return value.map(sanitizeValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, sanitizeValue(item)]),
  )
}

/** 落盘或返回前对统一报告做全量脱敏。 */
export function sanitizeUnifiedEvalReport(report: UnifiedEvalReport): UnifiedEvalReport {
  const sanitized = sanitizeValue(report) as UnifiedEvalReport
  return {
    ...sanitized,
    target: {
      ...sanitized.target,
      baseUrl: sanitizeBaseUrl(sanitized.target.baseUrl),
    },
    cases: sanitized.cases.map((item) => ({
      ...item,
      trials: item.trials.map((trial) => ({
        ...trial,
        agentInput: trial.agentInput
          ? { ...trial.agentInput, baseUrl: sanitizeBaseUrl(trial.agentInput.baseUrl) }
          : undefined,
      })),
    })),
  }
}

function assertSafeFileName(fileName: string): string {
  const trimmed = fileName.trim()
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..') || path.basename(trimmed) !== trimmed) {
    throw new Error(`非法报告文件名：${fileName}`)
  }
  return trimmed
}

function slugifySegment(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'run'
}

export function formatUnifiedEvalReportMarkdown(report: UnifiedEvalReport): string {
  const safe = sanitizeUnifiedEvalReport(report)
  const pct = (rate: number) => `${Math.round(rate * 100)}%`
  const lines = [
    `# 质量验收 2.0 报告 — ${safe.suiteName ?? safe.suiteId ?? '自定义题集'}`,
    '',
    `- 报告 ID：\`${safe.id}\``,
    `- 时间：${safe.timestamp}`,
    `- 模式：${safe.mode === 'real' ? '真实验收 (real)' : '模拟试跑 (mock)'}`,
    `- 模型：\`${safe.target.model}\`${safe.target.roleId ? ` · 角色：\`${safe.target.roleId}\`` : ''}`,
    `- Base URL：${safe.target.baseUrl}`,
    `- 稳定性：pass^${safe.target.k}`,
    `- 结果：**${safe.pass ? 'PASS' : 'FAIL'}**（${safe.passedCases}/${safe.totalCases}，${pct(safe.passRate)}）`,
    `- 难度天花板（ceiling_level）：\`${safe.ceilingLevel}\``,
    `- 耗时：${safe.totalDurationMs}ms · 模型调用：${safe.modelCallsExecuted} 次${safe.abortedByBudget ? '（触发预算上限中止）' : ''}`,
    '',
    '| 难度 | 通过 / 总数 | 通过率 |',
    '|---|---:|---:|',
    `| basic | ${safe.difficultyBreakdown.basic.passed}/${safe.difficultyBreakdown.basic.total} | ${pct(safe.difficultyBreakdown.basic.passRate)} |`,
    `| medium | ${safe.difficultyBreakdown.medium.passed}/${safe.difficultyBreakdown.medium.total} | ${pct(safe.difficultyBreakdown.medium.passRate)} |`,
    `| hard | ${safe.difficultyBreakdown.hard.passed}/${safe.difficultyBreakdown.hard.total} | ${pct(safe.difficultyBreakdown.hard.passRate)} |`,
    '',
    '| 题号 | 难度 | 通过次数 | 结果 | 平均耗时 | 描述 |',
    '|---|---|---:|---|---:|---|',
    ...safe.cases.map((item) =>
      `| ${item.id} | ${item.difficulty} | ${item.passes}/${item.k} | ${item.pass ? 'PASS' : 'FAIL'} | ${item.avgDurationMs}ms | ${item.description.replace(/\|/g, '\\|')} |`),
  ]

  for (const item of safe.cases) {
    lines.push('', `## ${item.id} · ${item.description}`, '')
    for (const trial of item.trials) {
      lines.push(`### Trial ${trial.trialIndex + 1} — ${trial.pass ? 'PASS' : 'FAIL'} (${trial.durationMs}ms)`, '')
      if (trial.error) {
        lines.push(`- 运行错误：${trial.error}`, '')
      }
      if (trial.agentTexts.length > 0) {
        lines.push('**Agent 回复**', '', ...trial.agentTexts.map((t) => `> ${t.replace(/\r?\n/g, '\n> ')}`), '')
      }
      for (const gr of trial.graderResults) {
        lines.push(`- **${gr.graderName}**：${gr.result.pass ? 'PASS' : 'FAIL'}`)
        for (const v of gr.result.violations) lines.push(`  - 违规：${v}`)
      }
      lines.push('')
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}

export function writeUnifiedEvalReport(
  report: UnifiedEvalReport,
  outputDir: string = DEFAULT_UNIFIED_REPORTS_DIR,
): { fileName: string; jsonPath: string; markdownPath: string } {
  mkdirSync(outputDir, { recursive: true })
  const safe = sanitizeUnifiedEvalReport(report)
  const stamp = safe.timestamp.replace(/[:.]/g, '-')
  const scopeTag = safe.scope === 'suite'
    ? slugifySegment(safe.suiteId ?? 'suite')
    : `cases-${slugifySegment(safe.cases.map((c) => c.id).slice(0, 3).join('-'))}`
  const statusTag = safe.pass ? 'pass' : 'fail'
  const stem = `${stamp}-${scopeTag}-${safe.mode}-${statusTag}`
  const fileName = `${stem}.unified-eval.json`
  const jsonPath = path.join(outputDir, fileName)
  const markdownPath = path.join(outputDir, `${stem}.md`)

  writeFileSync(jsonPath, `${JSON.stringify(safe, null, 2)}\n`, 'utf-8')
  writeFileSync(markdownPath, formatUnifiedEvalReportMarkdown(safe), 'utf-8')
  return { fileName, jsonPath, markdownPath }
}

function toReportSummary(fileName: string, report: UnifiedEvalReport): UnifiedEvalReportSummary {
  return {
    fileName,
    id: report.id,
    timestamp: report.timestamp,
    scope: report.scope,
    suiteId: report.suiteId,
    suiteName: report.suiteName,
    mode: report.mode,
    model: report.target.model,
    roleId: report.target.roleId,
    k: report.target.k,
    pass: report.pass,
    passedCases: report.passedCases,
    totalCases: report.totalCases,
    passRate: report.passRate,
    ceilingLevel: report.ceilingLevel,
    totalDurationMs: report.totalDurationMs,
  }
}

export function listUnifiedEvalReports(
  outputDir: string = DEFAULT_UNIFIED_REPORTS_DIR,
  filter?: { suiteId?: EvalSuiteId; limit?: number },
): UnifiedEvalReportSummary[] {
  if (!existsSync(outputDir)) return []
  const files = readdirSync(outputDir).filter((name) => REPORT_FILE_PATTERN.test(name))
  const summaries: UnifiedEvalReportSummary[] = []

  for (const fileName of files) {
    try {
      const raw = readFileSync(path.join(outputDir, fileName), 'utf-8')
      const parsed = JSON.parse(raw) as Partial<UnifiedEvalReport>
      if (parsed.schemaVersion !== '2.0' || !Array.isArray(parsed.cases)) continue
      if (filter?.suiteId && parsed.suiteId !== filter.suiteId) continue
      summaries.push(toReportSummary(fileName, parsed as UnifiedEvalReport))
    } catch {
      // 损坏的报告文件跳过，不影响其他历史报告读取
    }
  }

  summaries.sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.fileName.localeCompare(a.fileName))
  return filter?.limit ? summaries.slice(0, filter.limit) : summaries
}

/**
 * 读取指定统一报告；支持传入 `'latest'` 读取最新报告。
 *
 * 关键约束：拒绝任何带路径分隔符或 `..` 的文件名，防止目录穿越。
 */
export function readUnifiedEvalReport(
  fileNameOrLatest: string,
  outputDir: string = DEFAULT_UNIFIED_REPORTS_DIR,
  suiteId?: EvalSuiteId,
): { fileName: string; report: UnifiedEvalReport } {
  let targetFile = fileNameOrLatest.trim()
  if (targetFile === 'latest') {
    const list = listUnifiedEvalReports(outputDir, { suiteId, limit: 1 })
    if (list.length === 0) {
      throw new Error(suiteId ? `考场 ${suiteId} 暂无统一评测报告` : '暂无统一评测报告')
    }
    targetFile = list[0].fileName
  } else {
    targetFile = assertSafeFileName(targetFile)
  }

  const fullPath = path.join(outputDir, targetFile)
  if (!existsSync(fullPath)) {
    throw new Error(`评测报告不存在：${targetFile}`)
  }
  const parsed = JSON.parse(readFileSync(fullPath, 'utf-8')) as Partial<UnifiedEvalReport>
  if (parsed.schemaVersion !== '2.0' || !Array.isArray(parsed.cases)) {
    throw new Error(`文件不是有效的质量验收 2.0 报告：${targetFile}`)
  }
  return { fileName: targetFile, report: parsed as UnifiedEvalReport }
}

function readAllReviews(outputDir: string): UnifiedEvalHumanReviewEntry[] {
  const reviewsPath = path.join(outputDir, REVIEWS_FILE_NAME)
  if (!existsSync(reviewsPath)) return []
  try {
    const parsed = JSON.parse(readFileSync(reviewsPath, 'utf-8'))
    return Array.isArray(parsed) ? (parsed as UnifiedEvalHumanReviewEntry[]) : []
  } catch {
    return []
  }
}

/** 写入或更新某份报告中某道题的审阅结论（支持人工与外部 A2A 审阅）。 */
export function saveUnifiedEvalHumanReview(
  entry: Omit<UnifiedEvalHumanReviewEntry, 'updatedAt'>,
  outputDir: string = DEFAULT_UNIFIED_REPORTS_DIR,
): UnifiedEvalHumanReviewEntry {
  const safeReportFile = assertSafeFileName(entry.reportFile)
  mkdirSync(outputDir, { recursive: true })
  const all = readAllReviews(outputDir)
  const saved: UnifiedEvalHumanReviewEntry = {
    ...entry,
    reportFile: safeReportFile,
    notes: redactSensitiveText(entry.notes),
    updatedAt: new Date().toISOString(),
  }

  const index = all.findIndex(
    (item) =>
      item.reportFile === saved.reportFile
      && item.caseId === saved.caseId
      && item.trialIndex === saved.trialIndex,
  )
  if (index >= 0) {
    all[index] = saved
  } else {
    all.push(saved)
  }

  writeFileSync(path.join(outputDir, REVIEWS_FILE_NAME), `${JSON.stringify(all, null, 2)}\n`, 'utf-8')
  return saved
}

export function loadUnifiedEvalHumanReviews(
  reportFile: string,
  outputDir: string = DEFAULT_UNIFIED_REPORTS_DIR,
): UnifiedEvalHumanReviewEntry[] {
  const safeReportFile = assertSafeFileName(reportFile)
  return readAllReviews(outputDir).filter((item) => item.reportFile === safeReportFile)
}
