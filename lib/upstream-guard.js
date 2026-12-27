/**
 * 上游访问防护：所有对外请求共享同一个调度器。
 *
 * 目标不是“抵御恶意 DDoS”（那需要网络层/边缘防护），而是避免插件自身在
 * 多用户、多城市、频繁刷新时把第三方公共接口压垮：
 *   - 全局并发上限 + 每个上游站点并发上限；
 *   - 同一站点两次请求之间的最小间隔（请求节流）；
 *   - 有界队列：队列满或等待过久直接拒绝，不无限堆积；
 *   - 429 / 503 立即熔断，并尊重 Retry-After；连续 5xx 达到阈值后熔断；
 *   - 熔断冷却时间指数增长，冷却后只放一个探测请求，成功后恢复。
 *
 * 调度器只负责“怎么发”，业务层的共享缓存与 single-flight 负责“尽量不发”。
 */

const DEFAULT_OPTIONS = {
  maxConcurrent: 4,
  perOriginConcurrent: 2,
  minIntervalMs: 200,
  maxQueue: 60,
  queueTimeoutMs: 20000,
  failureThreshold: 5,
  cooldownMs: 30000,
  maxCooldownMs: 10 * 60 * 1000,
}

export class UpstreamGuardError extends Error {
  /**
   * @param {string} message
   * @param {'UPSTREAM_PROTECTED' | 'UPSTREAM_BUSY' | 'UPSTREAM_QUEUE_TIMEOUT'} code
   * @param {number} [retryAfterMs]
   */
  constructor(message, code, retryAfterMs = 0) {
    super(message)
    this.name = 'UpstreamGuardError'
    this.code = code
    this.retryAfterMs = retryAfterMs
    this.retryable = false
  }
}

function abortError() {
  const error = new Error('请求已取消')
  error.name = 'AbortError'
  error.retryable = false
  return error
}

/**
 * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
 */
export function createUpstreamGuard(options = {}) {
  const cfg = { ...DEFAULT_OPTIONS, ...options }
  const states = new Map()
  /** @type {Array<any>} */
  const queue = []
  let active = 0
  let scheduled = 0
  let completed = 0
  let rejected = 0
  let wakeTimer = null
  const now = () => Date.now()

  function stateFor(origin) {
    let state = states.get(origin)
    if (!state) {
      state = { active: 0, nextAt: 0, failures: 0, openCount: 0, cooldownUntil: 0, probeInFlight: false }
      states.set(origin, state)
    }
    return state
  }

  function protectionError(state) {
    const retryAfterMs = Math.max(0, state.cooldownUntil - now())
    const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000))
    return new UpstreamGuardError(`上游服务正在限流保护中，请约 ${seconds} 秒后重试`, 'UPSTREAM_PROTECTED', retryAfterMs)
  }

  function cleanup(job) {
    if (job.timer) clearTimeout(job.timer)
    job.timer = null
    if (job.signal && job.onAbort) job.signal.removeEventListener('abort', job.onAbort)
  }

  function removeJob(job, error) {
    const index = queue.indexOf(job)
    if (index < 0) return false
    queue.splice(index, 1)
    cleanup(job)
    rejected += 1
    job.reject(error)
    return true
  }

  function rejectQueued(origin, error) {
    for (let index = queue.length - 1; index >= 0; index--) {
      const job = queue[index]
      if (job.origin === origin) removeJob(job, error)
    }
  }

  function openCircuit(state, origin, error) {
    state.openCount += 1
    const backoff = cfg.cooldownMs * 2 ** Math.min(20, state.openCount - 1)
    const retryAfter = Number.isFinite(error?.retryAfterMs) ? error.retryAfterMs : 0
    const cooldown = Math.min(cfg.maxCooldownMs, Math.max(backoff, retryAfter))
    state.cooldownUntil = now() + cooldown
    state.probeInFlight = false
    rejectQueued(origin, new UpstreamGuardError('上游服务触发限流保护，已暂停该站点的后续请求', 'UPSTREAM_PROTECTED', cooldown))
  }

  function start(job) {
    job.state.active += 1
    active += 1
    job.state.nextAt = now() + cfg.minIntervalMs
    cleanup(job)

    Promise.resolve()
      .then(job.task)
      .then(
        (value) => {
          job.state.failures = 0
          job.state.openCount = 0
          job.state.cooldownUntil = 0
          job.state.probeInFlight = false
          completed += 1
          job.resolve(value)
        },
        (error) => {
          if (job.signal?.aborted) {
            if (job.probe) job.state.probeInFlight = false
            job.reject(error)
            return
          }
          job.state.failures += 1
          const immediate = error?.status === 429 || error?.status === 503 || Number.isFinite(error?.retryAfterMs)
          if (immediate || job.probe || job.state.failures >= cfg.failureThreshold) {
            openCircuit(job.state, job.origin, error)
          }
          job.reject(error)
        },
      )
      .finally(() => {
        active -= 1
        job.state.active -= 1
        drain()
      })
  }

  function wakeAt(timestamp) {
    if (wakeTimer !== null || queue.length === 0) return
    const delay = Math.max(1, timestamp - now())
    wakeTimer = setTimeout(() => {
      wakeTimer = null
      drain()
    }, delay)
  }

  function drain() {
    if (queue.length === 0) return
    const current = now()
    let nextWakeAt = Infinity
    for (let index = 0; index < queue.length; ) {
      const job = queue[index]
      const state = job.state

      if (job.signal?.aborted) {
        removeJob(job, abortError())
        continue
      }
      if (state.cooldownUntil > current) {
        removeJob(job, protectionError(state))
        continue
      }

      const probing = state.cooldownUntil > 0 && state.cooldownUntil <= current
      if (probing && state.probeInFlight) {
        index += 1
        continue
      }
      const blockedByConcurrency = active >= cfg.maxConcurrent || state.active >= cfg.perOriginConcurrent
      const blockedByPacing = state.nextAt > current
      if (blockedByConcurrency || blockedByPacing) {
        if (!blockedByConcurrency && blockedByPacing) nextWakeAt = Math.min(nextWakeAt, state.nextAt)
        index += 1
        continue
      }

      queue.splice(index, 1)
      if (probing) {
        state.probeInFlight = true
        job.probe = true
      }
      start(job)
      // start() 已同步占用并发额度与下一请求时间，继续扫描队列中其他站点的任务。
    }
    if (nextWakeAt < Infinity) wakeAt(nextWakeAt)
  }

  /**
   * 在防护策略下执行一个上游任务。
   * @template T
   * @param {string} url
   * @param {() => Promise<T>} task
   * @param {{ signal?: AbortSignal }} [options]
   * @returns {Promise<T>}
   */
  function schedule(url, task, { signal } = {}) {
    let origin
    try {
      origin = new URL(url).origin
    } catch {
      origin = 'unknown'
    }
    if (signal?.aborted) return Promise.reject(abortError())

    const state = stateFor(origin)
    const current = now()
    if (state.cooldownUntil > current) {
      rejected += 1
      return Promise.reject(protectionError(state))
    }
    if (state.cooldownUntil > 0 && state.cooldownUntil <= current && state.probeInFlight) {
      rejected += 1
      return Promise.reject(new UpstreamGuardError('上游服务正在恢复探测，请稍后重试', 'UPSTREAM_PROTECTED', 1000))
    }
    if (queue.length >= cfg.maxQueue) {
      rejected += 1
      return Promise.reject(new UpstreamGuardError('天气服务当前繁忙，请稍后重试', 'UPSTREAM_BUSY', 1000))
    }

    scheduled += 1
    return new Promise((resolve, reject) => {
      const job = { origin, state, task, signal, resolve, reject, timer: null, onAbort: null, probe: false }
      if (signal) {
        job.onAbort = () => removeJob(job, abortError())
        signal.addEventListener('abort', job.onAbort, { once: true })
      }
      if (cfg.queueTimeoutMs > 0) {
        job.timer = setTimeout(() => {
          removeJob(job, new UpstreamGuardError('上游请求排队超时，请稍后重试', 'UPSTREAM_QUEUE_TIMEOUT', 1000))
        }, cfg.queueTimeoutMs)
      }
      queue.push(job)
      drain()
    })
  }

  /** 观测快照（不含 URL/用户输入），用于测试与诊断。 */
  function snapshot() {
    const origins = {}
    for (const [origin, state] of states) {
      origins[origin] = {
        active: state.active,
        failures: state.failures,
        openCount: state.openCount,
        cooldownUntil: state.cooldownUntil,
        probeInFlight: state.probeInFlight,
      }
    }
    return { active, queued: queue.length, scheduled, completed, rejected, origins }
  }

  return { schedule, snapshot, options: { ...cfg } }
}
