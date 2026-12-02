import { globalShortcut } from 'electron'
import { getSetting } from '../storage/settings-store'
import { createLogger } from '../utils/logger'
import {
  DEFAULT_WAKE_SHORTCUT,
  normalizeShortcutAccelerator,
} from '../../../src/shared/shortcuts'

const log = createLogger('GlobalShortcutService')

export { DEFAULT_WAKE_SHORTCUT }

let wakeHandler: (() => void) | null = null
let activeAccelerator: string | null = null

/**
 * 背景：主窗口全局唤出快捷键此前写死在固定白名单中，无法满足用户自由录制以避开系统/截图工具冲突的需求。
 * 设计意图：抽离为独立主进程服务，基于共享 Accelerator 校验规则支持任意合法组合键，设置变更时立即解绑旧键并注册新键。
 * 关键约束：仅在主进程使用；不反向依赖 agent/ 或 ipc/；注册失败时记录告警不崩溃。
 */
export function bindWakeShortcutHandler(handler: () => void): void {
  wakeHandler = handler
}

export function applyGlobalWakeShortcut(shortcut: string): boolean {
  if (activeAccelerator) {
    try {
      globalShortcut.unregister(activeAccelerator)
    } catch { /* ignore */ }
    activeAccelerator = null
  }
  const normalized = normalizeShortcutAccelerator(shortcut)
  if (!normalized || normalized === 'off' || !wakeHandler) {
    return true
  }
  try {
    const ok = globalShortcut.register(normalized, () => wakeHandler?.())
    if (ok) {
      activeAccelerator = normalized
      log.info('Global wake shortcut registered', { shortcut: normalized })
    } else {
      log.warn('Global wake shortcut registration returned false', { shortcut: normalized })
    }
    return ok
  } catch (err) {
    log.warn('Global wake shortcut registration failed', { shortcut: normalized, error: String(err) })
    return false
  }
}

export async function syncGlobalWakeShortcut(): Promise<boolean> {
  let raw = DEFAULT_WAKE_SHORTCUT
  try {
    const stored = (await getSetting('globalWakeShortcut')).trim()
    const normalized = stored ? normalizeShortcutAccelerator(stored) : null
    if (normalized) {
      raw = normalized
    }
  } catch { /* ignore */ }
  return applyGlobalWakeShortcut(raw)
}
