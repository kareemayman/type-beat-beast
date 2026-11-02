// What the app sends YouTube for a beat's video, from the user's templates in Settings (see "YouTube title" and
// "YouTube description" under Decisions in CLAUDE.md).
import { capitalizeWords } from './beatstars'
import { parseKey, type BeatKey } from './parseBeatName'

// YouTube's limits: a title up to 100 characters, a description up to 5,000 bytes, and neither may hold "<" or ">".
export const VIDEO_TITLE_LIMIT = 100
export const DESCRIPTION_LIMIT = 5000

// What the templates' placeholders stand for, for one beat.
export interface VideoValues {
  beatName: string
  artist: string
  bpm: string
  key: string // as the file names write it, see descriptionKey
  credits: string // see credits
  beatStarsLink: string
}

// The placeholders, for the hints in Settings.
export const PLACEHOLDERS: (keyof VideoValues)[] = ['beatName', 'artist', 'bpm', 'key', 'credits', 'beatStarsLink']

// Swaps each {placeholder} for its value. One the app doesn't know stays as written, so a typo shows in the preview.
export function fillTemplate(template: string, values: VideoValues): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(values, name) ? values[name as keyof VideoValues] : whole))
}

// The video's title and description: the templates filled in, with the beat name capitalized like BeatStars' and
// the artist's full name.
export function videoTitle(template: string, values: VideoValues): string {
  return fillTemplate(template, prepared(values)).trim()
}

export function videoDescription(template: string, values: VideoValues): string {
  return fillTemplate(template, prepared(values))
}

const prepared = (values: VideoValues): VideoValues => ({ ...values, beatName: capitalizeWords(values.beatName), artist: values.artist.trim() })

// A beat's values for the templates, from its details: the page has them in the beat details, the main process in the
// run's request. The BeatStars link only exists once BeatStars has published.
export function beatValues(beat: { name: string; artist: string; bpm: string | number; key: string; collabs: string[] }, producer: string, beatStarsLink = ''): VideoValues {
  const key = parseKey(beat.key)
  return {
    beatName: beat.name,
    artist: beat.artist,
    bpm: String(beat.bpm),
    key: key ? descriptionKey(key) : beat.key,
    credits: credits(producer, beat.collabs),
    beatStarsLink,
  }
}

// Why YouTube would turn a title or description down, or null when it wouldn't.
export function videoTextProblem(title: string, description: string): string | null {
  if (!title.trim()) return 'The YouTube title is empty. Fill it in the beat details (More → YouTube title).'
  if ([...title].length > VIDEO_TITLE_LIMIT) return `The YouTube title is over ${VIDEO_TITLE_LIMIT} characters. Shorten it in the beat details (More → YouTube title).`
  if (/[<>]/.test(title)) return 'YouTube titles can\'t have "<" or ">". Change the title in the beat details (More → YouTube title).'
  if (new TextEncoder().encode(description).length > DESCRIPTION_LIMIT) return 'The YouTube description is too long: YouTube takes up to 5,000 bytes. Shorten the template in Settings → YouTube.'
  if (/[<>]/.test(description)) return 'YouTube descriptions can\'t have "<" or ">". Change the template in Settings → YouTube.'
  return null
}

// The credits line's inside: "prod. <producer>", or "prod. <producer> x <collab>" (" x " between every name), with the
// collaborators as the file name spells them. Empty when there's no name at all.
export function credits(producer: string, collabs: string[]): string {
  const names = [producer, ...collabs].map((name) => name.trim()).filter(Boolean)
  return names.length ? `prod. ${names.join(' x ')}` : ''
}

// A description with {credits} names the producer, so it needs their name from Settings → YouTube. Null when it has one,
// or doesn't credit anyone.
export function creditsProblem(template: string, producer: string): string | null {
  return template.includes('{credits}') && !producer.trim() ? "Fill in your producer name for the description's credits: Settings → YouTube → Producer name." : null
}

// The key the way the user's file names write it: "C#min", "Cmaj", or just "Eb" without major or minor.
export function descriptionKey({ tonic, mode }: BeatKey): string {
  return mode ? `${tonic}${mode === 'minor' ? 'min' : 'maj'}` : tonic
}
