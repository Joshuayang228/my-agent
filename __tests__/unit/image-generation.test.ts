import { compileImageGenerationRequest } from '../../electron/main/prompts/registered-request'
import { afterEach, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { requestGeneratedImage, inspectGeneratedImageBytes, resetImageEditCapabilityCache } from '../../electron/main/llm/image-generation'
import { resolveRestrictedTarget } from '../../electron/main/utils/restricted-fetch'
import type { LLMConfig } from '../../src/shared/types'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFOkAAAAASUVORK5CYII='
const cleanups: Array<() => Promise<void>> = []
afterEach(async () => { for (const close of cleanups.splice(0)) await close() })
async function fixture(handler: (body: Record<string, unknown>, url: string, headers: Record<string, unknown>) => { status?: number; body?: unknown; location?: string; delay?: number }) {
  const calls: Array<{ body: Record<string, unknown>; url: string; headers: Record<string, unknown> }> = []
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.from(chunk))
    const rawBody = Buffer.concat(chunks).toString()
    const isMultipart = String(req.headers['content-type'] || '').includes('multipart/form-data')
    const call = { body: isMultipart ? { _rawMultipart: rawBody } : JSON.parse(rawBody || '{}'), url: req.url!, headers: req.headers }
    calls.push(call)
    const result = handler(call.body, call.url, call.headers)
    if (result.delay) await new Promise(resolve => setTimeout(resolve, result.delay))
    res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json', ...(result.location ? { Location: result.location } : {}) })
    res.end(JSON.stringify(result.body ?? {}))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) }))
  const config: LLMConfig = { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'fixture-image', apiKey: 'fixture-key', provider: 'openai' }
  return { config, calls }
}

describe('真实生图协议适配器（本地协议，不代表外部模型验收）', () => {
  it('人物上下文只注入已确认的外观锚点，不带入经历或运行状态', () => {
    const request = compileImageGenerationRequest('在公园散步', '黑色短发；深色眼睛；简洁外套')
    expect(request.prompt).toContain('已确认的人物外观锚点')
    expect(request.prompt).toContain('黑色短发')
    expect(request.prompt).not.toContain('职业经历')
  })
  it('Images 请求真实发送，返回二进制；不重复版本路径或自动重试', async () => {
    const { config, calls } = await fixture(() => ({ body: { data: [{ b64_json: png }] } }))
    const image = await requestGeneratedImage(config, compileImageGenerationRequest('一张测试图片'))
    expect(image.mimeType).toBe('image/png')
    expect(image.bytes.equals(Buffer.from(png, 'base64'))).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ url: '/v1/images/generations', body: { model: 'fixture-image', prompt: compileImageGenerationRequest('一张测试图片').prompt, n: 1 }, headers: { authorization: 'Bearer fixture-key' } })
  })
  it('Gemini 发送独立协议及认证头，不把密钥放 URL', async () => {
    const { config, calls } = await fixture(() => ({ body: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png } }] } }] } }))
    config.provider = 'gemini'; config.baseUrl = config.baseUrl.replace('/v1', '/v1beta')
    expect((await requestGeneratedImage(config, compileImageGenerationRequest('测试'))).mimeType).toBe('image/png')
    expect(calls[0].url).toBe('/v1beta/models/fixture-image:generateContent')
    expect(calls[0].headers['x-goog-api-key']).toBe('fixture-key')
    expect(calls[0].headers.authorization).toBeUndefined()
    expect(calls[0].body).toMatchObject({ generationConfig: { responseModalities: ['IMAGE'] } })
  })
  it.each([401, 403, 429, 500])('HTTP %s 只调用一次且不暴露上游错误正文', async status => {
    const { config, calls } = await fixture(() => ({ status, body: { error: 'secret-upstream-detail' } }))
    await expect(requestGeneratedImage(config, compileImageGenerationRequest('测试'))).rejects.not.toThrow('secret-upstream-detail')
    expect(calls).toHaveLength(1)
  })
  it('显式本机服务允许无 Key，但不发送空 Bearer', async () => {
    const { config, calls } = await fixture(() => ({ body: { data: [{ b64_json: png }] } }))
    config.apiKey = ''
    await requestGeneratedImage(config, compileImageGenerationRequest('测试'))
    expect(calls[0].headers.authorization).toBeUndefined()
  })
  it('缺配置、不支持协议与非法描述在发请求前失败', async () => {
    const { config, calls } = await fixture(() => ({}))
    await expect(requestGeneratedImage({ ...config, model: '' }, compileImageGenerationRequest('测试'))).rejects.toThrow('安排生图模型')
    await expect(requestGeneratedImage({ ...config, provider: 'anthropic' }, compileImageGenerationRequest('测试'))).rejects.toThrow('协议不支持')
    expect(() => compileImageGenerationRequest(' ')).toThrow('图片描述')
    await expect(requestGeneratedImage({ ...config, baseUrl: 'https://example.test', apiKey: '' }, compileImageGenerationRequest('测试'))).rejects.toThrow('配置密钥')
    expect(calls).toHaveLength(0)
  })
  it.each([{ data: [] }, { data: [{ b64_json: '<html>no</html>' }] }, { data: [{ b64_json: Buffer.from('<svg/>').toString('base64') }] }, { data: [{ b64_json: png }, { b64_json: png }] }])('拒绝非图片、非法 base64 或超出请求数量的响应 %#', async body => {
    const { config } = await fixture(() => ({ body }))
    await expect(requestGeneratedImage(config, compileImageGenerationRequest('测试'))).rejects.toThrow('有效图片')
  })
  it('拒绝重定向及响应诱导的本机下载，不向下载地址泄露凭据', async () => {
    const redirected = await fixture(() => ({ status: 302, location: 'http://127.0.0.1/private' }))
    await expect(requestGeneratedImage(redirected.config, compileImageGenerationRequest('测试'))).rejects.toThrow('没有自动重试')
    const download = await fixture(() => ({ body: { data: [{ url: 'http://127.0.0.1/private' }] } }))
    await expect(requestGeneratedImage(download.config, compileImageGenerationRequest('测试'))).rejects.toThrow('没有自动重试')
    expect(download.calls).toHaveLength(1)
  })
  it('取消等待不重试，也不返回迟到图片', async () => {
    const { config, calls } = await fixture(() => ({ delay: 150, body: { data: [{ b64_json: png }] } }))
    const controller = new AbortController()
    const promise = requestGeneratedImage(config, compileImageGenerationRequest('测试'), controller.signal)
    await expect.poll(() => calls.length).toBe(1)
    controller.abort()
    await expect(promise).rejects.toThrow('已取消')
    expect(calls).toHaveLength(1)
  })
  it('限制响应及图片字节，不接受空图片', async () => {
    expect(() => inspectGeneratedImageBytes(Buffer.alloc(0))).toThrow('有效图片')
    expect(() => inspectGeneratedImageBytes(Buffer.alloc(8 * 1024 * 1024 + 1))).toThrow('有效图片')
    const { config } = await fixture(() => ({ body: { data: [{ b64_json: 'A'.repeat(13 * 1024 * 1024) }] } }))
    await expect(requestGeneratedImage(config, compileImageGenerationRequest('测试'))).rejects.toThrow('没有自动重试')
  })
  it('数 MiB 的规范 base64 不因重复捕获组耗尽正则栈；此处只验证传输而非解码', async () => {
    const bytes = Buffer.alloc(2 * 1024 * 1024)
    Buffer.from(png, 'base64').copy(bytes)
    const { config } = await fixture(() => ({ body: { data: [{ b64_json: bytes.toString('base64') }] } }))
    expect((await requestGeneratedImage(config, compileImageGenerationRequest('测试'))).bytes.length).toBe(bytes.length)
  })
})


it('未签发、复制或伪造的图片请求在网络前拒绝', async () => {
  const { config, calls } = await fixture(() => ({}))
  const issued = compileImageGenerationRequest('测试')
  for (const forged of ['未登记描述', { ...issued }, JSON.parse(JSON.stringify(issued))]) {
    await expect(requestGeneratedImage(config, forged as typeof issued)).rejects.toThrow('已登记的图片配方')
  }
  expect(calls).toHaveLength(0)
})

it('OpenAI 携带垫图走 /images/edits，400 时自动重试 image[]，404 时缓存不支持并降级 /images/generations', async () => {
  resetImageEditCapabilityCache()
  const refImg = { bytes: Buffer.from(png, 'base64'), mimeType: 'image/png' as const }

  // 1) /images/edits 首次 400 后自动换 image[] 成功
  let editAttempts = 0
  const retryFix = await fixture((_body, url) => {
    if (url.includes('/images/edits')) {
      editAttempts++
      if (editAttempts === 1) return { status: 400, body: { error: { message: 'expected image[] field' } } }
      return { body: { data: [{ b64_json: png }] } }
    }
    return { status: 500, body: {} }
  })
  const okRes = await requestGeneratedImage(retryFix.config, compileImageGenerationRequest('甲板烤肉'), undefined, {
    referenceImages: [refImg],
    aspectRatio: '3:4',
  })
  expect(okRes.mimeType).toBe('image/png')
  expect(retryFix.calls.filter((c) => c.url.includes('/images/edits'))).toHaveLength(2)

  // 2) /images/edits 返回 404 时自动降级 /images/generations，且同进程第二次直接跳过 /images/edits
  const fallbackFix = await fixture((_body, url) => {
    if (url.includes('/images/edits')) return { status: 404, body: { error: 'Not Found' } }
    return { body: { data: [{ b64_json: png }] } }
  })
  const first = await requestGeneratedImage(fallbackFix.config, compileImageGenerationRequest('看海'), undefined, {
    referenceImages: [refImg],
  })
  expect(first.mimeType).toBe('image/png')
  expect(fallbackFix.calls.map((c) => c.url)).toEqual(['/v1/images/edits', '/v1/images/generations'])

  const second = await requestGeneratedImage(fallbackFix.config, compileImageGenerationRequest('再看海'), undefined, {
    referenceImages: [refImg],
  })
  expect(second.mimeType).toBe('image/png')
  expect(fallbackFix.calls.map((c) => c.url)).toEqual(['/v1/images/edits', '/v1/images/generations', '/v1/images/generations'])
})

describe('restricted-fetch 代理 TUN Fake-IP 与 SSRF 地址边界', () => {
  const fakeIpLookup = async () => [{ address: '198.18.0.104', family: 4 }]

  it('公网域名经代理 TUN 解析到 198.18.0.0/15 Fake-IP 时放行', async () => {
    const target = await resolveRestrictedTarget(
      'https://aithoughts.cn/ai-api/v1/images/edits',
      'https://aithoughts.cn/ai-api/v1',
      true,
      fakeIpLookup,
    )
    expect(target.address).toBe('198.18.0.104')
    expect(target.family).toBe(4)
  })

  it('显式 198.18.x.x IP 字面量与内网/本地域名后缀仍拒绝 Fake-IP', async () => {
    await expect(
      resolveRestrictedTarget('https://198.18.0.104/v1/images/generations', 'https://198.18.0.104/v1', true, fakeIpLookup),
    ).rejects.toThrow('Restricted HTTP address rejected')
    for (const host of ['intranet', 'nas.local', 'api.internal', 'router.lan', 'box.home.arpa', 'dev.localhost']) {
      await expect(
        resolveRestrictedTarget(`https://${host}/v1/images/generations`, `https://${host}/v1`, true, fakeIpLookup),
      ).rejects.toThrow('Restricted HTTP address rejected')
    }
  })

  it.each(['127.0.0.1', '10.0.0.1', '172.16.0.5', '192.168.1.1', '169.254.169.254'])(
    '公网域名解析到真实内网/回环/元数据地址 %s 时依然严格拒绝',
    async (privateIp) => {
      await expect(
        resolveRestrictedTarget(
          'https://aithoughts.cn/ai-api/v1/images/generations',
          'https://aithoughts.cn/ai-api/v1',
          true,
          async () => [{ address: privateIp, family: 4 }],
        ),
      ).rejects.toThrow('Restricted HTTP address rejected')
    },
  )
})
