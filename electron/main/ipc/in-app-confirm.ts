import { BrowserWindow, dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { registerSecureIpcHandler } from './ipc-security'
import type { InAppConfirmRequest, InAppConfirmTone } from '../../../src/shared/types'

const CONFIRM_TIMEOUT_MS = 120_000

/**
 * 记录模块加载时的 Electron 原生 `dialog.showMessageBox` 引用。
 * 若自动化测试（Vitest / Playwright E2E）显式替换了 `dialog.showMessageBox`，
 * 则自动回退调用测试 stub，避免破坏无头自动化确认路径。
 */
const nativeShowMessageBox = dialog?.showMessageBox

const readyWebContents = new Set<number>()
const pendingConfirms = new Map<string, {
  webContentsId: number
  resolve: (confirmed: boolean) => void
  timer: ReturnType<typeof setTimeout>
}>()

function settlePendingForWebContents(webContentsId: number): void {
  readyWebContents.delete(webContentsId)
  for (const [requestId, entry] of pendingConfirms.entries()) {
    if (entry.webContentsId !== webContentsId) continue
    clearTimeout(entry.timer)
    pendingConfirms.delete(requestId)
    entry.resolve(false)
  }
}

export interface RequestInAppConfirmOptions {
  title: string
  message: string
  detail?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: InAppConfirmTone
}

/**
 * 背景：主进程安全确认（启用完全访问、保存/连接 MCP、高风险调试工具等）此前直接调用
 *       `dialog.showMessageBox`，在 Windows 上弹出陈旧的 Win32 黄叹号框，与桌面端纸白 UI 强烈割裂。
 * 设计意图：保持主进程对高风险确认的不可绕过控制权，同时在渲染进程 `<InAppConfirmHost />` 就绪时
 *           通过 `app:confirm-request` / `app:confirm-response` 经应用内 Foundation `ModalShell` 完成确认。
 * 关键约束：
 * 1. 仅允许发起确认的同一个 `webContents.id` 回复对应 `requestId`，防跨窗口伪造；
 * 2. 窗口销毁、超时或异常一律默认拒绝（`false`），绝不静默放行；
 * 3. 当宿主未就绪或测试替换了 `dialog.showMessageBox` 时回退原生 dialog，保证单测与 E2E 零回归。
 */
export async function requestInAppConfirm(
  win: BrowserWindow | null | undefined,
  options: RequestInAppConfirmOptions,
): Promise<boolean> {
  if (!win) return false
  if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false

  const webContents = win.webContents
  const canUseInAppHost =
    Boolean(webContents)
    && typeof webContents.id === 'number'
    && typeof webContents.send === 'function'
    && readyWebContents.has(webContents.id)
    && dialog.showMessageBox === nativeShowMessageBox

  if (canUseInAppHost) {
    const requestId = randomUUID()
    const payload: InAppConfirmRequest = {
      requestId,
      title: options.title,
      message: options.message,
      detail: options.detail,
      confirmLabel: options.confirmLabel ?? '确认',
      cancelLabel: options.cancelLabel ?? '取消',
      tone: options.tone ?? 'warning',
    }
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        if (!pendingConfirms.has(requestId)) return
        pendingConfirms.delete(requestId)
        resolve(false)
      }, CONFIRM_TIMEOUT_MS)
      pendingConfirms.set(requestId, {
        webContentsId: webContents.id,
        resolve,
        timer,
      })
      try {
        webContents.send('app:confirm-request', payload)
      } catch {
        clearTimeout(timer)
        pendingConfirms.delete(requestId)
        resolve(false)
      }
    })
  }

  const result = await dialog.showMessageBox(win, {
    type: 'warning',
    title: options.title,
    message: options.message,
    detail: options.detail,
    buttons: [options.cancelLabel ?? '取消', options.confirmLabel ?? '确认'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  })
  return result.response === 1
}

export function registerInAppConfirmIPC(): void {
  registerSecureIpcHandler('app:confirm-ready', (event) => {
    const webContentsId = event.sender.id
    if (!readyWebContents.has(webContentsId)) {
      readyWebContents.add(webContentsId)
      event.sender.once('destroyed', () => {
        settlePendingForWebContents(webContentsId)
      })
    }
    return { ok: true }
  })

  registerSecureIpcHandler(
    'app:confirm-response',
    (event, input: { requestId?: string; confirmed?: boolean }) => {
      const requestId = typeof input?.requestId === 'string' ? input.requestId : ''
      if (!requestId) return { ok: false }
      const entry = pendingConfirms.get(requestId)
      if (!entry || entry.webContentsId !== event.sender.id) return { ok: false }
      clearTimeout(entry.timer)
      pendingConfirms.delete(requestId)
      entry.resolve(input.confirmed === true)
      return { ok: true }
    },
  )
}
