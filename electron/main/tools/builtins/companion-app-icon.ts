import type { ToolDefinition } from '../../../../src/shared/types'
import { applyAppIconChange, listCompanionVisualAssets } from '../../services/app-icon-service'

/**
 * 背景：用户希望通过自然语言直接让伙伴更换应用顶部窗口图标、Windows 任务栏图标和右下角系统托盘图标（例如换成路飞草帽图、任意本地图片或恢复默认伙伴头像）。
 * 设计意图：将主进程 app-icon-service 封装为受 DOMAIN_TOOL_POLICIES 纳管的内置工具，支持列出当前伙伴视觉资产、按资产关键词切换、按本地图片路径切换或恢复跟随伙伴头像。
 * 关键约束：仅支持图片后缀白名单且由 app-icon-service 做存在性与解码校验；改动持久化到 settings-store 并实时生效。
 */
export const companionSetAppIconTool: ToolDefinition = {
  name: 'companion_set_app_icon',
  description:
    '更换应用窗口左上角、系统任务栏与后台托盘的图标（三处同步生效并持久化）。支持列出当前伙伴可用视觉图（list）、恢复跟随当前伙伴默认头像（companion）、切换为当前伙伴的某张视觉资产（asset，如 avatar / straw-hat），或指定本地图片路径（file）。',
  parameters: {
    type: 'object',
    properties: {
      mode: {
        type: 'string',
        enum: ['list', 'companion', 'asset', 'file'],
        description:
          'list=查看当前伙伴有哪些可用图片资产；companion=恢复跟随当前伙伴默认头像；asset=按名称/关键词切换为当前伙伴视觉图；file=切换为指定本地图片绝对路径。',
      },
      target: {
        type: 'string',
        description: '当 mode=asset 时传资产文件名或关键词（如 straw-hat、avatar）；当 mode=file 时传本地图片绝对路径。',
      },
      tooltip: {
        type: 'string',
        description: '可选：同时更新后台系统托盘的悬停提示文案（例如「My Agent · 在线」）。',
      },
    },
    required: ['mode'],
  },
  metadata: {
    isReadOnly: false,
    isDestructive: false,
    isConcurrencySafe: false,
  },
  execute: async (args) => {
    const mode = String(args.mode || '').trim() as 'list' | 'companion' | 'asset' | 'file'
    if (mode === 'list') {
      const { roleId, roleName, assets } = await listCompanionVisualAssets()
      return JSON.stringify({
        ok: true,
        roleId,
        roleName,
        assets,
        hint: '可使用 mode="asset" 并传入任一资产名或关键词来切换应用图标。',
      })
    }

    const result = await applyAppIconChange({
      mode,
      target: typeof args.target === 'string' ? args.target : undefined,
      tooltip: typeof args.tooltip === 'string' ? args.tooltip : undefined,
    })

    if (!result.ok) {
      return JSON.stringify({ ok: false, error: result.error })
    }
    return JSON.stringify({
      ok: true,
      summary: result.summary,
      sourceLabel: result.sourceLabel,
      tooltip: result.tooltip,
    })
  },
}
