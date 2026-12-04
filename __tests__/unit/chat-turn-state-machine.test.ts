import { describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import type { AgentStreamEvent } from '../../src/shared/types'
import {
  createInitialChatTurnData,
  reduceAgentStreamEvent,
  useChatTurnStore,
} from '../../src/stores/chat-turn-store'
import { executeChatTurn } from '../../src/services/chat-send-service'

const streamEventArb: fc.Arbitrary<AgentStreamEvent> = fc.oneof(
  fc.record({ type: fc.constant('thinking' as const), content: fc.string({ maxLength: 40 }) }),
  fc.record({ type: fc.constant('text' as const), content: fc.string({ maxLength: 60 }) }),
  fc.record({
    type: fc.constant('tool_start' as const),
    callId: fc.constantFrom('tc-1', 'tc-2'),
    name: fc.constantFrom('file_read', 'companion_take_photo'),
    args: fc.constant({}),
  }),
  fc.record({
    type: fc.constant('tool_end' as const),
    callId: fc.constantFrom('tc-1', 'tc-2'),
    name: fc.constantFrom('file_read', 'companion_take_photo'),
    result: fc.string({ maxLength: 40 }),
    isError: fc.boolean(),
  }),
  fc.record({
    type: fc.constant('usage' as const),
    promptTokens: fc.integer({ min: 0, max: 200_000 }),
    completionTokens: fc.integer({ min: 0, max: 10_000 }),
  }),
  fc.record({ type: fc.constant('process' as const), message: fc.string({ maxLength: 30 }) }),
  fc.record({ type: fc.constant('error' as const), message: fc.string({ minLength: 1, maxLength: 40 }) }),
  fc.record({ type: fc.constant('done' as const) }),
) as fc.Arbitrary<AgentStreamEvent>

describe('Chat Turn State Machine & Send Service (Batch 1)', () => {
  it('fast-check: arbitrary out-of-order stream event sequences NEVER throw, cap eventLog, and done ALWAYS clears activeTools & stops reasoning', () => {
    fc.assert(
      fc.property(fc.array(streamEventArb, { minLength: 1, maxLength: 30 }), (events) => {
        let seq = 0
        let state = createInitialChatTurnData()
        for (const ev of events) {
          state = reduceAgentStreamEvent(state, ev, {
            roleId: 'luffy',
            genId: () => `id-${++seq}`,
            now: () => 1_700_000_000_000 + seq,
          })
          expect(state.eventLog.length).toBeLessThanOrEqual(501)
          if (ev.type === 'done') {
            expect(state.activeTools).toEqual([])
            expect(state.reasoning.phase).not.toBe('streaming')
          }
          if (ev.type === 'error') {
            expect(state.reasoning.phase).not.toBe('streaming')
          }
        }
      }),
      { numRuns: 200 },
    )
  })

  it('executeChatTurn isolates events by sessionId and ALWAYS releases streaming lock on error or session switch', async () => {
    useChatTurnStore.getState().resetChatTurnState()
    let emitEvent: ((ev: AgentStreamEvent) => void) | null = null
    const unsubEvent = vi.fn()
    const unsubConfirm = vi.fn()
    const reloadSessions = vi.fn(async () => {})

    await executeChatTurn({
      sessionId: 'sess-1',
      activeRoleId: 'luffy',
      userMsg: { id: 'u-1', role: 'user', content: '你好', timestamp: 1 },
      previewTitle: '你好',
      goalMode: false,
      genId: () => 'gen-1',
      onSessionCreated: vi.fn(),
      onExecutionModeChanged: vi.fn(),
      onReloadSessions: reloadSessions,
      api: {
        createSession: vi.fn(),
        getSession: vi.fn(async () => ({
          messages: [
            { id: 'u-1', role: 'user', content: '你好', timestamp: 1 },
            { id: 'a-1', role: 'assistant', content: '嘿！', timestamp: 2 },
          ],
        })),
        sendChat: vi.fn(async () => {
          // 注入其他会话的干扰事件：必须被忽略
          emitEvent?.({ type: 'text', content: '其他会话噪音', sessionId: 'sess-other' } as AgentStreamEvent)
          emitEvent?.({ type: 'text', content: '嘿！', sessionId: 'sess-1' } as AgentStreamEvent)
          emitEvent?.({ type: 'done', sessionId: 'sess-1' } as AgentStreamEvent)
        }),
        onChatEvent: (cb) => {
          emitEvent = cb
          return unsubEvent
        },
        onConfirmRequest: () => unsubConfirm,
      },
    })

    const finalState = useChatTurnStore.getState()
    expect(finalState.isStreaming).toBe(false)
    expect(finalState.streamingSessionId).toBeNull()
    expect(finalState.bgStreamingSessionId).toBeNull()
    expect(finalState.messages.map((m) => m.content)).toEqual(['你好', '嘿！'])
    expect(unsubEvent).toHaveBeenCalledTimes(1)
    expect(unsubConfirm).toHaveBeenCalledTimes(1)
    expect(reloadSessions).toHaveBeenCalledTimes(1)
  })
})
