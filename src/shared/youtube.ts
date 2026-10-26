// What the app sends YouTube for a beat's video, from the user's templates in Settings (see "YouTube title" and
// "YouTube description" under Decisions in CLAUDE.md).
import { capitalizeWords } from './beatstars'
import type { BeatKey } from './parseBeatName'

// YouTube's limits: a title up to 100 characters, a description up to 5,000.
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

// The credits line's inside: "prod. kriko", or "prod. kriko x welcomeCarson" (" x " between every name), with the
// collaborators as the file name spells them.
export function credits(producer: string, collabs: string[]): string {
  return `prod. ${[producer, ...collabs].join(' x ')}`
}

// The key the way the user's file names write it: "C#min", "Cmaj", or just "Eb" without major or minor.
export function descriptionKey({ tonic, mode }: BeatKey): string {
  return mode ? `${tonic}${mode === 'minor' ? 'min' : 'maj'}` : tonic
}
