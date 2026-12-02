import { useEffect, useRef, useState } from 'react'
import { MessageSquareText, Trash2, X } from 'lucide-react'
import { ActionButton } from '../foundation/ActionButton'
import { IconButton } from '../foundation/IconButton'
import { PopoverSurface } from '../foundation/PopoverSurface'
import type { AnnotationQueueItem } from './right-dock/preview/annotation-format'
import {
  clearWorkspaceAnnotations,
  removeWorkspaceAnnotation,
  requestInsertAnnotationRef,
} from './right-dock/preview/annotation-store'

interface ChatAnnotationChipProps {
  items: AnnotationQueueItem[]
}

/**
 * 背景：右侧工作区记下编号批注后，用户既可能在右侧直接点击「发送」，也可能在左侧 Chat 补一句整体要求后一起发出。
 * 设计意图：对齐 Codex 输入框顶部紧凑芯片，在左侧 ChatComposer 顶部自动同步展示 `N 条注释`；
 * 点击弹出 Popover 可预览各编号注释、点击某条插入 `[#N]` 引用、或单条删除/清空。
 * 关键约束：无注释时不渲染任何占位；不持有真实会话发送逻辑（由 App.tsx 在 sendMessage 时自动合并并清空）。
 */
export function ChatAnnotationChip({ items }: ChatAnnotationChipProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (items.length === 0) setOpen(false)
  }, [items.length])

  if (items.length === 0) return null

  return (
    <div ref={rootRef} className="relative mb-1.5 inline-flex items-center" data-testid="chat-annotation-chip">
      <div
        className="inline-flex items-center gap-1 rounded-lg border pl-2 pr-1 py-0.5 text-[11.5px]"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-secondary)',
          color: 'var(--text-primary)',
        }}
      >
        <ActionButton
          type="button"
          variant="plain"
          size="sm"
          className="!min-h-6 gap-1.5 border-0 !px-0.5 !py-0 !text-[11.5px] font-medium"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <MessageSquareText size={13} style={{ color: 'var(--accent-fg)' }} aria-hidden="true" />
          <span>{items.length} 条注释</span>
        </ActionButton>
        <IconButton
          label="清空全部注释"
          size={24}
          style={{ color: 'var(--text-muted)' }}
          onClick={() => clearWorkspaceAnnotations()}
        >
          <X size={11} />
        </IconButton>
      </div>

      <PopoverSurface
        open={open}
        onClose={() => setOpen(false)}
        containerRef={rootRef}
        placement="top-left"
        role="dialog"
        ariaLabel="已挂起的工作区注释"
        className="mb-2 w-[320px] max-w-[80vw] rounded-xl p-2 shadow-xl"
      >
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px]">
            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              随本次消息一起发送（点击编号可插入引用）
            </span>
            <IconButton
              label="清空全部注释"
              size={24}
              style={{ color: 'var(--text-muted)' }}
              onClick={() => clearWorkspaceAnnotations()}
            >
              <Trash2 size={12} />
            </IconButton>
          </div>
          <ul className="max-h-56 space-y-1.5 overflow-auto">
            {items.map((item, idx) => {
              const num = idx + 1
              return (
                <li
                  key={item.id}
                  className="flex items-start gap-2 rounded-lg border px-2 py-1.5 text-[11px]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-secondary)',
                  }}
                >
                  <ActionButton
                    type="button"
                    variant="solid"
                    tone="accent"
                    size="sm"
                    title={`插入 [#${num}] 到输入框`}
                    className="!min-h-5 !min-w-5 shrink-0 !rounded-full !px-1.5 !py-0 !text-[10.5px] font-semibold"
                    onClick={() => {
                      requestInsertAnnotationRef(num)
                      setOpen(false)
                    }}
                  >
                    {num}
                  </ActionButton>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[10.5px]">
                      <span className="font-medium truncate" style={{ color: 'var(--accent-fg)' }}>
                        {item.anchorLabel}
                      </span>
                      <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                        {item.filePath.split(/[/\\]/).pop() || item.filePath}
                      </span>
                    </div>
                    {item.excerpt && (
                      <p className="truncate text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                        “{item.excerpt}”
                      </p>
                    )}
                    <p className="break-words text-[11.5px]" style={{ color: 'var(--text-primary)' }}>
                      {item.comment}
                    </p>
                  </div>
                  <IconButton
                    label={`删除注释 #${num}`}
                    size={24}
                    style={{ color: 'var(--text-muted)' }}
                    onClick={() => removeWorkspaceAnnotation(item.id)}
                  >
                    <X size={11} />
                  </IconButton>
                </li>
              )
            })}
          </ul>
      </PopoverSurface>
    </div>
  )
}
