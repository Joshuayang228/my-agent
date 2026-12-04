import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompanionAsset } from '../../electron/main/companion/life/assets'

const mockListAssets = vi.fn()
const mockLoadRolePack = vi.fn()
const mockLoadRoleReferenceImages = vi.fn()
const mockResolveRoleAssetFilePath = vi.fn()
const mockResolveRoleUniverseId = vi.fn()
const mockBuildRosterLines = vi.fn()
const mockReadRoleVisualOverrideBytes = vi.fn()

vi.mock('../../electron/main/companion/identity/loader', () => ({
  loadRolePack: (...args: unknown[]) => mockLoadRolePack(...args),
  loadRoleReferenceImages: (...args: unknown[]) => mockLoadRoleReferenceImages(...args),
  resolveRoleAssetFilePath: (...args: unknown[]) => mockResolveRoleAssetFilePath(...args),
  resolveRoleUniverseId: (...args: unknown[]) => mockResolveRoleUniverseId(...args),
}))

vi.mock('../../electron/main/companion/identity/visual-overrides', () => ({
  readRoleVisualOverrideBytes: (...args: unknown[]) => mockReadRoleVisualOverrideBytes(...args),
}))

vi.mock('../../electron/main/companion/cast/roster', () => ({
  buildRosterLines: (...args: unknown[]) => mockBuildRosterLines(...args),
}))

vi.mock('../../electron/main/companion/life/assets', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../electron/main/companion/life/assets')>()
  return {
    ...actual,
    listAssets: (...args: unknown[]) => mockListAssets(...args),
    getCurrentWearingSummary: async (roleId: string) => {
      const wardrobe = await mockListAssets(roleId, { kind: 'wardrobe' })
      return actual.resolveCurrentWearingSummary(wardrobe ?? [])
    },
  }
})

import { resolveCurrentWearingSummary } from '../../electron/main/companion/life/assets'
import { ANTI_CLONE_REF_SHEET_GUARD, prepareCompanionImageGen } from '../../electron/main/companion/life/image-gen-prep'

function makeAsset(partial: Partial<CompanionAsset> & Pick<CompanionAsset, 'id' | 'kind' | 'name'>): CompanionAsset {
  return {
    roleId: 'luffy',
    payload: {},
    acquiredAt: 1_700_000_000_000,
    sourceEventId: null,
    ...partial,
  }
}

describe('companion world media pipeline (Batch A)', () => {
  let tmpDir: string
  let outfitImgPath: string
  let roomImgPath: string
  let refSheetPath: string

  beforeEach(() => {
    vi.clearAllMocks()
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-media-a-'))
    outfitImgPath = path.join(tmpDir, 'outfit.png')
    roomImgPath = path.join(tmpDir, 'room.png')
    refSheetPath = path.join(tmpDir, 'ref-sheet.png')
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03])
    fs.writeFileSync(outfitImgPath, fakePng)
    fs.writeFileSync(roomImgPath, fakePng)
    fs.writeFileSync(refSheetPath, fakePng)

    mockResolveRoleUniverseId.mockReturnValue('default')
    mockBuildRosterLines.mockReturnValue([])
    mockLoadRoleReferenceImages.mockReturnValue([])
    mockResolveRoleAssetFilePath.mockReturnValue(null)
    mockReadRoleVisualOverrideBytes.mockReturnValue(null)
    mockLoadRolePack.mockReturnValue({
      id: 'luffy',
      name: '路飞',
      profile: { appearance: { artStyle: '手绘海风动画风', overall: '阳光少年', hair: '黑发', eyes: '黑眸', build: '精干', clothingStyle: '红背心', distinguishingFeatures: ['左眼下小疤'] } },
      worldDefaults: { rooms: [{ id: 'deck', name: '甲板', visualPath: 'visual/deck.png' }] },
    })
  })

  afterEach(() => {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ }
  })

  it('resolveCurrentWearingSummary reads true wear-state, matches outfit, and prefers runtime payload.image', () => {
    const assets: CompanionAsset[] = [
      makeAsset({ id: 'g-top', kind: 'wardrobe', name: '红马甲', payload: { recordType: 'garment', category: 'top' } }),
      makeAsset({ id: 'g-hat', kind: 'wardrobe', name: '草帽', payload: { recordType: 'garment', category: 'accessory' } }),
      makeAsset({
        id: 'outfit-1',
        kind: 'wardrobe',
        name: '出海常服',
        payload: {
          recordType: 'outfit',
          slots: { top: 'g-top', accessory: 'g-hat' },
          visualPath: 'visual/outfit-default.png',
        },
      }),
      makeAsset({
        id: 'wear-1',
        kind: 'wardrobe',
        name: '当前穿搭',
        payload: {
          recordType: 'wear-state',
          slots: { top: 'g-top', accessory: 'g-hat' },
          image: { id: 'a'.repeat(64), path: outfitImgPath, mimeType: 'image/png', width: 512, height: 512, byteLength: 11 },
        },
      }),
    ]

    const summary = resolveCurrentWearingSummary(assets)
    expect(summary).not.toBeNull()
    expect(summary!.label).toBe('出海常服（红马甲、草帽）')
    expect(summary!.garmentNames).toEqual(['红马甲', '草帽'])
    expect(summary!.image?.path).toBe(outfitImgPath)
    expect(summary!.visualPath).toBe('visual/outfit-default.png')
  })

  it('resolveCurrentWearingSummary ignores legacy fake payload.wearing when no wear-state exists', () => {
    const assets: CompanionAsset[] = [
      makeAsset({ id: 'g-1', kind: 'wardrobe', name: '旧衬衫', payload: { recordType: 'garment', wearing: true } }),
    ]
    expect(resolveCurrentWearingSummary(assets)).toBeNull()
  })

  it('prepareCompanionImageGen uses wear-state outfit image, avatar override, and runtime home asset image', async () => {
    const overridePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x09])
    mockReadRoleVisualOverrideBytes.mockReturnValue({ bytes: overridePng, mimeType: 'image/png' })
    mockListAssets.mockImplementation(async (_roleId: string, opts?: { kind?: string }) => {
      if (opts?.kind === 'wardrobe') {
        return [
          makeAsset({ id: 'g-top', kind: 'wardrobe', name: '海风卫衣', payload: { recordType: 'garment', category: 'top' } }),
          makeAsset({
            id: 'wear-1',
            kind: 'wardrobe',
            name: '当前穿搭',
            payload: {
              recordType: 'wear-state',
              slots: { top: 'g-top' },
              image: { id: 'b'.repeat(64), path: outfitImgPath, mimeType: 'image/png', width: 512, height: 512, byteLength: 11 },
            },
          }),
        ]
      }
      if (opts?.kind === 'home') {
        return [
          makeAsset({
            id: 'home-deck',
            kind: 'home',
            name: '阳光甲板',
            payload: {
              roomId: 'deck',
              image: { id: 'c'.repeat(64), path: roomImgPath, mimeType: 'image/png', width: 512, height: 512, byteLength: 11 },
            },
          }),
        ]
      }
      return []
    })

    const prepared = await prepareCompanionImageGen({
      roleId: 'luffy',
      description: '在甲板上吹海风',
      category: 'outing',
      homeRoomId: 'deck',
      useDirector: false,
    })

    expect(prepared.refLabels).toEqual(['avatar-override:luffy', 'outfit:海风卫衣', 'room-asset:home-deck'])
    expect(prepared.referenceImages).toHaveLength(3)
    expect(prepared.visualAnchor).toContain('当前穿着：海风卫衣')
    expect(prepared.visualAnchor).not.toContain(ANTI_CLONE_REF_SHEET_GUARD)
  })

  it('prepareCompanionImageGen attaches mentioned cast avatar and appearance in hangout scenes', async () => {
    const zoroRef = { bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x05]), mimeType: 'image/png' as const }
    mockResolveRoleAssetFilePath.mockImplementation((_roleId: string, rel: string) => {
      if (rel.includes('ref-sheet-luffy')) return refSheetPath
      return null
    })
    mockBuildRosterLines.mockReturnValue([
      { otherId: 'zoro', otherName: '索隆', relationType: '伙伴', text: '剑士伙伴' },
    ])
    mockLoadRolePack.mockImplementation((roleId: string) => {
      if (roleId === 'zoro') {
        return {
          id: 'zoro',
          name: '索隆',
          profile: { appearance: { overall: '冷静剑士', hair: '绿发短发', eyes: '锐利眼神', build: '结实', clothingStyle: '深绿剑士服', distinguishingFeatures: ['三枚耳坠'] } },
        }
      }
      return {
        id: 'luffy',
        name: '路飞',
        profile: { appearance: { artStyle: '手绘海风动画风', overall: '阳光少年', hair: '黑发', eyes: '黑眸', build: '精干', clothingStyle: '红背心', distinguishingFeatures: ['左眼下小疤'] } },
      }
    })
    mockLoadRoleReferenceImages.mockImplementation((roleId: string) => (roleId === 'zoro' ? [zoroRef] : []))
    mockListAssets.mockResolvedValue([])

    const prepared = await prepareCompanionImageGen({
      roleId: 'luffy',
      description: '和索隆在甲板上干杯大笑',
      category: 'hangout',
      useDirector: false,
    })

    expect(prepared.refLabels).toEqual(['ref-sheet-luffy.png', 'cast:zoro'])
    expect(prepared.visualAnchor).toContain('同框伙伴 索隆')
    expect(prepared.visualAnchor).toContain(ANTI_CLONE_REF_SHEET_GUARD)
  })
})
