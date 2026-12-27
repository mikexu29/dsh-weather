import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { installFetchMock, fastGuard } from './helpers.mjs'

const plugin = await import('../lib/index.js')

function createContext() {
  const toolRegistrations = []
  const commandRegistrations = []
  const routes = []
  const settingsCalls = []

  const ctx = {
    fiber: { id: 'test-fiber' },
    effect(fn) {
      return fn()
    },
    inject(deps, callback) {
      if (deps[0] === 'commands') {
        callback({
          effect: (fn) => fn(),
          commands: { register(definition) { commandRegistrations.push(definition); return () => {} } },
        })
      } else if (deps[0] === 'webServer') {
        callback({
          effect: (fn) => fn(),
          webServer: { register(route) { routes.push(route); return () => {} } },
        })
      } else if (deps[0] === 'settings') {
        callback({ settings: { configure(policy, fiber) { settingsCalls.push({ policy, fiber }) } } })
      } else {
        throw new Error(`unexpected inject: ${deps.join(',')}`)
      }
    },
    tools: {
      register(definition) {
        toolRegistrations.push(definition)
        return () => {}
      },
    },
  }
  return { ctx, toolRegistrations, commandRegistrations, routes, settingsCalls }
}

function createResponse() {
  return {
    statusCode: 0,
    headers: null,
    body: '',
    writableEnded: false,
    writeHead(status, headers) {
      this.statusCode = status
      this.headers = headers
    },
    end(body) {
      this.body = body ?? ''
      this.writableEnded = true
    },
  }
}

test('Host 插件：导出结构、工具、命令与 HTTP 接口', async () => {
  const mock = installFetchMock()
  try {
    assert.equal(plugin.name, 'dsh-weather')
    assert.deepEqual(plugin.inject, ['tools'])
    assert.equal(typeof plugin.apply, 'function')
    assert.ok(plugin.Config, '应导出 Config')
    assert.equal(plugin.Config.meta !== undefined, true)
    assert.equal(Reflect.get(plugin.Config, Symbol.for('schemastery')), true)
    const parsed = plugin.Config({
      location: '101010100',
      showWidget: true,
      refreshMinutes: 10,
      provider: 'open-meteo',
      temperatureUnit: 'fahrenheit',
    })
    assert.equal(parsed.location.get(), '101010100')
    assert.equal(parsed.showWidget.get(), true)
    assert.equal(parsed.refreshMinutes.get(), 10)
    assert.equal(parsed.provider.get(), 'open-meteo')
    assert.equal(parsed.temperatureUnit.get(), 'fahrenheit')
    assert.equal(plugin.Config({}).provider.get(), 'china-weather')
    assert.equal(plugin.Config({}).temperatureUnit.get(), 'celsius')

    const configSource = fs.readFileSync(new URL('../lib/config.js', import.meta.url), 'utf8')
    assert.ok(configSource.includes("from './vendor/schemastery.mjs'"))
    assert.ok(!/from\s+['"]@deepseek-ai\/schemastery['"]/.test(configSource), '不能直接导入宿主的 schemastery 包')

    const { ctx, toolRegistrations, commandRegistrations, routes, settingsCalls } = createContext()
    const config = { location: '101010100', showWidget: true, refreshMinutes: 10 }
    plugin.apply(ctx, config, { guard: fastGuard() })

    assert.equal(toolRegistrations.length, 1)
    assert.equal(commandRegistrations.length, 1)
    assert.equal(routes.length, 2)
    assert.deepEqual(settingsCalls.map((call) => call.policy), [{ auto: false }])

    const tool = toolRegistrations[0]
    assert.equal(tool.name, 'weather')
    assert.equal(tool.parameters.type, 'object')
    assert.ok(tool.parameters.properties.location)
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(typeof tool.output.presentationMeta, 'function')

    const report = await tool.execute({}, { signal: undefined })
    assert.equal(report.days.length, 16)
    assert.equal(report.location.name, '北京')
    const meta = tool.output.presentationMeta({}, report)
    assert.deepEqual(meta.location.code, report.location.code)
    const blocks = tool.output.render({}, report)
    assert.equal(blocks[0].type, 'text')
    assert.ok(blocks[0].text.includes('中国天气网'))
    assert.ok(blocks[0].text.includes('未来 15 天'))

    const limited = await tool.execute({ days: 3 }, {})
    assert.equal(limited.days.length, 3)

    config.provider = 'open-meteo'
    const open = await tool.execute({ location: '杭州' }, {})
    assert.equal(open.provider, 'open-meteo')
    assert.match(open.source, /CC BY 4\.0/)
    assert.equal(open.days.length, 16)
    config.provider = 'china-weather'

    const command = commandRegistrations[0]
    assert.equal(command.name, 'weather')
    const result = await command.handler({ rawInput: '', signal: undefined })
    assert.equal(result.kind, 'success')
    assert.ok(result.text.includes('╭'))
    assert.ok(result.text.includes('中国天气网'))
    assert.ok(result.text.includes('未来 15 天'))

    const widgetRoute = routes.find((route) => route.path === '/dsh-weather/api/widget')
    const citiesRoute = routes.find((route) => route.path === '/dsh-weather/api/cities')
    assert.equal(widgetRoute.kind, 'exact')
    assert.equal(citiesRoute.kind, 'exact')

    const widgetResponse = createResponse()
    await widgetRoute.handler({ url: '/dsh-weather/api/widget', method: 'GET' }, widgetResponse)
    assert.equal(widgetResponse.statusCode, 200)
    const widgetPayload = JSON.parse(widgetResponse.body)
    assert.equal(widgetPayload.ok, true)
    assert.equal(widgetPayload.data.days.length, 16)
    assert.equal(widgetPayload.refreshMinutes, 10)
    assert.equal(widgetPayload.provider, 'china-weather')
    assert.equal(widgetPayload.temperatureUnit, 'celsius')
    assert.equal(widgetPayload.data.temperatureUnit, 'celsius')

    const citiesResponse = createResponse()
    await citiesRoute.handler({ url: `/dsh-weather/api/cities?q=${encodeURIComponent('杭州')}`, method: 'GET' }, citiesResponse)
    assert.equal(citiesResponse.statusCode, 200)
    const citiesPayload = JSON.parse(citiesResponse.body)
    assert.equal(citiesPayload.ok, true)
    assert.ok(citiesPayload.cities.some((city) => city.code === '101210101' && city.name === '杭州'))

    const emptyQueryResponse = createResponse()
    await citiesRoute.handler({ url: '/dsh-weather/api/cities?q=', method: 'GET' }, emptyQueryResponse)
    assert.deepEqual(JSON.parse(emptyQueryResponse.body).cities, [])

    config.provider = 'open-meteo'
    const openCitiesResponse = createResponse()
    await citiesRoute.handler({ url: `/dsh-weather/api/cities?q=${encodeURIComponent('杭州')}`, method: 'GET' }, openCitiesResponse)
    assert.equal(openCitiesResponse.statusCode, 200)
    const openCitiesPayload = JSON.parse(openCitiesResponse.body)
    assert.equal(openCitiesPayload.ok, true)
    assert.equal(openCitiesPayload.provider, 'open-meteo')
    assert.equal(openCitiesPayload.cities[0].name, '杭州')
    assert.match(openCitiesPayload.cities[0].code, /^30\.\d+,120\.\d+$/)
    config.provider = 'china-weather'
  } finally {
    mock.restore()
  }
})
