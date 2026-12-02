import { useEffect, useState } from 'react'
import { ArrowUpRight, MapPin } from 'lucide-react'
import type { DebugEvidenceResult, DebugEvidenceScope, DebugEvidenceView } from '../../shared/debug-evidence'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { evidenceObject } from './EvidenceSummary'
import { snapshotTime } from './NowStateReading'
import { worldSnapshotIssue } from './world-snapshot'

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const score = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : '—')

/**
 * 「此刻与日程」顶部统一状态摘要卡。
 *
 * 背景：原「此刻」与「当前位置」拆成 2 个 Tab 且各自含上下双卡，将同一条活动与位置信息重复渲染 5 遍。
 * 设计意图：收敛为一张紧致单卡（当前位置 + 当前活动 + 情绪/能量/社交/上次推进 + 快捷跳转），
 *           将时区、差异提示与原始 JSON 收进底部折叠行，消除视觉重复与顶部工程告警。
 * 关键约束：严格只读，不推进生活引擎；当选中朋友角色且无运行态快照时，给出明确中文说明与一键切回主角按钮。
 */
export function CompanionNowBanner({
  roleId,
  scope,
  revision,
  onSelectRole,
  onOpenTraces,
  onOpenView,
}: {
  roleId: string
  scope: DebugEvidenceScope | null
  revision: number
  onSelectRole: (id: string) => void
  onOpenTraces: () => void
  onOpenView: (view: DebugEvidenceView) => void
}) {
  const [result, setResult] = useState<DebugEvidenceResult | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let current = true
    if (!roleId || !window.electronAPI?.debug?.companionEvidenceQuery) {
      setLoading(false)
      return
    }
    setLoading(true)
    window.electronAPI.debug.companionEvidenceQuery({ view: 'now', roleId, limit: 1 })
      .then((data) => { if (current) setResult(data) })
      .catch(() => { if (current) setResult(null) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [roleId, revision])

  const currentRole = scope?.roles.find(r => r.id === roleId)
  const protagonist = scope?.roles.find(r => r.kind === 'protagonist')
    ?? scope?.roles.find(r => r.id === scope.activeRoleId)
  const record = result?.records[0]

  if (loading && !record) {
    return (
      <SurfaceCard padding="sm" className="mb-4">
        <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>正在读取此刻状态…</p>
      </SurfaceCard>
    )
  }

  if (!record) {
    const isCast = currentRole && currentRole.kind !== 'protagonist'
    return (
      <SurfaceCard padding="md" className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
              {isCast
                ? `${currentRole.name}当前为「朋友」角色，未独立运行生活引擎`
                : '当前人物暂无运行态生活快照'}
            </p>
            <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {isCast
                ? '目前仅主角持续运行实时状态、每日日程与生活事件。'
                : '生活引擎推进后会在此显示实时位置、活动与体征。'}
            </p>
          </div>
          {isCast && protagonist && protagonist.id !== roleId && (
            <ActionButton size="sm" onClick={() => onSelectRole(protagonist.id)}>
              切回主角（{protagonist.name}）
            </ActionButton>
          )}
        </div>
      </SurfaceCard>
    )
  }

  const world = evidenceObject(record.data.world)
  const timezone = result?.timezone ?? 'Asia/Shanghai'
  const activity = text(world.currentActivity) || '暂无活动记录'
  const location = text(world.currentLocation) || '未设定'
  const locationDetail = text(world.locationDetail)
  const updated = snapshotTime(world.updatedAt, timezone)
  const lastTick = snapshotTime(record.data.last_tick_at, timezone)
  const pause = record.data.paused_at
  const pauseTime = snapshotTime(pause, timezone)
  const isPaused = pause !== null && pause !== undefined
  const warning = worldSnapshotIssue(record.data.world, record.data.storedWorld)
  const catchupSummary = text(record.data.catchup_summary)

  return (
    <SurfaceCard padding="md" className="mb-4 space-y-3" data-testid="companion-now-banner">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold" style={{ color: 'var(--accent-fg)' }}>
              <MapPin size={13} className="shrink-0" />
              {location}
            </span>
            {locationDetail && (
              <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{locationDetail}</span>
            )}
            {isPaused && (
              <Badge tone="danger">生活推进已暂停{pauseTime !== '未记录' ? ` · ${pauseTime}` : ''}</Badge>
            )}
          </div>
          <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {activity}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <ActionButton variant="plain" size="sm" onClick={onOpenTraces} className="gap-1 text-[12px]">
            <span>生活调用链</span>
            <ArrowUpRight size={13} />
          </ActionButton>
          <ActionButton variant="plain" size="sm" onClick={() => onOpenView('residence')} className="gap-1 text-[12px]">
            <span>家居</span>
            <ArrowUpRight size={13} />
          </ActionButton>
          <ActionButton variant="plain" size="sm" onClick={() => onOpenView('footprints')} className="gap-1 text-[12px]">
            <span>足迹</span>
            <ArrowUpRight size={13} />
          </ActionButton>
        </div>
      </div>

      {/* 紧致体征与推进时间条 */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
        <span>情绪 <strong className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>{score(world.mood)}</strong></span>
        <span>能量 <strong className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>{score(world.energy)}</strong></span>
        <span>社交需求 <strong className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>{score(world.socialNeed)}</strong></span>
        <span style={{ color: 'var(--text-muted)' }}>
          上次推进 <span className="tabular-nums">{lastTick}</span>
        </span>
        {updated !== lastTick && (
          <span style={{ color: 'var(--text-muted)' }}>
            世界更新 <span className="tabular-nums">{updated}</span>
          </span>
        )}
      </div>

      <details className="pt-0.5">
        <summary className="cursor-pointer text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
          诊断详情与原始快照{warning ? '（含解析差异提示）' : ''}
        </summary>
        <div className="mt-2 space-y-2 text-[12px]">
          {warning && (
            <p className="rounded-[var(--radius-sm)] px-2.5 py-1.5" style={{ background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
              {warning}
            </p>
          )}
          {catchupSummary && (
            <p className="rounded-[var(--radius-sm)] px-2.5 py-1.5" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
              补叙摘要：{catchupSummary}
            </p>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-1 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            <span>来源：{record.source}</span>
            <span>时区：{timezone}</span>
            {text(world.timezone) && text(world.timezone) !== timezone && <span>保存时区：{text(world.timezone)}</span>}
          </div>
          <pre
            className="max-h-[260px] overflow-auto rounded-[var(--radius-md)] border px-3 py-2.5 font-mono text-[11.5px] leading-relaxed"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}
          >
            {JSON.stringify(record.data, null, 2)}
          </pre>
        </div>
      </details>
    </SurfaceCard>
  )
}
