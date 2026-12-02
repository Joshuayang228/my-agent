import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { IconButton } from '../foundation/IconButton'
import { formatRuntimeEventTypeLabel, runtimeEventTime, type RuntimeEventReading } from './runtime-events'

function formatRowClock(value: unknown, timezone: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '未记录'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '未记录'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date)
}

/** 背景：运行事件清单只适合扫描，长摘要和关联标识需要独立阅读。
 * 意图：与调用链 / 历史清单统一采用单层白卡整行可点列表与结构化详情，原始结构按需展开。
 * 约束：事件不等于行动完成；只显示提供的关联，新增记录不改变选中身份，不补完整正文或未知时间。
 */
export function EventReading({ events, allEvents, selectedId, onSelect, afterList, identityLabel = '事件标识', renderActions }: {
  events: readonly RuntimeEventReading[]; allEvents: readonly RuntimeEventReading[]; selectedId?: string; onSelect: (id: string | undefined) => void; afterList?: ReactNode; identityLabel?: string; renderActions?: (event: RuntimeEventReading) => ReactNode
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>()), detail = useRef<HTMLElement>(null)
  const selected = allEvents.find(event => event.id === selectedId)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const formatTime = (time?: number) => runtimeEventTime(time, timezone)
  useEffect(() => { if (selected) detail.current?.scrollIntoView({ block: 'nearest' }) }, [selectedId, Boolean(selected)])
  return <div className="debug-master-detail" data-detail-open={Boolean(selected)}>
    <div className="debug-master-main">
      {events.length > 0 && (
        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-lg)] border" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
          {events.map((event) => {
            const isSelected = selectedId === event.id
            const dotColor = event.status === '失败' ? 'var(--danger)' : 'var(--success)'
            const preview = event.body.replace(/\s+/g, ' ').trim()
            return (
              <div key={event.id} data-record-id={event.id}>
                <ActionButton
                  ref={node => { if (node) buttons.current.set(event.id, node); else buttons.current.delete(event.id) }}
                  variant="plain"
                  aria-label={event.title || '类型未记录'}
                  aria-expanded={isSelected}
                  onClick={() => onSelect(event.id)}
                  className="debug-event-title flex !h-auto !min-h-0 w-full items-center !justify-between gap-3 !rounded-none !border-0 px-3.5 py-2.5 text-left"
                  style={isSelected ? { background: 'var(--accent-subtle)' } : undefined}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                    <span className="shrink-0 text-[13px] font-medium" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)' }}>
                      {event.title || '类型未记录'}
                    </span>
                    {preview && (
                      <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {preview}
                      </span>
                    )}
                  </div>
                  <time className="shrink-0 tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {formatRowClock(event.time, timezone)}
                  </time>
                </ActionButton>
              </div>
            )
          })}
        </div>
      )}
      {afterList}
    </div>
    {selected && (
      <article key={selected.id} ref={detail} className="debug-candidate-detail debug-reading-detail" aria-label="运行事件详情">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="m-0">{selected.title || '类型未记录'}</h3>
            <Badge tone={selected.status === '失败' ? 'danger' : 'success'}>
              {selected.status}
            </Badge>
          </div>
          <IconButton
            label="返回事件"
            className="shrink-0"
            onClick={() => { onSelect(undefined); requestAnimationFrame(() => buttons.current.get(selected.id)?.focus()) }}
          >
            <X size={14} />
          </IconButton>
        </div>

        <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed" style={{ overflowWrap: 'anywhere', color: selected.body ? 'var(--text-primary)' : 'var(--text-muted)' }}>
          {selected.body || '已保存摘要为空；未补完整事件正文。'}
        </p>

        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[12.5px]">
          <dt style={{ color: 'var(--text-muted)' }}>{identityLabel}</dt><dd className="min-w-0 break-all"><code>{selected.id}</code></dd>
          <dt style={{ color: 'var(--text-muted)' }}>类型</dt><dd>{formatRuntimeEventTypeLabel(selected.type)}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>时间</dt><dd className="tabular-nums">{formatTime(selected.time)}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>会话</dt><dd><code>{selected.sessionId || '未关联'}</code></dd>
          <dt style={{ color: 'var(--text-muted)' }}>关联调用</dt><dd><code>{selected.spanId || '未关联'}</code></dd>
        </dl>

        {renderActions?.(selected)}
        <details className="debug-events-source mt-3">
          <summary>已保存记录</summary>
          <pre className="mt-2 max-h-72 overflow-auto rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>
            {JSON.stringify(selected.raw ?? selected, null, 2)}
          </pre>
        </details>
      </article>
    )}
  </div>
}
