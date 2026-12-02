import type { ReactNode } from 'react'
import { Cloud, Plus } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { EmptyState } from '../foundation/EmptyState'

export function ModelConnectionList({ count, onAdd, disabled = false, children, testIdPrefix = 'settings' }: {
  count: number
  onAdd: () => void
  disabled?: boolean
  children: ReactNode
  testIdPrefix?: string
}) {
  return <div className="space-y-3" data-testid={`${testIdPrefix}-model-connections`}>
    <div className="flex items-start justify-between gap-3 px-0.5" data-testid={`${testIdPrefix}-model-connections-heading`}>
      <div className="min-w-0">
        <h3 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>连接与模型清单</h3>
        {count === 0 && <p className="mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>还没有连接，添加后再维护模型清单。</p>}
      </div>
      <ActionButton onClick={onAdd} disabled={disabled} className="h-8 gap-1 rounded-[var(--radius-md)] px-3 text-[12px] font-medium" style={{ borderColor: 'var(--accent)', color: 'var(--accent-fg)' }} data-testid={`${testIdPrefix}-model-add`}><Plus size={13} aria-hidden="true" />添加连接</ActionButton>
    </div>
    {count === 0 && <EmptyState as="div" variant="card" testId={`${testIdPrefix}-model-empty`} icon={<Cloud size={18} />} title="还没有连接入口" description="添加连接后，在连接下维护多个模型，再到上方安排用途。" />}
    {count > 0 && <div className="space-y-3">{children}</div>}
  </div>
}
