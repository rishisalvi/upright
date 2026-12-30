import { app } from 'electron'
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { History } from '../shared/history'
import { EMPTY, type Data } from '../shared/ipc'

const file = (name: string) => path.join(app.getPath('userData'), name)
const DATA = 'upright.json'
const HISTORY = 'history.json'

/** What the app was called before, newest first. */
const OLD_NAMES = ['Sproing', 'Plumb']
const old = (from: string, name: string) => path.join(app.getPath('userData'), '..', from, name)
const oldData = (from: string) => old(from, `${from.toLowerCase()}.json`)

/**
 * Brings the calibration along on the first launch under the new name. Chromium's Preferences come too, because
 * they hold the salt behind the camera ids that calibrations refer to. Must run before the app is ready.
 */
export function moveIn() {
  if (existsSync(file('Preferences'))) return
  const from = OLD_NAMES.find((name) => existsSync(oldData(name)))
  if (!from) return
  copyFileSync(oldData(from), file(DATA))
  for (const name of [HISTORY, 'Preferences']) {
    if (existsSync(old(from, name))) copyFileSync(old(from, name), file(name))
  }
}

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
  const before = OLD_NAMES.flatMap((name) => [oldData(name), old(name, HISTORY)])
  for (const path of [file(DATA), file(HISTORY), ...before]) rmSync(path, { force: true })
}
