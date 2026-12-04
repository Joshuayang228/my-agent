/**
 * 向量记忆存储
 *
 * 基于 Vectra LocalIndex，将对话片段和记忆向量化后存入本地文件。
 * 支持语义检索：给定查询文本，返回最相关的记忆条目。
 *
 * 存储路径：userData/vector-index/
 */

import { LocalIndex, LocalFileStorage } from 'vectra'
import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { createEmbedding, getEmbeddingMetadata, getEmbeddingSpaceKey, isEmbeddingUnsupportedError } from './embeddings'
import { createLogger, hashForLog } from '../utils/logger'
import type { LLMConfig, MemoryEntry } from '../../../src/shared/types'
import { recordAssetUsage } from '../utils/asset-usage'
import { MEMORY_STRATEGY_ASSET_KEYS } from './asset-keys'
import { detectSensitiveKinds } from '../../../src/shared/sensitive-memory'
import { atomicWriteFileSync } from '../storage/database'

const log = createLogger('VectorStore')

let index: LocalIndex | null = null
let indexReady: Promise<LocalIndex> | undefined
let writeTail: Promise<unknown> = Promise.resolve()

/** Vectra 的更新事务是实例共享状态；所有写入串行，失败不阻断后续恢复。 */
function serializeVectorWrite<T>(work: () => Promise<T>): Promise<T> {
  const result = writeTail.then(work)
  writeTail = result.catch(() => {
    index?.cancelUpdate()
    index = null
    indexReady = undefined
  })
  return result
}

/**
 * G3 记忆生命周期：conversation 类向量只增不减会无限膨胀。
 * 设上限，超出时按 timestamp 删最旧的（LRU）。
 * 只淘汰 conversation 类——结构化记忆（identity/preference/fact 等）是精心维护的
 * 高价值知识，由用户/画像提取管理，不自动淘汰。
 */
export const MAX_CONVERSATION_VECTORS = 500
export const VECTOR_EMBEDDING_TIMEOUT_MS = 30_000

/** Vectra 默认截断覆盖索引；复用原子快照写盘，避免进程退出留下半份派生索引。 */
class AtomicVectorStorage extends LocalFileStorage {
  override async upsertFile(filePath: string, content: Buffer | string): Promise<void> {
    atomicWriteFileSync(filePath, typeof content === 'string' ? Buffer.from(content) : content)
  }
}

function getIndexPath(): string {
  const userDataPath = app?.getPath?.('userData') ?? path.join(process.cwd(), '.agent-data')
  const indexPath = path.join(userDataPath, 'vector-index')
  if (!fs.existsSync(indexPath)) {
    fs.mkdirSync(indexPath, { recursive: true })
  }
  return indexPath
}

async function getIndex(): Promise<LocalIndex> {
  if (!indexReady) {
    indexReady = (async () => {
      const indexPath = getIndexPath()
      index = new LocalIndex(indexPath, undefined, new AtomicVectorStorage())
      if (!await index.isIndexCreated()) {
        await index.createIndex()
        log.info('Vector index created', { pathHash: hashForLog(indexPath) })
      }
      // Vectra 首次加载不合并并发读；共享初始化必须包含加载完成，
      // 否则迟到的旧快照会覆盖已写入的内存索引。不得提前暴露实例。
      await index.getIndexStats()
      return index
    })().catch(error => { indexReady = undefined; throw error })
  }
  return indexReady
}

export interface VectorMemoryEntry {
  id: string
  text: string
  category: 'conversation' | 'fact' | 'preference' | 'identity' | 'workflow' | 'voice'
  sessionId?: string
  roleId?: string
  timestamp: number
}

/**
 * 将一条记忆写入向量索引。
 */
export async function addToVectorStore(
  entry: VectorMemoryEntry,
  config: LLMConfig,
  options?: { retryOnFailure?: boolean },
): Promise<void> {
  try {
    await serializeVectorWrite(async () => {
      const idx = await getIndex()
      const embedding = await createEmbedding(entry.text, config, undefined, AbortSignal.timeout(VECTOR_EMBEDDING_TIMEOUT_MS))
      const item = {
        vector: embedding.vector,
        metadata: {
          ...getEmbeddingMetadata(config, embedding),
          id: entry.id, text: entry.text, category: entry.category,
          sessionId: entry.sessionId ?? '', roleId: entry.roleId ?? '', timestamp: entry.timestamp,
        },
      }
      if (entry.category === 'conversation') await idx.upsertItem({ ...item, id: entry.id })
      else await idx.insertItem(item)
      log.info('Vector memory added', { id: entry.id, category: entry.category })
      void recordAssetUsage({
        assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorLifecycle,
        relation: 'used', usageKind: 'memory-operation', status: 'success',
        metadata: { operation: 'insert', category: entry.category, affectedCount: 1 },
      })
      // G3：conversation 类写入后检查容量，超上限淘汰最旧的
      if (entry.category === 'conversation') await evictOldConversationVectors()
    })
  } catch (err) {
    if (isEmbeddingUnsupportedError(err)) {
      log.info('Vector memory skipped: endpoint does not support /embeddings', { id: entry.id })
      return
    }
    log.warn('Failed to add vector memory', { id: entry.id, error: String(err) })
    void recordAssetUsage({
      assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorLifecycle,
      relation: 'used', usageKind: 'memory-operation', status: 'error',
      metadata: { operation: 'insert', affectedCount: 0 },
    })
    if (options?.retryOnFailure) throw err
  }
}

/**
 * G3 淘汰：conversation 类向量超过 MAX_CONVERSATION_VECTORS 时，
 * 按 timestamp 升序删除最旧的，直到回到上限。只动 conversation 类。
 * 从选出待删条目到 items（纯逻辑）抽出为 selectEvictableItems 便于测试。
 */
async function evictOldConversationVectors(): Promise<void> {
  try {
    const idx = await getIndex()
    const items = await idx.listItems()
    const toEvict = selectEvictableItems(
      items.map(it => ({ itemId: it.id, metadata: it.metadata as Record<string, unknown> })),
      MAX_CONVERSATION_VECTORS,
    )
    for (const itemId of toEvict) {
      await idx.deleteItem(itemId)
    }
    if (toEvict.length > 0) {
      log.info('Evicted old conversation vectors', { count: toEvict.length })
      void recordAssetUsage({
        assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorLifecycle,
        relation: 'triggered', usageKind: 'memory-operation', status: 'success',
        metadata: { operation: 'evict', affectedCount: toEvict.length },
      })
    }
  } catch (err) {
    log.warn('Conversation vector eviction failed', { error: String(err) })
    void recordAssetUsage({
      assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorLifecycle,
      relation: 'triggered', usageKind: 'memory-operation', status: 'error',
      metadata: { operation: 'evict', affectedCount: 0 },
    })
  }
}

/**
 * 纯函数：给定所有向量条目，选出需要淘汰的 conversation 条目 id。
 * 规则：只看 category==='conversation' 的条目，若超过 max，按 timestamp 升序
 * （最旧优先）选出多余的部分返回。非 conversation 条目永不淘汰。
 */
export function selectEvictableItems(
  items: Array<{ itemId: string; metadata: Record<string, unknown> }>,
  max: number,
): string[] {
  const conversations = items
    .filter(it => (it.metadata.category as string) === 'conversation')
    .map(it => ({ itemId: it.itemId, timestamp: (it.metadata.timestamp as number) ?? 0 }))
    .sort((a, b) => a.timestamp - b.timestamp)  // 最旧在前

  const overflow = conversations.length - max
  if (overflow <= 0) return []
  return conversations.slice(0, overflow).map(c => c.itemId)
}

/**
 * 批量添加记忆到向量索引。
 */
export async function addBatchToVectorStore(
  entries: VectorMemoryEntry[],
  config: LLMConfig,
): Promise<number> {
  let added = 0
  for (const entry of entries) {
    try {
      await addToVectorStore(entry, config)
      added++
    } catch {
      // continue on individual failures
    }
  }
  return added
}

export interface VectorSearchResult {
  id: string
  text: string
  category: string
  score: number
  sessionId?: string
  timestamp: number
}

/**
 * 语义检索：根据查询文本找到最相关的记忆。
 */
export async function searchVectorStore(
  query: string,
  config: LLMConfig,
  options: { topK?: number; minScore?: number; category?: string; roleId?: string } = {},
): Promise<VectorSearchResult[]> {
  const { topK = DEFAULT_VECTOR_RECALL_TOP_K, minScore = DEFAULT_VECTOR_RECALL_MIN_SCORE, category, roleId } = options
  try {
    const idx = await getIndex()
    if (!await idx.isIndexCreated()) return []
    const embedding = await createEmbedding(query, config)

    const results = await idx.queryItems(embedding.vector, query, topK, getEmbeddingMetadata(config, embedding))

    return results
      .filter(r => r.score >= minScore)
      .filter(r => !category || (r.item.metadata as any).category === category)
      // 按 roleId 隔离对话向量，避免切角后召回其他角色的对话片段；非对话类全局记忆不受影响。
      .filter(r => {
        if (!roleId) return true
        const meta = r.item.metadata as any
        if (meta.category !== 'conversation') return true
        return meta.roleId === roleId
      })
      .map(r => {
        const meta = r.item.metadata as any
        return {
          id: meta.id ?? '',
          text: meta.text ?? '',
          category: meta.category ?? 'fact',
          score: r.score,
          sessionId: meta.sessionId || undefined,
          timestamp: meta.timestamp ?? 0,
        }
      })
  } catch (err) {
    // 由 Runtime 的 safeVectorSearch 统一记录 error 证据并保持主链路 fail-safe。
    log.warn('Vector search failed', { error: String(err) })
    throw err
  }
}

/**
 * 将时间戳格式化为人类可读的「距今多久」。
 *
 * G2 防漂移：LLM 不擅长对原始 ISO 时间戳做陈旧性推理，但「30 天前」这样的
 * 相对表述能触发它对记忆时效性的判断。对照 CC memoryAge.ts 的设计动机。
 */
export function formatMemoryAge(timestamp: number, now: number = Date.now()): string {
  const days = Math.max(0, Math.floor((now - timestamp) / (24 * 60 * 60 * 1000)))
  if (days === 0) return '今天'
  if (days === 1) return '昨天'
  return `${days} 天前`
}

/** 超过此天数的记忆，注入时追加"请以当前实际为准"的陈旧提示 */
export const MEMORY_STALE_THRESHOLD_DAYS = 7
export const DEFAULT_VECTOR_RECALL_TOP_K = 10
export const DEFAULT_VECTOR_RECALL_MIN_SCORE = 0.5

/**
 * 把向量召回结果加工成注入 System Prompt 的文本。
 * 纯函数，便于测试。整合 G5 去重 + G2 老化告警 + M5 存在性验证提示：
 * - G5：排除 id 前缀 mem- 的 SQLite 记忆镜像（已由 buildUserProfile 全量注入，避免双重注入）
 * - G2：每条加相对时间感；存在超阈值记忆时追加陈旧提示
 * - M5：检测含文件路径的记忆，追加"使用前请验证是否仍存在"提示
 * 返回 null 表示去重后无内容可注入。
 */

/** 匹配文件路径特征：/path/to/file.ext 或 dir/file.ext（含 .ts/.py/.json 等扩展名） */
const FILE_PATH_PATTERN = /(?:^|[\s'"`])([/~][\w./\\-]+\.\w+|[\w.-]+\/[\w./\\-]+\.\w+)/

/** 与注入 Prompt 同一批 hit（已去 mem- 镜像），供 UI 芯片（M29-G1） */
export interface MemoryCitationItem {
  id: string
  category: string
  summary: string
  score?: number
}

const CITATION_SUMMARY_MAX = 48

/**
 * 从召回结果抽出可指认芯片。
 * 背景：用户要能指认「这一轮用了哪条」，不能只靠模型旁白。
 * 约束：与 formatRecallForInjection 去重规则一致；summary 截断防 UI 爆。
 */
export function extractMemoryCitations(
  results: VectorSearchResult[],
): MemoryCitationItem[] {
  return results
    .filter(r => !r.id.startsWith('mem-'))
    .filter(r => !detectSensitiveKinds(r.text || '').includes('credentials'))
    .map(r => ({
      id: r.id,
      category: r.category || 'memory',
      summary: (r.text || '').replace(/\s+/g, ' ').trim().slice(0, CITATION_SUMMARY_MAX),
      score: typeof r.score === 'number' ? r.score : undefined,
    }))
    .filter(c => c.id && c.summary)
}

export function formatRecallForInjection(
  results: VectorSearchResult[],
  now: number = Date.now(),
): string | null {
  const deduped = results
    .filter(r => !r.id.startsWith('mem-'))
    .filter(r => !detectSensitiveKinds(r.text || '').includes('credentials'))
  if (deduped.length === 0) return null

  let hasStale = false
  let hasFileRef = false
  const lines = deduped.map(r => {
    const age = formatMemoryAge(r.timestamp, now)
    const ageDays = Math.floor((now - r.timestamp) / (24 * 60 * 60 * 1000))
    if (ageDays > MEMORY_STALE_THRESHOLD_DAYS) hasStale = true
    if (FILE_PATH_PATTERN.test(r.text)) hasFileRef = true
    return `- [${r.category}·${age}] ${r.text}`
  })

  let output = lines.join('\n')
  if (hasStale) {
    output += '\n\n（部分记忆记录较早，如与当前对话不符，请以用户当前表述为准。）'
  }
  if (hasFileRef) {
    // M5 存在性验证提示：文件路径类记忆在使用前须通过工具确认是否仍存在
    output += '\n\n（记忆中包含文件路径引用。在依赖这些路径前，请先用 file_read 或 code_search 确认文件仍然存在，避免基于已移动或删除的文件给出错误建议。）'
  }
  return output
}

/**
 * 删除指定 ID 的向量记忆。
 */
export async function removeFromVectorStore(id: string): Promise<void> {
  try {
    await serializeVectorWrite(async () => {
      const idx = await getIndex()
      const items = await idx.listItems()
      const target = items.find(item => (item.metadata as any).id === id)
      if (target) {
        await idx.deleteItem(target.id)
        log.info('Vector memory removed', { id })
        void recordAssetUsage({
          assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorLifecycle,
          relation: 'used', usageKind: 'memory-operation', status: 'success',
          metadata: { operation: 'remove', affectedCount: 1 },
        })
      }
    })
  } catch (err) {
    log.warn('Failed to remove vector memory', { id, error: String(err) })
    void recordAssetUsage({
      assetKey: MEMORY_STRATEGY_ASSET_KEYS.vectorLifecycle,
      relation: 'used', usageKind: 'memory-operation', status: 'error',
      metadata: { operation: 'remove', affectedCount: 0 },
    })
  }
}

/**
 * 背景：SQLite 提交后的异步镜像可能因退出或网络失败缺失，不能把内存任务当恢复凭据。
 * 意图：按持久源及请求空间核对镜像，旧 / 删除 / 重复项清理，缺项使用稳定 id 重建；不改对话向量。
 * 约束：与普通向量写串行；异步期间源变化或停止后不得继续发布旧快照；错误向上传递以便重试。
 */
export async function reconcileMemoryIndex(
  memories: MemoryEntry[], config: LLMConfig | undefined, isCurrent: () => boolean, signal: AbortSignal,
): Promise<boolean> {
  return serializeVectorWrite(async () => {
    const idx = await getIndex()
    const desired = new Map(memories.filter(entry => !detectSensitiveKinds(entry.content).includes('credentials')).map(entry => [entry.id, entry]))
    const present = new Set<string>()
    const items = await idx.listItems()
    for (const item of items) {
      if (!isCurrent() || signal.aborted) return false
      const meta = item.metadata
      if (typeof meta.id !== 'string' || !meta.id.startsWith('mem-')) continue
      const source = desired.get(meta.id)
      const matches = source && meta.text === source.content && meta.category === source.category
        && meta.timestamp === source.updatedAt && (meta.roleId || '') === (source.roleId || '')
        && (!config || meta.embeddingSpace === getEmbeddingSpaceKey(config))
      if (!matches || present.has(meta.id)) await idx.deleteItem(item.id)
      else present.add(meta.id)
    }
    for (const source of desired.values()) {
      if (!isCurrent() || signal.aborted) return false
      if (present.has(source.id)) continue
      if (!config) return false
      const embedding = await createEmbedding(source.content, config, undefined, signal)
      if (!isCurrent() || signal.aborted) return false
      await idx.upsertItem({ id: source.id, vector: embedding.vector, metadata: {
        ...getEmbeddingMetadata(config, embedding),
        id: source.id, text: source.content, category: source.category,
        roleId: source.roleId || '', sessionId: '', timestamp: source.updatedAt,
      } })
      if (!isCurrent() || signal.aborted) {
        await idx.deleteItem(source.id)
        return false
      }
    }
    return true
  })
}

/**
 * 获取索引统计信息。
 */
export async function getVectorStoreStats(): Promise<{ count: number; path: string }> {
  const idx = await getIndex()
  const items = await idx.listItems()
  return { count: items.length, path: getIndexPath() }
}
