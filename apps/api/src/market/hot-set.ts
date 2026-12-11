/**
 * Keeps the keys people are looking at warm (PLAN §2.5): a key someone asked for in the last
 * `HOT_SET_IDLE_MS` is refreshed a little before its TTL runs out, so viewers hit the cache, not
 * CoinGecko. With nobody asking, it pauses; the next request resumes it. Timers stretch with the
 * budget. A "pinned" key stays warm without viewers: S09's alert engine pins what active alerts
 * read, so evaluation never depends on someone having the screen open (pre-mortem #13).
 *
 * In-process timers rather than pg-boss cron: the intervals pause and stretch with demand and budget.
 */
import { HOT_SET_IDLE_MS } from '@kanjo/domain'

interface Task {
  key: string
  everyMs: number
  run: () => Promise<unknown>
  lastDemand: number
  lastRun: number
  pins: Set<string>
  failures: number
}

const TICK_MS = 5_000
/** Refresh at 80 % of the TTL so a demanded key never goes stale between runs. */
export const AHEAD = 0.8
const FORGET_AFTER_MS = 60 * 60_000
const MAX_TASKS = 300

export class HotSet {
  private tasks = new Map<string, Task>()
  private timer: NodeJS.Timeout | null = null
  private ticking = false
  runs = 0

  constructor(private readonly stretch: () => number) {}

  /** Someone just read `key`; keep it warm by calling `run` every `everyMs` (× stretch) while asked for. */
  demand(key: string, everyMs: number, run: () => Promise<unknown>) {
    const now = Date.now()
    const task = this.tasks.get(key)
    if (task) {
      task.lastDemand = now
      return
    }
    if (this.tasks.size >= MAX_TASKS) this.forgetOldest()
    this.tasks.set(key, { key, everyMs, run, lastDemand: now, lastRun: now, pins: new Set(), failures: 0 })
  }

  /** Keep `key` warm with no viewers until `source` unpins it. */
  pin(source: string, key: string, everyMs: number, run: () => Promise<unknown>) {
    this.demand(key, everyMs, run)
    this.tasks.get(key)?.pins.add(source)
  }

  unpin(source: string, key: string) {
    this.tasks.get(key)?.pins.delete(source)
  }

  start() {
    this.timer ??= setInterval(() => void this.tick(), TICK_MS)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  report() {
    const now = Date.now()
    const tasks = [...this.tasks.values()].map((task) => ({
      key: task.key,
      active: this.isActive(task, now),
      pinned: [...task.pins],
      everySeconds: Math.round((task.everyMs * this.stretch()) / 1000),
      lastRunSecondsAgo: Math.round((now - task.lastRun) / 1000),
      lastDemandSecondsAgo: Math.round((now - task.lastDemand) / 1000),
      failures: task.failures,
    }))
    return { running: tasks.some((task) => task.active), runs: this.runs, tasks }
  }

  private isActive(task: Task, now: number) {
    return task.pins.size > 0 || now - task.lastDemand < HOT_SET_IDLE_MS
  }

  private async tick() {
    if (this.ticking) return
    this.ticking = true
    try {
      const now = Date.now()
      for (const task of this.tasks.values()) {
        if (!this.isActive(task, now)) {
          if (now - task.lastDemand > FORGET_AFTER_MS) this.tasks.delete(task.key)
          continue
        }
        if (Date.now() - task.lastRun < task.everyMs * this.stretch()) continue
        task.lastRun = Date.now()
        this.runs += 1
        try {
          await task.run()
          task.failures = 0
        } catch {
          task.failures += 1 // the cache keeps serving the last good copy with its age
        }
      }
    } finally {
      this.ticking = false
    }
  }

  private forgetOldest() {
    let oldest: Task | null = null
    for (const task of this.tasks.values()) if (!task.pins.size && (!oldest || task.lastDemand < oldest.lastDemand)) oldest = task
    if (oldest) this.tasks.delete(oldest.key)
  }
}
