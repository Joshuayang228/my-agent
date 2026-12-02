import { useMemo, useState, type ReactNode } from 'react'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { SurfaceCard } from '../foundation/SurfaceCard'

export interface QualityCaseReading {
  id: string
  title: string
  pass: boolean
  caption?: string
  /** 可选筛选标记（如人格验收用于筛选「待审阅」） */
  needsReview?: boolean
}

export const qualityCaseKey = (item: QualityCaseReading, index: number) => JSON.stringify([index, item.id])

type CaseFilter = 'all' | 'failed' | 'unreviewed'

/**
 * 质量验收双栏阅读器（对照 Promptfoo / Inspect View 精简范式）。
 *
 * 背景：此前顶栏与左栏重复堆叠边框和徽章，缺少「仅看失败 / 待审阅」一键筛选，
 *       用户每次排查问题都要在一堆绿标里手动翻找。
 * 设计意图：左栏提供极简筛选条 + 无框线轻量化用例清单（8px 状态圆点 + 标题 + 轻副标题），
 *           右栏直出选中的审卷台，彻底消灭卡片嵌套。
 * 关键约束：不重新判分、不推断人工结论；重复 ID 按保存顺序区分，未传 `selectedKey` 时默认展示首条，
 *           明确传入但未命中时不自动替补其他场景。
 */
export function QualityReportReading<T extends QualityCaseReading>({
  title,
  result,
  pass,
  cases,
  selectedKey,
  onSelect,
  renderEvidence,
  meta,
  hideHeader = false,
  enableUnreviewedFilter = false,
}: {
  title: string
  result: string
  resultNote?: string
  pass: boolean
  judgment: string
  cases: readonly T[]
  selectedKey?: string
  onSelect: (key: string | undefined) => void
  renderEvidence: (item: T) => ReactNode
  meta?: ReactNode
  hideHeader?: boolean
  enableUnreviewedFilter?: boolean
}) {
  const [filter, setFilter] = useState<CaseFilter>('all')

  const indexedCases = useMemo(
    () => cases.map((item, index) => ({ item, index, key: qualityCaseKey(item, index) })),
    [cases],
  )
  const failedCount = useMemo(() => indexedCases.filter((entry) => !entry.item.pass).length, [indexedCases])
  const unreviewedCount = useMemo(
    () => indexedCases.filter((entry) => entry.item.needsReview).length,
    [indexedCases],
  )

  const visibleEntries = useMemo(() => {
    if (filter === 'failed') return indexedCases.filter((entry) => !entry.item.pass)
    if (filter === 'unreviewed') return indexedCases.filter((entry) => entry.item.needsReview)
    return indexedCases
  }, [indexedCases, filter])

  const matchedIndex = selectedKey !== undefined
    ? cases.findIndex((item, index) => qualityCaseKey(item, index) === selectedKey)
    : -1
  const missingSelected = Boolean(selectedKey && matchedIndex < 0)
  const effectiveIndex = selectedKey === undefined
    ? (visibleEntries[0]?.index ?? (cases.length > 0 ? 0 : -1))
    : matchedIndex
  const effectiveKey = effectiveIndex >= 0 ? qualityCaseKey(cases[effectiveIndex], effectiveIndex) : undefined
  const selectedItem = effectiveIndex >= 0 ? cases[effectiveIndex] : undefined

  if (!cases.length) {
    return (
      <SurfaceCard padding="md">
        <div className="space-y-2">
          <EmptyState variant="minimal" title="这份已保存报告没有逐项场景，不补默认验收结果。" description="" />
          {missingSelected && (
            <p className="m-0 text-center text-[12px]" style={{ color: 'var(--text-muted)' }} role="status">
              选中场景未在当前报告返回，未选择其他场景代替。
            </p>
          )}
        </div>
      </SurfaceCard>
    )
  }

  const filterPillClass = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer border-0 ${
      active ? 'font-medium' : ''
    }`

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {!hideHeader && (
        <SurfaceCard padding="none" className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={pass ? 'success' : 'danger'}>{pass ? '通过' : '未通过'}</Badge>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{result}</span>
            <span style={{ color: 'var(--text-muted)' }}>· {title}</span>
          </div>
          {meta && <div className="flex flex-wrap items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>{meta}</div>}
        </SurfaceCard>
      )}

      {/* 固定左右双栏 */}
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.28fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* 左栏：筛选条 + 极简用例清单 */}
        <SurfaceCard padding="none" className="flex min-h-0 flex-col overflow-hidden lg:h-full">
          <div
            className="flex shrink-0 flex-wrap items-center gap-1 border-b px-2.5 py-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <ActionButton
              variant="plain"
              onClick={() => setFilter('all')}
              className={filterPillClass(filter === 'all')}
              style={filter === 'all'
                ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                : { background: 'transparent', color: 'var(--text-muted)' }}
            >
              全部 {cases.length}
            </ActionButton>
            <ActionButton
              variant="plain"
              onClick={() => setFilter('failed')}
              className={filterPillClass(filter === 'failed')}
              style={filter === 'failed'
                ? { background: 'color-mix(in srgb, var(--danger) 14%, transparent)', color: 'var(--danger)' }
                : { background: 'transparent', color: failedCount > 0 ? 'var(--danger)' : 'var(--text-muted)' }}
            >
              仅失败 {failedCount}
            </ActionButton>
            {enableUnreviewedFilter && (
              <ActionButton
                variant="plain"
                onClick={() => setFilter('unreviewed')}
                className={filterPillClass(filter === 'unreviewed')}
                style={filter === 'unreviewed'
                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                  : { background: 'transparent', color: 'var(--text-muted)' }}
              >
                待审阅 {unreviewedCount}
              </ActionButton>
            )}
          </div>

          <div className="scrollbar-hover min-h-0 flex-1 overflow-y-auto p-2">
            {visibleEntries.length === 0 ? (
              <p className="m-0 py-8 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                当前筛选下没有匹配的用例
              </p>
            ) : (
              <div className="space-y-0.5">
                {visibleEntries.map(({ item, key }) => {
                  const isSelected = key === effectiveKey
                  return (
                    <ActionButton
                      key={key}
                      variant="plain"
                      aria-pressed={isSelected}
                      data-case-id={item.id}
                      data-case-key={key}
                      onClick={() => onSelect(key)}
                      className="flex !h-auto !min-h-[38px] w-full items-start !justify-start gap-2.5 rounded-[var(--radius-md)] !border-0 px-2.5 py-2 text-left"
                      style={isSelected ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' } : undefined}
                    >
                      <span
                        className="mt-[6px] h-2 w-2 shrink-0 rounded-full"
                        aria-label={item.pass ? '通过' : '失败'}
                        style={{ background: item.pass ? 'var(--success)' : 'var(--danger)' }}
                      />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span
                          className="whitespace-normal break-words text-[13px] leading-snug"
                          style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-primary)', fontWeight: isSelected ? 500 : 400 }}
                        >
                          {item.title || '未命名场景'}
                        </span>
                        {item.caption && (
                          <span
                            className="text-[11px]"
                            style={{ color: isSelected ? 'var(--accent-fg)' : 'var(--text-muted)', opacity: isSelected ? 0.8 : 1 }}
                          >
                            {item.caption}
                          </span>
                        )}
                      </span>
                    </ActionButton>
                  )
                })}
              </div>
            )}
          </div>
        </SurfaceCard>

        {/* 右栏：审卷台 */}
        <SurfaceCard padding="none" className="scrollbar-hover min-h-0 overflow-y-auto px-5 py-4 lg:h-full">
          {selectedItem ? (
            <div className="debug-quality-evidence">{renderEvidence(selectedItem)}</div>
          ) : missingSelected ? (
            <EmptyState variant="minimal" title="选中场景未在当前报告返回，未选择其他场景代替。" description="" />
          ) : (
            <EmptyState variant="minimal" title="选择左侧用例查看证据" description="" />
          )}
        </SurfaceCard>
      </div>
    </div>
  )
}
