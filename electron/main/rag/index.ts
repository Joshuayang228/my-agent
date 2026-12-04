import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { LocalIndex } from 'vectra'
import { app } from 'electron'
import { createEmbedding, getEmbeddingMetadata } from '../memory/embeddings'
import { createLogger, hashForLog } from '../utils/logger'
import { getDatabase, persist } from '../storage/database'
import type { LLMConfig } from '../../../src/shared/types'

const log = createLogger('RAG')

let ragIndex: LocalIndex | null = null

function getRagIndexPath(): string {
  const userDataPath = app?.getPath?.('userData') ?? path.join(process.cwd(), '.agent-data')
  const indexPath = path.join(userDataPath, 'rag-index')
  if (!fs.existsSync(indexPath)) fs.mkdirSync(indexPath, { recursive: true })
  return indexPath
}

let ragIndexInitPromise: Promise<LocalIndex> | null = null

async function getIndex(): Promise<LocalIndex> {
  if (ragIndex) return ragIndex
  if (ragIndexInitPromise) return ragIndexInitPromise
  ragIndexInitPromise = (async () => {
    const idx = new LocalIndex(getRagIndexPath())
    if (!await idx.isIndexCreated()) await idx.createIndex()
    ragIndex = idx
    return idx
  })()
  try {
    return await ragIndexInitPromise
  } finally {
    ragIndexInitPromise = null
  }
}

export interface RagDocument {
  id: string
  name: string
  filePath: string
  chunkCount: number
  createdAt: number
}

const CHUNK_SIZE = 800
const CHUNK_OVERLAP = 100
export const MAX_RAG_DOCUMENT_BYTES = 512 * 1024
export const MAX_RAG_CHUNKS = 200

export function chunkText(text: string): string[] {
  const chunks: string[] = []
  // 先将超长段落按 CHUNK_SIZE 滑窗切分，避免单换行日志/JSON 产出巨型分块导致 Embedding 失败
  const rawParagraphs = text.split(/\n{2,}/)
  const paragraphs: string[] = []
  for (const p of rawParagraphs) {
    if (p.length <= CHUNK_SIZE) {
      paragraphs.push(p)
    } else {
      const step = Math.max(1, CHUNK_SIZE - CHUNK_OVERLAP)
      for (let pos = 0; pos < p.length; pos += step) {
        paragraphs.push(p.slice(pos, pos + CHUNK_SIZE))
        if (pos + CHUNK_SIZE >= p.length) break
      }
    }
  }

  let current = ''
  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length > CHUNK_SIZE && current.length > 0) {
      chunks.push(current.trim())
      // 按字符数截取尾部 overlap，兼容无空格的中文文本避免整段重复复制
      const overlap = current.slice(-CHUNK_OVERLAP).trimStart()
      current = overlap ? overlap + '\n\n' + para : para
    } else {
      current = current ? current + '\n\n' + para : para
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}

export async function ingestDocument(filePath: string, config: LLMConfig): Promise<RagDocument> {
  const absPath = path.resolve(filePath)
  if (!fs.existsSync(absPath)) throw new Error(`File not found: ${absPath}`)

  const stat = fs.statSync(absPath)
  if (!stat.isFile()) throw new Error('RAG 只支持普通文件')
  if (stat.size > MAX_RAG_DOCUMENT_BYTES) throw new Error(`RAG 文档不能超过 ${MAX_RAG_DOCUMENT_BYTES} 字节`)

  const content = fs.readFileSync(absPath, 'utf-8')
  const name = path.basename(absPath)
  const docId = randomUUID()
  const chunks = chunkText(content)
  if (chunks.length > MAX_RAG_CHUNKS) {
    throw new Error(`RAG 文档分块过多，请拆分后导入（最多 ${MAX_RAG_CHUNKS} 块）`)
  }

  log.info('Ingesting document', { nameHash: hashForLog(name), nameLength: name.length, chunks: chunks.length, size: content.length })

  const idx = await getIndex()
  let ingested = 0

  for (let i = 0; i < chunks.length; i++) {
    try {
      const embedding = await createEmbedding(chunks[i], config)
      await idx.insertItem({
        vector: embedding.vector,
        metadata: {
          ...getEmbeddingMetadata(config, embedding),
          docId,
          docName: name,
          chunkIndex: i,
          text: chunks[i],
          filePath: absPath,
        },
      })
      ingested++
    } catch (err) {
      log.warn(`Failed to embed chunk ${i}/${chunks.length}`, { error: String(err) })
    }
  }

  if (chunks.length > 0 && ingested === 0) {
    throw new Error('RAG 文档向量化失败（0 个分块成功写入），请检查 Embedding 模型配置后重试')
  }

  const db = await getDatabase()
  db.run(
    'INSERT INTO rag_documents (id, name, file_path, chunk_count, created_at) VALUES (?, ?, ?, ?, ?)',
    [docId, name, absPath, ingested, Date.now()],
  )
  persist()

  log.info('Document ingested', { nameHash: hashForLog(name), nameLength: name.length, docId, chunks: ingested })
  return { id: docId, name, filePath: absPath, chunkCount: ingested, createdAt: Date.now() }
}

export async function searchDocuments(query: string, config: LLMConfig, topK = 5): Promise<Array<{ text: string; docName: string; score: number; chunkIndex: number }>> {
  const idx = await getIndex()
  if (!await idx.isIndexCreated()) return []

  try {
    const embedding = await createEmbedding(query, config)
    const results = await idx.queryItems(embedding.vector, query, topK, getEmbeddingMetadata(config, embedding))

    return results
      .filter(r => r.score >= 0.4)
      .map(r => {
        const meta = r.item.metadata as Record<string, unknown>
        return {
          text: meta.text as string,
          docName: meta.docName as string,
          score: r.score,
          chunkIndex: meta.chunkIndex as number,
        }
      })
  } catch (err) {
    log.warn('RAG search failed', { error: String(err) })
    return []
  }
}

export async function listDocuments(): Promise<RagDocument[]> {
  const db = await getDatabase()
  const stmt = db.prepare('SELECT * FROM rag_documents ORDER BY created_at DESC')
  const docs: RagDocument[] = []
  while (stmt.step()) {
    const r = stmt.getAsObject() as Record<string, unknown>
    docs.push({
      id: r.id as string,
      name: r.name as string,
      filePath: r.file_path as string,
      chunkCount: r.chunk_count as number,
      createdAt: r.created_at as number,
    })
  }
  stmt.free()
  return docs
}

export async function deleteDocument(docId: string): Promise<void> {
  const idx = await getIndex()
  try {
    const items = await idx.listItems()
    for (const item of items) {
      if ((item.metadata as Record<string, unknown>).docId === docId) {
        await idx.deleteItem(item.id)
      }
    }
  } catch (err) {
    log.warn('Failed to remove RAG vectors', { docId, error: String(err) })
  }

  const db = await getDatabase()
  db.run('DELETE FROM rag_documents WHERE id = ?', [docId])
  persist()
  log.info('RAG document deleted', { docId })
}
