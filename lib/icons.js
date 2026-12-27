/**
 * 天气现象文字 → emoji 图标。
 * 只看“转/到/至/间”之前的主天气，例如“晴转多云”取晴，“多云转晴”取多云。
 */

const RULES = [
  { pattern: /雷/, icon: '⛈️' },
  { pattern: /雪/, icon: '🌨️' },
  { pattern: /雨/, icon: '🌧️' },
  { pattern: /雾|霾/, icon: '🌫️' },
  { pattern: /沙|尘/, icon: '🌪️' },
  { pattern: /风|飓|台风|热带风暴/, icon: '💨' },
  { pattern: /晴/, icon: '☀️' },
  { pattern: /多云|少云/, icon: '⛅' },
  { pattern: /阴/, icon: '☁️' },
]

function pick(text) {
  for (const rule of RULES) if (rule.pattern.test(text)) return rule.icon
  return null
}

/**
 * @param {string | null | undefined} text 中国天气网的天气现象文字
 * @param {{ night?: boolean }} [options]
 */
export function weatherIcon(text, { night = false } = {}) {
  const raw = String(text ?? '').trim()
  if (!raw) return '🌡️'
  const head = raw.split(/转|到|至|间/)[0] || raw
  let icon = pick(head) ?? pick(raw) ?? '🌡️'
  if (night) {
    if (icon === '☀️') icon = '🌙'
    else if (icon === '⛅') icon = '☁️'
  }
  return icon
}
