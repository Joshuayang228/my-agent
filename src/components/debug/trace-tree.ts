import type { DiagnosticHistoryRecord } from '../../shared/debug-history'
import type { DebugTraceSpan } from '../../shared/debug-traces'

export interface LiveTraceGroup {
  root: DebugTraceSpan
  steps: Array<{ span: DebugTraceSpan; depth: number }>
  linkedTasks: DebugTraceSpan[]
  isOrphanChild: boolean
}

export interface HistoryTraceGroup {
  root: DiagnosticHistoryRecord
  steps: Array<{ record: DiagnosticHistoryRecord; depth: number }>
  linkedTasks: DiagnosticHistoryRecord[]
  isOrphanChild: boolean
}

function compareAsc(a: number | undefined, b: number | undefined): number {
  const ta = typeof a === 'number' && Number.isFinite(a) ? a : Number.MAX_SAFE_INTEGER
  const tb = typeof b === 'number' && Number.isFinite(b) ? b : Number.MAX_SAFE_INTEGER
  return ta - tb
}

function compareDesc(a: number | undefined, b: number | undefined): number {
  const ta = typeof a === 'number' && Number.isFinite(a) ? a : -1
  const tb = typeof b === 'number' && Number.isFinite(b) ? b : -1
  return tb - ta
}

/** 背景：有界快照可能缺父级，损坏环和重复 ID 不能让整段链路消失或无限递归。
 * 意图：只沿显式父级遍历，剩余节点独立保留并报告异常，原始结构留给来源核对。
 * 约束：links 不参与树或耗时计算；每个稳定 ID 只渲染一次，不修改原快照。
 */
export function traceTree(spans: readonly DebugTraceSpan[]) {
  const byId = new Map<string, DebugTraceSpan>(), children = new Map<string, DebugTraceSpan[]>()
  for (const span of spans) if (!byId.has(span.id)) byId.set(span.id, span)
  for (const span of byId.values()) if (span.parentId) children.set(span.parentId, [...children.get(span.parentId) ?? [], span])
  const seen = new Set<string>(), nodes: Array<{ span: DebugTraceSpan; depth: number }> = []
  let cyclic = false
  const visit = (root: DebugTraceSpan) => {
    const stack = [{ span: root, depth: 0 }]
    while (stack.length) {
      const node = stack.pop()!
      if (seen.has(node.span.id)) { cyclic = true; continue }
      seen.add(node.span.id); nodes.push(node)
      for (const child of [...children.get(node.span.id) ?? []].reverse()) stack.push({ span: child, depth: node.depth + 1 })
    }
  }
  const roots = [...byId.values()].filter(span => !span.parentId || !byId.has(span.parentId))
  roots.sort((a, b) => compareDesc(a.startTime, b.startTime))
  for (const span of roots) visit(span)
  for (const span of byId.values()) if (!seen.has(span.id)) { cyclic = true; visit(span) }
  return { nodes, cyclic, duplicates: spans.length - byId.size, orphans: spans.filter(span => span.parentId && !byId.has(span.parentId)).length }
}

/**
 * 按根任务聚合同一次交互的子步骤与异步关联后台任务，用于「左任务 / 右链路」展示。
 * 约束：links 只作为异步关联收拢到对应根任务，不计入父子耗时；无子树的孤立项或循环节点完整保留。
 */
export function groupLiveTraces(spans: readonly DebugTraceSpan[]): {
  groups: LiveTraceGroup[]
  orphans: number
  cyclic: boolean
  duplicates: number
} {
  const base = traceTree(spans)
  const byId = new Map<string, DebugTraceSpan>()
  const children = new Map<string, DebugTraceSpan[]>()
  for (const span of spans) {
    if (!byId.has(span.id)) byId.set(span.id, span)
  }
  for (const span of byId.values()) {
    if (span.parentId) {
      const list = children.get(span.parentId) ?? []
      list.push(span)
      children.set(span.parentId, list)
    }
  }
  for (const list of children.values()) {
    list.sort((a, b) => compareAsc(a.startTime, b.startTime))
  }

  const seen = new Set<string>()
  const rawRoots: Array<{ root: DebugTraceSpan; steps: Array<{ span: DebugTraceSpan; depth: number }>; isOrphanChild: boolean }> = []
  const spanToRootId = new Map<string, string>()

  const collectGroup = (root: DebugTraceSpan, isOrphanChild: boolean) => {
    const steps: Array<{ span: DebugTraceSpan; depth: number }> = []
    const stack: Array<{ span: DebugTraceSpan; depth: number }> = [{ span: root, depth: 0 }]
    while (stack.length) {
      const node = stack.pop()!
      if (seen.has(node.span.id)) continue
      seen.add(node.span.id)
      spanToRootId.set(node.span.id, root.id)
      if (node.depth > 0) steps.push(node)
      const list = children.get(node.span.id) ?? []
      for (let i = list.length - 1; i >= 0; i--) {
        stack.push({ span: list[i], depth: node.depth + 1 })
      }
    }
    rawRoots.push({ root, steps, isOrphanChild })
  }

  const roots = [...byId.values()].filter(span => !span.parentId || !byId.has(span.parentId))
  roots.sort((a, b) => compareDesc(a.startTime, b.startTime))
  for (const root of roots) {
    collectGroup(root, Boolean(root.parentId && !byId.has(root.parentId)))
  }
  for (const span of byId.values()) {
    if (!seen.has(span.id)) collectGroup(span, Boolean(span.parentId))
  }

  const linkedMap = new Map<string, DebugTraceSpan[]>()
  const absorbed = new Set<string>()

  // 只把自身无子步骤且非孤立子调用的根级关联任务收拢到目标根任务下，避免丢失多级子树。
  for (const group of rawRoots) {
    if (group.isOrphanChild || group.steps.length > 0 || !group.root.links?.length) continue
    const targetLink = group.root.links.find((id) => {
      const owner = spanToRootId.get(id)
      return owner && owner !== group.root.id && !absorbed.has(owner)
    })
    if (!targetLink) continue
    const targetRootId = spanToRootId.get(targetLink)!
    const list = linkedMap.get(targetRootId) ?? []
    list.push(group.root)
    linkedMap.set(targetRootId, list)
    absorbed.add(group.root.id)
  }

  const groups: LiveTraceGroup[] = []
  for (const group of rawRoots) {
    if (absorbed.has(group.root.id)) continue
    const linkedTasks = (linkedMap.get(group.root.id) ?? []).sort((a, b) => compareAsc(a.startTime, b.startTime))
    groups.push({ ...group, linkedTasks })
  }

  return {
    groups,
    orphans: base.orphans,
    cyclic: base.cyclic,
    duplicates: base.duplicates,
  }
}

function historyKey(processRunId: string, spanId: string): string {
  return `${processRunId}:${spanId}`
}

/**
 * 将持久化的扁平调用记录按进程内父子关系与 links 关联聚合成根任务组，消除子步骤倒排与硬跳转按钮。
 */
export function groupHistoryTraces(records: readonly DiagnosticHistoryRecord[]): HistoryTraceGroup[] {
  const spanRecords = records.filter(record => record.kind === 'span')
  const nonSpanRecords = records.filter(record => record.kind !== 'span')

  const byKey = new Map<string, DiagnosticHistoryRecord>()
  const children = new Map<string, DiagnosticHistoryRecord[]>()
  for (const record of spanRecords) {
    const key = historyKey(record.processRunId, record.spanId)
    if (!byKey.has(key)) byKey.set(key, record)
  }
  for (const record of byKey.values()) {
    if (record.parentId) {
      const parentKey = historyKey(record.processRunId, record.parentId)
      const list = children.get(parentKey) ?? []
      list.push(record)
      children.set(parentKey, list)
    }
  }
  for (const list of children.values()) {
    list.sort((a, b) => compareAsc(a.occurredAt, b.occurredAt))
  }

  const seen = new Set<string>()
  const rawRoots: Array<{
    key: string
    root: DiagnosticHistoryRecord
    steps: Array<{ record: DiagnosticHistoryRecord; depth: number }>
    isOrphanChild: boolean
  }> = []
  const keyToRootKey = new Map<string, string>()

  const collectGroup = (root: DiagnosticHistoryRecord, isOrphanChild: boolean) => {
    const rootKey = historyKey(root.processRunId, root.spanId)
    const steps: Array<{ record: DiagnosticHistoryRecord; depth: number }> = []
    const stack: Array<{ record: DiagnosticHistoryRecord; depth: number }> = [{ record: root, depth: 0 }]
    while (stack.length) {
      const node = stack.pop()!
      const nodeKey = historyKey(node.record.processRunId, node.record.spanId)
      if (seen.has(nodeKey)) continue
      seen.add(nodeKey)
      keyToRootKey.set(nodeKey, rootKey)
      if (node.depth > 0) steps.push(node)
      const list = children.get(nodeKey) ?? []
      for (let i = list.length - 1; i >= 0; i--) {
        stack.push({ record: list[i], depth: node.depth + 1 })
      }
    }
    rawRoots.push({ key: rootKey, root, steps, isOrphanChild })
  }

  const roots = [...byKey.values()].filter(
    record => !record.parentId || !byKey.has(historyKey(record.processRunId, record.parentId)),
  )
  roots.sort((a, b) => compareDesc(a.occurredAt, b.occurredAt))
  for (const root of roots) {
    const isOrphan = Boolean(root.parentId && !byKey.has(historyKey(root.processRunId, root.parentId)))
    collectGroup(root, isOrphan)
  }
  for (const record of byKey.values()) {
    const k = historyKey(record.processRunId, record.spanId)
    if (!seen.has(k)) collectGroup(record, Boolean(record.parentId))
  }

  const linkedMap = new Map<string, DiagnosticHistoryRecord[]>()
  const absorbed = new Set<string>()

  for (const group of rawRoots) {
    if (group.isOrphanChild || group.steps.length > 0 || !group.root.links?.length) continue
    const targetKey = group.root.links
      .map(linkId => historyKey(group.root.processRunId, linkId))
      .find((candidateKey) => {
        const owner = keyToRootKey.get(candidateKey)
        return owner && owner !== group.key && !absorbed.has(owner)
      })
    if (!targetKey) continue
    const targetRootKey = keyToRootKey.get(targetKey)!
    const list = linkedMap.get(targetRootKey) ?? []
    list.push(group.root)
    linkedMap.set(targetRootKey, list)
    absorbed.add(group.key)
  }

  const groups: HistoryTraceGroup[] = []
  for (const group of rawRoots) {
    if (absorbed.has(group.key)) continue
    const linkedTasks = (linkedMap.get(group.key) ?? []).sort((a, b) => compareAsc(a.occurredAt, b.occurredAt))
    groups.push({ root: group.root, steps: group.steps, linkedTasks, isOrphanChild: group.isOrphanChild })
  }

  for (const record of nonSpanRecords) {
    groups.push({ root: record, steps: [], linkedTasks: [], isOrphanChild: false })
  }

  groups.sort((a, b) => compareDesc(a.root.occurredAt, b.root.occurredAt))
  return groups
}
