import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-agent-vector-skip-'))

vi.mock('electron', () => ({
  app: {
    getPath: () => tempDir,
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
  },
}))

import {
  clearUnsupportedEmbeddingCache,
  createEmbedding,
  EmbeddingUnsupportedError,
  isEmbeddingUnsupportedError,
} from '../../electron/main/memory/embeddings'
import { addToVectorStore } from '../../electron/main/memory/vector-store'

describe('vector-embedding-skip', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    clearUnsupportedEmbeddingCache()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    clearUnsupportedEmbeddingCache()
  })

  it('不支持 /embeddings (404) 时抛出 EmbeddingUnsupportedError 并命中缓存，addToVectorStore 不触发重复重试', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => 'Not Found',
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const config = {
      baseUrl: 'https://relay.example.com/v1',
      apiKey: 'k',
      model: 'deepseek-flash',
    }

    await expect(createEmbedding('hello', config)).rejects.toBeInstanceOf(EmbeddingUnsupportedError)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // 同一 baseUrl 命中不支持缓存，不重复发送网络请求
    let caught: unknown
    try {
      await createEmbedding('second call', config)
    } catch (err) {
      caught = err
    }
    expect(isEmbeddingUnsupportedError(caught)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // 即使传入 retryOnFailure: true，addToVectorStore 也应优雅跳过而不是抛出引发 4 连失败
    await expect(
      addToVectorStore(
        {
          id: 'conv-1',
          text: '一条超过二十个字符的普通对话消息用于触发向量索引',
          category: 'conversation',
          sessionId: 's-1',
          timestamp: Date.now(),
        },
        config,
        { retryOnFailure: true },
      ),
    ).resolves.toBeUndefined()
  })

  it('500 瞬态故障不会被误判为不支持，retryOnFailure: true 仍抛出异常以触发队列重试', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const config = {
      baseUrl: 'https://transient.example.com/v1',
      apiKey: 'k',
      model: 'deepseek-flash',
    }

    await expect(
      addToVectorStore(
        {
          id: 'conv-2',
          text: '另一条超过二十个字符的普通对话消息用于验证瞬态重试',
          category: 'conversation',
          sessionId: 's-2',
          timestamp: Date.now(),
        },
        config,
        { retryOnFailure: true },
      ),
    ).rejects.toThrow('Embedding API error (500)')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
