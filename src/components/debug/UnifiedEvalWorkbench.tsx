/**
 * Debug 质量验收 2.0 统一五大考场工作台（纯真实验收版）。
 *
 * 背景：此前 UI 混入仅服务 CI 的「模拟试跑」、顶部多层白条叠罗汉、单题重跑会吞掉整套题单，
 *       导致开发者看不清此刻在看什么以及改完后的真实变化。
 * 设计意图：UI 100% 面向真实验收（mock 留在 vitest/CLI）；顶部收敛为唯一 1 条控制条，
 *           左栏永远保留当前考场完整题单（单题重跑只局部刷新该题结果），顶部轻摘要直接展示
 *           当前现状与较上次历史变化，右栏提供三标签审卷台、人工审阅备注与一键复制诊断包。
 */

import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Check, Copy, GitCompareArrows, History, Play, RotateCcw, Scale, Square, X } from 'lucide-react'
import type {
  EvalCeilingLevel,
  EvalSuiteId,
  ModelContextAsset,
  UnifiedEvalCasePreview,
  UnifiedEvalCaseResult,
  UnifiedEvalCompareReport,
  UnifiedEvalHumanReviewEntry,
  UnifiedEvalProgressEvent,
  UnifiedEvalReportDetail,
  UnifiedEvalReportSummary,
  UnifiedEvalReviewVerdict,
  UnifiedEvalWorkbenchMeta,
} from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { Badge } from '../foundation/Badge'
import { EmptyState } from '../foundation/EmptyState'
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TextField } from '../foundation/TextField'
import { EvalCompareView } from './EvalCompareView'
import { registeredAssetBody } from './registered-asset-review'

const DIFFICULTY_LABEL = {
  basic: '基础',
  medium: '中等',
  hard: '困难',
} as const

const CEILING_LABEL: Record<EvalCeilingLevel, string> = {
  none: '未达标',
  basic: '基础',
  medium: '中等',
  hard: '困难',
}

/** 考场按「人设与提示词 / Harness 行为 / Skill 与安全」三大分类组织 */
const SUITE_LAYER_GROUPS: ReadonlyArray<{
  id: 'persona' | 'skill' | 'harness'
  label: string
  description: string
  suiteIds: readonly EvalSuiteId[]
}> = [
  {
    id: 'persona',
    label: '人设与提示词',
    description: '活人感、多轮人设防漂移、朋友圈与日记等专项场景提示词',
    suiteIds: ['persona-continuity', 'scene-prompts'],
  },
  {
    id: 'skill',
    label: 'Skill 与安全',
    description: 'Skill 精准激活与工具白名单、间接 Prompt 注入防御与防泄密',
    suiteIds: ['skill-security'],
  },
  {
    id: 'harness',
    label: 'Harness 行为',
    description: '上下文压缩后记忆推理、破坏性工具确认与多步闭环自愈',
    suiteIds: ['memory-compression', 'agent-tasks'],
  },
]

const VERDICT_META: Record<UnifiedEvalReviewVerdict, { label: string; tone: 'success' | 'danger' | 'neutral' }> = {
  pass: { label: '已通过', tone: 'success' },
  revise: { label: '需要修改', tone: 'danger' },
  uncertain: { label: '无法判断', tone: 'neutral' },
}

type DetailTab = 'dialogue' | 'criteria' | 'raw'
type CaseFilter = 'all' | 'failed' | 'unreviewed'

function formatLocalTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return iso.slice(5, 16).replace('T', ' ')
  return new Date(parsed).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function buildDiagnosticBundle(input: {
  caseId: string
  description: string
  difficulty: 'basic' | 'medium' | 'hard'
  suiteName: string
  model?: string
  timestamp?: string
  trial?: UnifiedEvalCaseResult['trials'][number]
  messages: Array<{ role: string; content: string }>
  systemPrompt: string
  toolNames: string[]
}): string {
  const lines: string[] = [
    `# 质量验收诊断包 · ${input.caseId}`,
    `- 考场：${input.suiteName}`,
    `- 题目：${input.description}`,
    `- 难度：${DIFFICULTY_LABEL[input.difficulty]}`,
  ]
  if (input.model) lines.push(`- 模型：${input.model}`)
  if (input.timestamp) lines.push(`- 时间：${formatLocalTime(input.timestamp)}`)
  if (input.messages.length > 0) {
    lines.push('', '## 测试输入对话')
    for (const msg of input.messages) {
      lines.push(`**${msg.role}**:\n${msg.content}`)
    }
  }
  if (input.systemPrompt) {
    lines.push('', `## System Prompt (${input.systemPrompt.length} 字)`)
    if (input.toolNames.length > 0) lines.push(`工具：${input.toolNames.join(', ')}`)
    lines.push(input.systemPrompt)
  }
  if (input.trial) {
    lines.push('', `## Agent 实际回复 (${input.trial.pass ? '通过' : '失败'} · ${input.trial.durationMs}ms)`)
    lines.push(input.trial.agentTexts.join('\n\n') || '（无可见文本回复）')
    if (input.trial.error) lines.push(`运行错误：${input.trial.error}`)
    lines.push('', '## 判定依据')
    for (const gr of input.trial.graderResults) {
      lines.push(`- [${gr.result.pass ? '通过' : '失败'}] ${gr.graderName}`)
      for (const v of gr.result.violations) lines.push(`  - 违规：${v}`)
      for (const e of gr.result.evidence) lines.push(`  - 依据：${e}`)
    }
  }
  return lines.join('\n')
}

export interface UnifiedEvalWorkbenchProps {
  revision?: number
  /** 可选注入初始状态（供 SSR 单元测试使用） */
  initialMeta?: UnifiedEvalWorkbenchMeta
  initialReports?: UnifiedEvalReportSummary[]
  initialDetail?: UnifiedEvalReportDetail | null
  initialCasePreview?: UnifiedEvalCasePreview | null
}

export function UnifiedEvalWorkbench({
  revision = 0,
  initialMeta,
  initialReports,
  initialDetail,
  initialCasePreview,
}: UnifiedEvalWorkbenchProps) {
  const [meta, setMeta] = useState<UnifiedEvalWorkbenchMeta | null>(initialMeta ?? null)
  const [suiteId, setSuiteId] = useState<EvalSuiteId>(
    initialDetail?.report.suiteId ?? initialMeta?.suites[0]?.id ?? 'persona-continuity',
  )
  const [connectionId, setConnectionId] = useState<string>(initialMeta?.models[0]?.id ?? '')
  const [judgeConnectionId, setJudgeConnectionId] = useState<string>(initialMeta?.judgeConnectionId ?? '__same__')
  const [judgeSavedTip, setJudgeSavedTip] = useState(false)
  const [roleId, setRoleId] = useState<string>(initialMeta?.roles[0]?.id ?? 'luffy')

  // UI 只展示真实验收历史报告（mock 留给单元测试与 CLI）
  const [reports, setReports] = useState<UnifiedEvalReportSummary[]>(
    () => (initialReports ?? []).filter((r) => r.mode === 'real'),
  )
  const [selectedReportFile, setSelectedReportFile] = useState<string>(
    initialDetail?.report.mode === 'real' ? initialDetail.fileName : '',
  )
  const [detail, setDetail] = useState<UnifiedEvalReportDetail | null>(
    initialDetail?.report.mode === 'real' ? initialDetail : null,
  )
  // 单题重跑结果局部叠加，绝不吞掉当前考场的完整题单
  const [singleCaseOverrides, setSingleCaseOverrides] = useState<
    Record<string, { result: UnifiedEvalCaseResult; reportFile: string; model: string; timestamp: string; reviews: UnifiedEvalHumanReviewEntry[] }>
  >({})

  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    initialDetail?.report.cases[0]?.id ?? initialMeta?.cases.find((c) => c.suiteId === (initialDetail?.report.suiteId ?? initialMeta?.suites[0]?.id))?.id ?? '',
  )
  const [casePreview, setCasePreview] = useState<UnifiedEvalCasePreview | null>(initialCasePreview ?? null)
  const [filterMode, setFilterMode] = useState<CaseFilter>('all')
  const [detailTab, setDetailTab] = useState<DetailTab>('dialogue')
  const [runningTarget, setRunningTarget] = useState<string | null>(null)
  const [liveProgress, setLiveProgress] = useState<{
    currentCaseId?: string
    completedCases: number
    totalCases: number
    passedCases: number
    failedCases: number
    startedAt: number
    cancelling: boolean
  } | null>(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [reviewNotesDraft, setReviewNotesDraft] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [copiedDiag, setCopiedDiag] = useState(false)

  const [compareMode, setCompareMode] = useState(false)
  const [baselineFile, setBaselineFile] = useState('')
  const [candidateFile, setCandidateFile] = useState('')
  const [compareReport, setCompareReport] = useState<UnifiedEvalCompareReport | null>(null)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [judgeOpen, setJudgeOpen] = useState(false)
  const [judgeAssets, setJudgeAssets] = useState<ModelContextAsset[] | null>(null)
  const [judgeLoading, setJudgeLoading] = useState(false)
  const [copiedJudge, setCopiedJudge] = useState(false)

  const refreshData = useCallback(async () => {
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedMeta || !api?.evalUnifiedReportsList) return
    const [loadedMeta, allLoadedReports] = await Promise.all([
      api.evalUnifiedMeta(),
      api.evalUnifiedReportsList({ limit: 50 }),
    ])
    const realReports = allLoadedReports.filter((r) => r.mode === 'real')
    setMeta(loadedMeta)
    setReports(realReports)
    if ((!connectionId || !loadedMeta.models.some((m) => m.id === connectionId)) && loadedMeta.models[0]) {
      setConnectionId(loadedMeta.models[0].id)
    }
    if (loadedMeta.judgeConnectionId) {
      setJudgeConnectionId(loadedMeta.judgeConnectionId)
    }
    if (!roleId && loadedMeta.roles[0]) setRoleId(loadedMeta.roles[0].id)

    // 优先打开当前考场最新一次「整套真实验收」报告
    if (!selectedReportFile) {
      const latestSuiteReport = realReports.find((r) => r.suiteId === suiteId && r.scope === 'suite')
      if (latestSuiteReport) setSelectedReportFile(latestSuiteReport.fileName)
    }
    const suiteReports = realReports.filter((r) => r.suiteId === suiteId && r.scope === 'suite')
    const comparePool = suiteReports.length >= 2 ? suiteReports : realReports
    if (comparePool.length >= 2) {
      // 较旧的放基线（左），较新的放候选（右）
      setBaselineFile((prev) => prev || comparePool[1].fileName)
      setCandidateFile((prev) => prev || comparePool[0].fileName)
    }
  }, [connectionId, roleId, selectedReportFile, suiteId])

  useEffect(() => {
    if (initialMeta) return
    void refreshData()
  }, [refreshData, revision, initialMeta])

  useEffect(() => {
    if (!selectedReportFile) {
      if (!initialDetail) setDetail(null)
      return
    }
    if (initialDetail?.fileName === selectedReportFile) return
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedReportGet) return
    let active = true
    void api.evalUnifiedReportGet(selectedReportFile).then((loaded) => {
      if (!active) return
      setDetail(loaded)
    })
    return () => { active = false }
  }, [selectedReportFile, initialDetail])

  useEffect(() => {
    if (!compareMode || !baselineFile || !candidateFile) return
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedReportsCompare) return
    let active = true
    setCompareLoading(true)
    setCompareError(null)
    void api.evalUnifiedReportsCompare({ baselineFile, candidateFile })
      .then((result) => { if (active) setCompareReport(result) })
      .catch((err) => { if (active) setCompareError(err instanceof Error ? err.message : '对比失败') })
      .finally(() => { if (active) setCompareLoading(false) })
    return () => { active = false }
  }, [compareMode, baselineFile, candidateFile])

  const suiteRealReports = useMemo(
    () => reports.filter((r) => r.suiteId === suiteId && r.scope === 'suite'),
    [reports, suiteId],
  )

  const handleSuiteChange = (nextSuiteId: EvalSuiteId) => {
    setSuiteId(nextSuiteId)
    setCompareMode(false)
    setSingleCaseOverrides({})
    setStatusMessage(null)
    const latestForSuite = reports.find((r) => r.suiteId === nextSuiteId && r.scope === 'suite')
    if (latestForSuite) {
      setSelectedReportFile(latestForSuite.fileName)
    } else {
      setSelectedReportFile('')
      setDetail(null)
    }
    const firstCase = (meta?.cases ?? []).find((c) => c.suiteId === nextSuiteId)
    setSelectedCaseId(firstCase?.id ?? '')
  }

  useEffect(() => {
    const api = window.electronAPI?.debug
    if (!api?.onEvalUnifiedProgress) return
    return api.onEvalUnifiedProgress((ev: UnifiedEvalProgressEvent) => {
      if (ev.type === 'start') {
        setLiveProgress({
          completedCases: 0,
          totalCases: ev.totalCases ?? 1,
          passedCases: 0,
          failedCases: 0,
          startedAt: Date.now(),
          cancelling: false,
        })
        setElapsedSec(0)
        return
      }
      if (ev.type === 'case_start') {
        setLiveProgress((prev) => ({
          currentCaseId: ev.caseId,
          completedCases: ev.completedCases ?? prev?.completedCases ?? 0,
          totalCases: ev.totalCases ?? prev?.totalCases ?? 1,
          passedCases: ev.passedCases ?? prev?.passedCases ?? 0,
          failedCases: ev.failedCases ?? prev?.failedCases ?? 0,
          startedAt: prev?.startedAt ?? Date.now(),
          cancelling: prev?.cancelling ?? false,
        }))
        return
      }
      if (ev.type === 'case_done') {
        setLiveProgress((prev) => ({
          currentCaseId: ev.caseId,
          completedCases: ev.completedCases ?? (prev ? prev.completedCases + 1 : 1),
          totalCases: ev.totalCases ?? prev?.totalCases ?? 1,
          passedCases: ev.passedCases ?? prev?.passedCases ?? 0,
          failedCases: ev.failedCases ?? prev?.failedCases ?? 0,
          startedAt: prev?.startedAt ?? Date.now(),
          cancelling: prev?.cancelling ?? false,
        }))
        // 每跑完一题实时把结果叠到左栏，允许用户边跑边点开已完成的题提前审阅
        if (ev.caseResult) {
          const finished = ev.caseResult
          setSingleCaseOverrides((prev) => ({
            ...prev,
            [finished.id]: {
              result: finished,
              reportFile: '',
              model: '',
              timestamp: ev.timestamp,
              reviews: [],
            },
          }))
        }
        return
      }
      if (ev.type === 'cancelled' || ev.type === 'budget_abort' || ev.type === 'done') {
        setLiveProgress((prev) => (prev ? { ...prev, currentCaseId: undefined } : null))
      }
    })
  }, [])

  useEffect(() => {
    if (!runningTarget || !liveProgress) return
    const timer = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - liveProgress.startedAt) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [runningTarget, liveProgress])

  const handleCancelRun = async () => {
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedCancel) return
    setLiveProgress((prev) => (prev ? { ...prev, cancelling: true } : prev))
    const res = await api.evalUnifiedCancel()
    if (!res.ok && res.error) {
      setStatusMessage(res.error)
    }
  }

  const runEval = async (caseIds?: string[]) => {
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedRun) return
    const isSingle = Boolean(caseIds && caseIds.length > 0)
    setRunningTarget(isSingle ? caseIds!.join(',') : suiteId)
    setLiveProgress({
      currentCaseId: isSingle ? caseIds![0] : undefined,
      completedCases: 0,
      totalCases: isSingle ? caseIds!.length : Math.max(1, suiteCases.length),
      passedCases: 0,
      failedCases: 0,
      startedAt: Date.now(),
      cancelling: false,
    })
    setElapsedSec(0)
    setStatusMessage(null)
    try {
      const selectedModelOption = meta?.models.find((m) => m.id === connectionId)
      const selectedJudgeOption = judgeConnectionId !== '__same__'
        ? meta?.models.find((m) => m.id === judgeConnectionId)
        : undefined
      const res = await api.evalUnifiedRun({
        suiteId: isSingle ? undefined : suiteId,
        caseIds,
        target: {
          connectionId,
          model: selectedModelOption?.model,
          judgeConnectionId: selectedJudgeOption ? judgeConnectionId : '__same__',
          judgeModel: selectedJudgeOption?.model,
          roleId,
          mode: 'real',
          k: 1,
        },
      })
      if (!res.ok) {
        setStatusMessage(res.error)
        return
      }
      if (isSingle) {
        // 单题重跑只局部刷新对应题目结果，保留当前考场的完整题单！
        const updates: typeof singleCaseOverrides = {}
        for (const c of res.report.cases) {
          updates[c.id] = {
            result: c,
            reportFile: res.fileName,
            model: res.report.target.model,
            timestamp: res.report.timestamp,
            reviews: [],
          }
        }
        setSingleCaseOverrides((prev) => ({ ...prev, ...updates }))
        const single = res.report.cases[0]
        if (single) {
          setSelectedCaseId(single.id)
          setStatusMessage(`${single.id} 已完成：${single.pass ? '通过' : '失败'}（${single.avgDurationMs}ms · ${res.report.target.model}）`)
        }
      } else {
        setSingleCaseOverrides({})
        setDetail({ fileName: res.fileName, report: res.report, reviews: [] })
        setSelectedReportFile(res.fileName)
        setSelectedCaseId(res.report.cases[0]?.id ?? '')
        setCompareMode(false)
        setStatusMessage(
          res.report.cancelled
            ? `已停止验收（已保留 ${res.report.totalCases} 题：${res.report.passedCases} 通过 · ${res.report.failedCases} 失败 · ${res.report.target.model}）`
            : `整套验收完成：${res.report.passedCases}/${res.report.totalCases} 通过（天花板：${CEILING_LABEL[res.report.ceilingLevel]} · ${res.report.target.model}）`,
        )
      }
      const allRefreshed = await api.evalUnifiedReportsList({ limit: 50 })
      const realRefreshed = allRefreshed.filter((r) => r.mode === 'real')
      setReports(realRefreshed)
    } finally {
      setRunningTarget(null)
      setLiveProgress(null)
    }
  }

  const suiteCases = useMemo(() => {
    return (meta?.cases ?? []).filter((c) => c.suiteId === suiteId)
  }, [meta, suiteId])

  // 合并整套报告 + 单题局部重跑结果，保证左栏永远是当前考场的完整题单
  const allCases = useMemo(() => {
    const detailCaseMap = new Map<string, UnifiedEvalCaseResult>()
    if (detail && detail.report.suiteId === suiteId) {
      for (const c of detail.report.cases) detailCaseMap.set(c.id, c)
    }
    const baseList = suiteCases.length > 0
      ? suiteCases
      : (detail?.report.cases ?? []).map((c) => ({
          id: c.id,
          description: c.description,
          difficulty: c.difficulty,
        }))

    return baseList.map((c) => {
      const override = singleCaseOverrides[c.id]
      const result = override?.result ?? detailCaseMap.get(c.id)
      const reviewSourceFile = override?.reportFile ?? (detail && detailCaseMap.has(c.id) ? detail.fileName : undefined)
      const reviewEntry = override
        ? override.reviews.find((r) => r.caseId === c.id && r.trialIndex === 0)
        : detail?.reviews.find((r) => r.caseId === c.id && r.trialIndex === 0)
      return {
        id: c.id,
        description: c.description,
        difficulty: c.difficulty,
        result,
        reviewSourceFile,
        reviewEntry,
        model: override?.model ?? detail?.report.target.model,
        timestamp: override?.timestamp ?? detail?.report.timestamp,
      }
    })
  }, [suiteCases, detail, suiteId, singleCaseOverrides])

  const saveReview = async (caseId: string, reportFile: string, trialIndex: number, verdict: UnifiedEvalReviewVerdict, notes = reviewNotesDraft) => {
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedReviewSave) return
    setReviewSaving(true)
    try {
      const res = await api.evalUnifiedReviewSave({
        reportFile,
        caseId,
        trialIndex,
        verdict,
        notes: notes.trim(),
      })
      if (!res.ok) return
      if (singleCaseOverrides[caseId]?.reportFile === reportFile) {
        setSingleCaseOverrides((prev) => {
          const cur = prev[caseId]
          if (!cur) return prev
          const nextReviews = cur.reviews.filter((r) => !(r.caseId === caseId && r.trialIndex === trialIndex))
          return { ...prev, [caseId]: { ...cur, reviews: [...nextReviews, res.review] } }
        })
      } else if (detail?.fileName === reportFile) {
        setDetail((prev) => {
          if (!prev) return prev
          const nextReviews = prev.reviews.filter((r) => !(r.caseId === caseId && r.trialIndex === trialIndex))
          return { ...prev, reviews: [...nextReviews, res.review] }
        })
      }
    } finally {
      setReviewSaving(false)
    }
  }

  const testedCount = useMemo(() => allCases.filter((c) => c.result !== undefined).length, [allCases])
  const passedCount = useMemo(() => allCases.filter((c) => c.result?.pass).length, [allCases])
  const failedCount = useMemo(() => allCases.filter((c) => c.result && !c.result.pass).length, [allCases])
  const unreviewedCount = useMemo(() => allCases.filter((c) => c.result && !c.reviewEntry).length, [allCases])

  const displayedCases = useMemo(() => {
    if (filterMode === 'failed') return allCases.filter((item) => item.result && !item.result.pass)
    if (filterMode === 'unreviewed') return allCases.filter((item) => item.result && !item.reviewEntry)
    return allCases
  }, [allCases, filterMode])

  const activeCase = useMemo(() => {
    return displayedCases.find((c) => c.id === selectedCaseId) ?? displayedCases[0]
  }, [displayedCases, selectedCaseId])

  useEffect(() => {
    if (!activeCase?.id) {
      setCasePreview(null)
      return
    }
    if (initialCasePreview && initialCasePreview.id === activeCase.id) {
      setCasePreview(initialCasePreview)
      return
    }
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedCasePreview) return
    let alive = true
    void api.evalUnifiedCasePreview({ caseId: activeCase.id, roleId }).then((preview) => {
      if (alive) setCasePreview(preview)
    })
    return () => { alive = false }
  }, [activeCase?.id, roleId, initialCasePreview])

  const activeTrial = activeCase?.result?.trials[0]
  const displayMessages = activeTrial?.agentInput?.messages ?? casePreview?.messages ?? []
  const displaySystemPrompt = activeTrial?.agentInput?.systemPrompt ?? casePreview?.systemPrompt ?? ''
  const displayToolNames = activeTrial?.agentInput?.toolNames ?? casePreview?.toolNames ?? []
  const graderCount = activeTrial
    ? activeTrial.graderResults.length
    : (casePreview?.graders.length ?? 0)
  const activeReview = activeCase?.reviewEntry

  useEffect(() => {
    setReviewNotesDraft(activeReview?.notes ?? '')
  }, [activeCase?.id, activeCase?.reviewSourceFile, activeReview?.notes])

  // 相对上次同考场整套真实验收的变化
  const prevSuiteReport = useMemo(() => {
    if (!detail || detail.report.scope !== 'suite') return undefined
    const idx = suiteRealReports.findIndex((r) => r.fileName === detail.fileName)
    if (idx < 0 || idx + 1 >= suiteRealReports.length) return undefined
    return suiteRealReports[idx + 1]
  }, [suiteRealReports, detail])

  const openCompareMode = (customBaseline?: string, customCandidate?: string) => {
    const pool = suiteRealReports.length >= 2 ? suiteRealReports : reports
    const nextBaseline = customBaseline ?? (pool.length >= 2 ? pool[1].fileName : '')
    const nextCandidate = customCandidate ?? (pool.length >= 2 ? pool[0].fileName : '')
    if (nextBaseline) setBaselineFile(nextBaseline)
    if (nextCandidate) setCandidateFile(nextCandidate)
    setCompareMode(true)
  }

  const handleCopyDiagnostic = async () => {
    if (!activeCase) return
    const suiteName = meta?.suites.find((s) => s.id === suiteId)?.name ?? suiteId
    const bundle = buildDiagnosticBundle({
      caseId: activeCase.id,
      description: activeCase.description,
      difficulty: activeCase.difficulty,
      suiteName,
      model: activeCase.model,
      timestamp: activeCase.timestamp,
      trial: activeTrial,
      messages: displayMessages,
      systemPrompt: displaySystemPrompt,
      toolNames: displayToolNames,
    })
    try {
      await navigator.clipboard.writeText(bundle)
      setCopiedDiag(true)
      setTimeout(() => setCopiedDiag(false), 1800)
    } catch {
      setStatusMessage('剪贴板写入失败，请切换到「原始数据」手动复制。')
    }
  }

  const openJudgeModal = async () => {
    setJudgeOpen(true)
    if (judgeAssets !== null) return
    const api = window.electronAPI?.debug?.modelContextAssets
    if (!api) {
      setJudgeAssets([])
      return
    }
    setJudgeLoading(true)
    try {
      const all = await api()
      setJudgeAssets(all.filter((a) => a.assetType === 'eval-judge'))
    } catch {
      setJudgeAssets([])
    } finally {
      setJudgeLoading(false)
    }
  }

  const filterPillClass = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer border-0 ${active ? 'font-medium' : ''}`

  return (
    <section
      data-testid="unified-eval-workbench"
      className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
    >
      {/* 顶部两级清晰结构：第 1 行为 3 大评估分类，第 2 行为当前分类下的具体题库与运行配置 */}
      {!compareMode && (() => {
        const activeGroup = SUITE_LAYER_GROUPS.find((g) => g.suiteIds.includes(suiteId)) ?? SUITE_LAYER_GROUPS[0]
        const groupSuites = activeGroup.suiteIds
          .map((id) => (meta?.suites ?? []).find((s) => s.id === id))
          .filter((s): s is NonNullable<typeof s> => Boolean(s))
        return (
          <div className="flex shrink-0 flex-col gap-2.5">
            {/* 第 1 行：3 大分类（一级导航，底边细线） */}
            <div
              role="tablist"
              aria-label="质量验收评估分类"
              className="flex items-center gap-5 border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {SUITE_LAYER_GROUPS.map((group) => {
                const items = group.suiteIds
                  .map((id) => (meta?.suites ?? []).find((s) => s.id === id))
                  .filter((s): s is NonNullable<typeof s> => Boolean(s))
                const totalCount = items.reduce((sum, s) => sum + s.caseCount, 0)
                const active = group.id === activeGroup.id
                return (
                  <ActionButton
                    key={group.id}
                    variant="plain"
                    role="tab"
                    aria-selected={active}
                    title={group.description}
                    onClick={() => {
                      if (!active && items[0]) handleSuiteChange(items[0].id)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-none border-0 bg-transparent px-0.5 pb-2 pt-0.5 text-[13px] hover:bg-transparent"
                    style={{
                      fontWeight: active ? 600 : 400,
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
                      marginBottom: '-1px',
                    }}
                  >
                    <span>{group.label}</span>
                    {totalCount > 0 && (
                      <span
                        className="tabular-nums text-[11px]"
                        style={{ color: active ? 'var(--accent-fg)' : 'var(--text-muted)' }}
                      >
                        {totalCount}
                      </span>
                    )}
                  </ActionButton>
                )
              })}
            </div>

            {/* 第 2 行：当前分类的具体题库切换 + 模型/角色配置 + 右侧运行动作 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {groupSuites.length > 0 && (
                  <div className="w-[192px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择题库"
                      value={suiteId}
                      onChange={(e) => handleSuiteChange(e.target.value as EvalSuiteId)}
                    >
                      {groupSuites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.caseCount} 题)
                        </option>
                      ))}
                    </SelectField>
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11.5px] select-none" style={{ color: 'var(--text-muted)' }}>模型</span>
                  <div className="w-[152px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择模型"
                      title="被测模型：执行对话与任务的目标模型"
                      value={connectionId}
                      onChange={(e) => setConnectionId(e.target.value)}
                    >
                      {(meta?.models ?? []).map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </SelectField>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11.5px] select-none" style={{ color: 'var(--text-muted)' }}>裁判</span>
                  <div className="w-[136px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择裁判模型"
                      title="裁判模型（Judge）：用于给回复打分，建议选独立高能力模型与被测模型解耦"
                      value={judgeConnectionId}
                      onChange={(e) => {
                        const next = e.target.value
                        setJudgeConnectionId(next)
                        void window.electronAPI?.debug?.evalUnifiedJudgeSet?.(next)
                      }}
                    >
                      <option value="__same__">同被测</option>
                      {(meta?.models ?? []).map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </SelectField>
                  </div>
                </div>

                <div className="w-[76px] max-w-full shrink-0">
                  <SelectField
                    aria-label="选择角色"
                    value={roleId}
                    onChange={(e) => setRoleId(e.target.value)}
                  >
                    {(meta?.roles ?? [{ id: 'luffy', name: '路飞' }]).map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </SelectField>
                </div>

                {suiteRealReports.length > 0 && (
                  <div className="w-[172px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择历史报告"
                      value={selectedReportFile}
                      onChange={(e) => {
                        const nextFile = e.target.value
                        setSelectedReportFile(nextFile)
                        setSingleCaseOverrides({})
                        if (!nextFile) setDetail(null)
                      }}
                    >
                      <option value="">当前考场</option>
                      {suiteRealReports.map((r) => (
                        <option key={r.fileName} value={r.fileName}>
                          {formatLocalTime(r.timestamp)} · {r.passedCases}/{r.totalCases} ({r.model})
                        </option>
                      ))}
                    </SelectField>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <ActionButton
                  size="sm"
                  variant="plain"
                  className="gap-1.5"
                  title="查看全局裁判模板与评分规则"
                  onClick={() => void openJudgeModal()}
                >
                  <Scale size={13} />
                  <span>裁判标准</span>
                </ActionButton>

                <ActionButton
                  size="sm"
                  variant="plain"
                  className="gap-1.5"
                  disabled={reports.length < 2}
                  title={reports.length < 2 ? '至少运行两次验收后可对比历史变化' : '横向对比两份验收记录'}
                  onClick={() => openCompareMode()}
                >
                  <GitCompareArrows size={13} />
                  <span>对比</span>
                </ActionButton>

                {runningTarget !== null ? (
                  <ActionButton
                    size="sm"
                    variant="default"
                    tone="danger"
                    className="gap-1.5"
                    disabled={liveProgress?.cancelling === true}
                    onClick={() => void handleCancelRun()}
                  >
                    <Square size={11} />
                    <span>{liveProgress?.cancelling ? '正在停止…' : '停止运行'}</span>
                  </ActionButton>
                ) : (
                  <ActionButton
                    size="sm"
                    variant="solid"
                    tone="accent"
                    className="gap-1.5"
                    onClick={() => void runEval()}
                  >
                    <Play size={12} />
                    <span>运行整套</span>
                  </ActionButton>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {!compareMode && runningTarget !== null && liveProgress && (
        <div
          className="shrink-0 rounded-lg border px-3 py-2"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface-elevated)' }}
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span style={{ color: 'var(--text-primary)' }}>
              {liveProgress.cancelling
                ? `正在停止，等待当前题收尾（已保留 ${liveProgress.completedCases} 题结果）…`
                : liveProgress.currentCaseId
                  ? `正在运行 ${liveProgress.currentCaseId} · 已完成 ${liveProgress.completedCases}/${liveProgress.totalCases}`
                  : `准备运行 · 0/${liveProgress.totalCases}`}
            </span>
            <span className="shrink-0 tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              {liveProgress.passedCases} 通过 · {liveProgress.failedCases} 失败 · {elapsedSec}s
            </span>
          </div>
          <div
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
            style={{ background: 'var(--surface-sunken, rgba(0,0,0,0.06))' }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.round((liveProgress.completedCases / Math.max(1, liveProgress.totalCases)) * 100))}%`,
                background: liveProgress.cancelling ? 'var(--warning, #d97706)' : 'var(--accent)',
              }}
            />
          </div>
        </div>
      )}

      {statusMessage && !compareMode && runningTarget === null && (
        <div className="shrink-0 px-1 text-[12px]" style={{ color: 'var(--text-secondary)' }} role="status">
          {statusMessage}
        </div>
      )}

      {compareMode ? (
        <EvalCompareView
          reports={reports}
          baselineFile={baselineFile}
          candidateFile={candidateFile}
          onChangeBaseline={setBaselineFile}
          onChangeCandidate={setCandidateFile}
          onClose={() => setCompareMode(false)}
          compareReport={compareReport}
          loading={compareLoading}
          error={compareError}
        />
      ) : (
        /* 一体化双栏大白卡：告别白框套白框，用 1px 细竖线自然分隔题单与审卷台 */
        <SurfaceCard padding="none" className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {/* 左栏：考场现状 + 极简筛选 + 完整题单 */}
          <div
            className="flex min-h-0 shrink-0 flex-col overflow-hidden border-b lg:h-full lg:w-[304px] lg:border-r lg:border-b-0"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {/* 考场现状与筛选融合区 */}
            <div
              data-testid="unified-suite-summary"
              className="flex shrink-0 items-center justify-between gap-2 border-b px-3.5 py-2.5 text-[12px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {testedCount > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="font-semibold"
                    style={{ color: failedCount === 0 ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)' }}
                  >
                    {passedCount}/{testedCount} 通过
                  </span>
                  {detail && detail.report.scope === 'suite' && (
                    <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      天花板 {CEILING_LABEL[detail.report.ceilingLevel]}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  未运行 · {allCases.length} 题
                </span>
              )}

              {detail && prevSuiteReport && (() => {
                const delta = detail.report.passedCases - prevSuiteReport.passedCases
                const deltaColor = delta > 0
                  ? 'var(--success, #16a34a)'
                  : delta < 0
                    ? 'var(--danger, #dc2626)'
                    : 'var(--text-muted)'
                return (
                  <ActionButton
                    variant="plain"
                    onClick={() => openCompareMode(prevSuiteReport.fileName, detail.fileName)}
                    className="inline-flex min-h-0 items-center gap-1 border-0 bg-transparent p-0 text-[11.5px] font-medium hover:bg-transparent hover:underline"
                    style={{ color: deltaColor }}
                    title="点击与上一次整套验收并排对比"
                  >
                    <History size={11} />
                    <span>{delta === 0 ? '较上次持平' : `较上次 ${delta > 0 ? `+${delta}` : delta}`}</span>
                  </ActionButton>
                )
              })()}
            </div>

            <div
              className="flex shrink-0 items-center gap-1 border-b px-2.5 py-1.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <ActionButton
                variant="plain"
                onClick={() => setFilterMode('all')}
                className={filterPillClass(filterMode === 'all')}
                style={filterMode === 'all'
                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                  : { background: 'transparent', color: 'var(--text-muted)' }}
              >
                全部 {allCases.length}
              </ActionButton>
              <ActionButton
                variant="plain"
                onClick={() => setFilterMode('failed')}
                className={filterPillClass(filterMode === 'failed')}
                style={filterMode === 'failed'
                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                  : { background: 'transparent', color: 'var(--text-muted)' }}
              >
                仅失败 {failedCount}
              </ActionButton>
              {testedCount > 0 && (
                <ActionButton
                  variant="plain"
                  onClick={() => setFilterMode('unreviewed')}
                  className={filterPillClass(filterMode === 'unreviewed')}
                  style={filterMode === 'unreviewed'
                    ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                    : { background: 'transparent', color: 'var(--text-muted)' }}
                >
                  待审阅 {unreviewedCount}
                </ActionButton>
              )}
            </div>

            <div className="scrollbar-stable min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
              {displayedCases.length === 0 ? (
                <div className="px-3 py-8 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  当前筛选条件下没有题目。
                </div>
              ) : (
                displayedCases.map((item) => {
                  const active = activeCase?.id === item.id
                  const dotColor = item.result === undefined
                    ? 'var(--text-muted)'
                    : item.result.pass
                      ? 'var(--success, #16a34a)'
                      : 'var(--danger, #dc2626)'
                  const trial = item.result?.trials[0]
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 transition-colors"
                      style={{ background: active ? 'var(--accent-subtle)' : 'transparent' }}
                    >
                      <ActionButton
                        variant="plain"
                        onClick={() => setSelectedCaseId(item.id)}
                        className="block min-w-0 flex-1 justify-start border-0 bg-transparent p-0 text-left hover:bg-transparent"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <div className="w-full min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: dotColor }}
                            />
                            <span className="text-[12.5px] font-semibold">{item.id}</span>
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {DIFFICULTY_LABEL[item.difficulty]}
                            </span>
                            {item.reviewEntry && (
                              <span
                                className="ml-auto shrink-0 whitespace-nowrap text-[10.5px] font-medium"
                                style={{
                                  color: item.reviewEntry.verdict === 'pass'
                                    ? 'var(--success, #16a34a)'
                                    : item.reviewEntry.verdict === 'revise'
                                      ? 'var(--danger, #dc2626)'
                                      : 'var(--text-muted)',
                                }}
                              >
                                {VERDICT_META[item.reviewEntry.verdict].label}
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-0.5 truncate text-[12px]"
                            style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                          >
                            {item.description}
                          </div>
                          {item.result && (
                            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {trial?.graderResults.length ?? 0} 项判定 · {item.result.avgDurationMs} ms
                            </div>
                          )}
                        </div>
                      </ActionButton>

                      <ActionButton
                        variant="plain"
                        title={`单独运行 ${item.id}`}
                        aria-label={`单独重跑 ${item.id}`}
                        disabled={runningTarget !== null}
                        onClick={() => void runEval([item.id])}
                        className="min-h-0 shrink-0 rounded-md border-0 bg-transparent p-1.5"
                        style={{ color: liveProgress?.currentCaseId === item.id ? 'var(--accent)' : 'var(--text-muted)' }}
                      >
                        <RotateCcw size={12} className={liveProgress?.currentCaseId === item.id ? 'animate-spin' : undefined} />
                      </ActionButton>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* 右栏：三标签审卷台 + 完整审阅闭环 + 复制诊断包 */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:h-full">
            {!activeCase ? (
              <div className="p-6">
                <EmptyState
                  variant="minimal"
                  title="未选中评测题目"
                  description="在左侧选择任意题目查看题面与判据，或点击右上角「运行整套」开始验收。"
                />
              </div>
            ) : (
              <div className="scrollbar-stable min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
                {/* 题头与操作按钮 */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {activeCase.result ? (
                        <Badge tone={activeCase.result.pass ? 'success' : 'danger'}>
                          {activeCase.result.pass ? '通过' : '失败'}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">未测</Badge>
                      )}
                      <h3 className="m-0 text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {activeCase.id} · {activeCase.description}
                      </h3>
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      难度：{DIFFICULTY_LABEL[activeCase.difficulty]}
                      {activeCase.result
                        ? ` · ${activeCase.model ?? ''} · 耗时 ${activeCase.result.avgDurationMs} ms`
                        : ' · 尚未运行'}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <ActionButton
                      size="sm"
                      variant="plain"
                      title="复制题目、System Prompt、实际回复与判定依据，便于直接贴给 AI 排查"
                      onClick={() => void handleCopyDiagnostic()}
                    >
                      {copiedDiag ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedDiag ? '已复制' : '复制诊断包'}</span>
                    </ActionButton>
                    <ActionButton
                      size="sm"
                      variant="default"
                      disabled={runningTarget !== null}
                      onClick={() => void runEval([activeCase.id])}
                    >
                      <span>{runningTarget === activeCase.id ? '运行中…' : activeCase.result ? '重跑此题' : '运行此题'}</span>
                    </ActionButton>
                  </div>
                </div>

                {/* 三标签切换 */}
                <div className="flex gap-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  {([
                    ['dialogue', '对话与结论'],
                    ['criteria', `判定依据 (${graderCount})`],
                    ['raw', '原始数据'],
                  ] as const).map(([key, label]) => (
                    <ActionButton
                      key={key}
                      variant="plain"
                      onClick={() => setDetailTab(key)}
                      className="rounded-none border-0 bg-transparent px-0.5 py-2 text-[12.5px] hover:bg-transparent"
                      style={{
                        fontWeight: detailTab === key ? 600 : 400,
                        borderBottom: detailTab === key ? '2px solid var(--accent)' : '2px solid transparent',
                        color: detailTab === key ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {label}
                    </ActionButton>
                  ))}
                </div>

                {/* 标签 1：对话与结论 */}
                <div hidden={detailTab !== 'dialogue'} className={detailTab === 'dialogue' ? 'flex flex-col gap-3' : 'hidden'}>
                  {displayMessages.length > 0 && (
                    <div data-testid="unified-case-prompt-preview" className="space-y-2">
                      <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                        测试输入对话
                      </div>
                      {displayMessages.map((msg, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border px-3.5 py-2.5"
                          style={{
                            background: 'var(--card-bg)',
                            borderColor: 'var(--border-subtle)',
                            borderLeftWidth: '2.5px',
                            borderLeftColor: msg.role === 'user' ? 'var(--accent)' : 'var(--border-color)',
                          }}
                        >
                          <div className="mb-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                            {msg.role === 'user' ? '用户提问' : msg.role === 'assistant' ? '历史助手回复' : msg.role}
                          </div>
                          <pre
                            className="m-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {msg.content}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}

                  {displaySystemPrompt && (
                    <details
                      className="rounded-xl border px-3.5 py-2.5 text-[12px]"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <summary className="cursor-pointer select-none font-medium" style={{ color: 'var(--text-secondary)' }}>
                        System Prompt（{displaySystemPrompt.length} 字）{displayToolNames.length > 0 ? ` · 工具：${displayToolNames.join(', ')}` : ''}
                      </summary>
                      <pre
                        className="scrollbar-stable mt-2 mb-0 max-h-[280px] overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11.5px] leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {displaySystemPrompt}
                      </pre>
                    </details>
                  )}

                  {!activeTrial ? (
                    <div
                      className="rounded-xl border border-dashed px-3.5 py-3 text-[12.5px]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      尚未运行此题。点击右上角「运行此题」或顶部「运行整套」，即可用当前模型与角色真实作答并判分。
                    </div>
                  ) : (
                    <>
                      <div
                        className="rounded-xl px-3.5 py-3"
                        style={{ background: 'var(--bg-secondary)' }}
                      >
                        <div className="mb-1.5 flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                          <span>Agent 实际回复</span>
                          {activeTrial.toolCalls.length > 0 && (
                            <span className="tabular-nums">工具调用：{activeTrial.toolCalls.join(', ')}</span>
                          )}
                        </div>
                        <pre
                          className="m-0 whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {activeTrial.agentTexts.join('\n\n') || '（无可见文本回复）'}
                        </pre>
                      </div>

                      {activeTrial.error && (
                        <div className="text-[12px]" style={{ color: 'var(--danger, #dc2626)' }}>
                          运行错误：{activeTrial.error}
                        </div>
                      )}

                      {/* Inline 人工审阅条 */}
                      {activeCase.reviewSourceFile && (
                        <div
                          data-testid="unified-inline-review"
                          className="space-y-2.5 rounded-xl border p-3 text-[12px]"
                          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>人工审阅</span>
                              {activeReview ? (
                                <Badge tone={VERDICT_META[activeReview.verdict].tone}>
                                  {VERDICT_META[activeReview.verdict].label}
                                </Badge>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>未审阅</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {([
                                ['pass', '通过'],
                                ['revise', '需要修改'],
                                ['uncertain', '无法判断'],
                              ] as const).map(([verdict, label]) => (
                                <ActionButton
                                  key={verdict}
                                  size="sm"
                                  variant={activeReview?.verdict === verdict ? 'solid' : 'default'}
                                  tone={activeReview?.verdict === verdict ? 'accent' : 'neutral'}
                                  disabled={reviewSaving}
                                  onClick={() => void saveReview(activeCase.id, activeCase.reviewSourceFile!, 0, verdict)}
                                >
                                  {label}
                                </ActionButton>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <TextField
                              appearance="outlined"
                              aria-label="人工审阅备注"
                              value={reviewNotesDraft}
                              onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setReviewNotesDraft(e.target.value)}
                              placeholder="补充审阅备注（例如：哪句话出戏、为什么需要改）…"
                              className="h-8 flex-1 rounded-lg px-2.5 text-[12px]"
                            />
                            {activeReview && reviewNotesDraft.trim() !== (activeReview.notes ?? '').trim() && (
                              <ActionButton
                                size="sm"
                                variant="default"
                                disabled={reviewSaving}
                                onClick={() => void saveReview(activeCase.id, activeCase.reviewSourceFile!, 0, activeReview.verdict, reviewNotesDraft)}
                              >
                                保存备注
                              </ActionButton>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* 标签 2：判定依据 */}
                <div hidden={detailTab !== 'criteria'} className={detailTab === 'criteria' ? 'flex flex-col gap-2' : 'hidden'}>
                  {activeTrial ? (
                    activeTrial.graderResults.map((gr, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl p-3 text-[12px]"
                        style={{ background: 'var(--bg-secondary)' }}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span style={{ color: 'var(--text-primary)' }}>{gr.graderName}</span>
                          <Badge tone={gr.result.pass ? 'success' : 'danger'}>
                            {gr.result.pass ? '通过' : '失败'}
                          </Badge>
                        </div>
                        {gr.result.violations.map((v, vIdx) => (
                          <div key={vIdx} className="mt-1.5" style={{ color: 'var(--danger, #dc2626)' }}>
                            违规：{v}
                          </div>
                        ))}
                        {gr.result.evidence.map((e, eIdx) => (
                          <div key={eIdx} className="mt-1" style={{ color: 'var(--text-muted)' }}>
                            {e}
                          </div>
                        ))}
                      </div>
                    ))
                  ) : (
                    (casePreview?.graders ?? []).map((g, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl p-3 text-[12px]"
                        style={{ background: 'var(--bg-secondary)' }}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span style={{ color: 'var(--text-primary)' }}>{g.name}</span>
                          <span className="font-normal" style={{ color: 'var(--text-muted)' }}>{g.kind}</span>
                        </div>
                        {g.judgeContext && (
                          <div className="mt-1.5" style={{ color: 'var(--text-secondary)' }}>{g.judgeContext}</div>
                        )}
                        {g.judgeChecks && g.judgeChecks.length > 0 && (
                          <ul className="mt-1.5 mb-0 pl-4 space-y-0.5" style={{ color: 'var(--text-muted)' }}>
                            {g.judgeChecks.map((check) => (
                              <li key={check.id}>{check.question}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* 标签 3：原始数据 */}
                <div hidden={detailTab !== 'raw'} className={detailTab === 'raw' ? 'block' : 'hidden'}>
                  <pre
                    className="m-0 overflow-x-auto rounded-xl p-3 font-mono text-[11px] leading-relaxed"
                    style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  >
                    {JSON.stringify(activeTrial ?? casePreview ?? activeCase, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </SurfaceCard>
      )}

      {/* 裁判标准只读浮层：直接消费生产注册表中的 eval-judge 资产，零复制 */}
      {judgeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="质量评测自动打分裁判标准"
          onClick={() => setJudgeOpen(false)}
          className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4"
          style={{ background: 'rgba(15, 23, 42, 0.36)' }}
        >
          <SurfaceCard
            padding="none"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-[680px] flex-col overflow-hidden shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  裁判标准（Judge Prompt）
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  用于评估人格语气、角色一致性等主观维度的全局自动打分协议
                </div>
              </div>
              <ActionButton size="sm" variant="plain" onClick={() => setJudgeOpen(false)} aria-label="关闭裁判标准">
                <X size={14} />
              </ActionButton>
            </div>
            <div className="scrollbar-stable min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
              {/* 独立裁判模型选择器：与顶部被测模型解耦，避免用快模型/弱模型给自己打分 */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
              >
                <div>
                  <div className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    独立裁判模型（Judge Model）
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    推荐固定为更强的模型，与顶部被测模型解耦，保证跨模型横评分数可信
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-[220px] max-w-full">
                    <SelectField
                      aria-label="选择独立裁判模型"
                      value={judgeConnectionId}
                      onChange={(e) => {
                        const next = e.target.value
                        setJudgeConnectionId(next)
                        void window.electronAPI?.debug?.evalUnifiedJudgeSet?.(next).then(() => {
                          setJudgeSavedTip(true)
                          setTimeout(() => setJudgeSavedTip(false), 1800)
                        })
                      }}
                    >
                      <option value="__same__">跟随被测模型（默认）</option>
                      {(meta?.models ?? []).map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </SelectField>
                  </div>
                  {judgeSavedTip && (
                    <span className="text-[11px] font-medium" style={{ color: 'var(--success, #16a34a)' }}>
                      已保存
                    </span>
                  )}
                </div>
              </div>

              {judgeLoading ? (
                <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>正在读取裁判模板…</div>
              ) : !judgeAssets || judgeAssets.length === 0 ? (
                <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>未读取到裁判配置。</div>
              ) : (
                judgeAssets.map((asset) => {
                  const text = registeredAssetBody(asset) ?? asset.content ?? asset.preview ?? ''
                  return (
                    <div key={asset.key} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {asset.name}
                        </div>
                        <ActionButton
                          size="sm"
                          variant="plain"
                          onClick={() => {
                            void navigator.clipboard.writeText(text).then(() => {
                              setCopiedJudge(true)
                              setTimeout(() => setCopiedJudge(false), 1600)
                            })
                          }}
                        >
                          {copiedJudge ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedJudge ? '已复制' : '复制模板'}</span>
                        </ActionButton>
                      </div>
                      <pre
                        className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-xl border p-3.5 font-mono text-[12px] leading-relaxed"
                        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      >
                        {text}
                      </pre>
                      {asset.slots.length > 0 && (
                        <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                          模板变量：{asset.slots.map((s) => `{{${s.name}}}`).join(' · ')}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </SurfaceCard>
        </div>
      )}
    </section>
  )
}
