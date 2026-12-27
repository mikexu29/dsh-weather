/**
 * 天气服务：从中国天气网（weather.com.cn）页面与数据脚本抓取预报，
 * 合并成统一的报告结构，并带内存缓存与并发去重。
 *
 * 数据来源（均属于中国天气网 / 中央气象台）：
 *   - /weather/{code}.shtml      7 天预报（今天起 7 天）
 *   - /weather15d/{code}.shtml   第 8–15 天预报
 *   - /weather1d/{code}.shtml    今日 24 小时页（取今日高低温兜底）
 *   - d1.weather.com.cn/sk_2d/{code}.html           实时天气
 *   - d1.weather.com.cn/calendar_new/...            40 天日历数据（第 16 天温度与逐日兜底）
 */
import { fetchText } from './http.js'
import { resolveCity } from './location.js'
import { fetchOpenMeteoReport, resolveOpenMeteoPlace } from './open-meteo.js'
import { createUpstreamGuard } from './upstream-guard.js'
import { convertReportTemperature, normalizeTemperatureUnit } from './units.js'
import {
  addDays,
  chinaToday,
  compactToIso,
  monthOf,
  nextDateWithDayOfMonth,
  weekdayCN,
} from './dates.js'
import { weatherIcon } from './icons.js'
import {
  parseCalendarScript,
  parseFifteenDayHtml,
  parseOneDayHtml,
  parseSevenDayHtml,
  parseSkScript,
} from './china-weather/parsers.js'
import { firstNumber } from './util.js'

const BASE = 'https://www.weather.com.cn'
const D1 = 'https://d1.weather.com.cn'
const LOCATION_TTL_MS = 30 * 60 * 1000
const DEFAULT_REFRESH_MINUTES = 10
const FORECAST_DAYS = 16
const STALE_TTL_MS = 6 * 60 * 60 * 1000
const LOCATION_STALE_TTL_MS = 12 * 60 * 60 * 1000
const CACHE_MAX_ENTRIES = 1000

/** 配置中的数据源名称归一化。 */
export function normalizeProvider(value) {
  const raw = String(value ?? '').trim().toLowerCase()
  return raw === 'open-meteo' || raw === 'openmeteo' || raw === 'open_meteo' ? 'open-meteo' : 'china-weather'
}

const PAGE_HEADERS = {
  referer: 'https://www.weather.com.cn/',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}
const SCRIPT_HEADERS = {
  referer: 'https://www.weather.com.cn/',
  accept: 'application/javascript, text/javascript, */*',
}

function numOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = typeof value === 'number' ? value : firstNumber(value)
  return Number.isFinite(number) ? number : null
}

function settle(promise) {
  return promise.then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error }),
  )
}

function addMonthsToKey(iso, count) {
  const { year, month } = monthOf(iso)
  const date = new Date(Date.UTC(year, Number(month) - 1 + count, 1))
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function calendarUrl(code, yyyymm) {
  const year = yyyymm.slice(0, 4)
  return `${D1}/calendar_new/${year}/${code}_${yyyymm}.html`
}

/**
 * 抓取并归一化某城市代码的天气报告。
 * @param {string} code 9 位城市代码
 * @param {{ name?: string, province?: string }} resolved 位置解析结果
 * @param {{ signal?: AbortSignal, now?: () => Date }} [options]
 */
async function fetchReport(code, resolved = {}, { signal, now = () => new Date(), guard } = {}) {
  if (!/^\d{9}$/.test(code)) throw new Error(`无效的中国天气网城市代码：${code}`)
  const today = chinaToday(now())
  const day16 = addDays(today, FORECAST_DAYS - 1)
  const months = [...new Set([addMonthsToKey(today, 0), addMonthsToKey(day16, 0)])]

  const headers = PAGE_HEADERS
  const [sevenRes, fifteenRes, oneDayRes, skRes, ...calendarRes] = await Promise.all([
    settle(fetchText(`${BASE}/weather/${code}.shtml`, { signal, guard, timeoutMs: 8000, headers })),
    settle(fetchText(`${BASE}/weather15d/${code}.shtml`, { signal, guard, timeoutMs: 8000, headers })),
    settle(fetchText(`${BASE}/weather1d/${code}.shtml`, { signal, guard, timeoutMs: 8000, headers })),
    settle(fetchText(`${D1}/sk_2d/${code}.html`, { signal, guard, timeoutMs: 8000, headers: SCRIPT_HEADERS })),
    ...months.map((yyyymm) =>
      settle(fetchText(calendarUrl(code, yyyymm), { signal, guard, timeoutMs: 8000, headers: SCRIPT_HEADERS })),
    ),
  ])

  const reasons = []
  let sevenItems = []
  let fifteenItems = []
  let calendarRows = []
  let sk = null
  let oneDay = null

  if (sevenRes.ok) {
    try {
      sevenItems = parseSevenDayHtml(sevenRes.value)
    } catch (error) {
      reasons.push(`7天预报解析失败：${error?.message ?? error}`)
    }
  } else {
    reasons.push(`7天预报：${sevenRes.error?.message ?? sevenRes.error}`)
  }

  if (fifteenRes.ok) {
    try {
      fifteenItems = parseFifteenDayHtml(fifteenRes.value)
    } catch (error) {
      reasons.push(`15天预报解析失败：${error?.message ?? error}`)
    }
  } else {
    reasons.push(`15天预报：${fifteenRes.error?.message ?? fifteenRes.error}`)
  }

  if (oneDayRes.ok) {
    try {
      oneDay = parseOneDayHtml(oneDayRes.value)
    } catch {
      oneDay = null
    }
  }

  if (skRes.ok) {
    try {
      sk = parseSkScript(skRes.value)
    } catch (error) {
      reasons.push(`实时天气解析失败：${error?.message ?? error}`)
    }
  } else {
    reasons.push(`实时天气：${skRes.error?.message ?? skRes.error}`)
  }

  for (let index = 0; index < calendarRes.length; index++) {
    const result = calendarRes[index]
    if (!result.ok) continue
    try {
      calendarRows = calendarRows.concat(parseCalendarScript(result.value))
    } catch {
      // 日历数据只是兜底，解析失败不影响主流程
    }
  }

  const calendarMap = new Map()
  for (const row of calendarRows) {
    const iso = compactToIso(row?.date)
    if (!iso) continue
    const existing = calendarMap.get(iso)
    if (!existing) calendarMap.set(iso, row)
    else {
      // 同一天同时出现在两个月历文件中时，补齐缺失字段
      calendarMap.set(iso, {
        ...existing,
        ...Object.fromEntries(Object.entries(row).filter(([, value]) => value !== '' && value !== null && value !== undefined)),
      })
    }
  }

  // 1) 7 天页（今天起 7 天）
  const byDate = new Map()
  let cursor = today
  let lastSevenDate = null
  for (const item of sevenItems) {
    if (item.dayNumber === null) continue
    const date = nextDateWithDayOfMonth(cursor, item.dayNumber)
    if (!date) continue
    cursor = addDays(date, 1)
    lastSevenDate = date
    byDate.set(date, { ...item })
  }

  // 2) 15 天页（第 8–15 天）
  let cursor15 = lastSevenDate ? addDays(lastSevenDate, 1) : addDays(today, 7)
  for (const item of fifteenItems) {
    if (item.dayNumber === null) continue
    const date = nextDateWithDayOfMonth(cursor15, item.dayNumber)
    if (!date) continue
    cursor15 = addDays(date, 1)
    const prev = byDate.get(date) ?? {}
    byDate.set(date, {
      ...prev,
      weatherText: prev.weatherText || item.weatherText,
      tempMax: prev.tempMax ?? item.tempMax,
      tempMin: prev.tempMin ?? item.tempMin,
      windDirection: prev.windDirection || item.windDirection,
      windLevel: prev.windLevel || item.windLevel,
    })
  }

  // 3) 合并成今天起 16 天的统一结构
  const days = []
  for (let index = 0; index < FORECAST_DAYS; index++) {
    const date = addDays(today, index)
    const item = byDate.get(date) ?? {}
    const calendar = calendarMap.get(date) ?? null
    const calendarText = calendar && typeof calendar.w1 === 'string' ? calendar.w1.trim() : ''

    let tempMax = numOrNull(item.tempMax)
    let tempMin = numOrNull(item.tempMin)
    if (tempMax === null && index === 0) tempMax = numOrNull(oneDay?.tempMax)
    if (tempMin === null && index === 0) tempMin = numOrNull(oneDay?.tempMin)
    if (tempMax === null && calendar) tempMax = numOrNull(calendar.max)
    if (tempMin === null && calendar) tempMin = numOrNull(calendar.min)

    const weatherText = item.weatherText || calendarText || ''
    let windDirection = item.windDirection || ''
    let windLevel = item.windLevel || ''
    if (!windDirection && calendar && typeof calendar.wd1 === 'string') {
      windDirection = calendar.wd1.trim()
    }

    days.push({
      date,
      weekday: weekdayCN(date),
      weatherText,
      icon: weatherIcon(weatherText),
      tempMax,
      tempMin,
      windDirection,
      windLevel,
    })
  }

  const usable = days.filter((day) => day.weatherText || day.tempMax !== null || day.tempMin !== null)
  if (usable.length === 0) {
    throw new Error(`无法获取中国天气网天气数据${reasons.length ? `（${reasons.join('；')}）` : ''}`)
  }

  // 4) 实时天气
  let current = null
  if (sk && typeof sk === 'object') {
    const temperature = numOrNull(sk.temp)
    const weatherText = String(sk.weather ?? '').trim()
    const time = String(sk.time ?? '').trim()
    const hour = Number.parseInt(time.split(':')[0], 10)
    const isNight = Number.isFinite(hour) ? hour >= 18 || hour < 6 : false
    current = {
      temperature: temperature !== null && Math.abs(temperature) <= 60 ? temperature : null,
      weatherText,
      icon: weatherIcon(weatherText, { night: isNight }),
      humidity: numOrNull(sk.SD ?? sk.sd),
      windDirection: String(sk.WD ?? '').trim(),
      windLevel: String(sk.WS ?? '').trim(),
      aqi: numOrNull(sk.aqi),
      precipitation: numOrNull(sk.rain),
      time,
      date: String(sk.date ?? '').trim(),
      isNight,
    }
  }

  const name = String(resolved.name || sk?.cityname || '').trim() || code
  const province = String(resolved.province || '').trim()

  let updatedAt = now().toISOString()
  if (current?.time && /^\d{1,2}:\d{2}$/.test(current.time)) {
    const [hh, mm] = current.time.split(':')
    updatedAt = `${today}T${String(hh).padStart(2, '0')}:${mm}:00+08:00`
  } else if (oneDay?.updateTime && /^\d{1,2}:\d{2}$/.test(oneDay.updateTime)) {
    const [hh, mm] = oneDay.updateTime.split(':')
    updatedAt = `${today}T${String(hh).padStart(2, '0')}:${mm}:00+08:00`
  }

  return {
    location: {
      name,
      province,
      code,
      source: resolved.source ?? 'code',
    },
    current,
    days,
    updatedAt,
    timezone: 'Asia/Shanghai',
    provider: 'china-weather',
    source: '中国天气网',
    sourceUrl: `${BASE}/weather/${code}.shtml`,
    fetchedAt: now().toISOString(),
    warnings: reasons,
  }
}

/**
 * 创建带缓存的服务实例。
 * @param {{ readConfig?: () => Record<string, any>, now?: () => Date, clock?: () => number, guard?: any, cacheMaxEntries?: number }} [options]
 */
export function createWeatherService({
  readConfig = () => ({}),
  now = () => new Date(),
  clock = () => Date.now(),
  guard = createUpstreamGuard(),
  cacheMaxEntries = CACHE_MAX_ENTRIES,
} = {}) {
  const cache = new Map()
  const inflight = new Map()

  function settings() {
    const raw = readConfig?.() ?? {}
    const minutes = Math.min(120, Math.max(1, Math.round(Number(raw.refreshMinutes) || DEFAULT_REFRESH_MINUTES)))
    return {
      location: String(raw.location ?? 'auto').trim() || 'auto',
      showWidget: raw.showWidget !== false,
      refreshMinutes: minutes,
      provider: normalizeProvider(raw.provider),
      temperatureUnit: normalizeTemperatureUnit(raw.temperatureUnit),
    }
  }

  function cached(key, ttlMs, load, { staleTtlMs = 0 } = {}) {
    const hit = cache.get(key)
    if (hit && hit.expiresAt > clock()) {
      // LRU：命中后移到队尾。
      cache.delete(key)
      cache.set(key, hit)
      return Promise.resolve(hit.value)
    }
    if (inflight.has(key)) return inflight.get(key)
    const pending = Promise.resolve()
      .then(load)
      .then((value) => {
        const expiresAt = clock() + ttlMs
        cache.delete(key)
        cache.set(key, { value, expiresAt, staleUntil: expiresAt + staleTtlMs })
        while (cache.size > cacheMaxEntries) {
          const oldest = cache.keys().next().value
          cache.delete(oldest)
        }
        return value
      })
      .catch((error) => {
        const stale = cache.get(key)
        if (stale && staleTtlMs > 0 && stale.staleUntil > clock()) {
          const value = structuredClone(stale.value)
          if (Array.isArray(value?.warnings)) value.warnings.push('上游暂时不可用，当前显示最近一次缓存数据')
          return value
        }
        throw error
      })
      .finally(() => {
        inflight.delete(key)
      })
    inflight.set(key, pending)
    return pending
  }

  /**
   * 查询天气报告。
   * @param {{ location?: string, signal?: AbortSignal, source?: string }} [options]
   */
  async function getReport({ location, signal, source } = {}) {
    const config = settings()
    const input = String(location ?? '').trim() || config.location
    const reportTtl = config.refreshMinutes * 60 * 1000

    if (config.provider === 'open-meteo') {
      const placeKey = `loc:open-meteo:${input.toLowerCase()}`
      const place = await cached(
        placeKey,
        LOCATION_TTL_MS,
        () =>
          resolveOpenMeteoPlace(input, {
            signal,
            guard,
            source: source ?? (input.toLowerCase() === 'auto' ? 'ip' : 'query'),
          }),
        { staleTtlMs: LOCATION_STALE_TTL_MS },
      )
      const latKey = Number(place.latitude).toFixed(3)
      const lonKey = Number(place.longitude).toFixed(3)
      const baseReport = await cached(
        `report:open-meteo:${latKey},${lonKey}`,
        reportTtl,
        () => fetchOpenMeteoReport(place, { signal, now, guard }),
        { staleTtlMs: STALE_TTL_MS },
      )
      return convertReportTemperature(
        structuredClone({
          ...baseReport,
          location: {
            ...baseReport.location,
            name: place.name || baseReport.location.name,
            province: place.province || baseReport.location.province || '',
            source: place.source ?? baseReport.location.source,
          },
        }),
        config.temperatureUnit,
      )
    }

    const locationKey = `loc:${input.toLowerCase()}`
    const resolved = await cached(locationKey, LOCATION_TTL_MS, () =>
      resolveCity(input, {
        signal,
        guard,
        source: source ?? (input.toLowerCase() === 'auto' ? 'ip' : 'query'),
      }),
      { staleTtlMs: LOCATION_STALE_TTL_MS },
    )
    const baseReport = await cached(`report:china:${resolved.code}`, reportTtl, () =>
      fetchReport(resolved.code, resolved, { signal, now, guard }),
      { staleTtlMs: STALE_TTL_MS },
    )
    const merged = {
      ...baseReport,
      location: {
        ...baseReport.location,
        name: baseReport.location.name === resolved.code ? resolved.name || baseReport.location.name : baseReport.location.name,
        province: baseReport.location.province || resolved.province || '',
        source: resolved.source ?? baseReport.location.source,
      },
    }
    return convertReportTemperature(structuredClone(merged), config.temperatureUnit)
  }

  function clearCache() {
    cache.clear()
    inflight.clear()
  }

  return { getReport, clearCache, settings, guardSnapshot: () => guard.snapshot?.() }
}
