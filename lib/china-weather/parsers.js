/**
 * 中国天气网（weather.com.cn）页面与数据脚本的解析器。
 * 全部是纯函数，不发起网络请求，方便测试与替换。
 */
import { firstNumber } from '../util.js'

/** 解码常见 HTML 实体。 */
export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&#x0*27;/gi, "'")
}

/** 去掉标签、压缩空白。 */
export function textOf(html) {
  return decodeEntities(String(html ?? '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()
}

/** 取出页面中的 7 天 / 15 天预报列表 `<ul class="t clearfix">…</ul>`。 */
function getListBlock(html) {
  const open = /<ul[^>]*class="[^"]*\bt\b[^"]*clearfix[^"]*"[^>]*>/i.exec(html)
  if (!open) throw new Error('页面中找不到天气预报列表')
  const start = open.index + open[0].length
  const end = html.indexOf('</ul>', start)
  if (end < 0) throw new Error('天气预报列表不完整')
  return html.slice(start, end)
}

function splitItems(block) {
  return block.split(/<li\b[^>]*>/i).slice(1)
}

function byClass(html, tag, className) {
  const re = new RegExp(`<${tag}[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i')
  const match = re.exec(html)
  return match ? match[1] : ''
}

/**
 * 解析 7 天预报页（`/weather/{code}.shtml`）。
 * 每个条目包含：dayNumber（几号）、label、weatherText、tempMax、tempMin、windDirection、windLevel。
 */
export function parseSevenDayHtml(html) {
  const block = getListBlock(html)
  return splitItems(block)
    .map((li) => {
      const h1 = textOf((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(li) || [])[1] ?? '')
      const dayMatch = /(\d{1,2})\s*日/.exec(h1)
      const weatherText = textOf(byClass(li, 'p', 'wea'))
      const temHtml = byClass(li, 'p', 'tem')
      const high = /<span[^>]*>([\s\S]*?)<\/span>/i.exec(temHtml)
      const low = /<i[^>]*>([\s\S]*?)<\/i>/i.exec(temHtml)
      let tempMax = null
      let tempMin = null
      if (high) tempMax = firstNumber(textOf(high[1]))
      if (low) tempMin = firstNumber(textOf(low[1]))
      if (!high && !low) {
        const nums = [...temHtml.matchAll(/(-?\d+)\s*℃/g)].map((m) => Number(m[1]))
        if (nums.length >= 2) [tempMax, tempMin] = nums
        else if (nums.length === 1) tempMax = nums[0]
      }
      const winHtml = byClass(li, 'p', 'win')
      const directions = []
      for (const match of winHtml.matchAll(/title="([^"]+)"/g)) {
        const value = match[1].trim()
        if (value && !directions.includes(value)) directions.push(value)
      }
      const levelMatch = /<i[^>]*>([\s\S]*?)<\/i>/i.exec(winHtml)
      return {
        dayNumber: dayMatch ? Number(dayMatch[1]) : null,
        label: h1,
        weatherText,
        tempMax,
        tempMin,
        windDirection: directions.join('转'),
        windLevel: levelMatch ? textOf(levelMatch[1]) : '',
      }
    })
    .filter((item) => item.dayNumber !== null || item.weatherText)
}

/**
 * 解析 15 天预报页（`/weather15d/{code}.shtml`，实际是第 8–15 天）。
 */
export function parseFifteenDayHtml(html) {
  const block = getListBlock(html)
  return splitItems(block)
    .map((li) => {
      const timeText = textOf(byClass(li, 'span', 'time'))
      const dayMatch = /(\d{1,2})\s*日/.exec(timeText)
      const weatherText = textOf(byClass(li, 'span', 'wea'))
      const temHtml = byClass(li, 'span', 'tem')
      const emText = textOf((/<em[^>]*>([\s\S]*?)<\/em>/i.exec(temHtml) || [])[1] ?? '')
      let tempMax = firstNumber(emText)
      let tempMin = null
      const rest = textOf(temHtml.replace(/<em[^>]*>[\s\S]*?<\/em>/i, ''))
      const lowMatch = /(-?\d+)\s*℃/.exec(rest)
      if (lowMatch) tempMin = Number(lowMatch[1])
      if (tempMax === null) {
        const nums = [...temHtml.matchAll(/(-?\d+)\s*℃/g)].map((m) => Number(m[1]))
        if (nums.length >= 2) [tempMax, tempMin] = nums
      }
      return {
        dayNumber: dayMatch ? Number(dayMatch[1]) : null,
        label: timeText,
        weatherText,
        tempMax,
        tempMin,
        windDirection: textOf(byClass(li, 'span', 'wind')),
        windLevel: textOf(byClass(li, 'span', 'wind1')),
      }
    })
    .filter((item) => item.dayNumber !== null || item.weatherText)
}

/** 解析 `var dataSK = {...};`（实时天气）。 */
export function parseSkScript(text) {
  const raw = String(text ?? '').replace(/^\uFEFF/, '')
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('实时天气数据格式无法解析')
  try {
    return JSON.parse(raw.slice(start, end + 1))
  } catch {
    throw new Error('实时天气数据不是合法 JSON')
  }
}

/** 解析 `var fc40 = [...]`（40 天日历页的数据源）。 */
export function parseCalendarScript(text) {
  const raw = String(text ?? '').replace(/^\uFEFF/, '')
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) throw new Error('日历数据格式无法解析')
  try {
    const rows = JSON.parse(raw.slice(start, end + 1))
    return Array.isArray(rows) ? rows : []
  } catch {
    throw new Error('日历数据不是合法 JSON')
  }
}

/** 解析 1 天页的更新时间和 hidden_title（今日高温/低温兜底）。 */
export function parseOneDayHtml(html) {
  const titleTag = /<input[^>]*id="hidden_title"[^>]*>/i.exec(html)?.[0] ?? ''
  const title = textOf(/value="([^"]*)"/i.exec(titleTag)?.[1] ?? '')
  const range = /(-?\d+)\s*\/\s*(-?\d+)\s*°C/i.exec(title)
  const timeTag = /<input[^>]*id="update_time"[^>]*>/i.exec(html)?.[0] ?? ''
  const updateTime = textOf(/value="([^"]*)"/i.exec(timeTag)?.[1] ?? '')
  return {
    title,
    tempMin: range ? Number(range[1]) : null,
    tempMax: range ? Number(range[2]) : null,
    updateTime,
  }
}
