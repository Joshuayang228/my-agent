#!/usr/bin/env node
/**
 * My Agent 质量验收 2.0 本地 stdio A2A MCP Server。
 *
 * 背景：外部编码/评测 Agent（Cursor / Claude Code / Codex）可通过标准 MCP 协议直接发现并
 *       调用 7 个结构化评测工具，实现零 UI 自动化质量回归与模型对比。
 * 设计意图：复用与 `eval-cli.mjs` 相同的轻量 Vite `ssrLoadModule` + `electron` 虚拟桩加载
 *           `evals/unified/mcp-tools.ts`，并把全部 console 输出重定向至 stderr，保证 stdio
 *           JSON-RPC 协议帧绝对纯净。
 * 关键约束：
 * - 绝不向 stdout 打印任何非 MCP JSON-RPC 日志
 * - 进程退出或 stdin 关闭时优雅释放 Vite server
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { createServer } from 'vite'

const VIRTUAL_ELECTRON_ID = '\0virtual:eval-mcp-electron-stub'

function electronStubPlugin() {
  return {
    name: 'eval-mcp-electron-stub',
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

// stdio MCP 协议要求 stdout 只能输出 JSON-RPC 帧，所有内部日志统一分流至 stderr
console.log = (...args) => process.stderr.write(`${args.join(' ')}\n`)
console.info = (...args) => process.stderr.write(`${args.join(' ')}\n`)
console.warn = (...args) => process.stderr.write(`${args.join(' ')}\n`)

async function main() {
  const viteServer = await createServer({
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    logLevel: 'silent',
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    ssr: { noExternal: ['electron'] },
    plugins: [electronStubPlugin()],
  })

  const mcpTools = await viteServer.ssrLoadModule('/evals/unified/mcp-tools.ts')

  const server = new Server(
    { name: 'my-agent-eval', version: '2.0.0' },
    { capabilities: { tools: {} } },
  )

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: mcpTools.EVAL_MCP_TOOLS,
  }))

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const result = await mcpTools.callEvalMcpTool(
        request.params.name,
        (request.params.arguments ?? {}) /* validated inside callEvalMcpTool */,
      )
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ error: message }, null, 2) }],
      }
    }
  })

  const transport = new StdioServerTransport()
  await server.connect(transport)

  const cleanup = async () => {
    await viteServer.close()
    process.exit(0)
  }
  process.on('SIGINT', cleanup)
  process.on('SIGTERM', cleanup)
}

main().catch((error) => {
  process.stderr.write(`Eval MCP Server 启动失败：${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
