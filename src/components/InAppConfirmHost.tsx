import { useEffect, useState } from 'react'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import type { InAppConfirmRequest } from '../shared/types'
import { ActionButton } from './foundation/ActionButton'
import { ModalShell } from './foundation/ModalShell'

/**
 * 背景：主进程高风险确认（启用完全访问、启用/连接 MCP、高风险调试工具等）原先调用系统原生弹窗，
 *       与桌面端现代纸白设计语言强烈割裂。
 * 设计意图：作为全局挂载在根部的唯一确认宿主，接收主进程 `app:confirm-request` 队列并以 Foundation
 *           `ModalShell` + `ActionButton` 呈现统一视觉的高风险确认卡，再通过 `confirm.respond` 回复。
 * 关键约束：高风险确认禁止点击遮罩误关闭（`closeOnBackdrop={false}`），保留 `Esc` 等效于点击「取消」。
 */
export function InAppConfirmHost() {
  const [queue, setQueue] = useState<InAppConfirmRequest[]>([])

  useEffect(() => {
    const api = window.electronAPI?.confirm
    if (!api?.onRequest || !api?.markReady) return
    const unsubscribe = api.onRequest((request) => {
      setQueue((prev) => [...prev, request])
    })
    void api.markReady()
    return () => {
      unsubscribe()
    }
  }, [])

  const current = queue[0] ?? null
  if (!current) return null

  const respond = (confirmed: boolean) => {
    const api = window.electronAPI?.confirm
    setQueue((prev) => prev.slice(1))
    if (api?.respond) {
      void api.respond(current.requestId, confirmed)
    }
  }

  const isDanger = current.tone === 'danger'
  const Icon = isDanger ? ShieldAlert : AlertTriangle
  const iconColor = isDanger
    ? 'var(--danger)'
    : current.tone === 'accent'
      ? 'var(--accent)'
      : 'var(--warning)'

  return (
    <ModalShell
      open
      onClose={() => respond(false)}
      ariaLabel={current.title}
      closeOnBackdrop={false}
      closeOnEscape
      testId="in-app-confirm-modal"
      panelClassName="max-w-[430px] p-5 shadow-xl"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            style={{
              background: `color-mix(in srgb, ${iconColor} 12%, transparent)`,
              color: iconColor,
            }}
            aria-hidden="true"
          >
            <Icon size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
              {current.title}
            </h3>
            <p className="mt-1.5 text-[12.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
              {current.message}
            </p>
          </div>
        </div>

        {current.detail && (
          <div
            className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border px-3.5 py-2.5 text-[12px] leading-5"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-secondary)',
            }}
          >
            {current.detail}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {queue.length > 1 ? `还有 ${queue.length - 1} 项待确认` : ''}
          </span>
          <div className="flex items-center gap-2">
            <ActionButton size="sm" variant="default" onClick={() => respond(false)}>
              {current.cancelLabel ?? '取消'}
            </ActionButton>
            <ActionButton
              size="sm"
              variant="solid"
              tone={isDanger ? 'danger' : 'accent'}
              onClick={() => respond(true)}
            >
              {current.confirmLabel ?? '确认'}
            </ActionButton>
          </div>
        </div>
      </div>
    </ModalShell>
  )
}
