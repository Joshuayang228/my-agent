/**
 * 原生 SQLite（node:sqlite + WAL）破坏性崩溃恢复、损坏现场保护与在线热备验收测试。
 *
 * 覆盖合同 docs/requirements/native-sqlite-migration-v1.md 四大验收项：
 * 1. WAL + synchronous=FULL + foreign_keys=ON + busy_timeout 生产基线生效；
 * 2. 真实子进程写入中途强杀（SIGKILL / process.exit）后重启：已提交事务 100% 存活、未提交事务自动回滚、完整性校验 ok；
 * 3. 数据库文件损坏时绝不删除或静默重建空库，保留原始损坏现场并抛出明确诊断错误；
 * 4. Online Backup / VACUUM INTO 在 WAL 活跃写入状态下生成一致可读的独立备份文件；
 * 5. Schema 升级前自动创建只读历史快照备份。
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const fixture = vi.hoisted(() => ({ directory: '' }))
vi.mock('electron', () => ({ app: { getPath: () => fixture.directory } }))

const {
  getDatabase,
  getDatabaseEngineInfo,
  backupDatabaseToFile,
  closeDatabase,
  _resetDatabaseForTests,
} = await import('../../electron/main/storage/database')
const { openNativeSqliteDatabase } = await import('../../electron/main/storage/native-sqlite-adapter')

describe('原生 SQLite（node:sqlite + WAL）可靠性与破坏性崩溃测试', () => {
  beforeEach(() => {
    fixture.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'my-agent-native-sqlite-'))
  })

  afterEach(() => {
    _resetDatabaseForTests()
    fs.rmSync(fixture.directory, { recursive: true, force: true })
  })

  it('强制启用 WAL、synchronous=FULL、foreign_keys=ON 与 busy_timeout=5000', async () => {
    const db = await getDatabase()
    const info = getDatabaseEngineInfo()
    expect(info.engine).toBe('node:sqlite')
    expect(info.initialized).toBe(true)
    expect(info.journalMode?.toLowerCase()).toBe('wal')
    expect(info.sqliteVersion).toBeTruthy()

    const syncMode = db.exec('PRAGMA synchronous;')[0]?.values?.[0]?.[0]
    expect(Number(syncMode)).toBe(2) // 2 = FULL

    const fkMode = db.exec('PRAGMA foreign_keys;')[0]?.values?.[0]?.[0]
    expect(Number(fkMode)).toBe(1) // 1 = ON

    const busyTimeout = db.exec('PRAGMA busy_timeout;')[0]?.values?.[0]?.[0]
    expect(Number(busyTimeout)).toBe(5000)
  })

  it('破坏性测试：子进程已提交事务后在第二个未提交事务中途强杀，重启后已提交存活、未提交回滚、integrity_check 通过', async () => {
    const dbFile = path.join(fixture.directory, 'crash-test.db')
    const workerScript = `
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(${JSON.stringify(dbFile)});
      db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
      db.exec('CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, body TEXT NOT NULL)');
      db.exec('BEGIN');
      db.prepare('INSERT INTO notes (id, body) VALUES (?, ?)').run('committed-1', 'must-survive');
      db.prepare('INSERT INTO notes (id, body) VALUES (?, ?)').run('committed-2', 'also-survive');
      db.exec('COMMIT');
      // 开启第二个未提交事务并写入脏数据，随后通知父进程立即强杀
      db.exec('BEGIN');
      db.prepare('INSERT INTO notes (id, body) VALUES (?, ?)').run('uncommitted-1', 'must-rollback');
      process.stdout.write('READY_TO_KILL\\n');
      setInterval(() => {}, 1000);
    `

    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ['-e', workerScript], { stdio: ['ignore', 'pipe', 'pipe'] })
      let settled = false
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          child.kill('SIGKILL')
          reject(new Error('Crash worker timed out'))
        }
      }, 10_000)

      child.stdout.on('data', (chunk: Buffer) => {
        if (chunk.toString('utf8').includes('READY_TO_KILL') && !settled) {
          child.kill('SIGKILL')
        }
      })
      child.on('exit', () => {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          resolve()
        }
      })
      child.on('error', (err) => {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(err)
        }
      })
    })

    // 模拟崩溃后重新启动打开数据库
    const recovered = openNativeSqliteDatabase(dbFile)
    try {
      const integrity = recovered.integrityCheck(false)
      expect(integrity.ok).toBe(true)

      const rows = recovered.exec('SELECT id, body FROM notes ORDER BY id')[0]?.values ?? []
      expect(rows).toEqual([
        ['committed-1', 'must-survive'],
        ['committed-2', 'also-survive'],
      ])
    } finally {
      recovered.close()
    }
  })

  it('损坏现场保护：数据库文件损坏时绝不删旧库或重建空库，保留原始字节并抛出明确错误', async () => {
    const dbFile = path.join(fixture.directory, 'my-agent.db')
    const corruptBytes = Buffer.from('NOT-A-VALID-SQLITE-HEADER-CORRUPT-DATA-1234567890')
    fs.writeFileSync(dbFile, corruptBytes)

    await expect(getDatabase()).rejects.toThrow(/保留原始数据现场/)

    // 原始损坏文件必须原封不动保留在磁盘上
    expect(fs.existsSync(dbFile)).toBe(true)
    expect(fs.readFileSync(dbFile).equals(corruptBytes)).toBe(true)
  })

  it('WAL 活跃写入下通过 backupDatabaseToFile 生成的一致性备份可独立打开且数据完整', async () => {
    const db = await getDatabase()
    db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('backup_probe', 'wal-consistent-v1')")

    const backupFile = path.join(fixture.directory, 'backups', 'online-backup.db')
    await backupDatabaseToFile(backupFile)

    expect(fs.existsSync(backupFile)).toBe(true)
    const verified = openNativeSqliteDatabase(backupFile, { readOnly: true })
    try {
      expect(verified.integrityCheck(false).ok).toBe(true)
      const val = verified.exec("SELECT value FROM meta WHERE key = 'backup_probe'")[0]?.values?.[0]?.[0]
      expect(val).toBe('wal-consistent-v1')
    } finally {
      verified.close()
    }
  })

  it('Schema 升级前自动在 backups/ 下创建只读历史快照', async () => {
    // 构造一个旧版本（v1）数据库
    const dbFile = path.join(fixture.directory, 'my-agent.db')
    const legacy = openNativeSqliteDatabase(dbFile, { enableWal: false })
    legacy.run('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
    legacy.run("INSERT INTO meta (key, value) VALUES ('schema_version', '1')")
    legacy.run("INSERT INTO meta (key, value) VALUES ('legacy_marker', 'preserved-before-upgrade')")
    legacy.run('CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT \'old\', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)')
    legacy.close()

    // 正常打开触发迁移至最新版本
    const upgraded = await getDatabase()
    const marker = upgraded.exec("SELECT value FROM meta WHERE key = 'legacy_marker'")[0]?.values?.[0]?.[0]
    expect(marker).toBe('preserved-before-upgrade')

    const backupDir = path.join(fixture.directory, 'backups')
    expect(fs.existsSync(backupDir)).toBe(true)
    const preMigrationFiles = fs.readdirSync(backupDir).filter((f) => f.startsWith('pre-migration-v1-to-v'))
    expect(preMigrationFiles.length).toBe(1)

    closeDatabase()
  })
})
