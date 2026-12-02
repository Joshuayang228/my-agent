import { useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import type { DebugSkillEvalReport, SkillEvalCaseReport } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'

const GRADERS = [
  ['SkillActivation', '触发'],
  ['SkillInjection', '指南注入'],
  ['SkillToolBoundary', '工具边界'],
  ['SkillResponse', '回复约束'],
]

export function skillReportNotices(report: DebugSkillEvalReport): string[] {
  const notices: string[] = []
  if (
    !Number.isInteger(report.totalCases) ||
    !Number.isInteger(report.passedCases) ||
    report.totalCases < 0 ||
    report.passedCases < 0 ||
    report.passedCases > report.totalCases ||
    report.totalCases !== report.cases.length ||
    report.passedCases !== report.cases.filter((item) => item.pass).length
  ) {
    notices.push('报告保存计数与逐项内容不一致；保留原值，不重新判分。')
  }
  if (new Set(report.cases.map((item) => item.id)).size !== report.cases.length) {
    notices.push('报告含重复场景标识，按保存顺序分别保留。')
  }
  return notices
}

type SkillEvidenceTab = 'conversation' | 'graders' | 'snapshot'

/**
 * Skill 验收单用例审卷台（对照 Promptfoo / Inspect View 三标签分区）。
 *
 * 背景：把对话、判定依据和技术快照全部纵向堆叠会造成边框套娃与超长滚动流。
 * 设计意图：固定场景头 + 三个轻量下划线子标签（对话与结论 / 判定依据 / 快照与原始数据），
 *           默认首屏只展示「用户输入 → Agent 回复 → 一行判定摘要胶囊」，点击胶囊可直跳判定依据。
 * 关键约束：不运行 grader、不生成激活理由；使用 CSS `hidden` 切换标签以保留全部保存值 DOM 契约
 *           （场景 ID、零耗时、未知 grader 和全部原有证据字段均原值保留）。
 */
export function SkillReportEvidence({ item }: { item: SkillEvalCaseReport }) {
  const [tab, setTab] = useState<SkillEvidenceTab>('conversation')
  const failedGraders = item.graderResults.filter((g) => !g.result.pass).length

  const tabClass = (active: boolean) =>
    `-mb-px cursor-pointer border-0 border-b-2 bg-transparent px-1 py-2 text-[12.5px] transition-colors ${
      active ? 'font-medium' : ''
    }`

  return (
    <div className="space-y-4">
      {/* 顶部标题行 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone={item.pass ? 'success' : 'danger'}>{item.pass ? '通过' : '失败'}</Badge>
          <span className="text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {item.description || '未命名场景'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          <code className="font-mono">{item.id}</code>
          <span>·</span>
          <span className="tabular-nums">{item.durationMs} ms</span>
        </div>
      </div>

      {/* 报错置顶 */}
      {item.error && (
        <div
          className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[12.5px] leading-relaxed"
          style={{
            background: 'color-mix(in srgb, var(--danger) 10%, transparent)',
            color: 'var(--danger)',
          }}
        >
          {item.error}
        </div>
      )}

      {/* 三标签导航 */}
      <div
        role="tablist"
        aria-label="Skill 证据分区"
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
          判定依据（{item.graderResults.length}）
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

      {/* Tab 1: 对话与结论（无边框套娃，清爽阅读流） */}
      <div className={tab === 'conversation' ? 'space-y-4' : 'hidden'}>
        <section className="space-y-1.5" aria-label="用户提问">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>用户提问</span>
            <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              目标 Skill：<strong className="font-medium" style={{ color: 'var(--text-secondary)' }}>{item.input.skill.name}</strong>
              {' · '}预期触发：{item.input.expectedActivation ? '是' : '否'}
            </span>
          </div>
          <div
            className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[13px] leading-relaxed"
            style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
          >
            <p className="m-0 whitespace-pre-wrap break-words">{item.input.userPrompt || '（空输入）'}</p>
          </div>
        </section>

        <section className="space-y-1.5" aria-label="Agent 回复">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>Agent 回复</span>
            <div className="flex flex-wrap items-center gap-3 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>指南注入：{item.evidence.injectionObserved ? '已观察到' : '未观察到'}</span>
              <span>工具调用：<code className="font-mono">{item.evidence.toolCalls.join('、') || '无'}</code></span>
            </div>
          </div>
          <div
            className="rounded-[var(--radius-md)] border px-3.5 py-3 text-[13px] leading-relaxed"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          >
            <p className="m-0 whitespace-pre-wrap break-words">{item.evidence.agentText || '（空）'}</p>
          </div>
        </section>

        {/* 一行判定摘要胶囊，点击跳「判定依据」 */}
        <section className="space-y-1.5" aria-label="判定摘要">
          <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>自动判定</span>
          <div className="flex flex-wrap gap-2">
            {item.graderResults.map((grader, index) => {
              const label = GRADERS.find(([name]) => name === grader.graderName)?.[1] ?? grader.graderName
              return (
                <ActionButton
                  key={`${index}:${grader.graderName}`}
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
                  <span>{label}</span>
                </ActionButton>
              )
            })}
          </div>
        </section>
      </div>

      {/* Tab 2: 判定依据 */}
      <section className={tab === 'graders' ? 'space-y-3' : 'hidden'} aria-label="逐项判定证据">
        <div className="divide-y divide-[var(--border-subtle)]" style={{ borderColor: 'var(--border-subtle)' }}>
          {item.graderResults.map((grader, index) => {
            const label = GRADERS.find(([name]) => name === grader.graderName)?.[1] ?? grader.graderName
            return (
              <div
                key={`${index}:${grader.graderName}`}
                className="space-y-1.5 py-3 first:pt-0"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={grader.result.pass ? 'success' : 'danger'}>
                    {grader.result.pass ? '通过' : '失败'}
                  </Badge>
                  <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    {label}
                  </span>
                  {label !== grader.graderName && (
                    <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {grader.graderName}
                    </span>
                  )}
                </div>
                {grader.result.violations.length > 0 && (
                  <p className="m-0 whitespace-pre-wrap break-words text-[12.5px]" style={{ color: 'var(--danger)' }}>
                    违规：{grader.result.violations.join('；')}
                  </p>
                )}
                {grader.result.evidence.length > 0 ? (
                  <ul className="m-0 space-y-1 pl-4 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {grader.result.evidence.map((text, position) => (
                      <li key={position} className="whitespace-pre-wrap break-words">{text}</li>
                    ))}
                  </ul>
                ) : (
                  grader.result.violations.length === 0 && (
                    <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>无违规</p>
                  )
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Tab 3: 快照与原始数据 */}
      <section className={tab === 'snapshot' ? 'space-y-4' : 'hidden'} aria-label="快照与原始数据">
        <dl className="m-0 grid grid-cols-[100px_minmax(0,1fr)] gap-x-4 gap-y-2 text-[12px]">
          <dt style={{ color: 'var(--text-muted)' }}>场景标识</dt>
          <dd className="m-0 font-mono" style={{ color: 'var(--text-primary)' }}><code>{item.id}</code></dd>
          <dt style={{ color: 'var(--text-muted)' }}>耗时</dt>
          <dd className="m-0 tabular-nums" style={{ color: 'var(--text-primary)' }}>{item.durationMs} ms</dd>
          <dt style={{ color: 'var(--text-muted)' }}>目标 Skill</dt>
          <dd className="m-0" style={{ color: 'var(--text-primary)' }}>
            {item.input.skill.name} · {item.input.skill.version} · {item.input.skill.source}
          </dd>
          <dt style={{ color: 'var(--text-muted)' }}>Skill 指纹</dt>
          <dd className="m-0 break-all font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}><code>{item.input.skill.fingerprint}</code></dd>
          <dt style={{ color: 'var(--text-muted)' }}>激活工具</dt>
          <dd className="m-0 font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{item.input.skill.toolName}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>允许工具</dt>
          <dd className="m-0 font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>{item.input.allowedTools.join('、') || '无'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>模型与端点</dt>
          <dd className="m-0 break-all font-mono text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            {item.input.model || '未记录'} · {item.input.baseUrl || '未记录'}
          </dd>
        </dl>

        <div className="space-y-1.5 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>激活 Trace</div>
          {item.evidence.activations.length ? (
            <pre
              className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-md)] p-3 font-mono text-[11px] leading-relaxed"
              style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
            >
              {JSON.stringify(item.evidence.activations, null, 2)}
            </pre>
          ) : (
            <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>无激活记录</p>
          )}
        </div>
      </section>
    </div>
  )
}
