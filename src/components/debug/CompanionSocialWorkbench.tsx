import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Search } from 'lucide-react'
import type { DebugEvidenceRecord, DebugEvidenceResult, DebugEvidenceScope, DebugEvidenceView } from '../../shared/debug-evidence'
import type { ProactiveEvidenceRecord, ProactiveEvidenceResult } from '../../shared/proactive-evidence'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { DateField } from '../foundation/DateField'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { evidenceObject, evidenceTime } from './EvidenceSummary'
import { collectExtraFields } from './debug-field-format'
import { projectMomentRecords, type ProjectedMoment } from './moments-projection'
import { projectRelationRecords, type ProjectedRelation } from './relations-projection'

export type SocialWorkbenchTab = 'moments' | 'diary' | 'relations' | 'proactive'

const THOUGHT_TYPE_LABELS: Record<string, string> = {
  general: '日常随记',
  reflection: '夜间感悟',
  nightly_reflection: '夜间反思',
  daily_diary: '日常日记',
  morning_thought: '晨间随想',
  moment_thought: '动态随感',
  after_chat: '聊后随记',
  epiphany: '顿悟',
  gratitude: '感谢',
  worry: '牵挂',
  dream: '梦境',
}

const PROACTIVE_STATUS_LABELS: Record<string, { label: string; tone: 'success' | 'neutral' | 'danger' | 'accent' }> = {
  presented: { label: '已展示', tone: 'success' },
  dispatched: { label: '已派发', tone: 'accent' },
  reserved: { label: '已预留', tone: 'neutral' },
  skipped: { label: '已跳过', tone: 'neutral' },
  failed: { label: '发送失败', tone: 'danger' },
  unconfirmed: { label: '未确认', tone: 'danger' },
}

const PROACTIVE_REASON_LABELS: Record<string, string> = {
  ok: '正常发送',
  disabled: '功能已关闭',
  muted: '已静音',
  'quiet-hours': '免打扰时段',
  'already-today': '今日已发送过',
  'no-fresh-moment': '暂无新鲜动态',
  'no-window': '无可用窗口',
  'send-failed': '投递失败',
  'receipt-timeout': '回执超时',
  'process-restarted': '进程已重启',
  'role-inactive': '角色未激活',
  'reservation-save-failed': '预留写入失败',
}

const RELATION_TYPE_LABELS: Record<string, string> = {
  crew: '伙伴',
  friend: '朋友',
  family: '家人',
  rival: '对手',
  mentor: '导师',
  colleague: '同事',
  acquaintance: '熟人',
}

const formatShortTime = (ms: number | undefined, timezone: string) => {
  if (!ms || !Number.isFinite(ms)) return ''
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: timezone,
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(ms)
  } catch {
    return ''
  }
}

/**
 * 统一的「社交与动态」双栏工作台（对齐「此刻与日程 / 提示词」极简秩序感）。
 *
 * 背景：原先朋友圈、通讯录、主动消息分别使用三套碎片布局，存在顶部多层堆叠、点行突然裂栏与大量免责声明。
 * 设计意图：收拢为单排 3 胶囊（「朋友圈 / 通讯录 / 主动消息」）+ 固定 1440px 左右双栏；
 *           左栏极简只读列表，右栏直接展示中文结构化字段、互动/共同经历与可展开纯原始 JSON。
 * 关键约束：严格只读，不发送问候、不改写互动或关系；非主角无动态时给出切回主角入口。
 */
export function CompanionSocialWorkbench({
  roleId,
  scope,
  revision,
  initialTab = 'moments',
  targetId,
  onSelectRole,
  onEvidence,
}: {
  roleId: string
  scope: DebugEvidenceScope | null
  revision: number
  initialTab?: SocialWorkbenchTab
  targetId?: string
  onSelectRole: (id: string) => void
  onEvidence: (view: DebugEvidenceView, id: string) => void
}) {
  const [tab, setTab] = useState<SocialWorkbenchTab>(initialTab)
  const [query, setQuery] = useState('')
  const [date, setDate] = useState('')
  const [loading, setLoading] = useState(false)

  const [momentsResult, setMomentsResult] = useState<DebugEvidenceResult | null>(null)
  const [diaryResult, setDiaryResult] = useState<DebugEvidenceResult | null>(null)
  const [relationsResult, setRelationsResult] = useState<DebugEvidenceResult | null>(null)
  const [proactiveResult, setProactiveResult] = useState<ProactiveEvidenceResult | null>(null)

  const [selectedMomentId, setSelectedMomentId] = useState(targetId ?? '')
  const [selectedDiaryId, setSelectedDiaryId] = useState(targetId ?? '')
  const [selectedRelationId, setSelectedRelationId] = useState(targetId ?? '')
  const [selectedProactiveId, setSelectedProactiveId] = useState(targetId ?? '')

  useEffect(() => { setTab(initialTab) }, [initialTab])

  useEffect(() => {
    if (!targetId) return
    if (tab === 'moments') setSelectedMomentId(targetId)
    else if (tab === 'diary') setSelectedDiaryId(targetId)
    else if (tab === 'relations') setSelectedRelationId(targetId)
    else setSelectedProactiveId(targetId)
  }, [targetId, tab])

  useEffect(() => {
    let current = true
    if (!roleId) return
    setLoading(true)
    if (tab === 'proactive') {
      const api = window.electronAPI?.companion?.proactiveEvidenceQuery
      if (!api) { setLoading(false); return }
      api({ roleId, ...(date ? { date } : {}), limit: 60 })
        .then((res) => { if (current) setProactiveResult(res) })
        .catch(() => { /* keep previous snapshot */ })
        .finally(() => { if (current) setLoading(false) })
    } else {
      const api = window.electronAPI?.debug?.companionEvidenceQuery
      if (!api) { setLoading(false); return }
      api({ view: tab, roleId, ...((tab === 'moments' || tab === 'diary') && date ? { date } : {}), limit: 60 })
        .then((res) => {
          if (!current) return
          if (tab === 'moments') setMomentsResult(res)
          else if (tab === 'diary') setDiaryResult(res)
          else setRelationsResult(res)
        })
        .catch(() => { /* keep previous snapshot */ })
        .finally(() => { if (current) setLoading(false) })
    }
    return () => { current = false }
  }, [roleId, revision, tab, date])

  const timezone = momentsResult?.timezone ?? diaryResult?.timezone ?? relationsResult?.timezone ?? 'Asia/Shanghai'
  const needle = query.trim().toLocaleLowerCase()

  const moments = useMemo(() => {
    const all = projectMomentRecords(momentsResult?.records ?? [], timezone)
    if (!needle) return all
    return all.filter(item => `${item.text} ${item.location} ${item.publishedAt}`.toLocaleLowerCase().includes(needle))
  }, [momentsResult, timezone, needle])

  const diaries = useMemo(() => {
    const all = diaryResult?.records ?? []
    if (!needle) return all
    return all.filter(item => `${item.title} ${item.body} ${String(item.data.location ?? '')} ${String(item.data.mood ?? '')}`.toLocaleLowerCase().includes(needle))
  }, [diaryResult, needle])

  const relations = useMemo(() => {
    const all = projectRelationRecords(relationsResult?.records ?? [], timezone)
    if (!needle) return all
    return all.filter(item =>
      `${item.name} ${item.personId} ${item.edges.map(e => `${e.type} ${e.note}`).join(' ')}`
        .toLocaleLowerCase()
        .includes(needle),
    )
  }, [relationsResult, timezone, needle])

  const proactiveRecords = useMemo(() => {
    const all = proactiveResult?.records ?? []
    if (!needle) return all
    return all.filter(item => {
      const statusText = PROACTIVE_STATUS_LABELS[item.status]?.label ?? item.status
      const reasonText = PROACTIVE_REASON_LABELS[item.reason] ?? item.reason
      return `${statusText} ${reasonText} ${item.localDay} ${item.momentId ?? ''}`.toLocaleLowerCase().includes(needle)
    })
  }, [proactiveResult, needle])

  useEffect(() => {
    if (tab === 'moments' && moments.length > 0 && !moments.some(m => m.id === selectedMomentId)) {
      setSelectedMomentId(moments[0].id)
    }
  }, [tab, moments, selectedMomentId])

  useEffect(() => {
    if (tab === 'diary' && diaries.length > 0 && !diaries.some(d => d.id === selectedDiaryId)) {
      setSelectedDiaryId(diaries[0].id)
    }
  }, [tab, diaries, selectedDiaryId])

  useEffect(() => {
    if (tab === 'relations' && relations.length > 0 && !relations.some(r => r.id === selectedRelationId)) {
      setSelectedRelationId(relations[0].id)
    }
  }, [tab, relations, selectedRelationId])

  useEffect(() => {
    if (tab === 'proactive' && proactiveRecords.length > 0 && !proactiveRecords.some(p => p.id === selectedProactiveId)) {
      setSelectedProactiveId(proactiveRecords[0].id)
    }
  }, [tab, proactiveRecords, selectedProactiveId])

  const currentRole = scope?.roles.find(r => r.id === roleId)
  const protagonist = scope?.roles.find(r => r.kind === 'protagonist') ?? scope?.roles.find(r => r.id === scope.activeRoleId)
  const isCast = Boolean(currentRole && currentRole.kind !== 'protagonist')

  const activeCount = tab === 'moments' ? moments.length : tab === 'diary' ? diaries.length : tab === 'relations' ? relations.length : proactiveRecords.length
  const selectedMoment = moments.find(m => m.id === selectedMomentId)
  const selectedDiary = diaries.find(d => d.id === selectedDiaryId)
  const selectedRelation = relations.find(r => r.id === selectedRelationId)
  const selectedProactive = proactiveRecords.find(p => p.id === selectedProactiveId)

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3" data-testid="companion-social-workbench">
      {/* 单排胶囊 + 紧致筛选 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="社交与动态视图">
          {([
            { id: 'moments', label: '朋友圈', count: momentsResult ? moments.length : undefined },
            { id: 'diary', label: '日记', count: diaryResult ? diaries.length : undefined },
            { id: 'relations', label: '通讯录', count: relationsResult ? relations.length : undefined },
            { id: 'proactive', label: '主动消息', count: proactiveResult ? proactiveRecords.length : undefined },
          ] as const).map((item) => {
            const active = tab === item.id
            return (
              <ActionButton
                key={item.id}
                role="tab"
                aria-selected={active}
                size="sm"
                variant="plain"
                onClick={() => { setTab(item.id); setQuery(''); setDate('') }}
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
              placeholder={tab === 'moments' ? '搜索动态正文或地点' : tab === 'diary' ? '搜索日记标题或正文' : tab === 'relations' ? '搜索人物或关系' : '搜索状态或原因'}
              value={query}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            />
          </label>
          {(tab === 'moments' || tab === 'diary' || tab === 'proactive') && (
            <DateField aria-label="按日期筛选" value={date} onChange={setDate} />
          )}
          <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
            共 {activeCount} 项
          </span>
        </div>
      </div>

      {/* 固定 1440px 左右双栏 */}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(340px,0.9fr)_minmax(0,1.1fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* 左栏 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto py-2 lg:h-full">
          {loading && activeCount === 0 ? (
            <p className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>正在读取…</p>
          ) : activeCount === 0 ? (
            <div className="p-6">
              <EmptyState
                variant="minimal"
                title={tab === 'moments' ? '暂无已发布朋友圈' : tab === 'diary' ? '暂无日记记录' : tab === 'relations' ? '暂无通讯录人物' : '暂无主动消息记录'}
                description={query || date ? '可清除搜索或日期筛选查看全部记录。' : isCast ? `${currentRole?.name}为朋友角色，通常仅主角持续产出动态与主动消息。` : ''}
                action={query || date
                  ? <ActionButton size="sm" onClick={() => { setQuery(''); setDate('') }}>清除筛选</ActionButton>
                  : isCast && protagonist && protagonist.id !== roleId
                    ? <ActionButton size="sm" onClick={() => onSelectRole(protagonist.id)}>切回主角（{protagonist.name}）</ActionButton>
                    : undefined}
              />
            </div>
          ) : (
            <div className="space-y-0.5 px-2">
              {tab === 'moments' && moments.map((item) => {
                const isSelected = selectedMomentId === item.id
                const shortTime = formatShortTime(item.sortTime || undefined, timezone)
                return (
                  <ActionButton
                    key={item.id}
                    data-moment-id={item.id}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedMomentId(item.id)}
                    className="flex !h-auto !min-h-[42px] w-full items-start !justify-start gap-2.5 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    {shortTime && (
                      <time className="shrink-0 pt-0.5 tabular-nums text-[11.5px]" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                        {shortTime}
                      </time>
                    )}
                    <span
                      className="line-clamp-2 min-w-0 flex-1 whitespace-normal break-words text-[13px] leading-snug"
                      style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                    >
                      {item.text || '动态正文为空'}
                    </span>
                  </ActionButton>
                )
              })}

              {tab === 'diary' && diaries.map((item) => {
                const isSelected = selectedDiaryId === item.id
                const shortTime = formatShortTime(item.time ?? undefined, timezone)
                return (
                  <ActionButton
                    key={item.id}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedDiaryId(item.id)}
                    className="flex !h-auto !min-h-[40px] w-full items-start !justify-start gap-2.5 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    {shortTime && (
                      <time className="shrink-0 pt-0.5 tabular-nums text-[11.5px]" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                        {shortTime}
                      </time>
                    )}
                    <span
                      className="line-clamp-2 min-w-0 flex-1 whitespace-normal break-words text-[13px] leading-snug"
                      style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                    >
                      {item.title || item.body || '未命名日记'}
                    </span>
                  </ActionButton>
                )
              })}

              {tab === 'relations' && relations.map((item) => {
                const isSelected = selectedRelationId === item.id
                const relType = item.edges[0]?.type
                const relLabel = relType ? (RELATION_TYPE_LABELS[relType] ?? relType) : ''
                return (
                  <ActionButton
                    key={item.id}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedRelationId(item.id)}
                    className="flex !h-auto !min-h-[38px] w-full items-center !justify-between gap-2 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    <span
                      className="min-w-0 flex-1 truncate text-[13px]"
                      style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                    >
                      {item.name}
                    </span>
                    {relLabel && (
                      <span className="shrink-0 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {relLabel}
                      </span>
                    )}
                  </ActionButton>
                )
              })}

              {tab === 'proactive' && proactiveRecords.map((item) => {
                const isSelected = selectedProactiveId === item.id
                const meta = PROACTIVE_STATUS_LABELS[item.status] ?? { label: item.status, tone: 'neutral' as const }
                const reasonText = PROACTIVE_REASON_LABELS[item.reason] ?? item.reason
                return (
                  <ActionButton
                    key={item.id}
                    variant="plain"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedProactiveId(item.id)}
                    className="flex !h-auto !min-h-[38px] w-full items-center !justify-between gap-2.5 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                    style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                  >
                    <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
                      <time className="shrink-0 tabular-nums text-[11.5px]" style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
                        {formatShortTime(item.occurredAt, timezone) || item.localDay}
                      </time>
                      <span
                        className="min-w-0 flex-1 truncate text-[13px]"
                        style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                      >
                        {reasonText}
                      </span>
                    </span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </ActionButton>
                )
              })}
            </div>
          )}
        </SurfaceCard>

        {/* 右栏 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
          {tab === 'moments' && selectedMoment ? (
            <MomentDetail item={selectedMoment} timezone={timezone} />
          ) : tab === 'diary' && selectedDiary ? (
            <DiaryDetail record={selectedDiary} timezone={timezone} />
          ) : tab === 'relations' && selectedRelation ? (
            <RelationDetail item={selectedRelation} onEvidence={onEvidence} />
          ) : tab === 'proactive' && selectedProactive ? (
            <ProactiveDetail
              item={selectedProactive}
              timezone={timezone}
              onOpenMoment={(id) => {
                setTab('moments')
                setSelectedMomentId(id)
                requestAnimationFrame(() => {
                  document.querySelector(`[data-moment-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                })
              }}
            />
          ) : (
            <EmptyState
              variant="minimal"
              title="选择左侧条目查看详情"
              description="点击左侧任意动态、联系人或主动消息查看完整内容。"
            />
          )}
        </SurfaceCard>
      </div>
    </section>
  )
}

function MomentDetail({
  item,
  timezone,
}: {
  item: ProjectedMoment
  timezone: string
}) {
  const meta = evidenceObject(item.record.data.meta)
  const extraMeta = collectExtraFields(meta, new Set(['location', 'interactions']), timezone)
  const fields: Array<[string, string]> = [
    ['发布时间', item.publishedAt],
    ['动态正文', item.text || '—'],
    ['地点', item.location || '未记录'],
    ...extraMeta,
  ]
  const totalInteractions = item.cast.length + (item.userInteractions?.length ?? 0)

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

      {totalInteractions > 0 && (
        <section className="space-y-1.5">
          <h4 className="m-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            互动记录（{totalInteractions}）
          </h4>
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-0.5 text-[12.5px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {item.cast.map((c, idx) => (
              <li key={`cast:${idx}`} className="py-2">
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{c.castName || c.castId}</span>
                <span className="ml-1.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {c.kind === 'coframe' ? '同框' : '评论'}
                </span>
                {c.text && <p className="m-0 mt-1 whitespace-pre-wrap" style={{ color: 'var(--text-secondary)' }}>{c.text}</p>}
              </li>
            ))}
            {(item.userInteractions ?? []).map((u, idx) => (
              <li key={`user:${idx}`} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{u.actor}</span>
                    <span className="ml-1.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{u.kind}</span>
                  </span>
                  <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>{u.at}</span>
                </div>
                {u.text && <p className="m-0 mt-1 whitespace-pre-wrap" style={{ color: 'var(--text-secondary)' }}>{u.text}</p>}
              </li>
            ))}
          </ul>
        </section>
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

function DiaryDetail({
  record,
  timezone,
}: {
  record: DebugEvidenceRecord
  timezone: string
}) {
  const data = record.data
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '')
  const thoughtType = str(data.thought_type)
  const content = str(data.content) || record.body
  const fields: Array<[string, string]> = [
    ['标题', str(data.title) || record.title || '—'],
    ...(content ? [['正文', content] as [string, string]] : []),
    ['时间', record.time ? evidenceTime(record.time, timezone) : '未记录'],
    ...(thoughtType ? [['类型', THOUGHT_TYPE_LABELS[thoughtType] ?? thoughtType] as [string, string]] : []),
    ...(str(data.mood) ? [['情绪', str(data.mood)] as [string, string]] : []),
    ...(str(data.weather) ? [['天气', str(data.weather)] as [string, string]] : []),
    ...(str(data.location) ? [['地点', str(data.location)] as [string, string]] : []),
    ...(str(data.activity) ? [['当时活动', str(data.activity)] as [string, string]] : []),
    ...(str(data.epiphany) ? [['领悟', str(data.epiphany)] as [string, string]] : []),
    ...(data.is_favorite ? [['收藏', '已收藏'] as [string, string]] : []),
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
            <dd className="min-w-0 whitespace-pre-wrap break-words leading-relaxed" style={{ color: 'var(--text-primary)' }}>{v}</dd>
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

function RelationDetail({
  item,
  onEvidence,
}: {
  item: ProjectedRelation
  onEvidence: (view: DebugEvidenceView, id: string) => void
}) {
  const edgeLines = item.edges.map(e => {
    const label = RELATION_TYPE_LABELS[e.type] ?? e.type
    return e.note ? `${label}：${e.note}` : label
  })
  const fields: Array<[string, string]> = [
    ['人物名称', `${item.name}（${item.personId}）`],
    ['关系说明', edgeLines.join('\n') || '未记录'],
    ['共同经历数', item.experiences ? `${item.experiences.length} 条` : '0 条'],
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

      {item.experiences && item.experiences.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="m-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
            共同经历（{item.experiences.length}）
          </h4>
          <ul
            className="m-0 list-none divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-0.5 text-[12.5px]"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
          >
            {item.experiences.map((exp, idx) => (
              <li key={exp.id ?? idx} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="m-0" style={{ color: 'var(--text-primary)' }}>{exp.title}</p>
                  <p className="m-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    {exp.at}{exp.location ? ` · ${exp.location}` : ''}
                  </p>
                </div>
                {exp.id && (
                  <ActionButton size="sm" variant="plain" onClick={() => onEvidence('recent', exp.id!)}>
                    查看 ↗
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </section>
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

function ProactiveDetail({
  item,
  timezone,
  onOpenMoment,
}: {
  item: ProactiveEvidenceRecord
  timezone: string
  onOpenMoment: (id: string) => void
}) {
  const meta = PROACTIVE_STATUS_LABELS[item.status] ?? { label: item.status, tone: 'neutral' as const }
  const showMomentLink = Boolean(item.momentId && item.status !== 'skipped')
  const fields: Array<[string, string]> = [
    ['状态', meta.label],
    ['原因', PROACTIVE_REASON_LABELS[item.reason] ?? item.reason],
    ['触发时间', evidenceTime(item.occurredAt, timezone)],
    ['更新时间', evidenceTime(item.updatedAt, timezone)],
    ['日期', item.localDay],
    ['检查次数', String(item.checks)],
    ['投递统计', `目标 ${item.recipientCount} · 成功 ${item.sentCount} · 失败 ${item.failedCount}`],
    ...(showMomentLink ? [['关联动态 ID', item.momentId!] as [string, string]] : []),
  ]

  return (
    <article className="space-y-4">
      <div>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>

      <dl
        className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border px-3.5 py-1 text-[12.5px]"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
      >
        {fields.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2">
            <dt style={{ color: 'var(--text-muted)' }}>{k}</dt>
            <dd className="min-w-0 break-words" style={{ color: 'var(--text-primary)' }}>{v}</dd>
          </div>
        ))}
      </dl>

      {showMomentLink && (
        <div>
          <ActionButton size="sm" variant="plain" onClick={() => onOpenMoment(item.momentId!)}>
            查看关联朋友圈 ↗
          </ActionButton>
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
          {JSON.stringify(item, null, 2)}
        </pre>
      </details>
    </article>
  )
}
