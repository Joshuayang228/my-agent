import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { MapPin, Search } from 'lucide-react'
import type { DebugEvidenceRecord, DebugEvidenceResult, DebugEvidenceScope, DebugEvidenceView } from '../../shared/debug-evidence'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { DateField } from '../foundation/DateField'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { evidenceObject, evidenceTime } from './EvidenceSummary'
import { snapshotTime } from './NowStateReading'
import { projectScheduleSlots, type ProjectedScheduleSlot } from './schedule-projection'
import { projectLinkRecords, type ProjectedLink } from './links-projection'

export type LifeWorkbenchTab = 'schedule' | 'recent'

const todayLocalDate = () => {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const currentTimeHHMM = (timezone: string): string => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date())
  } catch {
    const now = new Date()
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  }
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const score = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '—')
const validTime = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && Number.isFinite(new Date(v).getTime())

const EVENT_STATUS_LABELS: Record<string, string> = {
  planned: '已计划',
  published: '已发布',
  cancelled: '已取消',
}

const TARGET_TYPE_LABELS: Record<string, string> = {
  wardrobe: '衣柜穿搭',
  residence: '家居空间',
  space: '家居空间',
  footprint: '足迹地点',
  artifact: '物品收藏',
  photo: '相册照片',
  moment: '社交动态',
  cast: '人物',
  event: '生活事件',
}

const targetTypeLabel = (type: string) => TARGET_TYPE_LABELS[type] ?? (type || '未分类')

/**
 * 统一的「此刻与日程」双栏工作台（对齐「提示词 / 调用链」极简秩序感）。
 *
 * 背景：此前该页顶部叠了 6 层、点击行时单栏裂两栏、把底层 `companion_event_links` 裸露为独立 Tab，
 *       且「今日日程」左栏过窄导致活动正文全被截断成省略号。
 * 设计意图：顶部压缩为单行此刻状态条 + 2 个直觉 Tab（「今日日程」看计划、「生活事件」看实际发生）；
 *           「事件关联」内嵌到「生活事件」右侧详情的「关联资产」区块中，不再单独占一级 Tab；
 *           「今日日程」将共享的主题/日期提至列表顶栏，左栏放宽并允许活动文案完整换行展示。
 * 关键约束：严格只读，不推进生活引擎；点击「此刻快照」在右侧详情区就地展示，绝不在顶部撑开顶飞列表。
 */
export function CompanionLifeWorkbench({
  roleId,
  scope,
  revision,
  initialTab = 'schedule',
  targetId,
  onSelectRole,
  onEvidence,
}: {
  roleId: string
  scope: DebugEvidenceScope | null
  revision: number
  initialTab?: LifeWorkbenchTab
  targetId?: string
  onSelectRole: (id: string) => void
  onOpenTraces?: () => void
  onEvidence: (view: DebugEvidenceView, id: string) => void
}) {
  const [tab, setTab] = useState<LifeWorkbenchTab>(initialTab)
  const [date, setDate] = useState(todayLocalDate)
  const [eventDate, setEventDate] = useState('')
  const [query, setQuery] = useState('')
  const [showNowDetail, setShowNowDetail] = useState(false)

  const [nowResult, setNowResult] = useState<DebugEvidenceResult | null>(null)
  const [scheduleResult, setScheduleResult] = useState<DebugEvidenceResult | null>(null)
  const [eventsResult, setEventsResult] = useState<DebugEvidenceResult | null>(null)
  const [linksResult, setLinksResult] = useState<DebugEvidenceResult | null>(null)
  const [loading, setLoading] = useState(false)

  const [selectedScheduleId, setSelectedScheduleId] = useState('')
  const [selectedEventId, setSelectedEventId] = useState(targetId ?? '')

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    if (targetId) {
      setSelectedEventId(targetId)
      setShowNowDetail(false)
    }
  }, [targetId])

  // 读取此刻状态（轻量单条）
  useEffect(() => {
    let current = true
    const queryApi = window.electronAPI?.debug?.companionEvidenceQuery
    if (!roleId || !queryApi) return
    queryApi({ view: 'now', roleId, limit: 1 })
      .then((res) => { if (current) setNowResult(res) })
      .catch(() => { if (current) setNowResult(null) })
    return () => { current = false }
  }, [roleId, revision])

  // 按当前 Tab 按需读取数据；进入「生活事件」时静默拉取关联记录供右侧详情内嵌展示
  useEffect(() => {
    let current = true
    const queryApi = window.electronAPI?.debug?.companionEvidenceQuery
    if (!roleId || !queryApi) return
    setLoading(true)
    if (tab === 'schedule') {
      queryApi({ view: 'schedule', roleId, date, limit: 20 })
        .then((res) => { if (current) setScheduleResult(res) })
        .catch(() => { /* keep previous snapshot */ })
        .finally(() => { if (current) setLoading(false) })
    } else {
      Promise.all([
        queryApi({ view: 'recent', roleId, ...(eventDate ? { date: eventDate } : {}), limit: 60 }),
        queryApi({ view: 'links', roleId, limit: 120 }).catch(() => null),
      ])
        .then(([eventsRes, linksRes]) => {
          if (!current) return
          setEventsResult(eventsRes)
          if (linksRes) setLinksResult(linksRes)
        })
        .catch(() => { /* keep previous snapshot */ })
        .finally(() => { if (current) setLoading(false) })
    }
    return () => { current = false }
  }, [roleId, revision, tab, date, eventDate])

  const needle = query.trim().toLocaleLowerCase()

  const scheduleSlots = useMemo(() => {
    const projected = projectScheduleSlots(scheduleResult?.records ?? []).slots
    if (!needle) return projected
    return projected.filter(s => `${s.time} ${s.activity} ${s.location}`.toLocaleLowerCase().includes(needle))
  }, [scheduleResult, needle])

  // 生活事件默认过滤掉尚未发生的未来 planned 项，避免和「今日日程」重复
  const historyEvents = useMemo(() => {
    const all = (eventsResult?.records ?? []).filter(r => r.status !== 'planned')
    if (!needle) return all
    return all.filter(r => `${r.title} ${r.body} ${JSON.stringify(r.data)}`.toLocaleLowerCase().includes(needle))
  }, [eventsResult, needle])

  const linksByEventId = useMemo(() => {
    const map = new Map<string, ProjectedLink[]>()
    for (const item of projectLinkRecords(linksResult?.records ?? [])) {
      if (!item.eventId) continue
      const list = map.get(item.eventId) ?? []
      list.push(item)
      map.set(item.eventId, list)
    }
    return map
  }, [linksResult])

  // 自动选中当前 Tab 的首条记录
  useEffect(() => {
    if (tab === 'schedule' && scheduleSlots.length > 0 && !scheduleSlots.some(s => s.id === selectedScheduleId)) {
      setSelectedScheduleId(scheduleSlots[0].id)
    }
  }, [tab, scheduleSlots, selectedScheduleId])

  useEffect(() => {
    if (tab === 'recent' && historyEvents.length > 0 && !historyEvents.some(e => e.id === selectedEventId)) {
      setSelectedEventId(historyEvents[0].id)
    }
  }, [tab, historyEvents, selectedEventId])

  const currentRole = scope?.roles.find(r => r.id === roleId)
  const protagonist = scope?.roles.find(r => r.kind === 'protagonist')
    ?? scope?.roles.find(r => r.id === scope.activeRoleId)
  const isCast = Boolean(currentRole && currentRole.kind !== 'protagonist')

  const nowRecord = nowResult?.records[0]
  const nowWorld = evidenceObject(nowRecord?.data.world)
  const timezone = nowResult?.timezone ?? scheduleResult?.timezone ?? eventsResult?.timezone ?? 'Asia/Shanghai'
  const nowLocation = text(nowWorld.currentLocation) || '未设定'
  const nowActivity = text(nowWorld.currentActivity) || '暂无活动记录'
  const lastTick = snapshotTime(nowRecord?.data.last_tick_at, timezone)
  const isPaused = Boolean(nowRecord && nowRecord.data.paused_at !== null && nowRecord.data.paused_at !== undefined)

  const scheduleTheme = useMemo(() => {
    const firstRecord = scheduleResult?.records[0]
    const payload = evidenceObject(firstRecord?.data.payload)
    return typeof payload.theme === 'string' ? payload.theme.trim() : ''
  }, [scheduleResult])

  const isViewingToday = date === todayLocalDate()
  const nowHHMM = isViewingToday ? currentTimeHHMM(timezone) : ''

  const selectedSlot: ProjectedScheduleSlot | undefined = scheduleSlots.find(s => s.id === selectedScheduleId)
  const selectedEvent: DebugEvidenceRecord | undefined = historyEvents.find(e => e.id === selectedEventId)

  const activeCount = tab === 'schedule' ? scheduleSlots.length : historyEvents.length

  if (!nowRecord && isCast && !loading && activeCount === 0) {
    return (
      <SurfaceCard padding="md">
        <EmptyState
          variant="minimal"
          title={`${currentRole?.name}当前为「朋友」角色，未独立运行生活引擎`}
          description="目前仅主角持续运行实时状态、每日日程与生活事件。"
          action={protagonist && protagonist.id !== roleId
            ? <ActionButton size="sm" onClick={() => onSelectRole(protagonist.id)}>切回主角（{protagonist.name}）</ActionButton>
            : undefined}
        />
      </SurfaceCard>
    )
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3" data-testid="companion-life-workbench">
      {/* 顶行 1：单行极轻此刻状态条 */}
      {nowRecord && (
        <SurfaceCard padding="none" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 text-[13px]">
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold" style={{ color: 'var(--accent-fg)' }}>
              <MapPin size={13} />
              {nowLocation}
            </span>
            <span className="min-w-0 flex-1 truncate" style={{ color: 'var(--text-primary)' }} title={nowActivity}>
              {nowActivity}
            </span>
            {isPaused && <Badge tone="danger">已暂停</Badge>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            <span>情绪 <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{score(nowWorld.mood)}</strong></span>
            <span>能量 <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{score(nowWorld.energy)}</strong></span>
            <span>社交 <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{score(nowWorld.socialNeed)}</strong></span>
            <span className="tabular-nums">{lastTick.replace(/^\d{4}\//, '')}</span>
            <ActionButton
              variant="plain"
              size="sm"
              onClick={() => setShowNowDetail(v => !v)}
              className="!min-h-0 !border-0 px-1.5 py-0.5 text-[12px]"
              style={showNowDetail ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
            >
              {showNowDetail ? '返回列表详情' : '完整状态'}
            </ActionButton>
          </div>
        </SurfaceCard>
      )}

      {/* 顶行 2：2 个直觉 Tab（「今日日程」看计划 / 「生活事件」看实际）+ 紧致筛选 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="此刻与日程视图">
          {([
            { id: 'schedule', label: '今日日程', count: scheduleResult ? scheduleSlots.length : undefined },
            { id: 'recent', label: '已发布日程', count: eventsResult ? historyEvents.length : undefined },
          ] as const).map((item) => {
            const active = tab === item.id
            return (
              <ActionButton
                key={item.id}
                role="tab"
                aria-selected={active}
                size="sm"
                variant="plain"
                onClick={() => {
                  setTab(item.id)
                  setShowNowDetail(false)
                  setQuery('')
                }}
                className="gap-1.5"
                style={active
                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                  : { color: 'var(--text-secondary)' }}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className="tabular-nums text-[11px] opacity-70">{item.count}</span>
                )}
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
              placeholder={tab === 'schedule' ? '搜索活动或地点' : '搜索已发布日程'}
              value={query}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            />
          </label>
          {tab === 'schedule' ? (
            <DateField aria-label="计划日期" value={date} onChange={setDate} />
          ) : (
            <DateField aria-label="事件日期" value={eventDate} onChange={setEventDate} />
          )}
          <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
            共 {activeCount} 项
          </span>
        </div>
      </div>

      {/* 主体：固定左右双栏，左栏足够宽以完整阅读日程文案 */}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(360px,0.95fr)_minmax(0,1.05fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* 左栏：紧致单卡列表 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto py-2 lg:h-full">
          {tab === 'schedule' && scheduleSlots.length > 0 && (
            <div
              className="mx-3 mb-2 flex items-center justify-between gap-2 border-b pb-2 text-[12px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                {scheduleTheme || `${date} 日程计划`}
              </span>
              <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                {date} · {timezone}
              </span>
            </div>
          )}

          {loading && activeCount === 0 ? (
            <p className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>正在读取…</p>
          ) : activeCount === 0 ? (
            <div className="p-6">
              <EmptyState
                variant="minimal"
                title={tab === 'schedule' ? '当天暂无日程计划' : '暂无已发布日程'}
                description={query || eventDate ? '可清除搜索或日期筛选查看全部记录。' : ''}
                action={(query || eventDate) ? <ActionButton size="sm" onClick={() => { setQuery(''); setEventDate('') }}>清除筛选</ActionButton> : undefined}
              />
            </div>
          ) : (
            <div className="space-y-0.5 px-2">
              {tab === 'schedule' && scheduleSlots.map((slot) => {
                const isSelected = !showNowDetail && selectedScheduleId === slot.id
                const isPassed = Boolean(isViewingToday && nowHHMM && /^\d{2}:\d{2}$/.test(slot.time) && slot.time <= nowHHMM)
                return (
                  <ActionButton
                    key={slot.id}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => { setSelectedScheduleId(slot.id); setShowNowDetail(false) }}
                    className="flex !h-auto !min-h-[42px] w-full items-start !justify-between gap-3 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
                      <time className="shrink-0 tabular-nums text-[12px]" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                        {slot.time}
                      </time>
                      <span
                        className="min-w-0 flex-1 whitespace-normal break-words text-[13px] leading-snug"
                        style={{
                          color: isSelected ? 'var(--accent-fg)' : isPassed ? 'var(--text-secondary)' : 'var(--text-primary)',
                          fontWeight: isSelected ? 500 : 400,
                        }}
                      >
                        {slot.activity}
                      </span>
                    </span>
                  </ActionButton>
                )
              })}

              {tab === 'recent' && historyEvents.map((record) => {
                const isSelected = !showNowDetail && selectedEventId === record.id
                const t = record.data.scheduled_at
                const shortTime = validTime(t)
                  ? new Intl.DateTimeFormat('zh-CN', { timeZone: timezone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t)
                  : ''
                return (
                  <ActionButton
                    key={record.id}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => { setSelectedEventId(record.id); setShowNowDetail(false) }}
                    className="flex !h-auto !min-h-[38px] w-full items-center !justify-start gap-2.5 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    {shortTime && (
                      <time className="shrink-0 tabular-nums text-[11.5px]" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                        {shortTime}
                      </time>
                    )}
                    <span
                      className="min-w-0 flex-1 truncate text-[13px]"
                      style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                    >
                      {record.title}
                    </span>
                  </ActionButton>
                )
              })}
            </div>
          )}
        </SurfaceCard>

        {/* 右栏：单卡详情（默认展示首条，或展示此刻快照） */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
          {showNowDetail && nowRecord ? (
            <NowStateDetail
              record={nowRecord}
              roleName={currentRole?.name ?? roleId}
              location={nowLocation}
              activity={nowActivity}
              lastTick={lastTick}
              timezone={timezone}
              isPaused={isPaused}
            />
          ) : tab === 'schedule' && selectedSlot ? (
            <ScheduleSlotDetail
              slot={selectedSlot}
              isPassed={Boolean(isViewingToday && nowHHMM && /^\d{2}:\d{2}$/.test(selectedSlot.time) && selectedSlot.time <= nowHHMM)}
              isToday={isViewingToday}
              onEvidence={onEvidence}
            />
          ) : tab === 'recent' && selectedEvent ? (
            <HistoryEventDetail
              record={selectedEvent}
              timezone={timezone}
              attachedLinks={linksByEventId.get(selectedEvent.id) ?? []}
              onEvidence={onEvidence}
            />
          ) : (
            <EmptyState
              variant="minimal"
              title="选择左侧条目查看详情"
              description="点击左侧任意日程或生活事件查看完整信息。"
            />
          )}
        </SurfaceCard>
      </div>
    </section>
  )
}

function formatStatusTags(raw: unknown): string {
  if (Array.isArray(raw)) {
    const items = raw.map(v => String(v ?? '').trim()).filter(Boolean)
    return items.length > 0 ? items.join('、') : '—'
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const items = parsed.map(v => String(v ?? '').trim()).filter(Boolean)
        return items.length > 0 ? items.join('、') : '—'
      }
    } catch { /* fall through */ }
    return raw.trim()
  }
  return '—'
}

function NowStateDetail({
  record,
  roleName,
  location,
  activity,
  lastTick,
  timezone,
  isPaused,
}: {
  record: DebugEvidenceRecord
  roleName: string
  location: string
  activity: string
  lastTick: string
  timezone: string
  isPaused: boolean
}) {
  const data = record.data
  const world = evidenceObject(data.world)
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '—')
  const timeVal = (v: unknown) => (validTime(v) ? evidenceTime(v, timezone) : '—')

  const fields: Array<[string, string]> = [
    ['角色', `${roleName}（${str(data.role_id)}）`],
    ['所属世界', str(data.universe_id)],
    ['当前地点', location],
    ['地点细节', str(data.location_detail ?? world.locationDetail)],
    ['住所', str(data.home ?? world.home)],
    ['当前活动', activity],
    ['当前处境', str(data.situation ?? world.situation)],
    ['状态标签', formatStatusTags(data.status_tags_json ?? world.statusTags)],
    ['情绪', score(world.mood ?? data.mood)],
    ['能量', score(world.energy ?? data.energy)],
    ['社交需求', score(world.socialNeed ?? data.social_need)],
    ['饥饿', score(world.hunger ?? data.hunger)],
    ['困意', score(world.sleepiness ?? data.sleepiness)],
    ['补推摘要', str(data.catchup_summary ?? world.catchupSummary)],
    ['上次推进', lastTick],
    ['最后更新', timeVal(data.updated_at)],
    ['暂停时间', timeVal(data.paused_at)],
    ['时区', timezone],
    ['状态版本', score(data.version)],
    ['最近事件 ID', str(data.last_event_id)],
  ]

  return (
    <article className="space-y-4">
      <div className="flex items-center gap-2">
        <Badge tone={isPaused ? 'danger' : 'success'}>{isPaused ? '已暂停' : '运行中'}</Badge>
        <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>此刻完整状态</span>
      </div>

      <dl
        className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1 text-[12.5px]"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
      >
        {fields.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[100px_minmax(0,1fr)] gap-3 py-2">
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

function ScheduleSlotDetail({
  slot,
  isPassed,
  isToday,
  onEvidence,
}: {
  slot: ProjectedScheduleSlot
  isPassed: boolean
  isToday: boolean
  onEvidence: (view: DebugEvidenceView, id: string) => void
}) {
  const slotObj = evidenceObject(slot.slot)
  const fields: Array<[string, string]> = [
    ['计划时段', slot.time],
    ['活动内容', slot.activity || '未记录'],
    ['地点', slot.location || '未记录'],
    ...(typeof slotObj.mood === 'string' && slotObj.mood ? [['情绪', slotObj.mood] as [string, string]] : []),
    ...(isToday ? [['当前进度', isPassed ? '计划时间已过（实际执行见「已发布日程」）' : '尚未到达计划时段'] as [string, string]] : []),
  ]
  return (
    <article className="space-y-4">
      {isToday && (
        <div>
          <Badge tone={isPassed ? 'neutral' : 'accent'}>{isPassed ? '时间已过' : '待到时段'}</Badge>
        </div>
      )}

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

      {slot.record.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {slot.record.links.map(link => (
            <ActionButton key={`${link.view}:${link.id}`} size="sm" variant="plain" onClick={() => onEvidence(link.view, link.id)}>
              {link.label} ↗
            </ActionButton>
          ))}
        </div>
      )}

      <details className="pt-1">
        <summary className="cursor-pointer text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          查看原始时段 JSON
        </summary>
        <pre
          className="mt-2 overflow-auto rounded-[var(--radius-md)] border px-3.5 py-3 font-mono text-[12px] leading-relaxed"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
        >
          {JSON.stringify(slot.slot, null, 2)}
        </pre>
      </details>
    </article>
  )
}

function HistoryEventDetail({
  record,
  timezone,
  attachedLinks,
  onEvidence,
}: {
  record: DebugEvidenceRecord
  timezone: string
  attachedLinks: ProjectedLink[]
  onEvidence: (view: DebugEvidenceView, id: string) => void
}) {
  const payload = evidenceObject(record.data.payload)
  const loc = typeof payload.location === 'string' && payload.location ? payload.location : '未记录'
  const mood = typeof payload.mood === 'string' && payload.mood ? payload.mood : ''
  const activity = typeof payload.activity === 'string' && payload.activity ? payload.activity : ''
  const statusLabel = EVENT_STATUS_LABELS[record.status] ?? (record.status || '未记录')
  const scheduledTime = validTime(record.data.scheduled_at) ? evidenceTime(record.data.scheduled_at, timezone) : '未记录'
  const primaryText = record.body || activity || record.title || '未记录'

  const fields: Array<[string, string]> = [
    ['发生时间', scheduledTime],
    ['活动内容', primaryText],
    ['地点', loc],
    ...(mood ? [['当时情绪', mood] as [string, string]] : []),
    ['状态', statusLabel],
  ]

  return (
    <article className="space-y-4">
      <div>
        <Badge tone={record.status === 'published' ? 'success' : 'neutral'}>{statusLabel}</Badge>
      </div>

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

      {/* 原「事件关联」收敛为本条事件的关联资产区块 */}
      {attachedLinks.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="m-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            关联资产（{attachedLinks.length}）
          </h4>
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3 py-0.5"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {attachedLinks.map(item => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2 text-[12.5px]">
                <span className="min-w-0 truncate" style={{ color: 'var(--text-primary)' }}>{item.title}</span>
                <span className="shrink-0 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {targetTypeLabel(item.targetType)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {record.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {record.links.map(link => (
            <ActionButton key={`${link.view}:${link.id}`} size="sm" variant="plain" onClick={() => onEvidence(link.view, link.id)}>
              {link.label} ↗
            </ActionButton>
          ))}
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
          {JSON.stringify(record.data, null, 2)}
        </pre>
      </details>
    </article>
  )
}
