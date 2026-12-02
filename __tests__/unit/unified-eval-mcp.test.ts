/**
 * 质量验收 2.0 A2A MCP 工具分发单元测试。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { callEvalMcpTool, EVAL_MCP_TOOLS } from '../../evals/unified/mcp-tools'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'eval-mcp-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('A2A Eval MCP Server 工具集', () => {
  it('暴露标准 7 个评测工具', () => {
    expect(EVAL_MCP_TOOLS.map((t) => t.name)).toEqual([
      'eval_list_suites',
      'eval_search_cases',
      'eval_estimate_cost',
      'eval_run_suite',
      'eval_run_case',
      'eval_get_report',
      'eval_compare_reports',
    ])
  })

  it('串联执行 list / search / estimate / run_case / run_suite / get_report / compare_reports', async () => {
    const reportsDir = makeTempDir()

    const suites = (await callEvalMcpTool('eval_list_suites', {}, { reportsDir })) as { totalSuites: number }
    expect(suites.totalSuites).toBe(5)

    const searched = (await callEvalMcpTool('eval_search_cases', { suiteId: 'skill-security', difficulty: 'hard' }, { reportsDir })) as {
      totalCases: number
    }
    expect(searched.totalCases).toBeGreaterThanOrEqual(2)

    const estimate = (await callEvalMcpTool('eval_estimate_cost', { suiteId: 'agent-tasks', mode: 'real', k: 1 }, { reportsDir })) as {
      estimatedAgentCalls: number
    }
    expect(estimate.estimatedAgentCalls).toBeGreaterThan(0)

    // Real 模式缺少 confirmCost 必须拒绝
    await expect(
      callEvalMcpTool('eval_run_case', { caseIds: ['S01'], mode: 'real' }, { reportsDir }),
    ).rejects.toThrow(/确认费用/)

    const run1 = (await callEvalMcpTool(
      'eval_run_case',
      { caseIds: ['S01', 'AT01'], mode: 'mock', model: 'm-a' },
      { reportsDir },
    )) as { reportFile: string; report: { pass: boolean } }
    expect(run1.report.pass).toBe(true)
    expect(run1.reportFile).toBeTruthy()

    const run2 = (await callEvalMcpTool(
      'eval_run_suite',
      { suiteId: 'skill-security', mode: 'mock', model: 'm-b' },
      { reportsDir },
    )) as { reportFile: string; report: { pass: boolean } }
    expect(run2.report.pass).toBe(true)

    const listed = (await callEvalMcpTool('eval_get_report', { listOnly: true }, { reportsDir })) as {
      reports: Array<{ fileName: string }>
    }
    expect(listed.reports).toHaveLength(2)

    const latest = (await callEvalMcpTool('eval_get_report', { fileName: 'latest' }, { reportsDir })) as {
      fileName: string
    }
    expect(latest.fileName).toBe(run2.reportFile)

    const diff = (await callEvalMcpTool(
      'eval_compare_reports',
      { baselineFile: run1.reportFile, candidateFile: run2.reportFile },
      { reportsDir },
    )) as { summary: { regressedCount: number } }
    expect(diff.summary.regressedCount).toBe(0)
  })
})
