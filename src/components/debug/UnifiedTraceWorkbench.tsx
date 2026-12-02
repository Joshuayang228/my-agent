/**
 * 第一性原理统一「调用链」工作台（零 Tab、零跳转）。
 *
 * 背景：内存调用链、持久化历史调用链与 LLM 调用详情原本割裂在多个视图，排查一次对话必须来回切换。
 * 设计意图：左栏融合三条数据源为单一连续任务时间线；右栏展示执行链路选择器，并在下方原地渲染所选步骤或完整模型详情。
 * 关键约束：全部读取保持只读；主任务 Token 与耗时不混入异步后台任务；focusId 缺失于当前页时兜底直接定位模型详情。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { AlertCircle, Check, ChevronDown, ChevronRight, Columns2, Copy, Download, ListTree, PanelLeftOpen, Search, Wrench } from 'lucide-react'
import { DIAGNOSTIC_HISTORY_LIMITS, type DiagnosticHistoryRecord } from '../../shared/debug-history'
import type { DebugTracesSnapshot } from '../../shared/debug-traces'
import type { LLMCallSummary } from '../../shared/types'
import { formatLLMCallerLabel, formatLLMCallerTooltip } from '../../shared/llm-callers'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { CheckboxField } from '../foundation/CheckboxField'
import { DateField } from '../foundation/DateField'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import {
  formatLLMDuration,
  formatLLMFullDateTime,
  LLMCallDetailView,
} from './LLMCallDetailView'
import {
  buildUnifiedTraceTimeline,
  computeLinkedWaterfallBars,
  computeWaterfallBars,
  formatShortSessionId,
  groupTasksIntoTimelineClusters,
  type UnifiedSpanNode,
  type UnifiedSpanStatus,
  type UnifiedTraceTask,
  type WaterfallBar,
} from './unified-trace-timeline'

type QuickPreset = 'all' | 'main' | 'life' | 'error' | 'tools'

const LIFE_CALLERS = new Set([
  'moment-polish',
  'day-script',
  'inner-thought',
  'chat-resonance',
  'spontaneous-impulse',
  'host-care',
  'persona-reflection',
  'nightly-reflection',
  'moment-comment',
  'moment-reply',
  'proactive-greeting',
  'replan-slots',
  'catchup-summary',
  'gift-reaction',
  'keepsake-gift',
  'co-decision',
  'vulnerability',
  'image-director',
  'culture-review',
  'material-observation',
])

function isLifeTask(task: UnifiedTraceTask): boolean {
  return task.root.operation === 'life_tick'
    || task.root.operation === 'life_projection'
    || task.root.title.startsWith('生活')
    || LIFE_CALLERS.has(task.root.caller)
}

function isToolNode(node: UnifiedSpanNode): boolean {
  return node.spanType === 'tool' || node.spanType === 'tool_blocked' || node.spanType === 'tool_execution'
}

function formatNodeTypeLabel(node: UnifiedSpanNode): string {
  if (node.operation === 'life_tick') return '生活推进'
  if (node.operation === 'life_projection') return '生活事件发布'
  return Object.hasOwn(SPAN_TYPE_LABELS, node.spanType) ? SPAN_TYPE_LABELS[node.spanType] : node.spanType
}

const STATUS_BADGE: Record<UnifiedSpanStatus, { label: string; tone: 'success' | 'danger' | 'neutral' }> = {
  ok: { label: '已完成', tone: 'success' },
  error: { label: '失败', tone: 'danger' },
  running: { label: '进行中', tone: 'neutral' },
  interrupted: { label: '运行中断', tone: 'neutral' },
  cancelled: { label: '已取消', tone: 'neutral' },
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

function statusDotColor(status: UnifiedSpanStatus): string {
  if (status === 'error') return 'var(--danger)'
  if (status === 'running' || status === 'interrupted') return 'var(--warning)'
  return 'var(--success)'
}

function formatStepChipDuration(ms: number | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return ''
  return formatLLMDuration(ms)
}

function formatStepChipLabel(node: UnifiedSpanNode, isRoot: boolean): string {
  if (isRoot) return '总览'
  const compact = node.title
    .replace(/^对话任务\s*·\s*/, '')
    .replace(/^模型调用\s*·\s*/, '')
    .trim()
  if (node.spanType === 'llm_request' && compact === '主对话') return '主对话模型'
  if (compact === 'tool_batch_exec') return '工具批处理'
  if (compact.startsWith('blocked_')) return `等待确认 · ${compact.slice(8)}`
  if (compact.startsWith('tool_')) return `工具 · ${compact.slice(5)}`
  return compact || node.title
}

export interface UnifiedTraceWorkbenchProps {
  focusId?: string
  revision?: number
  onAsset?: (key: string) => void
  onEvidence?: (view: 'recent' | 'moments', id: string, roleId: string, originId?: string) => void
}

export function UnifiedTraceWorkbench({
  focusId,
  revision = 0,
  onAsset,
  onEvidence,
}: UnifiedTraceWorkbenchProps) {
  const [tracesSnapshot, setTracesSnapshot] = useState<DebugTracesSnapshot | null>(null)
  const [historyRecords, setHistoryRecords] = useState<DiagnosticHistoryRecord[]>([])
  const [historyHasMore, setHistoryHasMore] = useState(false)
  const [llmCalls, setLlmCalls] = useState<LLMCallSummary[]>([])
  const [llmTotal, setLlmTotal] = useState(0)
  const [historyPages, setHistoryPages] = useState(3)
  const [llmLimit, setLlmLimit] = useState(100)

  const [preset, setPreset] = useState<QuickPreset>('all')
  const [search, setSearch] = useState('')
  const [sessionFilter, setSessionFilter] = useState('')
  const [date, setDate] = useState('')
  const [hideIdleLife, setHideIdleLife] = useState(true)

  const [selectedTaskId, setSelectedTaskId] = useState<string>('')
  const [selectedStepId, setSelectedStepId] = useState<string>('')
  const [stepsExpanded, setStepsExpanded] = useState(false)
  const [stepsCollapsed, setStepsCollapsed] = useState(false)
  const [sideBySide, setSideBySide] = useState(false)
  const [copiedSessionId, setCopiedSessionId] = useState('')
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [liveRefreshTick, setLiveRefreshTick] = useState(0)
  const loadSeq = useRef(0)
  const leftListRef = useRef<HTMLDivElement>(null)
  const scrolledFocusRef = useRef('')

  const loadData = useCallback(async () => {
    const seq = ++loadSeq.current
    const debug = window.electronAPI?.debug
    if (!debug) {
      setError('需要桌面应用的诊断接口才能读取调用链。')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')

    const from = date ? new Date(`${date}T00:00:00`).getTime() : undefined
    const endDate = from !== undefined ? new Date(from) : undefined
    if (endDate) endDate.setDate(endDate.getDate() + 1)
    const to = endDate ? endDate.getTime() - 1 : undefined

    const fetchHistoryPages = async () => {
      if (!debug.historyQuery) return { records: [] as DiagnosticHistoryRecord[], hasMore: false }
      const merged: DiagnosticHistoryRecord[] = []
      let cursor: string | undefined
      let hasMore = false
      for (let i = 0; i < historyPages; i++) {
        const res = await debug.historyQuery({
          kind: 'span',
          from,
          to,
          limit: DIAGNOSTIC_HISTORY_LIMITS.maxPageSize,
          cursor,
        })
        if (res.state !== 'ready') break
        merged.push(...res.records)
        hasMore = res.hasMore
        if (!res.hasMore || !res.nextCursor) break
        cursor = res.nextCursor
      }
      const unique = [...new Map(merged.map(item => [item.id, item])).values()]
      return { records: unique, hasMore }
    }

    const [traceRes, historyRes, llmRes] = await Promise.allSettled([
      debug.traces(),
      fetchHistoryPages(),
      debug.llmLogsQuery({ order: 'desc', limit: date ? 300 : llmLimit }),
    ])

    if (seq !== loadSeq.current) return

    if (traceRes.status === 'fulfilled') {
      const snap = traceRes.value
      if (from !== undefined && to !== undefined) {
        setTracesSnapshot({
          ...snap,
          spans: snap.spans.filter(s => typeof s.startTime === 'number' && s.startTime >= from && s.startTime <= to),
        })
      } else {
        setTracesSnapshot(snap)
      }
    }

    if (historyRes.status === 'fulfilled') {
      setHistoryRecords(historyRes.value.records)
      setHistoryHasMore(historyRes.value.hasMore)
    }

    if (llmRes.status === 'fulfilled') {
      const items = from !== undefined && to !== undefined
        ? llmRes.value.records.filter(r => r.startedAt >= from && r.startedAt <= to)
        : llmRes.value.records
      setLlmCalls(items)
      setLlmTotal(llmRes.value.total)
    }

    if (traceRes.status === 'rejected' && historyRes.status === 'rejected' && llmRes.status === 'rejected') {
      setError('调用链与模型日志读取失败；请确认主进程诊断服务正常。')
    }

    setLoading(false)
  }, [date, historyPages, llmLimit])

  useEffect(() => {
    void loadData()
  }, [loadData, revision, liveRefreshTick])

  useEffect(() => {
    const unsubscribe = window.electronAPI?.debug?.onLLMCallEvent((event) => {
      if (event.type === 'ended' || event.type === 'cleared') {
        setLiveRefreshTick(value => value + 1)
      }
    })
    return unsubscribe
  }, [])

  const { tasks } = useMemo(
    () => buildUnifiedTraceTimeline({
      liveSpans: tracesSnapshot?.spans ?? [],
      historyRecords,
      llmCalls,
    }),
    [tracesSnapshot, historyRecords, llmCalls],
  )

  const idleLifeCount = useMemo(() => tasks.filter(task => task.isIdleLife).length, [tasks])

  const filteredTasks = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    const focused = focusId?.trim()
    return tasks.filter((task) => {
      const isFocusedTask = Boolean(
        focused && (
          task.id === focused
          || task.steps.some(s => s.node.spanId === focused)
          || task.linkedTasks.some(l => l.spanId === focused)
          || (task.linkedChildren ?? []).some(c => c.spanId === focused)
        ),
      )
      if (!needle && task.isOrphanFragment && !isFocusedTask) return false
      if (hideIdleLife && task.isIdleLife && preset !== 'life' && !isFocusedTask) return false
      if (sessionFilter && task.root.sessionId !== sessionFilter) return false
      if (preset === 'main' && task.root.caller !== 'main') return false
      if (preset === 'life' && !isLifeTask(task)) return false
      if (preset === 'error' && !task.hasError) return false
      if (preset === 'tools' && task.totalToolCalls === 0) return false
      if (needle) {
        const allNodes = [task.root, ...task.steps.map(s => s.node), ...task.linkedTasks, ...(task.linkedChildren ?? [])]
        const hay = allNodes
          .map(n => `${n.title} ${n.rawName ?? ''} ${n.caller} ${n.spanId} ${n.sessionId ?? ''} ${n.error ?? ''} ${n.llmSummary?.model ?? ''}`)
          .join(' ')
          .toLocaleLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [tasks, hideIdleLife, sessionFilter, preset, search, focusId])

  const timelineClusters = useMemo(
    () => groupTasksIntoTimelineClusters(filteredTasks),
    [filteredTasks],
  )

  // 处理外部 focusId（从运行概览/上下文/资产页跳转）以及默认选中第一条任务
  useEffect(() => {
    if (focusId?.trim()) {
      const matched = tasks.find(task =>
        task.id === focusId
        || task.steps.some(s => s.node.spanId === focusId)
        || task.linkedTasks.some(l => l.spanId === focusId)
        || (task.linkedChildren ?? []).some(c => c.spanId === focusId),
      )
      if (matched) {
        if (matched.isIdleLife) setHideIdleLife(false)
        setSelectedTaskId(matched.id)
        setSelectedStepId(focusId)
        const ownerCluster = timelineClusters.find(
          c => (c.kind === 'session-group' || c.kind === 'caller-group') && c.tasks.some(t => t.id === matched.id),
        )
        if (ownerCluster) {
          setExpandedSessions(prev => (prev[ownerCluster.id] ? prev : { ...prev, [ownerCluster.id]: true }))
        }
        if (scrolledFocusRef.current !== `${focusId}::${matched.id}`) {
          scrolledFocusRef.current = `${focusId}::${matched.id}`
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const container = leftListRef.current
              if (!container) return
              const target = container.querySelector<HTMLElement>(`[data-record-id="${CSS.escape(matched.id)}"]`)
              target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
            })
          })
        }
        return
      }
    }
    if (filteredTasks.length === 0) return
    const currentStillVisible = filteredTasks.some(task => task.id === selectedTaskId)
    if (!currentStillVisible && !focusId?.trim()) {
      const first = filteredTasks[0]
      setSelectedTaskId(first.id)
      setSelectedStepId(first.defaultStepId)
    }
  }, [focusId, tasks, filteredTasks, timelineClusters, selectedTaskId])

  const selectedTask: UnifiedTraceTask | undefined = useMemo(
    () => filteredTasks.find(t => t.id === selectedTaskId) ?? tasks.find(t => t.id === selectedTaskId),
    [filteredTasks, tasks, selectedTaskId],
  )

  const activeStep: UnifiedSpanNode | undefined = useMemo(() => {
    if (!selectedTask) return undefined
    const allNodes = [
      selectedTask.root,
      ...selectedTask.steps.map(s => s.node),
      ...selectedTask.linkedTasks,
      ...(selectedTask.linkedChildren ?? []),
    ]
    return allNodes.find(n => n.spanId === selectedStepId)
      ?? allNodes.find(n => n.spanId === selectedTask.defaultStepId)
      ?? selectedTask.root
  }, [selectedTask, selectedStepId])

  const exportFiltered = async () => {
    const debug = window.electronAPI?.debug
    if (!debug?.llmLogsExport) return
    try {
      const result = await debug.llmLogsExport({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(preset === 'main' ? { caller: 'main' } : {}),
        ...(preset === 'error' ? { status: 'error' } : {}),
        ...(preset === 'tools' ? { hasTools: true } : {}),
        order: 'desc',
      })
      if (!result.ok && !result.canceled) setError(result.error || '导出失败')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const canLoadMore = historyHasMore || llmCalls.length < llmTotal

  const isLlmNode = (node: UnifiedSpanNode) =>
    node.spanType === 'llm_request' || Boolean(node.llmSummary) || node.sources.includes('llm-log')

  const isSingleLlmTask = Boolean(
    selectedTask
    && selectedTask.steps.length === 0
    && selectedTask.linkedTasks.length === 0
    && isLlmNode(selectedTask.root),
  )

  const stripModelPrefix = (title: string) => title.replace(/^模型(?:调用|请求)\s*·\s*/, '')

  const formatCompactTokens = (tokens: number) => (
    tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : `${tokens}t`
  )

  const formatCompactListTime = (ts: number) => {
    const d = new Date(ts)
    if (!Number.isFinite(d.getTime())) return ''
    const now = new Date()
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
      return `${hh}:${mm}`
    }
    return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hh}:${mm}`
  }

  return (
    <div className="debug-llm-workbench flex min-h-0 flex-1 flex-col gap-3" data-testid="unified-trace-workbench">
      {/* 顶部统一筛选栏：首行检索与日期，次行快捷筛选与静音开关 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <TextField
              appearance="outlined"
              className="h-8 w-full pl-8 pr-3 text-[12.5px]"
              aria-label="搜索调用链"
              placeholder="搜索任务、模型、调用者或会话"
              value={search}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setSearch(event.target.value)}
            />
          </label>

          <DateField
            aria-label="按日期筛选调用链"
            value={date}
            onChange={(next) => {
              setDate(next)
              setHistoryPages(1)
            }}
          />

          <ActionButton type="button" size="sm" onClick={() => void exportFiltered()} title="导出模型调用日志为 JSONL" className="gap-1.5">
            <Download size={13} />
            导出
          </ActionButton>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="快捷筛选">
            {([
              ['all', '全部'],
              ['main', '主对话'],
              ['life', '伙伴生活'],
              ['error', '错误'],
              ['tools', '含工具'],
            ] as const).map(([key, label]) => (
              <ActionButton
                key={key}
                type="button"
                size="sm"
                variant="plain"
                aria-pressed={preset === key}
                onClick={() => setPreset(key)}
                style={preset === key
                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                  : { color: 'var(--text-muted)' }}
              >
                {label}
              </ActionButton>
            ))}
            {sessionFilter && (
              <ActionButton
                type="button"
                size="sm"
                variant="plain"
                onClick={() => setSessionFilter('')}
                title={`点击清除会话筛选 (${sessionFilter})`}
                className="ml-1 tabular-nums text-[11.5px]"
                style={{ background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }}
              >
                会话 {formatShortSessionId(sessionFilter)} ×
              </ActionButton>
            )}
          </div>

          <label className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            <CheckboxField checked={hideIdleLife} onChange={event => setHideIdleLife(event.target.checked)} />
            <span>隐藏空转生活推进{idleLifeCount > 0 ? ` (${idleLifeCount})` : ''}</span>
          </label>
        </div>
      </div>

      {error && <p role="alert" className="text-[12.5px]" style={{ color: 'var(--danger)' }}>{error}</p>}

      {!loading && filteredTasks.length === 0 && !(focusId && !selectedTask) && (
        <SurfaceCard padding="md">
          <EmptyState
            variant="minimal"
            icon={<ListTree size={18} />}
            title={tasks.length > 0 ? '当前筛选条件下没有匹配任务' : '暂无调用链记录'}
            description={hideIdleLife && idleLifeCount === tasks.length && tasks.length > 0
              ? `已隐藏 ${idleLifeCount} 条空转生活推进心跳；取消右上角勾选可查看。`
              : '发送消息或触发一次伙伴行为后，执行链路与模型详情会出现在这里。'}
          />
        </SurfaceCard>
      )}

      {(filteredTasks.length > 0 || loading || Boolean(focusId)) && (
        <div
          className={sideBySide
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
            : 'grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(300px,0.72fr)_minmax(0,1.28fr)] lg:grid-rows-[minmax(0,1fr)]'}
        >
          {/* 左栏：青灰画布上的统一薄白卡流（会话头与连续同类分组同样采用薄白卡 + 展开箭头） */}
          {!sideBySide && (
          <div ref={leftListRef} className="scrollbar-hover min-h-0 space-y-2 overflow-y-auto pr-1 pb-4 lg:h-full">
            {loading && tasks.length === 0 && (
              <SurfaceCard padding="md">
                <p className="py-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>正在读取调用链…</p>
              </SurfaceCard>
            )}
            {filteredTasks.length > 0 && (
              <div className="space-y-1.5">
                {(() => {
                  const firstSessionGroupId = timelineClusters.find(c => c.kind === 'session-group')?.id
                  return timelineClusters.map((cluster) => {
                    const renderTaskRow = (task: UnifiedTraceTask, grouped: boolean) => {
                      const isSelected = selectedTask?.id === task.id
                      const cleanTitle = stripModelPrefix(task.root.title)
                      const rowTitle = task.turnIndex !== undefined ? `第 ${task.turnIndex} 轮 · ${cleanTitle}` : cleanTitle
                      const hoverSummary = [
                        rowTitle,
                        formatLLMFullDateTime(task.root.startedAt),
                        task.primaryModel,
                        formatLLMDuration(task.root.durationMs),
                        task.totalTokens > 0 ? `${task.totalTokens.toLocaleString()} Token` : '',
                        task.totalToolCalls > 0 ? `${task.totalToolCalls} 次工具` : '',
                        task.linkedTasks.length > 0 ? `${task.linkedTasks.length} 项后台` : '',
                      ].filter(Boolean).join(' · ')
                      return (
                        <div key={task.id} data-record-id={task.id} className={grouped ? 'pl-2' : ''}>
                          <SurfaceCard
                            padding="none"
                            style={isSelected
                              ? {
                                  borderColor: 'var(--accent)',
                                  background: 'color-mix(in srgb, var(--accent-subtle) 58%, var(--card-bg))',
                                }
                              : undefined}
                          >
                            <ActionButton
                              type="button"
                              variant="plain"
                              aria-pressed={isSelected}
                              title={hoverSummary}
                              onClick={() => {
                                setSelectedTaskId(task.id)
                                setSelectedStepId(task.defaultStepId)
                                setStepsExpanded(false)
                              }}
                              className="flex !h-auto !min-h-[44px] w-full items-center justify-between gap-2.5 !border-0 px-3.5 py-2.5 text-left"
                            >
                            <span className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusDotColor(task.root.status) }} aria-hidden="true" />
                              <span
                                className="min-w-0 truncate text-[13px] font-medium"
                                style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)' }}
                              >
                                {rowTitle}
                              </span>
                              {task.totalToolCalls > 0 && (
                                <span
                                  className="inline-flex shrink-0 items-center gap-0.5 tabular-nums text-[11px]"
                                  style={{ color: 'var(--accent-fg)' }}
                                  title={`调用 ${task.totalToolCalls} 次工具`}
                                >
                                  <Wrench size={11} aria-hidden="true" />
                                  <span>{task.totalToolCalls}</span>
                                </span>
                              )}
                              {task.hasError && (
                                <span
                                  className="inline-flex shrink-0 items-center"
                                  style={{ color: 'var(--danger)' }}
                                  title="含异常步骤"
                                  aria-label="有异常"
                                >
                                  <AlertCircle size={13} aria-hidden="true" />
                                </span>
                              )}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                              <span>{formatLLMDuration(task.root.durationMs)}</span>
                              {task.totalTokens > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{formatCompactTokens(task.totalTokens)}</span>
                                </>
                              )}
                              <span>·</span>
                              <span>{formatCompactListTime(task.root.startedAt)}</span>
                            </span>
                            </ActionButton>
                          </SurfaceCard>
                        </div>
                      )
                    }

                    if (cluster.kind === 'single') {
                      return renderTaskRow(cluster.task, false)
                    }

                    if (cluster.kind === 'caller-group') {
                      const isExpanded = expandedSessions[cluster.id] ?? false
                      const hasSelectedChild = cluster.tasks.some(t => t.id === selectedTask?.id)
                      return (
                        <div key={cluster.id} className="space-y-1.5">
                          <SurfaceCard
                            padding="none"
                            style={hasSelectedChild && !isExpanded
                              ? {
                                  borderColor: 'var(--accent)',
                                  background: 'color-mix(in srgb, var(--accent-subtle) 58%, var(--card-bg))',
                                }
                              : undefined}
                          >
                            <ActionButton
                              type="button"
                              variant="plain"
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedSessions(prev => ({ ...prev, [cluster.id]: !isExpanded }))}
                              className="flex !h-auto !min-h-[44px] w-full items-center justify-between gap-2.5 !border-0 px-3.5 py-2.5 text-left"
                            >
                            <span className="flex min-w-0 flex-1 items-center gap-2">
                              {isExpanded
                                ? <ChevronDown size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                                : <ChevronRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                              <span className="min-w-0 truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                                {cluster.title}
                              </span>
                              <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                {cluster.tasks.length} 次
                              </span>
                              {cluster.hasError && (
                                <span className="inline-flex shrink-0 items-center" style={{ color: 'var(--danger)' }} title="含异常记录" aria-label="有异常">
                                  <AlertCircle size={13} aria-hidden="true" />
                                </span>
                              )}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                              {cluster.totalTokens > 0 && (
                                <>
                                  <span>{formatCompactTokens(cluster.totalTokens)}</span>
                                  <span>·</span>
                                </>
                              )}
                              <span>{formatCompactListTime(cluster.latestStartedAt)}</span>
                            </span>
                            </ActionButton>
                          </SurfaceCard>
                          {isExpanded && cluster.tasks.map((task) => renderTaskRow(task, true))}
                        </div>
                      )
                    }

                    const isSessionFiltered = sessionFilter === cluster.sessionId
                    const isExpanded = expandedSessions[cluster.id] ?? (isSessionFiltered || cluster.id === firstSessionGroupId)
                    const countLabel = cluster.turnCount > 0 ? `${cluster.turnCount} 轮` : `${cluster.tasks.length} 条`
                    const hasSelectedTurn = cluster.tasks.some(t => t.id === selectedTask?.id)
                    const latestSessionTs = cluster.tasks[0]?.root.startedAt
                    return (
                      <div key={cluster.id} className="space-y-1.5">
                        <div
                          className="sticky top-0 z-[var(--z-sticky)] pb-0.5"
                          style={{ background: 'var(--bg-primary)' }}
                        >
                          <SurfaceCard
                            padding="none"
                            style={hasSelectedTurn && !isExpanded
                              ? {
                                  borderColor: 'var(--accent)',
                                  background: 'color-mix(in srgb, var(--accent-subtle) 58%, var(--card-bg))',
                                }
                              : undefined}
                          >
                            <ActionButton
                              type="button"
                              variant="plain"
                              aria-expanded={isExpanded}
                              title={`会话 ${cluster.sessionId} · ${countLabel}`}
                              onClick={() => setExpandedSessions(prev => ({ ...prev, [cluster.id]: !isExpanded }))}
                              className="flex !h-auto !min-h-[44px] w-full items-center justify-between gap-2.5 !border-0 px-3.5 py-2.5 text-left"
                            >
                            <span className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap">
                              {isExpanded
                                ? <ChevronDown size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                                : <ChevronRight size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                              <span className="shrink-0 tabular-nums text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                                会话 {formatShortSessionId(cluster.sessionId)}
                              </span>
                              <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                {countLabel}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                              {cluster.totalTokens > 0 && (
                                <>
                                  <span>{formatCompactTokens(cluster.totalTokens)}</span>
                                  <span>·</span>
                                </>
                              )}
                              {latestSessionTs !== undefined && (
                                <span>{formatCompactListTime(latestSessionTs)}</span>
                              )}
                            </span>
                            </ActionButton>
                          </SurfaceCard>
                        </div>
                        {isExpanded && cluster.tasks.map((task) => renderTaskRow(task, true))}
                      </div>
                    )
                  })
                })()}
                {canLoadMore && (
                  <div className="py-2 text-center">
                    <ActionButton
                      size="sm"
                      disabled={loading}
                      onClick={() => {
                        if (historyHasMore) setHistoryPages(p => p + 1)
                        if (llmCalls.length < llmTotal) setLlmLimit(l => Math.min(300, l + 100))
                      }}
                    >
                      {loading ? '读取中…' : '加载更早记录'}
                    </ActionButton>
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* 右栏：默认上下两卡独立滚动；点击「并排排查」后收起左栏，变为「左步骤 | 右详情」双栏独立滚动 */}
          <div
            className={sideBySide
              ? 'grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(360px,0.9fr)_minmax(0,1.1fr)] lg:grid-rows-[minmax(0,1fr)]'
              : 'scrollbar-hover min-h-0 min-w-0 space-y-3.5 overflow-y-auto pr-1 pb-4 lg:h-full'}
          >
            {selectedTask && activeStep ? (
              <>
                {/* 白卡 1：任务总览 + 统一执行步骤 */}
                {(!isSingleLlmTask || selectedTask.steps.length > 0 || selectedTask.linkedTasks.length > 0) && (
                  <SurfaceCard
                    padding="none"
                    className={sideBySide ? 'scrollbar-hover min-h-0 overflow-y-auto lg:h-full' : undefined}
                  >
                    {!isSingleLlmTask && (
                      <div className="px-5 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {sideBySide && (
                              <ActionButton
                                variant="plain"
                                size="sm"
                                onClick={() => setSideBySide(false)}
                                className="!min-h-0 gap-1 !border-0 px-1.5 py-0.5 text-[12px]"
                                style={{ color: 'var(--accent-fg)', background: 'var(--accent-subtle)' }}
                              >
                                <PanelLeftOpen size={13} />
                                <span>展开列表</span>
                              </ActionButton>
                            )}
                            <h3 className="m-0 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {selectedTask.root.title}
                            </h3>
                            <Badge tone={STATUS_BADGE[selectedTask.root.status].tone}>
                              {STATUS_BADGE[selectedTask.root.status].label}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1">
                            {!sideBySide && (selectedTask.steps.length > 0 || selectedTask.linkedTasks.length > 0) && (
                              <ActionButton
                                variant="plain"
                                size="sm"
                                onClick={() => {
                                  setSideBySide(true)
                                  setStepsCollapsed(false)
                                  setStepsExpanded(true)
                                }}
                                title="收起左侧会话列表，步骤与详情左右并排排查"
                                className="!min-h-0 gap-1 !border-0 px-2 py-0.5 text-[11.5px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <Columns2 size={12} />
                                <span>并排排查</span>
                              </ActionButton>
                            )}
                            <ActionButton
                              variant="plain"
                              size="sm"
                              aria-pressed={activeStep.spanId === selectedTask.root.spanId}
                              onClick={() => setSelectedStepId(selectedTask.root.spanId)}
                              className="!min-h-0 !border-0 px-2 py-0.5 text-[11.5px]"
                              style={activeStep.spanId === selectedTask.root.spanId
                                ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                                : { color: 'var(--text-muted)' }}
                            >
                              本轮概览
                            </ActionButton>
                          </div>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          <span className="tabular-nums">{formatLLMFullDateTime(selectedTask.root.startedAt)}</span>
                          <span>·</span>
                          <span className="tabular-nums">总耗时 {formatLLMDuration(selectedTask.root.durationMs)}</span>
                          {selectedTask.totalTokens > 0 && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">{selectedTask.totalTokens.toLocaleString()} Token</span>
                            </>
                          )}
                          {selectedTask.root.sessionId && (
                            <>
                              <span>·</span>
                              <ActionButton
                                type="button"
                                variant="plain"
                                size="sm"
                                title={`点击复制完整会话 ID：${selectedTask.root.sessionId}`}
                                onClick={() => {
                                  const sid = selectedTask.root.sessionId!
                                  void navigator.clipboard?.writeText(sid).then(() => {
                                    setCopiedSessionId(sid)
                                    window.setTimeout(() => setCopiedSessionId(prev => (prev === sid ? '' : prev)), 1500)
                                  })
                                }}
                                className="!min-h-0 gap-1 !border-0 px-1 py-0 tabular-nums text-[12px]"
                                style={{ color: copiedSessionId === selectedTask.root.sessionId ? 'var(--success)' : 'var(--text-secondary)' }}
                              >
                                {copiedSessionId === selectedTask.root.sessionId ? (
                                  <>
                                    <Check size={11} aria-hidden="true" />
                                    <span>已复制会话 ID</span>
                                  </>
                                ) : (
                                  <>
                                    <span>会话 {formatShortSessionId(selectedTask.root.sessionId)}</span>
                                    <Copy size={11} aria-hidden="true" />
                                  </>
                                )}
                              </ActionButton>
                            </>
                          )}
                          <span>·</span>
                          <span>{selectedTask.root.sources.includes('live') ? '含本次运行实时快照' : '持久化记录'}</span>
                        </div>
                      </div>
                    )}

                    {(selectedTask.steps.length >= 1 || selectedTask.linkedTasks.length >= 1) && (() => {
                      const waterfall = computeWaterfallBars(selectedTask.root, selectedTask.steps)
                      const barById = new Map(waterfall.bars.map(b => [b.spanId, b]))
                      const linkedBars = computeLinkedWaterfallBars(selectedTask.linkedTasks)
                      const hasTtftSplit = waterfall.bars.some(b => b.ttftPct !== undefined)
                        || [...linkedBars.values()].some(b => b.ttftPct !== undefined)
                      const labelTotals = new Map<string, number>()
                      const rawLabels = selectedTask.steps.map(s => formatStepChipLabel(s.node, false))
                      for (const lbl of rawLabels) {
                        labelTotals.set(lbl, (labelTotals.get(lbl) ?? 0) + 1)
                      }
                      const labelSeen = new Map<string, number>()

                      const formatBarTooltip = (node: UnifiedSpanNode, isLinked: boolean) => {
                        const dur = formatStepChipDuration(node.durationMs) || '0ms'
                        const rawFirst = node.attributes?.firstTokenMs ?? node.llmSummary?.firstTokenMs
                        const firstMs = typeof rawFirst === 'number' && Number.isFinite(rawFirst) && rawFirst > 0 ? rawFirst : undefined
                        const offsetMs = !isLinked && Number.isFinite(node.startedAt) && Number.isFinite(selectedTask.root.startedAt)
                          ? Math.max(0, node.startedAt - selectedTask.root.startedAt)
                          : undefined
                        const parts: string[] = [formatStepChipLabel(node, false)]
                        if (offsetMs !== undefined) parts.push(`起始 +${formatLLMDuration(offsetMs)}`)
                        if (firstMs !== undefined && typeof node.durationMs === 'number' && node.durationMs > firstMs) {
                          parts.push(`首字等待 ${formatLLMDuration(firstMs)}`)
                          parts.push(`流式生成 ${formatLLMDuration(node.durationMs - firstMs)}`)
                        } else if (firstMs !== undefined) {
                          parts.push(`首字等待 ${formatLLMDuration(firstMs)}`)
                        }
                        parts.push(`共 ${dur}`)
                        return parts.join(' · ')
                      }

                      return (
                        <div data-testid="trace-waterfall">
                          {!isSingleLlmTask && (
                            <div className="mx-5 border-t" style={{ borderColor: 'var(--border-subtle)' }} aria-hidden="true" />
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-3.5 pb-1.5">
                            {sideBySide ? (
                              <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                                执行步骤（{selectedTask.steps.length + selectedTask.linkedTasks.length}）
                              </span>
                            ) : (
                              <ActionButton
                                type="button"
                                variant="plain"
                                size="sm"
                                aria-expanded={!stepsCollapsed}
                                onClick={() => setStepsCollapsed(prev => !prev)}
                                className="!min-h-0 gap-1 !border-0 px-0 py-0 text-[12.5px] font-medium"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {stepsCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                <span>执行步骤（{selectedTask.steps.length + selectedTask.linkedTasks.length}）</span>
                              </ActionButton>
                            )}
                            <div className="flex flex-wrap items-center gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                              {hasTtftSplit && (
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="inline-block h-2 w-2 rounded-xs" style={{ background: 'color-mix(in srgb, var(--accent-fg) 34%, transparent)' }} aria-hidden="true" />
                                  <span>首字</span>
                                  <span className="inline-block h-2 w-2 rounded-xs" style={{ background: 'var(--accent-fg)' }} aria-hidden="true" />
                                  <span>生成</span>
                                  <span>·</span>
                                </span>
                              )}
                              {selectedTask.steps.length >= 1 && (
                                <span className="tabular-nums">
                                  0ms → {formatLLMDuration(waterfall.totalDurationMs)}
                                </span>
                              )}
                            </div>
                          </div>

                          {(!stepsCollapsed || sideBySide) && (
                          <div className="px-2.5 pb-3">
                            {(stepsExpanded || sideBySide ? selectedTask.steps : selectedTask.steps.slice(0, 6)).map(({ node, depth }, idx) => {
                              const targetStepId = selectedTask.linkedTaskTargetIds?.[node.spanId] ?? node.spanId
                              const isActive = activeStep.spanId === node.spanId || activeStep.spanId === targetStepId
                              const bar: WaterfallBar = barById.get(node.spanId) ?? { spanId: node.spanId, offsetPct: 0, widthPct: 2 }
                              const dur = formatStepChipDuration(node.durationMs) || '0ms'
                              const rawFirst = node.attributes?.firstTokenMs ?? node.llmSummary?.firstTokenMs
                              const firstMs = typeof rawFirst === 'number' && Number.isFinite(rawFirst) && rawFirst > 0 ? rawFirst : undefined
                              const baseLabel = rawLabels[idx]
                              const nextCount = (labelSeen.get(baseLabel) ?? 0) + 1
                              labelSeen.set(baseLabel, nextCount)
                              const displayLabel = (labelTotals.get(baseLabel) ?? 0) > 1
                                ? `${baseLabel} #${nextCount}`
                                : baseLabel
                              const isError = node.status === 'error'
                              const isRunningOrTool = node.status === 'running' || node.status === 'interrupted' || isToolNode(node)
                              const isLlm = isLlmNode(node)
                              const barColor = isError
                                ? 'var(--danger)'
                                : isRunningOrTool
                                  ? 'var(--warning)'
                                  : isLlm
                                    ? 'var(--accent-fg)'
                                    : 'var(--text-muted)'
                              return (
                                <div key={node.spanId}>
                                  {idx > 0 && (
                                    <div className="mx-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} aria-hidden="true" />
                                  )}
                                  <ActionButton
                                    variant="plain"
                                    size="sm"
                                    aria-pressed={isActive}
                                    title={formatBarTooltip(node, false)}
                                    onClick={() => setSelectedStepId(node.spanId)}
                                    className="my-0.5 !grid !h-auto !min-h-0 w-full grid-cols-[minmax(120px,0.85fr)_minmax(96px,1.15fr)_128px] items-center gap-3 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left text-[13px]"
                                    style={isActive ? { background: 'var(--accent-subtle)' } : undefined}
                                  >
                                    <span
                                      className="flex min-w-0 items-center gap-2"
                                      style={{ paddingLeft: `${Math.max(0, depth - 1) * 10}px` }}
                                    >
                                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: statusDotColor(node.status) }} aria-hidden="true" />
                                      <span
                                        className="truncate"
                                        style={{ color: isActive ? 'var(--accent-fg)' : 'var(--text-primary)' }}
                                      >
                                        {displayLabel}
                                      </span>
                                    </span>
                                    <span
                                      className="relative h-2 w-full overflow-hidden rounded-full"
                                      style={{ background: 'var(--bg-secondary)' }}
                                      aria-hidden="true"
                                    >
                                      {isLlm && !isError && bar.ttftPct !== undefined ? (
                                        <span
                                          className="absolute top-0 flex h-full overflow-hidden rounded-full"
                                          style={{ left: `${bar.offsetPct}%`, width: `${bar.widthPct}%` }}
                                        >
                                          <span
                                            style={{
                                              width: `${bar.ttftPct}%`,
                                              background: 'color-mix(in srgb, var(--accent-fg) 34%, transparent)',
                                            }}
                                          />
                                          <span className="flex-1" style={{ background: 'var(--accent-fg)' }} />
                                        </span>
                                      ) : (
                                        <span
                                          className="absolute top-0 h-full rounded-full"
                                          style={{
                                            left: `${bar.offsetPct}%`,
                                            width: `${bar.widthPct}%`,
                                            background: barColor,
                                          }}
                                        />
                                      )}
                                    </span>
                                    <span className="flex w-[128px] items-center justify-end gap-2 whitespace-nowrap text-right tabular-nums text-[12px]" style={{ color: isActive ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                                      {firstMs !== undefined && (
                                        <span className="text-[11px] opacity-75">首字 {formatLLMDuration(firstMs)}</span>
                                      )}
                                      <span className="min-w-[38px] text-right font-medium">{dur}</span>
                                    </span>
                                  </ActionButton>
                                </div>
                              )
                            })}

                            {!sideBySide && selectedTask.steps.length > 6 && (
                              <div className="mt-1 px-2.5">
                                <ActionButton
                                  type="button"
                                  variant="plain"
                                  size="sm"
                                  onClick={() => setStepsExpanded(prev => !prev)}
                                  className="!min-h-0 !border-0 px-1.5 py-1 text-[12px]"
                                  style={{ color: 'var(--accent-fg)' }}
                                >
                                  {stepsExpanded ? '收起多余步骤' : `展开其余 ${selectedTask.steps.length - 6} 步`}
                                </ActionButton>
                              </div>
                            )}

                            {selectedTask.linkedTasks.length > 0 && (
                              <div className={selectedTask.steps.length > 0 ? 'mt-2' : ''}>
                                {selectedTask.steps.length > 0 && (
                                  <div className="mx-2.5 mb-2 border-t" style={{ borderColor: 'var(--border-subtle)' }} aria-hidden="true" />
                                )}
                                <div className="px-2.5 pb-1 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                  异步后台 · 不计入主耗时
                                </div>
                                {selectedTask.linkedTasks.map((task, idx) => {
                                  const targetId = selectedTask.linkedTaskTargetIds?.[task.spanId] ?? task.spanId
                                  const isActive = activeStep.spanId === task.spanId || activeStep.spanId === targetId
                                  const dur = formatStepChipDuration(task.durationMs) || '0ms'
                                  const linkedBar = linkedBars.get(task.spanId) ?? { widthPct: 4 }
                                  const rawFirst = task.attributes?.firstTokenMs ?? task.llmSummary?.firstTokenMs
                                  const firstMs = typeof rawFirst === 'number' && Number.isFinite(rawFirst) && rawFirst > 0 ? rawFirst : undefined
                                  const isError = task.status === 'error'
                                  return (
                                    <div key={task.spanId}>
                                      {idx > 0 && (
                                        <div className="mx-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} aria-hidden="true" />
                                      )}
                                      <ActionButton
                                        variant="plain"
                                        size="sm"
                                        aria-pressed={isActive}
                                        title={formatBarTooltip(task, true)}
                                        onClick={() => setSelectedStepId(targetId)}
                                        className="my-0.5 !grid !h-auto !min-h-0 w-full grid-cols-[minmax(120px,0.85fr)_minmax(96px,1.15fr)_128px] items-center gap-3 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left text-[13px]"
                                        style={isActive ? { background: 'var(--accent-subtle)' } : undefined}
                                      >
                                        <span className="flex min-w-0 items-center gap-2">
                                          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: statusDotColor(task.status) }} aria-hidden="true" />
                                          <span
                                            className="truncate"
                                            style={{ color: isActive ? 'var(--accent-fg)' : 'var(--text-secondary)' }}
                                          >
                                            {formatStepChipLabel(task, false)}
                                          </span>
                                        </span>
                                        <span
                                          className="relative h-2 w-full overflow-hidden rounded-full"
                                          style={{ background: 'var(--bg-secondary)' }}
                                          aria-hidden="true"
                                        >
                                          {!isError && linkedBar.ttftPct !== undefined ? (
                                            <span
                                              className="absolute top-0 flex h-full overflow-hidden rounded-full"
                                              style={{ left: '0%', width: `${linkedBar.widthPct}%` }}
                                            >
                                              <span
                                                style={{
                                                  width: `${linkedBar.ttftPct}%`,
                                                  background: 'color-mix(in srgb, var(--text-muted) 35%, transparent)',
                                                }}
                                              />
                                              <span className="flex-1" style={{ background: 'color-mix(in srgb, var(--text-muted) 72%, transparent)' }} />
                                            </span>
                                          ) : (
                                            <span
                                              className="absolute top-0 h-full rounded-full"
                                              style={{
                                                left: '0%',
                                                width: `${linkedBar.widthPct}%`,
                                                background: isError ? 'var(--danger)' : 'color-mix(in srgb, var(--text-muted) 65%, transparent)',
                                              }}
                                            />
                                          )}
                                        </span>
                                        <span className="flex w-[128px] items-center justify-end gap-2 whitespace-nowrap text-right tabular-nums text-[12px]" style={{ color: isActive ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                                          {firstMs !== undefined && (
                                            <span className="text-[11px] opacity-75">首字 {formatLLMDuration(firstMs)}</span>
                                          )}
                                          <span className="min-w-[38px] text-right font-medium">{dur}</span>
                                        </span>
                                      </ActionButton>
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                          )}
                        </div>
                      )
                    })()}
                  </SurfaceCard>
                )}

                {/* 白卡 2：当前选中步骤详情（独立单层白卡，内部用 1px 轻分割线，绝不再套框） */}
                <SurfaceCard
                  padding="none"
                  className={sideBySide ? 'scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full' : 'px-5 py-4'}
                >
                  {isLlmNode(activeStep) ? (
                    <LLMCallDetailView
                      callId={activeStep.spanId}
                      stepTitle={formatStepChipLabel(activeStep, false)}
                      onAsset={onAsset}
                      onFilterSession={(sid) => setSessionFilter(sid)}
                      compactHeader={!isSingleLlmTask}
                      revision={revision}
                    />
                  ) : (
                    <NonLlmStepDetail
                      node={activeStep}
                      onEvidence={onEvidence}
                    />
                  )}
                </SurfaceCard>
              </>
            ) : focusId ? (
              <SurfaceCard padding="none" className="px-5 py-4">
                <LLMCallDetailView
                  callId={focusId}
                  onAsset={onAsset}
                  onFilterSession={(sid) => setSessionFilter(sid)}
                  revision={revision}
                />
              </SurfaceCard>
            ) : (
              <SurfaceCard padding="md">
                <p className="px-4 py-8 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  从左侧选择一次任务，即可查看执行链路与模型调用详情。
                </p>
              </SurfaceCard>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function NonLlmStepDetail({
  node,
  onEvidence,
}: {
  node: UnifiedSpanNode
  onEvidence?: (view: 'recent' | 'moments', id: string, roleId: string, originId?: string) => void
}) {
  const typeLabel = formatNodeTypeLabel(node)
  const callerLabel = formatLLMCallerLabel(node.caller)
  const showCaller = callerLabel !== typeLabel

  return (
    <div className="space-y-3" data-testid="non-llm-step-detail">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="m-0 text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {formatStepChipLabel(node, false)}
        </h4>
        <Badge tone={STATUS_BADGE[node.status].tone}>
          {STATUS_BADGE[node.status].label}
        </Badge>
      </div>
      {node.status === 'interrupted' && (
        <p className="rounded-[var(--radius-md)] border px-3 py-2 text-[12.5px]" style={{ borderColor: 'var(--warning)', color: 'var(--warning)' }}>
          上次运行未确认结束，不据此判断用户取消或执行成功。
        </p>
      )}
      {node.error ? (
        <div className="rounded-[var(--radius-md)] border px-3 py-2 text-[12.5px]" style={{ borderColor: 'var(--danger)', background: 'color-mix(in srgb, var(--danger) 7%, transparent)', color: 'var(--danger)' }} role="alert">
          <strong className="font-medium">异常摘要：</strong>
          <span className="break-words">{node.error}</span>
        </div>
      ) : node.status === 'error' ? (
        <p className="text-[12.5px]" style={{ color: 'var(--danger)' }}>
          该步骤记录为异常状态（历史记录未保存具体错误内容）。
        </p>
      ) : null}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 border-t pt-3 text-[13px]" style={{ borderColor: 'var(--border-subtle)' }}>
        <dt style={{ color: 'var(--text-muted)' }}>类型</dt><dd>{typeLabel}</dd>
        {showCaller && (
          <>
            <dt style={{ color: 'var(--text-muted)' }}>调用者</dt>
            <dd title={formatLLMCallerTooltip(node.caller)}>{callerLabel}</dd>
          </>
        )}
        <dt style={{ color: 'var(--text-muted)' }}>发生时间</dt><dd className="tabular-nums">{formatLLMFullDateTime(node.startedAt)}</dd>
        <dt style={{ color: 'var(--text-muted)' }}>耗时</dt><dd className="tabular-nums">{formatLLMDuration(node.durationMs)}</dd>
        {node.sessionId && (
          <>
            <dt style={{ color: 'var(--text-muted)' }}>关联会话</dt>
            <dd className="font-mono" title={node.sessionId}><code>会话 {formatShortSessionId(node.sessionId)}</code></dd>
          </>
        )}
        <dt style={{ color: 'var(--text-muted)' }}>调用标识</dt><dd className="min-w-0 break-all font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}><code>{node.spanId}</code></dd>
      </dl>

      {onEvidence && node.roleId && (node.sourceEventId || node.momentId) && (
        <div className="flex flex-wrap gap-2">
          {node.sourceEventId && (
            <ActionButton variant="plain" size="sm" onClick={() => onEvidence('recent', node.sourceEventId!, node.roleId!, node.spanId)}>
              查看来源生活事件 →
            </ActionButton>
          )}
          {node.momentId && (
            <ActionButton variant="plain" size="sm" onClick={() => onEvidence('moments', node.momentId!, node.roleId!, node.spanId)}>
              查看关联动态 →
            </ActionButton>
          )}
        </div>
      )}

      <details className="border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <summary className="cursor-pointer text-[12px]" style={{ color: 'var(--text-secondary)' }}>属性与原始结构</summary>
        <pre className="mt-2 max-h-64 overflow-auto rounded-lg border p-3 font-mono text-[12px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
          {JSON.stringify(node, null, 2)}
        </pre>
      </details>
    </div>
  )
}
