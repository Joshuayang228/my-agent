/**
 * continue_task 工具 — 对已有子 Agent 追加消息续跑（Coordinator continue 机制）。
 *
 * 对应 CC 的 SendMessage：不新建子 Agent，而是继续已有实例的上下文。
 * 场景：研究子 Agent 跑完→父 Agent 综合→给同一个子 Agent 下达实现指令（它已有研究上下文）。
 *
 * Alice Ch.6 continue vs spawn 判据：
 * - 上下文重叠高（研究者已读过要改的文件）→ continue
 * - 上下文重叠低（全新方向 / 验证者不该带实现假设）→ 新 delegate_task
 */
import { buildTool } from '../builder'
import { getSubAgentExecutor } from '../subagent-executor'

const MAX_AGENT_ID_LENGTH = 200
const MAX_CONTINUE_MESSAGE_LENGTH = 100_000

export const continueTaskTool = buildTool({
  name: 'continue_task',
  description: "向已有子代理发送后续消息并沿用其上一次运行的上下文继续执行。\n\n适用场景：\n- 新任务直接承接该子代理刚研究过的文件或错误上下文\n- 修正失败结果，或在研究完成后下发具体实现指令\n\n不适用场景（应新建 delegate_task）：\n- 新任务与旧上下文无关，或需要不受旧假设影响的全新视角\n- 首次方向完全错误，继续沿用会污染重试\n\n重要：后续消息必须自包含，提供所需文件路径、行号与具体指令；子代理能看到自己的历史，但看不到当前用户对话。",
  parameters: {
    type: 'object',
    properties: {
      agent_id: {
        type: 'string',
        description: "上一次 delegate_task 调用返回的 Agent ID。",
      },
      message: {
        type: 'string',
        description: "发送给子 Agent 的后续消息或指令；必须具体且自包含。",
      },
    },
    required: ['agent_id', 'message'],
  },
  metadata: {
    // 已有子 Agent 可能持有编辑或 Shell 工具，无法仅凭 agent_id 证明只读，必须 fail-closed。
    isReadOnly: false,
    isDestructive: true,
    isConcurrencySafe: false,
    longRunning: true,  // continue 也跑完整子 Agent 循环，跳过 30s 超时
  },
  execute: async (args, toolContext) => {
    if (typeof args.agent_id !== 'string' || !args.agent_id.trim() || args.agent_id.length > MAX_AGENT_ID_LENGTH) return '[错误] agent_id 无效或过长'
    if (typeof args.message !== 'string' || !args.message.trim() || args.message.length > MAX_CONTINUE_MESSAGE_LENGTH) return '[错误] message 为空或过长'
    const agentId = args.agent_id
    const message = args.message

    const result = await getSubAgentExecutor().continue(
      agentId,
      message,
      toolContext?.signal,
      toolContext
        ? {
            sessionId: toolContext.sessionId,
            executionMode: toolContext.executionMode,
            parentSpanId: toolContext.parentSpanId,
            readOnly: toolContext.readOnly,
          }
        : undefined,
    )

    const header = result.success ? '✅ 子 Agent 已继续执行' : '❌ 子 Agent 继续执行失败'
    const meta = result.toolsUsed.length > 0
      ? `\n使用工具：${result.toolsUsed.join(', ')}（${result.iterations} 次迭代）`
      : ''

    return `${header}${meta}\nAgent ID：${agentId}\n\n${result.content}`
  },
})
