/**
 * 渲染层：
 *   - renderReport(report)：给模型看的可读文本
 *   - renderWidgetBlock(report)：/weather 命令返回的“小组件代码块”
 */
import { shortDate } from './dates.js'
import { temperatureSymbol } from './units.js'
import { displayWidth, padDisplay, truncateDisplay } from './util.js'

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null
  const number = Number(value)
  return Number.isInteger(number) ? String(number) : String(Number(number.toFixed(1)))
}

function tempValue(value, suffix = '℃') {
  const text = formatNumber(value)
  return text === null ? '—' : `${text}${suffix}`
}

function tempRange(day, unit = '℃') {
  const min = formatNumber(day?.tempMin)
  const max = formatNumber(day?.tempMax)
  if (min === null && max === null) return '—'
  if (min === null) return `≤ ${max}${unit}`
  if (max === null) return `≥ ${min}${unit}`
  return `${min}${unit} ~ ${max}${unit}`
}

function windText(target) {
  const parts = []
  if (target?.windDirection) parts.push(target.windDirection)
  if (target?.windLevel) parts.push(target.windLevel)
  return parts.length ? parts.join(' ') : '—'
}

function updatedText(iso, timeZone = 'Asia/Shanghai') {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  let parts
  try {
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date)
  } catch {
    return ''
  }
  const get = (type) => parts.find((part) => part.type === type)?.value ?? ''
  return `${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`
}

function placeText(location) {
  const parts = []
  for (const part of [location?.name, location?.province]) {
    const text = String(part ?? '').trim()
    if (text && !parts.includes(text)) parts.push(text)
  }
  return parts.join(' · ') || '未知位置'
}

function sourceHost(report) {
  try {
    return new URL(report?.sourceUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function sourceName(report) {
  return String(report?.source || '天气服务')
}

function nextDayLabel(day, index) {
  if (index === 1) return '明天'
  if (index === 2) return '后天'
  return day?.weekday || ''
}

function centerDisplay(text, width) {
  const clipped = truncateDisplay(String(text ?? ''), width)
  const gap = Math.max(0, width - displayWidth(clipped))
  const left = Math.floor(gap / 2)
  return `${' '.repeat(left)}${clipped}${' '.repeat(gap - left)}`
}

/**
 * 给模型看的文本报告（工具结果）。
 * @param {object} report
 */
export function renderReport(report) {
  const lines = []
  const location = report.location ?? {}
  const days = Array.isArray(report.days) ? report.days : []
  const unit = temperatureSymbol(report.temperatureUnit)

  lines.push(`📍 ${placeText(location)} · ${sourceName(report)}`)
  lines.push(`🕐 更新时间 ${updatedText(report.updatedAt)}`)

  const current = report.current
  if (current) {
    lines.push('')
    lines.push(`🌡️ 现在 ${current.icon ?? ''} ${current.weatherText || '—'} ${tempValue(current.temperature, unit)}`.replace(/\s+/g, ' '))
    const details = []
    if (current.humidity !== null && current.humidity !== undefined) details.push(`湿度 ${current.humidity}%`)
    if (current.windDirection || current.windLevel) details.push(`风 ${current.windDirection ?? ''}${current.windLevel ? ' ' + current.windLevel : ''}`.trim())
    if (current.aqi !== null && current.aqi !== undefined) details.push(`AQI ${current.aqi}`)
    if (details.length) lines.push(`   ${details.join(' · ')}`)
  }

  const today = days[0]
  if (today) {
    lines.push('')
    lines.push(`📅 今日 ${shortDate(today.date)} ${today.weekday} · ${today.icon ?? ''} ${today.weatherText || '—'} · ${tempRange(today, unit)}`)
    if (today.windDirection || today.windLevel) lines.push(`   风 ${windText(today)}`)
  }

  const rest = days.slice(1)
  if (rest.length) {
    lines.push('')
    lines.push(`🗓️ 未来 ${rest.length} 天（${shortDate(rest[0].date)} ~ ${shortDate(rest[rest.length - 1].date)}）`)
    const header = ['日期', '星期', '天气', '最低~最高', '风']
    const rows = rest.map((day) => [
      shortDate(day.date),
      day.weekday,
      `${day.icon ?? ''} ${day.weatherText || '—'}`.trim(),
      tempRange(day, unit),
      windText(day),
    ])
    const widths = header.map((title, column) => Math.max(displayWidth(title), ...rows.map((row) => displayWidth(row[column]))))
    const renderRow = (cells) => cells.map((cell, column) => padDisplay(cell, widths[column])).join('  ').trimEnd()
    lines.push(renderRow(header))
    for (const row of rows) lines.push(renderRow(row))
  }

  lines.push('')
  const host = sourceHost(report)
  lines.push(`数据来源：${sourceName(report)}${host ? ` · ${host}` : ''}`)
  lines.push('免责声明：本插件仅供教学、学习与研究使用，不构成法律规定的要素预报或气象预警。')
  return lines.join('\n')
}

/** 渲染成带边框的小组件代码块（/weather 命令的输出，纯文本等宽排版）。 */
export function renderWidgetBlock(report) {
  const BORDER = 56
  const CONTENT = BORDER - 2
  const top = `╭${'─'.repeat(BORDER)}╮`
  const bottom = `╰${'─'.repeat(BORDER)}╯`
  const divider = `├${'─'.repeat(BORDER)}┤`
  const line = (text = '') => `│ ${padDisplay(truncateDisplay(text, CONTENT), CONTENT)} │`
  const twoColumns = (left, right) => {
    const rightWidth = displayWidth(right)
    const room = CONTENT - rightWidth - 1
    if (room <= 0) return line(right)
    return line(`${padDisplay(truncateDisplay(left, room), room)} ${right}`)
  }

  const days = Array.isArray(report.days) ? report.days : []
  const unit = temperatureSymbol(report.temperatureUnit)
  const today = days[0]
  const rest = days.slice(1)
  const current = report.current

  const out = [top]
  out.push(twoColumns(`📍 ${placeText(report.location)}`, `更新 ${updatedText(report.updatedAt, report.timezone)}`))
  out.push(divider)

  if (current) {
    const icon = current.icon || today?.icon || '🌡️'
    const condition = current.weatherText || today?.weatherText || '—'
    out.push(twoColumns(`现在  ${icon} ${condition}`, tempValue(current.temperature, unit)))
    const stats = []
    if (current.humidity !== null && current.humidity !== undefined) stats.push(`湿度 ${current.humidity}%`)
    if (current.windDirection || current.windLevel) stats.push([current.windDirection, current.windLevel].filter(Boolean).join(' '))
    if (current.aqi !== null && current.aqi !== undefined) stats.push(`AQI ${current.aqi}`)
    if (stats.length) out.push(line(stats.join(' · ')))
  } else if (today) {
    out.push(line(`现在  ${today.icon || '🌡️'} ${today.weatherText || '—'}`))
  }

  if (today) {
    const todayLine = `今日  ${today.icon || '🌡️'} ${today.weatherText || '—'} · ${tempRange(today, unit)}`
    const wind = windText(today)
    out.push(line(wind === '—' ? todayLine : `${todayLine} · ${wind}`))
  }

  if (rest.length) {
    out.push(divider)
    out.push(line(`未来 ${rest.length} 天`))

    // 近期三天用与左下角组件一致的三列小卡片：日期标签 / 天气图标 / 温度区间 / 天气现象。
    const near = rest.slice(0, 3)
    const labels = near.map((day, index) => `${nextDayLabel(day, index + 1)} · ${shortDate(day.date)}`)
    const icons = near.map((day) => day.icon || '🌡️')
    const ranges = near.map((day) => tempRange(day, unit).replace(' ~ ', '~'))
    const conditions = near.map((day) => day.weatherText || '—')
    while (labels.length < 3) {
      labels.push('')
      icons.push('')
      ranges.push('')
      conditions.push('')
    }
    const renderCards = (cells) =>
      `   ${centerDisplay(cells[0], 14)} │ ${centerDisplay(cells[1], 14)} │ ${centerDisplay(cells[2], 14)}   `
    out.push(line(renderCards(labels)))
    out.push(line(renderCards(icons)))
    out.push(line(renderCards(ranges)))
    out.push(line(renderCards(conditions)))

    const later = rest.slice(3)
    if (later.length) {
      out.push(divider)
      out.push(line(`其余 ${later.length} 天 · 逐日预报`))
      const widths = [5, 4, 12, 16, 12]
      const header = ['日期', '星期', '天气', '最低 ~ 最高', '风力']
      const renderColumns = (cells) =>
        cells.map((cell, index) => padDisplay(truncateDisplay(String(cell ?? ''), widths[index]), widths[index])).join(' ')
      out.push(line(renderColumns(header)))
      for (const day of later) {
        out.push(
          line(
            renderColumns([
              shortDate(day.date),
              day.weekday,
              `${day.icon || ''} ${day.weatherText || '—'}`.trim(),
              tempRange(day, unit),
              day.windLevel || (day.windDirection ? day.windDirection : '—'),
            ]),
          ),
        )
      }
    }
  }

  out.push(divider)
  const host = sourceHost(report)
  out.push(line(`数据来源：${sourceName(report)}${host ? ` · ${host}` : ''}`))
  out.push(line('仅供教学与研究使用，不构成法定天气预报或预警'))
  out.push(bottom)
  return out.join('\n')
}
