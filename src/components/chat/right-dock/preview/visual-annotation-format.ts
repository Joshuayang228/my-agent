/**
 * 工作区网页可视化批注与本地/浏览器地址校验纯函数（对齐 Codex 侧边浏览器：选元素 / 框选区域 / Adjust 试调）。
 *
 * 背景：最初作为 Batch B P0（Playground 隔离候选）孵化，现正式回流到生产 BrowserPanel 与 Playground 共用。
 * 设计意图：将协议脚本构建（iframe postMessage 与 webview 零 preload 注入）、白名单消息解析、
 * 样式差异比对与 Markdown 批注格式化收敛为无副作用纯函数；试调只修改实时预览 DOM，绝不改写源文件。
 * 关键约束：iframe 保持 sandbox="allow-scripts"（无 allow-same-origin），webview 保持零 preload，只通过随机 token 认证回传数据。
 */

export type VisualAnnotateMode = 'browse' | 'element' | 'region'

export interface HtmlElementStyleSnapshot {
  text: string
  fontSize: string
  padding: string
  color: string
  backgroundColor: string
  borderRadius: string
}

export interface HtmlVisualPickedElement {
  tagName: string
  selector: string
  textSnippet: string
  htmlSnippet: string
  rect?: { width: number; height: number }
  styles: HtmlElementStyleSnapshot
}

export interface HtmlRegionCoveredItem {
  selector: string
  tagName: string
  text: string
}

export interface HtmlRegionSelection {
  x: number
  y: number
  width: number
  height: number
  viewportWidth: number
  viewportHeight: number
  coveredElements: HtmlRegionCoveredItem[]
}

export interface StyleDiffEntry {
  field: keyof HtmlElementStyleSnapshot
  label: string
  before: string
  after: string
}

export const MSG_PICK_ELEMENT = 'my-agent:visual-pick-element'
export const MSG_PICK_REGION = 'my-agent:visual-pick-region'
export const MSG_APPLY_ADJUST = 'my-agent:visual-apply-adjust'
export const MSG_RESET_ADJUST = 'my-agent:visual-reset-adjust'
export const WEBVIEW_PICK_CONSOLE_PREFIX = '__MY_AGENT_VA__:'

const STYLE_LABELS: Record<keyof HtmlElementStyleSnapshot, string> = {
  text: '文案内容',
  fontSize: '字号',
  padding: '内边距',
  color: '文字颜色',
  backgroundColor: '背景颜色',
  borderRadius: '圆角',
}

/** 计算用户通过 Adjust 面板真正修改过的字段列表，未改项不产生噪音。 */
export function diffElementAdjustments(
  original: HtmlElementStyleSnapshot,
  draft: HtmlElementStyleSnapshot,
): StyleDiffEntry[] {
  const fields: Array<keyof HtmlElementStyleSnapshot> = [
    'text',
    'fontSize',
    'padding',
    'color',
    'backgroundColor',
    'borderRadius',
  ]
  const diffs: StyleDiffEntry[] = []
  for (const field of fields) {
    const before = (original[field] ?? '').trim()
    const after = (draft[field] ?? '').trim()
    if (before !== after) {
      diffs.push({ field, label: STYLE_LABELS[field], before: before || '（空）', after: after || '（空）' })
    }
  }
  return diffs
}

export function formatAdjustedElementAnnotation(opts: {
  sourceLabel: string
  element: HtmlVisualPickedElement
  adjustments: StyleDiffEntry[]
  comment: string
}): string {
  const lines = [
    `[HTML 元素批注] 来源：\`${opts.sourceLabel}\` · 元素：\`${opts.element.selector}\`（\`<${opts.element.tagName}>\`）`,
  ]
  if (opts.element.textSnippet) {
    lines.push(`元素文本：${opts.element.textSnippet}`)
  }
  if (opts.adjustments.length > 0) {
    lines.push('', '参考样式试调（Adjust 预览对比，未写入源码）：')
    for (const d of opts.adjustments) {
      lines.push(`- ${d.label}：\`${d.before}\` → \`${d.after}\``)
    }
  }
  if (opts.element.htmlSnippet) {
    lines.push('', '```html', opts.element.htmlSnippet, '```')
  }
  lines.push('', `修改/批注说明：${opts.comment.trim()}`)
  return lines.join('\n')
}

export function formatRegionAnnotation(opts: {
  sourceLabel: string
  region: HtmlRegionSelection
  comment: string
}): string {
  const r = opts.region
  const lines = [
    `[页面区域批注] 来源：\`${opts.sourceLabel}\` · 选区：\`(${r.x}, ${r.y}) ${r.width}×${r.height}px\`（视口 ${r.viewportWidth}×${r.viewportHeight}）`,
  ]
  if (r.coveredElements.length > 0) {
    lines.push('', '框选范围内主要元素：')
    for (const item of r.coveredElements.slice(0, 8)) {
      const label = item.text ? `「${item.text}」` : ''
      lines.push(`- \`${item.selector}\`（\`<${item.tagName}>\`）${label}`)
    }
  }
  lines.push('', `修改/批注说明：${opts.comment.trim()}`)
  return lines.join('\n')
}

export function formatBrowserConsoleErrorsAnnotation(opts: {
  url: string
  errors: Array<{ message: string; sourceId?: string; line?: number }>
}): string {
  const lines = [`[浏览器控制台报错] 页面：\`${opts.url}\``]
  const recent = opts.errors.slice(-10)
  for (const err of recent) {
    const loc = err.sourceId
      ? `（${err.sourceId}${typeof err.line === 'number' && err.line > 0 ? `:${err.line}` : ''}）`
      : ''
    lines.push(`- ${err.message}${loc}`)
  }
  lines.push('', '请帮我排查并修复上述页面报错。')
  return lines.join('\n')
}

/** 校验并规范化受控本地开发预览地址（Playground 样张使用）。 */
export function validateLocalPreviewUrl(raw: string): { ok: true; url: string; isLocalhost: boolean } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: false, error: '请输入预览地址' }
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: '仅支持 HTTP 或 HTTPS 地址' }
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: '地址不能包含账号凭据' }
    }
    const host = parsed.hostname.toLowerCase()
    const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
    return { ok: true, url: parsed.href, isLocalhost }
  } catch {
    return { ok: false, error: '请输入有效的本地或网页地址（例如 http://localhost:5173/）' }
  }
}

/**
 * 规范化正式侧边浏览器输入的网址：
 * - `localhost` / `127.0.0.1` / `[::1]` 裸地址默认补 `http://`
 * - 其他无协议裸域名默认补 `https://`
 * - 拒绝 `file:`、`javascript:`、`data:`、空白及带账号凭据的地址
 */
export function normalizeWebviewAddress(
  raw: string,
): { ok: true; url: string; isLocalhost: boolean } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed) || trimmed.length > 4096) {
    return { ok: false, error: '请输入有效的 HTTP 或 HTTPS 网址' }
  }
  const hasScheme = trimmed.includes('://')
  const isLocalBare = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(trimmed)
  if (!hasScheme && !isLocalBare && /^(?:javascript|file|data|vbscript|about|chrome|devtools):/i.test(trimmed)) {
    return { ok: false, error: '仅支持 HTTP 或 HTTPS 网页地址' }
  }
  const candidate = hasScheme ? trimmed : (isLocalBare ? `http://${trimmed}` : `https://${trimmed}`)
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: '仅支持 HTTP 或 HTTPS 网页地址' }
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: '网页地址不能包含账号凭据' }
    }
    if (!parsed.hostname) {
      return { ok: false, error: '请输入有效的网页地址' }
    }
    const host = parsed.hostname.toLowerCase()
    const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
    return { ok: true, url: parsed.href, isLocalhost }
  } catch {
    return { ok: false, error: '请输入有效的网页或本地服务地址（例如 localhost:5173 或 baidu.com）' }
  }
}

/** 生成共享的 guest 端元素选择器、颜色转换与三态批注核心脚本主体。 */
function buildSharedAnnotateCoreScript(opts: {
  channelToken: string
  mode: VisualAnnotateMode
  transport: 'postMessage' | 'webviewConsole'
}): string {
  const cfg = JSON.stringify({
    token: opts.channelToken,
    mode: opts.mode,
    transport: opts.transport,
    consolePrefix: WEBVIEW_PICK_CONSOLE_PREFIX,
    pickElementType: MSG_PICK_ELEMENT,
    pickRegionType: MSG_PICK_REGION,
    applyAdjustType: MSG_APPLY_ADJUST,
    resetAdjustType: MSG_RESET_ADJUST,
  })
  return `(function(){
  if (typeof window.__maVaCleanup === 'function') {
    try { window.__maVaCleanup(); } catch (e) {}
  }
  var CFG = ${cfg};
  if (CFG.transport === 'webviewConsole' && CFG.mode === 'browse') {
    window.__maVaCleanup = null;
    try { delete window.__maVaApplyAdjust; delete window.__maVaResetAdjust; } catch (e) {}
    return;
  }
  var cleanups = [];
  var hovered = null;
  var hoveredSavedOutline = null;
  var selected = null;
  var selectedSavedOutline = null;
  var originalInline = null;

  var styleEl = document.createElement('style');
  styleEl.id = '__ma_va_style';
  styleEl.textContent =
    '.__ma_va_hover { outline: 2px solid #2563eb !important; outline-offset: 1px !important; cursor: crosshair !important; }\\n' +
    '.__ma_va_selected { outline: 2px solid #d97706 !important; outline-offset: 2px !important; }\\n' +
    '#__ma_va_tip { position: fixed; z-index: 2147483647; pointer-events: none; padding: 2px 6px; border-radius: 4px; font: 11px/1.4 ui-monospace, monospace; background: rgba(15,23,42,0.92); color: #f8fafc; white-space: nowrap; display: none; }\\n' +
    '#__ma_va_overlay { position: fixed; inset: 0; z-index: 2147483645; cursor: crosshair; background: rgba(37,99,235,0.03); }\\n' +
    '#__ma_va_box { position: fixed; z-index: 2147483646; pointer-events: none; border: 2px dashed #2563eb; background: rgba(37,99,235,0.14); border-radius: 4px; display: none; }';

  var tip = document.createElement('div');
  tip.id = '__ma_va_tip';
  tip.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;padding:2px 6px;border-radius:4px;font:11px/1.4 ui-monospace,monospace;background:rgba(15,23,42,0.92);color:#f8fafc;white-space:nowrap;display:none;';

  function mountStyle(){
    try {
      var target = document.head || document.documentElement;
      if (target && !document.getElementById('__ma_va_style')) target.appendChild(styleEl);
    } catch (e) {}
  }
  mountStyle();

  function ensureTip(){ if (!tip.parentNode && document.body) document.body.appendChild(tip); }
  function emit(msg){
    if (CFG.transport === 'webviewConsole') {
      console.info(CFG.consolePrefix + JSON.stringify(msg));
    } else {
      window.parent.postMessage(msg, '*');
    }
  }
  function rgbToHex(rgb){
    if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return '';
    var m = /^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/i.exec(rgb);
    if (!m) return rgb;
    return '#' + [m[1], m[2], m[3]].map(function(v){ return Number(v).toString(16).padStart(2, '0'); }).join('');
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
        .split(/\\s+/).filter(function(c){ return c && c.indexOf('__ma_va_') !== 0; }).slice(0, 2);
      var seg = tag + (cls.length ? '.' + cls.join('.') : '');
      if (cur.parentElement) {
        var siblings = Array.prototype.filter.call(cur.parentElement.children, function(s){ return s.tagName === cur.tagName; });
        if (siblings.length > 1) seg += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
      }
      parts.unshift(seg);
      if (cur.id) { parts[0] = '#' + cur.id; break; }
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }
  function clearHoverVisual(){
    if (hovered) {
      hovered.classList.remove('__ma_va_hover');
      if (hovered !== selected && hoveredSavedOutline) {
        hovered.style.outline = hoveredSavedOutline.outline;
        hovered.style.outlineOffset = hoveredSavedOutline.outlineOffset;
        hovered.style.cursor = hoveredSavedOutline.cursor;
      }
      hovered = null;
      hoveredSavedOutline = null;
    }
    tip.style.display = 'none';
  }
  function clearSelectedVisual(){
    if (selected) {
      selected.classList.remove('__ma_va_selected');
      if (selectedSavedOutline) {
        selected.style.outline = selectedSavedOutline.outline;
        selected.style.outlineOffset = selectedSavedOutline.outlineOffset;
      }
      selected = null;
      selectedSavedOutline = null;
    }
  }
  function applyAdjustPayload(p){
    if (!selected || !p) return;
    if (typeof p.text === 'string' && selected.childElementCount === 0) selected.textContent = p.text;
    if (typeof p.fontSize === 'string') selected.style.fontSize = p.fontSize;
    if (typeof p.padding === 'string') selected.style.padding = p.padding;
    if (typeof p.color === 'string') selected.style.color = p.color;
    if (typeof p.backgroundColor === 'string') selected.style.backgroundColor = p.backgroundColor;
    if (typeof p.borderRadius === 'string') selected.style.borderRadius = p.borderRadius;
  }
  function resetAdjustPayload(){
    if (!selected || !originalInline) return;
    if (originalInline.text !== null && selected.childElementCount === 0) selected.textContent = originalInline.text;
    selected.style.fontSize = originalInline.fontSize;
    selected.style.padding = originalInline.padding;
    selected.style.color = originalInline.color;
    selected.style.backgroundColor = originalInline.backgroundColor;
    selected.style.borderRadius = originalInline.borderRadius;
  }

  if (CFG.mode === 'element') {
    var onMouseMove = function(e){
      var target = e.target;
      if (!target || target === tip || target === document.documentElement || target === document.body) { clearHoverVisual(); return; }
      if (hovered !== target) {
        clearHoverVisual();
        hovered = target;
        if (target !== selected) {
          hoveredSavedOutline = {
            outline: target.style.outline,
            outlineOffset: target.style.outlineOffset,
            cursor: target.style.cursor
          };
          target.style.outline = '2px solid #2563eb';
          target.style.outlineOffset = '1px';
          target.style.cursor = 'crosshair';
        }
        target.classList.add('__ma_va_hover');
      }
      ensureTip();
      tip.textContent = buildSelector(target);
      tip.style.display = 'block';
      tip.style.left = Math.min(window.innerWidth - 160, Math.max(6, e.clientX + 10)) + 'px';
      tip.style.top = Math.min(window.innerHeight - 28, Math.max(6, e.clientY + 12)) + 'px';
    };
    var onClick = function(e){
      var target = e.target;
      if (!target || target === tip || target === document.documentElement || target === document.body) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      var prevSavedForHovered = target === hovered ? hoveredSavedOutline : null;
      clearHoverVisual();
      clearSelectedVisual();
      selected = target;
      selectedSavedOutline = prevSavedForHovered || {
        outline: target.style.outline,
        outlineOffset: target.style.outlineOffset
      };
      target.classList.add('__ma_va_selected');
      target.style.outline = '2px solid #d97706';
      target.style.outlineOffset = '2px';
      var cs = window.getComputedStyle(target);
      originalInline = {
        text: target.childElementCount === 0 ? (target.textContent || '') : null,
        fontSize: target.style.fontSize,
        padding: target.style.padding,
        color: target.style.color,
        backgroundColor: target.style.backgroundColor,
        borderRadius: target.style.borderRadius
      };
      var rect = target.getBoundingClientRect();
      var clone = target.cloneNode(true);
      if (clone && clone.classList) clone.classList.remove('__ma_va_hover', '__ma_va_selected');
      emit({
        type: CFG.pickElementType,
        token: CFG.token,
        payload: {
          tagName: target.tagName.toLowerCase(),
          selector: buildSelector(target),
          textSnippet: (target.innerText || target.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 160),
          htmlSnippet: (clone && clone.outerHTML ? clone.outerHTML : '').replace(/\\s+/g, ' ').trim().slice(0, 400),
          rect: { width: Math.round(rect.width), height: Math.round(rect.height) },
          styles: {
            text: (target.innerText || target.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
            fontSize: cs.fontSize || '',
            padding: cs.padding || '',
            color: rgbToHex(cs.color),
            backgroundColor: rgbToHex(cs.backgroundColor),
            borderRadius: cs.borderRadius || ''
          }
        }
      });
    };
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseleave', clearHoverVisual, true);
    document.addEventListener('click', onClick, true);
    cleanups.push(function(){
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('mouseleave', clearHoverVisual, true);
      document.removeEventListener('click', onClick, true);
    });

    if (CFG.transport === 'postMessage') {
      var onMsg = function(e){
        if (!selected || !e.data || e.data.token !== CFG.token) return;
        if (e.data.type === CFG.applyAdjustType) applyAdjustPayload(e.data.payload);
        else if (e.data.type === CFG.resetAdjustType) resetAdjustPayload();
      };
      window.addEventListener('message', onMsg);
      cleanups.push(function(){ window.removeEventListener('message', onMsg); });
    } else {
      window.__maVaApplyAdjust = function(token, p){
        if (token === CFG.token) applyAdjustPayload(p);
      };
      window.__maVaResetAdjust = function(token){
        if (token === CFG.token) resetAdjustPayload();
      };
    }
  } else if (CFG.mode === 'region') {
    var overlay = document.createElement('div');
    overlay.id = '__ma_va_overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483645;cursor:crosshair;background:rgba(37,99,235,0.03);';
    var box = document.createElement('div');
    box.id = '__ma_va_box';
    box.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:2px dashed #2563eb;background:rgba(37,99,235,0.14);border-radius:4px;display:none;';
    var startX = 0, startY = 0, dragging = false;
    function mountRegionUi(){
      if (!document.body) return;
      if (!overlay.parentNode) document.body.appendChild(overlay);
      if (!box.parentNode) document.body.appendChild(box);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountRegionUi);
    else mountRegionUi();

    var onMouseDown = function(e){
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.display = 'block';
      box.style.left = startX + 'px';
      box.style.top = startY + 'px';
      box.style.width = '0px';
      box.style.height = '0px';
    };
    var onRegionMove = function(e){
      if (!dragging) return;
      var x = Math.min(startX, e.clientX);
      var y = Math.min(startY, e.clientY);
      var w = Math.abs(e.clientX - startX);
      var h = Math.abs(e.clientY - startY);
      box.style.left = x + 'px';
      box.style.top = y + 'px';
      box.style.width = w + 'px';
      box.style.height = h + 'px';
    };
    var onMouseUp = function(e){
      if (!dragging) return;
      dragging = false;
      var x = Math.round(Math.min(startX, e.clientX));
      var y = Math.round(Math.min(startY, e.clientY));
      var w = Math.round(Math.abs(e.clientX - startX));
      var h = Math.round(Math.abs(e.clientY - startY));
      if (w < 8 || h < 8) { box.style.display = 'none'; return; }
      var covered = [];
      var all = document.body ? document.body.querySelectorAll('h1,h2,h3,h4,p,a,button,input,img,section,article,li,span') : [];
      for (var i = 0; i < all.length && covered.length < 10; i++) {
        var el = all[i];
        if (el.id && el.id.indexOf('__ma_va_') === 0) continue;
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        var intersects = !(r.right < x || r.left > x + w || r.bottom < y || r.top > y + h);
        if (intersects) {
          covered.push({
            selector: buildSelector(el),
            tagName: el.tagName.toLowerCase(),
            text: (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60)
          });
        }
      }
      emit({
        type: CFG.pickRegionType,
        token: CFG.token,
        payload: {
          x: x, y: y, width: w, height: h,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          coveredElements: covered
        }
      });
    };
    overlay.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onRegionMove);
    window.addEventListener('mouseup', onMouseUp);
    cleanups.push(function(){
      overlay.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onRegionMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (box.parentNode) box.parentNode.removeChild(box);
    });
  }

  window.__maVaCleanup = function(){
    clearHoverVisual();
    clearSelectedVisual();
    if (tip.parentNode) tip.parentNode.removeChild(tip);
    if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    for (var i = 0; i < cleanups.length; i++) {
      try { cleanups[i](); } catch (e) {}
    }
    try { delete window.__maVaApplyAdjust; delete window.__maVaResetAdjust; } catch (e) {}
  };
})();`
}

/**
 * 向沙箱 HTML 注入三态可视化批注脚本（browse 不注入；element 拾取+Adjust；region 拖拽画框）。
 */
export function buildVisualAnnotateSrcDoc(
  sourceHtml: string,
  mode: VisualAnnotateMode,
  channelToken: string,
): string {
  if (mode === 'browse') return sourceHtml
  const injected = `<style id="__ma_va_style">
.__ma_va_hover { outline: 2px solid #2563eb !important; outline-offset: 1px !important; cursor: crosshair !important; }
.__ma_va_selected { outline: 2px solid #d97706 !important; outline-offset: 2px !important; }
</style>
<script>${buildSharedAnnotateCoreScript({ channelToken, mode, transport: 'postMessage' })}</script>`
  if (/<\/body>/i.test(sourceHtml)) return sourceHtml.replace(/<\/body>/i, `${injected}</body>`)
  if (/<\/html>/i.test(sourceHtml)) return sourceHtml.replace(/<\/html>/i, `${injected}</html>`)
  return `${sourceHtml}\n${injected}`
}

/** 生成用于 Electron `<webview>.executeJavaScript` 的幂等可视化批注脚本（支持切回 browse 无刷新卸载）。 */
export function buildWebviewVisualAnnotateScript(
  mode: VisualAnnotateMode,
  channelToken: string,
): string {
  return buildSharedAnnotateCoreScript({ channelToken, mode, transport: 'webviewConsole' })
}

export type ParsedVisualAnnotateEvent =
  | { kind: 'element'; element: HtmlVisualPickedElement }
  | { kind: 'region'; region: HtmlRegionSelection }

/** 白名单校验沙箱发回的元素拾取或区域框选消息。 */
export function parseVisualAnnotateMessage(
  data: unknown,
  expectedToken: string,
): ParsedVisualAnnotateEvent | null {
  if (!data || typeof data !== 'object') return null
  const rec = data as Record<string, unknown>
  if (rec.token !== expectedToken) return null
  const payload = rec.payload as Record<string, unknown> | undefined
  if (!payload || typeof payload !== 'object') return null

  if (rec.type === MSG_PICK_ELEMENT) {
    const tagName = typeof payload.tagName === 'string' ? payload.tagName.trim().slice(0, 32) : ''
    const selector = typeof payload.selector === 'string' ? payload.selector.trim().slice(0, 240) : ''
    if (!tagName || !selector) return null
    const rawStyles = (payload.styles ?? {}) as Record<string, unknown>
    const styles: HtmlElementStyleSnapshot = {
      text: typeof rawStyles.text === 'string' ? rawStyles.text.slice(0, 160) : '',
      fontSize: typeof rawStyles.fontSize === 'string' ? rawStyles.fontSize.slice(0, 32) : '',
      padding: typeof rawStyles.padding === 'string' ? rawStyles.padding.slice(0, 48) : '',
      color: typeof rawStyles.color === 'string' ? rawStyles.color.slice(0, 32) : '',
      backgroundColor: typeof rawStyles.backgroundColor === 'string' ? rawStyles.backgroundColor.slice(0, 32) : '',
      borderRadius: typeof rawStyles.borderRadius === 'string' ? rawStyles.borderRadius.slice(0, 32) : '',
    }
    const rawRect = payload.rect as Record<string, unknown> | undefined
    const rect = rawRect && typeof rawRect.width === 'number' && typeof rawRect.height === 'number'
      ? { width: Math.max(0, Math.round(rawRect.width)), height: Math.max(0, Math.round(rawRect.height)) }
      : undefined
    return {
      kind: 'element',
      element: {
        tagName,
        selector,
        textSnippet: typeof payload.textSnippet === 'string' ? payload.textSnippet.trim().slice(0, 200) : '',
        htmlSnippet: typeof payload.htmlSnippet === 'string' ? payload.htmlSnippet.trim().slice(0, 500) : '',
        rect,
        styles,
      },
    }
  }

  if (rec.type === MSG_PICK_REGION) {
    const x = typeof payload.x === 'number' ? Math.max(0, Math.round(payload.x)) : -1
    const y = typeof payload.y === 'number' ? Math.max(0, Math.round(payload.y)) : -1
    const width = typeof payload.width === 'number' ? Math.max(0, Math.round(payload.width)) : 0
    const height = typeof payload.height === 'number' ? Math.max(0, Math.round(payload.height)) : 0
    if (x < 0 || y < 0 || width < 4 || height < 4) return null
    const viewportWidth = typeof payload.viewportWidth === 'number' ? Math.max(1, Math.round(payload.viewportWidth)) : 1
    const viewportHeight = typeof payload.viewportHeight === 'number' ? Math.max(1, Math.round(payload.viewportHeight)) : 1
    const rawCovered = Array.isArray(payload.coveredElements) ? payload.coveredElements : []
    const coveredElements: HtmlRegionCoveredItem[] = rawCovered
      .slice(0, 12)
      .map((item) => {
        const obj = (item ?? {}) as Record<string, unknown>
        return {
          selector: typeof obj.selector === 'string' ? obj.selector.slice(0, 200) : '',
          tagName: typeof obj.tagName === 'string' ? obj.tagName.slice(0, 32) : '',
          text: typeof obj.text === 'string' ? obj.text.slice(0, 80) : '',
        }
      })
      .filter((item) => item.selector && item.tagName)
    return {
      kind: 'region',
      region: { x, y, width, height, viewportWidth, viewportHeight, coveredElements },
    }
  }

  return null
}

/** 解析来自 webview console-message 通道的可视化批注消息并校验 token。 */
export function parseWebviewConsoleAnnotateMessage(
  message: string,
  expectedToken: string,
): ParsedVisualAnnotateEvent | null {
  if (typeof message !== 'string' || !message.startsWith(WEBVIEW_PICK_CONSOLE_PREFIX)) return null
  const jsonText = message.slice(WEBVIEW_PICK_CONSOLE_PREFIX.length)
  if (!jsonText || jsonText.length > 32_768) return null
  try {
    const parsed: unknown = JSON.parse(jsonText)
    return parseVisualAnnotateMessage(parsed, expectedToken)
  } catch {
    return null
  }
}
