import { describe, it, expect, vi } from 'vitest'
import { ToolRegistry } from '../../electron/main/tools/registry'
import { buildTool } from '../../electron/main/tools/builder'
import { normalizeToolOutput, toolError, toolOk } from '../../electron/main/tools/result'
import { fileWriteTool } from '../../electron/main/tools/builtins/file-write'
import { urlFetchTool } from '../../electron/main/tools/builtins/url-fetch'
import { resolveRestrictedTarget } from '../../electron/main/utils/restricted-fetch'

describe('P1: Tool Runtime 治理（统一错误协议 + restricted-fetch 网络边界 + 取消透传）', () => {
  describe('T1/T2: normalizeToolOutput 与 ToolRegistry 统一结构化错误协议', () => {
    it('将裸字符串失败返回归一化为 isError=true 并推断精确 errorCode', () => {
      expect(normalizeToolOutput('写入文件失败，请检查路径权限或磁盘状态。')).toMatchObject({
        isError: true,
        errorCode: 'execution_failed',
      })
      expect(normalizeToolOutput('[SANDBOX BLOCKED] 目标路径超出工作区')).toMatchObject({
        isError: true,
        errorCode: 'sandbox_blocked',
      })
      expect(normalizeToolOutput('[权限已拒绝] 无权操作')).toMatchObject({
        isError: true,
        errorCode: 'permission_denied',
      })
      expect(normalizeToolOutput('错误：必须提供文件路径')).toMatchObject({
        isError: true,
        errorCode: 'invalid_args',
      })
      expect(normalizeToolOutput('正常输出结果').isError).toBeUndefined()
      expect(normalizeToolOutput(toolOk('错误：作为正文示例展示'))).toMatchObject({
        isError: false,
      })
      expect(normalizeToolOutput(toolError('timeout', 'timeout'))).toMatchObject({
        isError: true,
        errorCode: 'timeout',
      })
    })

    it('ToolRegistry 对未知工具、非法 JSON、预取消与中途取消区分精确 errorCode', async () => {
      const registry = new ToolRegistry()
      registry.register(buildTool({
        name: 'legacy_fail',
        description: 'legacy string error',
        parameters: { type: 'object', properties: {}, required: [] },
        metadata: { isReadOnly: true },
        execute: async () => '写入文件失败，模拟历史工具裸字符串失败',
      }))
      registry.register(buildTool({
        name: 'slow_mutator',
        description: 'mutating slow tool',
        parameters: { type: 'object', properties: {}, required: [] },
        metadata: { isReadOnly: false, isDestructive: true },
        execute: async (_args, ctx) => new Promise((_resolve, reject) => {
          ctx?.signal?.addEventListener('abort', () => reject(ctx.signal?.reason), { once: true })
        }),
      }))

      const [unknownRes] = await registry.executeAll([{ id: 'c1', name: 'no_such_tool', arguments: '{}' }])
      expect(unknownRes.isError).toBe(true)
      expect(unknownRes.errorCode).toBe('invalid_args')

      const [badJsonRes] = await registry.executeAll([{ id: 'c2', name: 'legacy_fail', arguments: '{bad' }])
      expect(badJsonRes.isError).toBe(true)
      expect(badJsonRes.errorCode).toBe('invalid_args')

      const [legacyRes] = await registry.executeAll([{ id: 'c3', name: 'legacy_fail', arguments: '{}' }])
      expect(legacyRes.isError).toBe(true)
      expect(legacyRes.errorCode).toBe('execution_failed')

      const preAborted = new AbortController()
      preAborted.abort(new Error('user-cancel'))
      const [preCancelRes] = await registry.executeAll(
        [{ id: 'c4', name: 'legacy_fail', arguments: '{}' }],
        { sessionId: 's1', workdir: process.cwd(), signal: preAborted.signal },
      )
      expect(preCancelRes.isError).toBe(true)
      expect(preCancelRes.errorCode).toBe('cancelled')

      const midAbort = new AbortController()
      setTimeout(() => midAbort.abort(new Error('user-cancel')), 20)
      const [midCancelRes] = await registry.executeAll(
        [{ id: 'c5', name: 'slow_mutator', arguments: '{}' }],
        { sessionId: 's1', workdir: process.cwd(), signal: midAbort.signal },
      )
      expect(midCancelRes.isError).toBe(true)
      expect(midCancelRes.errorCode).toBe('unknown_outcome')
    })

    it('file_write 参数缺失返回结构化 invalid_args 错误', async () => {
      const registry = new ToolRegistry()
      registry.register(fileWriteTool)
      const [res] = await registry.executeAll(
        [{ id: 'fw1', name: 'file_write', arguments: JSON.stringify({ content: 'abc' }) }],
        { sessionId: 's1', workdir: process.cwd(), executionMode: 'auto' },
      )
      expect(res.isError).toBe(true)
      expect(res.errorCode).toBe('invalid_args')
    })
  })

  describe('T3: restricted-fetch 网络边界统一与 url_fetch 取消透传', () => {
    const publicDns = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }])
    const privateDns = vi.fn(async () => [{ address: '10.0.0.5', family: 4 }])

    it('resolveRestrictedTarget 默认拒绝明文 HTTP，显式 allowPlainHttp=true 时放行公网 HTTP 但仍拒绝内网 IP', async () => {
      await expect(
        resolveRestrictedTarget('http://example.com/doc', 'http://example.com/doc', false, publicDns),
      ).rejects.toThrow('Restricted HTTP requires HTTPS')

      const ok = await resolveRestrictedTarget('http://example.com/doc', 'http://example.com/doc', false, publicDns, true)
      expect(ok.address).toBe('93.184.216.34')

      await expect(
        resolveRestrictedTarget('http://internal.example.com/secret', 'http://internal.example.com/secret', false, privateDns, true),
      ).rejects.toThrow('Restricted HTTP address rejected')

      await expect(
        resolveRestrictedTarget('http://127.0.0.1:8080/admin', 'http://127.0.0.1:8080/admin', false, publicDns, true),
      ).rejects.toThrow('Restricted HTTP address rejected')
    })

    it('url_fetch 消费 ToolContext.signal 取消信号并输出结构化错误码', async () => {
      const aborted = new AbortController()
      aborted.abort(new Error('cancelled-by-user'))
      const cancelRes = await urlFetchTool.execute(
        { url: 'https://example.com' },
        { sessionId: 's1', workdir: process.cwd(), signal: aborted.signal },
      )
      expect(cancelRes).toMatchObject({ isError: true, errorCode: 'cancelled' })

      const invalidRes = await urlFetchTool.execute({ url: '' })
      expect(invalidRes).toMatchObject({ isError: true, errorCode: 'invalid_args' })

      const blockedRes = await urlFetchTool.execute({ url: 'http://127.0.0.1:3000/secret' })
      expect(blockedRes).toMatchObject({ isError: true, errorCode: 'permission_denied' })
    })
  })
})
