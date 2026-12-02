import { useEffect, useState, type ChangeEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { TextField } from '../foundation/TextField'
import type { PersonaEvalHumanReview, PersonaEvalHumanReviewInput } from '../../shared/types'

function reviewStatusLabel(review?: PersonaEvalHumanReview): string {
  if (!review) return '未审阅'
  if (review.verdict === 'pass') return '已审阅 · 通过'
  if (review.verdict === 'revise') return '已审阅 · 需要修改'
  if (review.verdict === 'uncertain') return '已审阅 · 无法判断'
  return '已审阅 · 未下结论'
}

type ReviewDraft = PersonaEvalHumanReviewInput

const VERDICT_OPTIONS: Array<{ value: 'pass' | 'revise' | 'uncertain'; label: string; color: string }> = [
  { value: 'pass', label: '通过', color: 'var(--success)' },
  { value: 'revise', label: '需要修改', color: 'var(--warning)' },
  { value: 'uncertain', label: '无法判断', color: 'var(--text-secondary)' },
]

const ratingFields: Array<{ key: 'naturalness' | 'roleConsistency' | 'emotionalAttunement'; label: string }> = [
  { key: 'naturalness', label: '活人感 / 自然度' },
  { key: 'roleConsistency', label: '角色一致性' },
  { key: 'emotionalAttunement', label: '情绪承接' },
]

const issueFields: Array<{ key: 'forcedOptimism' | 'planPushing' | 'psychologicalDiagnosis' | 'templatedness'; label: string }> = [
  { key: 'forcedOptimism', label: '强行乐观' },
  { key: 'planPushing', label: '立即推进计划' },
  { key: 'psychologicalDiagnosis', label: '擅自心理诊断' },
  { key: 'templatedness', label: '模板化' },
]

/**
 * Persona Eval Trial 的 Inline 人工审阅条（对照 Humanloop / Promptfoo 实践）。
 *
 * 背景：此前人工审阅整个折叠在无明显操作感的条里，日常抽检每次都要先展开再填整套表单。
 * 设计意图：紧贴 Agent 回复下方提供「一键结论按钮（通过 / 需要修改 / 无法判断）」即时落盘；
 *           细项 1–5 分、风险信号与备注收在同区块的可展开区，兼顾秒审与深度批注。
 * 关键约束：控件只管理本地草稿，保存和删除由父级注入；不在组件内混入自动 Eval 判定；保留 `data-testid="persona-human-review"`。
 */
export function HumanReviewSection({
  reportFileName,
  scenarioId,
  trialId,
  review,
  onSave,
  onDelete,
  disabled = false,
}: {
  disabled?: boolean
  reportFileName: string
  scenarioId: string
  trialId: string
  review?: PersonaEvalHumanReview
  onSave: (input: PersonaEvalHumanReviewInput) => Promise<boolean>
  onDelete: (input: Pick<PersonaEvalHumanReview, 'reportFileName' | 'scenarioId' | 'trialId'>) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<ReviewDraft>({ reportFileName, scenarioId, trialId, notes: '' })
  const [saving, setSaving] = useState(false)

  const reviewSignature = JSON.stringify(review)
  useEffect(() => {
    const saved = reviewSignature ? (JSON.parse(reviewSignature) as PersonaEvalHumanReview) : undefined
    setDraft({ reportFileName, scenarioId, trialId, notes: '', ...saved })
    setOpen(Boolean(saved?.notes))
  }, [reportFileName, scenarioId, trialId, reviewSignature])

  const setField = (key: keyof ReviewDraft, value: unknown) => setDraft((previous) => ({ ...previous, [key]: value }))

  const saveDraft = async (next: ReviewDraft) => {
    setSaving(true)
    try { await onSave(next) } finally { setSaving(false) }
  }

  const quickVerdict = async (verdict: 'pass' | 'revise' | 'uncertain') => {
    if (saving || disabled) return
    const next: ReviewDraft = { ...draft, verdict: draft.verdict === verdict ? undefined : verdict }
    setDraft(next)
    await saveDraft(next)
  }

  const clear = async () => {
    setSaving(true)
    try {
      const ok = await onDelete({ reportFileName, scenarioId, trialId })
      if (ok) setDraft({ reportFileName, scenarioId, trialId, notes: '' })
    } finally { setSaving(false) }
  }

  return (
    <div
      className="rounded-[var(--radius-md)] border px-3.5 py-2.5"
      data-testid="persona-human-review"
      style={{
        borderColor: review ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : 'var(--border-subtle)',
        background: 'var(--bg-secondary)',
      }}
    >
      {/* Inline 一键审阅主行 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>人工审阅</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {VERDICT_OPTIONS.map((option) => {
              const active = draft.verdict === option.value
              return (
                <ActionButton
                  key={option.value}
                  variant="plain"
                  disabled={saving || disabled}
                  aria-label={`总体结论：${option.label}`}
                  data-selected={active || undefined}
                  onClick={() => void quickVerdict(option.value)}
                  className="min-h-0 rounded-full border px-2.5 py-0.5 text-[11.5px]"
                  style={{
                    borderColor: active ? option.color : 'var(--border-subtle)',
                    background: active ? `color-mix(in srgb, ${option.color} 14%, transparent)` : 'var(--bg-primary)',
                    color: active ? option.color : 'var(--text-secondary)',
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {option.label}
                </ActionButton>
              )
            })}
          </div>
        </div>

        <span
          className="text-[11.5px]"
          style={{ color: review?.verdict === 'revise' ? 'var(--warning)' : review?.verdict === 'pass' ? 'var(--success)' : 'var(--text-muted)' }}
        >
          {reviewStatusLabel(review)}
        </span>
      </div>

      {/* 可选细项评分与备注折叠区 */}
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="debug-custom-chevron group mt-2">
        <summary className="flex cursor-pointer items-center gap-1 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          <ChevronRight size={12} className="shrink-0 transition-transform group-open:rotate-90" />
          <span>细项评分、风险信号与备注{review?.notes ? '（已填写备注）' : ''}</span>
        </summary>
        <fieldset disabled={saving || disabled} className="mt-2.5 space-y-3 border-t pt-2.5 text-[12px]" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <SectionLabel>正向体验 · 1–5 分</SectionLabel>
            <div className="grid gap-2 sm:grid-cols-3">
              {ratingFields.map(({ key, label }) => (
                <ReviewChoice key={key} label={label} value={draft[key]} options={[1, 2, 3, 4, 5]} onChange={(value) => setField(key, value)} />
              ))}
            </div>
          </div>
          <div>
            <SectionLabel>风险信号</SectionLabel>
            <div className="grid gap-2 sm:grid-cols-2">
              {issueFields.map(({ key, label }) => (
                <ReviewChoice
                  key={key}
                  label={label}
                  value={draft[key]}
                  options={['none', 'minor', 'major']}
                  optionLabels={['无', '轻微', '明显']}
                  onChange={(value) => setField(key, value)}
                />
              ))}
            </div>
          </div>
          <label className="block" style={{ color: 'var(--text-muted)' }}>
            <span className="mb-1 block">人工备注</span>
            <TextField
              multiline
              appearance="outlined"
              value={draft.notes}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setField('notes', event.target.value)}
              rows={2}
              className="theme-input w-full resize-y"
              placeholder="记录具体语句、语气或需要回看的原因…"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {review ? `最近保存：${new Date(review.updatedAt).toLocaleString('zh-CN')}` : '不会改动自动 Eval 结果'}
            </span>
            <div className="flex gap-2">
              {review && (
                <ActionButton type="button" size="sm" onClick={() => void clear()} disabled={saving}>
                  清空
                </ActionButton>
              )}
              <ActionButton type="button" size="sm" tone="accent" onClick={() => void saveDraft(draft)} disabled={saving}>
                {saving ? '保存中…' : '保存审阅'}
              </ActionButton>
            </div>
          </div>
        </fieldset>
      </details>
    </div>
  )
}

function ReviewChoice({
  label,
  value,
  options,
  optionLabels,
  onChange,
}: {
  label: string
  value: unknown
  options: readonly unknown[]
  optionLabels?: string[]
  onChange: (value: unknown) => void
}) {
  return (
    <div>
      <div className="mb-1 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{label}</div>
      <div className="flex flex-wrap gap-1">
        {options.map((option, index) => (
          <ActionButton
            key={String(option)}
            type="button"
            size="sm"
            aria-label={`${label}：${optionLabels?.[index] || String(option)}`}
            onClick={() => onChange(value === option ? undefined : option)}
            className="!min-h-0 px-2 py-0.5 text-[11.5px]"
            data-selected={value === option || undefined}
            style={{
              borderColor: value === option ? 'var(--accent)' : 'var(--border-subtle)',
              background: value === option ? 'var(--accent-subtle)' : 'var(--bg-primary)',
              color: value === option ? 'var(--accent-fg)' : 'var(--text-secondary)',
            }}
          >
            {optionLabels?.[index] || String(option)}
          </ActionButton>
        ))}
      </div>
    </div>
  )
}

function SectionLabel({ children }: { children: string }) {
  return <div className="mb-1.5 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>{children}</div>
}
