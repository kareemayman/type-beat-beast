// What the app types into BeatStars' track form, worked out from the beat details (see "BeatStars" in CLAUDE.md).
import type { BeatKey } from './parseBeatName'
import type { CollabAccount } from './settings'

// BeatStars' title box counts up to 60 characters.
export const TITLE_LIMIT = 60

// A beat name with every word starting with a capital, as both titles have it ("somethings never change" →
// "Somethings Never Change"). The rest of each word stays as typed.
export function capitalizeWords(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

// The user's titles (CLAUDE.md, "BeatStars title" and "Artist"): the beat name capitalized, then the deal and the
// artist, or the short form with the artist's last name when that's over the limit. Null when even the short one
// is, so the user picks a shorter name.
export function beatStarsTitle(beatName: string, artist: string): string | null {
  const name = capitalizeWords(beatName)
  const full = artist.trim().replace(/\s+/g, ' ')
  if (!name || !full) return null
  const titles = [`${name} [BUY 2, GET 1] - ${full} Type Beat`, `${name} [BUY 2 GET 1] ${full.split(' ').at(-1)} Type Beat`]
  return titles.find((title) => title.length <= TITLE_LIMIT) ?? null
}

const ACCIDENTAL: Record<string, string> = { '#': '_SHARP', b: '_FLAT' }

// BeatStars' Key list has every major and minor except these, so they go by the key's other name.
const OTHER_NAME: Record<string, string> = {
  C_FLAT_MINOR: 'B_MINOR',
  G_FLAT_MINOR: 'F_SHARP_MINOR',
  B_SHARP_MAJOR: 'C_MAJOR',
  B_SHARP_MINOR: 'C_MINOR',
  E_SHARP_MAJOR: 'F_MAJOR',
  E_SHARP_MINOR: 'F_MINOR',
  F_FLAT_MAJOR: 'E_MAJOR',
  F_FLAT_MINOR: 'E_MINOR',
}

// The BeatStars username remembered for a collaborator's file-name spelling (Settings → Collabs), whatever the case.
export function collabAccountFor(name: string, accounts: CollabAccount[]): string | null {
  return accounts.find((entry) => entry.name.toLowerCase() === name.trim().toLowerCase())?.account ?? null
}

// Whether what BeatStars shows for a picked collaborator has their name from the file in it, comparing only letters
// and digits, whatever the case ("welcomeCarson" is in "Welcome_Carson · Producer"). A typo in the file name
// ("wecomeCarson") doesn't match, so the review asks the user to check that one.
export function collabMatches(name: string, picked: string): boolean {
  const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
  return letters(name) !== '' && letters(picked).includes(letters(name))
}

// The key as BeatStars' Key list names it ("D#" minor → D_SHARP_MINOR). Null without major or minor: BeatStars
// needs one, so the user has to say which.
export function beatStarsKey({ tonic, mode }: BeatKey): string | null {
  if (!mode) return null
  const value = `${tonic.charAt(0)}${ACCIDENTAL[tonic.slice(1)] ?? ''}_${mode.toUpperCase()}`
  return OTHER_NAME[value] ?? value
}
