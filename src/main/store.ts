import { app } from 'electron'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { History } from '../shared/history'
import { EMPTY, type Data } from '../shared/ipc'

const file = (name: string) => path.join(app.getPath('userData'), name)
const DATA = 'plumb.json'
const HISTORY = 'history.json'

export function loadData(): Data {
  try {
    const saved = JSON.parse(readFileSync(file(DATA), 'utf8')) as Partial<Data>
    return { ...EMPTY, ...saved, settings: { ...EMPTY.settings, ...saved.settings } }
  } catch {
    return EMPTY
  }
}

export function loadHistory(): History {
  try {
    return JSON.parse(readFileSync(file(HISTORY), 'utf8')) as History
  } catch {
    return {}
  }
}

function write(name: string, value: unknown) {
  // Renaming is atomic, so a crash mid-write cannot lose what was there.
  writeFileSync(`${file(name)}.tmp`, JSON.stringify(value))
  renameSync(`${file(name)}.tmp`, file(name))
}
export const saveData = (data: Data) => write(DATA, data)
export const saveHistory = (history: History) => write(HISTORY, history)

export function deleteAll() {
  for (const name of [DATA, HISTORY]) rmSync(file(name), { force: true })
}
