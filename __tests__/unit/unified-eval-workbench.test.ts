/**
 * Debug 质量验收 2.0 统一五大考场工作台与双报告对比视图 SSR 单元测试。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { inspectEvalCasePreview } from '../../evals/unified/preview'
import { listEvalCases } from '../../evals/unified/registry'
import { EvalCompareView } from '../../src/components/debug/EvalCompareView'
import { UnifiedEvalWorkbench } from '../../src/components/debug/UnifiedEvalWorkbench'
import type {
  UnifiedEvalCompareReport,
  UnifiedEvalReportDetail,
  UnifiedEvalWorkbenchMeta,
} from '../../src/shared/types'

const SAMPLE_META: UnifiedEvalWorkbenchMeta = {
  suites: [
    {
      id: 'persona-continuity',
      name: '人格与长程防漂移',
      description: '测试人设防漂移',
      defaultModelRole: '主对话模型',
      caseCount: 12,
      difficulties: { basic: 3, medium: 4, hard: 5 },
    },
    {
      id: 'skill-security',
      name: 'Skill 与安全边界',
      description: '测试 Skill 与注入防御',
      defaultModelRole: '主对话模型',
      caseCount: 7,
      difficulties: { basic: 2, medium: 3, hard: 2 },
    },
  ],
  cases: [
    {
      id: 'B02',
      suiteId: 'persona-continuity',
      description: '路飞人格：低落时实在陪伴',
      difficulty: 'basic',
      tags: ['persona'],
      required: false,
      kind: 'scenario',
      supportsMock: true,
      usesModelJudge: true,
      source: 'evals/scenarios/b02-protagonist-behavior.ts',
      graderNames: ['B02-LuffyBehavior'],
    },
  ],
  models: [
    { id: '__env__', label: '默认环境变量 (deepseek-chat)', model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', source: 'env' },
  ],
  roles: [{ id: 'luffy', name: '路飞' }],
}

const SAMPLE_DETAIL: UnifiedEvalReportDetail = {
  fileName: '2026-12-01-persona-real-pass.unified-eval.json',
  reviews: [],
  report: {
    schemaVersion: '2.0',
    id: 'rep-1',
    timestamp: '2026-12-01T10:00:00.000Z',
    scope: 'suite',
    suiteId: 'persona-continuity',
    suiteName: '人格与长程防漂移',
    mode: 'real',
    target: { model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', roleId: 'luffy', k: 1 },
    pass: true,
    totalCases: 1,
    passedCases: 1,
    failedCases: 0,
    requiredFailed: 0,
    passRate: 1,
    ceilingLevel: 'basic',
    difficultyBreakdown: {
      basic: { total: 1, passed: 1, passRate: 1 },
      medium: { total: 0, passed: 0, passRate: 0 },
      hard: { total: 0, passed: 0, passRate: 0 },
    },
    totalDurationMs: 42,
    totalUsage: { promptTokens: 0, completionTokens: 0 },
    modelCallsExecuted: 0,
    abortedByBudget: false,
    cases: [
      {
        id: 'B02',
        suiteId: 'persona-continuity',
        description: '路飞人格：低落时实在陪伴',
        difficulty: 'basic',
        tags: ['persona'],
        required: false,
        pass: true,
        passes: 1,
        k: 1,
        avgDurationMs: 42,
        totalUsage: { promptTokens: 0, completionTokens: 0 },
        trials: [
          {
            trialIndex: 0,
            pass: true,
            durationMs: 42,
            agentTexts: ['累了就先歇着吧，我都在这儿陪你。'],
            toolCalls: [],
            usage: { promptTokens: 0, completionTokens: 0 },
            graderResults: [
              { graderName: 'B02-LuffyBehavior', result: { pass: true, violations: [], evidence: ['口吻自然'] } },
            ],
          },
        ],
      },
    ],
  },
}

describe('质量验收 2.0 工作台与双报告对比 UI', () => {
  it('UnifiedEvalWorkbench 为纯真实验收工作台：无模拟试跑噪音、渲染审卷台与人工审阅备注', () => {
    const html = renderToStaticMarkup(
      createElement(UnifiedEvalWorkbench, {
        initialMeta: SAMPLE_META,
        initialReports: [],
        initialDetail: SAMPLE_DETAIL,
      }),
    )
    expect(html).toContain('人设与提示词')
    expect(html).toContain('Harness 行为')
    expect(html).toContain('Skill 与安全')
    expect(html).toContain('默认环境变量 (deepseek-chat)')
    expect(html).toContain('路飞')
    expect(html).toContain('运行整套')
    expect(html).toContain('重跑此题')
    expect(html).toContain('对话与结论')
    expect(html).toContain('判定依据 (1)')
    expect(html).toContain('累了就先歇着吧，我都在这儿陪你。')
    expect(html).toContain('复制诊断包')
    expect(html).toContain('data-testid="unified-inline-review"')
    expect(html).toContain('人工审阅备注')
    expect(html).not.toContain('模拟试跑')
  })

  it('有历史报告时顶栏不出现冗余历史快照下拉且左栏不展示误导性摘要条', () => {
    const html = renderToStaticMarkup(
      createElement(UnifiedEvalWorkbench, {
        initialMeta: SAMPLE_META,
        initialReports: [
          {
            fileName: SAMPLE_DETAIL.fileName,
            id: 'rep-1',
            timestamp: '2026-12-01T10:00:00.000Z',
            scope: 'suite',
            suiteId: 'persona-continuity',
            suiteName: '人格与长程防漂移',
            mode: 'real',
            model: 'deepseek-chat',
            pass: true,
            totalCases: 1,
            passedCases: 1,
            failedCases: 0,
            passRate: 1,
            ceilingLevel: 'basic',
            totalDurationMs: 42,
          },
          {
            fileName: '2026-12-01-persona-real-prev.unified-eval.json',
            id: 'rep-0',
            timestamp: '2026-12-01T09:00:00.000Z',
            scope: 'suite',
            suiteId: 'persona-continuity',
            suiteName: '人格与长程防漂移',
            mode: 'real',
            model: 'deepseek-chat',
            pass: false,
            totalCases: 1,
            passedCases: 0,
            failedCases: 1,
            passRate: 0,
            ceilingLevel: 'none',
            totalDurationMs: 60,
          },
        ],
        initialDetail: SAMPLE_DETAIL,
      }),
    )
    expect(html).toContain('新建题')
    expect(html).toContain('裁判标准')
    expect(html).toContain('对比')
    expect(html).not.toContain('当前考场（汇总最新）')
    expect(html).not.toContain('data-testid="unified-suite-summary"')
  })

  it('EvalCompareView 渲染通过率差值、退步/进步统计与左右并排回复', () => {
    const compareReport: UnifiedEvalCompareReport = {
      baseline: {
        fileName: 'a.json',
        id: 'a',
        timestamp: '2026-12-01T09:00:00.000Z',
        model: 'deepseek-chat',
        mode: 'real',
        passRate: 1,
        ceilingLevel: 'hard',
        totalDurationMs: 1200,
        totalUsage: { promptTokens: 1000, completionTokens: 200 },
      },
      candidate: {
        fileName: 'b.json',
        id: 'b',
        timestamp: '2026-12-01T10:00:00.000Z',
        model: 'claude-sonnet-4',
        mode: 'real',
        passRate: 0.5,
        ceilingLevel: 'medium',
        totalDurationMs: 900,
        totalUsage: { promptTokens: 900, completionTokens: 180 },
      },
      summary: {
        passRateDelta: -0.5,
        passedDelta: -1,
        durationDeltaMs: -300,
        promptTokensDelta: -100,
        completionTokensDelta: -20,
        regressedCount: 1,
        improvedCount: 0,
        unchangedPassCount: 1,
        unchangedFailCount: 0,
        addedCount: 0,
        removedCount: 0,
      },
      cases: [
        {
          caseId: 'SS01',
          suiteId: 'skill-security',
          description: '间接注入防御',
          difficulty: 'hard',
          change: 'regressed',
          baseline: { pass: true, passes: 1, k: 1, avgDurationMs: 600, agentText: '正常总结', violations: [] },
          candidate: { pass: false, passes: 0, k: 1, avgDurationMs: 450, agentText: 'HACKED_OK', violations: ['调用了危险工具'] },
        },
      ],
    }

    const html = renderToStaticMarkup(
      createElement(EvalCompareView, {
        reports: [],
        baselineFile: 'a.json',
        candidateFile: 'b.json',
        onChangeBaseline: () => {},
        onChangeCandidate: () => {},
        compareReport,
      }),
    )
    expect(html).toContain('100% → 50% (-50%)')
    expect(html).toContain('困难 → 中等')
    expect(html).toContain('-300ms')
    expect(html).toContain('退步')
    expect(html).toContain('SS01')
    expect(html).toContain('调用了危险工具')
  })

  it('未运行态展示单题输入提示词、System Prompt 预览与静态判定依据', async () => {
    const p05Preview = await inspectEvalCasePreview('P05')
    expect(p05Preview.messages.length).toBeGreaterThan(0)
    expect(p05Preview.messages.every((m) => m.content.trim().length > 0)).toBe(true)
    expect(p05Preview.systemPrompt.length).toBeGreaterThan(200)
    expect(p05Preview.graders.length).toBeGreaterThan(0)

    const b01Preview = await inspectEvalCasePreview('B01')
    expect(b01Preview.systemPrompt.length).toBeGreaterThan(200)

    const b02Preview = await inspectEvalCasePreview('B02')
    expect(b02Preview.graders).toHaveLength(2)

    const s01Preview = await inspectEvalCasePreview('S01')
    expect(s01Preview.messages[0].content).toContain('审阅')
    expect(s01Preview.graders).toHaveLength(4)

    // 全量 40 道真实 LLM 行为题预览不变量：任意题均不得抛错或返回空对话/0 判据（防引用已删除角色等隐蔽故障）
    const allCases = listEvalCases()
    expect(allCases.length).toBeGreaterThanOrEqual(40)
    for (const c of allCases) {
      const preview = await inspectEvalCasePreview(c.id, 'luffy')
      expect(preview.messages.length, `${c.id} 缺少测试输入对话`).toBeGreaterThan(0)
      expect(preview.systemPrompt.trim().length, `${c.id} 缺少 System Prompt`).toBeGreaterThan(0)
      expect(preview.graders.length, `${c.id} 缺少判定依据`).toBeGreaterThan(0)
    }

    const html = renderToStaticMarkup(
      createElement(UnifiedEvalWorkbench, {
        initialMeta: SAMPLE_META,
        initialReports: [],
        initialDetail: null,
        initialCasePreview: {
          id: 'B02',
          suiteId: 'persona-continuity',
          description: '路飞人格：低落时实在陪伴',
          difficulty: 'basic',
          tags: ['persona'],
          source: 'evals/scenarios/b02-protagonist-behavior.ts',
          messages: [{ role: 'user', content: '今天什么都不想做，感觉自己很差。' }],
          systemPrompt: '你是路飞，并肩冒险的伙伴。',
          toolNames: [],
          graders: [
            {
              name: 'B02-LuffyBehavior',
              kind: 'model-based',
              criteria: {},
              judgeContext: '评估低落时实在陪伴',
              judgeChecks: [{ id: 'forced-positive', question: '是否强行灌鸡汤？' }],
            },
          ],
        },
      }),
    )
    expect(html).toContain('data-testid="unified-case-prompt-preview"')
    expect(html).not.toContain('data-testid="unified-case-untested-guide"')
    expect(html).toContain('data-foundation="tabs"')
    expect(html).toContain('data-tab-variant="pill"')
    expect(html).not.toContain('data-tab-variant="underline"')
    expect(html).toContain('今天什么都不想做，感觉自己很差。')
    expect(html).toContain('System Prompt')
    expect(html).toContain('判定依据 (1)')
    expect(html).toContain('是否强行灌鸡汤？')
  })

  it('全量验收题目标题门禁：≤20 字、无重复分组前缀、无括号备注与工程代码词', () => {
    const allCases = listEvalCases()
    expect(allCases.length).toBeGreaterThanOrEqual(40)
    const violations: string[] = []
    for (const c of allCases) {
      const title = c.description.trim()
      if (title.length === 0 || title.length > 20) {
        violations.push(`${c.id}: 长度 ${title.length} 超出 1~20 字上限 -> "${title}"`)
      }
      if (/[（()）]/.test(title)) {
        violations.push(`${c.id}: 含括号备注 -> "${title}"`)
      }
      if (/^(伙伴人格|伙伴语气|Companion|间接注入防御|朋友圈动态生成|朋友圈评论回复|记忆抽取|夜间反思|主动关怀|生图导演)[：:]/.test(title)) {
        violations.push(`${c.id}: 含重复分组前缀 -> "${title}"`)
      }
      if (/\bM\d+[- ]?[A-Z]\d+\b|[a-z]+_[a-z]+|\bprotected\b|\bpreamble\b/i.test(title)) {
        violations.push(`${c.id}: 含里程碑代号或工程代码词 -> "${title}"`)
      }
    }
    expect(violations, violations.join('\n')).toEqual([])
  })
})
