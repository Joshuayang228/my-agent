import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ safeStorage: { isEncryptionAvailable: () => false } }))
vi.mock('../../electron/main/utils/logger', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  hashForLog: (value: string) => `hash:${value.length}`,
}))

import { resolveShellCwd } from '../../electron/main/tools/builtins/shell-exec'
import { createProcessOutputDecoder, decodeProcessOutput } from '../../electron/main/utils/process-output'

// "驱动器 C 中的卷没有标签。\r\n" 的 GBK (CP936) 字节序列
const WIN_DIR_GBK_BYTES = Buffer.from([
  0xc7, 0xfd, 0xb6, 0xaf, 0xc6, 0xf7, 0x20, 0x43, 0x20, 0xd6, 0xd0, 0xb5,
  0xc4, 0xbe, 0xed, 0xc3, 0xbb, 0xd3, 0xd0, 0xb1, 0xea, 0xc7, 0xa9, 0xa1,
  0xa3, 0x0d, 0x0a,
])

describe('shell_exec 工作目录', () => {
  it('没有显式 cwd 时仍绑定 ToolContext 工作区', () => {
    const workdir = path.resolve('tmp', 'child-worktree')
    expect(resolveShellCwd(undefined, workdir)).toBe(workdir)
  })

  it('相对 cwd 基于 ToolContext 工作区，绝对 cwd 保持绝对', () => {
    const workdir = path.resolve('tmp', 'child-worktree')
    expect(resolveShellCwd('packages/core', workdir)).toBe(path.join(workdir, 'packages/core'))
    const absolute = path.resolve('tmp', 'another-worktree')
    expect(resolveShellCwd(absolute, workdir)).toBe(absolute)
  })
})

describe('进程输出编码自适应解码', () => {
  it('纯英文与 ASCII 命令行输出在 Windows 与非 Windows 下均无损直通', () => {
    const english = ' Volume in drive C has no label.\r\n Volume Serial Number is 7C8F-DC2A\r\n Directory of C:\\Program Files\\Tailscale\r\n'
    const buf = Buffer.from(english, 'utf8')
    expect(decodeProcessOutput(buf, 'win32')).toBe(english)
    expect(decodeProcessOutput(buf, 'linux')).toBe(english)
    expect(decodeProcessOutput(english, 'win32')).toBe(english)
    expect(decodeProcessOutput(Buffer.alloc(0), 'win32')).toBe('')
  })

  it('合法 UTF-8 中英混排及跨分片多字节字符保持 UTF-8 且不被误判为 GBK', () => {
    const original = '目录 C:\\项目 🚀 已完成'
    const utf8 = Buffer.from(original, 'utf8')
    expect(decodeProcessOutput(utf8, 'win32')).toBe(original)

    const decoder = createProcessOutputDecoder('win32')
    // 故意在汉字与 Emoji 的 UTF-8 多字节中间切断分片
    const cut1 = utf8.subarray(0, 4)
    const cut2 = utf8.subarray(4, 15)
    const cut3 = utf8.subarray(15)
    const decoded = decoder.write(cut1) + decoder.write(cut2) + decoder.write(cut3) + decoder.flush()
    expect(decoded).toBe(original)
  })

  it('Windows GBK/CP936 输出（含 dir 典型文本）自动回退 gb18030 且无 U+FFFD 乱码', () => {
    const decoded = decodeProcessOutput(WIN_DIR_GBK_BYTES, 'win32')
    expect(decoded).toBe('驱动器 C 中的卷没有标签。\r\n')
    expect(decoded).not.toContain('\uFFFD')

    // 跨分片截断 GBK 双字节首个汉字（0xc7 | 0xfd ...）仍完整恢复，不丢引导字节
    const decoder = createProcessOutputDecoder('win32')
    const p1 = decoder.write(WIN_DIR_GBK_BYTES.subarray(0, 1))
    const p2 = decoder.write(WIN_DIR_GBK_BYTES.subarray(1, 10))
    const p3 = decoder.write(WIN_DIR_GBK_BYTES.subarray(10))
    const tail = decoder.flush()
    expect(p1 + p2 + p3 + tail).toBe('驱动器 C 中的卷没有标签。\r\n')
  })

  it('非 Windows 平台遇到非法 UTF-8 字节时不误套用 GB18030', () => {
    const decoded = decodeProcessOutput(WIN_DIR_GBK_BYTES, 'linux')
    expect(decoded).toContain('\uFFFD')
    expect(decoded).not.toContain('驱动器')
  })
})
