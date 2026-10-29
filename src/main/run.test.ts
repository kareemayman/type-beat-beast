import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cleanRunRequest, clearLeftoverRuns, isRealStep } from './run'

describe('cleanRunRequest', () => {
  const good = {
    project: 'F:\\Projects\\Beats 2026\\10\\flowers - 140 Em.flp',
    beatName: 'flowers',
    tagIndex: 11,
    stems: true,
    artist: 'Rich Amiri',
    bpm: 140,
    key: 'E min',
    cover: 'C:\\Users\\me\\Desktop\\rich amiri_.jpg',
    bsFile: 'mp3',
    collabs: ['welcomeCarson'],
    videoTitle: '',
    publishAt: '',
  }

  it('lets a well-formed request through', () => {
    expect(cleanRunRequest(good)).toEqual(good)
    expect(cleanRunRequest({ ...good, tagIndex: null, stems: false, bsFile: 'wav' })).toEqual({ ...good, tagIndex: null, stems: false, bsFile: 'wav' })
    expect(cleanRunRequest({ ...good, cover: 'D:\\Covers\\art.PNG' })).toEqual({ ...good, cover: 'D:\\Covers\\art.PNG' })
    const youTube = { videoTitle: 'Flowers (prod. kriko)', publishAt: '2026-10-30T15:30' }
    expect(cleanRunRequest({ ...good, ...youTube })).toEqual({ ...good, ...youTube })
  })

  it('turns away anything else', () => {
    for (const bad of [
      null,
      'flowers',
      { ...good, project: 'C:\\Windows\\notepad.exe' },
      { ...good, tagIndex: 0 },
      { ...good, tagIndex: 126 },
      { ...good, tagIndex: '11' },
      { ...good, stems: 'yes' },
      { ...good, beatName: 42 },
      { ...good, bpm: 140.5 },
      { ...good, bpm: 20 },
      { ...good, key: 5 },
      { ...good, bsFile: 'flac' },
      { ...good, collabs: 'welcomeCarson' },
      { ...good, collabs: ['welcomeCarson', ''] },
      { ...good, collabs: [42] },
      { ...good, collabs: Array(11).fill('sky') },
      { ...good, artist: '  ' },
      { ...good, artist: 7 },
      { ...good, videoTitle: undefined },
      { ...good, videoTitle: 'x'.repeat(201) },
      { ...good, publishAt: 'tomorrow' },
      { ...good, publishAt: '2026-10-30' },
    ]) {
      expect(cleanRunRequest(bad)).toBeNull()
    }
  })

  it('only lets an image through as the cover, since it gets uploaded to BeatStars', () => {
    for (const cover of ['', 'C:\\Users\\me\\Documents\\passwords.txt', 'C:\\Users\\me\\cover.jpg.exe', 42]) expect(cleanRunRequest({ ...good, cover })).toBeNull()
  })

  it('keeps only the fields it knows', () => {
    expect(cleanRunRequest({ ...good, extra: 'ignored' })).toEqual(good)
  })
})

describe('isRealStep', () => {
  it('knows which steps the main process does', () => {
    expect(['wav', 'mp3', 'rar', 'bs', 'publish', 'ytv', 'yts', 'tidy'].every(isRealStep)).toBe(true)
    expect(['nope', 'run'].some(isRealStep)).toBe(false)
  })
})

describe('clearLeftoverRuns', () => {
  // A stand-in for Windows' temp folder, so the real one is never touched.
  const temp = mkdtempSync(join(tmpdir(), 'tbb-'))
  afterAll(() => rmSync(temp, { recursive: true, force: true }))
  function runFolder(name: string, owner?: number): string {
    const folder = join(temp, name)
    mkdirSync(join(folder, 'untagged'), { recursive: true })
    writeFileSync(join(folder, 'untagged', 'flowers - 140 Em_Master.wav'), 'audio')
    if (owner) writeFileSync(join(folder, 'owner.pid'), String(owner))
    return folder
  }

  it('deletes the folders of runs whose app is gone, and keeps ones a running app may be using', async () => {
    runFolder('tbb-run-crashed', 1111)
    runFolder('tbb-run-running', 2222) // another copy of the app, still open
    const old = runFolder('tbb-run-old') // from before owner files, three days old
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60_000)
    utimesSync(old, threeDaysAgo, threeDaysAgo)
    runFolder('tbb-run-new') // from before owner files, made just now
    runFolder('tbb-video', 1111) // not a run folder

    expect((await clearLeftoverRuns(temp, (pid) => pid === 2222)).sort()).toEqual(['tbb-run-crashed', 'tbb-run-old'])
    expect(readdirSync(temp).sort()).toEqual(['tbb-run-new', 'tbb-run-running', 'tbb-video'])
  })
})
