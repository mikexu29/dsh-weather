import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const here = import.meta.dirname

/* ---- 极简 React 桩：createElement 只记录树，不渲染 DOM ---- */
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } }
  },
  useState(value) {
    return [typeof value === 'function' ? value() : value, () => {}]
  },
  useEffect() {},
  useMemo(factory) {
    return factory()
  },
  useCallback(fn) {
    return fn
  },
  useRef(value) {
    return { current: value }
  },
}

const requireMock = (specifier) => {
  if (specifier === 'react') return React
  throw new Error(`unexpected require: ${specifier}`)
}

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(entry) {
      captured = entry
    },
  },
}

await import(pathToFileURL(path.join(here, '..', 'client', 'client.js')).href)
assert.ok(captured, 'bundle 应调用 __ModuleLoader__.load')
assert.equal(captured.id, 'dsh-weather')
const clientPlugin = captured.factory(requireMock)
assert.equal(clientPlugin.name, 'dsh-weather')
assert.deepEqual(clientPlugin.inject, ['slots'])
assert.equal(typeof clientPlugin.apply, 'function')

const form = {
  getSnapshot: () => ({ status: 'ready', value: { location: '101010100', showWidget: true, refreshMinutes: 10, provider: 'open-meteo', temperatureUnit: 'fahrenheit' }, writable: true }),
  subscribe: () => () => {},
  set: async () => true,
}

const registrations = []
const slots = {
  inject(_name, callback) {
    callback()
  },
  register(options, Component) {
    registrations.push({ options, Component })
    return () => {}
  },
}

const ctx = {
  slots,
  inject(deps, callback) {
    assert.deepEqual(deps, ['configForms'])
    callback({ slots, configForms: { get: () => form } })
  },
}

clientPlugin.apply(ctx)

const byName = (name) => registrations.find((row) => row.options.name === name)
assert.equal(registrations.length, 5, '应注册 5 个 slot 贡献')
assert.equal(byName('tool.call.toolview').options.key, 'weather')
assert.equal(byName('conversation.chat.commandview').options.key, 'weather')
const widgetReg = registrations.find((row) => row.options.name === 'sidebar.footer.action')
assert.equal(widgetReg.options.id, 'dsh-weather-widget')
assert.equal(widgetReg.options.order, 60)
const sectionReg = registrations.find((row) => row.options.name === 'settings.section')
assert.equal(sectionReg.options.id, 'weather')
assert.equal(byName('settings.section.icon').options.id, 'weather')
assert.equal(widgetReg.Component.length, 1)
assert.equal(sectionReg.Component.length, 1)

const sampleDays = Array.from({ length: 16 }, (_, index) => {
  const date = new Date(Date.UTC(2026, 11, 27 + index)).toISOString().slice(0, 10)
  return {
    date,
    weekday: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(`${date}T00:00:00Z`).getUTCDay()],
    weatherText: index === 0 ? '晴' : index % 4 === 0 ? '多云' : '晴',
    icon: index === 0 ? '☀️' : '⛅',
    tempMax: 3 + (index % 5),
    tempMin: -5 - (index % 3),
    windDirection: '北风',
    windLevel: '3-4级',
  }
})

const report = {
  location: { name: '北京', province: '北京', code: '101010100', source: 'config' },
  current: {
    temperature: -2.7,
    weatherText: '晴',
    icon: '🌙',
    humidity: 43,
    windDirection: '西风',
    windLevel: '1级',
    aqi: 42,
    precipitation: 0,
    time: '18:50',
    date: '12月27日(星期日)',
    isNight: true,
  },
  days: sampleDays,
  updatedAt: '2026-12-27T18:50:00+08:00',
  timezone: 'Asia/Shanghai',
  source: '中国天气网',
  sourceUrl: 'https://www.weather.com.cn/weather/101010100.shtml',
  fetchedAt: '2026-12-27T10:50:00.000Z',
  warnings: [],
}

function walkStrings(node, out) {
  if (node === null || node === undefined) return
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return
  }
  if (Array.isArray(node)) {
    for (const item of node) walkStrings(item, out)
    return
  }
  if (typeof node === 'object') {
    for (const value of Object.values(node.props ?? {})) {
      if (value === node) continue
      if (typeof value === 'string' || typeof value === 'number' || Array.isArray(value) || (value && typeof value === 'object')) walkStrings(value, out)
    }
  }
}

function findNode(node, predicate) {
  if (node === null || node === undefined) return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNode(item, predicate)
      if (found) return found
    }
    return null
  }
  if (typeof node !== 'object') return null
  if (predicate(node)) return node
  return findNode(node.props?.children, predicate)
}

/** 极简 React 桩不会执行函数组件；这里递归调用函数组件，便于断言最终元素树。 */
function resolveElements(node) {
  if (node === null || node === undefined) return node
  if (Array.isArray(node)) return node.map(resolveElements)
  if (typeof node !== 'object') return node
  if (typeof node.type === 'function') return resolveElements(node.type(node.props))
  if (node.props && Object.hasOwn(node.props, 'children')) {
    return { ...node, props: { ...node.props, children: resolveElements(node.props.children) } }
  }
  return node
}

/** 模拟已加载到报告的 WeatherWidget；hook 调用顺序与真实组件一致。 */
function renderReadyWidget(expanded, reportValue = report) {
  const original = React.useState
  let call = 0
  React.useState = (initial) => {
    call += 1
    if (call === 1) return [form.getSnapshot(), () => {}]
    if (call === 2) return [{ status: 'ready', report: reportValue, error: null }, () => {}]
    if (call === 3) return [0, () => {}]
    if (call === 4) return [expanded, () => {}]
    return original(initial)
  }
  try {
    return widgetReg.Component({ forms: { get: () => form }, wide: true })
  } finally {
    React.useState = original
  }
}

test('客户端 bundle：注册 5 个 slot 贡献', () => {
  assert.equal(registrations.length, 5)
})

test('工具卡片：渲染报告数据且无 NaN/undefined', () => {
  const card = byName('tool.call.toolview').Component({ phase: 'result', block: { kind: 'result', meta: report, content: [{ type: 'text', text: 'x' }] } })
  assert.equal(card.type, 'div')
  const strings = []
  walkStrings(card.props.children, strings)
  const joined = strings.join('\n')
  assert.ok(joined.includes('北京'))
  assert.ok(joined.includes('中国天气网'))
  assert.ok(!joined.includes('NaN'))
  assert.ok(!joined.includes('undefined'))
  assert.ok(byName('tool.call.toolview').Component({ phase: 'preparing', block: { argsRaw: '{}' } }))
  assert.ok(byName('tool.call.toolview').Component({ phase: 'result', block: { kind: 'result', isError: true, content: [{ type: 'text', text: '失败' }] } }))
})

test('/weather 命令视图：渲染小组件代码块', () => {
  const view = byName('conversation.chat.commandview').Component({ node: { outcome: { kind: 'success', text: '╭─╮\n│ ok │\n╰─╯' } } })
  assert.equal(view.type, 'div')
  const strings = []
  walkStrings(view.props.children, strings)
  assert.ok(strings.some((text) => text.includes('╭─╮')))
  assert.ok(strings.some((text) => text.includes('小组件代码块')))
  assert.ok(byName('conversation.chat.commandview').Component({ node: { outcome: null } }))
})

test('左下角天气组件与设置页可以构造元素树', () => {
  const forms = { get: () => form }
  const widget = widgetReg.Component({ forms, wide: true })
  assert.equal(widget.type, 'div')
  assert.ok(widget.props.className.includes('dshwx-widget-root'))
  assert.equal(widgetReg.Component({ forms, wide: false }), null, '侧边栏收起时不渲染（不占用动作位）')
  const section = sectionReg.Component({ forms, close: () => {} })
  assert.equal(section.type, 'div')
  assert.ok(section.props.className.includes('dshwx-section'))
  const sectionStrings = []
  walkStrings(section.props.children, sectionStrings)
  const sectionText = sectionStrings.join('\n')
  assert.ok(sectionText.includes('天气数据源'))
  assert.ok(sectionText.includes('温度单位'))
  assert.ok(sectionText.includes('华氏度（℉）'))
  assert.ok(sectionText.includes('Open-Meteo'))
  assert.ok(sectionText.includes('CC BY 4.0'))
  assert.ok(sectionText.includes('仅供教学、学习与研究目的使用'))
  assert.ok(sectionText.includes('原权属人'))
  assert.equal(byName('settings.section.icon').Component({ size: 16 }).type, 'svg')
})

test('左下角组件：默认一行显示地点、天气与温度，点击后展开完整详情', () => {
  const collapsed = resolveElements(renderReadyWidget(false))
  const summary = findNode(collapsed, (node) => node.type === 'button' && String(node.props?.className).includes('dshwx-widget-compact'))
  assert.ok(summary, '默认应渲染单行摘要按钮')
  const summaryText = []
  walkStrings(summary.props.children, summaryText)
  const line = summaryText.join(' ')
  assert.ok(line.includes('📍 北京'))
  assert.ok(line.includes('晴'))
  assert.ok(line.includes('-5 ~ 3℃ (-2.7℃)'))
  assert.ok(line.includes('优'), '单行摘要应显示空气质量等级')
  const air = findNode(summary, (node) => String(node.props?.className).includes('dshwx-summary-aqi'))
  assert.ok(air)
  assert.ok(String(air.props.className).includes('dshwx-aqi-good'))
  assert.equal(summary.props['aria-expanded'], false)
  assert.equal(typeof summary.props.onClick, 'function', '单行摘要应可点击展开')
  assert.equal(findNode(collapsed, (node) => node.props?.className === 'dshwx-widget'), null, '收起时不渲染详情卡片')

  const expanded = resolveElements(renderReadyWidget(true))
  assert.equal(findNode(expanded, (node) => String(node.props?.className).includes('dshwx-widget-compact')), null)
  const card = findNode(expanded, (node) => node.props?.className === 'dshwx-widget')
  assert.ok(card, '展开后应渲染原详细卡片')
  assert.equal(card.props['data-expanded'], '1')
  const detail = []
  walkStrings(card.props.children, detail)
  const detailText = detail.join('\n')
  assert.ok(detailText.includes('湿度 43%'))
  assert.ok(detailText.includes('AQI 42'))
  assert.ok(detailText.includes('今日 -5℃ ~ 3℃'))
  assert.ok(detailText.includes('明天 · 12-28'))
  assert.ok(detailText.includes('更新'))
  assert.ok(detailText.includes('优'), '详情里的 AQI 等级应着色显示')
  const collapse = findNode(expanded, (node) => node.type === 'button' && node.props?.['aria-label'] === '收起天气详情')
  assert.ok(collapse, '展开后应提供收起入口')
  assert.equal(collapse.props['aria-expanded'], true)
  assert.equal(typeof collapse.props.onClick, 'function')
})

test('左下角组件：AQI 分级颜色（优/良绿、轻度/中度黄、重度/严重红）', () => {
  const cases = [
    [42, '优', 'dshwx-aqi-good'],
    [85, '良', 'dshwx-aqi-good'],
    [120, '轻度污染', 'dshwx-aqi-moderate'],
    [180, '中度污染', 'dshwx-aqi-moderate'],
    [250, '重度污染', 'dshwx-aqi-heavy'],
    [350, '严重污染', 'dshwx-aqi-heavy'],
  ]
  for (const [aqi, label, tone] of cases) {
    const custom = { ...report, current: { ...report.current, aqi } }
    const tree = resolveElements(renderReadyWidget(false, custom))
    const air = findNode(tree, (node) => String(node.props?.className).includes('dshwx-summary-aqi'))
    assert.ok(air, `AQI ${aqi} 应显示空气质量`)
    assert.equal(air.props.children, label)
    assert.ok(String(air.props.className).includes(tone), `AQI ${aqi} 应使用 ${tone} 颜色分档`)
  }

  const noAqi = { ...report, current: { ...report.current, aqi: null } }
  const missing = resolveElements(renderReadyWidget(false, noAqi))
  const dash = findNode(missing, (node) => String(node.props?.className).includes('dshwx-summary-aqi'))
  assert.equal(dash.props.children, '—')
  assert.ok(String(dash.props.className).includes('dshwx-aqi-unknown'))
})

test('左下角组件：华氏度设置同时影响单行摘要与详情卡片', () => {
  const fahrenheit = {
    ...report,
    temperatureUnit: 'fahrenheit',
    current: { ...report.current, temperature: 27.1 },
    days: [{ ...report.days[0], tempMax: 37.4, tempMin: 23 }, ...report.days.slice(1)],
  }
  const collapsed = resolveElements(renderReadyWidget(false, fahrenheit))
  const summary = findNode(collapsed, (node) => String(node.props?.className).includes('dshwx-widget-compact'))
  const summaryText = []
  walkStrings(summary.props.children, summaryText)
  assert.ok(summaryText.join(' ').includes('23 ~ 37.4℉ (27.1℉)'))
  const expanded = resolveElements(renderReadyWidget(true, fahrenheit))
  const card = findNode(expanded, (node) => node.props?.className === 'dshwx-widget')
  const detail = []
  walkStrings(card.props.children, detail)
  const detailText = detail.join('\n')
  assert.ok(detailText.includes('27.1℉'))
  assert.ok(detailText.includes('今日 23℉ ~ 37.4℉'))
  assert.ok(!detailText.includes('℃'))
})
