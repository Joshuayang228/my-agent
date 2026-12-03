/**
 * 质量验收 2.0 双报告对比视图。
 *
 * 背景：改完 Prompt 或切换模型后，需要一眼看清“相对历史基线有没有退步、提升了哪些题、耗时变了多少”。
 * 设计意图：单条顶部选择栏（含返回按钮）+ 四格核心差值摘要 + 左右双白底卡片（左退步置顶，右并排对比），
 *           全部时间均以本地时区展示，只对比真实模型验收报告。
 */

import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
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
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'

const CHANGE_META: Record<UnifiedEvalDiffChange, { label: string; color: string; tone: 'danger' | 'success' | 'neutral' | 'accent' }> = {
  regressed: { label: '退步', color: 'var(--danger, #dc2626)', tone: 'danger' },
  improved: { label: '进步', color: 'var(--success, #16a34a)', tone: 'success' },
  'unchanged-fail': { label: '仍失败', color: 'var(--warning, #d97706)', tone: 'danger' },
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
  const suiteText = r.suiteName ?? '自定义'
  return `${formatLocalTime(r.timestamp)} · ${suiteText} · ${r.passedCases}/${r.totalCases} (${r.model})`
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

  const selectedDiff: UnifiedEvalDiffCase | undefined = useMemo(() => {
    if (!compareReport || compareReport.cases.length === 0) return undefined
    return compareReport.cases.find((c) => c.caseId === selectedCaseId) ?? compareReport.cases[0]
  }, [compareReport, selectedCaseId])

  return (
    <div data-testid="eval-compare-view" className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* 顶部双报告选择条（融合作业返回按钮，避免多余横条叠罗汉） */}
      <SurfaceCard padding="none" className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-3 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-[12px] max-w-[360px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="shrink-0 font-medium">旧基线</span>
            <div className="min-w-0 flex-1">
              <SelectField
                aria-label="选择基线报告"
                value={baselineFile}
                onChange={(e) => onChangeBaseline(e.target.value)}
              >
                {reports.map((r) => (
                  <option key={r.fileName} value={r.fileName}>
                    {formatReportOption(r)}
                  </option>
                ))}
              </SelectField>
            </div>
          </label>

          <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>→</span>

          <label className="flex min-w-0 flex-1 items-center gap-2 text-[12px] max-w-[360px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="shrink-0 font-medium">新候选</span>
            <div className="min-w-0 flex-1">
              <SelectField
                aria-label="选择候选报告"
                value={candidateFile}
                onChange={(e) => onChangeCandidate(e.target.value)}
              >
                {reports.map((r) => (
                  <option key={r.fileName} value={r.fileName}>
                    {formatReportOption(r)}
                  </option>
                ))}
              </SelectField>
            </div>
          </label>
        </div>

        {onClose && (
          <ActionButton
            size="sm"
            variant="plain"
            onClick={onClose}
            className="!text-[12px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={13} />
            <span>退出对比</span>
          </ActionButton>
        )}
      </SurfaceCard>

      {loading && <div className="shrink-0 px-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>正在计算双报告对比…</div>}
      {error && <div className="shrink-0 px-1 text-[12px]" style={{ color: 'var(--danger, #dc2626)' }}>{error}</div>}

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
                className="mt-0.5 text-[15px] font-semibold"
                style={{
                  color: compareReport.summary.passRateDelta < 0
                    ? 'var(--danger, #dc2626)'
                    : compareReport.summary.passRateDelta > 0
                      ? 'var(--success, #16a34a)'
                      : 'var(--text-primary)',
                }}
              >
                {Math.round(compareReport.baseline.passRate * 100)}% → {Math.round(compareReport.candidate.passRate * 100)}% ({formatDeltaPct(compareReport.summary.passRateDelta)})
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>退步 / 进步</div>
              <div className="mt-0.5 text-[15px] font-semibold">
                <span style={{ color: compareReport.summary.regressedCount > 0 ? 'var(--danger, #dc2626)' : 'var(--text-primary)' }}>
                  -{compareReport.summary.regressedCount}
                </span>
                {' / '}
                <span style={{ color: compareReport.summary.improvedCount > 0 ? 'var(--success, #16a34a)' : 'var(--text-primary)' }}>
                  +{compareReport.summary.improvedCount}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>难度天花板</div>
              <div className="mt-0.5 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {CEILING_LABEL[compareReport.baseline.ceilingLevel]} → {CEILING_LABEL[compareReport.candidate.ceilingLevel]}
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>总耗时差</div>
              <div className="mt-0.5 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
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
                      className="block w-full justify-start rounded-lg px-2.5 py-2 text-left"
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
                        className="flex flex-col gap-2 rounded-xl border p-3"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          background: 'var(--bg-secondary)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</span>
                          <span
                            className="font-semibold"
                            style={{ color: side?.pass ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)' }}
                          >
                            {side ? `${side.pass ? '通过' : '失败'} (${side.passes}/${side.k} · ${side.avgDurationMs}ms)` : '未包含'}
                          </span>
                        </div>
                        <pre
                          className="m-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {side?.agentText || '（无可见文本回复）'}
                        </pre>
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
