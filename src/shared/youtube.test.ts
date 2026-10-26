import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './settings'
import { credits, descriptionKey, fillTemplate, videoDescription, videoTitle, type VideoValues } from './youtube'

const roadster: VideoValues = {
  beatName: 'roadster',
  artist: 'Rich Amiri',
  bpm: '140',
  key: 'D#min',
  credits: 'prod. kriko',
  beatStarsLink: 'https://www.beatstars.com/beat/roadster-26458319',
}

describe('videoTitle', () => {
  it("writes the user's title, with the beat name capitalized like BeatStars'", () => {
    expect(videoTitle(DEFAULT_SETTINGS.videoTitle, roadster)).toBe('[FREE] Rich Amiri Type Beat - "Roadster"')
    expect(videoTitle(DEFAULT_SETTINGS.videoTitle, { ...roadster, beatName: 'somethings never change', artist: ' Ken Carson ' })).toBe(
      '[FREE] Ken Carson Type Beat - "Somethings Never Change"',
    )
  })

  it('leaves a placeholder it doesn\'t know as written, so a typo shows', () => {
    expect(videoTitle('{artst} Type Beat - {beatName}', roadster)).toBe('{artst} Type Beat - Roadster')
  })
})

describe('videoDescription', () => {
  it("fills in the user's template", () => {
    const description = videoDescription(DEFAULT_SETTINGS.videoDescription, { ...roadster, credits: credits('kriko', ['welcomeCarson']) })
    expect(description).toContain('💰 Download/Purchase | Untagged: https://www.beatstars.com/beat/roadster-26458319\n')
    expect(description).toContain('Credits: (prod. kriko x welcomeCarson)\n')
    expect(description).toContain('Key: D#min\nBPM: 140\n')
    expect(description).not.toMatch(/\{\w+\}/)
  })
})

describe('fillTemplate', () => {
  it('swaps every placeholder, as often as it comes up', () => {
    expect(fillTemplate('{bpm} BPM · {bpm}', roadster)).toBe('140 BPM · 140')
  })

  it("doesn't take a name from the object's prototype", () => {
    expect(fillTemplate('{toString}', roadster)).toBe('{toString}')
  })
})

describe('credits', () => {
  it('names kriko alone, or with each collaborator', () => {
    expect(credits('kriko', [])).toBe('prod. kriko')
    expect(credits('kriko', ['welcomeCarson'])).toBe('prod. kriko x welcomeCarson')
    expect(credits('kriko', ['welcomeCarson', 'sky'])).toBe('prod. kriko x welcomeCarson x sky')
  })
})

describe('descriptionKey', () => {
  it('writes the key like the file names', () => {
    expect(descriptionKey({ tonic: 'C#', mode: 'minor' })).toBe('C#min')
    expect(descriptionKey({ tonic: 'C', mode: 'major' })).toBe('Cmaj')
    expect(descriptionKey({ tonic: 'Eb', mode: null })).toBe('Eb')
  })
})
