import { useEffect, useRef, useState } from 'react'
import type { DebugEvidenceRecord, DebugEvidenceResult, DebugEvidenceQuery, DebugEvidenceScope } from '../../shared/types'
import { EmptyState } from '../foundation/EmptyState'
import { ScheduleEvidenceContent } from './ScheduleEvidenceContent'
import { LifeEventEvidenceContent } from './LifeEventEvidenceContent'
import { NowEvidenceContent } from './NowEvidenceContent'
import { CharacterEvidenceContent } from './CharacterEvidenceContent'
import { LocationEvidenceContent } from './LocationEvidenceContent'
import { LinksEvidenceContent } from './LinksEvidenceContent'
import { ProfileEvidenceContent } from './ProfileEvidenceContent'
import { MemoryEvidenceContent } from './MemoryEvidenceContent'
import { CultureEvidenceContent } from './CultureEvidenceContent'
import { WardrobeEvidenceContent } from './WardrobeEvidenceContent'
import { ProactiveEvidenceContent } from './ProactiveEvidenceContent'
import { RelationsEvidenceContent } from './RelationsEvidenceContent'
import { MomentsEvidenceContent } from './MomentsEvidenceContent'
import { GrowthEvidenceContent } from './GrowthEvidenceContent'
import { FootprintsEvidenceContent } from './FootprintsEvidenceContent'
import { ResidenceEvidenceContent } from './ResidenceEvidenceContent'

/** 背景：领域事实默认需要直接阅读，原始结构和标识不应占据第一屏。
 * 意图：时段、世界、资料、家居及旅行按各自专用视图渲染；完整脱敏记录在详情保留。
 * 约束：只调用有界只读接口；迟到响应不越过人物/日期范围，刷新失败保留旧证据，分页不清空已有页。
 */
export function CompanionEvidencePanel({ view, roleId, revision, targetId, onEvidence, scope, onRoleChange, onOpenTraces, onAsset }: { onAsset: (key: string) => void; onOpenTraces: () => void; view: DebugEvidenceQuery['view']; roleId: string; scope?: DebugEvidenceScope | null; onRoleChange?: (id: string) => void; revision: number; targetId?: string; onEvidence: (view: DebugEvidenceQuery['view'], id: string) => void }) {
  const [date, setDate] = useState(view === 'schedule' && !targetId ? new Date().toLocaleDateString('sv-SE') : '')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<DebugEvidenceResult | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [cursor, setCursor] = useState<string | undefined>()
  const [reload, setReload] = useState(0)
  const recordsRef = useRef<DebugEvidenceRecord[]>([])
  const pageCursors = useRef<Array<string | undefined>>([])
  const lastRevision = useRef({ revision, reload })
  useEffect(() => {
    let current = true
    setLoading(true); setError('')
    if (view === 'schedule' && !date && !targetId) { setLoading(false); return }
    if (!window.electronAPI?.debug?.companionEvidenceQuery) { setLoading(false); setError('此页面需要桌面应用的诊断接口'); return }
    const refreshing = lastRevision.current.revision !== revision || lastRevision.current.reload !== reload
    const requestedCursors = refreshing && pageCursors.current.length ? pageCursors.current : [cursor]
    // 背景：刷新第二页曾先清游标，失败后混入旧页；意图：整份快照读取成功才替换。
    // 约束：分页游标只沿用当前范围；任意页失败均保留原结果，不提交半份刷新。
    const read = async () => {
      let next: DebugEvidenceResult | null = null
      const records: DebugEvidenceRecord[] = []
      for (const pageCursor of requestedCursors) {
        const response = await window.electronAPI.debug.companionEvidenceQuery({ view, roleId, date: date || undefined, cursor: pageCursor, recordId: targetId })
        next = response; records.push(...response.records)
      }
      return { ...next!, records }
    }
    read().then(next => {
      if (!current) return
      const records = (!refreshing && cursor ? [...recordsRef.current, ...next.records] : next.records).filter((entry, index, entries) => entries.findIndex(other => other.id === entry.id && other.source === entry.source) === index)
      pageCursors.current = refreshing ? [...requestedCursors] : [...new Set([...pageCursors.current, cursor])]
      lastRevision.current = { revision, reload }
      recordsRef.current = records; setResult({ ...next, records })
    }).catch(() => { if (current) setError('证据读取失败；刷新时保留上次成功结果') }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [view, roleId, date, cursor, revision, reload, targetId])
  // 背景：清除搜索也会提交原日期，清空结果却不改变 effect 依赖会让页面永久空白。
  // 意图：日期范围未变时保留已读快照；约束：真实日期变化仍清空旧页与游标，不能混合范围。
  const changeDate = (value: string) => { if (value === date) return; setDate(value); setCursor(undefined); setResult(null); recordsRef.current = []; pageCursors.current = [] }
  if (view === 'schedule') return <ScheduleEvidenceContent key={`${roleId}:${date}:${targetId ?? ''}`} result={result} loading={loading} error={error} date={date} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onDateChange={changeDate} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onEvidence={onEvidence} />
  if (view === 'residence') return <ResidenceEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'memories') return <MemoryEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'profile') return <ProfileEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'links') return <LinksEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} date={date} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onDateChange={changeDate} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'items') return <CultureEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'wardrobe') return <WardrobeEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'proactive') return <ProactiveEvidenceContent result={result} loading={loading} error={error} onRetry={() => setReload(value => value + 1)} onMoments={() => onEvidence('moments', '')} />
  if (view === 'relations') return <RelationsEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onEvidence={onEvidence} />
  if (view === 'moments') return <MomentsEvidenceContent key={`${roleId}:${date}:${targetId ?? ''}`} result={result} loading={loading} error={error} date={date} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onDateChange={changeDate} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'growth') return <GrowthEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'footprints') return <FootprintsEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  if (view === 'location') return <LocationEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} roleId={roleId} scope={scope} targetId={targetId} revision={revision} onRoleChange={onRoleChange} onRetry={() => setReload(value => value + 1)} onEvidence={onEvidence} onAsset={onAsset} />
  if (view === 'character') return <CharacterEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} roleId={roleId} scope={scope} targetId={targetId} revision={revision} onRoleChange={onRoleChange} onRetry={() => setReload(value => value + 1)} onEvidence={onEvidence} onAsset={onAsset} />
  if (view === 'now') return <NowEvidenceContent key={`${roleId}:${targetId ?? ''}`} result={result} loading={loading} error={error} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onRetry={() => setReload(value => value + 1)} onEvidence={onEvidence} />
  if (view === 'recent' || view === 'activity') return <LifeEventEvidenceContent view={view} onPage={page => page === 'traces' ? onOpenTraces() : onEvidence('growth', '')} key={`${roleId}:${date}:${targetId ?? ''}`} result={result} loading={loading} error={error} date={date} query={query} roleId={roleId} scope={scope} targetId={targetId} onRoleChange={onRoleChange} onDateChange={changeDate} onQueryChange={setQuery} onRetry={() => setReload(value => value + 1)} onNext={() => setCursor(result?.nextCursor)} onEvidence={onEvidence} />
  return <EmptyState title="当前证据视图未登记" description={`视图 ${view} 暂不支持独立诊断读取。`} />
}
