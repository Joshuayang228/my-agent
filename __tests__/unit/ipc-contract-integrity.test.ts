import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const PRELOAD_PATH = path.join(ROOT, 'electron', 'preload', 'index.ts')
const VITE_ENV_PATH = path.join(ROOT, 'src', 'vite-env.d.ts')
const MAIN_DIR = path.join(ROOT, 'electron', 'main')

function walkTsFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full))
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      out.push(full)
    }
  }
  return out
}

function parseSource(filePath: string): ts.SourceFile {
  const text = fs.readFileSync(filePath, 'utf-8')
  return ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

function collectPreloadChannels(): {
  invoked: Set<string>
  listened: Set<string>
  sent: Set<string>
  apiPaths: Set<string>
} {
  const sf = parseSource(PRELOAD_PATH)
  const invoked = new Set<string>()
  const listened = new Set<string>()
  const sent = new Set<string>()
  const apiPaths = new Set<string>()

  const visitCalls = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const obj = node.expression.expression.getText(sf)
      const method = node.expression.name.text
      const firstArg = node.arguments[0]
      if (obj === 'ipcRenderer' && firstArg && ts.isStringLiteralLike(firstArg)) {
        if (method === 'invoke') invoked.add(firstArg.text)
        else if (method === 'on' || method === 'once') listened.add(firstArg.text)
        else if (method === 'send') sent.add(firstArg.text)
      }
    }
    ts.forEachChild(node, visitCalls)
  }
  visitCalls(sf)

  // 提取 contextBridge.exposeInMainWorld('electronAPI', { ... }) 的全部顶级/二级方法名
  const collectObjectPaths = (obj: ts.ObjectLiteralExpression, prefix: string): void => {
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop) && !ts.isMethodDeclaration(prop)) continue
      const key = ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name) ? prop.name.text : ''
      if (!key) continue
      const nextPath = prefix ? `${prefix}.${key}` : key
      if (ts.isPropertyAssignment(prop) && ts.isObjectLiteralExpression(prop.initializer)) {
        collectObjectPaths(prop.initializer, nextPath)
      } else {
        apiPaths.add(nextPath)
      }
    }
  }

  const findExpose = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'exposeInMainWorld'
      && node.arguments.length >= 2
      && ts.isStringLiteralLike(node.arguments[0])
      && node.arguments[0].text === 'electronAPI'
    ) {
      const arg = node.arguments[1]
      if (ts.isObjectLiteralExpression(arg)) {
        collectObjectPaths(arg, '')
      } else if (ts.isIdentifier(arg)) {
        // 找到同文件中的 const electronAPI = { ... }
        const varName = arg.text
        const findVar = (n: ts.Node): void => {
          if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === varName && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
            collectObjectPaths(n.initializer, '')
          }
          ts.forEachChild(n, findVar)
        }
        findVar(sf)
      }
    }
    ts.forEachChild(node, findExpose)
  }
  findExpose(sf)

  return { invoked, listened, sent, apiPaths }
}

function collectViteEnvApiPaths(): Set<string> {
  const sf = parseSource(VITE_ENV_PATH)
  const paths = new Set<string>()

  const collectTypeLiteral = (typeNode: ts.TypeLiteralNode, prefix: string): void => {
    for (const member of typeNode.members) {
      if (!ts.isPropertySignature(member) && !ts.isMethodSignature(member)) continue
      const key = ts.isIdentifier(member.name) || ts.isStringLiteralLike(member.name) ? member.name.text : ''
      if (!key) continue
      const nextPath = prefix ? `${prefix}.${key}` : key
      if (ts.isPropertySignature(member) && member.type && ts.isTypeLiteralNode(member.type)) {
        collectTypeLiteral(member.type, nextPath)
      } else {
        paths.add(nextPath)
      }
    }
  }

  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertySignature(node)
      && ts.isIdentifier(node.name)
      && node.name.text === 'electronAPI'
      && node.type
      && ts.isTypeLiteralNode(node.type)
    ) {
      collectTypeLiteral(node.type, '')
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return paths
}

function collectMainHandlers(): {
  handled: Map<string, string[]>
  ipcMainOn: Set<string>
  emittedPush: Set<string>
} {
  const handled = new Map<string, string[]>()
  const ipcMainOn = new Set<string>()
  const emittedPush = new Set<string>()

  for (const file of walkTsFiles(MAIN_DIR)) {
    const text = fs.readFileSync(file, 'utf-8')
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const rel = path.relative(ROOT, file).replace(/\\/g, '/')
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const expr = node.expression
        const firstArg = node.arguments[0]
        if (firstArg && ts.isStringLiteralLike(firstArg)) {
          const isRegisterHandle =
            (ts.isIdentifier(expr) && (expr.text === 'registerSecureIpcHandler' || expr.text === 'handle'))
            || (ts.isPropertyAccessExpression(expr) && expr.expression.getText(sf) === 'ipcMain' && expr.name.text === 'handle')
          if (isRegisterHandle) {
            const list = handled.get(firstArg.text) ?? []
            list.push(rel)
            handled.set(firstArg.text, list)
          }
          if (ts.isPropertyAccessExpression(expr) && expr.expression.getText(sf) === 'ipcMain' && expr.name.text === 'on') {
            ipcMainOn.add(firstArg.text)
          }
          if (
            (ts.isPropertyAccessExpression(expr) && expr.name.text === 'send')
            || (ts.isIdentifier(expr) && (expr.text === 'sendToAllWindows' || expr.text === 'broadcast' || expr.text === 'emitToWindow' || expr.text === 'sendOutput' || expr.text === 'publishOutput'))
          ) {
            emittedPush.add(firstArg.text)
          }
        }
      }
      // 兼容 Outbox 动态转发 `companion:${message.kind}`：抓取 enqueueCompanionOutbox({ kind: '...' })
      if (
        ts.isPropertyAssignment(node)
        && ts.isIdentifier(node.name)
        && node.name.text === 'kind'
        && ts.isStringLiteralLike(node.initializer)
      ) {
        emittedPush.add(`companion:${node.initializer.text}`)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }

  return { handled, ipcMainOn, emittedPush }
}

describe('IPC Four-Place Contract Integrity', () => {
  it('every ipcRenderer.invoke channel in preload has a registered handler in electron/main', () => {
    const { invoked } = collectPreloadChannels()
    const { handled } = collectMainHandlers()

    expect(invoked.size).toBeGreaterThan(50)
    expect(handled.size).toBeGreaterThan(50)
    const missingInMain = [...invoked].filter(ch => !handled.has(ch)).sort()
    expect(missingInMain).toEqual([])
  })

  it('no IPC handler channel is registered twice in electron/main', () => {
    const { handled } = collectMainHandlers()
    const duplicates = [...handled.entries()]
      .filter(([, files]) => files.length > 1)
      .map(([ch, files]) => `${ch} -> [${files.join(', ')}]`)
    expect(duplicates).toEqual([])
  })

  it('every window.electronAPI method declared in src/vite-env.d.ts exists in electron/preload/index.ts (no runtime undefined)', () => {
    const { apiPaths } = collectPreloadChannels()
    const envPaths = collectViteEnvApiPaths()

    expect(apiPaths.size).toBeGreaterThan(50)
    expect(envPaths.size).toBeGreaterThan(50)
    const missingInPreload = [...envPaths].filter(p => !apiPaths.has(p)).sort()
    expect(missingInPreload).toEqual([])
  })

  it('every window.electronAPI method exposed in electron/preload/index.ts is typed in src/vite-env.d.ts', () => {
    const { apiPaths } = collectPreloadChannels()
    const envPaths = collectViteEnvApiPaths()

    expect(apiPaths.size).toBeGreaterThan(50)
    expect(envPaths.size).toBeGreaterThan(50)
    const missingInViteEnv = [...apiPaths].filter(p => !envPaths.has(p)).sort()
    expect(missingInViteEnv).toEqual([])
  })

  it('every ipcRenderer.on push channel in preload has a matching emitter in electron/main', () => {
    const { listened } = collectPreloadChannels()
    const { emittedPush } = collectMainHandlers()

    expect(listened.size).toBeGreaterThan(10)
    const orphanListeners = [...listened].filter(ch => !emittedPush.has(ch)).sort()
    expect(orphanListeners).toEqual([])
  })
})
