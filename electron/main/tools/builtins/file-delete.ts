/**
 * File Delete Tool — 安全删除文件/目录（强制走回收站）
 *
 * 设计原则（对齐 lingxi audit_lite.py + Anthropic 安全准则）：
 * 1. 所有删除操作默认走回收站（trash），可恢复
 * 2. 仅白名单路径允许永久删除（临时文件、node_modules、构建产物、缓存等；.git 永不允许删除）
 * 3. 删除前统一经过有效沙箱与工作区路径守卫，用户确认不能绕过路径边界
 * 4. 运行时审计：记录删除操作日志（谁、何时、删了什么、是否可恢复）
 */

import { buildTool } from '../builder'
import { shell } from 'electron'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { createLogger, hashForLog } from '../../utils/logger'
import { checkFileWriteSandbox, resolveToolFilePath } from '../../sandbox/file-path-guard'
import { resolveToolSandboxMode } from '../../sandbox/effective-sandbox'
import { getWorkspaceRoot } from '../../workspace/workspace-root'
import { PERMISSION_SANDBOX_ASSET_KEYS } from '../../sandbox/asset-keys'
import type { ToolContext } from '../../../../src/shared/types'

const log = createLogger('FileDelete')
const MAX_PATH_LENGTH = 4_096

/**
 * 永久删除白名单（可绕过回收站直接删除的路径模式）
 * 参考 lingxi audit_lite.py SAFE_DELETE_PATTERNS
 */
const PERMANENT_DELETE_WHITELIST = [
  'node_modules',
  '__pycache__',
  '.pytest_cache',
  '.venv',
  'venv',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '.nyc_output',
  'tmp',
  'temp',
  '.cache',
  '.DS_Store',
  'Thumbs.db',
]

/**
 * 判断目标是否命中工作区内部的永久删除白名单。
 *
 * 背景：Linux 工作区常位于 `/tmp`；若扫描绝对路径的所有祖先段，整个项目都会因系统 `/tmp` 被误判为可永久删除。
 * 设计意图：只检查相对工作区的路径段；`node_modules`、`__pycache__` 等项目内产物仍可永久清理，工作区外路径由沙箱先行拒绝。
 * 关键约束：目标等于工作区根、越出工作区或路径只在系统祖先目录命中白名单时，一律不视为永久删除白名单。
 */
export function isWhitelistedForPermanentDelete(filePath: string, workspaceRoot?: string): boolean {
  const resolvedTarget = path.resolve(filePath)
  let candidatePath = resolvedTarget
  if (workspaceRoot) {
    const resolvedRoot = path.resolve(workspaceRoot)
    const relativePath = path.relative(resolvedRoot, resolvedTarget)
    if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
      return false
    }
    candidatePath = relativePath
  }

  const segments = path.normalize(candidatePath)
    .split(path.sep)
    .filter(Boolean)
    .map((segment) => segment.toLowerCase())
  const whitelist = new Set(PERMANENT_DELETE_WHITELIST.map((pattern) => pattern.toLowerCase()))
  return segments.some((segment) => whitelist.has(segment))
}


/**
 * 永久安全边界：即使 full-access 也不允许工具删除文件系统根、当前工作区根或 .git。
 * 用户如确需销毁整个项目/仓库，应在产品外完成，避免模型误判造成不可逆数据损失。
 */
export function isBypassImmuneDeleteTarget(filePath: string, workspaceRoot?: string): boolean {
  const resolved = path.resolve(filePath)
  if (resolved === path.parse(resolved).root) return true
  if (workspaceRoot && resolved === path.resolve(workspaceRoot)) return true
  return resolved.split(path.sep).some((segment) => segment.toLowerCase() === '.git')
}

export const fileDeleteTool = buildTool({
  name: 'file_delete',
  description: "通过移动到系统回收站，安全删除文件或目录。\n\n主要特性：\n- 默认安全：除非路径命中白名单，否则所有删除都会进入回收站并可恢复\n- 白名单路径：沙箱允许时，临时文件、构建产物和缓存可永久删除，例如 node_modules、__pycache__、tmp、dist、build、.cache\n- 审计记录：所有删除操作都会记录，供安全复查\n\n适用场景：\n- 删除已废弃的文件或目录\n- 清理生成文件\n- 用户确认后删除其创建的内容\n\n不适用场景：\n- 文件以后可能仍有用，应改为归档而不是删除\n- 清理大型目录，可使用 shell_exec 配合精确模式提高效率\n\n安全规则：\n- workspace-write 只允许删除当前工作区内且不含受保护段的路径；read-only 一律阻止删除\n- 任何模式下均禁止删除文件系统根、当前工作区根或 .git 目录\n- 非白名单路径进入回收站，用户可恢复\n- 白名单中的构建产物等路径在沙箱允许时永久删除；受保护路径仍需 full-access\n- 操作会记录时间和恢复状态。",
  parameters: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: "要删除的文件或目录路径，可以是绝对路径或相对工作区路径。",
      },
    },
    required: ['path'],
  },
  metadata: {
    isDestructive: true,
  },
  execute: async (args, ctx?: ToolContext) => {
    if (typeof args.path !== 'string' || !args.path.trim()) return '错误：必须提供路径'
    if (args.path.length > MAX_PATH_LENGTH) return '错误：路径过长'
    const targetPath = args.path

    const mode = await resolveToolSandboxMode(ctx)
    const workspaceRoot = ctx?.workdir?.trim() || getWorkspaceRoot()
    const absolutePath = resolveToolFilePath(targetPath, workspaceRoot)
    if (isBypassImmuneDeleteTarget(absolutePath, workspaceRoot)) {
      log.warn('Bypass-immune delete target blocked', { pathHash: hashForLog(absolutePath) })
      return '错误：为防止不可逆数据损失，不能删除文件系统根、当前工作区根或 .git。'
    }
    const blocked = checkFileWriteSandbox(absolutePath, mode, workspaceRoot, { action: '删除' })
    ctx?.assetUsageReporter?.({
      assetKey: PERMISSION_SANDBOX_ASSET_KEYS.pathBoundaries,
      relation: 'used', usageKind: 'permission-decision', status: blocked ? 'blocked' : 'success',
      metadata: { toolName: 'file_delete', sandboxMode: mode, decision: blocked ? 'deny' : 'allow' },
    })
    if (blocked) {
      log.warn('File delete blocked by sandbox', { mode })
      return blocked
    }

    // 先过路径守卫再探测存在性，避免从工作区外路径泄露文件存在信息。
    try {
      await fs.access(absolutePath)
    } catch {
      return '错误：目标路径不存在或不可访问'
    }

    // 检查是否在白名单中
    const isWhitelisted = isWhitelistedForPermanentDelete(absolutePath, workspaceRoot)
    const deleteMethod = isWhitelisted ? 'permanent' : 'trash'

    try {
      if (isWhitelisted) {
        // 白名单路径：永久删除
        const stat = await fs.stat(absolutePath)
        ctx?.signal?.throwIfAborted()
        if (stat.isDirectory()) {
          await fs.rm(absolutePath, { recursive: true, force: true })
        } else {
          await fs.unlink(absolutePath)
        }
        log.info('File permanently deleted (whitelisted)', { pathHash: hashForLog(absolutePath), isDirectory: stat.isDirectory() })
      } else {
        // 非白名单路径：移动到回收站
        ctx?.signal?.throwIfAborted()
        await shell.trashItem(absolutePath)
        log.info('File moved to trash (recoverable)', { pathHash: hashForLog(absolutePath) })
      }

      const recoveryNote = isWhitelisted ? '' : '（已移入回收站，可恢复）'
      return `删除成功： ${absolutePath}${recoveryNote}`

    } catch (error: unknown) {
      log.error('Delete failed', { pathHash: hashForLog(absolutePath), method: deleteMethod, errorType: error instanceof Error ? error.name : 'unknown' })
      return '删除失败，请检查路径权限或系统回收站状态。'
    }
  },
})
