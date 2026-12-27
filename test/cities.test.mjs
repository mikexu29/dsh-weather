import test from 'node:test'
import assert from 'node:assert/strict'
import { searchCities, clearCityCache } from '../lib/china-weather/cities.js'
import { installFetchMock } from './helpers.mjs'

test('城市搜索：同一关键词的并发请求只访问一次上游', async () => {
  clearCityCache()
  const mock = installFetchMock()
  try {
    const lists = await Promise.all(Array.from({ length: 12 }, () => searchCities('杭州', { limit: 10 })))
    for (const rows of lists) assert.ok(rows.some((city) => city.name === '杭州'))
    const calls = mock.calls.filter((url) => url.includes('toy1.weather.com.cn/search'))
    assert.equal(calls.length, 1, `并发 12 次应只请求一次，实际 ${calls.length} 次`)
  } finally {
    mock.restore()
    clearCityCache()
  }
})
