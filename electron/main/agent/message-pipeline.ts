import type { ChatMessage } from '../../../src/shared/types'
import { createLogger } from '../utils/logger'

const log = createLogger('MessagePipeline')

/**
 * 修复孤儿 tool_call 配对 — 确保每个 assistant 的 toolCalls 都有对应的 tool result。
 *
 * 场景：应用崩溃在工具执行中途，导致 assistant(toolCalls) 已保存但 tool result 缺失。
 * 策略：为缺失的 tool result 补充占位消息，避免 LLM API 400 错误。
 */
export function sanitizeToolCallPairs(messages: ChatMessage[]): ChatMessage[] {
  const result: ChatMessage[] = []
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]
    result.push(msg)

    if (msg.role === 'assistant' && msg.toolCalls?.length) {
      // 只在当前 assistant 后面的连续 tool 段查找结果，不能用整段历史的
      // 全局 ID 集合，否则重复 callId 或迟到结果会误配到旧回合。
      const followingToolIds = new Set<string>()
      for (let j = i + 1; j < messages.length && messages[j].role === 'tool'; j++) {
        const toolCallId = messages[j].toolCallId
        if (toolCallId) followingToolIds.add(toolCallId)
      }
      const missingIds: string[] = []
      for (const tc of msg.toolCalls) {
        if (!followingToolIds.has(tc.id)) {
          missingIds.push(tc.id)
        }
      }

      if (missingIds.length > 0) {
        log.warn('Patching orphan tool_calls with placeholder results', {
          assistantMsgId: msg.id,
          missingCount: missingIds.length,
          missingIds,
        })

        for (const callId of missingIds) {
          const tc = msg.toolCalls.find(t => t.id === callId)
          result.push({
            id: `tool-patch-${callId}`,
            role: 'tool',
            content: `[工具执行被中断——${tc?.name ?? '未知工具'} 没有可用结果]`,
            timestamp: msg.timestamp,
            toolCallId: callId,
          })
        }
      }
    }
  }

  return result
}

/**
 * 移除孤儿 tool result — 仅保留紧跟在包含对应 toolCall.id 的 assistant 消息之后、且带有有效 toolCallId 的 tool 消息。
 */
export function removeOrphanToolResults(messages: ChatMessage[]): ChatMessage[] {
  const result: ChatMessage[] = []
  let activeCallIds: Set<string> | null = null

  for (const msg of messages) {
    if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      activeCallIds = new Set(msg.toolCalls.map(tc => tc.id))
      result.push(msg)
      continue
    }

    if (msg.role === 'tool') {
      if (!msg.toolCallId || !activeCallIds || !activeCallIds.has(msg.toolCallId)) {
        log.warn('Removing orphan tool result', { toolCallId: msg.toolCallId ?? '' })
        continue
      }
      result.push(msg)
      continue
    }

    activeCallIds = null
    result.push(msg)
  }

  return result
}

/**
 * 确保不存在连续相同 role（除 tool 外）的消息。
 * 某些 LLM API 不接受连续两条 assistant 消息。
 */
export function mergeConsecutiveRoles(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length === 0) return messages

  const result: ChatMessage[] = [messages[0]]

  for (let i = 1; i < messages.length; i++) {
    const prev = result[result.length - 1]
    const curr = messages[i]

    if (
      curr.role === prev.role &&
      curr.role !== 'tool' &&
      curr.role !== 'system' &&
      !curr.toolCalls?.length &&
      !prev.toolCalls?.length
    ) {
      log.debug('Merging consecutive messages', { role: curr.role, ids: [prev.id, curr.id] })
      const mergedImages = [...(prev.images ?? []), ...(curr.images ?? [])]
      result[result.length - 1] = {
        ...prev,
        content: prev.content + '\n' + curr.content,
        timestamp: curr.timestamp,
        ...(mergedImages.length > 0 ? { images: mergedImages } : {}),
      }
    } else {
      result.push(curr)
    }
  }

  return result
}

/**
 * 完整消息清洗管道 — 按顺序应用所有修复。
 *
 * 在将历史消息送入 Agent Loop 前调用。
 */
export function sanitizeMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length === 0) return messages

  let result = messages
  const originalCount = result.length

  result = sanitizeToolCallPairs(result)
  result = removeOrphanToolResults(result)
  result = mergeConsecutiveRoles(result)

  if (result.length !== originalCount) {
    log.info('Message pipeline applied', {
      before: originalCount,
      after: result.length,
      delta: result.length - originalCount,
    })
  }

  return result
}
