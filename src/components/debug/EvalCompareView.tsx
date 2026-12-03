/**
 * 质量验收 2.0 双报告对比视图。
 *
 * 背景：改完 Prompt 或切换模型后，需要一眼看清“相对历史基线有没有退步、提升了哪些题、耗时变了多少”。
 * 设计意图：单条顶部选择栏（含返回按钮）+ 四格核心差值摘要 + 左右双白底卡片（左退步置顶，右并排对比），
 *           全部时间均以本地时区展示，只对比真实模型验收报告。
 */

import { useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import type {
  EvalCeilingLevel,
  UnifiedEvalCompareReport,
  UnifiedEvalDiffCase,
  UnifiedEvalDiffChange,
  UnifiedEvalReportSummary,
} from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { InlineNotice } from '../foundation/InlineNotice'
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { formatEvidenceLine, isModelJudgeGrader } from './debug-format'

const CHANGE_META: Record<UnifiedEvalDiffChange, { label: string; color: string; tone: 'danger' | 'success' | 'neutral' | 'accent' }> = {
  regressed: { label: '退步', color: 'var(--danger)', tone: 'danger' },
  improved: { label: '进步', color: 'var(--success)', tone: 'success' },
  'unchanged-fail': { label: '仍失败', color: 'var(--warning)', tone: 'danger' },
  'unchanged-pass': { label: '均通过', color: 'var(--text-muted)', tone: 'neutral' },
  added: { label: '新增', color: 'var(--accent)', tone: 'accent' },
  removed: { label: '移除', color: 'var(--text-muted)', tone: 'neutral' },
}

const CEILING_LABEL: Record<EvalCeilingLevel, string> = {
  none: '未达标',
  basic: '基础',
  medium: '中等',
  hard: '困难',
}

function formatDeltaPct(delta: number): string {
  const pct = Math.round(delta * 100)
  return pct > 0 ? `+${pct}%` : `${pct}%`
}

function formatDeltaMs(delta: number): string {
  return delta > 0 ? `+${delta}ms` : `${delta}ms`
}

function formatLocalTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return iso.slice(5, 16).replace('T', ' ')
  return new Date(parsed).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatReportOption(r: UnifiedEvalReportSummary): string {
  const scopeTag = r.scope === 'suite' ? '[整套]' : '[单题]'
  const suiteText = r.suiteName ?? '自定义'
  return `${scopeTag} ${formatLocalTime(r.timestamp)} · ${suiteText} · ${r.passedCases}/${r.totalCases} (${r.model})`
}

export interface EvalCompareViewProps {
  reports: UnifiedEvalReportSummary[]
  baselineFile: string
  candidateFile: string
  onChangeBaseline: (fileName: string) => void
  onChangeCandidate: (fileName: string) => void
  onClose?: () => void
  compareReport: UnifiedEvalCompareReport | null
  loading?: boolean
  error?: string | null
}

export function EvalCompareView({
  reports,
  baselineFile,
  candidateFile,
  onChangeBaseline,
  onChangeCandidate,
  onClose,
  compareReport,
  loading = false,
  error = null,
}: EvalCompareViewProps) {
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null)
  const suiteReports = useMemo(() => reports.filter((r) => r.scope === 'suite'), [reports])
  const hasEnoughSuiteReports = suiteReports.length >= 2
  const [includeSingleRuns, setIncludeSingleRuns] = useState(() => !hasEnoughSuiteReports)
  const selectableReports = useMemo(() => {
    if (includeSingleRuns || !hasEnoughSuiteReports) return reports
    // 若当前选中的文件是单题报告，保留它避免下拉变空
    const selectedSet = new Set([baselineFile, candidateFile].filter(Boolean))
    return reports.filter((r) => r.scope === 'suite' || selectedSet.has(r.fileName))
  }, [reports, includeSingleRuns, hasEnoughSuiteReports, baselineFile, candidateFile])

  const selectedDiff: UnifiedEvalDiffCase | undefined = useMemo(() => {
    if (!compareReport || compareReport.cases.length === 0) return undefined
    return compareReport.cases.find((c) => c.caseId === selectedCaseId) ?? compareReport.cases[0]
  }, [compareReport, selectedCaseId])

  const hasOverlap = useMemo(() => {
    if (!compareReport) return true
    return compareReport.cases.some((c) => c.change !== 'added' && c.change !== 'removed')
  }, [compareReport])

  return (
    <div data-testid="eval-compare-view" className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* 顶部双报告选择条：返回按钮放最左侧，符合自然导航直觉 */}
      <SurfaceCard padding="none" className="flex shrink-0 flex-wrap items-center gap-2.5 px-3 py-2">
        {onClose && (
          <>
            <ActionButton
              size="sm"
              variant="plain"
              onClick={onClose}
              className="h-8 shrink-0 gap-1 !text-[12px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowLeft size={14} />
              <span>返回</span>
            </ActionButton>
            <span className="h-4 w-px shrink-0" style={{ background: 'var(--border-subtle)' }} aria-hidden="true" />
          </>
        )}

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <label className="flex min-w-[220px] flex-1 items-center gap-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="shrink-0 font-medium">旧基线</span>
            <div className="min-w-0 flex-1">
              <SelectField
                aria-label="选择基线报告"
                className="!h-8"
                value={baselineFile}
                onChange={(e) => onChangeBaseline(e.target.value)}
              >
                {selectableReports.map((r) => (
                  <option key={r.fileName} value={r.fileName}>
                    {formatReportOption(r)}
                  </option>
                ))}
              </SelectField>
            </div>
          </label>

          <span className="shrink-0 text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>→</span>

          <label className="flex min-w-[220px] flex-1 items-center gap-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="shrink-0 font-medium">新候选</span>
            <div className="min-w-0 flex-1">
              <SelectField
                aria-label="选择候选报告"
                className="!h-8"
                value={candidateFile}
                onChange={(e) => onChangeCandidate(e.target.value)}
              >
                {selectableReports.map((r) => (
                  <option key={r.fileName} value={r.fileName}>
                    {formatReportOption(r)}
                  </option>
                ))}
              </SelectField>
            </div>
          </label>

          {hasEnoughSuiteReports && (
            <ActionButton
              size="sm"
              variant="plain"
              onClick={() => setIncludeSingleRuns((v) => !v)}
              className="h-8 shrink-0 !text-[11.5px]"
              style={{ color: includeSingleRuns ? 'var(--accent-fg)' : 'var(--text-muted)' }}
              title="默认仅对比整套报告（避免两份不同单题报告互相比）；开启后可包含单题记录"
            >
              {includeSingleRuns ? '仅看整套' : '含单题记录'}
            </ActionButton>
          )}
        </div>
      </SurfaceCard>

      {compareReport && !hasOverlap && (
        <InlineNotice tone="info" className="shrink-0">
          所选两份报告没有共同题目（来自不同套件或单题测试），差异统计仅供参考。
        </InlineNotice>
      )}

      {loading && <div className="shrink-0 px-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>正在计算双报告对比…</div>}
      {error && <InlineNotice tone="danger" className="shrink-0">{error}</InlineNotice>}

      {!loading && !error && !compareReport && (
        <SurfaceCard padding="md">
          <EmptyState
            variant="minimal"
            title="至少需要两份验收记录才能横向对比"
            description="在考场运行两次验收后，即可自动把旧基线与新候选并排对比通过率、退步项与耗时变化。"
          />
        </SurfaceCard>
      )}

      {compareReport && (
        <>
          {/* 汇总差值条 */}
          <SurfaceCard padding="none" className="grid shrink-0 grid-cols-2 gap-3 px-4 py-2.5 sm:grid-cols-4">
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>通过率变化</div>
              <div
                className="mt-0.5 text-[15px] font-semibold tabular-nums"
                style={{
                  color: compareReport.summary.passRateDelta < 0
                    ? 'var(--danger)'
                    : compareReport.summary.passRateDelta > 0
                      ? 'var(--success)'
                      : 'var(--text-primary)',
                }}
              >
                {Math.round(compareReport.baseline.passRate * 100)}% → {Math.round(compareReport.candidate.passRate * 100)}% ({formatDeltaPct(compareReport.summary.passRateDelta)})
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>退步 / 进步</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums">
                <span style={{ color: compareReport.summary.regressedCount > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
                  {compareReport.summary.regressedCount > 0 ? `-${compareReport.summary.regressedCount}` : '0'}
                </span>
                {' / '}
                <span style={{ color: compareReport.summary.improvedCount > 0 ? 'var(--success)' : 'var(--text-primary)' }}>
                  {compareReport.summary.improvedCount > 0 ? `+${compareReport.summary.improvedCount}` : '0'}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>难度天花板</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {CEILING_LABEL[compareReport.baseline.ceilingLevel]} → {CEILING_LABEL[compareReport.candidate.ceilingLevel]}
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>总耗时差</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {formatDeltaMs(compareReport.summary.durationDeltaMs)}
              </div>
            </div>
          </SurfaceCard>

          {/* 左右双栏：左题单（退步置顶），右并排对比 */}
          <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-[minmax(260px,0.68fr)_minmax(0,1.32fr)] lg:grid-rows-[minmax(0,1fr)]">
            <SurfaceCard padding="none" className="flex min-h-0 flex-col overflow-hidden lg:h-full">
              <div className="border-b px-3.5 py-2.5 text-[12px] font-medium" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                差异清单（退步置顶 · 共 {compareReport.cases.length} 题）
              </div>
              <div className="scrollbar-stable min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
                {compareReport.cases.map((item) => {
                  const meta = CHANGE_META[item.change]
                  const active = selectedDiff?.caseId === item.caseId
                  return (
                    <ActionButton
                      key={item.caseId}
                      variant="plain"
                      onClick={() => setSelectedCaseId(item.caseId)}
                      className="block w-full justify-start rounded-[var(--radius-control)] px-2.5 py-2 text-left"
                      style={{
                        background: active ? 'var(--accent-subtle)' : 'transparent',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold">{item.caseId}</span>
                          <span className="text-[11px] font-semibold" style={{ color: meta.color }}>{meta.label}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                          {item.description}
                        </div>
                      </div>
                    </ActionButton>
                  )
                })}
              </div>
            </SurfaceCard>

            <SurfaceCard padding="none" className="flex min-h-0 flex-col overflow-hidden lg:h-full">
              {selectedDiff ? (
                <div className="scrollbar-stable min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {selectedDiff.caseId} · {selectedDiff.description}
                    </div>
                    <Badge tone={CHANGE_META[selectedDiff.change].tone}>
                      {CHANGE_META[selectedDiff.change].label}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {[
                      { title: `旧基线 · ${compareReport.baseline.model}`, side: selectedDiff.baseline },
                      { title: `新候选 · ${compareReport.candidate.model}`, side: selectedDiff.candidate },
                    ].map(({ title, side }) => (
                      <div
                        key={title}
                        className="flex flex-col gap-2 rounded-[var(--radius-card)] border p-3.5"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          background: 'var(--bg-secondary)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</span>
                          <span
                            className="font-semibold tabular-nums"
                            style={{ color: side ? (side.pass ? 'var(--success)' : 'var(--danger)') : 'var(--text-muted)' }}
                          >
                            {side ? `${side.pass ? '通过' : '失败'} (${side.passes}/${side.k} · ${side.avgDurationMs}ms)` : '未包含'}
                          </span>
                        </div>
                        {side ? (
                          <pre
                            className="m-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {side.agentText || '（无可见文本回复）'}
                          </pre>
                        ) : (
                          <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                            该份报告未包含此题
                          </p>
                        )}
                        {side && side.graderResults && (() => {
                          const judgeItems = side.graderResults.filter(isModelJudgeGrader)
                          const lines = judgeItems.flatMap((gr) => gr.result.evidence.map((raw) => formatEvidenceLine(raw)))
                          if (lines.length === 0) return null
                          return (
                            <div
                              className="border-t pt-2.5 text-[11.5px] space-y-1"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                                AI 裁判评语
                              </div>
                              {lines.map((line, lIdx) => {
                                const color = line.status === 'fail'
                                  ? 'var(--danger)'
                                  : line.status === 'unknown'
                                    ? 'var(--warning)'
                                    : line.status === 'pass'
                                      ? 'var(--success)'
                                      : 'var(--text-muted)'
                                return (
                                  <div key={lIdx} className="flex items-start gap-1.5 leading-4">
                                    {line.badge && (
                                      <span
                                        className="shrink-0 rounded px-1 py-0.5 text-[10px] font-medium"
                                        style={{
                                          background: `color-mix(in srgb, ${color} 12%, transparent)`,
                                          color,
                                        }}
                                      >
                                        {line.badge}
                                      </span>
                                    )}
                                    <span style={{ color: 'var(--text-secondary)' }}>{line.text}</span>
                                  </div>
                                )
                              })}
                            </div>
                          )
                        })()}
                        {side && side.violations.length > 0 && (
                          <div
                            className="border-t pt-2 text-[11.5px] space-y-0.5"
                            style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger, #dc2626)' }}
                          >
                            {side.violations.map((v, idx) => (
                              <div key={idx}>• {v}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-6 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  请在左侧选择一道题目查看并排对比。
                </div>
              )}
            </SurfaceCard>
          </div>
        </>
      )}
    </div>
  )
}
