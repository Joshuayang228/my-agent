/**
 * 由对话页审批模式推导「有效沙箱」。
 *
 * 背景：沙箱主入口是 Chat 输入区审批菜单（executionMode），不是设置页全局项。
 * 设计意图：confirm-all / auto → 工作区写入；full-access → 放开路径限制。
 * 关键约束：工具层必须用本函数结果，禁止再只读 settings.sandboxMode 当真相。
 */

import type { ExecutionMode, ToolContext } from '../../../src/shared/types'
import type { SandboxMode } from './policy'
import * as settings from '../storage/settings-store'

export const EFFECTIVE_SANDBOX_BY_EXECUTION_MODE: Readonly<Record<ExecutionMode, SandboxMode>> = {
  auto: 'workspace-write',
  'confirm-all': 'workspace-write',
  'plan-first': 'workspace-write',
  'full-access': 'full-access',
}

const VALID_SANDBOX_MODES = new Set<SandboxMode>(['read-only', 'workspace-write', 'full-access'])

/**
 * @param executionMode 对话页审批模式（settings.executionMode / Loop 注入值）
 * @returns 工具真正用来拦写入 / 命令的沙箱档
 */
export function resolveEffectiveSandbox(executionMode: string | undefined): SandboxMode {
  if (executionMode && Object.prototype.hasOwnProperty.call(EFFECTIVE_SANDBOX_BY_EXECUTION_MODE, executionMode)) {
    return EFFECTIVE_SANDBOX_BY_EXECUTION_MODE[executionMode as ExecutionMode]
  }
  return 'workspace-write'
}

/**
 * 工具层唯一沙箱解析入口（单源执行权限）。
 *
 * 背景：Agent Loop 按会话/子 Agent 级 effectiveExecutionMode 判权，若工具直接读全局 Settings，
 * 会导致子 Agent 或降级会话权限收紧后仍被全局 full-access 绕过。
 * 设计意图：优先消费 ToolContext 中的作用域权限（readOnly → sandboxMode → executionMode），
 * 仅在脱离 Loop 的独立调用且未提供作用域字段时回退到全局 Settings。
 * 关键约束：electron/main/tools/ 内所有工具与 ToolRegistry 必须通过本函数获取沙箱，禁止直接调用 loadEffectiveSandbox()。
 */
export async function resolveToolSandboxMode(
  ctx?: Pick<ToolContext, 'sandboxMode' | 'executionMode' | 'readOnly'>,
): Promise<SandboxMode> {
  if (ctx?.readOnly === true) return 'read-only'
  if (ctx?.sandboxMode && VALID_SANDBOX_MODES.has(ctx.sandboxMode)) {
    return ctx.sandboxMode
  }
  if (ctx?.executionMode !== undefined) {
    return resolveEffectiveSandbox(ctx.executionMode)
  }
  return loadEffectiveSandbox()
}

/** 仅限非 Agent Loop 场景（如交互式终端 IPC 或脱离作用域的默认配置读取）使用 */
export async function loadEffectiveSandbox(): Promise<SandboxMode> {
  const executionMode = await settings.getSetting('executionMode')
  return resolveEffectiveSandbox(executionMode)
}
