/** 测试共用：读取固定夹具、模拟中国天气网请求。 */
import fs from 'node:fs'
import path from 'node:path'
import { createUpstreamGuard } from '../lib/upstream-guard.js'

const dir = path.join(import.meta.dirname, 'fixtures')
export const fixtures = {
  seven: fs.readFileSync(path.join(dir, 'seven.html'), 'utf8'),
  fifteen: fs.readFileSync(path.join(dir, 'fifteen.html'), 'utf8'),
  oneday: fs.readFileSync(path.join(dir, 'oneday.txt'), 'utf8'),
  sk: fs.readFileSync(path.join(dir, 'sk.txt'), 'utf8'),
  calendar: fs.readFileSync(path.join(dir, 'calendar.json'), 'utf8'),
  search: fs.readFileSync(path.join(dir, 'search.txt'), 'utf8'),
  openForecast: fs.readFileSync(path.join(dir, 'open-meteo-forecast.json'), 'utf8'),
  openGeocode: fs.readFileSync(path.join(dir, 'open-meteo-geocode.json'), 'utf8'),
}

/** 把所有中国天气网请求指向本地夹具。 */
export function installFetchMock() {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input?.url ?? String(input)
    calls.push(url)
    let body
    if (/\/weather\/\d{9}\.shtml/.test(url)) body = fixtures.seven
    else if (/\/weather15d\/\d{9}\.shtml/.test(url)) body = fixtures.fifteen
    else if (/\/weather1d\/\d{9}\.shtml/.test(url)) body = fixtures.oneday
    else if (/\/sk_2d\/\d{9}\.html/.test(url)) body = fixtures.sk
    else if (url.includes('/calendar_new/')) body = `var fc40 = ${fixtures.calendar}`
    else if (url.includes('toy1.weather.com.cn/search')) body = fixtures.search
    else if (url.includes('api.open-meteo.com/v1/forecast')) body = fixtures.openForecast
    else if (url.includes('geocoding-api.open-meteo.com/v1/search')) body = fixtures.openGeocode
    else throw new Error(`unexpected fetch: ${url}`)
    return new Response(body, { status: 200 })
  }
  return {
    calls,
    restore() {
      globalThis.fetch = original
    },
  }
}

/** 固定夹具对应的“当前时刻”：2026-12-27 18:50 北京时间。 */
export const FIXED_NOW = () => new Date('2026-12-27T10:50:00.000Z')

/** 单元测试不等节流窗口；防护行为由 guard.test.mjs 单独验证。 */
export function fastGuard() {
  return createUpstreamGuard({
    maxConcurrent: 100,
    perOriginConcurrent: 100,
    minIntervalMs: 0,
    maxQueue: 1000,
    queueTimeoutMs: 2000,
  })
}
