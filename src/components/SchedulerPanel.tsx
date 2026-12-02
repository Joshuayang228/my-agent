import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { Clock, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { ActionButton } from './foundation/ActionButton'
import { ConfirmPanel } from './foundation/ConfirmPanel'
import { EmptyState } from './foundation/EmptyState'
import { IconButton } from './foundation/IconButton'
import { SelectField } from './foundation/SelectField'
import { TextField } from './foundation/TextField'
import { SettingCard, SettingsPageHeader, SettingSwitch } from './settings/SettingsFields'
import { LAYOUT_CLASSES } from '../shared/content-layout'

interface ScheduledTaskItem {
  id: string
  name: string
  prompt: string
  cron?: string
  intervalMs?: number
  enabled: boolean
  lastRunAt?: number
  nextRunAt?: number
  createdAt?: number
}

type SchedulePreset = 'daily-9' | 'daily-21' | 'weekly-mon-9' | 'hourly' | 'custom-cron' | 'custom-interval'

const PRESET_OPTIONS: ReadonlyArray<{ id: SchedulePreset; label: string; cron?: string; intervalMs?: number }> = [
  { id: 'daily-9', label: '每天 09:00', cron: '0 9 * * *' },
  { id: 'daily-21', label: '每天 21:00', cron: '0 21 * * *' },
  { id: 'weekly-mon-9', label: '每周一 09:00', cron: '0 9 * * 1' },
  { id: 'hourly', label: '每小时一次', intervalMs: 60 * 60 * 1000 },
  { id: 'custom-cron', label: '自定义 Cron 表达式' },
  { id: 'custom-interval', label: '自定义间隔（分钟）' },
]

function formatScheduleLabel(task: ScheduledTaskItem): string {
  if (task.cron) {
    if (task.cron === '0 9 * * *') return '每天 09:00'
    if (task.cron === '0 21 * * *') return '每天 21:00'
    if (task.cron === '0 9 * * 1') return '每周一 09:00'
    return `Cron · ${task.cron}`
  }
  if (task.intervalMs && task.intervalMs > 0) {
    const minutes = Math.round(task.intervalMs / 60_000)
    if (minutes >= 60 && minutes % 60 === 0) return `每 ${minutes / 60} 小时`
    return `每 ${minutes} 分钟`
  }
  return '自定义计划'
}

function formatTimestamp(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '—'
  try {
    return new Date(ms).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return '—'
  }
}

/**
 * 定时任务独立管理页（由最左侧导轨「定时任务」入口进入）。
 *
 * 背景：定时任务属于活的日常事务面板而非静态偏好，收在设置二级页里过深；后端 scheduler IPC 已就绪。
 * 设计意图：复用设置页 Foundation 控件，提供新建、启停、删除与下次执行时间查看，不编造假运行状态。
 * 关键约束：仅通过 window.electronAPI.scheduler 读写；创建与删除带明确错误提示和二次确认。
 */
export function SchedulerPanel() {
  const [tasks, setTasks] = useState<ScheduledTaskItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [prompt, setPrompt] = useState('')
  const [preset, setPreset] = useState<SchedulePreset>('daily-9')
  const [customCron, setCustomCron] = useState('0 9 * * *')
  const [customMinutes, setCustomMinutes] = useState('60')

  const loadTasks = useCallback(async () => {
    if (!window.electronAPI?.scheduler?.list) {
      setLoading(false)
      return
    }
    setBusy(true)
    setError('')
    try {
      const list = await window.electronAPI.scheduler.list()
      setTasks(Array.isArray(list) ? (list as ScheduledTaskItem[]) : [])
    } catch {
      setError('未能读取定时任务列表，请稍后重试。')
    } finally {
      setBusy(false)
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTasks()
    const off = window.electronAPI?.scheduler?.onTriggered?.(() => {
      void loadTasks()
    })
    return () => { off?.() }
  }, [loadTasks])

  const resetForm = () => {
    setName('')
    setPrompt('')
    setPreset('daily-9')
    setCustomCron('0 9 * * *')
    setCustomMinutes('60')
    setError('')
  }

  const handleCreate = async () => {
    if (busy || !window.electronAPI?.scheduler?.create) return
    const trimmedName = name.trim()
    const trimmedPrompt = prompt.trim()
    if (!trimmedName) {
      setError('请填写任务名称。')
      return
    }
    if (!trimmedPrompt) {
      setError('请填写要让伙伴执行的任务内容。')
      return
    }

    const payload: { name: string; prompt: string; cron?: string; intervalMs?: number } = {
      name: trimmedName,
      prompt: trimmedPrompt,
    }
    if (preset === 'custom-cron') {
      if (!customCron.trim()) {
        setError('请填写有效的 5 段 Cron 表达式（例如 0 9 * * *）。')
        return
      }
      payload.cron = customCron.trim()
    } else if (preset === 'custom-interval') {
      const mins = Number.parseInt(customMinutes, 10)
      if (!Number.isFinite(mins) || mins < 1) {
        setError('间隔分钟数请输入大于等于 1 的整数。')
        return
      }
      payload.intervalMs = mins * 60_000
    } else {
      const matched = PRESET_OPTIONS.find((item) => item.id === preset)
      if (matched?.cron) payload.cron = matched.cron
      if (matched?.intervalMs) payload.intervalMs = matched.intervalMs
    }

    setBusy(true)
    setError('')
    try {
      const res = await window.electronAPI.scheduler.create(payload) as { ok?: boolean; error?: string } | ScheduledTaskItem
      if (res && typeof res === 'object' && 'ok' in res && res.ok === false) {
        setError(res.error || '创建定时任务失败，请检查表达式格式。')
        return
      }
      resetForm()
      setCreating(false)
      await loadTasks()
    } catch {
      setError('创建定时任务失败，请稍后重试。')
    } finally {
      setBusy(false)
    }
  }

  const handleToggle = async (task: ScheduledTaskItem, enabled: boolean) => {
    if (busy || !window.electronAPI?.scheduler?.update) return
    setBusy(true)
    setError('')
    try {
      const res = await window.electronAPI.scheduler.update(task.id, { enabled }) as { ok?: boolean; error?: string } | undefined
      if (res && typeof res === 'object' && res.ok === false) {
        setError(res.error || '更新任务状态失败。')
        return
      }
      setTasks((prev) => prev.map((item) => item.id === task.id ? { ...item, enabled } : item))
      await loadTasks()
    } catch {
      setError('更新任务状态失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (busy || !window.electronAPI?.scheduler?.delete) return
    setBusy(true)
    setError('')
    try {
      const res = await window.electronAPI.scheduler.delete(id) as { ok?: boolean; error?: string } | undefined
      if (res && typeof res === 'object' && res.ok === false) {
        setError(res.error || '删除任务失败。')
        return
      }
      setDeletingId(null)
      setTasks((prev) => prev.filter((item) => item.id !== id))
    } catch {
      setError('删除任务失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  const deletingTask = deletingId ? tasks.find((item) => item.id === deletingId) : null

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto" data-testid="scheduler-panel">
      <div className="mx-auto w-full max-w-3xl px-6 py-7">
        <SettingsPageHeader
          title="定时任务"
          description="按固定时间或间隔自动让伙伴执行任务。"
          spacing="layout"
          action={
            <div className="flex items-center gap-2">
              <IconButton
                label="刷新定时任务"
                disabled={busy}
                onClick={() => { void loadTasks() }}
                className="border"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <RefreshCw size={14} className={busy ? 'animate-spin' : ''} />
              </IconButton>
              <ActionButton
                onClick={() => { setCreating((open) => !open); setError('') }}
                disabled={busy}
                size="md"
                className="h-8 gap-1 text-[12px]"
                style={{ borderColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                data-testid="scheduler-create-toggle"
              >
                <Plus size={14} aria-hidden="true" />
                新建任务
              </ActionButton>
            </div>
          }
        />

        <div className={LAYOUT_CLASSES.section}>
          {error && (
            <div role="alert" className="rounded-[var(--radius-md)] px-3.5 py-2.5 text-[12px]" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)', color: 'var(--danger)' }}>
              {error}
            </div>
          )}

          {creating && (
            <SettingCard testId="scheduler-create-form">
              <div className="space-y-3.5">
                <div className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>新建定时任务</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    任务名称
                    <TextField
                      aria-label="任务名称"
                      placeholder="例如：每日晨间简报"
                      value={name}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
                      className="theme-input mt-1.5 w-full rounded-[var(--radius-sm)] border px-2.5 py-2 text-[12.5px]"
                    />
                  </label>
                  <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    执行频率
                    <SelectField
                      aria-label="执行频率"
                      value={preset}
                      onChange={(e: ChangeEvent<HTMLSelectElement>) => setPreset(e.target.value as SchedulePreset)}
                      className="mt-1.5 text-[12.5px]"
                    >
                      {PRESET_OPTIONS.map((item) => (
                        <option key={item.id} value={item.id}>{item.label}</option>
                      ))}
                    </SelectField>
                  </label>
                </div>

                {preset === 'custom-cron' && (
                  <label className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    Cron 表达式（分 时 日 月 周）
                    <TextField
                      aria-label="Cron 表达式"
                      placeholder="0 9 * * *"
                      value={customCron}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setCustomCron(e.target.value)}
                      className="theme-input mt-1.5 w-full rounded-[var(--radius-sm)] border px-2.5 py-2 font-mono text-[12.5px]"
                    />
                  </label>
                )}

                {preset === 'custom-interval' && (
                  <label className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    间隔分钟数
                    <TextField
                      type="number"
                      min="1"
                      aria-label="间隔分钟数"
                      value={customMinutes}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setCustomMinutes(e.target.value)}
                      className="theme-input mt-1.5 w-40 rounded-[var(--radius-sm)] border px-2.5 py-2 text-[12.5px]"
                    />
                  </label>
                )}

                <label className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  任务内容（触发时让伙伴执行什么）
                  <TextField
                    multiline
                    rows={3}
                    aria-label="任务内容"
                    placeholder="例如：帮我整理今天待办事项，并提醒重点会议。"
                    value={prompt}
                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setPrompt(e.target.value)}
                    className="theme-input mt-1.5 w-full resize-none rounded-[var(--radius-sm)] border px-2.5 py-2 text-[12.5px] leading-relaxed"
                  />
                </label>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <ActionButton disabled={busy} onClick={() => { resetForm(); setCreating(false) }}>取消</ActionButton>
                  <ActionButton tone="accent" disabled={busy} onClick={() => { void handleCreate() }} data-testid="scheduler-create-submit">
                    保存任务
                  </ActionButton>
                </div>
              </div>
            </SettingCard>
          )}

          {deletingTask && (
            <ConfirmPanel
              title={`删除定时任务「${deletingTask.name}」？`}
              description="删除后该任务将不再按计划自动执行，已产生的历史对话不受影响。"
              confirmLabel="删除任务"
              busy={busy}
              onConfirm={() => { void handleDelete(deletingTask.id) }}
              onCancel={() => setDeletingId(null)}
            />
          )}

          {!loading && tasks.length === 0 && !creating && (
            <EmptyState
              as="div"
              variant="card"
              icon={<Clock size={18} />}
              title="还没有定时任务"
              description="点击右上角「新建任务」，或在对话里直接告诉伙伴“每天早上 9 点提醒我…”。"
            />
          )}

          {tasks.length > 0 && (
            <div className="space-y-3">
              {tasks.map((task) => (
                <SettingCard key={task.id} testId={`scheduler-task-${task.id}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{task.name}</span>
                        <span className="rounded-full border px-2 py-0.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                          {formatScheduleLabel(task)}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {task.prompt}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        <span>下次执行：{task.enabled ? formatTimestamp(task.nextRunAt) : '已暂停'}</span>
                        <span>上次执行：{formatTimestamp(task.lastRunAt)}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <SettingSwitch
                        compact
                        checked={task.enabled}
                        label={`启用定时任务 ${task.name}`}
                        description=""
                        disabled={busy}
                        onChange={(checked) => { void handleToggle(task, checked) }}
                        testId={`scheduler-toggle-${task.id}`}
                      />
                      <IconButton
                        label={`删除定时任务 ${task.name}`}
                        disabled={busy}
                        onClick={() => setDeletingId(task.id)}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                </SettingCard>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
