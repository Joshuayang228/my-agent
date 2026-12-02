import { useState } from 'react'
import { Activity } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { CheckboxField } from '../foundation/CheckboxField'
import { EmptyState } from '../foundation/EmptyState'
import { SelectField } from '../foundation/SelectField'
import { EventReading } from './EventReading'
import { coalesceStreamEvents, createRuntimeEventProjector, type RuntimeEventSummary } from './runtime-events'

/** 背景：正式事件页是 App 传入的当前摘要缓存，不能伪装为独立历史接口。
 * 意图：共享候选时间线与详情，局部身份在追加 / 裁剪中保持，空与筛选空分别说明。
 * 约束：不修改缓存、不启动 IPC / 模型 / 工具，不推导会话 / Span；状态只解释收到或错误事件。
 */
export function EventsEvidenceContent({ events, onPage }: { events: readonly RuntimeEventSummary[]; onPage: (page: 'traces' | 'runs') => void }) {
  const [project] = useState(createRuntimeEventProjector), [selectedId, setSelectedId] = useState<string | undefined>(), [status, setStatus] = useState('all')
  const [coalesceStream, setCoalesceStream] = useState(true)
  const records = project(events)
  const matches = records.filter(event => status === 'all' || event.status === status)
  const displayed = coalesceStream ? coalesceStreamEvents(matches) : matches
  const missing = Boolean(selectedId && !displayed.some(event => event.id === selectedId) && !records.some(event => event.id === selectedId))
  return <section className="debug-events-workbench space-y-3" data-testid="debug-evidence-events">
    <div className="debug-events-toolbar flex flex-wrap items-center justify-between gap-3">
      <span className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>当前窗口事件 · {records.length} 条缓存{coalesceStream && displayed.length !== matches.length ? ` · 已合并为 ${displayed.length} 条` : ''}</span>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
          <CheckboxField checked={coalesceStream} onChange={event => { setCoalesceStream(event.target.checked); setSelectedId(undefined) }} />
          <span>合并流式片段</span>
        </label>
        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12.5px]" style={{ color: 'var(--text-secondary)' }}><span>状态</span><SelectField aria-label="事件状态筛选" value={status} onChange={event => { setStatus(event.target.value); setSelectedId(undefined) }}><option value="all">全部</option><option value="已收到">已收到</option><option value="失败">失败</option></SelectField></label>
      </div>
    </div>
    {missing && <p className="debug-events-state" role="status">选中事件已离开当前缓存，未选择其他事件代替。</p>}
    {!displayed.length && (
      <div className="rounded-[var(--radius-lg)] border p-6" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
        <EmptyState variant="minimal" icon={<Activity size={18} />} title={records.length ? '当前缓存没有匹配的事件' : '暂无实时事件'} description={records.length ? '可切换状态筛选查看其余缓存事件。' : '当前窗口尚未捕获实时事件。'} />
      </div>
    )}
    <EventReading events={displayed} allEvents={displayed} selectedId={selectedId} onSelect={setSelectedId} identityLabel="窗口内标识（本次浏览）" />
    <details className="debug-events-source"><summary>来源与跳转</summary><p>当前会话实时事件缓存（最多保留 501 条，切换会话清空）。</p><ActionButton variant="plain" onClick={() => onPage('traces')}>浏览当前调用链</ActionButton><ActionButton variant="plain" onClick={() => onPage('runs')}>查看调用记录</ActionButton></details>
  </section>
}
