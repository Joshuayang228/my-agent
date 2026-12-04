import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import type { ChatMessage, LLMConfig, ToolCall } from '../../src/shared/types'

vi.mock('../../electron/main/sandbox/effective-sandbox', () => ({
  loadEffectiveSandbox: vi.fn(async () => 'workspace-write'),
  resolveToolSandboxMode: vi.fn(async () => 'workspace-write'),
}))

import { sanitizeMessages } from '../../electron/main/agent/message-pipeline'
import { compressContext, emergencyTruncate } from '../../electron/main/agent/context-manager'
import { buildOpenAICompatibleMessages } from '../../electron/main/llm/request-builders'
import { buildAnthropicBody, buildGeminiBody } from '../../electron/main/llm/provider-router'
import { streamChat } from '../../electron/main/llm/index'
import { compileAgentRequest, compileDefaultSystem, readRegisteredSystemText } from '../../electron/main/prompts/registered-request'
import { chunkText } from '../../electron/main/rag/index'
import { applyPatchTool } from '../../electron/main/tools/builtins/apply-patch'
import { checkFileReadSandbox, checkFileWriteSandbox, resolveToolFilePath } from '../../electron/main/sandbox/file-path-guard'
import { isBypassImmuneDeleteTarget } from '../../electron/main/tools/builtins/file-delete'

const dummyConfig: LLMConfig = {
  apiKey: 'fuzz-key',
  baseUrl: 'https://api.example.com',
  model: 'fuzz-model',
}

const toolCallIdArb = fc.constantFrom('c1', 'c2', 'c3', 'dup')

const toolCallArb: fc.Arbitrary<ToolCall> = fc.record({
  id: toolCallIdArb,
  name: fc.constantFrom('file_read', 'code_search', 'shell_exec'),
  arguments: fc.constantFrom('{}', '{"path":"a.ts"}', '', '{broken json'),
})

const chatMessageArb: fc.Arbitrary<ChatMessage> = fc.oneof(
  // user message (optionally with image)
  fc.record({
    id: fc.uuid(),
    role: fc.constant('user' as const),
    content: fc.string({ minLength: 0, maxLength: 60 }),
    timestamp: fc.integer({ min: 1, max: 1_000_000 }),
    images: fc.option(
      fc.array(
        fc.record({
          id: fc.uuid(),
          base64: fc.constant('iVBORw0KGgo='),
          mimeType: fc.constant('image/png'),
          sizeBytes: fc.constant(8),
        }),
        { minLength: 1, maxLength: 2 },
      ),
      { nil: undefined },
    ),
  }),
  // assistant message (with or without toolCalls)
  fc.record({
    id: fc.uuid(),
    role: fc.constant('assistant' as const),
    content: fc.string({ minLength: 0, maxLength: 60 }),
    timestamp: fc.integer({ min: 1, max: 1_000_000 }),
    toolCalls: fc.option(fc.array(toolCallArb, { minLength: 1, maxLength: 3 }), { nil: undefined }),
  }),
  // tool message (matched, orphan, or ID-less)
  fc.record({
    id: fc.uuid(),
    role: fc.constant('tool' as const),
    content: fc.string({ minLength: 0, maxLength: 80 }),
    timestamp: fc.integer({ min: 1, max: 1_000_000 }),
    toolCallId: fc.option(toolCallIdArb, { nil: undefined }),
  }),
)

function assertNoOrphanToolMessages(messages: ChatMessage[]): void {
  let activeCallIds: Set<string> | null = null
  for (const msg of messages) {
    if (msg.role === 'assistant' && msg.toolCalls?.length) {
      activeCallIds = new Set(msg.toolCalls.map(tc => tc.id))
      continue
    }
    if (msg.role === 'tool') {
      expect(msg.toolCallId).toBeTruthy()
      expect(activeCallIds?.has(msg.toolCallId!)).toBe(true)
      continue
    }
    activeCallIds = null
  }
}

describe('Property-Based Invariants (fast-check fuzzing)', () => {
  it('sanitizeMessages + Anthropic/Gemini adapters ALWAYS produce protocol-valid alternating turns with zero orphan tools', () => {
    fc.assert(
      fc.property(fc.array(chatMessageArb, { minLength: 1, maxLength: 25 }), (rawMessages) => {
        const withSystem: ChatMessage[] = [
          { id: 'system', role: 'system', content: 'sys', timestamp: 0 },
          ...rawMessages,
        ]
        const sanitized = sanitizeMessages(withSystem)

        // 不变量 1：任何 tool 消息都紧跟在包含对应 toolCallId 的 assistant 之后
        assertNoOrphanToolMessages(sanitized)

        // 不变量 2：Anthropic 请求体永不抛错、首条为 user、无连续同角色
        const openaiMsgs = buildOpenAICompatibleMessages(sanitized, { stripImages: false })
        const anthropic = buildAnthropicBody(dummyConfig, openaiMsgs)
        const aMsgs = anthropic.body.messages as Array<{ role: string; content: unknown }>
        if (aMsgs.length > 0) {
          expect(aMsgs[0].role).toBe('user')
          for (let i = 1; i < aMsgs.length; i++) {
            expect(aMsgs[i].role).not.toBe(aMsgs[i - 1].role)
          }
        }

        // 不变量 3：Gemini 请求体永不抛错、无连续同角色、每条 parts 非空
        const gemini = buildGeminiBody(dummyConfig, openaiMsgs)
        const gContents = gemini.body.contents as Array<{ role: string; parts: unknown[] }>
        for (let i = 0; i < gContents.length; i++) {
          expect(gContents[i].parts.length).toBeGreaterThan(0)
          if (i > 0) expect(gContents[i].role).not.toBe(gContents[i - 1].role)
        }
      }),
      { numRuns: 200 },
    )
  })

  it('emergencyTruncate & compressContext NEVER lose system prompt or leave orphan tool messages', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(chatMessageArb, { minLength: 6, maxLength: 30 }), async (rawMessages) => {
        const sanitized = sanitizeMessages([
          { id: 'system', role: 'system', content: 'sys', timestamp: 0 },
          ...rawMessages,
        ])

        const truncated = emergencyTruncate(sanitized, 200)
        expect(truncated[0]?.role).toBe('system')
        assertNoOrphanToolMessages(truncated)

        const compressed = await compressContext(sanitized, {
          maxTokens: 300,
          querySource: 'other',
        })
        expect(compressed[0]?.role).toBe('system')
        assertNoOrphanToolMessages(compressed)
      }),
      { numRuns: 60 },
    )
  })

  it('RAG chunkText ALWAYS bounds chunk size on arbitrary ASCII/CJK/single-newline texts', () => {
    const textArb = fc.oneof(
      fc.string({ minLength: 1, maxLength: 3500 }),
      fc.array(fc.constantFrom('海贼王草帽一伙航行在新世界。', 'log-entry-abc=123 ', '\n', '\n\n'), { minLength: 10, maxLength: 260 }).map(a => a.join('')),
    )

    fc.assert(
      fc.property(textArb, (text) => {
        const chunks = chunkText(text)
        for (const chunk of chunks) {
          expect(chunk.length).toBeGreaterThan(0)
          // CHUNK_SIZE(800) + CHUNK_OVERLAP(100) + '\n\n'(2) = 902
          expect(chunk.length).toBeLessThanOrEqual(950)
        }
      }),
      { numRuns: 150 },
    )
  })

  it('apply_patch preserves CRLF/LF and succeeds across fuzzy offsets [-3, +3]', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fuzz-patch-'))
    try {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('\r\n', '\n'),
          fc.integer({ min: -3, max: 3 }),
          fc.integer({ min: 4, max: 12 }),
          async (eol, fuzzyOffset, targetLineIdx) => {
            const lines = Array.from({ length: 18 }, (_, i) => `row_${i}_token_${i * 7}`)
            const fileName = `f_${Math.abs(fuzzyOffset)}_${targetLineIdx}.txt`
            const targetPath = path.join(tmpDir, fileName)
            await fs.writeFile(targetPath, lines.join(eol), 'utf-8')

            const claimedStart = Math.max(1, targetLineIdx + 1 + fuzzyOffset)
            const patch = [
              `--- a/${fileName}`,
              `+++ b/${fileName}`,
              `@@ -${claimedStart},2 +${claimedStart},2 @@`,
              ` ${lines[targetLineIdx]}`,
              `-${lines[targetLineIdx + 1]}`,
              `+PATCHED_${targetLineIdx + 1}`,
            ].join('\n')

            const out = await applyPatchTool.execute({ path: fileName, patch }, { workdir: tmpDir })
            expect(out).not.toContain('补丁应用失败')
            const updated = await fs.readFile(targetPath, 'utf-8')
            expect(updated).toContain(`PATCHED_${targetLineIdx + 1}`)
            if (eol === '\r\n') expect(updated).toContain('\r\n')
            else expect(updated).not.toContain('\r\n')
          },
        ),
        { numRuns: 30 },
      )
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  it('SSE streamChat reconstructs multi-byte UTF-8, split tool_call deltas, no-space data: lines, and trailing usage under arbitrary byte chunking', async () => {
    const encoder = new TextEncoder()
    const ssePayload = [
      'data:{"choices":[{"delta":{"content":"路飞在千里阳光号甲板上吃烤肉！"}}]}',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"","function":{"name":"","arguments":"{\\"path\\":"}}]}}]}',
      'data:{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_42","function":{"name":"file_read","arguments":"\\"a.ts\\"}"}}]}}]}',
      // 刻意不加结尾换行，验证 done 时 decoder.decode() + 尾行 flush
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":123,"completion_tokens":45}}',
    ].join('\n')
    const fullBytes = encoder.encode(ssePayload)

    const systemPrompt = compileDefaultSystem()
    const request = compileAgentRequest({
      systemPrompt,
      messages: [
        { id: 'system', role: 'system', content: readRegisteredSystemText(systemPrompt), timestamp: 1 },
        { id: 'u1', role: 'user', content: 'hi', timestamp: 2 },
      ],
      deniedTools: [],
      deniedCommands: [],
    })

    const origFetch = globalThis.fetch
    try {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.integer({ min: 1, max: 19 }), { minLength: 3, maxLength: 40 }),
          async (chunkSizes) => {
            const chunks: Uint8Array[] = []
            let offset = 0
            let idx = 0
            while (offset < fullBytes.length) {
              const size = chunkSizes[idx % chunkSizes.length]
              chunks.push(fullBytes.subarray(offset, Math.min(fullBytes.length, offset + size)))
              offset += size
              idx++
            }

            vi.stubGlobal('fetch', vi.fn(async () => new Response(
              new ReadableStream<Uint8Array>({
                start(controller) {
                  for (const c of chunks) controller.enqueue(c)
                  controller.close()
                },
              }),
              { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
            )))

            const gen = streamChat({
              config: { ...dummyConfig, provider: 'openai' },
              request,
              caller: 'main',
            })
            let textOut = ''
            let finalResult: Awaited<ReturnType<typeof gen.next>>['value'] | undefined
            while (true) {
              const step = await gen.next()
              if (step.done) {
                finalResult = step.value
                break
              }
              if (step.value.type === 'text') textOut += step.value.content
            }

            expect(textOut).toBe('路飞在千里阳光号甲板上吃烤肉！')
            expect(finalResult && typeof finalResult === 'object' && 'toolCalls' in finalResult).toBe(true)
            if (finalResult && typeof finalResult === 'object' && 'toolCalls' in finalResult) {
              expect(finalResult.toolCalls).toEqual([
                { id: 'call_42', name: 'file_read', arguments: '{"path":"a.ts"}' },
              ])
              expect(finalResult.usage).toEqual({ promptTokens: 123, completionTokens: 45 })
            }
          },
        ),
        { numRuns: 40 },
      )
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('sandbox path guards ALWAYS fail-closed on traversal, .git, .env, and read-only writes', () => {
    const wsRoot = path.resolve(os.tmpdir(), 'sandbox-fuzz-ws')
    const escapeArb = fc.constantFrom(
      '../secret.txt',
      '..\\..\\Windows\\win.ini',
      'sub/../../outside.txt',
      '.git/config',
      '.GIT/HEAD',
      'nested/.git/hooks/pre-commit',
      '.env',
      '.env.local',
      '.env.production',
    )

    fc.assert(
      fc.property(escapeArb, (relPath) => {
        const resolved = resolveToolFilePath(relPath, wsRoot)
        // 非 full-access 下，越界路径、.git、.env 读/写必须 100% 拦截
        expect(checkFileReadSandbox(resolved, 'read-only', wsRoot)).toBeTruthy()
        expect(checkFileReadSandbox(resolved, 'workspace-write', wsRoot)).toBeTruthy()
        expect(checkFileWriteSandbox(resolved, 'read-only', wsRoot)).toBeTruthy()
        expect(checkFileWriteSandbox(resolved, 'workspace-write', wsRoot)).toBeTruthy()

        // 任何包含 .git 的路径即使 full-access 也禁止删除
        if (relPath.toLowerCase().includes('.git')) {
          expect(isBypassImmuneDeleteTarget(resolved, wsRoot)).toBe(true)
        }
      }),
      { numRuns: 50 },
    )
    // 工作区根目录本身永不允许删除
    expect(isBypassImmuneDeleteTarget(wsRoot, wsRoot)).toBe(true)
  })
})
