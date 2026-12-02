import type { ReactNode } from 'react'
import { ActionButton } from '../foundation/ActionButton'
import { SwitchTrack } from '../foundation/Switch'
import { LAYOUT_CLASSES } from '../../shared/content-layout'

export function SettingCard({ children, testId, noPadding = false }: { children: ReactNode; testId?: string; noPadding?: boolean }) {
  return <section className={`rounded-[var(--radius-lg)] border ${noPadding ? '' : LAYOUT_CLASSES.card}`} data-layout-card="settings" data-testid={testId}
    style={{ borderColor: 'var(--border-subtle)', background: 'var(--card-bg)' }}>{children}</section>
}

export function SettingGroup({ title, description, action, children }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode
}) {
  return <div className="space-y-2.5">
    <div className="flex items-end justify-between gap-3 px-0.5">
      <div className="min-w-0">
        <h3 className="text-[12.5px] font-medium" style={{ color: 'var(--text-muted)' }}>{title}</h3>
        {description && <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
    {children}
  </div>
}

export function ScopeBadge({ label }: { label: string }) {
  return <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>{label}</span>
}

export function SettingRow({ children, description, icon, label, scope, stacked = false }: {
  children: ReactNode; description?: string; icon?: ReactNode; label: string; scope?: string; stacked?: boolean
}) {
  return <div className={`flex gap-4 ${stacked ? 'flex-col' : 'flex-wrap items-center justify-between'}`}>
    <div className="flex min-w-0 items-start gap-3">
      {icon && <span className="mt-0.5 shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true">{icon}</span>}
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}><span>{label}</span>{scope && <ScopeBadge label={scope} />}</div>
        {description && <p className="mt-1 max-w-xl text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{description}</p>}
      </div>
    </div>
    <div className={stacked ? 'min-w-0' : 'min-w-0 max-w-full'}>{children}</div>
  </div>
}

/** 设置行承载业务标签；固定大小的开关轨道与基础按钮的布局不会随选中或悬停改变。 */
export function SettingSwitch({ checked, compact = false, description, label, onChange, scope, testId, disabled = false }: {
  checked: boolean; compact?: boolean; description?: string; label: string; onChange: (checked: boolean) => void; scope?: string; testId: string; disabled?: boolean
}) {
  return <ActionButton role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
    className={compact ? 'h-5 w-9 min-h-0 border-0 p-0' : '-mx-2.5 w-[calc(100%+1.25rem)] gap-4 rounded-[var(--radius-md)] border-0 px-2.5 py-2 text-left transition hover:bg-[var(--hover-overlay)]'}
    style={{ borderColor: 'transparent' }} data-testid={testId}>
    {!compact && <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{label}{scope && <ScopeBadge label={scope} />}</span>{description ? <span className="mt-0.5 block text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{description}</span> : null}</span>}
    <SwitchTrack checked={checked} />
  </ActionButton>
}

export function SettingsPageHeader({ description, title, icon, eyebrow, badge, action, spacing = 'default' }: {
  description?: string
  title: string
  icon?: ReactNode
  eyebrow?: string
  badge?: string
  action?: ReactNode
  spacing?: 'default' | 'layout'
}) {
  return <header className={`${spacing === 'layout' ? 'mb-[var(--layout-section,1rem)]' : 'mb-5'} ${icon || eyebrow || badge || action ? 'flex items-start justify-between gap-4' : ''}`}>
    <div className="min-w-0">
      {(icon || eyebrow) && <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em]" style={{ color: 'var(--accent-fg)' }}><span aria-hidden="true">{icon}</span>{eyebrow}</div>}
      <h2 className="text-[20px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>{title}</h2>
      {description && <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{description}</p>}
    </div>
    {(badge || action) && (
      <div className="flex shrink-0 items-center gap-2 pt-0.5">
        {badge && <span className="shrink-0 rounded-full border px-2.5 py-1 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>{badge}</span>}
        {action}
      </div>
    )}
  </header>
}
