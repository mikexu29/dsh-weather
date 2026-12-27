import test from 'node:test'
import assert from 'node:assert/strict'
import { createUpstreamGuard } from '../lib/upstream-guard.js'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('上游防护：同一站点并发受限且请求按最小间隔节流', async () => {
  const guard = createUpstreamGuard({
    maxConcurrent: 2,
    perOriginConcurrent: 2,
    minIntervalMs: 15,
    maxQueue: 20,
    queueTimeoutMs: 2000,
  })
  let active = 0
  let peak = 0
  const starts = []
  const begin = Date.now()
  const values = await Promise.all(
    Array.from({ length: 5 }, (_, index) =>
      guard.schedule('https://example.test/a', async () => {
        starts.push(Date.now() - begin)
        active += 1
        peak = Math.max(peak, active)
        try {
          await delay(25)
          return index
        } finally {
          active -= 1
        }
      }),
    ),
  )
  assert.deepEqual(values, [0, 1, 2, 3, 4])
  assert.ok(peak <= 2, `并发峰值应不超过 2，实际 ${peak}`)
  for (let index = 1; index < starts.length; index++) {
    assert.ok(starts[index] - starts[index - 1] >= 10, `启动间隔过短：${starts.join(',')}`)
  }
})

test('上游防护：队列满时快速拒绝而不是无限堆积', async () => {
  const guard = createUpstreamGuard({
    maxConcurrent: 1,
    perOriginConcurrent: 1,
    minIntervalMs: 0,
    maxQueue: 1,
    queueTimeoutMs: 2000,
  })
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const first = guard.schedule('https://example.test/a', async () => {
    await gate
    return 'first'
  })
  const second = guard.schedule('https://example.test/a', async () => 'second')
  await assert.rejects(
    () => guard.schedule('https://example.test/a', async () => 'third'),
    (error) => error.code === 'UPSTREAM_BUSY',
  )
  release()
  assert.equal(await first, 'first')
  assert.equal(await second, 'second')
  assert.equal(guard.snapshot().rejected, 1)
})

test('上游防护：排队中的请求被取消后不会执行', async () => {
  const guard = createUpstreamGuard({
    maxConcurrent: 1,
    perOriginConcurrent: 1,
    minIntervalMs: 0,
    maxQueue: 10,
    queueTimeoutMs: 2000,
  })
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const first = guard.schedule('https://example.test/a', async () => {
    await gate
    return 'first'
  })
  const controller = new AbortController()
  let ran = false
  const queued = guard.schedule(
    'https://example.test/a',
    async () => {
      ran = true
      return 'queued'
    },
    { signal: controller.signal },
  )
  controller.abort()
  await assert.rejects(queued, (error) => error.name === 'AbortError')
  release()
  assert.equal(await first, 'first')
  assert.equal(ran, false)
})

test('上游防护：429 立即熔断、冷却后单探测并在成功后恢复', async () => {
  const guard = createUpstreamGuard({
    maxConcurrent: 2,
    perOriginConcurrent: 2,
    minIntervalMs: 0,
    cooldownMs: 40,
    maxCooldownMs: 2000,
    failureThreshold: 5,
  })
  let calls = 0
  await assert.rejects(
    () =>
      guard.schedule('https://example.test/a', async () => {
        calls += 1
        const error = new Error('rate limited')
        error.status = 429
        error.retryAfterMs = 50
        error.retryable = false
        throw error
      }),
    /rate limited/,
  )
  await assert.rejects(
    () =>
      guard.schedule('https://example.test/a', async () => {
        calls += 1
        return 'should not run'
      }),
    (error) => error.code === 'UPSTREAM_PROTECTED' && error.retryAfterMs > 0,
  )
  assert.equal(calls, 1)

  await delay(75)
  assert.equal(
    await guard.schedule('https://example.test/a', async () => {
      calls += 1
      return 'recovered'
    }),
    'recovered',
  )
  assert.equal(calls, 2)
  const state = guard.snapshot().origins['https://example.test']
  assert.equal(state.failures, 0)
  assert.equal(state.cooldownUntil, 0)
})

test('上游防护：熔断时同站点排队任务立即失败且不触达上游', async () => {
  const guard = createUpstreamGuard({
    maxConcurrent: 1,
    perOriginConcurrent: 1,
    minIntervalMs: 0,
    maxQueue: 10,
    failureThreshold: 5,
  })
  let calls = 0
  const first = guard.schedule('https://example.test/a', async () => {
    calls += 1
    await delay(15)
    const error = new Error('service unavailable')
    error.status = 503
    error.retryable = false
    throw error
  })
  const second = guard.schedule('https://example.test/a', async () => {
    calls += 1
    return 'second'
  })
  const results = await Promise.allSettled([first, second])
  assert.equal(results[0].status, 'rejected')
  assert.equal(results[0].reason.status, 503)
  assert.equal(results[1].status, 'rejected')
  assert.equal(results[1].reason.code, 'UPSTREAM_PROTECTED')
  assert.equal(calls, 1)
})

test('上游防护：不同站点共享全局并发但各自独立节流', async () => {
  const guard = createUpstreamGuard({
    maxConcurrent: 2,
    perOriginConcurrent: 2,
    minIntervalMs: 20,
    maxQueue: 20,
    queueTimeoutMs: 2000,
  })
  let active = 0
  let peak = 0
  await Promise.all([
    'https://a.test/x',
    'https://b.test/x',
    'https://a.test/x',
    'https://b.test/x',
  ].map((url) =>
    guard.schedule(url, async () => {
      active += 1
      peak = Math.max(peak, active)
      await delay(30)
      active -= 1
    }),
  ))
  assert.ok(peak <= 2)
  assert.equal(guard.snapshot().completed, 4)
})
