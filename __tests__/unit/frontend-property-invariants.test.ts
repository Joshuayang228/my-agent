import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import type { DebugTraceSpan, LLMCallSummary } from '../../src/shared/types'
import {
  formatDebugBytes,
  formatDebugValue,
  formatEvidenceLine,
  formatGraderCriteriaSummary,
  normalizeDebugMessages,
} from '../../src/components/debug/debug-format'
import {
  buildUnifiedTraceTimeline,
  computeWaterfallBars,
  detectTurnAnomalies,
  groupTasksIntoTimelineClusters,
} from '../../src/components/debug/unified-trace-timeline'

const spanIdArb = fc.constantFrom('s1', 's2', 's3', 's4', 's5', 's6')

const debugTraceSpanArb: fc.Arbitrary<DebugTraceSpan> = fc.record({
  id: spanIdArb,
  traceId: fc.constantFrom('t1', 't2'),
  parentId: fc.option(spanIdArb, { nil: undefined }),
  name: fc.string({ minLength: 0, maxLength: 40 }),
  type: fc.constantFrom('interaction', 'llm', 'tool', 'subagent', 'memory', 'companion', 'system') as fc.Arbitrary<DebugTraceSpan['type']>,
  caller: fc.constantFrom('main-chat', 'side-chat', 'moment-gen', 'memory-extract', 'system', ''),
  status: fc.constantFrom('running', 'ok', 'error', 'cancelled') as fc.Arbitrary<DebugTraceSpan['status']>,
  startTime: fc.integer({ min: 1_700_000_000_000, max: 1_700_000_600_000 }),
  endTime: fc.option(fc.integer({ min: 1_700_000_000_000, max: 1_700_000_700_000 }), { nil: undefined }),
  duration: fc.option(fc.integer({ min: -500, max: 120_000 }), { nil: undefined }),
  attributes: fc.option(
    fc.record({
      sessionId: fc.option(fc.constantFrom('sess-a', 'sess-b', '', '   '), { nil: undefined }),
      roleId: fc.option(fc.constantFrom('luffy', 'lin', ''), { nil: undefined }),
      tokens: fc.option(fc.integer({ min: -10, max: 200_000 }), { nil: undefined }),
    }),
    { nil: undefined },
  ),
}) as fc.Arbitrary<DebugTraceSpan>

const llmCallSummaryArb: fc.Arbitrary<LLMCallSummary> = fc.record({
  id: fc.uuid(),
  spanId: fc.option(spanIdArb, { nil: undefined }),
  sessionId: fc.option(fc.constantFrom('sess-a', 'sess-b'), { nil: undefined }),
  caller: fc.constantFrom('main-chat', 'moment-gen', 'image-director'),
  model: fc.constantFrom('gpt-5', 'claude-4', ''),
  status: fc.constantFrom('ok', 'error', 'cancelled') as fc.Arbitrary<LLMCallSummary['status']>,
  startedAt: fc.integer({ min: 1_700_000_000_000, max: 1_700_000_600_000 }),
  durationMs: fc.integer({ min: 0, max: 60_000 }),
  inputTokens: fc.integer({ min: 0, max: 200_000 }),
  outputTokens: fc.integer({ min: 0, max: 10_000 }),
  cachedTokens: fc.option(fc.integer({ min: 0, max: 100_000 }), { nil: undefined }),
  error: fc.option(fc.string({ maxLength: 60 }), { nil: undefined }),
}) as fc.Arbitrary<LLMCallSummary>

describe('Frontend Property-Based Invariants (fast-check fuzzing)', () => {
  it('formatDebugBytes NEVER returns NaN, Infinity, or throws on arbitrary numbers', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.double(),
          fc.integer({ min: -1e9, max: 1e12 }),
          fc.constantFrom(NaN, Infinity, -Infinity, -0, 0),
        ),
        (n) => {
          const out = formatDebugBytes(n)
          expect(typeof out).toBe('string')
          expect(out).not.toContain('NaN')
          expect(out).not.toContain('Infinity')
        },
      ),
      { numRuns: 300 },
    )
  })

  it('formatDebugValue NEVER throws on arbitrary JSON values, circular objects, or BigInt', () => {
    fc.assert(
      fc.property(fc.anything(), (val) => {
        const out = formatDebugValue(val)
        expect(typeof out).toBe('string')
      }),
      { numRuns: 200 },
    )
    const circular: Record<string, unknown> = { a: 1 }
    circular.self = circular
    expect(typeof formatDebugValue(circular)).toBe('string')
    expect(typeof formatDebugValue(BigInt(9007199254740993))).toBe('string')
  })

  it('normalizeDebugMessages / formatGraderCriteriaSummary / formatEvidenceLine NEVER throw on malformed inputs', () => {
    fc.assert(
      fc.property(fc.anything(), fc.string({ maxLength: 200 }), (raw, text) => {
        const msgs = normalizeDebugMessages(raw)
        expect(Array.isArray(msgs)).toBe(true)
        for (const m of msgs) {
          expect(typeof m.role).toBe('string')
          expect(typeof m.content).toBe('string')
        }
        const criteria = formatGraderCriteriaSummary(
          raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : undefined,
        )
        expect(Array.isArray(criteria)).toBe(true)
        const ev = formatEvidenceLine(text)
        expect(['pass', 'fail', 'unknown', 'info']).toContain(ev.status)
        expect(typeof ev.text).toBe('string')
      }),
      { numRuns: 200 },
    )
  })

  it('buildUnifiedTraceTimeline + waterfall + clustering NEVER infinite-loop on cyclic parentId and preserve task count & valid waterfall percentages', () => {
    fc.assert(
      fc.property(
        fc.array(debugTraceSpanArb, { minLength: 0, maxLength: 18 }),
        fc.array(llmCallSummaryArb, { minLength: 0, maxLength: 10 }),
        (liveSpans, llmCalls) => {
          const nowMs = 1_700_000_800_000
          const { tasks } = buildUnifiedTraceTimeline({ liveSpans, llmCalls, nowMs })

          // 不变量 1：聚合聚类不丢单、不重复
          const clusters = groupTasksIntoTimelineClusters(tasks)
          const clusteredCount = clusters.reduce((sum, c) => sum + ('tasks' in c ? c.tasks.length : 1), 0)
          expect(clusteredCount).toBe(tasks.length)

          // 不变量 2：瀑布图条形百分比全为有限合法数，绝不 NaN 或越界
          for (const task of tasks) {
            const { totalDurationMs, bars } = computeWaterfallBars(task.root, task.steps)
            expect(Number.isFinite(totalDurationMs)).toBe(true)
            expect(totalDurationMs).toBeGreaterThanOrEqual(0)
            for (const bar of bars) {
              expect(Number.isFinite(bar.offsetPct)).toBe(true)
              expect(Number.isFinite(bar.widthPct)).toBe(true)
              expect(bar.offsetPct).toBeGreaterThanOrEqual(0)
              expect(bar.widthPct).toBeGreaterThanOrEqual(0)
              expect(bar.offsetPct + bar.widthPct).toBeLessThanOrEqual(100.01)
            }
            const anomalies = detectTurnAnomalies(task)
            expect(Array.isArray(anomalies)).toBe(true)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
