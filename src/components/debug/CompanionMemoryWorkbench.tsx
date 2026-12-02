import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Search } from 'lucide-react'
import type { DebugEvidenceRecord, DebugEvidenceResult, DebugEvidenceScope } from '../../shared/debug-evidence'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { evidenceTime } from './EvidenceSummary'
import { collectExtraFields } from './debug-field-format'
import { projectGrowthRecords, type ProjectedGrowth } from './growth-projection'

export type MemoryWorkbenchTab = 'growth' | 'memories'

const MEMORY_CATEGORY_LABELS: Record<string, string> = {
  identity: '身份与背景',
  fact: '个人事实',
  preference: '表达与偏好',
  voice: '表达语气',
  workflow: '协作方式',
  collaboration: '协作方式',
  project: '项目与工作',
  relationship: '关系与人物',
  feedback: '交互反馈',
  companion: '伙伴感悟',
  general: '通用记录',
  other: '其他',
}

const MEMORY_GROUP_ORDER = [
  '身份与背景',
  '个人事实',
  '表达与偏好',
  '表达语气',
  '协作方式',
  '项目与工作',
  '关系与人物',
  '交互反馈',
  '伙伴感悟',
  '通用记录',
  '其他',
]

const GROWTH_KIND_LABELS: Record<string, string> = {
  current: '当前生效版本',
  default: '默认成长定义',
  history: '历史版本',
  reflection: '反思运行记录',
  unknown: '其他记录',
}

const categoryLabel = (raw: string) => MEMORY_CATEGORY_LABELS[raw] ?? (raw || '其他')

/**
 * 统一的「成长与记忆」双栏工作台（对齐「此刻与日程 / 提示词」极简秩序感）。
 *
 * 背景：此前「用户画像」与「用户记忆」底层同源几乎完全重复，「当前成长覆盖」与最新历史版本重复，
 *       长正文挤进窄表格列且反思记录时间顺序颠倒。
 * 设计意图：收敛为 2 个无重复 Tab（「成长与反思 / 用户记忆」）；合并当前生效版本与同版本号历史记录；
 *           长成长规则改为全宽正文阅读区，反思记录按最新倒序排列；用户记忆左栏按中文类别分组展示。
 * 关键约束：严格只读，不修改记忆或成长覆盖；底部折叠保留纯 `<pre>` 原始 JSON。
 */
export function CompanionMemoryWorkbench({
  roleId,
  scope,
  revision,
  initialTab = 'growth',
  targetId,
}: {
  roleId: string
  scope: DebugEvidenceScope | null
  revision: number
  initialTab?: MemoryWorkbenchTab
  targetId?: string
}) {
  const [tab, setTab] = useState<MemoryWorkbenchTab>(initialTab)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)

  const [growthResult, setGrowthResult] = useState<DebugEvidenceResult | null>(null)
  const [memoriesResult, setMemoriesResult] = useState<DebugEvidenceResult | null>(null)

  const [selectedId, setSelectedId] = useState(targetId ?? '')

  useEffect(() => { setTab(initialTab) }, [initialTab])
  useEffect(() => { if (targetId) setSelectedId(targetId) }, [targetId])

  useEffect(() => {
    let current = true
    const api = window.electronAPI?.debug?.companionEvidenceQuery
    if (!roleId || !api) return
    setLoading(true)
    api({ view: tab, roleId, limit: 100 })
      .then((res) => {
        if (!current) return
        if (tab === 'growth') setGrowthResult(res)
        else setMemoriesResult(res)
      })
      .catch(() => { /* keep previous snapshot */ })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [roleId, revision, tab])

  const timezone = growthResult?.timezone ?? memoriesResult?.timezone ?? 'Asia/Shanghai'
  const needle = query.trim().toLocaleLowerCase()

  // 合并与「当前成长覆盖」版本号相同的重复历史版本，并按「当前生效 → 反思记录 → 历史版本」排列
  const growthItems = useMemo(() => {
    const raw = projectGrowthRecords(growthResult?.records ?? [], timezone)
    const currentItem = raw.find(i => i.kind === 'current')
    const currentVersion = currentItem?.version
    const deduped = raw
      .filter(item => !(item.kind === 'history' && currentVersion !== undefined && item.version === currentVersion))
      .map(item => (
        item.kind === 'current' && item.version !== undefined
          ? { ...item, title: `当前生效 · v${item.version}` }
          : item
      ))
    if (!needle) return deduped
    return deduped.filter(item => `${item.title} ${item.body} ${item.summary}`.toLocaleLowerCase().includes(needle))
  }, [growthResult, timezone, needle])

  const memoryItems = useMemo(() => {
    const all = memoriesResult?.records ?? []
    if (!needle) return all
    return all.filter(item => `${item.title} ${item.body} ${categoryLabel(item.kind)}`.toLocaleLowerCase().includes(needle))
  }, [memoriesResult, needle])

  const groupedMemories = useMemo(() => {
    const map = new Map<string, DebugEvidenceRecord[]>()
    for (const item of memoryItems) {
      const label = categoryLabel(item.kind)
      const list = map.get(label) ?? []
      list.push(item)
      map.set(label, list)
    }
    return [...map.entries()].sort(([a], [b]) => {
      const ia = MEMORY_GROUP_ORDER.indexOf(a)
      const ib = MEMORY_GROUP_ORDER.indexOf(b)
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b, 'zh-CN')
    })
  }, [memoryItems])

  const activeCount = tab === 'growth' ? growthItems.length : memoryItems.length

  useEffect(() => {
    if (tab === 'growth' && growthItems.length > 0 && !growthItems.some(i => i.key === selectedId)) {
      setSelectedId(growthItems[0].key)
    } else if (tab === 'memories' && memoryItems.length > 0 && !memoryItems.some(i => i.id === selectedId)) {
      const firstGrouped = groupedMemories[0]?.[1]?.[0]
      setSelectedId(firstGrouped?.id ?? memoryItems[0].id)
    }
  }, [tab, growthItems, memoryItems, groupedMemories, selectedId])

  const currentRole = scope?.roles.find(r => r.id === roleId)
  const selectedGrowth = tab === 'growth' ? growthItems.find(i => i.key === selectedId) : undefined
  const selectedMemory = tab === 'memories' ? memoryItems.find(i => i.id === selectedId) : undefined

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3" data-testid="companion-memory-workbench">
      {/* 单排 2 胶囊 + 搜索 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="成长与记忆视图">
          {([
            { id: 'growth', label: '成长与反思', count: growthResult ? growthItems.length : undefined },
            { id: 'memories', label: '用户记忆', count: memoriesResult ? memoryItems.length : undefined },
          ] as const).map((item) => {
            const active = tab === item.id
            return (
              <ActionButton
                key={item.id}
                role="tab"
                aria-selected={active}
                size="sm"
                variant="plain"
                onClick={() => { setTab(item.id); setQuery('') }}
                className="gap-1.5"
                style={active ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : { color: 'var(--text-secondary)' }}
              >
                <span>{item.label}</span>
                {item.count !== undefined && <span className="tabular-nums text-[11px] opacity-70">{item.count}</span>}
              </ActionButton>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative w-[220px]">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <TextField
              appearance="outlined"
              className="h-8 w-full pl-8 pr-2.5 text-[12px]"
              aria-label="搜索当前列表"
              placeholder={tab === 'growth' ? '搜索成长版本或反思' : '搜索长期记忆'}
              value={query}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            />
          </label>
          <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
            共 {activeCount} 项
          </span>
        </div>
      </div>

      {/* 固定 1440px 左右双栏 */}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(320px,0.88fr)_minmax(0,1.12fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* 左栏 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto py-2 lg:h-full">
          {loading && activeCount === 0 ? (
            <p className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>正在读取…</p>
          ) : activeCount === 0 ? (
            <div className="p-6">
              <EmptyState
                variant="minimal"
                title={tab === 'growth' ? '暂无成长与反思记录' : '暂无长期记忆'}
                description={query ? '可清除搜索关键词查看全部条目。' : ''}
                action={query ? <ActionButton size="sm" onClick={() => setQuery('')}>清除搜索</ActionButton> : undefined}
              />
            </div>
          ) : tab === 'growth' ? (
            <div className="space-y-0.5 px-2">
              {growthItems.map(item => {
                const isSelected = selectedId === item.key
                return (
                  <ActionButton
                    key={item.key}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(item.key)}
                    className="flex !h-auto !min-h-[38px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    <span
                      className="min-w-0 flex-1 truncate text-[13px]"
                      style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                    >
                      {item.title}
                    </span>
                    {item.at && item.at !== '未记录' && (
                      <span className="shrink-0 tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {item.at.replace(/^\d{4}\//, '')}
                      </span>
                    )}
                  </ActionButton>
                )
              })}
            </div>
          ) : (
            <div className="space-y-3 px-2">
              {groupedMemories.map(([groupLabel, entries]) => (
                <div key={groupLabel} className="space-y-0.5">
                  <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    {groupLabel} · {entries.length}
                  </div>
                  {entries.map(item => {
                    const isSelected = selectedId === item.id
                    const textContent = item.body || item.title
                    return (
                      <ActionButton
                        key={item.id}
                        variant="plain"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedId(item.id)}
                        className="flex !h-auto !min-h-[38px] w-full items-start !justify-start rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                        style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                      >
                        <span
                          className="line-clamp-2 min-w-0 flex-1 whitespace-normal break-words text-[13px] leading-snug"
                          style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                        >
                          {textContent}
                        </span>
                      </ActionButton>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>

        {/* 右栏 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
          {selectedGrowth ? (
            <GrowthDetail item={selectedGrowth} />
          ) : selectedMemory ? (
            <MemoryDetail
              record={selectedMemory}
              roleId={roleId}
              roleName={currentRole?.name ?? roleId}
              timezone={timezone}
            />
          ) : (
            <EmptyState
              variant="minimal"
              title="选择左侧条目查看详情"
              description="点击左侧任意成长版本或长期记忆查看完整内容。"
            />
          )}
        </SurfaceCard>
      </div>
    </section>
  )
}

function GrowthDetail({ item }: { item: ProjectedGrowth }) {
  // 反思运行记录直接按时间倒序（最新在前）展示，避免顶部空表头重复
  if (item.kind === 'reflection') {
    const sortedRuns = [...item.runs].sort((a, b) => b.sortTime - a.sortTime)
    return (
      <article className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          <span>共 {sortedRuns.length} 次反思记录（按时间倒序）</span>
          {item.lastRunAt && item.lastRunAt !== '未记录' && (
            <span className="tabular-nums">上次反思：{item.lastRunAt}</span>
          )}
        </div>

        {sortedRuns.length > 0 ? (
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-0.5 text-[12.5px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {sortedRuns.map((run, idx) => (
              <li key={idx} className="space-y-1.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={run.changed ? 'accent' : 'neutral'}>{run.changed ? '有更新' : '无变化'}</Badge>
                  <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{run.at}</span>
                </div>
                {run.summary && <p className="m-0 whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{run.summary}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState variant="minimal" title="暂无反思运行记录" description="" />
        )}

        <details className="pt-1">
          <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            查看原始 JSON
          </summary>
          <pre
            className="mt-2 overflow-auto rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
          >
            {JSON.stringify(item.record.data, null, 2)}
          </pre>
        </details>
      </article>
    )
  }

  const metaFields: Array<[string, string]> = [
    ['类型', GROWTH_KIND_LABELS[item.kind] ?? item.kind],
    ...(item.version !== undefined ? [['版本', `v${item.version}`] as [string, string]] : []),
    ...(item.at && item.at !== '未记录' ? [['更新时间', item.at] as [string, string]] : []),
    ...(item.summary ? [['变更摘要', item.summary] as [string, string]] : []),
  ]

  return (
    <article className="space-y-4">
      <dl
        className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1 text-[12.5px]"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
      >
        {metaFields.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2">
            <dt style={{ color: 'var(--text-muted)' }}>{k}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words" style={{ color: 'var(--text-primary)' }}>{v}</dd>
          </div>
        ))}
      </dl>

      {/* 长成长规则使用全宽阅读区，避免挤在窄表格列里 */}
      {item.body && (
        <div
          className="whitespace-pre-wrap rounded-[var(--radius-md)] border px-4 py-3.5 text-[13px] leading-relaxed"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
        >
          {item.body}
        </div>
      )}

      <details className="pt-1">
        <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          查看原始 JSON
        </summary>
        <pre
          className="mt-2 overflow-auto rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
        >
          {JSON.stringify(item.record.data, null, 2)}
        </pre>
      </details>
    </article>
  )
}

function MemoryDetail({
  record,
  roleId,
  roleName,
  timezone,
}: {
  record: DebugEvidenceRecord
  roleId: string
  roleName: string
  timezone: string
}) {
  const scopeLabel = !record.roleId ? '全局共享' : record.roleId === roleId ? `${roleName}专属` : `角色 ${record.roleId}`
  const extra = collectExtraFields(
    record.data,
    new Set(['id', 'role_id', 'category', 'content', 'text', 'body', 'updatedAt', 'updated_at', 'embedding', 'contentProvenance']),
    timezone,
  )
  const fields: Array<[string, string]> = [
    ['类别', categoryLabel(record.kind)],
    ['归属范围', scopeLabel],
    ['内容', record.body || record.title || '—'],
    ...extra,
    ['更新时间', record.time ? evidenceTime(record.time, timezone) : '未记录'],
  ]

  return (
    <article className="space-y-4">
      <dl
        className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1 text-[12.5px]"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
      >
        {fields.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2">
            <dt style={{ color: 'var(--text-muted)' }}>{k}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words" style={{ color: 'var(--text-primary)' }}>{v}</dd>
          </div>
        ))}
      </dl>

      <details className="pt-1">
        <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          查看原始 JSON
        </summary>
        <pre
          className="mt-2 overflow-auto rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
        >
          {JSON.stringify(record.data, null, 2)}
        </pre>
      </details>
    </article>
  )
}
