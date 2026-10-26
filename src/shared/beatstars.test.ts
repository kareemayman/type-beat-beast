import { describe, expect, it } from 'vitest'
import { beatStarsKey, beatStarsTitle, collabAccountFor, collabMatches } from './beatstars'

// BeatStars' Key list, read from the track form on 2026-10-20 (leaving out NONE).
const ON_BEATSTARS = [
  'A_FLAT_MINOR', 'A_FLAT_MAJOR', 'A_MINOR', 'A_MAJOR', 'A_SHARP_MINOR', 'A_SHARP_MAJOR', 'B_FLAT_MINOR', 'B_FLAT_MAJOR', 'B_MINOR',
  'B_MAJOR', 'C_FLAT_MAJOR', 'C_MINOR', 'C_MAJOR', 'C_SHARP_MINOR', 'C_SHARP_MAJOR', 'D_FLAT_MINOR', 'D_FLAT_MAJOR', 'D_MINOR',
  'D_MAJOR', 'D_SHARP_MINOR', 'D_SHARP_MAJOR', 'E_FLAT_MINOR', 'E_FLAT_MAJOR', 'E_MINOR', 'E_MAJOR', 'F_MINOR', 'F_MAJOR',
  'F_SHARP_MINOR', 'F_SHARP_MAJOR', 'G_FLAT_MAJOR', 'G_MINOR', 'G_MAJOR', 'G_SHARP_MINOR', 'G_SHARP_MAJOR',
]

describe('beatStarsTitle', () => {
  const artist = 'Rich Amiri'

  it("writes the user's title, with every word of the name capitalized", () => {
    expect(beatStarsTitle('roadster', artist)).toBe('Roadster [BUY 2, GET 1] - Rich Amiri Type Beat') // as published, 2026-10-20
    expect(beatStarsTitle(' 8  bit ', artist)).toBe('8 Bit [BUY 2, GET 1] - Rich Amiri Type Beat')
    expect(beatStarsTitle('DnB dreams', artist)).toBe('DnB Dreams [BUY 2, GET 1] - Rich Amiri Type Beat')
  })

  it('switches to the short form over 60 characters', () => {
    const longest = beatStarsTitle('x'.repeat(22), artist) // the longest name the full form fits
    expect(longest).toHaveLength(60)
    expect(longest).toContain('- Rich Amiri Type Beat')
    expect(beatStarsTitle('somethings never change', artist)).toBe('Somethings Never Change [BUY 2 GET 1] Amiri Type Beat')
  })

  it("uses another artist's name, and their last name in the short form", () => {
    expect(beatStarsTitle('roadster', 'Ken Carson')).toBe('Roadster [BUY 2, GET 1] - Ken Carson Type Beat')
    expect(beatStarsTitle('somethings never change', ' Ken  Carson ')).toBe('Somethings Never Change [BUY 2 GET 1] Carson Type Beat')
    expect(beatStarsTitle('somethings never change', 'Che')).toBe('Somethings Never Change [BUY 2, GET 1] - Che Type Beat')
  })

  it('gives up when even the short form is too long, or a name is missing', () => {
    expect(beatStarsTitle('x'.repeat(30), artist)).toHaveLength(60)
    expect(beatStarsTitle('x'.repeat(31), artist)).toBeNull()
    expect(beatStarsTitle('  ', artist)).toBeNull()
    expect(beatStarsTitle('roadster', '  ')).toBeNull()
  })
})

describe('collabAccountFor', () => {
  const accounts = [
    { name: 'wecomeCarson', account: 'welcomecarson' },
    { name: 'sky', account: 'prodbysky' },
  ]

  it('finds the remembered account for a spelling, whatever the case', () => {
    expect(collabAccountFor('wecomeCarson', accounts)).toBe('welcomecarson')
    expect(collabAccountFor(' SKY ', accounts)).toBe('prodbysky')
  })

  it('has none for a spelling it was never told about', () => {
    expect(collabAccountFor('welcomeCarson', accounts)).toBeNull()
    expect(collabAccountFor('sky', [])).toBeNull()
  })
})

describe('collabMatches', () => {
  it('matches when the picked account has the name in it, whatever the case or symbols', () => {
    expect(collabMatches('welcomeCarson', 'welcomecarson')).toBe(true)
    expect(collabMatches('welcomeCarson', 'Welcome_Carson · Producer 50%')).toBe(true)
    expect(collabMatches('sky', 'prodbysky')).toBe(true)
  })

  it("doesn't match a typo or another account, so the review asks for a look", () => {
    expect(collabMatches('wecomeCarson', 'welcomecarson')).toBe(false)
    expect(collabMatches('prodcozee', 'whereiscozee')).toBe(false)
    expect(collabMatches('  ', 'anyone')).toBe(false)
  })
})

describe('beatStarsKey', () => {
  it('names the key the way BeatStars lists it', () => {
    expect(beatStarsKey({ tonic: 'D#', mode: 'minor' })).toBe('D_SHARP_MINOR') // roadster, from the recording
    expect(beatStarsKey({ tonic: 'F', mode: 'minor' })).toBe('F_MINOR')
    expect(beatStarsKey({ tonic: 'Bb', mode: 'major' })).toBe('B_FLAT_MAJOR')
    expect(beatStarsKey({ tonic: 'Cb', mode: 'major' })).toBe('C_FLAT_MAJOR')
  })

  it('uses the other name for keys BeatStars leaves out', () => {
    expect(beatStarsKey({ tonic: 'Gb', mode: 'minor' })).toBe('F_SHARP_MINOR')
    expect(beatStarsKey({ tonic: 'Cb', mode: 'minor' })).toBe('B_MINOR')
    expect(beatStarsKey({ tonic: 'E#', mode: 'major' })).toBe('F_MAJOR')
    expect(beatStarsKey({ tonic: 'B#', mode: 'minor' })).toBe('C_MINOR')
    expect(beatStarsKey({ tonic: 'Fb', mode: 'major' })).toBe('E_MAJOR')
  })

  it('only ever picks a key on the list, and can reach every one', () => {
    const picked = new Set<string | null>()
    for (const letter of 'ABCDEFG')
      for (const accidental of ['', '#', 'b'])
        for (const mode of ['major', 'minor'] as const) picked.add(beatStarsKey({ tonic: letter + accidental, mode }))
    expect([...picked].sort()).toEqual([...ON_BEATSTARS].sort())
  })

  it('needs major or minor', () => {
    expect(beatStarsKey({ tonic: 'Eb', mode: null })).toBeNull()
  })
})
