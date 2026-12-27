/** 终端显示宽度工具：中文与 emoji 记 2 列，其余记 1 列。 */

/** 字符串在等宽终端中占用的显示列数。 */
export function displayWidth(text) {
  let width = 0
  for (const char of String(text ?? '')) {
    const cp = char.codePointAt(0)
    // emoji 的变体选择符（U+FE0E/U+FE0F）、零宽连接符与组合键帽不占列宽。
    if (cp === 0xfe0e || cp === 0xfe0f || cp === 0x200d || cp === 0x20e3) continue
    const wide =
      (cp >= 0x1100 && cp <= 0x115f) ||
      (cp >= 0x2e80 && cp <= 0xa4cf) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1faff) ||
      (cp >= 0x2600 && cp <= 0x27bf)
    width += wide ? 2 : 1
  }
  return width
}

/** 右侧补空格到指定显示宽度；超出时原样返回。 */
export function padDisplay(text, width) {
  const source = String(text ?? '')
  return source + ' '.repeat(Math.max(0, width - displayWidth(source)))
}

/** 左侧补空格到指定显示宽度；超出时原样返回。 */
export function padStartDisplay(text, width) {
  const source = String(text ?? '')
  return ' '.repeat(Math.max(0, width - displayWidth(source))) + source
}

/** 截断到不超过 maxWidth 列，超出时以 … 结尾。 */
export function truncateDisplay(text, maxWidth) {
  const source = String(text ?? '')
  if (displayWidth(source) <= maxWidth) return source
  if (maxWidth <= 1) return '…'.slice(0, maxWidth)
  let out = ''
  let width = 0
  for (const char of source) {
    const charWidth = displayWidth(char)
    if (width + charWidth > maxWidth - 1) break
    out += char
    width += charWidth
  }
  return out + '…'
}

/** 从字符串中提取第一个数字（可带负号和小数）。 */
export function firstNumber(value) {
  const match = /-?\d+(?:\.\d+)?/.exec(String(value ?? ''))
  return match ? Number(match[0]) : null
}
