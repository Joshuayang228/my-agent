import { trustedIpcEvent } from '../helpers/trusted-ipc-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  fetch: vi.fn(),
  openExternal: vi.fn(async () => ''),
}))
vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn((name: string, handler: (...args: any[]) => any) => mocks.handlers.set(name, handler)) },
  shell: { openExternal: mocks.openExternal },
}))
vi.mock('../../electron/main/tools/builtins/url-fetch', () => ({ validateFetchUrl: vi.fn(async (url: string) => ({ ok: true, url })) }))
vi.mock('../../electron/main/utils/logger', () => ({ createLogger: () => ({ info: vi.fn(), warn: vi.fn() }), hashForLog: () => 'hash' }))

import { getStagedHtmlPreview, normalizeBrowserUrl, registerBrowserIPC } from '../../electron/main/ipc/browser'

function sender(id = 1) {
  return { id, isDestroyed: () => false, send: vi.fn() }
}

beforeEach(() => {
  mocks.handlers.clear()
  mocks.fetch.mockReset()
  mocks.openExternal.mockClear()
  vi.stubGlobal('fetch', mocks.fetch)
  registerBrowserIPC()
})

describe('受限浏览器请求生命周期', () => {
  it('为公网域名补 HTTPS、为 localhost/127.0.0.1 补 HTTP，并在安全校验后跟随有限跳转', async () => {
    mocks.fetch
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://www.baidu.com/' } }))
      .mockResolvedValueOnce(new Response('<html>ok</html>', { status: 200, headers: { 'content-type': 'text/html' } }))

    expect(normalizeBrowserUrl('baidu.com')).toBe('https://baidu.com')
    expect(normalizeBrowserUrl('localhost:5173')).toBe('http://localhost:5173')
    expect(normalizeBrowserUrl('127.0.0.1:3000/app')).toBe('http://127.0.0.1:3000/app')

    const result = await mocks.handlers.get('browser:load')!(trustedIpcEvent(sender()), 'baidu.com', 'request-redirect')

    expect(result).toMatchObject({ ok: true, url: 'https://www.baidu.com/' })
    expect(mocks.fetch).toHaveBeenNthCalledWith(1, 'https://baidu.com', expect.any(Object))
    expect(mocks.fetch).toHaveBeenNthCalledWith(2, 'https://www.baidu.com/', expect.any(Object))
  })

  it('关闭请求只取消同一窗口的抓取，并返回可识别的取消结果', async () => {
    mocks.fetch.mockImplementation((_url: string, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true })
    }))
    const owner = sender(7)
    const outsider = sender(8)
    const request = mocks.handlers.get('browser:load')!(trustedIpcEvent(owner), 'https://example.com/', 'request-1')
    await Promise.resolve()
    expect(await mocks.handlers.get('browser:cancel')!(trustedIpcEvent(outsider), 'request-1')).toEqual({ ok: false })
    expect(await mocks.handlers.get('browser:cancel')!(trustedIpcEvent(owner), 'request-1')).toEqual({ ok: true })
    await expect(request).resolves.toEqual({ ok: false, error: '网页加载已取消' })
    expect(await mocks.handlers.get('browser:cancel')!(trustedIpcEvent(owner), 'request-1')).toEqual({ ok: false })
  })

  it('暂存本地 HTML 预览支持 10MB 对齐上限，拒绝超限或非法 token，并限制最多 4 份', async () => {
    const stageHandler = mocks.handlers.get('browser:stage-html-preview')!
    const ev = trustedIpcEvent(sender())

    const oversized = await stageHandler(ev, 'x'.repeat(10 * 1024 * 1024 + 10))
    expect(oversized).toEqual({ ok: false, error: 'HTML 预览内容过大（>10MB）或格式无效' })
    expect(await stageHandler(ev, 123)).toEqual({ ok: false, error: 'HTML 预览内容过大（>10MB）或格式无效' })

    const mediumHtml = `<!doctype html><html><body><!-- ${'a'.repeat(1500 * 1024)} --><script>window.__ok=1</script></body></html>`
    const staged = await stageHandler(ev, mediumHtml)
    expect(staged.ok).toBe(true)
    expect(staged.url).toMatch(/^myagent-preview:\/\/html\/[a-zA-Z0-9-]+$/)

    const token = staged.url.replace('myagent-preview://html/', '')
    expect(getStagedHtmlPreview(token)).toBe(mediumHtml)
    expect(getStagedHtmlPreview('../etc/passwd')).toBeNull()
    expect(getStagedHtmlPreview('non-existent-token')).toBeNull()

    // 超出 4 份上限时淘汰最早暂存项
    for (let i = 0; i < 4; i++) {
      await stageHandler(ev, `<html>${i}</html>`)
    }
    expect(getStagedHtmlPreview(token)).toBeNull()
  })

  it('browser:open-external 仅放行合法 HTTP/HTTPS 地址并拦截危险协议或凭据', async () => {
    const openHandler = mocks.handlers.get('browser:open-external')!
    const ev = trustedIpcEvent(sender())

    expect(await openHandler(ev, 'file:///C:/Windows/System32')).toEqual({ ok: false, error: '仅支持打开 HTTP 或 HTTPS 网页' })
    expect(await openHandler(ev, 'https://user:pass@example.com')).toEqual({ ok: false, error: '仅支持打开 HTTP 或 HTTPS 网页' })

    expect(await openHandler(ev, 'localhost:5173/app')).toEqual({ ok: true })
    expect(mocks.openExternal).toHaveBeenCalledWith('http://localhost:5173/app')
  })
})
