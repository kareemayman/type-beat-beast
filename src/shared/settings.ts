import { parseTime } from './schedule'

// A collaborator whose BeatStars account isn't spelled the way the file names have them.
export interface CollabAccount {
  name: string // as the file names spell it, e.g. "wecomeCarson"
  account: string // their BeatStars username, without the @
}

// Something on YouTube the app points to by its id, with the name YouTube shows for it.
export interface Named {
  id: string
  title: string
}

// What every YouTube upload sends besides its title and description, copied from the channel's latest video:
// YouTube Studio's upload defaults only apply to uploads made in Studio (see CLAUDE.md).
export interface VideoDetails {
  from: Named // the video they were copied from
  tags: string[]
  category: Named // e.g. 10, Music
  playlists: Named[] // the playlists that video is in
}

// What fills the YouTube video's 16:9 frame around the cover: a blurred, zoomed copy of it, or black.
export type VideoLook = 'blur' | 'bars'

// The app's settings. The main process keeps them in a file (src/main/settings.ts); the page reads and
// changes them over IPC.
export interface Settings {
  themePref: 'dark' | 'light' | 'system'
  motion: 'full' | 'reduced'
  askForTips: boolean // now and then after a finished run, the tip jar asks (lib/tipJar.ts); "Don't ask again" turns it off
  producerName: string // the user, as the description's {credits} names them ("prod. <name>"); empty until filled in
  stems: boolean
  bsFile: 'mp3' | 'wav'
  freeDownload: boolean
  bsShowChrome: boolean // show the Chrome window while BeatStars gets filled in; off, it works out of sight
  wavBits: '16' | '24' | '32f'
  mp3Rate: '192' | '256' | '320'
  videoLook: VideoLook
  publishTime: string // "HH:MM", local time
  artist: string // the "X" in "X Type Beat", in both titles
  videoTitle: string // the YouTube title's template (placeholders in src/shared/youtube.ts)
  videoDescription: string // the YouTube description's template
  videoDetails: VideoDetails | null // copied from the latest video; null until then
  tagNames: string[] // mixer track names the user has confirmed as their tag
  collabAccounts: CollabAccount[] // collabs whose BeatStars username differs from the file names' spelling
  flPath: string // FL64.exe; empty until the app finds it or the user picks it
  outputFolder: string // where beat folders go; empty means next to each .flp
  notes: string // the Notes window's text
}

// The user's YouTube description (CLAUDE.md, "YouTube description"), with the beat's values as placeholders.
const DEFAULT_DESCRIPTION = `💰 Download/Purchase | Untagged: {beatStarsLink}
🌐 Website: https://beatstars.com/kriko
📧 Email: contactkriko@gmail.com

This beat is free to use for non profit use only!
Commercial use is NOT allowed unless you have purchased a license.

Credits: ({credits})

Key: {key}
BPM: {bpm}

Buy 2 Get 1 Free (Add 3 Beats to Cart)
Buy 3 Get 2 Free (Add 5 Beats to Cart)
Buy 4 Get 3 Free (Add 7 Beats to Cart)`

// The Notes window starts with the naming rules (see CLAUDE.md, "Naming system").
const DEFAULT_NOTES = `beat name - bpm key
→ flowers - 140 Em

main prod x collab prod - beat name - bpm key
→ kriko x welcomeCarson - ozempic - 132 Fmin

minor = m / min
major = M / maj
→ 8 bit - 151 D#m
`

export const DEFAULT_SETTINGS: Settings = {
  themePref: 'dark',
  motion: 'full',
  askForTips: true,
  producerName: '',
  stems: true,
  bsFile: 'mp3',
  freeDownload: true,
  bsShowChrome: true,
  wavBits: '24',
  mp3Rate: '320',
  videoLook: 'blur',
  publishTime: '18:00',
  artist: 'Rich Amiri',
  videoTitle: '[FREE] {artist} Type Beat - "{beatName}"',
  videoDescription: DEFAULT_DESCRIPTION,
  videoDetails: null,
  tagNames: [],
  collabAccounts: [],
  flPath: '',
  outputFolder: '',
  notes: DEFAULT_NOTES,
}

const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T => (options.includes(value as T) ? (value as T) : fallback)
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

// Takes saved or incoming values and keeps only the ones of the right shape. Anything missing or wrong falls
// back to `base`, so an old or hand-edited settings file can't break the app.
export function cleanSettings(values: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const v = (typeof values === 'object' && values !== null ? values : {}) as Record<string, unknown>
  return {
    themePref: oneOf(v.themePref, ['dark', 'light', 'system'], base.themePref),
    motion: oneOf(v.motion, ['full', 'reduced'], base.motion),
    askForTips: bool(v.askForTips, base.askForTips),
    producerName: typeof v.producerName === 'string' && v.producerName.trim() ? v.producerName.trim() : base.producerName,
    stems: bool(v.stems, base.stems),
    bsFile: oneOf(v.bsFile, ['mp3', 'wav'], base.bsFile),
    freeDownload: bool(v.freeDownload, base.freeDownload),
    bsShowChrome: bool(v.bsShowChrome, base.bsShowChrome),
    wavBits: oneOf(v.wavBits, ['16', '24', '32f'], base.wavBits),
    mp3Rate: oneOf(v.mp3Rate, ['192', '256', '320'], base.mp3Rate),
    videoLook: oneOf(v.videoLook, ['blur', 'bars'], base.videoLook),
    publishTime: typeof v.publishTime === 'string' && parseTime(v.publishTime) ? v.publishTime : base.publishTime,
    artist: typeof v.artist === 'string' && v.artist.trim() ? v.artist.trim() : base.artist,
    videoTitle: typeof v.videoTitle === 'string' && v.videoTitle.trim() ? v.videoTitle : base.videoTitle,
    videoDescription: typeof v.videoDescription === 'string' ? v.videoDescription : base.videoDescription,
    videoDetails: v.videoDetails === null ? null : (cleanVideoDetails(v.videoDetails) ?? base.videoDetails),
    tagNames: Array.isArray(v.tagNames) ? v.tagNames.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : base.tagNames,
    collabAccounts: Array.isArray(v.collabAccounts) ? cleanCollabAccounts(v.collabAccounts) : base.collabAccounts,
    flPath: typeof v.flPath === 'string' ? v.flPath : base.flPath,
    outputFolder: typeof v.outputFolder === 'string' ? v.outputFolder : base.outputFolder,
    notes: typeof v.notes === 'string' ? v.notes : base.notes,
  }
}

// Collab accounts with both names filled in, trimmed, the username without its @, and one entry per spelling (in any
// case; a later entry wins).
function cleanCollabAccounts(values: unknown[]): CollabAccount[] {
  const bySpelling = new Map<string, CollabAccount>()
  for (const value of values) {
    const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
    const name = typeof v.name === 'string' ? v.name.trim() : ''
    const account = typeof v.account === 'string' ? v.account.trim().replace(/^@+/, '') : ''
    if (name && account) bySpelling.set(name.toLowerCase(), { name, account })
  }
  return [...bySpelling.values()]
}

const fields = (value: unknown) => (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>

function named(value: unknown): Named | null {
  const v = fields(value)
  return typeof v.id === 'string' && v.id && typeof v.title === 'string' ? { id: v.id, title: v.title } : null
}

// Video details with everything in place (tags that aren't blank, playlists with an id), or null.
function cleanVideoDetails(value: unknown): VideoDetails | null {
  const v = fields(value)
  const from = named(v.from)
  const category = named(v.category)
  if (!from || !category || !Array.isArray(v.tags) || !Array.isArray(v.playlists)) return null
  return {
    from,
    tags: v.tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim() !== ''),
    category,
    playlists: v.playlists.map(named).filter((playlist) => playlist !== null),
  }
}

// The fields a change touched, with their values as saved: what the other windows need to hear.
// (Object.hasOwn, so a key like "toString" can't sneak in from the object's prototype.)
export function savedPart(change: unknown, saved: Settings): Partial<Settings> {
  const keys = Object.keys(typeof change === 'object' && change !== null ? change : {}).filter((key) => Object.hasOwn(saved, key))
  return Object.fromEntries(keys.map((key) => [key, saved[key as keyof Settings]]))
}
