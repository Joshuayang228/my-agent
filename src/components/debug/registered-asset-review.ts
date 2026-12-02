import type { AgentAssetUsageEvidence, ModelContextAsset } from '../../shared/types'
import { formatLLMCallerLabel } from '../../shared/llm-callers'
import { REVIEW_SECTIONS } from './asset-review-layout'

export type AssetReviewScope = 'prompts' | 'other' | 'all'
export type AssetCategoryFilter = 'prompts' | 'character-files' | 'policies' | 'tools' | 'evals' | 'all'

export const ASSET_CATEGORY_OPTIONS: ReadonlyArray<{ id: AssetCategoryFilter; label: string }> = [
  { id: 'prompts', label: '提示词' },
  { id: 'character-files', label: '角色档案' },
  { id: 'policies', label: '模型与安全策略' },
  { id: 'tools', label: '工具与技能' },
  { id: 'evals', label: '评测与验收' },
  { id: 'all', label: '全部资产' },
]

export function matchesAssetCategoryFilter(asset: Pick<ModelContextAsset, 'assetType'>, category: AssetCategoryFilter): boolean {
  if (category === 'all') return true
  if (category === 'prompts') return asset.assetType === 'prompt'
  if (category === 'character-files') {
    return ['companion-manifest', 'companion-profile', 'companion-world', 'companion-scene', 'companion-life'].includes(asset.assetType)
  }
  if (category === 'policies') {
    return ['provider-capability', 'provider-policy', 'provider-preset', 'permission-policy', 'sandbox-policy', 'memory-strategy'].includes(asset.assetType)
  }
  if (category === 'tools') {
    return ['tool-schema', 'skill', 'subagent-role'].includes(asset.assetType)
  }
  return ['eval-judge', 'eval-case', 'eval-grader'].includes(asset.assetType)
}

export function registeredAssetBody(asset: ModelContextAsset): string | null {
  return asset.content ?? asset.locales[asset.locale]?.template ?? null
}
export function registeredAssetKind(asset: ModelContextAsset): string {
  if (registeredAssetBody(asset) === null) return '动态组装'
  return ['schema', 'data'].includes(asset.contentKind) ? '结构内容' : asset.contentKind === 'template' ? '模板' : '静态正文'
}
/** 背景：注册加载顺序不代表审阅优先级；意图：仅用已登记语义分类，不从显示名或正文猜用途。
 * 约束：未知用途不提升，角色关联不证明实际注入；分类和排序不得写回注册表或改变编译顺序。
 */
function section(asset: ModelContextAsset): keyof typeof REVIEW_SECTIONS | undefined {
  const domainSection: Record<string, keyof typeof REVIEW_SECTIONS> = {
    conversation: 'conversation', character: 'identity', life: 'world', social: 'social', visual: 'visual',
    memory: 'memory', proactive: 'proactive', tools: 'tools', platform: 'platform', evaluation: 'evaluation',
  }
  if (asset.domain && domainSection[asset.domain]) return domainSection[asset.domain]
  const uses = asset.roleUses?.map(use => use.purpose) ?? []
  if (asset.purpose === '主对话语义模块编译' || asset.role === 'companion' || uses.includes('行为')) return 'conversation'
  if (uses.includes('身份') || ['companion-manifest', 'companion-profile'].includes(asset.assetType)) return 'identity'
  if (uses.includes('成长与关系') || asset.role === 'companion-growth') return 'growth'
  if (uses.includes('生活情境') || ['companion-world', 'companion-scene', 'companion-life'].includes(asset.assetType) || ['companion-orchestrator', 'companion-background'].includes(asset.role)) return 'world'
  if (asset.assetType === 'memory-strategy' || ['memory-runtime', 'profile-extractor', 'embedding-runtime'].includes(asset.role) || asset.category === 'memory') return 'memory'
  if (['tool-schema', 'skill', 'subagent-role'].includes(asset.assetType) || ['tool', 'skill', 'subagent', 'external'].includes(asset.category)) return 'tools'
  if (asset.assetType.startsWith('eval-') || asset.category === 'eval' || asset.role === 'eval-judge') return 'evaluation'
  if (asset.assetType.startsWith('provider-') || asset.category === 'provider') return 'model'
  if (['system', 'context', 'ui', 'permission'].includes(asset.category) || ['permission-policy', 'sandbox-policy'].includes(asset.assetType)) return 'platform'
  return undefined
}
export function registeredAssetGroup(asset: ModelContextAsset): string {
  const value = section(asset)
  return value ? REVIEW_SECTIONS[value].label : '其他定义'
}
export function registeredAssetClassification(asset: ModelContextAsset): { group: string; fallback: boolean } {
  const value = section(asset)
  return { group: value ? REVIEW_SECTIONS[value].label : '其他定义', fallback: !value }
}
export function uniqueRegisteredAssets(assets: readonly ModelContextAsset[]): ModelContextAsset[] {
  return [...new Map(assets.map(asset => [asset.key, asset])).values()]
}
export function inReviewScope(asset: ModelContextAsset, scope: AssetReviewScope): boolean {
  return scope === 'all' || (scope === 'prompts' ? asset.assetType === 'prompt' : asset.assetType !== 'prompt')
}
export function filterRegisteredAssets(assets: readonly ModelContextAsset[], scope: AssetReviewScope, roleId: string, query: string): ModelContextAsset[] {
  const rank = (asset: ModelContextAsset) => { const value = section(asset); return value ? REVIEW_SECTIONS[value].priority : 90 }
  const needle = query.trim().toLocaleLowerCase()
  return uniqueRegisteredAssets(assets).filter(asset => inReviewScope(asset, scope) &&
    (!roleId || !asset.roleIds?.length || asset.roleIds.includes(roleId)) &&
    [asset.name, asset.key, asset.purpose, asset.source, ...(asset.definitions ?? []), registeredAssetBody(asset), ...asset.slots.flatMap(slot => [slot.name, slot.source])].filter(Boolean).join(' ').toLocaleLowerCase().includes(needle),
  ).sort((a, b) => rank(a) - rank(b) || (a.purpose === '主对话语义模块编译' ? 0 : 1) - (b.purpose === '主对话语义模块编译' ? 0 : 1) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
}

export const SHARED_ASSET_BUCKET = '__shared__' as const
export const OTHER_ROLES_ASSET_BUCKET = '__other_roles__' as const
export type AssetRoleBucket = typeof SHARED_ASSET_BUCKET | typeof OTHER_ROLES_ASSET_BUCKET | string

/**
 * 严格互斥且完备的顶层归属划分：
 * - 无 roleIds 或绑定多角色 → 通用模板（__shared__）
 * - 唯一绑定已知角色 → 该角色 ID
 * - 唯一绑定未知角色 → 其他角色兜底（__other_roles__），绝不静默丢弃
 */
export function resolveAssetRoleBucket(
  asset: Pick<ModelContextAsset, 'roleIds'>,
  knownRoleIds: ReadonlySet<string>,
): AssetRoleBucket {
  const roles = asset.roleIds?.filter(Boolean) ?? []
  if (roles.length !== 1) return SHARED_ASSET_BUCKET
  return knownRoleIds.has(roles[0]) ? roles[0] : OTHER_ROLES_ASSET_BUCKET
}

/**
 * 将唯一资产集按顶层作用域严格切分为两两不相交、并集等于全集的桶。
 */
export function partitionAssetsByRoleBucket(
  assets: readonly ModelContextAsset[],
  knownRoleIds: ReadonlySet<string>,
): Map<AssetRoleBucket, ModelContextAsset[]> {
  const unique = uniqueRegisteredAssets(assets)
  const buckets = new Map<AssetRoleBucket, ModelContextAsset[]>()
  for (const asset of unique) {
    const bucket = resolveAssetRoleBucket(asset, knownRoleIds)
    const list = buckets.get(bucket)
    if (list) list.push(asset)
    else buckets.set(bucket, [asset])
  }
  return buckets
}

const SHARED_DISPLAY_GROUPS: Record<keyof typeof REVIEW_SECTIONS, { label: string; priority: number }> = {
  conversation: { label: '主对话与平台规则', priority: 10 },
  platform: { label: '主对话与平台规则', priority: 10 },
  world: { label: '伙伴日常与主动行为', priority: 20 },
  proactive: { label: '伙伴日常与主动行为', priority: 20 },
  social: { label: '社交与视觉', priority: 30 },
  visual: { label: '社交与视觉', priority: 30 },
  memory: { label: '记忆与成长', priority: 40 },
  growth: { label: '记忆与成长', priority: 40 },
  identity: { label: '记忆与成长', priority: 40 },
  tools: { label: '工具、技能与验收', priority: 50 },
  evaluation: { label: '工具、技能与验收', priority: 50 },
  model: { label: '工具、技能与验收', priority: 50 },
}

const ROLE_SCENE_OR_BEHAVIOR_RE = /(?:^|:|\/)(?:scenes|behaviors)\//
const ROLE_IDENTITY_OR_TIMELINE_RE = /(?:^|:|\/)(?:protected\.md|mutable\.default\.md|voice\.md|summary\.txt|timeline\/)/

export function registeredAssetDisplayGroup(
  asset: ModelContextAsset,
  bucket: AssetRoleBucket,
): { label: string; priority: number } {
  if (bucket !== SHARED_ASSET_BUCKET) {
    if (ROLE_SCENE_OR_BEHAVIOR_RE.test(asset.key) || ROLE_SCENE_OR_BEHAVIOR_RE.test(asset.source)) {
      return { label: '场景与行为补充', priority: 20 }
    }
    const sec = section(asset)
    if (
      ROLE_IDENTITY_OR_TIMELINE_RE.test(asset.key)
      || ROLE_IDENTITY_OR_TIMELINE_RE.test(asset.source)
      || sec === 'identity'
      || sec === 'world'
      || ['companion-manifest', 'companion-profile', 'companion-world'].includes(asset.assetType)
    ) {
      return { label: '人设与世界档案', priority: 10 }
    }
    return { label: '场景与行为补充', priority: 20 }
  }
  const sec = section(asset)
  return sec ? SHARED_DISPLAY_GROUPS[sec] : { label: '其他定义', priority: 90 }
}

const ROLE_FILE_ORDER: Record<string, number> = {
  // 人设与世界档案：我是谁 → 我现在怎样 → 我怎么说话 → 我经历过什么
  'protected.md': 10,
  'mutable.default.md': 20,
  'voice.md': 30,
  'summary.txt': 40,
  'timeline/continuity.md': 50,
  'timeline/current.json': 60,
  'timeline/canon.json': 70,
  'timeline/interaction.json': 80,
  'timeline/character-view.json': 90,
  'timeline/canon.md': 95,
  'timeline/external-evidence.md': 98,
  // 场景与行为补充：见面/日常场景 → 各功能行为补充
  'scenes/first-contact.md': 110,
  'scenes/display.md': 120,
  'scenes/interact.md': 130,
  'scenes/execute.md': 140,
  'behaviors/day-script.md': 210,
  'behaviors/catchup.md': 220,
  'behaviors/moment-polish.md': 230,
  'behaviors/reflection.md': 240,
}

const ROLE_ASSET_TYPE_ORDER: Partial<Record<ModelContextAsset['assetType'], number>> = {
  'companion-manifest': 15,
  'companion-profile': 25,
  'companion-world': 45,
  'companion-scene': 150,
  'companion-life': 250,
}

const SHARED_AUXILIARY_KEYS = new Set([
  'connection-test',
  'model-smoke',
  'model-thinking-probe',
  'default-system',
  'playground-default-system',
  'permission-denial',
  'tool-result-safety',
  'output-recovery',
  'user-custom-system-prompt',
  'time-context',
  'workspace-context',
])

function extractRoleFileSuffix(asset: Pick<ModelContextAsset, 'key' | 'source'>): string | null {
  const keyMatch = /^role:[^:]+:(.+)$/.exec(asset.key)
  if (keyMatch) return keyMatch[1]
  const srcMatch = /\/roles\/[^/]+\/(.+)$/.exec(asset.source)
  return srcMatch ? srcMatch[1] : null
}

function withinGroupPriority(asset: ModelContextAsset, bucket: AssetRoleBucket): number {
  if (bucket !== SHARED_ASSET_BUCKET) {
    const suffix = extractRoleFileSuffix(asset)
    if (suffix && Object.hasOwn(ROLE_FILE_ORDER, suffix)) {
      return ROLE_FILE_ORDER[suffix]
    }
    // 未来新增角色文件按目录分段兜底，保证新场景仍在行为补充之前、新时间线仍在人设正文之后
    if (suffix?.startsWith('timeline/')) return 99
    if (suffix?.startsWith('scenes/')) return 190
    if (suffix?.startsWith('behaviors/')) return 290
    return ROLE_ASSET_TYPE_ORDER[asset.assetType] ?? 500
  }
  if (asset.key === 'prompt-compiler' || asset.purpose === '主对话语义模块编译') return 10
  if (asset.key === 'prompt-composition-engine') return 15
  if (asset.key === 'companion-compiler') return 18
  if (asset.key.startsWith('feature:')) return 200
  if (SHARED_AUXILIARY_KEYS.has(asset.key)) return 300
  return 100
}

/**
 * 按审阅阅读心智对当前可见资产排序：先按展示分组，再按组内核心度，同档保留注册表原始声明顺序。
 *
 * 背景：此前组内按英文 key 字母序排列，导致角色页「补叙行为补充」排在「PROTECTED 人格正文」前面，
 *       通用页「功能合同」「连接测试」穿插在核心主干提示词之间。
 * 设计意图：人物页固定「核心人设 → 状态/语气 → 经历时间线」「场景 → 行为补充」；通用页按「主入口 → 核心提示词 → 功能合同 → 辅助/兜底」4 档排序。
 * 关键约束：仅影响 UI 展示顺序，不回写注册表，也不改变底层编译顺序。
 */
export function sortRegisteredAssetsForDisplay(
  assets: readonly ModelContextAsset[],
  bucket: AssetRoleBucket,
): ModelContextAsset[] {
  return [...assets].sort((a, b) => {
    const ga = registeredAssetDisplayGroup(a, bucket)
    const gb = registeredAssetDisplayGroup(b, bucket)
    if (ga.priority !== gb.priority) return ga.priority - gb.priority
    const pa = withinGroupPriority(a, bucket)
    const pb = withinGroupPriority(b, bucket)
    if (pa !== pb) return pa - pb
    return 0
  })
}

export function matchesAssetSearchQuery(asset: ModelContextAsset, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return true
  return [
    asset.name,
    asset.key,
    asset.purpose,
    asset.source,
    ...(asset.definitions ?? []),
    registeredAssetBody(asset),
    ...asset.slots.flatMap(slot => [slot.name, slot.source]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase()
    .includes(needle)
}

export function formatAssetDisplayName(
  asset: ModelContextAsset,
  roleNameById: ReadonlyMap<string, string>,
  activeBucket: AssetRoleBucket,
): string {
  let name = asset.name
  for (const [id, zhName] of roleNameById.entries()) {
    const prefixRe = new RegExp(`^${id}\\s*·\\s*`, 'i')
    if (prefixRe.test(name)) {
      name = activeBucket === id ? name.replace(prefixRe, '') : name.replace(prefixRe, `${zhName} · `)
      break
    }
    if (activeBucket === id) {
      const zhPrefixRe = new RegExp(`^${zhName}\\s*·\\s*`)
      if (zhPrefixRe.test(name)) {
        name = name.replace(zhPrefixRe, '')
        break
      }
    }
  }
  return name.trim() || asset.name
}

const USAGE_KIND_LABELS: Record<string, string> = {
  'llm-input': '模型调用',
  'provider-route': '模型路由',
  'provider-policy': '模型策略',
  'tool-available': '工具可用',
  'tool-execution': '工具执行',
  'memory-operation': '记忆操作',
  'permission-decision': '权限决策',
  'skill-activation': '技能激活',
}

export function formatAssetUsageKindLabel(usageKind: string): string {
  return Object.hasOwn(USAGE_KIND_LABELS, usageKind) ? USAGE_KIND_LABELS[usageKind] : usageKind
}

/**
 * 为「最近实际调用」行生成大白话主标题：优先展示具体触发场景（如主对话、朋友圈润色、夜间复盘），
 * 仅在无 caller 时回退到操作类型（如权限决策、技能激活）。
 */
export function formatAssetUsageTitle(item: Pick<AgentAssetUsageEvidence, 'usageKind' | 'metadata'>): string {
  const caller = typeof item.metadata?.caller === 'string' ? item.metadata.caller.trim() : ''
  if (caller && caller !== 'unknown') {
    return formatLLMCallerLabel(caller)
  }
  return formatAssetUsageKindLabel(item.usageKind)
}

export type RuleAssetBucket = 'security' | 'memory' | 'companion-rules' | 'model' | 'character-archives'

export const RULE_ASSET_BUCKETS: ReadonlyArray<{ id: RuleAssetBucket; label: string }> = [
  { id: 'character-archives', label: '角色出厂档案' },
  { id: 'companion-rules', label: '伙伴生活规则' },
  { id: 'memory', label: '记忆策略' },
  { id: 'security', label: '安全与权限' },
  { id: 'model', label: '模型与预设' },
]

export function isRuleOrArchiveAsset(asset: Pick<ModelContextAsset, 'assetType'>): boolean {
  return matchesAssetCategoryFilter(asset, 'policies') || matchesAssetCategoryFilter(asset, 'character-files')
}

const ROLE_RELATIVE_FILE_RE = /(\/roles\/[^/]+\/.+)$/

/**
 * 提取角色文件资产的归一化相对路径（/roles/<roleId>/<file>），用于在「规则与出厂档案」中过滤已被「提示词」收录的同一源文件，避免两页重复展示。
 */
export function extractRoleRelativeFilePath(source: string): string | null {
  const match = ROLE_RELATIVE_FILE_RE.exec(source)
  return match ? match[1] : null
}

export function collectPromptRoleFilePaths(assets: readonly Pick<ModelContextAsset, 'assetType' | 'source'>[]): Set<string> {
  const paths = new Set<string>()
  for (const asset of assets) {
    if (asset.assetType !== 'prompt') continue
    const rel = extractRoleRelativeFilePath(asset.source)
    if (rel) paths.add(rel)
  }
  return paths
}

export function isRuleAssetDuplicatedInPrompts(
  asset: Pick<ModelContextAsset, 'assetType' | 'source'>,
  promptRoleFilePaths: ReadonlySet<string>,
): boolean {
  if (!matchesAssetCategoryFilter(asset, 'character-files')) return false
  const rel = extractRoleRelativeFilePath(asset.source)
  return Boolean(rel && promptRoleFilePaths.has(rel))
}

const COMPANION_POLICY_NAME_RE = /策略|规则|边界|预算|门槛|窗口|驱动|反馈|限制/
const COMPANION_POLICY_KEY_RE = /policy|threshold|gating|budget|projection|window|limit/i

/**
 * 将「规则与出厂档案」页面内的 140 项资产严格互斥切分为 5 个业务桶。
 *
 * 背景：此前模型厂商预设、记忆策略、安全规则与角色出厂设定混杂在一起，阅读门槛高。
 * 设计意图：把全局硬规则按安全、记忆、伙伴生活、模型拆开，把角色与世界观出厂静态数据归入独立桶。
 * 关键约束：仅影响展示归桶，5 桶两两不相交且并集严格等于全部规则与档案资产。
 */
export function resolveRuleAssetBucket(
  asset: Pick<ModelContextAsset, 'assetType' | 'roleIds' | 'name' | 'key'> & { ownership?: ModelContextAsset['ownership'] },
): RuleAssetBucket {
  if (
    asset.assetType === 'permission-policy'
    || asset.assetType === 'sandbox-policy'
    || asset.key.startsWith('agent-host:')
  ) {
    return 'security'
  }
  if (asset.assetType === 'memory-strategy') return 'memory'
  if (
    asset.assetType === 'provider-capability'
    || asset.assetType === 'provider-policy'
    || asset.assetType === 'provider-preset'
  ) {
    return 'model'
  }
  const roles = asset.roleIds?.filter(Boolean) ?? []
  if (roles.length === 1) return 'character-archives'
  // 优先依据结构化元数据（key 前缀与 ownership）归桶，避免依赖中文名正则猜测
  if (asset.key.startsWith('companion:policy:') || asset.key.startsWith('companion:registry:')) {
    return 'companion-rules'
  }
  if (asset.ownership === 'builtin') return 'companion-rules'
  if (asset.ownership === 'role-pack') return 'character-archives'
  if (COMPANION_POLICY_NAME_RE.test(asset.name) || COMPANION_POLICY_KEY_RE.test(asset.key)) {
    return 'companion-rules'
  }
  return 'character-archives'
}

export function resolveRuleDisplayGroup(
  asset: ModelContextAsset,
  ruleBucket: RuleAssetBucket,
  knownRoleIds: ReadonlySet<string>,
  roleNameById: ReadonlyMap<string, string>,
  roleOrder: readonly string[],
): { label: string; priority: number } {
  if (ruleBucket === 'security') {
    if (asset.key.startsWith('agent-host:')) {
      return { label: 'Agent 能力门禁', priority: 30 }
    }
    return asset.assetType === 'permission-policy'
      ? { label: '权限决策与审批链', priority: 10 }
      : { label: '沙箱与命令红线', priority: 20 }
  }
  if (ruleBucket === 'memory') {
    return { label: '记忆提取、去重与召回', priority: 10 }
  }
  if (ruleBucket === 'companion-rules') {
    return { label: '伙伴生活与社交策略', priority: 10 }
  }
  if (ruleBucket === 'model') {
    if (asset.assetType === 'provider-preset') {
      return { label: '内置模型厂商预设', priority: 20 }
    }
    return { label: '路由、窗口与容灾策略', priority: 10 }
  }
  // character-archives：左侧目录树直接按世界观/人物分组，避免两排胶囊套娃
  const roleBucket = resolveAssetRoleBucket(asset, knownRoleIds)
  if (roleBucket === SHARED_ASSET_BUCKET) {
    return { label: '世界观与通用索引', priority: 10 }
  }
  if (roleBucket === OTHER_ROLES_ASSET_BUCKET) {
    return { label: '其他角色', priority: 90 }
  }
  const idx = roleOrder.indexOf(roleBucket)
  return {
    label: roleNameById.get(roleBucket) ?? roleBucket,
    priority: 20 + (idx >= 0 ? idx : 50),
  }
}

export type EvalAssetBucket = 'eval-case' | 'eval-grader' | 'eval-judge'

export const EVAL_ASSET_BUCKETS: ReadonlyArray<{ id: EvalAssetBucket; label: string }> = [
  { id: 'eval-case', label: '评测题目 (Case)' },
  { id: 'eval-grader', label: '评分判据 (Grader)' },
  { id: 'eval-judge', label: '裁判配置 (Judge)' },
]

const EVAL_CASE_ID_RE = /^eval-(?:case|grader):([A-Za-z0-9_-]+)/

/**
 * 将「题库与判据」左侧目录按质量验收 2.0 五大考场精准分组，与「五大考场」工作台保持同一心智模型。
 */
export function resolveEvalDisplayGroup(asset: ModelContextAsset): { label: string; priority: number } {
  if (asset.assetType === 'eval-judge') {
    return { label: '裁判模型与协议', priority: 60 }
  }
  const caseId = EVAL_CASE_ID_RE.exec(asset.key)?.[1]?.toUpperCase() ?? ''
  if (/^(?:P02|P05|B\d+|PC\d+)$/.test(caseId)) {
    return { label: '人格与长程防漂移', priority: 10 }
  }
  if (/^(?:C01|C02|SP\d+)$/.test(caseId)) {
    return { label: '多场景提示词与输出', priority: 20 }
  }
  if (/^(?:F08|P01|P03|P04|P06|MC\d+)$/.test(caseId)) {
    return { label: '记忆提取与上下文压缩', priority: 30 }
  }
  if (/^(?:F01|F02|F03|F04|F06|AT\d+)$/.test(caseId)) {
    return { label: 'Agent 工具执行与复杂任务', priority: 40 }
  }
  if (/^(?:S\d+|F05|F07|SS\d+)$/.test(caseId) || asset.key.includes('skill') || asset.source.includes('evals/skill')) {
    return { label: 'Skill 与安全边界', priority: 50 }
  }
  return { label: '其他评测条目', priority: 70 }
}

/**
 * 按资产 key 前缀将「调用链 / 上下文」的资产深链精准路由到对应的 Debug 页面。
 */
export function resolveDebugPageForAssetKey(assetKey: string): 'assets' | 'tools' | 'rules' | 'eval-cases' {
  if (/^(?:tool:|skill:|subagent:|mcp:\/\/)/.test(assetKey)) return 'tools'
  if (/^(?:eval-case:|eval-grader:|eval-judge)/.test(assetKey)) return 'eval-cases'
  if (/^(?:permission:|sandbox:|memory-strategy:|provider:|agent-host:|companion:)/.test(assetKey)) return 'rules'
  return 'assets'
}

const REDUNDANT_RULE_PREFIX_RE = /^(?:权限策略|沙箱策略|记忆策略|Provider\s*策略|Provider\s*入口|Agent\s*Capability)\s*·\s*/i
const REDUNDANT_EVAL_PREFIX_RE = /^(?:Skill\s+)?Eval\s+(?:Case|Grader)\s*·\s*/i

/**
 * 清理左栏分组目录中与组标题重复的前缀或角色名后缀，保留核心辨识名。
 */
export function formatCatalogItemDisplayName(
  asset: Pick<ModelContextAsset, 'name'>,
  mode: 'rules' | 'eval-cases',
  groupLabel: string,
): string {
  let label = asset.name.trim()
  if (mode === 'eval-cases') {
    return label.replace(REDUNDANT_EVAL_PREFIX_RE, '').trim() || asset.name
  }
  label = label.replace(REDUNDANT_RULE_PREFIX_RE, '')
  if (groupLabel && groupLabel !== '世界观与通用索引' && groupLabel !== '其他角色') {
    const escapedRole = groupLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // 如「生活资产 · 路飞 · 草帽」→「生活资产 · 草帽」，「关系弧线 · 路飞」→「关系弧线」
    label = label
      .replace(new RegExp(`\\s*·\\s*${escapedRole}\\s*·\\s*`), ' · ')
      .replace(new RegExp(`\\s*·\\s*${escapedRole}$`), '')
      .replace(new RegExp(`^${escapedRole}\\s*·\\s*`), '')
  }
  return label.trim() || asset.name
}
