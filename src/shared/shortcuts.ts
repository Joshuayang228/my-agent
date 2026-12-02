/**
 * 全局与面板内快捷键的统一定义、校验、录制转换、显示格式化与键盘匹配模块。
 *
 * 背景：此前全局唤出快捷键写死在 4 项白名单中，应用内快捷键硬编码分散在 App.tsx 与批注组件中，用户无法自由录制与避免冲突。
 * 设计意图：以 Electron Accelerator 格式为唯一契约（如 CommandOrControl+Shift+A、Alt+Space、off），前后端共享校验规则，
 * 渲染进程通过轻量内存镜像实时同步自定义映射，修改后零延迟生效。
 * 关键约束：
 * 1. 禁止单键或仅 Shift + 字母/数字/标点（避免拦截正常输入），除 F1–F12 外必须包含至少一个 Ctrl/Cmd/Alt 修饰键。
 * 2. 合法键集合严格对齐 Electron globalShortcut.register 规范，防止传入非法字符串导致主进程注册异常。
 */

export type AppShortcutId =
  | 'newChat'
  | 'toggleSidebar'
  | 'searchChat'
  | 'openSettings'
  | 'toggleAnnotateMode'
  | 'quickAnnotateSelection'

export interface AppShortcutDefinition {
  id: AppShortcutId
  label: string
  defaultValue: string
}

export const DEFAULT_WAKE_SHORTCUT = 'CommandOrControl+Shift+A'

export const APP_SHORTCUT_DEFINITIONS: readonly AppShortcutDefinition[] = [
  { id: 'newChat', label: '新建对话', defaultValue: 'CommandOrControl+N' },
  { id: 'toggleSidebar', label: '展开 / 收起侧栏', defaultValue: 'CommandOrControl+B' },
  { id: 'searchChat', label: '搜索对话', defaultValue: 'CommandOrControl+F' },
  { id: 'openSettings', label: '打开 / 关闭设置', defaultValue: 'CommandOrControl+,' },
  { id: 'toggleAnnotateMode', label: '切换右侧预览批注模式', defaultValue: 'CommandOrControl+Shift+.' },
  { id: 'quickAnnotateSelection', label: '选区快速提出修改要求', defaultValue: 'CommandOrControl+Shift+X' },
] as const

export type CustomShortcutMap = Partial<Record<AppShortcutId, string>>

const VALID_MODIFIERS = new Set(['CommandOrControl', 'Alt', 'Shift'])
const VALID_FUNCTION_KEYS = new Set(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'])
const VALID_SPECIAL_KEYS = new Set([
  'Space', 'Tab', 'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
  'Up', 'Down', 'Left', 'Right',
  ',', '.', '/', ';', "'", '[', ']', '\\', '-', '=', '`',
])

const MODIFIER_ORDER: Record<string, number> = {
  CommandOrControl: 0,
  Alt: 1,
  Shift: 2,
}

function isValidPrimaryKey(key: string): boolean {
  if (/^[A-Z0-9]$/.test(key)) return true
  if (VALID_FUNCTION_KEYS.has(key)) return true
  return VALID_SPECIAL_KEYS.has(key)
}

/**
 * 校验并规范化 Electron Accelerator 字符串；合法返回规范化字符串（或 'off'），非法返回 null。
 */
export function normalizeShortcutAccelerator(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.toLowerCase() === 'off') return 'off'

  const parts = trimmed.split('+').map((part) => part.trim()).filter(Boolean)
  if (parts.length < 1 || parts.length > 4) return null

  const modifiers: string[] = []
  const seenModifiers = new Set<string>()
  let primaryKey: string | null = null

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const lower = part.toLowerCase()
    const isLast = i === parts.length - 1

    if (!isLast) {
      let mod: string | null = null
      if (lower === 'commandorcontrol' || lower === 'cmdorctrl' || lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'command') {
        mod = 'CommandOrControl'
      } else if (lower === 'alt' || lower === 'option') {
        mod = 'Alt'
      } else if (lower === 'shift') {
        mod = 'Shift'
      }
      if (!mod || seenModifiers.has(mod)) return null
      seenModifiers.add(mod)
      modifiers.push(mod)
      continue
    }

    const upper = part.length === 1 ? part.toUpperCase() : part
    const normalizedKey = /^[fF]([1-9]|1[0-2])$/.test(part)
      ? part.toUpperCase()
      : upper
    if (!isValidPrimaryKey(normalizedKey)) return null
    primaryKey = normalizedKey
  }

  if (!primaryKey) return null
  // F1–F12 可单独使用或组合；其余主键必须包含 CommandOrControl 或 Alt，避免仅 Shift+字母拦截打字
  const hasPrimaryModifier = seenModifiers.has('CommandOrControl') || seenModifiers.has('Alt')
  if (!hasPrimaryModifier && !VALID_FUNCTION_KEYS.has(primaryKey)) {
    return null
  }

  modifiers.sort((a, b) => (MODIFIER_ORDER[a] ?? 9) - (MODIFIER_ORDER[b] ?? 9))
  return [...modifiers, primaryKey].join('+')
}

export function isValidShortcutAccelerator(raw: string): boolean {
  return normalizeShortcutAccelerator(raw) !== null
}

/**
 * 将浏览器 KeyboardEvent 转换为规范化 Accelerator；纯修饰键或非法组合返回 null。
 */
export function shortcutFromKeyboardEvent(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | null {
  const key = event.key
  if (key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta' || key === 'OS') {
    return null
  }

  const primary = primaryKeyFromEvent(event)
  if (!primary) return null

  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push('CommandOrControl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  parts.push(primary)

  return normalizeShortcutAccelerator(parts.join('+'))
}

function primaryKeyFromEvent(event: Pick<KeyboardEvent, 'key' | 'code'>): string | null {
  const code = event.code || ''
  if (/^Key([A-Z])$/.test(code)) return code.slice(3)
  if (/^Digit([0-9])$/.test(code)) return code.slice(5)
  if (/^F([1-9]|1[0-2])$/.test(code)) return code
  if (code === 'Space') return 'Space'
  if (code === 'Comma') return ','
  if (code === 'Period') return '.'
  if (code === 'Slash') return '/'
  if (code === 'Semicolon') return ';'
  if (code === 'Quote') return "'"
  if (code === 'BracketLeft') return '['
  if (code === 'BracketRight') return ']'
  if (code === 'Backslash') return '\\'
  if (code === 'Minus') return '-'
  if (code === 'Equal') return '='
  if (code === 'Backquote') return '`'
  if (code === 'ArrowUp') return 'Up'
  if (code === 'ArrowDown') return 'Down'
  if (code === 'ArrowLeft') return 'Left'
  if (code === 'ArrowRight') return 'Right'
  if (code === 'Tab' || code === 'Enter' || code === 'Backspace' || code === 'Delete' || code === 'Insert' || code === 'Home' || code === 'End' || code === 'PageUp' || code === 'PageDown') {
    return code
  }

  // 兜底：部分合成键盘事件仅提供 event.key 而无 event.code
  const k = event.key
  if (k === ' ') return 'Space'
  if (k.length === 1) {
    const upper = k.toUpperCase()
    if (isValidPrimaryKey(upper)) return upper
  }
  if (/^F([1-9]|1[0-2])$/.test(k)) return k
  if (k.startsWith('Arrow')) {
    const dir = k.slice(5)
    if (VALID_SPECIAL_KEYS.has(dir)) return dir
  }
  return VALID_SPECIAL_KEYS.has(k) ? k : null
}

/**
 * 判断浏览器 KeyboardEvent 是否精确命中目标 Accelerator。
 */
export function matchesShortcutEvent(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
  accelerator: string,
): boolean {
  const normalized = normalizeShortcutAccelerator(accelerator)
  if (!normalized || normalized === 'off') return false

  const parts = normalized.split('+')
  const expectedPrimary = parts[parts.length - 1]
  const expectedMods = new Set(parts.slice(0, -1))

  const hasCtrlOrMeta = Boolean(event.ctrlKey || event.metaKey)
  if (expectedMods.has('CommandOrControl') !== hasCtrlOrMeta) return false
  if (expectedMods.has('Alt') !== Boolean(event.altKey)) return false
  if (expectedMods.has('Shift') !== Boolean(event.shiftKey)) return false

  const actualPrimary = primaryKeyFromEvent(event)
  return actualPrimary === expectedPrimary
}

/**
 * 将 Accelerator 格式化为易读的界面标签。
 */
export function formatShortcutLabel(accelerator: string): string {
  const normalized = normalizeShortcutAccelerator(accelerator)
  if (!normalized || normalized === 'off') return '已关闭'
  return normalized
    .split('+')
    .map((part) => (part === 'CommandOrControl' ? 'Ctrl' : part))
    .join(' + ')
}

const APP_SHORTCUT_ID_SET = new Set<string>(APP_SHORTCUT_DEFINITIONS.map((item) => item.id))

export function parseCustomShortcuts(raw: string | undefined | null): CustomShortcutMap {
  if (!raw || !raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: CustomShortcutMap = {}
    for (const [key, val] of Object.entries(parsed)) {
      if (!APP_SHORTCUT_ID_SET.has(key) || typeof val !== 'string') continue
      const normalized = normalizeShortcutAccelerator(val)
      if (normalized) {
        result[key as AppShortcutId] = normalized
      }
    }
    return result
  } catch {
    return {}
  }
}

export function isValidCustomShortcutsJson(raw: string): boolean {
  if (!raw.trim()) return true
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
    for (const [key, val] of Object.entries(parsed)) {
      if (!APP_SHORTCUT_ID_SET.has(key)) return false
      if (typeof val !== 'string' || !isValidShortcutAccelerator(val)) return false
    }
    return true
  } catch {
    return false
  }
}

export function resolveAppShortcut(id: AppShortcutId, customMap: CustomShortcutMap): string {
  const override = customMap[id]
  if (override) {
    const normalized = normalizeShortcutAccelerator(override)
    if (normalized) return normalized
  }
  return APP_SHORTCUT_DEFINITIONS.find((item) => item.id === id)?.defaultValue ?? 'off'
}

// ── 渲染进程实时快捷键镜像（供 App.tsx 与右侧预览批注组件零延迟共享） ──

let activeCustomShortcuts: CustomShortcutMap = {}

export function setActiveAppShortcuts(map: CustomShortcutMap): void {
  activeCustomShortcuts = { ...map }
}

export function getActiveAppShortcut(id: AppShortcutId): string {
  return resolveAppShortcut(id, activeCustomShortcuts)
}
