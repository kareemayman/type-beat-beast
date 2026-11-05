import { describe, expect, it } from 'vitest'
import { cleanSettings, DEFAULT_SETTINGS, savedPart } from './settings'

describe('cleanSettings', () => {
  it('gives the defaults for nothing or junk', () => {
    expect(cleanSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(cleanSettings('not an object')).toEqual(DEFAULT_SETTINGS)
    expect(cleanSettings({})).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps values of the right shape', () => {
    const saved = {
      themePref: 'system',
      askForTips: false,
      stems: false,
      bsShowChrome: false,
      wavBits: '32f',
      videoLook: 'bars',
      publishTime: '20:30',
      artist: 'Ken Carson',
      producerName: 'kriko',
      videoTitle: '{artist} Type Beat - {beatName}',
      videoDescription: '',
      tagNames: ['Purchase your tracks today'],
      flPath: 'F:\\Program Files\\Fl Studio 21\\FL64.exe',
      outputFolder: 'D:\\Beats\\Exports',
      notes: 'my own rules',
    }
    expect(cleanSettings(saved)).toEqual({ ...DEFAULT_SETTINGS, ...saved })
  })

  it('drops values of the wrong shape', () => {
    const saved = { themePref: 'blue', askForTips: 'no', stems: 'yes', bsShowChrome: 1, videoLook: 'blurry', artist: '  ', videoTitle: ' ', videoDescription: 42, mp3Rate: 320, publishTime: '25:00', producerName: '  ', tagNames: 'tag', flPath: 42, outputFolder: null }
    expect(cleanSettings(saved)).toEqual(DEFAULT_SETTINGS)
  })

  it('falls back to the current settings, not the defaults, when a change is bad', () => {
    const current = { ...DEFAULT_SETTINGS, publishTime: '20:30', bsFile: 'wav' as const }
    expect(cleanSettings({ ...current, publishTime: 'later', stems: false }, current)).toEqual({ ...current, stems: false })
  })

  it('keeps collab accounts with both names, without the @, one per spelling', () => {
    const collabAccounts = [
      { name: ' wecomeCarson ', account: '@welcomecarson' },
      { name: 'sky', account: '' },
      { name: '', account: 'prodbysky' },
      { name: 'cozee', account: 42 },
      'prodcozee',
      { name: 'WECOMECARSON', account: 'welcomecarson' },
    ]
    expect(cleanSettings({ collabAccounts }).collabAccounts).toEqual([{ name: 'WECOMECARSON', account: 'welcomecarson' }])
    expect(cleanSettings({ collabAccounts: 'none' }).collabAccounts).toEqual([])
  })

  it('keeps the video details copied from YouTube, until they are copied again or cleared', () => {
    const videoDetails = {
      from: { id: 'made-up-id', title: '[FREE] Rich Amiri Type Beat - "Late Nights"' },
      tags: ['rich amiri type beat', ' ', 42],
      category: { id: '10', title: 'Music' },
      playlists: [{ id: 'PL-made-up', title: 'Rich Amiri Type Beats' }, { id: 7, title: 'broken' }],
    }
    const kept = { ...videoDetails, tags: ['rich amiri type beat'], playlists: [{ id: 'PL-made-up', title: 'Rich Amiri Type Beats' }] }
    expect(cleanSettings({ videoDetails }).videoDetails).toEqual(kept)
    const current = { ...DEFAULT_SETTINGS, videoDetails: kept }
    expect(cleanSettings({ ...current, videoDetails: { tags: [] } }, current).videoDetails).toEqual(kept)
    expect(cleanSettings({ ...current, videoDetails: null }, current).videoDetails).toBeNull()
  })

  it('keeps only real tag names', () => {
    expect(cleanSettings({ tagNames: ['tag', '', '  ', 42, null, 'TAG 2'] }).tagNames).toEqual(['tag', 'TAG 2'])
  })

  it('ignores settings it no longer knows', () => {
    expect(cleanSettings({ sampleRate: '48' })).toEqual(DEFAULT_SETTINGS)
  })
})

describe('savedPart', () => {
  const saved = { ...DEFAULT_SETTINGS, themePref: 'light' as const, publishTime: '20:30' }

  it('gives the touched fields with their saved values', () => {
    expect(savedPart({ themePref: 'light', publishTime: 'not a time' }, saved)).toEqual({ themePref: 'light', publishTime: '20:30' })
  })

  it('leaves out unknown keys, prototype ones included', () => {
    expect(savedPart({ sampleRate: '48', toString: 'x', constructor: 'y' }, saved)).toEqual({})
    expect(savedPart(null, saved)).toEqual({})
  })
})
