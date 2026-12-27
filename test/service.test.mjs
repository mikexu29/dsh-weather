import test from 'node:test'
import assert from 'node:assert/strict'
import { createWeatherService } from '../lib/weather-service.js'
import { parseSkScript } from '../lib/china-weather/parsers.js'
import { installFetchMock, FIXED_NOW, fixtures, fastGuard } from './helpers.mjs'

test('服务：抓取并合并 16 天报告（含第 16 天日历兜底）', async () => {
  const mock = installFetchMock()
  try {
    const service = createWeatherService({
      readConfig: () => ({ location: '101010100', showWidget: true, refreshMinutes: 10 }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    const report = await service.getReport({})

    assert.equal(report.days.length, 16)
    assert.equal(report.location.code, '101010100')
    assert.equal(report.location.name, '北京')
    assert.equal(report.source, '中国天气网')
    assert.match(report.updatedAt, /^2026-12-27T\d{2}:\d{2}:00\+08:00$/)

    const first = report.days[0]
    assert.equal(first.date, '2026-12-27')
    assert.equal(first.weekday, '周日')
    assert.equal(first.weatherText, '晴')
    assert.equal(first.tempMax, 3) // 7 天页今天缺高温，由日历补
    assert.equal(first.tempMin, -5)
    assert.equal(first.windDirection, '北风')
    assert.equal(first.windLevel, '3-4级')

    const second = report.days[1]
    assert.equal(second.date, '2026-12-28')
    assert.equal(second.tempMax, 3)
    assert.equal(second.tempMin, -6)
    assert.equal(second.weatherText, '晴')

    const day15 = report.days[14]
    assert.equal(day15.date, '2027-01-10')
    assert.equal(day15.weatherText, '晴')
    assert.equal(day15.tempMax, 2)
    assert.equal(day15.tempMin, -5)

    const day16 = report.days[15]
    assert.equal(day16.date, '2027-01-11')
    assert.equal(day16.weatherText, '')
    assert.equal(day16.tempMax, 3)
    assert.equal(day16.tempMin, -8)

    const sk = parseSkScript(fixtures.sk)
    assert.ok(report.current)
    assert.equal(report.current.weatherText, sk.weather)
    assert.equal(report.current.time, sk.time)
    assert.equal(report.current.humidity, 43)
    assert.equal(report.current.aqi, 42)
  } finally {
    mock.restore()
  }
})

test('服务：缓存命中后不重复请求上游', async () => {
  const mock = installFetchMock()
  try {
    const service = createWeatherService({
      readConfig: () => ({ location: '101010100', showWidget: true, refreshMinutes: 10 }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    await service.getReport({})
    const callsAfterFirst = mock.calls.length
    await service.getReport({})
    assert.equal(mock.calls.length, callsAfterFirst)

    service.clearCache()
    await service.getReport({})
    assert.ok(mock.calls.length > callsAfterFirst)
  } finally {
    mock.restore()
  }
})

test('服务：城市名经城市搜索映射为 9 位代码', async () => {
  const mock = installFetchMock()
  try {
    const service = createWeatherService({
      readConfig: () => ({ location: '杭州', showWidget: true, refreshMinutes: 10 }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    const report = await service.getReport({})
    assert.equal(report.location.code, '101210101')
    assert.equal(report.location.name, '杭州')
    assert.equal(report.location.province, '浙江')
    assert.equal(report.days.length, 16)
  } finally {
    mock.restore()
  }
})

test('服务：找不到城市时给出可理解的错误', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response('([])', { status: 200 })
  try {
    const service = createWeatherService({
      readConfig: () => ({ location: '101010100', showWidget: true, refreshMinutes: 10 }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    await assert.rejects(() => service.getReport({ location: '不存在的城市xyz' }), /找不到城市/)
  } finally {
    globalThis.fetch = original
  }
})

test('服务：切换到 Open-Meteo 后返回统一结构并附带 CC BY 4.0 署名', async () => {
  const mock = installFetchMock()
  try {
    const service = createWeatherService({
      readConfig: () => ({ location: '杭州', provider: 'open-meteo', refreshMinutes: 10 }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    const report = await service.getReport({})

    assert.equal(report.provider, 'open-meteo')
    assert.match(report.source, /Open-Meteo/)
    assert.match(report.source, /CC BY 4\.0/)
    assert.equal(report.days.length, 16)
    assert.equal(report.timezone, 'Asia/Shanghai')
    assert.equal(report.updatedAt, '2026-12-27T19:30:00+08:00')
    assert.equal(report.location.name, '杭州')
    assert.equal(report.location.province, '浙江')
    assert.ok(Math.abs(report.location.latitude - 30.29365) < 0.0001)

    assert.equal(report.current.temperature, -3)
    assert.equal(report.current.weatherText, '晴')
    assert.equal(report.current.icon, '🌙')
    assert.equal(report.current.humidity, 28)
    assert.equal(report.current.aqi, null)
    assert.equal(report.current.windDirection, '西南风')
    assert.equal(report.current.windLevel, '7.7 km/h')
    assert.equal(report.current.time, '19:30')

    const first = report.days[0]
    assert.equal(first.date, '2026-12-27')
    assert.equal(first.weekday, '周日')
    assert.equal(first.weatherText, '晴间多云')
    assert.equal(first.tempMax, 0.1)
    assert.equal(first.tempMin, -11.1)
    assert.equal(first.windDirection, '西南风')
    assert.equal(first.windLevel, '7.7 km/h')
    assert.equal(first.icon, '☀️')

    assert.ok(mock.calls.some((url) => url.includes('geocoding-api.open-meteo.com/v1/search')))
    assert.ok(mock.calls.some((url) => url.includes('api.open-meteo.com/v1/forecast')))
    assert.ok(!mock.calls.some((url) => url.includes('weather.com.cn')))
  } finally {
    mock.restore()
  }
})

test('服务：数据源切换后缓存按来源隔离，不会串用旧报告', async () => {
  const mock = installFetchMock()
  try {
    let provider = 'china-weather'
    const service = createWeatherService({
      readConfig: () => ({ location: '101010100', provider, refreshMinutes: 10 }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    const china = await service.getReport({})
    assert.equal(china.provider, 'china-weather')
    const callsAfterChina = mock.calls.length

    // 中国天气网城市代码不能直接喂给 Open-Meteo；换成城市名模拟用户在设置中重新选择。
    provider = 'open-meteo'
    const open = await service.getReport({ location: '杭州' })
    assert.equal(open.provider, 'open-meteo')
    assert.ok(mock.calls.length > callsAfterChina)

    provider = 'china-weather'
    const chinaAgain = await service.getReport({})
    assert.equal(chinaAgain.provider, 'china-weather')
    assert.equal(chinaAgain.location.name, '北京')
  } finally {
    mock.restore()
  }
})

test('服务：上游失败时回退到过期缓存并标注警告', async () => {
  const mock = installFetchMock()
  try {
    let current = 1_000_000
    const service = createWeatherService({
      readConfig: () => ({ location: '101010100', showWidget: true, refreshMinutes: 10 }),
      now: FIXED_NOW,
      clock: () => current,
      guard: fastGuard(),
    })
    const fresh = await service.getReport({})
    assert.equal(fresh.warnings.length, 0)

    current += 11 * 60 * 1000
    globalThis.fetch = async () => {
      const error = new Error('network down')
      error.name = 'AbortError'
      throw error
    }
    const cached = await service.getReport({})
    assert.deepEqual(cached.days, fresh.days)
    assert.ok(cached.warnings.some((warning) => warning.includes('最近一次缓存数据')))
  } finally {
    mock.restore()
  }
})

test('服务：华氏度仅转换输出，切换单位不重新请求上游', async () => {
  const mock = installFetchMock()
  try {
    let temperatureUnit = 'fahrenheit'
    const service = createWeatherService({
      readConfig: () => ({ location: '101010100', showWidget: true, refreshMinutes: 10, temperatureUnit }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    const f = await service.getReport({})
    assert.equal(f.temperatureUnit, 'fahrenheit')
    assert.equal(f.current.temperature, 27.1)
    assert.equal(f.days[0].tempMax, 37.4)
    assert.equal(f.days[0].tempMin, 23)
    const callsAfterFirst = mock.calls.length

    temperatureUnit = 'celsius'
    const c = await service.getReport({})
    assert.equal(c.temperatureUnit, 'celsius')
    assert.equal(c.current.temperature, -2.7)
    assert.equal(c.days[0].tempMax, 3)
    assert.equal(c.days[0].tempMin, -5)
    assert.equal(mock.calls.length, callsAfterFirst, '仅切换显示单位不应触发上游请求')
  } finally {
    mock.restore()
  }
})
