/**
 * dsh-weather 客户端插件（Web bundle，懒加载 CJS 格式）。
 *
 * 贡献：
 *   1. sidebar.footer.action / dsh-weather-widget — 左下角常驻天气组件（位置、今日、未来三天）
 *   2. conversation.chat.commandview / weather — /weather 命令的小组件代码块
 *   3. tool.call.toolview / weather — weather 工具的对话卡片
 *   4. settings.section / weather — 设置页「天气」：默认城市、组件开关、刷新间隔
 *
 * 只依赖 React；数据来自 Host 提供的同名插件 HTTP 接口。
 */
window.__ModuleLoader__.load({
  id: 'dsh-weather',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement

    const ENTRY_ID = 'dsh-weather'
    const WIDGET_API = '/dsh-weather/api/widget'
    const CITY_API = '/dsh-weather/api/cities'
    const REFRESH_EVENT = 'dsh-weather:refresh'

    /* ------------------------------------------------------------------ *
     * 样式（只在组件内渲染，使用 Host 主题变量）
     * ------------------------------------------------------------------ */

    const CSS = `
.dshwx-hidden{display:none!important}
.dshwx-muted{font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);margin:0}
.dshwx-widget-root{position:relative;flex:0 0 100%;width:100%;max-width:100%;min-width:0;box-sizing:border-box;margin:0 0 6px}
/* 侧栏底部动作位由 DSH 以单行 flex 渲染；让本插件占满一行，上方是天气，下方是内置「DSH 控制台」。 */
div:has(> [data-slot="sidebar.footer.action"]){flex-wrap:wrap}
@media (max-width:760px){.dshwx-widget-root{display:none}}
.dshwx-widget{width:100%;box-sizing:border-box;padding:12px 13px 10px;border-radius:16px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 8px 24px rgba(0,0,0,.16);display:grid;gap:8px;font-variant-numeric:tabular-nums}
.dshwx-widget-compact{width:100%;min-height:36px;box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 2px 8px rgba(0,0,0,.10);cursor:pointer;text-align:left;font:inherit;font-variant-numeric:tabular-nums}
.dshwx-widget-compact:hover{background:var(--dsw-alias-bg-layer-2)}
.dshwx-widget-compact-state{cursor:default}
.dshwx-widget-compact-state:hover{background:var(--dsw-alias-bg-layer-1)}
.dshwx-summary-place{flex:1 1 auto;min-width:0;font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshwx-summary-cond{flex:none;font-size:12px;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.dshwx-summary-temp{flex:none;font-size:13px;font-weight:600;white-space:nowrap}
.dshwx-summary-aqi{flex:none;font-size:11.5px;font-weight:600;white-space:nowrap}
.dshwx-summary-chevron{flex:none;font-size:11px;line-height:1;color:var(--dsw-alias-label-secondary)}
.dshwx-widget-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
.dshwx-widget-place{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dshwx-widget-toggle{flex:1 1 auto;min-width:0;background:none;border:none;padding:0;border-radius:6px;color:inherit;font:inherit;font-weight:600;font-size:12px;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshwx-widget-toggle:hover{color:var(--dsw-alias-brand-primary)}
.dshwx-widget-actions{display:flex;align-items:center;gap:2px;flex:none}
.dshwx-widget-refresh{flex:0 0 auto;background:none;border:none;padding:2px;border-radius:6px;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:12px;line-height:1}
.dshwx-widget-refresh:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.dshwx-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px;line-height:1;padding:0;flex:none}
.dshwx-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshwx-widget-hero{display:flex;align-items:center;gap:10px;min-width:0}
.dshwx-widget-temp{font-size:30px;font-weight:600;line-height:1;letter-spacing:-0.02em;flex:none}
.dshwx-widget-cond{font-size:13px;line-height:1.35}
.dshwx-widget-sub{font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:2px;line-height:1.35}
.dshwx-widget-stats{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshwx-widget-days{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1)}
.dshwx-widget-day{display:grid;justify-items:center;gap:2px;padding:6px 2px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);min-width:0}
.dshwx-day-icon{font-size:18px;line-height:1.2}
.dshwx-day-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshwx-day-temp{font-size:11px;font-weight:600;white-space:nowrap}
.dshwx-day-text{font-size:11px;color:var(--dsw-alias-label-secondary);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshwx-widget-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.dshwx-widget-state{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5;overflow-wrap:anywhere}
.dshwx-linkbtn{background:none;border:none;padding:0;color:var(--dsw-alias-brand-primary);cursor:pointer;font-size:11px}
.dshwx-tool-card{box-sizing:border-box;max-width:100%;padding:14px 16px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);display:grid;gap:10px;font-variant-numeric:tabular-nums}
.dshwx-tool-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;min-width:0}
.dshwx-tool-place{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dshwx-tool-time{font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dshwx-tool-hero{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dshwx-tool-icon{font-size:30px;line-height:1}
.dshwx-tool-temp{font-size:34px;font-weight:500;line-height:1;letter-spacing:-0.02em}
.dshwx-tool-cond{font-size:13.5px;line-height:1.4}
.dshwx-tool-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.dshwx-tool-stats{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dshwx-tool-days{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:thin}
.dshwx-tool-day{flex:0 0 auto;min-width:68px;padding:6px 8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);display:grid;gap:1px;justify-items:center;font-size:11px;line-height:1.35}
.dshwx-tool-day-today{border-color:var(--dsw-alias-brand-primary)}
.dshwx-tool-day-date{color:var(--dsw-alias-label-secondary);font-size:10.5px}
.dshwx-tool-day-temp{font-weight:600;font-size:11.5px;white-space:nowrap}
.dshwx-tool-day-text{color:var(--dsw-alias-label-secondary);font-size:10.5px;max-width:84px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshwx-tool-foot{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.dshwx-skeleton{box-sizing:border-box;padding:14px 16px;border:1px dashed var(--dsw-alias-border-l2);border-radius:14px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dshwx-cmd{display:grid;gap:0;max-width:100%;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.dshwx-cmd-head{display:flex;align-items:center;gap:6px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1)}
.dshwx-cmd-title{font-weight:600;color:var(--dsw-alias-label-primary)}
.dshwx-cmd-code{margin:0;padding:12px 14px;background:transparent;color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:12px;line-height:1.45;white-space:pre;overflow-x:auto;tab-size:2}
.dshwx-cmd-error{color:var(--dsw-alias-state-error-primary)}
.dshwx-section{padding:24px 28px 40px;display:grid;gap:20px;max-width:760px;color:var(--dsw-alias-label-primary)}
.dshwx-section h2{font-size:17px;margin:0;font-weight:600}
.dshwx-section h3{font-size:13px;margin:0;font-weight:600}
.dshwx-field{display:grid;gap:8px}
.dshwx-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dshwx-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dshwx-value{font-size:13.5px}
.dshwx-btn{font-size:12.5px;padding:6px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.dshwx-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.dshwx-btn:disabled{opacity:.5;cursor:default}
.dshwx-btn-active{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);font-weight:600}
.dshwx-input,.dshwx-select{box-sizing:border-box;font-size:13px;padding:7px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);outline:none}
.dshwx-input{width:100%}
.dshwx-search{display:grid;gap:6px;margin-top:2px}
.dshwx-results{display:grid;gap:2px;max-height:260px;overflow:auto}
.dshwx-result{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 10px;border-radius:8px;border:none;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;font-size:13px}
.dshwx-result:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.dshwx-result:disabled{opacity:.5;cursor:default}
.dshwx-hint{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dshwx-error{font-size:12px;color:var(--dsw-alias-state-error-primary)}
.dshwx-toggle{display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer}
.dshwx-toggle input{width:15px;height:15px;accent-color:var(--dsw-alias-brand-primary)}
.dshwx-end{justify-content:flex-end}
.dshwx-btn:focus-visible,.dshwx-input:focus-visible,.dshwx-select:focus-visible,.dshwx-result:focus-visible,.dshwx-linkbtn:focus-visible,.dshwx-widget-refresh:focus-visible,.dshwx-widget-toggle:focus-visible,.dshwx-widget-compact:focus-visible,.dshwx-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.dshwx-saved{font-size:12px;color:var(--dsw-alias-state-success-primary,#1a9a5e)}
.dshwx-notice{display:grid;gap:6px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dshwx-notice h3{margin:0}
.dshwx-notice p{margin:0;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.dshwx-aqi-good{color:#2eaa64}
.dshwx-aqi-moderate{color:#d9a441}
.dshwx-aqi-heavy{color:#e5534b}
.dshwx-aqi-unknown{color:var(--dsw-alias-label-secondary)}
`

    function Styles() {
      return h('style', { 'data-dsh-weather-styles': '1' }, CSS)
    }

    const muted = { color: 'var(--dsw-alias-label-secondary)' }

    /* ------------------------------------------------------------------ *
     * 小工具
     * ------------------------------------------------------------------ */

    function toNumber(value) {
      const number = Number(value)
      return Number.isFinite(number) ? number : null
    }

    function temperatureUnitSymbol(unit) {
      return unit === 'fahrenheit' ? '℉' : '℃'
    }

    function tempNumber(value) {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return null
      const number = Number(value)
      return Number.isInteger(number) ? String(number) : String(Number(number.toFixed(1)))
    }

    function fmtTemp(value, unit = '℃', empty = '—') {
      const text = tempNumber(value)
      return text === null ? empty : `${text}${unit}`
    }

    function rangeText(day, unit = '℃') {
      const min = day?.tempMin
      const max = day?.tempMax
      const hasMin = min !== null && min !== undefined && !Number.isNaN(Number(min))
      const hasMax = max !== null && max !== undefined && !Number.isNaN(Number(max))
      if (!hasMin && !hasMax) return '—'
      if (!hasMin) return `≤ ${fmtTemp(max, unit)}`
      if (!hasMax) return `≥ ${fmtTemp(min, unit)}`
      return `${fmtTemp(min, unit)} ~ ${fmtTemp(max, unit)}`
    }

    /** 左下角单行：今日最低 ~ 最高℃ (当前℃)。 */
    function summaryTemperatureText(day, current, unit = '℃') {
      const min = tempNumber(day?.tempMin)
      const max = tempNumber(day?.tempMax)
      const currentTemp = tempNumber(current?.temperature)
      const range = min !== null && max !== null
        ? `${min} ~ ${max}${unit}`
        : min !== null
          ? `≥ ${min}${unit}`
          : max !== null
            ? `≤ ${max}${unit}`
            : null
      if (range && currentTemp !== null) return `${range} (${currentTemp}${unit})`
      if (range) return range
      return currentTemp !== null ? `${currentTemp}${unit}` : '—'
    }

    /** AQI → 中文等级与颜色分档：优/良绿，轻度/中度黄，重度/严重红。 */
    function airQualityInfo(value) {
      if (value === null || value === undefined || value === '') return null
      const number = toNumber(value)
      if (number === null || number < 0) return null
      if (number <= 50) return { label: '优', tone: 'good' }
      if (number <= 100) return { label: '良', tone: 'good' }
      if (number <= 150) return { label: '轻度污染', tone: 'moderate' }
      if (number <= 200) return { label: '中度污染', tone: 'moderate' }
      if (number <= 300) return { label: '重度污染', tone: 'heavy' }
      return { label: '严重污染', tone: 'heavy' }
    }

    function placeLabel(location) {
      const parts = []
      for (const part of [location?.name, location?.province]) {
        const text = String(part ?? '').trim()
        if (text && !parts.includes(text)) parts.push(text)
      }
      return parts.join(' · ') || '当前位置'
    }

    function clockLabel(iso) {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      try {
        return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai' })
      } catch {
        return ''
      }
    }

    function updatedLabel(iso, timeZone = 'Asia/Shanghai') {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      try {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: timeZone || 'Asia/Shanghai',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(date)
        const get = (type) => parts.find((part) => part.type === type)?.value ?? ''
        return `${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`
      } catch {
        return ''
      }
    }

    function nextDayLabel(day, index) {
      if (index === 1) return '明天'
      if (index === 2) return '后天'
      return day?.weekday || ''
    }

    async function fetchWidget(signal) {
      const response = await fetch(WIDGET_API, { headers: { accept: 'application/json' }, cache: 'no-store', signal })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!payload || payload.ok !== true) {
        throw new Error(payload?.error || `天气服务返回错误（HTTP ${response.status}）`)
      }
      return payload
    }

    function resultText(block) {
      if (!block || !('kind' in block) || !Array.isArray(block.content)) return null
      const parts = []
      for (const item of block.content) if (item && item.type === 'text') parts.push(item.text)
      return parts.join('\n') || null
    }

    /* ------------------------------------------------------------------ *
     * 配置表单 hook
     * ------------------------------------------------------------------ */

    function useConfigForm(forms) {
      const form = React.useMemo(() => forms.get(ENTRY_ID), [forms])
      const [snapshot, setSnapshot] = React.useState(() => form.getSnapshot())
      React.useEffect(() => form.subscribe(() => setSnapshot(form.getSnapshot())), [form])
      return [form, snapshot]
    }

    /* ------------------------------------------------------------------ *
     * 左下角常驻天气组件
     * ------------------------------------------------------------------ */

    function WidgetCard(props) {
      const { report, onRefresh, expanded, onToggle } = props
      const days = Array.isArray(report?.days) ? report.days : []
      const today = days[0]
      const next3 = days.slice(1, 4)
      const current = report?.current
      const unit = temperatureUnitSymbol(report?.temperatureUnit)

      const icon = current?.icon || today?.icon || '🌡️'
      const weatherText = current?.weatherText || today?.weatherText || '—'
      const bigTemp = current?.temperature !== null && current?.temperature !== undefined
        ? fmtTemp(current.temperature, unit)
        : today && (today.tempMax !== null && today.tempMax !== undefined)
          ? fmtTemp(today.tempMax, unit)
          : '—'
      const summaryTemp = summaryTemperatureText(today, current, unit)
      const air = airQualityInfo(current?.aqi)
      const airLabel = air?.label ?? '—'
      const airTone = air?.tone ?? 'unknown'
      const airTitle = air ? `空气质量 ${current.aqi} · ${air.label}` : '空气质量暂缺'

      const stats = []
      if (current?.humidity !== null && current?.humidity !== undefined) stats.push(`湿度 ${current.humidity}%`)
      if (current?.windDirection || current?.windLevel) stats.push([current.windDirection, current.windLevel].filter(Boolean).join(' '))
      const statNodes = stats.map((item, index) => h('span', { key: index }, item))
      if (air) {
        statNodes.push(
          h(
            'span',
            { key: 'aqi' },
            `AQI ${current.aqi} `,
            h('span', { className: `dshwx-aqi-${air.tone}` }, air.label),
          ),
        )
      }

      if (!expanded) {
        return h(
          'button',
          {
            type: 'button',
            className: 'dshwx-widget-compact',
            'data-tool': 'weather-widget-summary',
            'aria-expanded': false,
            title: '点击查看天气详情',
            'aria-label': `${placeLabel(report?.location)}，${weatherText}，今日 ${summaryTemp}，空气质量 ${airLabel}，展开天气详情`,
            onClick: onToggle,
          },
          h('span', { className: 'dshwx-summary-place' }, `📍 ${placeLabel(report?.location)}`),
          h('span', { className: 'dshwx-summary-cond' }, `${icon} ${weatherText}`),
          h('span', { className: 'dshwx-summary-temp' }, summaryTemp),
          h('span', { className: `dshwx-summary-aqi dshwx-aqi-${airTone}`, title: airTitle }, airLabel),
          h('span', { className: 'dshwx-summary-chevron', 'aria-hidden': true }, '▾'),
        )
      }

      return h(
        'div',
        { className: 'dshwx-widget', 'data-tool': 'weather-widget', 'data-expanded': '1' },
        h(
          'div',
          { className: 'dshwx-widget-head' },
          h(
            'button',
            {
              type: 'button',
              className: 'dshwx-widget-toggle',
              title: '收起天气详情',
              'aria-expanded': true,
              'aria-label': `${placeLabel(report?.location)}，收起天气详情`,
              onClick: onToggle,
            },
            `📍 ${placeLabel(report?.location)}`,
          ),
          h(
            'div',
            { className: 'dshwx-widget-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'dshwx-widget-refresh',
                title: '刷新天气',
                'aria-label': '刷新天气',
                onClick: onRefresh,
              },
              '↻',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dshwx-widget-refresh',
                title: '收起天气详情',
                'aria-label': '收起天气详情',
                'aria-expanded': true,
                onClick: onToggle,
              },
              '▴',
            ),
          ),
        ),
        h(
          'div',
          { className: 'dshwx-widget-hero' },
          h('div', { className: 'dshwx-widget-temp' }, bigTemp),
          h(
            'div',
            null,
            h('div', { className: 'dshwx-widget-cond' }, `${icon} ${weatherText}`),
            h('div', { className: 'dshwx-widget-sub' }, `今日 ${rangeText(today, unit)}`),
          ),
        ),
        statNodes.length ? h('div', { className: 'dshwx-widget-stats' }, statNodes) : null,
        next3.length
          ? h(
              'div',
              { className: 'dshwx-widget-days' },
              next3.map((day, index) =>
                h(
                  'div',
                  { className: 'dshwx-widget-day', key: day.date, title: `${day.date} ${day.weatherText || ''} ${rangeText(day, unit)}` },
                  h('div', { className: 'dshwx-day-label' }, `${nextDayLabel(day, index + 1)} · ${String(day.date ?? '').slice(5)}`),
                  h('div', { className: 'dshwx-day-icon' }, day.icon || '🌡️'),
                  h('div', { className: 'dshwx-day-temp' }, rangeText(day, unit)),
                  h('div', { className: 'dshwx-day-text' }, day.weatherText || '—'),
                ),
              ),
            )
          : h('div', { className: 'dshwx-widget-state' }, '暂无未来三天预报'),
        h(
          'div',
          { className: 'dshwx-widget-foot' },
          h('span', null, `更新 ${updatedLabel(report?.updatedAt, report?.timezone)} · ${report?.source || '天气服务'}`),
        ),
      )
    }

    function WeatherWidget(props) {
      const { forms, wide } = props
      const [form, snapshot] = useConfigForm(forms)
      const value = snapshot?.value ?? {}
      const showWidget = value.showWidget !== false
      const locationKey = String(value.location ?? 'auto')
      const refreshMinutes = Math.min(120, Math.max(1, Math.round(Number(value.refreshMinutes) || 10)))

      const [state, setState] = React.useState({ status: 'loading', report: null, error: null })
      const [tick, setTick] = React.useState(0)
      const [expanded, setExpanded] = React.useState(false)
      const seqRef = React.useRef(0)

      const load = React.useCallback(async (signal) => {
        const seq = ++seqRef.current
        try {
          const payload = await fetchWidget(signal)
          if (seq !== seqRef.current) return
          setState({ status: 'ready', report: payload.data, error: null })
        } catch (error) {
          if (error?.name === 'AbortError' || seq !== seqRef.current) return
          setState((prev) =>
            prev.report
              ? { ...prev, error: String(error?.message ?? error) }
              : { status: 'error', report: null, error: String(error?.message ?? error) },
          )
        }
      }, [])

      React.useEffect(() => {
        if (!wide || !showWidget) return undefined
        let disposed = false
        const controller = new AbortController()
        setState((prev) => (prev.report ? { ...prev, error: null } : { status: 'loading', report: null, error: null }))
        load(controller.signal)
        const timer = setInterval(() => {
          if (!disposed) load(controller.signal)
        }, refreshMinutes * 60 * 1000)
        const onVisible = () => {
          if (!disposed && document.visibilityState === 'visible') load(controller.signal)
        }
        const onRefresh = () => setTick((current) => current + 1)
        document.addEventListener('visibilitychange', onVisible)
        window.addEventListener(REFRESH_EVENT, onRefresh)
        return () => {
          disposed = true
          controller.abort()
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
          window.removeEventListener(REFRESH_EVENT, onRefresh)
        }
      }, [wide, showWidget, refreshMinutes, locationKey, tick, load])

      if (!wide) return null
      if (snapshot?.status === 'ready' && !showWidget) return null

      const report = state.report
      const errorText = state.error ? String(state.error) : ''
      const briefError = errorText.replace(/\s+/g, ' ').length > 46
        ? `${errorText.replace(/\s+/g, ' ').slice(0, 46)}…`
        : errorText.replace(/\s+/g, ' ')

      return h(
        'div',
        { className: 'dshwx-widget-root', 'data-dsh-weather-widget': '1' },
        h(Styles),
        report
          ? h(WidgetCard, {
              report,
              expanded,
              onToggle: () => setExpanded((value) => !value),
              onRefresh: () => setTick((v) => v + 1),
            })
          : state.status === 'error'
            ? h(
                'div',
                { className: 'dshwx-widget' },
                h('div', { className: 'dshwx-widget-place' }, '📍 天气'),
                h('div', { className: 'dshwx-widget-state', title: errorText || '未知错误' }, `天气加载失败：${briefError || '未知错误'}`),
                h(
                  'div',
                  { className: 'dshwx-widget-foot' },
                  h('span', null, '天气服务'),
                  h('button', { type: 'button', className: 'dshwx-linkbtn', onClick: () => setTick((v) => v + 1) }, '重试'),
                ),
              )
            : h(
                'div',
                { className: 'dshwx-widget-compact dshwx-widget-compact-state', 'data-tool': 'weather-widget-loading', 'aria-busy': true },
                h('span', { className: 'dshwx-summary-place' }, '📍 天气'),
                h('span', { className: 'dshwx-summary-cond' }, '正在获取天气…'),
              ),
        state.error && report
          ? h(
              'div',
              { className: 'dshwx-widget', style: { marginTop: 6, padding: '8px 10px' } },
              h(
                'div',
                { className: 'dshwx-widget-state', title: errorText },
                `刷新失败：${briefError} `,
                h('button', { type: 'button', className: 'dshwx-linkbtn', onClick: () => setTick((v) => v + 1) }, '重试'),
              ),
            )
          : null,
      )
    }

    /* ------------------------------------------------------------------ *
     * 工具卡片（weather 工具）
     * ------------------------------------------------------------------ */

    function WeatherCard(props) {
      const { phase, block } = props
      if (phase === 'preparing') {
        return h('div', { className: 'dshwx-skeleton', 'data-tool': 'weather' }, '正在查询天气…')
      }
      const meta = block && block.meta
      if (!meta || !Array.isArray(meta.days)) {
        const text = phase === 'start' ? null : resultText(block)
        return h('div', { className: 'dshwx-skeleton', 'data-tool': 'weather' }, text || (phase === 'start' ? '正在查询天气…' : '天气数据不可用'))
      }
      const days = meta.days
      const today = days[0]
      const current = meta.current
      const unit = temperatureUnitSymbol(meta.temperatureUnit)
      const icon = current?.icon || today?.icon || '🌡️'
      const weatherText = current?.weatherText || today?.weatherText || '—'
      const bigTemp = current?.temperature !== null && current?.temperature !== undefined
        ? fmtTemp(current.temperature, unit)
        : today?.tempMax !== null && today?.tempMax !== undefined
          ? fmtTemp(today.tempMax, unit)
          : '—'
      const stats = []
      if (current?.humidity !== null && current?.humidity !== undefined) stats.push(`湿度 ${current.humidity}%`)
      if (current?.windDirection || current?.windLevel) stats.push(`风 ${[current.windDirection, current.windLevel].filter(Boolean).join(' ')}`)
      if (current?.aqi !== null && current?.aqi !== undefined) stats.push(`AQI ${current.aqi}`)

      return h(
        'div',
        { className: 'dshwx-tool-card', 'data-tool': 'weather' },
        h(Styles),
        h(
          'div',
          { className: 'dshwx-tool-head' },
          h('div', { className: 'dshwx-tool-place' }, `📍 ${placeLabel(meta.location)}`),
          h('div', { className: 'dshwx-tool-time' }, `更新 ${updatedLabel(meta.updatedAt, meta.timezone)}`),
        ),
        h(
          'div',
          { className: 'dshwx-tool-hero' },
          h('span', { className: 'dshwx-tool-icon' }, icon),
          h(
            'div',
            null,
            h(
              'div',
              { style: { display: 'flex', alignItems: 'baseline', gap: 6 } },
              h('span', { className: 'dshwx-tool-temp' }, bigTemp),
              h('span', { className: 'dshwx-tool-cond' }, weatherText),
            ),
            h('div', { className: 'dshwx-tool-sub' }, `今日 ${rangeText(today, unit)}`),
          ),
        ),
        stats.length ? h('div', { className: 'dshwx-tool-stats' }, stats.map((item, index) => h('span', { key: index }, item))) : null,
        h(
          'div',
          { className: 'dshwx-tool-days' },
          days.map((day, index) =>
            h(
              'div',
              { key: day.date, className: index === 0 ? 'dshwx-tool-day dshwx-tool-day-today' : 'dshwx-tool-day', title: `${day.weatherText || ''} ${rangeText(day, unit)} ${[day.windDirection, day.windLevel].filter(Boolean).join(' ')}` },
              h('div', { className: 'dshwx-tool-day-date' }, `${String(day.date ?? '').slice(5)} ${day.weekday}`),
              h('div', { style: { fontSize: 15, lineHeight: 1.1 } }, day.icon || '🌡️'),
              h('div', { className: 'dshwx-tool-day-temp' }, rangeText(day, unit)),
              h('div', { className: 'dshwx-tool-day-text' }, day.weatherText || '—'),
            ),
          ),
        ),
        h('div', { className: 'dshwx-tool-foot' }, `数据来源：${meta.source || '中国天气网'}`),
      )
    }

    /* ------------------------------------------------------------------ *
     * /weather 命令：小组件代码块视图
     * ------------------------------------------------------------------ */

    function WeatherCommandView(props) {
      const node = props.node
      const outcome = node?.outcome
      const text = typeof outcome?.text === 'string' ? outcome.text : ''
      if (outcome === null || outcome === undefined) {
        return h('div', { className: 'dshwx-skeleton', 'data-tool': 'weather-command' }, '正在查询天气…')
      }
      const isError = outcome.kind === 'error'
      return h(
        'div',
        { className: 'dshwx-cmd', 'data-tool': 'weather-command', 'data-state': isError ? 'error' : 'ok' },
        h(Styles),
        h(
          'div',
          { className: 'dshwx-cmd-head' },
          h('span', { className: 'dshwx-cmd-title' }, 'weather'),
          h('span', null, '· 小组件代码块'),
        ),
        h('pre', { className: isError ? 'dshwx-cmd-code dshwx-cmd-error' : 'dshwx-cmd-code' }, text || (isError ? '天气查询失败' : '')),
      )
    }

    /* ------------------------------------------------------------------ *
     * 设置页「天气」
     * ------------------------------------------------------------------ */

    function WeatherSectionIcon(props) {
      const size = props?.size ?? 16
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' },
        h('circle', { cx: 8.5, cy: 8.5, r: 2.6 }),
        h('path', { d: 'M8.5 2.2v1.5M8.5 13.3v1.5M2.2 8.5h1.5M13.3 8.5h1.5M4.1 4.1l1.1 1.1M11.8 11.8l1.1 1.1M12.9 4.1l-1.1 1.1M5.2 11.8l-1.1 1.1' }),
        h('path', { d: 'M17.5 20.5h-8a3.1 3.1 0 0 1-.5-6.16 4.3 4.3 0 0 1 8.2-1.66 3.9 3.9 0 0 1 .3 7.82z' }),
      )
    }

    function WeatherSettings(props) {
      const { forms, close } = props
      const [form, snapshot] = useConfigForm(forms)
      const value = snapshot?.value ?? {}
      const loading = snapshot?.status !== 'ready'
      const writable = snapshot?.writable !== false && snapshot?.status !== 'unavailable'
      const location = String(value.location ?? 'auto')
      const showWidget = value.showWidget !== false
      const refreshMinutes = Number(value.refreshMinutes) || 10
      const provider = value.provider === 'open-meteo' ? 'open-meteo' : 'china-weather'
      const temperatureUnit = value.temperatureUnit === 'fahrenheit' ? 'fahrenheit' : 'celsius'

      const [open, setOpen] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const [results, setResults] = React.useState([])
      const [searching, setSearching] = React.useState(false)
      const [searchError, setSearchError] = React.useState(null)
      const [saving, setSaving] = React.useState(false)
      const [savedAt, setSavedAt] = React.useState(0)
      const [error, setError] = React.useState(null)
      const [displayName, setDisplayName] = React.useState('')

      React.useEffect(() => {
        if (loading || location === 'auto') {
          setDisplayName('')
          return undefined
        }
        let cancelled = false
        fetchWidget()
          .then((payload) => {
            if (!cancelled) setDisplayName(payload.data?.location?.name || '')
          })
          .catch(() => {})
        return () => {
          cancelled = true
        }
      }, [location, loading])

      React.useEffect(() => {
        if (savedAt <= 0) return undefined
        const timer = setTimeout(() => setSavedAt(0), 2400)
        return () => clearTimeout(timer)
      }, [savedAt])

      React.useEffect(() => {
        const text = query.trim()
        if (!open || text.length === 0) {
          setResults([])
          setSearching(false)
          setSearchError(null)
          return undefined
        }
        const controller = new AbortController()
        setResults([])
        setSearchError(null)
        setSearching(true)
        const timer = setTimeout(() => {
          fetch(`${CITY_API}?q=${encodeURIComponent(text)}`, { signal: controller.signal, headers: { accept: 'application/json' }, cache: 'no-store' })
            .then((response) => response.json())
            .then((payload) => {
              if (!payload || payload.ok !== true) throw new Error(payload?.error || '城市搜索失败')
              setResults(Array.isArray(payload.cities) ? payload.cities : [])
              setSearchError(null)
            })
            .catch((reason) => {
              if (reason?.name !== 'AbortError') setSearchError(String(reason?.message ?? reason))
            })
            .finally(() => {
              if (!controller.signal.aborted) setSearching(false)
            })
        }, 280)
        return () => {
          controller.abort()
          clearTimeout(timer)
          setSearching(false)
        }
      }, [query, open, provider])

      const notifyRefresh = () => {
        try {
          window.dispatchEvent(new CustomEvent(REFRESH_EVENT))
        } catch {
          // ignore
        }
      }

      const save = async (field, next) => {
        setSaving(true)
        setError(null)
        try {
          const ok = await form.set(field, next)
          if (!ok) setError('保存失败：主机拒绝了这次修改')
          else {
            setSavedAt(Date.now())
            notifyRefresh()
          }
          return ok
        } catch (reason) {
          setError(`保存失败：${reason?.message ?? reason}`)
          return false
        } finally {
          setSaving(false)
        }
      }

      const saveLocation = async (next, name) => {
        const stored = provider === 'open-meteo' ? name || next : next
        const ok = await save('location', stored)
        if (ok) {
          setDisplayName(stored === 'auto' ? '' : name || '')
          setOpen(false)
          setQuery('')
          setResults([])
        }
      }

      const saveProvider = async (next) => {
        if (next === provider) return
        if (next === 'open-meteo' && /^\d{9}$/.test(location)) {
          if (!displayName) {
            setError('请先展开“搜索城市…”重新选择城市名，再切换到 Open-Meteo')
            return
          }
          const moved = await save('location', displayName)
          if (!moved) return
        }
        await save('provider', next)
      }

      const locationLabel = loading
        ? '读取中…'
        : location === 'auto'
          ? '自动定位（按公网 IP）'
          : `📍 ${displayName ? `${displayName}${displayName === location ? '' : ` (${location})`}` : location}`

      const disabled = !writable || saving || loading

      return h(
        'div',
        { className: 'dshwx-section' },
        h(Styles),
        h(
          'header',
          { style: { display: 'grid', gap: 6 } },
          h('h2', null, '天气'),
          h('p', { className: 'dshwx-muted' }, '天气数据来自中国天气网（weather.com.cn）或 Open-Meteo（open-meteo.com），可在下方切换。默认位置会用于 /weather 命令、weather 工具和左下角的天气组件。'),
        ),

        h(
          'section',
          { className: 'dshwx-field' },
          h('h3', null, '天气数据源'),
          h(
            'select',
            {
              className: 'dshwx-select',
              value: provider,
              disabled,
              'aria-label': '天气数据源',
              onChange: (event) => saveProvider(event.target.value),
            },
            h('option', { value: 'china-weather' }, '中国天气网（weather.com.cn）'),
            h('option', { value: 'open-meteo' }, 'Open-Meteo（全球，CC BY 4.0）'),
          ),
          h('p', { className: 'dshwx-muted' }, '中国天气网适合中国境内地点；Open-Meteo 覆盖全球，需按其 CC BY 4.0 许可保留署名。切换后 /weather、weather 工具与左下角组件统一使用所选来源。'),
        ),

        h(
          'section',
          { className: 'dshwx-field' },
          h('h3', null, '温度单位'),
          h(
            'select',
            {
              className: 'dshwx-select',
              value: temperatureUnit,
              disabled,
              'aria-label': '温度单位',
              onChange: (event) => save('temperatureUnit', event.target.value),
            },
            h('option', { value: 'celsius' }, '摄氏度（℃）'),
            h('option', { value: 'fahrenheit' }, '华氏度（℉）'),
          ),
          h('p', { className: 'dshwx-muted' }, '仅影响显示单位，不改变上游请求与共享缓存；切换后左下角组件、/weather、weather 工具和对话卡片同步更新。'),
        ),

        h(
          'section',
          { className: 'dshwx-field' },
          h('h3', null, '默认位置'),
          h(
            'div',
            { className: 'dshwx-row' },
            h('span', { className: 'dshwx-value' }, locationLabel),
            !writable ? h('span', { className: 'dshwx-hint' }, '（当前配置不可写）') : null,
          ),
          h(
            'div',
            { className: 'dshwx-row' },
            h(
              'button',
              {
                type: 'button',
                className: location === 'auto' ? 'dshwx-btn dshwx-btn-active' : 'dshwx-btn',
                disabled,
                onClick: () => saveLocation('auto'),
              },
              '自动定位',
            ),
            h(
              'button',
              {
                type: 'button',
                className: open ? 'dshwx-btn dshwx-btn-active' : 'dshwx-btn',
                disabled,
                onClick: () => setOpen((current) => !current),
              },
              open ? '收起搜索' : '搜索城市…',
            ),
          ),
          open
            ? h(
                'div',
                { className: 'dshwx-search' },
                h('input', {
                  className: 'dshwx-input',
                  type: 'search',
                  autoFocus: true,
                  'aria-label': '搜索城市',
                  placeholder: '输入城市名，例如 杭州、上海、Tokyo',
                  value: query,
                  disabled,
                  onChange: (event) => setQuery(event.target.value),
                }),
                searching ? h('div', { className: 'dshwx-hint' }, '搜索中…') : null,
                searchError ? h('div', { className: 'dshwx-error' }, `搜索失败：${searchError}`) : null,
                results.length
                  ? h(
                      'div',
                      { className: 'dshwx-results' },
                      results.map((row) =>
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dshwx-result',
                            key: row.code,
                            disabled: disabled || searching,
                            onClick: () => saveLocation(row.code, row.name),
                          },
                          h(
                            'span',
                            null,
                            h('span', { style: { fontWeight: 500 } }, row.name),
                            h('span', { className: 'dshwx-hint', style: { marginLeft: 8 } }, [row.province, provider === 'china-weather' ? row.code : ''].filter(Boolean).join(' · ')),
                          ),
                          h('span', { className: 'dshwx-hint' }, '设为默认'),
                        ),
                      ),
                    )
                  : !searching && !searchError && query.trim().length > 0
                    ? h('div', { className: 'dshwx-hint' }, '没有匹配的城市')
                    : null,
              )
            : null,
        ),

        h(
          'section',
          { className: 'dshwx-field' },
          h('h3', null, '左下角天气组件'),
          h(
            'label',
            { className: 'dshwx-toggle' },
            h('input', {
              type: 'checkbox',
              checked: showWidget,
              disabled,
              onChange: (event) => save('showWidget', event.target.checked),
            }),
            '显示常驻天气组件（位置、今日天气、未来三天）',
          ),
          h('p', { className: 'dshwx-muted' }, '侧边栏收起为图标栏时，组件会暂时隐藏，展开后恢复显示。'),
        ),

        h(
          'section',
          { className: 'dshwx-field' },
          h('h3', null, '自动刷新间隔'),
          h(
            'select',
            {
              className: 'dshwx-select',
              value: String(refreshMinutes),
              disabled,
              onChange: (event) => save('refreshMinutes', Number(event.target.value)),
            },
            [5, 10, 15, 30, 60].map((minutes) => h('option', { key: minutes, value: String(minutes) }, `${minutes} 分钟`)),
          ),
          h('p', { className: 'dshwx-muted' }, '主机端共享缓存、合并同一位置的并发请求，并对上游访问做并发限制、节流与熔断；重复查询优先使用缓存。'),
        ),

        h(
          'section',
          { className: 'dshwx-notice' },
          h('h3', null, '版权与免责声明'),
          h('p', null, '本插件仅供教学、学习与研究目的使用，不构成法律规定的要素预报、天气预报或气象灾害预警，也不应作为生产、商业或人身财产决策的唯一依据。请以中国天气网 / 中央气象台、Open-Meteo 及当地气象主管部门官方发布的信息为准。'),
          h('p', null, '天气数据、页面、商标及相关权益归中国天气网 / 中央气象台、Open-Meteo 及其上游数据提供方等原权属人所有，使用时须遵守其条款与许可；本插件代码依据 MIT License 发布。'),
        ),

        error ? h('div', { className: 'dshwx-error' }, error) : null,
        savedAt > 0
          ? h('div', { className: 'dshwx-saved', role: 'status', 'aria-live': 'polite' }, '已保存')
          : null,

        h(
          'div',
          { className: 'dshwx-row dshwx-end' },
          h(
            'button',
            {
              type: 'button',
              className: 'dshwx-btn',
              onClick: () => close?.(),
            },
            '完成',
          ),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     * 插件入口
     * ------------------------------------------------------------------ */

    const inject = ['slots']

    function apply(ctx) {
      ctx.slots.inject('tool.call.toolview', () =>
        ctx.slots.register({ name: 'tool.call.toolview', key: 'weather' }, WeatherCard),
      )

      ctx.slots.inject('conversation.chat.commandview', () =>
        ctx.slots.register({ name: 'conversation.chat.commandview', key: 'weather' }, WeatherCommandView),
      )

      if (typeof ctx.inject === 'function') {
        ctx.inject(['configForms'], (sub) => {
          const forms = sub.configForms
          sub.slots.inject('sidebar.footer.action', () =>
            sub.slots.register(
              {
                name: 'sidebar.footer.action',
                id: 'dsh-weather-widget',
                order: 60,
                label: () => '天气',
                inject: () => ({ forms }),
              },
              WeatherWidget,
            ),
          )
          sub.slots.inject('settings.section', () =>
            sub.slots.register(
              {
                name: 'settings.section',
                id: 'weather',
                order: 60,
                label: () => '天气',
                inject: () => ({ forms }),
              },
              WeatherSettings,
            ),
          )
          sub.slots.inject('settings.section.icon', () =>
            sub.slots.register({ name: 'settings.section.icon', id: 'weather', order: 60 }, WeatherSectionIcon),
          )
        })
      }
    }

    exports.name = 'dsh-weather'
    exports.inject = inject
    exports.apply = apply
    return module.exports
  },
})
