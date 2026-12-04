import { useEffect, useState, type ChangeEvent } from 'react'
import { AlertTriangle, MessageSquareCode, ShieldAlert } from 'lucide-react'
import type { InAppConfirmRequest } from '../shared/types'
import { ConfirmDialog } from './foundation/ModalShell'
import { TextField } from './foundation/TextField'

interface McpElicitItem {
  requestId: string
  serverId: string
  message: string
  schema: Record<string, unknown>
}

/**
 * 背景：主进程高风险确认（启用完全访问、启用/连接 MCP、高风险调试工具等）与 MCP Elicitation
 *       此前分别调用系统原生 `dialog.showMessageBox` 与浏览器 `window.prompt`，与桌面端纸白 UI 强烈割裂。
 * 设计意图：作为全局挂载在根部的唯一确认宿主，统一经 Foundation `ConfirmDialog` 呈现高风险确认卡
 *           与 MCP 补充信息输入弹窗，彻底消灭系统/浏览器原生弹窗。
 * 关键约束：高风险确认与输入弹窗均禁止点击遮罩误关闭（`closeOnBackdrop={false}`），保留 `Esc` 等效取消。
 */
export function InAppConfirmHost() {
  const [confirmQueue, setConfirmQueue] = useState<InAppConfirmRequest[]>([])
  const [elicitQueue, setElicitQueue] = useState<McpElicitItem[]>([])
  const [elicitDraft, setElicitDraft] = useState('{}')

  useEffect(() => {
    const api = window.electronAPI?.confirm
    if (!api?.onRequest || !api?.markReady) return
    const unsubscribe = api.onRequest((request) => {
      setConfirmQueue((prev) => [...prev, request])
    })
    void api.markReady()
    return () => {
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    const mcpApi = window.electronAPI?.mcp
    if (!mcpApi?.onElicitRequest) return
    return mcpApi.onElicitRequest((data) => {
      setElicitQueue((prev) => {
        if (prev.length === 0) setElicitDraft('{}')
        return [...prev, data]
      })
    })
  }, [])

  const currentConfirm = confirmQueue[0] ?? null
  if (currentConfirm) {
    const respond = (confirmed: boolean) => {
      const api = window.electronAPI?.confirm
      setConfirmQueue((prev) => prev.slice(1))
      if (api?.respond) {
        void api.respond(currentConfirm.requestId, confirmed)
      }
    }
    const tone = currentConfirm.tone ?? 'warning'
    const Icon = tone === 'danger' ? ShieldAlert : AlertTriangle

    return (
      <ConfirmDialog
        open
        onClose={() => respond(false)}
        onConfirm={() => respond(true)}
        title={currentConfirm.title}
        description={currentConfirm.message}
        icon={<Icon size={16} />}
        tone={tone}
        confirmLabel={currentConfirm.confirmLabel ?? '确认'}
        cancelLabel={currentConfirm.cancelLabel ?? '取消'}
        closeOnBackdrop={false}
        closeOnEscape
        testId="in-app-confirm-modal"
        maxWidthClassName="max-w-[430px]"
        footerLeft={confirmQueue.length > 1 ? `还有 ${confirmQueue.length - 1} 项待确认` : undefined}
      >
        {currentConfirm.detail && (
          <div
            className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words rounded-[var(--radius-control)] border px-3 py-2 text-[12px] leading-5"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--bg-primary)',
              color: 'var(--text-secondary)',
            }}
          >
            {currentConfirm.detail}
          </div>
        )}
      </ConfirmDialog>
    )
  }

  const currentElicit = elicitQueue[0] ?? null
  if (!currentElicit) return null

  const closeElicit = (values: Record<string, unknown> | null) => {
    window.electronAPI?.mcp?.elicitResponse(currentElicit.requestId, values)
    setElicitQueue((prev) => {
      const next = prev.slice(1)
      if (next.length > 0) setElicitDraft('{}')
      return next
    })
  }

  const submitElicit = () => {
    try {
      const parsed = JSON.parse(elicitDraft) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        closeElicit(parsed as Record<string, unknown>)
      } else {
        closeElicit({ value: elicitDraft })
      }
    } catch {
      closeElicit({ value: elicitDraft })
    }
  }

  return (
    <ConfirmDialog
      open
      onClose={() => closeElicit(null)}
      onConfirm={submitElicit}
      title={`MCP 服务请求补充信息 · ${currentElicit.serverId}`}
      description={currentElicit.message}
      icon={<MessageSquareCode size={16} />}
      tone="accent"
      confirmLabel="提交"
      cancelLabel="拒绝"
      closeOnBackdrop={false}
      closeOnEscape
      testId="in-app-elicit-modal"
      maxWidthClassName="max-w-[460px]"
      footerLeft={elicitQueue.length > 1 ? `还有 ${elicitQueue.length - 1} 条请求` : '支持输入 JSON 对象或纯文本'}
    >
      <TextField
        multiline
        appearance="outlined"
        value={elicitDraft}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setElicitDraft(e.target.value)}
        rows={4}
        spellCheck={false}
        aria-label="MCP 补充信息输入"
        className="w-full resize-y rounded-[var(--radius-control)] px-3 py-2 font-mono leading-5"
      />
    </ConfirmDialog>
  )
}
