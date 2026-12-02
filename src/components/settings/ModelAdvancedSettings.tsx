import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { ChevronRight, LoaderCircle } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { InlineNotice } from '../foundation/InlineNotice'
import { TextField } from '../foundation/TextField'
import { SettingCard } from './SettingsFields'
import { MODEL_PARAMETER_LIMITS, modelParameterError, type ModelParameterKey } from '../../shared/model-parameters'
import type { LLMConnectionTestResult } from '../../shared/types'

interface Props {
  values: Partial<Record<ModelParameterKey, string>>
  onChange: (key: ModelParameterKey, value: string) => void
  dailyTokenUsed?: number
  testIdentity: string
  testTarget?: string
  onTest: () => Promise<LLMConnectionTestResult>
  saveFailed?: boolean
  onRetrySave?: () => void
  testIdPrefix?: string
}

/**
 * 候选与正式高级区共用控件和请求状态，但数据保存与测试实现由调用方注入。
 * 用配置身份及请求代际丢弃迟到结果，不把旧连接测试成功显示到新连接；卸载同样失效。
 * 按钮始终保留同一操作槽，候选回调不得触达真实配置或网络。
 */
export function ModelAdvancedSettings({ values, onChange, dailyTokenUsed, testIdentity, testTarget, onTest, saveFailed, onRetrySave, testIdPrefix = 'settings-' }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [state, setState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const request = useRef(0)
  const pending = useRef(false)
  const panelId = useId()
  useEffect(() => { if (saveFailed) setExpanded(true) }, [saveFailed])
  useEffect(() => {
    request.current++
    pending.current = false
    setState('idle')
    setMessage('')
    return () => { request.current++; pending.current = false }
  }, [testIdentity])
  const test = async () => {
    if (pending.current || !testTarget) return
    pending.current = true
    const token = ++request.current
    setState('loading')
    setMessage('')
    try {
      const result = await onTest()
      if (token !== request.current) return
      setState(result.ok ? 'success' : 'error')
      setMessage(result.ok ? `连接测试通过：${result.model}` : result.error)
    } catch {
      if (token !== request.current) return
      setState('error')
      setMessage('连接测试未完成，请重试。')
    } finally {
      if (token === request.current) pending.current = false
    }
  }
  const field = (key: ModelParameterKey, placeholder?: string) => {
    const limits = MODEL_PARAMETER_LIMITS[key]
    const rawValue = values[key] ?? ''
    const error = modelParameterError(key, rawValue)
    const errorId = `${panelId}-${key}-error`
    return <label className="block min-w-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
      {limits.label}
      <TextField type="number" min={limits.min} max={limits.max} step={limits.step} placeholder={placeholder} aria-label={limits.label}
        value={rawValue} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(key, event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
        className="theme-input mt-1.5 w-full rounded-[var(--radius-md)] border px-2.5 py-2 text-[12.5px]" />
      {error && <span id={errorId} className="mt-1 block text-[11.5px]" style={{ color: 'var(--danger)' }}>{error}</span>}
    </label>
  }
  return <SettingCard testId={`${testIdPrefix}model-advanced`}>
    <ActionButton onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls={panelId}
      className="w-full gap-3 border-0 p-0 text-left" style={{ justifyContent: 'space-between' }} data-testid={`${testIdPrefix}model-advanced-toggle`}>
      <span className="min-w-0"><span className="block text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>高级设置</span>
        <span className="mt-1 block text-[12px]" style={{ color: 'var(--text-muted)' }}>运行预算、生成参数与连通性测试</span></span>
      <ChevronRight size={14} className={`shrink-0 transition ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
    </ActionButton>
    {expanded && <div id={panelId} className="mt-4 space-y-4 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
      {typeof dailyTokenUsed === 'number' && (() => {
        const budget = Number.parseInt(values.dailyTokenBudget || '0', 10) || 0
        const ratio = budget > 0 ? Math.min(100, Math.round((dailyTokenUsed / budget) * 100)) : 0
        return (
          <div className="rounded-[var(--radius-md)] border px-3.5 py-2.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }} data-testid={`${testIdPrefix}daily-token-usage`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span style={{ color: 'var(--text-secondary)' }}>今日已用 Token</span>
              <span className="font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {dailyTokenUsed.toLocaleString()}
                {budget > 0 ? ` / ${budget.toLocaleString()} (${ratio}%)` : '（不限额）'}
              </span>
            </div>
            {budget > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--border-subtle)' }}>
                <div className="h-full rounded-full transition-all" style={{ width: `${ratio}%`, background: ratio >= 90 ? 'var(--danger)' : 'var(--accent)' }} />
              </div>
            )}
          </div>
        )
      })()}
      <div className="space-y-3" data-testid={`${testIdPrefix}model-budget`}>
        <div className="grid gap-3 sm:grid-cols-3">
          {field('sessionTokenBudget')}
          {field('dailyTokenBudget')}
          {field('llmMaxTokens', '留空沿用模型默认')}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('llmTemperature')}
          {field('llmTopP')}
        </div>
        <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>预算填 0 表示不限制；最大输出留空或填 0 沿用模型默认；Temperature 建议 0–2，Top-P 建议 0–1。</p>
      </div>
      {saveFailed && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-[12px]" style={{ color: 'var(--danger)' }}>设置未保存，修改仍保留。<ActionButton onClick={onRetrySave}>重试保存</ActionButton></div>}
      <div className="flex min-w-0 flex-wrap items-center gap-3 border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <ActionButton onClick={() => { void test() }} disabled={!testTarget || state === 'loading'} aria-busy={state === 'loading'}
          className="h-8 gap-1.5 px-3 text-[12px]" data-testid={`${testIdPrefix}model-test`}>
          {state === 'loading' && <LoaderCircle size={12} className="animate-spin" aria-hidden="true" />}
          测试连接
        </ActionButton>
        <span className="min-w-0 break-all text-[12px]" style={{ color: 'var(--text-muted)' }}>{testTarget ? `主对话 · ${testTarget}` : '请先为主对话安排模型。'}</span>
      </div>
      {message && (
        <InlineNotice
          tone={state === 'success' ? 'success' : 'danger'}
          role="status"
          testId={`${testIdPrefix}model-status`}
        >
          {message}
        </InlineNotice>
      )}
    </div>}
  </SettingCard>
}
