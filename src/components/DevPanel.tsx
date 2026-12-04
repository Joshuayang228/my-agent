import { useEffect, useState } from 'react'
import {
  Activity, ArrowLeft, BookOpen, CalendarDays, Compass, FlaskConical,
  Layers, ListTree, RotateCcw, Server, ShieldCheck, SlidersHorizontal, Users, Wrench,
} from 'lucide-react'
import type {
  AgentAssetUsageEvidence,
  DebugEvidenceScope,
  DebugOverviewWindow,
  DebugTodayLLMStats,
  DebugTracesSnapshot,
  LLMCallSummary,
  ModelContextAsset,
} from '../shared/types'
import type { DiagnosticHistoryRecord } from '../shared/debug-history'
import { DEBUG_EVIDENCE_VIEWS, type DebugEvidenceView } from '../shared/debug-evidence'
import {
  DEBUG_PERSPECTIVES,
  DEBUG_WORKBENCH_GROUPS,
  DEBUG_WORKBENCH_SECTIONS,
  resolveWorkbenchLocation,
  type DebugPage,
  type DebugSectionId,
  type DebugWorkbenchPage,
} from '../shared/debug-navigation'
import { LAYOUT_CLASSES } from '../shared/content-layout'
import { RegisteredAssetWorkbench } from './debug/RegisteredAssetWorkbench'
import { resolveDebugPageForAssetKey } from './debug/registered-asset-review'
import { CompanionEvidencePanel } from './debug/CompanionEvidencePanel'
import { CompanionLifeWorkbench } from './debug/CompanionLifeWorkbench'
import { CompanionSocialWorkbench } from './debug/CompanionSocialWorkbench'
import { CompanionSpaceWorkbench } from './debug/CompanionSpaceWorkbench'
import { CompanionMemoryWorkbench } from './debug/CompanionMemoryWorkbench'
import { DebugSystemContent, type DebugSystemSnapshot } from './debug/DebugSystemContent'
import {
  DebugCapabilitiesContent,
  capabilityRecords,
  type CapabilityRecord,
  type DebugToolDefinition,
} from './debug/DebugCapabilitiesContent'
import { ContextInspectorPanel } from './debug/ContextInspectorPanel'
import { PersonaEvalPanel } from './debug/PersonaEvalPanel'
import { SkillEvalPanel } from './debug/SkillEvalPanel'
import { UnifiedEvalWorkbench } from './debug/UnifiedEvalWorkbench'
import { UnifiedTraceWorkbench } from './debug/UnifiedTraceWorkbench'
import { SavedEvidencePanel } from './debug/SavedEvidencePanel'
import {
  DebugOverview,
  OVERVIEW_WINDOW_OPTIONS,
  buildDebugOverviewSnapshot,
  resolveOverviewWindowSince,
  type OverviewCallFilter,
} from './debug/DebugOverview'
import { ActionButton } from './foundation/ActionButton'
import { EmptyState } from './foundation/EmptyState'
import { SelectField } from './foundation/SelectField'
import { TabStrip } from './foundation/TabStrip'
import { PageHeader } from './layout/PageHeader'
import './debug/debug-workspace.css'
import './debug/debug-experience.css'

export const DEBUG_TABS = DEBUG_PERSPECTIVES
export { DEBUG_WORKBENCH_SECTIONS }

const SECTION_ICONS: Record<DebugSectionId, typeof Activity> = {
  overview: Activity,
  runtime: ListTree,
  context: Layers,
  assets: BookOpen,
  tools: Wrench,
  rules: SlidersHorizontal,
  'world-events': CalendarDays,
  'world-social': Users,
  'world-space': Compass,
  'world-memory': ShieldCheck,
  system: Server,
  quality: FlaskConical,
}

type SystemInfo = DebugSystemSnapshot
type DebugToolInfo = DebugToolDefinition

interface DevPanelProps {
  onClose: () => void
  eventLog: Array<{ time: number; type: string; detail: string }>
  initialPage?: DebugWorkbenchPage
  initialCallId?: string
}

/**
 * 全局 Debug 诊断工作台（Settings 2.0 统一视觉壳层）。
 *
 * 背景：26 个平铺侧栏入口与候选期双顶栏、空白首页导致日常排障需要跨多页拼凑线索。
 * 设计意图：收敛为 4 组 13 项导航 + 页内 TabStrip；默认展示运行概览，伙伴视图在页头统一选角。
 * 关键约束：保持全部 26 个底层视图可达与严格只读边界；不将 Playground 夹具或作用域样式混入正式壳层。
 */
export function DevPanel({ onClose, eventLog, initialPage = 'overview', initialCallId }: DevPanelProps) {
  const [page, setPage] = useState<DebugWorkbenchPage>(initialPage)
  const [savedOrigin, setSavedOrigin] = useState<{ page: DebugWorkbenchPage; roleId: string; savedView: boolean; recordId: string }>()
  const [historyTarget, setHistoryTarget] = useState<string>()
  const [savedView, setSavedView] = useState(false)
  const [revision, setRevision] = useState(0)
  const [scope, setScope] = useState<DebugEvidenceScope | null>(null)
  const [roleId, setRoleId] = useState('')
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null)
  const [tools, setTools] = useState<DebugToolInfo[] | null>(null)
  const [capabilityAssets, setCapabilityAssets] = useState<ModelContextAsset[] | null>(null)
  const [recentCalls, setRecentCalls] = useState<LLMCallSummary[] | undefined>(undefined)
  const [systemError, setSystemError] = useState('')
  const [toolsError, setToolsError] = useState('')
  const [systemLoading, setSystemLoading] = useState(false)
  const [toolsLoading, setToolsLoading] = useState(false)
  const [traces, setTraces] = useState<DebugTracesSnapshot | null>(null)
  const [overviewWindow, setOverviewWindow] = useState<DebugOverviewWindow>('24h')
  const [overviewCallFilter, setOverviewCallFilter] = useState<OverviewCallFilter>('all')
  const [overviewLatestFailed, setOverviewLatestFailed] = useState(false)
  const [overviewCallsLoading, setOverviewCallsLoading] = useState(false)
  const [overviewStats, setOverviewStats] = useState<DebugTodayLLMStats | undefined>(undefined)
  const [overviewError, setOverviewError] = useState('')
  const [overviewLoading, setOverviewLoading] = useState(false)
  const [scopeError, setScopeError] = useState('')
  const [assetKey, setAssetKey] = useState('')
  const [callId, setCallId] = useState(initialCallId ?? '')
  const [spanId, setSpanId] = useState('')
  const [evidenceTarget, setEvidenceTarget] = useState<{ view: DebugEvidenceView; id: string } | null>(null)

  const { section, tab: activeTab } = resolveWorkbenchLocation(page, savedView)

  useEffect(() => {
    let current = true
    if (!window.electronAPI?.debug?.companionEvidenceScope) {
      setScopeError('此页面需要桌面应用的诊断接口')
      return
    }
    window.electronAPI.debug.companionEvidenceScope()
      .then((next) => {
        if (!current) return
        setScope(next)
        setScopeError('')
        setRoleId((previous) => (next.roles.some((role) => role.id === previous) ? previous : next.activeRoleId ?? next.roles[0]?.id ?? ''))
      })
      .catch(() => {
        if (current) setScopeError('人物诊断范围读取失败；保留上次可用范围')
      })
    return () => { current = false }
  }, [revision])

  useEffect(() => {
    let current = true
    const debug = window.electronAPI?.debug
    if (!debug) return

    if (page === 'overview' || page === 'system' || page === 'tools') {
      setSystemLoading(true)
      debug.systemInfo()
        .then((data) => { if (current) { setSystemInfo(data); setSystemError('') } })
        .catch(() => { if (current) setSystemError('系统快照读取失败；已有来源保留，未读取部分不补零。') })
        .finally(() => { if (current) setSystemLoading(false) })
    }
    if (page === 'tools') {
      setToolsLoading(true)
      debug.tools()
        .then((data) => { if (current) { setTools(data); setToolsError('') } })
        .catch(() => { if (current) setToolsError('工具注册表读取失败；已读清单保留，不能推断没有工具。') })
        .finally(() => { if (current) setToolsLoading(false) })
      debug.modelContextAssets?.()
        .then((data) => { if (current) setCapabilityAssets(data) })
        .catch(() => { /* 可选补充 Skill 正文与子 Agent，失败不阻塞工具页 */ })
    }
    if (page === 'overview') {
      setOverviewLoading(true)
      const since = resolveOverviewWindowSince(overviewWindow)
      const statsRequest = debug.llmStats
        ? debug.llmStats({ since })
        : debug.traces().then((t) => {
            if (current) setTraces(t)
            return t.todayStats
          })
      statsRequest
        .then((stats) => {
          if (!current) return
          setOverviewStats(stats)
          setOverviewError('')
        })
        .catch(() => {
          if (current) setOverviewError('调用概览读取失败；其他系统来源仍可阅读。')
        })
        .finally(() => {
          if (current) setOverviewLoading(false)
        })
    }

    return () => { current = false }
  }, [page, savedView, revision, overviewWindow])

  useEffect(() => {
    let current = true
    const debug = window.electronAPI?.debug
    if (!debug || page !== 'overview') return
    setOverviewCallsLoading(true)
    const since = resolveOverviewWindowSince(overviewWindow)
    debug.llmLogsQuery({
      since,
      ...(overviewCallFilter === 'main' ? { caller: 'main' } : {}),
      ...(overviewCallFilter === 'error' ? { status: 'error' } : {}),
      limit: 8,
      order: 'desc',
    })
      .then((result) => {
        if (!current) return
        setRecentCalls(result.records)
        if (overviewCallFilter === 'all') {
          setOverviewLatestFailed(result.records[0]?.status === 'error')
        }
      })
      .catch(() => { /* 明细读取失败保留上次状态，概览错误由统计请求或系统状态承接 */ })
      .finally(() => {
        if (current) setOverviewCallsLoading(false)
      })
    return () => { current = false }
  }, [page, savedView, revision, overviewWindow, overviewCallFilter])

  const navigate = (next: DebugWorkbenchPage, options?: { savedHistory?: boolean }) => {
    setPage(next)
    setSavedOrigin(undefined)
    setHistoryTarget(undefined)
    setSavedView(Boolean(options?.savedHistory))
    setAssetKey('')
    setCallId('')
    setSpanId('')
    setEvidenceTarget(null)
  }

  const openUsage = (item: AgentAssetUsageEvidence) => {
    const llm = ['llm-input', 'provider-route', 'provider-policy', 'tool-available', 'skill-activation'].includes(item.usageKind)
    navigate(llm ? 'runs' : 'traces')
    if (llm) setCallId(item.spanId)
    else setSpanId(item.spanId)
  }

  const openEvidence = (view: 'recent' | 'moments', id: string, owner: string, originId?: string) => {
    const origin = originId && page !== 'overview' ? { page, roleId, savedView, recordId: originId } : undefined
    navigate(view)
    setRoleId(owner)
    setEvidenceTarget({ view, id })
    setSavedOrigin(origin)
  }

  const openSavedCall = (id: string, record?: DiagnosticHistoryRecord) => {
    const origin = record && page !== 'overview' ? { page, roleId, savedView, recordId: record.id } : undefined
    navigate('runs')
    setCallId(id)
    setSavedOrigin(origin)
  }

  const restoreSavedOrigin = () => {
    if (!savedOrigin) return
    const origin = savedOrigin
    navigate(origin.page, { savedHistory: origin.savedView })
    setRoleId(origin.roleId)
    setHistoryTarget(origin.recordId)
  }

  const openAsset = (key: string) => {
    const targetPage = resolveDebugPageForAssetKey(key)
    navigate(targetPage)
    setAssetKey(key)
  }

  const queryCapabilityUsage = async (record: CapabilityRecord) => {
    const debug = window.electronAPI?.debug
    if (!debug?.assetUsageQuery) throw new Error('assetUsageQuery unavailable')
    if (record.kind === '注册定义' || record.kind === 'Skill' || record.kind === '子 Agent') {
      const res = await debug.assetUsageQuery({ assetKey: record.id, limit: 30 })
      return { records: res.records, total: res.total }
    }
    const prefix = `mcp://${record.source}/`
    const res = await debug.assetUsageQuery({ usageKind: 'tool-available', limit: 100 })
    const matched = res.records.filter((item) => item.assetKey.startsWith(prefix))
    return { records: matched, total: matched.length }
  }

  const domain = page !== 'overview' && page !== 'context' && page !== 'rules' && page !== 'eval-cases' && DEBUG_EVIDENCE_VIEWS.includes(page as DebugEvidenceView)
  const isTraceWorkbench = page === 'traces' || page === 'runs'
  const isLifeWorkbench = section.id === 'world-events'
  const isSocialWorkbench = section.id === 'world-social'
  const isSpaceWorkbench = section.id === 'world-space'
  const isMemoryWorkbench = section.id === 'world-memory'
  const isWorldWorkbench = isLifeWorkbench || isSocialWorkbench || isSpaceWorkbench || isMemoryWorkbench
  const isQualityWorkbench = section.id === 'quality'
  const isDirectoryWorkbench = page === 'assets' || page === 'rules' || page === 'tools' || page === 'eval-cases' || isWorldWorkbench || isQualityWorkbench
  const panelOwnsScroll = isDirectoryWorkbench || isTraceWorkbench

  const renderNavItem = (item: (typeof DEBUG_WORKBENCH_SECTIONS)[number]) => {
    const Icon = SECTION_ICONS[item.id]
    const active = section.id === item.id
    return (
      <ActionButton
        key={item.id}
        size="md"
        variant="plain"
        aria-current={active ? 'page' : undefined}
        data-testid={`debug-nav-${item.id}`}
        onClick={() => navigate(item.defaultPage)}
        className={`w-full !justify-start gap-2.5 rounded-lg border-0 px-2.5 py-1.5 text-left text-[13px] transition hover:bg-[var(--hover-overlay)] ${active ? 'font-medium' : 'font-normal'}`}
        style={active ? { color: 'var(--accent-fg)', background: 'var(--accent-subtle)' } : { color: 'var(--text-secondary)' }}
      >
        <span className="shrink-0" aria-hidden="true" style={{ color: active ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
          <Icon size={15} />
        </span>
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
      </ActionButton>
    )
  }

  const headerTopMeta = (
    <div className="flex shrink-0 flex-nowrap items-center gap-2.5">
      {section.roleScoped && scope && scope.roles.length > 0 && (
        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12px]" style={{ color: 'var(--text-muted)' }}>
          <span className="shrink-0 whitespace-nowrap">诊断人物</span>
          <SelectField
            aria-label="诊断人物"
            value={roleId}
            onChange={(event) => {
              setRoleId(event.target.value)
              setEvidenceTarget(null)
              setHistoryTarget(undefined)
            }}
          >
            {scope.roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}{role.kind === 'protagonist' ? '（主角）' : role.kind === 'cast' ? '（朋友）' : ''}
              </option>
            ))}
          </SelectField>
        </label>
      )}
      {page === 'overview' && (
        <div className="flex shrink-0 items-center gap-0.5 rounded-[var(--radius-md)] border p-0.5" role="group" aria-label="统计时间范围" style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>
          {OVERVIEW_WINDOW_OPTIONS.map((item) => (
            <ActionButton
              key={item.id}
              variant="plain"
              size="sm"
              aria-pressed={overviewWindow === item.id}
              onClick={() => setOverviewWindow(item.id)}
              className="!min-h-6 !px-2 !py-0.5 text-[11.5px]"
              style={overviewWindow === item.id
                ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                : { color: 'var(--text-muted)' }}
            >
              {item.label}
            </ActionButton>
          ))}
        </div>
      )}
      <ActionButton
        variant="plain"
        size="sm"
        className="shrink-0 whitespace-nowrap"
        title="刷新当前调试分区"
        onClick={() => setRevision((value) => value + 1)}
      >
        <RotateCcw size={14} /> 刷新
      </ActionButton>
    </div>
  )

  return (
    <div className="debug-workspace flex h-full min-h-0 w-full min-w-0 flex-1" data-testid="dev-panel" data-surface="debug" data-perspective={page}>
      <aside
        className="hidden w-[220px] shrink-0 flex-col overflow-y-auto border-r px-3 py-3 md:flex"
        style={{ borderColor: 'var(--border-subtle)', background: 'color-mix(in srgb, var(--bg-primary) 42%, var(--card-bg))' }}
      >
        <div className="mb-3">
          <ActionButton
            onClick={onClose}
            title="返回聊天"
            variant="plain"
            className="min-h-8 w-full !justify-start gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px]"
          >
            <ArrowLeft size={14} strokeWidth={1.75} /> 返回
          </ActionButton>
        </div>

        <nav className="flex-1 space-y-3.5" aria-label="调试分区">
          {DEBUG_WORKBENCH_GROUPS.map((group) => (
            <div key={group}>
              <div className="mb-1 px-2.5 text-[12px] font-medium tracking-wide" style={{ color: 'var(--text-muted)' }}>
                {group}
              </div>
              <div className="space-y-0.5">
                {DEBUG_WORKBENCH_SECTIONS.filter((item) => item.group === group).map(renderNavItem)}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-w-0 border-b px-3 py-2 md:hidden" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <ActionButton onClick={onClose} title="返回聊天" variant="plain" className="min-h-8 justify-start gap-1.5 rounded-lg px-2 py-1.5 text-[12px]">
              <ArrowLeft size={14} strokeWidth={1.75} /> 返回
            </ActionButton>
            {headerTopMeta}
          </div>
          <TabStrip
            label="调试分区切换"
            variant="pill"
            activeId={section.id}
            onSelect={(id) => {
              const target = DEBUG_WORKBENCH_SECTIONS.find((item) => item.id === id)
              if (target) navigate(target.defaultPage)
            }}
            items={DEBUG_WORKBENCH_SECTIONS.map((item) => ({ id: item.id, label: item.label }))}
          />
        </div>

        <main
          className={`debug-workbench-main min-h-0 min-w-0 flex-1 ${LAYOUT_CLASSES.gutter} py-6 ${panelOwnsScroll ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'}`}
          style={{ scrollbarGutter: 'stable' }}
        >
          <div className={`mx-auto w-full min-w-0 ${isTraceWorkbench || isDirectoryWorkbench ? 'max-w-[1440px]' : 'max-w-5xl'} ${panelOwnsScroll ? 'flex h-full min-h-0 flex-col' : 'space-y-4'}`}>
            <PageHeader
              title={section.label}
              description={isTraceWorkbench || isDirectoryWorkbench || page === 'context' || page === 'system' ? undefined : section.description}
              topMeta={<div className="hidden md:flex">{headerTopMeta}</div>}
              descriptionInline={false}
              className={`debug-page-header ${section.tabs ? 'debug-page-header--tabbed' : ''}`}
            />

            {section.tabs && (
              <div className="mb-3 shrink-0">
                <TabStrip
                  label={`${section.label}子视图`}
                  variant="pill"
                  activeId={activeTab?.id ?? section.tabs[0].id}
                  onSelect={(tabId) => {
                    const target = section.tabs?.find((item) => item.id === tabId)
                    if (target) navigate(target.page, { savedHistory: target.savedHistory })
                  }}
                  items={section.tabs.map((item) => ({ id: item.id, label: item.label }))}
                />
              </div>
            )}

            {savedOrigin && (
              <ActionButton variant="plain" size="sm" onClick={restoreSavedOrigin}>
                <ArrowLeft size={14} /> 返回
              </ActionButton>
            )}

            {scopeError && (domain || page === 'assets' || page === 'overview') && (
              <p role="alert" className="debug-prompt-state">{scopeError}</p>
            )}

            {page === 'overview' && (
              <DebugOverview
                snapshot={buildDebugOverviewSnapshot({
                  system: systemInfo ?? undefined,
                  traces: traces ?? undefined,
                  windowStats: overviewStats,
                  world: scope?.activeRoleId
                    ? { role: { name: scope.roles.find((role) => role.id === scope.activeRoleId)?.name ?? scope.activeRoleId } }
                    : undefined,
                  eventCount: eventLog.length,
                  recentCalls,
                  unavailable: [
                    ...(!systemInfo ? ['system' as const] : []),
                    ...(overviewStats === undefined && !traces ? ['traces' as const] : []),
                    ...(!scope?.activeRoleId ? ['world' as const] : []),
                  ],
                })}
                loading={systemLoading || overviewLoading || overviewCallsLoading}
                error={overviewError || systemError}
                timeWindow={overviewWindow}
                onTimeWindowChange={setOverviewWindow}
                callFilter={overviewCallFilter}
                onCallFilterChange={setOverviewCallFilter}
                latestCallFailed={overviewLatestFailed}
                onOpen={(tab) => navigate(({ prompt: 'assets', 'request-runtime': 'runs', world: 'now', system: 'system' } as const)[tab])}
                onNavigate={(target) => navigate(target)}
                onOpenCall={(id) => {
                  navigate('runs')
                  setCallId(id)
                }}
              />
            )}

            {page === 'assets' && (
              <RegisteredAssetWorkbench mode="prompts" scope={scope} revision={revision} focusKey={assetKey} onUsage={openUsage} />
            )}

            {page === 'rules' && (
              <RegisteredAssetWorkbench mode="rules" scope={scope} revision={revision} focusKey={assetKey} onUsage={openUsage} />
            )}

            {isLifeWorkbench && (
              roleId ? (
                <CompanionLifeWorkbench
                  roleId={roleId}
                  scope={scope}
                  revision={revision}
                  initialTab={page === 'recent' || page === 'activity' || page === 'links' ? 'recent' : 'schedule'}
                  targetId={evidenceTarget?.id}
                  onSelectRole={(id) => {
                    setRoleId(id)
                    setEvidenceTarget(null)
                    setHistoryTarget(undefined)
                  }}
                  onOpenTraces={() => navigate('traces')}
                  onEvidence={(view, id) => { navigate(view); setEvidenceTarget(id ? { view, id } : null) }}
                />
              ) : (
                <EmptyState title="尚未取得人物范围" description="未确定人物时不生成默认状态。" />
              )
            )}

            {isSocialWorkbench && (
              roleId ? (
                <CompanionSocialWorkbench
                  roleId={roleId}
                  scope={scope}
                  revision={revision}
                  initialTab={page === 'diary' ? 'diary' : page === 'relations' ? 'relations' : page === 'proactive' ? 'proactive' : 'moments'}
                  targetId={historyTarget ?? evidenceTarget?.id}
                  onSelectRole={(id) => {
                    setRoleId(id)
                    setEvidenceTarget(null)
                    setHistoryTarget(undefined)
                  }}
                  onEvidence={(view, id) => { navigate(view); setEvidenceTarget(id ? { view, id } : null) }}
                />
              ) : (
                <EmptyState title="尚未取得人物范围" description="未确定人物时不生成默认记录。" />
              )
            )}

            {isSpaceWorkbench && (
              roleId ? (
                <CompanionSpaceWorkbench
                  roleId={roleId}
                  scope={scope}
                  revision={revision}
                  initialTab={page === 'wardrobe' ? 'wardrobe' : page === 'items' ? 'items' : page === 'residence' ? 'residence' : page === 'footprints' ? 'footprints' : 'gifts'}
                  targetId={evidenceTarget?.id}
                  onSelectRole={(id) => {
                    setRoleId(id)
                    setEvidenceTarget(null)
                    setHistoryTarget(undefined)
                  }}
                />
              ) : (
                <EmptyState title="尚未取得人物范围" description="未确定人物时不生成默认记录。" />
              )
            )}

            {isMemoryWorkbench && (
              roleId ? (
                <CompanionMemoryWorkbench
                  roleId={roleId}
                  scope={scope}
                  revision={revision}
                  initialTab={page === 'memories' || page === 'profile' ? 'memories' : 'growth'}
                  targetId={evidenceTarget?.id}
                />
              ) : (
                <EmptyState title="尚未取得人物范围" description="未确定人物时不生成默认记录。" />
              )
            )}

            {domain && !isWorldWorkbench && (
              roleId ? (
                <CompanionEvidencePanel
                  key={`${page}:${roleId}:${evidenceTarget?.id ?? ''}`}
                  scope={scope}
                  onOpenTraces={() => navigate('traces')}
                  onAsset={openAsset}
                  targetId={evidenceTarget?.id}
                  onEvidence={(view, id) => { navigate(view); setEvidenceTarget(id ? { view, id } : null) }}
                  view={(page === 'character' ? 'growth' : page) as DebugEvidenceView}
                  roleId={roleId}
                  revision={revision}
                />
              ) : (
                <EmptyState title="尚未取得人物范围" description="未确定人物时不生成默认状态。" />
              )
            )}

            {page === 'context' && (
              <ContextInspectorPanel
                revision={revision}
                onRecord={(id) => { navigate('runs'); setCallId(id) }}
                onAsset={openAsset}
              />
            )}

            {(page === 'traces' || page === 'runs') && (
              <div className="debug-runtime-workbench flex min-h-0 flex-1 flex-col" data-testid="request-runtime-panel">
                <UnifiedTraceWorkbench
                  focusId={callId || spanId}
                  revision={revision}
                  onAsset={openAsset}
                  onEvidence={openEvidence}
                />
              </div>
            )}

            {(page === 'system' || page === 'tools') && systemError && (
              <p className="debug-system-state" role="alert">{systemError}</p>
            )}

            {page === 'system' && (
              <>
                <DebugSystemContent info={systemInfo} />
                {systemLoading && <p role="status">正在读取系统快照…</p>}
              </>
            )}

            {page === 'tools' && (
              <section className="debug-tools-workbench flex min-h-0 flex-1 flex-col gap-2" data-testid="debug-evidence-tools">
                {toolsError && <p className="debug-tools-state" role="alert">{toolsError}</p>}
                {(toolsLoading || systemLoading) && <p role="status" className="text-[12px]" style={{ color: 'var(--text-muted)' }}>正在读取技能与工具…</p>}
                {!systemInfo && <p className="debug-tools-state">Skill 与 MCP 来源未读取，不能推断为空。</p>}
                {tools === null && <p className="debug-tools-state">工具注册表未读取，数量未知。</p>}
                {(tools !== null || systemInfo) && (
                  <DebugCapabilitiesContent
                    records={capabilityRecords(tools, systemInfo, capabilityAssets)}
                    focusKey={assetKey}
                    onQueryUsage={queryCapabilityUsage}
                    onOpenUsage={openUsage}
                  />
                )}
              </section>
            )}

            {page === 'eval-suites' && <UnifiedEvalWorkbench revision={revision} />}
            {page === 'quality' && <SkillEvalPanel revision={revision} />}
            {page === 'persona' && <PersonaEvalPanel revision={revision} />}
            {page === 'eval-cases' && (
              <RegisteredAssetWorkbench mode="eval-cases" scope={scope} revision={revision} focusKey={assetKey} onUsage={openUsage} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
