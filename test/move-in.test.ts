import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { EMPTY } from '../src/shared/ipc'
import { launch, profile } from './launch'

test.for(['Sproing', 'Plumb'])('the first launch brings a calibration along from %s, and delete removes both copies', { timeout: 30_000 }, async (name) => {
  let old = ''
  const salt = { electron: { media: { device_id_salt: 'old-salt' } } }
  const s = await launch((folder) => {
    old = path.join(folder, name)
    mkdirSync(old)
    writeFileSync(path.join(old, `${name.toLowerCase()}.json`), JSON.stringify({ ...EMPTY, profiles: [profile], active: 0 }))
    writeFileSync(path.join(old, 'Preferences'), JSON.stringify(salt))
  })
  try {
    const popover = await s.windowNamed('popover')
    const profiles = () =>
      popover.evaluate(
        () =>
          new Promise((done) => {
            window.upright.on('view', (v) => done(v.data.profiles))
            window.upright.send({ type: 'ready' })
          })
      )
    expect(await profiles()).toEqual([profile])
    expect(readFileSync(path.join(s.userData, 'Preferences'), 'utf8')).toContain('old-salt')

    await s.deliver({ type: 'delete-all' })
    expect(await profiles()).toEqual([])
    expect(existsSync(path.join(old, `${name.toLowerCase()}.json`))).toBe(false)
  } finally {
    await s.stop()
  }
})
