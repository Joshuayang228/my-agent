import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  isValidBackupRoleVisualOverrides,
  listRoleVisualOverrides,
  readRoleVisualOverrideBytes,
  resetRoleVisualOverride,
  restoreRoleVisualOverrides,
  saveRoleVisualOverride,
} from '../../electron/main/companion/identity/visual-overrides'
import {
  deriveAssetDefaultImageCategory,
  resolveManagedCompanionImageTarget,
} from '../../electron/main/tools/builtins/image-generate'
import {
  shouldSkipAutomaticMomentImage,
  STALE_MOMENT_MEDIA_ATTEMPT_MS,
} from '../../electron/main/companion/life/automatic-moment-media'

describe('companion world media pipeline (Batch B)', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-media-b-'))
  })

  afterEach(() => {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ }
  })

  it('isolates role visual overrides by universeId while preserving default legacy path and backup round-trip', async () => {
    const redPng = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#cc2222' } }).png().toBuffer()
    const bluePng = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#2244cc' } }).png().toBuffer()

    const savedDefault = await saveRoleVisualOverride('luffy', 'avatar', redPng, { rootDir: tmpDir, universeId: 'default' })
    const savedAlt = await saveRoleVisualOverride('luffy', 'avatar', bluePng, { rootDir: tmpDir, universeId: 'cyber-tokyo' })
    expect(savedDefault.ok).toBe(true)
    expect(savedAlt.ok).toBe(true)

    // Default universe stays at legacy <root>/luffy/avatar.png; non-default at <root>/universes/<uId>/luffy/avatar.png
    expect(fs.existsSync(path.join(tmpDir, 'luffy', 'avatar.png'))).toBe(true)
    expect(fs.existsSync(path.join(tmpDir, 'universes', 'cyber-tokyo', 'luffy', 'avatar.png'))).toBe(true)

    const defaultBytes = readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: tmpDir })
    const altBytes = readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: tmpDir, universeId: 'cyber-tokyo' })
    expect(defaultBytes).not.toBeNull()
    expect(altBytes).not.toBeNull()
    expect(defaultBytes!.bytes.equals(altBytes!.bytes)).toBe(false)

    // Export + validate + restore into a fresh directory
    const exported = listRoleVisualOverrides({ rootDir: tmpDir })
    expect(exported).toHaveLength(2)
    expect(isValidBackupRoleVisualOverrides(exported)).toBe(true)

    const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-media-b-restore-'))
    try {
      const restored = await restoreRoleVisualOverrides(exported, { rootDir: restoreDir })
      expect(restored.restored).toBe(2)
      expect(readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: restoreDir })?.bytes.equals(defaultBytes!.bytes)).toBe(true)
      expect(readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: restoreDir, universeId: 'cyber-tokyo' })?.bytes.equals(altBytes!.bytes)).toBe(true)

      // Resetting alt universe does not affect default universe
      expect(resetRoleVisualOverride('luffy', 'avatar', { rootDir: restoreDir, universeId: 'cyber-tokyo' })).toEqual({ ok: true })
      expect(readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: restoreDir, universeId: 'cyber-tokyo' })).toBeNull()
      expect(readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: restoreDir })).not.toBeNull()

      restored.rollback()
      expect(readRoleVisualOverrideBytes('luffy', 'avatar', { rootDir: restoreDir })).toBeNull()
    } finally {
      fs.rmSync(restoreDir, { recursive: true, force: true })
    }
  })

  it('resolveManagedCompanionImageTarget writes under companion-media/images and rejects invalid names', () => {
    const target = resolveManagedCompanionImageTarget(`test-photo-${Date.now()}.png`)
    expect(path.basename(target.directory)).toBe('images')
    expect(path.basename(path.dirname(target.directory))).toBe('companion-media')
    expect(() => resolveManagedCompanionImageTarget('../escape.png')).toThrow()
    expect(() => resolveManagedCompanionImageTarget('bad name.png')).toThrow()
  })

  it('deriveAssetDefaultImageCategory prevents character injection for still-life and room assets (Batch C)', () => {
    expect(deriveAssetDefaultImageCategory({ kind: 'wardrobe', payload: { recordType: 'garment' } })).toBe('mood')
    expect(deriveAssetDefaultImageCategory({ kind: 'wardrobe', payload: { recordType: 'outfit' } })).toBe('outing')
    expect(deriveAssetDefaultImageCategory({ kind: 'wardrobe', payload: { recordType: 'wear-state' } })).toBe('outing')
    expect(deriveAssetDefaultImageCategory({ kind: 'culture', payload: {} })).toBe('mood')
    expect(deriveAssetDefaultImageCategory({ kind: 'keepsake', payload: {} })).toBe('mood')
    expect(deriveAssetDefaultImageCategory({ kind: 'home', payload: {} })).toBe('scenery')
    expect(deriveAssetDefaultImageCategory({ kind: 'footprints', payload: {} })).toBe('scenery')
  })

  it('shouldSkipAutomaticMomentImage ignores stale started attempts older than 10 minutes (Batch C)', () => {
    const now = new Date('2026-12-03T15:00:00+08:00').getTime()
    // Fresh started attempt + current attempt (> maxPerDay=1) => skips
    expect(shouldSkipAutomaticMomentImage({
      attemptedAt: now,
      maxPerDay: 1,
      priorAttempts: [
        { attemptedAt: now - 2 * 60 * 1000, status: 'started' },
        { attemptedAt: now, status: 'started' },
      ],
    })).toBe(true)

    // Stale started attempt (> 10 min ago) does NOT consume quota
    expect(shouldSkipAutomaticMomentImage({
      attemptedAt: now,
      maxPerDay: 1,
      priorAttempts: [
        { attemptedAt: now - STALE_MOMENT_MEDIA_ATTEMPT_MS - 1000, status: 'started' },
        { attemptedAt: now, status: 'started' },
      ],
    })).toBe(false)
  })
})
