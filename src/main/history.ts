import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { cleanRecords, stopInterrupted, type RunRecord } from '../shared/history'
import { isRunning } from './processes'

// The History screen's runs, newest first, in history.json in the app's data folder. The main process owns the file,
// like settings.json. Every save reads it fresh and changes only its own run, so two copies of the app sharing the
// data folder (the dev app and the built one) can't undo each other's records.
const file = () => join(app.getPath('userData'), 'history.json')
const KEEP = 500 // a couple of years of beats

let writing: Promise<unknown> = Promise.resolve()

async function read(): Promise<RunRecord[]> {
  let text: string
  try {
    text = await readFile(file(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [] // no run recorded yet
    throw error
  }
  try {
    return cleanRecords(JSON.parse(text))
  } catch (error) {
    // A damaged file shouldn't stop new runs from being recorded. It's kept beside the new one, in case it matters.
    console.error('History file unreadable, starting a new one:', error)
    await rename(file(), `${file()}.damaged`).catch(() => {})
    return []
  }
}

// One change at a time: read the file, change it (null: nothing to change), write it into a temporary file that then
// replaces the real one, so a crash mid-write can't leave half a file behind.
function update(change: (records: RunRecord[]) => RunRecord[] | null): Promise<void> {
  const done = writing
    .catch(() => {})
    .then(async () => {
      const records = change(await read())
      if (!records) return
      await mkdir(dirname(file()), { recursive: true })
      await writeFile(`${file()}.tmp`, JSON.stringify(records))
      await rename(`${file()}.tmp`, file())
    })
  writing = done
  return done
}

export async function loadHistory(): Promise<RunRecord[]> {
  await writing.catch(() => {})
  return read()
}

// Saves a run's record as it is now. A copy goes in, since the run keeps changing its record while the save waits.
export function saveRun(record: RunRecord): Promise<void> {
  const copy = structuredClone(record)
  return update((records) => [copy, ...records.filter((r) => r.id !== copy.id)].sort((a, b) => b.started - a.started).slice(0, KEEP))
}

// At start-up: runs still marked as running by a copy of the app that's gone were cut short, so they're stopped.
export function closeInterruptedRuns(): Promise<void> {
  return update((records) => (records.some((record) => record.result === 'running') ? stopInterrupted(records, isRunning) : null))
}
