import type { RunRecord } from './history'
import type { ReadProjectResult } from './project'
import type { ChannelVideo } from './schedule'
import type { Settings, VideoDetails } from './settings'

export type Theme = 'dark' | 'light'

// FL Studio as the app sees it: where FL64.exe is and its version, or why it can't be used.
export type FlStudioStatus = { ok: true; path: string; version: string | null } | { ok: false; error: string }

// One beat's run, as the page asks for it (see src/main/run.ts).
export interface RunRequest {
  project: string // the .flp
  beatName: string
  tagIndex: number | null // the tag's mixer track, or null for no tag
  stems: boolean
  artist: string // the "X" in "X Type Beat", for BeatStars' title
  bpm: number
  key: string // as the beat details show it ("C# min"); BeatStars needs major or minor
  cover: string // the cover image, BeatStars' artwork
  bsFile: 'mp3' | 'wav' // BeatStars' tagged file: the tagged MP3, or none, so BeatStars tags the preview itself
  collabs: string[] // the collaborators as the file name has them, for BeatStars' collabs section
  videoTitle: string // the YouTube title picked for this beat, or '' for Settings' template
  publishAt: string // when the video goes live, "YYYY-MM-DDTHH:MM" local time, or '' for the next free day
}

// A collaborator on BeatStars: the name the app searched for, and what BeatStars showed for the account it picked,
// or null when it couldn't pick one, so the user adds them by hand.
export interface Collab {
  name: string
  picked: string | null
  remembered?: boolean // searched for the account remembered in Settings → Collabs, and picked exactly that one
}

// The steps the main process does: both renders, the stems, BeatStars (filling in, then publishing once the user
// says so), the YouTube video and its upload, and tidying up.
export type RealStep = 'wav' | 'mp3' | 'rar' | 'bs' | 'publish' | 'ytv' | 'yts' | 'tidy'

export type RunStart = { ok: true; id: string } | { ok: false; error: string }
export type Done = { ok: true } | { ok: false; error: string }

// Whether the app's own Chrome profile is logged in to BeatStars, or why that couldn't be checked.
export type BeatStarsSession = { ok: true; loggedIn: boolean } | { ok: false; error: string }

// The YouTube channel the app's sign-in reaches.
export interface YouTubeChannel {
  id: string
  title: string
}

// Whether the app is signed in to YouTube, or why that couldn't be checked. Connected: the channel, and when Google
// ends the sign-in (ms since 1970: 7 days after it while the Google app is in "Testing"; null for never). Not
// connected: whether the Google key file is already kept, and why the sign-in ended, when Google ended it.
export type YouTubeAccount =
  | { ok: true; connected: true; channel: YouTubeChannel; until: number | null }
  | { ok: true; connected: false; hasKey: boolean; note?: string }
  | { ok: false; error: string }

// The latest video's tags, category and playlists, for Settings to keep, or why they couldn't be read.
export type VideoDetailsResult = { ok: true; details: VideoDetails } | { ok: false; error: string }

// The channel's live and scheduled videos, or why there are none: YouTube isn't connected, or couldn't be asked.
export type ScheduleResult = { ok: true; videos: ChannelVideo[] } | { ok: false; signedOut: boolean; error: string }
// A step's answer: lines for the step log (and, from BeatStars, the collaborators it picked; from the YouTube upload,
// when the video goes live, an ISO time; from tidying up, where the .flp is now), or why it failed.
export type StepResult = { ok: true; log: string[]; collabs?: Collab[]; publishAt?: string; flp?: string } | { ok: false; error: string }

// The contract between the React app and the preload: everything React is allowed to use is listed here.
export interface Api {
  // Full path of a file the user dropped or picked. The page only sees file names; the main process needs paths.
  pathForFile(file: File): string
  // Reads an FL Studio project in the main process: beat info from its name, plus its mixer tracks.
  readProject(path: string): Promise<ReadProjectResult>
  // Recolors the minimize/maximize/close buttons Windows draws over the title bar.
  setTheme(theme: Theme): void
  // The saved settings, or null on the very first launch.
  loadSettings(): Promise<Settings | null>
  // Saves a change and answers with all the settings as saved.
  saveSettings(change: Partial<Settings>): Promise<Settings>
  // Changes saved from another window, as they happen (the main process pushes them). Returns a function that
  // stops listening.
  onSettingsChanged(listener: (change: Partial<Settings>) => void): () => void
  // Finds FL Studio: the path in Settings, else the one FL's installer recorded. Saves what it finds.
  findFlStudio(): Promise<FlStudioStatus>
  // Opens Windows' file dialog to point to FL64.exe. Saved when it checks out; null if the user cancels.
  pickFlStudio(): Promise<FlStudioStatus | null>
  // Opens Windows' folder dialog for where beat folders go. Answers with the folder (the page saves it), or null.
  pickOutputFolder(): Promise<string | null>
  // Opens Explorer with this file selected.
  showInFolder(path: string): void
  // Opens the Notes window, or brings it to the front.
  openNotes(): void
  // Whether the Notes window is open, each time that changes. Returns a function that stops listening.
  onNotesChanged(listener: (open: boolean) => void): () => void
  // Starts a beat's run in the main process (finds FL, reads the project). Answers with the run's id, or why not.
  startRun(request: RunRequest): Promise<RunStart>
  // Does one real step of a run; answers with lines for the step log, or why it failed.
  runStep(id: string, step: RealStep): Promise<StepResult>
  // Stops a run: closes FL if it's rendering and the BeatStars window (its draft stays), then clears the run's
  // temporary files.
  stopRun(id: string): void
  // Brings up the run's BeatStars window (it works out of sight when Settings → Show Chrome is off), or opens the
  // draft again in a new one if the window was closed.
  showBeatStars(id: string): Promise<Done>
  // Every run the app has recorded, newest first: what each step did, and where the beat ended up.
  history(): Promise<RunRecord[]>
  // Checks the BeatStars session in the app's own Chrome profile (takes a few seconds).
  beatStarsSession(): Promise<BeatStarsSession>
  // Opens a Chrome window on BeatStars' login page; answers once the user has closed it.
  logInToBeatStars(): Promise<BeatStarsSession>
  // Deletes the app's Chrome profile, and with it the BeatStars session.
  logOutOfBeatStars(): Promise<BeatStarsSession>
  // Checks the YouTube sign-in with Google (instant when there's none).
  youTubeAccount(): Promise<YouTubeAccount>
  // Asks for the Google key file the first time, then opens Google's sign-in in the browser; answers once the
  // browser comes back (up to 10 minutes) or cancelYouTube() stops the wait.
  connectYouTube(): Promise<YouTubeAccount>
  cancelYouTube(): void
  // Forgets the YouTube sign-in, and Google forgets it too. The key file stays for the next Connect.
  disconnectYouTube(): Promise<YouTubeAccount>
  // Reads the latest video's tags, category and playlists from the channel. The page saves them like any setting.
  latestVideoDetails(): Promise<VideoDetailsResult>
  // Reads the channel's live and scheduled videos.
  youTubeSchedule(): Promise<ScheduleResult>
}
