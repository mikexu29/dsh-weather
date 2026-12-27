/**
 * 抓取工具：超时 + 取消信号 + 自动重试，不依赖任何第三方库。
 * 支持中国天气网、Open-Meteo 与定位服务的公开接口。
 * 传入 guard 时，每次上游尝试都经过共享的并发/节流/熔断调度器。
 */

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) dsh-weather/0.4 (DeepSeek Harness plugin)'

/** 把外部取消信号与超时信号合并；两者任一触发都会中止请求。 */
function combineSignals(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (!signal) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout])
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted || timeout.aborted) controller.abort()
  else {
    signal.addEventListener('abort', abort, { once: true })
    timeout.addEventListener('abort', abort, { once: true })
  }
  return controller.signal
}

/** 把底层错误翻译成用户能看懂的原因。 */
function describe(error) {
  const code = error?.cause?.code
  if (error?.name === 'TimeoutError') return '连接超时'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return '域名解析失败'
  if (code === 'ECONNREFUSED') return '连接被拒绝'
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET') return '连接被重置'
  if (code === 'UND_ERR_CONNECT_TIMEOUT') return '连接超时'
  if (code === 'CERT_HAS_EXPIRED' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') return '证书校验失败'
  return error?.message ?? String(error)
}

function requestError(message, retryable, extra = {}) {
  const error = new Error(message)
  error.retryable = retryable
  Object.assign(error, extra)
  return error
}

/** 解析 Retry-After（秒数或 HTTP 日期），限制在 0–10 分钟。 */
function parseRetryAfter(value) {
  if (!value) return null
  const text = String(value).trim()
  if (/^\d+$/.test(text)) return Math.min(10 * 60 * 1000, Number(text) * 1000)
  const at = Date.parse(text)
  if (!Number.isFinite(at)) return null
  return Math.min(10 * 60 * 1000, Math.max(0, at - Date.now()))
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(requestError('请求已取消', false))
      },
      { once: true },
    )
  })
}

async function request(url, { signal, timeoutMs = 8000, headers, retries = 1, guard } = {}) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt++) {
    const attemptRequest = async () => {
      let response
      try {
        response = await fetch(url, {
          signal: combineSignals(signal, timeoutMs),
          headers: { 'user-agent': USER_AGENT, accept: '*/*', ...headers },
        })
      } catch (error) {
        lastError = requestError(`网络请求失败：${describe(error)}`, error?.name !== 'AbortError')
        throw lastError
      }
      if (!response.ok) {
        const retryable = response.status >= 500 || response.status === 429
        throw requestError(`上游返回 HTTP ${response.status}`, retryable, {
          status: response.status,
          retryAfterMs: parseRetryAfter(response.headers?.get?.('retry-after')) ?? undefined,
        })
      }
      return response
    }
    try {
      const response = guard ? await guard.schedule(url, attemptRequest, { signal }) : await attemptRequest()
      return response
    } catch (error) {
      lastError = error
      if (attempt === retries || lastError?.retryable === false || signal?.aborted) throw lastError
      await wait(400 * (attempt + 1), signal)
    }
  }
  throw lastError
}

/** GET 一个文本资源（HTML / JS 脚本）。 */
export async function fetchText(url, options = {}) {
  const response = await request(url, options)
  return await response.text()
}

/** GET 一个 JSON 接口。 */
export async function fetchJson(url, options = {}) {
  const text = await fetchText(url, options)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('上游返回的内容不是合法 JSON')
  }
}
