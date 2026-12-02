/**
 * 背景：右侧工作区富文档预览（Excel / HTML / Word / PDF）需要将用户选中的具体位置与批注
 * 结构化回传到主对话输入框，同时保证 HTML 拾取消息与 Word 富文本输出满足安全边界。
 * 设计意图：将坐标换算、选区切片、批注格式化、HTML 拾取脚本注入与白名单清洗收敛为无副作用纯函数，
 * 既方便 P0 Playground 隔离验收与单元测试，也能在 P1 正式回流时零分叉复用。
 * 关键约束：HTML 拾取脚本必须依赖随机 channelToken 防止宿主页面伪造消息，且绝不要求 allow-same-origin；
 * Word HTML 清洗必须剥离脚本、内嵌框架与事件属性。
 */

export interface CellCoord {
  row: number
  col: number
}

export interface CellRange {
  start: CellCoord
  end: CellCoord
}

export interface NormalizedCellRange {
  minRow: number
  maxRow: number
  minCol: number
  maxCol: number
}

export interface SpreadsheetCellStyleData {
  bold?: boolean
  italic?: boolean
  color?: string
  bgColor?: string
  align?: 'left' | 'center' | 'right'
  vAlign?: 'top' | 'middle' | 'bottom'
  isFormula?: boolean
  formula?: string
}

export interface SpreadsheetSheetData {
  name: string
  rows: string[][]
  cellStyles?: Record<string, SpreadsheetCellStyleData>
  editable?: boolean
  colWidths?: number[]
  merges?: Array<{ startRow: number; startCol: number; endRow: number; endCol: number }>
  truncatedRows?: boolean
  truncatedCols?: boolean
  totalRows?: number
  totalCols?: number
}

export interface HtmlInlineStyleSnapshot {
  text: string
  color: string
  backgroundColor: string
  opacity: string
  fontFamily: string
}

export interface HtmlInlineStyleDiff {
  field: keyof HtmlInlineStyleSnapshot
  label: string
  before: string
  after: string
}

export interface HtmlPickedElement {
  tagName: string
  selector: string
  textSnippet: string
  htmlSnippet: string
  rect?: {
    width: number
    height: number
    top?: number
    left?: number
    bottom?: number
    right?: number
  }
  styles?: HtmlInlineStyleSnapshot
}

export interface PptxSlideData {
  slideNumber: number
  title: string
  bullets: string[]
  notes?: string
}

export interface AnnotationQueueItem {
  id: string
  filePath: string
  anchorLabel: string
  excerpt?: string
  comment: string
  formattedText: string
  /** 可选：HTML 批注对应的 CSS 选择器，用于在预览页中钉出编号图钉 */
  selector?: string
  /** 可选：HTML 元素标签名，用于样式试调区标题 */
  tagName?: string
  /** 可选：拾取该 HTML 元素时的原始内联/计算样式快照 */
  baseStyles?: HtmlInlineStyleSnapshot
  /** 可选：用户在样式试调区修改后的临时样式草稿 */
  styleDraft?: HtmlInlineStyleSnapshot
  createdAt: number
}

const PICKER_MESSAGE_TYPE = 'my-agent:html-element-pick'
export const PICKER_TOGGLE_MESSAGE_TYPE = 'my-agent:html-picker-toggle'
export const PICKER_PINS_MESSAGE_TYPE = 'my-agent:html-picker-pins'
export const PICKER_PIN_CLICK_MESSAGE_TYPE = 'my-agent:html-picker-pin-click'
export const PICKER_STYLE_APPLY_MESSAGE_TYPE = 'my-agent:html-picker-style-apply'
export const PICKER_STYLE_RESET_MESSAGE_TYPE = 'my-agent:html-picker-style-reset'

const HTML_INLINE_STYLE_LABELS: Record<keyof HtmlInlineStyleSnapshot, string> = {
  text: '文本',
  color: '文本颜色',
  backgroundColor: '背景',
  opacity: 'Opacity',
  fontFamily: '字体',
}

/** 计算 HTML 样式试调区相对拾取初始值的变更项，未改字段不生成噪音。 */
export function diffHtmlInlineStyles(
  base: HtmlInlineStyleSnapshot,
  draft: HtmlInlineStyleSnapshot,
): HtmlInlineStyleDiff[] {
  const fields: Array<keyof HtmlInlineStyleSnapshot> = ['text', 'color', 'backgroundColor', 'opacity', 'fontFamily']
  const diffs: HtmlInlineStyleDiff[] = []
  for (const field of fields) {
    const before = (base[field] ?? '').trim()
    const after = (draft[field] ?? '').trim()
    if (before !== after) {
      diffs.push({
        field,
        label: HTML_INLINE_STYLE_LABELS[field],
        before: before || '（空）',
        after: after || '（空）',
      })
    }
  }
  return diffs
}

export interface HtmlPickerPinItem {
  id: string
  num: number
  selector: string
  comment: string
}

/** 将 0 起始列下标转换为 Excel 列字母（0 -> A, 25 -> Z, 26 -> AA）。 */
export function columnIndexToLetter(index: number): string {
  if (!Number.isInteger(index) || index < 0) return 'A'
  let n = index
  let label = ''
  do {
    label = String.fromCharCode(65 + (n % 26)) + label
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return label
}

export function normalizeCellRange(range: CellRange): NormalizedCellRange {
  return {
    minRow: Math.min(range.start.row, range.end.row),
    maxRow: Math.max(range.start.row, range.end.row),
    minCol: Math.min(range.start.col, range.end.col),
    maxCol: Math.max(range.start.col, range.end.col),
  }
}

export function isCellInRange(row: number, col: number, range: CellRange | null): boolean {
  if (!range) return false
  const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range)
  return row >= minRow && row <= maxRow && col >= minCol && col <= maxCol
}

/** 生成标准 Excel 选区引用，例如 Sheet1!B2 或 Sheet1!B2:D5。 */
export function formatCellRange(sheetName: string, range: CellRange): string {
  const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range)
  const startRef = `${columnIndexToLetter(minCol)}${minRow + 1}`
  const endRef = `${columnIndexToLetter(maxCol)}${maxRow + 1}`
  const safeSheet = /[\s!:'"]/.test(sheetName)
    ? `'${sheetName.replace(/'/g, "''")}'`
    : sheetName
  return startRef === endRef ? `${safeSheet}!${startRef}` : `${safeSheet}!${startRef}:${endRef}`
}

function letterToColumnIndex(letters: string): number {
  let index = 0
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return Math.max(0, index - 1)
}

/** 解析 `Sheet1!B2` 或 `'Sheet 1'!B1:C3` 格式锚点，返回左上角单元格所在工作表与 0 起始行列坐标。 */
export function parseSpreadsheetAnchorCell(
  anchorLabel: string,
): { sheetName: string; row: number; col: number } | null {
  const match = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+)(?::[A-Z]+\d+)?$/.exec(anchorLabel.trim())
  if (!match) return null
  const sheetName = match[1] ? match[1].replace(/''/g, "'") : match[2]
  const col = letterToColumnIndex(match[3])
  const row = Math.max(0, Number(match[4]) - 1)
  if (!Number.isFinite(row)) return null
  return { sheetName, row, col }
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim()
}

/** 将选区单元格矩阵序列化为紧凑 Markdown 表格，避免超长上下文撑爆对话。 */
export function sliceRangeAsMarkdown(
  rows: string[][],
  range: CellRange,
  maxRows = 20,
  maxCols = 12,
): string {
  const { minRow, maxRow, minCol, maxCol } = normalizeCellRange(range)
  const rowCount = maxRow - minRow + 1
  const colCount = maxCol - minCol + 1
  const cappedRows = Math.min(rowCount, maxRows)
  const cappedCols = Math.min(colCount, maxCols)

  const headerCells = ['行/列']
  for (let c = 0; c < cappedCols; c++) {
    headerCells.push(columnIndexToLetter(minCol + c))
  }
  const lines = [
    `| ${headerCells.join(' | ')} |`,
    `| ${headerCells.map(() => '---').join(' | ')} |`,
  ]
  for (let r = 0; r < cappedRows; r++) {
    const rowIndex = minRow + r
    const rowData = rows[rowIndex] ?? []
    const cells = [String(rowIndex + 1)]
    for (let c = 0; c < cappedCols; c++) {
      cells.push(escapeMarkdownCell(String(rowData[minCol + c] ?? '')))
    }
    lines.push(`| ${cells.join(' | ')} |`)
  }
  if (rowCount > cappedRows || colCount > cappedCols) {
    lines.push(`> 选区共 ${rowCount} 行 × ${colCount} 列，预览已截断为前 ${cappedRows} 行 × ${cappedCols} 列。`)
  }
  return lines.join('\n')
}

export function formatSpreadsheetAnnotation(opts: {
  filePath: string
  sheetName: string
  range: CellRange
  rows: string[][]
  comment: string
}): string {
  const ref = formatCellRange(opts.sheetName, opts.range)
  const table = sliceRangeAsMarkdown(opts.rows, opts.range)
  const note = opts.comment.trim()
  return [
    `[表格批注] 文件：\`${opts.filePath}\` · 选区：\`${ref}\``,
    '',
    table,
    '',
    `批注说明：${note}`,
  ].join('\n')
}

export function formatHtmlElementAnnotation(opts: {
  filePath: string
  element: HtmlPickedElement
  comment: string
  styleDiffs?: HtmlInlineStyleDiff[]
}): string {
  const note = opts.comment.trim() || '调整元素样式'
  const lines = [
    `[HTML 元素批注] 文件：\`${opts.filePath}\` · 元素：\`${opts.element.selector}\`（\`<${opts.element.tagName}>\`）`,
  ]
  if (opts.element.textSnippet) {
    lines.push(`元素文本：${opts.element.textSnippet}`)
  }
  if (opts.element.htmlSnippet) {
    lines.push('', '```html', opts.element.htmlSnippet, '```')
  }
  if (opts.styleDiffs && opts.styleDiffs.length > 0) {
    lines.push('', '参考样式调整：')
    for (const d of opts.styleDiffs) {
      lines.push(`- ${d.label}：\`${d.before}\` → \`${d.after}\``)
    }
  }
  lines.push('', `修改/批注说明：${note}`)
  return lines.join('\n')
}

export function formatDocxSelectionAnnotation(opts: {
  filePath: string
  selectedText: string
  comment: string
}): string {
  const excerpt = opts.selectedText.trim().slice(0, 600)
  const note = opts.comment.trim()
  return [
    `[文档批注] 文件：\`${opts.filePath}\``,
    ...(excerpt ? ['', `> ${excerpt.replace(/\r?\n/g, '\n> ')}`] : []),
    '',
    `批注说明：${note}`,
  ].join('\n')
}

export function formatPdfPageAnnotation(opts: {
  filePath: string
  pageNumber: number
  totalPages: number
  selectedText?: string
  comment: string
}): string {
  const note = opts.comment.trim()
  const snippet = opts.selectedText?.replace(/\s+/g, ' ').trim()
  const lines = [
    `[PDF 批注] 文件：\`${opts.filePath}\` · 第 ${opts.pageNumber} / ${opts.totalPages} 页`,
  ]
  if (snippet) {
    lines.push('', `> ${snippet.slice(0, 500)}`)
  }
  lines.push('', `批注说明：${note}`)
  return lines.join('\n')
}

export function formatPptxSlideAnnotation(opts: {
  filePath: string
  slideNumber: number
  totalSlides: number
  slideTitle?: string
  comment: string
}): string {
  const note = opts.comment.trim()
  const titlePart = opts.slideTitle?.trim() ? `（${opts.slideTitle.trim()}）` : ''
  return [
    `[幻灯片批注] 文件：\`${opts.filePath}\` · 第 ${opts.slideNumber} / ${opts.totalSlides} 页${titlePart}`,
    '',
    `批注说明：${note}`,
  ].join('\n')
}

/** 将工作区批注草稿篮中的多条批注合并为结构化编号清单，便于 AI 一次性逐条处理。 */
export function formatCodeSelectionAnnotation(opts: {
  filePath: string
  startLine: number
  endLine: number
  languageHint?: string
  selectedText: string
  comment: string
}): string {
  const note = opts.comment.trim()
  const rangeLabel = opts.startLine === opts.endLine
    ? `L${opts.startLine}`
    : `L${opts.startLine}-L${opts.endLine}`
  const lang = opts.languageHint || ''
  const snippet = opts.selectedText.trim().slice(0, 600)
  return [
    `[代码批注] 文件：\`${opts.filePath}\` · ${rangeLabel}`,
    '',
    '```' + lang,
    snippet,
    '```',
    '',
    `批注说明：${note}`,
  ].join('\n')
}

export function formatImageRegionAnnotation(opts: {
  filePath: string
  regionLabel: string
  comment: string
}): string {
  const note = opts.comment.trim()
  return [
    `[图片批注] 文件：\`${opts.filePath}\` · ${opts.regionLabel}`,
    '',
    `批注说明：${note}`,
  ].join('\n')
}

export function formatAnnotationQueueForChat(items: AnnotationQueueItem[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0].formattedText
  const header = `请依次处理以下 ${items.length} 条工作区批注：`
  const body = items.map((item, idx) => `### 批注 ${idx + 1}\n${item.formattedText}`).join('\n\n---\n\n')
  return `${header}\n\n${body}`
}

export const WEBVIEW_HTML_PICKER_CONSOLE_PREFIX = '__MY_AGENT_HTML_PICKER__:'

const HTML_PICKER_CSS = `.__ma_pick_hover { outline: 2px solid #2563eb !important; outline-offset: 1px !important; cursor: crosshair !important; }
.__ma_pick_selected { outline: 2px solid #2563eb !important; outline-offset: 2px !important; }
#__ma_pick_tip { position: fixed; z-index: 2147483646; pointer-events: none; padding: 2px 6px; border-radius: 4px; font: 11px/1.4 ui-monospace, monospace; background: rgba(15,23,42,0.92); color: #f8fafc; white-space: nowrap; display: none; }
#__ma_pick_pins { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
.__ma_pick_pin { position: fixed; pointer-events: auto; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 999px; border: 2px solid #ffffff; background: #2563eb; color: #ffffff; font: 600 11px/18px system-ui, -apple-system, sans-serif; text-align: center; box-shadow: 0 2px 8px rgba(37,99,235,0.42); cursor: pointer; transform: translate(-50%, -50%); transition: transform 120ms ease, background 120ms ease; user-select: none; }
.__ma_pick_pin:hover { transform: translate(-50%, -50%) scale(1.12); background: #1d4ed8; }`

function buildHtmlPickerRuntimeScript({
  channelToken,
  initialActive,
  transport,
}: {
  channelToken: string
  initialActive: boolean
  transport: 'iframe' | 'webview'
}): string {
  const tokenJson = JSON.stringify(channelToken)
  const typeJson = JSON.stringify(PICKER_MESSAGE_TYPE)
  const toggleTypeJson = JSON.stringify(PICKER_TOGGLE_MESSAGE_TYPE)
  const pinsTypeJson = JSON.stringify(PICKER_PINS_MESSAGE_TYPE)
  const pinClickTypeJson = JSON.stringify(PICKER_PIN_CLICK_MESSAGE_TYPE)
  const styleApplyTypeJson = JSON.stringify(PICKER_STYLE_APPLY_MESSAGE_TYPE)
  const styleResetTypeJson = JSON.stringify(PICKER_STYLE_RESET_MESSAGE_TYPE)
  const initialActiveLiteral = initialActive ? 'true' : 'false'

  const styleSetup = transport === 'webview'
    ? `if (!document.getElementById('__ma_pick_style')) {
    var st = document.createElement('style');
    st.id = '__ma_pick_style';
    st.textContent = ${JSON.stringify(HTML_PICKER_CSS)};
    (document.head || document.documentElement).appendChild(st);
  }
  if (window.__maHtmlPickerInstalled) {
    if (window.__maHtmlPickerUpdate) window.__maHtmlPickerUpdate(TOKEN, isActive);
    return;
  }
  window.__maHtmlPickerInstalled = true;`
    : ''

  const emitHostFn = transport === 'webview'
    ? `function emitHost(msg){ try { console.log(${JSON.stringify(WEBVIEW_HTML_PICKER_CONSOLE_PREFIX)} + JSON.stringify(msg)); } catch (err) {} }`
    : `function emitHost(msg){ window.parent.postMessage(msg, '*'); }`

  const hostSubscribeFn = transport === 'webview'
    ? `window.__maHtmlPickerDispatch = handleHostMessage;
  window.__maHtmlPickerUpdate = function(nextToken, nextActive){
    TOKEN = nextToken;
    handleHostMessage({ type: TOGGLE_TYPE, token: nextToken, active: nextActive });
  };`
    : `window.addEventListener('message', function(e){
    handleHostMessage(e && e.data);
  });`

  return `(function(){
  var TOKEN = ${tokenJson};
  var TYPE = ${typeJson};
  var TOGGLE_TYPE = ${toggleTypeJson};
  var PINS_TYPE = ${pinsTypeJson};
  var PIN_CLICK_TYPE = ${pinClickTypeJson};
  var STYLE_APPLY_TYPE = ${styleApplyTypeJson};
  var STYLE_RESET_TYPE = ${styleResetTypeJson};
  var isActive = ${initialActiveLiteral};
  ${styleSetup}
  ${emitHostFn}
  var hovered = null;
  var selected = null;
  var pinItems = [];
  var pinsVisible = true;
  var savedOriginals = {};
  var tip = document.createElement('div');
  tip.id = '__ma_pick_tip';
  var pinLayer = document.createElement('div');
  pinLayer.id = '__ma_pick_pins';
  function ensureTip(){ if (!tip.parentNode && (document.body || document.documentElement)) (document.body || document.documentElement).appendChild(tip); }
  function ensurePinLayer(){ if (!pinLayer.parentNode && (document.body || document.documentElement)) (document.body || document.documentElement).appendChild(pinLayer); }
  function renderPins(){
    ensurePinLayer();
    pinLayer.innerHTML = '';
    if (!pinsVisible || !pinItems.length) return;
    for (var i = 0; i < pinItems.length; i++) {
      var item = pinItems[i];
      if (!item || !item.selector) continue;
      var target = null;
      try { target = document.querySelector(item.selector); } catch (err) { target = null; }
      if (!target) continue;
      var rect = target.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      var badge = document.createElement('button');
      badge.type = 'button';
      badge.className = '__ma_pick_pin';
      badge.textContent = String(item.num);
      badge.title = item.comment || ('注释 #' + item.num);
      badge.style.left = Math.min(window.innerWidth - 16, Math.max(16, rect.right - 2)) + 'px';
      badge.style.top = Math.min(window.innerHeight - 16, Math.max(16, rect.top + 2)) + 'px';
      (function(pinId){
        badge.addEventListener('click', function(ev){
          ev.preventDefault();
          ev.stopPropagation();
          var bRect = badge.getBoundingClientRect();
          emitHost({
            type: PIN_CLICK_TYPE,
            token: TOKEN,
            id: pinId,
            rect: {
              top: Math.round(bRect.top),
              left: Math.round(bRect.left),
              bottom: Math.round(bRect.bottom),
              right: Math.round(bRect.right),
              width: Math.round(bRect.width),
              height: Math.round(bRect.height),
            },
          });
        });
      })(item.id);
      pinLayer.appendChild(badge);
    }
  }
  function buildSelector(el){
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return '#' + el.id;
    var parts = [];
    var cur = el;
    for (var depth = 0; cur && cur.nodeType === 1 && depth < 4; depth++) {
      var tag = cur.tagName.toLowerCase();
      if (tag === 'html' || tag === 'body') { parts.unshift(tag); break; }
      var cls = (typeof cur.className === 'string' ? cur.className : '')
        .split(/\\s+/).filter(function(c){ return c && c.indexOf('__ma_pick_') !== 0; }).slice(0, 2);
      var seg = tag + (cls.length ? '.' + cls.join('.') : '');
      if (cur.parentElement) {
        var siblings = Array.prototype.filter.call(cur.parentElement.children, function(s){ return s.tagName === cur.tagName; });
        if (siblings.length > 1) {
          seg += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
        }
      }
      parts.unshift(seg);
      if (cur.id) { parts[0] = '#' + cur.id; break; }
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }
  function clearHover(){ if (hovered) { hovered.classList.remove('__ma_pick_hover'); hovered = null; } tip.style.display = 'none'; }
  function handleHostMessage(d){
    if (!d || d.token !== TOKEN) return;
    if (d.type === TOGGLE_TYPE) {
      isActive = Boolean(d.active);
      if (!isActive) {
        clearHover();
        if (selected) { selected.classList.remove('__ma_pick_selected'); selected = null; }
      }
      return;
    }
    if (d.type === PINS_TYPE) {
      pinItems = Array.isArray(d.pins) ? d.pins : [];
      pinsVisible = d.visible !== false;
      renderPins();
      return;
    }
    if (d.type === STYLE_APPLY_TYPE && d.selector && d.styles && typeof d.styles === 'object') {
      var applyEl = null;
      try { applyEl = document.querySelector(d.selector); } catch (err) { applyEl = null; }
      if (!applyEl) return;
      if (!savedOriginals[d.selector]) {
        savedOriginals[d.selector] = {
          text: applyEl.childElementCount === 0 ? (applyEl.textContent || '') : null,
          color: applyEl.style.color || '',
          backgroundColor: applyEl.style.backgroundColor || '',
          opacity: applyEl.style.opacity || '',
          fontFamily: applyEl.style.fontFamily || '',
        };
      }
      if (typeof d.styles.color === 'string') applyEl.style.color = d.styles.color;
      if (typeof d.styles.backgroundColor === 'string') applyEl.style.backgroundColor = d.styles.backgroundColor;
      if (typeof d.styles.opacity === 'string') applyEl.style.opacity = d.styles.opacity;
      if (typeof d.styles.fontFamily === 'string') applyEl.style.fontFamily = d.styles.fontFamily;
      if (typeof d.styles.text === 'string' && applyEl.childElementCount === 0) applyEl.textContent = d.styles.text;
      renderPins();
      return;
    }
    if (d.type === STYLE_RESET_TYPE && d.selector && savedOriginals[d.selector]) {
      var resetEl = null;
      try { resetEl = document.querySelector(d.selector); } catch (err) { resetEl = null; }
      if (!resetEl) return;
      var orig = savedOriginals[d.selector];
      resetEl.style.color = orig.color;
      resetEl.style.backgroundColor = orig.backgroundColor;
      resetEl.style.opacity = orig.opacity;
      resetEl.style.fontFamily = orig.fontFamily;
      if (orig.text !== null && resetEl.childElementCount === 0) resetEl.textContent = orig.text;
      delete savedOriginals[d.selector];
      renderPins();
    }
  }
  window.addEventListener('scroll', renderPins, true);
  window.addEventListener('resize', renderPins);
  ${hostSubscribeFn}
  document.addEventListener('mousemove', function(e){
    if (!isActive) return;
    var target = e.target;
    if (!target || target === tip || target === pinLayer || (target.classList && target.classList.contains('__ma_pick_pin')) || target === document.documentElement || target === document.body) { clearHover(); return; }
    if (hovered !== target) {
      if (hovered) hovered.classList.remove('__ma_pick_hover');
      hovered = target;
      hovered.classList.add('__ma_pick_hover');
    }
    ensureTip();
    tip.textContent = buildSelector(target);
    tip.style.display = 'block';
    tip.style.left = Math.min(window.innerWidth - 160, Math.max(6, e.clientX + 10)) + 'px';
    tip.style.top = Math.min(window.innerHeight - 28, Math.max(6, e.clientY + 12)) + 'px';
  }, true);
  document.addEventListener('mouseleave', clearHover, true);
  document.addEventListener('click', function(e){
    if (!isActive) return;
    var target = e.target;
    if (!target || target === tip || target === pinLayer || (target.classList && target.classList.contains('__ma_pick_pin')) || target === document.documentElement || target === document.body) return;
    e.preventDefault();
    e.stopPropagation();
    if (selected) selected.classList.remove('__ma_pick_selected');
    selected = target;
    target.classList.remove('__ma_pick_hover');
    target.classList.add('__ma_pick_selected');
    var rect = target.getBoundingClientRect();
    var clone = target.cloneNode(true);
    if (clone && clone.classList) { clone.classList.remove('__ma_pick_hover', '__ma_pick_selected'); }
    var text = (target.innerText || target.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 160);
    var html = (clone && clone.outerHTML ? clone.outerHTML : '').replace(/\\s+/g, ' ').trim().slice(0, 400);
    var computed = window.getComputedStyle ? window.getComputedStyle(target) : null;
    emitHost({
      type: TYPE,
      token: TOKEN,
      payload: {
        tagName: target.tagName.toLowerCase(),
        selector: buildSelector(target),
        textSnippet: text,
        htmlSnippet: html,
        rect: {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          bottom: Math.round(rect.bottom),
          right: Math.round(rect.right)
        },
        styles: computed ? {
          text: target.childElementCount === 0 ? (target.textContent || '').trim().slice(0, 160) : text,
          color: computed.color || '',
          backgroundColor: computed.backgroundColor || '',
          opacity: computed.opacity || '1',
          fontFamily: computed.fontFamily || ''
        } : undefined
      }
    });
  }, true);
})();`
}

/** 为 Electron `<webview>` 注入与 HTML 沙箱预览同源的拾取、编号图钉与实时样式试调运行时。 */
export function buildWebviewHtmlPickerBootstrapScript(channelToken: string, initialActive: boolean): string {
  return buildHtmlPickerRuntimeScript({ channelToken, initialActive, transport: 'webview' })
}

/** 向已注入 `<webview>` 的 HTML 拾取运行时派发状态/图钉/试调消息。 */
export function buildWebviewHtmlPickerDispatchScript(message: Record<string, unknown>): string {
  return `window.__maHtmlPickerDispatch && window.__maHtmlPickerDispatch(${JSON.stringify(message)});`
}

/** 从 Electron `<webview>` 的 `console-message` 中提取 HTML 拾取与图钉事件原始对象。 */
export function parseWebviewHtmlPickerConsoleMessage(raw: string): Record<string, unknown> | null {
  if (!raw || !raw.startsWith(WEBVIEW_HTML_PICKER_CONSOLE_PREFIX)) return null
  try {
    const parsed = JSON.parse(raw.slice(WEBVIEW_HTML_PICKER_CONSOLE_PREFIX.length)) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * 为沙箱 iframe 注入轻量元素拾取脚本。
 * 保持 sandbox="allow-scripts" 且不放开 allow-same-origin。
 * 当 options.standby 为 true 时，脚本默认以休眠态常驻，后续通过 postMessage(PICKER_TOGGLE_MESSAGE_TYPE)
 * 实时切换开关，避免每次点「选元素批注」重载整页 iframe 导致闪烁与滚动条丢失。
 */
export function buildHtmlPickerSrcDoc(
  sourceHtml: string,
  pickerActive: boolean,
  channelToken: string,
  options?: { standby?: boolean },
): string {
  if (!pickerActive && !options?.standby) return sourceHtml
  const runtimeScript = buildHtmlPickerRuntimeScript({
    channelToken,
    initialActive: pickerActive,
    transport: 'iframe',
  })
  const script = `<style id="__ma_pick_style">\n${HTML_PICKER_CSS}\n</style>\n<script>${runtimeScript}</script>`

  if (/<\/body>/i.test(sourceHtml)) {
    return sourceHtml.replace(/<\/body>/i, `${script}</body>`)
  }
  if (/<\/html>/i.test(sourceHtml)) {
    return sourceHtml.replace(/<\/html>/i, `${script}</html>`)
  }
  return `${sourceHtml}\n${script}`
}

/** 白名单解析来自 HTML 沙箱 iframe 的元素拾取消息，防伪造和超长字段注入。 */
export function parseHtmlPickerMessage(
  data: unknown,
  expectedToken: string,
): HtmlPickedElement | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  if (record.type !== PICKER_MESSAGE_TYPE || record.token !== expectedToken) return null
  const payload = record.payload as Record<string, unknown> | undefined
  if (!payload || typeof payload !== 'object') return null
  const tagName = typeof payload.tagName === 'string' ? payload.tagName.trim().slice(0, 32) : ''
  const selector = typeof payload.selector === 'string' ? payload.selector.trim().slice(0, 240) : ''
  if (!tagName || !selector) return null
  const textSnippet = typeof payload.textSnippet === 'string' ? payload.textSnippet.trim().slice(0, 200) : ''
  const htmlSnippet = typeof payload.htmlSnippet === 'string' ? payload.htmlSnippet.trim().slice(0, 500) : ''
  const rawRect = payload.rect as Record<string, unknown> | undefined
  const rect = rawRect && typeof rawRect.width === 'number' && typeof rawRect.height === 'number'
    ? {
        width: Math.max(0, Math.round(rawRect.width)),
        height: Math.max(0, Math.round(rawRect.height)),
        top: typeof rawRect.top === 'number' ? Math.round(rawRect.top) : undefined,
        left: typeof rawRect.left === 'number' ? Math.round(rawRect.left) : undefined,
        bottom: typeof rawRect.bottom === 'number' ? Math.round(rawRect.bottom) : undefined,
        right: typeof rawRect.right === 'number' ? Math.round(rawRect.right) : undefined,
      }
    : undefined
  const rawStyles = payload.styles as Record<string, unknown> | undefined
  const styles: HtmlInlineStyleSnapshot | undefined = rawStyles && typeof rawStyles === 'object'
    ? {
        text: typeof rawStyles.text === 'string' ? rawStyles.text.slice(0, 200) : '',
        color: typeof rawStyles.color === 'string' ? rawStyles.color.trim().slice(0, 80) : '',
        backgroundColor: typeof rawStyles.backgroundColor === 'string' ? rawStyles.backgroundColor.trim().slice(0, 80) : '',
        opacity: typeof rawStyles.opacity === 'string' ? rawStyles.opacity.trim().slice(0, 16) : '1',
        fontFamily: typeof rawStyles.fontFamily === 'string' ? rawStyles.fontFamily.trim().slice(0, 160) : '',
      }
    : undefined
  return { tagName, selector, textSnippet, htmlSnippet, rect, styles }
}

/**
 * 清洗 Word 转换产出的 HTML，剥离危险标签、内联事件和 javascript: 协议，
 * 防止恶意文档在预览渲染层执行脚本。
 */
export function sanitizeDocxHtml(rawHtml: string): string {
  if (!rawHtml) return ''
  let clean = rawHtml
    .replace(/<(script|iframe|object|embed|style|link|meta|base|form)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|style|link|meta|base|input|button)\b[^>]*\/?>/gi, '')
    // 移除所有 on* 事件属性（含双引号、单引号与无引号）
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // 阻断 href/src 中的 javascript: 或 vbscript: 或非安全 data:
    .replace(
      /\b(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript):[^"]*"|'\s*(?:javascript|vbscript):[^']*')/gi,
      '$1="#"',
    )
  // 禁止 data:text/html 等非图片 data URI
  clean = clean.replace(
    /\bsrc\s*=\s*(?:"\s*data:(?!image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,)[^"]*"|'\s*data:(?!image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,)[^']*')/gi,
    'src=""',
  )
  return clean
}
