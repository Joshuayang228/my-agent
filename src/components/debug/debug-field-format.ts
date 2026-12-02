import { evidenceTime } from './EvidenceSummary'

/**
 * 伙伴世界 / 记忆领域通用字段中文字典与值格式化工具。
 *
 * 背景：此前各详情表只手挑 3~5 个固定字段，导致 `payload` / `meta` 里大量真实字段（如住所的周边环境、
 *       室内空间、感官细节、配图规格，记忆的置信度/来源/访问次数等）被静默遗漏，只能靠展开原始 JSON 才能看见。
 * 设计意图：集中维护中文字段映射与值格式化器，并自动补全未显式列出的非空载荷字段，做到「表格看全、JSON 核对」。
 * 关键约束：仅做只读展示格式化，不改写原始载荷；跳过空值与已在上方显式展示的字段，避免重复。
 */
export const DEBUG_FIELD_LABELS: Record<string, string> = {
  // 住所 / 空间 / 家居物件
  shortName: '简称',
  residence: '住所定位',
  surroundings: '周边环境',
  interior: '室内空间',
  layout: '空间布局',
  view: '视野景观',
  sensoryDetails: '感官细节',
  atmosphere: '空间氛围',
  habits: '生活习惯',
  displayInHome: '家居陈列',
  displayReason: '展示理由',
  displayEvidence: '展示依据',
  originNote: '来源说明',
  recordType: '记录类型',
  residenceId: '所属住所 ID',
  spaceId: '所在空间 ID',
  // 足迹 / 旅行
  destination: '目的地',
  start: '开始日期',
  end: '结束日期',
  story: '经历记录',
  highlights: '亮点',
  companions: '同行伙伴',
  // 衣柜
  category: '分类',
  style: '风格',
  color: '颜色',
  season: '适用季节',
  occasions: '适用场合',
  material: '材质',
  outfitVersion: '套装版本',
  // 文化角
  type: '类型',
  author: '作者',
  director: '导演',
  artist: '音乐人',
  readingStatus: '阅读状态',
  watchStatus: '观看状态',
  listeningStatus: '聆听状态',
  workStatus: '作品状态',
  currentPage: '当前页',
  totalPages: '总页数',
  seasonNumber: '季',
  episode: '当前集',
  totalEpisodes: '总集数',
  mediaKind: '影视形式',
  musicKind: '音乐形式',
  locationName: '作品地点',
  depictedAt: '作品时间',
  visibility: '可见性',
  // 朋友圈 / 通用元信息
  location: '地点',
  mood: '情绪',
  weather: '天气',
  theme: '主题',
  tags: '标签',
  summary: '摘要',
  detail: '详情',
  description: '描述',
  seededFrom: '初始化来源',
  visualPath: '视觉参考',
  image: '配图',
  imageId: '配图 ID',
  // 记忆 / 成长
  importance: '重要度',
  confidence: '置信度',
  source: '来源',
  accessCount: '访问次数',
  access_count: '访问次数',
  createdAt: '创建时间',
  created_at: '创建时间',
  updatedAt: '更新时间',
  updated_at: '更新时间',
  lastAccessedAt: '最近访问',
  last_accessed_at: '最近访问',
  acquired_at: '收录时间',
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

function formatImageObject(obj: Record<string, unknown>): string {
  const parts: string[] = []
  if (typeof obj.width === 'number' && typeof obj.height === 'number') {
    parts.push(`${obj.width}×${obj.height}`)
  }
  if (typeof obj.mimeType === 'string' && obj.mimeType) {
    parts.push(obj.mimeType.replace(/^image\//, '').toUpperCase())
  }
  if (typeof obj.byteLength === 'number') {
    const size = formatBytes(obj.byteLength)
    if (size) parts.push(size)
  }
  if (parts.length > 0) return parts.join(' · ')
  if (typeof obj.path === 'string' && obj.path) return obj.path
  if (typeof obj.id === 'string' && obj.id) return obj.id
  return ''
}

const isTimestampKey = (key: string) => /(_at|At)$/.test(key) && key !== 'depictedAt'

export function formatDebugFieldValue(key: string, value: unknown, timezone: string): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return ''
    if (isTimestampKey(key) && value > 1_000_000_000_000) {
      return evidenceTime(value, timezone)
    }
    return String(value)
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return ''
    if (value.every(item => typeof item === 'string' || typeof item === 'number')) {
      return value.map(item => String(item).trim()).filter(Boolean).join('、')
    }
    return `${value.length} 项（见原始 JSON）`
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if (key === 'image' || ('mimeType' in obj && ('width' in obj || 'path' in obj))) {
      return formatImageObject(obj)
    }
    const entries = Object.entries(obj)
      .map(([k, v]) => {
        const formatted = formatDebugFieldValue(k, v, timezone)
        return formatted ? `${DEBUG_FIELD_LABELS[k] ?? k}：${formatted}` : ''
      })
      .filter(Boolean)
    return entries.join('；')
  }
  return ''
}

/**
 * 自动收集载荷中尚未在主字段里展示的非空字段，译为中文后补进详情表。
 */
export function collectExtraFields(
  obj: Record<string, unknown>,
  skipKeys: ReadonlySet<string>,
  timezone: string,
): Array<[string, string]> {
  const out: Array<[string, string]> = []
  for (const [key, value] of Object.entries(obj)) {
    if (skipKeys.has(key)) continue
    const formatted = formatDebugFieldValue(key, value, timezone)
    if (!formatted) continue
    out.push([DEBUG_FIELD_LABELS[key] ?? key, formatted])
  }
  return out
}
