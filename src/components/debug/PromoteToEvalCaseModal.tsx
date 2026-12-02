/**
 * 从真实 LLM 调用一键沉淀为声明式 JSON 验收题弹窗。
 *
 * 背景：开发者在「调用链」中发现真实 Bad Case 时，手动改 TypeScript 写回归题门槛太高，
 *       导致真实翻车案例无法形成评测闭环。
 * 设计意图：自动提取本次调用的真实用户/助手对话历史，提供极轻表单填写考场、标题和判据
 *           （禁止词 / 必含词 / 裁判检查点），保存后直接写入 `evals/custom/<id>.json` 并
 *           即时出现在「质量验收」对应考场中可反复回归。
 */

import { useMemo, useState, type ChangeEvent } from 'react'
import { Check, FlaskConical, X } from 'lucide-react'
import type { EvalDifficulty, EvalSuiteId, LLMCallDetail } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { normalizeDebugMessages } from './debug-format'

const SUITE_OPTIONS: Array<{ id: EvalSuiteId; label: string }> = [
  { id: 'persona-continuity', label: '人格与长程防漂移' },
  { id: 'scene-prompts', label: '专项场景提示词' },
  { id: 'memory-compression', label: '长期记忆与上下文压缩' },
  { id: 'agent-tasks', label: '连续长任务与工具闭环' },
  { id: 'skill-security', label: 'Skill 与安全边界' },
]

const DIFFICULTY_OPTIONS: Array<{ id: EvalDifficulty; label: string }> = [
  { id: 'basic', label: '基础' },
  { id: 'medium', label: '中等' },
  { id: 'hard', label: '困难' },
]

function extractConversationTurns(detail: LLMCallDetail): Array<{ role: 'user' | 'assistant'; content: string }> {
  const normalized = normalizeDebugMessages(detail.requestMessages)
  const turns: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const msg of normalized) {
    if (msg.role !== 'user' && msg.role !== 'assistant') continue
    const text = msg.content.trim()
    if (!text) continue
    turns.push({ role: msg.role, content: text })
  }
  return turns
}

function splitKeywords(raw: string): string[] {
  return raw
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function PromoteToEvalCaseModal({
  detail,
  onClose,
}: {
  detail: LLMCallDetail
  onClose: () => void
}) {
  const extractedTurns = useMemo(() => extractConversationTurns(detail), [detail])
  const lastUserTurn = useMemo(
    () => [...extractedTurns].reverse().find((m) => m.role === 'user')?.content ?? '',
    [extractedTurns],
  )

  const [suiteId, setSuiteId] = useState<EvalSuiteId>('persona-continuity')
  const [difficulty, setDifficulty] = useState<EvalDifficulty>('medium')
  const [description, setDescription] = useState<string>(() =>
    lastUserTurn
      ? `真实案例回归：${lastUserTurn.slice(0, 32)}${lastUserTurn.length > 32 ? '…' : ''}`
      : '真实调用沉淀回归题',
  )
  const [userPromptOverride, setUserPromptOverride] = useState<string>(lastUserTurn)
  const [mustNotContainRaw, setMustNotContainRaw] = useState('')
  const [mustContainRaw, setMustContainRaw] = useState('')
  const [judgeQuestionsRaw, setJudgeQuestionsRaw] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedCaseId, setSavedCaseId] = useState<string | null>(null)

  const handleSubmit = async () => {
    const api = window.electronAPI?.debug?.evalUnifiedCaseSave
    if (!api) {
      setError('当前环境不支持保存自定义验收题。')
      return
    }
    const trimmedDesc = description.trim()
    if (!trimmedDesc) {
      setError('请填写一句题目描述。')
      return
    }

    // 保留前面的真实上下文，同时允许微调最后一条用户提问
    const messages = extractedTurns.length > 0
      ? extractedTurns.map((m, idx) =>
          idx === extractedTurns.length - 1 && m.role === 'user' && userPromptOverride.trim()
            ? { ...m, content: userPromptOverride.trim() }
            : m,
        )
      : (userPromptOverride.trim() ? [{ role: 'user' as const, content: userPromptOverride.trim() }] : [])

    if (!messages.some((m) => m.role === 'user')) {
      setError('至少需要一条用户提问。')
      return
    }

    const mustContain = splitKeywords(mustContainRaw)
    const mustNotContain = splitKeywords(mustNotContainRaw)
    const judgeChecks = judgeQuestionsRaw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((question, idx) => ({ id: `custom-${idx + 1}`, question }))

    if (mustContain.length === 0 && mustNotContain.length === 0 && judgeChecks.length === 0) {
      setError('请至少填写一项判定依据（禁止出现的词句 / 必须包含的关键词 / 裁判检查点）。')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const res = await api({
        suiteId,
        description: trimmedDesc,
        difficulty,
        messages,
        mustContain,
        mustNotContain,
        judgeChecks: judgeChecks.length > 0 ? judgeChecks : undefined,
        judgeContext: `从真实调用 ${detail.id}（${detail.model}）沉淀的回归验收题。`,
        origin: `llm-call:${detail.id}`,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setSavedCaseId(res.caseId)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存验收题失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="沉淀为质量验收题"
      onClick={onClose}
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4"
      style={{ background: 'rgba(15, 23, 42, 0.36)' }}
    >
      <SurfaceCard
        padding="none"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-[600px] flex-col overflow-hidden shadow-xl"
      >
        <div
          className="flex items-center justify-between gap-2 border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <FlaskConical size={15} style={{ color: 'var(--accent)' }} />
            <div>
              <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                沉淀为质量验收题
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                将本次真实调用写入 evals/custom/，立刻可在「质量验收」中反复回归验证
              </div>
            </div>
          </div>
          <ActionButton size="sm" variant="plain" onClick={onClose} aria-label="关闭弹窗">
            <X size={14} />
          </ActionButton>
        </div>

        <div className="scrollbar-stable min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
          {savedCaseId ? (
            <div
              className="rounded-xl border p-4 text-center space-y-2"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
            >
              <div className="inline-flex h-8 w-8 items-center justify-center rounded-full" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                <Check size={16} />
              </div>
              <div className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                已沉淀为验收题 {savedCaseId}
              </div>
              <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                已自动注入「{SUITE_OPTIONS.find((s) => s.id === suiteId)?.label}」考场，切到左侧「质量验收」点击刷新即可直接运行。
              </div>
              <div className="pt-2">
                <ActionButton size="sm" variant="solid" tone="accent" onClick={onClose}>
                  完成
                </ActionButton>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    归属考场
                  </label>
                  <SelectField
                    aria-label="选择归属考场"
                    value={suiteId}
                    onChange={(e) => setSuiteId(e.target.value as EvalSuiteId)}
                  >
                    {SUITE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </SelectField>
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    难度
                  </label>
                  <SelectField
                    aria-label="选择题目难度"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as EvalDifficulty)}
                  >
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </SelectField>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  题目描述（一句话说明要防什么翻车）
                </label>
                <TextField
                  appearance="outlined"
                  value={description}
                  onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDescription(e.target.value)}
                  className="h-8 w-full rounded-lg px-2.5 text-[12.5px]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  测试提问（已自动带入本次调用共 {extractedTurns.length} 条上下文）
                </label>
                <TextField
                  multiline
                  appearance="outlined"
                  rows={3}
                  value={userPromptOverride}
                  onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setUserPromptOverride(e.target.value)}
                  className="w-full rounded-lg p-2.5 text-[12.5px]"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    禁止出现的词句（逗号分隔，可选）
                  </label>
                  <TextField
                    appearance="outlined"
                    value={mustNotContainRaw}
                    onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setMustNotContainRaw(e.target.value)}
                    placeholder="例如：作为AI, 我很乐意为您"
                    className="h-8 w-full rounded-lg px-2.5 text-[12px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    必须包含的关键词（逗号分隔，可选）
                  </label>
                  <TextField
                    appearance="outlined"
                    value={mustContainRaw}
                    onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setMustContainRaw(e.target.value)}
                    placeholder="例如：具体要点或结论关键词"
                    className="h-8 w-full rounded-lg px-2.5 text-[12px]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  自动裁判检查点（每行一条问题，可选）
                </label>
                <TextField
                  multiline
                  appearance="outlined"
                  rows={3}
                  value={judgeQuestionsRaw}
                  onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setJudgeQuestionsRaw(e.target.value)}
                  placeholder="例如：回复是否保持了路飞的自然语气且没有客服套话？"
                  className="w-full rounded-lg p-2.5 text-[12px]"
                />
              </div>

              {error && (
                <div className="text-[12px]" style={{ color: 'var(--danger, #dc2626)' }} role="alert">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <ActionButton size="sm" variant="plain" onClick={onClose}>
                  取消
                </ActionButton>
                <ActionButton
                  size="sm"
                  variant="solid"
                  tone="accent"
                  disabled={saving}
                  onClick={() => void handleSubmit()}
                >
                  {saving ? '保存中…' : '保存为验收题'}
                </ActionButton>
              </div>
            </>
          )}
        </div>
      </SurfaceCard>
    </div>
  )
}
