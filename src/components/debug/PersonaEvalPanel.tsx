import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy } from 'lucide-react'
import type {
  DebugEvalSuite,
  DebugPersonaEvalIndex,
  DebugPersonaEvalReport,
  PersonaEvalHumanReview,
  PersonaEvalHumanReviewInput,
} from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { EvalRunActionButtons, EvalRunOutputDrawer, useEvalRunner } from './EvalRunnerSection'
import { QualityReportReading } from './QualityReportReading'
import { PersonaReportEvidence, personaReportNotices, personaReviewKey, personaTrialId } from './PersonaReportEvidence'

const PERSONA_SUITES: readonly DebugEvalSuite[] = ['mock', 'persona-real']
const formatDate = (value: string) => {
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return value || '时间未记录'
  return new Date(parsed).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/**
 * 人格验收阅读、人工审阅与受控运行面板。
 *
 * 背景：报告 / 审阅的迟到响应曾覆盖当前文件，刷新也会跳回最新报告；旧版顶部存在「启动验收套件」大折叠框与两行重复摘要。
 * 设计意图：收拢为一行紧致顶栏（左：历史报告下拉 + 结论/模式标识 + 审阅进度；右：仅模拟试跑 / 真实验收按钮），下方直接进入左右双栏。
 * 关键约束：打开页面不运行 Eval；报告不重判分，审阅失败不能伪装未审阅，跨文件迟到写入不污染当前展示；明确区分模拟试跑与真实验收。
 */
export function PersonaEvalPanel({ revision = 0, hideRunner = false }: { revision?: number; hideRunner?: boolean } = {}) {
  const [index, setIndex] = useState<DebugPersonaEvalIndex | null>(null)
  const [report, setReport] = useState<DebugPersonaEvalReport | null>(null)
  const [selectedFile, setSelectedFile] = useState('')
  const [selectedCase, setSelectedCase] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [missing, setMissing] = useState(false)
  const [humanReviews, setHumanReviews] = useState<Record<string, PersonaEvalHumanReview>>({})
  const [reviewsReady, setReviewsReady] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [reviewsLoading, setReviewsLoading] = useState(false)
  const [reviewReadFailed, setReviewReadFailed] = useState(false)

  const request = useRef(0), reviewRequest = useRef(0), desired = useRef(''), displayed = useRef(''), live = useRef(true)
  const currentReport = useRef<DebugPersonaEvalReport | null>(null)

  const readReviews = useCallback(async (file: string) => {
    const own = ++reviewRequest.current
    setReviewError(''); setReviewsLoading(true)
    try {
      const read = window.electronAPI?.debug?.personaEvalHumanReviewsList
      if (!read) throw new Error('unavailable')
      const reviews = await read(file)
      if (own !== reviewRequest.current || displayed.current !== file || !live.current) return
      setHumanReviews(Object.fromEntries(reviews.filter((item) => item.reportFileName === file).map((item) => [personaReviewKey(item.scenarioId, item.trialId), item])))
      setReviewsReady(true); setReviewReadFailed(false)
    } catch {
      if (own === reviewRequest.current && live.current) {
        setReviewReadFailed(true)
        setReviewError('人工审阅读取失败；已有审阅仅为上次成功快照，禁止覆盖未读取记录。')
      }
    } finally {
      if (own === reviewRequest.current && live.current) setReviewsLoading(false)
    }
  }, [])

  const commit = useCallback((next: DebugPersonaEvalReport | null, target: string) => {
    if ((next?.fileName ?? '') !== displayed.current) {
      setSelectedCase(undefined); setHumanReviews({}); setReviewsReady(false); reviewRequest.current++
    }
    displayed.current = next?.fileName ?? ''; currentReport.current = next
    setReport(next); setMissing(Boolean(target && !next))
    if (next) void readReviews(next.fileName)
  }, [readReviews])

  const loadIndex = useCallback(async (preferred?: string) => {
    const own = ++request.current
    if (preferred) desired.current = preferred
    setLoading(true); setError(''); setUnavailable(false)
    const debug = window.electronAPI?.debug
    if (!debug?.personaEvalReports || !debug.personaEvalReportGet) { setUnavailable(true); setLoading(false); return }
    try {
      const nextIndex = await debug.personaEvalReports()
      if (own !== request.current || !live.current) return
      const target = desired.current || nextIndex.latest?.fileName || ''
      const next = target && nextIndex.latest?.fileName === target ? nextIndex.latest : target ? await debug.personaEvalReportGet(target) : null
      if (own !== request.current || !live.current) return
      if (next && next.fileName !== target) throw new Error('identity mismatch')
      desired.current = target; setSelectedFile(target); setIndex(nextIndex); commit(next, target)
    } catch {
      if (own === request.current && live.current) setError('人格报告读取失败；已有报告保留，未读取的数量未知。')
    } finally {
      if (own === request.current && live.current) setLoading(false)
    }
  }, [commit])

  const selectReport = async (file: string) => {
    const own = ++request.current; desired.current = file; setSelectedFile(file); setLoading(true); setError('')
    try {
      const read = window.electronAPI?.debug?.personaEvalReportGet
      if (!read) throw new Error('unavailable')
      const next = await read(file)
      if (own !== request.current || !live.current) return
      if (next && next.fileName !== file) throw new Error('identity mismatch')
      commit(next, file)
    } catch {
      if (own === request.current && live.current) setError('所选人格报告读取失败；上次成功报告保留。')
    } finally {
      if (own === request.current && live.current) setLoading(false)
    }
  }

  const runner = useEvalRunner({
    revision,
    suites: PERSONA_SUITES,
    onSuiteCompleted: (suite, latestReportFile) => {
      if (suite === 'persona-real' || suite === 'mock') void loadIndex(latestReportFile)
    },
  })

  useEffect(() => {
    live.current = true
    void loadIndex()
    return () => { live.current = false; request.current++; reviewRequest.current++ }
  }, [loadIndex, revision])

  const reviewBelongs = (input: Pick<PersonaEvalHumanReview, 'reportFileName' | 'scenarioId' | 'trialId'>) => {
    const current = currentReport.current
    const scenarios = current?.scenarios.filter((item) => item.id === input.scenarioId) ?? []
    return (
      reviewsReady &&
      !reviewsLoading &&
      !reviewReadFailed &&
      !loading &&
      input.reportFileName === selectedFile &&
      input.reportFileName === displayed.current &&
      scenarios.length === 1 &&
      scenarios[0].trials.some((_, i) => personaTrialId(input.scenarioId, i) === input.trialId)
    )
  }

  const saveHumanReview = async (input: PersonaEvalHumanReviewInput): Promise<boolean> => {
    if (!reviewBelongs(input)) return false
    setReviewError('')
    try {
      const save = window.electronAPI?.debug?.personaEvalHumanReviewSave
      if (!save) throw new Error('unavailable')
      const result = await save(input)
      if (!result.ok) throw new Error('save failed')
      if (live.current && displayed.current === input.reportFileName) await readReviews(input.reportFileName)
      return true
    } catch {
      if (live.current && displayed.current === input.reportFileName) setReviewError('保存人工审阅失败，草稿保留；自动报告未改变。')
      return false
    }
  }

  const deleteHumanReview = async (input: Pick<PersonaEvalHumanReview, 'reportFileName' | 'scenarioId' | 'trialId'>): Promise<boolean> => {
    if (!reviewBelongs(input)) return false
    setReviewError('')
    try {
      const remove = window.electronAPI?.debug?.personaEvalHumanReviewDelete
      if (!remove) throw new Error('unavailable')
      const result = await remove(input)
      if (!result.ok) throw new Error('delete failed')
      if (live.current && displayed.current === input.reportFileName) await readReviews(input.reportFileName)
      return true
    } catch {
      if (live.current && displayed.current === input.reportFileName) setReviewError('清空人工审阅失败，保存记录保留。')
      return false
    }
  }

  const running = runner.statusKnown && (runner.status.suite === 'persona-real' || runner.status.suite === 'mock') && runner.status.state === 'running'
  const isMockSource = (item?: { baseUrl?: string; model?: string; mode?: string } | null) =>
    Boolean(item && (item.mode === 'mock' || item.baseUrl?.startsWith('mock://') || item.model === 'mock'))
  const isMock = isMockSource(report)
  const rawScenarios = report?.scenarios ?? []
  const ambiguousIds = new Set(
    rawScenarios.filter((item, i) => rawScenarios.some((other, j) => i !== j && other.id === item.id)).map((item) => item.id),
  )
  const rows = report?.scenarios.map((source) => {
    const scenarioTrialCount = source.trials.length
    const reviewedCount = ambiguousIds.has(source.id)
      ? 0
      : source.trials.filter((_, i) => Boolean(humanReviews[personaReviewKey(source.id, personaTrialId(source.id, i))])).length
    const needsReview = reviewsReady && !ambiguousIds.has(source.id) && reviewedCount < scenarioTrialCount
    return {
      id: source.id,
      title: source.description,
      pass: source.pass,
      caption: `${source.passes}/${source.k} 轮通过${reviewsReady ? (needsReview ? ' · 待审阅' : ' · 已审阅') : ''}`,
      needsReview,
      source,
    }
  }) ?? []
  const trials = report?.scenarios.flatMap((item) => item.trials) ?? []
  const reviewKeys = new Set(
    report?.scenarios
      .filter((item) => !ambiguousIds.has(item.id))
      .flatMap((item) => item.trials.map((_, i) => personaReviewKey(item.id, personaTrialId(item.id, i)))) ?? [],
  )
  const reviews = Object.entries(humanReviews).filter(([key]) => reviewKeys.has(key)).map(([, review]) => review)

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3" data-testid="persona-eval-panel">
      {/* 真正单行 Run Header：左历史报告 + 模式/模型，右通过率/审阅数 + 运行按钮 */}
      <SurfaceCard padding="none" className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-3.5 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {index && index.reports.length > 0 && (
            <div className="w-[240px] max-w-full shrink-0">
              <SelectField aria-label="选择 Eval 历史报告" value={selectedFile} onChange={(event) => void selectReport(event.target.value)}>
                {selectedFile && !index.reports.some((item) => item.fileName === selectedFile) && (
                  <option value={selectedFile}>{selectedFile}（未在当前索引）</option>
                )}
                {index.reports.map((item) => (
                  <option key={item.fileName} value={item.fileName}>
                    {formatDate(item.timestamp)} · {item.passedScenarios}/{item.totalScenarios} · {isMockSource(item) ? '模拟' : '真实'}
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
                {report.model || '未记录模型'} · pass^{report.k}
              </span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {report && (
            <>
              <span
                className="text-[12.5px] font-semibold"
                style={{ color: isMock ? 'var(--text-secondary)' : report.pass ? 'var(--success)' : 'var(--danger)' }}
              >
                {report.passedScenarios}/{report.totalScenarios} 场景
              </span>
              <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                审阅 {reviewsReady ? `${reviews.length}/${trials.length}` : '—'}
              </span>
              <ActionButton
                size="sm"
                variant="plain"
                className="!min-h-0 px-1.5 py-1 text-[11.5px]"
                title="复制当前报告 JSON"
                aria-label="复制当前报告 JSON"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(JSON.stringify(report, null, 2))
                    .catch(() => setError('复制报告失败，请检查剪贴板权限。'))
                }}
              >
                <Copy size={12} />
              </ActionButton>
            </>
          )}
          {!hideRunner && <EvalRunActionButtons runner={runner} />}
        </div>
      </SurfaceCard>

      {!hideRunner && <EvalRunOutputDrawer runner={runner} suites={PERSONA_SUITES} />}

      {unavailable && <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }} role="status">人格报告接口不可用。</p>}
      {error && <div className="flex items-center gap-2 text-[12.5px]" role="alert"><p className="m-0">{error}</p><ActionButton size="sm" onClick={() => void loadIndex()}>重试</ActionButton></div>}
      {loading && !report && <p className="m-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }} role="status">正在读取报告…</p>}
      {missing && <p className="m-0 text-[12.5px]" role="status">未找到指定报告：<code>{selectedFile}</code></p>}
      {running && <p className="m-0 text-[12.5px]" style={{ color: 'var(--accent-fg)' }} role="status">人格验收正在运行，完成后自动刷新结果…</p>}
      {!report && !loading && !unavailable && !error && !missing && index && (
        <p className="m-0 text-[13px]" style={{ color: 'var(--text-muted)' }}>暂无人格验收报告，可点击右上角按钮运行。</p>
      )}

      {report && !running && (
        <div className="flex min-h-0 flex-1 flex-col gap-2" data-testid="persona-eval-report">
          {personaReportNotices(report).map((notice) => (
            <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }} key={notice}>{notice}</p>
          ))}
          {reviewError && (
            <div className="flex items-center gap-2 text-[12px]" role="alert">
              <p className="m-0">{reviewError}</p>
              <ActionButton size="sm" onClick={() => void readReviews(report.fileName)}>重试读取审阅</ActionButton>
            </div>
          )}
          <QualityReportReading
            hideHeader
            enableUnreviewedFilter={reviewsReady}
            title={`pass^${report.k} · ${report.model || '未记录模型'}`}
            result={`${report.passedScenarios}/${report.totalScenarios} 场景通过`}
            pass={report.pass}
            judgment="自动 + 人工"
            cases={rows}
            selectedKey={selectedCase}
            onSelect={setSelectedCase}
            renderEvidence={(item) => (
              <PersonaReportEvidence
                reportFileName={report.fileName}
                scenario={item.source}
                reviews={humanReviews}
                reviewsReady={reviewsReady}
                reviewWritable={!reviewsLoading && !reviewReadFailed && report.fileName === selectedFile && !loading}
                ambiguous={ambiguousIds.has(item.id)}
                onSave={saveHumanReview}
                onDelete={deleteHumanReview}
              />
            )}
          />
        </div>
      )}
    </section>
  )
}
