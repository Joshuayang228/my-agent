import { describe, expect, it } from 'vitest'
import type { DiagnosticHistoryRecord } from '../../src/shared/debug-history'
import type { DebugTraceSpan } from '../../src/shared/debug-traces'
import type { LLMCallSummary } from '../../src/shared/types'
import {
  buildUnifiedTraceTimeline,
  computeLinkedWaterfallBars,
  computeWaterfallBars,
  detectTurnAnomalies,
  formatShortSessionId,
  groupTasksIntoTimelineClusters,
} from '../../src/components/debug/unified-trace-timeline'
import { extractLLMStreamMetrics } from '../../src/components/debug/LLMCallDetailView'

describe('unified-trace-timeline', () => {
  it('按 spanId 融合 live、history 与 llmLogs，主步骤正序、异步后台按 links 归组且主 Token 不混入后台', () => {
    const liveSpans: DebugTraceSpan[] = [
      { id: 'span-chat', name: 'chat', type: 'interaction', caller: 'main', startTime: 1000, endTime: 3700, duration: 2700, status: 'ok', attributes: { turnCount: 1 } },
      { id: 'span-llm', name: 'llm_request_t1', type: 'llm_request', caller: 'main', parentId: 'span-chat', startTime: 1100, endTime: 2900, duration: 1800, status: 'ok', attributes: {} },
      { id: 'span-compress', name: 'compress', type: 'compress', caller: 'compact', parentId: 'span-chat', startTime: 1010, endTime: 1012, duration: 2, status: 'ok', attributes: {} },
      { id: 'span-profile', name: 'bg:profile-extract', type: 'interaction', caller: 'profile', links: ['span-chat'], startTime: 2950, duration: 1, status: 'ok', attributes: {} },
    ]

    const baseHistory: Omit<DiagnosticHistoryRecord, 'id' | 'spanId' | 'spanType' | 'caller' | 'occurredAt'> = {
      processRunId: 'run-1',
      kind: 'span',
      updatedAt: 4000,
      status: 'ok',
      phase: 'ended',
      omittedFields: 0,
    }
    const historyRecords: DiagnosticHistoryRecord[] = [
      { ...baseHistory, id: 'run-1:span:span-chat', spanId: 'span-chat', spanType: 'interaction', caller: 'main', sessionId: 'sess-1', occurredAt: 1000, durationMs: 2700 },
      { ...baseHistory, id: 'run-1:span:span-llm', spanId: 'span-llm', spanType: 'llm_request', caller: 'main', parentId: 'span-chat', sessionId: 'sess-1', occurredAt: 1100, durationMs: 1800 },
      { ...baseHistory, id: 'run-1:span:span-resonance', spanId: 'span-resonance', spanType: 'llm_request', caller: 'system', links: ['span-chat'], occurredAt: 3100, durationMs: 835 },
      { ...baseHistory, id: 'run-1:span:span-life-idle', spanId: 'span-life-idle', spanType: 'interaction', caller: 'system', operation: 'life_tick', occurredAt: 5000, durationMs: 150 },
    ]

    const llmCalls: LLMCallSummary[] = [
      {
        id: 'span-llm',
        sessionId: 'sess-1',
        parentSpanId: 'span-chat',
        startedAt: 1100,
        endedAt: 2900,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'main',
        status: 'success',
        promptTokens: 17000,
        completionTokens: 100,
        totalTokens: 17100,
        toolCallCount: 2,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 1800,
      },
      {
        id: 'span-resonance',
        sessionId: 'sess-1',
        startedAt: 3100,
        endedAt: 3935,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'chat-resonance',
        status: 'success',
        promptTokens: 800,
        completionTokens: 50,
        totalTokens: 850,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 835,
      },
      {
        id: 'old-llm-only',
        sessionId: 'sess-old',
        startedAt: 500,
        endedAt: 900,
        provider: 'openai',
        model: 'deepseek-v4-pro',
        caller: 'memory',
        status: 'error',
        promptTokens: 500,
        completionTokens: 0,
        totalTokens: 500,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 400,
        error: '请求超时',
      },
    ]

    const result = buildUnifiedTraceTimeline({ liveSpans, historyRecords, llmCalls })
    expect(result.orphans).toBe(0)
    expect(result.tasks.map(t => t.id)).toEqual(['span-life-idle', 'span-chat', 'old-llm-only'])

    const idleLife = result.tasks[0]
    expect(idleLife.isIdleLife).toBe(true)
    expect(idleLife.root.title).toBe('生活推进')

    const chatTask = result.tasks[1]
    expect(chatTask.root.sources).toEqual(['live', 'history'])
    expect(chatTask.steps.map(s => s.node.spanId)).toEqual(['span-compress', 'span-llm'])
    expect(chatTask.linkedTasks.map(l => l.spanId)).toEqual(['span-profile', 'span-resonance'])
    // llmCalls 的 chat-resonance caller 覆盖 history 里的通用 system
    expect(chatTask.linkedTasks[1].title).toBe('模型调用 · 对话共鸣')
    expect(chatTask.primaryModel).toBe('deepseek-flash')
    // 异步后台 850 tokens 不计入主任务 totalTokens
    expect(chatTask.totalTokens).toBe(17100)
    expect(chatTask.totalToolCalls).toBe(2)
    expect(chatTask.llmStepCount).toBe(1)
    expect(chatTask.defaultStepId).toBe('span-llm')
    expect(chatTask.isIdleLife).toBe(false)

    const oldTask = result.tasks[2]
    expect(oldTask.root.sources).toEqual(['llm-log'])
    expect(oldTask.hasError).toBe(true)
    expect(oldTask.defaultStepId).toBe('old-llm-only')
  })

  it('超过 7 天的 llmCall 若携带 parentSpanId 且同批仍在时可自动挂回对应任务，异常步骤优先设为 defaultStepId', () => {
    const historyRecords: DiagnosticHistoryRecord[] = [
      {
        id: 'r:span:parent-1',
        processRunId: 'r',
        kind: 'span',
        spanId: 'parent-1',
        spanType: 'interaction',
        caller: 'main',
        occurredAt: 100,
        updatedAt: 500,
        status: 'error',
        phase: 'ended',
        omittedFields: 0,
      },
    ]
    const llmCalls: LLMCallSummary[] = [
      {
        id: 'llm-ok',
        parentSpanId: 'parent-1',
        startedAt: 110,
        provider: 'openai',
        model: 'm1',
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
        id: 'llm-err',
        parentSpanId: 'parent-1',
        startedAt: 220,
        provider: 'openai',
        model: 'm1',
        caller: 'main',
        status: 'error',
        promptTokens: 20,
        completionTokens: 0,
        totalTokens: 20,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 200,
        error: 'failed',
      },
    ]

    const { tasks } = buildUnifiedTraceTimeline({ historyRecords, llmCalls })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].steps.map(s => s.node.spanId)).toEqual(['llm-ok', 'llm-err'])
    expect(tasks[0].defaultStepId).toBe('llm-err')
    expect(tasks[0].hasError).toBe(true)
  })

  it('computeWaterfallBars 正确计算相对时间偏移、最小可见宽度与总窗口', () => {
    const root = {
      spanId: 'root',
      title: '主对话',
      spanType: 'interaction',
      caller: 'main',
      startedAt: 1000,
      endedAt: 3000,
      durationMs: 2000,
      status: 'ok' as const,
      sources: ['live' as const],
    }
    const steps = [
      {
        depth: 1,
        node: {
          spanId: 'step-compress',
          title: '上下文压缩',
          spanType: 'compress',
          caller: 'compact',
          parentId: 'root',
          startedAt: 1000,
          durationMs: 0,
          status: 'ok' as const,
          sources: ['live' as const],
        },
      },
      {
        depth: 1,
        node: {
          spanId: 'step-llm-1',
          title: '模型调用',
          spanType: 'llm_request',
          caller: 'main',
          parentId: 'root',
          startedAt: 1500,
          durationMs: 1000,
          status: 'ok' as const,
          attributes: { firstTokenMs: 400 },
          sources: ['live' as const],
        },
      },
      {
        depth: 1,
        node: {
          spanId: 'step-tail',
          title: '工具调用',
          spanType: 'tool',
          caller: 'tool',
          parentId: 'root',
          startedAt: 2800,
          durationMs: 400,
          status: 'ok' as const,
          sources: ['live' as const],
        },
      },
    ]

    const wf = computeWaterfallBars(root, steps)
    // root 1000..3000，step-tail 延伸至 3200 => 总窗口 2200ms
    expect(wf.totalDurationMs).toBe(2200)
    expect(wf.bars).toHaveLength(3)
    // 0ms 步骤保留最小 2% 宽度
    expect(wf.bars[0]).toEqual({ spanId: 'step-compress', offsetPct: 0, widthPct: 2 })
    // 1500 起偏移 (500/2200)*100 ≈ 22.73%，宽度 (1000/2200)*100 ≈ 45.45%，TTFT 400/1000 = 40%
    expect(wf.bars[1].offsetPct).toBeCloseTo(22.73, 1)
    expect(wf.bars[1].widthPct).toBeCloseTo(45.45, 1)
    expect(wf.bars[1].ttftPct).toBe(40)
    // 持久化节点无 live attributes 时，回退从 llmSummary.firstTokenMs 计算 TTFT 占比
    const persistedStep = {
      depth: 1,
      node: {
        spanId: 'persisted-llm',
        title: '主对话模型',
        spanType: 'llm_request',
        caller: 'main',
        parentId: 'root',
        startedAt: 1000,
        durationMs: 2000,
        status: 'ok' as const,
        llmSummary: {
          id: 'persisted-llm',
          startedAt: 1000,
          provider: 'openai',
          model: 'deepseek-flash',
          caller: 'main',
          status: 'success' as const,
          promptTokens: 100,
          completionTokens: 50,
          totalTokens: 150,
          toolCallCount: 0,
          cacheReadTokens: 0,
          cacheCreationTokens: 0,
          durationMs: 2000,
          firstTokenMs: 1000,
        },
        sources: ['llm-log' as const],
      },
    }
    expect(computeWaterfallBars(root, [persistedStep]).bars[0]?.ttftPct).toBe(50)
    // 尾部不超过 100%
    expect(wf.bars[2].offsetPct + wf.bars[2].widthPct).toBeLessThanOrEqual(100)
  })

  it('extractLLMStreamMetrics 从 requestExtra 提取首字耗时并计算生成速率', () => {
    expect(extractLLMStreamMetrics({
      durationMs: 2500,
      completionTokens: 200,
      requestExtra: { firstTokenMs: 500 },
    })).toEqual({
      firstTokenMs: 500,
      tokensPerSecondLabel: '100 tok/s',
    })

    // 缺少 firstTokenMs 时退回总耗时，低速率保留 1 位小数
    expect(extractLLMStreamMetrics({
      durationMs: 2000,
      completionTokens: 15,
      requestExtra: {},
    })).toEqual({
      firstTokenMs: undefined,
      tokensPerSecondLabel: '7.5 tok/s',
    })
  })

  it('同会话主对话按正序编排轮次，相邻成串分组，且含子 LLM 的 linked 后台任务单芯片折叠并直达模型详情', () => {
    const liveSpans: DebugTraceSpan[] = [
      { id: 'chat-t1', name: 'chat', type: 'interaction', caller: 'main', startTime: 1000, duration: 1000, status: 'ok', attributes: { sessionId: '20f23a03-6f35-48b5' } },
      { id: 'orphan-tool', name: 'tool_shell_exec', type: 'tool', caller: 'tool', parentId: 'missing-chat', startTime: 1500, duration: 300, status: 'ok', attributes: { sessionId: '20f23a03-6f35-48b5' } },
      { id: 'chat-t2', name: 'chat', type: 'interaction', caller: 'main', startTime: 2000, duration: 1500, status: 'ok', attributes: { sessionId: '20f23a03-6f35-48b5' } },
      { id: 'bg-profile', name: 'bg:profile-extract', type: 'interaction', caller: 'profile', links: ['chat-t2'], startTime: 3500, duration: 1400, status: 'ok', attributes: { sessionId: '20f23a03-6f35-48b5' } },
      { id: 'llm-profile', name: 'llm_request_profile', type: 'llm_request', caller: 'profile', parentId: 'bg-profile', startTime: 3510, duration: 1380, status: 'ok', attributes: { sessionId: '20f23a03-6f35-48b5' } },
      { id: 'life-1', name: '生活推进', type: 'interaction', caller: 'system', startTime: 2500, duration: 2000, status: 'ok', attributes: { operation: 'life_tick' } },
    ]
    const llmCalls: LLMCallSummary[] = [
      {
        id: 'llm-profile',
        parentSpanId: 'bg-profile',
        sessionId: '20f23a03-6f35-48b5',
        startedAt: 3510,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'profile',
        status: 'success',
        promptTokens: 300,
        completionTokens: 20,
        totalTokens: 320,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 1380,
      },
    ]

    expect(formatShortSessionId('20f23a03-6f35-48b5')).toBe('20f23a')
    const { tasks } = buildUnifiedTraceTimeline({ liveSpans, llmCalls })
    // 倒序：life-1(2500), chat-t2(2000), orphan-tool(1500), chat-t1(1000)
    expect(tasks.map(t => t.id)).toEqual(['life-1', 'chat-t2', 'orphan-tool', 'chat-t1'])
    const chat2 = tasks[1]
    const orphanTool = tasks[2]
    const chat1 = tasks[3]
    expect(chat1.turnIndex).toBe(1)
    expect(chat2.turnIndex).toBe(2)
    expect(orphanTool.turnIndex).toBeUndefined()
    expect(orphanTool.isOrphanFragment).toBe(true)
    expect(chat2.isOrphanFragment).toBeFalsy()
    expect(chat2.sessionTurnCount).toBe(2)
    // bg-profile 含子 LLM，仍折叠为 1 颗 linkedTasks 芯片，且点击直达 llm-profile
    expect(chat2.linkedTasks.map(l => l.spanId)).toEqual(['bg-profile'])
    expect(chat2.linkedTaskTargetIds).toEqual({ 'bg-profile': 'llm-profile' })
    expect(chat2.linkedChildren?.map(c => c.spanId)).toEqual(['llm-profile'])

    const clusters = groupTasksIntoTimelineClusters(tasks)
    expect(clusters.map(c => c.kind)).toEqual(['single', 'session-group'])
    if (clusters[1].kind === 'session-group') {
      expect(clusters[1].sessionId).toBe('20f23a03-6f35-48b5')
      // turnCount 只统计真实用户轮次（2 轮），不把 orphan-tool 算成一轮
      expect(clusters[1].turnCount).toBe(2)
      expect(clusters[1].tasks.map(t => t.id)).toEqual(['chat-t2', 'orphan-tool', 'chat-t1'])
    }
  })

  it('非 LLM 子步骤报错时不抢占 defaultStepId，默认仍选中模型调用；computeLinkedWaterfallBars 按后台最大耗时归一化', () => {
    const liveSpans: DebugTraceSpan[] = [
      { id: 'chat-a', name: 'chat', type: 'interaction', caller: 'main', startTime: 1000, duration: 5000, status: 'ok', attributes: {} },
      { id: 'compress-err', name: 'compress', type: 'compress', caller: 'compact', parentId: 'chat-a', startTime: 1005, duration: 0, status: 'error', attributes: {} },
      { id: 'llm-main', name: 'llm_request_t1', type: 'llm_request', caller: 'main', parentId: 'chat-a', startTime: 1100, duration: 4800, status: 'ok', attributes: {} },
    ]
    const { tasks } = buildUnifiedTraceTimeline({ liveSpans })
    expect(tasks).toHaveLength(1)
    expect(tasks[0].hasError).toBe(true)
    // 即使 compress-err 为 error，默认仍聚焦 llm-main 而非 0ms 压缩空面板
    expect(tasks[0].defaultStepId).toBe('llm-main')

    const linkedBars = computeLinkedWaterfallBars([
      {
        spanId: 'bg-1',
        title: '用户画像',
        spanType: 'interaction',
        caller: 'profile',
        startedAt: 6000,
        durationMs: 4000,
        status: 'ok',
        attributes: { firstTokenMs: 1000 },
        sources: ['live'],
      },
      {
        spanId: 'bg-2',
        title: '会话标题',
        spanType: 'interaction',
        caller: 'title',
        startedAt: 6100,
        durationMs: 1000,
        status: 'ok',
        sources: ['live'],
      },
    ])
    expect(linkedBars.get('bg-1')).toEqual({ widthPct: 100, ttftPct: 25 })
    expect(linkedBars.get('bg-2')).toEqual({ widthPct: 25, ttftPct: undefined })
  })

  it('跨分页丢失父任务的 llm_request 子步骤与未归组 links 后台任务均标记为 isOrphanFragment，仅超过 7 天的 llm-log 旧记录保留，且相邻同类无会话调用自动合并成组', () => {
    const nowMs = 1_700_000_000_000
    const eightDaysMs = 8 * 24 * 60 * 60 * 1000
    const historyRecords: DiagnosticHistoryRecord[] = [
      {
        id: 'r:span:orphan-llm',
        processRunId: 'r',
        kind: 'span',
        spanId: 'orphan-llm',
        spanType: 'llm_request',
        caller: 'main',
        parentId: 'missing-turn',
        sessionId: 'sess-1',
        occurredAt: nowMs - 20_000,
        updatedAt: nowMs - 19_000,
        durationMs: 500,
        status: 'ok',
        phase: 'ended',
        omittedFields: 0,
      },
      {
        id: 'r:span:orphan-bg',
        processRunId: 'r',
        kind: 'span',
        spanId: 'orphan-bg',
        spanType: 'interaction',
        caller: 'profile',
        links: ['missing-turn'],
        sessionId: 'sess-1',
        occurredAt: nowMs - 15_000,
        updatedAt: nowMs - 14_000,
        durationMs: 400,
        status: 'ok',
        phase: 'ended',
        omittedFields: 0,
      },
    ]
    const llmCalls: LLMCallSummary[] = [
      {
        // 仅比最早 history 早 1 分钟但仍在 7 天内：属于被分页切掉的子模型调用，必须标为碎片
        id: 'recent-paged-llm',
        parentSpanId: 'paged-out-turn',
        sessionId: 'sess-1',
        startedAt: nowMs - 90_000,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'main',
        status: 'success',
        promptTokens: 3000,
        completionTokens: 50,
        totalTokens: 3050,
        toolCallCount: 1,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 1200,
      },
      {
        // 超过 7 天保留期仅剩 llm-log 的旧记录：保留展示
        id: 'aged-llm',
        parentSpanId: 'purged-7d-turn',
        startedAt: nowMs - eightDaysMs,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'main',
        status: 'success',
        promptTokens: 100,
        completionTokens: 20,
        totalTokens: 120,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 300,
      },
      {
        id: 'moment-1',
        startedAt: nowMs - 500_000,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'moment-polish',
        status: 'success',
        promptTokens: 1000,
        completionTokens: 50,
        totalTokens: 1050,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 1100,
      },
      {
        id: 'moment-2',
        startedAt: nowMs - 502_000,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'moment-polish',
        status: 'success',
        promptTokens: 1000,
        completionTokens: 60,
        totalTokens: 1060,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 1200,
      },
    ]

    const { tasks } = buildUnifiedTraceTimeline({ historyRecords, llmCalls, nowMs })
    const byId = new Map(tasks.map(t => [t.id, t]))
    expect(byId.get('orphan-llm')?.isOrphanFragment).toBe(true)
    expect(byId.get('orphan-bg')?.isOrphanFragment).toBe(true)
    expect(byId.get('recent-paged-llm')?.isOrphanFragment).toBe(true)
    expect(byId.get('aged-llm')?.isOrphanFragment).toBeFalsy()

    const visible = tasks.filter(t => !t.isOrphanFragment)
    const clusters = groupTasksIntoTimelineClusters(visible)
    const callerCluster = clusters.find(c => c.kind === 'caller-group')
    expect(callerCluster?.kind).toBe('caller-group')
    if (callerCluster?.kind === 'caller-group') {
      expect(callerCluster.title).toBe('朋友圈润色')
      expect(callerCluster.tasks.map(t => t.id)).toEqual(['moment-1', 'moment-2'])
      expect(callerCluster.totalTokens).toBe(2110)
    }

    // 只有 1 轮的独立对话也归入 session-group，左栏统一带 `>` 会话头区分对话与其他任务
    const singleTurn = buildUnifiedTraceTimeline({
      liveSpans: [
        { id: 'solo-chat', name: 'chat', type: 'interaction', caller: 'main', startTime: nowMs - 1000, duration: 900, status: 'ok', attributes: { sessionId: 'solo-session-id' } },
      ],
      nowMs,
    })
    const soloClusters = groupTasksIntoTimelineClusters(singleTurn.tasks)
    expect(soloClusters).toHaveLength(1)
    expect(soloClusters[0].kind).toBe('session-group')
    if (soloClusters[0].kind === 'session-group') {
      expect(soloClusters[0].turnCount).toBe(1)
    }
  })

  it('detectTurnAnomalies 准确识别高上下文输入、低缓存命中、报错与高频后台副作用，正常轮次不误报', () => {
    const nowMs = Date.now()
    const llmCalls: LLMCallSummary[] = [
      {
        id: 'llm-huge',
        startedAt: nowMs - 3000,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'main',
        status: 'error',
        promptTokens: 132_900,
        completionTokens: 177,
        totalTokens: 133_077,
        toolCallCount: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        durationMs: 2800,
        error: 'timeout',
      },
      {
        id: 'llm-normal',
        startedAt: nowMs - 10_000,
        provider: 'openai',
        model: 'deepseek-flash',
        caller: 'main',
        status: 'success',
        promptTokens: 3200,
        completionTokens: 200,
        totalTokens: 3400,
        toolCallCount: 0,
        cacheReadTokens: 2500,
        cacheCreationTokens: 0,
        durationMs: 1200,
      },
    ]
    const { tasks } = buildUnifiedTraceTimeline({ llmCalls, nowMs })
    const hugeTask = tasks.find((t) => t.id === 'llm-huge')!
    const normalTask = tasks.find((t) => t.id === 'llm-normal')!

    const hugeAnomalies = detectTurnAnomalies(hugeTask)
    expect(hugeAnomalies.map((a) => a.id)).toEqual(['error', 'high-context', 'low-cache'])
    expect(hugeAnomalies[1].label).toContain('132.9k')

    expect(detectTurnAnomalies(normalTask)).toEqual([])
  })
})
