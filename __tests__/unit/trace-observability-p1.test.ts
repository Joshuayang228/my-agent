import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileAgentRequest, compileEvalSystem, compileTitleRequest } from '../../electron/main/prompts/registered-request'
import type { AgentStreamEvent, ChatMessage, LLMConfig } from '../../src/shared/types'

vi.mock('../../electron/main/utils/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
  sanitizeLogData: (value: unknown) => value,
}))

vi.mock('../../electron/main/llm/provider-router', () => ({
  detectProvider: vi.fn().mockReturnValue('openai'),
  buildAnthropicBody: vi.fn(),
}))

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

import { streamChat } from '../../electron/main/llm/index'
import { getTraceContext, runWithTraceContext } from '../../electron/main/utils/trace-context'
import { getRecentSpans, setLLMTraceSink, startSpan, type LLMTraceResponse } from '../../electron/main/utils/tracer'

function compileEvalFixture(messages: ChatMessage[]) {
  const systemPrompt = compileEvalSystem('Trace 观测测试')
  return compileAgentRequest({
    systemPrompt,
    messages: [{ id: 'system', role: 'system', content: systemPrompt.text, timestamp: 0 }, ...messages],
    deniedTools: [],
    deniedCommands: [],
  })
}

function makeSSEResponse(chunks: string[]) {
  const lines = chunks.map(content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`)
  lines.push(`data: ${JSON.stringify({ usage: { prompt_tokens: 20, completion_tokens: 10 } })}`)
  lines.push('data: [DONE]')
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(lines.join('\n') + '\n'))
      controller.close()
    },
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

const testConfig: LLMConfig = {
  apiKey: 'test-key',
  baseUrl: 'http://primary',
  model: 'deepseek-flash',
}

describe('Trace 可观测性 P1 增强', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    setLLMTraceSink()
  })

  it('无 parentSpanId 且存在 interactionSpanId 时，streamChat 自动挂载因果 links 并记录首字耗时', async () => {
    const endedResponses: Array<{ spanId: string; response: LLMTraceResponse }> = []
    setLLMTraceSink({
      onLLMStart: () => {},
      onLLMEnd: (spanId, response) => {
        endedResponses.push({ spanId, response })
      },
    })
    mockFetch.mockResolvedValueOnce(makeSSEResponse(['你好', '世界']))

    const rootSpan = startSpan('chat', 'main', 'interaction', undefined, { sessionId: 'sess-p1' })
    const events: AgentStreamEvent[] = []
    await runWithTraceContext({ sessionId: 'sess-p1', interactionSpanId: rootSpan.id }, async () => {
      const gen = streamChat({
        config: testConfig,
        request: compileTitleRequest('你好', '你好呀'),
        caller: 'title',
      })
      for await (const ev of gen) {
        events.push(ev)
      }
    })
    rootSpan.end('ok')

    const llmSpan = getRecentSpans(20).find(
      span => span.type === 'llm_request' && span.attributes.rawCaller === 'title',
    )
    expect(llmSpan).toBeDefined()
    expect(llmSpan?.parentId).toBeUndefined()
    expect(llmSpan?.links).toEqual([rootSpan.id])
    expect(typeof llmSpan?.attributes.firstTokenMs).toBe('number')
    expect((llmSpan?.attributes.firstTokenMs as number)).toBeGreaterThanOrEqual(0)

    const sinkEnd = endedResponses.find(item => item.spanId === llmSpan?.id)
    expect(sinkEnd?.response.firstTokenMs).toBe(llmSpan?.attributes.firstTokenMs)
    expect(events.some(ev => ev.type === 'text')).toBe(true)
  })

  it('已传 parentSpanId 的主调用不重复挂载异步 links', async () => {
    mockFetch.mockResolvedValueOnce(makeSSEResponse(['ok']))
    const rootSpan = startSpan('chat', 'main', 'interaction', undefined, { sessionId: 'sess-p2' })

    await runWithTraceContext({ sessionId: 'sess-p2', interactionSpanId: rootSpan.id }, async () => {
      expect(getTraceContext().interactionSpanId).toBe(rootSpan.id)
      const gen = streamChat({
        config: testConfig,
        request: compileEvalFixture([{ id: 'u2', role: 'user', content: 'hi', timestamp: 2 }]),
        caller: 'eval-agent',
        parentSpanId: rootSpan.id,
      })
      for await (const _ev of gen) {
        // consume stream
      }
    })
    rootSpan.end('ok')

    const llmSpan = getRecentSpans(20).find(
      span => span.type === 'llm_request' && span.parentId === rootSpan.id,
    )
    expect(llmSpan).toBeDefined()
    expect(llmSpan?.links).toBeUndefined()
  })

  it('通过 TraceContext.parentSpanId 自动将生活事件/后台任务子模型调用挂载到父 Span 下，且润色不再误归为 memory', async () => {
    mockFetch.mockResolvedValueOnce(makeSSEResponse(['润色文案']))
    const parentSpan = startSpan('生活事件发布', 'system', 'interaction', undefined, {
      roleId: 'luffy',
      operation: 'life_projection',
    })

    await runWithTraceContext({ roleId: 'luffy', parentSpanId: parentSpan.id }, async () => {
      const gen = streamChat({
        config: testConfig,
        request: compileTitleRequest('出门买菜', '买完回来啦'),
        caller: 'title',
      })
      for await (const _ev of gen) {
        // consume stream
      }
    })
    parentSpan.end('ok')

    const childSpan = getRecentSpans(20).find(
      span => span.type === 'llm_request' && span.parentId === parentSpan.id,
    )
    expect(childSpan).toBeDefined()
    expect(childSpan?.links).toBeUndefined()

    // 验证 moment-polish 不再被归类为 memory（会退回 system，避免标题显示「记忆处理」）
    mockFetch.mockResolvedValueOnce(makeSSEResponse(['动态']))
    const lifeSpan = startSpan('生活事件发布', 'system', 'interaction', undefined, { operation: 'life_projection' })
    const registered = (await import('../../electron/main/prompts/registered-request'))
    const req = registered.compilePlaygroundRequest({ userPrompt: 'test' })
    await runWithTraceContext({ parentSpanId: lifeSpan.id }, async () => {
      const gen = streamChat({
        config: testConfig,
        request: req,
        caller: 'playground',
      })
      for await (const _ev of gen) {
        // consume stream
      }
    })
    lifeSpan.end('ok')
    const pgChild = getRecentSpans(20).find(
      span => span.type === 'llm_request' && span.parentId === lifeSpan.id,
    )
    expect(pgChild?.caller).toBe('system')
  })

  it('extractOpenAICacheTokens 兼容提取 OpenAI、DeepSeek 与代理透传的缓存读写 Token', async () => {
    const { extractOpenAICacheTokens } = await import('../../electron/main/llm')
    expect(extractOpenAICacheTokens({
      prompt_tokens: 1000,
      prompt_tokens_details: { cached_tokens: 640 },
    })).toEqual({ cacheReadTokens: 640 })

    expect(extractOpenAICacheTokens({
      prompt_tokens: 1000,
      prompt_cache_hit_tokens: 512,
    })).toEqual({ cacheReadTokens: 512 })

    expect(extractOpenAICacheTokens({
      cache_read_input_tokens: 300,
      cache_creation_input_tokens: 120,
    })).toEqual({ cacheReadTokens: 300, cacheCreationTokens: 120 })

    expect(extractOpenAICacheTokens({ prompt_tokens: 1000 })).toEqual({})
  })
})
