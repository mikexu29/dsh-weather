/**
 * Open-Meteo 数据源适配：地理编码 + 16 天预报，输出与中国天气网一致的报告结构。
 * API：https://api.open-meteo.com/v1/forecast
 *      https://geocoding-api.open-meteo.com/v1/search
 *
 * Open-Meteo 数据需按 CC BY 4.0 署名，来源写入报告的 source 字段。
 */
import { fetchJson } from './http.js'
import { weekdayCN } from './dates.js'
import { weatherIcon } from './icons.js'
import { normalizeCityQuery } from './china-weather/cities.js'
import { ipLocate, parseLatLon, resolveCity, reverseNameZh, timezoneCity } from './location.js'

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_DAYS = 16
const OPEN_METEO_SOURCE = 'Open-Meteo（CC BY 4.0）'

const WEATHER_CODES = new Map([
  [0, '晴'],
  [1, '晴间多云'],
  [2, '多云'],
  [3, '阴'],
  [45, '雾'],
  [48, '雾凇'],
  [51, '小毛毛雨'],
  [53, '毛毛雨'],
  [55, '大毛毛雨'],
  [56, '冻毛毛雨'],
  [57, '强冻毛毛雨'],
  [61, '小雨'],
  [63, '中雨'],
  [65, '大雨'],
  [66, '冻雨'],
  [67, '强冻雨'],
  [71, '小雪'],
  [73, '中雪'],
  [75, '大雪'],
  [77, '雪粒'],
  [80, '阵雨'],
  [81, '中阵雨'],
  [82, '强阵雨'],
  [85, '阵雪'],
  [86, '强阵雪'],
  [95, '雷暴'],
  [96, '雷暴伴冰雹'],
  [99, '强雷暴伴冰雹'],
])

const COMPASS = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']

/** WMO 天气代码 → 中文天气现象。 */
export function weatherCodeText(code) {
  const value = Number(code)
  return WEATHER_CODES.get(value) ?? '—'
}

/** 风向角度 → 八方位中文风向。 */
export function windDirectionText(degrees) {
  const value = Number(degrees)
  if (!Number.isFinite(value)) return ''
  const index = Math.round((((value % 360) + 360) % 360) / 45) % 8
  return COMPASS[index]
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function windText(speed) {
  const value = numberOrNull(speed)
  if (value === null) return ''
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} km/h`
}

function offsetSuffix(seconds) {
  const total = Number.isFinite(Number(seconds)) ? Math.trunc(Number(seconds) / 60) : 0
  const sign = total >= 0 ? '+' : '-'
  const absolute = Math.abs(total)
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`
}

/** Open-Meteo 的本地时间（无偏移）→ 带偏移的 ISO 时间。 */
export function localTimeWithOffset(localTime, offsetSeconds) {
  let text = String(localTime ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return null
  text = text.slice(0, 16)
  return `${text}:00${offsetSuffix(offsetSeconds)}`
}

/**
 * Open-Meteo 地理编码搜索，返回与城市搜索接口兼容的候选。
 * `code` 使用“纬度,经度”作为唯一键；设置页保存时对 Open-Meteo 数据源保存城市名。
 */
export async function searchOpenMeteoPlaces(query, { signal, guard, limit = 10 } = {}) {
  const raw = String(query ?? '').trim()
  if (!raw) return []
  const url = new URL(GEOCODING_URL)
  url.searchParams.set('name', raw)
  url.searchParams.set('count', String(Math.min(10, Math.max(1, Math.round(limit)))))
  url.searchParams.set('language', 'zh')
  url.searchParams.set('format', 'json')
  const data = await fetchJson(url.href, {
    signal,
    guard,
    timeoutMs: 8000,
    headers: { accept: 'application/json' },
  })
  const rows = Array.isArray(data?.results) ? data.results : []
  const valid = rows.filter(
    (row) =>
      Number.isFinite(Number(row?.latitude)) &&
      Number.isFinite(Number(row?.longitude)) &&
      Math.abs(Number(row.latitude)) <= 90 &&
      Math.abs(Number(row.longitude)) <= 180,
  )
  return valid.slice(0, limit).map((row) => ({
    code: `${Number(row.latitude)},${Number(row.longitude)}`,
    name: String(row.name || raw).trim(),
    province: String(row.admin1 || row.country || '').trim(),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }))
}

async function geocodeCity(name, { signal, guard } = {}) {
  const rows = await searchOpenMeteoPlaces(name, { signal, guard, limit: 1 })
  if (rows.length === 0) return null
  const { code: _code, ...place } = rows[0]
  return { ...place, source: 'geocode' }
}

/**
 * 把设置/查询里的位置解析为 Open-Meteo 需要的经纬度。
 * 支持：auto、城市名、9 位中国天气网城市代码（需先换成城市名）、“纬度,经度”。
 */
export async function resolveOpenMeteoPlace(input, { signal, guard, source = 'query' } = {}) {
  const raw = String(input ?? '').trim()
  const isAuto = raw === '' || raw.toLowerCase() === 'auto'

  if (/^\d{9}$/.test(raw)) {
    const city = await resolveCity(raw, { signal, guard, source: 'code' })
    const geo = await geocodeCity(city.name || city.province, { signal, guard })
    if (!geo) {
      throw new Error('Open-Meteo 无法解析该 9 位中国天气网城市代码；请在设置 → 天气中改用城市名或经纬度')
    }
    return { ...geo, name: city.name || geo.name, province: city.province || geo.province, source: 'code' }
  }

  if (isAuto) {
    try {
      const located = await ipLocate(signal, { guard })
      const reversed = await reverseNameZh(located.latitude, located.longitude, signal, { guard })
      return {
        name: reversed.name || located.city || `${Number(located.latitude).toFixed(2)}, ${Number(located.longitude).toFixed(2)}`,
        province: reversed.admin1 || located.region || '',
        latitude: located.latitude,
        longitude: located.longitude,
        source: 'ip',
      }
    } catch (error) {
      if (signal?.aborted) throw error
    }
    const fallback = await geocodeCity(timezoneCity(), { signal, guard })
    if (fallback) return { ...fallback, source: 'fallback' }
    throw new Error('无法自动定位：IP 定位与系统时区兜底都不可用，请手动设置城市')
  }

  const coords = parseLatLon(raw)
  if (coords) {
    const reversed = await reverseNameZh(coords.latitude, coords.longitude, signal, { guard })
    return {
      name: reversed.name || `${coords.latitude.toFixed(2)}, ${coords.longitude.toFixed(2)}`,
      province: reversed.admin1 || '',
      latitude: coords.latitude,
      longitude: coords.longitude,
      source: 'coordinates',
    }
  }

  const normalized = normalizeCityQuery(raw)
  const queries = normalized !== raw ? [raw, normalized] : [raw]
  for (const query of queries) {
    const geo = await geocodeCity(query, { signal, guard })
    if (geo) return { ...geo, source }
  }
  throw new Error(`Open-Meteo 找不到城市「${raw}」，换个写法或直接填写“纬度,经度”`)
}

/**
 * 抓取并归一化为统一报告结构。
 * @param {{ name: string, province?: string, latitude: number, longitude: number, source?: string }} place
 * @param {{ signal?: AbortSignal, guard?: any, now?: () => Date }} [options]
 */
export async function fetchOpenMeteoReport(place, { signal, guard, now = () => new Date() } = {}) {
  const latitude = Number(place?.latitude)
  const longitude = Number(place?.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('Open-Meteo 位置缺少有效的经纬度')
  }

  const url = new URL(FORECAST_URL)
  url.searchParams.set('latitude', String(latitude))
  url.searchParams.set('longitude', String(longitude))
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m',
  )
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_direction_10m_dominant',
  )
  url.searchParams.set('timezone', 'auto')
  url.searchParams.set('forecast_days', String(FORECAST_DAYS))

  const data = await fetchJson(url.href, {
    signal,
    guard,
    timeoutMs: 10000,
    headers: { accept: 'application/json' },
  })

  const daily = data?.daily
  const dates = Array.isArray(daily?.time) ? daily.time : []
  const codes = Array.isArray(daily?.weather_code) ? daily.weather_code : []
  const maxima = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : []
  const minima = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : []
  const windSpeeds = Array.isArray(daily?.wind_speed_10m_max) ? daily.wind_speed_10m_max : []
  const windDirections = Array.isArray(daily?.wind_direction_10m_dominant) ? daily.wind_direction_10m_dominant : []

  const days = []
  for (let index = 0; index < Math.min(dates.length, FORECAST_DAYS); index++) {
    const date = String(dates[index] ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const weatherText = weatherCodeText(codes[index])
    days.push({
      date,
      weekday: weekdayCN(date),
      weatherText,
      icon: weatherIcon(weatherText),
      tempMax: numberOrNull(maxima[index]),
      tempMin: numberOrNull(minima[index]),
      windDirection: windDirectionText(windDirections[index]),
      windLevel: windText(windSpeeds[index]),
    })
  }
  if (days.length === 0) throw new Error('Open-Meteo 返回的逐日预报为空或格式无法识别')

  const currentData = data?.current
  let current = null
  if (currentData && typeof currentData === 'object') {
    const weatherText = weatherCodeText(currentData.weather_code)
    const isDay = currentData.is_day === undefined ? null : Number(currentData.is_day) === 1
    const localTime = String(currentData.time ?? '')
    const time = /T\d{2}:\d{2}/.test(localTime) ? localTime.slice(11, 16) : ''
    current = {
      temperature: numberOrNull(currentData.temperature_2m),
      apparentTemperature: numberOrNull(currentData.apparent_temperature),
      weatherText,
      icon: weatherIcon(weatherText, { night: isDay === false }),
      humidity: numberOrNull(currentData.relative_humidity_2m),
      windDirection: windDirectionText(currentData.wind_direction_10m),
      windLevel: windText(currentData.wind_speed_10m),
      aqi: null,
      precipitation: numberOrNull(currentData.precipitation),
      time,
      date: /^\d{4}-\d{2}-\d{2}/.test(localTime) ? localTime.slice(0, 10) : '',
      isNight: isDay === false,
    }
  }

  const updatedAt =
    localTimeWithOffset(currentData?.time, data?.utc_offset_seconds) ?? now().toISOString()
  const timezone = String(data?.timezone || 'GMT')

  return {
    location: {
      name: String(place.name || `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`),
      province: String(place.province || ''),
      code: '',
      latitude,
      longitude,
      source: place.source ?? 'geocode',
    },
    current,
    days,
    updatedAt,
    timezone,
    provider: 'open-meteo',
    source: OPEN_METEO_SOURCE,
    sourceUrl: 'https://open-meteo.com/',
    fetchedAt: now().toISOString(),
    warnings: [],
  }
}
