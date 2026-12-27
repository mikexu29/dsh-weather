/** 日期工具：中国天气网的预报日期按 Asia/Shanghai 自然日计算。 */

export const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function toUtc(iso) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** 当前中国日期 YYYY-MM-DD。 */
export function chinaToday(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return fmt.format(now)
}

/** ISO 日期加减天数（纯字符串，不受宿主机时区影响）。 */
export function addDays(iso, days) {
  const date = toUtc(iso)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** YYYY-MM-DD → 周几（中文）。 */
export function weekdayCN(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''))
  if (!match) return ''
  return WEEKDAYS_CN[toUtc(`${match[1]}-${match[2]}-${match[3]}`).getUTCDay()]
}

/** YYYY-MM-DD → { year: 2026, month: '12' }，用于拼接日历接口。 */
export function monthOf(iso) {
  const [year, month] = iso.split('-')
  return { year: Number(year), month: String(month) }
}

/** "20261227" → "2026-12-27"；无效返回 null。 */
export function compactToIso(compact) {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(String(compact ?? ''))
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null
}

/** "2026-12-27" → "12-27"。 */
export function shortDate(iso) {
  return String(iso ?? '').slice(5)
}

/** 从 cursor 起，找到下一个“几号”对应的 ISO 日期。 */
export function nextDateWithDayOfMonth(cursorIso, dayOfMonth) {
  let date = cursorIso
  for (let i = 0; i < 40; i++) {
    if (Number(date.slice(8, 10)) === dayOfMonth) return date
    date = addDays(date, 1)
  }
  return null
}
