#!/usr/bin/env node
/**
 * My Agent 统一只读诊断 CLI 入口（供开发者与 Codex / Claude Code / Antigravity 调用）。
 *
 * 使用示例：
 *   npm run debug:inspect -- overview --json
 *   npm run debug:inspect -- runs --status error --limit 10 --json
 *   npm run debug:inspect -- run <spanId> --json
 */

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  HELP_TEXT,
  formatHumanOutput,
  inspectDatabase,
  parseCliArgs,
  resolveDefaultDbPath,
} from './lib/debug-inspect-core.mjs'

const require = createRequire(import.meta.url)

async function main() {
  let args
  try {
    args = parseCliArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`参数错误: ${error instanceof Error ? error.message : String(error)}`)
    console.error(HELP_TEXT)
    process.exitCode = 1
    return
  }

  if (args.help) {
    console.log(HELP_TEXT)
    return
  }

  const dbPath = path.resolve(args.db || process.env.MY_AGENT_DB_PATH || resolveDefaultDbPath())
  if (!fs.existsSync(dbPath)) {
    const payload = { error: '数据库文件不存在', dbPath }
    console.error(args.json ? JSON.stringify(payload, null, 2) : `数据库文件不存在: ${dbPath}`)
    process.exitCode = 1
    return
  }

  const stat = fs.statSync(dbPath)
  const initSqlJs = require('sql.js')
  const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm')
  const SQL = await initSqlJs({ locateFile: () => wasmPath })

  // Strictly read-only: load snapshot bytes into memory without opening writable file descriptors.
  const buffer = fs.readFileSync(dbPath)
  const db = new SQL.Database(buffer)
  try {
    const data = inspectDatabase(db, args, { dbPath, sizeBytes: stat.size })
    if (args.json) {
      console.log(JSON.stringify(data, null, 2))
    } else {
      console.log(formatHumanOutput(data))
    }
    if (data.topic === 'run' && !data.found) {
      process.exitCode = 1
    }
  } finally {
    db.close()
  }
}

main().catch((error) => {
  console.error(`执行失败: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
