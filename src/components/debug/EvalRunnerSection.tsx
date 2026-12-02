import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Play, Square, X } from 'lucide-react'
import type { DebugEvalRunPlan, DebugEvalRunStatus, DebugEvalSuite } from '../../shared/types'
import { ActionButton } from '../foundation/ActionButton'
import { SurfaceCard } from '../foundation/SurfaceCard'
import { EvalRunConfirmDialog, EvalRunnerCard } from './PersonaEvalControls'

const SUITE_LABELS: Record<DebugEvalSuite, string> = {
  skill: 'Skill 验收',
  mock: '模拟试跑',
  'persona-real': '真实验收',
}

const STATE_LABELS: Record<DebugEvalRunStatus['state'], string> = {
  idle: '空闲',
  running: '运行中',
  succeeded: '进程已结束',
  failed: '运行失败',
  cancelled: '已停止',
}

export interface EvalRunnerController {
  plans: DebugEvalRunPlan[]
  status: DebugEvalRunStatus
  statusKnown: boolean
  error: string
  busy: boolean
  confirmPlan: DebugEvalRunPlan | null
  drawerDismissed: boolean
  setDrawerDismissed: (dismissed: boolean) => void
  requestRun: (plan: DebugEvalRunPlan) => void
  confirmRun: () => void
  cancelConfirm: () => void
  cancelRun: () => void
}

/**
 * 质量验收受控运行状态 Hook。
 *
 * 背景：原先 Skill 与人格验收共用顶部一个展开大框，每次切 Tab 都混在一起且占满顶部空间。
 * 设计意图：按当前 Tab 过滤白名单套件，平时仅在顶栏右侧展示对应运行按钮，开跑或有输出/错误时再展开进度面板。
 * 关键约束：不自动触发模型运行；真实模型必须经由模态二次确认；未知状态或请求中不可重复启动。
 */
export function useEvalRunner({
  revision = 0,
  suites,
  onSuiteCompleted,
}: {
  revision?: number
  suites?: readonly DebugEvalSuite[]
  onSuiteCompleted?: (suite: DebugEvalSuite, latestReportFile?: string) => void
} = {}): EvalRunnerController {
  const [allPlans, setAllPlans] = useState<DebugEvalRunPlan[]>([])
  const [runStatus, setRunStatus] = useState<DebugEvalRunStatus>({ state: 'idle', output: '' })
  const [statusKnown, setStatusKnown] = useState(false)
  const [runError, setRunError] = useState('')
  const [confirmPlan, setConfirmPlan] = useState<DebugEvalRunPlan | null>(null)
  const [runBusy, setRunBusy] = useState(false)
  const [drawerDismissed, setDrawerDismissed] = useState(false)
  const [, setClockTick] = useState(0)

  const statusRequest = useRef(0)
  const planRequest = useRef(0)
  const live = useRef(true)
  const runningAction = useRef(false)
  const onSuiteCompletedRef = useRef(onSuiteCompleted)
  onSuiteCompletedRef.current = onSuiteCompleted

  useEffect(() => {
    live.current = true
    const debug = window.electronAPI?.debug
    const own = ++statusRequest.current
    const planOwn = ++planRequest.current
    if (debug?.evalRunPlans) {
      void debug.evalRunPlans()
        .then((next) => { if (live.current && planOwn === planRequest.current) setAllPlans(next) })
        .catch(() => {
          if (live.current && planOwn === planRequest.current) {
            setAllPlans([])
            setRunError('运行计划读取失败，未提供可执行套件。')
          }
        })
    }
    if (debug?.evalRunStatus) {
      void debug.evalRunStatus()
        .then((next) => {
          if (own === statusRequest.current && live.current) {
            setRunStatus(next)
            setStatusKnown(true)
          }
        })
        .catch(() => { if (own === statusRequest.current && live.current) setStatusKnown(false) })
    }
    const unsubscribe = debug?.onEvalRunEvent?.((event) => {
      statusRequest.current++
      setRunStatus(event.status)
      setStatusKnown(true)
      if (event.status.state === 'running') setDrawerDismissed(false)
      if (event.status.state !== 'running' && event.status.suite) {
        onSuiteCompletedRef.current?.(event.status.suite, event.status.latestReportFile)
      }
    })
    return () => {
      live.current = false
      statusRequest.current++
      planRequest.current++
      unsubscribe?.()
    }
  }, [revision])

  useEffect(() => {
    if (runStatus.state !== 'running') return
    const timer = window.setInterval(() => setClockTick((v) => v + 1), 1000)
    return () => window.clearInterval(timer)
  }, [runStatus.state])

  const startRun = async (suite: DebugEvalSuite) => {
    if (runningAction.current || runStatus.state === 'running' || !statusKnown) return
    const start = window.electronAPI?.debug?.evalRunStart
    if (!start) { setRunError('运行接口不可用。'); return }
    runningAction.current = true
    setRunBusy(true)
    setConfirmPlan(null)
    setRunError('')
    setDrawerDismissed(false)
    const own = ++statusRequest.current
    try {
      const result = await start(suite)
      if (!live.current) return
      if (!result.ok) setRunError('启动验收失败，请检查运行环境后重试。')
      else if (own === statusRequest.current) {
        setRunStatus(result.status)
        setStatusKnown(true)
      }
    } catch {
      if (live.current) setRunError('启动验收失败，请检查运行环境后重试。')
    } finally {
      runningAction.current = false
      if (live.current) setRunBusy(false)
    }
  }

  const cancelRun = async () => {
    if (runningAction.current || !runStatus.runId) return
    const cancel = window.electronAPI?.debug?.evalRunCancel
    if (!cancel) { setRunError('停止接口不可用。'); return }
    runningAction.current = true
    setRunBusy(true)
    setRunError('')
    try {
      const result = await cancel(runStatus.runId)
      if (live.current && !result.ok) setRunError('停止验收失败，请重试。')
    } catch {
      if (live.current) setRunError('停止验收失败，请重试。')
    } finally {
      runningAction.current = false
      if (live.current) setRunBusy(false)
    }
  }

  const plans = suites ? allPlans.filter((plan) => suites.includes(plan.suite)) : allPlans

  return {
    plans,
    status: runStatus,
    statusKnown,
    error: runError,
    busy: runBusy || !statusKnown,
    confirmPlan,
    drawerDismissed,
    setDrawerDismissed,
    requestRun: (plan) => {
      if (!plan.available || runBusy || !statusKnown || runStatus.state === 'running') return
      if (plan.requiresConfirmation) setConfirmPlan(plan)
      else void startRun(plan.suite)
    },
    confirmRun: () => {
      if (confirmPlan) void startRun(confirmPlan.suite)
    },
    cancelConfirm: () => setConfirmPlan(null),
    cancelRun: () => void cancelRun(),
  }
}

/** 顶栏右侧的紧致运行按钮组（仅渲染当前 Tab 对应的套件，Mock 降级为次级轻量按钮）。 */
export function EvalRunActionButtons({ runner }: { runner: EvalRunnerController }) {
  const running = runner.status.state === 'running'
  // 排序：真实验收 / Skill 验收主按钮在右，模拟试跑次级按钮在左
  const orderedPlans = [...runner.plans].sort((a, b) => (a.suite === 'mock' ? -1 : b.suite === 'mock' ? 1 : 0))
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {orderedPlans.map((plan) => {
        const isMock = plan.suite === 'mock'
        const displayLabel = plan.suite === 'mock'
          ? '模拟试跑'
          : plan.suite === 'persona-real'
            ? '真实验收'
            : '运行验收'
        return (
          <ActionButton
            key={plan.suite}
            size="sm"
            variant={isMock ? 'plain' : undefined}
            tone={isMock ? undefined : 'accent'}
            onClick={() => runner.requestRun(plan)}
            disabled={runner.busy || running || !plan.available}
            title={plan.unavailableReason || plan.label}
            className={isMock ? 'text-[12px]' : undefined}
          >
            {!isMock && <Play size={12} />}
            <span>{displayLabel}</span>
          </ActionButton>
        )
      })}
      {running && (
        <ActionButton
          size="sm"
          tone="danger"
          onClick={runner.cancelRun}
          disabled={runner.busy || runner.status.cancelRequested}
        >
          <Square size={11} />
          <span>停止</span>
        </ActionButton>
      )}
      {runner.confirmPlan && (
        <EvalRunConfirmDialog
          plan={runner.confirmPlan}
          onCancel={runner.cancelConfirm}
          onConfirm={runner.confirmRun}
        />
      )}
    </div>
  )
}

/** 运行中或存在输出/报错时展开的紧致状态与输出面板。 */
export function EvalRunOutputDrawer({
  runner,
  suites,
}: {
  runner: EvalRunnerController
  suites?: readonly DebugEvalSuite[]
}) {
  const { status, error, drawerDismissed, setDrawerDismissed } = runner
  const relevantSuite = !suites || !status.suite || suites.includes(status.suite)
  const running = status.state === 'running' && relevantSuite
  const hasMessage = Boolean(error || (relevantSuite && (status.error || status.output || status.scenarios?.length)))
  if (!running && (!hasMessage || drawerDismissed)) return null

  const elapsed = status.startedAt
    ? Math.max(0, Math.round(((status.endedAt ?? Date.now()) - status.startedAt) / 1000))
    : undefined

  return (
    <SurfaceCard padding="none" className="shrink-0 px-3.5 py-2.5 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2" style={{ color: running ? 'var(--accent-fg)' : 'var(--text-secondary)' }}>
          <span className="font-medium">
            {status.suite ? SUITE_LABELS[status.suite] : '验收套件'} · {STATE_LABELS[status.state]}
          </span>
          {elapsed !== undefined && <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{elapsed}s</span>}
          {typeof status.completedTrials === 'number' && typeof status.totalTrials === 'number' && (
            <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              {status.completedTrials}/{status.totalTrials}
            </span>
          )}
          {status.cancelRequested && <span style={{ color: 'var(--text-muted)' }}>正在停止进程树…</span>}
        </div>
        {!running && (
          <ActionButton
            size="sm"
            variant="plain"
            className="!min-h-0 px-1 py-0.5 text-[11px]"
            onClick={() => setDrawerDismissed(true)}
            title="收起本次运行输出"
          >
            <X size={13} />
          </ActionButton>
        )}
      </div>

      {(error || status.error) && (
        <p className="mt-1.5 mb-0 text-[12px]" style={{ color: 'var(--danger)' }} role="alert">
          {error || status.error}
        </p>
      )}

      {status.scenarios?.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {status.scenarios.map((scenario, i) => (
            <span
              key={i}
              className="rounded-[var(--radius-sm)] border px-2 py-0.5 tabular-nums text-[11px]"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              {scenario.id} · {scenario.completedTrials}/{scenario.totalTrials} · 通过 {scenario.passedTrials} · {scenario.state}
            </span>
          ))}
        </div>
      ) : null}

      {status.output && (
        <details className="debug-custom-chevron group mt-2" open={running}>
          <summary className="flex cursor-pointer items-center gap-1 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            <ChevronRight size={12} className="shrink-0 transition-transform group-open:rotate-90" />
            <span>运行输出</span>
          </summary>
          <pre
            className="mt-1.5 mb-0 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] p-2.5 font-mono text-[11px] leading-relaxed"
            style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
          >
            {status.output}
          </pre>
        </details>
      )}
    </SurfaceCard>
  )
}

/** 兼容保留的折叠式运行卡片（供独立场景或测试使用）。 */
export function EvalRunnerSection({
  revision = 0,
  onSuiteCompleted,
  defaultOpen = false,
}: {
  revision?: number
  onSuiteCompleted?: (suite: DebugEvalSuite, latestReportFile?: string) => void
  defaultOpen?: boolean
}) {
  const runner = useEvalRunner({ revision, onSuiteCompleted })
  return (
    <details
      className="debug-custom-chevron group mb-3 shrink-0 rounded-[var(--radius-lg)] border px-3.5 py-2 text-[12.5px]"
      style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}
      open={defaultOpen || runner.status.state === 'running'}
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium" style={{ color: 'var(--text-primary)' }}>
        <span className="flex items-center gap-2">
          <ChevronRight size={14} className="shrink-0 transition-transform group-open:rotate-90" style={{ color: 'var(--text-muted)' }} />
          <span>启动验收套件</span>
        </span>
        <span className="text-[12px] font-normal" style={{ color: runner.status.state === 'running' ? 'var(--accent-fg)' : 'var(--text-muted)' }}>
          {runner.statusKnown ? STATE_LABELS[runner.status.state] : '状态未读取'}
        </span>
      </summary>
      <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <EvalRunnerCard
          plans={runner.plans}
          known={runner.statusKnown}
          status={runner.status}
          error={runner.error}
          busy={runner.busy}
          onRun={runner.requestRun}
          onCancel={runner.cancelRun}
        />
        {!runner.statusKnown && <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>运行状态未读取，暂不提供启动操作。</p>}
      </div>
      {runner.confirmPlan && (
        <EvalRunConfirmDialog
          plan={runner.confirmPlan}
          onCancel={runner.cancelConfirm}
          onConfirm={runner.confirmRun}
        />
      )}
    </details>
  )
}
