import test from 'node:test'
import assert from 'node:assert/strict'
import { createWeatherService } from '../lib/weather-service.js'
import { renderReport, renderWidgetBlock } from '../lib/format.js'
import { displayWidth } from '../lib/util.js'
import { installFetchMock, FIXED_NOW, fastGuard } from './helpers.mjs'

async function makeReport(provider = 'china-weather', temperatureUnit = 'celsius') {
  const mock = installFetchMock()
  try {
    const service = createWeatherService({
      readConfig: () => ({
        location: provider === 'open-meteo' ? '杭州' : '101010100',
        provider,
        temperatureUnit,
        showWidget: true,
        refreshMinutes: 10,
      }),
      now: FIXED_NOW,
      guard: fastGuard(),
    })
    return await service.getReport({})
  } finally {
    mock.restore()
  }
}

test('小组件代码块：边框对齐、包含今日与未来 15 天行', async () => {
  const report = await makeReport()
  const block = renderWidgetBlock(report)
  const lines = block.split('\n')

  assert.ok(lines[0].startsWith('╭'))
  assert.ok(lines[lines.length - 1].startsWith('╰'))
  const widths = lines.map((line) => displayWidth(line))
  assert.equal(new Set(widths).size, 1, `所有行显示宽度应一致：${[...new Set(widths)].join(',')}`)

  assert.ok(block.includes('现在'))
  assert.ok(block.includes('今日'))
  assert.ok(block.includes('未来 15 天'))
  assert.ok(block.includes('12-28'))
  assert.ok(block.includes('01-11'))
  assert.ok(block.includes('明天 · 12-28'))
  assert.ok(block.includes('后天 · 12-29'))
  assert.ok(block.includes('其余 12 天'))
  for (const day of report.days.slice(1)) {
    assert.ok(block.includes(day.date.slice(5)), `应包含 ${day.date} 的预报`)
  }
  const dayRows = lines.filter((line) => /^│ \d{2}-\d{2} /.test(line))
  assert.equal(dayRows.length, 12, '前 3 天用三列小卡片，其余 12 天用逐日表格')
  assert.ok(block.includes('数据来源：中国天气网'))
  assert.ok(block.includes('仅供教学与研究使用，不构成法定天气预报或预警'))
})

test('给模型看的文本报告：结构完整、来源正确', async () => {
  const report = await makeReport()
  const text = renderReport(report)
  assert.ok(text.includes('📍 北京'))
  assert.ok(text.includes('更新时间'))
  assert.ok(text.includes('现在'))
  assert.ok(text.includes('今日'))
  assert.ok(text.includes('未来 15 天'))
  assert.ok(text.includes('数据来源：中国天气网'))
  assert.ok(text.includes('免责声明'))
  assert.ok(!text.includes('NaN'))
  assert.ok(!text.includes('undefined'))
})

test('Open-Meteo 代码块：同样对齐，保留 CC BY 4.0 署名与免责声明', async () => {
  const report = await makeReport('open-meteo')
  const block = renderWidgetBlock(report)
  const lines = block.split('\n')
  const widths = new Set(lines.map((line) => displayWidth(line)))
  assert.equal(widths.size, 1, `所有行显示宽度应一致：${[...widths].join(',')}`)
  assert.ok(block.includes('Open-Meteo（CC BY 4.0）'))
  assert.ok(block.includes('open-meteo.com'))
  assert.ok(block.includes('仅供教学与研究使用，不构成法定天气预报或预警'))
  assert.ok(block.includes('12-27'))
  assert.ok(block.includes('01-11'))
  assert.ok(!block.includes('NaN'))
  assert.ok(!block.includes('undefined'))
})

test('华氏度：/weather 代码块与工具报告使用 ℉，边框仍对齐', async () => {
  const report = await makeReport('china-weather', 'fahrenheit')
  assert.equal(report.temperatureUnit, 'fahrenheit')
  const block = renderWidgetBlock(report)
  const lines = block.split('\n')
  const widths = new Set(lines.map((line) => displayWidth(line)))
  assert.equal(widths.size, 1, `所有行显示宽度应一致：${[...widths].join(',')}`)
  assert.ok(block.includes('℉'))
  assert.ok(!block.includes('℃'))
  assert.ok(block.includes('27.1℉'), '当前温度 -2.7℃ 应显示为 27.1℉')
  assert.ok(block.includes('37.4℉'), '今日最高 3℃ 应显示为 37.4℉')
  assert.ok(!block.includes('…'), '逐日温度不应被截断')

  const text = renderReport(report)
  assert.ok(text.includes('27.1℉'))
  assert.ok(text.includes('37.4℉'))
  assert.ok(!text.includes('℃'))
})
