import { useCallback, useEffect, useRef, useState } from 'react'
import type { DebugEvalSuite, DebugSkillEvalIndex, DebugSkillEvalReport } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { EvalRunActionButtons, EvalRunOutputDrawer, useEvalRunner } from './EvalRunnerSection'
import { QualityReportReading } from './QualityReportReading'
import { SkillReportEvidence, skillReportNotices } from './SkillReportEvidence'

const SKILL_SUITES: readonly DebugEvalSuite[] = ['skill']
const reportTime = (value: string) => {
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return value || '时间未记录'
  return new Date(parsed).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/**
 * Skill 验收阅读与受控运行面板。
 *
 * 背景：报告切换的迟到响应和缺失文件回退曾把其他运行当作当前证据；旧版顶部存在「启动验收套件」大折叠框与两行重复摘要。
 * 设计意图：收拢为一行紧致顶栏（左：历史报告下拉 + 结论与真实/模拟标识；右：仅 Skill 验收运行按钮），下方直接进入左右双栏因果证据。
 * 关键约束：不自动运行 Eval、不重新判分；首次失败不造空索引，刷新保留旧快照但明确来源，卸载后的响应不能提交；明确区分模拟试跑与真实验收。
 */
export function SkillEvalPanel({ revision = 0 }: { revision?: number } = {}) {
  const [index, setIndex] = useState<DebugSkillEvalIndex | null>(null)
  const [report, setReport] = useState<DebugSkillEvalReport | null>(null)
  const [selectedFile, setSelectedFile] = useState('')
  const [selectedCase, setSelectedCase] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [missing, setMissing] = useState(false)
  const request = useRef(0), desiredFile = useRef(''), displayedFile = useRef('')

  const commitReport = useCallback((next: DebugSkillEvalReport | null, target: string) => {
    if ((next?.fileName ?? '') !== displayedFile.current) setSelectedCase(undefined)
    displayedFile.current = next?.fileName ?? ''
    setReport(next)
    setMissing(Boolean(target && !next))
  }, [])

  const loadIndex = useCallback(async (preferredFile?: string) => {
    const own = ++request.current
    if (preferredFile) desiredFile.current = preferredFile
    setLoading(true); setError(''); setUnavailable(false)
    const debug = window.electronAPI?.debug
    if (!debug?.skillEvalReports || !debug.skillEvalReportGet) { setUnavailable(true); setLoading(false); return }
    try {
      const nextIndex = await debug.skillEvalReports()
      if (own !== request.current) return
      const target = desiredFile.current || nextIndex.latest?.fileName || ''
      const next = target && nextIndex.latest?.fileName === target ? nextIndex.latest : target ? await debug.skillEvalReportGet(target) : null
      if (own !== request.current) return
      if (next && next.fileName !== target) throw new Error('report identity mismatch')
      desiredFile.current = target; setSelectedFile(target); setIndex(nextIndex); commitReport(next, target)
    } catch {
      if (own === request.current) setError('Skill 报告读取失败；已有报告保留，未读取的数量未知。')
    } finally {
      if (own === request.current) setLoading(false)
    }
  }, [commitReport])

  const selectReport = async (fileName: string) => {
    const own = ++request.current
    desiredFile.current = fileName; setSelectedFile(fileName); setLoading(true); setError(''); setUnavailable(false)
    const debug = window.electronAPI?.debug
    if (!debug?.skillEvalReportGet) { setUnavailable(true); setLoading(false); return }
    try {
      const next = await debug.skillEvalReportGet(fileName)
      if (own !== request.current) return
      if (next && next.fileName !== fileName) throw new Error('report identity mismatch')
      commitReport(next, fileName)
    } catch {
      if (own === request.current) setError('所选 Skill 报告读取失败；上次成功报告保留。')
    } finally {
      if (own === request.current) setLoading(false)
    }
  }

  const runner = useEvalRunner({
    revision,
    suites: SKILL_SUITES,
    onSuiteCompleted: (suite, latestReportFile) => {
      if (suite === 'skill') void loadIndex(latestReportFile)
    },
  })

  useEffect(() => {
    void loadIndex()
    return () => { request.current++ }
  }, [loadIndex, revision])

  const running = runner.statusKnown && runner.status.suite === 'skill' && runner.status.state === 'running'
  const isMock = report?.mode === 'mock'
  const rows = report?.cases.map((item) => ({
    id: item.id,
    title: item.description,
    pass: item.pass,
    caption: `${item.graderResults.length} 项判定 · ${item.durationMs} ms`,
    source: item,
  })) ?? []

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3" data-testid="skill-eval-panel">
      {/* 真正单行 Run Header：左历史报告 + 模式/模型，右通过率 + 运行按钮 */}
      <SurfaceCard padding="none" className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-3.5 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {index && index.reports.length > 0 && (
            <div className="w-[240px] max-w-full shrink-0">
              <SelectField aria-label="Skill Eval 历史报告" value={selectedFile} onChange={(event) => void selectReport(event.target.value)}>
                {selectedFile && !index.reports.some((item) => item.fileName === selectedFile) && (
                  <option value={selectedFile}>{selectedFile}（未在当前索引）</option>
                )}
                {index.reports.map((item) => (
                  <option key={item.fileName} value={item.fileName}>
                    {reportTime(item.timestamp)} · {item.passedCases}/{item.totalCases} · {item.mode === 'mock' ? '模拟' : '真实'}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          {report && (
            <div className="flex min-w-0 items-center gap-2 text-[12px]">
              <Badge tone={isMock ? 'neutral' : 'accent'}>
                {isMock ? '模拟试跑' : '真实验收'}
              </Badge>
              <span className="truncate tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }} title={report.model}>
                {report.model || '未记录模型'}
              </span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {report && (
            <span
              className="text-[12.5px] font-semibold"
              style={{ color: isMock ? 'var(--text-secondary)' : report.pass ? 'var(--success)' : 'var(--danger)' }}
            >
              {report.passedCases}/{report.totalCases} 通过
            </span>
          )}
          <EvalRunActionButtons runner={runner} />
        </div>
      </SurfaceCard>

      <EvalRunOutputDrawer runner={runner} suites={SKILL_SUITES} />

      {unavailable && <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }} role="status">Skill 报告接口不可用。</p>}
      {error && <div className="flex items-center gap-2 text-[12.5px]" role="alert"><p className="m-0">{error}</p><ActionButton size="sm" onClick={() => void loadIndex()}>重试</ActionButton></div>}
      {loading && !report && <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }} role="status">正在读取报告…</p>}
      {running && <p className="m-0 text-[12.5px]" style={{ color: 'var(--accent-fg)' }} role="status">Skill 验收正在运行，完成后自动刷新结果…</p>}
      {missing && <p className="m-0 text-[12.5px]" role="status">未找到指定报告：<code>{selectedFile}</code></p>}
      {!running && !loading && !unavailable && !error && index && !report && !missing && (
        <p className="m-0 text-[13px]" style={{ color: 'var(--text-muted)' }} role="status">暂无 Skill 验收报告，可点击右上角按钮运行。</p>
      )}

      {report && !running && (
        <div className="flex min-h-0 flex-1 flex-col gap-2" data-testid="skill-eval-report">
          {skillReportNotices(report).map((notice) => (
            <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }} role="status" key={notice}>{notice}</p>
          ))}
          <QualityReportReading
            hideHeader
            title={`${isMock ? '模拟试跑' : '真实验收'} · ${report.model || '未记录模型'}`}
            result={`${report.passedCases}/${report.totalCases} 通过`}
            pass={report.pass}
            judgment="自动 Grader"
            cases={rows}
            selectedKey={selectedCase}
            onSelect={setSelectedCase}
            renderEvidence={(item) => <SkillReportEvidence item={item.source} />}
          />
        </div>
      )}
    </section>
  )
}
