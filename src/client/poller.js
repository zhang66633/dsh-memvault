/**
 * One polling controller for every visible MemVault view.
 *
 * Resources are activated by mounted views, so switching tabs naturally stops
 * polling the hidden tab. A cycle has one AbortController; visibility changes,
 * tab changes and disposal abort it. Consecutive failed cycles back off
 * 1/2/4/8/15 seconds and any successful cycle resets the counter.
 */
const POLL_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000]
const EMPTY_POLL_STATE = Object.freeze({ data: null, error: null, loading: false, updatedAt: null })

function createPollController(options = {}) {
  const doc = options.document ?? (typeof document !== 'undefined' ? document : null)
  const fetchImpl = options.fetch ?? (typeof fetch === 'function' ? fetch : null)
  const setTimer = options.setTimeout ?? setTimeout
  const clearTimer = options.clearTimeout ?? clearTimeout
  const intervalMs = options.intervalMs ?? POLL_MS
  const backoffMs = options.backoffMs ?? POLL_BACKOFF_MS
  const active = new Map()
  const states = new Map()
  const listeners = new Set()
  let timer = null
  let inFlight = null
  let generation = 0
  let failures = 0
  let disposed = false
  let refreshQueued = false
  let refreshPromise = null

  const visible = () => !doc || doc.hidden !== true
  const stateOf = (key) => states.get(key) ?? EMPTY_POLL_STATE
  const notify = (key) => {
    for (const listener of [...listeners]) {
      try { listener(key, stateOf(key)) } catch { /* one broken view must not stop polling */ }
    }
  }
  const clearPollTimer = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
  }
  const schedule = (delay) => {
    clearPollTimer()
    if (disposed || !visible() || active.size === 0) return
    timer = setTimer(() => { timer = null; return poll() }, delay)
  }
  const abortInFlight = () => {
    if (!inFlight) return
    generation += 1
    try { inFlight.controller.abort() } catch { /* already aborted */ }
    inFlight = null
  }
  const setLoading = (keys, loading) => {
    for (const key of keys) {
      states.set(key, { ...stateOf(key), loading, error: loading ? null : stateOf(key).error })
      notify(key)
    }
  }

  async function poll() {
    if (disposed || !visible() || active.size === 0) return
    if (inFlight) return inFlight.promise
    const keys = [...active.keys()]
    const controller = new AbortController()
    const runGeneration = ++generation
    const record = { controller, keys, generation: runGeneration, promise: null }
    inFlight = record
    setLoading(keys, true)
    record.promise = (async () => {
      const results = await Promise.allSettled(keys.map((key) => {
        const loader = active.get(key)
        return loader ? Promise.resolve().then(() => loader({ signal: controller.signal, fetch: fetchImpl })) : Promise.resolve(null)
      }))
      if (disposed || runGeneration !== generation || controller.signal.aborted) return
      let failed = false
      results.forEach((result, index) => {
        const key = keys[index]
        if (result.status === 'fulfilled') {
          states.set(key, { data: result.value, error: null, loading: false, updatedAt: Date.now() })
        } else {
          failed = true
          const aborted = result.reason?.name === 'AbortError'
          states.set(key, {
            ...stateOf(key),
            error: aborted ? stateOf(key).error : String(result.reason?.message ?? result.reason),
            loading: false,
            updatedAt: Date.now(),
          })
        }
        notify(key)
      })
      failures = failed ? failures + 1 : 0
      inFlight = null
      schedule(failures > 0 ? backoffMs[Math.min(failures - 1, backoffMs.length - 1)] : intervalMs)
    })()
    return record.promise
  }

  function activate(key, loader, { autoRun = true } = {}) {
    if (disposed) return () => {}
    active.set(key, loader)
    if (autoRun) void poll()
    return () => deactivate(key)
  }

  function deactivate(key) {
    if (!active.has(key)) return
    active.delete(key)
    if (inFlight?.keys.includes(key)) {
      abortInFlight()
      setLoading([...active.keys()], false)
      schedule(0)
    } else if (active.size === 0) {
      clearPollTimer()
    }
  }

  function refresh() {
    if (disposed) return Promise.resolve()
    if (refreshQueued) return refreshPromise
    refreshQueued = true
    refreshPromise = Promise.resolve().then(() => {
      refreshQueued = false
      refreshPromise = null
      if (disposed) return
      clearPollTimer()
      abortInFlight()
      return poll()
    })
    return refreshPromise
  }

  function onVisibilityChange() {
    if (!visible()) {
      clearPollTimer()
      abortInFlight()
      setLoading([...active.keys()], false)
    } else {
      void poll()
    }
  }

  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisibilityChange)
  }

  return {
    activate,
    deactivate,
    refresh,
    poll,
    get: stateOf,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    activeKeys: () => [...active.keys()],
    dispose() {
      disposed = true
      clearPollTimer()
      abortInFlight()
      listeners.clear()
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('visibilitychange', onVisibilityChange)
      }
    },
  }
}

/**
 * Register a mounted view's resource with the shared controller. The loader is
 * kept in a ref so query changes never tear down the subscription; `deps`
 * explicitly requests an immediate refresh when the query changes.
 */
function usePollResource(controller, key, loader, deps = []) {
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const [, setRevision] = useState(0)
  useEffect(() => {
    if (!controller) return undefined
    const unsubscribeState = controller.subscribe(() => setRevision((revision) => revision + 1))
    const deactivate = controller.activate(key, (context) => loaderRef.current(context), { autoRun: false })
    return () => {
      deactivate()
      unsubscribeState()
    }
  }, [controller, key])
  useEffect(() => {
    if (controller) controller.refresh().catch(() => {})
  }, [controller, key, ...deps])
  return controller ? controller.get(key) : EMPTY_POLL_STATE
}

Object.assign(MV, { POLL_BACKOFF_MS, EMPTY_POLL_STATE, createPollController, usePollResource })
