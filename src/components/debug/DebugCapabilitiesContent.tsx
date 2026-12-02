import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Copy, Search, Wrench } from 'lucide-react'
import type { AgentAssetUsageEvidence, ModelContextAsset } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import type { DebugSystemSnapshot } from './DebugSystemContent'
import { formatAssetUsageTitle } from './registered-asset-review'
import { StructuredJsonSummary } from './StructuredJsonSummary'

export type CapabilityKind = '注册定义' | 'Skill' | 'MCP' | '子 Agent'

export interface CapabilityRecord {
  id: string
  name: string
  kind: CapabilityKind
  status: string
  detail: string
  source: string
  usage?: string
  schema?: unknown
  metadata?: unknown
  body?: string
}

export type DebugToolDefinition = Awaited<ReturnType<Window['electronAPI']['debug']['tools']>>[number]

const CAPABILITY_PILLS: ReadonlyArray<{ id: CapabilityKind; label: string }> = [
  { id: '注册定义', label: '内置工具' },
  { id: 'Skill', label: '技能 Skill' },
  { id: 'MCP', label: 'MCP' },
  { id: '子 Agent', label: '子 Agent' },
]

function classifyToolGroup(name: string): { label: string; priority: number } {
  if (/^(?:file_|apply_patch|code_search|glob|list_dir|read_file|write_file|edit_file|search_)/.test(name)) {
    return { label: '文件与代码', priority: 10 }
  }
  if (/^(?:shell_|git_|run_|exec_|terminal_)/.test(name)) {
    return { label: '终端与 Git', priority: 20 }
  }
  if (/^(?:web_|url_|get_current_time|http_|fetch_|browser_)/.test(name)) {
    return { label: '联网与时间', priority: 30 }
  }
  if (/^(?:remember|recall|forget|memory_|knowledge_|rag_)/.test(name)) {
    return { label: '记忆与知识', priority: 40 }
  }
  if (/^(?:companion_|moment_|world_|proactive_)/.test(name)) {
    return { label: '伙伴生活', priority: 50 }
  }
  if (/^(?:image_|pdf_|docx_|xlsx_|office_|media_|audio_|video_)/.test(name)) {
    return { label: '文档与媒体', priority: 55 }
  }
  return { label: '协作与系统', priority: 60 }
}

/**
 * 背景：工具、Skill、MCP 和子 Agent 来自不同读取源，不能把注册数量当作当次可用能力；
 *       同时 ToolRegistry 运行时会注册 skill_* 激活工具与 mcp__* 外部代理工具，直接混进内置工具会导致重复与错位。
 * 设计意图：统一成带形态身份的阅读记录并严格分流（skill_* 已由 Skill 承载，mcp__* 归入 MCP）；失败源由所属容器独立提示。
 * 关键约束：不推断权限或实际调用，MCP 未连接时不把缓存工具数当成功零条。
 */
export function capabilityRecords(
  tools: readonly DebugToolDefinition[] | null,
  info: Pick<DebugSystemSnapshot, 'skills' | 'mcp'> | null,
  registeredAssets?: readonly ModelContextAsset[] | null,
): CapabilityRecord[] {
  const assetByKey = new Map((registeredAssets ?? []).map(a => [a.key, a]))
  const subAgentAssets = (registeredAssets ?? []).filter(a => a.assetType === 'subagent-role')

  const builtinToolRecords: CapabilityRecord[] = []
  const mcpToolRecords: CapabilityRecord[] = []
  for (const tool of tools ?? []) {
    const matchedAsset = assetByKey.get(`tool:${tool.name}`)
    // Skill 激活工具已在「技能 Skill」胶囊中完整展示，不在「内置工具」中重复罗列
    if (tool.name.startsWith('skill_') || matchedAsset?.category === 'skill') {
      continue
    }
    // 外部 MCP 工具归入「MCP」胶囊，不混入「内置工具」
    if (tool.name.startsWith('mcp__') || matchedAsset?.category === 'external' || matchedAsset?.source.startsWith('mcp://')) {
      mcpToolRecords.push({
        id: `tool:${tool.name}`,
        name: tool.name,
        kind: 'MCP',
        status: 'MCP 工具',
        detail: tool.description,
        source: matchedAsset?.source || 'MCP',
        schema: tool.parameters,
        metadata: tool.metadata,
      })
      continue
    }
    builtinToolRecords.push({
      id: `tool:${tool.name}`,
      name: tool.name,
      kind: '注册定义',
      status: '已注册',
      detail: tool.description,
      source: matchedAsset?.source || 'ToolRegistry',
      schema: tool.parameters,
      metadata: tool.metadata,
    })
  }

  return [
    ...builtinToolRecords,
    ...(info?.skills?.items ?? []).map(skill => {
      const matchedAsset = assetByKey.get(`skill:${skill.name}`)
      return {
        id: `skill:${skill.name}`,
        name: skill.name,
        kind: 'Skill' as const,
        status: '已加载',
        detail: skill.description,
        source: matchedAsset?.source || skill.source,
        body: matchedAsset?.content ?? matchedAsset?.locales[matchedAsset.locale]?.template,
      }
    }),
    ...(info?.mcp ?? []).map(server => ({
      id: `mcp:${server.id}`,
      name: server.name,
      kind: 'MCP' as const,
      status: ({ connected: '已连接', error: '连接失败', disconnected: '未连接', connecting: '连接中' } as Record<string, string>)[server.status] ?? server.status,
      detail: `${server.status === 'connected' ? `${server.toolCount} 个工具` : '工具数量未知'}${server.error ? ` · ${server.error}` : ''}`,
      source: server.id,
    })),
    ...mcpToolRecords,
    ...subAgentAssets.map(agent => ({
      id: agent.key,
      name: agent.name.replace(/^(?:SubAgent\s*角色|子\s*Agent)\s*·\s*/i, ''),
      kind: '子 Agent' as const,
      status: '内置角色',
      detail: agent.purpose || agent.desc,
      source: agent.source,
      body: agent.content ?? agent.locales[agent.locale]?.template,
    })),
  ]
}

export function DebugCapabilitiesContent({
  records,
  focusKey,
  onQueryUsage,
  onOpenUsage,
}: {
  records: readonly CapabilityRecord[]
  focusKey?: string
  onQueryUsage?: (record: CapabilityRecord) => Promise<{ records: AgentAssetUsageEvidence[]; total: number }>
  onOpenUsage?: (item: AgentAssetUsageEvidence) => void
}) {
  const [activeKind, setActiveKind] = useState<CapabilityKind>('注册定义')
  const [selectedId, setSelectedId] = useState<string>(focusKey ?? '')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const initializedKindRef = useRef('')
  const [copiedId, setCopiedId] = useState('')
  const [usageState, setUsageState] = useState<{
    id: string
    loading: boolean
    error: string
    data?: { records: AgentAssetUsageEvidence[]; total: number }
  } | null>(null)

  const countsByKind = useMemo(() => {
    const map = new Map<CapabilityKind, number>()
    for (const pill of CAPABILITY_PILLS) map.set(pill.id, 0)
    for (const r of records) map.set(r.kind, (map.get(r.kind) ?? 0) + 1)
    return map
  }, [records])

  const visiblePills = useMemo(
    () => CAPABILITY_PILLS.filter(p => (countsByKind.get(p.id) ?? 0) > 0 || p.id !== '子 Agent'),
    [countsByKind],
  )

  // 外部 focusKey 跳转：自动切到对应形态并选中
  useEffect(() => {
    if (!focusKey) return
    const target = records.find(r => r.id === focusKey)
    if (!target) return
    setActiveKind(target.kind)
    setQuery('')
    setSelectedId(target.id)
    if (target.kind === '注册定义') {
      setExpanded(prev => new Set(prev).add(classifyToolGroup(target.name).label))
    }
  }, [focusKey, records])

  const needle = query.trim().toLocaleLowerCase()
  const filtered = useMemo(() => {
    const base = needle
      ? records.filter(r => `${r.name} ${r.detail} ${r.source} ${r.body ?? ''}`.toLocaleLowerCase().includes(needle))
      : records.filter(r => r.kind === activeKind)
    if (!needle && activeKind === '注册定义') {
      return [...base].sort((a, b) => classifyToolGroup(a.name).priority - classifyToolGroup(b.name).priority)
    }
    return [...base]
  }, [records, needle, activeKind])

  const groupedEntries = useMemo(() => {
    const map = new Map<string, CapabilityRecord[]>()
    for (const record of filtered) {
      const groupLabel = needle
        ? (CAPABILITY_PILLS.find(p => p.id === record.kind)?.label ?? record.kind)
        : activeKind === '注册定义'
          ? classifyToolGroup(record.name).label
          : (CAPABILITY_PILLS.find(p => p.id === activeKind)?.label ?? activeKind)
      const list = map.get(groupLabel)
      if (list) list.push(record)
      else map.set(groupLabel, [record])
    }
    return [...map.entries()]
  }, [filtered, needle, activeKind])

  // 仅在切换形态或首次加载时初始化默认展开组
  useEffect(() => {
    if (groupedEntries.length === 0) return
    if (initializedKindRef.current === activeKind) return
    initializedKindRef.current = activeKind
    setExpanded(
      groupedEntries.length <= 2
        ? new Set(groupedEntries.map(([g]) => g))
        : new Set([groupedEntries[0][0]]),
    )
  }, [activeKind, groupedEntries])

  // 自动选中当前列表首条
  useEffect(() => {
    if (filtered.length === 0) return
    if (!selectedId || !filtered.some(r => r.id === selectedId)) {
      if (!focusKey) setSelectedId(filtered[0].id)
    }
  }, [filtered, selectedId, focusKey])

  const selected = records.find(record => record.id === selectedId)

  useEffect(() => {
    setUsageState(null)
  }, [selectedId])

  const loadUsage = async (record: CapabilityRecord) => {
    if (!onQueryUsage) return
    setUsageState({ id: record.id, loading: true, error: '' })
    try {
      const data = await onQueryUsage(record)
      setUsageState({ id: record.id, loading: false, error: '', data })
    } catch {
      setUsageState({ id: record.id, loading: false, error: '实际调用读取失败' })
    }
  }

  const copyPayload = async (record: CapabilityRecord) => {
    const text = record.body ?? (record.schema !== undefined ? JSON.stringify(record.schema, null, 2) : record.detail)
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(record.id)
      window.setTimeout(() => setCopiedId(prev => (prev === record.id ? '' : prev)), 1500)
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* 顶部栏：搜索 + 分形态单排胶囊 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <TextField
              appearance="outlined"
              className="h-8 w-full pl-8 pr-3 text-[12.5px]"
              aria-label="搜索工具与能力"
              placeholder="搜索工具名称、参数说明、Skill 正文或 MCP 服务"
              value={query}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                setQuery(event.target.value)
                setSelectedId('')
              }}
            />
          </label>
          {needle && (
            <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
              命中 {filtered.length} 项
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="能力形态筛选">
            {visiblePills.map((pill) => {
              const active = !needle && activeKind === pill.id
              const count = countsByKind.get(pill.id) ?? 0
              return (
                <ActionButton
                  key={pill.id}
                  type="button"
                  size="sm"
                  variant="plain"
                  aria-pressed={active}
                  onClick={() => {
                    setActiveKind(pill.id)
                    setQuery('')
                    setSelectedId('')
                  }}
                  className="gap-1.5"
                  style={active
                    ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                    : { color: 'var(--text-secondary)' }}
                >
                  <span>{pill.label}</span>
                  <span className="tabular-nums text-[11px] opacity-70">{count}</span>
                </ActionButton>
              )
            })}
          </div>
          <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
            共 {records.length} 项
          </span>
        </div>
      </div>

      {!filtered.length ? (
        <SurfaceCard padding="md">
          <EmptyState
            variant="minimal"
            title="当前形态下没有已加载条目"
            description="可切换其他形态胶囊或清除搜索词查看。"
            action={needle ? <ActionButton size="sm" onClick={() => setQuery('')}>清除搜索</ActionButton> : undefined}
          />
        </SurfaceCard>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.28fr)] lg:grid-rows-[minmax(0,1fr)]">
          {/* 左栏：紧致单卡分组目录树 */}
          <SurfaceCard
            padding="none"
            className="scrollbar-hover min-h-0 overflow-y-auto py-2 lg:h-full"
            aria-label="能力分组目录"
          >
            {groupedEntries.map(([group, entries], groupIndex) => {
              const showHeader = groupedEntries.length > 1 || activeKind === '注册定义'
              const open = !showHeader || Boolean(needle) || expanded.has(group)
              const prevGroup = groupIndex > 0 ? groupedEntries[groupIndex - 1][0] : ''
              const prevOpen = prevGroup ? (!showHeader || Boolean(needle) || expanded.has(prevGroup)) : false
              const Icon = open ? ChevronDown : ChevronRight
              return (
                <section key={group} className={prevOpen ? 'mt-2.5' : groupIndex > 0 ? 'mt-0.5' : ''}>
                  {showHeader && (
                    <div className="px-2">
                      <ActionButton
                        variant="plain"
                        aria-label={`${group}，${entries.length} 项`}
                        aria-expanded={open}
                        onClick={() => setExpanded((prev) => {
                          const next = new Set(prev)
                          if (next.has(group)) next.delete(group)
                          else next.add(group)
                          return next
                        })}
                        className="flex !h-auto !min-h-[32px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 px-2 py-1.5 text-left"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          <Icon size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                          <span className="truncate">{group}</span>
                        </span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {entries.length}
                        </span>
                      </ActionButton>
                    </div>
                  )}
                  {open && (
                    <div className="mt-0.5 space-y-0.5 px-2">
                      {entries.map((record) => {
                        const isSelected = selectedId === record.id
                        return (
                          <ActionButton
                            key={record.id}
                            data-record-id={record.id}
                            variant="plain"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedId(record.id)}
                            className={`flex !h-auto !min-h-[34px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 ${showHeader ? 'pl-6' : 'pl-3'} pr-2.5 py-1.5 text-left`}
                            style={isSelected
                              ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                              : undefined}
                          >
                            <span
                              className={`min-w-0 flex-1 truncate text-[13px] ${record.kind === '注册定义' ? 'tabular-nums text-[12.5px]' : ''}`}
                              style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                              data-technical-name={record.kind === '注册定义'}
                            >
                              {record.name}
                            </span>
                            {record.kind === 'MCP' && (
                              <span
                                className="shrink-0 whitespace-nowrap text-[11px]"
                                style={{ color: record.status === '连接失败' ? 'var(--danger)' : record.status === '已连接' ? 'var(--success)' : 'var(--text-muted)' }}
                              >
                                {record.status}
                              </span>
                            )}
                          </ActionButton>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </SurfaceCard>

          {/* 右栏：单层白卡详情 */}
          <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
            {selected ? (
              <article aria-label="能力详情" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className={`m-0 text-[15px] font-semibold ${selected.kind === '注册定义' ? 'tabular-nums' : ''}`} style={{ color: 'var(--text-primary)' }}>
                      {selected.name}
                    </h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={selected.status === '连接失败' ? 'danger' : 'neutral'}>
                        {CAPABILITY_PILLS.find(p => p.id === selected.kind)?.label ?? selected.kind}
                      </Badge>
                      <Badge tone={selected.status === '连接失败' ? 'danger' : selected.status === '已连接' ? 'success' : 'neutral'}>
                        {selected.status}
                      </Badge>
                      <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {selected.source}
                      </span>
                    </div>
                  </div>
                  <ActionButton size="sm" onClick={() => void copyPayload(selected)} className="shrink-0 gap-1.5">
                    {copiedId === selected.id ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedId === selected.id ? '已复制' : (selected.schema !== undefined ? '复制 Schema' : '复制正文')}</span>
                  </ActionButton>
                </div>

                {selected.detail && (
                  <p className="whitespace-pre-wrap rounded-[var(--radius-md)] border px-3.5 py-2.5 text-[13px] leading-relaxed" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
                    {selected.detail}
                  </p>
                )}

                {selected.body && (
                  <section aria-label="技能或角色正文">
                    {selected.body.trim().startsWith('{') ? (
                      <StructuredJsonSummary raw={selected.body} />
                    ) : (
                      <pre
                        className="w-full overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border px-4 py-3.5 text-[13px] leading-relaxed"
                        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontFamily: 'var(--font-ui)' }}
                      >
                        {selected.body}
                      </pre>
                    )}
                  </section>
                )}

                {selected.schema !== undefined && (
                  <ToolParametersSection schema={selected.schema} />
                )}

                {selected.metadata !== undefined && (
                  <details className="pt-1">
                    <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      注册元信息
                    </summary>
                    <pre
                      className="mt-2 w-full overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
                      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
                    >
                      {JSON.stringify(selected.metadata, null, 2)}
                    </pre>
                  </details>
                )}

                {onQueryUsage && (
                  <details
                    key={`usage:${selected.id}`}
                    className="pt-1"
                    onToggle={(event) => {
                      if (event.currentTarget.open && usageState?.id !== selected.id) {
                        void loadUsage(selected)
                      }
                    }}
                  >
                    <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      最近实际调用
                    </summary>
                    <div className="mt-2 space-y-2">
                      {usageState?.id === selected.id && usageState.loading && (
                        <p role="status" className="text-[12px]" style={{ color: 'var(--text-muted)' }}>正在查询调用证据…</p>
                      )}
                      {usageState?.id === selected.id && usageState.error && (
                        <p role="alert" className="text-[12px]" style={{ color: 'var(--danger)' }}>{usageState.error}</p>
                      )}
                      {usageState?.id === selected.id && usageState.data && (
                        usageState.data.records.length === 0 ? (
                          <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>当前已保存记录中暂无关联调用。</p>
                        ) : (
                          <>
                            <div className="divide-y divide-[var(--border-subtle)]">
                              {usageState.data.records.map(item => (
                                <ActionButton
                                  key={item.id}
                                  variant="plain"
                                  className="flex !h-auto !min-h-0 w-full items-center !justify-between gap-2 !border-0 px-1 py-2 text-left text-[12.5px]"
                                  onClick={() => onOpenUsage?.(item)}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <span
                                      className="h-2 w-2 shrink-0 rounded-full"
                                      style={{ background: item.status === 'success' ? 'var(--success)' : 'var(--danger)' }}
                                      aria-hidden="true"
                                    />
                                    <span style={{ color: 'var(--text-primary)' }}>{formatAssetUsageTitle(item)}</span>
                                    <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                      {new Date(item.occurredAt).toLocaleString('zh-CN', { hour12: false })}
                                    </span>
                                  </span>
                                  {onOpenUsage && <ArrowUpRight size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />}
                                </ActionButton>
                              ))}
                            </div>
                            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                              已显示最近 {usageState.data.records.length} / {usageState.data.total} 条调用关联（点击可跳转调用链）。
                            </p>
                          </>
                        )
                      )}
                    </div>
                  </details>
                )}
              </article>
            ) : (
              <EmptyState
                variant="minimal"
                icon={<Wrench size={18} />}
                title="选择左侧条目查看详情"
                description="点击任意工具、Skill、MCP 服务或子 Agent，查看说明、参数结构与近期调用。"
              />
            )}
          </SurfaceCard>
        </div>
      )}
    </div>
  )
}

function ToolParametersSection({ schema }: { schema: unknown }) {
  const obj = schema && typeof schema === 'object' ? (schema as Record<string, unknown>) : null
  const props = obj?.properties && typeof obj.properties === 'object'
    ? (obj.properties as Record<string, Record<string, unknown>>)
    : null
  const required = new Set(Array.isArray(obj?.required) ? obj.required.map(String) : [])
  const propEntries = props ? Object.entries(props) : []

  return (
    <section aria-label="参数定义" className="space-y-3">
      {propEntries.length > 0 ? (
        <div
          className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
        >
          {propEntries.map(([paramName, def]) => (
            <div key={paramName} className="py-2 text-[12.5px]">
              <div className="flex flex-wrap items-center gap-2">
                <code className="font-mono font-medium" style={{ color: 'var(--accent-fg)' }}>{paramName}</code>
                {typeof def?.type === 'string' && (
                  <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>{def.type}</span>
                )}
                {required.has(paramName) && (
                  <span className="rounded px-1.5 py-0 text-[10.5px] font-medium" style={{ background: 'color-mix(in srgb, var(--danger) 12%, transparent)', color: 'var(--danger)' }}>
                    必填
                  </span>
                )}
              </div>
              {typeof def?.description === 'string' && def.description && (
                <p className="mt-0.5 text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {def.description}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>该工具无需入参。</p>
      )}

      <details className="pt-1">
        <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          查看完整 JSON Schema
        </summary>
        <pre
          className="mt-2 w-full overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
        >
          {JSON.stringify(schema, null, 2)}
        </pre>
      </details>
    </section>
  )
}
