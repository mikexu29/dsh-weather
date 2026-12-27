import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseSevenDayHtml,
  parseFifteenDayHtml,
  parseSkScript,
  parseCalendarScript,
  parseOneDayHtml,
} from '../lib/china-weather/parsers.js'
import { parseSearchPayload, normalizeCityQuery, pickCity } from '../lib/china-weather/cities.js'
import { fixtures } from './helpers.mjs'

test('7 天预报页：解析出 7 条，含今天与明天', () => {
  const items = parseSevenDayHtml(fixtures.seven)
  assert.equal(items.length, 7)
  assert.deepEqual(
    { dayNumber: items[0].dayNumber, weatherText: items[0].weatherText, tempMax: items[0].tempMax, tempMin: items[0].tempMin },
    { dayNumber: 27, weatherText: '晴', tempMax: null, tempMin: -5 },
  )
  assert.equal(items[1].dayNumber, 28)
  assert.equal(items[1].weatherText, '晴')
  assert.equal(items[1].tempMax, 3)
  assert.equal(items[1].tempMin, -6)
  assert.equal(items[1].windDirection, '东北风转西南风')
  assert.equal(items[1].windLevel, '<3级')
})

test('15 天预报页：解析出第 8–15 天共 8 条', () => {
  const items = parseFifteenDayHtml(fixtures.fifteen)
  assert.equal(items.length, 8)
  assert.equal(items[0].dayNumber, 3)
  assert.equal(items[0].weatherText, '晴转阴')
  assert.equal(items[0].tempMax, 4)
  assert.equal(items[0].tempMin, -7)
  assert.equal(items[0].windDirection, '西南风转北风')
  assert.equal(items[0].windLevel, '<3级')
  assert.equal(items[7].dayNumber, 10)
})

test('实时天气脚本：解析 dataSK', () => {
  const sk = parseSkScript(fixtures.sk)
  assert.equal(sk.city, '101010100')
  assert.equal(sk.cityname, '北京')
  assert.equal(sk.weather, '晴')
  assert.equal(typeof sk.temp, 'string')
  assert.match(sk.time, /^\d{1,2}:\d{2}$/)
})

test('日历脚本：解析 fc40，支持第 16 天温度', () => {
  const rows = parseCalendarScript(`var fc40 = ${fixtures.calendar};`)
  assert.ok(rows.length >= 40)
  const day16 = rows.find((row) => row.date === '20270111')
  assert.deepEqual(day16.max, '3')
  assert.deepEqual(day16.min, '-8')
  assert.equal(day16.w1, '')
  const today = rows.find((row) => row.date === '20261227')
  assert.equal(today.max, '3')
  assert.equal(today.min, '-5')
})

test('1 天页 hidden_title 解析今日高低温与更新时间', () => {
  const one = parseOneDayHtml(fixtures.oneday)
  assert.equal(typeof one.tempMin, 'number')
  assert.equal(typeof one.tempMax, 'number')
  assert.ok(one.tempMin <= one.tempMax)
  assert.match(one.updateTime, /^\d{1,2}:\d{2}$/)
})

test('城市搜索：解析 9 位代码、去重、挑选最匹配项', () => {
  const rows = parseSearchPayload(fixtures.search)
  assert.ok(rows.length > 0)
  for (const row of rows) assert.match(row.code, /^\d{9}$/)
  const byCode = new Set(rows.map((row) => row.code))
  assert.equal(byCode.size, rows.length)
  const hangzhou = rows.find((row) => row.name === '杭州')
  assert.ok(hangzhou, '应包含杭州')
  assert.equal(pickCity('杭州', rows).code, hangzhou.code)
  assert.equal(normalizeCityQuery('北京市'), '北京')
  assert.equal(normalizeCityQuery('海淀区'), '海淀')
  assert.equal(normalizeCityQuery('东京'), '东京')
  assert.deepEqual(parseSearchPayload('([])'), [])
  assert.deepEqual(parseSearchPayload('([{"ref":"abc"}])'), [])
})
