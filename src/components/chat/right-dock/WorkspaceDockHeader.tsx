import { ChevronDown, FileText, FolderOpen, Maximize2, Minimize2, X } from 'lucide-react'
import { ActionButton } from '../../foundation/ActionButton'
import { IconButton } from '../../foundation/IconButton'
import { PopoverSurface } from '../../foundation/PopoverSurface'
import { TabStrip, type TabStripItem } from '../../foundation/TabStrip'
import { WorkspaceToolMenu, type WorkspaceToolMenuItem } from '../../foundation/WorkspaceToolMenu'

export interface WorkspaceDockOverflowDoc {
  path: string
  name: string
  active: boolean
  dirty?: boolean
}

export interface WorkspaceDockHeaderProps {
  showDirectoryToggle: boolean
  drawerOpen: boolean
  onToggleDirectory: () => void
  tabItems: readonly TabStripItem[]
  activeTabId: string
  tabItemTestId: string
  onSelectTab: (id: string) => void
  onCloseTab: (id: string) => void
  overflowDocs: readonly WorkspaceDockOverflowDoc[]
  allDocs: readonly WorkspaceDockOverflowDoc[]
  moreDocsOpen: boolean
  onMoreDocsOpenChange: (open: boolean) => void
  onSelectDocPath: (path: string) => void
  onCloseDocPath: (path: string) => void
  toolMenuItems: readonly WorkspaceToolMenuItem[]
  toolMenuTestId: string
  onAddTool: (id: string) => void
  fullscreen?: boolean
  onToggleFullscreen?: () => void
  fullscreenTestId?: string
}

/**
 * 背景：正式右侧工作区（ChatRightDock）与 Playground 工作区试衣间（WorkspaceExperienceCandidate）此前各自维护一套顶栏 JSX，容易导致标签收缩、溢出菜单与全屏按钮漂移。
 * 设计意图：抽离为纯 props 的单源共用顶栏组件，统一使用 Foundation 原语（IconButton / ActionButton / TabStrip / PopoverSurface / WorkspaceToolMenu），正式页与 Playground 同步演化。
 * 关键约束：不持有文件状态、未保存拦截或 IPC，所有业务回调和 `data-testid` 契约由外层容器显式注入。
 */
export function WorkspaceDockHeader({
  showDirectoryToggle,
  drawerOpen,
  onToggleDirectory,
  tabItems,
  activeTabId,
  tabItemTestId,
  onSelectTab,
  onCloseTab,
  overflowDocs,
  allDocs,
  moreDocsOpen,
  onMoreDocsOpenChange,
  onSelectDocPath,
  onCloseDocPath,
  toolMenuItems,
  toolMenuTestId,
  onAddTool,
  fullscreen = false,
  onToggleFullscreen,
  fullscreenTestId = 'workspace-fullscreen-toggle',
}: WorkspaceDockHeaderProps) {
  return (
    <div
      className="relative z-[var(--z-sticky)] flex h-11 shrink-0 select-none items-center gap-1 border-b px-2"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      {showDirectoryToggle && (
        <IconButton
          size={28}
          label="文件目录"
          title={drawerOpen ? '收起目录' : '展开目录'}
          aria-expanded={drawerOpen}
          data-testid="workspace-directory-toggle"
          onClick={onToggleDirectory}
          style={{
            color: drawerOpen ? 'var(--accent-fg)' : 'var(--text-muted)',
            background: drawerOpen ? 'var(--accent-subtle)' : undefined,
          }}
        >
          <FolderOpen size={14} />
        </IconButton>
      )}

      <div className="flex min-w-0 flex-1 items-center gap-1">
        <TabStrip
          label="已打开的工作区"
          activeId={activeTabId}
          itemTestId={tabItemTestId}
          items={tabItems}
          shrink
          onSelect={onSelectTab}
          onClose={onCloseTab}
        />

        {overflowDocs.length > 0 && (
          <div
            className="relative shrink-0"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) onMoreDocsOpenChange(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && moreDocsOpen) {
                event.stopPropagation()
                onMoreDocsOpenChange(false)
              }
            }}
          >
            <ActionButton
              variant="plain"
              size="sm"
              aria-label="更多已打开文件"
              aria-haspopup="menu"
              aria-expanded={moreDocsOpen}
              data-testid="workspace-more-docs-button"
              className="!min-h-7 shrink-0 gap-0.5 !border-0 !px-1.5 !text-[11px] font-medium tabular-nums"
              style={{ color: moreDocsOpen ? 'var(--accent-fg)' : 'var(--text-muted)' }}
              onClick={() => onMoreDocsOpenChange(!moreDocsOpen)}
            >
              <span>+{overflowDocs.length}</span>
              {overflowDocs.some((doc) => doc.dirty) && (
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--warning)' }} aria-label="溢出文件包含未保存修改" />
              )}
              <ChevronDown size={11} aria-hidden="true" />
            </ActionButton>

            <PopoverSurface
              open={moreDocsOpen}
              onClose={() => onMoreDocsOpenChange(false)}
              placement="bottom-right"
              role="menu"
              ariaLabel="已打开文件列表"
              closeOnOutsideClick={false}
              closeOnEscape={false}
              className="w-60"
            >
              <div className="px-2.5 pb-1 pt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                已打开文档（{allDocs.length}）
              </div>
              <div className="max-h-64 space-y-0.5 overflow-y-auto scrollbar-hover">
                {allDocs.map((doc) => (
                  <div key={doc.path} className="flex items-center gap-1">
                    <ActionButton
                      variant="plain"
                      size="sm"
                      role="menuitem"
                      className="!min-h-7 min-w-0 flex-1 !justify-start gap-1.5 !border-0 !px-2 !text-[12px]"
                      style={{
                        color: doc.active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                        background: doc.active ? 'var(--accent-subtle)' : undefined,
                      }}
                      title={doc.path}
                      onClick={() => onSelectDocPath(doc.path)}
                    >
                      <FileText size={12} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{doc.name}</span>
                      {doc.dirty && (
                        <span
                          className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ background: 'var(--warning)' }}
                          title="有未保存修改"
                        />
                      )}
                    </ActionButton>
                    <IconButton
                      size={24}
                      label={`关闭${doc.name}`}
                      style={{ color: 'var(--text-muted)' }}
                      onClick={() => onCloseDocPath(doc.path)}
                    >
                      <X size={12} />
                    </IconButton>
                  </div>
                ))}
              </div>
            </PopoverSurface>
          </div>
        )}

        <WorkspaceToolMenu
          testId={toolMenuTestId}
          items={toolMenuItems}
          onSelect={onAddTool}
        />
      </div>

      {onToggleFullscreen && (
        fullscreen ? (
          <ActionButton
            variant="plain"
            size="sm"
            data-testid={fullscreenTestId}
            className="!min-h-7 shrink-0 gap-1.5 rounded-full border !px-2.5 !text-[11.5px] font-medium"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--card-bg)',
              color: 'var(--text-primary)',
            }}
            onClick={onToggleFullscreen}
          >
            <Minimize2 size={12} aria-hidden="true" />
            <span>退出全屏视图</span>
          </ActionButton>
        ) : (
          <IconButton
            size={28}
            label="全屏工作区"
            title="全屏工作区"
            data-testid={fullscreenTestId}
            style={{ color: 'var(--text-muted)' }}
            onClick={onToggleFullscreen}
          >
            <Maximize2 size={13} />
          </IconButton>
        )
      )}
    </div>
  )
}
