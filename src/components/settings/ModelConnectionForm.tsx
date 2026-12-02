import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { allowsKeylessConnection } from '../../shared/llm-connection-test'
import { ActionButton } from '../foundation/ActionButton'
import { TextField } from '../foundation/TextField'
import { SelectField } from '../foundation/SelectField'
import { CONNECTION_ADAPTERS, CONNECTION_PRESETS, CONNECTION_SOURCE_OPTIONS, connectionDraftForSource, providerSource, validConnectionDraft, type ModelConnectionDraft } from '../../shared/model-connection-form'

/**
 * 背景：候选与正式连接表单曾分别维护，已验收的分类和布局未进入产品；原位编辑时整卡替换且未接管焦点，会导致焦点掉回页面顶部，且 5 类入口 Tab 在编辑态下喧宾夺主。
 * 设计意图：共享纯受控业务表单，挂载时以 preventScroll 接管焦点；编辑态收起重复大标题并默认折叠入口类型切换，仅在新建或用户主动点「更换类型」时展开。
 * 关键约束：不访问 IPC / 存储；切换来源、预设或协议清除临时 Key，忙碌状态下所有操作锁定；焦点接管必须使用 preventScroll 防止滚屏跳动。
 */
export function ModelConnectionForm({ value, onChange, onSave, onCancel, editing = false, busy = false, hasApiKey = false, preview = false }: {
  value: ModelConnectionDraft
  onChange: (next: ModelConnectionDraft) => void
  onSave: () => void
  onCancel: () => void
  editing?: boolean
  busy?: boolean
  hasApiKey?: boolean
  preview?: boolean
}) {
  const [sourceExpanded, setSourceExpanded] = useState(!editing)
  const nameInputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null)
  useEffect(() => {
    nameInputRef.current?.focus({ preventScroll: true })
  }, [])

  const presetLabel = value.source === 'coding' ? '编程套餐' : value.source === 'relay' ? '聚合 / 中转服务' : value.source === 'local' ? '本地服务' : '官方服务商'
  const currentSourceLabel = CONNECTION_SOURCE_OPTIONS.find((item) => item.id === value.source)?.label ?? '官方服务商'
  const fieldClass = 'theme-input mt-1.5 h-9 w-full min-w-0 rounded-[var(--radius-md)] border px-3 text-[12.5px] outline-none'
  return <fieldset disabled={busy} aria-busy={busy} className="min-w-0 space-y-3.5 border-0 p-0" data-testid="model-connection-form">
    {!editing && (
      <div>
        <h3 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>添加连接</h3>
      </div>
    )}
    {editing && !sourceExpanded ? (
      <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2 text-[12px]" style={{ background: 'color-mix(in srgb, var(--bg-secondary) 70%, transparent)' }}>
        <div className="flex min-w-0 items-center gap-2">
          <span style={{ color: 'var(--text-muted)' }}>入口类型</span>
          <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>{currentSourceLabel}</span>
        </div>
        <ActionButton
          size="sm"
          variant="plain"
          onClick={() => setSourceExpanded(true)}
          className="!min-h-6 border-0 !px-2 text-[11.5px] hover:bg-[var(--hover-overlay)]"
          style={{ color: 'var(--accent-fg)' }}
        >
          更换类型
        </ActionButton>
      </div>
    ) : (
      <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-[var(--radius-md)] border p-0.5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-secondary)' }} role="radiogroup" aria-label="连接入口类型">
        {CONNECTION_SOURCE_OPTIONS.map((item) => {
          const selected = value.source === item.id
          return <ActionButton key={item.id} size="sm" variant="plain" role="radio" aria-checked={selected}
            onClick={() => onChange(connectionDraftForSource(item.id))}
            className="min-h-7 rounded-[var(--radius-sm)] border-0 px-3 text-[12px]"
            style={selected ? { background: 'var(--card-bg)', color: 'var(--text-primary)', fontWeight: 500, boxShadow: '0 1px 2px color-mix(in srgb, var(--text-primary) 6%, transparent)' } : { color: 'var(--text-secondary)' }}>
            {item.label}
          </ActionButton>
        })}
      </div>
    )}
    <div className="grid gap-3.5 sm:grid-cols-2">
      <label className="min-w-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>连接名称
        <TextField ref={nameInputRef} aria-label="连接名称" placeholder="连接名称" value={value.name} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange({ ...value, name: event.target.value })} className={fieldClass} />
      </label>
      {value.source === 'custom' ? <label className="min-w-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>适配器
        <SelectField aria-label="连接适配器" value={CONNECTION_ADAPTERS.find((item) => item.provider === value.provider)?.id ?? ''}
          onChange={(event) => { const adapter = CONNECTION_ADAPTERS.find((item) => item.id === event.target.value); if (adapter) onChange({ ...value, provider: adapter.provider, apiKey: '' }) }} className={fieldClass}>
          {value.provider === 'auto' && <option value="" disabled>请选择适配器</option>}
          {CONNECTION_ADAPTERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </SelectField>
      </label> : <label className="min-w-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>{presetLabel}
        <SelectField aria-label={presetLabel} value={value.presetId} onChange={(event) => onChange(connectionDraftForSource(value.source, event.target.value))} className={fieldClass}>
          {CONNECTION_PRESETS.filter((item) => providerSource(item) === value.source).map((item) => <option key={item.providerId} value={item.providerId}>{item.label}</option>)}
        </SelectField>
      </label>}
      <label className="min-w-0 text-[12px] sm:col-span-2" style={{ color: 'var(--text-muted)' }}>Base URL
        <TextField aria-label="Base URL" placeholder="Base URL" value={value.baseUrl} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange({ ...value, baseUrl: event.target.value, apiKey: '' })} className={fieldClass} />
      </label>
      <label className="min-w-0 text-[12px] sm:col-span-2" style={{ color: 'var(--text-muted)' }}>{preview ? 'API Key（仅样张状态）' : 'API Key'}
        <TextField aria-label="API Key" type="password" autoComplete="off" placeholder={preview ? '不会写入真实设置' : hasApiKey ? '留空则保留原密钥' : allowsKeylessConnection(value) ? '本地服务未启用认证时可留空' : '输入 API Key'}
          value={value.apiKey} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange({ ...value, apiKey: event.target.value })} className={fieldClass} />
      </label>
    </div>
    <div className="flex justify-end gap-2 pt-1">
      <ActionButton size="md" className="text-[12.5px]" onClick={onCancel}>取消</ActionButton>
      <ActionButton size="md" className="text-[12.5px] font-medium" tone="accent" onClick={onSave} disabled={!validConnectionDraft(value)}>保存连接</ActionButton>
    </div>
  </fieldset>
}
