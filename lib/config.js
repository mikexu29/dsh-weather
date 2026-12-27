/**
 * 插件配置（Schemastery）。
 *
 * Schemastery 与 Cosmokit 以 MIT 许可源码随插件打包在 lib/vendor/ 下，并使用
 * 相对路径导入，避免本地目录插件在 DSH 重启时从源码目录向上查找
 * `@deepseek-ai/schemastery` 而触发 ERR_MODULE_NOT_FOUND。
 * 导出的仍是 DSH 识别的原生 Schemastery Config，设置页与 configForms 正常工作。
 */
import Schema from './vendor/schemastery.mjs'

export const Config = Schema.object({
  location: Schema.string()
    .default('auto')
    .description('默认位置：auto 表示按公网 IP 自动定位；也可以填写城市名、9 位中国天气网城市代码或“纬度,经度”')
    .volatile(),
  provider: Schema.union([Schema.const('china-weather'), Schema.const('open-meteo')])
    .default('china-weather')
    .description('天气数据源：china-weather 中国天气网；open-meteo Open-Meteo（CC BY 4.0）')
    .volatile(),
  temperatureUnit: Schema.union([Schema.const('celsius'), Schema.const('fahrenheit')])
    .default('celsius')
    .description('温度显示单位：celsius 摄氏度（℃）；fahrenheit 华氏度（℉）')
    .volatile(),
  showWidget: Schema.boolean()
    .default(true)
    .description('是否在 DSH 左下角显示常驻天气组件')
    .volatile(),
  refreshMinutes: Schema.number()
    .min(1)
    .max(120)
    .default(10)
    .description('天气数据刷新间隔（分钟），范围 1–120')
    .volatile(),
})

/** 读取一个字段：volatile 字段是带 get() 的引用，普通字段是值本身。 */
export function readField(value, fallback) {
  if (value && typeof value === 'object' && typeof value.get === 'function') {
    const current = value.get()
    return current === undefined || current === null || current === '' ? fallback : current
  }
  return value === undefined || value === null || value === '' ? fallback : value
}
