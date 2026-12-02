import { describe, expect, it, vi } from 'vitest'
import {
  ASSET_CATEGORY_OPTIONS,
  filterRegisteredAssets,
  isRuleOrArchiveAsset,
  matchesAssetCategoryFilter,
  partitionAssetsByRoleBucket,
  registeredAssetBody,
  registeredAssetClassification,
  registeredAssetDisplayGroup,
  registeredAssetGroup,
  registeredAssetKind,
  resolveDebugPageForAssetKey,
  resolveRuleAssetBucket,
  RULE_ASSET_BUCKETS,
  SHARED_ASSET_BUCKET,
  sortRegisteredAssetsForDisplay,
  uniqueRegisteredAssets,
} from '../../src/components/debug/registered-asset-review'
import type { ModelContextAsset } from '../../src/shared/types'

vi.mock('electron', () => ({ app: { getPath: () => 'C:/tmp/my-agent-test' }, safeStorage: { isEncryptionAvailable: () => false } }))
const { getPromptAssets } = await import('../../electron/main/prompts/registry')

const assets = getPromptAssets()
describe('正式提示词审阅展示规则', () => {
  it('真实目录按唯一 key 计数，提示词与其他来源分开且全部可达', () => {
    const doubled = [...assets, ...assets]
    expect(uniqueRegisteredAssets(doubled)).toHaveLength(assets.length)
    const prompts = filterRegisteredAssets(doubled, 'prompts', '', '')
    const other = filterRegisteredAssets(doubled, 'other', '', '')
    expect(prompts.every(asset => asset.assetType === 'prompt')).toBe(true)
    expect(prompts.length + other.length).toBe(assets.length)
    expect(filterRegisteredAssets(doubled, 'all', '', '')).toHaveLength(assets.length)
  })
  it('主对话优先、平台后置；名称和读取顺序不影响排序且不改输入', () => {
    const input = [...assets].reverse().map(asset => ({ ...asset, name: '变化的名称' }))
    const before = input.map(asset => asset.key)
    const sorted = filterRegisteredAssets(input, 'all', '', '')
    expect(sorted[0].purpose).toBe('主对话语义模块编译')
    expect(registeredAssetGroup(sorted.at(-1)!)).toBe('平台规则与上下文')
    expect(sorted.map(asset => asset.key)).toEqual(filterRegisteredAssets(assets, 'all', '', '').map(asset => asset.key))
    expect(input.map(asset => asset.key)).toEqual(before)
  })
  it('搜索真实用途、模板与定义；人物筛选保留共用来源', () => {
    const selected = assets.find(asset => asset.definitions?.length)!
    expect(filterRegisteredAssets(assets, 'all', '', selected.definitions![0]).some(asset => asset.key === selected.key)).toBe(true)
    expect(filterRegisteredAssets(assets, 'all', '', selected.purpose).some(asset => asset.key === selected.key)).toBe(true)
    const sample = assets[0]
    const input = [{ ...sample, key: 'a', roleIds: ['a'] }, { ...sample, key: 'b', roleIds: ['b'] }, { ...sample, key: 'shared', roleIds: [] }]
    expect(filterRegisteredAssets(input, 'all', 'a', '').map(asset => asset.key).sort()).toEqual(['a', 'shared'])
  })
  it('仅使用正文或模板，不把预览冒充实际正文；空字符串保持原值', () => {
    const base = { ...assets[0], content: undefined, locale: 'zh-CN', locales: {}, preview: '预览不能复制' } as ModelContextAsset
    expect(registeredAssetBody(base)).toBeNull()
    expect(registeredAssetKind(base)).toBe('动态组装')
    expect(registeredAssetBody({ ...base, content: '' })).toBe('')
    expect(registeredAssetBody({ ...base, locales: { 'zh-CN': { template: '{{real}}' } } })).toBe('{{real}}')
    expect(registeredAssetKind({ ...base, contentKind: 'schema', content: '{}' })).toBe('结构内容')
  })
  it('未知用途保留在其他定义，并显式标记待归类', () => {
    const unknown = { ...assets[0], key: 'unknown-definition', domain: undefined, category: 'companion', role: 'unknown' } as ModelContextAsset
    expect(registeredAssetGroup(unknown)).toBe('其他定义')
    expect(registeredAssetClassification(unknown)).toEqual({ group: '其他定义', fallback: true })
    expect(filterRegisteredAssets([unknown], 'all', '', '')).toHaveLength(1)
  })
  it('顶层通用/人物划分严格互斥且完备（不漏、不多、不重复），分组不丢弃任意资产', () => {
    const knownRoleIds = new Set(['luffy', 'nami', 'sanji', 'usopp', 'zoro'])
    const unique = uniqueRegisteredAssets(assets)
    const buckets = partitionAssetsByRoleBucket(unique, knownRoleIds)
    const seen = new Set<string>()
    for (const [bucketId, list] of buckets.entries()) {
      let groupedTotal = 0
      const groupCounts = new Map<string, number>()
      for (const item of list) {
        // 两两不相交：每条资产只能落入唯一一个顶层桶
        expect(seen.has(item.key)).toBe(false)
        seen.add(item.key)
        const groupLabel = registeredAssetDisplayGroup(item, bucketId).label
        groupCounts.set(groupLabel, (groupCounts.get(groupLabel) ?? 0) + 1)
      }
      for (const count of groupCounts.values()) groupedTotal += count
      expect(groupedTotal).toBe(list.length)
    }
    // 并集严格等于全量注册资产（不漏不多）
    expect(seen.size).toBe(unique.length)
    expect((buckets.get(SHARED_ASSET_BUCKET) ?? []).every(a => !a.roleIds?.length || a.roleIds.length > 1)).toBe(true)

    // 5 个具体资产分类严格互斥且完备
    const concreteCats = ASSET_CATEGORY_OPTIONS.filter(o => o.id !== 'all')
    let catSum = 0
    for (const item of unique) {
      const matched = concreteCats.filter(c => matchesAssetCategoryFilter(item, c.id))
      expect(matched, item.assetType).toHaveLength(1)
    }
    for (const c of concreteCats) {
      catSum += unique.filter(a => matchesAssetCategoryFilter(a, c.id)).length
    }
    expect(catSum).toBe(unique.length)
  })
  it('人物分组与组内排序按阅读心智排列：人格正文第一，场景与行为补充统一归组', () => {
    const knownRoleIds = new Set(['luffy', 'nami', 'sanji', 'usopp', 'zoro'])
    const prompts = uniqueRegisteredAssets(assets).filter(a => matchesAssetCategoryFilter(a, 'prompts'))
    const luffyPrompts = partitionAssetsByRoleBucket(prompts, knownRoleIds).get('luffy') ?? []
    const sorted = sortRegisteredAssetsForDisplay(luffyPrompts, 'luffy')
    const identityGroup = sorted.filter(a => registeredAssetDisplayGroup(a, 'luffy').label === '人设与世界档案')
    const sceneBehaviorGroup = sorted.filter(a => registeredAssetDisplayGroup(a, 'luffy').label === '场景与行为补充')

    expect(identityGroup.length + sceneBehaviorGroup.length).toBe(luffyPrompts.length)
    expect(identityGroup[0]?.source.endsWith('/protected.md')).toBe(true)
    expect(identityGroup[1]?.source.endsWith('/mutable.default.md')).toBe(true)
    // 场景和行为补充（包括日程、补叙）统一收在「场景与行为补充」中，不混入人设档案
    expect(identityGroup.some(a => a.source.includes('/behaviors/') || a.source.includes('/scenes/'))).toBe(false)
    expect(sceneBehaviorGroup.some(a => a.source.endsWith('/behaviors/day-script.md'))).toBe(true)
    expect(sceneBehaviorGroup.some(a => a.source.endsWith('/behaviors/catchup.md'))).toBe(true)
    // 场景排在行为补充前面
    const firstSceneIdx = sceneBehaviorGroup.findIndex(a => a.source.includes('/scenes/'))
    const firstBehaviorIdx = sceneBehaviorGroup.findIndex(a => a.source.includes('/behaviors/'))
    expect(firstSceneIdx).toBeGreaterThanOrEqual(0)
    expect(firstBehaviorIdx).toBeGreaterThan(firstSceneIdx)

    // 通用模板：主对话组装第一，功能合同和探测兜底排在核心提示词之后
    const sharedPrompts = partitionAssetsByRoleBucket(prompts, knownRoleIds).get(SHARED_ASSET_BUCKET) ?? []
    const sortedShared = sortRegisteredAssetsForDisplay(sharedPrompts, SHARED_ASSET_BUCKET)
    const mainGroup = sortedShared.filter(a => registeredAssetDisplayGroup(a, SHARED_ASSET_BUCKET).label === '主对话与平台规则')
    expect(mainGroup[0]?.key).toBe('prompt-compiler')
    const contractIdx = mainGroup.findIndex(a => a.key.startsWith('feature:'))
    const smokeIdx = mainGroup.findIndex(a => a.key === 'connection-test')
    expect(contractIdx).toBeGreaterThan(0)
    expect(smokeIdx).toBeGreaterThan(contractIdx)
  })
  it('规则与出厂档案 5 桶严格互斥完备，且调用链资产深链按前缀精准路由', () => {
    const validRuleBuckets = new Set(RULE_ASSET_BUCKETS.map(b => b.id))
    const ruleAssets = uniqueRegisteredAssets(assets).filter(isRuleOrArchiveAsset)
    for (const item of ruleAssets) {
      expect(validRuleBuckets.has(resolveRuleAssetBucket(item))).toBe(true)
    }
    expect(resolveDebugPageForAssetKey('prompt-compiler')).toBe('assets')
    expect(resolveDebugPageForAssetKey('role-luffy-protected-md')).toBe('assets')
    expect(resolveDebugPageForAssetKey('tool:file_read')).toBe('tools')
    expect(resolveDebugPageForAssetKey('skill:my-skill')).toBe('tools')
    expect(resolveDebugPageForAssetKey('subagent:research')).toBe('tools')
    expect(resolveDebugPageForAssetKey('mcp://srv/tool')).toBe('tools')
    expect(resolveDebugPageForAssetKey('permission:auto')).toBe('rules')
    expect(resolveDebugPageForAssetKey('memory-strategy:extraction')).toBe('rules')
    expect(resolveDebugPageForAssetKey('provider:openai')).toBe('rules')
    expect(resolveDebugPageForAssetKey('agent-host:agent-capability:persona.read')).toBe('rules')
    expect(resolveDebugPageForAssetKey('companion:default:luffy:manifest')).toBe('rules')
    expect(resolveDebugPageForAssetKey('eval-case:demo')).toBe('eval-cases')
    expect(resolveDebugPageForAssetKey('eval-grader:demo:1')).toBe('eval-cases')
    expect(resolveRuleAssetBucket({ assetType: 'provider-capability', key: 'agent-host:agent-capability:persona.read', name: 'Agent Capability · persona.read' })).toBe('security')
    expect(resolveRuleAssetBucket({ assetType: 'provider-capability', key: 'provider:openai', name: '模型 Provider · OpenAI Compatible' })).toBe('model')
    // 边界：未来新增大白话命名的内置伙伴策略（无“策略/规则”字样）也能依据结构化字段落入伙伴生活规则
    expect(resolveRuleAssetBucket({ assetType: 'companion-life', key: 'companion:policy:morning-rhythm', name: '晨间节律参数', ownership: 'builtin' })).toBe('companion-rules')
    expect(resolveRuleAssetBucket({ assetType: 'companion-scene', key: 'companion:default:canon-new', name: '新世界观索引', ownership: 'role-pack' })).toBe('character-archives')
    // 边界：未来新增的角色场景/行为文件按目录分段排序，不会把新场景排到行为补充后面
    const sample = assets[0]
    const futureRoleFiles = [
      { ...sample, key: 'role-luffy-behaviors-day-script-md', source: 'electron/main/companion/universes/default/roles/luffy/behaviors/day-script.md', roleIds: ['luffy'] },
      { ...sample, key: 'role-luffy-scenes-morning-md', source: 'electron/main/companion/universes/default/roles/luffy/scenes/morning.md', roleIds: ['luffy'] },
      { ...sample, key: 'role-luffy-behaviors-new-habit-md', source: 'electron/main/companion/universes/default/roles/luffy/behaviors/new-habit.md', roleIds: ['luffy'] },
    ]
    const sortedFuture = sortRegisteredAssetsForDisplay(futureRoleFiles, 'luffy')
    expect(sortedFuture.map(a => a.key)).toEqual([
      'role-luffy-scenes-morning-md',
      'role-luffy-behaviors-day-script-md',
      'role-luffy-behaviors-new-habit-md',
    ])
  })
})
