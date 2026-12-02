import fs from 'node:fs'
import path from 'node:path'
import { nativeImage, type BrowserWindow, type NativeImage, type Tray } from 'electron'
import {
  getRoleVisualDataUrl,
  getRoleVisuals,
  resolveRoleAssetFilePath,
} from '../companion/identity/loader'

const DEFAULT_ROLE = 'luffy'
const DEFAULT_UNIVERSE = 'default'
import {
  getSetting,
  setSetting,
  subscribeCompanionSelectionCommitted,
} from '../storage/settings-store'
import { createLogger } from '../utils/logger'

const log = createLogger('AppIconService')

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ico', '.bmp'])
const MAX_ICON_FILE_BYTES = 15 * 1024 * 1024

interface AppIconTargets {
  getWindow: () => BrowserWindow | null
  getTray: () => Tray | null
  fallbackIconPath: string
}

export interface AppIconChangeInput {
  mode: 'companion' | 'asset' | 'file'
  target?: string
  tooltip?: string
}

export interface AppIconChangeResult {
  ok: boolean
  summary: string
  sourceLabel?: string
  tooltip?: string
  error?: string
}

let boundTargets: AppIconTargets | null = null
let subscribed = false

function isSupportedImageFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase()
  return ALLOWED_IMAGE_EXTS.has(ext)
}

function loadNativeImageFromFile(absPath: string): NativeImage | null {
  try {
    if (!fs.existsSync(absPath)) return null
    const stat = fs.statSync(absPath)
    if (!stat.isFile() || stat.size < 8 || stat.size > MAX_ICON_FILE_BYTES) return null
    if (!isSupportedImageFile(absPath)) return null
    const img = nativeImage.createFromPath(absPath)
    return img.isEmpty() ? null : img
  } catch {
    return null
  }
}

function loadNativeImageFromDataUrl(dataUrl: string | null | undefined): NativeImage | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null
  try {
    const img = nativeImage.createFromDataURL(dataUrl)
    return img.isEmpty() ? null : img
  } catch {
    return null
  }
}

/**
 * 将任意比例的图片居中裁为正方形、缩放到目标尺寸并应用抗锯齿正圆形遮罩（透明底）。
 * 使用 Electron 原生 BGRA Bitmap 缓冲计算圆形距离场，零外部依赖且边缘丝滑无锯齿。
 */
function buildCircularIcon(source: NativeImage, size: number): NativeImage {
  try {
    const { width, height } = source.getSize()
    if (width <= 0 || height <= 0) return source

    let square = source
    if (width !== height) {
      const side = Math.min(width, height)
      const x = Math.floor((width - side) / 2)
      const y = Math.floor((height - side) / 2)
      square = source.crop({ x, y, width: side, height: side })
    }

    const resized = square.resize({ width: size, height: size, quality: 'best' })
    const bitmap = Buffer.from(resized.toBitmap())
    if (bitmap.length < size * size * 4) return resized

    const center = (size - 1) / 2
    const radius = size / 2 - 0.5

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - center
        const dy = y - center
        const dist = Math.sqrt(dx * dx + dy * dy)
        const alphaIdx = (y * size + x) * 4 + 3
        if (dist >= radius + 0.6) {
          bitmap[alphaIdx] = 0
        } else if (dist > radius - 0.6) {
          const factor = Math.max(0, Math.min(1, (radius + 0.6 - dist) / 1.2))
          bitmap[alphaIdx] = Math.round(bitmap[alphaIdx] * factor)
        }
      }
    }

    const circular = nativeImage.createFromBitmap(bitmap, { width: size, height: size })
    return circular.isEmpty() ? resized : circular
  } catch {
    return source.resize({ width: size, height: size, quality: 'best' })
  }
}

async function getActiveCompanionIds(): Promise<{ roleId: string; universeId: string }> {
  try {
    const [rawRole, rawUniverse] = await Promise.all([
      getSetting('activeRoleId'),
      getSetting('universeId'),
    ])
    return {
      roleId: (rawRole || '').trim() || DEFAULT_ROLE,
      universeId: (rawUniverse || '').trim() || DEFAULT_UNIVERSE,
    }
  } catch {
    return { roleId: DEFAULT_ROLE, universeId: DEFAULT_UNIVERSE }
  }
}

/**
 * 列出当前激活伙伴 Role Pack 下所有可用的视觉图片资产（相对路径如 `visual/avatar-v1.png`）。
 */
export async function listCompanionVisualAssets(): Promise<{ roleId: string; roleName: string; assets: string[] }> {
  const { roleId, universeId } = await getActiveCompanionIds()
  let roleName = roleId
  try {
    roleName = getRoleVisuals(roleId, universeId).roleName || roleId
  } catch { /* fallback to roleId */ }

  const avatarAbs = resolveRoleAssetFilePath(roleId, 'visual/avatar-v1.png', universeId)
  if (!avatarAbs) return { roleId, roleName, assets: [] }
  const visualDir = path.dirname(avatarAbs)
  try {
    if (!fs.existsSync(visualDir)) return { roleId, roleName, assets: [] }
    const files = fs.readdirSync(visualDir)
      .filter((name) => isSupportedImageFile(name))
      .sort()
      .map((name) => `visual/${name}`)
    return { roleId, roleName, assets: files }
  } catch {
    return { roleId, roleName, assets: [] }
  }
}

function matchAssetPath(assets: string[], query: string): string | null {
  const normalized = query.trim().replace(/\\/g, '/').toLowerCase()
  if (!normalized) return null
  // 1. 精确相对路径或文件名匹配
  const exact = assets.find((item) => {
    const lower = item.toLowerCase()
    const base = path.basename(lower)
    const stem = base.replace(path.extname(base), '')
    return lower === normalized || base === normalized || stem === normalized
  })
  if (exact) return exact
  // 2. 模糊关键词包含匹配（例如传入 "straw-hat" 或 "avatar"）
  return assets.find((item) => item.toLowerCase().includes(normalized)) ?? null
}

/**
 * 背景：窗口左上角图标、Windows 任务栏图标与右下角系统托盘图标此前分别硬编码为静态 favicon 和 16×16 青色方块，
 * 既与人格化伙伴体验割裂，也无法在切换伙伴或用户指令下动态更换。
 * 设计意图：集中管理应用图标的解析、缩放与同步；默认跟随当前激活伙伴的头像（如路飞 avatar-v1.png），
 * 同时支持通过持久化设置或 AI 工具动态切换为伙伴其他视觉资产或本地图片，并同步窗口/任务栏/托盘三处。
 * 关键约束：仅在主进程使用；不反向依赖 agent/ 或 ipc/；图片路径严格做后缀白名单与存在性/解码校验。
 */
export function bindAppIconTargets(targets: AppIconTargets): void {
  boundTargets = targets
  if (!subscribed) {
    subscribed = true
    subscribeCompanionSelectionCommitted(() => {
      void syncAppIcon()
    })
  }
}

async function resolveAppIconState(): Promise<{
  resolvedImage: NativeImage | null
  sourceLabel: string
  tooltip: string
  isCustom: boolean
}> {
  const { roleId, universeId } = await getActiveCompanionIds()
  let roleName = 'My Agent'
  let companionAvatarDataUrl: string | null = null
  try {
    const visuals = getRoleVisuals(roleId, universeId)
    roleName = visuals.roleName || 'My Agent'
    companionAvatarDataUrl = visuals.avatarDataUrl
  } catch (err) {
    log.warn('Failed to load active companion visuals for app icon', { error: err instanceof Error ? err.message : String(err) })
  }

  let override = ''
  let customTooltip = ''
  try {
    const [rawOverride, rawTooltip] = await Promise.all([
      getSetting('appIconOverride'),
      getSetting('appIconTooltip'),
    ])
    override = (rawOverride || '').trim()
    customTooltip = (rawTooltip || '').trim()
  } catch { /* ignore */ }

  let resolvedImage: NativeImage | null = null
  let sourceLabel = `${roleName} 默认头像`
  let isCustom = false

  if (override.startsWith('file:')) {
    const absPath = override.slice('file:'.length).trim()
    resolvedImage = loadNativeImageFromFile(absPath)
    if (resolvedImage) {
      sourceLabel = path.basename(absPath)
      isCustom = true
    }
  } else if (override.startsWith('asset:')) {
    const relPath = override.slice('asset:'.length).trim()
    const dataUrl = getRoleVisualDataUrl(roleId, relPath, universeId)
    resolvedImage = loadNativeImageFromDataUrl(dataUrl)
    if (resolvedImage) {
      sourceLabel = `${roleName} · ${path.basename(relPath)}`
      isCustom = true
    }
  }

  // 默认或覆盖失效时，自动使用当前激活伙伴的高清头像（路飞等）
  if (!resolvedImage && companionAvatarDataUrl) {
    resolvedImage = loadNativeImageFromDataUrl(companionAvatarDataUrl)
    sourceLabel = `${roleName} 头像`
  }

  // 最终兜底：回退应用默认 favicon.ico
  if (!resolvedImage && boundTargets?.fallbackIconPath) {
    resolvedImage = loadNativeImageFromFile(boundTargets.fallbackIconPath)
    sourceLabel = '默认应用图标'
  }

  const tooltip = customTooltip || (roleName && roleName !== 'My Agent' ? `${roleName} · My Agent` : 'My Agent')
  return { resolvedImage, sourceLabel, tooltip, isCustom }
}

/** 供设置页展示当前生效的圆形应用图标预览、来源与托盘文案。 */
export async function getAppIconStatus(): Promise<{
  dataUrl: string | null
  sourceLabel: string
  tooltip: string
  isCustom: boolean
}> {
  const { resolvedImage, sourceLabel, tooltip, isCustom } = await resolveAppIconState()
  const dataUrl = resolvedImage ? buildCircularIcon(resolvedImage, 64).toDataURL() : null
  return { dataUrl, sourceLabel, tooltip, isCustom }
}

export async function syncAppIcon(): Promise<{ applied: boolean; sourceLabel: string; tooltip: string }> {
  const { resolvedImage, sourceLabel, tooltip } = await resolveAppIconState()

  if (!resolvedImage || !boundTargets) {
    return { applied: false, sourceLabel, tooltip }
  }

  const win = boundTargets.getWindow()
  if (win && !win.isDestroyed()) {
    try {
      const winIcon = buildCircularIcon(resolvedImage, 64)
      win.setIcon(winIcon)
    } catch (err) {
      log.warn('Failed to update BrowserWindow icon', { error: err instanceof Error ? err.message : String(err) })
    }
  }

  const tray = boundTargets.getTray()
  if (tray && !tray.isDestroyed()) {
    try {
      const trayIcon = buildCircularIcon(resolvedImage, 32)
      tray.setImage(trayIcon)
      tray.setToolTip(tooltip)
    } catch (err) {
      log.warn('Failed to update Tray icon', { error: err instanceof Error ? err.message : String(err) })
    }
  }

  return { applied: true, sourceLabel, tooltip }
}

/**
 * 供 AI 工具或设置页调用：校验并持久化新的应用图标，随后立即同步窗口、任务栏与系统托盘。
 */
export async function applyAppIconChange(input: AppIconChangeInput): Promise<AppIconChangeResult> {
  const trimmedTooltip = typeof input.tooltip === 'string' ? input.tooltip.trim().slice(0, 80) : undefined

  if (input.mode === 'companion') {
    await setSetting('appIconOverride', '')
    if (trimmedTooltip !== undefined) {
      await setSetting('appIconTooltip', trimmedTooltip)
    }
    const synced = await syncAppIcon()
    return {
      ok: true,
      summary: `已将应用窗口、任务栏与系统托盘图标恢复为「${synced.sourceLabel}」。`,
      sourceLabel: synced.sourceLabel,
      tooltip: synced.tooltip,
    }
  }

  if (input.mode === 'asset') {
    const query = (input.target || '').trim()
    if (!query) {
      return { ok: false, summary: '', error: '请提供角色视觉资产名称或关键词（例如 avatar、straw-hat）。' }
    }
    const { roleName, assets } = await listCompanionVisualAssets()
    const matched = matchAssetPath(assets, query)
    if (!matched) {
      return {
        ok: false,
        summary: '',
        error: `在「${roleName}」的视觉资产中未找到匹配「${query}」的图片。可用资产：${assets.join(', ') || '无'}`,
      }
    }
    await setSetting('appIconOverride', `asset:${matched}`)
    if (trimmedTooltip !== undefined) {
      await setSetting('appIconTooltip', trimmedTooltip)
    }
    const synced = await syncAppIcon()
    return {
      ok: true,
      summary: `已将应用窗口、任务栏与系统托盘图标切换为「${synced.sourceLabel}」。`,
      sourceLabel: synced.sourceLabel,
      tooltip: synced.tooltip,
    }
  }

  if (input.mode === 'file') {
    const rawTarget = (input.target || '').trim()
    if (!rawTarget) {
      return { ok: false, summary: '', error: '请提供要设为应用图标的本地图片路径。' }
    }
    const resolved = path.resolve(rawTarget)
    if (!isSupportedImageFile(resolved)) {
      return { ok: false, summary: '', error: '仅支持 .png / .jpg / .jpeg / .webp / .ico / .bmp 格式的图片文件。' }
    }
    const img = loadNativeImageFromFile(resolved)
    if (!img) {
      return { ok: false, summary: '', error: '无法读取或解码该图片文件，请确认路径存在且图片未损坏（≤15MB）。' }
    }
    await setSetting('appIconOverride', `file:${resolved}`)
    if (trimmedTooltip !== undefined) {
      await setSetting('appIconTooltip', trimmedTooltip)
    }
    const synced = await syncAppIcon()
    return {
      ok: true,
      summary: `已将应用窗口、任务栏与系统托盘图标切换为本地图片「${path.basename(resolved)}」。`,
      sourceLabel: synced.sourceLabel,
      tooltip: synced.tooltip,
    }
  }

  return { ok: false, summary: '', error: '不支持的 mode 参数，请使用 companion、asset 或 file。' }
}
