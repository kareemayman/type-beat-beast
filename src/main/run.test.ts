import { describe, expect, it } from 'vitest'
import { cleanRunRequest, isRealStep } from './run'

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
