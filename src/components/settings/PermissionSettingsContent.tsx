import { useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { APPROVAL_MODE_OPTIONS } from '../chat/ChatApprovalControl'
import { PermissionRulesEditor } from '../PermissionRulesEditor'
import { SettingCard } from './SettingsFields'

export function PermissionSettingsContent({ mode, onModeChange, rules, onRulesChange, prefix = 'settings' }: {
  mode: string
  onModeChange: (value: string) => Promise<void> | void
  rules: string
  onRulesChange: (value: string) => Promise<void> | void
  prefix?: string
}) {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changeMode = async (value: string) => {
    if (pending.current || value === mode) return
    pending.current = true
    setBusy(true)
    setError('')
    try { await onModeChange(value) }
    catch { setError('默认审批方式未更改，请重试。') }
    finally { pending.current = false; setBusy(false) }
  }
  return <>
    <SettingCard>
      <div className="mb-3">
        <h3 className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>默认审批方式</h3>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="默认审批方式">
        {APPROVAL_MODE_OPTIONS.map(({ mode: value, Icon, label, description, danger }) => {
          const selected = mode === value
          return <ActionButton key={value}
            aria-pressed={selected} disabled={busy} onClick={() => { void changeMode(value) }}
            className="flex-col items-stretch p-3 text-left"
            style={{
              borderColor: selected ? (danger ? 'var(--danger)' : 'var(--accent)') : 'var(--border-subtle)',
              background: selected ? (danger ? 'color-mix(in srgb, var(--danger) 10%, transparent)' : 'var(--accent-subtle)') : 'transparent',
            }}>
            <span className="flex items-center justify-between gap-2 text-[13px] font-medium" style={{ color: selected && danger ? 'var(--danger)' : 'var(--text-primary)' }}>
              <span className="flex items-center gap-2"><Icon size={14} style={danger ? { color: 'var(--danger)' } : undefined} aria-hidden="true" />{label}</span>
              <Check size={14} style={{ opacity: selected ? 1 : 0, color: danger ? 'var(--danger)' : 'var(--accent-fg)' }} />
            </span>
            <span className="mt-1 text-[11.5px] leading-4" style={{ color: 'var(--text-muted)' }}>{description}</span>
          </ActionButton>
        })}
      </div>
      {mode === 'full-access' && <p className="mt-3 rounded-[var(--radius-md)] px-3 py-2 text-[12px] leading-relaxed" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)', color: 'var(--danger)' }}>已启用完全访问：将跳过操作确认并放开工作区文件沙箱，请谨慎使用。</p>}
      {error && <p role="alert" className="mt-2.5 text-[12px]" style={{ color: 'var(--danger)' }}>{error}</p>}
    </SettingCard>
    <PermissionRulesEditor value={rules} onChange={onRulesChange} prefix={prefix} />
  </>
}
