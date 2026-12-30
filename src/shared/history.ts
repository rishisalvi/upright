import type { State } from './tracker'

/** Seconds spent [good, slouching, too close], by local day and hour. Nothing else is kept. */
export type Bucket = [number, number, number]
export type History = Record<string, Record<number, Bucket>>

const INDEX: Partial<Record<State, number>> = { good: 0, slouching: 1, too_close: 2 }
const DAYS = 7

const dayKey = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')

/** Changes `history` in place, because it runs on every frame. */
export function record(history: History, now: Date, state: State, seconds: number) {
  const index = INDEX[state]
  if (index === undefined) return
  const bucket = ((history[dayKey(now)] ??= {})[now.getHours()] ??= [0, 0, 0])
  bucket[index]! += seconds
}

export const lastDays = (now: Date): { key: string; date: Date }[] =>
  Array.from({ length: DAYS }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DAYS - 1 - i))
    return { key: dayKey(date), date }
  })

/** Drops everything older than the week on show. */
export function prune(history: History, now: Date): History {
  const keep = new Set(lastDays(now).map((d) => d.key))
  return Object.fromEntries(Object.entries(history).filter(([key]) => keep.has(key)))
}

/** Under a minute says nothing useful, so it counts as no data. */
export function summarize(buckets: Bucket[]): { percent: number; seconds: number } | null {
  const [good, total] = buckets.reduce(([g, t], b) => [g + b[0], t + b[0] + b[1] + b[2]], [0, 0])
  return total! < 60 ? null : { percent: Math.round((100 * good!) / total!), seconds: total! }
}
