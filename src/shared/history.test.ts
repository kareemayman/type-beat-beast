import { describe, expect, it } from 'vitest'
import type { RunRequest } from './api'
import { cleanRecords, newRecord, stopInterrupted, STEP_IDS, type RunRecord } from './history'

const REQUEST: RunRequest = {
  project: 'F:\\Projects\\Beats 2026\\10\\roadster - 140 D#m.flp',
  beatName: 'roadster',
  tagIndex: 11,
  stems: true,
  artist: 'Rich Amiri',
  bpm: 140,
  key: 'D# min',
  cover: 'C:\\Users\\karee\\Downloads\\Rich amiri.jpg',
  bsFile: 'mp3',
  collabs: ['welcomeCarson'],
  videoTitle: '',
  publishAt: '',
}
const OCT_28 = new Date(2026, 9, 28, 14, 0).getTime()

describe('newRecord', () => {
  it('starts with every step to come, running', () => {
    const record = newRecord('run-1', 4242, REQUEST, OCT_28)
    expect(record).toMatchObject({ id: 'run-1', owner: 4242, beatName: 'roadster', bpm: 140, key: 'D# min', collabs: ['welcomeCarson'], started: OCT_28, ended: null, result: 'running' })
    expect(STEP_IDS.map((id) => record.steps[id].status)).toEqual(['queued', 'queued', 'queued', 'queued', 'queued', 'queued', 'queued'])
    expect(record).toMatchObject({ project: REQUEST.project, cover: REQUEST.cover, folder: null, beatStarsLink: null, video: null })
  })

  it('skips "Pack stems" when stems are off', () => {
    expect(newRecord('run-1', 4242, { ...REQUEST, stems: false }, OCT_28).steps.rar.status).toBe('skipped')
  })
})

describe('stopInterrupted', () => {
  // A run whose app went away while it rendered the tagged MP3.
  function cutShort(owner: number): RunRecord {
    const record = newRecord('run-1', owner, REQUEST, OCT_28)
    record.steps.wav = { status: 'done', seconds: 45, log: ['Rendered roadster - 140 D#m.wav in 45 s'] }
    record.steps.mp3 = { status: 'running', seconds: 0, log: [] }
    return record
  }

  it('stops runs whose app is gone, and puts the step they were on back in line', () => {
    const [stopped] = stopInterrupted([cutShort(1111)], () => false)
    expect(stopped.result).toBe('stopped')
    expect(stopped.ended).toBe(OCT_28 + 45_000)
    expect(stopped.steps.mp3.status).toBe('queued')
    expect(stopped.steps.wav.status).toBe('done')
  })

  it('leaves runs alone while their app is running, and finished ones', () => {
    const running = cutShort(2222)
    const done = { ...newRecord('run-2', 1111, REQUEST, OCT_28), result: 'done' as const, ended: OCT_28 + 300_000 }
    expect(stopInterrupted([running, done], (pid) => pid === 2222)).toEqual([running, done])
  })
})

describe('cleanRecords', () => {
  it('keeps well-formed records and leaves out the rest', () => {
    const good = newRecord('run-1', 4242, REQUEST, OCT_28)
    const published = { ...good, id: 'run-2', beatStarsLink: 'https://www.beatstars.com/beat/roadster-1234', video: { id: 'abc123', publishAt: '2026-10-29T17:00:00.000Z' } }
    const noSteps = { ...good, id: 'run-3', steps: { wav: good.steps.wav } }
    const badStatus = { ...good, id: 'run-4', steps: { ...good.steps, bs: { status: 'paused', seconds: 0, log: [] } } }
    const badVideo = { ...good, id: 'run-5', video: { id: 'abc123' } }
    expect(cleanRecords([good, published, noSteps, badStatus, badVideo, null, 'run']).map((record) => record.id)).toEqual(['run-1', 'run-2'])
  })

  it('reads anything but a list as no records', () => {
    expect(cleanRecords({ runs: [] })).toEqual([])
    expect(cleanRecords(null)).toEqual([])
  })
})
