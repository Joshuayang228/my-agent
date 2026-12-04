/**
 * 对话侧边 Turn 级 Debug 抽屉（一套引擎，两个视口）。
 *
 * 背景：旧版平铺 19 条 HTTP 记录、正序且无正文，既与全局 2.0 调用链底座分叉，也难以对应当前对话轮次。
 * 设计意图：直接消费 `unified-trace-timeline.ts` 与 `LLMCallDetailView`，按「回合（Turn）」倒序聚合
 * 主回复、工具步骤与后台副作用，并主动标出高上下文输入/报错/低缓存命中等反常，点击任意步骤原地看完整详情。
 * 关键约束：复用 Foundation 原语（ActionButton / IconButton / Badge / Tooltip / EmptyState）；
 * 单层白卡无框中框；图标统一 12/14/20 阶梯；不维护第二套日志解析逻辑。
 */

import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Download,
  Loader2,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import type { DiagnosticHistoryRecord } from '../../shared/debug-history'
import type { DebugTraceSpan } from '../../shared/debug-traces'
import type { LLMCallSummary } from '../../shared/types'
import { formatLLMCallerLabel } from '../../shared/llm-callers'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { IconButton } from '../foundation/IconButton'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { Tooltip } from '../foundation/Tooltip'
import {
  buildUnifiedTraceTimeline,
  detectTurnAnomalies,
  type UnifiedSpanNode,
  type UnifiedTraceTask,
} from '../debug/unified-trace-timeline'
import { LLMCallDetailView } from '../debug/LLMCallDetailView'
import { formatDuration, formatTokenK } from './conversation-debug'

function formatTimeHMS(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function StatusIcon({ status }: { status: UnifiedSpanNode['status'] }) {
  if (status === 'running') {
    return <Loader2 size={14} className="shrink-0 animate-spin" style={{ color: 'var(--accent)' }} aria-hidden="true" />
  }
  if (status === 'error' || status === 'interrupted') {
    return <AlertCircle size={14} className="shrink-0" style={{ color: 'var(--danger)' }} aria-hidden="true" />
  }
  return <CheckCircle2 size={14} className="shrink-0" style={{ color: 'var(--success)' }} aria-hidden="true" />
}

function resolveStepCallId(node: UnifiedSpanNode): string | null {
  if (node.llmSummary?.id) return node.llmSummary.id
  if (node.spanType === 'llm_request') return node.spanId
  return null
}

function TurnCard({
  task,
  onInspectCall,
}: {
  task: UnifiedTraceTask
  onInspectCall: (callId: string, title: string) => void
}) {
  const anomalies = useMemo(() => detectTurnAnomalies(task), [task])
  const title = task.turnIndex
    ? `第 ${task.turnIndex} 轮 · ${formatLLMCallerLabel(task.root.caller)}`
    : formatLLMCallerLabel(task.root.caller)

  const inspectableSteps = useMemo(() => {
    const fromSteps = task.steps.map((s) => s.node)
    if (fromSteps.length > 0) return fromSteps
    return [task.root]
  }, [task])

  // 过滤掉未调模型、1ms 早退跳过的空壳后台任务，只保留真正执行、进行中或报错的后台副作用。
  const activeLinkedTasks = useMemo(
    () => task.linkedTasks.filter((linked) => (
      Boolean(task.linkedTaskTargetIds?.[linked.spanId] ?? resolveStepCallId(linked))
      || linked.status === 'error'
      || linked.status === 'running'
    )),
    [task],
  )

  // 单步且无后台副作用时：不做多余折叠套娃，整张卡片点击直接进入详情。
  const singleStepNode = inspectableSteps.length === 1 && activeLinkedTasks.length === 0 ? inspectableSteps[0] : null
  const singleCallId = singleStepNode ? resolveStepCallId(singleStepNode) : null

  if (singleStepNode && singleCallId) {
    const summary = singleStepNode.llmSummary
    const cachePct = summary && summary.cacheReadTokens > 0
      ? Math.round((summary.cacheReadTokens / Math.max(1, summary.promptTokens)) * 100)
      : null
    return (
      <div
        className="overflow-hidden rounded-[var(--radius-card)] border"
        style={{
          borderColor: task.hasError
            ? 'color-mix(in srgb, var(--danger) 40%, var(--border-subtle))'
            : 'var(--border-subtle)',
          background: 'var(--card-bg)',
        }}
        data-testid="chat-debug-turn-card"
      >
        <ActionButton
          variant="plain"
          padding="none"
          onClick={() => onInspectCall(singleCallId, title)}
          className="flex w-full flex-col !items-stretch gap-1.5 rounded-none px-3 py-2.5 text-left"
        >
          <div className="flex min-w-0 items-center gap-2 leading-5">
            <StatusIcon status={task.root.status} />
            <span className="min-w-0 flex-1 truncate text-[length:var(--type-caption)] font-medium leading-5" style={{ color: 'var(--text-primary)' }}>
              {title}
            </span>
            <span className="shrink-0 text-[length:var(--type-meta)] leading-5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {formatTimeHMS(task.root.startedAt)}
            </span>
            <ChevronRight size={12} className="shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-5 text-[length:var(--type-meta)] leading-5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {task.primaryModel && (
              <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
                {task.primaryModel}
              </span>
            )}
            {summary && <span>↑{formatTokenK(summary.promptTokens)} ↓{formatTokenK(summary.completionTokens)}</span>}
            {cachePct !== null && <span>缓存 {cachePct}%</span>}
            {task.root.durationMs !== undefined && task.root.durationMs > 0 && (
              <span>{formatDuration(task.root.durationMs)}</span>
            )}
            {task.totalToolCalls > 0 && (
              <span className="inline-flex items-center gap-1">
                <Wrench size={12} aria-hidden="true" />
                {task.totalToolCalls} 工具
              </span>
            )}
          </div>

          {anomalies.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pl-5 pt-0.5">
              {anomalies.map((item) => (
                <span key={item.id} title={item.detail}>
                  <Badge tone={item.tone === 'danger' ? 'danger' : item.tone === 'warning' ? 'accent' : 'neutral'}>
                    {item.tone !== 'neutral' && <AlertTriangle size={12} aria-hidden="true" />}
                    {item.label}
                  </Badge>
                </span>
              ))}
            </div>
          )}
        </ActionButton>
      </div>
    )
  }

  return (
    <div
      className="rounded-[var(--radius-card)] border"
      style={{
        borderColor: task.hasError
          ? 'color-mix(in srgb, var(--danger) 40%, var(--border-subtle))'
          : 'var(--border-subtle)',
        background: 'var(--card-bg)',
      }}
      data-testid="chat-debug-turn-card"
    >
      <div className="flex flex-col gap-1.5 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2 leading-5">
          <StatusIcon status={task.root.status} />
          <span className="min-w-0 flex-1 truncate text-[length:var(--type-caption)] font-medium leading-5" style={{ color: 'var(--text-primary)' }}>
            {title}
          </span>
          <span className="shrink-0 text-[length:var(--type-meta)] leading-5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {formatTimeHMS(task.root.startedAt)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-5 text-[length:var(--type-meta)] leading-5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {task.primaryModel && (
            <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
              {task.primaryModel}
            </span>
          )}
          {task.root.durationMs !== undefined && task.root.durationMs > 0 && (
            <span>{formatDuration(task.root.durationMs)}</span>
          )}
          {task.totalTokens > 0 && (
            <span>{formatTokenK(task.totalTokens)} tokens</span>
          )}
          {task.totalToolCalls > 0 && (
            <span className="inline-flex items-center gap-1">
              <Wrench size={12} aria-hidden="true" />
              {task.totalToolCalls} 工具
            </span>
          )}
          {activeLinkedTasks.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <Sparkles size={12} aria-hidden="true" />
              {activeLinkedTasks.length} 后台
            </span>
          )}
        </div>

        {anomalies.filter((item) => item.id !== 'heavy-background').length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pl-5 pt-0.5">
            {anomalies.filter((item) => item.id !== 'heavy-background').map((item) => (
              <span key={item.id} title={item.detail}>
                <Badge tone={item.tone === 'danger' ? 'danger' : item.tone === 'warning' ? 'accent' : 'neutral'}>
                  {item.tone !== 'neutral' && <AlertTriangle size={12} aria-hidden="true" />}
                  {item.label}
                </Badge>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 单层白卡内缩分隔：用轻横线与留白分层，不嵌套带边框子盒 */}
      <div className="mx-3 space-y-2 border-t py-2" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="space-y-0.5">
          {inspectableSteps.map((node) => {
            const callId = resolveStepCallId(node)
            const summary = node.llmSummary
            const label = summary ? formatLLMCallerLabel(summary.caller) : node.title
            const rowMeta = [
              summary ? `↑${formatTokenK(summary.promptTokens)} ↓${formatTokenK(summary.completionTokens)}` : null,
              summary && summary.cacheReadTokens > 0
                ? `缓存 ${Math.round((summary.cacheReadTokens / Math.max(1, summary.promptTokens)) * 100)}%`
                : null,
              node.durationMs ? formatDuration(node.durationMs) : null,
            ].filter(Boolean).join(' · ')

            if (callId) {
              return (
                <ActionButton
                  key={node.spanId}
                  variant="plain"
                  padding="none"
                  onClick={() => onInspectCall(callId, label)}
                  className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center !justify-between gap-2 rounded-[var(--radius-sm)] px-1.5 py-1.5 text-left"
                >
                  <span className="flex min-w-0 items-center gap-1.5 leading-5">
                    <StatusIcon status={node.status} />
                    <span className="truncate text-[length:var(--type-caption)] font-medium leading-5" style={{ color: 'var(--text-primary)' }}>
                      {label}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[length:var(--type-meta)] leading-5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span>{rowMeta}</span>
                    <ChevronRight size={12} aria-hidden="true" />
                  </span>
                </ActionButton>
              )
            }

            return (
              <div
                key={node.spanId}
                className="flex items-center justify-between gap-2 py-1 text-[length:var(--type-caption)] leading-5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <StatusIcon status={node.status} />
                  <span className="truncate">{label}</span>
                </span>
                {rowMeta && <span className="shrink-0 text-[length:var(--type-meta)] tabular-nums" style={{ color: 'var(--text-muted)' }}>{rowMeta}</span>}
              </div>
            )
          })}
        </div>

        {activeLinkedTasks.length > 0 && (
          <div className="space-y-1.5 border-t pt-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="text-[length:var(--type-meta)] font-medium leading-4" style={{ color: 'var(--text-muted)' }}>
              后台任务
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeLinkedTasks.map((linked) => {
                const targetId = task.linkedTaskTargetIds?.[linked.spanId] ?? resolveStepCallId(linked)
                const callerLabel = formatLLMCallerLabel(linked.caller)
                const dur = linked.durationMs ? formatDuration(linked.durationMs) : ''
                const tok = linked.llmSummary?.totalTokens ? `${formatTokenK(linked.llmSummary.totalTokens)}t` : ''
                const meta = [dur, tok].filter(Boolean).join(' · ')
                return (
                  <ActionButton
                    key={linked.spanId}
                    variant="plain"
                    padding="none"
                    disabled={!targetId}
                    onClick={() => {
                      if (targetId) onInspectCall(targetId, callerLabel)
                    }}
                    className="gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--type-meta)] leading-4"
                    style={{
                      background: linked.status === 'error'
                        ? 'color-mix(in srgb, var(--danger) 10%, transparent)'
                        : 'var(--bg-secondary)',
                      color: linked.status === 'error' ? 'var(--danger)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="font-medium" style={{ color: linked.status === 'error' ? 'var(--danger)' : 'var(--text-primary)' }}>
                      {callerLabel}
                    </span>
                    {meta && <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>{meta}</span>}
                  </ActionButton>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function ConversationDebugAside({
  sessionId,
  persistedCalls,
  historyRecords = [],
  liveSpans = [],
  persistedLoading = false,
  onOpenFullDebug,
  onClose,
}: {
  sessionId?: string | null
  persistedCalls: LLMCallSummary[]
  historyRecords?: DiagnosticHistoryRecord[]
  liveSpans?: DebugTraceSpan[]
  persistedLoading?: boolean
  onOpenFullDebug?: (callId?: string) => void
  onClose: () => void
}) {
  const [selectedCall, setSelectedCall] = useState<{ id: string; title: string } | null>(null)
  const [pendingClear, setPendingClear] = useState(false)

  const tasks = useMemo(() => {
    const timeline = buildUnifiedTraceTimeline({
      liveSpans,
      historyRecords,
      llmCalls: persistedCalls,
    })
    // 会话侧栏只聚焦当前会话：保留完整 Turn，若历史 span 缺失导致模型日志被标为孤儿碎片，也保留所有携带 llmSummary 的调用，避免主对话静默消失。
    return timeline.tasks.filter((task) => !task.isOrphanFragment || Boolean(task.root.llmSummary))
  }, [liveSpans, historyRecords, persistedCalls])

  useEffect(() => {
    setSelectedCall(null)
    setPendingClear(false)
  }, [sessionId])

  const runningCount = persistedCalls.filter((call) => call.status === 'pending').length
  const errorCount = persistedCalls.filter((call) => call.status === 'error').length
  const totalTokens = persistedCalls.reduce((sum, call) => sum + call.totalTokens, 0)
  const totalDuration = persistedCalls.reduce((sum, call) => sum + (call.durationMs ?? 0), 0)
  // 仅统计带真实 turnIndex 的聚合回合，避免把历史孤儿调用混算为「轮数」。
  const realTurnCount = useMemo(() => tasks.filter((task) => Boolean(task.turnIndex)).length, [tasks])

  return (
    <aside
      className="flex h-full w-full min-h-0 flex-col select-text"
      style={{ background: 'var(--bg-secondary)' }}
      data-testid="conversation-debug-aside"
    >
      <div
        className="flex shrink-0 items-center gap-1.5 border-b px-3 py-2"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {selectedCall ? (
          <>
            <Tooltip label="返回" side="bottom" align="start">
              <IconButton
                label="返回调用链"
                title=""
                size={28}
                className="text-[var(--text-secondary)]"
                onClick={() => setSelectedCall(null)}
              >
                <ArrowLeft size={14} />
              </IconButton>
            </Tooltip>
            <span className="min-w-0 flex-1 truncate text-[length:var(--type-caption)] font-semibold leading-5" style={{ color: 'var(--text-primary)' }}>
              {selectedCall.title}
            </span>
          </>
        ) : (
          <>
            <Activity size={14} className="shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[length:var(--type-caption)] font-semibold leading-5" style={{ color: 'var(--text-primary)' }}>
              对话调用链
            </span>
            {runningCount > 0 ? (
              <Badge tone="accent">{runningCount} 运行中</Badge>
            ) : persistedCalls.length > 0 ? (
              <span className="shrink-0 text-[length:var(--type-meta)] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {realTurnCount > 0 ? `${realTurnCount} 轮 · ${persistedCalls.length} 次` : `${persistedCalls.length} 次调用`}
              </span>
            ) : null}
          </>
        )}

        {sessionId && !selectedCall && (
          <>
            <Tooltip label="导出日志" side="bottom" align="center">
              <IconButton
                label="导出当前会话日志"
                title=""
                size={28}
                className="text-[var(--text-muted)]"
                onClick={() => { void window.electronAPI?.debug.llmLogsExport({ sessionId, includeSubagents: true }) }}
              >
                <Download size={14} />
              </IconButton>
            </Tooltip>
            {persistedCalls.length > 0 && (
              <Tooltip label="清空日志" side="bottom" align="center">
                <IconButton
                  label="清空当前会话日志"
                  title=""
                  size={28}
                  className="text-[var(--text-muted)] hover:!text-[var(--danger)]"
                  onClick={() => setPendingClear(true)}
                >
                  <Trash2 size={14} />
                </IconButton>
              </Tooltip>
            )}
          </>
        )}

        {onOpenFullDebug && (
          <Tooltip label="全页打开" side="bottom" align="center">
            <IconButton
              label="在全页 Debug 中打开"
              title=""
              size={28}
              className="text-[var(--text-muted)]"
              onClick={() => onOpenFullDebug(selectedCall?.id)}
            >
              <ArrowUpRight size={14} />
            </IconButton>
          </Tooltip>
        )}

        <Tooltip label="关闭" side="bottom" align="end">
          <IconButton
            label="关闭对话 Debug"
            title=""
            size={28}
            className="text-[var(--text-muted)]"
            onClick={onClose}
          >
            <X size={14} />
          </IconButton>
        </Tooltip>
      </div>

      {pendingClear && sessionId && !selectedCall && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2 text-[length:var(--type-meta)]"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)', color: 'var(--text-secondary)' }}
        >
          <span>确认清空当前会话的 Debug 记录？</span>
          <div className="flex items-center gap-1.5">
            <ActionButton variant="plain" size="sm" onClick={() => setPendingClear(false)}>取消</ActionButton>
            <ActionButton
              variant="solid"
              tone="danger"
              size="sm"
              onClick={() => {
                setPendingClear(false)
                void window.electronAPI?.debug.llmLogsClear(sessionId)
              }}
            >
              清空
            </ActionButton>
          </div>
        </div>
      )}

      {selectedCall ? (
        <div key="detail" className="view-transition scrollbar-hover min-h-0 flex-1 overflow-y-auto p-3">
          <SurfaceCard padding="md">
            <LLMCallDetailView
              callId={selectedCall.id}
              stepTitle={selectedCall.title}
              compactHeader
              narrow
              hideTitle
            />
          </SurfaceCard>
        </div>
      ) : (
        <div key="list" className="view-transition scrollbar-hover min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {persistedLoading && tasks.length === 0 ? (
            <div className="flex h-36 items-center justify-center text-[length:var(--type-caption)]" style={{ color: 'var(--text-muted)' }}>
              正在读取当前会话调用链…
            </div>
          ) : tasks.length === 0 ? (
            <EmptyState
              variant="minimal"
              as="div"
              icon={<Activity size={20} />}
              title="暂无调用记录"
              description="发送消息后，这里将按回合展示主回复与后台任务"
            />
          ) : (
            tasks.map((task) => (
              <TurnCard
                key={task.id}
                task={task}
                onInspectCall={(id, title) => setSelectedCall({ id, title })}
              />
            ))
          )}
        </div>
      )}

      {persistedCalls.length > 0 && !selectedCall && (
        <div
          className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-[length:var(--type-meta)] tabular-nums"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <span>共 {persistedCalls.length} 次调用</span>
          {totalTokens > 0 && <span>{formatTokenK(totalTokens)} tokens</span>}
          {totalDuration > 0 && <span>{formatDuration(totalDuration)}</span>}
          {errorCount > 0 && <span style={{ color: 'var(--danger)' }}>{errorCount} 次异常</span>}
        </div>
      )}
    </aside>
  )
}
