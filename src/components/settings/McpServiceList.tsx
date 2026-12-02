import type { ReactNode } from 'react'
import { Link2, Plus } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { EmptyState } from '../foundation/EmptyState'

/**
 * 背景：候选与正式 MCP 清单曾各自维护标题、添加按钮和空态，服务卡共享仍不能保证整页一致。
 * 设计意图：只统一列表呈现，连接表单与服务卡作为内容注入，避免复制业务状态机。
 * 关键约束：数量、空态和禁用由调用方决定；此组件不读取 IPC，添加按钮始终占位。
 */
export function McpServiceList({ onAdd, disabled = false, showEmpty, hideActionBar = false, children, testIdPrefix = 'settings' }: {
  count?: number
  onAdd: () => void
  disabled?: boolean
  showEmpty: boolean
  hideActionBar?: boolean
  children: ReactNode
  testIdPrefix?: string
}) {
  return <div className="space-y-3" data-testid={`${testIdPrefix}-mcp-list`}>
    {!hideActionBar && (
      <div className="flex items-center justify-end gap-3 px-0.5">
        <ActionButton onClick={onAdd} disabled={disabled} size="md" className="h-8 gap-1 text-[12px]"
          style={{ borderColor: 'var(--accent)', color: 'var(--accent-fg)' }} data-testid={`${testIdPrefix}-mcp-add`}>
          <Plus size={14} aria-hidden="true" />添加连接
        </ActionButton>
      </div>
    )}
    {showEmpty && <EmptyState as="div" variant="card" testId={`${testIdPrefix}-mcp-empty`} icon={<Link2 size={18} />} title="还没有 MCP 服务" description="添加外部 MCP 服务连接后，伙伴可以按需调用更多外部工具与数据源。" />}
    {children}
  </div>
}
