/**
 * 原生 SQLite（node:sqlite DatabaseSync）兼容适配层。
 *
 * 背景：Electron 42 内置 Node 24（含 SQLite 3.53.3 与原生 Online Backup API），
 * 迁移至磁盘 WAL 引擎可彻底消除 sql.js 整库内存常驻与全量 export 写盘风险。
 * 设计意图：向上实现与现有 sql.js Database / Statement 最小契约兼容的接口，
 * 使全仓 600+ 处业务 SQL 与事务代码零大面积改写即可平滑切换至原生 WAL 引擎。
 * 关键约束：
 * - 参数归一化必须将 undefined → null、boolean → 0/1，防止 node:sqlite 严格类型校验报错。
 * - 行对象必须转为普通原型对象（去掉 null prototype），兼容 Vitest 深度断言与对象展开。
 * - 关闭后的实例任何访问都必须抛错，保持与 sql.js 一致的隔离语义。
 */

import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { BindParams, Database as SqlJsDatabase, QueryExecResult, SqlValue, Statement as SqlJsStatement } from 'sql.js'

const require = createRequire(import.meta.url)

interface RawStatement {
  all(...args: unknown[]): Array<Record<string, unknown>>
  get(...args: unknown[]): Record<string, unknown> | undefined
  run(...args: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint }
  columns?(): Array<{ name: string }>
}

interface RawDatabaseSync {
  exec(sql: string): void
  prepare(sql: string): RawStatement
  close(): void
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string, options?: { open?: boolean; readOnly?: boolean; timeout?: number }) => RawDatabaseSync
  backup?: (sourceDb: RawDatabaseSync, destination: string, options?: { rate?: number }) => Promise<number>
}

let cachedModule: NodeSqliteModule | null = null

function loadNodeSqlite(): NodeSqliteModule {
  if (!cachedModule) {
    cachedModule = require('node:sqlite') as NodeSqliteModule
  }
  return cachedModule
}

function normalizeValue(val: unknown): unknown {
  if (val === undefined) return null
  if (typeof val === 'boolean') return val ? 1 : 0
  if (Buffer.isBuffer(val)) return new Uint8Array(val.buffer, val.byteOffset, val.byteLength)
  return val
}

function normalizeParams(params?: BindParams): { kind: 'none' } | { kind: 'positional'; args: unknown[] } | { kind: 'named'; obj: Record<string, unknown> } {
  if (params === undefined || params === null) return { kind: 'none' }
  if (Array.isArray(params)) {
    return params.length === 0
      ? { kind: 'none' }
      : { kind: 'positional', args: params.map(normalizeValue) }
  }
  if (typeof params === 'object') {
    const obj: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(params)) {
      obj[k] = normalizeValue(v)
    }
    return { kind: 'named', obj }
  }
  return { kind: 'positional', args: [normalizeValue(params)] }
}

function toPlainRow(raw: Record<string, unknown>): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {}
  for (const key of Object.keys(raw)) {
    const value = raw[key]
    out[key] = (typeof value === 'bigint' ? Number(value) : value) as SqlValue
  }
  return out
}

function invokeAll(rawStmt: RawStatement, params?: BindParams): Array<Record<string, SqlValue>> {
  const normalized = normalizeParams(params)
  const rows = normalized.kind === 'none'
    ? rawStmt.all()
    : normalized.kind === 'positional'
      ? rawStmt.all(...normalized.args)
      : rawStmt.all(normalized.obj)
  return rows.map(toPlainRow)
}

function invokeRun(rawStmt: RawStatement, params?: BindParams): void {
  const normalized = normalizeParams(params)
  if (normalized.kind === 'none') {
    rawStmt.run()
  } else if (normalized.kind === 'positional') {
    rawStmt.run(...normalized.args)
  } else {
    rawStmt.run(normalized.obj)
  }
}

function looksLikeSingleQueryReturningRows(sql: string): boolean {
  const trimmed = sql.trim()
  if (!trimmed) return false
  // 去掉末尾单个分号后若仍含分号，说明可能是多语句脚本，走 rawDb.exec
  const withoutTrailingSemi = trimmed.endsWith(';') ? trimmed.slice(0, -1).trim() : trimmed
  if (withoutTrailingSemi.includes(';')) return false
  return /^(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(withoutTrailingSemi) || /\bRETURNING\b/i.test(withoutTrailingSemi)
}

class NativeStatementAdapter {
  private readonly rawStmt: RawStatement
  private readonly ensureOpen: () => void
  private boundParams: BindParams | undefined
  private rows: Array<Record<string, SqlValue>> = []
  private cursor = -1
  private executed = false
  private freed = false
  private columnNamesCache: string[] | null = null

  constructor(rawStmt: RawStatement, ensureOpen: () => void, initialParams?: BindParams) {
    this.rawStmt = rawStmt
    this.ensureOpen = ensureOpen
    if (initialParams !== undefined) {
      this.boundParams = initialParams
    }
  }

  private assertUsable(): void {
    this.ensureOpen()
    if (this.freed) {
      throw new Error('Statement has already been freed')
    }
  }

  bind(values?: BindParams): boolean {
    this.assertUsable()
    this.boundParams = values
    this.rows = []
    this.cursor = -1
    this.executed = false
    return true
  }

  step(): boolean {
    this.assertUsable()
    if (!this.executed) {
      this.rows = invokeAll(this.rawStmt, this.boundParams)
      this.executed = true
      this.cursor = 0
    } else {
      this.cursor++
    }
    return this.cursor < this.rows.length
  }

  get(params?: BindParams): SqlValue[] {
    this.assertUsable()
    if (params !== undefined) {
      this.bind(params)
      if (!this.step()) return []
    }
    if (!this.executed || this.cursor < 0 || this.cursor >= this.rows.length) {
      return []
    }
    const row = this.rows[this.cursor]
    return Object.keys(row).map((k) => row[k])
  }

  getAsObject(params?: BindParams): Record<string, SqlValue> {
    this.assertUsable()
    if (params !== undefined) {
      this.bind(params)
      if (!this.step()) return {}
    }
    if (!this.executed || this.cursor < 0 || this.cursor >= this.rows.length) {
      return {}
    }
    return { ...this.rows[this.cursor] }
  }

  getColumnNames(): string[] {
    this.assertUsable()
    if (this.columnNamesCache) return [...this.columnNamesCache]
    if (typeof this.rawStmt.columns === 'function') {
      try {
        this.columnNamesCache = this.rawStmt.columns().map((c) => c.name)
        return [...this.columnNamesCache]
      } catch { /* fallback below */ }
    }
    if (this.rows.length > 0) {
      return Object.keys(this.rows[0])
    }
    return []
  }

  run(values?: BindParams): void {
    this.assertUsable()
    invokeRun(this.rawStmt, values ?? this.boundParams)
    this.reset()
  }

  reset(): void {
    this.assertUsable()
    this.rows = []
    this.cursor = -1
    this.executed = false
  }

  freemem(): void {
    this.rows = []
  }

  free(): boolean {
    this.freed = true
    this.rows = []
    this.cursor = -1
    this.executed = false
    return true
  }
}

export interface NativeSqliteDatabase extends SqlJsDatabase {
  readonly isNativeSqlite: true
  readonly filePath: string
  checkpoint(mode?: 'PASSIVE' | 'FULL' | 'RESTART' | 'TRUNCATE'): void
  integrityCheck(quick?: boolean): { ok: boolean; messages: string[] }
  backupToFile(targetPath: string): Promise<void>
  getSqliteVersion(): string
}

export interface OpenNativeSqliteOptions {
  /** 仅读打开（用于完整性探测或恢复预览） */
  readOnly?: boolean
  /** 默认 5000ms，遇到锁冲突短暂等待 */
  busyTimeoutMs?: number
  /** 非内存库默认开启 WAL + synchronous=FULL + foreign_keys=ON */
  enableWal?: boolean
}

export function openNativeSqliteDatabase(
  filePath: string,
  options: OpenNativeSqliteOptions = {},
): NativeSqliteDatabase {
  const sqlite = loadNodeSqlite()
  const isMemory = filePath === ':memory:'
  const readOnly = options.readOnly === true
  const busyTimeoutMs = options.busyTimeoutMs ?? 5000

  if (!isMemory && !readOnly) {
    const dir = path.dirname(filePath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
  }

  const rawDb = new sqlite.DatabaseSync(filePath, {
    readOnly,
    timeout: busyTimeoutMs,
  })

  if (!readOnly) {
    try {
      rawDb.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(busyTimeoutMs))};`)
      rawDb.exec('PRAGMA foreign_keys = ON;')
      if (!isMemory && options.enableWal !== false) {
        rawDb.exec('PRAGMA journal_mode = WAL;')
        rawDb.exec('PRAGMA synchronous = FULL;')
      }
    } catch (err) {
      // 背景：SQLite 延迟校验文件头，损坏文件在 new DatabaseSync 时不报错，在首条 PRAGMA 才抛错。
      // 设计意图：初始化 PRAGMA 失败时立即关闭底层句柄，防止 Windows 上句柄泄漏导致文件长期被锁。
      // 关键约束：关闭失败不得掩盖原始损坏错误。
      try { rawDb.close() } catch { /* ignore */ }
      throw err
    }
  }

  let closed = false
  const ensureOpen = () => {
    if (closed) {
      throw new Error('Database is closed')
    }
  }

  const adapter = {
    isNativeSqlite: true as const,
    filePath,

    run(sql: string, params?: BindParams) {
      ensureOpen()
      const normalized = normalizeParams(params)
      if (normalized.kind === 'none') {
        rawDb.exec(sql)
      } else {
        const stmt = rawDb.prepare(sql)
        invokeRun(stmt, params)
      }
      return adapter
    },

    exec(sql: string, params?: BindParams): QueryExecResult[] {
      ensureOpen()
      const normalized = normalizeParams(params)
      if (normalized.kind === 'none' && !looksLikeSingleQueryReturningRows(sql)) {
        rawDb.exec(sql)
        return []
      }
      const stmt = rawDb.prepare(sql)
      const rows = invokeAll(stmt, params)
      if (rows.length === 0) return []
      const columns = Object.keys(rows[0])
      const values = rows.map((row) => columns.map((col) => row[col]))
      return [{ columns, values }]
    },

    prepare(sql: string, params?: BindParams): SqlJsStatement {
      ensureOpen()
      const rawStmt = rawDb.prepare(sql)
      return new NativeStatementAdapter(rawStmt, ensureOpen, params) as unknown as SqlJsStatement
    },

    getRowsModified(): number {
      ensureOpen()
      const row = rawDb.prepare('SELECT changes() AS c').get()
      return row ? Number(row.c ?? 0) : 0
    },

    export(): Uint8Array {
      ensureOpen()
      const tmpFile = path.join(os.tmpdir(), `my-agent-export-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`)
      try {
        const escaped = tmpFile.replace(/'/g, "''")
        rawDb.exec(`VACUUM INTO '${escaped}'`)
        return new Uint8Array(fs.readFileSync(tmpFile))
      } finally {
        try {
          if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile)
        } catch { /* ignore temp cleanup */ }
      }
    },

    checkpoint(mode: 'PASSIVE' | 'FULL' | 'RESTART' | 'TRUNCATE' = 'TRUNCATE'): void {
      ensureOpen()
      if (isMemory || readOnly) return
      rawDb.exec(`PRAGMA wal_checkpoint(${mode});`)
    },

    integrityCheck(quick = true): { ok: boolean; messages: string[] } {
      ensureOpen()
      const pragma = quick ? 'PRAGMA quick_check;' : 'PRAGMA integrity_check;'
      const rows = rawDb.prepare(pragma).all()
      const messages = rows.map((r) => String(Object.values(r)[0] ?? ''))
      const ok = messages.length === 1 && messages[0].toLowerCase() === 'ok'
      return { ok, messages }
    },

    async backupToFile(targetPath: string): Promise<void> {
      ensureOpen()
      const dir = path.dirname(targetPath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      const tmpTarget = `${targetPath}.${process.pid}.${Date.now()}.tmp`
      try {
        if (typeof sqlite.backup === 'function') {
          await sqlite.backup(rawDb, tmpTarget)
        } else {
          const escaped = tmpTarget.replace(/'/g, "''")
          rawDb.exec(`VACUUM INTO '${escaped}'`)
        }
        fs.renameSync(tmpTarget, targetPath)
      } catch (err) {
        try {
          if (fs.existsSync(tmpTarget)) fs.unlinkSync(tmpTarget)
        } catch { /* ignore cleanup error */ }
        throw err
      }
    },

    getSqliteVersion(): string {
      ensureOpen()
      const row = rawDb.prepare('SELECT sqlite_version() AS v').get()
      return row ? String(row.v ?? 'unknown') : 'unknown'
    },

    close(): void {
      if (closed) return
      closed = true
      rawDb.close()
    },
  }

  return adapter as unknown as NativeSqliteDatabase
}
