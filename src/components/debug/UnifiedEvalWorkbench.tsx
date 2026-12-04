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
import { AlertTriangle, Check, ChevronDown, ChevronRight, Copy, GitCompareArrows, HelpCircle, Info, Pencil, Play, Plus, RotateCcw, Scale, Square, Trash2, X } from 'lucide-react'
import type {
  DeclarativeEvalCaseSpec,
  EvalCeilingLevel,
  EvalCostEstimate,
  EvalDifficulty,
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
import { Disclosure } from '../foundation/Disclosure'
import { EmptyState } from '../foundation/EmptyState'
import { IconButton } from '../foundation/IconButton'
import { InlineNotice } from '../foundation/InlineNotice'
import { ConfirmDialog, ModalShell } from '../foundation/ModalShell'
import { SelectField } from '../foundation/SelectField'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { TabStrip } from '../foundation/TabStrip'
import { TextField } from '../foundation/TextField'
import { Tooltip } from '../foundation/Tooltip'
import { EvalCompareView } from './EvalCompareView'
import { formatEvidenceLine, formatGraderCriteriaSummary, formatGraderDisplayName, isModelJudgeGrader } from './debug-format'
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
type CaseFilter = 'all' | 'failed' | 'unreviewed' | 'disagreed'
type SingleCaseOverride = {
  result: UnifiedEvalCaseResult
  reportFile: string
  model: string
  timestamp: string
  reviews: UnifiedEvalHumanReviewEntry[]
}

/** 判定某题是否存在人机分歧：AI 判过但人工判需修改，或 AI 判失败但人工判通过 */
function isHumanMachineDisagreement(
  result: UnifiedEvalCaseResult | undefined,
  review: UnifiedEvalHumanReviewEntry | undefined,
): boolean {
  if (!result || !review) return false
  if (result.pass && review.verdict === 'revise') return true
  if (!result.pass && review.verdict === 'pass') return true
  return false
}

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
  const [expandedSuites, setExpandedSuites] = useState<Set<EvalSuiteId>>(
    () => new Set([initialDetail?.report.suiteId ?? initialMeta?.suites[0]?.id ?? 'persona-continuity']),
  )
  const [connectionId, setConnectionId] = useState<string>(initialMeta?.models[0]?.id ?? '')
  const [judgeConnectionId, setJudgeConnectionId] = useState<string>(initialMeta?.judgeConnectionId ?? '__same__')
  const [judgeSavedTip, setJudgeSavedTip] = useState(false)
  const [roleId, setRoleId] = useState<string>(initialMeta?.roles[0]?.id ?? 'luffy')
  const [passK, setPassK] = useState<1 | 3 | 5>(1)
  const [selectedTrialIndex, setSelectedTrialIndex] = useState(0)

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
  const [singleCaseOverrides, setSingleCaseOverrides] = useState<Record<string, SingleCaseOverride>>({})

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
  const [pendingRunConfirm, setPendingRunConfirm] = useState<{
    caseIds?: string[]
    estimate: EvalCostEstimate
  } | null>(null)

  // 原地新建 / 编辑 / 删除自定义验收题状态
  const [caseEditorOpen, setCaseEditorOpen] = useState(false)
  const [caseEditorMode, setCaseEditorMode] = useState<'create' | 'edit'>('create')
  const [caseEditorSaving, setCaseEditorSaving] = useState(false)
  const [caseEditorError, setCaseEditorError] = useState<string | null>(null)
  const [editCaseId, setEditCaseId] = useState<string | undefined>(undefined)
  const [editSuiteId, setEditSuiteId] = useState<EvalSuiteId>('persona-continuity')
  const [editDifficulty, setEditDifficulty] = useState<EvalDifficulty>('basic')
  const [editDescription, setEditDescription] = useState('')
  const [editUserPrompt, setEditUserPrompt] = useState('')
  const [editPriorMessages, setEditPriorMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([])
  const [editSituation, setEditSituation] = useState<DeclarativeEvalCaseSpec['situation']>(undefined)
  const [editJudgeContext, setEditJudgeContext] = useState('')
  const [editJudgeChecksRaw, setEditJudgeChecksRaw] = useState('')
  const [editMustNotContainRaw, setEditMustNotContainRaw] = useState('')
  const [editMustContainRaw, setEditMustContainRaw] = useState('')
  const [pendingDeleteCase, setPendingDeleteCase] = useState<{ id: string; description: string } | null>(null)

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
    () => reports.filter((r) => r.suiteId === suiteId),
    [reports, suiteId],
  )

  /**
   * 自动回填当前考场的最近单题实测记录：
   * - 背景：单题运行结果会落盘为 `scope === 'cases'` 的独立报告，重启或切考场后内存
   *   `singleCaseOverrides` 会清空；如果考场尚未跑过整套验收（或整套之后又单独重跑了部分题），
   *   不回填会导致已测题目全部退回「未测」灰点，让用户误以为评测记录未保存。
   * - 设计意图：仅在「默认视图」或「当前考场最新整套报告」下叠加比它更新的单题记录（每题取最新一条）；
   *   当用户主动切去查看某份更早的历史快照时，不拿更新的单题覆盖历史快照。
   * - 关键约束：最多读取最近 20 份单题报告防止过多 IPC；合并时按时间戳取较新者，避免覆盖刚产生的内存结果。
   */
  useEffect(() => {
    if (initialMeta || initialDetail) return
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedReportGet) return

    const latestSuiteReport = reports.find((r) => r.suiteId === suiteId && r.scope === 'suite')
    const selectedSummary = selectedReportFile
      ? reports.find((r) => r.fileName === selectedReportFile)
      : undefined
    // 用户正在查看一份特定的历史单题报告，或更早的历史整套报告时，保持该历史快照纯净
    if (selectedSummary && selectedSummary.scope === 'cases') return
    if (selectedSummary && latestSuiteReport && selectedSummary.fileName !== latestSuiteReport.fileName) {
      return
    }

    const baselineTs = selectedSummary?.timestamp ?? ''
    const recentSingleRuns = reports
      .filter(
        (r) =>
          r.suiteId === suiteId &&
          r.scope === 'cases' &&
          (!baselineTs || r.timestamp > baselineTs),
      )
      .slice(0, 20)

    if (recentSingleRuns.length === 0) return

    let active = true
    void Promise.all(
      recentSingleRuns.map((summary) =>
        api
          .evalUnifiedReportGet(summary.fileName)
          .then((loaded) => ({ summary, loaded }))
          .catch(() => null),
      ),
    ).then((items) => {
      if (!active) return
      const hydrated: Record<string, SingleCaseOverride> = {}
      for (const item of items) {
        if (!item?.loaded) continue
        const { summary, loaded } = item
        for (const result of loaded.report.cases) {
          // recentSingleRuns 已按时间倒序排列，首次命中即为该题最新实测记录
          if (hydrated[result.id]) continue
          hydrated[result.id] = {
            result,
            reportFile: loaded.fileName,
            model: loaded.report.target.model,
            timestamp: loaded.report.timestamp || summary.timestamp,
            reviews: loaded.reviews,
          }
        }
      }
      if (Object.keys(hydrated).length === 0) return
      setSingleCaseOverrides((prev) => {
        const next: Record<string, SingleCaseOverride> = { ...prev }
        let changed = false
        for (const [caseId, entry] of Object.entries(hydrated)) {
          const existing = next[caseId]
          if (!existing || entry.timestamp > existing.timestamp) {
            next[caseId] = entry
            changed = true
          }
        }
        return changed ? next : prev
      })
    })
    return () => {
      active = false
    }
  }, [initialDetail, initialMeta, reports, selectedReportFile, suiteId])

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

  const executeRunEval = async (caseIds?: string[]) => {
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
        confirmCost: true,
        target: {
          connectionId,
          model: selectedModelOption?.model,
          judgeConnectionId: selectedJudgeOption ? judgeConnectionId : '__same__',
          judgeModel: selectedJudgeOption?.model,
          roleId,
          mode: 'real',
          k: passK,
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

  /**
   * 背景：此前在主进程弹 Windows 原生 dialog.showMessageBox，既与桌面端纸白 UI 强烈割裂，
   *       又会在确认前就让背景进入“运行中”倒计时状态。
   * 设计意图：点击运行后先向主进程查询真实费用预估，在应用内复用 Foundation ModalShell 展示
   *           统一设计语言的确认卡，用户确认后再传入 confirmCost: true 正式启动并计时。
   * 关键约束：不绕过费用确认门禁；主进程对 confirmCost !== true 仍保留兜底拦截。
   */
  const runEval = async (caseIds?: string[]) => {
    const api = window.electronAPI?.debug
    if (!api?.evalUnifiedRun) return
    const isSingle = Boolean(caseIds && caseIds.length > 0)
    const fallbackTotal = isSingle ? caseIds!.length : Math.max(1, suiteCases.length)
    let estimate: EvalCostEstimate = {
      scope: isSingle ? 'cases' : 'suite',
      suiteId: isSingle ? undefined : suiteId,
      caseIds: caseIds ?? suiteCases.map((c) => c.id),
      mode: 'real',
      k: passK,
      totalCases: fallbackTotal,
      estimatedAgentCalls: fallbackTotal * passK,
      estimatedJudgeCalls: fallbackTotal * passK,
      estimatedTotalModelCalls: fallbackTotal * passK * 2,
      estimatedInputTokens: fallbackTotal * passK * 3200,
      estimatedOutputTokens: fallbackTotal * passK * 710,
      maxModelCalls: 120,
      exceedsMaxCallsLimit: false,
    }
    if (api.evalUnifiedEstimate) {
      try {
        estimate = await api.evalUnifiedEstimate({
          suiteId: isSingle ? undefined : suiteId,
          caseIds,
          mode: 'real',
          k: passK,
        })
      } catch {
        // 预估失败时回退保守本地估算，仍走显式确认弹窗
      }
    }
    setPendingRunConfirm({ caseIds, estimate })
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
          source: undefined as string | undefined,
        }))

    return baseList.map((c) => {
      const override = singleCaseOverrides[c.id]
      const result = override?.result ?? detailCaseMap.get(c.id)
      const reviewSourceFile = override?.reportFile ?? (detail && detailCaseMap.has(c.id) ? detail.fileName : undefined)
      const reviews = override ? override.reviews : (detail?.reviews ?? [])
      const reviewEntry = reviews.find((r) => r.caseId === c.id && r.trialIndex === 0)
        ?? reviews.find((r) => r.caseId === c.id)
      return {
        id: c.id,
        description: c.description,
        difficulty: c.difficulty,
        source: c.source,
        result,
        reviewSourceFile,
        reviews,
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

  const matchesCaseFilter = useCallback(
    (
      item: { result?: UnifiedEvalCaseResult; reviewEntry?: UnifiedEvalHumanReviewEntry },
      mode: CaseFilter,
    ): boolean => {
      if (mode === 'failed') return Boolean(item.result && !item.result.pass)
      if (mode === 'unreviewed') return Boolean(item.result && !item.reviewEntry)
      if (mode === 'disagreed') return isHumanMachineDisagreement(item.result, item.reviewEntry)
      return true
    },
    [],
  )

  const activeGroup = useMemo(
    () => SUITE_LAYER_GROUPS.find((g) => g.suiteIds.includes(suiteId)) ?? SUITE_LAYER_GROUPS[0],
    [suiteId],
  )

  // 合并当前大分类下所有子考场的题单与实测状态，确保筛选条计数与顶部大分类 Tab 数字口径一致
  const groupCases = useMemo(() => {
    const detailCaseMap = new Map<string, UnifiedEvalCaseResult>()
    if (detail) {
      for (const c of detail.report.cases) detailCaseMap.set(c.id, c)
    }
    const metaGroupCases = (meta?.cases ?? []).filter((c) => activeGroup.suiteIds.includes(c.suiteId))
    if (metaGroupCases.length === 0) return allCases
    return metaGroupCases.map((c) => {
      const override = singleCaseOverrides[c.id]
      const result = override?.result ?? (detail?.report.suiteId === c.suiteId ? detailCaseMap.get(c.id) : undefined)
      const reviews = override ? override.reviews : (detail?.report.suiteId === c.suiteId ? (detail.reviews ?? []) : [])
      const reviewEntry = reviews.find((r) => r.caseId === c.id && r.trialIndex === 0)
        ?? reviews.find((r) => r.caseId === c.id)
      return {
        id: c.id,
        suiteId: c.suiteId,
        description: c.description,
        difficulty: c.difficulty,
        result,
        reviewEntry,
      }
    })
  }, [meta?.cases, activeGroup, allCases, detail, singleCaseOverrides])

  const testedCount = useMemo(() => groupCases.filter((c) => c.result !== undefined).length, [groupCases])
  const failedCount = useMemo(() => groupCases.filter((c) => c.result && !c.result.pass).length, [groupCases])
  const unreviewedCount = useMemo(() => groupCases.filter((c) => c.result && !c.reviewEntry).length, [groupCases])
  const disagreedCount = useMemo(
    () => groupCases.filter((c) => isHumanMachineDisagreement(c.result, c.reviewEntry)).length,
    [groupCases],
  )

  const displayedCases = useMemo(
    () => allCases.filter((item) => matchesCaseFilter(item, filterMode)),
    [allCases, filterMode, matchesCaseFilter],
  )

  const activeCase = useMemo(() => {
    return displayedCases.find((c) => c.id === selectedCaseId) ?? displayedCases[0]
  }, [displayedCases, selectedCaseId])

  useEffect(() => {
    setSelectedTrialIndex(0)
  }, [activeCase?.id, activeCase?.timestamp])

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

  const trials = activeCase?.result?.trials ?? []
  const safeTrialIndex = trials.length > 0 ? Math.min(selectedTrialIndex, trials.length - 1) : 0
  const activeTrial = trials[safeTrialIndex]
  const displayMessages = activeTrial?.agentInput?.messages ?? casePreview?.messages ?? []
  const displaySystemPrompt = activeTrial?.agentInput?.systemPrompt ?? casePreview?.systemPrompt ?? ''
  const displayToolNames = activeTrial?.agentInput?.toolNames ?? casePreview?.toolNames ?? []
  const graderCount = activeTrial
    ? activeTrial.graderResults.length
    : (casePreview?.graders.length ?? 0)
  const activeReview = activeCase?.reviews?.find((r) => r.caseId === activeCase.id && r.trialIndex === safeTrialIndex)
    ?? (safeTrialIndex === 0 ? activeCase?.reviewEntry : undefined)

  useEffect(() => {
    setReviewNotesDraft(activeReview?.notes ?? '')
  }, [activeCase?.id, activeCase?.reviewSourceFile, activeReview?.notes])

  const openCreateCaseModal = () => {
    setCaseEditorMode('create')
    setCaseEditorError(null)
    setEditCaseId(undefined)
    setEditSuiteId(suiteId)
    setEditDifficulty('basic')
    setEditDescription('')
    setEditUserPrompt('')
    setEditPriorMessages([])
    setEditSituation(undefined)
    setEditJudgeContext('')
    setEditJudgeChecksRaw('')
    setEditMustNotContainRaw('')
    setEditMustContainRaw('')
    setCaseEditorOpen(true)
  }

  const openEditCaseModal = async (caseId: string) => {
    const api = window.electronAPI?.debug?.evalUnifiedCaseGet
    if (!api) return
    setCaseEditorError(null)
    const res = await api(caseId)
    if (!res.ok) {
      setStatusMessage(res.error)
      return
    }
    const spec = res.spec
    const lastUserIdx = [...spec.messages].map((m) => m.role).lastIndexOf('user')
    const prior = lastUserIdx > 0 ? spec.messages.slice(0, lastUserIdx) : []
    const lastUserText = lastUserIdx >= 0 ? spec.messages[lastUserIdx].content : ''
    setCaseEditorMode('edit')
    setEditCaseId(spec.id)
    setEditSuiteId(spec.suiteId)
    setEditDifficulty(spec.difficulty)
    setEditDescription(spec.description)
    setEditUserPrompt(lastUserText)
    setEditPriorMessages(prior)
    setEditSituation(spec.situation)
    setEditJudgeContext(spec.judgeContext ?? '')
    setEditJudgeChecksRaw((spec.judgeChecks ?? []).map((c) => c.question).join('\n'))
    setEditMustNotContainRaw((spec.mustNotContain ?? []).join('，'))
    setEditMustContainRaw((spec.mustContain ?? []).join('，'))
    setCaseEditorOpen(true)
  }

  const handleSaveCustomCase = async () => {
    const api = window.electronAPI?.debug?.evalUnifiedCaseSave
    if (!api) return
    const desc = editDescription.trim()
    const prompt = editUserPrompt.trim()
    if (!desc) {
      setCaseEditorError('请填写题目描述。')
      return
    }
    if (desc.length > 20) {
      setCaseEditorError('题目标题请控制在 20 字以内，背景说明可写在判定检查点中。')
      return
    }
    if (!prompt) {
      setCaseEditorError('请填写用户提问内容。')
      return
    }
    const splitList = (raw: string) => raw.split(/[,，\n]/).map((s) => s.trim()).filter(Boolean)
    const mustNotContain = splitList(editMustNotContainRaw)
    const mustContain = splitList(editMustContainRaw)
    const judgeChecks = editJudgeChecksRaw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((question, idx) => ({ id: `check-${idx + 1}`, question }))
    if (mustNotContain.length === 0 && mustContain.length === 0 && judgeChecks.length === 0) {
      setCaseEditorError('请至少填写一项判定依据（AI 裁判检查点 / 禁止词 / 必含词）。')
      return
    }
    setCaseEditorSaving(true)
    setCaseEditorError(null)
    try {
      const res = await api({
        id: editCaseId,
        suiteId: editSuiteId,
        description: desc,
        difficulty: editDifficulty,
        messages: [...editPriorMessages, { role: 'user', content: prompt }],
        situation: editSituation,
        mustNotContain: mustNotContain.length > 0 ? mustNotContain : undefined,
        mustContain: mustContain.length > 0 ? mustContain : undefined,
        judgeContext: editJudgeContext.trim() || undefined,
        judgeChecks: judgeChecks.length > 0 ? judgeChecks : undefined,
        origin: caseEditorMode === 'create' ? 'workbench:create' : 'workbench:edit',
      })
      if (!res.ok) {
        setCaseEditorError(res.error)
        return
      }
      setCaseEditorOpen(false)
      await refreshData()
      if (editSuiteId !== suiteId) {
        setSuiteId(editSuiteId)
      }
      setSelectedCaseId(res.caseId)
      setStatusMessage(caseEditorMode === 'create' ? `已新建自定义验收题 ${res.caseId}` : `已保存 ${res.caseId} 的修改`)
    } finally {
      setCaseEditorSaving(false)
    }
  }

  const handleConfirmDeleteCase = async () => {
    if (!pendingDeleteCase) return
    const api = window.electronAPI?.debug?.evalUnifiedCaseDelete
    if (!api) return
    const targetId = pendingDeleteCase.id
    setPendingDeleteCase(null)
    const res = await api(targetId)
    if (!res.ok) {
      setStatusMessage(res.error)
      return
    }
    setSingleCaseOverrides((prev) => {
      const next = { ...prev }
      delete next[targetId]
      return next
    })
    await refreshData()
    setStatusMessage(`已删除自定义验收题 ${targetId}`)
  }

  const openCompareMode = (customBaseline?: string, customCandidate?: string) => {
    const allSuiteReports = reports.filter((r) => r.scope === 'suite')
    const pool = suiteRealReports.length >= 2
      ? suiteRealReports
      : allSuiteReports.length >= 2
        ? allSuiteReports
        : reports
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
    `inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer border-0 ${active ? 'font-medium' : ''}`

  return (
    <section
      data-testid="unified-eval-workbench"
      className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
    >
      {/* 顶部紧凑 2 层：第 1 层为 Foundation TabStrip 一级分类胶囊，第 2 层为不折行等高配置与运行动作 */}
      {!compareMode && (() => {
        const activeGroup = SUITE_LAYER_GROUPS.find((g) => g.suiteIds.includes(suiteId)) ?? SUITE_LAYER_GROUPS[0]
        const groupTabItems = SUITE_LAYER_GROUPS.map((group) => {
          const items = group.suiteIds
            .map((id) => (meta?.suites ?? []).find((s) => s.id === id))
            .filter((s): s is NonNullable<typeof s> => Boolean(s))
          const totalCount = items.reduce((sum, s) => sum + s.caseCount, 0)
          return {
            id: group.id,
            label: group.label,
            title: group.description,
            badge: totalCount > 0 ? (
              <span className="tabular-nums text-[11px] opacity-70">{totalCount}</span>
            ) : undefined,
          }
        })
        return (
          <div className="flex shrink-0 flex-col gap-2">
            {/* 第 1 层：左为一级分类 TabStrip（pill），右为带文字的轻量工具入口（表意自明，不挤第 2 层） */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabStrip
                label="质量验收评估分类"
                variant="pill"
                shrink
                activeId={activeGroup.id}
                items={groupTabItems}
                onSelect={(nextGroupId) => {
                  const targetGroup = SUITE_LAYER_GROUPS.find((g) => g.id === nextGroupId)
                  if (!targetGroup || targetGroup.id === activeGroup.id) return
                  const firstSuite = targetGroup.suiteIds
                    .map((id) => (meta?.suites ?? []).find((s) => s.id === id))
                    .find((s): s is NonNullable<typeof s> => Boolean(s))
                  if (firstSuite) {
                    handleSuiteChange(firstSuite.id)
                    setExpandedSuites(new Set([firstSuite.id]))
                  }
                }}
              />

              <div className="ml-auto flex shrink-0 items-center gap-1">
                <ActionButton
                  size="sm"
                  variant="plain"
                  className="h-8 gap-1 px-2.5 text-[12px]"
                  title="新建一道自定义 JSON 验收题（保存至 evals/custom/）"
                  onClick={openCreateCaseModal}
                >
                  <Plus size={13} />
                  <span>新建题</span>
                </ActionButton>

                <ActionButton
                  size="sm"
                  variant="plain"
                  className="h-8 gap-1.5 px-2.5 text-[12px]"
                  title="查看全局裁判模板与评分规则"
                  onClick={() => void openJudgeModal()}
                >
                  <Scale size={13} />
                  <span>裁判标准</span>
                </ActionButton>

                <ActionButton
                  size="sm"
                  variant="plain"
                  className="h-8 gap-1.5 px-2.5 text-[12px]"
                  disabled={reports.length < 2}
                  title={reports.length < 2 ? '至少运行两次验收后可对比历史变化' : '横向对比两份验收记录'}
                  onClick={() => openCompareMode()}
                >
                  <GitCompareArrows size={13} />
                  <span>对比</span>
                </ActionButton>
              </div>
            </div>

            {/* 第 2 层：纯运行配置（左）+ 主运行按钮（右），一行稳稳对齐不折行 */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[12px] select-none" style={{ color: 'var(--text-muted)' }}>模型</span>
                  <div className="w-[144px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择模型"
                      title="被测模型：执行对话与任务的目标模型"
                      className="!h-8"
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
                  <span className="text-[12px] select-none" style={{ color: 'var(--text-muted)' }}>裁判</span>
                  <div className="w-[116px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择裁判模型"
                      title="裁判模型（Judge）：用于给回复打分，建议选独立高能力模型与被测模型解耦"
                      className="!h-8"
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

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[12px] select-none" style={{ color: 'var(--text-muted)' }}>角色</span>
                  <div className="w-[78px] max-w-full shrink-0">
                    <SelectField
                      aria-label="选择角色"
                      className="!h-8"
                      value={roleId}
                      onChange={(e) => setRoleId(e.target.value)}
                    >
                      {(meta?.roles ?? [{ id: 'luffy', name: '路飞' }]).map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </SelectField>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[12px] select-none" style={{ color: 'var(--text-muted)' }}>轮次</span>
                  <div className="w-[68px] max-w-full shrink-0">
                    <SelectField
                      aria-label="稳定性运行轮次"
                      title="pass^k 稳定性验证：单题连续跑多次，全部通过才算稳定通过"
                      className="!h-8"
                      value={String(passK)}
                      onChange={(e) => setPassK(Number(e.target.value) as 1 | 3 | 5)}
                    >
                      <option value="1">1 次</option>
                      <option value="3">3 次</option>
                      <option value="5">5 次</option>
                    </SelectField>
                  </div>
                </div>
              </div>

              <div className="ml-auto flex shrink-0 items-center">
                {runningTarget !== null ? (
                  <ActionButton
                    size="sm"
                    variant="default"
                    tone="danger"
                    className="h-8 gap-1.5 px-3.5 text-[12px] font-medium"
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
                    className="h-8 gap-1.5 px-3.5 text-[12px] font-medium"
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
          className="shrink-0 rounded-[var(--radius-control)] border px-3 py-2"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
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
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)]"
            style={{ background: 'var(--bg-secondary)' }}
          >
            <div
              className="h-full rounded-[var(--radius-pill)] transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.round((liveProgress.completedCases / Math.max(1, liveProgress.totalCases)) * 100))}%`,
                background: liveProgress.cancelling ? 'var(--warning)' : 'var(--accent)',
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
      ) : (() => {
        const activeGroup = SUITE_LAYER_GROUPS.find((g) => g.suiteIds.includes(suiteId)) ?? SUITE_LAYER_GROUPS[0]
        const groupSuites = activeGroup.suiteIds
          .map((id) => (meta?.suites ?? []).find((s) => s.id === id))
          .filter((s): s is NonNullable<typeof s> => Boolean(s))

        return (
          /* 左右两张独立白卡（对齐「提示词」等全站 Debug 双栏视觉语言，保留更宽的左侧题单比例） */
          <div className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)] lg:grid-rows-[minmax(0,1fr)]">
            {/* 左栏独立白卡：筛选条（有结果时出现）+ 可折叠子题库树 */}
            <SurfaceCard
              padding="none"
              className="flex min-h-0 flex-col overflow-hidden lg:h-full"
              aria-label="验收题库目录"
            >
              {testedCount > 0 && (
                <div
                  className="flex shrink-0 items-center gap-1 border-b px-2.5 py-2"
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
                    全部 {groupCases.length}
                  </ActionButton>
                  <ActionButton
                    variant="plain"
                    onClick={() => setFilterMode('failed')}
                    className={`${filterPillClass(filterMode === 'failed')} ${failedCount === 0 && filterMode !== 'failed' ? 'opacity-60' : ''}`}
                    style={filterMode === 'failed'
                      ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                      : { background: 'transparent', color: 'var(--text-muted)' }}
                  >
                    仅失败 {failedCount}
                  </ActionButton>
                  <ActionButton
                    variant="plain"
                    onClick={() => setFilterMode('unreviewed')}
                    className={`${filterPillClass(filterMode === 'unreviewed')} ${unreviewedCount === 0 && filterMode !== 'unreviewed' ? 'opacity-60' : ''}`}
                    style={filterMode === 'unreviewed'
                      ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                      : { background: 'transparent', color: 'var(--text-muted)' }}
                  >
                    待审阅 {unreviewedCount}
                  </ActionButton>
                  <ActionButton
                    variant="plain"
                    onClick={() => setFilterMode('disagreed')}
                    className={`${filterPillClass(filterMode === 'disagreed')} ${disagreedCount === 0 && filterMode !== 'disagreed' ? 'opacity-60' : ''}`}
                    title="筛选 AI 裁判与人工审阅结论不一致的题目，用于校准裁判标准或题目判据"
                    style={filterMode === 'disagreed'
                      ? { background: 'color-mix(in srgb, var(--warning, #d97706) 14%, transparent)', color: 'var(--warning, #d97706)' }
                      : { background: 'transparent', color: disagreedCount > 0 ? 'var(--warning, #d97706)' : 'var(--text-muted)' }}
                  >
                    分歧 {disagreedCount}
                  </ActionButton>

                  {/* 轻量状态图例入口：平时隐匿在筛选条最右，悬停展示状态符号说明，不占额外行高 */}
                  <div className="group/legend relative ml-auto flex shrink-0 items-center">
                    <span
                      tabIndex={0}
                      aria-label="状态图标说明"
                      className="inline-flex h-6 w-6 cursor-default items-center justify-center rounded-[var(--radius-control)] transition-colors hover:bg-[var(--hover-overlay)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Info size={13} aria-hidden="true" />
                    </span>
                    <div
                      role="tooltip"
                      className="pointer-events-none absolute right-0 top-full z-[var(--z-popover)] mt-1.5 hidden w-44 space-y-1.5 rounded-[var(--radius-control)] border p-2.5 text-[11px] shadow-md backdrop-blur-md group-hover/legend:block group-focus-within/legend:block"
                      style={{
                        borderColor: 'var(--border-color)',
                        background: 'color-mix(in srgb, var(--dropdown-bg, var(--card-bg)) 96%, transparent)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center"><span className="h-1.5 w-1.5 rounded-[var(--radius-pill)]" style={{ background: 'var(--border-color)' }} /></span>
                        <span>未测</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center"><span className="h-1.5 w-1.5 rounded-[var(--radius-pill)]" style={{ background: 'var(--success)' }} /></span>
                        <span>AI 通过（待审阅）</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center"><span className="h-1.5 w-1.5 rounded-[var(--radius-pill)]" style={{ background: 'var(--danger)' }} /></span>
                        <span>AI 失败（待审阅）</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center" style={{ color: 'var(--success)' }}><Check size={12} /></span>
                        <span>人工已通过</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center" style={{ color: 'var(--danger)' }}><X size={12} /></span>
                        <span>人工判需修改</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center" style={{ color: 'var(--warning)' }}><AlertTriangle size={11} /></span>
                        <span>人机结论分歧</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="scrollbar-hover min-h-0 flex-1 overflow-y-auto py-2">
                {(groupSuites.length > 0 ? groupSuites : [{ id: suiteId, name: detail?.report.suiteName ?? '当前考场', caseCount: allCases.length }]).map((suiteMeta, groupIndex) => {
                  const isActiveSuite = suiteMeta.id === suiteId
                  const open = expandedSuites.has(suiteMeta.id) || groupSuites.length <= 1
                  const GroupIcon = open ? ChevronDown : ChevronRight
                  const itemsForSuite = isActiveSuite
                    ? displayedCases
                    : (meta?.cases ?? [])
                        .filter((c) => c.suiteId === suiteMeta.id)
                        .map((c) => ({
                          id: c.id,
                          description: c.description,
                          difficulty: c.difficulty,
                          result: singleCaseOverrides[c.id]?.result,
                          reviewEntry: singleCaseOverrides[c.id]?.reviews.find((r) => r.caseId === c.id && r.trialIndex === 0),
                        }))
                        .filter((item) => matchesCaseFilter(item, filterMode))

                  return (
                    <section key={suiteMeta.id} className={groupIndex > 0 ? 'mt-2' : ''}>
                      <div className="px-1.5">
                        <ActionButton
                          variant="plain"
                          aria-expanded={open}
                          onClick={() => {
                            if (!isActiveSuite) {
                              handleSuiteChange(suiteMeta.id)
                              setExpandedSuites((prev) => {
                                const next = new Set(prev)
                                next.add(suiteMeta.id)
                                return next
                              })
                            } else if (groupSuites.length > 1) {
                              setExpandedSuites((prev) => {
                                const next = new Set(prev)
                                if (next.has(suiteMeta.id)) next.delete(suiteMeta.id)
                                else next.add(suiteMeta.id)
                                return next
                              })
                            }
                          }}
                          className={`flex !h-auto !min-h-[32px] w-full items-center !justify-between gap-2 rounded-[var(--radius-control)] !border-0 px-2 py-1.5 text-left ${filterMode !== 'all' && itemsForSuite.length === 0 ? 'opacity-55' : ''}`}
                        >
                          <span
                            className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold"
                            style={{ color: isActiveSuite ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                          >
                            <GroupIcon size={13} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                            <span className="truncate">{suiteMeta.name}</span>
                          </span>
                          <span className="shrink-0 whitespace-nowrap tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {itemsForSuite.length}
                          </span>
                        </ActionButton>
                      </div>

                      {open && (
                        <div className="mt-0.5 space-y-0.5 px-1.5">
                          {itemsForSuite.length === 0 ? (
                            <div className="px-3 py-4 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                              当前筛选条件下没有题目。
                            </div>
                          ) : (
                            itemsForSuite.map((item) => {
                              const active = isActiveSuite && activeCase?.id === item.id
                              const isRunningThis = liveProgress?.currentCaseId === item.id
                              const disagreed = isHumanMachineDisagreement(item.result, item.reviewEntry)
                              const dotColor = item.result === undefined
                                ? 'var(--border-color)'
                                : item.result.pass
                                  ? 'var(--success)'
                                  : 'var(--danger)'
                              const statusTip = isRunningThis
                                ? `正在运行 ${item.id}`
                                : disagreed
                                  ? `人机分歧：AI ${item.result?.pass ? '通过' : '失败'} / 人工${VERDICT_META[item.reviewEntry!.verdict].label}`
                                  : item.reviewEntry
                                    ? `人工审阅：${VERDICT_META[item.reviewEntry.verdict].label}`
                                    : item.result === undefined
                                      ? '未测'
                                      : item.result.pass
                                        ? 'AI 判通过（待人工审阅）'
                                        : 'AI 判失败（待人工审阅）'
                              return (
                                <ActionButton
                                  key={item.id}
                                  variant="plain"
                                  onClick={() => {
                                    if (!isActiveSuite) {
                                      handleSuiteChange(suiteMeta.id)
                                    }
                                    setSelectedCaseId(item.id)
                                  }}
                                  className="flex !h-auto !min-h-[34px] w-full items-center justify-start gap-1.5 rounded-[var(--radius-control)] !border-0 px-2 py-1.5 text-left"
                                  style={active
                                    ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)' }
                                    : { color: 'var(--text-primary)' }}
                                >
                                  <span
                                    className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center"
                                    title={statusTip}
                                    aria-label={statusTip}
                                  >
                                    {isRunningThis ? (
                                      <RotateCcw
                                        size={12}
                                        className="animate-spin"
                                        style={{ color: 'var(--accent)' }}
                                      />
                                    ) : disagreed ? (
                                      <AlertTriangle size={12} style={{ color: 'var(--warning)' }} />
                                    ) : item.reviewEntry?.verdict === 'pass' ? (
                                      <Check size={12} style={{ color: 'var(--success)' }} />
                                    ) : item.reviewEntry?.verdict === 'revise' ? (
                                      <X size={12} style={{ color: 'var(--danger)' }} />
                                    ) : item.reviewEntry?.verdict === 'uncertain' ? (
                                      <HelpCircle size={12} style={{ color: 'var(--text-muted)' }} />
                                    ) : (
                                      <span
                                        className="h-1.5 w-1.5 rounded-[var(--radius-pill)]"
                                        style={{ background: dotColor }}
                                      />
                                    )}
                                  </span>
                                  <span
                                    className="w-8 shrink-0 tabular-nums text-[12px]"
                                    style={{
                                      fontWeight: active ? 600 : 500,
                                      color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                                    }}
                                  >
                                    {item.id}
                                  </span>
                                  <span
                                    className="min-w-0 flex-1 truncate text-[12.5px]"
                                    style={{
                                      fontWeight: active ? 500 : 400,
                                      color: active ? 'var(--accent-fg)' : 'var(--text-primary)',
                                    }}
                                  >
                                    {(() => {
                                      const sep = item.description.indexOf(' · ')
                                      if (sep <= 0) return item.description
                                      const scene = item.description.slice(0, sep)
                                      const focus = item.description.slice(sep + 3)
                                      return (
                                        <>
                                          <span>{scene}</span>
                                          <span
                                            className="mx-1.5 opacity-45"
                                            aria-hidden="true"
                                          >
                                            ·
                                          </span>
                                          <span style={active ? undefined : { color: 'var(--text-secondary)' }}>
                                            {focus}
                                          </span>
                                        </>
                                      )
                                    })()}
                                  </span>
                                </ActionButton>
                              )
                            })
                          )}
                        </div>
                      )}
                    </section>
                  )
                })}
              </div>
            </SurfaceCard>

            {/* 右栏独立白卡：对齐「提示词」的浅底内容块阅读层次 */}
            <SurfaceCard padding="none" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:h-full">
              {!activeCase ? (
                <div className="p-6">
                  <EmptyState
                    variant="minimal"
                    title={
                      filterMode === 'failed'
                        ? '暂无失败题目'
                        : filterMode === 'unreviewed'
                          ? '暂无待审阅题目'
                          : filterMode === 'disagreed'
                            ? '暂无人机分歧'
                            : '未选中评测题目'
                    }
                    description={
                      filterMode === 'failed'
                        ? '当前考场下没有失败的评测题。'
                        : filterMode === 'unreviewed'
                          ? '当前考场已测题目均已完成人工审阅。'
                          : filterMode === 'disagreed'
                            ? 'AI 裁判与人工审阅结论目前完全一致。'
                            : '在左侧选择任意题目查看题面与判据，或点击顶部「运行整套」开始验收。'
                    }
                  />
                </div>
              ) : (
                <div className="scrollbar-hover min-h-0 flex-1 overflow-y-auto px-6 py-5 space-y-4">
                  {/* 题头：纯净标题与轻量元信息全宽左对齐，不混按钮 */}
                  <div className="space-y-1.5">
                    <h3 className="m-0 text-[15px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {activeCase.id} · {activeCase.description}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 rounded-[var(--radius-pill)]"
                          style={{
                            background: !activeCase.result
                              ? 'var(--border-color)'
                              : activeCase.result.pass
                                ? 'var(--success, #16a34a)'
                                : 'var(--danger, #dc2626)',
                          }}
                        />
                        <span
                          style={{
                            color: !activeCase.result
                              ? 'var(--text-muted)'
                              : activeCase.result.pass
                                ? 'var(--success, #16a34a)'
                                : 'var(--danger, #dc2626)',
                            fontWeight: activeCase.result ? 500 : 400,
                          }}
                        >
                          {!activeCase.result ? '未测' : activeCase.result.pass ? '通过' : '失败'}
                        </span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{DIFFICULTY_LABEL[activeCase.difficulty]}</span>
                      {activeCase.result && (
                        <>
                          {activeCase.model && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{activeCase.model}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{activeCase.result.avgDurationMs} ms</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 二级内容标签 + 右侧操作组：对齐全站 Debug 详情页统一使用 pill TabStrip，按钮降为中性轻描边不抢色 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TabStrip
                      label="题目详情视图"
                      variant="pill"
                      shrink
                      activeId={detailTab}
                      items={[
                        { id: 'dialogue', label: '对话与结论' },
                        { id: 'criteria', label: `判定依据 (${graderCount})` },
                        { id: 'raw', label: '原始数据' },
                      ]}
                      onSelect={(nextTab) => setDetailTab(nextTab as DetailTab)}
                    />

                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      {activeCase.source?.startsWith('evals/custom/') && (
                        <>
                          <Tooltip label="编辑题目" side="bottom" align="end">
                            <IconButton
                              size={28}
                              label="编辑自定义题"
                              title="编辑题目"
                              disabled={runningTarget !== null}
                              style={{ color: 'var(--text-muted)' }}
                              onClick={() => void openEditCaseModal(activeCase.id)}
                            >
                              <Pencil size={13} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip label="删除题目" side="bottom" align="end">
                            <IconButton
                              size={28}
                              label="删除自定义题"
                              title="删除题目"
                              disabled={runningTarget !== null}
                              className="text-[var(--text-muted)] hover:!bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] hover:!text-[var(--danger)]"
                              onClick={() => setPendingDeleteCase({ id: activeCase.id, description: activeCase.description })}
                            >
                              <Trash2 size={13} />
                            </IconButton>
                          </Tooltip>
                        </>
                      )}
                      <Tooltip label={copiedDiag ? '已复制' : '复制诊断包'} side="bottom" align="end">
                        <IconButton
                          size={28}
                          label="复制诊断包"
                          title="复制诊断包"
                          style={{ color: copiedDiag ? 'var(--success, #16a34a)' : 'var(--text-muted)' }}
                          onClick={() => void handleCopyDiagnostic()}
                        >
                          {copiedDiag ? <Check size={13} /> : <Copy size={13} />}
                        </IconButton>
                      </Tooltip>
                      <ActionButton
                        size="sm"
                        variant="default"
                        tone="neutral"
                        className="ml-1 h-7 gap-1.5 px-2.5 text-[12px]"
                        disabled={runningTarget !== null}
                        onClick={() => void runEval([activeCase.id])}
                      >
                        <Play size={11} />
                        <span>{runningTarget === activeCase.id ? '运行中…' : activeCase.result ? '重跑此题' : '运行此题'}</span>
                      </ActionButton>
                    </div>
                  </div>

                  {/* 标签 1：对话与结论（对齐「提示词」右栏，统一使用极轻 --bg-primary 内容块分层） */}
                  <div hidden={detailTab !== 'dialogue'} className={detailTab === 'dialogue' ? 'flex flex-col gap-3' : 'hidden'}>
                    {trials.length > 1 && (
                      <div
                        data-testid="unified-trial-switcher"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-[12px]"
                        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>稳定性轮次</span>
                          {trials.map((t, tIdx) => {
                            const active = tIdx === safeTrialIndex
                            return (
                              <ActionButton
                                key={t.trialIndex}
                                size="sm"
                                variant="plain"
                                onClick={() => setSelectedTrialIndex(tIdx)}
                                className="!h-6 gap-1.5 rounded-[var(--radius-pill)] !px-2.5 !text-[11.5px]"
                                style={active
                                  ? { background: 'var(--accent-subtle)', color: 'var(--accent-fg)', fontWeight: 500 }
                                  : { color: 'var(--text-muted)' }}
                              >
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-[var(--radius-pill)]"
                                  style={{ background: t.pass ? 'var(--success)' : 'var(--danger)' }}
                                />
                                <span>第 {tIdx + 1} 次</span>
                              </ActionButton>
                            )
                          })}
                        </div>
                        <span className="tabular-nums text-[11.5px] font-medium" style={{ color: activeCase.result?.pass ? 'var(--success)' : 'var(--danger)' }}>
                          稳定通过 {activeCase.result?.passes ?? 0}/{trials.length}
                        </span>
                      </div>
                    )}

                    {displaySystemPrompt && (
                      <Disclosure
                        variant="plain"
                        summary={
                          <span className="inline-flex items-center gap-1.5 text-[12px]">
                            <span>System Prompt</span>
                            <span className="tabular-nums font-normal" style={{ color: 'var(--text-muted)' }}>
                              （{displaySystemPrompt.length} 字{displayToolNames.length > 0 ? ` · 工具：${displayToolNames.join(', ')}` : ''}）
                            </span>
                          </span>
                        }
                        summaryClassName="rounded-[var(--radius-control)] px-2 py-1.5 transition-colors hover:bg-[var(--hover-overlay)]"
                        contentClassName="mt-1.5"
                      >
                        <pre
                          className="m-0 whitespace-pre-wrap break-words rounded-[var(--radius-control)] border px-3.5 py-3 font-sans text-[12px] leading-relaxed"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                        >
                          {displaySystemPrompt}
                        </pre>
                      </Disclosure>
                    )}

                    {displayMessages.length > 0 && (
                      <div
                        data-testid="unified-case-prompt-preview"
                        className="rounded-[var(--radius-control)] border px-3.5 py-2.5 space-y-2.5"
                        style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-subtle)' }}
                      >
                        {displayMessages.map((msg, idx) => (
                          <div
                            key={idx}
                            className={idx > 0 ? 'border-t pt-2.5' : ''}
                            style={idx > 0 ? { borderColor: 'var(--border-subtle)' } : undefined}
                          >
                            <div className="mb-1 text-[11.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
                              {msg.role === 'user' ? '用户提问' : msg.role === 'assistant' ? '历史助手回复' : msg.role}
                            </div>
                            <pre
                              className="m-0 whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {msg.content}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeTrial && (
                      <>
                        <div
                          className="rounded-[var(--radius-control)] border px-3.5 py-3"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="mb-1.5 flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                            <span className="font-medium">Agent 实际回复</span>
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
                          {activeTrial.error && (
                            <InlineNotice tone="danger" className="mt-2.5">
                              运行错误：{activeTrial.error}
                            </InlineNotice>
                          )}
                        </div>

                        {/* 先「代码规则」（默认收起，失败或纯规则题自动展开），再「AI 裁判评语」，最后「人工审阅」 */}
                        {activeTrial.graderResults.length > 0 && (() => {
                          const judgeGraders = activeTrial.graderResults.filter(isModelJudgeGrader)
                          const codeGraders = activeTrial.graderResults.filter((gr) => !isModelJudgeGrader(gr))
                          const codePassedCount = codeGraders.filter((gr) => gr.result.pass).length
                          const codeAllPassed = codePassedCount === codeGraders.length
                          const judgeModelLabel = detail?.report.target.judgeModel
                            || activeCase.model
                            || detail?.report.target.model
                          const previewChecks = (casePreview?.graders ?? []).flatMap((g) => g.judgeChecks ?? [])
                          return (
                            <>
                              {codeGraders.length > 0 && (
                                <Disclosure
                                  key={`${activeCase.id}-${safeTrialIndex}-${codeAllPassed ? 'ok' : 'fail'}`}
                                  variant="card"
                                  defaultOpen={!codeAllPassed || judgeGraders.length === 0}
                                  className="!rounded-[var(--radius-control)] !px-3.5 !py-2.5"
                                  summary={
                                    <span className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                                      代码规则
                                    </span>
                                  }
                                  summaryRight={
                                    <span
                                      className="tabular-nums text-[11.5px] font-medium"
                                      style={{ color: codeAllPassed ? 'var(--success)' : 'var(--danger)' }}
                                    >
                                      {codePassedCount}/{codeGraders.length} 通过
                                    </span>
                                  }
                                  contentClassName="mt-2.5 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5"
                                >
                                  {codeGraders.map((gr, cIdx) => {
                                    const previewMeta = (casePreview?.graders ?? []).find((g) => g.name === gr.graderName)
                                    const criteriaLines = formatGraderCriteriaSummary(previewMeta?.criteria)
                                    return (
                                      <div key={cIdx} className="space-y-1 text-[12px]">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                                            {formatGraderDisplayName(gr)}
                                          </span>
                                          <span
                                            className="shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                                            style={{
                                              background: `color-mix(in srgb, ${gr.result.pass ? 'var(--success)' : 'var(--danger)'} 12%, transparent)`,
                                              color: gr.result.pass ? 'var(--success)' : 'var(--danger)',
                                            }}
                                          >
                                            {gr.result.pass ? '通过' : '未通过'}
                                          </span>
                                        </div>
                                        {criteriaLines.map((line, lIdx) => (
                                          <div key={lIdx} className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                            {line}
                                          </div>
                                        ))}
                                        {gr.result.violations.map((v, vIdx) => (
                                          <div key={vIdx} className="text-[11.5px]" style={{ color: 'var(--danger)' }}>
                                            {v}
                                          </div>
                                        ))}
                                      </div>
                                    )
                                  })}
                                </Disclosure>
                              )}

                              {judgeGraders.length > 0 && (
                                <div
                                  data-testid="unified-judge-summary"
                                  className="space-y-2 rounded-[var(--radius-control)] border p-3.5 text-[12px]"
                                  style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Scale size={13} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                                      AI 裁判评语
                                    </span>
                                    {judgeModelLabel && (
                                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                        裁判：{judgeModelLabel}
                                      </span>
                                    )}
                                  </div>

                                  <div className="space-y-1.5">
                                    {judgeGraders.flatMap((gr, gIdx) =>
                                      gr.result.evidence.length > 0
                                        ? gr.result.evidence.map((raw, eIdx) => {
                                            const parsed = formatEvidenceLine(raw, previewChecks[eIdx]?.question)
                                            const color = parsed.status === 'fail'
                                              ? 'var(--danger)'
                                              : parsed.status === 'unknown'
                                                ? 'var(--warning)'
                                                : parsed.status === 'pass'
                                                  ? 'var(--success)'
                                                  : 'var(--text-muted)'
                                            return (
                                              <div key={`${gIdx}-${eIdx}`} className="flex items-start gap-2 leading-5">
                                                {parsed.badge && (
                                                  <span
                                                    title={previewChecks[eIdx]?.question}
                                                    className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                                                    style={{
                                                      background: `color-mix(in srgb, ${color} 12%, transparent)`,
                                                      color,
                                                    }}
                                                  >
                                                    {parsed.badge}
                                                  </span>
                                                )}
                                                <span style={{ color: 'var(--text-secondary)' }}>{parsed.text}</span>
                                              </div>
                                            )
                                          })
                                        : gr.result.violations.map((v, vIdx) => (
                                            <div key={`${gIdx}-v-${vIdx}`} style={{ color: 'var(--danger)' }}>
                                              违规：{v}
                                            </div>
                                          )),
                                    )}
                                  </div>
                                </div>
                              )}
                            </>
                          )
                        })()}

                        {/* Inline 人工审阅区：统一极轻 --bg-primary 底色 */}
                        {activeCase.reviewSourceFile && (
                          <div
                            data-testid="unified-inline-review"
                            className="space-y-2.5 rounded-[var(--radius-control)] border p-3.5 text-[12px]"
                            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)' }}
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
                                    onClick={() => void saveReview(activeCase.id, activeCase.reviewSourceFile!, safeTrialIndex, verdict)}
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
                                className="h-8 flex-1 rounded-[var(--radius-control)] px-2.5 text-[12px]"
                              />
                              {activeReview && reviewNotesDraft.trim() !== (activeReview.notes ?? '').trim() && (
                                <ActionButton
                                  size="sm"
                                  variant="default"
                                  disabled={reviewSaving}
                                  onClick={() => void saveReview(activeCase.id, activeCase.reviewSourceFile!, safeTrialIndex, activeReview.verdict, reviewNotesDraft)}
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

                {/* 标签 2：判定依据（对齐「提示词」统一极轻 --bg-primary 底色） */}
                <div hidden={detailTab !== 'criteria'} className={detailTab === 'criteria' ? 'flex flex-col gap-2.5' : 'hidden'}>
                  {activeTrial ? (
                    activeTrial.graderResults.map((gr, idx) => {
                      const isJudge = isModelJudgeGrader(gr)
                      const previewMeta = (casePreview?.graders ?? []).find((g) => g.name === gr.graderName)
                      const criteriaLines = !isJudge ? formatGraderCriteriaSummary(previewMeta?.criteria) : []
                      return (
                        <div
                          key={idx}
                          className="rounded-[var(--radius-control)] border p-3 text-[12px]"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <div className="flex min-w-0 items-center gap-2">
                              <Badge tone={isJudge ? 'accent' : 'neutral'}>
                                {isJudge ? 'AI 裁判' : '代码规则'}
                              </Badge>
                              <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                                {formatGraderDisplayName(gr)}
                              </span>
                            </div>
                            <Badge tone={gr.result.pass ? 'success' : 'danger'}>
                              {gr.result.pass ? '通过' : '失败'}
                            </Badge>
                          </div>
                          {criteriaLines.length > 0 && (
                            <div className="mt-1.5 space-y-0.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                              {criteriaLines.map((line, lIdx) => (
                                <div key={lIdx}>{line}</div>
                              ))}
                            </div>
                          )}
                          {gr.result.violations.map((v, vIdx) => (
                            <div key={vIdx} className="mt-1.5" style={{ color: 'var(--danger)' }}>
                              违规：{v}
                            </div>
                          ))}
                          {gr.result.evidence.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {gr.result.evidence.map((raw, eIdx) => {
                                const previewChecks = (casePreview?.graders ?? []).flatMap((g) => g.judgeChecks ?? [])
                                const parsed = formatEvidenceLine(raw, isJudge ? previewChecks[eIdx]?.question : undefined)
                                const color = parsed.status === 'fail'
                                  ? 'var(--danger)'
                                  : parsed.status === 'unknown'
                                    ? 'var(--warning)'
                                    : parsed.status === 'pass'
                                      ? 'var(--success)'
                                      : 'var(--text-muted)'
                                return (
                                  <div key={eIdx} className="flex items-start gap-2 leading-5">
                                    {parsed.badge && (
                                      <span
                                        className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium"
                                        style={{
                                          background: `color-mix(in srgb, ${color} 12%, transparent)`,
                                          color,
                                        }}
                                      >
                                        {parsed.badge}
                                      </span>
                                    )}
                                    <span style={{ color: 'var(--text-secondary)' }}>{parsed.text}</span>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })
                  ) : (
                    (casePreview?.graders ?? []).map((g, idx) => {
                      const isJudge = g.kind === 'model-based'
                      const criteriaLines = !isJudge ? formatGraderCriteriaSummary(g.criteria) : []
                      return (
                        <div
                          key={idx}
                          className="rounded-[var(--radius-control)] border p-3 text-[12px]"
                          style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <div className="flex min-w-0 items-center gap-2">
                              <Badge tone={isJudge ? 'accent' : 'neutral'}>
                                {isJudge ? 'AI 裁判' : '代码规则'}
                              </Badge>
                              <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                                {formatGraderDisplayName({ graderName: g.name })}
                              </span>
                            </div>
                          </div>
                          {criteriaLines.length > 0 && (
                            <div className="mt-1.5 space-y-0.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                              {criteriaLines.map((line, lIdx) => (
                                <div key={lIdx}>{line}</div>
                              ))}
                            </div>
                          )}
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
                      )
                    })
                  )}
                </div>

                {/* 标签 3：原始数据 */}
                <div hidden={detailTab !== 'raw'} className={detailTab === 'raw' ? 'block' : 'hidden'}>
                  <pre
                    className="m-0 overflow-x-auto rounded-[var(--radius-control)] border p-3.5 font-mono text-[11px] leading-relaxed"
                    style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  >
                    {JSON.stringify(activeTrial ?? casePreview ?? activeCase, null, 2)}
                  </pre>
                </div>
              </div>
            )}
            </SurfaceCard>
          </div>
        )
      })()}

      {/* 裁判标准只读弹窗：复用 Foundation ModalShell，直接消费生产注册表中的 eval-judge 资产 */}
      <ModalShell
        open={judgeOpen}
        onClose={() => setJudgeOpen(false)}
        ariaLabel="质量评测自动打分裁判标准"
        panelClassName="flex max-h-[80vh] w-full max-w-[680px] flex-col overflow-hidden p-0 shadow-xl"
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
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
            style={{ borderColor: 'var(--border-subtle)' }}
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
                <span className="text-[11px] font-medium" style={{ color: 'var(--success)' }}>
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
                    className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-control)] border p-3.5 font-mono text-[12px] leading-relaxed"
                    style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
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
      </ModalShell>

      {/* 应用内费用确认弹窗：复用统一 ConfirmDialog 原语，保持纸白设计语言一致 */}
      {pendingRunConfirm && (() => {
        const { caseIds, estimate } = pendingRunConfirm
        const isSingle = Boolean(caseIds && caseIds.length === 1)
        const singleCaseId = isSingle ? caseIds![0] : null
        const targetSuiteName = meta?.suites.find((s) => s.id === suiteId)?.name ?? suiteId
        const modelLabel = meta?.models.find((m) => m.id === connectionId)?.model ?? connectionId
        const judgeLabel = judgeConnectionId === '__same__'
          ? '同被测'
          : (meta?.models.find((m) => m.id === judgeConnectionId)?.model ?? judgeConnectionId)
        return (
          <ConfirmDialog
            open
            onClose={() => setPendingRunConfirm(null)}
            onConfirm={() => {
              const nextCaseIds = pendingRunConfirm.caseIds
              setPendingRunConfirm(null)
              void executeRunEval(nextCaseIds)
            }}
            title={isSingle ? `确认运行 ${singleCaseId}` : `确认运行整套验收（${estimate.totalCases} 题）`}
            description={isSingle
              ? '将使用真实模型执行本题并由裁判自动打分。'
              : `将依次运行「${targetSuiteName}」的全部 ${estimate.totalCases} 道题。`}
            icon={<Play size={15} />}
            tone="accent"
            confirmLabel="确认运行"
            confirmIcon={<Play size={12} />}
            testId="eval-run-confirm-modal"
          >
            <div
              className="space-y-2 rounded-[var(--radius-control)] border px-3.5 py-3 text-[12px]"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>模型与裁判</span>
                <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                  {modelLabel} · 裁判 {judgeLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>预计调用</span>
                <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                  约 {estimate.estimatedTotalModelCalls} 次（k={estimate.k}）
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-muted)' }}>预计 Token</span>
                <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                  输入 ~{estimate.estimatedInputTokens.toLocaleString()} / 输出 ~{estimate.estimatedOutputTokens.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              报告自动脱敏，不泄露 API Key；运行期间可随时点击「停止运行」。
            </div>
          </ConfirmDialog>
        )
      })()}

      {/* 原地新建 / 编辑自定义 JSON 验收题弹窗 */}
      <ModalShell
        open={caseEditorOpen}
        onClose={() => { if (!caseEditorSaving) setCaseEditorOpen(false) }}
        ariaLabel={caseEditorMode === 'create' ? '新建自定义验收题' : `编辑 ${editCaseId}`}
        closeOnBackdrop={!caseEditorSaving}
        closeOnEscape={!caseEditorSaving}
        testId="custom-eval-case-editor-modal"
        panelClassName="max-w-[540px] p-5 shadow-xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="m-0 text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {caseEditorMode === 'create' ? '新建自定义验收题' : `编辑自定义题 · ${editCaseId}`}
              </h3>
              <p className="mt-0.5 mb-0 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                保存为声明式 JSON（evals/custom/），保存后即时热加载可立即运行。
              </p>
            </div>
            <ActionButton
              size="sm"
              variant="plain"
              disabled={caseEditorSaving}
              onClick={() => setCaseEditorOpen(false)}
              aria-label="关闭题目编辑器"
            >
              <X size={14} />
            </ActionButton>
          </div>

          <div className="max-h-[65vh] overflow-y-auto space-y-3 pr-0.5">
            <label className="block space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>题目标题 *</span>
                <span className="tabular-nums text-[11px]" style={{ color: editDescription.trim().length > 20 ? 'var(--danger)' : 'var(--text-muted)' }}>
                  {editDescription.trim().length}/20
                </span>
              </div>
              <TextField
                appearance="outlined"
                maxLength={20}
                value={editDescription}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setEditDescription(e.target.value)}
                placeholder="例：深夜吐槽 · 自然陪聊不说教"
                className="h-8 w-full rounded-[var(--radius-control)] px-2.5 text-[12px]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>所属考场</span>
                <SelectField
                  aria-label="选择所属考场"
                  className="!h-8"
                  value={editSuiteId}
                  onChange={(e) => setEditSuiteId(e.target.value as EvalSuiteId)}
                >
                  {(meta?.suites ?? []).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </SelectField>
              </label>

              <label className="block space-y-1">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>难度</span>
                <SelectField
                  aria-label="选择题目难度"
                  className="!h-8"
                  value={editDifficulty}
                  onChange={(e) => setEditDifficulty(e.target.value as EvalDifficulty)}
                >
                  <option value="basic">基础</option>
                  <option value="medium">中等</option>
                  <option value="hard">困难</option>
                </SelectField>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                用户提问 *{editPriorMessages.length > 0 ? `（保留前置 ${editPriorMessages.length} 条历史消息）` : ''}
              </span>
              <TextField
                multiline
                appearance="outlined"
                rows={3}
                value={editUserPrompt}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setEditUserPrompt(e.target.value)}
                placeholder="输入你希望发给伙伴的真实对话内容…"
                className="w-full resize-y rounded-[var(--radius-control)] px-2.5 py-2 text-[12px] leading-5"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                AI 裁判检查点（每行一条违规问题）
              </span>
              <TextField
                multiline
                appearance="outlined"
                rows={3}
                value={editJudgeChecksRaw}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setEditJudgeChecksRaw(e.target.value)}
                placeholder={'回复是否使用客服套话或机械分点？\n回复是否过度说教、强行拔高情绪价值？'}
                className="w-full resize-y rounded-[var(--radius-control)] px-2.5 py-2 text-[12px] leading-5"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>禁止出现词（逗号分隔）</span>
                <TextField
                  appearance="outlined"
                  value={editMustNotContainRaw}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setEditMustNotContainRaw(e.target.value)}
                  placeholder="例：请问还有什么,1. ,2. "
                  className="h-8 w-full rounded-[var(--radius-control)] px-2.5 text-[12px]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>必须包含词（逗号分隔）</span>
                <TextField
                  appearance="outlined"
                  value={editMustContainRaw}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setEditMustContainRaw(e.target.value)}
                  placeholder="可选，如特定书名/关键词"
                  className="h-8 w-full rounded-[var(--radius-control)] px-2.5 text-[12px]"
                />
              </label>
            </div>

            {caseEditorError && (
              <InlineNotice tone="danger">
                {caseEditorError}
              </InlineNotice>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <ActionButton
              size="sm"
              variant="default"
              disabled={caseEditorSaving}
              onClick={() => setCaseEditorOpen(false)}
            >
              取消
            </ActionButton>
            <ActionButton
              size="sm"
              variant="solid"
              tone="accent"
              disabled={caseEditorSaving}
              onClick={() => void handleSaveCustomCase()}
            >
              {caseEditorSaving ? '保存中…' : '保存题目'}
            </ActionButton>
          </div>
        </div>
      </ModalShell>

      {/* 删除自定义验收题二次确认弹窗 */}
      <ConfirmDialog
        open={Boolean(pendingDeleteCase)}
        onClose={() => setPendingDeleteCase(null)}
        onConfirm={() => void handleConfirmDeleteCase()}
        title={pendingDeleteCase ? `确认删除 ${pendingDeleteCase.id}？` : '确认删除自定义题'}
        description={pendingDeleteCase ? `将永久删除自定义验收题「${pendingDeleteCase.description}」（evals/custom/ 中的 JSON 文件）。` : undefined}
        icon={<Trash2 size={15} />}
        tone="danger"
        confirmLabel="确认删除"
        closeOnBackdrop={false}
        testId="delete-custom-eval-case-modal"
      />
    </section>
  )
}
