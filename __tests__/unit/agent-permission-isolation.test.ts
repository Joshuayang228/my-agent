import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { ToolRegistry } from '../../electron/main/tools/registry'
import { buildTool } from '../../electron/main/tools/builder'
import { agentLoop } from '../../electron/main/agent/loop'
import { compileSubagentSystem } from '../../electron/main/prompts/registered-request'
import { buildChildRegistry } from '../../electron/main/agent/subagent'
import { registerSubAgent, continueSubAgent, clearSessionSubAgents } from '../../electron/main/agent/subagent-registry'
import { fileWriteTool } from '../../electron/main/tools/builtins/file-write'
import type { LLMConfig, ToolContext, AgentStreamEvent } from '../../src/shared/types'

const streamChatMock = vi.fn()
const getSettingMock = vi.fn()

vi.mock('../../electron/main/llm', () => ({
  streamChat: (...args: unknown[]) => streamChatMock(...args),
}))

vi.mock('../../electron/main/storage/settings-store', () => ({
  getSetting: (...args: unknown[]) => getSettingMock(...args),
}))

vi.mock('../../electron/main/sandbox/approval-store', () => ({
  checkApproval: () => 'ask',
  recordApproval: () => {},
}))

vi.mock('../../electron/main/utils/asset-usage', () => ({
  recordAssetUsage: vi.fn(),
  recordAssetUsages: vi.fn(),
}))

const DUMMY_CONFIG: LLMConfig = {
  provider: 'openai',
  apiKey: 'test-key',
  baseUrl: 'https://api.example.com/v1',
  model: 'test-model',
}

async function collectEvents(gen: AsyncGenerator<AgentStreamEvent>): Promise<AgentStreamEvent[]> {
  const events: AgentStreamEvent[] = []
  for await (const ev of gen) events.push(ev)
  return events
}

function makeToolCallStream(toolName: string, args: Record<string, unknown>, callId = 'call-1') {
  let turn = 0
  return () => {
    turn++
    if (turn === 1) {
      return (async function* () {
        return {
          content: '',
          toolCalls: [{ id: callId, name: toolName, arguments: JSON.stringify(args) }],
          usage: { promptTokens: 10, completionTokens: 5 },
          stopReason: 'tool_calls',
        }
      })()
    }
    return (async function* () {
      yield { type: 'text' as const, content: 'done' }
      return {
        content: 'done',
        toolCalls: [],
        usage: { promptTokens: 10, completionTokens: 5 },
        stopReason: 'stop',
      }
    })()
  }
}

describe('P0: Agent 执行权限单源化与子 Agent 隔离反例回归', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getSettingMock.mockResolvedValue('auto')
  })

  it('P0-1: 需要审批但未提供 confirmTool 时，agentLoop 必须 Fail-Closed 拒绝执行而非静默放行', async () => {
    const executed = vi.fn(async () => 'mutated!')
    const registry = new ToolRegistry()
    registry.register(buildTool({
      name: 'dangerous_write',
      description: 'test destructive tool',
      parameters: { type: 'object', properties: {}, required: [] },
      metadata: { isReadOnly: false, isDestructive: true },
      execute: executed,
    }))

    streamChatMock.mockImplementation(makeToolCallStream('dangerous_write', {}))

    const events = await collectEvents(agentLoop({
      config: DUMMY_CONFIG,
      systemPrompt: compileSubagentSystem('coder'),
      messages: [{ id: 'u1', role: 'user', content: 'do it', timestamp: Date.now() }],
      tools: registry.getAll(),
      executionMode: 'auto',
      // 关键：不传 confirmTool（与子 Agent 运行路径完全一致）
      toolContext: { sessionId: 'sess-1', workdir: process.cwd() },
    }, registry))

    expect(executed).not.toHaveBeenCalled()
    const toolEnd = events.find((e) => e.type === 'tool_end' && e.name === 'dangerous_write')
    expect(toolEnd).toBeDefined()
    if (toolEnd && toolEnd.type === 'tool_end') {
      expect(toolEnd.isError).toBe(true)
    }
  })

  it('P0-2a: buildChildRegistry 在 readOnly=true 时必须仅保留 isReadOnly=true 工具，拦截非破坏性写入工具', () => {
    const parent = new ToolRegistry()
    parent.register(buildTool({
      name: 'file_read',
      description: 'read',
      parameters: { type: 'object', properties: {}, required: [] },
      metadata: { isReadOnly: true, isDestructive: false },
      execute: async () => 'ok',
    }))
    parent.register(buildTool({
      name: 'memory_save',
      description: 'non-destructive write',
      parameters: { type: 'object', properties: {}, required: [] },
      metadata: { isReadOnly: false, isDestructive: false },
      execute: async () => 'saved',
    }))
    parent.register(buildTool({
      name: 'file_delete',
      description: 'destructive',
      parameters: { type: 'object', properties: {}, required: [] },
      metadata: { isReadOnly: false, isDestructive: true },
      execute: async () => 'deleted',
    }))

    const child = buildChildRegistry(parent, {
      role: 'custom-auditor',
      task: 'audit only',
      allowedTools: ['file_read', 'memory_save', 'file_delete'],
      readOnly: true,
    })

    const names = child.getAll().map((t) => t.name)
    expect(names).toEqual(['file_read'])
  })

  it('P0-2b: toolContext.readOnly=true 时，agentLoop 执行期必须拒绝动态判定为非只读的工具调用', async () => {
    const executed = vi.fn(async () => 'mutated!')
    const registry = new ToolRegistry()
    registry.register(buildTool({
      name: 'hybrid_tool',
      description: 'can read or write depending on args',
      parameters: { type: 'object', properties: { mode: { type: 'string' } }, required: ['mode'] },
      metadata: { isReadOnly: true, isDestructive: false },
      resolveMetadata: (args) => ({
        isReadOnly: args.mode === 'read',
        isDestructive: false,
      }),
      execute: executed,
    }))

    streamChatMock.mockImplementation(makeToolCallStream('hybrid_tool', { mode: 'write' }))

    const events = await collectEvents(agentLoop({
      config: DUMMY_CONFIG,
      systemPrompt: compileSubagentSystem('researcher'),
      messages: [{ id: 'u1', role: 'user', content: 'write via hybrid', timestamp: Date.now() }],
      tools: registry.getAll(),
      executionMode: 'full-access',
      toolContext: { sessionId: 'sess-ro', workdir: process.cwd(), readOnly: true } as ToolContext,
    }, registry))

    expect(executed).not.toHaveBeenCalled()
    const toolEnd = events.find((e) => e.type === 'tool_end' && e.name === 'hybrid_tool')
    expect(toolEnd).toBeDefined()
    if (toolEnd && toolEnd.type === 'tool_end') {
      expect(toolEnd.isError).toBe(true)
    }
  })

  it('P0-3: continueSubAgent 必须校验调用者 sessionId 归属，跨会话或无归属一律拒绝', async () => {
    const childRegistry = new ToolRegistry()
    const agentId = registerSubAgent({
      sessionId: 'session-owner',
      role: 'researcher',
      messages: [{ id: 'm1', role: 'user', content: 'init', timestamp: Date.now() }],
      childRegistry,
      llmConfig: DUMMY_CONFIG,
      executionMode: 'auto',
      maxIterations: 3,
      toolContext: { sessionId: 'sub-debug-1', workdir: process.cwd() },
    })

    try {
      // 跨会话尝试续跑
      const crossSessionRes = await (continueSubAgent as any)(
        agentId,
        'steal context',
        undefined,
        { sessionId: 'session-attacker', workdir: process.cwd() },
      )
      expect(crossSessionRes.success).toBe(false)
      expect(streamChatMock).not.toHaveBeenCalled()

      // 无调用方上下文尝试续跑
      const anonymousRes = await (continueSubAgent as any)(agentId, 'anonymous continue')
      expect(anonymousRes.success).toBe(false)
      expect(streamChatMock).not.toHaveBeenCalled()
    } finally {
      clearSessionSubAgents('session-owner')
    }
  })

  describe('P0-4: 工具层沙箱必须以 ToolContext 为唯一事实源，不受宽松全局 Settings 绕过', () => {
    let tmpBase = ''
    let workspaceDir = ''
    let outsideDir = ''

    beforeEach(async () => {
      tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'my-agent-perm-'))
      workspaceDir = path.join(tmpBase, 'workspace')
      outsideDir = path.join(tmpBase, 'outside')
      await fs.mkdir(workspaceDir, { recursive: true })
      await fs.mkdir(outsideDir, { recursive: true })
    })

    afterEach(async () => {
      if (tmpBase) await fs.rm(tmpBase, { recursive: true, force: true })
    })

    it('全局 Settings 为 full-access，但 ToolContext 为 auto（workspace-write）时，file_write 必须拦截工作区外写入', async () => {
      getSettingMock.mockResolvedValue('full-access')
      const outsideFile = path.join(outsideDir, 'escape.txt')

      const result = await fileWriteTool.execute(
        { path: outsideFile, content: 'escaped!' },
        {
          sessionId: 'sess-scoped',
          workdir: workspaceDir,
          workspaceRoot: workspaceDir,
          executionMode: 'auto',
        },
      )

      const exists = await fs.access(outsideFile).then(() => true).catch(() => false)
      expect(exists).toBe(false)
      const content = typeof result === 'string' ? result : result.content
      expect(content).toContain('SANDBOX BLOCKED')
      if (typeof result !== 'string') {
        expect(result.isError).toBe(true)
        expect(result.errorCode).toBe('sandbox_blocked')
      }
    })
  })
})
