import { parseKey, type BeatKey } from '../../../shared/parseBeatName'
import type { MixerTrack, ProjectInfo } from '../../../shared/project'
import { credits, descriptionKey, type VideoValues } from '../../../shared/youtube'

export interface Cover {
  url: string // blob: URL for the preview
  name: string
  path: string
}

export type TagSource = 'remembered' | 'guessed' | 'picked' | 'none'

// Everything the New beat screen knows about the beat being worked on. Name, BPM and key stay editable text.
export interface Beat {
  fileName: string
  path: string
  name: string
  bpm: string
  key: string // "F min", "C maj", or just "Eb" when the file name had no major/minor marker
  collabs: string[]
  tracks: MixerTrack[]
  tagIndex: number | null
  tagSource: TagSource
  stems: boolean
  bsFile: 'mp3' | 'wav'
  cover: Cover | null
  artist: string // the "X" in "X Type Beat" in both titles; starts from Settings
  videoTitle: string // this video's own YouTube title; empty means the title from the template in Settings
  publishAt: string // when this video goes live, "YYYY-MM-DDTHH:MM" local time; empty means the next free slot
}

export function emptyBeat(defaults: { stems: boolean; bsFile: 'mp3' | 'wav'; artist: string }): Beat {
  return {
    fileName: '',
    path: '',
    name: '',
    bpm: '',
    key: '',
    collabs: [],
    tracks: [],
    tagIndex: null,
    tagSource: 'none',
    stems: defaults.stems,
    bsFile: defaults.bsFile,
    cover: null,
    artist: defaults.artist,
    videoTitle: '',
    publishAt: '',
  }
}

// Fills the beat from a project the main process read. The cover and the options stay as they were; the artist,
// the video title and the publish time start over, so a change made for one beat doesn't carry over to the next.
export function beatFromProject(project: ProjectInfo, settings: { tagNames: string[]; artist: string }, current: Beat): Beat {
  const parsed = project.beat
  return {
    ...current,
    artist: settings.artist,
    videoTitle: '',
    publishAt: '',
    fileName: project.fileName,
    path: project.path,
    name: parsed.ok ? parsed.beat.name : project.fileName.replace(/\.flp$/i, ''),
    bpm: parsed.ok ? String(parsed.beat.bpm) : '',
    key: parsed.ok ? shortKey(parsed.beat.key) : '',
    collabs: parsed.ok ? parsed.beat.producers.slice(1) : [], // the main producer (the user) always comes first
    tracks: project.tracks,
    ...guessTag(project.tracks, settings.tagNames),
  }
}

// See CLAUDE.md, "Tag detection": a remembered tag name wins, otherwise the last named track is a guess.
export function guessTag(tracks: MixerTrack[], rememberedTags: string[]): Pick<Beat, 'tagIndex' | 'tagSource'> {
  const remembered = new Set(rememberedTags.map((name) => name.toLowerCase()))
  const known = tracks.find((track) => remembered.has(track.name.toLowerCase()))
  if (known) return { tagIndex: known.index, tagSource: 'remembered' }
  const last = tracks.at(-1)
  return last ? { tagIndex: last.index, tagSource: 'guessed' } : { tagIndex: null, tagSource: 'none' }
}

export function shortKey({ tonic, mode }: BeatKey): string {
  if (!mode) return tonic
  return `${tonic} ${mode === 'minor' ? 'min' : 'maj'}`
}

export function longKey(key: string): string {
  return key.replace(/ min$/, ' minor').replace(/ maj$/, ' major')
}

// The beat's values for the YouTube templates. The BeatStars link only exists once BeatStars has published.
export function videoValues(beat: Beat, producer: string, beatStarsLink = ''): VideoValues {
  const key = parseKey(beat.key)
  return {
    beatName: beat.name,
    artist: beat.artist,
    bpm: beat.bpm,
    key: key ? descriptionKey(key) : beat.key,
    credits: credits(producer, beat.collabs),
    beatStarsLink,
  }
}

export function isValidBpm(bpm: string): boolean {
  const n = Number(bpm)
  return Number.isInteger(n) && n >= 40 && n <= 300
}

// Length of one beat in seconds, for animations that move in time with the music. Falls back to 140 BPM.
export function beatSeconds(bpm: string): number {
  return 60 / (isValidBpm(bpm) ? Number(bpm) : 140)
}

export function tagTrack(beat: Beat): MixerTrack | undefined {
  return beat.tracks.find((track) => track.index === beat.tagIndex)
}

const STRIPES = [['#FF6500', '#FF7A26'], ['#38BDF8', '#0EA5E9'], ['#A78BFA', '#8B6FE8'], ['#22C55E', '#16A34A'], ['#FF4D6D', '#F43F5E'], ['#FACC15', '#EAB308']]

// Stand-in artwork for a beat without a cover at hand: stripes in a color picked from its name.
export function coverStripes(name: string): string {
  const sum = [...name].reduce((total, char) => total + char.charCodeAt(0), 0)
  const [a, b] = STRIPES[sum % STRIPES.length]
  return `repeating-linear-gradient(135deg, ${a} 0 8px, ${b} 8px 16px)`
}
