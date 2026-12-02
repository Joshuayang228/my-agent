/**
 * 进程标准输出编码自适应解码（UTF-8 优先 + Windows GB18030 回退）。
 *
 * 背景：Windows 中文环境下即使提前执行 `chcp 65001`，`dir`、`reg`、`whoami` 等系统命令
 * 在无控制台管道中仍常输出 GBK/CP936 字节流；按 UTF-8 硬解码会产生 `` 乱码。
 * 设计意图：英文与合法 UTF-8 走严格模式零开销直通；仅当出现非法 UTF-8 字节序列且运行平台为
 * Windows 时回退到 `gb18030`（覆盖 GB2312/GBK/GB18030），并处理流式分片跨字节边界拆分。
 * 关键约束：不引入第三方图标/编码依赖，纯 ASCII 与合法 UTF-8 不得被误判为 GBK。
 */

function createStrictUtf8Decoder(): TextDecoder {
  return new TextDecoder('utf-8', { fatal: true })
}

function createFallbackDecoder(platform: NodeJS.Platform): TextDecoder {
  if (platform === 'win32') {
    try {
      return new TextDecoder('gb18030')
    } catch {
      /* 若运行环境缺少 gb18030 ICU 数据，安全退回容错 UTF-8 */
    }
  }
  return new TextDecoder('utf-8')
}

function splitTrailingIncompleteUtf8(bytes: Uint8Array): { complete: Uint8Array; trailing: Uint8Array } {
  const len = bytes.length
  if (len === 0) return { complete: bytes, trailing: new Uint8Array(0) }

  let contCount = 0
  while (contCount < 3 && contCount < len && (bytes[len - 1 - contCount] & 0xc0) === 0x80) {
    contCount += 1
  }
  const leadIdx = len - 1 - contCount
  if (leadIdx < 0) return { complete: bytes, trailing: new Uint8Array(0) }

  const lead = bytes[leadIdx]
  let expected = 0
  if ((lead & 0x80) === 0) expected = 1
  else if ((lead & 0xe0) === 0xc0) expected = 2
  else if ((lead & 0xf0) === 0xe0) expected = 3
  else if ((lead & 0xf8) === 0xf0) expected = 4

  const available = len - leadIdx
  if (expected > 1 && available < expected) {
    return {
      complete: bytes.subarray(0, leadIdx),
      trailing: bytes.slice(leadIdx),
    }
  }
  return { complete: bytes, trailing: new Uint8Array(0) }
}

function concatBytes(a: Uint8Array | null, b: Uint8Array): Uint8Array {
  if (!a || a.byteLength === 0) return b
  const out = new Uint8Array(a.byteLength + b.byteLength)
  out.set(a, 0)
  out.set(b, a.byteLength)
  return out
}

/** 将子进程一次性输出缓冲区（或字符串）安全解码为可读文本。 */
export function decodeProcessOutput(
  data: string | Uint8Array | null | undefined,
  platform: NodeJS.Platform = process.platform,
): string {
  if (!data) return ''
  if (typeof data === 'string') return data
  if (data.byteLength === 0) return ''
  try {
    return createStrictUtf8Decoder().decode(data)
  } catch {
    return createFallbackDecoder(platform).decode(data)
  }
}

export interface ProcessOutputDecoder {
  write(chunk: string | Uint8Array): string
  flush(): string
}

/** 创建带分片缓冲与编码粘滞回退的流式解码器（供 IPC 逐块转发 stdout/stderr 使用）。 */
export function createProcessOutputDecoder(
  platform: NodeJS.Platform = process.platform,
): ProcessOutputDecoder {
  const strictUtf8 = createStrictUtf8Decoder()
  let fallbackDecoder: TextDecoder | null = null
  let pending: Uint8Array | null = null

  const flushPendingAsFallback = (): string => {
    let text = ''
    if (pending && pending.byteLength > 0) {
      fallbackDecoder ??= createFallbackDecoder(platform)
      text += fallbackDecoder.decode(pending, { stream: true })
      pending = null
    }
    if (fallbackDecoder) {
      text += fallbackDecoder.decode()
    }
    return text
  }

  return {
    write(chunk: string | Uint8Array): string {
      if (typeof chunk === 'string') {
        const prefix = flushPendingAsFallback()
        return prefix ? prefix + chunk : chunk
      }
      if (chunk.byteLength === 0) return ''
      if (fallbackDecoder) {
        return fallbackDecoder.decode(chunk, { stream: true })
      }
      const combined = concatBytes(pending, chunk)
      const { complete, trailing } = splitTrailingIncompleteUtf8(combined)
      pending = trailing.byteLength > 0 ? trailing : null
      if (complete.byteLength === 0) return ''
      try {
        return strictUtf8.decode(complete)
      } catch {
        fallbackDecoder = createFallbackDecoder(platform)
        pending = null
        return fallbackDecoder.decode(combined, { stream: true })
      }
    },
    flush(): string {
      if (fallbackDecoder) {
        return fallbackDecoder.decode()
      }
      if (!pending || pending.byteLength === 0) return ''
      const leftover = pending
      pending = null
      return decodeProcessOutput(leftover, platform)
    },
  }
}
