import { useEffect, useState, type ChangeEvent } from 'react'
import { ListTree, Search } from 'lucide-react'
import type { DebugTracesSnapshot } from '../../shared/debug-traces'
import { ActionButton } from '../foundation/ActionButton'
import { CheckboxField } from '../foundation/CheckboxField'
import { EmptyState } from '../foundation/EmptyState'
import { SelectField } from '../foundation/SelectField'
import { TextField } from '../foundation/TextField'
import { TraceReading } from './TraceReading'

/** 背景：真实链路原先首屏堆统计且无法独立核对单 Span。
 * 意图：提供关键字、Span 类型与仅错误筛选，有界快照驱动树与详情，失败保留旧证据。
 * 约束：此处只读，不补历史、不推算后台耗时；资产和请求只按保存标识定位。
 */
export function TracesEvidenceContent({ snapshot, loading, error, focusId, onRetry, onRecord, onAsset }: {
  snapshot: DebugTracesSnapshot | null; loading: boolean; error: string; focusId?: string; onRetry: () => void; onRecord: (id: string) => void; onAsset: (key: string) => void
}) {
  const [selectedId, setSelectedId] = useState<string | undefined>(focusId || undefined)
  useEffect(() => {
    if (focusId) setSelectedId(focusId)
  }, [focusId])
  const [query, setQuery] = useState('')
  const [spanType, setSpanType] = useState('all')
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [hideIdleLife, setHideIdleLife] = useState(true)

  const spans = snapshot?.spans ?? []
  const parentIds = new Set(spans.map(span => span.parentId).filter((id): id is string => Boolean(id)))
  const isIdleLifeSpan = (span: typeof spans[number]) => span.name === '生活推进' && span.status === 'ok' && !parentIds.has(span.id)
  const idleLifeCount = spans.filter(isIdleLifeSpan).length

  const needle = query.trim().toLocaleLowerCase()
  const filtered = spans.filter((span) => {
    if (hideIdleLife && isIdleLifeSpan(span)) return false
    if (spanType !== 'all' && span.type !== spanType) return false
    if (onlyErrors && span.status !== 'error') return false
    if (needle) {
      const hay = `${span.name} ${span.id} ${span.caller ?? ''} ${span.error ?? ''} ${span.type}`.toLocaleLowerCase()
      if (!hay.includes(needle)) return false
    }
    return true
  })

  const missing = Boolean(selectedId && snapshot && !snapshot.spans.some(span => span.id === selectedId))
  const errorCount = spans.filter(span => span.status === 'error').length

  return <section className="debug-traces-workbench space-y-3" data-testid="debug-evidence-traces">
    {error && <div className="debug-trace-state" role="alert"><p>{snapshot ? '刷新失败，保留原调用树与选中 Span；下方不是最新链路。' : error}</p><ActionButton onClick={onRetry}>重试</ActionButton></div>}
    {loading && <p className="debug-trace-state" role="status">正在读取调用链…</p>}
    {!snapshot && !loading && !error && <p className="debug-trace-state" role="status">调用链尚未读取；需要桌面应用的诊断接口。</p>}
    {snapshot && <>
      <div className="debug-candidate-toolbar">
        <label className="relative min-w-[200px] max-w-[360px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
          <TextField
            appearance="outlined"
            className="h-8 w-full pl-8 pr-3"
            aria-label="搜索调用链 Span"
            placeholder="搜索调用名称、来源或错误"
            value={query}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
          />
        </label>
        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
          <span className="shrink-0 whitespace-nowrap">类型</span>
          <SelectField aria-label="Span 类型筛选" value={spanType} onChange={event => setSpanType(event.target.value)}>
            <option value="all">全部类型</option>
            <option value="interaction">对话任务</option>
            <option value="llm_request">LLM 调用</option>
            <option value="tool">工具调用</option>
            <option value="tool_blocked">等待确认</option>
            <option value="compress">上下文压缩</option>
            <option value="subagent">子任务</option>
          </SelectField>
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            <CheckboxField checked={onlyErrors} onChange={event => setOnlyErrors(event.target.checked)} />
            <span className="whitespace-nowrap">仅看错误{errorCount > 0 ? ` (${errorCount})` : ''}</span>
          </label>
          <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            <CheckboxField checked={hideIdleLife} onChange={event => setHideIdleLife(event.target.checked)} />
            <span className="whitespace-nowrap">隐藏空转生活推进{idleLifeCount > 0 ? ` (${idleLifeCount})` : ''}</span>
          </label>
        </div>
      </div>
      {missing && <p className="debug-trace-state" role="status">引用 Span 未返回，未选择其他 Span 代替。目标可能已离开当前内存窗口：<code>{selectedId}</code></p>}
      {!spans.length ? (
        <div className="rounded-[var(--radius-lg)] border p-6" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
          <EmptyState variant="minimal" icon={<ListTree size={18} />} title="暂无调用链快照" description="当前窗口没有捕获到 Span 记录。" />
        </div>
      ) : !filtered.length ? (
        <div className="rounded-[var(--radius-lg)] border p-6" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
          <EmptyState
            variant="minimal"
            icon={<ListTree size={18} />}
            title="没有匹配的 Span"
            description={hideIdleLife && idleLifeCount === spans.length
              ? `已隐藏 ${idleLifeCount} 条空转生活推进心跳；取消右上角勾选可查看。`
              : `当前筛选条件下没有匹配记录（共 ${spans.length} 条）。`}
          />
        </div>
      ) : null}
      <TraceReading spans={filtered} selectedId={selectedId} onSelect={setSelectedId} onRecord={onRecord} renderActions={span => {
        const raw = span.attributes.assetKeys, keys = Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : typeof raw === 'string' ? [raw] : []
        return [...new Set(keys)].map(key => <ActionButton key={key} variant="plain" onClick={() => onAsset(key)}>查看资产 {key}</ActionButton>)
      }} />
      <details
        className="debug-trace-source rounded-[var(--radius-lg)] border px-4 py-2.5"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
      >
        <summary className="cursor-pointer font-medium" style={{ color: 'var(--text-primary)' }}>
          统计与使用量 · 今日 {snapshot.dailyTokenUsage !== undefined ? snapshot.dailyTokenUsage.toLocaleString() : '未记录'} Token
        </summary>
        <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[12.5px]">
          <dt style={{ color: 'var(--text-muted)' }}>今日 Token</dt><dd className="tabular-nums">{snapshot.dailyTokenUsage !== undefined ? snapshot.dailyTokenUsage.toLocaleString() : '未记录'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>前台输入 / 输出</dt><dd className="tabular-nums">{snapshot.tokenLanes ?`${snapshot.tokenLanes.foreground.inputTokens} / ${snapshot.tokenLanes.foreground.outputTokens}` : '未记录'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>后台输入 / 输出</dt><dd className="tabular-nums">{snapshot.tokenLanes ?`${snapshot.tokenLanes.background.inputTokens} / ${snapshot.tokenLanes.background.outputTokens}` : '未记录'}</dd>
        </dl>
        <pre className="mt-2.5 max-h-64 overflow-auto rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>{JSON.stringify(snapshot.callerStats, null, 2)}</pre>
      </details>
      <details
        className="debug-trace-source rounded-[var(--radius-lg)] border px-4 py-2.5"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
      >
        <summary className="cursor-pointer font-medium" style={{ color: 'var(--text-primary)' }}>来源与诊断边界</summary>
        <p className="mt-2">来源：tracer 最近最多 100 条内存 Span 快照。父级可能已离开当前窗口，不表示完整历史或完整请求链；统计范围与当前 Span 窗口不同，不按可见行求和替代。</p>
        <p>Span 阶段不是模型隐藏思维；等待确认与工具执行的时长只按实际 Span 展示，后台 links 不计入父子耗时。请求详情可能尚未持久化或已删除。</p>
        <pre className="mt-2.5 max-h-64 overflow-auto rounded-lg border p-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}>{JSON.stringify(snapshot, null, 2)}</pre>
      </details>
    </>}
  </section>
}
