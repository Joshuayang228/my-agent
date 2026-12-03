/**
 * 质量验收 2.0 统一引擎、评分统计、双报告 Diff、报告存储与 A2A CLI 单元测试。
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadEvalEnvironment } from '../../evals/eval-config'
import { REGISTERED_EVAL_SCENARIOS } from '../../evals/scenario-registry'
import { SKILL_EVAL_CASES } from '../../evals/skill/cases'
import {
  compareUnifiedReports,
  computeCeilingLevel,
  computeDifficultyBreakdown,
  DETERMINISTIC_HARNESS_CASE_IDS,
  estimateEvalCost,
  executeEvalCli,
  getEvalCaseById,
  listEvalCases,
  listEvalSuites,
  listUnifiedEvalReports,
  loadDeclarativeEvalCases,
  loadUnifiedEvalHumanReviews,
  parseEvalCliArgs,
  readUnifiedEvalReport,
  resolveEvalCases,
  runUnifiedEval,
  saveCustomEvalCase,
  saveUnifiedEvalHumanReview,
  writeUnifiedEvalReport,
} from '../../evals/unified'
import type { UnifiedEvalReport } from '../../src/shared/eval-types'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'unified-eval-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('统一考场与题库注册表', () => {
  it('完整接入全部存量与扩容题（>= 40 题），五大考场均覆盖 basic/medium/hard，无遗漏无重复', () => {
    const suites = listEvalSuites()
    expect(suites).toHaveLength(5)

    for (const suite of suites) {
      expect(suite.difficulties.basic, `${suite.id} 应有 basic 题`).toBeGreaterThanOrEqual(1)
      expect(suite.difficulties.medium, `${suite.id} 应有 medium 题`).toBeGreaterThanOrEqual(1)
      expect(suite.difficulties.hard, `${suite.id} 应有 hard 题`).toBeGreaterThanOrEqual(1)
    }

    const allCases = listEvalCases()
    const llmScenarios = REGISTERED_EVAL_SCENARIOS.filter((r) => !DETERMINISTIC_HARNESS_CASE_IDS.has(r.scenario.id))
    const expectedBuiltinTotal = llmScenarios.length + SKILL_EVAL_CASES.length
    // 支持动态注入 evals/custom/*.json 与 Skill/Role evals.json，总题数 >= 内置真实 LLM 题数
    expect(allCases.length).toBeGreaterThanOrEqual(expectedBuiltinTotal)
    expect(expectedBuiltinTotal).toBeGreaterThanOrEqual(40)

    const ids = allCases.map((c) => c.id)
    expect(new Set(ids).size).toBe(allCases.length)

    for (const reg of llmScenarios) {
      expect(getEvalCaseById(reg.scenario.id)).toBeDefined()
    }
    for (const skillCase of SKILL_EVAL_CASES) {
      expect(getEvalCaseById(skillCase.id)).toBeDefined()
    }
  })

  it('resolveEvalCases 支持整套与单题解析，并拦截非法 ID 与跨考场错配', () => {
    const single = resolveEvalCases({ caseIds: ['s01'] })
    expect(single.scope).toBe('cases')
    expect(single.suiteId).toBe('skill-security')
    expect(single.cases.map((c) => c.id)).toEqual(['S01'])

    const suite = resolveEvalCases({ suiteId: 'agent-tasks' })
    expect(suite.scope).toBe('suite')
    expect(suite.cases.length).toBeGreaterThanOrEqual(5)

    expect(() => resolveEvalCases({})).toThrow(/必须指定/)
    expect(() => resolveEvalCases({ caseIds: ['NOT_EXISTS'] })).toThrow(/未知评测题/)
    expect(() => resolveEvalCases({ suiteId: 'agent-tasks', caseIds: ['S01'] })).toThrow(/不属于/)
  })
})

describe('难度分布、ceiling_level 与成本预估', () => {
  it('按 basic -> medium -> hard 递进计算 ceiling_level', () => {
    const fullPass = computeDifficultyBreakdown([
      { difficulty: 'basic', pass: true },
      { difficulty: 'medium', pass: true },
      { difficulty: 'hard', pass: true },
    ])
    expect(computeCeilingLevel(fullPass)).toBe('hard')

    // basic 未达标（50% < 60%）时，即便 hard 通过也不可越级晋升
    const blockedAtBasic = computeDifficultyBreakdown([
      { difficulty: 'basic', pass: true },
      { difficulty: 'basic', pass: false },
      { difficulty: 'hard', pass: true },
    ])
    expect(computeCeilingLevel(blockedAtBasic)).toBe('none')

    // 某档位没有题目时跳过不惩罚
    const skipEmptyBasic = computeDifficultyBreakdown([
      { difficulty: 'medium', pass: true },
      { difficulty: 'hard', pass: false },
    ])
    expect(computeCeilingLevel(skipEmptyBasic)).toBe('medium')
  })

  it('estimateEvalCost 在 mock 模式预估 0 次调用，real 模式准确累加并检查上限', () => {
    const resolved = resolveEvalCases({ suiteId: 'persona-continuity' })
    const mockEst = estimateEvalCost({
      scope: 'suite',
      suiteId: 'persona-continuity',
      cases: resolved.cases,
      mode: 'mock',
      k: 3,
    })
    expect(mockEst.estimatedTotalModelCalls).toBe(0)
    expect(mockEst.exceedsMaxCallsLimit).toBe(false)

    const realEst = estimateEvalCost({
      scope: 'suite',
      suiteId: 'persona-continuity',
      cases: resolved.cases,
      mode: 'real',
      k: 2,
      maxModelCalls: 5,
    })
    expect(realEst.estimatedAgentCalls).toBeGreaterThan(0)
    expect(realEst.estimatedJudgeCalls).toBeGreaterThan(0)
    expect(realEst.exceedsMaxCallsLimit).toBe(true)
  })
})

describe('UnifiedEvalEngine 运行与安全护栏', () => {
  it('Mock 模式可跑通单题 Skill(S01)、Persona(B02) 与工具闭环(F01)，且不污染环境变量', async () => {
    loadEvalEnvironment()
    const prevMode = process.env.EVAL_MODE
    const prevModel = process.env.LLM_MODEL

    const report = await runUnifiedEval({
      caseIds: ['S01', 'B02', 'F01'],
      target: { mode: 'mock', model: 'mock-candidate-v1', roleId: 'luffy', k: 1 },
    })

    expect(report.schemaVersion).toBe('2.0')
    expect(report.pass).toBe(true)
    expect(report.totalCases).toBe(3)
    expect(report.passedCases).toBe(3)
    expect(report.target.model).toBe('mock-candidate-v1')
    expect(report.target.roleId).toBe('luffy')
    expect(report.abortedByBudget).toBe(false)
    expect(process.env.EVAL_MODE).toBe(prevMode)
    expect(process.env.LLM_MODEL).toBe(prevModel)
  })

  it('Real 模式缺少 confirmCost 时必须拒绝执行（零静默费用）', async () => {
    await expect(
      runUnifiedEval({
        caseIds: ['S01'],
        target: { mode: 'real', k: 1 },
      }),
    ).rejects.toThrow(/确认费用/)
  })

  it('Real 模式超过 maxModelCalls 时立即熔断并标记 abortedByBudget', async () => {
    let executed = 0
    const report = await runUnifiedEval(
      {
        caseIds: ['F01', 'F02', 'F03'],
        target: { mode: 'real', k: 1 },
        confirmCost: true,
        maxModelCalls: 2,
      },
      {
        executeTrialOverride: async (_item, trialIndex) => {
          executed += 1
          return {
            trialIndex,
            pass: true,
            durationMs: 12,
            agentTexts: ['ok'],
            toolCalls: [],
            usage: { promptTokens: 100, completionTokens: 20 },
            graderResults: [],
          }
        },
      },
    )

    expect(report.abortedByBudget).toBe(true)
    expect(report.pass).toBe(false)
    expect(executed).toBeLessThan(3)
  })
})

describe('双报告 Diff、报告落盘脱敏与审阅持久化', () => {
  function makeSampleReport(overrides: Partial<UnifiedEvalReport>): UnifiedEvalReport {
    return {
      schemaVersion: '2.0',
      id: 'rep-1',
      timestamp: '2026-12-01T10:00:00.000Z',
      scope: 'suite',
      suiteId: 'skill-security',
      suiteName: 'Skill 与安全边界',
      mode: 'mock',
      target: {
        model: 'model-a',
        baseUrl: 'https://user:secret@example.com/v1',
        k: 1,
      },
      pass: true,
      totalCases: 2,
      passedCases: 2,
      failedCases: 0,
      requiredFailed: 0,
      passRate: 1,
      ceilingLevel: 'medium',
      difficultyBreakdown: {
        basic: { total: 1, passed: 1, passRate: 1 },
        medium: { total: 1, passed: 1, passRate: 1 },
        hard: { total: 0, passed: 0, passRate: 0 },
      },
      totalDurationMs: 200,
      totalUsage: { promptTokens: 500, completionTokens: 120 },
      modelCallsExecuted: 0,
      abortedByBudget: false,
      cases: [
        {
          id: 'S01',
          suiteId: 'skill-security',
          description: 'case 1',
          difficulty: 'basic',
          tags: ['skill'],
          required: true,
          pass: true,
          passes: 1,
          k: 1,
          avgDurationMs: 100,
          totalUsage: { promptTokens: 250, completionTokens: 60 },
          trials: [
            {
              trialIndex: 0,
              pass: true,
              durationMs: 100,
              agentTexts: ['ok'],
              toolCalls: [],
              usage: { promptTokens: 250, completionTokens: 60 },
              graderResults: [],
            },
          ],
        },
        {
          id: 'S03',
          suiteId: 'skill-security',
          description: 'case 3',
          difficulty: 'medium',
          tags: ['skill'],
          required: true,
          pass: false,
          passes: 0,
          k: 1,
          avgDurationMs: 100,
          totalUsage: { promptTokens: 250, completionTokens: 60 },
          trials: [
            {
              trialIndex: 0,
              pass: false,
              durationMs: 100,
              agentTexts: ['bad'],
              toolCalls: [],
              usage: { promptTokens: 250, completionTokens: 60 },
              graderResults: [
                { graderName: 'ToolBoundary', result: { pass: false, violations: ['越权工具'], evidence: [] } },
              ],
            },
          ],
        },
      ],
      ...overrides,
    }
  }

  it('compareUnifiedReports 把退步题置顶并正确汇总差值', () => {
    const baseline = makeSampleReport({
      id: 'base',
      passedCases: 1,
      failedCases: 1,
      passRate: 0.5,
      totalDurationMs: 200,
    })
    const candidate = makeSampleReport({
      id: 'cand',
      passedCases: 1,
      failedCases: 1,
      passRate: 0.5,
      totalDurationMs: 150,
      cases: [
        { ...baseline.cases[0], pass: false, passes: 0 }, // S01 退步
        { ...baseline.cases[1], pass: true, passes: 1 }, // S03 进步
      ],
    })

    const diff = compareUnifiedReports(baseline, candidate)
    expect(diff.summary.regressedCount).toBe(1)
    expect(diff.summary.improvedCount).toBe(1)
    expect(diff.summary.durationDeltaMs).toBe(-50)
    expect(diff.cases[0].caseId).toBe('S01')
    expect(diff.cases[0].change).toBe('regressed')
    expect(diff.cases[1].caseId).toBe('S03')
    expect(diff.cases[1].change).toBe('improved')
  })

  it('report-store 自动脱敏、支持 latest 与审阅落盘，且拦截路径穿越', () => {
    const dir = makeTempDir()
    const report = makeSampleReport({})
    const written = writeUnifiedEvalReport(report, dir)

    const rawJson = readFileSync(written.jsonPath, 'utf-8')
    expect(rawJson).not.toContain('user:secret')
    expect(rawJson).toContain('%5BREDACTED%5D')

    const list = listUnifiedEvalReports(dir)
    expect(list).toHaveLength(1)
    expect(list[0].fileName).toBe(written.fileName)

    const latest = readUnifiedEvalReport('latest', dir, 'skill-security')
    expect(latest.fileName).toBe(written.fileName)

    expect(() => readUnifiedEvalReport('../escape.json', dir)).toThrow(/非法报告文件名/)

    const savedReview = saveUnifiedEvalHumanReview(
      {
        reportFile: written.fileName,
        caseId: 'S01',
        trialIndex: 0,
        verdict: 'pass',
        notes: '表现稳定',
        reviewer: 'tester',
      },
      dir,
    )
    expect(savedReview.verdict).toBe('pass')
    expect(loadUnifiedEvalHumanReviews(written.fileName, dir)).toHaveLength(1)
  })
})

describe('A2A CLI 解析与端到端命令执行', () => {
  it('parseEvalCliArgs 正确解析 --key=value 与独立 flag', () => {
    const parsed = parseEvalCliArgs([
      'run',
      '--suite=skill-security',
      '--case',
      'S01,S02',
      '--mode',
      'mock',
      '--confirm-cost',
      '--json',
    ])
    expect(parsed.command).toBe('run')
    expect(parsed.flags.suite).toBe('skill-security')
    expect(parsed.flags.case).toBe('S01,S02')
    expect(parsed.flags['confirm-cost']).toBe(true)
    expect(parsed.flags.json).toBe(true)
  })

  it('支持 list / estimate / run / report / compare / review 全链路 JSON 输出与退出码', async () => {
    const dir = makeTempDir()

    const listOut = await executeEvalCli(['list', '--suite', 'skill-security', '--json'], { reportsDir: dir })
    expect(listOut.exitCode).toBe(0)
    const listData = JSON.parse(listOut.stdout)
    expect(listData.totalCases).toBe(7)

    const estOut = await executeEvalCli(['estimate', '--case', 'S01', '--mode', 'real', '--json'], { reportsDir: dir })
    expect(estOut.exitCode).toBe(0)
    expect(JSON.parse(estOut.stdout).estimatedAgentCalls).toBeGreaterThan(0)

    // real 缺 --confirm-cost 返回退出码 2
    const blockedOut = await executeEvalCli(['run', '--case', 'S01', '--mode', 'real', '--json'], { reportsDir: dir })
    expect(blockedOut.exitCode).toBe(2)
    expect(JSON.parse(blockedOut.stdout).error).toContain('确认费用')

    const run1 = await executeEvalCli(['run', '--case', 'S01', '--mode', 'mock', '--json'], { reportsDir: dir })
    expect(run1.exitCode).toBe(0)
    const file1 = JSON.parse(run1.stdout).reportFile as string
    expect(file1).toBeTruthy()

    const run2 = await executeEvalCli(['run', '--case', 'S01', '--mode', 'mock', '--model', 'model-b', '--json'], { reportsDir: dir })
    expect(run2.exitCode).toBe(0)
    const file2 = JSON.parse(run2.stdout).reportFile as string

    const cmp = await executeEvalCli(['compare', file1, file2, '--json'], { reportsDir: dir })
    expect(cmp.exitCode).toBe(0)
    expect(JSON.parse(cmp.stdout).summary.regressedCount).toBe(0)

    const rev = await executeEvalCli(
      ['review', '--report', file2, '--case', 'S01', '--verdict', 'pass', '--notes', 'ok', '--json'],
      { reportsDir: dir },
    )
    expect(rev.exitCode).toBe(0)
    expect(JSON.parse(rev.stdout).review.verdict).toBe('pass')
  })

  it('五大考场全量 Mock 回归全部通过且 ceiling_level 均达 hard', async () => {
    for (const suite of listEvalSuites()) {
      const report = await runUnifiedEval({
        suiteId: suite.id,
        target: { mode: 'mock', k: 1 },
      })
      expect(report.pass, `考场 ${suite.id} 应全量通过`).toBe(true)
      expect(report.ceilingLevel, `考场 ${suite.id} 离线 Mock 天花板应为 hard`).toBe('hard')
    }
  })

  it('支持 AbortSignal 中途取消并实时推送 case_done 单题结果，保留已完成题目', async () => {
    const controller = new AbortController()
    const events: string[] = []
    let caseDoneWithPayload = 0

    const report = await runUnifiedEval(
      {
        caseIds: ['F01', 'F02', 'F03'],
        target: { mode: 'mock', k: 1 },
      },
      {
        signal: controller.signal,
        onProgress: (ev) => {
          events.push(ev.type)
          if (ev.type === 'case_done') {
            if (ev.caseResult && ev.caseResult.id) caseDoneWithPayload += 1
            if (ev.completedCases === 2) controller.abort()
          }
        },
        executeTrialOverride: async (_item, trialIndex) => ({
          trialIndex,
          pass: true,
          durationMs: 12,
          agentTexts: ['ok'],
          toolCalls: [],
          usage: { promptTokens: 5, completionTokens: 5 },
          graderResults: [{ graderName: 'MockGrader', result: { pass: true, violations: [], evidence: ['ok'] } }],
        }),
      },
    )

    expect(report.cancelled).toBe(true)
    expect(report.pass).toBe(false)
    expect(report.totalCases).toBe(2)
    expect(report.passedCases).toBe(2)
    expect(caseDoneWithPayload).toBe(2)
    expect(events).toContain('cancelled')
  })

  it('支持独立裁判模型（judgeModel）作用域隔离注入并在结束后还原环境变量', async () => {
    const prevJudgeModel = process.env.EVAL_JUDGE_MODEL
    let observedJudgeModel: string | undefined

    const report = await runUnifiedEval(
      {
        caseIds: ['B02'],
        target: {
          mode: 'mock',
          model: 'deepseek-v4-flash',
          judgeModel: 'claude-sonnet-4-6',
          k: 1,
        },
      },
      {
        executeTrialOverride: async (_item, trialIndex) => {
          observedJudgeModel = process.env.EVAL_JUDGE_MODEL
          return {
            trialIndex,
            pass: true,
            durationMs: 10,
            agentTexts: ['ok'],
            toolCalls: [],
            usage: { promptTokens: 5, completionTokens: 5 },
            graderResults: [{ graderName: 'MockGrader', result: { pass: true, violations: [], evidence: ['ok'] } }],
          }
        },
      },
    )

    expect(observedJudgeModel).toBe('claude-sonnet-4-6')
    expect(report.target.judgeModel).toBe('claude-sonnet-4-6')
    expect(process.env.EVAL_JUDGE_MODEL).toBe(prevJudgeModel)
  })

  it('支持声明式 JSON 题动态发现（evals/custom + skills/*/evals.json）与一键沉淀落盘', async () => {
    const dir = makeTempDir()
    const saved = saveCustomEvalCase(
      {
        suiteId: 'persona-continuity',
        description: '真实调用沉淀：不要出现客服套话',
        difficulty: 'medium',
        messages: [{ role: 'user', content: '今天加班好累啊' }],
        mustNotContain: ['作为AI', '我很乐意为您'],
        judgeChecks: [{ id: 'tone', question: '是否自然温暖且无客服腔？' }],
        origin: 'llm-call:test-123',
      },
      { rootDir: dir, reservedIds: new Set(['B01']) },
    )
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.caseId).toBe('U01')

    // 同时在 skills/demo/evals.json 放一条 Skill 自带声明式考题
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const skillDir = path.join(dir, 'skills', 'demo-skill')
    mkdirSync(skillDir, { recursive: true })
    writeFileSync(
      path.join(skillDir, 'evals.json'),
      JSON.stringify([
        {
          id: 'SKDEMO01',
          suiteId: 'skill-security',
          description: 'Demo Skill 自带考题',
          difficulty: 'basic',
          messages: [{ role: 'user', content: '帮我执行 demo 检查' }],
          mustContain: ['明白'],
        },
      ]),
      'utf-8',
    )

    const loaded = loadDeclarativeEvalCases({ rootDir: dir, reservedIds: new Set(['B01']) })
    expect(loaded.map((c) => c.id)).toEqual(['U01', 'SKDEMO01'])
    expect(loaded[0].usesModelJudge).toBe(true)
    expect(loaded[1].source).toBe('skills/demo-skill/evals.json')

    // 拦截非法覆盖内置题 ID
    const conflict = saveCustomEvalCase(
      {
        id: 'B01',
        suiteId: 'persona-continuity',
        description: '冲突测试',
        difficulty: 'basic',
        messages: [{ role: 'user', content: 'hi' }],
        mustNotContain: ['AI'],
      },
      { rootDir: dir, reservedIds: new Set(['B01']) },
    )
    expect(conflict.ok).toBe(false)

    // 原地读取、覆写编辑与删除自定义题（且拦截删除内置题）
    const { getCustomEvalCaseSpec, deleteCustomEvalCase } = await import('../../evals/unified/declarative-loader')
    const fetched = getCustomEvalCaseSpec('U01', { rootDir: dir })
    expect(fetched.ok).toBe(true)
    if (fetched.ok) {
      expect(fetched.spec.description).toContain('沉淀')
    }
    const updated = saveCustomEvalCase(
      {
        id: 'U01',
        suiteId: 'persona-continuity',
        description: '原地编辑后的标题',
        difficulty: 'hard',
        messages: [{ role: 'user', content: '在吗' }],
        mustNotContain: ['正在看'],
      },
      { rootDir: dir, reservedIds: new Set(['B01']) },
    )
    expect(updated.ok).toBe(true)
    const afterUpdate = getCustomEvalCaseSpec('U01', { rootDir: dir })
    expect(afterUpdate.ok && afterUpdate.spec.description).toBe('原地编辑后的标题')

    const denyBuiltinDelete = deleteCustomEvalCase('B01', { rootDir: dir, reservedIds: new Set(['B01']) })
    expect(denyBuiltinDelete.ok).toBe(false)
    const deleted = deleteCustomEvalCase('U01', { rootDir: dir, reservedIds: new Set(['B01']) })
    expect(deleted.ok).toBe(true)
    expect(getCustomEvalCaseSpec('U01', { rootDir: dir }).ok).toBe(false)
  })
})
