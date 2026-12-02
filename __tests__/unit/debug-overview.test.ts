import { describe, expect, it } from 'vitest'
import {
  buildDebugOverviewSnapshot,
  formatOverviewCallTime,
  resolveOverviewWindowSince,
  summarizeOverviewLanes,
} from '../../src/components/debug/DebugOverview'

describe('debug overview snapshot', () => {
  it('保留成功来源，并标记失败的运行证据', () => {
    const snapshot = buildDebugOverviewSnapshot({
      system: { settings: { model: 'test-model', hasApiKey: true } },
      world: { role: { name: '测试伙伴' } },
      eventCount: 4,
      unavailable: ['traces'],
    })

    expect(snapshot).toMatchObject({
      model: 'test-model',
      credentialStatus: '凭据已配置',
      roleName: '测试伙伴',
      eventCount: 4,
      unavailable: ['traces'],
    })
    expect(snapshot.traceCount).toBeUndefined()
  })

  it('统计 Trace 错误，并保留未配置凭据状态', () => {
    const snapshot = buildDebugOverviewSnapshot({
      system: { settings: { model: 'test-model', hasApiKey: false } },
      traces: { spans: [{ status: 'ok' }, { status: 'error' }, { status: 'error' }] },
      eventCount: 0,
      unavailable: [],
    })

    expect(snapshot).toMatchObject({
      credentialStatus: '未配置凭据',
      traceCount: 3,
      traceErrorCount: 2,
      unavailable: [],
    })
  })

  it('所有运行证据不可用时保留可区分的空值和事件计数', () => {
    const snapshot = buildDebugOverviewSnapshot({
      eventCount: 7,
      unavailable: ['system', 'traces', 'world'],
    })

    expect(snapshot).toEqual({
      eventCount: 7,
      unavailable: ['system', 'traces', 'world'],
    })
    expect(snapshot.model).toBeUndefined()
    expect(snapshot.roleName).toBeUndefined()
    expect(snapshot.traceCount).toBeUndefined()
    expect(snapshot.traceErrorCount).toBeUndefined()
  })

  it('没有 Trace 列表时不把缺失数据误报为错误', () => {
    const snapshot = buildDebugOverviewSnapshot({
      system: { settings: { model: 'test-model', hasApiKey: true } },
      traces: {},
      world: { role: { name: '测试伙伴' } },
      eventCount: 0,
      unavailable: [],
    })

    expect(snapshot.traceCount).toBeUndefined()
    expect(snapshot.traceErrorCount).toBeUndefined()
    expect(snapshot.unavailable).toEqual([])
  })

  it('只统计明确标记为 error 的 Trace 状态', () => {
    const snapshot = buildDebugOverviewSnapshot({
      traces: { spans: [
        { status: 'ok' },
        { status: 'cancelled' },
        { status: 'failed' },
        { status: 'error' },
      ] },
      eventCount: 1,
      unavailable: [],
    })

    expect(snapshot.traceCount).toBe(4)
    expect(snapshot.traceErrorCount).toBe(1)
  })

  it('聚合最近 LLM 调用错误数与工具计数，但不改变未提供字段的缺省语义', () => {
    const snapshot = buildDebugOverviewSnapshot({
      system: { settings: { model: 'test-model', hasApiKey: true }, toolCount: 12 },
      traces: { spans: [{ status: 'ok' }], dailyTokenUsage: 320 },
      eventCount: 2,
      unavailable: ['world'],
      recentCalls: [
        {
          id: 'call-ok',
          startedAt: 1,
          provider: 'openai',
          model: 'test-model',
          caller: 'main',
          status: 'success',
          promptTokens: 10,
          completionTokens: 5,
          totalTokens: 15,
          toolCallCount: 0,
          cacheReadTokens: 0,
          cacheCreationTokens: 0,
          durationMs: 100,
        },
        {
          id: 'call-err',
          startedAt: 2,
          provider: 'openai',
          model: 'test-model',
          caller: 'main',
          status: 'error',
          promptTokens: 10,
          completionTokens: 0,
          totalTokens: 10,
          toolCallCount: 0,
          cacheReadTokens: 0,
          cacheCreationTokens: 0,
          durationMs: 80,
          error: '429 rate limit',
        },
      ],
    })

    expect(snapshot.dailyTokenUsage).toBe(320)
    expect(snapshot.toolCount).toBe(12)
    expect(snapshot.recentErrorCount).toBe(1)
    expect(snapshot.recentCalls).toHaveLength(2)
  })

  it('透传时间窗口聚合 windowStats，并正确计算 24h/7d/all 起始时间戳与跨天时间格式', () => {
    const now = new Date(2026, 10, 29, 0, 40, 0).getTime()
    expect(resolveOverviewWindowSince('24h', now)).toBe(now - 24 * 60 * 60 * 1000)
    expect(resolveOverviewWindowSince('7d', now)).toBe(now - 7 * 24 * 60 * 60 * 1000)
    expect(resolveOverviewWindowSince('all', now)).toBeUndefined()

    const sameDay = new Date(2026, 10, 29, 0, 4, 12).getTime()
    const yesterday = new Date(2026, 10, 28, 22, 3, 0).getTime()
    const earlier = new Date(2026, 10, 20, 9, 5, 0).getTime()
    expect(formatOverviewCallTime(sameDay, now)).toBe('00:04:12')
    expect(formatOverviewCallTime(yesterday, now)).toBe('昨天 22:03')
    expect(formatOverviewCallTime(earlier, now)).toBe('11-20 09:05')

    const snapshot = buildDebugOverviewSnapshot({
      eventCount: 0,
      unavailable: [],
      windowStats: {
        totalCalls: 9,
        totalTokens: 12000,
        promptTokens: 8000,
        completionTokens: 4000,
        errorCount: 1,
        byCaller: [{
          caller: 'main',
          count: 9,
          promptTokens: 8000,
          completionTokens: 4000,
          totalTokens: 12000,
          avgDurationMs: 1100,
          errorCount: 1,
        }],
      },
    })
    expect(snapshot.windowStats?.totalCalls).toBe(9)
    expect(snapshot.windowStats?.byCaller).toHaveLength(1)
  })

  it('将调用来源按前台对话、后台运行与质量评测三路汇总并计算 Token 占比', () => {
    const lanes = summarizeOverviewLanes([
      { caller: 'main', count: 2, totalTokens: 2000, errorCount: 0 },
      { caller: 'moment-polish', count: 6, totalTokens: 6000, errorCount: 1 },
      { caller: 'day-script', count: 1, totalTokens: 1000, errorCount: 0 },
      { caller: 'eval-judge', count: 1, totalTokens: 1000, errorCount: 0 },
    ])
    expect(lanes.map((l) => [l.id, l.calls, l.tokens, Math.round(l.tokenRatio * 100)])).toEqual([
      ['foreground', 2, 2000, 20],
      ['background', 7, 7000, 70],
      ['eval', 1, 1000, 10],
    ])
    expect(lanes[1].errors).toBe(1)
  })
})
