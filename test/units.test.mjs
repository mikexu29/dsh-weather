import test from 'node:test'
import assert from 'node:assert/strict'
import {
  convertReportTemperature,
  convertTemperature,
  normalizeTemperatureUnit,
  temperatureSymbol,
} from '../lib/units.js'

test('温度单位：归一化与显示符号', () => {
  assert.equal(normalizeTemperatureUnit('fahrenheit'), 'fahrenheit')
  assert.equal(normalizeTemperatureUnit('Fahrenheit'), 'fahrenheit')
  assert.equal(normalizeTemperatureUnit('celsius'), 'celsius')
  assert.equal(normalizeTemperatureUnit('unknown'), 'celsius')
  assert.equal(normalizeTemperatureUnit(undefined), 'celsius')
  assert.equal(temperatureSymbol('celsius'), '℃')
  assert.equal(temperatureSymbol('fahrenheit'), '℉')
})

test('温度单位：摄氏转华氏并保留合理精度', () => {
  assert.equal(convertTemperature(0, 'celsius'), 0)
  assert.equal(convertTemperature(0, 'fahrenheit'), 32)
  assert.equal(convertTemperature(-2.7, 'fahrenheit'), 27.1)
  assert.equal(convertTemperature(100, 'fahrenheit'), 212)
  assert.equal(convertTemperature(-40, 'fahrenheit'), -40)
  assert.equal(convertTemperature(null, 'fahrenheit'), null)
  assert.equal(convertTemperature(undefined, 'fahrenheit'), null)
})

test('报告转换：当前、体感与逐日温度一起转换，原对象不被修改', () => {
  const raw = {
    current: { temperature: -2.7, apparentTemperature: -7.8, weatherText: '晴' },
    days: [
      { date: '2026-12-27', tempMax: 3, tempMin: -5 },
      { date: '2026-12-28', tempMax: null, tempMin: 0 },
    ],
  }
  const f = convertReportTemperature(raw, 'fahrenheit')
  assert.equal(f.temperatureUnit, 'fahrenheit')
  assert.equal(f.current.temperature, 27.1)
  assert.equal(f.current.apparentTemperature, 18)
  assert.equal(f.days[0].tempMax, 37.4)
  assert.equal(f.days[0].tempMin, 23)
  assert.equal(f.days[1].tempMax, null)
  assert.equal(f.days[1].tempMin, 32)
  assert.equal(raw.current.temperature, -2.7, '原报告（缓存）必须保持摄氏')
  assert.equal(raw.days[0].tempMax, 3)

  const c = convertReportTemperature(raw, 'celsius')
  assert.equal(c.temperatureUnit, 'celsius')
  assert.equal(c.current.temperature, -2.7)
  assert.equal(c.days[0].tempMin, -5)
})
