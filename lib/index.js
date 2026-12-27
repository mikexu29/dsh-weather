/**
 * dsh-weather — DeepSeek Harness 天气插件（Host 入口）。
 *
 *   · 工具 `weather`：自然语言查询，返回结构化报告 + 对话卡片元数据
 *   · 命令 `/weather`：返回一个完整的小组件代码块
 *   · HTTP 接口：给左下角常驻天气组件与设置页城市搜索提供数据
 *
 * 数据来源：中国天气网（weather.com.cn）或 Open-Meteo（CC BY 4.0），由设置决定。
 */
import { Config, readField } from './config.js'
import { searchCities } from './china-weather/cities.js'
import { searchOpenMeteoPlaces } from './open-meteo.js'
import { renderReport, renderWidgetBlock } from './format.js'
import { createWeatherService, normalizeProvider } from './weather-service.js'
import { createUpstreamGuard } from './upstream-guard.js'
import { normalizeTemperatureUnit } from './units.js'

export { Config }
export const name = 'dsh-weather'
export const inject = ['tools']

const TOOL_DESCRIPTION = [
  'Get the current weather and daily forecast (1–16 days, today included) for a location, using China Weather Network (中国天气网, weather.com.cn) or Open-Meteo, as selected in the user configuration.',
  'Call this for any weather, temperature, rain/snow, wind, or forecast question.',
  'Omit `location` to use the configured default location (IP-based auto-location by default).',
  'The result carries structured data plus an already formatted Chinese report; summarize today and notable days instead of repeating every row.',
].join(' ')

/** 每次调用都重新读取 volatile 配置，设置页改完立即生效。 */
function currentSettings(config) {
  const source = config && typeof config === 'object' ? config : {}
  const minutes = Number(readField(source.refreshMinutes, 10))
  return {
    location: String(readField(source.location, 'auto')).trim() || 'auto',
    provider: normalizeProvider(readField(source.provider, 'china-weather')),
    temperatureUnit: normalizeTemperatureUnit(readField(source.temperatureUnit, 'celsius')),
    showWidget: readField(source.showWidget, true) !== false,
    refreshMinutes: Math.min(120, Math.max(1, Math.round(Number.isFinite(minutes) ? minutes : 10))),
  }
}

function sendJson(response, status, payload) {
  if (response.writableEnded) return
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}

function clampDays(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 16
  return Math.min(16, Math.max(1, Math.round(number)))
}

/**
 * 注册工具、命令、HTTP 接口与配置。
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {object} [config]
 */
export function apply(ctx, config, deps = {}) {
  const guard = deps.guard ?? createUpstreamGuard()
  const service = createWeatherService({ readConfig: () => currentSettings(config), guard })

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'weather',
        description: TOOL_DESCRIPTION,
        timeoutMs: 45000,
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            location: {
              type: 'string',
              description: 'City name (e.g. "杭州", "上海", "Tokyo"), 9-digit China Weather Network city code, or "latitude,longitude". Omit to use the configured default location.',
            },
            days: {
              type: 'integer',
              description: 'Number of days to return, today included: 1–16. Default 16 (today + next 15 days).',
            },
          },
        },
        output: {
          schema: { type: 'object', description: 'Weather report: location, current conditions, daily rows, provider and source attribution.' },
          render: (_args, value) => [{ type: 'text', text: renderReport(value) }],
          presentationMeta: (_args, value) => value,
        },
        async execute(args, exec) {
          const settings = currentSettings(config)
          const report = await service.getReport({
            location: typeof args?.location === 'string' && args.location.trim() ? args.location : settings.location,
            signal: exec?.signal,
          })
          const wanted = clampDays(args?.days ?? 16)
          return { ...report, days: report.days.slice(0, wanted) }
        },
      }),
    'dsh-weather: weather tool',
  )

  ctx.inject(['commands'], (commandsCtx) => {
    commandsCtx.effect(
      () =>
        commandsCtx.commands.register({
          name: 'weather',
          description: '查看今日及未来 15 天天气，返回小组件代码块（数据源可在 设置 → 天气 中选择）',
          input: { hint: '[城市名，留空使用默认位置]' },
          handler: async ({ rawInput, signal }) => {
            const settings = currentSettings(config)
            try {
              const report = await service.getReport({
                location: String(rawInput ?? '').trim() || settings.location,
                signal,
              })
              return { kind: 'success', text: renderWidgetBlock(report) }
            } catch (error) {
              return { kind: 'error', text: `天气查询失败：${error?.message ?? error}` }
            }
          },
        }),
      'dsh-weather: /weather command',
    )
  })

  ctx.inject(['webServer'], (hostCtx) => {
    hostCtx.effect(
      () => {
        const widgetDispose = hostCtx.webServer.register({
          kind: 'exact',
          path: '/dsh-weather/api/widget',
          handler: async (request, response) => {
            const controller = new AbortController()
            const timer = setTimeout(() => controller.abort(), 25000)
            try {
              const settings = currentSettings(config)
              const report = await service.getReport({ location: settings.location, signal: controller.signal })
              sendJson(response, 200, {
                ok: true,
                data: report,
                refreshMinutes: settings.refreshMinutes,
                provider: settings.provider,
                temperatureUnit: settings.temperatureUnit,
              })
            } catch (error) {
              sendJson(response, 502, { ok: false, error: String(error?.message ?? error) })
            } finally {
              clearTimeout(timer)
            }
          },
        })

        const citiesDispose = hostCtx.webServer.register({
          kind: 'exact',
          path: '/dsh-weather/api/cities',
          handler: async (request, response) => {
            try {
              const url = new URL(request.url ?? '/', 'http://localhost')
              const query = (url.searchParams.get('q') ?? '').trim()
              if (!query) return sendJson(response, 200, { ok: true, cities: [] })
              if (query.length > 40) return sendJson(response, 400, { ok: false, error: '查询词过长' })
              const settings = currentSettings(config)
              const cities =
                settings.provider === 'open-meteo'
                  ? await searchOpenMeteoPlaces(query, { limit: 10, guard })
                  : await searchCities(query, { limit: 10, guard })
              sendJson(response, 200, { ok: true, cities, provider: settings.provider })
            } catch (error) {
              sendJson(response, 502, { ok: false, error: String(error?.message ?? error) })
            }
          },
        })

        return () => {
          widgetDispose?.()
          citiesDispose?.()
        }
      },
      'dsh-weather: http api',
    )
  })

  // 设置页由客户端插件提供，抑制自动生成的配置表单。
  ctx.inject(['settings'], (settingsCtx) => {
    try {
      settingsCtx.settings.configure({ auto: false }, ctx.fiber)
    } catch {
      // 旧版本没有 configure 时忽略
    }
  })
}
