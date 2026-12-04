/**
 * 人物世界媒体与视觉变更的窗口广播适配器。
 *
 * 背景：AI 工具（image_generate / companion_take_photo）完成头像覆写、动态配图或世界资产绑图后，
 * 此前只写盘未通知渲染层，导致用户必须切页或重启才能看到新图。
 * 设计意图：集中封装对 Electron BrowserWindow 的延迟安全广播，供 tools/builtins 与应用层调用，
 * 避免工具层反向依赖 ipc/ 或在纯 Node 单测中因缺少 Electron 运行时崩溃。
 * 关键约束：复用既有 IPC 频道名（companion:visuals-updated / companion:moment-updated / companion:asset-updated）；
 * 无窗口或非 Electron 环境下静默跳过，绝不抛异常阻断主流程。
 */

import type { CompanionAssetUpdatedEvent } from '../../../../src/shared/types'
import { getRoleVisuals, resolveRoleUniverseId } from '../identity/loader'

interface BroadcastableWindow {
  isDestroyed(): boolean
  webContents: { send(channel: string, ...args: unknown[]): void }
}

function getAllWindowsSafe(): BroadcastableWindow[] {
  try {
    // 延迟按需加载 electron，确保纯 Node 单测环境不会因 electron 不可用报错
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { BrowserWindow?: { getAllWindows?: () => BroadcastableWindow[] } }
    return electron?.BrowserWindow?.getAllWindows?.() ?? []
  } catch {
    return []
  }
}

function sendToAllWindows(channel: string, payload: unknown): number {
  let sent = 0
  for (const win of getAllWindowsSafe()) {
    try {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, payload)
        sent += 1
      }
    } catch {
      // 单窗口销毁竞争静默跳过
    }
  }
  return sent
}

export function broadcastCompanionVisualsUpdated(roleId: string): number {
  const universeId = resolveRoleUniverseId(roleId)
  const visuals = getRoleVisuals(roleId, universeId)
  return sendToAllWindows('companion:visuals-updated', visuals)
}

export function broadcastCompanionMomentUpdated(payload: { roleId: string; momentId: string }): number {
  return sendToAllWindows('companion:moment-updated', payload)
}

export function broadcastCompanionAssetUpdated(payload: CompanionAssetUpdatedEvent): number {
  return sendToAllWindows('companion:asset-updated', payload)
}
