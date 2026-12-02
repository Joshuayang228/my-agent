/**
 * 全页 Debug 的持久化 LLM 调用浏览器（保留用于兼容和需要纯列表场景）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Download, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { LLMCallQuery, LLMCallSummary } from '../../shared/types'
import { formatLLMCallerLabel, formatLLMCallerTooltip } from '../../shared/llm-callers'
import { ActionButton } from '../foundation/ActionButton'
import { CheckboxField } from '../foundation/CheckboxField'
import { IconButton } from '../foundation/IconButton'
import { SelectField } from '../foundation/SelectField'
import { TextField } from '../foundation/TextField'
import { formatDebugBytes } from './debug-format'
import { formatLLMCallListTime, formatLLMDuration, LLMCallDetailView, LLMStatusDot } from './LLMCallDetailView'

const PAGE_SIZE = 30
type QuickPreset = 'all' | 'main' | 'error' | 'tools'

export function LLMCallsPanel({ focusId, onAsset, revision = 0, showHeading = true }: { focusId?: string; onAsset?: (key: string) => void; revision?: number; showHeading?: boolean } = {}) {
  const [records, setRecords] = useState<LLMCallSummary[]>([])
  const [total, setTotal] = useState(0)
  const [storageBytes, setStorageBytes] = useState(0)
  const [page, setPage] = useState(0)
  const [searchDraft, setSearchDraft] = useState('')
  const [sessionDraft, setSessionDraft] = useState('')
  const [includeSubagents, setIncludeSubagents] = useState(false)
  const [callerDraft, setCallerDraft] = useState('')
  const [modelDraft, setModelDraft] = useState('')
  const [statusDraft, setStatusDraft] = useState<LLMCallQuery['status'] | ''>('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [filters, setFilters] = useState<Pick<LLMCallQuery, 'search' | 'sessionId' | 'includeSubagents' | 'caller' | 'model' | 'status' | 'hasTools'>>({})
  const [selectedId, setSelectedId] = useState('')
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [clearArmed, setClearArmed] = useState(false)
  const selectedIdRef = useRef('')
  const listRequest = useRef(0)
  useEffect(() => () => { listRequest.current++ }, [])

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  const query = useMemo<LLMCallQuery>(() => ({
    ...filters,
    order: 'desc',
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  }), [filters, page])

  const loadRecords = useCallback(async (keepSelection = true) => {
    const request = ++listRequest.current
    const debug = window.electronAPI?.debug
    if (!debug) {
      setError('需要 Electron 环境才能读取 LLM Debug 日志')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await debug.llmLogsQuery(query)
      if (request !== listRequest.current) return
      setHasLoaded(true)
      setRecords(result.records)
      setTotal(result.total)
      setStorageBytes(result.storageBytes)
      const currentSelection = selectedIdRef.current
      const selection = keepSelection && currentSelection && (currentSelection === focusId || result.records.some((record) => record.id === currentSelection))
        ? currentSelection
        : result.records[0]?.id ?? ''
      setSelectedId(selection)
    } catch {
      if (request === listRequest.current) setError('调用清单读取失败；已有结果保留，未读取的数量未知。')
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [focusId, query])

  useEffect(() => { void loadRecords(true) }, [loadRecords, revision])

  useEffect(() => {
    if (!focusId?.trim()) return
    setSelectedId(focusId)
  }, [focusId])

  useEffect(() => {
    const unsubscribe = window.electronAPI?.debug?.onLLMCallEvent((event) => {
      if (event.type === 'ended' || event.type === 'cleared') void loadRecords(true)
    })
    return unsubscribe
  }, [loadRecords])

  const applyFilters = (event: FormEvent) => {
    event.preventDefault()
    setPage(0)
    setFilters((prev) => ({
      ...(searchDraft.trim() ? { search: searchDraft.trim() } : {}),
      ...(sessionDraft.trim() ? { sessionId: sessionDraft.trim() } : {}),
      ...(sessionDraft.trim() && includeSubagents ? { includeSubagents: true } : {}),
      ...(callerDraft.trim() ? { caller: callerDraft.trim() } : {}),
      ...(modelDraft.trim() ? { model: modelDraft.trim() } : {}),
      ...(statusDraft ? { status: statusDraft } : {}),
      ...(prev.hasTools ? { hasTools: true } : {}),
    }))
  }

  const activePreset: QuickPreset = filters.hasTools
    ? 'tools'
    : filters.status === 'error'
      ? 'error'
      : filters.caller === 'main'
        ? 'main'
        : 'all'

  const applyPreset = (preset: QuickPreset) => {
    setPage(0)
    if (preset === 'all') {
      setCallerDraft('')
      setStatusDraft('')
      setFilters((prev) => ({
        ...(prev.search ? { search: prev.search } : {}),
        ...(prev.sessionId ? { sessionId: prev.sessionId } : {}),
        ...(prev.includeSubagents ? { includeSubagents: true } : {}),
        ...(prev.model ? { model: prev.model } : {}),
      }))
      return
    }
    if (preset === 'main') {
      setCallerDraft('main')
      setStatusDraft('')
      setFilters((prev) => ({
        ...(prev.search ? { search: prev.search } : {}),
        ...(prev.sessionId ? { sessionId: prev.sessionId } : {}),
        ...(prev.includeSubagents ? { includeSubagents: true } : {}),
        ...(prev.model ? { model: prev.model } : {}),
        caller: 'main',
      }))
      return
    }
    if (preset === 'error') {
      setCallerDraft('')
      setStatusDraft('error')
      setFilters((prev) => ({
        ...(prev.search ? { search: prev.search } : {}),
        ...(prev.sessionId ? { sessionId: prev.sessionId } : {}),
        ...(prev.includeSubagents ? { includeSubagents: true } : {}),
        ...(prev.model ? { model: prev.model } : {}),
        status: 'error',
      }))
      return
    }
    setCallerDraft('')
    setStatusDraft('')
    setFilters((prev) => ({
      ...(prev.search ? { search: prev.search } : {}),
      ...(prev.sessionId ? { sessionId: prev.sessionId } : {}),
      ...(prev.includeSubagents ? { includeSubagents: true } : {}),
      ...(prev.model ? { model: prev.model } : {}),
      hasTools: true,
    }))
  }

  const filterBySession = (sessionId: string) => {
    setSessionDraft(sessionId)
    setPage(0)
    setFilters((prev) => ({
      ...prev,
      sessionId,
      ...(includeSubagents ? { includeSubagents: true } : {}),
    }))
  }

  const exportFiltered = async () => {
    const debug = window.electronAPI?.debug
    if (!debug) return
    try {
      const result = await debug.llmLogsExport({ ...filters, order: 'desc' })
      if (!result.ok && !result.canceled) setError(result.error || '导出失败')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const clearLogs = async () => {
    if (!clearArmed) {
      setClearArmed(true)
      window.setTimeout(() => setClearArmed(false), 4000)
      return
    }
    const debug = window.electronAPI?.debug
    if (!debug) return
    try {
      const result = await debug.llmLogsClear()
      if (!result.ok) throw new Error('清空 Debug 日志失败')
      setClearArmed(false)
      setPage(0)
      await loadRecords(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="debug-llm-workbench space-y-3" data-testid="llm-calls-panel">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-baseline gap-2">
            {showHeading && <h2 className="text-[length:var(--type-control)] font-semibold" style={{ color: 'var(--text-primary)' }}>LLM 调用</h2>}
            <span className="tabular-nums text-[length:var(--type-caption)]" style={{ color: 'var(--text-muted)' }}>
              {hasLoaded ? `${total} 条 · ${formatDebugBytes(storageBytes)}` : loading ? '正在读取…' : '数量未读取'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="快捷筛选">
            {([
              ['all', '全部'],
              ['main', '主对话'],
              ['error', '仅错误'],
              ['tools', '含工具'],
            ] as const).map(([key, label]) => (
              <ActionButton
                key={key}
                type="button"
                size="sm"
                variant="plain"
                aria-pressed={activePreset === key}
                onClick={() => applyPreset(key)}
                style={activePreset === key
                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                  : { color: 'var(--text-muted)' }}
              >
                {label}
              </ActionButton>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <ActionButton type="button" size="md" onClick={() => void exportFiltered()} title="导出筛选结果为 JSONL" className="gap-1.5">
            <Download size={13} />
            导出
          </ActionButton>
          <ActionButton
            type="button"
            onClick={() => void clearLogs()}
            tone={clearArmed ? 'danger' : 'neutral'}
            size="md"
            className="gap-1.5"
          >
            <Trash2 size={13} />
            {clearArmed ? '再次确认清空' : '清空日志'}
          </ActionButton>
        </div>
      </header>

      <form onSubmit={applyFilters} className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <TextField
              appearance="outlined"
              value={searchDraft}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setSearchDraft(event.target.value)}
              className="h-9 w-full pl-8 pr-3 text-[length:var(--type-control)]"
              aria-label="搜索调用记录"
              placeholder="搜索模型、服务或会话"
            />
          </label>
          <ActionButton
            type="button"
            size="md"
            tone={advancedOpen || Boolean(sessionDraft || callerDraft || modelDraft || statusDraft || includeSubagents) ? 'accent' : 'neutral'}
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="gap-1.5"
            aria-expanded={advancedOpen}
          >
            <SlidersHorizontal size={13} />
            更多筛选
          </ActionButton>
          <ActionButton type="submit" variant="solid" tone="accent" size="md" className="px-3.5 text-[length:var(--type-control)] font-medium">
            筛选
          </ActionButton>
        </div>

        {advancedOpen && (
          <div className="grid gap-2.5 rounded-[var(--radius-lg)] border p-3 sm:grid-cols-2 lg:grid-cols-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            <TextField appearance="outlined" value={sessionDraft} onChange={(event: ChangeEvent<HTMLInputElement>) => setSessionDraft(event.target.value)} className="h-8 px-2.5 text-[length:var(--type-control)]" aria-label="会话 ID" placeholder="会话 ID" />
            <TextField appearance="outlined" value={callerDraft} onChange={(event: ChangeEvent<HTMLInputElement>) => setCallerDraft(event.target.value)} className="h-8 px-2.5 text-[length:var(--type-control)]" aria-label="调用者" placeholder="调用者" />
            <TextField appearance="outlined" value={modelDraft} onChange={(event: ChangeEvent<HTMLInputElement>) => setModelDraft(event.target.value)} className="h-8 px-2.5 text-[length:var(--type-control)]" aria-label="精确模型" placeholder="精确模型" />
            <div className="flex items-center gap-2.5">
              <SelectField value={statusDraft} onChange={(event) => setStatusDraft(event.target.value as LLMCallQuery['status'] | '')} className="flex-1" aria-label="调用状态">
                <option value="">全部状态</option>
                <option value="success">成功</option>
                <option value="error">错误</option>
                <option value="pending">进行中</option>
              </SelectField>
              <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                <CheckboxField checked={includeSubagents} onChange={(event) => setIncludeSubagents(event.target.checked)} />
                含子 Agent
              </label>
            </div>
          </div>
        )}
      </form>

      {error && <p role="alert" className="text-[length:var(--type-control)]" style={{ color: 'var(--danger)' }}>{error}</p>}

      {(hasLoaded || loading || Boolean(selectedId)) && (
        <div className="grid gap-4 lg:h-[calc(100vh-250px)] lg:min-h-[440px] lg:grid-cols-[minmax(300px,0.78fr)_minmax(0,1.22fr)]">
          <div className="scrollbar-hover min-h-0 overflow-y-auto rounded-[var(--radius-lg)] border lg:h-full" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            {loading && records.length === 0 && <p className="px-4 py-8 text-center text-[length:var(--type-body)]" style={{ color: 'var(--text-muted)' }}>读取 LLM 调用中…</p>}
            {hasLoaded && !loading && !error && records.length === 0 && <p className="px-4 py-8 text-center text-[length:var(--type-body)]" style={{ color: 'var(--text-muted)' }}>没有匹配的 LLM 调用。</p>}
            {records.length > 0 && (
              <div className="divide-y divide-[var(--border-subtle)] pb-2">
                {records.map((record) => {
                  const isSelected = selectedId === record.id
                  return (
                    <div key={record.id}>
                      <ActionButton
                        type="button"
                        variant="plain"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedId(record.id)}
                        className="flex !h-auto !min-h-0 w-full flex-col items-stretch justify-start gap-1 !rounded-none !border-0 px-3.5 py-2.5 text-left"
                        style={isSelected ? { background: 'var(--accent-subtle)' } : undefined}
                      >
                        <div className="flex w-full items-center gap-2">
                          <LLMStatusDot status={record.status} />
                          <span className="min-w-0 flex-1 truncate tabular-nums text-[13px] font-medium" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)' }}>{record.model || 'unknown'}</span>
                          <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{formatLLMCallListTime(record.startedAt)}</span>
                        </div>
                        <div className="flex w-full flex-wrap items-center gap-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          <span
                            className="rounded px-1.5 py-0.5 text-[11.5px]"
                            style={isSelected
                              ? { background: 'var(--card-bg)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }
                              : { background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
                            title={formatLLMCallerTooltip(record.caller)}
                          >
                            {formatLLMCallerLabel(record.caller)}
                          </span>
                          <span>{formatLLMDuration(record.durationMs)}</span>
                          <span>·</span>
                          <span className="tabular-nums">{record.totalTokens}t</span>
                          {record.toolCallCount > 0 && (
                            <span className="rounded px-1.5 py-0.5 text-[11.5px]" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }}>{record.toolCallCount} 工具</span>
                          )}
                          {record.cacheReadTokens > 0 && (
                            <span className="tabular-nums text-[11.5px]" title="缓存读取 Token">缓存 {record.cacheReadTokens}t</span>
                          )}
                          {record.error && <span className="ml-auto max-w-44 truncate text-[12px]" style={{ color: 'var(--danger)' }}>{record.error}</span>}
                        </div>
                      </ActionButton>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="scrollbar-hover min-h-0 min-w-0 overflow-y-auto rounded-[var(--radius-lg)] border p-4 lg:h-full" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
            {selectedId ? (
              <LLMCallDetailView
                callId={selectedId}
                onAsset={onAsset}
                onFilterSession={filterBySession}
                revision={revision}
              />
            ) : (
              <p className="px-4 py-8 text-center text-[length:var(--type-body)]" style={{ color: 'var(--text-muted)' }}>从左侧选择一条调用查看完整请求与响应。</p>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[length:var(--type-caption)]" hidden={!hasLoaded} style={{ color: 'var(--text-muted)' }}>
        <span>第 {total === 0 ? 0 : page * PAGE_SIZE + 1}-{Math.min((page + 1) * PAGE_SIZE, total)} / 共 {total} 条</span>
        <div className="flex gap-1">
          <IconButton label="上一页" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}><ChevronLeft size={14} /></IconButton>
          <span className="inline-flex h-8 min-w-16 items-center justify-center tabular-nums">{page + 1}/{totalPages}</span>
          <IconButton label="下一页" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => value + 1)}><ChevronRight size={14} /></IconButton>
        </div>
      </div>
    </div>
  )
}
