import { useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowUpRight } from 'lucide-react'
import type { LLMCallSummary } from '../../shared/types'
import type { DebugOverviewWindow, DebugTodayLLMStats } from '../../shared/debug-traces'
import type { DebugWorkbenchPage } from '../../shared/debug-navigation'
import { formatLLMCallerLabel, formatLLMCallerTooltip, getLLMCallerInfo } from '../../shared/llm-callers'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'

export type DebugOverviewTab = 'prompt' | 'request-runtime' | 'world' | 'system'

export const OVERVIEW_WINDOW_OPTIONS: ReadonlyArray<{ id: DebugOverviewWindow; label: string }> = [
  { id: '24h', label: '近 24 小时' },
  { id: '7d', label: '近 7 天' },
  { id: 'all', label: '全部' },
]

export function resolveOverviewWindowSince(window: DebugOverviewWindow, now = Date.now()): number | undefined {
  if (window === '24h') return now - 24 * 60 * 60 * 1000
  if (window === '7d') return now - 7 * 24 * 60 * 60 * 1000
  return undefined
}

export function formatOverviewCallTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  if (timestamp >= startOfToday.getTime()) {
    return date.toLocaleTimeString('zh-CN', { hour12: false })
  }
  const startOfYesterday = new Date(startOfToday)
  startOfYesterday.setDate(startOfYesterday.getDate() - 1)
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (timestamp >= startOfYesterday.getTime()) {
    return `昨天 ${hhmm}`
  }
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${mm}-${dd} ${hhmm}`
}

export type OverviewCallFilter = 'all' | 'main' | 'error'

export type OverviewLaneId = 'foreground' | 'background' | 'eval'

export interface OverviewLaneSummary {
  id: OverviewLaneId
  label: string
  calls: number
  tokens: number
  errors: number
  tokenRatio: number
}

/**
 * 将 `byCaller` 统计按「前台对话 / 后台运行 / 质量评测」三路汇总，
 * 方便在运行概览首屏一眼分辨 Token 与调用次数主要消耗在聊天、伙伴后台还是评测。
 */
export function summarizeOverviewLanes(
  byCaller: ReadonlyArray<{ caller: string; count: number; totalTokens: number; errorCount: number }>,
): OverviewLaneSummary[] {
  const buckets: Record<OverviewLaneId, { label: string; calls: number; tokens: number; errors: number }> = {
    foreground: { label: '前台对话', calls: 0, tokens: 0, errors: 0 },
    background: { label: '后台运行', calls: 0, tokens: 0, errors: 0 },
    eval: { label: '质量评测', calls: 0, tokens: 0, errors: 0 },
  }
  for (const item of byCaller) {
    const lower = item.caller.trim().toLowerCase()
    const info = getLLMCallerInfo(item.caller)
    const lane: OverviewLaneId = lower.startsWith('eval')
      ? 'eval'
      : info?.category === 'foreground'
        ? 'foreground'
        : 'background'
    buckets[lane].calls += item.count
    buckets[lane].tokens += item.totalTokens
    buckets[lane].errors += item.errorCount
  }
  const totalTokens = buckets.foreground.tokens + buckets.background.tokens + buckets.eval.tokens
  const order: OverviewLaneId[] = ['foreground', 'background', 'eval']
  return order
    .map((id) => ({
      id,
      ...buckets[id],
      tokenRatio: totalTokens > 0 ? buckets[id].tokens / totalTokens : 0,
    }))
    .filter((lane) => lane.calls > 0 || lane.tokens > 0)
}

interface DebugOverviewProps {
  onOpen: (tab: DebugOverviewTab) => void
  onNavigate?: (page: DebugWorkbenchPage) => void
  onOpenCall?: (id: string) => void
  snapshot: DebugOverviewSnapshot | null
  loading: boolean
  error: string
  timeWindow?: DebugOverviewWindow
  onTimeWindowChange?: (window: DebugOverviewWindow) => void
  callFilter?: OverviewCallFilter
  onCallFilterChange?: (filter: OverviewCallFilter) => void
  latestCallFailed?: boolean
}

export interface DebugOverviewSnapshot {
  model?: string
  credentialStatus?: string
  roleName?: string
  traceCount?: number
  traceErrorCount?: number
  eventCount: number
  unavailable: DebugOverviewEvidence[]
  dailyTokenUsage?: number
  todayStats?: DebugTodayLLMStats
  windowStats?: DebugTodayLLMStats
  toolCount?: number
  recentCalls?: LLMCallSummary[]
  recentErrorCount?: number
}

export type DebugOverviewEvidence = 'system' | 'traces' | 'world'

export interface DebugOverviewSourceData {
  system?: { settings: { model: string; hasApiKey: boolean }; toolCount?: number }
  traces?: { spans?: Array<{ status: string }>; dailyTokenUsage?: number; todayStats?: DebugTodayLLMStats }
  windowStats?: DebugTodayLLMStats
  world?: { role: { name: string } }
  eventCount: number
  unavailable: DebugOverviewEvidence[]
  recentCalls?: LLMCallSummary[]
}

export function buildDebugOverviewSnapshot(data: DebugOverviewSourceData): DebugOverviewSnapshot {
  const recentCalls = data.recentCalls
  const recentErrorCount = recentCalls ? recentCalls.filter((call) => call.status === 'error').length : undefined
  return {
    model: data.system?.settings.model,
    credentialStatus: data.system
      ? data.system.settings.hasApiKey ? '凭据已配置' : '未配置凭据'
      : undefined,
    roleName: data.world?.role.name,
    traceCount: data.traces?.spans?.length,
    traceErrorCount: data.traces?.spans?.filter((span) => span.status === 'error').length,
    eventCount: data.eventCount,
    unavailable: data.unavailable,
    ...(data.traces?.dailyTokenUsage !== undefined ? { dailyTokenUsage: data.traces.dailyTokenUsage } : {}),
    ...(data.traces?.todayStats !== undefined ? { todayStats: data.traces.todayStats } : {}),
    ...(data.windowStats !== undefined ? { windowStats: data.windowStats } : {}),
    ...(data.system?.toolCount !== undefined ? { toolCount: data.system.toolCount } : {}),
    ...(recentCalls !== undefined ? { recentCalls } : {}),
    ...(recentErrorCount !== undefined ? { recentErrorCount } : {}),
  }
}

/**
 * Debug 的只读入口页。
 *
 * 背景：原先概览把「今日调用」「最近调用链」「最近 LLM 调用」「今日调用分布」四种口径混排，跨过凌晨极易互相矛盾。
 * 设计意图：统一围绕选定时间窗口（默认近 24 小时，可切近 7 天 / 全部）展示当前运行态、LLM 调用明细与来源分布。
 * 关键约束：所有跳转必须指向已有 Debug 分区，统计严格来源于主进程真实快照，不补造缺省数据。
 */
export function DebugOverview({
  onOpen,
  onNavigate,
  onOpenCall,
  snapshot,
  loading,
  error,
  timeWindow = '24h',
  onTimeWindowChange,
  callFilter,
  onCallFilterChange,
  latestCallFailed: latestCallFailedProp,
}: DebugOverviewProps) {
  const [internalCallFilter, setInternalCallFilter] = useState<OverviewCallFilter>('all')
  const activeCallFilter = callFilter ?? internalCallFilter
  const updateCallFilter = (next: OverviewCallFilter) => {
    if (onCallFilterChange) onCallFilterChange(next)
    else setInternalCallFilter(next)
  }
  const recentCalls = snapshot?.recentCalls ?? []
  const stats = snapshot?.windowStats ?? snapshot?.todayStats
  const windowLabel = OVERVIEW_WINDOW_OPTIONS.find((item) => item.id === timeWindow)?.label ?? '近 24 小时'
  // 历史偶发失败已过去时不再对整张概览卡标红，仅在最新一条调用本身失败时亮起红色警示，随后有新调用成功即自动解除。
  const latestCallFailed = latestCallFailedProp ?? (recentCalls[0]?.status === 'error')
  const jump = (tab: DebugOverviewTab, targetPage: DebugWorkbenchPage) => {
    if (onNavigate) onNavigate(targetPage)
    else onOpen(tab)
  }

  // 当调用方传入受控 callFilter 时，明细列表已由主进程按条件查询，直接使用前 8 条；否则在本地做兜底过滤。
  const filteredCalls = (callFilter !== undefined
    ? recentCalls
    : recentCalls.filter((call) => {
        if (activeCallFilter === 'main') return call.caller === 'main'
        if (activeCallFilter === 'error') return call.status === 'error'
        return true
      })
  ).slice(0, 8)

  const summaryCallValue = loading && !stats
    ? '读取中…'
    : stats
      ? `${stats.totalCalls} 次`
      : snapshot?.recentCalls
        ? `${snapshot.recentCalls.length} 次`
        : String(snapshot?.eventCount ?? 0)
  const summaryCallDetail: ReactNode = stats ? (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span>{`${windowLabel} · ${stats.totalTokens.toLocaleString()} tokens`}</span>
      {stats.errorCount > 0 && (
        <>
          <span>·</span>
          <ActionButton
            variant="plain"
            size="sm"
            onClick={() => updateCallFilter('error')}
            className="!min-h-0 !border-0 !px-1.5 !py-0.5 !text-[12px]"
            style={{ color: latestCallFailed ? 'var(--danger)' : 'var(--text-secondary)' }}
            title="筛选查看异常调用"
          >
            {`${stats.errorCount} 次异常`}
          </ActionButton>
        </>
      )}
    </span>
  ) : snapshot?.dailyTokenUsage !== undefined ? (
    `${windowLabel} · ${snapshot.dailyTokenUsage.toLocaleString()} tokens`
  ) : (
    '当前窗口事件'
  )

  return (
    <div className="debug-overview space-y-4" data-testid="debug-overview">
      {error && (
        <div className="rounded-[var(--radius-lg)] border px-3.5 py-2.5 text-[12.5px]" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }} role="alert">
          {error}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-3" aria-label="运行状态摘要">
        <OverviewStat
          label="当前模型"
          value={loading && !snapshot?.model ? '读取中…' : snapshot?.model || '不可用'}
          detail={snapshot?.credentialStatus || (snapshot?.unavailable.includes('system') ? '系统状态不可用' : '等待状态')}
        />
        <OverviewStat
          label="当前伙伴"
          value={loading && !snapshot?.roleName ? '读取中…' : snapshot?.roleName || '不可用'}
          detail={snapshot?.unavailable.includes('world') ? '伙伴快照不可用' : '世界快照'}
        />
        <OverviewStat
          label="LLM 调用"
          value={summaryCallValue}
          detail={summaryCallDetail}
        />
      </section>

      <section className="rounded-[var(--radius-lg)] border p-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>LLM 调用明细</h2>
            {latestCallFailed && (
              <Badge tone="danger">
                <AlertTriangle size={12} />
                最新调用异常
              </Badge>
            )}
            <div className="flex items-center gap-1" role="group" aria-label="快速筛选调用明细">
              {([
                ['all', '全部'],
                ['main', '主对话'],
                ['error', '异常'],
              ] as const).map(([key, label]) => (
                <ActionButton
                  key={key}
                  size="sm"
                  variant="plain"
                  aria-pressed={activeCallFilter === key}
                  onClick={() => updateCallFilter(key)}
                  style={activeCallFilter === key
                    ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                    : { color: 'var(--text-muted)' }}
                >
                  {label}
                </ActionButton>
              ))}
            </div>
          </div>
          <ActionButton variant="plain" size="sm" onClick={() => jump('request-runtime', 'runs')}>
            查看全部 <ArrowUpRight size={13} />
          </ActionButton>
        </div>
        {filteredCalls.length === 0 ? (
          activeCallFilter !== 'all' ? (
            <p className="py-3 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              {loading ? '读取调用明细中…' : '当前筛选下暂无调用明细。'}
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>{loading ? '读取调用明细中…' : `${windowLabel}暂无模型调用记录。`}</span>
              {!loading && timeWindow !== 'all' && onTimeWindowChange && (
                <ActionButton
                  size="sm"
                  variant="plain"
                  onClick={() => onTimeWindowChange(timeWindow === '24h' ? '7d' : 'all')}
                >
                  {timeWindow === '24h' ? '查看近 7 天' : '查看全部'}
                </ActionButton>
              )}
            </div>
          )
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
            {filteredCalls.map((call) => (
              <ActionButton
                key={call.id}
                variant="plain"
                onClick={() => onOpenCall ? onOpenCall(call.id) : jump('request-runtime', 'runs')}
                className="flex !h-auto !min-h-0 w-full items-center !justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-2 text-left"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: call.status === 'error' ? 'var(--danger)' : call.status === 'success' ? 'var(--success)' : 'var(--warning)' }}
                    />
                    <span className="truncate tabular-nums text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{call.model || 'unknown'}</span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[11.5px]"
                      style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
                      title={formatLLMCallerTooltip(call.caller)}
                    >
                      {formatLLMCallerLabel(call.caller)}
                    </span>
                    {call.toolCallCount > 0 && (
                      <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{call.toolCallCount} 工具</span>
                    )}
                  </div>
                  {call.error && (
                    <p className="mt-1 truncate text-[12px]" style={{ color: 'var(--danger)' }}>{call.error}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2.5 tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  <span>{call.durationMs >= 1000 ? `${(call.durationMs / 1000).toFixed(1)}s` : `${call.durationMs}ms`}</span>
                  <span>·</span>
                  <span>{call.totalTokens}t</span>
                  <span>·</span>
                  <span>{formatOverviewCallTime(call.startedAt)}</span>
                </div>
              </ActionButton>
            ))}
          </div>
        )}
      </section>

      {stats && (
        <section className="rounded-[var(--radius-lg)] border p-4" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>调用来源分布</h2>
            <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {windowLabel} · {stats.totalCalls} 次 · {stats.totalTokens.toLocaleString()} tokens
            </span>
          </div>
          {stats.byCaller.length === 0 ? (
            <p className="py-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{windowLabel}暂无模型调用记录</p>
          ) : (
            <>
              {(() => {
                const lanes = summarizeOverviewLanes(stats.byCaller)
                if (lanes.length === 0) return null
                const laneColors: Record<OverviewLaneId, string> = {
                  foreground: 'var(--accent)',
                  background: 'var(--companion-accent-warm)',
                  eval: 'var(--text-muted)',
                }
                return (
                  <div className="mb-3 space-y-2 rounded-[var(--radius-md)] px-2.5 py-2" style={{ background: 'var(--bg-secondary)' }} data-testid="debug-overview-lanes">
                    {stats.totalTokens > 0 && (
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-tertiary)' }}>
                        {lanes.map((lane) => (
                          <div
                            key={lane.id}
                            style={{
                              width: `${Math.max(lane.tokenRatio * 100, lane.tokens > 0 ? 2 : 0)}%`,
                              background: laneColors[lane.id],
                            }}
                            title={`${lane.label}：${Math.round(lane.tokenRatio * 100)}%（${lane.tokens.toLocaleString()} tokens）`}
                          />
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] tabular-nums">
                      {lanes.map((lane) => (
                        <span key={lane.id} className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: laneColors[lane.id] }} />
                          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{lane.label}</span>
                          <span>{Math.round(lane.tokenRatio * 100)}%</span>
                          <span style={{ color: 'var(--text-muted)' }}>({lane.calls} 次 · {lane.tokens.toLocaleString()}t)</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })()}
              <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
              {stats.byCaller.map((item) => (
                <ActionButton
                  key={item.caller}
                  variant="plain"
                  onClick={() => jump('request-runtime', 'runs')}
                  className="flex !h-auto !min-h-0 w-full items-center !justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-2 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2" title={formatLLMCallerTooltip(item.caller)}>
                    <span className="rounded px-1.5 py-0.5 text-[12px] font-medium" style={{ background: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}>
                      {formatLLMCallerLabel(item.caller)}
                    </span>
                    {formatLLMCallerLabel(item.caller) !== item.caller && (
                      <span className="truncate tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {item.caller}
                      </span>
                    )}
                    {item.errorCount > 0 && (
                      <Badge tone={latestCallFailed && recentCalls[0]?.caller === item.caller ? 'danger' : 'neutral'}>
                        {item.errorCount} 异常
                      </Badge>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    <span>{item.count} 次</span>
                    <span>·</span>
                    <span>{item.avgDurationMs >= 1000 ? `${(item.avgDurationMs / 1000).toFixed(1)}s` : `${item.avgDurationMs}ms`} 均耗</span>
                    <span>·</span>
                    <span style={{ color: 'var(--text-secondary)' }}>{item.totalTokens.toLocaleString()}t</span>
                  </div>
                </ActionButton>
              ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}

function OverviewStat({ label, value, detail, tone }: { label: string; value: string; detail: ReactNode; tone?: 'danger' }) {
  return (
    <div className="rounded-[var(--radius-lg)] border px-4 py-3.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
      <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{label}</div>
      <div className="mt-1 truncate text-[16px] font-semibold" style={{ color: tone === 'danger' ? 'var(--danger)' : 'var(--text-primary)' }} title={value}>{value}</div>
      <div className="mt-1 text-[12px]" style={{ color: tone === 'danger' ? 'var(--danger)' : 'var(--text-muted)' }}>{detail}</div>
    </div>
  )
}
