/**
 * 中国天气网城市搜索：把城市名映射为 9 位城市代码（如 101010100 = 北京）。
 * 接口：https://toy1.weather.com.cn/search?cityname=<关键词>
 */
import { fetchText } from '../http.js'

const SEARCH_URL = 'https://toy1.weather.com.cn/search'
const CACHE_TTL_MS = 60 * 60 * 1000
const cache = new Map()
const inflight = new Map()

/** 去掉“北京市 / 海淀区 / 杭州市”这类行政后缀，得到搜索关键词。 */
export function normalizeCityQuery(input) {
  const raw = String(input ?? '').trim()
  const stripped = raw.replace(/(特别行政区|自治州|自治县|地区|城市|市|区|县)$/u, '').trim()
  return stripped || raw
}

/** 解析搜索接口返回的 `([...])` / `[...]` 脚本；返回城市代码为 9 位数字的候选。 */
export function parseSearchPayload(text) {
  let body = String(text ?? '').trim()
  if (body.startsWith('(')) body = body.slice(1)
  if (body.endsWith(')')) body = body.slice(0, -1)
  const start = body.indexOf('[')
  const end = body.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  let rows
  try {
    rows = JSON.parse(body.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(rows)) return []
  const out = []
  const seen = new Set()
  for (const row of rows) {
    const parts = String(row?.ref ?? '').split('~')
    const code = parts[0] ?? ''
    if (!/^\d{9}$/.test(code) || seen.has(code)) continue
    seen.add(code)
    const name = parts[2] || parts[0]
    out.push({
      code,
      name,
      pinyin: parts[1] || '',
      nameEn: parts[3] || '',
      province: parts[parts.length - 1] || '',
    })
  }
  return out
}

/**
 * 搜索城市，带 1 小时内存缓存。
 * @param {string} query
 * @param {{ signal?: AbortSignal, limit?: number }} [options]
 */
export async function searchCities(query, { signal, limit = 20, guard } = {}) {
  const raw = String(query ?? '').trim()
  if (!raw) return []
  const key = raw.toLowerCase()
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) return hit.rows.slice(0, limit)
  if (inflight.has(key)) return (await inflight.get(key)).slice(0, limit)

  const pending = (async () => {
    const url = `${SEARCH_URL}?cityname=${encodeURIComponent(raw)}&_=${Date.now()}`
    const text = await fetchText(url, {
      signal,
      guard,
      timeoutMs: 7000,
      headers: { referer: 'https://www.weather.com.cn/', accept: 'application/javascript, application/json, */*' },
    })
    const rows = parseSearchPayload(text)
    cache.set(key, { rows, expiresAt: Date.now() + CACHE_TTL_MS })
    return rows
  })().finally(() => inflight.delete(key))
  inflight.set(key, pending)
  return (await pending).slice(0, limit)
}

/** 从候选中挑出与查询名最匹配的一个。 */
export function pickCity(query, candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null
  const q = String(query ?? '').trim().toLowerCase()
  const norm = normalizeCityQuery(query).toLowerCase()
  const equals = (row, value) => String(row ?? '').trim().toLowerCase() === value
  return (
    candidates.find((c) => equals(c.name, q) || equals(c.nameEn, q) || equals(c.pinyin, q)) ??
    candidates.find((c) => equals(c.name, norm) || equals(c.nameEn, norm) || equals(c.pinyin, norm)) ??
    null
  )
}

/** 按城市名查询唯一的城市代码；找不到返回 null，网络错误向上抛出。 */
export async function findCity(name, { signal, guard } = {}) {
  const raw = String(name ?? '').trim()
  if (!raw) return null
  const queries = [raw]
  const normalized = normalizeCityQuery(raw)
  if (normalized !== raw) queries.push(normalized)
  for (const query of queries) {
    const rows = await searchCities(query, { signal, limit: 30, guard })
    if (rows.length === 0) continue
    const best = pickCity(raw, rows) ?? pickCity(normalized, rows)
    if (best) return best
  }
  return null
}

/** 清空搜索缓存（测试用）。 */
export function clearCityCache() {
  cache.clear()
  inflight.clear()
}
