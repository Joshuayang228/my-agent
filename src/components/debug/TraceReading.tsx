import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import type { DebugTraceSpan } from '../../shared/debug-traces'
import { formatLLMCallerLabel, formatLLMCallerTooltip } from '../../shared/llm-callers'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { IconButton } from '../foundation/IconButton'
import { groupLiveTraces } from './trace-tree'

const KNOWN_TYPES = ['interaction', 'llm_request', 'tool', 'tool_blocked', 'tool_execution', 'compress', 'subagent']

const TYPE_LABELS: Record<string, string> = {
  interaction: '对话任务',
  llm_request: 'LLM 调用',
  tool: '工具调用',
  tool_blocked: '等待确认',
  tool_execution: '工具执行',
  compress: '上下文压缩',
  subagent: '子任务',
}

const STATUS_LABELS: Record<string, string> = {
  ok: '成功',
  error: '失败',
  running: '进行中',
  cancelled: '已取消',
}

const STATIC_SPAN_NAMES: Record<string, string> = {
  chat: '主对话',
  compress: '上下文压缩',
  'bg:profile-extract': '后台 · 提取用户画像',
  'bg:smart-title': '后台 · 生成会话标题',
  'bg:persona-reflection': '后台 · 人格反思',
  'bg:chat-resonance': '后台 · 对话共鸣',
  'bg:memory-extract': '后台 · 记忆提炼',
}

export function formatTraceSpanName(name: string | undefined): string {
  const raw = (name ?? '').trim()
  if (!raw) return '名称未记录'
  if (Object.hasOwn(STATIC_SPAN_NAMES, raw)) return STATIC_SPAN_NAMES[raw]
  const turnMatch = /^llm_request_t(\d+)$/.exec(raw)
  if (turnMatch) return `模型请求 · 第 ${turnMatch[1]} 轮`
  const callerMatch = /^llm_request_(.+)$/.exec(raw)
  if (callerMatch) return `模型请求 · ${formatLLMCallerLabel(callerMatch[1])}`
  if (raw === 'tool_batch_exec') return '工具批处理'
  if (raw.startsWith('blocked_')) return `等待确认 · ${raw.slice(8)}`
  if (raw.startsWith('tool_')) return `工具 · ${raw.slice(5)}`
  if (raw.startsWith('bg:')) {
    const rest = raw.slice(3)
    return `后台 · ${formatLLMCallerLabel(rest)}`
  }
  return raw
}

const duration = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '耗时未记录'
  return value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${value} ms`
}

function formatSpanRowTime(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatSpanDetailTime(value: unknown, timezone: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '未记录'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '未记录'
  const base = new Intl.DateTimeFormat('zh-CN', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date)
  return `${base}.${String(date.getMilliseconds()).padStart(3, '0')}`
}

function LiveStepSection({
  title,
  hint,
  items,
  expandedId,
  onToggleExpand,
  onRecord,
  renderActions,
  timezone,
}: {
  title: string
  hint?: string
  items: Array<{ span: DebugTraceSpan; depth: number }>
  expandedId?: string
  onToggleExpand: (id: string) => void
  onRecord: (id: string) => void
  renderActions?: (span: DebugTraceSpan) => ReactNode
  timezone: string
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
        {items.map(({ span, depth }) => {
          const isExpanded = expandedId === span.id
          const dotColor = span.status === 'error' ? 'var(--danger)' : span.status === 'running' ? 'var(--warning)' : 'var(--success)'
          const displayType = Object.hasOwn(TYPE_LABELS, span.type) ? TYPE_LABELS[span.type] : (span.type || '类型未记录')
          return (
            <div key={span.id} data-record-id={span.id} data-trace-span-id={span.id}>
              <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ paddingLeft: `${12 + Math.min(Math.max(depth - 1, 0), 3) * 14}px` }}>
                <ActionButton
                  variant="plain"
                  size="sm"
                  padding="none"
                  aria-expanded={isExpanded}
                  onClick={() => onToggleExpand(span.id)}
                  className="!min-h-0 min-w-0 flex-1 !justify-start gap-2 border-0 text-left hover:!bg-transparent"
                >
                  {isExpanded ? <ChevronDown size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} /> : <ChevronRight size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                  <span className="truncate text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    {formatTraceSpanName(span.name)}
                  </span>
                  <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: span.status === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
                    {duration(span.duration)}
                  </span>
                </ActionButton>
                {span.type === 'llm_request' && (
                  <ActionButton variant="plain" size="sm" onClick={() => onRecord(span.id)}>
                    查看请求记录 →
                  </ActionButton>
                )}
              </div>
              {isExpanded && (
                <div className="border-t px-3 py-2.5 text-[12px]" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                    <dt style={{ color: 'var(--text-muted)' }}>调用标识</dt><dd className="min-w-0 break-all"><code>{span.id}</code></dd>
                    <dt style={{ color: 'var(--text-muted)' }}>类型</dt><dd>{displayType}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>调用者</dt><dd>{span.caller ? formatLLMCallerLabel(span.caller) : '未记录'}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>时间</dt><dd className="tabular-nums">{formatSpanDetailTime(span.startTime, timezone)}</dd>
                  </dl>
                  {span.error && <p className="debug-trace-error mt-2">{span.error}</p>}
                  {renderActions && <div className="mt-2 flex flex-wrap gap-2">{renderActions(span)}</div>}
                  <details className="debug-trace-source mt-2">
                    <summary>属性与原始结构</summary>
                    <pre>{JSON.stringify(span, null, 2)}</pre>
                  </details>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 背景：真实调用树曾把子步骤与后台任务平铺在列表，导致阅读焦点分裂。
 * 意图：与历史记录统一为「左任务 / 右链路」——左侧列出根任务，右侧按时间正序展示内部步骤与关联后台任务。
 * 约束：树只用 parentId，links 仅作异步关联不计入主耗时；未知 / 孤立 / 循环来源完整保留。
 */
export function TraceReading({ spans, selectedId, onSelect, onRecord, renderActions }: {
  spans: readonly DebugTraceSpan[]; selectedId?: string; onSelect: (id: string | undefined) => void; onRecord: (id: string) => void; renderActions?: (span: DebugTraceSpan) => ReactNode
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const detail = useRef<HTMLElement>(null)
  const [expandedStepId, setExpandedStepId] = useState<string | undefined>()
  const tree = groupLiveTraces(spans)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone

  const selectedGroup = selectedId
    ? tree.groups.find(group =>
        group.root.id === selectedId
        || group.steps.some(step => step.span.id === selectedId)
        || group.linkedTasks.some(task => task.id === selectedId))
    : undefined

  useEffect(() => {
    if (selectedGroup) {
      detail.current?.scrollIntoView({ block: 'nearest' })
      if (selectedId && selectedId !== selectedGroup.root.id) setExpandedStepId(selectedId)
    }
  }, [selectedId, selectedGroup?.root.id])

  const summarizeGroup = (group: typeof tree.groups[number]): string => {
    const parts = [duration(group.root.duration)]
    const llmCount = group.steps.filter(s => s.span.type === 'llm_request').length
    if (llmCount > 0) parts.push(`${llmCount} 次模型调用`)
    else if (group.steps.length > 0) parts.push(`${group.steps.length} 步`)
    if (group.linkedTasks.length > 0) parts.push(`${group.linkedTasks.length} 项后台`)
    return parts.join(' · ')
  }

  return <>
    {tree.orphans > 0 && <p className="debug-trace-state" role="status">父级未在当前返回范围找到的 Span 按独立根保留，不按时间补父级。</p>}
    {tree.cyclic && <p className="debug-trace-state" role="status">存在循环父级引用，已断开重复遍历并保留全部标识；不解释完整父子链。</p>}
    {tree.duplicates > 0 && <p className="debug-trace-state" role="status">存在重复 Span 标识；清单每个标识显示一次，完整快照保留原始条目。</p>}
    {spans.some(span => !KNOWN_TYPES.includes(span.type)) && <p className="debug-trace-state" role="status">存在未识别 Span 类型，原始类型保留。</p>}
    {spans.some(span => span.attributes.truncated === true) && <p className="debug-trace-state" role="status">属性读取有界，不能认定完整链路。</p>}
    <div className="debug-master-detail" data-detail-open={Boolean(selectedGroup)}>
      {tree.groups.length > 0 && (
        <div className="debug-master-main">
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-lg)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            {tree.groups.map((group) => {
              const { root } = group
              const rowTime = formatSpanRowTime(root.startTime)
              const displayName = formatTraceSpanName(root.name)
              const isSelected = selectedGroup?.root.id === root.id
              const dotColor = root.status === 'error' ? 'var(--danger)' : root.status === 'running' ? 'var(--warning)' : 'var(--success)'
              return (
                <div key={root.id} data-record-id={root.id} data-trace-span-id={root.id}>
                  <ActionButton
                    ref={node => { if (node) buttons.current.set(root.id, node); else buttons.current.delete(root.id) }}
                    variant="plain"
                    className="flex !h-auto !min-h-0 w-full items-center !justify-between gap-3 !rounded-none !border-0 px-3.5 py-2.5 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)' } : undefined}
                    aria-expanded={isSelected}
                    title={root.name && displayName !== root.name ? root.name : undefined}
                    onClick={() => { setExpandedStepId(undefined); onSelect(root.id) }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                      <span className="truncate text-[13px] font-medium" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)' }}>
                        {displayName}
                      </span>
                      <span className="truncate text-[12px]" style={{ color: root.status === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
                        {summarizeGroup(group)}
                      </span>
                    </div>
                    {rowTime && (
                      <time className="shrink-0 tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {rowTime}
                      </time>
                    )}
                  </ActionButton>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {selectedGroup && (
        <article key={selectedGroup.root.id} ref={detail} className="debug-trace-detail" aria-label="Span 详情">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="m-0">{formatTraceSpanName(selectedGroup.root.name)}</h3>
                <Badge tone={selectedGroup.root.status === 'error' ? 'danger' : selectedGroup.root.status === 'ok' ? 'success' : 'neutral'}>
                  {Object.hasOwn(STATUS_LABELS, selectedGroup.root.status) ? STATUS_LABELS[selectedGroup.root.status] : (selectedGroup.root.status || '未记录')}
                </Badge>
              </div>
              {selectedGroup.root.name && formatTraceSpanName(selectedGroup.root.name) !== selectedGroup.root.name && (
                <div className="mt-0.5 font-mono text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{selectedGroup.root.name}</div>
              )}
            </div>
            <IconButton label="返回调用链" className="shrink-0" onClick={() => { onSelect(undefined); requestAnimationFrame(() => buttons.current.get(selectedGroup.root.id)?.focus()) }}><X size={14} /></IconButton>
          </div>
          <dl className="mt-3">
            <dt>调用标识</dt><dd><code>{selectedGroup.root.id}</code></dd>
            <dt>类型</dt><dd>{Object.hasOwn(TYPE_LABELS, selectedGroup.root.type) ? TYPE_LABELS[selectedGroup.root.type] : (selectedGroup.root.type || '未记录')}</dd>
            <dt>调用者</dt><dd title={selectedGroup.root.caller ? formatLLMCallerTooltip(selectedGroup.root.caller) : undefined}>{selectedGroup.root.caller ? formatLLMCallerLabel(selectedGroup.root.caller) : '未记录'}</dd>
            <dt>开始时间</dt><dd>{formatSpanDetailTime(selectedGroup.root.startTime, timezone)}</dd>
            <dt>结束时间</dt><dd>{formatSpanDetailTime(selectedGroup.root.endTime, timezone)}</dd>
            <dt>耗时</dt><dd>{duration(selectedGroup.root.duration)}</dd>
          </dl>
          {selectedGroup.root.error && <p className="debug-trace-error">{selectedGroup.root.error}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {selectedGroup.root.type === 'llm_request' && <ActionButton variant="plain" size="sm" onClick={() => onRecord(selectedGroup.root.id)}>查看请求记录</ActionButton>}
            {renderActions?.(selectedGroup.root)}
          </div>

          {selectedGroup.steps.length > 0 && (
            <LiveStepSection
              title="执行步骤"
              hint="按时间正序"
              items={selectedGroup.steps}
              expandedId={expandedStepId}
              onToggleExpand={(id) => setExpandedStepId(prev => prev === id ? undefined : id)}
              onRecord={onRecord}
              renderActions={renderActions}
              timezone={timezone}
            />
          )}

          {selectedGroup.linkedTasks.length > 0 && (
            <LiveStepSection
              title="关联后台任务"
              hint="异步触发，不计入主耗时"
              items={selectedGroup.linkedTasks.map(span => ({ span, depth: 1 }))}
              expandedId={expandedStepId}
              onToggleExpand={(id) => setExpandedStepId(prev => prev === id ? undefined : id)}
              onRecord={onRecord}
              renderActions={renderActions}
              timezone={timezone}
            />
          )}

          <details className="debug-trace-source mt-3"><summary>属性与原始结构</summary><pre>{JSON.stringify(selectedGroup.root, null, 2)}</pre></details>
        </article>
      )}
    </div>
  </>
}
