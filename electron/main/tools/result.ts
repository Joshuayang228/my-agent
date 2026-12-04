/**
 * 统一工具结果协议构造与归一化工具。
 *
 * 背景：历史内置工具常在参数校验、沙箱拦截或执行失败时返回裸字符串（如“写入文件失败…”、“错误：…”），
 * ToolRegistry 直接包装成 `{ content }`（isError 未置 true），导致 Agent Loop、Debug 与 Eval 把失败误算为成功。
 * 设计意图：提供显式结构化构造器 `toolOk` / `toolError`，同时在 `ToolRegistry` 出口做统一归一化兜底，
 * 确保任意工具（内置、MCP、Capability、子 Agent）的失败返回都带有结构化 `isError: true` 与 `errorCode`。
 * 关键约束：显式声明 `isError: false` 的结构化结果不作覆盖；只对未标记 `isError` 的错误前缀做精准识别。
 */

import type { ToolErrorCode, ToolOutput } from '../../../src/shared/types'

export function toolOk(
  content: string,
  extra?: Omit<ToolOutput, 'content' | 'isError' | 'errorCode'>,
): ToolOutput {
  return { ...extra, content, isError: false }
}

export function toolError(content: string, errorCode: ToolErrorCode = 'execution_failed'): ToolOutput {
  return { content, isError: true, errorCode }
}

const INVALID_ARGS_HINT = /(必须提供|无效|过长|为空|必须是|缺少必要参数|不是有效\s*JSON|无法确定目标文件)/

export function inferToolErrorCode(content: string): ToolErrorCode {
  const trimmed = content.trim()
  if (trimmed.startsWith('[SANDBOX BLOCKED]') || trimmed.startsWith('[沙箱已阻止]')) {
    return 'sandbox_blocked'
  }
  if (trimmed.startsWith('[权限已拒绝]') || trimmed.startsWith('[需要确认]')) {
    return 'permission_denied'
  }
  if (/已取消/.test(trimmed)) {
    return 'cancelled'
  }
  if (/超时/.test(trimmed)) {
    return 'timeout'
  }
  if (INVALID_ARGS_HINT.test(trimmed)) {
    return 'invalid_args'
  }
  return 'execution_failed'
}

const LEGACY_ERROR_PREFIXES = [
  '[SANDBOX BLOCKED]',
  '[沙箱已阻止]',
  '[权限已拒绝]',
  '[需要确认]',
  '错误：',
  '[错误]',
  '❌ ',
  '写入文件失败',
  '编辑文件失败',
  '读取文件失败',
  '删除文件失败',
  '获取 URL 失败',
  'Error:',
]

function isLegacyErrorString(content: string): boolean {
  const trimmed = content.trim()
  if (!trimmed) return false
  return LEGACY_ERROR_PREFIXES.some((prefix) => trimmed.startsWith(prefix))
}

export function normalizeToolOutput(output: string | ToolOutput): ToolOutput {
  if (typeof output === 'string') {
    if (isLegacyErrorString(output)) {
      return { content: output, isError: true, errorCode: inferToolErrorCode(output) }
    }
    return { content: output }
  }
  if (output.isError === true) {
    return output.errorCode ? output : { ...output, errorCode: inferToolErrorCode(output.content) }
  }
  if (output.isError === false) {
    return output
  }
  if (isLegacyErrorString(output.content)) {
    return { ...output, isError: true, errorCode: output.errorCode ?? inferToolErrorCode(output.content) }
  }
  return output
}
