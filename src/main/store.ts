import { app } from 'electron'
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { History } from '../shared/history'
import { EMPTY, type Data } from '../shared/ipc'

const file = (name: string) => path.join(app.getPath('userData'), name)
const DATA = 'sproing.json'
const HISTORY = 'history.json'

/** Where everything was while the app was called Plumb. */
const old = (name: string) => path.join(app.getPath('userData'), '../Plumb', name)

/**
 * Brings the calibration along on the first launch under the new name. Chromium's Preferences come too, because
 * they hold the salt behind the camera ids that calibrations refer to. Must run before the app is ready.
 */
export function moveIn() {
  if (existsSync(file('Preferences'))) return
  for (const [from, to] of [['plumb.json', DATA], [HISTORY, HISTORY], ['Preferences', 'Preferences']] as const) {
    if (existsSync(old(from))) copyFileSync(old(from), file(to))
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
  for (const path of [file(DATA), file(HISTORY), old('plumb.json'), old(HISTORY)]) rmSync(path, { force: true })
}
