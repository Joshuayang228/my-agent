#!/usr/bin/env node
/**
 * My Agent 质量验收 2.0 A2A CLI 入口。
 *
 * 背景：外部编码/评测 Agent（Claude Code / Codex / Cursor）与开发者需要在不启动 Electron
 *       桌面壳的前提下，以标准命令行直接拉题、预估费用、单题/整套跑评测、对比报告与写审阅。
 * 设计意图：复用项目内置 Vite 的 `ssrLoadModule`（关闭文件监听与依赖预构建，~1s 启动），
 *           并注入极轻的 `electron` 虚拟桩，让纯 Node 环境直接执行 `evals/unified/cli-runner.ts`。
 * 关键约束：
 * - 不修改生产代码，不安装额外依赖
 * - 严格透传退出码（0 全通过 / 1 评测失败或出现退步 / 2 参数、环境或费用护栏错误）
 */

import { createServer } from 'vite'

const VIRTUAL_ELECTRON_ID = '\0virtual:eval-cli-electron-stub'

function electronStubPlugin() {
  return {
    name: 'eval-cli-electron-stub',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'electron') return VIRTUAL_ELECTRON_ID
      return null
    },
    load(id) {
      if (id === VIRTUAL_ELECTRON_ID) {
        return `
          export const app = undefined
          export const safeStorage = undefined
          export const BrowserWindow = undefined
          export const ipcMain = undefined
          export const shell = undefined
          export const nativeTheme = undefined
          export default { app, safeStorage, BrowserWindow, ipcMain, shell, nativeTheme }
        `
      }
      return null
    },
  }
}

async function main() {
  const wantJson = process.argv.includes('--json')
  const origConsoleLog = console.log
  const origConsoleInfo = console.info
  const origConsoleWarn = console.warn
  if (wantJson) {
    // 保证 --json 模式下 stdout 永远只有唯一合法 JSON，内部模块日志统一落到 stderr
    console.log = (...args) => process.stderr.write(`${args.join(' ')}\n`)
    console.info = (...args) => process.stderr.write(`${args.join(' ')}\n`)
    console.warn = (...args) => process.stderr.write(`${args.join(' ')}\n`)
  }

  const server = await createServer({
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    logLevel: 'silent',
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    ssr: { noExternal: ['electron'] },
    plugins: [electronStubPlugin()],
  })

  try {
    const mod = await server.ssrLoadModule('/evals/unified/cli-runner.ts')
    const result = await mod.executeEvalCli(process.argv.slice(2), {
      onNdjsonLine: (line) => {
        process.stderr.write(`${line}\n`)
      },
    })
    if (result.stdout) process.stdout.write(`${result.stdout}\n`)
    if (result.stderr) process.stderr.write(`${result.stderr}\n`)
    process.exitCode = result.exitCode
  } finally {
    console.log = origConsoleLog
    console.info = origConsoleInfo
    console.warn = origConsoleWarn
    await server.close()
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error)
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify({ error: message }, null, 2)}\n`)
  } else {
    process.stderr.write(`执行失败：${message}\n`)
  }
  process.exitCode = 2
})
