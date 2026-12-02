import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Search } from 'lucide-react'
import type { DebugEvidenceRecord, DebugEvidenceResult, DebugEvidenceScope } from '../../shared/debug-evidence'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { evidenceObject, evidenceTime } from './EvidenceSummary'
import { snapshotTime } from './NowStateReading'
import { collectExtraFields } from './debug-field-format'
import { projectResidenceRecords, type ProjectedResidence } from './residence-projection'
import { projectFootprintRecords, type ProjectedFootprint } from './footprints-projection'
import { projectWardrobeRecords, type ProjectedWardrobe } from './wardrobe-projection'
import { projectCultureRecords, type ProjectedCulture } from './culture-projection'

export type SpaceWorkbenchTab = 'residence' | 'footprints' | 'wardrobe' | 'items' | 'gifts'

const GIFT_CATEGORY_LABELS: Record<string, string> = {
  food: '美食',
  drink: '饮品',
  book: '书籍',
  music: '音乐',
  accessory: '饰品',
  keepsake: '纪念品',
  flower: '花束',
  daily: '日常小物',
  toy: '玩具',
  other: '其他',
}

const RESIDENCE_KIND_LABELS: Record<string, string> = {
  residence: '住所',
  space: '空间',
  object: '家居物件',
  unknown: '其他记录',
}

const WARDROBE_KIND_LABELS: Record<string, string> = {
  'wear-state': '当前穿着',
  outfit: '套装搭配',
  garment: '衣柜单件',
  unknown: '其他记录',
}

const CULTURE_TYPE_LABELS: Record<string, string> = {
  reading: '阅读',
  film: '影视',
  music: '音乐',
  photography: '摄影',
  object: '收藏物件',
  unknown: '其他',
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/**
 * 统一的「空间与收藏」双栏工作台（对齐「此刻与日程 / 提示词」极简秩序感）。
 *
 * 背景：家居、足迹、衣柜、文化角此前各用独立视图，存在顶部堆叠、点行裂栏、机器术语和重复元数据。
 * 设计意图：收拢为单排 4 胶囊（「家居 / 足迹 / 衣柜 / 文化角」）+ 固定 1440px 左右双栏；
 *           左栏按类别轻量分组展示，右栏统一使用中文键值对表 + 子记录（停留/笔记）+ 纯原始 JSON 折叠。
 * 关键约束：严格只读，复用各域 projection 逻辑，不改写任何资产。
 */
export function CompanionSpaceWorkbench({
  roleId,
  scope,
  revision,
  initialTab = 'residence',
  targetId,
  onSelectRole,
}: {
  roleId: string
  scope: DebugEvidenceScope | null
  revision: number
  initialTab?: SpaceWorkbenchTab
  targetId?: string
  onSelectRole: (id: string) => void
}) {
  const [tab, setTab] = useState<SpaceWorkbenchTab>(initialTab)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)

  const [residenceResult, setResidenceResult] = useState<DebugEvidenceResult | null>(null)
  const [footprintsResult, setFootprintsResult] = useState<DebugEvidenceResult | null>(null)
  const [wardrobeResult, setWardrobeResult] = useState<DebugEvidenceResult | null>(null)
  const [cultureResult, setCultureResult] = useState<DebugEvidenceResult | null>(null)
  const [giftsResult, setGiftsResult] = useState<DebugEvidenceResult | null>(null)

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
        if (tab === 'residence') setResidenceResult(res)
        else if (tab === 'footprints') setFootprintsResult(res)
        else if (tab === 'wardrobe') setWardrobeResult(res)
        else if (tab === 'items') setCultureResult(res)
        else setGiftsResult(res)
      })
      .catch(() => { /* keep previous snapshot */ })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [roleId, revision, tab])

  const timezone = residenceResult?.timezone ?? footprintsResult?.timezone ?? wardrobeResult?.timezone ?? cultureResult?.timezone ?? giftsResult?.timezone ?? 'Asia/Shanghai'
  const needle = query.trim().toLocaleLowerCase()

  const residences = useMemo(() => {
    const all = projectResidenceRecords(residenceResult?.records ?? [])
    if (!needle) return all
    return all.filter(item => `${item.title} ${item.description} ${item.id}`.toLocaleLowerCase().includes(needle))
  }, [residenceResult, needle])

  const footprints = useMemo(() => {
    const all = projectFootprintRecords(footprintsResult?.records ?? [])
    if (!needle) return all
    return all.filter(item => `${item.title} ${item.destination} ${item.story}`.toLocaleLowerCase().includes(needle))
  }, [footprintsResult, needle])

  const wardrobe = useMemo(() => {
    const all = projectWardrobeRecords(wardrobeResult?.records ?? [])
    if (!needle) return all
    return all.filter(item => `${item.title} ${item.description} ${item.meta}`.toLocaleLowerCase().includes(needle))
  }, [wardrobeResult, needle])

  const culture = useMemo(() => {
    const all = projectCultureRecords(cultureResult?.records ?? [], timezone)
    if (!needle) return all
    return all.filter(item => `${item.title} ${item.creator} ${item.body}`.toLocaleLowerCase().includes(needle))
  }, [cultureResult, timezone, needle])

  const gifts = useMemo(() => {
    const all = giftsResult?.records ?? []
    if (!needle) return all
    return all.filter(item => `${item.title} ${String(item.data.user_note ?? '')} ${String(item.data.companion_reaction ?? '')} ${String(item.data.giver_name ?? '')}`.toLocaleLowerCase().includes(needle))
  }, [giftsResult, needle])

  const activeItems = tab === 'residence' ? residences : tab === 'footprints' ? footprints : tab === 'wardrobe' ? wardrobe : tab === 'items' ? culture : gifts
  const activeCount = activeItems.length

  useEffect(() => {
    if (activeItems.length > 0 && !activeItems.some(item => item.id === selectedId)) {
      setSelectedId(activeItems[0].id)
    }
  }, [tab, activeItems, selectedId])

  const residenceById = useMemo(() => new Map(residences.map(r => [r.id, r])), [residences])
  const wardrobeById = useMemo(() => new Map(wardrobe.map(w => [w.id, w])), [wardrobe])

  const currentRole = scope?.roles.find(r => r.id === roleId)
  const protagonist = scope?.roles.find(r => r.kind === 'protagonist') ?? scope?.roles.find(r => r.id === scope.activeRoleId)
  const isCast = Boolean(currentRole && currentRole.kind !== 'protagonist')

  const selectedResidence = tab === 'residence' ? residences.find(r => r.id === selectedId) : undefined
  const selectedFootprint = tab === 'footprints' ? footprints.find(f => f.id === selectedId) : undefined
  const selectedWardrobe = tab === 'wardrobe' ? wardrobe.find(w => w.id === selectedId) : undefined
  const selectedCulture = tab === 'items' ? culture.find(c => c.id === selectedId) : undefined
  const selectedGift = tab === 'gifts' ? gifts.find(g => g.id === selectedId) : undefined

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3" data-testid="companion-space-workbench">
      {/* 单排 5 胶囊 + 搜索 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="空间与收藏视图">
          {([
            { id: 'gifts', label: '礼物', count: giftsResult ? gifts.length : undefined },
            { id: 'wardrobe', label: '衣柜', count: wardrobeResult ? wardrobe.length : undefined },
            { id: 'items', label: '文化角', count: cultureResult ? culture.length : undefined },
            { id: 'residence', label: '家居', count: residenceResult ? residences.length : undefined },
            { id: 'footprints', label: '足迹', count: footprintsResult ? footprints.length : undefined },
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
              placeholder={tab === 'residence' ? '搜索住所、空间或物件' : tab === 'footprints' ? '搜索足迹或目的地' : tab === 'wardrobe' ? '搜索衣物或套装' : tab === 'items' ? '搜索书影音或作品' : '搜索礼物或附言'}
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
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(320px,0.84fr)_minmax(0,1.16fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* 左栏 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto py-2 lg:h-full">
          {loading && activeCount === 0 ? (
            <p className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>正在读取…</p>
          ) : activeCount === 0 ? (
            <div className="p-6">
              <EmptyState
                variant="minimal"
                title={tab === 'residence' ? '暂无家居记录' : tab === 'footprints' ? '暂无足迹记录' : tab === 'wardrobe' ? '暂无衣柜记录' : tab === 'items' ? '暂无文化角记录' : '暂无收到礼物记录'}
                description={query ? '可清除搜索关键词查看全部条目。' : isCast ? `${currentRole?.name}为朋友角色，空间与收藏通常仅主角完整维护。` : ''}
                action={query
                  ? <ActionButton size="sm" onClick={() => setQuery('')}>清除搜索</ActionButton>
                  : isCast && protagonist && protagonist.id !== roleId
                    ? <ActionButton size="sm" onClick={() => onSelectRole(protagonist.id)}>切回主角（{protagonist.name}）</ActionButton>
                    : undefined}
              />
            </div>
          ) : (
            <div className="space-y-3 px-2">
              {tab === 'residence' && (['residence', 'space', 'object', 'unknown'] as const).map((kind) => {
                const group = residences.filter(r => r.kind === kind)
                if (group.length === 0) return null
                return (
                  <div key={kind} className="space-y-0.5">
                    <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      {RESIDENCE_KIND_LABELS[kind]} · {group.length}
                    </div>
                    {group.map(item => (
                      <ListRow key={item.id} selected={selectedId === item.id} label={item.title} onClick={() => setSelectedId(item.id)} />
                    ))}
                  </div>
                )
              })}

              {tab === 'footprints' && (
                <div className="space-y-0.5">
                  {footprints.map(item => (
                    <ListRow
                      key={item.id}
                      selected={selectedId === item.id}
                      label={item.title}
                      meta={item.sortDate || undefined}
                      onClick={() => setSelectedId(item.id)}
                    />
                  ))}
                </div>
              )}

              {tab === 'wardrobe' && (['wear-state', 'outfit', 'garment', 'unknown'] as const).map((kind) => {
                const group = wardrobe.filter(w => w.kind === kind)
                if (group.length === 0) return null
                return (
                  <div key={kind} className="space-y-0.5">
                    <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      {WARDROBE_KIND_LABELS[kind]} · {group.length}
                    </div>
                    {group.map(item => (
                      <ListRow key={item.id} selected={selectedId === item.id} label={item.title} onClick={() => setSelectedId(item.id)} />
                    ))}
                  </div>
                )
              })}

              {tab === 'items' && (['reading', 'film', 'music', 'photography', 'object', 'unknown'] as const).map((type) => {
                const group = culture.filter(c => c.type === type)
                if (group.length === 0) return null
                return (
                  <div key={type} className="space-y-0.5">
                    <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      {CULTURE_TYPE_LABELS[type]} · {group.length}
                    </div>
                    {group.map(item => (
                      <ListRow key={item.id} selected={selectedId === item.id} label={item.title} onClick={() => setSelectedId(item.id)} />
                    ))}
                  </div>
                )
              })}
              {tab === 'gifts' && (
                <div className="space-y-0.5">
                  {gifts.map(item => (
                    <ListRow
                      key={item.id}
                      selected={selectedId === item.id}
                      label={item.title}
                      meta={item.time ? new Intl.DateTimeFormat('zh-CN', { timeZone: timezone, month: '2-digit', day: '2-digit' }).format(item.time) : undefined}
                      onClick={() => setSelectedId(item.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </SurfaceCard>

        {/* 右栏 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
          {selectedResidence ? (
            <ResidenceDetail item={selectedResidence} byId={residenceById} timezone={timezone} />
          ) : selectedFootprint ? (
            <FootprintDetail item={selectedFootprint} timezone={timezone} />
          ) : selectedWardrobe ? (
            <WardrobeDetail item={selectedWardrobe} byId={wardrobeById} timezone={timezone} />
          ) : selectedCulture ? (
            <CultureDetail item={selectedCulture} timezone={timezone} />
          ) : selectedGift ? (
            <GiftDetail record={selectedGift} timezone={timezone} />
          ) : (
            <EmptyState
              variant="minimal"
              title="选择左侧条目查看详情"
              description="点击左侧任意空间、足迹、衣物或收藏查看完整信息。"
            />
          )}
        </SurfaceCard>
      </div>
    </section>
  )
}

function ListRow({
  selected,
  label,
  meta,
  onClick,
}: {
  selected: boolean
  label: string
  meta?: string
  onClick: () => void
}) {
  return (
    <ActionButton
      variant="plain"
      aria-pressed={selected}
      onClick={onClick}
      className="flex !h-auto !min-h-[36px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 px-2.5 py-1.5 text-left"
      style={selected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
    >
      <span
        className="min-w-0 flex-1 truncate text-[13px]"
        style={{ color: selected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: selected ? 500 : 400 }}
      >
        {label}
      </span>
      {meta && (
        <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          {meta}
        </span>
      )}
    </ActionButton>
  )
}

function DetailTable({ fields }: { fields: Array<[string, string]> }) {
  return (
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
  )
}

function RawJsonDetails({ data }: { data: unknown }) {
  return (
    <details className="pt-1">
      <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
        查看原始 JSON
      </summary>
      <pre
        className="mt-2 overflow-auto rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
      >
        {JSON.stringify(data, null, 2)}
      </pre>
    </details>
  )
}

function ResidenceDetail({
  item,
  byId,
  timezone,
}: {
  item: ProjectedResidence
  byId: Map<string, ProjectedResidence>
  timezone: string
}) {
  const payload = evidenceObject(item.record.data.payload)
  const parent = item.parentId ? byId.get(item.parentId) : undefined
  const handled = new Set(['recordType', 'residenceId', 'spaceId', 'displayInHome', 'displayReason', 'originNote', 'description'])
  if (payload.shortName === item.title) handled.add('shortName')
  const fields: Array<[string, string]> = [
    ['名称', item.title],
    ['类别', RESIDENCE_KIND_LABELS[item.kind] ?? item.kind],
    ...(item.kind === 'space' ? [['所属住所', parent?.title || item.parentId || '未归属'] as [string, string]] : []),
    ...(item.kind === 'object' ? [
      ['所在空间', parent?.title || item.parentId || '未归置'] as [string, string],
      ['家居陈列', item.displayInHome === true ? '陈列中' : item.displayInHome === false ? '未陈列' : '未记录'] as [string, string],
      ...(text(payload.displayReason) ? [['展示理由', text(payload.displayReason)] as [string, string]] : []),
      ...(text(payload.originNote) ? [['来源说明', text(payload.originNote)] as [string, string]] : []),
    ] : []),
    ...(item.description ? [['描述', item.description] as [string, string]] : []),
    ...collectExtraFields(payload, handled, timezone),
    ['收录时间', snapshotTime(item.record.data.acquired_at, timezone)],
  ]

  return (
    <article className="space-y-4">
      <DetailTable fields={fields} />
      <RawJsonDetails data={item.record.data} />
    </article>
  )
}

function FootprintDetail({
  item,
  timezone,
}: {
  item: ProjectedFootprint
  timezone: string
}) {
  const payload = evidenceObject(item.record.data.payload)
  const handled = new Set(['recordType', 'status', 'destination', 'start', 'end', 'story', 'stops'])
  const fields: Array<[string, string]> = [
    ['名称', item.title],
    ['状态', item.statusLabel],
    ...(item.destination ? [['目的地', item.destination] as [string, string]] : []),
    ['旅行日期', item.dateLabel],
    ...(item.story ? [['经历记录', item.story] as [string, string]] : []),
    ...collectExtraFields(payload, handled, timezone),
    ['收录时间', snapshotTime(item.record.data.acquired_at, timezone)],
  ]

  return (
    <article className="space-y-4">
      <div>
        <Badge tone={item.group === 'actual' ? 'success' : 'neutral'}>{item.statusLabel}</Badge>
      </div>
      <DetailTable fields={fields} />
      {item.stops.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="m-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            停留记录（{item.stops.length}）
          </h4>
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-0.5 text-[12.5px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {item.stops.map(stop => (
              <li key={stop.key} className="space-y-0.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{stop.name}</span>
                  {stop.date && <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{stop.date}</span>}
                </div>
                <p className="m-0 whitespace-pre-wrap" style={{ color: 'var(--text-secondary)' }}>{stop.story}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <RawJsonDetails data={item.record.data} />
    </article>
  )
}

function WardrobeDetail({
  item,
  byId,
  timezone,
}: {
  item: ProjectedWardrobe
  byId: Map<string, ProjectedWardrobe>
  timezone: string
}) {
  const payload = evidenceObject(item.record.data.payload)
  const handled = new Set(['recordType', 'category', 'outfitVersion', 'description', 'slots'])
  const fields: Array<[string, string]> = [
    ['名称', item.title],
    ['分类', WARDROBE_KIND_LABELS[item.kind] ?? item.kind],
    ...(item.meta ? [['属性', item.meta] as [string, string]] : []),
    ...(item.description ? [['描述', item.description] as [string, string]] : []),
    ...collectExtraFields(payload, handled, timezone),
    ['收录时间', snapshotTime(item.record.data.acquired_at, timezone)],
  ]

  return (
    <article className="space-y-4">
      <DetailTable fields={fields} />
      {item.slots && item.slots.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="m-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            搭配槽位（{item.slots.length}）
          </h4>
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-0.5 text-[12.5px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {item.slots.map(s => {
              const target = byId.get(s.id)
              return (
                <li key={s.slot} className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2">
                  <span style={{ color: 'var(--text-muted)' }}>{s.label}</span>
                  <span style={{ color: 'var(--text-primary)' }}>{target?.title ?? s.id}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <RawJsonDetails data={item.record.data} />
    </article>
  )
}

function CultureDetail({
  item,
  timezone,
}: {
  item: ProjectedCulture
  timezone: string
}) {
  const payload = evidenceObject(item.record.data.payload)
  const handled = new Set(['type', 'author', 'director', 'artist', 'readingStatus', 'watchStatus', 'listeningStatus', 'workStatus', 'detail', 'summary', 'description', 'readingNotes', 'note'])
  const fields: Array<[string, string]> = [
    ['名称', item.title],
    ['类别', CULTURE_TYPE_LABELS[item.type] ?? item.type],
    ...(item.creator ? [['创作者', item.creator] as [string, string]] : []),
    ['状态', item.status],
    ...(item.body ? [['简介', item.body] as [string, string]] : []),
    ...collectExtraFields(payload, handled, timezone),
    ['收录时间', snapshotTime(item.record.data.acquired_at, timezone)],
  ]

  return (
    <article className="space-y-4">
      <DetailTable fields={fields} />
      {item.notes.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="m-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            笔记（{item.notes.length}）
          </h4>
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-0.5 text-[12.5px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {item.notes.map(note => (
              <li key={note.id} className="space-y-1 py-2">
                <p className="m-0 whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>{note.text}</p>
                <p className="m-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{note.at}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <RawJsonDetails data={item.record.data} />
    </article>
  )
}

function GiftDetail({
  record,
  timezone,
}: {
  record: DebugEvidenceRecord
  timezone: string
}) {
  const data = record.data
  const cat = text(data.category)
  const buff = evidenceObject(data.vitals_buff)
  const buffParts = Object.entries(buff)
    .filter(([, v]) => typeof v === 'number' && v !== 0)
    .map(([k, v]) => {
      const label = ({ mood: '情绪', energy: '能量', socialNeed: '社交', social_need: '社交', hunger: '饥饿', sleepiness: '困意' } as Record<string, string>)[k] ?? k
      const num = v as number
      return `${label} ${num > 0 ? `+${num}` : num}`
    })

  const fields: Array<[string, string]> = [
    ['礼物名称', text(data.gift_name) || record.title || '—'],
    ['分类', GIFT_CATEGORY_LABELS[cat] ?? (cat || '其他')],
    ...(text(data.giver_name) ? [['赠送人', text(data.giver_name)] as [string, string]] : []),
    ...(text(data.user_note) ? [['附言', text(data.user_note)] as [string, string]] : []),
    ...(text(data.companion_reaction) ? [['伙伴反应', text(data.companion_reaction)] as [string, string]] : []),
    ...(buffParts.length > 0 ? [['状态加成', buffParts.join(' · ')] as [string, string]] : []),
    ['收到时间', record.time ? evidenceTime(record.time, timezone) : '未记录'],
  ]

  return (
    <article className="space-y-4">
      <DetailTable fields={fields} />
      <RawJsonDetails data={record.data} />
    </article>
  )
}
