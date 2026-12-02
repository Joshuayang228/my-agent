import { useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import type {
  DebugPersonaEvalReport,
  PersonaEvalHumanReview,
  PersonaEvalHumanReviewInput,
  PersonaEvalScenarioReport,
} from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { HumanReviewSection } from './PersonaEvalHumanReview'

export const personaReviewKey = (scenarioId: string, trialId: string) => JSON.stringify([scenarioId, trialId])
// 背景：历史审阅使用场景与轮次定位；意图：保留持久化键而不借报告内 trial.id 替换；约束：顺序来自保存报告，不能重排后再生成。
export const personaTrialId = (scenarioId: string, index: number) => `${scenarioId}-trial-${index + 1}`
export const personaReviewLabel = (review?: PersonaEvalHumanReview) =>
  !review
    ? '未审阅'
    : review.verdict === 'pass'
      ? '已审阅 · 通过'
      : review.verdict === 'revise'
        ? '已审阅 · 需要修改'
        : review.verdict === 'uncertain'
          ? '已审阅 · 无法判断'
          : '已审阅 · 未下结论'

export function personaReportNotices(report: DebugPersonaEvalReport): string[] {
  const notices: string[] = []
  const count = (value: number) => Number.isInteger(value) && value >= 0
  if (
    !count(report.totalScenarios) ||
    !count(report.passedScenarios) ||
    report.totalScenarios !== report.scenarios.length ||
    report.passedScenarios !== report.scenarios.filter((item) => item.pass).length ||
    !count(report.k) ||
    report.k === 0 ||
    report.scenarios.some(
      (item) =>
        !count(item.k) ||
        item.k === 0 ||
        !count(item.passes) ||
        item.k !== item.trials.length ||
        item.passes !== item.trials.filter((trial) => trial.pass).length,
    )
  ) {
    notices.push('报告保存计数与逐项内容不一致；保留原值，不重新判分。')
  }
  if (new Set(report.scenarios.map((item) => item.id)).size !== report.scenarios.length) {
    notices.push('报告含重复场景标识，逐项保留；重复场景不提供人工审阅写入。')
  }
  return notices
}

type PersonaEvidenceTab = 'conversation' | 'graders' | 'snapshot'

/**
 * 人格验收单场景审卷台（对照 Promptfoo / Inspect View 三标签分区，彻底消除外层轮次折叠套娃）。
 *
 * 背景：此前外层「第 1 轮」大折叠框套着内层多个灰框和 3 个技术折叠条，视觉噪音极重。
 * 设计意图：多轮时用顶部轻胶囊切换（单轮直出不套框）；每轮内部分为「对话与结论 / 判定依据 / 快照与原始数据」
 *           三个轻量下划线子标签，首屏聚焦「用户输入 → Agent 回复 → Inline 人工审阅」。
 * 关键约束：不重新评分；使用 CSS `hidden` 切换标签与轮次以保留全部保存值 DOM 契约；
 *           保留历史轮次定位键、全部快照和零耗时；无法确定审阅归属时禁止写入。
 */
export function PersonaReportEvidence({
  reportFileName,
  scenario,
  reviews,
  reviewsReady,
  reviewWritable,
  ambiguous,
  onSave,
  onDelete,
}: {
  reportFileName: string
  scenario: PersonaEvalScenarioReport
  reviews: Record<string, PersonaEvalHumanReview>
  reviewsReady: boolean
  reviewWritable: boolean
  ambiguous: boolean
  onSave: (input: PersonaEvalHumanReviewInput) => Promise<boolean>
  onDelete: (input: Pick<PersonaEvalHumanReview, 'reportFileName' | 'scenarioId' | 'trialId'>) => Promise<boolean>
}) {
  const [activeTrialIndex, setActiveTrialIndex] = useState(0)
  const [tab, setTab] = useState<PersonaEvidenceTab>('conversation')
  const safeTrialIndex = activeTrialIndex < scenario.trials.length ? activeTrialIndex : 0

  const tabClass = (active: boolean) =>
    `-mb-px cursor-pointer border-0 border-b-2 bg-transparent px-1 py-2 text-[12.5px] transition-colors ${
      active ? 'font-medium' : ''
    }`

  return (
    <div className="space-y-4" data-testid={`persona-eval-scenario-${scenario.id}`}>
      {/* 顶部标题行 + 多轮切换胶囊 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone={scenario.pass ? 'success' : 'danger'}>{scenario.pass ? '通过' : '失败'}</Badge>
          <span className="text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {scenario.description || '未命名场景'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          <code className="font-mono">{scenario.id}</code>
          <span>·</span>
          <span>{scenario.passes}/{scenario.k} 轮通过</span>
          {scenario.trials.length === 1 && (
            <>
              <span>·</span>
              <span className="tabular-nums">{scenario.trials[0].durationMs} ms</span>
            </>
          )}
        </div>
      </div>

      {/* 多轮胶囊选择器（仅 >1 轮时出现，单轮零额外噪音） */}
      {scenario.trials.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {scenario.trials.map((trial, index) => {
            const active = index === safeTrialIndex
            return (
              <ActionButton
                key={index}
                variant="plain"
                onClick={() => setActiveTrialIndex(index)}
                className="inline-flex min-h-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px]"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  background: active ? 'var(--accent-subtle)' : 'transparent',
                  color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  fontWeight: active ? 500 : 400,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: trial.pass ? 'var(--success)' : 'var(--danger)' }}
                />
                <span>第 {index + 1} 轮</span>
                <span className="tabular-nums text-[10.5px] opacity-75">{trial.durationMs} ms</span>
              </ActionButton>
            )
          })}
        </div>
      )}

      {!scenario.trials.length && (
        <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
          该场景没有保存轮次，不补默认回复或人工结论。
        </p>
      )}

      {scenario.trials.map((trial, index) => {
        const trialId = personaTrialId(scenario.id, index)
        const review = reviews[personaReviewKey(scenario.id, trialId)]
        const isCurrentTrial = index === safeTrialIndex
        const failedGraders = trial.graderResults.filter((g) => !g.result.pass).length

        return (
          <div
            key={index}
            data-testid={`persona-eval-trial-${trialId}`}
            className={isCurrentTrial ? 'space-y-4' : 'hidden'}
          >
            {trial.error && (
              <div
                className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[12.5px] leading-relaxed"
                style={{
                  background: 'color-mix(in srgb, var(--danger) 10%, transparent)',
                  color: 'var(--danger)',
                }}
              >
                {trial.error}
              </div>
            )}

            {/* 三标签导航 */}
            <div
              role="tablist"
              aria-label="人格证据分区"
              className="flex flex-wrap items-center gap-5 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <ActionButton
                variant="plain"
                role="tab"
                aria-selected={tab === 'conversation'}
                onClick={() => setTab('conversation')}
                className={tabClass(tab === 'conversation')}
                style={{
                  borderBottomColor: tab === 'conversation' ? 'var(--accent)' : 'transparent',
                  color: tab === 'conversation' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                对话与结论
              </ActionButton>
              <ActionButton
                variant="plain"
                role="tab"
                aria-selected={tab === 'graders'}
                onClick={() => setTab('graders')}
                className={tabClass(tab === 'graders')}
                style={{
                  borderBottomColor: tab === 'graders' ? 'var(--accent)' : 'transparent',
                  color: tab === 'graders' ? 'var(--text-primary)' : failedGraders > 0 ? 'var(--danger)' : 'var(--text-muted)',
                }}
              >
                判定依据（{trial.graderResults.length}）
              </ActionButton>
              <ActionButton
                variant="plain"
                role="tab"
                aria-selected={tab === 'snapshot'}
                onClick={() => setTab('snapshot')}
                className={tabClass(tab === 'snapshot')}
                style={{
                  borderBottomColor: tab === 'snapshot' ? 'var(--accent)' : 'transparent',
                  color: tab === 'snapshot' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                快照与原始数据
              </ActionButton>
            </div>

            {/* Tab 1: 对话与结论 + Inline 人工审阅 */}
            <div className={tab === 'conversation' ? 'space-y-4' : 'hidden'}>
              <section className="space-y-1.5" aria-label="输入消息">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>用户提问</span>
                  {trial.agentInput && (
                    <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {trial.agentInput.model} · {trial.agentInput.executionMode}
                    </span>
                  )}
                </div>
                {trial.agentInput ? (
                  <div className="space-y-1.5">
                    {trial.agentInput.messages.map((message, i) => (
                      <div
                        key={i}
                        className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[13px] leading-relaxed"
                        style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      >
                        {trial.agentInput!.messages.length > 1 && (
                          <div className="mb-1 tabular-nums text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>
                            {message.role}
                          </div>
                        )}
                        <p className="m-0 whitespace-pre-wrap break-words">{message.content}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    历史报告未记录输入快照，不推断实际输入。
                  </p>
                )}
              </section>

              <section className="space-y-1.5" aria-label="Agent 回复">
                <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>Agent 回复</span>
                <div
                  className="space-y-2 rounded-[var(--radius-md)] border px-3.5 py-3 text-[13px] leading-relaxed"
                  style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                >
                  {trial.agentTexts.length ? (
                    trial.agentTexts.map((text, position) => (
                      <p key={position} className="m-0 whitespace-pre-wrap break-words">{text || '（空文本）'}</p>
                    ))
                  ) : (
                    <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>无 text 事件</p>
                  )}
                </div>
              </section>

              {/* 自动判定一行摘要 */}
              {trial.graderResults.length > 0 && (
                <section className="space-y-1.5" aria-label="自动判定摘要">
                  <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>自动判定</span>
                  <div className="flex flex-wrap gap-2">
                    {trial.graderResults.map((grader, position) => (
                      <ActionButton
                        key={position}
                        variant="plain"
                        onClick={() => setTab('graders')}
                        className="inline-flex min-h-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] hover:opacity-80"
                        style={{
                          borderColor: grader.result.pass
                            ? 'color-mix(in srgb, var(--success) 30%, transparent)'
                            : 'color-mix(in srgb, var(--danger) 40%, transparent)',
                          background: grader.result.pass
                            ? 'color-mix(in srgb, var(--success) 8%, transparent)'
                            : 'color-mix(in srgb, var(--danger) 10%, transparent)',
                          color: grader.result.pass ? 'var(--success)' : 'var(--danger)',
                        }}
                      >
                        {grader.result.pass ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        <span className="tabular-nums text-[11.5px]">{grader.graderName}</span>
                      </ActionButton>
                    ))}
                  </div>
                </section>
              )}

              {/* Inline 人工审阅（紧贴回复下方） */}
              {!reviewsReady || ambiguous ? (
                <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {ambiguous
                    ? '场景标识重复，人工审阅归属不明确；保留报告证据，不提供审阅写入。'
                    : '审阅尚未成功读取，不能判定未审阅或覆盖已有记录。'}
                </p>
              ) : (
                <HumanReviewSection
                  disabled={!reviewWritable}
                  reportFileName={reportFileName}
                  scenarioId={scenario.id}
                  trialId={trialId}
                  review={review}
                  onSave={onSave}
                  onDelete={onDelete}
                />
              )}
            </div>

            {/* Tab 2: 判定依据 + Judge 评分标准 */}
            <div className={tab === 'graders' ? 'space-y-5' : 'hidden'}>
              <section className="space-y-2" aria-label="自动判定证据">
                <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  自动判定（{trial.graderResults.length} 项）
                </div>
                {trial.graderResults.length === 0 ? (
                  <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>本轮未包含自动 Grader 判定结果。</p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
                    {trial.graderResults.map((grader, position) => (
                      <div key={position} className="space-y-1 py-3 first:pt-0" style={{ borderColor: 'var(--border-subtle)' }}>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={grader.result.pass ? 'success' : 'danger'}>
                            {grader.result.pass ? '通过' : '失败'}
                          </Badge>
                          <span className="tabular-nums text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                            {grader.graderName}
                          </span>
                        </div>
                        {grader.result.violations.map((text, i) => (
                          <p key={`v:${i}`} className="m-0 whitespace-pre-wrap break-words text-[12.5px]" style={{ color: 'var(--danger)' }}>
                            违规：{text}
                          </p>
                        ))}
                        {grader.result.evidence.map((text, i) => (
                          <p key={`e:${i}`} className="m-0 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                            依据：{text}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }} aria-label="Judge 评分标准">
                <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>Judge 评分标准</div>
                {trial.judge ? (
                  <div className="space-y-2 text-[12.5px]">
                    <p className="m-0" style={{ color: 'var(--text-secondary)' }}>
                      保存计划：{trial.judge.graderName} · {trial.judge.invocationMode} · {trial.judge.checks.length} 项
                    </p>
                    <p className="m-0 whitespace-pre-wrap break-words text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      {trial.judge.systemContext}
                    </p>
                    <div className="space-y-1.5 pt-1">
                      {trial.judge.checks.map((check, i) => (
                        <div
                          key={i}
                          className="rounded-[var(--radius-sm)] px-3 py-1.5 text-[12px]"
                          style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
                        >
                          <code className="mr-2 font-mono text-[11px]" style={{ color: 'var(--accent-fg)' }}>{check.id}</code>
                          <span>{check.question}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    没有保存 Judge 计划，不判断是否曾调用 Judge。
                  </p>
                )}
              </section>
            </div>

            {/* Tab 3: 快照与原始数据 */}
            <div className={tab === 'snapshot' ? 'space-y-4' : 'hidden'}>
              {trial.agentInput && (
                <>
                  <dl className="m-0 grid grid-cols-[100px_minmax(0,1fr)] gap-x-4 gap-y-2 text-[12px]">
                    <dt style={{ color: 'var(--text-muted)' }}>模型</dt>
                    <dd className="m-0 tabular-nums" style={{ color: 'var(--text-primary)' }}>{trial.agentInput.model}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>端点</dt>
                    <dd className="m-0 break-all font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{trial.agentInput.baseUrl}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>执行模式</dt>
                    <dd className="m-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{trial.agentInput.executionMode}</dd>
                    <dt style={{ color: 'var(--text-muted)' }}>可用工具</dt>
                    <dd className="m-0 font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{trial.agentInput.toolNames.join('、') || '无'}</dd>
                  </dl>

                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>实际 System Prompt 快照</div>
                    <pre
                      className="m-0 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] p-3 font-mono text-[11px] leading-relaxed"
                      style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
                    >
                      {trial.agentInput.systemPrompt}
                    </pre>
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>轮次原始字段</div>
                <pre
                  className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] p-3 font-mono text-[11px] leading-relaxed"
                  style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
                >
                  {JSON.stringify({ id: trial.id, description: trial.description, mode: trial.mode, durationMs: trial.durationMs, reviewTrialId: trialId }, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
