/**
 * 统一「调用链」工作台的纯函数时间线融合引擎。
 *
 * 背景：实时 tracer 内存快照、diagnostic_history 持久化链与 llm_debug_logs 三张表原本拆成三个页面，
 * 导致同一条对话被割裂为「骨架」与「血肉」，必须来回跳转。
 * 设计意图：按 spanId 将三份来源融合为连续的根任务时间线，主步骤按时间正序、异步后台按 links 归组，
 * 且主任务 Token/耗时不混入异步后台任务。
 * 关键约束：纯函数无副作用；不修改原数组；孤立子调用或超过 7 天的独立模型调用均诚实保留为独立项。
 */
import { DIAGNOSTIC_HISTORY_LIMITS, type DiagnosticHistoryRecord } from '../../shared/debug-history'
import type { DebugTraceSpan } from '../../shared/debug-traces'
import { formatLLMCallerLabel } from '../../shared/llm-callers'
import type { LLMCallSummary } from '../../shared/types'
import { formatTraceSpanName } from './TraceReading'

export type UnifiedSpanSource = 'live' | 'history' | 'llm-log'

export type UnifiedSpanStatus = 'ok' | 'error' | 'running' | 'interrupted' | 'cancelled'

export interface UnifiedSpanNode {
  spanId: string
  title: string
  rawName?: string
  spanType: string
  caller: string
  parentId?: string
  links?: string[]
  startedAt: number
  endedAt?: number
  durationMs?: number
  status: UnifiedSpanStatus
  operation?: 'life_tick' | 'life_projection'
  roleId?: string
  sessionId?: string
  sourceEventId?: string
  momentId?: string
  error?: string
  attributes?: Record<string, unknown>
  llmSummary?: LLMCallSummary
  sources: UnifiedSpanSource[]
}

export function formatShortSessionId(sessionId: string): string {
  return sessionId.trim().slice(0, 6)
}

export interface UnifiedTraceTask {
  id: string
  root: UnifiedSpanNode
  steps: Array<{ node: UnifiedSpanNode; depth: number }>
  linkedTasks: UnifiedSpanNode[]
  /** 挂载到 linkedTasks 之下的子节点（例如 bg:* 内部的子 LLM 调用），供点击直接打开详情 */
  linkedChildren?: UnifiedSpanNode[]
  /** linked 根 Span 到首选子 Span 的跳转映射（让单一后台芯片直达模型详情） */
  linkedTaskTargetIds?: Record<string, string>
  /** 同会话主对话按时间正序的轮次号（从 1 开始） */
  turnIndex?: number
  /** 当前结果集中同一会话主对话总轮数 */
  sessionTurnCount?: number
  /** 跨分页截断导致的孤儿非对话/非模型碎片（如半截 tool / compress），默认不在主列表裸露 */
  isOrphanFragment?: boolean
  primaryModel?: string
  totalTokens: number
  totalToolCalls: number
  llmStepCount: number
  hasError: boolean
  isIdleLife: boolean
  defaultStepId: string
}

const SPAN_TYPE_LABELS: Record<string, string> = {
  interaction: '对话任务',
  llm_request: '模型调用',
  tool: '工具调用',
  tool_blocked: '等待确认',
  tool_execution: '工具执行',
  compress: '上下文压缩',
  subagent: '子任务',
}

function normalizeStatus(raw: string | undefined): UnifiedSpanStatus {
  if (raw === 'error') return 'error'
  if (raw === 'interrupted') return 'interrupted'
  if (raw === 'cancelled') return 'cancelled'
  if (raw === 'running' || raw === 'pending') return 'running'
  return 'ok'
}

export function formatUnifiedSpanTitle(input: {
  rawName?: string
  spanType: string
  caller: string
  operation?: 'life_tick' | 'life_projection'
}): string {
  if (input.operation === 'life_tick') return '生活推进'
  if (input.operation === 'life_projection') return '生活事件发布'
  if (input.rawName?.trim()) {
    const formatted = formatTraceSpanName(input.rawName)
    // live span 若命名为通用名且已归为模型调用，以更精确的 caller 展示
    if (formatted !== input.rawName || input.spanType !== 'llm_request') return formatted
  }
  if (input.spanType === 'llm_request') {
    return `模型调用 · ${formatLLMCallerLabel(input.caller)}`
  }
  if (input.spanType === 'interaction') {
    return input.caller === 'main' ? '主对话' : `对话任务 · ${formatLLMCallerLabel(input.caller)}`
  }
  return SPAN_TYPE_LABELS[input.spanType] ?? (input.spanType || '未命名调用')
}

function pushUniqueSource(sources: UnifiedSpanSource[], source: UnifiedSpanSource): UnifiedSpanSource[] {
  return sources.includes(source) ? sources : [...sources, source]
}

function mergeLinks(a?: string[], b?: string[]): string[] | undefined {
  const merged = [...new Set([...(a ?? []), ...(b ?? [])].filter(Boolean))]
  return merged.length > 0 ? merged : undefined
}

function compareAsc(a: number, b: number): number {
  return a - b
}

function compareDesc(a: number, b: number): number {
  return b - a
}

const HISTORY_RETENTION_MS = DIAGNOSTIC_HISTORY_LIMITS.retentionMs

export function buildUnifiedTraceTimeline(input: {
  liveSpans?: readonly DebugTraceSpan[]
  historyRecords?: readonly DiagnosticHistoryRecord[]
  llmCalls?: readonly LLMCallSummary[]
  nowMs?: number
}): {
  tasks: UnifiedTraceTask[]
  orphans: number
} {
  const nodes = new Map<string, UnifiedSpanNode>()

  for (const span of input.liveSpans ?? []) {
    if (!span.id || nodes.has(span.id)) continue
    const caller = span.caller || 'system'
    const rawName = span.name || undefined
    const attrSessionId = typeof span.attributes?.sessionId === 'string' && span.attributes.sessionId.trim()
      ? span.attributes.sessionId.trim()
      : undefined
    const attrRoleId = typeof span.attributes?.roleId === 'string' && span.attributes.roleId.trim()
      ? span.attributes.roleId.trim()
      : undefined
    const attrOperation = span.attributes?.operation === 'life_tick' || span.attributes?.operation === 'life_projection'
      ? span.attributes.operation
      : undefined
    nodes.set(span.id, {
      spanId: span.id,
      rawName,
      title: formatUnifiedSpanTitle({ rawName, spanType: span.type, caller, operation: attrOperation }),
      spanType: span.type || 'interaction',
      caller,
      parentId: span.parentId,
      links: mergeLinks(span.links),
      startedAt: typeof span.startTime === 'number' && Number.isFinite(span.startTime) ? span.startTime : 0,
      endedAt: typeof span.endTime === 'number' && Number.isFinite(span.endTime) ? span.endTime : undefined,
      durationMs: typeof span.duration === 'number' && Number.isFinite(span.duration) && span.duration >= 0 ? span.duration : undefined,
      status: normalizeStatus(span.status),
      ...(attrOperation ? { operation: attrOperation } : {}),
      ...(attrRoleId ? { roleId: attrRoleId } : {}),
      ...(attrSessionId ? { sessionId: attrSessionId } : {}),
      error: span.error,
      attributes: span.attributes,
      sources: ['live'],
    })
  }

  for (const record of input.historyRecords ?? []) {
    if (record.kind !== 'span' || !record.spanId) continue
    const existing = nodes.get(record.spanId)
    if (existing) {
      existing.sources = pushUniqueSource(existing.sources, 'history')
      existing.parentId ??= record.parentId
      existing.links = mergeLinks(existing.links, record.links)
      existing.operation ??= record.operation
      existing.roleId ??= record.roleId
      existing.sessionId ??= record.sessionId
      existing.sourceEventId ??= record.sourceEventId
      existing.momentId ??= record.momentId
      if (!existing.startedAt && record.occurredAt) existing.startedAt = record.occurredAt
      if (existing.durationMs === undefined && record.durationMs !== undefined) existing.durationMs = record.durationMs
      if (record.status === 'error' && existing.status !== 'error') existing.status = 'error'
      if (record.operation) {
        existing.title = formatUnifiedSpanTitle({
          rawName: existing.rawName,
          spanType: existing.spanType,
          caller: existing.caller,
          operation: existing.operation,
        })
      }
      continue
    }
    const caller = record.caller || 'system'
    nodes.set(record.spanId, {
      spanId: record.spanId,
      title: formatUnifiedSpanTitle({
        spanType: record.spanType,
        caller,
        operation: record.operation,
      }),
      spanType: record.spanType,
      caller,
      parentId: record.parentId,
      links: mergeLinks(record.links),
      startedAt: record.occurredAt,
      endedAt: record.updatedAt,
      durationMs: record.durationMs,
      status: normalizeStatus(record.status),
      operation: record.operation,
      roleId: record.roleId,
      sessionId: record.sessionId,
      sourceEventId: record.sourceEventId,
      momentId: record.momentId,
      sources: ['history'],
    })
  }

  for (const call of input.llmCalls ?? []) {
    if (!call.id) continue
    const existing = nodes.get(call.id)
    if (existing) {
      existing.sources = pushUniqueSource(existing.sources, 'llm-log')
      existing.llmSummary = call
      existing.sessionId ??= call.sessionId
      existing.parentId ??= call.parentSpanId
      existing.error ??= call.error
      existing.endedAt ??= call.endedAt
      if (existing.durationMs === undefined && call.durationMs >= 0) existing.durationMs = call.durationMs
      if (!existing.startedAt && call.startedAt) existing.startedAt = call.startedAt
      if (call.status === 'error') existing.status = 'error'
      // history 表把 caller 收窄为 system，这里保留更细粒度的真实 caller（如 chat-resonance / reflection）
      if (call.caller && (existing.caller === 'system' || !existing.caller)) {
        existing.caller = call.caller
        if (!existing.rawName || existing.rawName.startsWith('llm_request_')) {
          existing.title = formatUnifiedSpanTitle({
            rawName: existing.rawName,
            spanType: existing.spanType,
            caller: call.caller,
            operation: existing.operation,
          })
        }
      }
      continue
    }
    const caller = call.caller || 'system'
    nodes.set(call.id, {
      spanId: call.id,
      title: formatUnifiedSpanTitle({ spanType: 'llm_request', caller }),
      spanType: 'llm_request',
      caller,
      parentId: call.parentSpanId,
      startedAt: call.startedAt,
      endedAt: call.endedAt,
      durationMs: call.durationMs,
      status: normalizeStatus(call.status),
      sessionId: call.sessionId,
      error: call.error,
      llmSummary: call,
      sources: ['llm-log'],
    })
  }

  const children = new Map<string, UnifiedSpanNode[]>()
  for (const node of nodes.values()) {
    if (node.parentId && node.parentId !== node.spanId && nodes.has(node.parentId)) {
      const list = children.get(node.parentId) ?? []
      list.push(node)
      children.set(node.parentId, list)
    }
  }
  for (const list of children.values()) {
    list.sort((a, b) => compareAsc(a.startedAt, b.startedAt))
  }

  const seen = new Set<string>()
  const rawRoots: Array<{ root: UnifiedSpanNode; steps: Array<{ node: UnifiedSpanNode; depth: number }>; isOrphanChild: boolean }> = []
  const spanToRootId = new Map<string, string>()

  const collectGroup = (root: UnifiedSpanNode, isOrphanChild: boolean) => {
    const steps: Array<{ node: UnifiedSpanNode; depth: number }> = []
    const stack: Array<{ node: UnifiedSpanNode; depth: number }> = [{ node: root, depth: 0 }]
    while (stack.length > 0) {
      const current = stack.pop()!
      if (seen.has(current.node.spanId)) continue
      seen.add(current.node.spanId)
      spanToRootId.set(current.node.spanId, root.spanId)
      if (current.depth > 0) steps.push(current)
      const list = children.get(current.node.spanId) ?? []
      for (let i = list.length - 1; i >= 0; i--) {
        stack.push({ node: list[i], depth: current.depth + 1 })
      }
    }
    rawRoots.push({ root, steps, isOrphanChild })
  }

  const roots = [...nodes.values()].filter(node => !node.parentId || !nodes.has(node.parentId))
  roots.sort((a, b) => compareDesc(a.startedAt, b.startedAt))
  for (const root of roots) {
    collectGroup(root, Boolean(root.parentId && !nodes.has(root.parentId)))
  }
  for (const node of nodes.values()) {
    if (!seen.has(node.spanId)) collectGroup(node, Boolean(node.parentId))
  }

  const linkedMap = new Map<string, Array<{ root: UnifiedSpanNode; childNodes: UnifiedSpanNode[] }>>()
  const absorbed = new Set<string>()
  for (const group of rawRoots) {
    if (group.isOrphanChild || !group.root.links?.length) continue
    const targetLink = group.root.links.find((id) => {
      const owner = spanToRootId.get(id)
      return owner && owner !== group.root.spanId && !absorbed.has(owner)
    })
    if (!targetLink) continue
    const targetRootId = spanToRootId.get(targetLink)!
    const list = linkedMap.get(targetRootId) ?? []
    list.push({ root: group.root, childNodes: group.steps.map(s => s.node) })
    linkedMap.set(targetRootId, list)
    absorbed.add(group.root.spanId)
  }

  const nowMs = input.nowMs ?? Date.now()

  const tasks: UnifiedTraceTask[] = []
  for (const group of rawRoots) {
    if (absorbed.has(group.root.spanId)) continue
    const linkedEntries = (linkedMap.get(group.root.spanId) ?? []).sort((a, b) => compareAsc(a.root.startedAt, b.root.startedAt))
    const linkedChildren: UnifiedSpanNode[] = []
    const linkedTaskTargetIds: Record<string, string> = {}
    const linkedTasks = linkedEntries.map(({ root: linkedRoot, childNodes }) => {
      linkedChildren.push(...childNodes)
      const llmChild = childNodes.find(child => child.spanType === 'llm_request' || Boolean(child.llmSummary) || child.sources.includes('llm-log'))
      if (llmChild) {
        linkedTaskTargetIds[linkedRoot.spanId] = llmChild.spanId
        return {
          ...linkedRoot,
          llmSummary: linkedRoot.llmSummary ?? llmChild.llmSummary,
          status: childNodes.some(child => child.status === 'error') ? 'error' : linkedRoot.status,
        }
      }
      if (childNodes.some(child => child.status === 'error') && linkedRoot.status !== 'error') {
        return { ...linkedRoot, status: 'error' as const }
      }
      return linkedRoot
    })

    const mainNodes = [group.root, ...group.steps.map(s => s.node)]
    group.root.sessionId ??= mainNodes.find(n => n.sessionId)?.sessionId
    const llmNodes = mainNodes.filter(n => n.spanType === 'llm_request' || Boolean(n.llmSummary))
    const primaryModel = mainNodes.find(n => n.llmSummary?.model)?.llmSummary?.model
    const totalTokens = mainNodes.reduce((sum, n) => sum + (n.llmSummary?.totalTokens ?? 0), 0)
    const totalToolCalls = mainNodes.reduce((sum, n) => sum + (n.llmSummary?.toolCallCount ?? 0), 0)
    const hasError = [...mainNodes, ...linkedTasks, ...linkedChildren].some(n => n.status === 'error')
    const isIdleLife =
      (group.root.operation === 'life_tick' || group.root.title === '生活推进')
      && group.root.status === 'ok'
      && (group.root.durationMs ?? 0) < 1000
      && group.steps.length === 0
      && linkedTasks.length === 0

    const erroredLlm = llmNodes.find(n => n.status === 'error')
    const erroredMain = mainNodes.find(n => n.status === 'error')
    // 主模型正常完成时优先展示本轮模型对话，不被 0ms 内部压缩状态劫持到空白页
    const defaultStepId = (erroredLlm ?? llmNodes[0] ?? erroredMain ?? group.root).spanId
    // 跨分页被截断的子步骤（含子 llm_request）与未归组的异步后台任务（links 指向页外父轮次）均标记为碎片，
    // 默认不在左侧时间线充当独立轮次；仅超过 7 天真实保留期且仅剩 llm-log 的旧记录才放行展示。
    const isAgedLlmOnly = group.root.sources.length === 1
      && group.root.sources[0] === 'llm-log'
      && group.root.startedAt > 0
      && (nowMs - group.root.startedAt) > HISTORY_RETENTION_MS
    const isOrphanLinked = Boolean(group.root.links?.length)
    const isOrphanFragment = (group.isOrphanChild && !isAgedLlmOnly) || isOrphanLinked

    tasks.push({
      id: group.root.spanId,
      root: group.root,
      steps: group.steps,
      linkedTasks,
      ...(linkedChildren.length > 0 ? { linkedChildren } : {}),
      ...(Object.keys(linkedTaskTargetIds).length > 0 ? { linkedTaskTargetIds } : {}),
      ...(isOrphanFragment ? { isOrphanFragment: true } : {}),
      primaryModel,
      totalTokens,
      totalToolCalls,
      llmStepCount: llmNodes.length,
      hasError,
      isIdleLife,
      defaultStepId,
    })
  }

  // 仅对「用户发起的主对话轮次（interaction + main）」按时间正序编排轮次号；孤儿工具/模型片段绝不冒充一轮
  const mainBySession = new Map<string, UnifiedTraceTask[]>()
  for (const task of tasks) {
    if (task.root.spanType === 'interaction' && task.root.caller === 'main' && task.root.sessionId) {
      const list = mainBySession.get(task.root.sessionId) ?? []
      list.push(task)
      mainBySession.set(task.root.sessionId, list)
    }
  }
  for (const list of mainBySession.values()) {
    list.sort((a, b) => compareAsc(a.root.startedAt, b.root.startedAt))
    list.forEach((task, index) => {
      task.turnIndex = index + 1
      task.sessionTurnCount = list.length
    })
  }

  tasks.sort((a, b) => compareDesc(a.root.startedAt, b.root.startedAt))

  const orphans = [...nodes.values()].filter(node => node.parentId && !nodes.has(node.parentId)).length
  return { tasks, orphans }
}

export type TimelineCluster =
  | {
      kind: 'session-group'
      id: string
      sessionId: string
      tasks: UnifiedTraceTask[]
      /** 仅统计真实用户对话轮次（不含跨分页孤儿工具/模型片段） */
      turnCount: number
      totalTokens: number
      totalDurationMs: number
    }
  | {
      kind: 'caller-group'
      id: string
      caller: string
      title: string
      tasks: UnifiedTraceTask[]
      totalTokens: number
      totalDurationMs: number
      hasError: boolean
      latestStartedAt: number
    }
  | {
      kind: 'single'
      id: string
      task: UnifiedTraceTask
    }

function normalizeClusterTitle(title: string): string {
  return title.replace(/^模型调用\s*·\s*/, '').trim()
}

/**
 * 将连续共享同一 sessionId 的相邻任务自然成串，并将连续出现的无会话同类后台调用（如连续朋友圈润色）折叠成组，
 * 保留全局倒序而不拆乱穿插的生活推进节点。
 */
export function groupTasksIntoTimelineClusters(tasks: readonly UnifiedTraceTask[]): TimelineCluster[] {
  const clusters: TimelineCluster[] = []
  let index = 0
  while (index < tasks.length) {
    const current = tasks[index]
    const sid = current.root.sessionId?.trim()
    if (!sid) {
      const baseTitle = normalizeClusterTitle(current.root.title)
      let end = index + 1
      while (
        end < tasks.length
        && !tasks[end].root.sessionId?.trim()
        && tasks[end].root.caller === current.root.caller
        && normalizeClusterTitle(tasks[end].root.title) === baseTitle
      ) {
        end += 1
      }
      if (end - index >= 2) {
        const groupTasks = tasks.slice(index, end)
        clusters.push({
          kind: 'caller-group',
          id: `caller:${current.root.caller}:${groupTasks[0].id}`,
          caller: current.root.caller,
          title: baseTitle,
          tasks: groupTasks,
          totalTokens: groupTasks.reduce((sum, item) => sum + item.totalTokens, 0),
          totalDurationMs: groupTasks.reduce((sum, item) => sum + (item.root.durationMs ?? 0), 0),
          hasError: groupTasks.some(item => item.hasError),
          latestStartedAt: groupTasks[0].root.startedAt,
        })
      } else {
        clusters.push({ kind: 'single', id: current.id, task: current })
      }
      index = end
      continue
    }
    let end = index + 1
    while (end < tasks.length && tasks[end].root.sessionId?.trim() === sid) {
      end += 1
    }
    const groupTasks = tasks.slice(index, end)
    const turnCount = groupTasks.filter(item => item.turnIndex !== undefined).length
    if (end - index >= 2 || turnCount >= 1) {
      clusters.push({
        kind: 'session-group',
        id: `session:${sid}:${groupTasks[0].id}`,
        sessionId: sid,
        tasks: groupTasks,
        turnCount,
        totalTokens: groupTasks.reduce((sum, item) => sum + item.totalTokens, 0),
        totalDurationMs: groupTasks.reduce((sum, item) => sum + (item.root.durationMs ?? 0), 0),
      })
    } else {
      clusters.push({ kind: 'single', id: current.id, task: current })
    }
    index = end
  }
  return clusters
}

export interface WaterfallBar {
  spanId: string
  offsetPct: number
  widthPct: number
  /** 首字等待耗时（TTFT）在当前条形宽度中的百分比 [4..96] */
  ttftPct?: number
}

function resolveNodeEnd(node: UnifiedSpanNode): number {
  if (typeof node.endedAt === 'number' && Number.isFinite(node.endedAt) && node.endedAt >= node.startedAt) {
    return node.endedAt
  }
  const dur = typeof node.durationMs === 'number' && Number.isFinite(node.durationMs) && node.durationMs >= 0
    ? node.durationMs
    : 0
  return node.startedAt + dur
}

/**
 * 为任务子步骤计算相对时间轴 Waterfall 条形几何比例。
 * 约束：主步骤时间均锚定到根 Span 起点；0ms 或极短步骤保留 2% 最小可见宽度；存在有效 firstTokenMs 时拆出 TTFT 比例。
 */
export function computeWaterfallBars(
  root: UnifiedSpanNode,
  steps: ReadonlyArray<{ node: UnifiedSpanNode; depth: number }>,
): {
  totalDurationMs: number
  bars: WaterfallBar[]
} {
  const rootStart = Number.isFinite(root.startedAt) ? root.startedAt : 0
  const maxEnd = Math.max(
    resolveNodeEnd(root),
    ...steps.map(step => resolveNodeEnd(step.node)),
  )
  const spanWindow = Math.max(0, maxEnd - rootStart)
  const bars: WaterfallBar[] = steps.map(({ node }) => {
    const rawFirst = node.attributes?.firstTokenMs ?? node.llmSummary?.firstTokenMs
    const firstTokenMs = typeof rawFirst === 'number' && Number.isFinite(rawFirst) && rawFirst > 0
      ? rawFirst
      : undefined
    if (spanWindow <= 0) {
      return { spanId: node.spanId, offsetPct: 0, widthPct: 2 }
    }
    const start = Math.max(rootStart, Number.isFinite(node.startedAt) ? node.startedAt : rootStart)
    const duration = typeof node.durationMs === 'number' && Number.isFinite(node.durationMs) && node.durationMs >= 0
      ? node.durationMs
      : Math.max(0, resolveNodeEnd(node) - start)
    const rawOffset = ((start - rootStart) / spanWindow) * 100
    const offsetPct = Math.max(0, Math.min(98, Number(rawOffset.toFixed(2))))
    const rawWidth = (duration / spanWindow) * 100
    const widthPct = Math.max(2, Math.min(Number((100 - offsetPct).toFixed(2)), Number(rawWidth.toFixed(2))))
    const ttftPct = firstTokenMs !== undefined && duration > 0
      ? Math.max(4, Math.min(96, Number(((firstTokenMs / duration) * 100).toFixed(1))))
      : undefined
    return {
      spanId: node.spanId,
      offsetPct,
      widthPct,
      ...(ttftPct !== undefined ? { ttftPct } : {}),
    }
  })
  return { totalDurationMs: spanWindow, bars }
}

/**
 * 为异步后台任务计算独立比例条宽（不混入主耗时轴，以组内最大耗时为基准归一化）。
 */
export function computeLinkedWaterfallBars(
  linkedTasks: readonly UnifiedSpanNode[],
): Map<string, { widthPct: number; ttftPct?: number }> {
  const maxDur = Math.max(
    1,
    ...linkedTasks.map(task => (typeof task.durationMs === 'number' && Number.isFinite(task.durationMs) && task.durationMs > 0 ? task.durationMs : 0)),
  )
  const map = new Map<string, { widthPct: number; ttftPct?: number }>()
  for (const task of linkedTasks) {
    const dur = typeof task.durationMs === 'number' && Number.isFinite(task.durationMs) && task.durationMs > 0
      ? task.durationMs
      : 0
    const widthPct = dur > 0 ? Math.max(6, Math.min(100, Number(((dur / maxDur) * 100).toFixed(1)))) : 4
    const rawFirst = task.attributes?.firstTokenMs ?? task.llmSummary?.firstTokenMs
    const firstTokenMs = typeof rawFirst === 'number' && Number.isFinite(rawFirst) && rawFirst > 0 ? rawFirst : undefined
    const ttftPct = firstTokenMs !== undefined && dur > 0
      ? Math.max(4, Math.min(96, Number(((firstTokenMs / dur) * 100).toFixed(1))))
      : undefined
    map.set(task.spanId, { widthPct, ...(ttftPct !== undefined ? { ttftPct } : {}) })
  }
  return map
}

export const HIGH_CONTEXT_TOKEN_THRESHOLD = 80_000

export interface TurnAnomaly {
  id: 'error' | 'high-context' | 'low-cache' | 'heavy-background'
  tone: 'danger' | 'warning' | 'neutral'
  label: string
  detail: string
}

/**
 * 识别单个 Turn 中的显性与隐性反常（报错、大上下文输入暴涨、大上下文低缓存命中、高频后台副作用），
 * 供全局「调用链」与 Chat 侧边 Debug 抽屉共享，避免反常淹没在正常绿勾中。
 */
export function detectTurnAnomalies(task: Pick<UnifiedTraceTask, 'hasError' | 'steps' | 'linkedTasks' | 'root'>): TurnAnomaly[] {
  const anomalies: TurnAnomaly[] = []
  if (task.hasError) {
    anomalies.push({
      id: 'error',
      tone: 'danger',
      label: '存在异常',
      detail: '本轮包含失败或中断的调用',
    })
  }

  const summaries: LLMCallSummary[] = []
  if (task.root.llmSummary) summaries.push(task.root.llmSummary)
  for (const step of task.steps) {
    if (step.node.llmSummary) summaries.push(step.node.llmSummary)
  }

  let peakSummary: LLMCallSummary | undefined
  for (const summary of summaries) {
    if (!peakSummary || summary.promptTokens > peakSummary.promptTokens) {
      peakSummary = summary
    }
  }

  if (peakSummary && peakSummary.promptTokens >= HIGH_CONTEXT_TOKEN_THRESHOLD) {
    anomalies.push({
      id: 'high-context',
      tone: 'warning',
      label: `上下文 ${(peakSummary.promptTokens / 1000).toFixed(1)}k`,
      detail: '本轮输入上下文偏高，可使用 /compact 压缩历史释放窗口',
    })
  }

  if (peakSummary && peakSummary.promptTokens >= 20_000 && peakSummary.cacheReadTokens !== undefined) {
    const hitRate = peakSummary.cacheReadTokens / peakSummary.promptTokens
    if (hitRate < 0.2) {
      anomalies.push({
        id: 'low-cache',
        tone: 'warning',
        label: `缓存命中 ${Math.round(hitRate * 100)}%`,
        detail: '大上下文下 Prompt 缓存命中率偏低',
      })
    }
  }

  const executedLinkedCount = task.linkedTasks.filter((linked) => (
    Boolean(linked.llmSummary)
    || linked.status === 'error'
    || linked.status === 'running'
    || (typeof linked.durationMs === 'number' && linked.durationMs >= 20)
  )).length

  if (executedLinkedCount >= 3) {
    anomalies.push({
      id: 'heavy-background',
      tone: 'neutral',
      label: `${executedLinkedCount} 个后台调用`,
      detail: '本轮触发了多次实际后台模型调用',
    })
  }

  return anomalies
}
