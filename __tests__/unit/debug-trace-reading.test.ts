import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { DiagnosticHistoryRecord } from '../../src/shared/debug-history'
import type { DebugTraceSpan, DebugTracesSnapshot } from '../../src/shared/debug-traces'
import { TraceReading, formatTraceSpanName } from '../../src/components/debug/TraceReading'
import { groupHistoryTraces, groupLiveTraces, traceTree } from '../../src/components/debug/trace-tree'
import { clearSpans, startSpan, startLinkedAsyncSpan, getRecentSpans, getCallerStats } from '../../electron/main/utils/tracer'
import { getTraceSampleRate, setTraceSampleRate } from '../../electron/main/utils/session-sampler'

const span = (id: string, parentId?: string): DebugTraceSpan => ({ id, name: id, type: 'tool', caller: 'main', parentId, status: 'running', attributes: {}, links: ['root'] })
describe('真实调用树与单 Span 阅读', () => {
  it('显式父级决定树，后台 links 不成为父子关系，环 / 孤立 / 重复条目不消失', () => {
    const records = [span('root'), span('child', 'root'), span('async'), span('orphan', 'outside'), span('a', 'b'), span('b', 'a'), span('self', 'self'), span('child', 'root')]
    const before = JSON.stringify(records), tree = traceTree(records)
    expect(tree.nodes.map(node => node.span.id)).toEqual(['root', 'child', 'async', 'orphan', 'a', 'b', 'self'])
    expect(tree.nodes.find(node => node.span.id === 'async')?.depth).toBe(0)
    expect(tree.nodes.find(node => node.span.id === 'child')?.depth).toBe(1)
    expect(tree.orphans).toBe(1); expect(tree.cyclic).toBe(true); expect(tree.duplicates).toBe(1)
    expect(JSON.stringify(records)).toBe(before)
  })
  it('原始属性保留，只对 LLM Span 提供请求入口，未知时间 / 耗时不补零', () => {
    const original = { ...span('tool'), duration: -1, attributes: { note: '属性原文' } }
    const render = (record: DebugTraceSpan) => renderToStaticMarkup(createElement(TraceReading, { spans: [record], selectedId: record.id, onSelect: () => {}, onRecord: () => {} }))
    expect(render(original)).toContain('属性原文')
    expect(render(original)).toContain('耗时未记录')
    expect(render(original)).not.toContain('查看请求记录')
    expect(render({ ...original, type: 'llm_request', duration: 0 })).toContain('查看请求记录')
    expect(render({ ...original, type: 'llm_request', caller: 'system' })).toContain('调用标识')
    expect(render({ ...original, type: 'llm_request', caller: 'system' })).not.toContain('LLM 调用 (llm_request)')
    expect(render({ ...original, type: 'llm_request', caller: 'system' })).not.toContain('系统内部 (system)')
    expect(formatTraceSpanName('llm_request_chat-resonance')).toBe('模型请求 · 对话共鸣')
    expect(formatTraceSpanName('llm_request_t2')).toBe('模型请求 · 第 2 轮')
    expect(render({ ...original, type: 'constructor' })).toContain('未识别 Span 类型')
    const chain = Array.from({ length: 100 }, (_, index) => span(String(index), index ? String(index - 1) : undefined))
    expect(traceTree(chain).nodes).toHaveLength(100)
    expect(renderToStaticMarkup(createElement(TraceReading, { spans: chain, onSelect: () => {}, onRecord: () => {} }))).not.toContain('padding-left:1782px')
  })
  it('实际 tracer 的异步关联经过共享传输形状完整保留', () => {
    const rate = getTraceSampleRate(); setTraceSampleRate(1); clearSpans()
    try {
      const root = startSpan('主交互', 'main'), background = startLinkedAsyncSpan('后台任务', 'memory', { linkToSpanId: root.id, type: 'subagent' })
      background.end(); root.end()
      const snapshot: DebugTracesSnapshot = { spans: getRecentSpans(100), callerStats: getCallerStats() }
      expect(snapshot.spans.find(span => span.id === background.id)?.links).toEqual([root.id])
      expect(snapshot.spans.find(span => span.id === background.id)?.parentId).toBeUndefined()
      expect(traceTree(snapshot.spans).nodes.every(node => node.depth === 0)).toBe(true)
    } finally { clearSpans(); setTraceSampleRate(rate) }
  })
  it('按根任务聚合实时与历史调用，子步骤按时间正序且 links 后台任务归入关联组', () => {
    const liveSpans: DebugTraceSpan[] = [
      { id: 'bg-resonance', name: 'llm_request_chat-resonance', type: 'llm_request', caller: 'system', links: ['chat-1'], startTime: 300, duration: 835, status: 'ok', attributes: {} },
      { id: 'llm-1', name: 'llm_request_t1', type: 'llm_request', caller: 'main', parentId: 'chat-1', startTime: 110, duration: 1500, status: 'ok', attributes: {} },
      { id: 'tool-1', name: 'read_file', type: 'tool', caller: 'tool', parentId: 'llm-1', startTime: 180, duration: 40, status: 'ok', attributes: {} },
      { id: 'chat-1', name: 'chat', type: 'interaction', caller: 'main', startTime: 100, duration: 2700, status: 'ok', attributes: {} },
      { id: 'life-1', name: '生活推进', type: 'interaction', caller: 'system', startTime: 500, duration: 150, status: 'ok', attributes: {} },
    ]
    const liveGrouped = groupLiveTraces(liveSpans)
    expect(liveGrouped.groups.map(g => g.root.id)).toEqual(['life-1', 'chat-1'])
    const chatGroup = liveGrouped.groups.find(g => g.root.id === 'chat-1')!
    expect(chatGroup.steps.map(s => [s.span.id, s.depth])).toEqual([['llm-1', 1], ['tool-1', 2]])
    expect(chatGroup.linkedTasks.map(t => t.id)).toEqual(['bg-resonance'])

    const historyBase: Omit<DiagnosticHistoryRecord, 'id' | 'spanId' | 'spanType' | 'caller' | 'occurredAt'> = {
      processRunId: 'run-1',
      kind: 'span',
      updatedAt: 1000,
      status: 'ok',
      phase: 'ended',
      omittedFields: 0,
    }
    const historyRecords: DiagnosticHistoryRecord[] = [
      { ...historyBase, id: 'run-1:span:bg-title', spanId: 'bg-title', spanType: 'interaction', caller: 'title', links: ['chat-root'], occurredAt: 400 },
      { ...historyBase, id: 'run-1:span:llm-step', spanId: 'llm-step', spanType: 'llm_request', caller: 'main', parentId: 'chat-root', occurredAt: 200, durationMs: 1995 },
      { ...historyBase, id: 'run-1:span:chat-root', spanId: 'chat-root', spanType: 'interaction', caller: 'main', occurredAt: 100, durationMs: 2700 },
      { ...historyBase, id: 'run-1:span:orphan-step', spanId: 'orphan-step', spanType: 'tool', caller: 'tool', parentId: 'missing-parent', occurredAt: 50 },
    ]
    const historyGrouped = groupHistoryTraces(historyRecords)
    expect(historyGrouped.map(g => g.root.spanId)).toEqual(['chat-root', 'orphan-step'])
    expect(historyGrouped[0].steps.map(s => s.record.spanId)).toEqual(['llm-step'])
    expect(historyGrouped[0].linkedTasks.map(t => t.spanId)).toEqual(['bg-title'])
    expect(historyGrouped[0].isOrphanChild).toBe(false)
    expect(historyGrouped[1].isOrphanChild).toBe(true)
  })
})
