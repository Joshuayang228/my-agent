import { runLocalTransaction } from '../helpers/local-transaction'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { imageGenerateTool } from '../../electron/main/tools/builtins/image-generate'
import { ToolRegistry } from '../../electron/main/tools/registry'
import { loadRules } from '../../electron/main/sandbox/permission-engine'
import type { ToolContext } from '../../src/shared/types'
import initSqlJs from 'sql.js'
import { changeWardrobe, createAsset, getAsset } from '../../electron/main/companion/life/assets'
import { insertEvent, insertMoment, listEventLinks } from '../../electron/main/companion/core/persistence/life-repository'

const SQL = await initSqlJs()
let assetDb: InstanceType<typeof SQL.Database>
vi.mock('../../electron/main/storage/database', () => ({ withDatabaseTransaction: async (work: (db: typeof assetDb) => Promise<unknown>) => runLocalTransaction(assetDb, work), getDatabase: vi.fn(async () => assetDb), persist: vi.fn() }))

const state = vi.hoisted(() => ({ request: vi.fn(), config: vi.fn(), mode: 'workspace-write' }))
vi.mock('../../electron/main/llm/image-generation', async original => ({ ...await original<typeof import('../../electron/main/llm/image-generation')>(), requestGeneratedImage: state.request }))
vi.mock('../../electron/main/llm/aux-config', () => ({ loadImageGenerationConfig: state.config }))
vi.mock('../../electron/main/sandbox/effective-sandbox', () => ({
  loadEffectiveSandbox: async () => state.mode,
  resolveToolSandboxMode: async () => state.mode,
}))

let root: string
let context: ToolContext
let registry: ToolRegistry
const args = { path: 'images/example.png', prompt: '测试图' }
const run = (input = args) => registry.executeAll([{ id: 'call-image', name: 'image_generate', arguments: JSON.stringify(input) }], context).then(results => results[0])
beforeEach(async () => {
  vi.clearAllMocks(); state.mode = 'workspace-write'; loadRules('[]')
  assetDb = new SQL.Database()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'image-generate-test-'))
  context = { sessionId: 'session', workdir: root, workspaceRoot: root }
  registry = new ToolRegistry(); registry.register(imageGenerateTool)
  state.config.mockResolvedValue({ model: 'fixture', baseUrl: 'https://example.test', apiKey: 'fixture' })
  state.request.mockResolvedValue({ bytes: await sharp({ create: { width: 16, height: 12, channels: 3, background: '#2c7755' } }).png().toBuffer(), mimeType: 'image/png' })
})
afterEach(() => { assetDb.close(); vi.restoreAllMocks(); loadRules('[]'); fs.rmSync(root, { recursive: true, force: true }) })

it('正式穿搭生图绑定真实资产版本，等待期间换衣拒绝迟到图片并清理结果', async () => {
  context.roleId = 'lin'
  const top = await createAsset({ roleId: 'lin', kind: 'wardrobe', name: '上装', payload: { category: 'top' } })
  const next = await createAsset({ roleId: 'lin', kind: 'wardrobe', name: '另一件上装', payload: { category: 'top' } })
  if (!top.ok || !next.ok) throw new Error('衣物初始化失败')
  const current = await changeWardrobe({ roleId: 'lin', assetId: top.asset.id, expectedVersion: 0 })
  if (!current.ok) throw new Error(current.error)
  const bytes = await sharp({ create: { width: 16, height: 12, channels: 3, background: '#2c7755' } }).png().toBuffer()
  const input = { ...args, targetAssetId: current.asset.id }
  const first = await registry.executeAll([{ id: 'first', name: 'image_generate', arguments: JSON.stringify(input) }], context)
  expect(first[0].isError).not.toBe(true)
  expect((await getAsset(current.asset.id))?.payload).toMatchObject({ imageOutfitVersion: 1, image: first[0].generatedImages?.[0] })
  state.request.mockImplementationOnce(async () => { await changeWardrobe({ roleId: 'lin', assetId: next.asset.id, expectedVersion: 1 }); return { bytes, mimeType: 'image/png' } })
  const late = await registry.executeAll([{ id: 'late', name: 'image_generate', arguments: JSON.stringify({ ...input, path: 'images/late.png' }) }], context)
  expect(late[0]).toMatchObject({ isError: true })
  expect(late[0].content).toContain('穿搭已改变')
  expect(fs.existsSync(path.join(root, 'images', 'late.png'))).toBe(false)
  expect((await getAsset(current.asset.id))?.payload).not.toHaveProperty('image')
  expect((await getAsset(current.asset.id))?.payload.slots).toEqual({ top: next.asset.id })
})

it('路飞绑定基础穿搭生图时把真实衣物名称纳入视觉锚点', async () => {
  context.roleId = 'luffy'
  const top = await createAsset({ roleId: 'luffy', kind: 'wardrobe', name: '轻便红色背心', payload: { recordType: 'garment', category: 'top' } })
  const bottom = await createAsset({ roleId: 'luffy', kind: 'wardrobe', name: '深蓝短裤', payload: { recordType: 'garment', category: 'bottom' } })
  const shoes = await createAsset({ roleId: 'luffy', kind: 'wardrobe', name: '甲板凉鞋', payload: { recordType: 'garment', category: 'shoes' } })
  if (!top.ok || !bottom.ok || !shoes.ok) throw new Error('路飞基础衣物初始化失败')
  const outfit = await createAsset({ roleId: 'luffy', kind: 'wardrobe', name: '路飞基础穿搭', payload: { recordType: 'outfit', slots: { top: top.asset.id, bottom: bottom.asset.id, shoes: shoes.asset.id } } })
  if (!outfit.ok) throw new Error('路飞基础穿搭初始化失败')
  const result = await run({ ...args, targetAssetId: outfit.asset.id })
  expect(result.isError).not.toBe(true)
  const request = state.request.mock.calls[0]?.[1] as { prompt?: string } | undefined
  expect(request?.prompt).toContain('当前确认穿搭')
  expect(request?.prompt).toContain('轻便红色背心')
  expect(request?.prompt).toContain('深蓝短裤')
  expect(request?.prompt).toContain('甲板凉鞋')
})

it('路飞朋友圈配图在生成成功后绑定已发布动态，图片位置进入事件关联', async () => {
  context.roleId = 'luffy'
  const event = await insertEvent({ roleId: 'luffy', scheduledAt: 1, status: 'published', type: 'moment', payload: { activity: '在千里阳光号甲板上和伙伴整理航线' }, dayScriptId: null })
  const moment = await insertMoment({ roleId: 'luffy', eventId: event.id, publishedAt: 1, text: '甲板上的新方向' })
  if (!moment) throw new Error('朋友圈动态初始化失败')
  const result = await run({ ...args, path: 'images/luffy-deck.png', targetMomentId: moment.id })
  expect(result.isError).not.toBe(true)
  const imageId = result.generatedImages?.[0]?.id
  expect(imageId).toMatch(/^[a-f0-9]{64}$/)
  expect(await listEventLinks('luffy', event.id)).toEqual(expect.arrayContaining([
    expect.objectContaining({ targetType: 'image', targetId: imageId, relation: 'depicts', metadata: { position: 0 } }),
  ]))
})

it('一次生图拒绝同时绑定资产和朋友圈，避免只回滚一侧造成悬挂引用', async () => {
  const result = await run({ ...args, targetAssetId: 'asset', targetMomentId: 'moment' })
  expect(result.isError).toBe(true)
  expect(result.content).toContain('只能绑定一个')
  expect(state.request).not.toHaveBeenCalled()
})

it('生成结果解码后真实保存，结构化引用与文件相符，不留下临时文件', async () => {
  const result = await run()
  expect(result.isError).not.toBe(true)
  expect(state.request).toHaveBeenCalledTimes(1)
  expect(result.generatedImages?.[0]).toMatchObject({ path: path.join(root, 'images', 'example.png'), width: 16, height: 12, mimeType: 'image/png' })
  expect(result.generatedImages?.[0].id).toMatch(/^[a-f0-9]{64}$/)
  expect((await sharp(fs.readFileSync(result.generatedImages![0].path)).metadata()).width).toBe(16)
  expect(fs.readdirSync(path.join(root, 'images'))).toEqual(['example.png'])
})
it.each(['deny', 'ask'])('文件规则 %s 在请求前阻止生成与文件副作用', async action => {
  loadRules(JSON.stringify([{ id: 'image-write', type: 'file-write', action, pattern: 'example[.]png$', enabled: true }]))
  expect((await run()).isError).toBe(true)
  expect(state.request).not.toHaveBeenCalled()
  expect(fs.existsSync(path.join(root, 'images'))).toBe(false)
})
it('只读、越界、已有文件及无配置在付费请求之前失败', async () => {
  state.mode = 'read-only'; expect((await run()).isError).toBe(true)
  state.mode = 'full-access'; expect((await run({ ...args, path: '../outside.png' })).isError).toBe(true)
  state.mode = 'workspace-write'; fs.mkdirSync(path.join(root, 'images')); fs.writeFileSync(path.join(root, args.path), 'original')
  expect((await run()).isError).toBe(true)
  expect(fs.readFileSync(path.join(root, args.path), 'utf8')).toBe('original')
  state.config.mockResolvedValue(null)
  expect((await run({ ...args, path: 'images/other.png' })).isError).toBe(true)
  expect(state.request).not.toHaveBeenCalled()
})
it('图片目录链接即便指向工作区内部也被拒绝', async () => {
  const other = path.join(root, 'other'); fs.mkdirSync(other)
  fs.symlinkSync(other, path.join(root, 'images'), 'junction')
  expect((await run()).isError).toBe(true)
  expect(state.request).not.toHaveBeenCalled()
  expect(fs.readdirSync(other)).toEqual([])
})
it('没有显式工作区时不能把进程回退目录当成生图目标', async () => {
  context = { sessionId: 'session', workdir: root }
  expect((await run()).isError).toBe(true)
  expect(state.request).not.toHaveBeenCalled()
})
it('配置读取期间权限改变，在付费请求前终止', async () => {
  state.config.mockImplementation(async () => {
    loadRules(JSON.stringify([{ id: 'new-deny', type: 'file-write', action: 'deny', pattern: '.', enabled: true }]))
    return { model: 'fixture', baseUrl: 'https://example.test', apiKey: 'fixture' }
  })
  expect((await run()).isError).toBe(true)
  expect(state.request).not.toHaveBeenCalled()
  expect(fs.existsSync(path.join(root, 'images'))).toBe(false)
})
it('上游等待期间权限改变或取消，迟到结果不能写盘', async () => {
  const bytes = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'red' } }).png().toBuffer()
  state.request.mockImplementation(async () => { loadRules(JSON.stringify([{ id: 'new-deny', type: 'file-write', action: 'deny', pattern: '.', enabled: true }])); return { bytes } })
  expect((await run()).isError).toBe(true)
  expect(fs.existsSync(path.join(root, 'images'))).toBe(false)
  loadRules('[]')
  const controller = new AbortController(); context.signal = controller.signal
  state.request.mockImplementation(async () => { controller.abort(); return { bytes } })
  expect((await run()).isError).toBe(true)
  expect(fs.existsSync(path.join(root, 'images'))).toBe(false)
})

it('绑定资产配图时若取消发生在本地事务提交前，回滚数据库且清理生成的图片文件', async () => {
  context.roleId = 'luffy'
  const created = await createAsset({ roleId: 'luffy', kind: 'furniture', name: '草帽挂钩', payload: { description: '甲板门边的木挂钩。' } })
  if (!created.ok) throw new Error('资产初始化失败')
  assetDb.run("CREATE TRIGGER reject_asset_image BEFORE UPDATE ON companion_assets BEGIN SELECT RAISE(ABORT, 'fixture-asset-image-abort'); END")
  const result = await run({ ...args, path: 'images/aborted-link.png', targetAssetId: created.asset.id })
  expect(result.isError).toBe(true)
  expect(fs.existsSync(path.join(root, 'images', 'aborted-link.png'))).toBe(false)
  expect((await getAsset(created.asset.id))?.payload).not.toHaveProperty('image')
  assetDb.run('DROP TRIGGER reject_asset_image')
})
it('原子提交失败清理自己创建的临时文件，不能发布图片引用', async () => {
  vi.spyOn(fs, 'linkSync').mockImplementation(() => { throw new Error('fixture commit failure') })
  const result = await run()
  expect(result.isError).toBe(true)
  expect(result.generatedImages).toBeUndefined()
  expect(fs.readdirSync(path.join(root, 'images'))).toEqual([])
})

it('生成等待期间其他操作创建目标时，不覆盖、不发布引用也不留下临时文件', async () => {
  const response = await state.request()
  state.request.mockClear()
  state.request.mockImplementation(async () => {
    fs.mkdirSync(path.join(root, 'images'))
    fs.writeFileSync(path.join(root, args.path), 'new user file')
    return response
  })
  const result = await run()
  expect(result.isError).toBe(true)
  expect(result.generatedImages).toBeUndefined()
  expect(state.request).toHaveBeenCalledOnce()
  expect(fs.readFileSync(path.join(root, args.path), 'utf8')).toBe('new user file')
  expect(fs.readdirSync(path.join(root, 'images'))).toEqual(['example.png'])
})
