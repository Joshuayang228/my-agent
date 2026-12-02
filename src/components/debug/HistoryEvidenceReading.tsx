import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import type { DiagnosticHistoryRecord, DiagnosticHistoryResult } from '../../shared/debug-history'
import type { ProactiveEvidenceRecord, ProactiveEvidenceResult } from '../../shared/proactive-evidence'
import { formatLLMCallerLabel } from '../../shared/llm-callers'
import { EventTimelineReading } from './EventTimelineReading'
import { groupHistoryTraces } from './trace-tree'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { ErrorState } from '../foundation/ErrorState'
import { IconButton } from '../foundation/IconButton'
import './history-evidence.css'

const SPAN_LABELS: Record<DiagnosticHistoryRecord['spanType'], string> = { interaction: '对话任务', llm_request: '模型调用', tool: '工具调用', tool_blocked: '等待确认', tool_execution: '工具执行', compress: '上下文压缩', subagent: '子任务' }
const STATUS_LABELS = { running: '进行中', ok: '已完成', error: '失败', interrupted: '运行中断' } as const
const GREETING_LABELS: Record<ProactiveEvidenceRecord['status'], string> = { skipped: '未发出', reserved: '已预留', dispatched: '已发出', presented: '界面已呈现', failed: '失败', unconfirmed: '未确认呈现' }
const REASON_LABELS: Record<ProactiveEvidenceRecord['reason'], string> = { ok: '条件允许', disabled: '主动问候已关闭', muted: '生活提醒已静音', 'quiet-hours': '处于勿扰时段', 'already-today': '今天已预留发送名额', 'no-fresh-moment': '没有近期新动态', 'no-window': '没有可接收的应用窗口', 'send-failed': '未能发到接收窗口', 'receipt-timeout': '未收到界面呈现回执', 'process-restarted': '上次运行结束前未确认', 'role-inactive': '人物已不是运行主角', 'reservation-save-failed': '发送预留未能可靠保存' }
function dateLabel(value: number) { return Number.isSafeInteger(value) && value >= 0 ? new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '时间未记录' }
function formatDur(ms: number | undefined) { return ms === undefined ? '' : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms` }
function formatHistoryTitle(record: DiagnosticHistoryRecord): string {
  if (record.operation === 'life_tick') return '生活推进'
  if (record.operation === 'life_projection') return '生活事件发布'
  if (record.spanType === 'llm_request') return `模型调用 · ${formatLLMCallerLabel(record.caller)}`
  if (record.spanType === 'interaction') return record.caller === 'main' ? '主对话' : `对话任务 · ${formatLLMCallerLabel(record.caller)}`
  return SPAN_LABELS[record.spanType]
}
export type HistoryReadingState = 'ready' | 'unread' | 'loading' | 'error' | 'refresh-error'

function ReadingStatus({ state, onRetry }: { state: HistoryReadingState; onRetry: () => void }) {
  if (state === 'error' || state === 'refresh-error') return <ErrorState title={state === 'error' ? '记录读取失败' : '刷新失败，保留上次记录'} description={state === 'error' ? '尚未读到记录，不显示为零条。' : '下方仍是刷新前的范围。'} action={<ActionButton onClick={onRetry}>重试读取</ActionButton>} />
  if (state === 'unread' || state === 'loading') return <p role="status">{state === 'unread' ? '记录尚未读取' : '正在读取记录…'}</p>
  return null
}

function StepList({
  title,
  hint,
  items,
  expandedId,
  onToggleExpand,
  onCall,
  onEvidence,
}: {
  title: string
  hint?: string
  items: Array<{ record: DiagnosticHistoryRecord; depth: number }>
  expandedId?: string
  onToggleExpand: (id: string) => void
  onCall?: (spanId: string, record?: DiagnosticHistoryRecord) => void
  onEvidence?: (view: 'recent' | 'moments', id: string, roleId: string, originId?: string) => void
}) {
  return (
    <section className="mt-4 space-y-2 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="m-0 text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>
          {title} · {items.length}
        </h4>
        {hint && <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{hint}</span>}
      </div>
      <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-md)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
        {items.map(({ record, depth }) => {
          const isExpanded = expandedId === record.id
          const dotColor = record.status === 'error' ? 'var(--danger)' : record.status === 'running' || record.status === 'interrupted' ? 'var(--warning)' : 'var(--success)'
          const dur = formatDur(record.durationMs)
          return (
            <div key={record.id} data-record-id={record.id}>
              <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ paddingLeft: `${12 + Math.min(Math.max(depth - 1, 0), 3) * 14}px` }}>
                <ActionButton
                  variant="plain"
                  size="sm"
                  padding="none"
                  aria-expanded={isExpanded}
                  onClick={() => onToggleExpand(record.id)}
                  className="!min-h-0 min-w-0 flex-1 !justify-start gap-2 border-0 text-left hover:!bg-transparent"
                >
                  {isExpanded ? <ChevronDown size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} /> : <ChevronRight size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                  <span className="truncate text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    {formatHistoryTitle(record)}
                  </span>
                  {dur && (
                    <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: record.status === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
                      {dur}
                    </span>
                  )}
                </ActionButton>
                {record.spanType === 'llm_request' && onCall && (
                  <ActionButton variant="plain" size="sm" onClick={() => onCall(record.spanId, record)}>
                    查看报文 →
                  </ActionButton>
                )}
              </div>
              {isExpanded && (
                <div className="border-t px-3 py-2.5 text-[12px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                    <dt style={{ color: 'var(--text-muted)' }}>调用标识</dt><dd className="min-w-0 break-all"><code>{record.spanId}</code></dd>
                    <dt style={{ color: 'var(--text-muted)' }}>类型</dt><dd>{SPAN_LABELS[record.spanType]}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>调用者</dt><dd>{formatLLMCallerLabel(record.caller)}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>耗时</dt><dd className="tabular-nums">{record.durationMs === undefined ? '未记录' :`${record.durationMs} ms`}</dd>
                  </dl>
                  {(onEvidence && record.roleId && (record.sourceEventId || record.momentId)) && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {record.sourceEventId && (
                        <ActionButton variant="plain" size="sm" onClick={() => onEvidence('recent', record.sourceEventId!, record.roleId!, record.id)}>查看来源生活事件 →</ActionButton>
                      )}
                      {record.momentId && (
                        <ActionButton variant="plain" size="sm" onClick={() => onEvidence('moments', record.momentId!, record.roleId!, record.id)}>查看关联动态 →</ActionButton>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 背景：运行行动 / 关键事件历史不能用生活事件或当前快照冒充；平铺子行会导致因果倒置与硬跳转。
 * 意图：左侧按根任务聚合，右侧直接展示该任务的内部步骤时间序与异步关联后台任务。
 * 约束：分页缺失父级时诚实保留孤立项；正文从未保存，不在 UI 重建；只消费明确保存的结构与来源 ID。
 */
export function HistoryEvidenceReading({ result, state, selectedId, onSelect, onRetry, onCall, onSpan, onEvidence }: {
  result?: DiagnosticHistoryResult; state: HistoryReadingState; selectedId?: string; onSelect: (id?: string) => void; onRetry: () => void; onCall?: (spanId: string, record?: DiagnosticHistoryRecord) => void; onSpan?: (record: DiagnosticHistoryRecord, spanId: string) => void; onEvidence?: (view: 'recent' | 'moments', id: string, roleId: string, originId?: string) => void
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const detailRef = useRef<HTMLElement>(null)
  const [expandedStepId, setExpandedStepId] = useState<string | undefined>()
  const readable = state === 'ready' || state === 'refresh-error'
  const rawRecords = readable ? (result?.records ?? []) : []
  const groups = groupHistoryTraces(rawRecords)
  const PHASE_LABELS: Record<DiagnosticHistoryRecord['phase'], string> = { started: '开始', updated: '更新', ended: '结束' }

  const selectedGroup = selectedId
    ? groups.find(group =>
        group.root.id === selectedId
        || group.steps.some(step => step.record.id === selectedId)
        || group.linkedTasks.some(task => task.id === selectedId))
    : undefined
  const selectedExists = Boolean(selectedGroup)

  useEffect(() => {
    if (selectedGroup) {
      detailRef.current?.scrollIntoView({ block: 'nearest' })
      if (selectedId && selectedId !== selectedGroup.root.id) setExpandedStepId(selectedId)
    }
  }, [selectedId, selectedGroup?.root.id])

  const summarizeGroup = (group: typeof groups[number]): string => {
    const parts: string[] = []
    if (group.root.kind === 'event') parts.push(PHASE_LABELS[group.root.phase])
    parts.push(STATUS_LABELS[group.root.status])
    const dur = formatDur(group.root.durationMs)
    if (dur) parts.push(dur)
    const llmCount = group.steps.filter(s => s.record.spanType === 'llm_request').length
    if (llmCount > 0) parts.push(`${llmCount} 次模型调用`)
    else if (group.steps.length > 0) parts.push(`${group.steps.length} 步`)
    if (group.linkedTasks.length > 0) parts.push(`${group.linkedTasks.length} 项后台`)
    return parts.join(' · ')
  }

  return <section className="debug-history-reading space-y-3" data-testid="debug-history-reading">
    <ReadingStatus state={state} onRetry={onRetry} />
    {readable && result?.state === 'unavailable' && <p role="status">{result.boundary}</p>}
    {readable && result?.state === 'ready' && <>
      {(result.coverage.dropped > 0 || result.coverage.writeFailures > 0 || result.coverage.invalidStored > 0) && <p role="status">部分记录未保存或无法读取；当前范围不完整。</p>}
      {selectedId && !selectedExists && <p role="status">指定记录不在当前已读范围，未选择其他记录代替。</p>}
      {!groups.length && <EmptyState title="暂无记录" description="当前范围没有已保存记录。" />}
      {groups.length > 0 && (
        <div className="debug-master-detail" data-detail-open={Boolean(selectedGroup)}>
          <div className="debug-master-main">
            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-lg)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
              {groups.map((group) => {
                const { root } = group
                const isSelected = selectedGroup?.root.id === root.id
                const dotColor = root.status === 'error' ? 'var(--danger)' : root.status === 'running' ? 'var(--warning)' : root.status === 'interrupted' ? 'var(--warning)' : 'var(--success)'
                const title = formatHistoryTitle(root)
                return (
                  <div key={root.id} data-record-id={root.id}>
                    <ActionButton
                      ref={node => { if (node) buttons.current.set(root.id, node); else buttons.current.delete(root.id) }}
                      variant="plain"
                      aria-label={title}
                      aria-expanded={isSelected}
                      onClick={() => { setExpandedStepId(undefined); onSelect(root.id) }}
                      className="flex !h-auto !min-h-0 w-full items-center !justify-between gap-3 !rounded-none !border-0 px-3.5 py-2.5 text-left"
                      style={isSelected ? { background: 'var(--accent-subtle)' } : undefined}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                        <span className="truncate text-[13px] font-medium" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)' }}>
                          {title}
                        </span>
                        <span className="truncate text-[12px]" style={{ color: root.status === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
                          {summarizeGroup(group)}
                        </span>
                      </div>
                      <time className="shrink-0 tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {dateLabel(root.occurredAt)}
                      </time>
                    </ActionButton>
                  </div>
                )
              })}
            </div>
          </div>

          {selectedGroup && (
            <article ref={detailRef} className="debug-candidate-detail debug-reading-detail" aria-label="领域证据详情">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h3 className="m-0">{formatHistoryTitle(selectedGroup.root)}</h3>
                  <Badge tone={selectedGroup.root.status === 'error' ? 'danger' : selectedGroup.root.status === 'ok' ? 'success' : 'neutral'}>
                    {STATUS_LABELS[selectedGroup.root.status]}
                  </Badge>
                </div>
                <IconButton
                  label="返回列表"
                  className="shrink-0"
                  onClick={() => { onSelect(undefined); requestAnimationFrame(() => buttons.current.get(selectedGroup.root.id)?.focus()) }}
                >
                  <X size={14} />
                </IconButton>
              </div>

              {selectedGroup.root.status === 'interrupted' && (
                <p className="mt-2 text-[12.5px]" style={{ color: 'var(--warning)' }}>
                  上次运行未确认结束，不据此判断用户取消或执行成功。
                </p>
              )}

              <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[12.5px]">
                <dt style={{ color: 'var(--text-muted)' }}>调用标识</dt><dd className="min-w-0 break-all"><code>{selectedGroup.root.spanId}</code></dd>
                <dt style={{ color: 'var(--text-muted)' }}>类型</dt><dd>{SPAN_LABELS[selectedGroup.root.spanType]}</dd>
                <dt style={{ color: 'var(--text-muted)' }}>调用者</dt><dd>{formatLLMCallerLabel(selectedGroup.root.caller)}</dd>
                <dt style={{ color: 'var(--text-muted)' }}>发生时间</dt><dd className="tabular-nums">{dateLabel(selectedGroup.root.occurredAt)}</dd>
                <dt style={{ color: 'var(--text-muted)' }}>耗时</dt><dd className="tabular-nums">{selectedGroup.root.durationMs === undefined ? '未记录' :`${selectedGroup.root.durationMs} ms`}</dd>
              </dl>

              <div className="mt-3 flex flex-wrap gap-2">
                {selectedGroup.root.spanType === 'llm_request' && onCall && (
                  <ActionButton variant="plain" size="sm" onClick={() => onCall(selectedGroup.root.spanId, selectedGroup.root)}>查看这次模型调用 →</ActionButton>
                )}
                {onSpan && selectedGroup.root.kind === 'event' && (
                  <ActionButton variant="plain" size="sm" onClick={() => onSpan(selectedGroup.root, selectedGroup.root.spanId)}>查看保存的调用 →</ActionButton>
                )}
                {selectedGroup.isOrphanChild && onSpan && selectedGroup.root.parentId && (
                  <ActionButton variant="plain" size="sm" onClick={() => onSpan(selectedGroup.root, selectedGroup.root.parentId!)}>定位所属父任务 →</ActionButton>
                )}
                {onEvidence && selectedGroup.root.roleId && selectedGroup.root.sourceEventId && (
                  <ActionButton variant="plain" size="sm" onClick={() => onEvidence('recent', selectedGroup.root.sourceEventId!, selectedGroup.root.roleId!, selectedGroup.root.id)}>查看来源生活事件 →</ActionButton>
                )}
                {onEvidence && selectedGroup.root.roleId && selectedGroup.root.momentId && (
                  <ActionButton variant="plain" size="sm" onClick={() => onEvidence('moments', selectedGroup.root.momentId!, selectedGroup.root.roleId!, selectedGroup.root.id)}>查看关联动态 →</ActionButton>
                )}
              </div>

              {selectedGroup.steps.length > 0 && (
                <StepList
                  title="执行步骤"
                  hint="按时间正序"
                  items={selectedGroup.steps}
                  expandedId={expandedStepId}
                  onToggleExpand={(id) => setExpandedStepId(prev => prev === id ? undefined : id)}
                  onCall={onCall}
                  onEvidence={onEvidence}
                />
              )}

              {selectedGroup.linkedTasks.length > 0 && (
                <StepList
                  title="关联后台任务"
                  hint="异步触发，不计入主耗时"
                  items={selectedGroup.linkedTasks.map(record => ({ record, depth: 1 }))}
                  expandedId={expandedStepId}
                  onToggleExpand={(id) => setExpandedStepId(prev => prev === id ? undefined : id)}
                  onCall={onCall}
                  onEvidence={onEvidence}
                />
              )}

              <details className="mt-3 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <summary className="cursor-pointer text-[12px]" style={{ color: 'var(--text-secondary)' }}>关联与保存字段</summary>
                <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>这里只保留元数据；没有保存模型正文、工具参数或错误正文。</p>
                <pre className="mt-2 max-h-64 overflow-auto rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>{JSON.stringify(selectedGroup.root, null, 2)}</pre>
              </details>
            </article>
          )}
        </div>
      )}
      <details
        className="rounded-[var(--radius-lg)] border px-4 py-2.5"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
      >
        <summary className="cursor-pointer font-medium" style={{ color: 'var(--text-primary)' }}>记录范围</summary>
        <p className="mt-2 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>{result.boundary}</p>
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[12.5px]">
          <dt style={{ color: 'var(--text-muted)' }}>开始记录</dt><dd className="tabular-nums">{result.coverage.recordingSince === null ? '未知' : dateLabel(result.coverage.recordingSince)}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>已裁剪</dt><dd className="tabular-nums">{result.coverage.pruned}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>待保存</dt><dd className="tabular-nums">{result.coverage.pending}{result.coverage.diskPending ? ' · 磁盘保存待重试' : ''}</dd>
        </dl>
        <pre className="mt-2.5 max-h-64 overflow-auto rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>{JSON.stringify(result.coverage, null, 2)}</pre>
      </details>
    </>}
  </section>
}

/** 背景：发出 / 呈现 / 已读并不是同一事实，未提醒原因也需要可追查。
 * 意图：只展示单条当前状态和明确原因，技术计数 / ID 折叠，避免再堆仪表盘。
 * 约束：本组件无发送或重试提醒动作；重试只读查询，呈现不解释为用户已读。
 */
export function ProactiveDeliveryReading({ result, state, onRetry, targetId, onEvidence }: { result?: ProactiveEvidenceResult; state: HistoryReadingState; onRetry: () => void; targetId?: string; onEvidence?: (view: 'recent' | 'moments', id: string, roleId: string, originId?: string) => void }) {
  const [selectedId, setSelectedId] = useState<string | undefined>(targetId)
  const readable = state === 'ready' || state === 'refresh-error'
  const items = readable ? (result?.records ?? []).map(row => ({ ...row, savedRecord: row, title: row.status === 'skipped' ? REASON_LABELS[row.reason] : '生活动态提醒', time: dateLabel(row.occurredAt), status: GREETING_LABELS[row.status], savedStatus: row.status })) : []
  return <section className="debug-history-reading" data-testid="debug-proactive-delivery-reading">
    <ReadingStatus state={state} onRetry={onRetry} />
    {readable && result?.state === 'unavailable' && <p role="status">{result.boundary}</p>}
    {readable && result?.state === 'ready' && <>
      {!items.length && <EmptyState title="此范围没有问候记录" description="这里只查询已保存证据，不触发提醒。" />}
      {selectedId && !items.some(row => row.id === selectedId) && <p role="status">原选中记录已不在当前范围，未选择其他提醒代替。</p>}
      <EventTimelineReading items={items} selectedId={selectedId} onSelect={setSelectedId} renderDetail={item => <>
        <p>{REASON_LABELS[item.reason]}。{item.savedStatus === 'presented' ? '已呈现。' : item.savedStatus === 'unconfirmed' ? '缺少呈现回执。' : ''}</p>
        <dl className="debug-history-facts"><div><dt>人物</dt><dd>{item.roleId}</dd></div><div><dt>日期</dt><dd>{item.localDay}</dd></div></dl>
        {onEvidence && item.momentId && <ActionButton variant="plain" onClick={() => onEvidence('moments', item.momentId!, item.roleId, item.id)}>查看来源动态</ActionButton>}
        <details><summary>投递依据与来源</summary><p>{result.boundary}</p><pre>{JSON.stringify(item.savedRecord, null, 2)}</pre></details>
      </>} />
    </>}
  </section>
}
