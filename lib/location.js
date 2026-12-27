/**
 * 位置解析：城市名 / 中国天气网城市代码 / "纬度,经度" / 公网 IP 自动定位。
 * 最终都映射到中国天气网的城市代码（9 位数字）。
 */
import { fetchJson } from './http.js'
import { findCity, normalizeCityQuery, pickCity, searchCities } from './china-weather/cities.js'

/** 常见时区 → 代表城市（所有网络定位都失败时的最后兜底）。 */
const TIMEZONE_CITIES = {
  'Asia/Shanghai': '上海',
  'Asia/Chongqing': '重庆',
  'Asia/Urumqi': '乌鲁木齐',
  'Asia/Harbin': '哈尔滨',
  'Asia/Taipei': '台北',
  'Asia/Hong_Kong': '香港',
  'Asia/Macau': '澳门',
  'Asia/Tokyo': '东京',
  'Asia/Seoul': '首尔',
  'Asia/Singapore': '新加坡',
  'Asia/Bangkok': '曼谷',
  'Asia/Dubai': '迪拜',
  'Europe/London': '伦敦',
  'Europe/Paris': '巴黎',
  'Europe/Berlin': '柏林',
  'America/New_York': '纽约',
  'America/Chicago': '芝加哥',
  'America/Denver': '丹佛',
  'America/Los_Angeles': '洛杉矶',
  'Australia/Sydney': '悉尼',
  'Pacific/Auckland': '奥克兰',
}

/** 解析 "39.9,116.4" 形式的坐标；不是坐标则返回 null。 */
export function parseLatLon(text) {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text ?? '')
  if (!match) return null
  const latitude = Number(match[1])
  const longitude = Number(match[2])
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { latitude, longitude }
}

function validCoords(latitude, longitude) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  )
}

const IP_PROVIDERS = [
  {
    name: 'ipwho.is',
    url: 'https://ipwho.is/',
    parse: (d) => ({ latitude: d.latitude, longitude: d.longitude, city: d.city, region: d.region, country: d.country }),
    ok: (d) => d?.success !== false,
  },
  {
    name: 'ipinfo.io',
    url: 'https://ipinfo.io/json',
    parse: (d) => {
      const [latitude, longitude] = String(d.loc ?? '').split(',').map(Number)
      return { latitude, longitude, city: d.city, region: d.region, country: d.country }
    },
    ok: () => true,
  },
  {
    name: 'ip.sb',
    url: 'https://api.ip.sb/geoip',
    parse: (d) => ({ latitude: d.latitude, longitude: d.longitude, city: d.city, region: d.region, country: d.country }),
    ok: () => true,
  },
]

/** 通过公网 IP 粗定位；依次尝试多个服务，全部失败则抛错。 */
export async function ipLocate(signal, { guard } = {}) {
  const failures = []
  for (const provider of IP_PROVIDERS) {
    try {
      const data = await fetchJson(provider.url, { signal, guard, timeoutMs: 5000, retries: 0 })
      if (!provider.ok(data)) throw new Error('empty result')
      const parsed = provider.parse(data)
      if (validCoords(parsed.latitude, parsed.longitude)) {
        return { ...parsed, source: 'ip', provider: provider.name }
      }
      throw new Error('invalid coordinates')
    } catch (error) {
      failures.push(`${provider.name}: ${error?.message ?? error}`)
    }
  }
  throw new Error(`IP 定位失败（${failures.join('；')}）`)
}

/** 坐标 → 中文地名（BigDataCloud，无需 Key）。失败时返回空对象。 */
export async function reverseNameZh(latitude, longitude, signal, { guard } = {}) {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`
  try {
    const data = await fetchJson(url, { signal, guard, timeoutMs: 5000, retries: 0 })
    return {
      name: data?.city || data?.locality || data?.principalSubdivision || '',
      admin1: data?.principalSubdivision ?? '',
      country: data?.countryName ?? '',
    }
  } catch {
    return {}
  }
}

/** 系统时区对应的兜底城市名。 */
export function timezoneCity() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return TIMEZONE_CITIES[zone] || '北京'
  } catch {
    return '北京'
  }
}

/** 依次尝试几个候选地名，返回第一个能映射到中国天气网城市代码的结果。 */
async function firstResolved(candidates, signal, source, guard) {
  for (const raw of candidates) {
    const name = String(raw ?? '').trim()
    if (!name) continue
    try {
      const found = await findCity(name, { signal, guard })
      if (found) return { ...found, source }
    } catch (error) {
      if (signal?.aborted) throw error
    }
  }
  return null
}

/**
 * 把用户输入解析成中国天气网城市。
 * @param {string} input 城市名、9 位城市代码、"纬度,经度" 或 "auto"
 * @param {{ signal?: AbortSignal, source?: string }} [options]
 * @returns {Promise<{ code: string, name: string, province: string, source: string }>}
 */
export async function resolveCity(input, { signal, source = 'query', guard } = {}) {
  const raw = String(input ?? '').trim()

  if (/^\d{9}$/.test(raw)) return { code: raw, name: '', province: '', source: 'code' }

  const isAuto = raw === '' || raw.toLowerCase() === 'auto'
  if (isAuto) {
    try {
      const located = await ipLocate(signal, { guard })
      const reversed = await reverseNameZh(located.latitude, located.longitude, signal, { guard })
      const found = await firstResolved(
        [reversed.name, reversed.admin1, located.city, located.region],
        signal,
        'ip',
        guard,
      )
      if (found) return found
    } catch (error) {
      if (signal?.aborted) throw error
    }
    const fallback = await firstResolved([timezoneCity()], signal, 'fallback', guard)
    if (fallback) return fallback
    return { code: '101010100', name: '北京', province: '北京', source: 'fallback' }
  }

  const coords = parseLatLon(raw)
  if (coords) {
    const reversed = await reverseNameZh(coords.latitude, coords.longitude, signal, { guard })
    const found = await firstResolved([reversed.name, reversed.admin1], signal, 'coordinates', guard)
    if (found) return found
    throw new Error('无法根据坐标确定中国天气网的城市，请直接输入城市名')
  }

  const normalized = normalizeCityQuery(raw)
  const queries = normalized !== raw ? [raw, normalized] : [raw]
  let fallback = null
  for (let index = 0; index < queries.length; index++) {
    const rows = await searchCities(queries[index], { signal, limit: 30, guard })
    if (rows.length === 0) continue
    const exact = pickCity(raw, rows) ?? pickCity(normalized, rows)
    if (exact) return { ...exact, source }
    if (!fallback) fallback = rows[0]
  }
  if (!fallback) throw new Error(`找不到城市「${raw}」，换个写法试试（例如“杭州”或“上海”）`)
  return { ...fallback, source }
}
