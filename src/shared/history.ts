// A beat's run as the History screen shows it. The main process keeps one record per run in history.json and saves it
// after every step, so a run cut short by a crash still shows up.
import type { RunRequest } from './api'

// The pipeline's seven steps, in order. BeatStars' publishing is the second half of its step.
export const STEP_IDS = ['wav', 'mp3', 'rar', 'bs', 'ytv', 'yts', 'tidy'] as const
export type StepId = (typeof STEP_IDS)[number]
export type StepStatus = 'queued' | 'running' | 'needs' | 'done' | 'failed' | 'skipped'

export interface StepRecord {
  status: StepStatus
  seconds: number // time spent on it, every try counted (BeatStars: filling in plus publishing)
  log: string[] // what it did, as its step log showed it
  error?: string // why its last try failed
}

export interface RunRecord {
  id: string
  owner: number // process id of the copy of the app running it: still "running" once that's gone means cut short
  beatName: string
  bpm: number
  key: string // "D# min"
  collabs: string[]
  started: number // ms since 1970
  ended: number | null // null while it runs
  result: 'running' | 'done' | 'stopped'
  steps: Record<StepId, StepRecord>
  project: string // the .flp: in the beat folder once tidied, otherwise where it was
  cover: string // the same
  folder: string | null // the beat folder, once the first render has made it
  beatStarsLink: string | null
  video: { id: string; publishAt: string } | null // on YouTube, and when it goes live (an ISO time)
}

// A new run's record: every step still to come, "Pack stems" skipped when stems are off.
export function newRecord(id: string, owner: number, request: RunRequest, now: number): RunRecord {
  const step = (name: StepId): StepRecord => ({ status: name === 'rar' && !request.stems ? 'skipped' : 'queued', seconds: 0, log: [] })
  return {
    id,
    owner,
    beatName: request.beatName,
    bpm: request.bpm,
    key: request.key,
    collabs: request.collabs,
    started: now,
    ended: null,
    result: 'running',
    steps: Object.fromEntries(STEP_IDS.map((name) => [name, step(name)])) as Record<StepId, StepRecord>,
    project: request.project,
    cover: request.cover,
    folder: null,
    beatStarsLink: null,
    video: null,
  }
}

// Records still running whose app is gone (a crash, or Ctrl+C on `npm run dev`) were cut short: they're stopped.
export function stopInterrupted(records: RunRecord[], running: (pid: number) => boolean): RunRecord[] {
  return records.map((record) => {
    if (record.result !== 'running' || running(record.owner)) return record
    const seconds = STEP_IDS.reduce((sum, id) => sum + record.steps[id].seconds, 0)
    const steps = Object.fromEntries(STEP_IDS.map((id) => [id, { ...record.steps[id], status: record.steps[id].status === 'running' ? 'queued' : record.steps[id].status }]))
    return { ...record, result: 'stopped', ended: record.started + seconds * 1000, steps: steps as Record<StepId, StepRecord> }
  })
}

const fields = (value: unknown) => (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
const text = (value: unknown) => typeof value === 'string'
const texts = (value: unknown) => Array.isArray(value) && value.every(text)
const STATUSES: StepStatus[] = ['queued', 'running', 'needs', 'done', 'failed', 'skipped']

function isStep(value: unknown): boolean {
  const v = fields(value)
  return STATUSES.includes(v.status as StepStatus) && typeof v.seconds === 'number' && texts(v.log) && (v.error === undefined || text(v.error))
}

function isRecord(value: unknown): value is RunRecord {
  const v = fields(value)
  const video = fields(v.video)
  return (
    text(v.id) && typeof v.owner === 'number' && text(v.beatName) && typeof v.bpm === 'number' && text(v.key) && texts(v.collabs) &&
    typeof v.started === 'number' && (v.ended === null || typeof v.ended === 'number') && ['running', 'done', 'stopped'].includes(v.result as string) &&
    STEP_IDS.every((id) => isStep(fields(v.steps)[id])) && text(v.project) && text(v.cover) && (v.folder === null || text(v.folder)) &&
    (v.beatStarsLink === null || text(v.beatStarsLink)) && (v.video === null || (text(video.id) && text(video.publishAt)))
  )
}

// What's in history.json, checked like anything read from disk: records of the wrong shape are left out.
export function cleanRecords(value: unknown): RunRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}
