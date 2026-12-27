/**
 * 温度单位与报告转换。
 * 上游数据始终以摄氏度保存/缓存，仅在输出时按用户设置转换，切换单位不会重新请求上游。
 */

export const TEMPERATURE_UNITS = ['celsius', 'fahrenheit']

/** 归一化单位设置，未知值回退摄氏度。 */
export function normalizeTemperatureUnit(value) {
  return String(value ?? '').trim().toLowerCase() === 'fahrenheit' ? 'fahrenheit' : 'celsius'
}

/** 显示符号：℃ / ℉。 */
export function temperatureSymbol(unit) {
  return normalizeTemperatureUnit(unit) === 'fahrenheit' ? '℉' : '℃'
}

function numeric(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** 摄氏 → 目标单位；华氏保留 1 位小数。 */
export function convertTemperature(value, unit) {
  const number = numeric(value)
  if (number === null) return null
  if (normalizeTemperatureUnit(unit) !== 'fahrenheit') return number
  return Math.round((number * 9 / 5 + 32) * 10) / 10
}

/**
 * 返回一份转换后的报告副本，并带上 temperatureUnit 字段。
 * @param {object} report
 * @param {'celsius' | 'fahrenheit'} unit
 */
export function convertReportTemperature(report, unit) {
  const normalized = normalizeTemperatureUnit(unit)
  const result = {
    ...report,
    temperatureUnit: normalized,
  }

  if (report.current && typeof report.current === 'object') {
    result.current = { ...report.current, temperature: convertTemperature(report.current.temperature, normalized) }
    if (Object.hasOwn(report.current, 'apparentTemperature')) {
      result.current.apparentTemperature = convertTemperature(report.current.apparentTemperature, normalized)
    }
  }

  if (Array.isArray(report.days)) {
    result.days = report.days.map((day) => ({
      ...day,
      tempMax: convertTemperature(day.tempMax, normalized),
      tempMin: convertTemperature(day.tempMin, normalized),
    }))
  }

  return result
}
